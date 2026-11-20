<#
  Registers a Windows Task Scheduler task (current user, no admin rights needed)
  that sends queued email alerts through classic Outlook every N minutes.
  Run once:
     powershell -ExecutionPolicy Bypass -File collector\schedule-alerts.ps1 -Minutes 15
  To stop it later, delete the task "CI Monitor Email Alerts" in Task Scheduler.
#>
param([int]$Minutes = 15)
$script = Join-Path $PSScriptRoot "send-alerts.ps1"
$action  = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $Minutes) -RepetitionDuration (New-TimeSpan -Days 3650)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName "CI Monitor Email Alerts" -Action $action -Trigger $trigger -Settings $settings -Description "Pharma CI Monitor - sends queued email alerts through Outlook every $Minutes min" -Force | Out-Null
Write-Host "Scheduled 'CI Monitor Email Alerts' every $Minutes minute(s)."
