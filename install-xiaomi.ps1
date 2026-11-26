param(
  [Parameter(Mandatory = $true)][string]$TargetDir,
  [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'

$ProgressFile = Join-Path $TargetDir 'install-state.json'
New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
$Utf8 = New-Object System.Text.UTF8Encoding($false)

function Write-State([string]$stage, [int]$pct, [string]$code, [string]$detail) {
  $o = [ordered]@{ stage = $stage; pct = $pct; code = $code; detail = $detail; ok = ($stage -eq 'done'); ts = (Get-Date).ToString('s') }
  try { [IO.File]::WriteAllText($ProgressFile, ($o | ConvertTo-Json -Compress), $Utf8) } catch { }
}
function Fail([string]$code, [string]$detail) {
  Write-State 'error' 0 $code $detail
  exit 2
}

Write-State 'check' 2 'start' 'checking python'
$pyExe = $null; $pyPre = @()
$cands = @()
if (Get-Command py -ErrorAction SilentlyContinue) { $cands += , @('py', '-3') }
if (Get-Command python -ErrorAction SilentlyContinue) { $cands += , @('python') }
foreach ($c in $cands) {
  $exe = $c[0]; $pre = @()
  if ($c.Count -gt 1) { $pre = $c[1..($c.Count - 1)] }
  try {
    $out = & $exe @pre -c "import sys;print('%d.%d'%sys.version_info[:2])" 2>$null
    if ($LASTEXITCODE -eq 0 -and $out) {
      $p = ([string]$out).Trim().Split('.')
      if ([int]$p[0] -ge 3 -and [int]$p[1] -ge 10) { $pyExe = $exe; $pyPre = $pre; break }
    }
  } catch { }
}
if (-not $pyExe) { Fail 'no_python' 'python 3.10+ not found' }
Write-State 'check' 6 'python_ok' ($pyExe + ' ' + ($pyPre -join ' '))
if ($CheckOnly) { Write-State 'done' 100 'check_ok' 'python ready'; exit 0 }

$venvDir = Join-Path $TargetDir '.venv'
$venvPy = Join-Path $venvDir 'Scripts\python.exe'
if (-not (Test-Path $venvPy)) {
  Write-State 'venv' 10 'venv_create' ''
  try { & $pyExe @pyPre -m venv $venvDir } catch { Fail 'venv_fail' ($_.Exception.Message) }
  if (-not (Test-Path $venvPy)) { Fail 'venv_fail' 'venv python missing' }
}
Write-State 'venv' 14 'venv_ok' $venvPy

$mirrors = @(
  'https://pypi.tuna.tsinghua.edu.cn/simple',
  'https://mirrors.aliyun.com/pypi/simple',
  'https://pypi.org/simple'
)
function Pip([string[]]$pkgArgs) {
  foreach ($m in $mirrors) {
    & $venvPy -m pip install --disable-pip-version-check --no-input --timeout 30 -i $m @pkgArgs
    if ($LASTEXITCODE -eq 0) { return $true }
  }
  return $false
}

Write-State 'pip' 16 'pip_upgrade' ''
try { & $venvPy -m pip install --disable-pip-version-check --no-input -U pip 2>$null | Out-Null } catch { }

$hasGpu = $false
try {
  if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    & nvidia-smi -L 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $hasGpu = $true }
  }
} catch { }
if ($hasGpu) { Write-State 'pip' 18 'pip_start' 'gpu' } else { Write-State 'pip' 18 'pip_start' 'cpu' }

$torchOk = $false
if ($hasGpu) { Write-State 'pip' 20 'pip_torch' 'cuda'; $torchOk = Pip @('torch', 'torchvision') }
if (-not $torchOk) {
  Write-State 'pip' 22 'pip_torch' 'cpu'
  try {
    & $venvPy -m pip install --disable-pip-version-check --no-input --timeout 30 --index-url https://download.pytorch.org/whl/cpu torch torchvision
    if ($LASTEXITCODE -eq 0) { $torchOk = $true }
  } catch { }
}
if (-not $torchOk) { $torchOk = Pip @('torch', 'torchvision') }
if (-not $torchOk) { Fail 'pip_fail' 'torch install failed' }
Write-State 'pip' 40 'pip_torch_ok' ''

Write-State 'pip' 44 'pip_deps' ''
$depsOk = Pip @('transformers>=5.10', 'accelerate', 'pypdfium2', 'pillow', 'safetensors', 'numpy')
if (-not $depsOk) { Fail 'pip_fail' 'deps install failed' }
Write-State 'pip' 52 'pip_ok' ''

Write-State 'model' 54 'model_start' ''
$modelDir = Join-Path $TargetDir 'model'
New-Item -ItemType Directory -Path $modelDir -Force | Out-Null
$files = @('config.json', 'configuration.json', 'processor_config.json', 'tokenizer.json', 'tokenizer_config.json', 'chat_template.jinja', 'model.safetensors')
$sources = @(
  'https://modelscope.cn/models/SeerRay-Lab/Xiaomi-OCR-0/resolve/master/',
  'https://hf-mirror.com/SeerRay-Lab/Xiaomi-OCR-0/resolve/main/',
  'https://huggingface.co/SeerRay-Lab/Xiaomi-OCR-0/resolve/main/'
)
$curl = Join-Path $env:SystemRoot 'System32\curl.exe'
if (-not (Test-Path $curl)) { $curl = 'curl.exe' }

$idx = 0
foreach ($f in $files) {
  $idx++
  $dst = Join-Path $modelDir $f
  $min = 10
  if ($f -eq 'model.safetensors') { $min = 1600000000 }
  elseif ($f -eq 'tokenizer.json') { $min = 1000000 }
  if ((Test-Path $dst) -and ((Get-Item $dst).Length -ge $min)) {
    Write-State 'model' (54 + [int](36 * $idx / $files.Count)) 'model_skip' $f
    continue
  }
  $okFile = $false
  foreach ($base in $sources) {
    $url = $base + $f
    Write-State 'model' (54 + [int](36 * ($idx - 1) / $files.Count)) 'model_download' ($idx.ToString() + '/' + $files.Count + ' ' + $f)
    & $curl -L --fail --retry 3 --retry-delay 2 --connect-timeout 20 -C - -o $dst $url 2>$null
    if ($LASTEXITCODE -eq 0 -and (Test-Path $dst) -and ((Get-Item $dst).Length -ge $min)) { $okFile = $true; break }
    try { if (Test-Path $dst) { Remove-Item $dst -Force } } catch { }
    & $curl -L --fail --retry 2 --retry-delay 2 --connect-timeout 20 -o $dst $url 2>$null
    if ($LASTEXITCODE -eq 0 -and (Test-Path $dst) -and ((Get-Item $dst).Length -ge $min)) { $okFile = $true; break }
  }
  if (-not $okFile) { Fail 'model_fail' ('download failed: ' + $f) }
  Write-State 'model' (54 + [int](36 * $idx / $files.Count)) 'model_ok' $f
}

$pySrc = Join-Path $PSScriptRoot 'xiaomi-ocr\xiaomi_ocr_server.py'
$pyDst = Join-Path $TargetDir 'xiaomi_ocr_server.py'
if (Test-Path $pySrc) { Copy-Item -LiteralPath $pySrc -Destination $pyDst -Force }
if (-not (Test-Path $pyDst)) { Fail 'server_py_missing' 'xiaomi_ocr_server.py not found' }

Write-State 'verify' 92 'verify_start' ''
$env:XIAOMI_OCR_PORT = '8791'
$proc = $null
try {
  $proc = Start-Process -FilePath $venvPy -ArgumentList ('"' + $pyDst + '"') -WorkingDirectory $TargetDir -PassThru -WindowStyle Hidden
} catch { Fail 'verify_fail' ($_.Exception.Message) }

$ready = $false; $last = ''
for ($k = 0; $k -lt 150; $k++) {
  Start-Sleep -Seconds 2
  try {
    $h = Invoke-RestMethod -Uri 'http://127.0.0.1:8791/health' -TimeoutSec 3
    if ($h.error) { $last = [string]$h.error }
    if ($h.ready) { $ready = $true; break }
  } catch { $last = $_.Exception.Message }
  if ($proc -and $proc.HasExited) { break }
}
if ($proc) { try { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } catch { } }
if (-not $ready) { Fail 'verify_fail' ('not ready: ' + $last) }

Write-State 'done' 100 'done' 'installed and verified'
exit 0
