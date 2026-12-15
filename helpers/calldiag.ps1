# Run this by hand WHILE a call is ringing (or during a call) if the notch does not react:
#   powershell -ExecutionPolicy Bypass -File helpers\calldiag.ps1
# It lists every small window of the call apps and of Windows' toast hosts together with the buttons it can see, and what the notch would decide.
. (Join-Path $PSScriptRoot 'callcommon.ps1')
$ErrorActionPreference = 'Continue'
$btnCond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
Write-Host "--- windows the notch looks at (process | size | name | buttons) ---"
foreach ($w in (Get-TopWindows)) {
  $r = $w.Cached.BoundingRectangle; if ($r.IsEmpty) { continue }
  $pn = Get-ProcName $w.Cached.ProcessId
  if (-not ((Get-AppLabel $pn '') -or ($ToastHosts -contains $pn))) { continue }
  $bs = @(); foreach ($b in $w.FindAll($Scope::Descendants, $btnCond)) { $bs += ("'" + ($b.Current.Name + '').Trim() + "'") }
  "{0,-24} {1,4}x{2,-4} {3,-30} buttons: {4}" -f $pn, [int]$r.Width, [int]$r.Height, ('"' + $w.Cached.Name + '"'), ($bs -join ', ')
}
Write-Host "--- what the notch decides ---"
$calls = @(Get-ActiveCalls)
if ($calls.Count) { $calls | ForEach-Object { "ON A CALL: app=$($_.App) name='$($_.Name)' video=$($_.Video) window=$($_.Hwnd)   (a call screen: its End / Hang up button was found)" } } else { "No call screen found (a window of a calling app with an End / Hang up / Leave button)." }
$rings = @(Get-Rings)
if ($rings.Count) { $rings | ForEach-Object { "RINGING: app=$($_.App) name='$($_.Name)' video=$($_.Video) accept=[$((@($_.Accept) | ForEach-Object { $_.Name }) -join ', ')]" } } else { "No ringing call found (a pop-up needs BOTH an Accept and a Decline button, a size of 180-720 x 50-560 and a known call app)." }
