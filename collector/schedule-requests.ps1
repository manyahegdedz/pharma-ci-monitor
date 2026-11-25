<#
  Registers "CI Monitor Run Requests" (current user, no admin rights needed): every minute it checks
  whether the dashboard's "Run collector" button left a request and, if so, starts the collector.
  It does nothing (and exits at once) when there is no request.
     powershell -ExecutionPolicy Bypass -File collector\schedule-requests.ps1
  Remove it later with:
     Unregister-ScheduledTask -TaskName "CI Monitor Run Requests" -Confirm:$false
#>
$script = Join-Path $PSScriptRoot "run-requests.ps1"
$action  = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1) -RepetitionDuration (New-TimeSpan -Days 3650)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 2) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "CI Monitor Run Requests" -Action $action -Trigger $trigger -Settings $settings -Description "Pharma CI Monitor - starts the collector when the dashboard's Run collector button is pressed" -Force | Out-Null
Write-Host "Scheduled 'CI Monitor Run Requests' every minute."
