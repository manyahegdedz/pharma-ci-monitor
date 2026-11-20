<#
  Registers a Windows Task Scheduler task (current user, no admin rights needed)
  that runs the collector every N hours. Run once:
     powershell -ExecutionPolicy Bypass -File collector\schedule-task.ps1 -Hours 6
  Remove it later with:
     Unregister-ScheduledTask -TaskName "CI Monitor Collector" -Confirm:$false
#>
param([int]$Hours = 6)
$script = Join-Path $PSScriptRoot "collect.ps1"
$action  = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Hours $Hours) -RepetitionDuration (New-TimeSpan -Days 3650)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName "CI Monitor Collector" -Action $action -Trigger $trigger -Settings $settings -Description "Pharma CI Monitor - collects company newsrooms and RSS feeds every $Hours h" -Force | Out-Null
Write-Host "Scheduled 'CI Monitor Collector' every $Hours hour(s)."
