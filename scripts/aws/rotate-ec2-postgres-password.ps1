[CmdletBinding()]
param(
    [ValidateSet("ap-northeast-2")]
    [string]$Region = "ap-northeast-2",
    [string]$StackName = "EatSafeMvpStack"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
$env:AWS_PAGER = ""

function Invoke-AwsText {
    param([Parameter(Mandatory)][string[]]$Arguments)
    $result = & aws @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "AWS CLI command failed: aws $($Arguments -join ' ')"
    }
    return ($result | Out-String).Trim()
}

function Get-StackOutput {
    param([Parameter(Mandatory)][string]$Key)
    return Invoke-AwsText @(
        "cloudformation", "describe-stacks",
        "--region", $Region,
        "--stack-name", $StackName,
        "--query", "Stacks[0].Outputs[?OutputKey=='$Key'].OutputValue | [0]",
        "--output", "text"
    )
}

function Put-SecretJson {
    param(
        [Parameter(Mandatory)][string]$SecretId,
        [Parameter(Mandatory)][string]$Json
    )
    $temporaryPath = [System.IO.Path]::GetTempFileName()
    try {
        [System.IO.File]::WriteAllText($temporaryPath, $Json, [System.Text.UTF8Encoding]::new($false))
        & aws secretsmanager put-secret-value --region $Region --secret-id $SecretId `
            --secret-string "file://$temporaryPath" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Failed to update the database secret." }
    }
    finally {
        Remove-Item -LiteralPath $temporaryPath -Force -ErrorAction SilentlyContinue
    }
}

function Invoke-RemoteRotation {
    param(
        [Parameter(Mandatory)][string]$InstanceId,
        [Parameter(Mandatory)][string]$SecretId,
        [Parameter(Mandatory)][string]$Bucket
    )
    $commands = @(
        "set -euo pipefail",
        "aws s3 cp --region '$Region' 's3://$Bucket/admin-tools/ec2-rotate-postgres-password.sh' /tmp/eatsafe-rotate-password.sh --only-show-errors",
        "bash -n /tmp/eatsafe-rotate-password.sh",
        "sudo env DB_SECRET_ID='$SecretId' BACKUP_BUCKET='$Bucket' AWS_REGION='$Region' bash /tmp/eatsafe-rotate-password.sh",
        "rm -f /tmp/eatsafe-rotate-password.sh"
    )
    $parameters = @{ commands = $commands } | ConvertTo-Json -Compress
    $commandId = Invoke-AwsText @(
        "ssm", "send-command",
        "--region", $Region,
        "--document-name", "AWS-RunShellScript",
        "--instance-ids", $InstanceId,
        "--parameters", $parameters,
        "--timeout-seconds", "1200",
        "--comment", "Rotate EatSafe PostgreSQL credential from Secrets Manager",
        "--query", "Command.CommandId",
        "--output", "text"
    )
    & aws ssm wait command-executed --region $Region --command-id $commandId --instance-id $InstanceId
    $invocation = Invoke-AwsText @(
        "ssm", "get-command-invocation",
        "--region", $Region,
        "--command-id", $commandId,
        "--instance-id", $InstanceId,
        "--query", "{Status:Status,ResponseCode:ResponseCode,Output:StandardOutputContent,Error:StandardErrorContent}",
        "--output", "json"
    ) | ConvertFrom-Json
    if ($invocation.Status -ne "Success") {
        throw "Remote password rotation failed: $($invocation.Error)"
    }
    return $invocation.Output
}

$instanceId = Get-StackOutput "InstanceId"
$bucket = Get-StackOutput "BackupBucketName"
$secretId = Get-StackOutput "DatabaseSecretName"

$oldSecretJson = Invoke-AwsText @(
    "secretsmanager", "get-secret-value",
    "--region", $Region,
    "--secret-id", $secretId,
    "--query", "SecretString",
    "--output", "text"
)
$secret = $oldSecretJson | ConvertFrom-Json
if (-not $secret.username -or -not $secret.password) {
    throw "The database secret does not contain username and password fields."
}
$newPassword = Invoke-AwsText @(
    "secretsmanager", "get-random-password",
    "--region", $Region,
    "--password-length", "40",
    "--exclude-punctuation",
    "--require-each-included-type",
    "--query", "RandomPassword",
    "--output", "text"
)
$secret.password = $newPassword
$newSecretJson = $secret | ConvertTo-Json -Compress

try {
    Put-SecretJson -SecretId $secretId -Json $newSecretJson
    $remoteResult = Invoke-RemoteRotation -InstanceId $instanceId -SecretId $secretId -Bucket $bucket
}
catch {
    Put-SecretJson -SecretId $secretId -Json $oldSecretJson
    try {
        $null = Invoke-RemoteRotation -InstanceId $instanceId -SecretId $secretId -Bucket $bucket
    }
    catch {
        throw "Password rotation failed and automatic rollback also failed. Inspect the deployment immediately."
    }
    throw
}

[pscustomobject]@{
    Stack = $StackName
    Instance = $instanceId
    Secret = $secretId
    Rotated = $true
    RemoteResult = $remoteResult.Trim()
} | ConvertTo-Json
