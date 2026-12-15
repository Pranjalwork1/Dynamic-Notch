$ErrorActionPreference = 'SilentlyContinue'

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class TrackpadWin32 {
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X; public int Y; }

  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Explicit)]
  public struct INPUTUNION {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT {
    public uint type;
    public INPUTUNION U;
  }

  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

  const uint INPUT_MOUSE = 0;
  const uint INPUT_KEYBOARD = 1;
  const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
  const uint MOUSEEVENTF_LEFTUP = 0x0004;
  const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
  const uint MOUSEEVENTF_RIGHTUP = 0x0010;
  const uint MOUSEEVENTF_WHEEL = 0x0800;
  const uint MOUSEEVENTF_HWHEEL = 0x1000;
  const uint KEYEVENTF_KEYUP = 0x0002;
  const uint KEYEVENTF_UNICODE = 0x0004;

  public static void MoveBy(int dx, int dy) {
    POINT p;
    if (GetCursorPos(out p)) {
      SetCursorPos(p.X + dx, p.Y + dy);
    }
  }

  public static void MoveAbs(double nx, double ny) {
    int sw = GetSystemMetrics(0);
    int sh = GetSystemMetrics(1);
    if (sw > 0 && sh > 0) {
      int x = Math.max(0, Math.min(sw - 1, (int)Math.Round(nx * sw)));
      int y = Math.max(0, Math.min(sh - 1, (int)Math.Round(ny * sh)));
      SetCursorPos(x, y);
    }
  }

  public static void MouseFlag(uint flags, int data = 0) {
    INPUT[] inp = new INPUT[1];
    inp[0].type = INPUT_MOUSE;
    inp[0].U.mi.dwFlags = flags;
    inp[0].U.mi.mouseData = unchecked((uint)data);
    SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
  }

  public static void Click(string btn) {
    if (btn == "R") {
      MouseFlag(MOUSEEVENTF_RIGHTDOWN);
      MouseFlag(MOUSEEVENTF_RIGHTUP);
    } else if (btn == "D") {
      MouseFlag(MOUSEEVENTF_LEFTDOWN);
      MouseFlag(MOUSEEVENTF_LEFTUP);
      MouseFlag(MOUSEEVENTF_LEFTDOWN);
      MouseFlag(MOUSEEVENTF_LEFTUP);
    } else {
      MouseFlag(MOUSEEVENTF_LEFTDOWN);
      MouseFlag(MOUSEEVENTF_LEFTUP);
    }
  }

  public static void Drag(bool down) {
    MouseFlag(down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP);
  }

  public static void Scroll(int dx, int dy) {
    if (dy != 0) MouseFlag(MOUSEEVENTF_WHEEL, dy);
    if (dx != 0) MouseFlag(MOUSEEVENTF_HWHEEL, dx);
  }

  public static void KeyVk(ushort vk, bool ctrl = false) {
    if (ctrl) KeyDownUp(0x11, true, false);
    KeyDownUp(vk, true, true);
    if (ctrl) KeyDownUp(0x11, false, true);
  }

  static void KeyDownUp(ushort vk, bool down, bool up) {
    if (down) {
      INPUT[] i = new INPUT[1];
      i[0].type = INPUT_KEYBOARD;
      i[0].U.ki.wVk = vk;
      SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
    }
    if (up) {
      INPUT[] i = new INPUT[1];
      i[0].type = INPUT_KEYBOARD;
      i[0].U.ki.wVk = vk;
      i[0].U.ki.dwFlags = KEYEVENTF_KEYUP;
      SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
    }
  }

  public static void Zoom(int delta) {
    KeyDownUp(0x11, true, false); // VK_CONTROL down
    MouseFlag(MOUSEEVENTF_WHEEL, delta);
    KeyDownUp(0x11, false, true); // VK_CONTROL up
  }

  public static void TypeText(string text) {
    foreach (char ch in text) {
      INPUT[] inp = new INPUT[2];
      inp[0].type = INPUT_KEYBOARD;
      inp[0].U.ki.wScan = ch;
      inp[0].U.ki.dwFlags = KEYEVENTF_UNICODE;
      inp[1].type = INPUT_KEYBOARD;
      inp[1].U.ki.wScan = ch;
      inp[1].U.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
      SendInput(2, inp, Marshal.SizeOf(typeof(INPUT)));
    }
  }
}
'@

[TrackpadWin32]::SetProcessDPIAware() | Out-Null

$vkMap = @{
  'Left' = 0x25; 'Up' = 0x26; 'Right' = 0x27; 'Down' = 0x28;
  'Enter' = 0x0D; 'Backspace' = 0x08; 'Escape' = 0x1B; 'Space' = 0x20; 'Tab' = 0x09;
  'MediaNext' = 0xB0; 'MediaPrev' = 0xB1; 'MediaPlayPause' = 0xB3;
  'VolUp' = 0xAF; 'VolDown' = 0xAE; 'VolMute' = 0xAD
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $parts = $line.Split(' ', 3)
  $cmd = $parts[0]
  switch ($cmd) {
    'A' {
      $nx = 0.0; $ny = 0.0
      [double]::TryParse($parts[1], [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$nx) | Out-Null
      [double]::TryParse($parts[2], [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$ny) | Out-Null
      [TrackpadWin32]::MoveAbs($nx, $ny)
    }
    'M' {
      $dx = 0; $dy = 0
      [int]::TryParse($parts[1], [ref]$dx) | Out-Null
      [int]::TryParse($parts[2], [ref]$dy) | Out-Null
      if ($dx -ne 0 -or $dy -ne 0) { [TrackpadWin32]::MoveBy($dx, $dy) }
    }
    'C' { [TrackpadWin32]::Click($parts[1]) }
    'D' { [TrackpadWin32]::Drag($parts[1] -eq '1') }
    'W' {
      $dx = 0; $dy = 0
      [int]::TryParse($parts[1], [ref]$dx) | Out-Null
      [int]::TryParse($parts[2], [ref]$dy) | Out-Null
      [TrackpadWin32]::Scroll($dx, $dy)
    }
    'Z' {
      $dz = 0
      [int]::TryParse($parts[1], [ref]$dz) | Out-Null
      if ($dz -ne 0) { [TrackpadWin32]::Zoom($dz) }
    }
    'K' {
      $k = $parts[1]
      if ($vkMap.ContainsKey($k)) { [TrackpadWin32]::KeyVk([uint16]$vkMap[$k], $false) }
    }
    'T' {
      $rest = $line.Substring(2)
      if ($rest.Length -gt 0) { [TrackpadWin32]::TypeText($rest) }
    }
  }
}
