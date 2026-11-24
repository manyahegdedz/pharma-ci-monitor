<#
  Registers a Windows Task Scheduler task (current user, no admin rights needed)
  that runs the collector. Run once:
     powershell -ExecutionPolicy Bypass -File collector\schedule-task.ps1
  Default: twice a day, at 07:30 and 19:30 (so the 08:00 daily digest has fresh news).
  Other times:  -Times "06:00","18:00"     Repeating instead:  -Hours 2  or  -Minutes 15
  Remove it later with:
     Unregister-ScheduledTask -TaskName "CI Monitor Collector" -Confirm:$false
#>
param([int]$Hours = 0, [int]$Minutes = 0, [string[]]$Times = @("07:30", "19:30"))
$script = Join-Path $PSScriptRoot "collect.ps1"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
if ($Hours -gt 0 -or $Minutes -gt 0) {
  $every = if ($Hours -gt 0) { New-TimeSpan -Hours $Hours } else { New-TimeSpan -Minutes $Minutes }
  $label = if ($Hours -gt 0) { "every $Hours hour(s)" } else { "every $Minutes minute(s)" }
  $trigger = @(New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval $every -RepetitionDuration (New-TimeSpan -Days 3650))
} else {
  $label = "daily at " + ($Times -join " and ")
  $trigger = @($Times | ForEach-Object { New-ScheduledTaskTrigger -Daily -At $_ })
}
# a run that is still going when the next one is due is not doubled up; a run missed while the PC was off starts when it is back on
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 45) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "CI Monitor Collector" -Action $action -Trigger $trigger -Settings $settings -Description "Pharma CI Monitor - collects company newsrooms, regulators, wires and feeds $label" -Force | Out-Null
Write-Host "Scheduled 'CI Monitor Collector' $label."
