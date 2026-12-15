$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
$sh = New-Object -ComObject WScript.Shell
$dirs = @("$env:APPDATA\Microsoft\Windows\Start Menu\Programs", "$env:ProgramData\Microsoft\Windows\Start Menu\Programs")
$seen = @{}
$seenTarget = @{}
$out = @()
$skipNames = 'uninstall|readme|help|manual|website|license|release notes|documentation|administrative tools|accessibility|livecaptions|magnify|narrator|on-screen keyboard|voiceaccess|character map|component services|computer management|defragment|disk cleanup|event viewer|iscsi|odbc|performance monitor|print management|recovery|registry|resource monitor|services|system configuration|system information|task scheduler|windows defender|windows memory|powershell|command prompt|run|remote desktop|steps recorder|wordpad|winotch|dynamic notch|adobe offers|language preferences|send to onenote|installer|reset preferences|skinned|cert kit|development kit|module docs'
foreach ($d in $dirs) {
  if (-not (Test-Path $d)) { continue }
  Get-ChildItem $d -Recurse -Filter *.lnk | ForEach-Object {
    $full = $_.FullName
    if ($full -match '\\(Accessibility|Administrative Tools|System Tools|Windows PowerShell|Maintenance|Windows Accessories|Windows Kits)\\') { return }
    $n = $_.BaseName.Trim()
    if (-not $n -or $seen[$n] -or $n -match $skipNames) { return }
    $s = $sh.CreateShortcut($full)
    $t = $s.TargetPath
    if (-not $t -or $t -notmatch '\.exe$' -or -not (Test-Path $t)) { return }
    if ($t -match 'chrome_proxy\.exe|WizDemoLink\.exe|SETLANG\.EXE|ONENOTEM\.EXE|appcertui\.exe') { return }
    if ($t -match '\\Windows\\(System32|SysWOW64|WinSxS)\\' -and $t -notmatch 'explorer\.exe|mspaint\.exe|notepad\.exe|calc\.exe') { return }
    if ($seenTarget[$t.ToLower()]) { return }
    $seen[$n] = $true
    $seenTarget[$t.ToLower()] = $true
    $iconSrc = ''
    if ($s.IconLocation) {
      $p = ($s.IconLocation -split ',')[0].Trim()
      if ($p -and (Test-Path $p)) { $iconSrc = $p }
    }
    if (-not $iconSrc) { $iconSrc = $t }
    $b64 = ''
    try {
      $ic = [System.Drawing.Icon]::ExtractAssociatedIcon($iconSrc)
      if ($ic) {
        $bmp = $ic.ToBitmap()
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $b64 = 'data:image/png;base64,' + [Convert]::ToBase64String($ms.ToArray())
        $ms.Dispose(); $bmp.Dispose(); $ic.Dispose()
      }
    } catch {}
    $out += [pscustomobject]@{ name = $n; target = $t; icon = $b64 }
  }
}
$out = @($out | Sort-Object name | Select-Object -First 60)
$out | ConvertTo-Json -Compress -Depth 2
