$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Speech

$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
})[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
function AwaitAction($op) { $t = $asTaskAction.Invoke($null, @($op)); $t.Wait(-1) | Out-Null }

[void][Windows.Media.SpeechRecognition.SpeechRecognizer, Windows.Media.SpeechRecognition, ContentType = WindowsRuntime]
[void][Windows.Media.SpeechRecognition.SpeechRecognitionCompilationResult, Windows.Media.SpeechRecognition, ContentType = WindowsRuntime]

function Emit($obj) {
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $obj -Compress))
  [Console]::Out.Flush()
}

$script:mode = $null   # 'winrt' | 'sapi'
$script:winrt = $null
$script:winrtActive = $false
$script:sapi = $null

Add-Type -ReferencedAssemblies @('System.Speech') -TypeDefinition @"
using System;
using System.Globalization;
using System.Speech.Recognition;

public class HeyBuddySapiHost : IDisposable {
  private SpeechRecognitionEngine _engine;
  private bool _listening = false;
  private readonly object _lock = new object();

  private static string Esc(string s) {
    if (s == null) return "";
    return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", " ").Replace("\n", " ");
  }
  private void Emit(string type, string key, string val) {
    lock (_lock) {
      if (key == null) Console.Out.WriteLine("{\"type\":\"" + type + "\"}");
      else Console.Out.WriteLine("{\"type\":\"" + type + "\",\"" + key + "\":\"" + Esc(val) + "\"}");
      Console.Out.Flush();
    }
  }
  public bool Init(string lang) {
    if (_engine != null) return true;
    try {
      var ci = CultureInfo.GetCultureInfo(string.IsNullOrEmpty(lang) ? "en-US" : lang);
      _engine = new SpeechRecognitionEngine(ci);
    } catch {
      try { _engine = new SpeechRecognitionEngine(); }
      catch (Exception ex) { Emit("error", "message", "Speech recognition unavailable: " + ex.Message); return false; }
    }
    try {
      _engine.LoadGrammar(new DictationGrammar());
      _engine.SetInputToDefaultAudioDevice();
    } catch (Exception ex) {
      Emit("error", "message", "No microphone available: " + ex.Message);
      _engine.Dispose(); _engine = null; return false;
    }
    _engine.SpeechHypothesized += (s, e) => { if (e.Result != null && !string.IsNullOrEmpty(e.Result.Text)) Emit("partial", "text", e.Result.Text); };
    _engine.SpeechRecognized += (s, e) => { if (e.Result != null && !string.IsNullOrEmpty(e.Result.Text)) Emit("final", "text", e.Result.Text); };
    Emit("ready", null, null);
    return true;
  }
  public void Start() {
    if (_engine == null || _listening) return;
    try { _engine.RecognizeAsync(RecognizeMode.Multiple); _listening = true; }
    catch (Exception ex) { _listening = false; Emit("error", "message", ex.Message); }
  }
  public void Stop() {
    if (_engine != null && _listening) { try { _engine.RecognizeAsyncCancel(); } catch {} _listening = false; }
  }
  public void Dispose() { Stop(); if (_engine != null) { try { _engine.Dispose(); } catch {} _engine = null; } }
}
"@

function Ensure-Recognizer([string]$lang) {
  if ($script:mode) { return $true }
  try {
    $r = $null
    if ($lang) {
      try {
        $gl = New-Object Windows.Globalization.Language($lang)
        $r = New-Object Windows.Media.SpeechRecognition.SpeechRecognizer($gl)
      } catch {
        $r = New-Object Windows.Media.SpeechRecognition.SpeechRecognizer
      }
    } else {
      $r = New-Object Windows.Media.SpeechRecognition.SpeechRecognizer
    }
    $comp = Await ($r.CompileConstraintsAsync()) ([Windows.Media.SpeechRecognition.SpeechRecognitionCompilationResult])
    if ($comp.Status.ToString() -eq 'Success') {
      $r.Timeouts.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(900)
      $crs = $r.ContinuousRecognitionSession
      Register-ObjectEvent -InputObject $crs -EventName HypothesisGenerated -Action {
        $t = $Event.SourceEventArgs.Hypothesis.Text
        if ($t) { Emit @{ type = 'partial'; text = $t } }
      } | Out-Null
      Register-ObjectEvent -InputObject $crs -EventName ResultGenerated -Action {
        $t = $Event.SourceEventArgs.Result.Text
        if ($t) { Emit @{ type = 'final'; text = $t } }
      } | Out-Null
      $script:winrt = $r
      $script:mode = 'winrt'
      Emit @{ type = 'ready'; engine = 'winrt' }
      return $true
    }
    $r.Dispose()
  } catch {}

  # Fallback to SAPI System.Speech
  $script:sapi = New-Object HeyBuddySapiHost
  if ($script:sapi.Init($lang)) {
    $script:mode = 'sapi'
    return $true
  }
  return $false
}

function Start-Listening([string]$lang) {
  if (-not (Ensure-Recognizer $lang)) { return }
  if ($script:mode -eq 'winrt') {
    if ($script:winrtActive) { return }
    try {
      AwaitAction ($script:winrt.ContinuousRecognitionSession.StartAsync())
      $script:winrtActive = $true
    } catch {
      # If WinRT fails at runtime (e.g. Speech Privacy Policy disabled), fall back to SAPI
      try { $script:winrt.Dispose() } catch {}
      $script:winrt = $null
      $script:sapi = New-Object HeyBuddySapiHost
      if ($script:sapi.Init($lang)) {
        $script:mode = 'sapi'
        $script:sapi.Start()
      } else {
        Emit @{ type = 'error'; message = ($_.Exception.Message -replace '[\r\n]+', ' ') }
      }
    }
  } else {
    $script:sapi.Start()
  }
}

function Stop-Listening() {
  if ($script:mode -eq 'winrt' -and $script:winrt -and $script:winrtActive) {
    try { AwaitAction ($script:winrt.ContinuousRecognitionSession.CancelAsync()) } catch {}
    $script:winrtActive = $false
  } elseif ($script:mode -eq 'sapi' -and $script:sapi) {
    $script:sapi.Stop()
  }
}

$readTask = [Console]::In.ReadLineAsync()
while ($true) {
  if ($readTask.IsCompleted) {
    $line = $readTask.Result
    if ($null -eq $line) { break }
    $readTask = [Console]::In.ReadLineAsync()
    $cmd = $line.Trim()
    if ($cmd -eq 'quit') { break }
    if ($cmd.StartsWith('start')) {
      $parts = $cmd -split '\|', 2
      $lang = if ($parts.Count -gt 1) { $parts[1] } else { 'en-US' }
      Start-Listening $lang
    } elseif ($cmd -eq 'stop') {
      Stop-Listening
    }
  } else {
    Start-Sleep -Milliseconds 40
  }
}

Stop-Listening
if ($script:winrt) { $script:winrt.Dispose() }
if ($script:sapi) { $script:sapi.Dispose() }
