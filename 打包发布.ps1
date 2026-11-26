param(
  [string]$Version = '89',
  [switch]$SkipZip
)
$ErrorActionPreference = 'Stop'

$root  = $PSScriptRoot
$name  = '期末急救包-便携版'
$stage = Join-Path $root "dist\$name"
$zip   = Join-Path $root "dist\$name-v$Version.zip"

Write-Host "[1/6] 清理 staging: $stage"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null

Write-Host "[2/6] 复制应用文件"
$files = @(
  'index.html', 'app.js', 'styles.css', 'server.js',
  'launch-hidden.vbs', 'umi-window.ps1', 'install-xiaomi.ps1',
  '启动.cmd', '停止.cmd', 'stop.ps1',
  '使用说明.txt', '第三方组件与许可.txt'
)
foreach ($f in $files) {
  $src = Join-Path $root $f
  if (!(Test-Path $src)) { throw "缺少文件: $src" }
  Copy-Item -LiteralPath $src -Destination (Join-Path $stage $f) -Force
}

# 题库模版（生成可刷题网页必需；缺了会导致题库只能出 JSON）
$tplSrc = Join-Path $root '题库模版\code.html'
if (!(Test-Path $tplSrc)) { throw "缺少文件: $tplSrc" }
New-Item -ItemType Directory -Path (Join-Path $stage '题库模版') -Force | Out-Null
Copy-Item -LiteralPath $tplSrc -Destination (Join-Path $stage '题库模版\code.html') -Force
New-Item -ItemType Directory -Path (Join-Path $stage '生成题库') -Force | Out-Null

# Xiaomi-OCR 服务脚本（一键安装时复制到安装目录）
$xiaomiSrc = Join-Path $root 'xiaomi-ocr\xiaomi_ocr_server.py'
if (!(Test-Path $xiaomiSrc)) { throw "缺少文件: $xiaomiSrc" }
New-Item -ItemType Directory -Path (Join-Path $stage 'xiaomi-ocr') -Force | Out-Null
Copy-Item -LiteralPath $xiaomiSrc -Destination (Join-Path $stage 'xiaomi-ocr\xiaomi_ocr_server.py') -Force

# 干净的配置：不带开发机的 API Key 和路径
$cfg = "{`n  `"umiPath`": `"`"`n}`n"
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $stage 'backend-config.json'), $cfg, $utf8)
New-Item -ItemType Directory -Path (Join-Path $stage 'materials') -Force | Out-Null

Write-Host "[3/6] 内置 Node 运行时"
$nodeSrc = 'C:\Users\Administrator\AppData\Local\Author Software\nvm\installs\v24.22.1\node.exe'
if (!(Test-Path $nodeSrc)) {
  $cmd = Get-Command node -ErrorAction Stop
  $nodeSrc = if ($cmd.Source -and (Get-Item $cmd.Source).Target) { (Get-Item $cmd.Source).Target } else { $cmd.Source }
}
$nodeDst = Join-Path $stage 'runtime\node'
New-Item -ItemType Directory -Path $nodeDst -Force | Out-Null
Copy-Item -LiteralPath $nodeSrc -Destination (Join-Path $nodeDst 'node.exe') -Force
Write-Host ("  node.exe {0:N1} MB" -f ((Get-Item (Join-Path $nodeDst 'node.exe')).Length / 1MB))

Write-Host "[4/6] 内置 Umi-OCR（约 435MB，稍等）"
$umiSrc = 'F:\ocr\Umi-OCR_Paddle_v2.1.5'
if (!(Test-Path $umiSrc)) { throw "未找到 Umi-OCR: $umiSrc" }
$umiDst = Join-Path $stage 'runtime\Umi-OCR'
robocopy $umiSrc $umiDst /E /NFL /NDL /NJH /NJS /NP /XD logs temp_doc /XF .pre_settings | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy 失败，退出码 $LASTEXITCODE" }

# 干净的启动参数（去掉上一台机器的 pid / 时间戳）
$pre = '{"i18n":"zh_CN","opengl":"AA_UseDesktopOpenGL","server_port":1224}'
[System.IO.File]::WriteAllText((Join-Path $umiDst 'UmiOCR-data\.pre_settings'), $pre, $utf8)

$size = (Get-ChildItem $stage -Recurse -File | Measure-Object Length -Sum).Sum
Write-Host ("  目录合计 {0:N1} MB" -f ($size / 1MB))

if ($SkipZip) {
  Write-Host "[5/6] 已跳过压缩（-SkipZip）"
  Write-Host "STAGE: $stage"
  return
}

Write-Host "[5/6] 压缩为 ZIP（几分钟）"
if (Test-Path $zip) {
  for ($i = 1; $i -le 3; $i++) {
    try { Remove-Item $zip -Force; break } catch { Start-Sleep -Seconds 2 }
  }
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

# 手写 ZipArchive：PowerShell 自带的 Compress-Archive / CreateFromDirectory
# 在中文 Windows 上会写入反斜杠路径，部分解压工具会解出错误文件名。
$base = $stage.TrimEnd('\')
$fs = [IO.File]::Open($zip, [IO.FileMode]::CreateNew)
$arch = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Create, $false)
$all = Get-ChildItem -LiteralPath $stage -Recurse -File
$n = 0
foreach ($f in $all) {
  $rel = $f.FullName.Substring($base.Length + 1).Replace('\', '/')
  $entry = $arch.CreateEntry("$name/$rel", [IO.Compression.CompressionLevel]::Optimal)
  $entry.LastWriteTime = $f.LastWriteTime
  $es = $entry.Open()
  $ins = [IO.File]::OpenRead($f.FullName)
  $ins.CopyTo($es, 81920)
  $ins.Close(); $es.Close()
  $n++
  if ($n % 800 -eq 0) { Write-Host "  已压缩 $n / $($all.Count)" }
}
$arch.Dispose(); $fs.Close()

$zipItem = Get-Item $zip
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash
Write-Host "[6/6] 完成"
Write-Host ("ZIP   : {0}" -f $zip)
Write-Host ("SIZE  : {0:N1} MB" -f ($zipItem.Length / 1MB))
Write-Host ("SHA256: {0}" -f $hash)
