# Sees an incoming call the way Windows itself does: through the notification centre (Windows.UI.Notifications.Management.UserNotificationListener).
# A call app that is in the background announces a call with a Windows notification, even when its own pop-up cannot be read.
# Prints one JSON line whenever things change: {"ring":{"id":"toast:12","app":"WhatsApp","exe":"whatsapp.exe","name":"Mom","video":false}} or {"ring":null}
# and {"access":"allowed|denied|unsupported"}: if it says denied, turn on Settings > Privacy & security > Notifications > "Let apps access your notifications" (Windows 10: Notifications).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
function Out-Json($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 4)); [Console]::Out.Flush() }
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.UI.Notifications.NotificationKinds, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.UI.Notifications.KnownNotificationBindings, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.UI.Notifications.UserNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
} catch { Out-Json @{ access = 'unsupported' }; exit 0 }
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); [void]$task.Wait(8000); $task.Result }
$listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
$known = [ordered]@{ whatsapp = @('WhatsApp', 'whatsapp.exe'); teams = @('Microsoft Teams', 'ms-teams.exe'); zoom = @('Zoom', 'zoom.exe'); telegram = @('Telegram', 'telegram.exe'); discord = @('Discord', 'discord.exe')
  skype = @('Skype', 'skype.exe'); signal = @('Signal', 'signal.exe'); slack = @('Slack', 'slack.exe'); viber = @('Viber', 'viber.exe'); messenger = @('Messenger', 'messenger.exe'); webex = @('Webex', 'webex.exe') }
$callRx = '(?i)(incoming (voice |video |group |audio )?call|is calling|calling you|calling\.\.\.|ringing|voice call|video call|audio call|group call)'
$skipRx = '(?i)(missed|ended|declined|call back|unanswered)'
$genericRx = '(?i)(incoming|ringing|is calling|calling|voice call|video call|audio call|group call|accept|decline|answer|call$)'
$last = ''; $beat = 0; $access = ''
while ($true) {
  $o = @{ ring = $null }
  try {
    $st = $listener.GetAccessStatus().ToString()
    if ($st -eq 'Unspecified') { $st = (Await ($listener.RequestAccessAsync()) ([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus])).ToString() }
    $acc = if ($st -eq 'Allowed') { 'allowed' } else { 'denied' }
    if ($acc -ne $access) { $access = $acc; Out-Json @{ access = $acc } }
    if ($acc -eq 'allowed') {
      $list = Await ($listener.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) ([System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]])
      $best = $null
      foreach ($n in $list) {
        $age = ([DateTimeOffset]::Now - $n.CreationTime).TotalSeconds
        if ($age -gt 45 -or $age -lt -5) { continue }   # a ringing call is a fresh notification; the notification centre keeps old ones for days
        $disp = '' + $n.AppInfo.DisplayInfo.DisplayName; $aumid = '' + $n.AppInfo.AppUserModelId
        $hit = $null; foreach ($k in $known.Keys) { if ($disp -match "(?i)$k" -or $aumid -match "(?i)$k") { $hit = $known[$k]; break } }
        if (-not $hit) { continue }
        $texts = @(); try { $b = $n.Notification.Visual.GetBinding([Windows.UI.Notifications.KnownNotificationBindings]::ToastGeneric); foreach ($t in $b.GetTextElements()) { if ($t.Text) { $texts += ('' + $t.Text).Trim() } } } catch {}
        $all = $texts -join ' | '
        if ($all -notmatch $callRx -or $all -match $skipRx) { continue }
        $name = ''; foreach ($x in $texts) { if ($x -match '^(.{1,60}?)\s+is calling') { $name = $Matches[1]; break }; if ($x -match '(?i)call from\s+(.{1,60})$') { $name = $Matches[1]; break }; if ($x.Length -le 60 -and $x -notmatch $genericRx -and $x -ne $hit[0]) { $name = $x; break } }
        if (-not $best -or $n.CreationTime -gt $best.t) { $best = @{ t = $n.CreationTime; r = @{ id = "toast:$($n.Id)"; app = $hit[0]; exe = $hit[1]; name = $name; video = [bool]($all -match '(?i)video') } } }
      }
      if ($best) {
        $fragName = ($best.r.exe -replace '\.exe$', '')
        # the call was answered (the app is on the microphone) or the toast outlived the call: stop ringing
        $mic = $false; $base = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone'
        foreach ($k in (@(Get-ChildItem $base) + @(Get-ChildItem "$base\NonPackaged"))) { if ($k.PSChildName -like "*$fragName*") { $p = Get-ItemProperty $k.PSPath; if ($p.LastUsedTimeStart -gt 0 -and $p.LastUsedTimeStop -eq 0) { $mic = $true } } }
        if (-not $mic) { $o = @{ ring = $best.r } }
      }
    }
  } catch {}
  $json = $o | ConvertTo-Json -Compress -Depth 4
  if ($json -ne $last -or ++$beat -ge 8) { [Console]::Out.WriteLine($json); [Console]::Out.Flush(); $last = $json; $beat = 0 }
  Start-Sleep -Milliseconds 800
}
