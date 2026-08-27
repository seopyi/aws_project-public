[CmdletBinding()]
param(
    [ValidateSet("ap-northeast-2")]
    [string]$Region = "ap-northeast-2",
    [string]$StackName = "EatSafeMvpStack",
    [switch]$RunBackup
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
$env:AWS_PAGER = ""

$projectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$backupScript = Join-Path $PSScriptRoot "ec2-postgres-backup.sh"
$restoreScript = Join-Path $PSScriptRoot "ec2-postgres-restore.sh"
$rotationScript = Join-Path $PSScriptRoot "ec2-rotate-postgres-password.sh"
$lifecycleFile = Join-Path $PSScriptRoot "eatsafe-backup-lifecycle.json"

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

foreach ($path in @($backupScript, $restoreScript, $rotationScript, $lifecycleFile)) {
    if (-not (Test-Path -LiteralPath $path)) {
        throw "Required recovery file is missing: $path"
    }
}

$instanceId = Get-StackOutput "InstanceId"
$bucket = Get-StackOutput "BackupBucketName"
if ($instanceId -notmatch '^i-[0-9a-f]+$' -or [string]::IsNullOrWhiteSpace($bucket)) {
    throw "The target instance or backup bucket could not be resolved from $StackName."
}

& aws s3api put-bucket-versioning --region $Region --bucket $bucket `
    --versioning-configuration Status=Enabled
if ($LASTEXITCODE -ne 0) { throw "Failed to enable backup bucket versioning." }

& aws s3api put-bucket-lifecycle-configuration --region $Region --bucket $bucket `
    --lifecycle-configuration "file://$lifecycleFile"
if ($LASTEXITCODE -ne 0) { throw "Failed to configure backup retention." }

& aws s3 cp $backupScript "s3://$bucket/admin-tools/ec2-postgres-backup.sh" `
    --sse AES256 --only-show-errors
if ($LASTEXITCODE -ne 0) { throw "Failed to upload the backup script." }
& aws s3 cp $restoreScript "s3://$bucket/admin-tools/ec2-postgres-restore.sh" `
    --sse AES256 --only-show-errors
if ($LASTEXITCODE -ne 0) { throw "Failed to upload the restore script." }
& aws s3 cp $rotationScript "s3://$bucket/admin-tools/ec2-rotate-postgres-password.sh" `
    --sse AES256 --only-show-errors
if ($LASTEXITCODE -ne 0) { throw "Failed to upload the password rotation script." }

$commands = @(
    "set -euo pipefail",
    "sudo install -d -m 700 /opt/eatsafe/backups",
    "aws s3 cp --region '$Region' 's3://$bucket/admin-tools/ec2-postgres-backup.sh' /tmp/eatsafe-backup.sh --only-show-errors",
    "aws s3 cp --region '$Region' 's3://$bucket/admin-tools/ec2-postgres-restore.sh' /tmp/eatsafe-restore.sh --only-show-errors",
    "aws s3 cp --region '$Region' 's3://$bucket/admin-tools/ec2-rotate-postgres-password.sh' /tmp/eatsafe-rotate-password.sh --only-show-errors",
    "bash -n /tmp/eatsafe-backup.sh",
    "bash -n /tmp/eatsafe-restore.sh",
    "bash -n /tmp/eatsafe-rotate-password.sh",
    "sudo install -o root -g root -m 700 /tmp/eatsafe-backup.sh /opt/eatsafe/backup.sh",
    "sudo install -o root -g root -m 700 /tmp/eatsafe-restore.sh /opt/eatsafe/restore.sh",
    "sudo install -o root -g root -m 700 /tmp/eatsafe-rotate-password.sh /opt/eatsafe/rotate-postgres-password.sh",
    "printf '%s\n' 'export BACKUP_BUCKET=$bucket' 'export AWS_REGION=$Region' | sudo tee /etc/eatsafe-recovery.env >/dev/null",
    "sudo chmod 600 /etc/eatsafe-recovery.env",
    "printf '%s\n' '17 18 * * * root . /etc/eatsafe-recovery.env && /opt/eatsafe/backup.sh >> /var/log/eatsafe-backup.log 2>&1' | sudo tee /etc/cron.d/eatsafe-backup >/dev/null",
    "sudo chmod 644 /etc/cron.d/eatsafe-backup"
)
if ($RunBackup) {
    $commands += ". /etc/eatsafe-recovery.env && /opt/eatsafe/backup.sh"
}
$parameters = @{ commands = $commands } | ConvertTo-Json -Compress
$commandId = Invoke-AwsText @(
    "ssm", "send-command",
    "--region", $Region,
    "--document-name", "AWS-RunShellScript",
    "--instance-ids", $instanceId,
    "--parameters", $parameters,
    "--comment", "Install verified EatSafe PostgreSQL backup and restore tools",
    "--query", "Command.CommandId",
    "--output", "text"
)

& aws ssm wait command-executed --region $Region --command-id $commandId --instance-id $instanceId
$result = Invoke-AwsText @(
    "ssm", "get-command-invocation",
    "--region", $Region,
    "--command-id", $commandId,
    "--instance-id", $instanceId,
    "--query", "{Status:Status,ResponseCode:ResponseCode,Output:StandardOutputContent,Error:StandardErrorContent}",
    "--output", "json"
)
$parsed = $result | ConvertFrom-Json
if ($parsed.Status -ne "Success") {
    throw "Recovery tool installation failed: $($parsed.Error)"
}

[pscustomobject]@{
    Stack = $StackName
    Instance = $instanceId
    Bucket = $bucket
    Versioning = "Enabled"
    DailyBackupUtc = "18:17"
    BackupExecuted = [bool]$RunBackup
} | ConvertTo-Json
