# Answers, declines or opens a call for the notch.
#   callact.ps1 -Action accept  -Id <ring id> [-Video 1]    presses the pop-up's Accept button, then brings the app's call screen to the front
#   callact.ps1 -Action decline -Id <ring id>               presses Decline
#   callact.ps1 -Action focus   -Apps whatsapp.exe          just brings the app's call screen (or main window) to the front
# Prints {"ok":true|false,"why":"..."}
param([string]$Action = '', [string]$Id = '', [int]$Video = 0, [string]$Apps = '')
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
. (Join-Path $PSScriptRoot 'callcommon.ps1')
function Out-Result([bool]$ok, [string]$why) { [Console]::Out.WriteLine((@{ ok = $ok; why = $why } | ConvertTo-Json -Compress)); exit 0 }

function Show-App([string]$exe, [int]$skip, [int]$waitMs) {
  $until = [DateTime]::Now.AddMilliseconds($waitMs)
  do {
    $w = Find-CallWindow $exe $skip
    if ($w) { return (Focus-Window $w.Cached.NativeWindowHandle) }
    if ($waitMs -le 0) { break }
    Start-Sleep -Milliseconds 300
  } while ([DateTime]::Now -lt $until)
  # no separate call window: fall back to the app's main window
  $name = ($exe -replace '\.exe$', '')
  foreach ($p in (Get-Process | Where-Object { $_.ProcessName -like "*$name*" })) { if ($p.MainWindowHandle -ne 0) { return (Focus-Window ([int]$p.MainWindowHandle)) } }
  return $false
}

if ($Action -eq 'focus') {
  $exe = ($Apps -split ',' | Select-Object -First 1)
  if (-not $exe) { Out-Result $false 'No call' }
  if (Show-App $exe 0 0) { Out-Result $true 'Opened' } else { Out-Result $false 'Could not open the app' }
}

if ($Action -ne 'accept' -and $Action -ne 'decline') { Out-Result $false 'Unknown action' }
$rings = @(Get-Rings)
$ring = $rings | Where-Object { $_.Id -eq $Id } | Select-Object -First 1
$wantExe = ($Apps -split ',' | Select-Object -First 1)
if (-not $ring -and $Id -like 'toast:*' -and $wantExe) {
  # a call seen as a Windows notification: the app's own pop-up (with Accept and Decline we can press) usually follows within a second or two
  for ($i = 0; $i -lt 8 -and -not $ring; $i++) { Start-Sleep -Milliseconds 300; $ring = @(Get-Rings) | Where-Object { $_.Exe -eq $wantExe } | Select-Object -First 1 }
}
if (-not $ring -and $Id -notlike 'toast:*') { $ring = $rings | Where-Object { -not $wantExe -or $_.Exe -eq $wantExe } | Select-Object -First 1 }   # the pop-up may have been rebuilt by the app: take what is ringing now, but only for the same app
if (-not $ring) {
  # no pop-up with buttons we can reach: for Accept bring the app forward so it can be answered there
  if ($Id -like 'toast:*' -and $Action -eq 'accept' -and $wantExe) { if (Show-App $wantExe 0 1500) { Out-Result $false 'Answer in the app' } }
  Out-Result $false 'The call is no longer ringing'
}
if ($ring.Weak) {   # buttons not readable: bring the pop-up itself to the front so the button can be pressed there
  Focus-Window $ring.Hwnd | Out-Null; Out-Result $false 'Answer in the app'
}

# Press, then check the pop-up really went away (some apps ignore Invoke); if it is still there, press once more with a real click.
function Wait-Gone([string]$id, [int]$ms) {
  $until = [DateTime]::Now.AddMilliseconds($ms)
  do { Start-Sleep -Milliseconds 250; if (-not (@(Get-Rings) | Where-Object { $_.Id -eq $id })) { return $true } } while ([DateTime]::Now -lt $until)
  return $false
}
if ($Action -eq 'decline') {
  if (-not (Test-Invoke $ring.Decline $ring.Hwnd)) { Out-Result $false 'Could not press Decline' }
  if (-not (Wait-Gone $ring.Id 1500)) { Click-Element $ring.Decline $ring.Hwnd | Out-Null; if (-not (Wait-Gone $ring.Id 1200)) { Out-Result $false 'Could not decline' } }
  Out-Result $true 'Declined'
}
$pick = Pick-Accept $ring ($Video -eq 1)
if (-not (Test-Invoke $pick.El $ring.Hwnd)) { Out-Result $false 'Could not press Accept' }
if (-not (Wait-Gone $ring.Id 1500)) { Click-Element $pick.El $ring.Hwnd | Out-Null; if (-not (Wait-Gone $ring.Id 1200)) { Out-Result $false 'Could not answer' } }
# the call screen opens a moment after answering: wait for it (up to 4 s), then bring it forward
$shown = Show-App $ring.Exe $ring.Hwnd 4000
Out-Result $true ($(if ($shown) { "Answered with '$($pick.Name)'" } else { "Answered, but the call screen did not come forward" }))
