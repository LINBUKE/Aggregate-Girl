$ErrorActionPreference = 'SilentlyContinue'

# Ask the local backend to shut down (it also stops the Umi-OCR it started).
try {
  Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8777/api/quit' -TimeoutSec 3 | Out-Null
  Start-Sleep -Milliseconds 1200
} catch {}

# Safety net: stop only the Umi-OCR bundled in this folder, never the user's own copy.
$root = Join-Path $PSScriptRoot 'runtime\Umi-OCR'
Get-CimInstance Win32_Process -Filter "Name='Umi-OCR.exe'" |
  Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

# Xiaomi-OCR-0 本地服务（默认端口 8790）；只结束监听该端口的进程
Get-NetTCPConnection -LocalPort 8790 -State Listen -ErrorAction SilentlyContinue |
  Select-Object -Unique OwningProcess |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
