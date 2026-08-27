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
    param([Parameter(Mandatory)][string[]]$AwsArguments)

    $allArguments = @($AwsArguments)
    if ($Profile) {
        $allArguments += @("--profile", $Profile)
    }
    $result = & aws @allArguments
    if ($LASTEXITCODE -ne 0) {
        throw "AWS CLI 명령이 실패했습니다: aws $($AwsArguments -join ' ')"
    }
    return ($result | Out-String).Trim()
}

function Invoke-Checked {
    param(
        [Parameter(Mandatory)][string]$Command,
        [Parameter(Mandatory)][string[]]$CommandArguments
    )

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

function Get-OriginVerifySecret {
    $value = ""
    if (Test-Path -LiteralPath $environmentFile) {
        foreach ($line in Get-Content -LiteralPath $environmentFile) {
            if ($line -match '^\s*ORIGIN_VERIFY_SECRET\s*=\s*(.+)$') {
                $value = $Matches[1].Trim().Trim('"').Trim("'")
            }
        }
    }
    if (-not $value) {
        $randomBytes = New-Object byte[] 32
        [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($randomBytes)
        $value = ([System.BitConverter]::ToString($randomBytes) -replace '-', '').ToLowerInvariant()
        Add-Content -LiteralPath $environmentFile -Value "ORIGIN_VERIFY_SECRET=$value" -Encoding utf8
        Write-Host "CloudFront 오리진 검증 비밀값을 .env에 생성했습니다."
    }
    return $value
}

function Sync-ExternalSecrets {
    param([Parameter(Mandatory)][string]$SecretName)

    if (-not (Test-Path -LiteralPath $environmentFile)) {
        throw "-SyncSecrets를 사용하려면 프로젝트 루트에 .env 파일이 필요합니다."
    }
    $requestedKeys = @(
        "RDA_MENUGEN_API_KEY",
        "MFDS_API_KEY",
        "KAKAO_REST_API_KEY",
        "KAKAO_JAVASCRIPT_KEY",
        "CLOVA_OCR_INVOKE_URL",
        "CLOVA_OCR_SECRET",
        "ORIGIN_VERIFY_SECRET"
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
        [System.IO.File]::WriteAllText(
            $temporarySecretFile,
            ($secretPayload | ConvertTo-Json -Compress),
            [System.Text.UTF8Encoding]::new($false)
        )
        $null = Invoke-Aws @(
            "secretsmanager", "put-secret-value",
            "--region", $Region,
            "--secret-id", $SecretName,
            "--secret-string", "file://$temporarySecretFile"
        )
    }
    finally {
        Remove-Item -LiteralPath $temporarySecretFile -Force -ErrorAction SilentlyContinue
    }
}

function Wait-AssociationSuccess {
    param(
        [Parameter(Mandatory)][string]$AssociationId,
        [string]$PreviousExecutionId = ""
    )

    for ($attempt = 1; $attempt -le 80; $attempt++) {
        $executionsJson = Invoke-Aws @(
            "ssm", "describe-association-executions",
            "--region", $Region,
            "--association-id", $AssociationId,
            "--max-results", "10",
            "--output", "json"
        )
        $executions = ($executionsJson | ConvertFrom-Json).AssociationExecutions
        $latest = $executions | Sort-Object CreatedTime -Descending | Select-Object -First 1
        if (-not $latest -or ($PreviousExecutionId -and $latest.ExecutionId -eq $PreviousExecutionId)) {
            Start-Sleep -Seconds 10
            continue
        }
        $status = $latest.Status
        if ($status -eq "Success") {
            return
        }
        if ($status -in @("Failed", "TimedOut", "Cancelled")) {
            throw "EC2 배포 Association 실행 실패: $status"
        }
        Start-Sleep -Seconds 10
    }
    throw "EC2 배포 Association이 제한 시간 안에 완료되지 않았습니다."
}

function Get-LatestAssociationExecutionId {
    param([Parameter(Mandatory)][string]$AssociationId)

    $executionId = Invoke-Aws @(
        "ssm", "describe-association-executions",
        "--region", $Region,
        "--association-id", $AssociationId,
        "--max-results", "1",
        "--query", "AssociationExecutions[0].ExecutionId",
        "--output", "text"
    )
    if (-not $executionId -or $executionId -eq "None") {
        return ""
    }
    return $executionId
}

Assert-Command "aws"
Assert-Command "node"
Assert-Command "npm"
Assert-Command "npx"
Assert-Command "docker"

Write-Host "[1/6] AWS 계정과 로컬 도구 확인"
$accountId = Invoke-Aws @(
    "sts", "get-caller-identity",
    "--query", "Account",
    "--output", "text",
    "--region", $Region
)
Invoke-Checked "docker" @("version")
$originVerifySecret = Get-OriginVerifySecret

# CloudFormation은 Association 정의가 바뀌면 배포 명령을 자동 실행한다.
# 배포 전 실행 ID를 보존해야 자동 실행과 별도의 수동 실행이 겹치지 않는다.
$associationIdBeforeDeploy = ""
$executionIdBeforeDeploy = ""
try {
    $candidateAssociationId = Get-StackOutput "EatSafeMvpStack" "DeploymentAssociationId"
    if ($candidateAssociationId -and $candidateAssociationId -ne "None") {
        $associationIdBeforeDeploy = $candidateAssociationId
        $executionIdBeforeDeploy = Get-LatestAssociationExecutionId -AssociationId $candidateAssociationId
    }
}
catch {
    Write-Host "기존 배포 Association이 없는 신규 배포로 진행합니다."
}

Write-Host "[2/6] CDK 의존성 및 인프라 검증"
Invoke-Checked "npm" @("ci", "--prefix", $infraDirectory)
Invoke-Checked "npm" @("run", "check", "--prefix", $infraDirectory)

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
$profileArguments = @()
if ($Profile) {
    $profileArguments = @("--profile", $Profile)
}

Write-Host "[3/6] CDK bootstrap"
Push-Location $infraDirectory
try {
    Invoke-Checked "npx" (@(
        "cdk", "bootstrap", "aws://$accountId/$Region"
    ) + $profileArguments + $contextArguments)

    Write-Host "[4/6] GitHub OIDC 역할과 저비용 EC2 MVP 배포"
    Invoke-Checked "npx" (@(
        "cdk", "deploy",
        "EatSafeCicdStack", "EatSafeMvpStack",
        "--require-approval", "never"
    ) + $profileArguments + $contextArguments)
}
finally {
    Pop-Location
}

$websiteUrl = Get-StackOutput "EatSafeMvpStack" "WebsiteUrl"
$secretName = Get-StackOutput "EatSafeMvpStack" "ExternalApiSecretName"
$associationId = Get-StackOutput "EatSafeMvpStack" "DeploymentAssociationId"
$instanceId = Get-StackOutput "EatSafeMvpStack" "InstanceId"
$backupBucket = Get-StackOutput "EatSafeMvpStack" "BackupBucketName"
$guardrailVersion = Get-StackOutput "EatSafeMvpStack" "GuardrailVersion"
$roleArn = Get-StackOutput "EatSafeCicdStack" "GitHubDeployRoleArn"

if ($SyncSecrets) {
    Write-Host "[5/6] 외부 API 키 동기화와 무중단 컨테이너 재배포"
    Sync-ExternalSecrets -SecretName $secretName
}
else {
    Write-Host "[5/6] 무중단 컨테이너 재배포 (API 키 동기화는 -SyncSecrets로 활성화)"
}
# 컨테이너 교체와 Guardrail 버전 반영은 이 Association이 한다. 정의가 바뀌면
# CloudFormation이 이미 실행하므로 그것을 기다리고, 변경이 없을 때만 한 번 수동 실행한다.
$executionIdAfterDeploy = Get-LatestAssociationExecutionId -AssociationId $associationId
$hasAutomaticExecution = $executionIdAfterDeploy -and (
    $associationId -ne $associationIdBeforeDeploy -or
    $executionIdAfterDeploy -ne $executionIdBeforeDeploy
)
if ($hasAutomaticExecution) {
    Write-Host "CloudFormation이 시작한 컨테이너 배포를 기다립니다."
    Wait-AssociationSuccess -AssociationId $associationId -PreviousExecutionId $executionIdBeforeDeploy
}
else {
    Write-Host "인프라 변경이 없어 컨테이너 배포를 한 번 실행합니다."
    $null = Invoke-Aws @(
        "ssm", "start-associations-once",
        "--region", $Region,
        "--association-ids", $associationId
    )
    Wait-AssociationSuccess -AssociationId $associationId -PreviousExecutionId $executionIdAfterDeploy
}

Write-Host "[6/6] 공개 URL 스모크 테스트"
$healthy = $false
for ($attempt = 1; $attempt -le 30; $attempt++) {
    try {
        $response = Invoke-RestMethod -Uri "$websiteUrl/api/health" -TimeoutSec 15
        if ($response.ok -eq $true -and $response.database.ok -eq $true) {
            $healthy = $true
            break
        }
    }
    catch {
        Start-Sleep -Seconds 10
    }
}
if (-not $healthy) {
    throw "공개 URL 상태 확인에 실패했습니다: $websiteUrl/api/health"
}

if ($ConfigureGitHubVariables) {
    Assert-Command "gh"
    Invoke-Checked "gh" @("variable", "set", "AWS_ROLE_ARN", "--repo", $GitHubRepository, "--body", $roleArn)
    Invoke-Checked "gh" @("variable", "set", "AWS_REGION", "--repo", $GitHubRepository, "--body", $Region)
    Invoke-Checked "gh" @("variable", "set", "BEDROCK_MODEL_ID", "--repo", $GitHubRepository, "--body", $BedrockModelId)
}

Write-Host ""
Write-Host "EC2 MVP 배포 완료: $websiteUrl"
Write-Host "상태 확인: $websiteUrl/api/health"
Write-Host "SSM 관리 인스턴스: $instanceId"
Write-Host "적용된 Bedrock Guardrail 버전: $guardrailVersion"
Write-Host "PostgreSQL 백업 버킷: $backupBucket"
Write-Host "확장형 EatSafeApplicationStack은 이 명령으로 배포하거나 변경하지 않습니다."
