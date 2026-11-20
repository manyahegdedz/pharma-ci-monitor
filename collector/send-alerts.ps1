<#
  Pharma CI Monitor - email sender
  Sends the emails the dashboard queued in data\outbox.json through the
  classic Outlook desktop app of the signed-in Windows user. No passwords,
  no server. Results are written to data\sent-log.json and data\sent-log.js
  (the dashboard reads the .js file to show Sent / Failed).

  Check first, without sending anything:
     powershell -ExecutionPolicy Bypass -File collector\send-alerts.ps1 -DryRun
  Send:
     powershell -ExecutionPolicy Bypass -File collector\send-alerts.ps1
  Schedule every 15 minutes:
     powershell -ExecutionPolicy Bypass -File collector\schedule-alerts.ps1 -Minutes 15
#>
param([switch]$DryRun)

$root    = Split-Path $PSScriptRoot -Parent
$outbox  = Join-Path $root "data\outbox.json"
$logJson = Join-Path $root "data\sent-log.json"
$logJs   = Join-Path $root "data\sent-log.js"

# previous results (id -> status/at/error)
$log = @{}
if (Test-Path $logJson) {
  $prev = Get-Content $logJson -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($p in $prev.PSObject.Properties) { $log[$p.Name] = @{ status = $p.Value.status; at = $p.Value.at; error = $p.Value.error } }
}

if (-not (Test-Path $outbox)) { Write-Host "No outbox yet (data\outbox.json). Open the dashboard and connect the project folder in Settings > Email alerts."; exit 0 }
$box   = Get-Content $outbox -Raw -Encoding UTF8 | ConvertFrom-Json
$items = @($box.items | Where-Object { -not ($log.ContainsKey($_.id) -and $log[$_.id].status -eq "sent") })
if (-not $items.Count) { Write-Host "Nothing to send."; exit 0 }

if ($DryRun) {
  Write-Host "Dry run - nothing is sent. $($items.Count) email(s) waiting:"
  foreach ($it in $items) { Write-Host (" - '{0}' to {1}" -f $it.subject, (@($it.to) -join "; ")) }
  try { $null = New-Object -ComObject Outlook.Application; Write-Host "Classic Outlook is reachable - sending will work." }
  catch { Write-Host "Classic Outlook could not be reached: $($_.Exception.Message)" }
  exit 0
}

$ol = $null
try { $ol = New-Object -ComObject Outlook.Application }
catch {
  $msg = "Classic Outlook not available (the new Outlook does not support automated sending): " + $_.Exception.Message
  foreach ($it in $items) { $log[$it.id] = @{ status = "failed"; at = (Get-Date).ToString("o"); error = $msg } }
}

if ($ol) {
  foreach ($it in $items) {
    try {
      $m = $ol.CreateItem(0)
      $m.To = (@($it.to) -join "; ")
      $m.Subject = $it.subject
      $m.HTMLBody = $it.html
      $m.Send()
      $log[$it.id] = @{ status = "sent"; at = (Get-Date).ToString("o"); error = "" }
      Write-Host ("Sent: {0}" -f $it.subject)
    } catch {
      $log[$it.id] = @{ status = "failed"; at = (Get-Date).ToString("o"); error = $_.Exception.Message }
      Write-Host ("Failed: {0} - {1}" -f $it.subject, $_.Exception.Message)
    }
  }
}

$json = $log | ConvertTo-Json -Depth 4
Set-Content -Path $logJson -Value $json -Encoding UTF8
Set-Content -Path $logJs -Value ("window.CI_SENT = " + $json + ";") -Encoding UTF8
