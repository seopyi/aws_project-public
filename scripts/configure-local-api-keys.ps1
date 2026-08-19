param(
  [string]$SourcePath = "",
  [string]$OutputPath = ".\.env"
)

$ErrorActionPreference = "Stop"
$SourcePath = if ($SourcePath) { $SourcePath } else {
  (Get-ChildItem -LiteralPath . -File -Filter "*api*.txt" | Select-Object -First 1).FullName
}
if (-not $SourcePath) { throw "API memo text file was not found." }
$resolvedSource = (Resolve-Path -LiteralPath $SourcePath).Path
$templatePath = (Resolve-Path -LiteralPath ".\.env.example").Path
$raw = Get-Content -LiteralPath $resolvedSource -Raw -Encoding utf8
$pairs = @()

foreach ($line in ($raw -split "`r?`n")) {
  if ($line -match '^\s*([^:=]+?)\s*[:=]\s*(.+?)\s*$') {
    $pairs += [pscustomobject]@{ Label = $matches[1].Trim(); Value = $matches[2].Trim() }
  }
}

$endpointEntry = $pairs | Where-Object { $_.Value -match '^https://apis\.data\.go\.kr/' } | Select-Object -First 1
$credentialEntries = $pairs | Where-Object { $_.Value -notmatch '^https://' -and $_.Value.Length -ge 16 }
$menuGenEndpoint = $endpointEntry.Value
$menuGenKey = ($credentialEntries | Sort-Object { $_.Value.Length } -Descending | Select-Object -First 1).Value
$mfdsKey = ($credentialEntries | Where-Object { $_.Value.Length -eq 20 } | Select-Object -First 1).Value
$kakaoJavascriptEntry = $pairs | Where-Object { $_.Label -match '(?i)\bjs\b|javascript' } | Select-Object -First 1
$kakaoRestEntry = $pairs | Where-Object { $_.Label -match '(?i)\brest\b' } | Select-Object -First 1
$kakaoJavascriptKey = if ($kakaoJavascriptEntry) { [string]$kakaoJavascriptEntry.Value } else { "" }
$kakaoRestKey = if ($kakaoRestEntry) { [string]$kakaoRestEntry.Value } else { "" }
if (-not $menuGenEndpoint -or -not $menuGenKey -or -not $mfdsKey) {
  throw "Required MenuGen endpoint/key or MFDS key was not found in the memo."
}

$endpointUri = [Uri]$menuGenEndpoint
if ($endpointUri.Scheme -ne "https" -or $endpointUri.Host -ne "apis.data.go.kr") {
  throw "MenuGen endpoint must use https://apis.data.go.kr."
}
$menuGenBasePaths = @("/1390803/AgriFood/FdFood1", "/1390803/AgriFood/FdFood")
if ($menuGenBasePaths -contains $endpointUri.AbsolutePath.TrimEnd('/')) {
  $menuGenEndpoint = "https://apis.data.go.kr/1390803/AgriFood/FdFood1/getKoreanFoodFdFoodList1"
  $endpointUri = [Uri]$menuGenEndpoint
}

$resolvedOutput = [IO.Path]::GetFullPath((Join-Path (Get-Location) $OutputPath))
$envText = if (Test-Path -LiteralPath $resolvedOutput) {
  Get-Content -LiteralPath $resolvedOutput -Raw -Encoding utf8
} else {
  Get-Content -LiteralPath $templatePath -Raw -Encoding utf8
}
function Set-DotEnvValue([string]$text, [string]$name, [string]$value) {
  $escapedName = [Regex]::Escape($name)
  return [Regex]::Replace($text, "(?m)^$escapedName=.*$", "$name=$value")
}

$envText = Set-DotEnvValue $envText "RDA_MENUGEN_ENDPOINT" $menuGenEndpoint
$envText = Set-DotEnvValue $envText "RDA_MENUGEN_API_KEY" $menuGenKey
$envText = Set-DotEnvValue $envText "MFDS_API_KEY" $mfdsKey
if ($kakaoJavascriptKey) { $envText = Set-DotEnvValue $envText "KAKAO_JAVASCRIPT_KEY" $kakaoJavascriptKey }
if ($kakaoRestKey) { $envText = Set-DotEnvValue $envText "KAKAO_REST_API_KEY" $kakaoRestKey }
[IO.File]::WriteAllText($resolvedOutput, $envText, [Text.UTF8Encoding]::new($false))

[pscustomobject]@{
  Output = $resolvedOutput
  MenuGenEndpoint = "$($endpointUri.Host)$($endpointUri.AbsolutePath)"
  MenuGenKeyConfigured = $true
  MenuGenKeyLength = $menuGenKey.Length
  MfdsKeyConfigured = $true
  MfdsKeyLength = $mfdsKey.Length
  KakaoJavascriptKeyConfigured = [bool]$kakaoJavascriptKey
  KakaoJavascriptKeyLength = if ($kakaoJavascriptKey) { $kakaoJavascriptKey.Length } else { 0 }
  KakaoRestKeyConfigured = [bool]$kakaoRestKey
  KakaoRestKeyLength = if ($kakaoRestKey) { $kakaoRestKey.Length } else { 0 }
  NeisKeyImported = $false
}
