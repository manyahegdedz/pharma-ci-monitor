<#
  Pharma CI Monitor - "Run collector" requests from the dashboard
  The dashboard cannot start programs, so its "Run collector" button leaves a small file,
  data\requests\run-collector.json. This script (run every minute by the task
  "CI Monitor Run Requests") removes the file and starts the collector once.
  A request is ignored while a collector run is already going.
  Register the task (current user, no admin rights needed):
     powershell -ExecutionPolicy Bypass -File collector\schedule-requests.ps1
#>
$root = Split-Path $PSScriptRoot -Parent
$req  = Join-Path $root "data\requests\run-collector.json"
if (-not (Test-Path -LiteralPath $req)) { exit 0 }
Remove-Item -LiteralPath $req -Force -ErrorAction SilentlyContinue
$status = Join-Path $root "data\requests\status.js"
$task = Get-ScheduledTask -TaskName "CI Monitor Collector" -ErrorAction SilentlyContinue
if ($task -and $task.State -eq "Running") { $note = "already running" }
elseif ($task) { Start-ScheduledTask -TaskName "CI Monitor Collector"; $note = "started" }
else { Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$(Join-Path $PSScriptRoot 'collect.ps1')`"" -WindowStyle Hidden; $note = "started" }
Set-Content -LiteralPath $status -Encoding UTF8 -Value ("window.CI_RUNREQ = " + (@{ at = (Get-Date).ToString("o"); result = $note } | ConvertTo-Json -Compress) + ";")
