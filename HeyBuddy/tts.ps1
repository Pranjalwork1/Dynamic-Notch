$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech

Add-Type -ReferencedAssemblies @('System.Speech') -TypeDefinition @"
using System;
using System.Speech.Synthesis;

public class HeyBuddyTtsHost : IDisposable {
  private SpeechSynthesizer _synth;
  private bool _speaking = false;
  private readonly object _lock = new object();

  private void Emit(string json) {
    lock (_lock) {
      Console.Out.WriteLine(json);
      Console.Out.Flush();
    }
  }

  private bool EnsureSynth() {
    if (_synth != null) return true;
    try {
      _synth = new SpeechSynthesizer();
      _synth.SetOutputToDefaultAudioDevice();
      _synth.Rate = 1;
      _synth.SpeakStarted += (s, e) => {
        _speaking = true;
        Emit("{\"type\":\"level\",\"value\":0.7}");
      };
      _synth.SpeakProgress += (s, e) => {
        if (!_speaking) return;
        double v = 0.45 + ((e.CharacterCount % 5) * 0.12);
        Emit("{\"type\":\"level\",\"value\":" + v.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture) + "}");
      };
      _synth.SpeakCompleted += (s, e) => {
        _speaking = false;
        Emit("{\"type\":\"level\",\"value\":0}");
        Emit(e.Cancelled ? "{\"type\":\"stopped\"}" : "{\"type\":\"done\"}");
      };
      return true;
    } catch {
      return false;
    }
  }

  public void Speak(string text) {
    if (string.IsNullOrWhiteSpace(text) || !EnsureSynth()) {
      Emit("{\"type\":\"done\"}");
      return;
    }
    try {
      _synth.SpeakAsync(text);
    } catch {
      Emit("{\"type\":\"done\"}");
    }
  }

  public void Stop() {
    if (_synth != null) {
      try { _synth.SpeakAsyncCancelAll(); } catch {}
      _speaking = false;
      Emit("{\"type\":\"level\",\"value\":0}");
    }
  }

  public void Dispose() {
    Stop();
    if (_synth != null) {
      try { _synth.Dispose(); } catch {}
      _synth = null;
    }
  }
}
"@

$hostObj = New-Object HeyBuddyTtsHost
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $cmd = $line.Trim()
  if ($cmd -eq 'quit') { break }
  if ($cmd.StartsWith('speak|')) {
    $hostObj.Speak($cmd.Substring(6))
  } elseif ($cmd -eq 'stop') {
    $hostObj.Stop()
  }
}
$hostObj.Dispose()
