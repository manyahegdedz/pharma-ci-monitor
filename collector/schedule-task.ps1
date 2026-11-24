<#
  Registers a Windows Task Scheduler task (current user, no admin rights needed)
  that runs the collector on a repeating schedule. Run once:
     powershell -ExecutionPolicy Bypass -File collector\schedule-task.ps1 -Minutes 15
  (or -Hours 2). Remove it later with:
     Unregister-ScheduledTask -TaskName "CI Monitor Collector" -Confirm:$false
#>
param([int]$Hours = 0, [int]$Minutes = 15)
$every = if ($Hours -gt 0) { New-TimeSpan -Hours $Hours } else { New-TimeSpan -Minutes $Minutes }
$label = if ($Hours -gt 0) { "$Hours hour(s)" } else { "$Minutes minute(s)" }
$script = Join-Path $PSScriptRoot "collect.ps1"
$action  = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval $every -RepetitionDuration (New-TimeSpan -Days 3650)
# a run that is still going when the next one is due is not doubled up
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 45) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "CI Monitor Collector" -Action $action -Trigger $trigger -Settings $settings -Description "Pharma CI Monitor - collects company newsrooms, regulators, wires and feeds every $label" -Force | Out-Null
Write-Host "Scheduled 'CI Monitor Collector' every $label."
