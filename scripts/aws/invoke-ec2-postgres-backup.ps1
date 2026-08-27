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
$commands = @("set -euo pipefail", ". /etc/eatsafe-recovery.env", "/opt/eatsafe/backup.sh")
$parameters = @{ commands = $commands } | ConvertTo-Json -Compress
$commandId = Invoke-AwsText @(
    "ssm", "send-command", "--region", $Region,
    "--document-name", "AWS-RunShellScript", "--instance-ids", $instanceId,
    "--parameters", $parameters, "--timeout-seconds", "600",
    "--comment", "Create verified EatSafe PostgreSQL backup",
    "--query", "Command.CommandId", "--output", "text"
)
& aws ssm wait command-executed --region $Region --command-id $commandId --instance-id $instanceId
$result = Invoke-AwsText @(
    "ssm", "get-command-invocation", "--region", $Region,
    "--command-id", $commandId, "--instance-id", $instanceId,
    "--query", "{Status:Status,Output:StandardOutputContent,Error:StandardErrorContent}",
    "--output", "json"
) | ConvertFrom-Json
if ($result.Status -ne "Success") { throw "Backup failed: $($result.Error)" }
$result.Output.Trim()
