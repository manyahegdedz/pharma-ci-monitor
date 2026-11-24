<#
  Pharma CI Monitor - email sender
  The dashboard writes one file per email into data\outbox\ (Critical and High news,
  to the recipients of the item's indication). This script sends each file through
  Outlook on this PC - from your own mailbox, no passwords, no server - and deletes
  the file once sent. The dashboard then shows the email as Sent.
  Failures are kept in data\sent-log.json / data\sent-log.js and the file stays for a retry.

  Check first, without sending anything:
     powershell -ExecutionPolicy Bypass -File collector\send-alerts.ps1 -DryRun
  Send now:
     powershell -ExecutionPolicy Bypass -File collector\send-alerts.ps1
  Send automatically every 15 minutes:
     powershell -ExecutionPolicy Bypass -File collector\schedule-alerts.ps1 -Minutes 15
#>
param([switch]$DryRun)

$root    = Split-Path $PSScriptRoot -Parent
$dir     = Join-Path $root "data\outbox"
$logJson = Join-Path $root "data\sent-log.json"
$logJs   = Join-Path $root "data\sent-log.js"

$log = @{}
if (Test-Path $logJson) {
  try { $prev = Get-Content $logJson -Raw -Encoding UTF8 | ConvertFrom-Json; foreach ($p in $prev.PSObject.Properties) { $log[$p.Name] = @{ status = $p.Value.status; at = $p.Value.at; error = $p.Value.error } } } catch { }
}

$files = @(Get-ChildItem -Path $dir -Filter *.json -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime)
if (-not $files.Count) { Write-Host "Nothing to send."; exit 0 }

$items = foreach ($f in $files) {
  try { $j = Get-Content $f.FullName -Raw -Encoding UTF8 | ConvertFrom-Json; [pscustomobject]@{ file = $f.FullName; id = $j.id; to = [string]$j.to; subject = [string]$j.subject; html = [string]$j.html } }
  catch { Write-Host ("Unreadable file skipped: {0}" -f $f.Name) }
}

# probe Outlook in a separate process with a time limit: an Outlook that is still on its first-run
# "Welcome" screen never answers, and the sender must not hang on it
function Test-OutlookReady {
  # ask Outlook for its account count in a separate PowerShell process that is killed after 45 s
  $tmp = [IO.Path]::GetTempFileName()
  $cmd = "try { (New-Object -ComObject Outlook.Application).Session.Accounts.Count | Out-File -Encoding ascii '$tmp' } catch { '-1' | Out-File -Encoding ascii '$tmp' }"
  $p = Start-Process powershell.exe -ArgumentList "-NoProfile -WindowStyle Hidden -Command $cmd" -WindowStyle Hidden -PassThru
  if (-not $p.WaitForExit(45000)) {
    try { $p.Kill() } catch { }
    Remove-Item $tmp -ErrorAction SilentlyContinue
    return "Outlook did not respond - classic Outlook is probably still on its 'Welcome' setup window. Finish signing in there, then try again."
  }
  $n = [int]((Get-Content $tmp -ErrorAction SilentlyContinue | Select-Object -First 1) -as [int]); Remove-Item $tmp -ErrorAction SilentlyContinue
  if ($n -lt 0) { return "Outlook could not be started on this PC." }
  if ($n -lt 1) { return "Classic Outlook has no mail account yet - open classic Outlook and sign in with your work account." }
  return ""
}
$problem = Test-OutlookReady
if ($problem) { Write-Host "$problem Nothing was sent."; exit 0 }

if ($DryRun) {
  Write-Host "Dry run - nothing is sent. $(@($items).Count) email(s) waiting:"
  foreach ($it in $items) { Write-Host (" - '{0}' ({1} recipient(s))" -f $it.subject, (@($it.to -split ';' | Where-Object { $_.Trim() }).Count)) }
  Write-Host "Outlook is ready - sending will work."
  exit 0
}

$ol = $null
try { $ol = New-Object -ComObject Outlook.Application }
catch { Write-Host "Outlook not available: $($_.Exception.Message)" }

foreach ($it in $items) {
  if (-not $ol) { $log[$it.id] = @{ status = "failed"; at = (Get-Date).ToString("o"); error = "Outlook not available on this PC" }; continue }
  try {
    $m = $ol.CreateItem(0)
    $m.To = $it.to
    $m.Subject = $it.subject
    $m.HTMLBody = "<!doctype html><html><body>" + $it.html + "</body></html>"
    $m.Send()
    Remove-Item -LiteralPath $it.file -Force          # gone = sent (the dashboard checks for this)
    $log[$it.id] = @{ status = "sent"; at = (Get-Date).ToString("o"); error = "" }
    Write-Host ("Sent: {0}" -f $it.subject)
  } catch {
    $log[$it.id] = @{ status = "failed"; at = (Get-Date).ToString("o"); error = $_.Exception.Message }
    Write-Host ("Failed: {0} - {1}" -f $it.subject, $_.Exception.Message)
  }
}

$json = $log | ConvertTo-Json -Depth 4
Set-Content -Path $logJson -Value $json -Encoding UTF8
Set-Content -Path $logJs -Value ("window.CI_SENT = " + $json + ";") -Encoding UTF8
