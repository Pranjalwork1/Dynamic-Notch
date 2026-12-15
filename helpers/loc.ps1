$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Devices.Geolocation.Geolocator, Windows.Devices.Geolocation, ContentType = WindowsRuntime] | Out-Null
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$g = New-Object Windows.Devices.Geolocation.Geolocator
$g.DesiredAccuracyInMeters = 1000
$op = $g.GetGeopositionAsync()
$pos = $asTask.MakeGenericMethod([Windows.Devices.Geolocation.Geoposition]).Invoke($null, @($op)).GetAwaiter().GetResult()
if ($pos -and $pos.Coordinate -and $pos.Coordinate.Point) {
  $p = $pos.Coordinate.Point.Position
  @{ lat = $p.Latitude; lon = $p.Longitude; acc = $pos.Coordinate.Accuracy } | ConvertTo-Json -Compress
}
