[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = "High")]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^(postgres|imports)/[A-Za-z0-9._/-]+\.dump$')]
    [string]$S3Key,
    [ValidateSet("ap-northeast-2")]
    [string]$Region = "ap-northeast-2",
    [string]$StackName = "EatSafeMvpStack",
    [switch]$Execute
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
$env:AWS_PAGER = ""

function Invoke-AwsText {
    param([Parameter(Mandatory)][string[]]$Arguments)
    $result = & aws @Arguments
    if ($LASTEXITCODE -ne 0) { throw "AWS CLI command failed: aws $($Arguments -join ' ')" }
    return ($result | Out-String).Trim()
}
function Get-StackOutput {
    param([Parameter(Mandatory)][string]$Key)
    return Invoke-AwsText @(
        "cloudformation", "describe-stacks", "--region", $Region,
        "--stack-name", $StackName,
        "--query", "Stacks[0].Outputs[?OutputKey=='$Key'].OutputValue | [0]",
        "--output", "text"
    )
}

$instanceId = Get-StackOutput "InstanceId"
$mode = if ($Execute) { "restore" } else { "verify-only" }
if ($Execute -and -not $PSCmdlet.ShouldProcess(
    "$StackName / $instanceId",
    "Replace the deployed PostgreSQL database from s3://.../$S3Key"
)) {
    return
}

$remoteCommand = if ($Execute) {
    "/opt/eatsafe/restore.sh '$S3Key'"
} else {
    "/opt/eatsafe/restore.sh '$S3Key' --verify-only"
}
$commands = @("set -euo pipefail", ". /etc/eatsafe-recovery.env", $remoteCommand)
$parameters = @{ commands = $commands } | ConvertTo-Json -Compress
$commandId = Invoke-AwsText @(
    "ssm", "send-command", "--region", $Region,
    "--document-name", "AWS-RunShellScript", "--instance-ids", $instanceId,
    "--parameters", $parameters, "--timeout-seconds", "1200",
    "--comment", "EatSafe PostgreSQL $mode",
    "--query", "Command.CommandId", "--output", "text"
)
& aws ssm wait command-executed --region $Region --command-id $commandId --instance-id $instanceId
$result = Invoke-AwsText @(
    "ssm", "get-command-invocation", "--region", $Region,
    "--command-id", $commandId, "--instance-id", $instanceId,
    "--query", "{Status:Status,Output:StandardOutputContent,Error:StandardErrorContent}",
    "--output", "json"
) | ConvertFrom-Json
if ($result.Status -ne "Success") { throw "PostgreSQL $mode failed: $($result.Error)" }
$result.Output.Trim()
