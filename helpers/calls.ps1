# Watches for calls (WhatsApp, Teams, Zoom, Telegram, Discord, Skype, Signal, Slack, Viber, Messenger, Webex) and prints one JSON line whenever anything changes:
#   {"ring":{"id":"..","app":"WhatsApp","exe":"whatsapp.exe","name":"Mom","video":false},"call":null}   a call is RINGING (coming in): Accept / Decline are on screen
#   {"ring":null,"call":{"id":"..","app":"WhatsApp","exe":"whatsapp.exe","name":"Mom","video":false}}    a call is GOING ON (answered, or placed by you): its End button is on screen
#   {"ring":null,"call":null}                                                                            nothing
# The two are different things on purpose: a window with Accept + Decline is a call coming in; a window with End / Hang up is a call you are in (incoming or outgoing).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
. (Join-Path $PSScriptRoot 'callcommon.ps1')
$last = ''; $beat = 0; $n = 0; $tick = 0; $call = $null
while ($true) {
  $r = Get-Rings | Select-Object -First 1
  # the call screens are bigger windows to read, so look at them every third round (about every 2 seconds); a ringing pop-up is looked at every round
  if ($tick++ % 3 -eq 0) { $call = if ($r) { $null } else { Get-ActiveCalls | Select-Object -First 1 } } elseif ($r) { $call = $null }
  $o = @{
    ring = if ($r) { @{ id = $r.Id; app = $r.App; exe = $r.Exe; name = $r.Name; video = [bool]$r.Video } } else { $null }
    call = if ($call) { @{ id = $call.Id; app = $call.App; exe = $call.Exe; name = $call.Name; video = [bool]$call.Video } } else { $null }
  }
  $json = $o | ConvertTo-Json -Compress -Depth 4
  if ($json -ne $last -or ++$beat -ge 8) { [Console]::Out.WriteLine($json); [Console]::Out.Flush(); $last = $json; $beat = 0 }
  if (++$n -ge 120) { $n = 0; $script:pidNames = @{}; $script:callNames = @{} }   # process ids get reused: forget the names now and then
  Start-Sleep -Milliseconds 700
}
