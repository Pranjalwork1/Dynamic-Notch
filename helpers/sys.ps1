param([string]$CmdFile)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
public class Audio {
  static IAudioEndpointVolume Vol(int flow) {
    var e = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator; IMMDevice d;
    Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(flow, 1, out d));
    IAudioEndpointVolume v; var g = typeof(IAudioEndpointVolume).GUID;
    Marshal.ThrowExceptionForHR(d.Activate(ref g, 23, 0, out v)); return v;
  }
  public static float GetVol(int flow) { float x; Marshal.ThrowExceptionForHR(Vol(flow).GetMasterVolumeLevelScalar(out x)); return x; }
  public static void SetVol(int flow, float x) { Marshal.ThrowExceptionForHR(Vol(flow).SetMasterVolumeLevelScalar(x, Guid.Empty)); }
  public static bool GetMute(int flow) { bool m; Marshal.ThrowExceptionForHR(Vol(flow).GetMute(out m)); return m; }
  public static void SetMute(int flow, bool m) { Marshal.ThrowExceptionForHR(Vol(flow).SetMute(m, Guid.Empty)); }
}
'@
# Commands (volume, brightness, mic, mute) are picked up every ~120 ms and answered straight away, so the mic
# button, Ctrl+Alt+U and the notch's mute badge all flip instantly. State is also re-sent every 1.5 s.
$lastSent = [DateTime]::MinValue
while ($true) {
  $changed = $false
  if ($CmdFile -and (Test-Path $CmdFile)) {
    $cmds = Get-Content $CmdFile; Remove-Item $CmdFile
    foreach ($c in $cmds) {
      $p = $c.Trim() -split ' '
      try {
        switch ($p[0]) {
          'vol'    { [Audio]::SetVol(0, [float]$p[1] / 100) }
          'mute'   { [Audio]::SetMute(0, -not [Audio]::GetMute(0)) }
          'mic'    { [Audio]::SetMute(1, -not [Audio]::GetMute(1)) }
          'bright' { Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$p[1] } | Out-Null }
        }
      } catch {}
    }
    $changed = $true
  }
  if ($changed -or (([DateTime]::UtcNow - $lastSent).TotalMilliseconds -ge 1500)) {
    $o = @{}
    try { $o.vol = [int][math]::Round([Audio]::GetVol(0) * 100); $o.muted = [Audio]::GetMute(0) } catch {}
    try { $o.micMuted = [Audio]::GetMute(1) } catch {}
    try { $o.bright = [int](Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness } catch {}
    [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush()
    $lastSent = [DateTime]::UtcNow
  }
  Start-Sleep -Milliseconds 120
}
