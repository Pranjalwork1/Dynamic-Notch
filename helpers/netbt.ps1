param(
  [Parameter(Mandatory=$true)][string]$Action,
  [string]$Target = ''
)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Get-BtRadio {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime] | Out-Null
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  $t = $asTask.MakeGenericMethod([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]).Invoke($null, @([Windows.Devices.Radios.Radio]::GetRadiosAsync()))
  $radios = $t.GetAwaiter().GetResult()
  return ($radios | Where-Object { $_.Kind -eq 'Bluetooth' } | Select-Object -First 1)
}

function Get-BtDevices {
  $audioOk = @(Get-PnpDevice -Class AudioEndpoint -Status OK | ForEach-Object { $_.FriendlyName })
  $devs = Get-PnpDevice -Class Bluetooth | Where-Object {
    $_.InstanceId -match '^BTHENUM\\DEV_' -and $_.FriendlyName -and $_.FriendlyName -notmatch 'Enumerator|Adapter|Radio|LE Generic|Protocol|Transport|Service'
  }
  $seen = @{}
  $list = @()
  foreach ($d in $devs) {
    $n = $d.FriendlyName.Trim()
    if ($seen[$n]) { continue }
    $seen[$n] = $true
    $conn = ($d.Status -eq 'OK') -and (($audioOk | Where-Object { $_ -like "*$n*" }).Count -gt 0 -or $d.Present)
    $list += @{ name = $n; id = $d.InstanceId; connected = [bool]$conn }
  }
  return ,$list
}

switch ($Action) {
  'bt-status' {
    $r = Get-BtRadio
    $enabled = if ($r) { $r.State -eq 'On' } else { $false }
    $devs = if ($enabled) { Get-BtDevices } else { @() }
    @{ ok = $true; enabled = $enabled; devices = $devs } | ConvertTo-Json -Compress -Depth 3
  }
  'bt-toggle' {
    $r = Get-BtRadio
    if (-not $r) { @{ ok = $false; msg = 'No Bluetooth radio found' } | ConvertTo-Json -Compress; break }
    $want = if ($Target -eq 'on') { [Windows.Devices.Radios.RadioState]::On } elseif ($Target -eq 'off') { [Windows.Devices.Radios.RadioState]::Off } else {
      if ($r.State -eq 'On') { [Windows.Devices.Radios.RadioState]::Off } else { [Windows.Devices.Radios.RadioState]::On }
    }
    $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
    $op = $r.SetStateAsync($want)
    $res = $asTask.MakeGenericMethod([Windows.Devices.Radios.RadioAccessStatus]).Invoke($null, @($op)).GetAwaiter().GetResult()
    @{ ok = ($res -eq 'Allowed'); enabled = ($want -eq 'On'); status = "$res" } | ConvertTo-Json -Compress
  }
  'wifi-scan' {
    $iface = (& netsh wlan show interfaces 2>$null) -join "`n"
    $curSsid = ''; $curSig = 0
    if ($iface -match '(?m)^\s*SSID\s*:\s*(.+)$') { $curSsid = $Matches[1].Trim() }
    if ($iface -match 'Signal\s*:\s*(\d+)%') { $curSig = [int]$Matches[1] }
    $raw = (& netsh wlan show networks mode=bssid 2>$null) -join "`n"
    $blocks = $raw -split '(?m)^SSID\s+\d+\s*:'
    $map = @{}
    foreach ($b in $blocks | Select-Object -Skip 1) {
      $lines = $b -split "`r?`n"
      $ssid = ($lines[0]).Trim()
      if (-not $ssid) { continue }
      $sig = 0; $auth = ''
      if ($b -match 'Signal\s*:\s*(\d+)%') { $sig = [int]$Matches[1] }
      if ($b -match 'Authentication\s*:\s*(.+)') { $auth = $Matches[1].Trim() }
      $sec = -not ($auth -match 'Open')
      if (-not $map.ContainsKey($ssid) -or $sig -gt $map[$ssid].signal) {
        $map[$ssid] = @{ ssid = $ssid; signal = $sig; auth = $auth; secured = $sec; connected = ($ssid -eq $curSsid) }
      }
    }
    if ($curSsid -and -not $map.ContainsKey($curSsid)) {
      $map[$curSsid] = @{ ssid = $curSsid; signal = $curSig; auth = ''; secured = $true; connected = $true }
    }
    $nets = @($map.Values | Sort-Object -Property @{Expression='connected';Descending=$true}, @{Expression='signal';Descending=$true})
    $connObj = if ($curSsid) { @{ ssid = $curSsid; signal = $curSig } } else { $null }
    @{ ok = $true; connected = $connObj; networks = $nets } | ConvertTo-Json -Compress -Depth 3
  }
  'wifi-connect' {
    if (-not $Target) { @{ ok = $false; msg = 'No network specified' } | ConvertTo-Json -Compress; break }
    $out = (& netsh wlan connect name="$Target" 2>&1) -join ' '
    if ($LASTEXITCODE -eq 0) {
      @{ ok = $true; msg = "Connecting to $Target" } | ConvertTo-Json -Compress
    } else {
      $needProf = ($out -match 'no profile|not found|does not exist')
      @{ ok = $false; needProfile = $needProf; msg = $out.Trim() } | ConvertTo-Json -Compress
    }
  }
  'wifi-disconnect' {
    $out = (& netsh wlan disconnect 2>&1) -join ' '
    @{ ok = ($LASTEXITCODE -eq 0); msg = $out.Trim() } | ConvertTo-Json -Compress
  }
  default {
    @{ ok = $false; msg = 'Unknown action' } | ConvertTo-Json -Compress
  }
}
