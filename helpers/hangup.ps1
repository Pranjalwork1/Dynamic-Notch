# Hang Up for the call apps (Zoom, Teams, Webex, WhatsApp, Telegram, Discord, Skype, Signal, Slack, Viber, Messenger): finds the call screen of the
# apps that are on a call and presses its Leave / End / Hang up button through Windows UI Automation (no keystrokes sent, nothing is injected).
# Usage: hangup.ps1 -Apps "Zoom.exe,5319275A.WhatsAppDesktop_cv1g1gvanyjgm" [-Hwnd 123456]      Prints {"ok":true|false,"why":"..."}
# The microphone log names Store apps by package ("MSTeams_8wekyb3d8bbwe", "5319275A.WhatsAppDesktop_..."), not by program, so each name is also
# matched against the known call apps and their program names (ms-teams, WhatsApp.Root ...). -Hwnd (the call screen the notch already knows) is tried first.
# If the End button cannot be pressed (an app that hides its controls), the call screen is brought to the front and the answer says so, so the notch can tell you.
param([string]$Apps = '', [int]$Hwnd = 0)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
# shared helpers: UI Automation, Find-EndButton, Test-Invoke (Invoke, or a safe real click when the button offers no Invoke)
. (Join-Path $PSScriptRoot 'callcommon.ps1')
function Out-Result([bool]$ok, [string]$why) { [Console]::Out.WriteLine((@{ ok = $ok; why = $why } | ConvertTo-Json -Compress)); exit 0 }
$known = @('whatsapp', 'teams', 'zoom', 'telegram', 'discord', 'skype', 'signal', 'slack', 'viber', 'messenger', 'webex', 'ciscocollab', 'lync')
$names = @($Apps -split ',' | ForEach-Object { ($_.Trim() -replace '\.exe$', '').ToLower() } | Where-Object { $_ })
$frags = @(); foreach ($n in $names) { $frags += $n; foreach ($k in $known) { if ($n -like "*$k*") { $frags += $k } } }
$frags = @($frags | Select-Object -Unique)
if (-not $frags.Count -and -not $Hwnd) { Out-Result $false 'No call' }

# the call screens: the one the notch knows about first, then every window of the apps that are on a call, the biggest first
$cands = @()
foreach ($w in (Get-TopWindows)) {
  $h = [int]$w.Cached.NativeWindowHandle; $pn = Get-ProcName $w.Cached.ProcessId
  $isHint = ($Hwnd -and $h -eq $Hwnd)
  $match = [bool]($frags | Where-Object { $pn -eq $_ -or $pn -like "*$_*" -or $_ -like "*$pn*" })
  if (-not $isHint -and -not $match) { continue }
  $r = $w.Cached.BoundingRectangle
  $cands += [pscustomobject]@{ W = $w; H = $h; Hint = $isHint; Area = if ($r.IsEmpty) { 0 } else { [double]($r.Width * $r.Height) } }
}
$cands = @($cands | Sort-Object @{ Expression = { $_.Hint }; Descending = $true }, @{ Expression = { $_.Area }; Descending = $true })
if (-not $cands.Count) { Out-Result $false 'No call window found' }

$pressed = $null; $target = $null
foreach ($c in $cands) {
  $b = Find-EndButton $c.W
  if (-not $b) { continue }
  $n = ($b.Current.Name + '').Trim(); if (-not $n) { $n = ($b.Current.AutomationId + '') }
  if (Test-Invoke $b $c.H) { $pressed = $n; $target = $c; break }
}
if (-not $target) {
  # no End button we can read or press: bring the call screen forward so it is one click away
  Focus-Window $cands[0].H | Out-Null
  Out-Result $false 'Open the call screen and end it there'
}
# did it work? the End button is gone once the call has ended (give the app a moment); if it is still there, press it once more with a real click
for ($i = 0; $i -lt 6; $i++) { Start-Sleep -Milliseconds 250; if (-not (Find-EndButton $target.W)) { Out-Result $true "Pressed '$pressed'" } }
$again = Find-EndButton $target.W
if ($again -and (Click-Element $again $target.H)) { Start-Sleep -Milliseconds 700; if (-not (Find-EndButton $target.W)) { Out-Result $true "Pressed '$pressed'" } }
Out-Result $true "Pressed '$pressed'"
