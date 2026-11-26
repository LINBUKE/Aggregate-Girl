/**
 * 期末急救包 · 本地后端（零依赖，Node 自带模块即可运行）
 * 职责：
 *   1. 托管前端页面（index.html / app.js / styles.css）
 *   2. 自动扫描本机 Umi-OCR 安装目录 → 启动 Umi-OCR.exe → 等待 1224 端口就绪
 *   3. 代理 /api/ocr 与 /api/doc/* 请求到 Umi-OCR（前端只认这一个地址）
 *   4. 读取显卡/CPU 信息，用于给出 GPU 加速方案建议
 * 启动：node server.js  或双击 启动.cmd
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const cp = require('child_process');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8777);
const UMI_PORT = Number(process.env.UMI_PORT || 1224);
const CFG_FILE = path.join(ROOT, 'backend-config.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8'
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
// 后端日志：控制台 + backend.log（后端可能以隐藏窗口运行，日志文件是唯一排查入口）
const LOG_FILE = path.join(ROOT, 'backend.log');
function log(...args) {
  const line = args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  const stamped = new Date().toLocaleString('zh-CN', { hour12: false }) + '  ' + line;
  try { console.log(stamped); } catch (e) { }
  try { fs.appendFileSync(LOG_FILE, stamped + '\n'); } catch (e) { }
}

function readCfg() {
  try { return JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); } catch (e) { return {}; }
}
function writeCfg(obj) {
  try { fs.writeFileSync(CFG_FILE, JSON.stringify(obj, null, 2), 'utf8'); } catch (e) { }
}

function portOpen(port, host = '127.0.0.1') {
  return new Promise(res => {
    const s = net.connect({ port, host });
    const done = v => { try { s.destroy(); } catch (e) { } res(v); };
    s.setTimeout(1500, () => done(false));
    s.on('connect', () => done(true));
    s.on('error', () => done(false));
  });
}

/* ---------- 定位 Umi-OCR ---------- */
function candidateDirs() {
  const home = os.homedir();
  const list = [];
  // 便携版：优先用随包附带的 Umi-OCR，避免依赖对方电脑装过什么
  list.push(path.join(ROOT, 'runtime', 'Umi-OCR'));
  list.push(path.join(ROOT, 'Umi-OCR'));
  const saved = readCfg().umiPath;
  if (saved) list.push(path.dirname(saved));
  list.push(path.join(home, 'AppData', 'Local', 'hiroi-sora', 'Umi-OCR'));
  list.push(path.join(home, 'Downloads'));
  list.push(path.join(home, 'Desktop'));
  list.push('C:\\Program Files\\Umi-OCR');
  list.push('C:\\Program Files (x86)\\Umi-OCR');
  for (const d of ['C:', 'D:', 'E:', 'F:', 'G:']) list.push(path.join(d, 'ocr'));
  return list;
}

function exeIn(dir) {
  const direct = path.join(dir, 'Umi-OCR.exe');
  if (fs.existsSync(direct)) return direct;
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return ''; }
  for (const e of ents) {
    if (!e.isDirectory()) continue;
    const p = path.join(dir, e.name, 'Umi-OCR.exe');
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function findUmiExe() {
  const saved = readCfg().umiPath;
  if (saved && fs.existsSync(saved)) return saved;
  for (const dir of candidateDirs()) {
    if (!dir || !fs.existsSync(dir)) continue;
    const hit = exeIn(dir);
    if (hit) return hit;
  }
  return '';
}

/* ---------- 启动 / 状态 ---------- */
let umiProcess = null;
let umiStarting = false;      // 正在启动 Umi-OCR
let umiStartMsg = '';         // 启动过程信息

async function umiStatus() {
  const running = await portOpen(UMI_PORT);
  return { running, starting: umiStarting, message: umiStartMsg, port: UMI_PORT, path: findUmiExe() };
}

/* ---------- Umi-OCR 窗口静默控制 ---------- */
// Umi-OCR 是 GUI 程序，启动必然弹窗；这里用 Win32 ShowWindow 把主窗口收进任务栏，
// HTTP 服务（1224）不受影响，照常可用。需要看界面时调 showUmiWindow()。
function umiWindowScript() { return path.join(ROOT, 'umi-window.ps1'); }
function runUmiWindow(mode, timeoutSec) {
  const ps = umiWindowScript();
  if (!fs.existsSync(ps)) return false;
  try {
    cp.spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', ps, '-Mode', mode, '-TimeoutSec', String(timeoutSec || 40)],
      { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return true;
  } catch (e) { return false; }
}
// 启动后静默：脚本内部会等窗口出现再最小化（Umi-OCR 初始化约 30 秒）
function hideUmiWindow() { return runUmiWindow('hide', 45); }
// 需要时把窗口叫出来
function showUmiWindow() {
  return new Promise(resolve => {
    const ps = umiWindowScript();
    if (!fs.existsSync(ps)) return resolve({ ok: false, error: '缺少 umi-window.ps1' });
    try {
      cp.execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', ps, '-Mode', 'show'], { timeout: 20000, windowsHide: true }, (err, stdout, stderr) => {
          const out = String(stdout || '').trim();
          if (out === 'shown') return resolve({ ok: true, message: '已显示 Umi-OCR 窗口（用完请最小化，别直接关）' });
          if (out === 'nowin') return resolve({ ok: false, error: '找不到 Umi-OCR 窗口' });
          if (out === 'noprocess') return resolve({ ok: false, error: 'Umi-OCR 未运行，请先点「启动 Umi-OCR」' });
          resolve({ ok: false, error: String((err && err.message) || out || stderr || '未知错误') });
        });
    } catch (e) { resolve({ ok: false, error: String(e && e.message || e) }); }
  });
}

async function startUmi() {
  const already = await portOpen(UMI_PORT);
  if (already) {
    // 已经有人在用了（多半是用户自己开的），不去动它的窗口
    return { ok: true, already: true, path: findUmiExe(), message: 'Umi-OCR 已在运行' };
  }

  const exe = findUmiExe();
  if (!exe) {
    return {
      ok: false,
      error: '未找到 Umi-OCR.exe',
      hint: '请确认 Umi-OCR 还装在本机；若换了位置，把 Umi-OCR.exe 拖到本目录，或在 backend-config.json 里填 umiPath'
    };
  }
  writeCfg({ ...readCfg(), umiPath: exe });

  // 启动最多尝试两轮：个别情况下首次 spawn 会夭折（进程被杀/初始化失败）
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      umiProcess = cp.spawn(exe, [], {
        detached: true, stdio: 'ignore', cwd: path.dirname(exe), windowsHide: true
      });
      umiProcess.unref();
    } catch (e) {
      if (attempt === 2) return { ok: false, error: '启动失败：' + (e && e.message || e) };
      continue;
    }
    hideUmiWindow();          // 后台把主窗口收进任务栏（HTTP 服务照常）
    for (let i = 0; i < 30; i++) {
      await sleep(1000);
      if (await portOpen(UMI_PORT)) {
        return { ok: true, path: exe, message: 'Umi-OCR 已启动并监听 ' + UMI_PORT };
      }
    }
    log('Umi-OCR 第 ' + attempt + ' 轮启动未就绪' + (attempt < 2 ? '，准备重试…' : ''));
  }
  return {
    ok: false, error: '启动后 60 秒内没有监听 ' + UMI_PORT + ' 端口',
    hint: '请手动打开 Umi-OCR，确认设置里「允许HTTP服务」已勾选、端口为 ' + UMI_PORT
  };
}

/* ---------- Xiaomi-OCR-0 本地服务（Python 0.8B 文档解析模型） ---------- */
const XIAOMI_PORT = Number(process.env.XIAOMI_OCR_PORT || 8790);
let xiaomiProcess = null;
let xiaomiStarting = false;
let xiaomiStartMsg = '';
let xiaomiInstalling = false;

// 自动安装目标目录：优先包内 runtime（便携版目录可写）；不可写则落到 LOCALAPPDATA
function xiaomiInstallTarget() {
  try {
    const runtimeDir = path.join(ROOT, 'runtime');
    fs.mkdirSync(runtimeDir, { recursive: true });
    fs.accessSync(runtimeDir, fs.constants.W_OK);
    return path.join(runtimeDir, 'Xiaomi-OCR-0');
  } catch (e) {
    const base = process.env.LOCALAPPDATA || os.homedir();
    return path.join(base, '期末急救包', 'Xiaomi-OCR-0');
  }
}
function xiaomiInstallState(target) {
  try { return JSON.parse(fs.readFileSync(path.join(target, 'install-state.json'), 'utf8')); }
  catch (e) { return null; }
}

function xiaomiDirs() {
  const saved = readCfg().xiaomiOcrPath;
  return [
    saved,
    path.join(ROOT, 'runtime', 'Xiaomi-OCR-0'),
    'F:\\ocr\\Xiaomi-OCR-0',
    'D:\\ocr\\Xiaomi-OCR-0',
    'E:\\ocr\\Xiaomi-OCR-0',
    path.join(os.homedir(), 'Xiaomi-OCR-0')
  ].filter(Boolean);
}
function findXiaomiDir() {
  for (const dir of xiaomiDirs()) {
    try {
      if (fs.existsSync(path.join(dir, 'xiaomi_ocr_server.py')) && fs.existsSync(path.join(dir, 'model'))) return dir;
    } catch (e) { }
  }
  return '';
}
function xiaomiPython(dir) {
  const venv = path.join(dir, '.venv', 'Scripts', 'python.exe');
  if (fs.existsSync(venv)) return venv;
  return 'python';
}
async function xiaomiStatus() {
  const running = await portOpen(XIAOMI_PORT);
  let health = null;
  if (running) {
    try {
      const r = await outbound('http://127.0.0.1:' + XIAOMI_PORT + '/health', { method: 'GET', timeout: 3000 });
      health = r.json || null;
    } catch (e) { }
  }
  const dir = findXiaomiDir();
  return {
    running, starting: xiaomiStarting, message: xiaomiStartMsg,
    port: XIAOMI_PORT, path: dir, installed: !!dir,
    ready: !!(health && health.ready),
    loading: !!(health && health.loading),
    device: (health && health.device) || '',
    error: (health && health.error) || ''
  };
}
async function startXiaomi() {
  if (await portOpen(XIAOMI_PORT)) return { ok: true, already: true, message: 'Xiaomi-OCR 已在运行' };
  const dir = findXiaomiDir();
  if (!dir) {
    return {
      ok: false,
      error: '未找到 Xiaomi-OCR-0',
      hint: '请把 Xiaomi-OCR-0 放在 F:\\ocr\\Xiaomi-OCR-0，或在 backend-config.json 里填 xiaomiOcrPath'
    };
  }
  writeCfg({ ...readCfg(), xiaomiOcrPath: dir });
  const py = xiaomiPython(dir);
  const script = path.join(dir, 'xiaomi_ocr_server.py');
  xiaomiStarting = true;
  xiaomiStartMsg = '正在启动 Xiaomi-OCR（首次加载模型约 30~60 秒）…';
  try {
    xiaomiProcess = cp.spawn(py, [script], {
      detached: true, stdio: 'ignore', cwd: dir, windowsHide: true,
      env: { ...process.env, XIAOMI_OCR_PORT: String(XIAOMI_PORT) }
    });
    xiaomiProcess.unref();
  } catch (e) {
    xiaomiStarting = false;
    return { ok: false, error: '启动失败：' + (e && e.message || e) };
  }
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    if (await portOpen(XIAOMI_PORT)) {
      xiaomiStarting = false;
      xiaomiStartMsg = 'Xiaomi-OCR 服务已启动，模型加载中…';
      return { ok: true, path: dir, message: xiaomiStartMsg };
    }
  }
  xiaomiStarting = false;
  xiaomiStartMsg = '启动超时';
  return {
    ok: false, error: '启动后 90 秒内没有监听 ' + XIAOMI_PORT + ' 端口',
    hint: '查看 ' + path.join(dir, 'server.log') + ' 的报错'
  };
}
function stopXiaomi() {
  try { if (xiaomiProcess) { xiaomiProcess.kill(); xiaomiProcess = null; } } catch (e) { }
  // 兜底：后端被强杀后可能留下孤儿 Python，按端口找 PID 再结束
  try {
    const out = cp.execSync('netstat -ano -p TCP', { windowsHide: true, encoding: 'utf8', timeout: 5000 });
    for (const line of out.split(/\r?\n/)) {
      if (line.includes(':' + XIAOMI_PORT) && /LISTENING/i.test(line)) {
        const pid = line.trim().split(/\s+/).pop();
        if (pid && pid !== '0') cp.spawnSync('taskkill', ['/PID', pid, '/T', '/F'], { windowsHide: true });
      }
    }
  } catch (e) { }
}

/* ---------- 系统信息（用于 GPU 建议） ---------- */
function exec(cmd, timeout = 8000) {
  return new Promise(res => {
    cp.exec(cmd, { timeout, windowsHide: true }, (err, stdout) => res(err ? '' : String(stdout).trim()));
  });
}

let sysCache = null;
let cudaCache = null;

/* ---------- 画布指令通道（MCP → 后端 → 浏览器执行 → 回报） ----------
   外部 AI（Claude Desktop / Cursor 等）通过 MCP 发起指令，后端排队，
   已打开的页面轮询取走并在本地执行，结果回报给 MCP。 */
const canvasQueue = [];           // 待领取的指令
const canvasPending = new Map();  // id -> {resolve, reject, timer}
const canvasInflight = new Map(); // id -> {cmd, at, tries}（已派发但未回报，可重派）
let canvasNextId = 1;
let canvasLastSeen = 0;           // 页面最后一次轮询时间
let canvasClient = '';            // 最新活跃前端会话标识
const CANVAS_IDLE_LIMIT = 60000;  // 超过 60 秒没轮询视为页面未打开
function canvasOnline() { return Date.now() - canvasLastSeen < CANVAS_IDLE_LIMIT; }
// 检测本机是否已安装 CUDA Runtime / cuDNN
async function cudaEnv(){
  if(cudaCache) return cudaCache;
  const root='C:\\Program Files\\NVIDIA GPU Computing Toolkit\\CUDA';
  let versions=[];
  try{ versions=fs.readdirSync(root).filter(v=>/^v\d/i.test(v)); }catch(e){ }
  let cudnn=false;
  for(const v of versions){
    try{
      if(fs.readdirSync(path.join(root,v,'bin')).some(f=>/cudnn.*\.dll/i.test(f))) cudnn=true;
    }catch(e){ }
  }
  cudaCache={installed:versions.length>0,versions,cudnn};
  return cudaCache;
}
function cudaStateText(){
  const c=cudaCache||{installed:false,versions:[],cudnn:false};
  return c.installed
    ? ('本机已装 CUDA '+c.versions.join('/')+(c.cudnn?'（含 cuDNN）':'（未发现 cuDNN）'))
    : '本机尚未安装 CUDA Toolkit，换 GPU 版 dll 前需先安装 CUDA Runtime 与 cuDNN 9。';
}
async function systemInfo() {
  if (sysCache) return sysCache;
  const gpuRaw = await exec('powershell -NoProfile -Command "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name"');
  const cpuRaw = await exec('powershell -NoProfile -Command "Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty Name"');
  const gpus = gpuRaw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const real = gpus.filter(g => !/Virtual|Remote|Basic|Render/i.test(g));
  const gpu = real[0] || gpus[0] || '';
  await cudaEnv();
  let advice = '', accel = '';
  if (/nvidia|geforce|quadro|tesla/i.test(gpu)) {
    accel = 'cuda';
    const pascal = /GTX\s*(9|10)\d{2}|GTX\s*1[01]\d{2}/i.test(gpu) || /Pascal/i.test(gpu);
    advice = '检测到 NVIDIA 显卡：把插件目录的 onnxruntime.dll 换成 onnxruntime-gpu 版。' +
      (pascal
        ? 'GTX 10 系属 Pascal(sm_61)，无 Tensor Core，建议 onnxruntime 1.16/1.17 + CUDA 11.8（比 CUDA 12 更稳），加速约为 CPU 的 2-4 倍。'
        : '新架构可用 onnxruntime 1.18/1.19 + CUDA 12.x + cuDNN 9。');
    advice += ' ' + cudaStateText();
  } else if (/amd|radeon|advanced micro/i.test(gpu)) {
    accel = 'directml';
    advice = '检测到 AMD 显卡：用 onnxruntime-directml 版替换 onnxruntime.dll 即可，无需 CUDA，兼容性最好。';
  } else if (/intel|arc|iris/i.test(gpu)) {
    accel = 'directml';
    advice = '检测到 Intel 显卡：优先用 onnxruntime-directml 版；若识别异常可退回 CPU 版。';
  } else {
    advice = '未识别到独立显卡，建议先用 CPU（MKL-DNN）模式；如需 GPU 可按显卡型号选择对应的 onnxruntime 版本。';
  }
  sysCache = { gpu, gpus, cpu: cpuRaw, accel, advice, cuda: cudaCache };
  return sysCache;
}

/* ---------- 代理到 Umi-OCR ---------- */
function proxyToUmi(req, res) {
  const opts = {
    host: '127.0.0.1', port: UMI_PORT, path: req.url,
    method: req.method, headers: { ...req.headers }
  };
  delete opts.headers.host;
  const p = http.request(opts, r => {
    const h = { ...r.headers };
    h['access-control-allow-origin'] = '*';
    res.writeHead(r.statusCode, h);
    r.pipe(res);
  });
  p.on('error', e => {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({
      error: 'Umi-OCR 未运行或无法连接',
      detail: String(e && e.message || e),
      hint: '点击面板里的「启动 Umi-OCR」，或双击项目目录下的 启动.cmd'
    }));
  });
  req.pipe(p);
}

/* ---------- 请求体 / 出站请求 ---------- */
function readBody(req, limit = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}

function outbound(urlStr, { method = 'POST', payload = null, headers = {}, timeout = 180000 } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(urlStr); } catch (e) { return reject(new Error('接口地址无效：' + urlStr)); }
    const mod = u.protocol === 'https:' ? https : http;
    const data = payload == null ? null : JSON.stringify(payload);
    const h = { ...headers };
    if (data) { h['Content-Type'] = 'application/json'; h['Content-Length'] = Buffer.byteLength(data); }
    const req = mod.request({
      hostname: u.hostname, port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search, method, headers: h, timeout
    }, res => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', c => buf += c);
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(buf); } catch (e) { }
        resolve({ status: res.statusCode, json: j, raw: buf });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('请求超时')); });
    if (data) req.write(data);
    req.end();
  });
}

/* ---------- AI 配置（密钥只存在本机后端） ---------- */
// 上游错误可能是 {error:{message}} / {message} / 纯文本，提取成一句人话
function upstreamErrorText(j, status) {
  if (!j) return 'HTTP ' + status;
  if (typeof j === 'string') return j.slice(0, 300);
  const e = j.error;
  if (typeof e === 'string') return e.slice(0, 300);
  if (e && typeof e === 'object') return String(e.message || e.code || JSON.stringify(e)).slice(0, 300);
  if (j.message) return String(j.message).slice(0, 300);
  if (j.detail) return String(j.detail).slice(0, 300);
  return 'HTTP ' + status;
}

function aiCfg() {
  const c = readCfg().ai || {};
  return {
    base: c.base || '', key: c.key || '', model: c.model || '', provider: c.provider || '',
    temp: typeof c.temp === 'number' ? c.temp : 0.7,
    maxtok: typeof c.maxtok === 'number' ? c.maxtok : 2048
  };
}
function saveAiCfg(patch) {
  const cur = aiCfg();
  const next = { ...cur };
  for (const k of ['base', 'model', 'temp', 'maxtok', 'provider']) {
    if (patch[k] !== undefined && patch[k] !== null && patch[k] !== '') next[k] = patch[k];
  }
  if (patch.key) next.key = String(patch.key).trim();
  writeCfg({ ...readCfg(), ai: next });
  return next;
}
function maskKey(k) {
  if (!k) return '';
  if (k.length <= 10) return '••••';
  return k.slice(0, 5) + '••••' + k.slice(-4);
}


function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.join(ROOT, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Last-Modified': st.mtime.toUTCString()
    });
    fs.createReadStream(file).pipe(res);
  });
}

/* ---------- 路由 ---------- */
const server = http.createServer(async (req, res) => {
  const u = req.url.split('?')[0];
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }

  try {
    if (u === '/api/materials/save' && req.method === 'POST') {
      let body;
      try { body = await readBody(req, 80 * 1024 * 1024); }
      catch (e) {
        res.writeHead(400, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: String(e && e.message || e) }));
      }
      const dir = (body.dir || 'materials');
      const name = String(body.name || 'unnamed').replace(/[\\/:*?"<>|]/g, '_');
      try {
        const target = path.resolve(ROOT, dir);
        if (!target.startsWith(ROOT)) throw new Error('非法路径');
        if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });
        const file = path.join(target, name);
        const b64 = String(body.dataBase64 || '');
        fs.writeFileSync(file, Buffer.from(b64, 'base64'));
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: true, path: file, size: fs.statSync(file).size }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: String(e && e.message || e) }));
      }
    }
    /* ---------- 画布指令通道 ---------- */
    if (u === '/api/canvas/invoke' && req.method === 'POST') {
      let body;
      try { body = await readBody(req, 96 * 1024 * 1024); }
      catch (e) {
        res.writeHead(400, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: String(e && e.message || e) }));
      }
      const action = String(body.action || '');
      if (!action) {
        res.writeHead(400, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: '缺少 action' }));
      }
      if (!canvasOnline()) {
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({
          ok: false,
          error: '画布未连接：请先在浏览器打开 http://127.0.0.1:' + PORT + '/ 并保持页面开启（画布操作需要在页面里执行）'
        }));
      }
      const id = 'c' + (canvasNextId++);
      const p = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          canvasPending.delete(id);
          reject(new Error('画布执行超时：页面 10 分钟内未回报（可能页面被关闭或卡住）'));
        }, 10 * 60 * 1000);
        canvasPending.set(id, { resolve, reject, timer });
      });
      canvasQueue.push({ id, action, params: body.params || {} });
      try {
        const result = await p;
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: true, id, result }));
      } catch (e) {
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, id, error: String(e && e.message || e) }));
      }
    }
    if (u === '/api/canvas/poll') {
      // 前端会话标识：只把指令派发给「当前活跃会话」，
      // 避免页面刷新后残留的旧长轮询把指令抢走却送不到人
      const cid = String(req.headers['x-canvas-client'] || '');
      if (cid) canvasClient = cid;
      canvasLastSeen = Date.now();          // 页面在线心跳
      const deadline = Date.now() + 25000;  // 长轮询，最多等 25 秒
      while (Date.now() < deadline) {
        // 已派发但超时未回报的指令重新入队（页面崩溃/刷新兜底）
        for (const [k, v] of canvasInflight) {
          if (Date.now() - v.at > 20000) {
            canvasInflight.delete(k);
            if (v.tries < 3) {
              v.tries++; v.at = Date.now();
              canvasQueue.push(v.cmd);
              log('[画布] 指令超时未回报，已重派（第' + v.tries + '次）: ' + v.cmd.action);
            }
          }
        }
        // 旧会话的连接不参与派发
        if (cid && canvasClient && cid !== canvasClient) {
          await sleep(250);
          continue;
        }
        const cmd = canvasQueue.shift();
        if (cmd) {
          canvasInflight.set(cmd.id, { cmd, at: Date.now(), tries: 0 });
          log('[画布] 执行指令: ' + cmd.action);
          res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
          return res.end(JSON.stringify({ ok: true, id: cmd.id, action: cmd.action, params: cmd.params }));
        }
        await sleep(250);
      }
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true, empty: true }));
    }
    if (u === '/api/canvas/result' && req.method === 'POST') {
      let body;
      try { body = await readBody(req, 96 * 1024 * 1024); }
      catch (e) {
        res.writeHead(400, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: String(e && e.message || e) }));
      }
      const id = String(body.id || '');
      canvasInflight.delete(id);
      const p = canvasPending.get(id);
      if (!p) {
        res.writeHead(404, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: '指令已过期或已完成' }));
      }
      clearTimeout(p.timer);
      canvasPending.delete(id);
      if (body.ok === false) p.reject(new Error(String(body.error || '页面执行失败')));
      else p.resolve(body.result === undefined ? null : body.result);
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true }));
    }
    if (u === '/api/quit' && req.method === 'POST') {
      // 仅本机可调；供「停止.cmd」优雅关闭后端（顺带结束自己拉起的 Umi-OCR）
      const ip = String(req.socket.remoteAddress || '');
      if (ip !== '127.0.0.1' && ip !== '::1' && ip !== '::ffff:127.0.0.1') {
        res.writeHead(403); return res.end('forbidden');
      }
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      res.end(JSON.stringify({ ok: true }));
      log('收到退出指令，正在关闭…');
      setTimeout(() => {
        try {
          if (umiProcess && umiProcess.pid) {
            cp.spawnSync('taskkill', ['/PID', String(umiProcess.pid), '/T', '/F'], { windowsHide: true });
          }
        } catch (e) { }
        try {
          if (xiaomiProcess && xiaomiProcess.pid) {
            cp.spawnSync('taskkill', ['/PID', String(xiaomiProcess.pid), '/T', '/F'], { windowsHide: true });
          }
        } catch (e) { }
        try { stopXiaomi(); } catch (e) { }
        try { server.close(); } catch (e) { }
        setTimeout(() => process.exit(0), 800);
      }, 300);
      return;
    }
    if (u === '/api/status') {
      const st = await umiStatus();
      const xm = await xiaomiStatus();
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true, backend: { port: PORT, version: '1.0' }, umi: st, xiaomi: xm }));
    }
    if (u === '/api/xiaomi/status') {
      const st = await xiaomiStatus();
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true, ...st }));
    }
    if (u === '/api/xiaomi/progress') {
      try {
        const r = await outbound('http://127.0.0.1:' + XIAOMI_PORT + '/progress', { method: 'GET', timeout: 3000 });
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(r.raw || JSON.stringify({ ok: true, active: false }));
      } catch (e) {
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: true, active: false, error: String(e && e.message || e) }));
      }
    }
    if (u === '/api/xiaomi/open') {
      const dir = findXiaomiDir();
      if (!dir) {
        res.writeHead(404, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: '未找到 Xiaomi-OCR-0 目录' }));
      }
      try { cp.exec(`explorer "${dir}"`, { windowsHide: true }); } catch (e) { }
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true, path: dir }));
    }
    if (u === '/api/xiaomi/install' && req.method === 'POST') {
      let body = {};
      try { body = await readBody(req, 1024 * 1024); } catch (e) { }
      const target = xiaomiInstallTarget();
      if (xiaomiInstalling) {
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: true, installing: true, target }));
      }
      const script = path.join(ROOT, 'install-xiaomi.ps1');
      if (!fs.existsSync(script)) {
        res.writeHead(500, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: '发布包缺少 install-xiaomi.ps1，请重新解压完整包' }));
      }
      try {
        fs.mkdirSync(target, { recursive: true });
        const pySrc = path.join(ROOT, 'xiaomi-ocr', 'xiaomi_ocr_server.py');
        if (fs.existsSync(pySrc)) fs.copyFileSync(pySrc, path.join(target, 'xiaomi_ocr_server.py'));
        writeCfg({ ...readCfg(), xiaomiOcrPath: target });
        fs.writeFileSync(path.join(target, 'install-state.json'),
          JSON.stringify({ stage: 'starting', pct: 0, code: 'starting', ok: false }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: '准备安装目录失败：' + String(e && e.message || e) }));
      }
      const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-TargetDir', target];
      if (body.checkOnly) args.push('-CheckOnly');
      xiaomiInstalling = true;
      try {
        const p = cp.spawn('powershell', args, { cwd: ROOT, windowsHide: true, stdio: 'ignore' });
        p.on('exit', code => { xiaomiInstalling = false; log('[Xiaomi] 安装进程退出：' + code); });
        p.on('error', e => { xiaomiInstalling = false; log('[Xiaomi] 安装进程启动失败：' + String(e && e.message || e)); });
      } catch (e) {
        xiaomiInstalling = false;
        res.writeHead(500, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: '启动安装脚本失败：' + String(e && e.message || e) }));
      }
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true, installing: true, target, checkOnly: !!body.checkOnly }));
    }
    if (u === '/api/xiaomi/install/progress') {
      const target = xiaomiInstallTarget();
      const state = xiaomiInstallState(target);
      const dir = findXiaomiDir();
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true, installing: xiaomiInstalling, target, state, installed: !!dir, dir }));
    }
    if (u === '/api/xiaomi/start') {
      if (xiaomiStarting) {
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: true, starting: true, message: 'Xiaomi-OCR 正在启动…' }));
      }
      xiaomiStarting = true; xiaomiStartMsg = '正在启动 Xiaomi-OCR…';
      startXiaomi().then(r => {
        xiaomiStarting = false;
        xiaomiStartMsg = r.ok ? (r.message || 'Xiaomi-OCR 已启动') : (r.error || '启动失败');
        if (!r.ok) log('Xiaomi-OCR 启动失败：' + (r.error || '') + (r.hint ? '（' + r.hint + '）' : ''));
      }).catch(e => { xiaomiStarting = false; xiaomiStartMsg = String(e && e.message || e); });
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true, starting: true, message: 'Xiaomi-OCR 正在启动…' }));
    }
    if (u === '/api/xiaomi/ocr' && req.method === 'POST') {
      let body;
      try { body = await readBody(req, 200 * 1024 * 1024); }
      catch (e) {
        res.writeHead(400, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: String(e && e.message || e) }));
      }
      try {
        const r = await outbound('http://127.0.0.1:' + XIAOMI_PORT + '/ocr', {
          method: 'POST', payload: body, timeout: 30 * 60 * 1000
        });
        res.writeHead(r.status || 200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(r.raw || JSON.stringify({ ok: false, error: 'Xiaomi-OCR 无响应' }));
      } catch (e) {
        res.writeHead(502, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: '连接 Xiaomi-OCR 失败：' + String(e && e.message || e) }));
      }
    }
    if (u === '/api/system') {
      const s = await systemInfo();
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify(s));
    }
    if (u === '/api/umi/start') {
      // 立即返回，后台启动（Umi-OCR 初始化约 30 秒，不能让前端干等）
      if (umiStarting) {
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: true, starting: true, message: 'Umi-OCR 正在启动…' }));
      }
      umiStarting = true; umiStartMsg = '正在启动 Umi-OCR…';
      startUmi().then(r => {
        umiStarting = false;
        umiStartMsg = r.ok ? (r.message || 'Umi-OCR 已就绪') : (r.error || '启动失败');
      }).catch(e => { umiStarting = false; umiStartMsg = String(e && e.message || e); });
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true, starting: true, message: 'Umi-OCR 正在启动…' }));
    }
    if (u === '/api/umi/show' && req.method === 'POST') {
      const r = await showUmiWindow();
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify(r));
    }
    if (u === '/api/umi/open') {
      const exe = findUmiExe();
      if (!exe) { res.writeHead(404, { 'Content-Type': MIME['.json'], ...cors }); return res.end(JSON.stringify({ ok: false, error: '未找到 Umi-OCR.exe' })); }
      try {
        cp.exec(`explorer /select,"${exe}"`, { windowsHide: true });
      } catch (e) { }
      res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ ok: true, path: exe }));
    }
    if (u === '/api/ai/config') {
      const a = aiCfg();
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({
          ok: true, base: a.base, model: a.model, temp: a.temp, maxtok: a.maxtok, provider: a.provider,
          hasKey: !!a.key, keyMask: maskKey(a.key), storedIn: 'backend'
        }));
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const a = saveAiCfg(body);
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({
          ok: true, base: a.base, model: a.model, temp: a.temp, maxtok: a.maxtok, provider: a.provider,
          hasKey: !!a.key, keyMask: maskKey(a.key), storedIn: 'backend'
        }));
      }
    }
    if (u === '/api/ai/test') {
      const a = aiCfg();
      if (!a.base || !a.key) {
        res.writeHead(400, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: '尚未配置接口地址或密钥' }));
      }
      try {
        // 用模型列表探活，不消耗额度；顺带校验「模型名」是否真的存在
        const r = await outbound(String(a.base).replace(/\/$/, '') + '/models', { method: 'GET', headers: { Authorization: 'Bearer ' + a.key }, timeout: 20000 });
        if (r.status >= 200 && r.status < 300) {
          const ids = (r.json && r.json.data || []).map(x => x.id).filter(Boolean);
          const cur = a.model || '';
          const exact = cur && ids.includes(cur);
          const ci = cur && ids.find(x => x.toLowerCase() === cur.toLowerCase());   // 大小写不一致
          const modelOk = !ids.length ? true : (exact ? true : false);
          const suggest = !exact && ci ? ci : '';
          res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
          return res.end(JSON.stringify({
            ok: true, models: ids, modelOk, suggest, currentModel: cur,
            message: modelOk ? '连接成功' + (ids.length ? '（可用模型 ' + ids.length + ' 个）' : '')
              : '连接成功，但模型名「' + cur + '」不在可用列表里',
            hint: modelOk ? '' : (suggest
              ? '模型名大小写不一致，应为：' + suggest
              : (ids.length ? '可用模型：' + ids.slice(0, 12).join('、') : '该接口未提供模型列表，请手动确认模型名'))
          }));
        }
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: 'HTTP ' + r.status + ' ' + upstreamErrorText(r.json, r.status) }));
      } catch (e) {
        res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ ok: false, error: String(e && e.message || e) }));
      }
    }
    if (u === '/api/ai/chat') {
      const a = aiCfg();
      if (!a.base || !a.key) {
        res.writeHead(400, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ error: 'NO_CONFIG', message: '本机后端尚未配置 AI 接口' }));
      }
      let body;
      try { body = await readBody(req); }
      catch (e) {
        res.writeHead(400, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({ error: String(e && e.message || e) }));
      }
      const model = body.model || a.model || 'deepseek-chat';
      const payload = { model, messages: body.messages || [] };
      // 新模型（gpt-5/6、o 系列）只接受默认温度，传自定义温度会 400
      const isNewSeries = /^(gpt-5|gpt-6|o1|o3|o4)/i.test(model);
      if (!isNewSeries) payload.temperature = body.temperature != null ? body.temperature : a.temp;
      // 新模型用 max_completion_tokens，旧模型用 max_tokens
      const mt = body.max_tokens != null ? body.max_tokens : a.maxtok;
      if (mt) {
        if (isNewSeries) payload.max_completion_tokens = mt;
        else payload.max_tokens = mt;
      }
      // 上游限流(429)或服务端错误(5xx)时自动重试，最多 3 次
      let attempt = 0, lastErr = null;
      while (attempt < 3) {
        try {
          const r = await outbound(String(a.base).replace(/\/$/, '') + '/chat/completions', {
            method: 'POST', payload, headers: { Authorization: 'Bearer ' + a.key }, timeout: 300000
          });
          if ((r.status === 429 || r.status >= 500) && attempt < 2) {
            attempt++;
            await sleep(1500 * attempt);
            continue;
          }
          if (r.status >= 200 && r.status < 300) {
            res.writeHead(r.status, { 'Content-Type': MIME['.json'], ...cors });
            return res.end(r.raw || JSON.stringify({ error: '上游无响应' }));
          }
          // 上游报错 → 转成可读文本，别把 [object Object] 丢给用户
          res.writeHead(200, { 'Content-Type': MIME['.json'], ...cors });
          return res.end(JSON.stringify({
            error: '上游拒绝请求（HTTP ' + r.status + '）',
            detail: upstreamErrorText(r.json, r.status),
            raw: r.json || null
          }));
        } catch (e) {
          lastErr = e;
          if (attempt < 2) { attempt++; await sleep(1500 * attempt); continue; }
          res.writeHead(502, { 'Content-Type': MIME['.json'], ...cors });
          return res.end(JSON.stringify({ error: '上游请求失败', detail: String(e && e.message || e) }));
        }
      }
      res.writeHead(502, { 'Content-Type': MIME['.json'], ...cors });
      return res.end(JSON.stringify({ error: '上游请求失败', detail: String(lastErr && lastErr.message || '') }));
    }
    // OCR / 文档识别 → 转发
    if (u.startsWith('/api/ocr') || u.startsWith('/api/doc')) {
      if (!(await portOpen(UMI_PORT))) {
        res.writeHead(502, { 'Content-Type': MIME['.json'], ...cors });
        return res.end(JSON.stringify({
          error: 'Umi-OCR 未运行',
          hint: '点面板里的「启动 Umi-OCR」，或双击 启动.cmd'
        }));
      }
      return proxyToUmi(req, res);
    }
    return serveStatic(req, res, u);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': MIME['.json'], ...cors });
    res.end(JSON.stringify({ error: String(e && e.message || e) }));
  }
});

// 预热显卡/CPU 信息，避免前端第一次查询等待过久
systemInfo().catch(() => { });

server.listen(PORT, '127.0.0.1', async () => {
  log('期末急救包 本地后端已启动：http://127.0.0.1:' + PORT + '/');
  const st = await umiStatus();
  log(st.running
    ? '  ✓ 检测到 Umi-OCR 已在运行（' + UMI_PORT + '）'
    : '  · Umi-OCR 未运行，正在尝试自动启动…');
  if (!st.running) {
    const r = await startUmi();
    log(r.ok ? '  ✓ ' + r.message : '  ✗ ' + r.error + (r.hint ? '（' + r.hint + '）' : ''));
  }
});
