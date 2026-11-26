# Control the Umi-OCR main window.
# NOTE: this file is intentionally ASCII-only. Windows PowerShell 5.1 reads
# BOM-less UTF-8 as ANSI, and CJK comments can break the parser.
# Usage: powershell -ExecutionPolicy Bypass -File umi-window.ps1 -Mode hide|show|status
param(
  [ValidateSet('hide','show','status')][string]$Mode = 'hide',
  [int]$TimeoutSec = 45
)

$cs = @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class UmiWin {
  delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);

  static IntPtr found = IntPtr.Zero;
  static string foundTitle = "";
  static uint targetPid = 0;
  static string keyword = "";

  static bool Cb(IntPtr h, IntPtr l) {
    uint p; GetWindowThreadProcessId(h, out p);
    if (p != targetPid) return true;
    var sb = new StringBuilder(512);
    GetWindowTextW(h, sb, 512);
    string t = sb.ToString();
    if (t.Length > 0 && t.IndexOf(keyword, StringComparison.OrdinalIgnoreCase) >= 0) {
      found = h; foundTitle = t; return false;
    }
    return true;
  }

  public static string Find(uint pid, string kw) {
    targetPid = pid; keyword = kw; found = IntPtr.Zero; foundTitle = "";
    EnumWindows(Cb, IntPtr.Zero);
    return foundTitle;
  }
  public static bool Show(uint pid, string kw, int cmd, bool activate) {
    if (Find(pid, kw) == "") return false;
    ShowWindow(found, cmd);
    if (activate) SetForegroundWindow(found);
    return true;
  }
  public static string Info(uint pid, string kw) {
    if (Find(pid, kw) == "") return "nowin";
    return "title=" + foundTitle + ";vis=" + IsWindowVisible(found) + ";mini=" + IsIconic(found);
  }
}
'@
try { Add-Type -TypeDefinition $cs -Language CSharp -ErrorAction Stop } catch { }

function Get-UmiPid {
  $p = Get-Process -Name 'Umi-OCR' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($p) { return $p.Id }
  return 0
}

if ($Mode -eq 'status') {
  $pid2 = Get-UmiPid
  if ($pid2 -eq 0) { Write-Output 'noprocess'; exit 3 }
  Write-Output ([UmiWin]::Info([uint32]$pid2, 'Umi-OCR'))
  exit 0
}

if ($Mode -eq 'show') {
  $pid2 = Get-UmiPid
  if ($pid2 -eq 0) { Write-Output 'noprocess'; exit 3 }
  if ([UmiWin]::Show([uint32]$pid2, 'Umi-OCR', 9, $true)) { Write-Output 'shown'; exit 0 }
  Write-Output 'nowin'; exit 2
}

# hide: wait for the main window to appear, then send it to the taskbar
# without stealing focus. 7 = SW_SHOWMINNOACTIVE
$deadline = (Get-Date).AddSeconds($TimeoutSec)
while ((Get-Date) -lt $deadline) {
  $pid2 = Get-UmiPid
  if ($pid2 -ne 0) {
    if ([UmiWin]::Show([uint32]$pid2, 'Umi-OCR', 7, $false)) { Write-Output 'hidden'; exit 0 }
  }
  Start-Sleep -Milliseconds 600
}
Write-Output 'nowin'
exit 2
