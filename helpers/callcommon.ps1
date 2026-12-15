# Shared by calls.ps1 (watches for a ringing call) and callact.ps1 (Accept / Decline / bring the app to the front).
# Everything goes through Windows UI Automation: we look at the small call pop-up a calling app (or Windows itself, for a toast) puts on screen,
# read who is calling, and press its own Accept / Decline button. No keystrokes are sent and nothing is injected into the app.
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
Add-Type @"
using System;
using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)] public struct CallPt { public int X; public int Y; }
public static class CallWin {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out CallPt p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
}
"@

$AE = [System.Windows.Automation.AutomationElement]
$Scope = [System.Windows.Automation.TreeScope]
# process-name fragment -> what the notch calls the app
$KnownApps = [ordered]@{
  'whatsapp' = 'WhatsApp'; 'teams' = 'Microsoft Teams'; 'zoom' = 'Zoom'; 'telegram' = 'Telegram'; 'discord' = 'Discord'; 'skype' = 'Skype'
  'signal' = 'Signal'; 'slack' = 'Slack'; 'viber' = 'Viber'; 'messenger' = 'Messenger'; 'webex' = 'Webex'; 'ciscocollab' = 'Webex'; 'lync' = 'Skype for Business'
}
# Windows itself shows a call as a toast when the app is in the background (and for apps whose own pop-up we can't see)
$ToastHosts = @('shellexperiencehost', 'shellhost', 'explorer', 'applicationframehost', 'startmenuexperiencehost', 'searchhost')
$AcceptRx = '(?i)^\s*(accept|answer|pick up)\b'
$DeclineRx = '(?i)^\s*(decline|reject|refuse|ignore|dismiss call)\b'
$EndRx = '(?i)^\s*(hang[- ]?up|leave|leave (the )?(call|meeting)|end|end[- ]?(the )?(voice |video )?(call|meeting)|end for all|cancel call)\s*$'
$EndIdRx = '(?i)^(hang[-_ ]?up|end[-_ ]?call|leave[-_ ]?call|cancel[-_ ]?call)$'
# What an app shows while YOU are calling (so it is not a call coming in): "Calling...", "Ringing", "Connecting"
$OutgoingRx = '(?i)^\s*(calling|ringing|connecting|dialing|dialling|waiting)\b[\s.\u2026]*$'
$GenericRx = '(?i)(incoming|ringing|is calling|calling|connecting|dialing|dialling|voice call|video call|audio call|group call|accept|decline|answer|reject|ignore|notification|end-to-end|encrypted|reconnecting|on hold|^muted?$|speaker|camera|microphone|^call$|^video$|^audio$|^voice$)'

$script:pidNames = @{}
function Get-ProcName([int]$id) {
  if (-not $script:pidNames.ContainsKey($id)) { $script:pidNames[$id] = ((Get-Process -Id $id -ErrorAction SilentlyContinue).ProcessName + '').ToLower() }
  $script:pidNames[$id]
}
function Get-AppLabel([string]$procName, [string]$text) {
  foreach ($k in $KnownApps.Keys) { if ($procName -like "*$k*") { return $KnownApps[$k] } }
  if ($text) { foreach ($k in $KnownApps.Keys) { if ($text -match "(?i)$k") { return $KnownApps[$k] } } }
  return ''
}
function Get-TopWindows {
  $cr = New-Object System.Windows.Automation.CacheRequest
  foreach ($p in @($AE::ProcessIdProperty, $AE::BoundingRectangleProperty, $AE::NameProperty, $AE::ClassNameProperty, $AE::NativeWindowHandleProperty)) { $cr.Add($p) }
  $tok = $cr.Activate()
  try { $AE::RootElement.FindAll($Scope::Children, [System.Windows.Automation.Condition]::TrueCondition) } finally { $tok.Dispose() }
}
# Presses a control: UI Automation's Invoke first; if the control does not offer it (some web-based pop-ups don't), a real mouse click on its centre.
# A click is never sent blind: a minimised or hidden window reports a rectangle far off screen, and a click there would land on whatever sits in the corner
# (the notch itself, for one). So the window is brought forward first, and the click only goes out if the button really is what is under that point.
function Click-Element($el, [int]$hwnd = 0) {
  if ($hwnd) { Focus-Window $hwnd | Out-Null; Start-Sleep -Milliseconds 180 }
  $r = $el.Current.BoundingRectangle
  if ($r.IsEmpty -or $r.Width -lt 4 -or $r.Height -lt 4) { return $false }
  $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
  $vx = [CallWin]::GetSystemMetrics(76); $vy = [CallWin]::GetSystemMetrics(77); $vw = [CallWin]::GetSystemMetrics(78); $vh = [CallWin]::GetSystemMetrics(79)
  if ($x -lt $vx -or $x -ge ($vx + $vw) -or $y -lt $vy -or $y -ge ($vy + $vh)) { return $false }
  $hit = $null; try { $hit = $AE::FromPoint((New-Object System.Windows.Point($x, $y))) } catch {}
  if ($hit -and $hit.Current.ProcessId -ne $el.Current.ProcessId) { return $false }   # something else is in front of it
  $pt = New-Object CallPt; [CallWin]::GetCursorPos([ref]$pt) | Out-Null
  [CallWin]::SetCursorPos($x, $y) | Out-Null; Start-Sleep -Milliseconds 60
  [CallWin]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [CallWin]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60; [CallWin]::SetCursorPos($pt.X, $pt.Y) | Out-Null
  return $true
}
function Test-Invoke($el, [int]$hwnd = 0) {
  $pat = $null
  if ($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pat)) { try { $pat.Invoke(); return $true } catch {} }
  return (Click-Element $el $hwnd)
}
# Is this app using the microphone right now? (a call that has been answered does; one that is still ringing does not)
function Test-MicBusy([string]$frag) {
  $base = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone'
  foreach ($k in (@(Get-ChildItem $base) + @(Get-ChildItem "$base\NonPackaged"))) {
    if ($k.PSChildName -notlike "*$frag*") { continue }
    $p = Get-ItemProperty $k.PSPath
    if ($null -ne $p.LastUsedTimeStart -and $p.LastUsedTimeStart -gt 0 -and $p.LastUsedTimeStop -eq 0) { return $true }
  }
  return $false
}

# Every call that is ringing right now. A pop-up counts only when it has both an Accept and a Decline button,
# so a cookie banner or a meeting reminder never looks like a call.
function Get-Rings {
  $btnCond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  $txtCond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text)
  $found = @()
  foreach ($w in (Get-TopWindows)) {
    $r = $w.Cached.BoundingRectangle
    if ($r.IsEmpty -or $r.Width -lt 180 -or $r.Width -gt 720 -or $r.Height -lt 50 -or $r.Height -gt 560) { continue }   # a call pop-up is small; the app's main window is not
    $pn = Get-ProcName $w.Cached.ProcessId
    $label = Get-AppLabel $pn ''
    $toast = $ToastHosts -contains $pn
    if (-not $label -and -not $toast) { continue }
    $accept = @(); $decline = $null
    foreach ($b in $w.FindAll($Scope::Descendants, $btnCond)) {
      $n = ($b.Current.Name + '').Trim()
      if ($n -match $AcceptRx) { $accept += [pscustomobject]@{ El = $b; Name = $n } }
      elseif ($n -match $DeclineRx -and -not $decline) { $decline = $b }
    }
    if (-not $accept.Count -or -not $decline) {
      # Buttons not readable (a web-based pop-up that hides its controls): a small always-on-top window of a call app, with no End / Leave button on it,
      # while that app is not on the microphone, is a call that is ringing. Answering it then means bringing it forward for you.
      if ($toast -or -not $label) { continue }
      $ex = [CallWin]::GetWindowLong([IntPtr]$w.Cached.NativeWindowHandle, -20)
      if (-not ($ex -band 0x8) -or -not [CallWin]::IsWindowVisible([IntPtr]$w.Cached.NativeWindowHandle)) { continue }   # WS_EX_TOPMOST
      $ending = $false; foreach ($b in $w.FindAll($Scope::Descendants, $btnCond)) { if ((($b.Current.Name + '').Trim()) -match $EndRx) { $ending = $true; break } }
      if ($ending -or (Test-MicBusy ($pn -replace '\.exe$', ''))) { continue }
      $wtexts = @(); foreach ($t in $w.FindAll($Scope::Descendants, $txtCond)) { $x = ($t.Current.Name + '').Trim(); if ($x) { $wtexts += $x } }
      if ($wtexts | Where-Object { $_ -match $OutgoingRx }) { continue }   # "Calling..." / "Ringing": that is YOUR call going out, not one coming in
      $wname = ''; foreach ($x in $wtexts) { if ($x -match '^(.{1,60}?)\s+is calling') { $wname = $Matches[1]; break }; if ($x.Length -le 60 -and $x -notmatch $GenericRx -and $x -ne $label -and $x -notmatch '^\d{1,2}:\d{2}') { $wname = $x; break } }
      $found += [pscustomobject]@{ Id = "$($w.Cached.ProcessId):$($w.Cached.NativeWindowHandle):weak"; Pid = $w.Cached.ProcessId; Hwnd = $w.Cached.NativeWindowHandle; Exe = "$pn.exe"; App = $label; Name = $wname
        Video = [bool](($wtexts + @($w.Cached.Name)) | Where-Object { $_ -match '(?i)video' }); Accept = @(); Decline = $null; Weak = $true }
      continue
    }
    $texts = @(); foreach ($t in $w.FindAll($Scope::Descendants, $txtCond)) { $s = ($t.Current.Name + '').Trim(); if ($s) { $texts += $s } }
    if (-not $label) { $label = Get-AppLabel '' ($texts -join ' '); if (-not $label) { continue } }   # a toast must name one of the calling apps
    $name = ''
    foreach ($s in $texts) {
      if ($s -match '^(.{1,60}?)\s+is calling') { $name = $Matches[1]; break }
      if ($s.Length -le 60 -and $s -notmatch $GenericRx -and $s -ne $label -and $s -notmatch '^\d{1,2}:\d{2}') { $name = $s; break }
    }
    $video = [bool](($texts + @($w.Cached.Name)) | Where-Object { $_ -match '(?i)video' })
    $found += [pscustomobject]@{
      Id = "$($w.Cached.ProcessId):$($w.Cached.NativeWindowHandle):$($decline.Current.AutomationId)"; Pid = $w.Cached.ProcessId; Hwnd = $w.Cached.NativeWindowHandle
      Exe = "$pn.exe"; App = $label; Name = $name; Video = $video; Accept = $accept; Decline = $decline
    }
  }
  $found
}
# The End / Hang up / Leave button of a call screen (by its name, or by its AutomationId when the name is an icon), or $null.
function Find-EndButton($w) {
  $btnCond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  foreach ($b in $w.FindAll($Scope::Descendants, $btnCond)) {
    if ((($b.Current.Name + '').Trim()) -match $EndRx) { return $b }
    if ((($b.Current.AutomationId + '').Trim()) -match $EndIdRx) { return $b }
  }
  return $null
}
# Who a call screen or pop-up is about: "Mom is calling" or the first short line that is not a label, a status or a clock.
function Get-CallerName($texts, [string]$label) {
  foreach ($s in $texts) { if ($s -match '^(.{1,60}?)\s+is calling') { return $Matches[1] } }
  foreach ($s in $texts) { if ($s.Length -le 60 -and $s -notmatch $GenericRx -and $s -ne $label -and $s -notmatch '^\d{1,2}:\d{2}') { return $s } }
  return ''
}
# A call that is going on, whether you answered it or placed it: a window of a calling app that has an End / Hang up button.
# (A ringing pop-up has Accept and Decline instead, so the two never mix.) Who it is with is read once per window and remembered.
$script:callNames = @{}
function Get-ActiveCalls {
  $txtCond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text)
  $found = @()
  foreach ($w in (Get-TopWindows)) {
    $r = $w.Cached.BoundingRectangle
    if ($r.IsEmpty -or $r.Width -lt 160 -or $r.Height -lt 100 -or $r.X -lt -10000) { continue }   # minimised windows report a rectangle far off screen
    $pn = Get-ProcName $w.Cached.ProcessId; $label = Get-AppLabel $pn ''
    if (-not $label) { continue }
    if (-not (Find-EndButton $w)) { continue }
    $hwnd = $w.Cached.NativeWindowHandle; $id = "$($w.Cached.ProcessId):$($hwnd):active"
    if (-not $script:callNames.ContainsKey($id)) {
      $texts = @(); foreach ($t in $w.FindAll($Scope::Descendants, $txtCond)) { $x = ($t.Current.Name + '').Trim(); if ($x) { $texts += $x } }
      $script:callNames[$id] = @{ Name = (Get-CallerName $texts $label); Video = [bool](($texts + @($w.Cached.Name)) | Where-Object { $_ -match '(?i)video' }) }
    }
    $found += [pscustomobject]@{ Id = $id; Pid = $w.Cached.ProcessId; Hwnd = $hwnd; Exe = "$pn.exe"; App = $label; Name = $script:callNames[$id].Name; Video = $script:callNames[$id].Video }
  }
  $found
}
function Pick-Accept($ring, [bool]$video) {
  $m = if ($video) { $ring.Accept | Where-Object { $_.Name -match '(?i)video' } | Select-Object -First 1 } else { $ring.Accept | Where-Object { $_.Name -notmatch '(?i)video' } | Select-Object -First 1 }
  if (-not $m) { $m = $ring.Accept | Select-Object -First 1 }
  $m
}

# Brings a window to the front even though Windows normally stops background programs from doing that:
# borrow the input queue of whatever has focus for a moment.
function Focus-Window([int]$hwnd) {
  if (-not $hwnd) { return $false }
  $h = [IntPtr]$hwnd
  if ([CallWin]::IsIconic($h)) { [CallWin]::ShowWindow($h, 9) | Out-Null }   # SW_RESTORE
  $fg = [CallWin]::GetForegroundWindow(); $dummy = [uint32]0
  $t1 = [CallWin]::GetWindowThreadProcessId($fg, [ref]$dummy); $t2 = [CallWin]::GetCurrentThreadId()
  if ($t1 -ne $t2) { [CallWin]::AttachThreadInput($t2, $t1, $true) | Out-Null }
  [CallWin]::BringWindowToTop($h) | Out-Null; $ok = [CallWin]::SetForegroundWindow($h)
  if ($t1 -ne $t2) { [CallWin]::AttachThreadInput($t2, $t1, $false) | Out-Null }
  return $ok
}
# The window of an app that has the call screen: the one with an End / Hang up button, else the biggest one. $skipHwnd = the ringing pop-up itself.
function Find-CallWindow([string]$exe, [int]$skipHwnd) {
  $name = ($exe -replace '\.exe$', '').ToLower(); if (-not $name) { return $null }
  $btnCond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  $best = $null; $bestArea = 0
  foreach ($w in (Get-TopWindows)) {
    if ($w.Cached.NativeWindowHandle -eq $skipHwnd) { continue }
    $pn = Get-ProcName $w.Cached.ProcessId; if ($pn -ne $name -and $pn -notlike "*$name*" -and $name -notlike "*$pn*") { continue }
    $r = $w.Cached.BoundingRectangle; if ($r.IsEmpty -or $r.Width -lt 200 -or $r.Height -lt 120) { continue }
    foreach ($b in $w.FindAll($Scope::Descendants, $btnCond)) { if ((($b.Current.Name + '').Trim()) -match $EndRx) { return $w } }
    if ($r.Width * $r.Height -gt $bestArea) { $best = $w; $bestArea = $r.Width * $r.Height }
  }
  $best
}
