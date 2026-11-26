/**
 * 期末急救包 · MCP Server（零依赖，stdio transport / JSON-RPC 2.0）
 *
 * 把本机的资料读取、全文检索、OCR（Umi-OCR）与 AI 调用暴露成 MCP 工具，
 * 由接入的 AI 客户端自行按「性价比 / 准确性」权衡选择读取方式：
 *   · 只想知道"讲义里有没有提到某内容" → search_materials（token 极低）
 *   · 需要原文措辞                     → read_text（低）
 *   · 需要长文档全文                   → ocr_to_markdown（约为图片的 1/4）
 *   · 需要看公式/图表/版式              → read_as_image（最贵但最准）
 *
 * 启动：node mcp-server.js
 * 配置：mcp-config.json（资料目录、后端地址）
 */
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = __dirname;
const CFG_FILE = path.join(ROOT, 'mcp-config.json');

function loadCfg() {
  let c = {};
  try { c = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); } catch (e) { }
  return {
    dirs: (c.dirs && c.dirs.length) ? c.dirs : [path.join(ROOT, 'materials')],
    backend: c.backend || 'http://127.0.0.1:8777',
    umiBase: c.umiBase || 'http://127.0.0.1:1224',
    maxFileBytes: c.maxFileBytes || 40 * 1024 * 1024,
    searchSnippet: c.searchSnippet || 220,
    defaultMaxChars: c.defaultMaxChars || 60000
  };
}
const CFG = loadCfg();

const TEXT_EXT = new Set(['.md', '.txt', '.json', '.csv', '.tsv', '.log', '.yaml', '.yml', '.ini', '.cfg', '.xml', '.html', '.htm', '.js', '.mjs', '.ts', '.py', '.java', '.go', '.rs', '.c', '.cpp', '.h', '.sql', '.tex', '.bib', '.srt', '.vtt']);
const IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp']);
const IMG_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp' };

const isText = f => TEXT_EXT.has(f.ext);
const isImage = f => IMG_EXT.has(f.ext);
const isPdf = f => f.ext === '.pdf';

/* ---------------- 工具实现 ---------------- */

function scanFiles() {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 5) return;
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const e of ents) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'materials_out') continue;
      const p = path.join(dir, e.name);
      let st;
      try { st = fs.statSync(p); } catch (err) { continue; }
      if (e.isDirectory()) { walk(p, depth + 1); continue; }
      if (!st.isFile()) continue;
      out.push({
        path: p, name: e.name, dir: path.dirname(p),
        size: st.size, mtime: st.mtimeMs,
        ext: path.extname(e.name).toLowerCase(),
        kind: isImage({ ext: path.extname(e.name).toLowerCase() }) ? 'image'
          : isPdf({ ext: path.extname(e.name).toLowerCase() }) ? 'pdf'
            : isText({ ext: path.extname(e.name).toLowerCase() }) ? 'text' : 'other'
      });
    }
  };
  for (const d of CFG.dirs) {
    if (fs.existsSync(d)) walk(d, 0);
    else out.push({ path: d, name: path.basename(d), dir: path.dirname(d), size: 0, mtime: 0, ext: '', kind: 'missing' });
  }
  return out;
}

function readTextSafe(file) {
  try {
    const st = fs.statSync(file.path);
    if (st.size > CFG.maxFileBytes) return null;
    return fs.readFileSync(file.path, 'utf8');
  } catch (e) { return null; }
}

/** 粗略 token 估算：中文按 0.75 token/字，英文按 1 token/4 字符 */
function estimateTokens(str) {
  if (!str) return 0;
  let cjk = 0;
  for (const ch of str) {
    const c = ch.codePointAt(0);
    if ((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3000 && c <= 0x303f) || (c >= 0xff00 && c <= 0xffef)) cjk++;
  }
  const other = str.length - cjk;
  return Math.ceil(cjk * 0.75 + other / 4);
}

function httpJson(url, opts = {}, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = body == null ? null : (Buffer.isBuffer(body) ? body : JSON.stringify(body));
    const headers = { ...(opts.headers || {}) };
    if (data) {
      if (!Buffer.isBuffer(body)) headers['Content-Type'] = 'application/json';  // Buffer(multipart) 保留自带 Content-Type
      headers['Content-Length'] = Buffer.byteLength(data);
    }
    const req = http.request({
      hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search,
      method: opts.method || (data ? 'POST' : 'GET'), headers, timeout: opts.timeout || 300000
    }, res => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', c => buf += c);
      res.on('end', () => {
        let j = null; try { j = JSON.parse(buf); } catch (e) { }
        resolve({ status: res.statusCode, json: j, raw: buf });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('请求超时')));
    if (data) req.write(data);
    req.end();
  });
}

/** 检查 Umi-OCR 端口是否在监听 */
function portOpen(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const net = require('net');
    const s = net.connect({ port, host });
    const done = v => { try { s.destroy(); } catch (e) { } resolve(v); };
    s.setTimeout(1500, () => done(false));
    s.on('connect', () => done(true));
    s.on('error', () => done(false));
  });
}

/** 确保 Umi-OCR 在运行：没在跑就让本地后端把它拉起来 */
async function ensureUmi() {
  const port = Number(new URL(CFG.umiBase).port || 1224);
  if (await portOpen(port)) return true;
  try {
    // 后端会异步拉起 Umi-OCR，这里等它真正监听端口
    await httpJson(CFG.backend.replace(/\/$/, '') + '/api/umi/start', { method: 'POST', timeout: 30000 });
  } catch (e) { }
  for (let i = 0; i < 45; i++) {
    await new Promise(r => setTimeout(r, 2000));
    if (await portOpen(port)) return true;
  }
  return false;
}

/** 用 Umi-OCR 把图片转文字 */
async function ocrImage(file) {
  if (!(await ensureUmi())) throw new Error('Umi-OCR 未运行，且无法自动启动（可双击「启动.cmd」后重试）');
  const b64 = fs.readFileSync(file.path).toString('base64');
  const r = await httpJson(CFG.umiBase.replace(/\/$/, '') + '/api/ocr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    timeout: 180000
  }, { base64: b64, options: { 'data.format': 'text', 'tbpu.parser': 'multi_para', 'ocr.cls': false, 'ocr.limit_side_len': 4320 } });
  if (r.status !== 200) throw new Error('Umi-OCR 返回 HTTP ' + r.status);
  if (!r.json || r.json.code !== 100) throw new Error('Umi-OCR 识别失败：' + ((r.json && r.json.data) || '未知'));
  return typeof r.json.data === 'string' ? r.json.data : JSON.stringify(r.json.data);
}

/** 用 Umi-OCR 做 PDF 文档识别 */
async function ocrPdf(file) {
  if (!(await ensureUmi())) throw new Error('Umi-OCR 未运行，且无法自动启动（可双击「启动.cmd」后重试）');
  const base = CFG.umiBase.replace(/\/$/, '');
  const boundary = '----mcp' + Date.now();
  const buf = fs.readFileSync(file.path);
  let body = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="json"\r\n\r\n` +
    JSON.stringify({ 'tbpu.parser': 'multi_para', 'data.format': 'text' }) + '\r\n' +
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\n` +
    `Content-Type: application/pdf\r\n\r\n`, 'utf8');
  body = Buffer.concat([body, buf, Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8')]);
  const up = await httpJson(base + '/api/doc/upload', {
    method: 'POST', headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary }, timeout: 300000
  }, body);
  if (!up.json || up.json.code !== 100) throw new Error('上传失败：' + ((up.json && up.json.data) || '未知'));
  const id = up.json.data;
  const deadline = Date.now() + 10 * 60 * 1000;
  let text = '';
  try {
    while (Date.now() < deadline) {
      const rp = await httpJson(base + '/api/doc/result', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, timeout: 60000
      }, { id, is_data: true, is_unread: true, format: 'text' });
      if (!rp.json || rp.json.code !== 100) throw new Error('查询失败');
      if (rp.json.data) text += (text ? '\n' : '') + rp.json.data;
      if (rp.json.is_done) {
        if (rp.json.state === 'failure' && !text) throw new Error(rp.json.message || '识别失败');
        return text;
      }
      await new Promise(r => setTimeout(r, 700));
    }
    throw new Error('识别超时（10 分钟）');
  } finally {
    try { await httpJson(base + '/api/doc/clear/' + encodeURIComponent(id), { method: 'GET', timeout: 10000 }); } catch (e) { }
  }
}

/* ---------------- 工具清单 ---------------- */

const TOOLS = [
  {
    name: 'list_materials',
    description: '列出本机资料库中的文件（名称/类型/大小/路径）。零 token 成本，建议作为第一步：先看有什么，再决定用什么方式读取。',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['all', 'text', 'pdf', 'image'], description: '按类型过滤，默认 all' }
      }
    }
  },
  {
    name: 'search_materials',
    description: '在资料库的文本内容里做关键词检索，只返回命中片段而非全文。最省 token 的读法，适合"讲义里有没有提到某内容"这类问题。返回会标明来源文件与行号。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词（中文可直接整词；多个词用空格分隔表示都需命中）' },
        maxResults: { type: 'number', description: '最多返回多少条命中，默认 20' }
      },
      required: ['query']
    }
  },
  {
    name: 'read_text',
    description: '读取文本类文件（.md/.txt/代码等）的原文内容。成本低、准确性高（拿到的是原始措辞）。适合需要引用原文或做精确总结时使用。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '文件绝对路径（可用 list_materials 或 search_materials 返回的路径）' },
        maxChars: { type: 'number', description: '最多返回字符数，默认 60000' }
      },
      required: ['path']
    }
  },
  {
    name: 'ocr_to_markdown',
    description: '调用本机 Umi-OCR（离线、不花钱、不上传）把 PDF 或图片转成 Markdown 文字。token 成本约为同样内容直接看图的 1/4，准确率高。长文档要全文文字时优先用它。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'PDF 或图片的绝对路径' },
        maxChars: { type: 'number', description: '最多返回字符数，默认 60000' }
      },
      required: ['path']
    }
  },
  {
    name: 'read_as_image',
    description: '把图片/扫描页以图片形式交给你的多模态视觉能力。token 成本最高（实测一张 A4 讲义页约 3800 token，同内容纯文字仅约 960），但对公式、图表、版式的理解最准确。只在必须看图时用。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '图片的绝对路径' }
      },
      required: ['path']
    }
  },
  {
    name: 'convert_to_markdown',
    description: '把 PDF/图片用本地 Umi-OCR 转成 .md 并保存到资料目录，之后可用 search_materials / read_text 反复读取，不用重复 OCR。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'PDF 或图片的绝对路径' },
        outputName: { type: 'string', description: '输出的 .md 文件名（不含扩展名），默认与源文件同名' }
      },
      required: ['path']
    }
  },
  {
    name: 'estimate_tokens',
    description: '估算某段文本或某个文件会消耗多少输入 token（中文约 0.75 token/字，英文约 1 token/4 字符）。零成本，用于在读取前权衡"直接读全文"是否值得。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '估算某个文件的 token（可选）' },
        text: { type: 'string', description: '估算一段文字的 token（可选）' }
      }
    }
  },
  {
    name: 'ask_model',
    description: '调用本机已配置的 AI 接口（见 AI 设置面板）做一次提问或批量处理。适合让便宜模型先做初筛/摘要，再由你（更贵的模型）精细处理。',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '要问的问题或指令' },
        maxTokens: { type: 'number', description: '最大输出 token，默认 4000' }
      },
      required: ['prompt']
    }
  },
  {
    name: 'canvas_state',
    description: '查看期末急救包画布当前的状态：有哪些节点（资料/生成/转换）、节点 id、挂着哪些文件、连线情况、素材库有哪些文件。零 token 成本。操作画布前先调它拿 node id。',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'canvas_list_nodes',
    description: '只列出画布上的节点（比 canvas_state 精简，适合快速找 node id）。',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'canvas_create_node',
    description: '在画布上新建一个节点。可选类型：pdf/xmind/note/image/group（资料）、strategy/speedPlan/speedQuiz/practicePlan/practiceQuiz（生成）、teacher/thinking/evaluation/questionStyle（老师）、convert（转换）。返回新节点 id。',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', description: '节点类型，默认 note' },
        name: { type: 'string', description: '节点名称（可选）' },
        x: { type: 'number', description: '画布 X 坐标（可选，默认自动排布）' },
        y: { type: 'number', description: '画布 Y 坐标（可选，默认自动排布）' }
      }
    }
  },
  {
    name: 'canvas_import_material',
    description: '把资料目录里的文件导入画布（会成为资料节点，文件真实存进素材库）。也可以指定 nodeId 挂到已有转换节点上。注意：需要画布页面在浏览器里打开着。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '文件绝对路径（先用 list_materials 拿）' },
        nodeId: { type: 'string', description: '可选：挂到这个已有节点上，而不是新建节点' }
      },
      required: ['path']
    }
  },
  {
    name: 'canvas_run_convert',
    description: '在转换节点上执行转换。mode 取值：图片转 md / PDF 转 md / Word 转 PDF（本地 Umi-OCR，不花钱不上传）或用 AI 模式。useAI=false 走本地 OCR，true 走已配置的 AI 接口。返回生成的结果节点。',
    inputSchema: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '转换节点的 id' },
        mode: { type: 'string', description: '转换方式：图片转 md / PDF 转 md / Word 转 PDF' },
        useAI: { type: 'boolean', description: 'true=用 AI 接口，false/不填=用本地 Umi-OCR' }
      },
      required: ['nodeId']
    }
  },
  {
    name: 'canvas_run_generate',
    description: '触发某个生成节点（备考策略/速刷方案/题库/练习方案/老师档案等）执行生成，走应用已配置的 AI 接口。返回结果节点与内容摘要；如果结果是示例降级会在文本里明确警告。',
    inputSchema: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '生成节点的 id' },
        prompt: { type: 'string', description: '可选：临时覆盖该节点的提示词' }
      },
      required: ['nodeId']
    }
  },
  {
    name: 'canvas_connect',
    description: '在两个节点之间连一条线（引用关系）。from/to 都是 node id。',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: '起点节点 id' },
        to: { type: 'string', description: '终点节点 id' }
      },
      required: ['from', 'to']
    }
  },
  {
    name: 'canvas_delete_node',
    description: '删除画布上的一个节点（连带删除它的连线）。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '节点 id' }
      },
      required: ['id']
    }
  }
];

// 画布类工具统一补充前置说明（避免 AI 不知道需要先开页面）
for (const t of TOOLS) {
  if (t.name.startsWith('canvas_')) {
    t.description = '【需要期末急救包页面在浏览器里打开（http://127.0.0.1:8777/）并保持开启，指令将在该页面里实际执行】' + t.description;
  }
}

/* ---------------- 工具执行 ---------------- */

/** 通过后端把指令送到已打开的画布页面执行，并等待结果返回 */
async function canvasInvoke(action, params) {
  const base = CFG.backend.replace(/\/$/, '');
  const r = await httpJson(base + '/api/canvas/invoke', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, timeout: 660000
  }, { action, params: params || {} });
  if (!r.json || r.json.ok !== true) {
    throw new Error('画布指令失败：' + ((r.json && (r.json.error || r.json.message)) || ('HTTP ' + r.status)));
  }
  return r.json.result;
}

async function callTool(name, args) {
  const A = args || {};
  switch (name) {
    case 'list_materials': {
      const files = scanFiles().filter(f => (A.kind && A.kind !== 'all') ? f.kind === A.kind : true);
      if (!files.length) {
        return { content: [{ type: 'text', text: '资料库是空的。可用目录：\n' + CFG.dirs.join('\n') + '\n\n把讲义/PDF/图片放进这些目录后再试。' }] };
      }
      const lines = files.map(f => `- [${f.kind}] ${f.name}  ${(f.size / 1024).toFixed(1)}KB  ${f.path}`);
      return { content: [{ type: 'text', text: `共 ${files.length} 个文件：\n` + lines.join('\n') }] };
    }
    case 'search_materials': {
      const q = String(A.query || '').trim();
      if (!q) throw new Error('缺少 query');
      const terms = q.split(/\s+/).filter(Boolean);
      const max = Math.min(Number(A.maxResults) || 20, 100);
      const snip = CFG.searchSnippet;
      const hits = [];
      for (const f of scanFiles()) {
        if (!isText(f)) continue;
        const txt = readTextSafe(f);
        if (!txt) continue;
        const lines = txt.split(/\r?\n/);
        for (let i = 0; i < lines.length && hits.length < max * 3; i++) {
          const ln = lines[i];
          if (!ln) continue;
          const ok = terms.every(t => ln.toLowerCase().includes(t.toLowerCase()));
          if (!ok) continue;
          hits.push({ file: f, line: i + 1, text: ln.trim().slice(0, snip) });
          if (hits.length >= max) break;
        }
        if (hits.length >= max) break;
      }
      if (!hits.length) return { content: [{ type: 'text', text: `没有找到包含「${q}」的内容。` }] };
      const out = hits.slice(0, max).map(h => `【${h.file.name}】第 ${h.line} 行：${h.text}`);
      const approx = hits.reduce((s, h) => s + estimateTokens(h.text), 0);
      return {
        content: [{
          type: 'text',
          text: `命中 ${Math.min(hits.length, max)} 处（约 ${approx} token）：\n\n` + out.join('\n\n') +
            `\n\n（这是片段而非全文。如果需要上下文，用 read_text 读该文件；需要原文措辞时再用它。）`
        }]
      };
    }
    case 'read_text': {
      const f = findFile(A.path);
      if (!f) throw new Error('找不到文件：' + A.path);
      const txt = readTextSafe(f);
      if (txt == null) throw new Error('无法读取（可能不是文本或过大）：' + A.path);
      const max = Math.min(Number(A.maxChars) || CFG.defaultMaxChars, CFG.defaultMaxChars);
      const cut = txt.length > max ? txt.slice(0, max) : txt;
      return {
        content: [{
          type: 'text',
          text: `文件：${f.name}（${(f.size / 1024).toFixed(1)}KB，约 ${estimateTokens(txt)} token）\n` +
            (txt.length > max ? `⚠ 内容较长，已截断到 ${max} 字符（共 ${txt.length} 字符）。\n\n` : '') + cut
        }]
      };
    }
    case 'ocr_to_markdown': {
      const f = findFile(A.path);
      if (!f) throw new Error('找不到文件：' + A.path);
      let text;
      if (isImage(f)) text = await ocrImage(f);
      else if (isPdf(f)) text = await ocrPdf(f);
      else {
        const t = readTextSafe(f);
        if (t == null) throw new Error('该类型不支持 OCR：' + f.ext);
        text = t;
      }
      const max = Math.min(Number(A.maxChars) || CFG.defaultMaxChars, CFG.defaultMaxChars);
      const cut = text.length > max ? text.slice(0, max) : text;
      return {
        content: [{
          type: 'text',
          text: `OCR 结果：${f.name}（${text.length} 字符，约 ${estimateTokens(text)} token${text.length > max ? '，已截断' : ''}）\n\n` + cut
        }]
      };
    }
    case 'read_as_image': {
      const f = findFile(A.path);
      if (!f) throw new Error('找不到文件：' + A.path);
      if (!isImage(f)) throw new Error('不是图片：' + f.name + '（PDF 请用 ocr_to_markdown）');
      const buf = fs.readFileSync(f.path);
      if (buf.length > CFG.maxFileBytes) throw new Error('图片过大');
      return {
        content: [
          { type: 'text', text: `图片：${f.name}（${(f.size / 1024).toFixed(1)}KB；作为图片输入约 ${Math.max(500, Math.round(f.size / 1024 * 12))} token 量级，而同样内容转成文字通常只有约 1/4）` },
          { type: 'image', data: buf.toString('base64'), mimeType: IMG_MIME[f.ext] || 'image/png' }
        ]
      };
    }
    case 'convert_to_markdown': {
      const f = findFile(A.path);
      if (!f) throw new Error('找不到文件：' + A.path);
      let text;
      if (isImage(f)) text = await ocrImage(f);
      else if (isPdf(f)) text = await ocrPdf(f);
      else throw new Error('仅支持 PDF/图片转换：' + f.ext);
      const outName = (A.outputName || f.name.replace(/\.[^.]+$/, '')) + '.md';
      const outDir = CFG.dirs[0];
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      const outPath = path.join(outDir, outName);
      fs.writeFileSync(outPath, text, 'utf8');
      return {
        content: [{
          type: 'text',
          text: `已转换并保存：${outPath}\n字符数 ${text.length}，约 ${estimateTokens(text)} token。\n之后用 read_text 或 search_materials 读取，无需再次 OCR。`
        }]
      };
    }
    case 'estimate_tokens': {
      if (A.path) {
        const f = findFile(A.path);
        if (!f) throw new Error('找不到文件：' + A.path);
        const txt = isText(f) ? readTextSafe(f) : null;
        if (txt == null) throw new Error('只能估算文本文件');
        return { content: [{ type: 'text', text: `${f.name}：${txt.length} 字符，约 ${estimateTokens(txt)} input token。\n提示：同样内容若以图片形式输入，token 约为其 4 倍。` }] };
      }
      const t = String(A.text || '');
      return { content: [{ type: 'text', text: `${t.length} 字符，约 ${estimateTokens(t)} input token。` }] };
    }
    case 'ask_model': {
      const base = CFG.backend.replace(/\/$/, '');
      const r = await httpJson(base + '/api/ai/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, timeout: 300000
      }, {
        messages: [{ role: 'user', content: String(A.prompt || '') }],
        max_tokens: Number(A.maxTokens) || 4000
      });
      if (r.status !== 200) {
        const msg = (r.json && (r.json.detail || r.json.message || r.json.error)) || ('HTTP ' + r.status);
        throw new Error('调用本机 AI 失败：' + msg);
      }
      const txt = r.json && r.json.choices && r.json.choices[0] && r.json.choices[0].message && r.json.choices[0].message.content || '';
      const usage = r.json && r.json.usage ? `\n\n[usage] ${JSON.stringify(r.json.usage)}` : '';
      return { content: [{ type: 'text', text: (txt || '(空回复)') + usage }] };
    }
    /* ---------- 画布驱动：指令经后端投递到已打开的页面执行 ---------- */
    case 'canvas_state': {
      const r = await canvasInvoke('get_state', {});
      const lines = (r.nodes || []).map(n =>
        `- [${n.type}] ${n.name}  (id=${n.id})` +
        (n.files && n.files.length ? '  文件: ' + n.files.join(', ') : '') +
        (n.summary ? '  | ' + String(n.summary).slice(0, 70) : ''));
      return {
        content: [{
          type: 'text',
          text: `画布「${r.project}」共 ${r.nodeCount} 个节点：\n` + (lines.join('\n') || '(空画布)') +
            `\n\n素材库 ${(r.materials || []).length} 个文件，连线 ${(r.links || []).length} 条。`
        }]
      };
    }
    case 'canvas_list_nodes': {
      const r = await canvasInvoke('list_nodes', {});
      const lines = (r.nodes || []).map(n => `- ${n.name}  [${n.type}]  id=${n.id}`);
      return { content: [{ type: 'text', text: `共 ${r.count} 个节点：\n` + (lines.join('\n') || '(空)') }] };
    }
    case 'canvas_create_node': {
      const r = await canvasInvoke('create_node', { type: A.type || 'note', name: A.name || '', x: A.x, y: A.y });
      return { content: [{ type: 'text', text: `已创建节点：${r.name}  (id=${r.id})` }] };
    }
    case 'canvas_import_material': {
      const f = findFile(A.path);
      if (!f) throw new Error('找不到文件：' + A.path);
      const maxB = CFG.maxFileBytes || 40 * 1024 * 1024;
      if (f.size > maxB) throw new Error(`文件过大（${(f.size / 1024 / 1024).toFixed(1)}MB > ${Math.round(maxB / 1024 / 1024)}MB）`);
      const b64 = fs.readFileSync(f.path).toString('base64');
      const r = await canvasInvoke('import_material', { name: f.name, dataBase64: b64, nodeId: A.nodeId || '' });
      return {
        content: [{
          type: 'text',
          text: `已导入画布：${f.name}` + (r.attached ? `（挂到节点 ${r.nodeId}）` : `（新建资料节点 id=${r.nodeId}）`)
        }]
      };
    }
    case 'canvas_run_convert': {
      const r = await canvasInvoke('run_convert', { nodeId: A.nodeId, mode: A.mode || '', useAI: A.useAI });
      const lines = (r.results || []).map(x => `- ${x.name}${x.genMeta ? '   [' + x.genMeta + ']' : ''}`);
      const failed = lines.filter(l => l.includes('失败')).length;
      return {
        content: [{
          type: 'text',
          text: `转换完成（${r.mode}），生成 ${(r.results || []).length} 个结果节点${failed ? '，其中 ' + failed + ' 个失败' : ''}：\n` +
            (lines.join('\n') || '(无)')
        }]
      };
    }
    case 'canvas_run_generate': {
      const r = await canvasInvoke('run_generate', { nodeId: A.nodeId, prompt: A.prompt || '' });
      const degraded = /示例/.test(r.genMeta || '');
      return {
        content: [{
          type: 'text',
          text: `已生成结果节点：${r.name || r.resultId}\nmeta: ${r.genMeta || '(无)'}\n摘要: ${String(r.summary || '').slice(0, 400)}` +
            (degraded ? `\n\n⚠ 这是示例降级结果（${r.genMeta}），不是真实 AI 输出。` : '')
        }]
      };
    }
    case 'canvas_connect': {
      const r = await canvasInvoke('connect', { from: A.from, to: A.to });
      return { content: [{ type: 'text', text: r.exists ? '连线已存在' : `已连线：${r.from} → ${r.to}` }] };
    }
    case 'canvas_delete_node': {
      const r = await canvasInvoke('delete_node', { id: A.id });
      return { content: [{ type: 'text', text: '已删除节点 ' + r.deleted }] };
    }
    default:
      throw new Error('未知工具：' + name);
  }
}

function findFile(p) {
  if (!p) return null;
  const all = scanFiles();
  let hit = all.find(f => f.path === p);
  if (hit) return hit;
  const base = path.basename(p).toLowerCase();
  hit = all.find(f => f.name.toLowerCase() === base);
  if (hit) return hit;
  hit = all.find(f => f.path.toLowerCase().endsWith(String(p).toLowerCase()));
  return hit || null;
}

/* ---------------- MCP 协议 ---------------- */

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function reply(id, result) { send({ jsonrpc: '2.0', id, result }); }
function fail(id, code, message) { send({ jsonrpc: '2.0', id, error: { code, message } }); }

async function handle(msg) {
  const { id, method, params } = msg;
  try {
    switch (method) {
      case 'initialize':
        reply(id, {
          protocolVersion: '2024-11-05',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'final-aid-materials', version: '1.0.0' }
        });
        return;
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return;
      case 'ping':
        reply(id, {});
        return;
      case 'tools/list':
        reply(id, { tools: TOOLS });
        return;
      case 'tools/call': {
        const name = params && params.name;
        const args = (params && params.arguments) || {};
        try {
          const res = await callTool(name, args);
          reply(id, res);
        } catch (e) {
          reply(id, { content: [{ type: 'text', text: '工具执行失败：' + (e && e.message || e) }], isError: true });
        }
        return;
      }
      case 'resources/list':
        reply(id, { resources: scanFiles().filter(f => f.kind !== 'missing').map(f => ({
          uri: 'file:///' + f.path.replace(/\\/g, '/'),
          name: f.name,
          description: `${f.kind} · ${(f.size / 1024).toFixed(1)}KB`,
          mimeType: isImage(f) ? (IMG_MIME[f.ext] || 'image/png') : (isPdf(f) ? 'application/pdf' : 'text/plain')
        })) });
        return;
      default:
        if (id != null) fail(id, -32601, 'Method not found: ' + method);
    }
  } catch (e) {
    if (id != null) fail(id, -32603, String(e && e.message || e));
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk;
  let idx;
  while ((idx = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (e) { continue; }
    if (Array.isArray(msg)) msg.forEach(handle);
    else handle(msg);
  }
});
process.stdin.on('end', () => process.exit(0));

process.stderr.write('[final-aid-mcp] 已启动。资料目录：' + CFG.dirs.join(' | ') + '\n');
