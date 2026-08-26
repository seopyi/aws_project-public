[CmdletBinding()]
param(
    [ValidateSet("ap-northeast-2")]
    [string]$Region = "ap-northeast-2",
    [string]$Profile = "",
    [string]$EnvironmentName = "demo",
    [string]$GitHubRepository = "seopyi/aws_project",
    [string]$GitHubBranch = "main",
    [string]$BedrockModelId = "global.amazon.nova-2-lite-v1:0",
    [string]$GitHubOidcProviderArn = "",
    [string]$AlarmEmail = "",
    [switch]$SyncSecrets,
    [switch]$ConfigureGitHubVariables
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$infraDirectory = Join-Path $projectRoot "infra"
$environmentFile = Join-Path $projectRoot ".env"

function Assert-Command {
    param([Parameter(Mandatory)][string]$Name)

    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "필수 명령을 찾을 수 없습니다: $Name"
    }
}

function Invoke-Aws {
    param([Parameter(Mandatory)][string[]]$Arguments)

    $allArguments = @($Arguments)
    if ($Profile) {
        $allArguments += @("--profile", $Profile)
    }

    $result = & aws @allArguments
    if ($LASTEXITCODE -ne 0) {
        throw "AWS CLI 명령이 실패했습니다: aws $($Arguments -join ' ')"
    }
    return ($result | Out-String).Trim()
}

function Invoke-Checked {
    param(
        [Parameter(Mandatory)][string]$Command,
        [Parameter(Mandatory)][string[]]$CommandArguments
    )

    # npm/npx의 PowerShell shim은 함수 내부 호출문을 다시 파싱하면서
    # 스플랫 변수 이름을 실제 CLI 인수로 오인할 수 있으므로 Windows에서는 cmd shim을 쓴다.
    $resolvedCommand = switch ($Command) {
        "npm" { "npm.cmd" }
        "npx" { "npx.cmd" }
        default { $Command }
    }

    & $resolvedCommand @CommandArguments
    if ($LASTEXITCODE -ne 0) {
        throw "명령이 실패했습니다: $Command $($CommandArguments -join ' ')"
    }
}

function Get-StackOutput {
    param(
        [Parameter(Mandatory)][string]$StackName,
        [Parameter(Mandatory)][string]$OutputKey
    )

    return Invoke-Aws @(
        "cloudformation", "describe-stacks",
        "--region", $Region,
        "--stack-name", $StackName,
        "--query", "Stacks[0].Outputs[?OutputKey=='$OutputKey'].OutputValue | [0]",
        "--output", "text"
    )
}

Assert-Command "aws"
Assert-Command "node"
Assert-Command "npm"
Assert-Command "npx"
Assert-Command "docker"

Write-Host "[1/5] AWS 계정과 로컬 도구 확인"
$accountId = Invoke-Aws @(
    "sts", "get-caller-identity",
    "--query", "Account",
    "--output", "text",
    "--region", $Region
)
Invoke-Checked "docker" @("version")

Write-Host "[2/5] CDK 의존성 및 인프라 검증"
Invoke-Checked "npm" @("ci", "--prefix", $infraDirectory)
Invoke-Checked "npm" @("run", "check", "--prefix", $infraDirectory)

# CloudFront가 오리진에 붙일 검증 헤더 값. WAF가 이 값이 없는 요청을 차단해 ALB 직접 접근을 막는다.
# 배포마다 값이 바뀌면 CloudFront와 WAF가 잠시 어긋나므로 .env에 만들어 두고 재사용한다.
$originVerifySecret = ""
if (Test-Path -LiteralPath $environmentFile) {
    foreach ($line in Get-Content -LiteralPath $environmentFile) {
        if ($line -match '^\s*ORIGIN_VERIFY_SECRET\s*=\s*(.+)$') {
            $originVerifySecret = $Matches[1].Trim().Trim('"').Trim("'")
        }
    }
}
if (-not $originVerifySecret) {
    $randomBytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($randomBytes)
    $originVerifySecret = ([System.BitConverter]::ToString($randomBytes) -replace '-', '').ToLowerInvariant()
    Add-Content -LiteralPath $environmentFile -Value "ORIGIN_VERIFY_SECRET=$originVerifySecret" -Encoding utf8
    Write-Host "오리진 검증 비밀값을 새로 만들어 .env에 저장했습니다."
}

$contextArguments = @(
    "-c", "region=$Region",
    "-c", "environment=$EnvironmentName",
    "-c", "githubRepository=$GitHubRepository",
    "-c", "githubBranch=$GitHubBranch",
    "-c", "bedrockModelId=$BedrockModelId",
    "-c", "originVerifySecret=$originVerifySecret"
)
if ($GitHubOidcProviderArn) {
    $contextArguments += @("-c", "githubOidcProviderArn=$GitHubOidcProviderArn")
}
if ($AlarmEmail) {
    $contextArguments += @("-c", "alarmEmail=$AlarmEmail")
}
$cdkProfileArguments = @()
if ($Profile) {
    $cdkProfileArguments = @("--profile", $Profile)
}

Write-Host "[3/5] CDK bootstrap"
Push-Location $infraDirectory
try {
    $bootstrapArguments = @(
        "cdk", "bootstrap", "aws://$accountId/$Region"
    ) + $cdkProfileArguments + $contextArguments
    Invoke-Checked "npx" $bootstrapArguments

    Write-Host "[4/5] CI/CD 역할과 애플리케이션 스택 배포"
    $deployArguments = @(
        "cdk", "deploy",
        "EatSafeCicdStack", "EatSafeApplicationStack",
        "--require-approval", "never"
    ) + $cdkProfileArguments + $contextArguments
    Invoke-Checked "npx" $deployArguments
}
finally {
    Pop-Location
}

$websiteUrl = Get-StackOutput "EatSafeApplicationStack" "WebsiteUrl"
$secretName = Get-StackOutput "EatSafeApplicationStack" "ExternalApiSecretName"
$clusterName = Get-StackOutput "EatSafeApplicationStack" "ClusterName"
$serviceName = Get-StackOutput "EatSafeApplicationStack" "ServiceName"
$roleArn = Get-StackOutput "EatSafeCicdStack" "GitHubDeployRoleArn"

if ($SyncSecrets) {
    if (-not (Test-Path -LiteralPath $environmentFile)) {
        throw "-SyncSecrets를 사용하려면 프로젝트 루트에 .env 파일이 필요합니다."
    }

    Write-Host "[5/5] .env의 외부 API 키를 Secrets Manager에 동기화"
    # put-secret-value는 시크릿 전체를 덮어쓴다. 여기 없는 키는 값이 지워지므로
    # CDK의 secretStringTemplate에 있는 키를 모두 유지해야 한다.
    $requestedKeys = @(
        "RDA_MENUGEN_API_KEY",
        "MFDS_API_KEY",
        "KAKAO_REST_API_KEY",
        "KAKAO_JAVASCRIPT_KEY",
        "CLOVA_OCR_INVOKE_URL",
        "CLOVA_OCR_SECRET"
    )
    $parsedValues = @{}
    foreach ($line in Get-Content -LiteralPath $environmentFile) {
        if ($line -match '^\s*#' -or $line -notmatch '=') {
            continue
        }
        $parts = $line -split '=', 2
        $key = $parts[0].Trim()
        if ($requestedKeys -contains $key) {
            $parsedValues[$key] = $parts[1].Trim().Trim('"').Trim("'")
        }
    }

    $secretPayload = [ordered]@{}
    foreach ($key in $requestedKeys) {
        $secretPayload[$key] = if ($parsedValues.ContainsKey($key)) { $parsedValues[$key] } else { "" }
    }

    $temporarySecretFile = [System.IO.Path]::GetTempFileName()
    try {
        $secretJson = $secretPayload | ConvertTo-Json -Compress
        [System.IO.File]::WriteAllText(
            $temporarySecretFile,
            $secretJson,
            [System.Text.UTF8Encoding]::new($false)
        )
        $null = Invoke-Aws @(
            "secretsmanager", "put-secret-value",
            "--region", $Region,
            "--secret-id", $secretName,
            "--secret-string", "file://$temporarySecretFile"
        )
    }
    finally {
        Remove-Item -LiteralPath $temporarySecretFile -Force -ErrorAction SilentlyContinue
    }

    $null = Invoke-Aws @(
        "ecs", "update-service",
        "--region", $Region,
        "--cluster", $clusterName,
        "--service", $serviceName,
        "--force-new-deployment"
    )
}
else {
    Write-Host "[5/5] API 키 동기화 생략 (-SyncSecrets로 활성화)"
}

if ($ConfigureGitHubVariables) {
    Assert-Command "gh"
    Invoke-Checked "gh" @("variable", "set", "AWS_ROLE_ARN", "--repo", $GitHubRepository, "--body", $roleArn)
    Invoke-Checked "gh" @("variable", "set", "AWS_REGION", "--repo", $GitHubRepository, "--body", $Region)
    Invoke-Checked "gh" @("variable", "set", "BEDROCK_MODEL_ID", "--repo", $GitHubRepository, "--body", $BedrockModelId)
    if ($GitHubOidcProviderArn) {
        Invoke-Checked "gh" @(
            "variable", "set", "GITHUB_OIDC_PROVIDER_ARN",
            "--repo", $GitHubRepository,
            "--body", $GitHubOidcProviderArn
        )
    }
}

Write-Host ""
Write-Host "배포 완료: $websiteUrl"
Write-Host "상태 확인: $websiteUrl/api/health"
Write-Host "GitHub Actions OIDC Role: $roleArn"
if (-not $ConfigureGitHubVariables) {
    Write-Host "CI/CD 활성화: GitHub 변수 AWS_ROLE_ARN=$roleArn, AWS_REGION=$Region 를 등록하세요."
}
