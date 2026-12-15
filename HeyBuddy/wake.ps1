$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech

Add-Type -ReferencedAssemblies @('System.Speech') -TypeDefinition @"
using System;
using System.Globalization;
using System.Speech.Recognition;

public class HeyBuddyWakeHost : IDisposable {
  private SpeechRecognitionEngine _engine;
  private bool _listening = false;
  private float _minConfidence = 0.65f;
  private readonly object _lock = new object();

  private static string Esc(string s) {
    if (s == null) return "";
    return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", " ").Replace("\n", " ");
  }

  private void Emit(string json) {
    lock (_lock) {
      Console.Out.WriteLine(json);
      Console.Out.Flush();
    }
  }

  public void SetSensitivity(double sens) {
    if (sens < 0) sens = 0;
    if (sens > 1) sens = 1;
    // Higher sensitivity => lower confidence threshold (0 -> 0.70, 0.5 -> 0.48, 1.0 -> 0.25)
    _minConfidence = (float)(0.70 - sens * 0.45);
  }

  private bool EnsureEngine() {
    if (_engine != null) return true;
    try {
      _engine = new SpeechRecognitionEngine(CultureInfo.GetCultureInfo("en-US"));
    } catch {
      try {
        _engine = new SpeechRecognitionEngine();
      } catch (Exception ex) {
        Emit("{\"type\":\"error\",\"message\":\"" + Esc(ex.Message) + "\"}");
        return false;
      }
    }
    try {
      var choices = new Choices(new string[] {
        "hey buddy",
        "hi buddy",
        "hey",
        "buddy",
        "hello",
        "okay",
        "music",
        "play",
        "pause",
        "video",
        "computer",
        "yes",
        "no"
      });
      var gb = new GrammarBuilder(choices);
      gb.Culture = _engine.RecognizerInfo.Culture;
      _engine.LoadGrammar(new Grammar(gb));
      _engine.SetInputToDefaultAudioDevice();
    } catch (Exception ex) {
      Emit("{\"type\":\"error\",\"message\":\"" + Esc("Wake word mic error: " + ex.Message) + "\"}");
      _engine.Dispose();
      _engine = null;
      return false;
    }

    _engine.SpeechRecognized += (s, e) => {
      if (e.Result == null) return;
      string txt = (e.Result.Text ?? "").Trim().ToLowerInvariant();
      float conf = e.Result.Confidence;
      if ((txt == "hey buddy" || txt == "hi buddy") && conf >= _minConfidence) {
        Emit("{\"type\":\"wake\",\"confidence\":" + conf.ToString("0.00", CultureInfo.InvariantCulture) + "}");
      }
    };
    Emit("{\"type\":\"ready\"}");
    return true;
  }

  public void Start(double sens) {
    SetSensitivity(sens);
    if (!EnsureEngine() || _listening) return;
    try {
      _engine.RecognizeAsync(RecognizeMode.Multiple);
      _listening = true;
    } catch (Exception ex) {
      _listening = false;
      Emit("{\"type\":\"error\",\"message\":\"" + Esc(ex.Message) + "\"}");
    }
  }

  public void Stop() {
    if (_engine != null && _listening) {
      try { _engine.RecognizeAsyncCancel(); } catch {}
      _listening = false;
    }
  }

  public void Dispose() {
    Stop();
    if (_engine != null) {
      try { _engine.Dispose(); } catch {}
      _engine = null;
    }
  }
}
"@

$hostObj = New-Object HeyBuddyWakeHost
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $cmd = $line.Trim()
  if ($cmd -eq 'quit') { break }
  if ($cmd.StartsWith('start')) {
    $parts = $cmd -split '\|', 2
    $s = 0.5
    if ($parts.Count -gt 1) { [void][double]::TryParse($parts[1], [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$s) }
    $hostObj.Start($s)
  } elseif ($cmd.StartsWith('sensitivity')) {
    $parts = $cmd -split '\|', 2
    $s = 0.5
    if ($parts.Count -gt 1) { [void][double]::TryParse($parts[1], [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$s) }
    $hostObj.SetSensitivity($s)
  } elseif ($cmd -eq 'stop') {
    $hostObj.Stop()
  }
}
$hostObj.Dispose()
