param([string]$CmdFile)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinMediaFallback {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void SendMediaKey(byte vk) {
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
  }
}
"@ -ErrorAction SilentlyContinue
function Invoke-MediaFallback([string]$cmd, [string]$appId) {
  $id = ($appId + '').ToLowerInvariant()
  $procName = $null
  if ($id -match 'brave') { $procName = 'brave' }
  elseif ($id -match 'chrome') { $procName = 'chrome' }
  elseif ($id -match 'edge') { $procName = 'msedge' }
  elseif ($id -match 'firefox') { $procName = 'firefox' }
  elseif ($id -match 'opera') { $procName = 'opera' }
  elseif ($id -match 'vivaldi') { $procName = 'vivaldi' }
  if ($procName) {
    $proc = Get-Process -Name $procName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
    if ($proc) {
      [void][WinMediaFallback]::SetForegroundWindow($proc.MainWindowHandle)
      Start-Sleep -Milliseconds 90
      if ($cmd -eq 'next') { [System.Windows.Forms.SendKeys]::SendWait('+n'); return }
      if ($cmd -eq 'prev') { [System.Windows.Forms.SendKeys]::SendWait('+p'); return }
    }
  }
  if ($cmd -eq 'next') { [WinMediaFallback]::SendMediaKey(0xB0) }
  elseif ($cmd -eq 'prev') { [WinMediaFallback]::SendMediaKey(0xB1) }
}
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
[void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$mgrT = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$propT = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
$mgr = Await ($mgrT::RequestAsync()) $mgrT
function Invoke-SeekFallback([double]$deltaSec, [string]$appId) {
  $id = ($appId + '').ToLowerInvariant()
  $procName = $null
  if ($id -match 'brave') { $procName = 'brave' }
  elseif ($id -match 'chrome') { $procName = 'chrome' }
  elseif ($id -match 'edge') { $procName = 'msedge' }
  elseif ($id -match 'firefox') { $procName = 'firefox' }
  elseif ($id -match 'opera') { $procName = 'opera' }
  elseif ($id -match 'vivaldi') { $procName = 'vivaldi' }
  if (-not $procName) { return }
  $proc = Get-Process -Name $procName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
  if (-not $proc) { return }
  [void][WinMediaFallback]::SetForegroundWindow($proc.MainWindowHandle)
  Start-Sleep -Milliseconds 80
  $abs = [Math]::Abs($deltaSec)
  if ($abs -lt 1.0) { return }
  $tens = [int][Math]::Floor($abs / 10.0)
  $rem = $abs - ($tens * 10.0)
  $fives = [int][Math]::Round($rem / 5.0)
  if ($tens -gt 30) { $tens = 30 }
  $k10 = if ($deltaSec -ge 0) { 'l' } else { 'j' }
  $k5 = if ($deltaSec -ge 0) { '{RIGHT}' } else { '{LEFT}' }
  $keys = ($k10 * $tens) + ($k5 * $fives)
  if ($keys) { [System.Windows.Forms.SendKeys]::SendWait($keys) }
}
while ($true) {
  $s = $mgr.GetCurrentSession()
  # Command file holds "toggle", "next", "prev", or "seek|<sec>", optionally "|<app id>" to target one player.
  if ($CmdFile -and (Test-Path $CmdFile)) {
    $c = (Get-Content $CmdFile -Raw).Trim(); Remove-Item $CmdFile
    $parts = $c -split '\|', 2
    if ($parts[0] -eq 'seek') {
      $rest = if ($parts.Count -gt 1) { $parts[1] -split '\|', 2 } else { @() }
      $sec = 0.0
      if ($rest.Count -ge 1 -and [double]::TryParse($rest[0], [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$sec)) {
        $target = $s
        if ($rest.Count -gt 1 -and $rest[1]) {
          foreach ($x in $mgr.GetSessions()) { if ($x.SourceAppUserModelId -eq $rest[1]) { $target = $x } }
        }
        if ($target) {
          $tl0 = $target.GetTimelineProperties()
          $curPos = $tl0.Position.TotalSeconds
          if ($target.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing' -and $tl0.LastUpdatedTime.Year -gt 2000) {
            $el0 = ([DateTimeOffset]::UtcNow - $tl0.LastUpdatedTime).TotalSeconds
            if ($el0 -gt 0) { $curPos += $el0 }
          }
          $ticks = $tl0.StartTime.Ticks + [int64][Math]::Max(0, $sec * 10000000)
          $ok = Await ($target.TryChangePlaybackPositionAsync($ticks)) ([bool])
          if (-not $ok) { Invoke-SeekFallback ($sec - $curPos) $target.SourceAppUserModelId }
        }
      }
    } else {
      $target = $s
      if ($parts.Count -gt 1 -and $parts[1]) {
        foreach ($x in $mgr.GetSessions()) { if ($x.SourceAppUserModelId -eq $parts[1]) { $target = $x } }
      }
      if ($target) {
        if ($parts[0] -eq 'toggle') {
          $ok = Await ($target.TryTogglePlayPauseAsync()) ([bool])
          if (-not $ok) {
            $isPlay = ($target.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing')
            if ($isPlay) { [void](Await ($target.TryPauseAsync()) ([bool])) }
            else { [void](Await ($target.TryPlayAsync()) ([bool])) }
          }
        }
        if ($parts[0] -eq 'next') {
          $ok = Await ($target.TrySkipNextAsync()) ([bool])
          if (-not $ok) { Invoke-MediaFallback 'next' $target.SourceAppUserModelId }
        }
        if ($parts[0] -eq 'prev') {
          $ok = Await ($target.TrySkipPreviousAsync()) ([bool])
          if (-not $ok) { Invoke-MediaFallback 'prev' $target.SourceAppUserModelId }
        }
      }
    }
  }
  # Report every player that is running, not just the system's current one.
  $list = @()
  foreach ($x in $mgr.GetSessions()) {
    $p = Await ($x.TryGetMediaPropertiesAsync()) $propT
    $tl = $x.GetTimelineProperties()
    $playing = ($x.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing')
    if (-not $p.Title -and -not $playing) { continue }
    $pos = $tl.Position.TotalSeconds
    $end = $tl.EndTime.TotalSeconds
    if ($playing -and $tl.LastUpdatedTime.Year -gt 2000) {
      $elapsed = ([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalSeconds
      if ($elapsed -gt 0) { $pos = $pos + $elapsed }
      if ($end -gt 0 -and $pos -gt $end) { $pos = $end }
    }
    if ($pos -lt 0) { $pos = 0 }
    $list += @{ id = $x.SourceAppUserModelId; title = $p.Title; artist = $p.Artist; playing = $playing
                pos = $pos; end = $end }
  }
  $cur = $null; if ($s) { $cur = $s.SourceAppUserModelId }
  $o = @{ active = ($list.Count -gt 0); sessions = $list; current = $cur }
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $o -Compress -Depth 4)); [Console]::Out.Flush()
  for ($i = 0; $i -lt 10; $i++) {
    if ($CmdFile -and (Test-Path $CmdFile)) { break }
    Start-Sleep -Milliseconds 70
  }
}
