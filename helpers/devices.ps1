# Reports, every 2 seconds, which audio devices are connected (to announce new headphones) and which apps are using the
# microphone right now (a call). One JSON line each time: {"devices":["Headphones (...)"],"mic":["Zoom.exe"],"micStart":{"Zoom.exe":1760000000000}}
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$base = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone'
$script:starts = @{}
function Get-MicApps {
  $apps = @(); $script:starts = @{}
  $keys = @(Get-ChildItem $base) + @(Get-ChildItem "$base\NonPackaged")
  foreach ($k in $keys) {
    $p = Get-ItemProperty $k.PSPath
    # Windows stamps LastUsedTimeStart when an app opens the mic and sets LastUsedTimeStop to 0 until it lets go.
    if ($null -ne $p.LastUsedTimeStart -and $p.LastUsedTimeStart -gt 0 -and $p.LastUsedTimeStop -eq 0) {
      $n = ($k.PSChildName -replace '#', '\')
      $leaf = [System.IO.Path]::GetFileName($n); $apps += $leaf
      try { $script:starts[$leaf] = [DateTimeOffset]::FromFileTime([int64]$p.LastUsedTimeStart).ToUnixTimeMilliseconds() } catch {}   # when the app opened the microphone: the call's start
    }
  }
  $apps
}
while ($true) {
  $devs = @(Get-PnpDevice -Class AudioEndpoint -Status OK | ForEach-Object { $_.FriendlyName })
  $mic = @(Get-MicApps)
  $o = @{ devices = $devs; mic = $mic; micStart = $script:starts }
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 3)); [Console]::Out.Flush()
  Start-Sleep -Seconds 2
}
