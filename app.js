'use strict';

/* ============ 工具 ============ */
const BACKEND_DEFAULT='http://127.0.0.1:8777';   // 本地后端地址
// 云端纯浏览器版：从非本机地址打开（部署到公网）→ 不连本地后端，密钥只留在访客自己的浏览器
const CLOUD_MODE = /^https?:$/.test(location.protocol)
  && !/^(localhost|127\.0\.0\.1|\[::1\]|::1)$/i.test(String(location.hostname||''));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const stage = $('#stage'), canvas = $('#canvas'), nodesEl = $('#nodes'), svg = $('#connections'), connTags = $('#conn-tags');
const minimap = $('#minimap'), mmViewport = $('#minimap-viewport');
const addPanel = $('#add-panel'), addBody = $('#add-body'), addSearch = $('#add-search-input');
const contextMenu = $('#context-menu'), blankMenu = $('#blank-menu'), portMenu = $('#port-menu'), moreMenu = $('#more-menu');
const selPlus = $('#sel-plus'), selGenMenu = $('#sel-gen-menu');
const promptPanel = $('#prompt-panel'), ppBody = $('#pp-body');
const convertPanel = $('#convert-panel'), cpUseAI = $('#cp-use-ai');
const settingsPanel = $('#settings-panel'), guidePanel = $('#guide-panel'), localPanel = $('#local-panel');
const fileInput = $('#file-input'), toastEl = $('#toast'), saveStatus = $('#save-status'), zoomLabel = $('#zoom-label');

const STORE_KEY = 'final-aid-canvas-v1';        // 旧版单画布（仅首次迁移时读）
const CANVAS_KEY = 'final-aid-canvases-v1';     // v91 多画布
const SIDEBAR_KEY = 'final-aid-sidebar-open';   // 侧边栏展开状态
const CFG_KEY = 'final-aid-ai-config-v1';
const STORAGE_KEY = 'final-aid-assets-v1';

/* ============ 节点类型定义 ============ */
const NODE_TYPES = {
  // 资料
  pdf:    { group:'mat', icon:'▤', title:'PDF 文档',   desc:'课件 / 讲义 / 真题' },
  xmind:  { group:'mat', icon:'⌘', title:'Xmind 导图', desc:'知识结构 / 笔记导图' },
  note:   { group:'mat', icon:'≡', title:'文字笔记',   desc:'Markdown / TXT / Word' },
  image:  { group:'mat', icon:'▧', title:'图片资料',   desc:'板书 / 截图 / 拍照' },
  group:  { group:'mat', icon:'▦', title:'资料组',     desc:'一次拖入的多份文件' },
  // 生成
  strategy:    { group:'gen', icon:'✦', title:'备考策略',   desc:'阶段规划 / 时间分配 / 重点' },
  speedPlan:   { group:'gen', icon:'⇢', title:'速刷方案',   desc:'高频考点 / 快速过一遍' },
  speedQuiz:   { group:'gen', icon:'◈', title:'速刷题库',   desc:'精选高频题 + 答案' },
  practicePlan:{ group:'gen', icon:'◎', title:'练习方案',   desc:'专项训练 / 分层练习' },
  practiceQuiz:{ group:'gen', icon:'◍', title:'练习题库',   desc:'分章节练习题 + 解析' },
  // 老师
  teacher:     { group:'tea', icon:'◆', title:'老师档案',   desc:'信息 / 性格 / 授课风格' },
  thinking:    { group:'tea', icon:'◉', title:'思路分析',   desc:'讲课逻辑 / 强调点' },
  evaluation:  { group:'tea', icon:'◫', title:'多维评估',   desc:'难度 / 深度 / 考察维度' },
  questionStyle:{ group:'tea', icon:'?', title:'出题策略',  desc:'题型偏好 / 命题规律' },
  convert:      { group:'conv', icon:'⇄', title:'转换',       desc:'把资料转换成其它格式' }
};
const GROUPS = [
  { key:'mat', label:'资料节点', types:['pdf','xmind','note','image','group'] },
  { key:'gen', label:'生成内容', types:['strategy','speedPlan','speedQuiz','practicePlan','practiceQuiz'] },
  { key:'tea', label:'老师分析', types:['teacher','thinking','evaluation','questionStyle'] }
];
const QUIZ_TYPES = ['speedQuiz','practiceQuiz'];   // 题库类节点：支持模板 / 在线 AI 两种模式

/* ============ 各类生成节点的默认提示词（可在菜单设置里修改） ============ */
// 每条都针对该节点的功能定制；{files} 会替换成节点已集合的文件名列表
const DEFAULT_PROMPTS = {
  strategy:    '根据我上传的资料，先梳理出本学期/本章的知识框架与高频考点，再按「夯实基础 → 强化专项 → 冲刺模拟」三阶段制定备考策略：每阶段给出时间分配、重点任务、检验标准和调整建议。',
  speedPlan:   '基于上传的资料提炼高频高分考点，按「分值密度 × 掌握难度」排序，生成一份限时速刷方案：每个考点标注建议用时、必做典型题和一句话结论，总量控制在半天以内。',
  speedQuiz:   '从上传的资料中抽取高频考点，编成一套速刷题库：10～15 道选择/判断题为主，难度由易到难，每题附答案与一句话解析，并标出易错点。',
  practicePlan:'根据上传资料按章节拆解知识点，设计分层练习方案：基础层巩固概念、进阶层训练应用、综合层做跨章融合，每层给出题量、建议时长与达标标准。',
  practiceQuiz:'依据上传资料按章节编排练习题库，每章 6～10 题，覆盖选择、填空、简答与计算，题目后附详细解析和对应知识点，便于做完即核对。',
  thinking:    '分析上传的老师讲义/课堂笔记，还原其讲课思路：先讲什么、如何引入概念、用什么例题验证、最后怎么收束，并提炼出可复用的解题路径与强调点。',
  evaluation:  '从上传的资料出发，对老师的教学做多维评估：内容准确度、讲解深度、板书/课件质量、节奏与互动、例题适切性，每一维给出评分（1-5）与具体改进建议。',
  questionStyle:'归纳上传资料中体现的命题规律：偏好的题型、常考的角度、设问方式与难度梯度，总结高频出题模式，并预测可能的出题方向。'
};
// 当前生效的默认提示词：用户改过的优先，否则用内置默认
function defaultPrompt(type){
  return (state.cfg&&state.cfg.prompts&&state.cfg.prompts[type])
    || DEFAULT_PROMPTS[type]
    || '根据我上传的资料，帮我生成相关内容。';
}

/* ============ 文件类型自动识别 ============ */
const EXT_KIND={
  pdf:'pdf', xmind:'xmind', xmind8:'xmind', mind:'xmind',
  png:'image', jpg:'image', jpeg:'image', gif:'image', webp:'image', bmp:'image', svg:'image', heic:'image', tif:'image', tiff:'image',
  md:'note', txt:'note', doc:'note', docx:'note', rtf:'note', odt:'note', wps:'note', pages:'note',
  ppt:'note', pptx:'note', key:'note', odp:'note',
  xls:'note', xlsx:'note', csv:'note', ods:'note', numbers:'note',
  epub:'note', mobi:'note',
  zip:'note', rar:'note', '7z':'note', tar:'note', gz:'note',
  json:'note', xml:'note', html:'note', htm:'note'
};
const KIND_META={
  pdf:'PDF 文档', xmind:'思维导图', image:'图片', note:'文本/文档'
};
function detectFileType(name){
  const ext=(String(name).split('.').pop()||'').toLowerCase();
  return EXT_KIND[ext]||'note';
}
function kindLabel(type){ return KIND_META[type]||'文本/文档'; }

/* ============ 示例内容（原型：生成节点填入的结构化示例） ============ */
const SAMPLE = {
  strategy: {
    summary:'基于所选资料，按「夯实 → 强化 → 冲刺」三阶段推进。',
    list:['第 1 阶段（3 天）：过一遍基础概念与公式，标记薄弱点','第 2 阶段（4 天）：针对高频考点专项练习，错题回流','第 3 阶段（2 天）：整套真题模拟 + 错题复盘']
  },
  speedPlan: {
    summary:'按分值密度排序，优先拿下高频高分考点。',
    list:['高频考点 A：2 小时，配合 10 道典型题','高频考点 B：1.5 小时，整理易错清单','中频考点：1 小时，快速浏览 + 记忆口诀']
  },
  speedQuiz: {
    summary:'精选 12 道高频题（含解析），建议限时 40 分钟。',
    list:['1. 概念判断（易）— 答案 B','2. 公式应用（中）— 答案 C','3. 综合计算（难）— 答案 A','…共 12 题，可继续补充']
  },
  practicePlan: {
    summary:'分章节 + 分层练习，先基础后综合。',
    list:['基础层：每章 5 道概念题','进阶层：每章 3 道应用题','综合层：跨章 2 道大题']
  },
  practiceQuiz: {
    summary:'按章节编排的练习题库（含详细解析）。',
    list:['第一章：8 题（选择 5 / 填空 3）','第二章：10 题（选择 6 / 计算 4）','第三章：6 题（综合）']
  },
  thinking: {
    summary:'老师讲课以「问题驱动 → 概念推导 → 例题验证」为主线。',
    list:['习惯先抛出问题再展开','强调定义边界与易混点','例题偏好从简单到综合递进']
  },
  evaluation: {
    summary:'综合评估：概念清晰、例题充实，板书节奏偏快。',
    list:['知识覆盖：★ ★ ★ ★ ☆','讲解深度：★ ★ ★ ★ ★','例题质量：★ ★ ★ ☆ ☆','节奏友好：★ ★ ★ ☆ ☆']
  },
  questionStyle: {
    summary:'命题偏重概念理解与综合应用，少有纯记忆题。',
    list:['选择题：常设 2 个强干扰项','计算题：分步给分，重过程','高频题型：材料分析 + 开放问答']
  }
};

/* ============ 示例数据 ============ */
function sampleData() {
  const n = (id,type,x,y,w,h,name,extra={}) => ({ id, type, x, y, w, h, name, ...extra });
  const nodes = [
    n('a1','pdf',30,40,250,170,'高等数学 · 第三章笔记.pdf',{ fileName:'高等数学第三章.pdf', fileSize:'2.4 MB', meta:'24 页', summary:'导数与微分：定义、求导法则、复合函数求导、隐函数求导。' }),
    n('a2','xmind',30,250,250,170,'第三章知识导图.xmind',{ fileName:'第三章.xmind', fileSize:'860 KB', meta:'36 个节点', summary:'以"导数"为中心，分支：概念 / 求导法则 / 应用 / 易错点。' }),
    n('a3','note',30,460,250,160,'课堂速记.md',{ fileName:'课堂速记.md', fileSize:'12 KB', meta:'文本', summary:'老师说：复合函数求导是本章重点，链式法则要练熟。' }),
    n('b1','teacher',350,40,250,170,'王老师 · 档案',{ teacher:'王老师', traits:'严谨 / 语速偏快 / 爱举反例', style:'问题驱动型', status:'done' }),
    n('b2','strategy',350,250,270,205,'备考策略',{ status:'done', ...SAMPLE.strategy }),
    n('b3','speedQuiz',790,40,250,195,'速刷题库',{ status:'todo' }),
    n('b4','evaluation',790,275,250,185,'老师多维评估',{ status:'todo' }),
    n('c1','practicePlan',350,495,270,190,'练习方案',{ status:'todo' })
  ];
  const links = [
    { id:uid(), from:'a1', to:'b2', ref:true }, { id:uid(), from:'a2', to:'b2', ref:true },
    { id:uid(), from:'a3', to:'b2', ref:true }, { id:uid(), from:'b2', to:'b3', ref:true },
    { id:uid(), from:'b1', to:'b4', ref:true }, { id:uid(), from:'b2', to:'c1', ref:true }
  ];
  return { nodes, links };
}

/* ============ 状态 ============ */
const state = {
  nodes: [], links: [],
  vp: { x:0, y:0, zoom:1 },
  selected: new Set(), selectedLink:null,
  tool: 'select', mode: 'select',
  showLinks: true, light: false,
  linkSource: null,
  projectName: '我的备考计划',
  canvases: {},          // { id: {id,name,nodes,links,vp,createdAt,mtime} }
  activeCanvasId: '',
  storage: [],   // 收纳盒：全局唯一文件仓库 [{id,name,type,size,cover}]
  cfg: { base:'', key:'', model:'', temp:0.7, maxtok:2048, prompts:{},
         local:{ ocrKind:'xiaomi',
                 umiocr:{ enabled:true, url:'http://127.0.0.1:8777', engine:'paddle', accel:'cpu', lang:'models/config_chinese.txt' },
                 xiaomiocr:{ enabled:true, url:'http://127.0.0.1:8777', port:8790, dir:'F:\\ocr\\Xiaomi-OCR-0' } } }
};
let history = [], hIndex = -1, drag = null;
let addAnchor = null, blankAt = null, portFrom = null;

/* ============ 持久化 / 历史 ============ */
// 图片封面 + 原始文件二进制存 IndexedDB，localStorage 只存元数据 —— 避免大 blob 拖慢写入
// v2：新增 'files' 表存放原始文件（用于批量下载）
const idbDB=(()=>{
  let p=null;
  const open=()=>p||(p=new Promise((res,rej)=>{
    const r=indexedDB.open('final-aid-files',2);
    r.onupgradeneeded=ev=>{
      const db=r.result;
      if(!db.objectStoreNames.contains('covers')) db.createObjectStore('covers');
      if(!db.objectStoreNames.contains('files')) db.createObjectStore('files');
    };
    r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
  }));
  const tx=(store,mode)=>open().then(db=>db.transaction(store,mode).objectStore(store));
  return { put:(k,v)=>open().then(db=>new Promise((res,rej)=>{const tx=db.transaction('covers','readwrite');tx.objectStore('covers').put(v,k);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);})),
           get:(k)=>open().then(db=>new Promise((res,rej)=>{const rq=db.transaction('covers','readonly').objectStore('covers').get(k);rq.onsuccess=()=>res(rq.result);rq.onerror=()=>rej(rq.error);})),
           del:(k)=>open().then(db=>new Promise(res=>{const tx=db.transaction('covers','readwrite');tx.objectStore('covers').delete(k);tx.oncomplete=()=>res();})),
           // 原始文件二进制
           putFile:(k,v)=>open().then(db=>new Promise((res,rej)=>{const t=db.transaction('files','readwrite');t.objectStore('files').put(v,k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);})),
           getFile:(k)=>open().then(db=>new Promise((res,rej)=>{const rq=db.transaction('files','readonly').objectStore('files').get(k);rq.onsuccess=()=>res(rq.result);rq.onerror=()=>rej(rq.error);})),
           delFile:(k)=>open().then(db=>new Promise(res=>{const t=db.transaction('files','readwrite');t.objectStore('files').delete(k);t.oncomplete=()=>res();})) };
})();
let coverCache=new Map();   // assetId -> cover(dataURL)，内存缓存

function snapshot(){ return JSON.stringify({ nodes:state.nodes, links:state.links }); }
let saveTimer=null, storageHash='';
// 把当前画布内容同步回 canvases 映射
function syncActiveCanvas(){
  const id=state.activeCanvasId;
  if(!id) return;
  const prev=state.canvases[id]||{};
  state.canvases[id]={
    ...prev, id,
    name:state.projectName||prev.name||'未命名画布',
    nodes:state.nodes, links:state.links, vp:state.vp,
    createdAt:prev.createdAt||Date.now(), mtime:Date.now()
  };
}
function persist(){
  try{
    syncActiveCanvas();
    localStorage.setItem(CANVAS_KEY, JSON.stringify({
      version:1, activeId:state.activeCanvasId, light:state.light, canvases:state.canvases
    }));
    localStorage.setItem(CFG_KEY, JSON.stringify(state.cfg));
    // 收纳盒：只在内容变化时重写，且图片单独存 IndexedDB
    const meta=state.storage.map(a=>({id:a.id,name:a.name,type:a.type,size:a.size,hasCover:!!a.hasCover,catId:a.catId||'',mtime:a.mtime||0}));
    const h=JSON.stringify(meta);
    if(h!==storageHash){
      storageHash=h;
      localStorage.setItem(STORAGE_KEY, h);
      state.storage.forEach(a=>{ if(a.cover) idbDB.put(a.id,a.cover).catch(()=>{}); });
    }
    saveStatus.textContent = '已保存';
    renderCanvasList();      // 同步侧边栏的节点计数
  }catch(e){ saveStatus.textContent='保存失败'; toast('本地空间不足'); }
}
// 保存防抖：拖动时连续触发也不阻塞
function markSaving(){
  saveStatus.textContent='保存中…';
  clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>setTimeout(persist,0),600);
}
function markSaving(){ saveStatus.textContent='保存中…'; clearTimeout(markSaving._t); markSaving._t=setTimeout(persist,400); }
function commit(){
  history = history.slice(0,hIndex+1); history.push(snapshot());
  if(history.length>80) history.shift();
  hIndex = history.length-1; markSaving();
}
function restore(s){ const d=JSON.parse(s); state.nodes=d.nodes; state.links=d.links; state.selected.clear(); renderAll(); }
function undo(){ if(hIndex>0){ restore(history[--hIndex]); markSaving(); } else toast('没有更早的操作'); }
function redo(){ if(hIndex<history.length-1){ restore(history[++hIndex]); markSaving(); } else toast('没有可重做的操作'); }
function load(){
  let multi=null; try{ multi=JSON.parse(localStorage.getItem(CANVAS_KEY)); }catch(e){}
  if(multi && multi.canvases && typeof multi.canvases==='object' && Object.keys(multi.canvases).length){
    // 新版多画布
    state.canvases=multi.canvases;
    const ids=Object.keys(state.canvases);
    state.activeCanvasId=(multi.activeId&&state.canvases[multi.activeId])
      ? multi.activeId
      : ids.sort((a,b)=>(state.canvases[a].createdAt||0)-(state.canvases[b].createdAt||0))[0];
    state.light=!!multi.light;
    const cur=state.canvases[state.activeCanvasId];
    state.nodes=cur.nodes||[]; state.links=cur.links||[];
    state.vp=cur.vp||{ x:40, y:36, zoom:0.72 };
    state.projectName=cur.name||'默认画布';
  }else{
    // 兼容旧版单画布：自动迁移成「默认画布」
    let d=null; try{ d=JSON.parse(localStorage.getItem(STORE_KEY)); }catch(e){}
    let fresh=false;
    if(d && Array.isArray(d.nodes)){
      state.nodes=d.nodes; state.links=d.links||[]; state.vp=d.vp||{x:0,y:0,zoom:1};
      state.projectName=d.projectName||'我的备考计划'; state.light=!!d.light;
    }else{
      const s=sampleData(); state.nodes=s.nodes; state.links=s.links;
      state.vp={ x:40, y:36, zoom:0.72 };
      state.projectName='我的备考计划';
      fresh=true;
    }
    const id='c_'+Date.now().toString(36);
    state.activeCanvasId=id;
    state.canvases={ [id]:{ id, name:state.projectName, nodes:state.nodes, links:state.links, vp:state.vp, createdAt:Date.now(), mtime:Date.now() } };
    if(fresh){
      setTimeout(()=>{
        if(!localStorage.getItem('final-aid-guide-seen')){
          closeOtherPanels(guidePanel);
          guidePanel.classList.remove('hidden');
          syncPanelMask();
        }
      },600);
    }
  }
  // 迁移：老连线没有 ref 字段，默认视为"引用中"
  state.links.forEach(l=>{ if(l.ref===undefined) l.ref=true; });
  let c=null; try{ c=JSON.parse(localStorage.getItem(CFG_KEY)); }catch(e){}
  if(c) state.cfg={ ...state.cfg, ...c };
  // 只保留用户改过的（旧的完整副本也兼容：等于内置值的项会被过滤掉）
  const pm=state.cfg.prompts||{};
  state.cfg.prompts={};
  for(const t of PROMPT_TYPES) if(pm[t]&&pm[t]!==DEFAULT_PROMPTS[t]) state.cfg.prompts[t]=pm[t];
  // 本地模型配置补全（旧版把 cuda 当引擎，这里迁移为 引擎=paddle + 加速=cuda）
  const dl={enabled:true,url:'http://127.0.0.1:8777',engine:'paddle',accel:'cpu',lang:'models/config_chinese.txt'};
  state.cfg.local=state.cfg.local||{};
  const oldU=state.cfg.local.umiocr||{};
  if(oldU.engine==='cuda'){ oldU.accel='cuda'; oldU.engine='paddle'; }
  if(!OCR_ACCELS[oldU.accel]) oldU.accel='cpu';
  if(!OCR_ENGINES[oldU.engine]) oldU.engine='paddle';
  // 旧版硬编码的繁中文件名带 (v2)，实际不存在，会导致 OCR init fail
  if(typeof oldU.lang==='string'&&oldU.lang.includes('(v2)')) oldU.lang=oldU.lang.replace('(v2)','');
  // 旧版直连 Umi-OCR(1224) → 改走本地后端(8777)，后端会自动拉起 Umi-OCR
  if(typeof oldU.url==='string'&&/:1224\/?$/.test(oldU.url)) oldU.url=BACKEND_DEFAULT;
  state.cfg.local.umiocr={...dl,...oldU};
  // 本地 OCR 选择：xiaomi（默认） / umi
  state.cfg.local.ocrKind=state.cfg.local.ocrKind==='umi'?'umi':'xiaomi';
  const dx={enabled:true,url:BACKEND_DEFAULT,port:8790,dir:'F:\\ocr\\Xiaomi-OCR-0'};
  state.cfg.local.xiaomiocr={...dx,...(state.cfg.local.xiaomiocr||{})};
  let st=null; try{ st=JSON.parse(localStorage.getItem(STORAGE_KEY)); }catch(e){}
  if(Array.isArray(st)) state.storage=st;
  storageHash=JSON.stringify(state.storage.map(a=>({id:a.id,name:a.name,type:a.type,size:a.size,hasCover:!!a.hasCover,catId:a.catId||'',mtime:a.mtime||0})));
  $('#project-name').value=state.projectName;
  document.body.classList.toggle('light',state.light);
  syncCfgUI();
  state.nodes.forEach(normalizeNode);
  // v107：清理旧版转换失败时自动生成的「xxx.md（失败）」结果节点（只清这一种）
  const staleFailIds=new Set(state.nodes.filter(n=>/（失败）\s*$/.test(String(n.name||''))).map(n=>n.id));
  if(staleFailIds.size){
    state.nodes=state.nodes.filter(n=>!staleFailIds.has(n.id));
    state.links=state.links.filter(l=>!staleFailIds.has(l.from)&&!staleFailIds.has(l.to));
  }
  history=[snapshot()]; hIndex=0;
  setSidebarOpen(localStorage.getItem(SIDEBAR_KEY)!=='0', false);
  renderCanvasList();
  resetAnimPriming();
  renderAll();
  persist();     // 旧数据迁移后立刻落盘成多画布结构
}
// 收纳盒：按 名称+大小 去重登记文件，返回 assetId（图片存 IndexedDB，内存缓存）
function ensureAsset({name,cover='',size='',type='image',catId='',blob=null}){
  const key=name+'|'+size;
  let a=state.storage.find(x=>(x.name+'|'+x.size)===key);
  if(a){
    if(cover&&!a.cover){ a.cover=cover; coverCache.set(a.id,cover); idbDB.put(a.id,cover).catch(()=>{}); }
    if(a.catId===undefined) a.catId='';
    if(!a.mtime) a.mtime=Date.now();
    if(blob) saveAssetBlob(a.id,blob);
    return a.id;
  }
  a={ id:uid(), name, type, size, cover:cover?'':'', hasCover:!!cover, catId:catId||'', mtime:Date.now() };
  state.storage.push(a);
  if(cover){ coverCache.set(a.id,cover); idbDB.put(a.id,cover).catch(()=>{}); }
  if(blob) saveAssetBlob(a.id,blob);
  return a.id;
}
// 保存原始文件二进制（供批量下载）
function saveAssetBlob(assetId,blob){
  if(!blob) return;
  try{ idbDB.putFile(assetId,blob).catch(()=>{}); }catch(e){}
}
// 素材所属文件夹（未归类 = 根目录 ''）
function assetFolder(a){ return a.catId||''; }
function getAsset(id){ return state.storage.find(a=>a.id===id); }
// 节点文件的封面（内存缓存 → IndexedDB → 旧字段）
async function loadCover(assetId){
  if(coverCache.has(assetId)) return coverCache.get(assetId);
  try{ const c=await idbDB.get(assetId); if(c){ coverCache.set(assetId,c); return c; } }catch(e){}
  return '';
}
function fileCover(f){ return (f.assetId&&coverCache.get(f.assetId))||f.cover||''; }

// 迁移：把旧节点(cover/name)变为带 files 数组的多文件节点，并登记到收纳盒
function normalizeNode(n){
  // 上次生成中断留下的临时状态：刷新后必须清掉，否则节点会一直卡在"生成中"
  if(n.generating) n.generating=false;
  if(n.genStage){ n.genStage=''; n.genProgress=0; }
  if(n.type==='convert'){
    if(n.convertLayout===undefined) n.convertLayout=true;
    if(n.convertLatex===undefined) n.convertLatex=false;
  }
  // 只有资料节点才补默认文件；生成/转换/结果节点不能凭空造文件
  const isMaterial=['pdf','xmind','note','image','group'].includes(n.type);
  if(!Array.isArray(n.files)) n.files=[];
  if(isMaterial&&!n.files.length){
    n.files=[{ name:n.fileName||n.name||'文件', cover:n.cover||'', size:n.fileSize||n.meta||'', type:n.type }];
  }
  let dirty=false;
  n.files.forEach(f=>{
    if(!f.assetId){ f.assetId=ensureAsset({name:f.name,cover:f.cover||'',size:f.size||'',type:f.type||n.type}); dirty=true; }
  });
  if(dirty) markSaving();
}
function syncCfgUI(){
  $('#cfg-base').value=state.cfg.base||''; $('#cfg-key').value=state.cfg.key||'';
  $('#cfg-model').value=state.cfg.model||''; $('#cfg-temp').value=state.cfg.temp??0.7; $('#cfg-maxtok').value=state.cfg.maxtok??2048;
  const inBackend=!!state.cfg.aiHasKey;
  const inBrowser=!!(state.cfg.key&&state.cfg.base);
  const on=inBackend||inBrowser;
  $('#sp-status').textContent=on
    ? (inBackend?'已配置（密钥存于本机后端）':'已配置（密钥暂存浏览器）')
    : '未配置 API Key';
  $('#sp-status').classList.toggle('on',on);
  $('#setting-dot').classList.toggle('on',on);
  const ki=$('#cfg-key');
  if(ki) ki.placeholder=inBackend?('已存于后端：'+(state.cfg.aiKeyMask||'••••')+'　留空表示不修改'):'sk-…';
}

/* ============ 坐标 ============ */
function stagePoint(e){ const r=stage.getBoundingClientRect(); return {x:e.clientX-r.left,y:e.clientY-r.top}; }
function toWorld(px,py){ return {x:(px-state.vp.x)/state.vp.zoom,y:(py-state.vp.y)/state.vp.zoom}; }
function getNode(id){ return state.nodes.find(n=>n.id===id); }

/* ============ 渲染 ============ */
function applyVP(){
  canvas.style.transform=`translate(${state.vp.x}px, ${state.vp.y}px) scale(${state.vp.zoom})`;
  // 视口变化后，选区在屏幕上的位置也变了 → 工具条与加号要重新定位
  if(selToolbar&&!selToolbar.classList.contains('hidden'))
    requestAnimationFrame(()=>{ if(!selToolbar.classList.contains('hidden'))showSelToolbar(); });
  if(selPlus&&!selPlus.classList.contains('hidden'))
    requestAnimationFrame(()=>{ if(!selPlus.classList.contains('hidden'))showSelPlus(); });
  canvas.style.setProperty('--inv-scale',String(1/state.vp.zoom));
  zoomLabel.textContent=Math.round(state.vp.zoom*100)+'%';
  scheduleMinimap();
  scheduleCull();
}
// 小地图节流：拖动/惯性/缩放/吸附期间最多 260ms 一次，避免每帧重建小方块
let mmTimer=null,mmLast=0;
function scheduleMinimap(){
  if(mmTimer)return;
  const busy=!!drag||!!_panAnim||!!_zoomAnim||!!_settleRAF;
  const wait=busy?260:Math.max(0,120-(performance.now()-mmLast));
  mmTimer=setTimeout(()=>{ mmTimer=null; mmLast=performance.now(); renderMinimap(); },wait);
}
const PLUS='<svg viewBox="0 0 10 10"><line x1="5" y1="1.5" x2="5" y2="8.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="1.5" y1="5" x2="8.5" y2="5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
function isQuizNode(n){ return !!n&&QUIZ_TYPES.includes(n.type); }
function quizModeOf(n){ return (n&&n.quizMode)==='ai'?'ai':'template'; }
// 题库节点顶部：未生成 → 模式开关；已生成 → 打开网页 / 下载 JSON
function quizNodeBar(n){
  if(!isQuizNode(n)) return '';
  const out=getNodeOutput(n);
  if(out&&out.type==='quiz'&&(out.quiz.htmlPath||out.quiz.jsonPath||out.quiz.bank)){
    return `<div class="quiz-filebar"><button class="quiz-open-btn" title="打开生成的刷题网页">打开网页</button><button class="quiz-json-btn" title="下载标准格式 JSON">JSON</button></div>`;
  }
  if(out) return '';
  const m=quizModeOf(n);
  return `<div class="quiz-mode" title="模板模式：生成可直接刷题的网页；在线 AI：在画布里直接生成文本">`
    +`<button data-quiz-mode="template" class="${m==='template'?'on':''}">模板模式</button>`
    +`<button data-quiz-mode="ai" class="${m==='ai'?'on':''}">在线 AI</button></div>`;
}
/* ============ 节点标准输出（v104） ============
   新节点只写 node.output；旧节点字段（mdText/summary/list/genMeta）
   只做兼容读取，由 getNodeOutput 统一归一。 */
function getNodeOutput(n){
  if(!n) return null;
  if(n.output&&typeof n.output==='object'&&n.output.type) return n.output;
  // ↓ 兼容 v103 及更早的零散字段
  // 旧题库结果节点：n.quiz 里只有文件名/数量，题库正文当时落盘在 生成题库/
  if(n.quiz&&(n.quiz.html||n.quiz.json||n.quiz.bank)){
    const bank=n.quiz.bank||null;
    return {
      type:'quiz',
      quiz:{
        bank,
        htmlPath:n.quiz.html?QUIZ_DIR+'/'+n.quiz.html:(n.quiz.htmlPath||''),
        jsonPath:n.quiz.json?QUIZ_DIR+'/'+n.quiz.json:(n.quiz.jsonPath||''),
        count:n.quiz.count||((bank&&bank.questions&&bank.questions.length)||0),
        typeStats:n.quiz.typeStats||(bank?quizTypeStats(bank):{}),
        difficultyStats:bank?quizDifficultyStats(bank):{},
        invalidCount:n.quiz.invalidCount||0,
        pipelineMode:n.quiz.pipelineMode||''
      },
      rawText:String(n.rawText||''),finishAt:n.createdAt||0,legacy:true
    };
  }
  const md=String(n.mdText||'');
  if(n.isMdResult||md){
    return {type:'markdown',mdText:md,pages:null,sourceFileIds:[],engine:'',options:{},finishAt:n.createdAt||0,legacy:true};
  }
  const list=Array.isArray(n.list)?n.list.filter(x=>x!=null&&String(x).trim()):[];
  if(n.genMeta||list.length||n.isMdResult){
    return {
      type:'analysis',summary:String(n.summary||''),
      points:list.map(x=>typeof x==='object'
        ? {title:String(x.title||''),content:String(x.content||'')}
        : {title:'',content:String(x)}),
      meta:{label:n.genMeta||''},
      rawText:[n.summary||'',...list.map(x=>typeof x==='object'?[x.title,x.content].filter(Boolean).join('：'):String(x))].filter(Boolean).join('\n'),
      finishAt:n.createdAt||0,legacy:true
    };
  }
  return null;
}
function pointText(p){
  p=p||{};
  const t=String(p.title||'').trim(),c=String(p.content||'').trim();
  return t&&c?(t+'：'+c):(t||c);
}
function outputPointsText(out){
  return ((out&&out.points)||[]).map(pointText).filter(Boolean);
}
function outputMetaLabel(out){
  return (out&&out.meta&&out.meta.label)?String(out.meta.label):'';
}
function nodeBodyHTML(n){
  // 资料组：多文件网格
  if(n.type==='group'){
    const files=n.files||[];
    const items=files.slice(0,6).map((f,i)=>{
      const c=fileCover(f);
      return `<div class="grp-cell" title="${esc(f.name)}">${c?`<img src="${c}" alt="">`:`<span class="grp-ico">${NODE_TYPES[f.type]?.icon||'▧'}</span>`}<i>${i+1}</i></div>`;
    }).join('');
    const more=files.length>6?`<div class="grp-cell grp-more"><span>+${files.length-6}</span></div>`:'';
    return `<div class="grp-wrap"><div class="grp-grid">${items}${more}</div></div>`
      +`<div class="n-body">${n.meta?`<div class="kv"><b>构成</b><span>${esc(n.meta)}</span></div>`:''}</div>`;
  }
  if(n.type==='pdf'||n.type==='xmind'||n.type==='note'||n.type==='image'){
    const icon = n.type==='pdf'?'PDF':n.type==='xmind'?'导图':n.type==='note'?'文本':'图片';
    // .md 转换结果：不显示"双击上传"，直接预览文本
    const out=getNodeOutput(n);
    if(out&&out.type==='markdown'){
      const body=out.mdText;
      const preview=String(body).split('\n').slice(0,4).map(x=>esc(x)).join('<br>');
      return `<div class="md-result"><div class="mdr-badge">MD</div><div class="mdr-text">${preview||'（空）'}</div></div>`
        +`<div class="n-body">${outputMetaLabel(out)?`<div class="kv"><b>来源</b><span>${esc(outputMetaLabel(out))}</span></div>`:''}</div>`;
    }
    const thumb = n.cover
      ? `<div class="file-thumb"><img src="${n.cover}" alt=""><span class="badge">已设缩略图</span></div>`
      : `<div class="file-thumb">${icon}<span class="badge upload-badge" style="background:rgba(90,134,196,.9)" title="双击节点或点这里上传文件">双击上传</span></div>`;
    const noteSummary=(out&&out.type==='analysis')?out.summary:(n.summary||'');
    return thumb + `<div class="n-body">${noteSummary?`<div class="summary">${esc(noteSummary)}</div>`:''}${n.meta?`<div class="kv"><b>规模</b><span>${esc(n.meta)}</span></div>`:''}</div>`;
  }
  if(n.type==='teacher'){
    const out=getNodeOutput(n);
    const pts=outputPointsText(out);
    return `<div class="n-body">${n.teacher?`<div class="kv"><b>老师</b><span>${esc(n.teacher)}</span></div>`:''}${n.traits?`<div class="kv"><b>特点</b><span>${esc(n.traits)}</span></div>`:''}${n.style?`<div class="kv"><b>风格</b><span>${esc(n.style)}</span></div>`:''}${out&&out.summary?`<div class="summary" style="margin-top:4px">${esc(out.summary)}</div>`:''}${pts.length?`<ul class="list">${pts.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}</div>`;
  }
  // 转换节点：显示待转换文件 + 引导点击设置
  if(n.type==='convert'){
    const files=n.files||[];
    const strip=files.length?`<div class="n-fstrip">${files.slice(0,6).map((f,i)=>{
      const c=fileCover(f);
      return `<span class="fs-cell" title="${esc(f.name)}">${c?`<img src="${c}" alt="">`:`<span class="fs-ico">${NODE_TYPES[f.type]?.icon||'▧'}</span>`}<i>${i+1}</i></span>`;
    }).join('')}${files.length>6?`<span class="fs-cell fs-more">+${files.length-6}</span>`:''}</div>`:'';
    const mode=n.convertMode?`<div class="kv"><b>转换为</b><span>${esc(n.convertMode)}</span></div>`:'';
    const err=n.convertError?`<div class="convert-err">${esc(n.convertError)}</div>`:'';
    const tip=`<div class="convert-tip">${n.convertMode?'已设置转换方式':'点节点设置「需要怎么转换」'}</div>`;
    return strip+`<div class="n-body">${mode}${err}${n.summary?`<div class="summary">${esc(n.summary)}</div>`:''}${tip}</div>`;
  }
  // 生成类
  // 顶部：集合到的文件缩略图条（框选生成时可见）
  const strip=(n.files&&n.files.length)?`<div class="n-fstrip">${n.files.slice(0,6).map((f,i)=>{
    const c=fileCover(f);
    return `<span class="fs-cell" title="${esc(f.name)}">${c?`<img src="${c}" alt="">`:`<span class="fs-ico">${NODE_TYPES[f.type]?.icon||'▧'}</span>`}<i>${i+1}</i></span>`;
  }).join('')}${n.files.length>6?`<span class="fs-cell fs-more">+${n.files.length-6}</span>`:''}</div>`:'';
  const quizBar=quizNodeBar(n);
  if(n.status==='error'){
    return strip+quizBar+`<div class="n-body gen-error-box"><div class="ge-title">生成失败</div><div class="ge-msg">${esc(n.errorMsg||'未知错误')}</div><button class="gen-retry-btn">重试</button></div>`;
  }
  if(n.status!=='done'||!getNodeOutput(n)){
    return strip+quizBar+`<div class="n-body" style="display:flex;align-items:center;justify-content:center;color:var(--text-3);text-align:center;line-height:1.6">尚未生成内容<br><span style="font-size:10px">点下方「生成」填入示例</span></div>`;
  }
  const genOut=getNodeOutput(n);
  if(genOut.type==='quiz'){
    const q=genOut.quiz||{};
    const title=(q.bank&&q.bank.title)||'题库';
    return strip+quizBar+`<div class="n-body"><div class="summary">${esc(title)}</div>`
      +`<div class="kv"><b>题量</b><span>${q.count||0} 题</span></div>`
      +`<div class="kv"><b>题型</b><span>${esc(quizTypeStatsText(q.typeStats||quizTypeStats(q.bank)))}</span></div>`
      +(q.htmlPath||q.jsonPath?`<div class="kv"><b>文件</b><span>${esc(QUIZ_DIR)}</span></div>`:'')
      +`</div>`;
  }
  const genPts=outputPointsText(genOut);
  return strip+quizBar+`<div class="n-body">${genOut.summary?`<div class="summary">${esc(genOut.summary)}</div>`:''}${genPts.length?`<ul class="list">${genPts.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}</div>`;
}
function esc(s){ return String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }

// 轻量选中更新（不重建DOM，避免打断双击）
function updateSelection(){
  $$('.node',nodesEl).forEach(el=>{
    el.classList.toggle('selected',state.selected.has(el.dataset.id));
    el.classList.toggle('link-source',state.linkSource===el.dataset.id);
  });
  renderLinks();
}

// 节点详情面板
const detailPanel=$('#node-detail'), ndRefs=$('#nd-refs'), ndPrompt=$('#nd-prompt');
const storagePanel=$('#storage-panel'), storageBody=$('#storage-body'), storageSearch=$('#storage-search');
const marqueeEl=$('#marquee'), selToolbar=$('#sel-toolbar');
let detailNodeId=null;

/* ============ 素材库（Windows 资源管理器式：导航窗格 / 地址栏 / 命令栏 / 详细信息列表） ============ */
const CATS_KEY='final-aid-cats-v1';
let libTab='project', libView='detail', libFilterUsed=false;   // view: detail | list | grid
let libSel=new Set();              // 多选模式选中的素材 id
let libMulti=false;                // 多选模式开关
let libScope={kind:'all',id:'all'};// 当前浏览位置 {kind:'all'|'type'|'folder'}
let libFolders=[];                 // 用户文件夹 [{id,name,parent,mtime}]
let libOrder=null;                 // 内置视图排序
let libFolderOrder=[];             // 文件夹排序
let libExpanded=new Set();         // 展开的文件夹 id
let libRenameId=null;              // 正在重命名的文件夹 id
let libRenameAsset=null;           // 正在重命名的素材 id
let libNewParent=null;             // 正在新建文件夹的父目录 id（null=根）
let libNewOpen=false;              // 是否正在显示"新建文件夹"输入行
let libUploadCat=null;             // 上传目标（文件夹 id，''=根目录）
let libPointerInside=false;        // 指针是否在素材库面板内
let libSort={key:'name',dir:1};    // 排序：name | mtime | type
let libActive=null;                // 当前选中行 {kind:'folder'|'asset', id}

/* 内置"类型视图"：按素材类型筛选（虚拟目录，不是真实文件夹） */
const BUILTIN_CATS=[
  {id:'all',    name:'全部',     icon:'▤'},
  {id:'pdf',    name:'PDF 文档', icon:'▤'},
  {id:'xmind',  name:'思维导图', icon:'⌘'},
  {id:'image',  name:'图片',     icon:'▧'},
  {id:'note',   name:'文字笔记', icon:'≡'},
  {id:'group',  name:'资料组',   icon:'▦'}
];
const CAT_FOLDER='<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
const CAT_FOLDER_OPEN='<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2v.9H3z"/><path d="M3 8.9h18l-1.9 8.7A2 2 0 0 1 17.1 19H4.8A1.8 1.8 0 0 1 3 17.2z"/></svg>';
const ICON_ALL='<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
const ICON_LIB='<svg viewBox="0 0 24 24"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>';
// 素材类型 → 显示用类型名
const TYPE_NAME={pdf:'PDF 文档',xmind:'Xmind 导图',image:'图片',note:'文字笔记',group:'资料组'};
function typeNameOf(t){ return TYPE_NAME[t]||'文本/文档'; }

// 素材类型 → 内置视图 id
function assetCatId(type){
  if(type==='pdf')return 'pdf';
  if(type==='xmind')return 'xmind';
  if(type==='image')return 'image';
  if(type==='group')return 'group';
  return 'note';
}
// 内置视图（按 libOrder 排序）
function builtinCats(){
  const base=BUILTIN_CATS.map(c=>({...c,kind:'type',builtin:true,parent:null}));
  if(!libOrder) return base;
  const map=new Map(base.map(c=>[c.id,c]));
  const out=[];
  for(const id of libOrder){ if(map.has(id)){ out.push(map.get(id)); map.delete(id); } }
  for(const c of map.values()) out.push(c);
  return out;
}
// 用户文件夹（按 libFolderOrder 排序）
function folderCats(){
  const list=libFolders.map(c=>({id:c.id,name:c.name,icon:'▦',kind:'folder',builtin:false,parent:c.parent||null,mtime:c.mtime||0}));
  if(!libFolderOrder.length) return list;
  const map=new Map(list.map(c=>[c.id,c]));
  const out=[];
  for(const id of libFolderOrder){ if(map.has(id)){ out.push(map.get(id)); map.delete(id); } }
  for(const c of map.values()) out.push(c);
  return out;
}
// 全部分类（内置视图 + 用户文件夹）
function allCats(){ return [...builtinCats(),...folderCats()]; }
function catById(id){ return allCats().find(c=>c.id===id); }
function folderById(id){ return libFolders.find(f=>f.id===id); }
function childFolders(pid){ return folderCats().filter(c=>(c.parent||null)===(pid||null)); }
function folderAncestors(id){        // 从根到自身
  const chain=[]; let f=folderById(id); let guard=0;
  while(f&&guard++<24){ chain.unshift(f); f=f.parent?folderById(f.parent):null; }
  return chain;
}
function isDescendant(candidateId,parentId){   // candidate 是否位于 parent 之下（防止拖成环）
  let f=folderById(candidateId); let guard=0;
  while(f&&guard++<24){ if(f.id===parentId)return true; f=f.parent?folderById(f.parent):null; }
  return false;
}
function saveCats(){
  try{ localStorage.setItem(CATS_KEY, JSON.stringify({folders:libFolders,order:libOrder,folderOrder:libFolderOrder,expanded:[...libExpanded]})); }catch(e){}
}
// 文件被哪些节点引用
function assetUsage(assetId){
  let c=0; state.nodes.forEach(n=>(n.files||[]).forEach(f=>{ if(f.assetId===assetId)c++; })); return c;
}
// 素材的修改时间
function assetMtime(a){ return a.mtime||a.added||0; }
// 格式化为 Windows 风格：2026/10/24 21:22
function fmtTime(ts){
  if(!ts) return '—';
  const d=new Date(ts), p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}/${p(d.getMonth()+1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
// 本项目：画布上实际用到的素材（按节点引用去重）
function projectAssets(){
  const map=new Map();
  state.nodes.forEach(n=>{
    const groupType=(n.type==='group')?'group':null;
    (n.files||[]).forEach(f=>{
      if(!f.assetId)return;
      if(!map.has(f.assetId)) map.set(f.assetId,{ id:f.assetId, name:f.name, size:f.size, type:f.type||n.type, cover:'', inGroup:!!groupType });
      else if(groupType) map.get(f.assetId).inGroup=true;
    });
  });
  return [...map.values()].map(a=>{
    const s=getAsset(a.id);
    return { ...a, size:a.size||s?.size||'', cover:a.cover||s?.cover||'', catId:s?.catId||'', mtime:s?.mtime||0 };
  });
}
// 当前 Tab 的素材池（未做位置筛选）
function scopePool(){
  return libTab==='project' ? projectAssets() : state.storage.map(a=>({...a,cover:a.cover||''}));
}
// 某个文件夹里的素材
function assetsInFolder(fid,pool){
  const base=pool||scopePool();
  const list=base.filter(a=>assetFolder(a)===fid);
  if(libTab==='project'){
    const ids=new Set(list.map(a=>a.id));
    state.storage.forEach(a=>{ if(assetFolder(a)===fid&&!ids.has(a.id)) list.push({...a,cover:a.cover||''}); });
  }
  return list;
}
// 全局素材（不受 Tab / 位置影响）
function folderAssets(fid){ return state.storage.filter(a=>assetFolder(a)===fid); }
// 当前浏览位置下的素材
function currentAssets(){
  let list=scopePool();
  if(libScope.kind==='type'&&libScope.id!=='all'){
    list=list.filter(a=>assetCatId(a.type)===libScope.id);
  }else if(libScope.kind==='folder'){
    list=assetsInFolder(libScope.id,list);
  }
  if(libFilterUsed) list=list.filter(a=>assetUsage(a.id)>0);
  return list;
}
// 当前浏览位置下的子文件夹（Windows：目录内同时列出文件夹与文件）
function currentFolders(){
  if(libScope.kind!=='folder') return [];
  return childFolders(libScope.id);
}
// 切换浏览位置
function setScope(kind,id){
  libScope={kind,id:id||'all'};
  libActive=null;
  if(kind==='folder') folderAncestors(libScope.id).forEach(f=>libExpanded.add(f.id));
  renderStorage();
}
// 目录行的数量
function catCount(c){
  if(c.kind==='folder') return assetsInFolder(c.id).length;
  if(c.id==='all') return scopePool().length;
  return scopePool().filter(a=>assetCatId(a.type)===c.id).length;
}

/* ============ 排序 ============ */
function sortItems(list){
  const {key,dir}=libSort;
  const val=(it)=>{
    if(key==='mtime') return it.kind==='folder'?(it.mtime||0):(it.mtime||0);
    if(key==='type')   return it.kind==='folder'?'文件夹':typeNameOf(it.type);
    return (it.name||'').toLowerCase();
  };
  return [...list].sort((a,b)=>{
    const x=val(a), y=val(b);
    if(x<y) return -1*dir;
    if(x>y) return 1*dir;
    return 0;
  });
}

/* ============ 导航窗格（左侧） ============ */
function navRow(c,depth){
  const isFolder=c.kind==='folder';
  const kids=isFolder?childFolders(c.id):[];
  const expanded=libExpanded.has(c.id);
  const on=(libScope.kind===c.kind&&libScope.id===c.id);
  const row=document.createElement('div');
  row.className='sp2-navrow'+(on?' on':'');
  row.dataset.cat=c.id;
  row.style.paddingLeft=(4+depth*13)+'px';
  row.draggable=isFolder&&libRenameId!==c.id;
  if(libRenameId===c.id&&isFolder){
    row.classList.add('editing');
    row.innerHTML=`<span class="ccaret ph"></span><span class="cico">${CAT_FOLDER}</span><input class="cinput" value="${esc(c.name)}">`;
    const inp=row.querySelector('.cinput');
    inp.addEventListener('pointerdown',e=>e.stopPropagation());
    inp.addEventListener('click',e=>e.stopPropagation());
    let done=false;
    inp.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Enter'){ e.preventDefault(); if(done)return; done=true; commitRename(c.id,inp.value); }
      else if(e.key==='Escape'){ e.preventDefault(); if(done)return; done=true; libRenameId=null; renderStorage(); }
    });
    inp.addEventListener('blur',()=>{ if(done)return; done=true; commitRename(c.id,inp.value); });
    setTimeout(()=>{ inp.focus(); inp.select(); },10);
    return row;
  }
  const ico=isFolder
    ? (expanded&&kids.length?CAT_FOLDER_OPEN:CAT_FOLDER)
    : (c.id==='all'?ICON_LIB:`<span class="glyph">${c.icon}</span>`);
  row.innerHTML=
    `<span class="ccaret${kids.length?(expanded?' open':''):' ph'}" title="${kids.length?'展开 / 收起':''}">${kids.length?(expanded?'▾':'▸'):''}</span>`
   +`<span class="cico">${ico}</span>`
   +`<span class="cname">${esc(c.name)}</span>`
   +`<span class="cnum">${catCount(c)}</span>`;
  row.title=c.name;
  row.addEventListener('click',e=>{
    if(e.target.closest('.ccaret')&&kids.length){ toggleExpand(c.id); return; }
    setScope(c.kind,c.id);
  });
  // 拖动：文件夹可移动；素材可拖入归类
  row.addEventListener('dragstart',e=>{
    if(isFolder){ e.dataTransfer.setData('text/plain','cat:'+c.id); e.dataTransfer.setData('application/x-cat',c.id); }
    row.classList.add('dragging');
  });
  row.addEventListener('dragend',()=>{
    row.classList.remove('dragging');
    document.querySelectorAll('.sp2-navrow.drop-into').forEach(x=>x.classList.remove('drop-into'));
  });
  row.addEventListener('dragover',e=>{
    // dragover 阶段 dataTransfer.getData() 在 Chrome 中返回空串，必须用 types 判断
    const types=Array.from(e.dataTransfer?.types||[]);
    const isAsset=types.includes('application/x-asset');
    const isExternal=types.includes('Files');
    if(!isAsset&&!isExternal)return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect=isAsset?'move':'copy';
    row.classList.add('drop-into');
  });
  row.addEventListener('dragleave',()=>row.classList.remove('drop-into'));
  row.addEventListener('drop',e=>{
    const types=Array.from(e.dataTransfer?.types||[]);
    row.classList.remove('drop-into');
    // 外部文件 / 文件夹 → 直接导入到该文件夹
    // 类型视图（PDF 文档 / 思维导图…）与「全部」不是真实文件夹，落到根目录
    if(types.includes('Files')){
      e.preventDefault(); e.stopPropagation();
      dropExternalInto(e.dataTransfer, isFolder?c.id:'');
      return;
    }
    if(!types.includes('application/x-asset'))return;
    e.preventDefault(); e.stopPropagation();
    moveAssetTo(e.dataTransfer.getData('application/x-asset'), isFolder?c.id:'');
  });
  return row;
}
function toggleExpand(id){
  if(libExpanded.has(id)) libExpanded.delete(id); else libExpanded.add(id);
  saveCats(); renderStorage();
}
function renderNav(){
  const nav=$('#sp2-nav'); if(!nav) return;
  nav.innerHTML='';
  const draw=(parent,depth)=>{
    childFolders(parent).forEach(f=>{
      nav.appendChild(navRow(f,depth));
      const needExpand=libExpanded.has(f.id)||(libNewOpen&&libNewParent&&(libNewParent===f.id||isDescendant(libNewParent,f.id)));
      if(needExpand) draw(f.id,depth+1);
    });
    if(libNewOpen&&(libNewParent||null)===(parent||null)) nav.appendChild(newCatRow(depth));
  };
  // 全部
  nav.appendChild(navRow(catById('all'),0));
  // 类型
  const th=document.createElement('div'); th.className='sp2-navgroup'; th.textContent='类型';
  nav.appendChild(th);
  builtinCats().filter(c=>c.id!=='all').forEach(c=>nav.appendChild(navRow(c,0)));
  // 我的文件夹
  const fh=document.createElement('div'); fh.className='sp2-navgroup'; fh.textContent='我的文件夹';
  nav.appendChild(fh);
  draw(null,0);
  // 当前选中项自动滚动到可见
  const active=nav.querySelector('.sp2-navrow.on');
  if(active&&nav.scrollHeight>nav.clientHeight){
    const top=active.offsetTop,h=active.offsetHeight;
    if(top<nav.scrollTop||top+h>nav.scrollTop+nav.clientHeight) nav.scrollTop=top-nav.clientHeight/2+h/2;
  }
}
function newCatRow(depth){
  const row=document.createElement('div');
  row.className='sp2-navrow editing';
  row.style.paddingLeft=(4+depth*13)+'px';
  row.innerHTML=`<span class="ccaret ph"></span><span class="cico">${CAT_FOLDER}</span><input class="cinput" placeholder="新建文件夹" value="">`;
  const inp=row.querySelector('.cinput');
  inp.addEventListener('pointerdown',e=>e.stopPropagation());
  inp.addEventListener('click',e=>e.stopPropagation());
  let done=false;
  inp.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Enter'){ e.preventDefault(); if(done)return; done=true; commitNewCat(inp.value); }
    else if(e.key==='Escape'){ e.preventDefault(); if(done)return; done=true; libNewParent=null; libNewOpen=false; renderStorage(); }
  });
  inp.addEventListener('blur',()=>{ if(done)return; done=true; commitNewCat(inp.value); });
  setTimeout(()=>{ inp.focus(); },10);
  return row;
}

/* ============ 地址栏（Windows：图标 > 段 > 段） ============ */
function addrSegments(){
  const segs=[{label:'全部',kind:'all',id:'all'}];
  if(libScope.kind==='type'){
    const c=catById(libScope.id);
    if(c&&c.id!=='all') segs.push({label:c.name,kind:'type',id:c.id});
  }else if(libScope.kind==='folder'){
    folderAncestors(libScope.id).forEach(f=>segs.push({label:f.name,kind:'folder',id:f.id}));
  }
  return segs;
}
function renderAddr(){
  const box=$('#sp2-addr'); if(!box) return;
  box.innerHTML='';
  const segs=addrSegments();
  const root=document.createElement('span');
  root.className='sp2-addr-root';
  root.innerHTML=`<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;
  root.title='素材库根目录';
  root.addEventListener('click',()=>setScope('all','all'));
  box.appendChild(root);
  segs.forEach((s,i)=>{
    const sep=document.createElement('span'); sep.className='sp2-addr-sep'; sep.innerHTML='<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>';
    box.appendChild(sep);
    const last=(i===segs.length-1);
    const b=document.createElement(last?'span':'button');
    b.className='sp2-addr-seg'+(last?' on':'');
    b.textContent=s.label;
    if(!last) b.addEventListener('click',()=>setScope(s.kind,s.id));
    box.appendChild(b);
  });
  // 末尾下拉：列出当前位置下的子文件夹
  const caret=document.createElement('button');
  caret.className='sp2-addr-caret';
  caret.title='当前位置下的文件夹';
  caret.innerHTML='<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
  caret.addEventListener('click',e=>{
    e.stopPropagation();
    const kids=currentFolders();
    if(!kids.length){ toast('当前位置没有子文件夹'); return; }
    showPopup(e.currentTarget,kids.map(f=>({
      label:f.name, icon:'📁', action:()=>setScope('folder',f.id)
    })));
  });
  box.appendChild(caret);
}

/* ============ 命令栏（Windows：复制/重命名/共享/删除 │ 排序 ▾ │ 查看 ▾ │ ⋯） ============ */
const CMD_ICONS={
  copy:'<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  rename:'<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  share:'<svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  del:'<svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/></svg>',
  sort:'<svg viewBox="0 0 24 24"><path d="M8 4v16M8 4 5 7M8 4l3 3"/><path d="M16 20V4M16 20l-3-3M16 20l3-3"/></svg>',
  view:'<svg viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>'
};
function renderCmd(){
  const bar=$('#sp2-cmd'); if(!bar) return;
  bar.innerHTML='';
  const has=!!libActive;
  const mkBtn=(cmd,label,icon,disabled)=>{
    const b=document.createElement('button');
    b.className='sp2-cmdb'+(disabled?' dis':'');
    b.title=label;
    b.innerHTML=icon+`<span>${label}</span>`;
    b.addEventListener('click',e=>{ e.stopPropagation(); if(disabled)return; runCmd(cmd,e.currentTarget); });
    bar.appendChild(b);
    return b;
  };
  mkBtn('copy','复制',CMD_ICONS.copy,!has);
  mkBtn('rename','重命名',CMD_ICONS.rename,!has);
  mkBtn('share','共享',CMD_ICONS.share,!has);
  mkBtn('delete','删除',CMD_ICONS.del,!has);
  const sep1=document.createElement('span'); sep1.className='sp2-cmdsep'; bar.appendChild(sep1);
  // 排序
  const sortBtn=document.createElement('button');
  sortBtn.className='sp2-cmdb';
  sortBtn.title='排序方式';
  sortBtn.innerHTML=CMD_ICONS.sort+'<span>排序</span><i class="sp2-cmdarrow">▾</i>';
  sortBtn.addEventListener('click',e=>{
    e.stopPropagation();
    const label={name:'名称',mtime:'修改日期',type:'类型'}[libSort.key];
    showPopup(e.currentTarget,[
      {label:'名称',icon:libSort.key==='name'?'●':'○',action:()=>{libSort={key:'name',dir:1};renderStorage();}},
      {label:'修改日期',icon:libSort.key==='mtime'?'●':'○',action:()=>{libSort={key:'mtime',dir:1};renderStorage();}},
      {label:'类型',icon:libSort.key==='type'?'●':'○',action:()=>{libSort={key:'type',dir:1};renderStorage();}},
      {sep:true},
      {label:(libSort.dir>0?'升序':'降序')+'（当前：'+label+'）',icon:libSort.dir>0?'▲':'▼',action:()=>{libSort.dir*=-1;renderStorage();}}
    ]);
  });
  bar.appendChild(sortBtn);
  // 查看
  const viewBtn=document.createElement('button');
  viewBtn.className='sp2-cmdb';
  viewBtn.title='查看方式';
  viewBtn.innerHTML=CMD_ICONS.view+'<span>查看</span><i class="sp2-cmdarrow">▾</i>';
  viewBtn.addEventListener('click',e=>{
    e.stopPropagation();
    showPopup(e.currentTarget,[
      {label:'详细信息',icon:libView==='detail'?'●':'○',action:()=>{libView='detail';renderStorage();}},
      {label:'列表',icon:libView==='list'?'●':'○',action:()=>{libView='list';renderStorage();}},
      {label:'大图标',icon:libView==='grid'?'●':'○',action:()=>{libView='grid';renderStorage();}}
    ]);
  });
  bar.appendChild(viewBtn);
  const sep2=document.createElement('span'); sep2.className='sp2-cmdsep'; bar.appendChild(sep2);
  bar.style.flexWrap='nowrap';
  // 更多
  const moreBtn=document.createElement('button');
  moreBtn.className='sp2-cmdb icon-only';
  moreBtn.title='更多';
  moreBtn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>';
  moreBtn.addEventListener('click',e=>{
    e.stopPropagation();
    showPopup(e.currentTarget,[
      {label:'新建文件夹',icon:'📁',action:()=>{ libNewParent=libScope.kind==='folder'?libScope.id:null; libNewOpen=true; renderStorage(); }},
      {label:'上传素材到此位置',icon:'↑',action:()=>{ libUploadCat=libScope.kind==='folder'?libScope.id:''; fileInput.dataset.mode='lib'; fileInput.multiple=true; fileInput.click(); }},
      {sep:true},
      {label:'下载当前位置清单',icon:'↓',action:()=>downloadCat(catById(libScope.kind==='all'?'all':libScope.id)||catById('all'))},
      {label:'刷新',icon:'⟳',action:()=>renderStorage()}
    ]);
  });
  bar.appendChild(moreBtn);
}
function runCmd(cmd,anchor){
  const a=libActive; if(!a)return;
  if(cmd==='copy'){
    if(a.kind==='folder') copyCat(catById(a.id));
    else duplicateAsset(a.id);
  }
  else if(cmd==='rename'){
    if(a.kind==='folder'){ libRenameId=a.id; renderStorage(); }
    else { libRenameAsset=a.id; renderStorage(); }
  }
  else if(cmd==='share') shareItem(a);
  else if(cmd==='delete'){
    if(a.kind==='folder') deleteFolder(catById(a.id));
    else deleteAsset(a.id);
  }
}
// 共享：复制引用文本
function shareItem(a){
  let text;
  if(a.kind==='folder'){
    text=folderAncestors(a.id).map(f=>f.name).join(' / ');
  }else{
    const asset=getAsset(a.id);
    text='@'+(asset?asset.name:a.id);
  }
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(()=>toast('已复制：'+text)).catch(()=>toast(text));
  }else toast(text);
}

/* ============ 列标题（Windows：名称 / 修改日期 / 类型） ============ */
const COLS=[{key:'name',label:'名称',w:''},{key:'mtime',label:'修改日期',w:'108px'},{key:'type',label:'类型',w:'96px'}];
function renderCols(){
  const box=$('#sp2-cols'); if(!box) return;
  box.innerHTML='';
  box.classList.toggle('hidden',libView!=='detail');
  COLS.forEach(c=>{
    const h=document.createElement('button');
    h.className='sp2-col';
    if(c.w) h.style.width=c.w;
    h.innerHTML=`<span>${c.label}</span>`+(libSort.key===c.key?`<i class="sp2-sortarrow">${libSort.dir>0?'▴':'▾'}</i>`:'');
    h.title='按「'+c.label+'」排序';
    h.addEventListener('click',()=>{
      if(libSort.key===c.key) libSort.dir*=-1;
      else libSort={key:c.key,dir:1};
      renderStorage();
    });
    box.appendChild(h);
  });
}

/* ============ 文件列表（详细信息） ============ */
function fileRow(a,isFolder){
  const isSel=libActive&&libActive.kind===(isFolder?'folder':'asset')&&libActive.id===a.id;
  const icon=isFolder?CAT_FOLDER:(a.cover?`<img src="${a.cover}" alt="">`:(NODE_TYPES[a.type]?.icon||'▧'));
  const typeTxt=isFolder?'文件夹':typeNameOf(a.type);
  const mtime=isFolder?(a.mtime||0):(a.mtime||0);
  const row=document.createElement('div');
  row.className='sp2-row'+(isSel?' on':'');
  row.dataset.kind=isFolder?'folder':'asset';
  row.dataset.id=a.id;
  row.draggable=!isFolder&&!libMulti;
  const nameCell=document.createElement('span');
  nameCell.className='sp2-cell sp2-cell-name';
  nameCell.innerHTML=`<span class="rowico ${isFolder?'f':''}">${icon}</span><span class="rowname"></span>`;
  nameCell.querySelector('.rowname').textContent=a.name;
  const dateCell=document.createElement('span');
  dateCell.className='sp2-cell sp2-cell-date';
  dateCell.textContent=fmtTime(mtime);
  const typeCell=document.createElement('span');
  typeCell.className='sp2-cell sp2-cell-type';
  typeCell.textContent=typeTxt;
  row.appendChild(nameCell); row.appendChild(dateCell); row.appendChild(typeCell);
  // 引用次数
  if(!isFolder){
    const used=assetUsage(a.id);
    if(used){
      const badge=document.createElement('span');
      badge.className='sp2-used';
      badge.textContent=used+' 处';
      badge.title='已被 '+used+' 个节点引用';
      typeCell.appendChild(badge);
    }
  }
  // 行内重命名
  if(libRenameAsset===a.id&&!isFolder){
    const inp=document.createElement('input');
    inp.className='sp2-rename-input';
    inp.value=a.name;
    nameCell.innerHTML='';
    nameCell.appendChild(inp);
    inp.addEventListener('pointerdown',e=>e.stopPropagation());
    inp.addEventListener('click',e=>e.stopPropagation());
    let done=false;
    inp.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Enter'){ e.preventDefault(); if(done)return; done=true; const v=inp.value; libRenameAsset=null; renameAssetById(a.id,v); }
      else if(e.key==='Escape'){ e.preventDefault(); if(done)return; done=true; libRenameAsset=null; renderStorage(); }
    });
    inp.addEventListener('blur',()=>{ if(done)return; done=true; const v=inp.value; libRenameAsset=null; renameAssetById(a.id,v); });
    setTimeout(()=>{ inp.focus(); inp.select(); },10);
    return row;
  }
  // 行内快捷操作（hover 显现，Windows 资源管理器风格）
  const ops=document.createElement('span');
  ops.className='sp2-rowops';
  ops.innerHTML=isFolder
    ? `<i data-op="copy" title="复制"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg></i>`
     +`<i data-op="rename" title="重命名"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></i>`
     +`<i data-op="del" title="删除"><svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/></svg></i>`
    : `<i data-op="copy" title="复制"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg></i>`
     +`<i data-op="rename" title="重命名"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></i>`
     +`<i data-op="share" title="复制引用"><svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></i>`
     +`<i data-op="del" title="删除"><svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/></svg></i>`;
  ops.querySelectorAll('i').forEach(btn=>{
    btn.addEventListener('click',e=>{
      e.stopPropagation();
      const op=btn.dataset.op;
      if(op==='copy'){ isFolder?copyCat(a):duplicateAsset(a.id); }
      else if(op==='rename'){ isFolder?(libRenameId=a.id,renderStorage()):(libRenameAsset=a.id,renderStorage()); }
      else if(op==='share'){ shareItem({kind:'asset',id:a.id}); }
      else if(op==='del'){ isFolder?deleteFolder(a):deleteAsset(a.id); }
    });
  });
  row.appendChild(ops);
  row.title=isFolder?'文件夹：'+a.name:(a.name+' · '+typeTxt);
  row.addEventListener('click',()=>{
    if(libMulti){                                    // 多选模式
      if(libActive&&libActive.kind==='asset'&&libActive.id===a.id) libSel.delete(a.id); else libSel.add(a.id);
      libActive={kind:'asset',id:a.id};
      renderStorage(); return;
    }
    libActive={kind:isFolder?'folder':'asset',id:a.id};
    renderStorage();
  });
  row.addEventListener('dblclick',()=>{
    if(isFolder){ setScope('folder',a.id); return; }
    addAssetToCanvas(a.id);                          // 双击打开 = 加入画布
  });
  row.addEventListener('contextmenu',e=>{
    e.preventDefault(); e.stopPropagation();
    showItemMenu(e.clientX,e.clientY,a,isFolder);
  });
  if(!isFolder){
    row.addEventListener('dragstart',e=>{
      e.dataTransfer.setData('text/plain','@'+a.name+' ');
      e.dataTransfer.setData('application/x-asset',a.id);
      e.dataTransfer.setData('application/x-ref-kind','real');
      e.dataTransfer.effectAllowed='copyMove';
      row.classList.add('dragging');
    });
    row.addEventListener('dragend',()=>row.classList.remove('dragging'));
  }
  return row;
}
function renderList(){
  const body=$('#storage-body'); if(!body) return;
  body.innerHTML='';
  body.classList.toggle('grid',libView==='grid');
  body.classList.toggle('list',libView==='list');
  body.classList.toggle('multi',libMulti);
  const folders=currentFolders();
  const files=currentAssets();
  const q=storageSearch.value.trim().toLowerCase();
  let fl=files;
  if(q) fl=fl.filter(a=>a.name.toLowerCase().includes(q));
  const total=state.storage.length;
  // 文件夹优先（Windows 行为），各自按排序规则
  const fSorted=sortItems(folders.map(f=>({...f,kind:'folder'})));
  const aSorted=sortItems(fl.map(a=>({...a,kind:'asset'})));
  if(!fSorted.length&&!aSorted.length){
    body.insertAdjacentHTML('beforeend',`<div class="sp2-empty">${total?'没有匹配的素材':'素材库还是空的<br>把文件拖进画布，就会收进这里'}</div>`);
    return;
  }
  if(libView==='grid'){
    // 大图标：文件夹与文件同格
    const grid=document.createElement('div'); grid.className='sp2-grid';
    fSorted.forEach(f=>grid.appendChild(gridCell(f,true)));
    aSorted.forEach(a=>grid.appendChild(gridCell(a,false)));
    body.appendChild(grid);
    return;
  }
  for(const f of fSorted) body.appendChild(fileRow(f,true));
  for(const a of aSorted) body.appendChild(fileRow(a,false));
}
function gridCell(a,isFolder){
  const isSel=libActive&&libActive.kind===(isFolder?'folder':'asset')&&libActive.id===a.id;
  const cell=document.createElement('div');
  cell.className='sp2-gcell'+(isSel?' on':'');
  const icon=isFolder?CAT_FOLDER:(a.cover?`<img src="${a.cover}" alt="">`:(NODE_TYPES[a.type]?.icon||'▧'));
  cell.innerHTML=`<div class="gico ${isFolder?'f':''}">${icon}</div><div class="gnm"></div><div class="gsub">${isFolder?'文件夹':typeNameOf(a.type)}</div>`;
  cell.querySelector('.gnm').textContent=a.name;
  cell.addEventListener('click',()=>{ libActive={kind:isFolder?'folder':'asset',id:a.id}; renderStorage(); });
  cell.addEventListener('dblclick',()=>{ if(isFolder) setScope('folder',a.id); else addAssetToCanvas(a.id); });
  cell.addEventListener('contextmenu',e=>{ e.preventDefault(); e.stopPropagation(); showItemMenu(e.clientX,e.clientY,a,isFolder); });
  return cell;
}

/* ============ 主渲染 ============ */
function renderStorage(){
  const total=state.storage.length;
  $('#storage-count').textContent=total+' 个文件';
  renderNav();
  renderAddr();
  renderCmd();
  renderCols();
  renderList();
  renderFoot();
}
function renderFoot(){
  const foot=$('#sp2-foot');
  if(libMulti){
    foot.innerHTML=libSel.size
      ? `<span>已选 ${libSel.size} 个</span><button class="sp2-del">删除</button><span class="sp2-kbd">Esc</span>退出多选`
      : `<span>点击选择素材</span><span class="sp2-kbd">Esc</span>退出多选`;
    const del=foot.querySelector('.sp2-del');
    if(del) del.addEventListener('click',()=>deleteLibSelection());
  }else{
    foot.innerHTML='<span>双击加入画布 · 拖文件/文件夹到左栏直接入库 · 拖到提示词框 @ 引用</span><span class="sp2-kbd">Ctrl</span>多选<span class="sp2-kbd">Esc</span>退出';
  }
}
function deleteLibSelection(){
  const cnt=libSel.size;
  libSel.forEach(id=>{ state.storage=state.storage.filter(a=>a.id!==id); });
  state.nodes.forEach(n=>{ if(n.files) n.files=n.files.filter(f=>!libSel.has(f.assetId)); });
  libSel.clear();
  commit(); renderAll(); renderStorage(); toast(`已删除 ${cnt} 个素材`);
}
function openStorage(){ storageSearch.value=''; libSel.clear(); libActive=null; renderStorage(); storagePanel.classList.remove('hidden'); }
// 把素材库里的文件导出到 MCP 资料目录（外部 AI 客户端即可读取）
async function exportMaterialsToMcp(){
  const btn=$('#sp2-export-mcp');
  if(btn) btn.disabled=true;
  let ok=0, fail=0;
  try{
    const list=state.storage||[];
    for(const a of list){
      try{
        let blob=null;
        try{ blob=await idbDB.getFile(a.id); }catch(e){}
        if(!blob){ fail++; continue; }
        const dataBase64=await blobToDataURL(blob);
        const r=await fetch(BACKEND_DEFAULT+'/api/materials/save',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({name:a.name,dir:'materials',dataBase64})
        });
        const d=await r.json().catch(()=>({}));
        if(d.ok) ok++; else fail++;
      }catch(e){ fail++; }
    }
    toast(fail?('已导出 '+ok+' 个，'+fail+' 个失败（可能原文件已被清理）'):('已导出 '+ok+' 个文件到 MCP 资料目录，外部 AI 现在可以检索它们'));
  }catch(e){
    toast('导出失败：本地后端未运行，请先双击「启动.cmd」');
  }finally{ if(btn) btn.disabled=false; }
}
function closeStorage(){ storagePanel.classList.add('hidden'); libMulti=false; libSel.clear(); }
storageSearch.addEventListener('input',renderStorage);
$('.sp2-close').addEventListener('click',closeStorage);
// Tab 切换
$$('#storage-panel .sp2-tab').forEach(t=>t.addEventListener('click',()=>{
  libTab=t.dataset.tab;
  $$('#storage-panel .sp2-tab').forEach(x=>x.classList.toggle('on',x===t));
  renderStorage();
}));
// 筛选：只看已被引用的
$('#sp2-filter').addEventListener('click',()=>{
  libFilterUsed=!libFilterUsed;
  $('#sp2-filter').classList.toggle('on',libFilterUsed);
  renderStorage();
});
// 上传素材 → 进入素材库（当前所在文件夹）
$('#sp2-addfile').addEventListener('click',()=>{
  libUploadCat=libScope.kind==='folder'?libScope.id:'';
  fileInput.dataset.mode='lib'; fileInput.multiple=true; fileInput.click();
});
// 头部文件夹按钮 → 在当前位置新建文件夹
$('#sp2-manage').addEventListener('click',()=>{
  libNewParent=libScope.kind==='folder'?libScope.id:null;
  libNewOpen=true;
  renderStorage();
});

/* ============ 弹出菜单（排序/查看/地址栏下拉） ============ */
const popup=$('#sp2-popup');
function showPopup(anchor,items){
  popup.innerHTML='';
  items.forEach(it=>{
    if(it.sep){ const s=document.createElement('div'); s.className='ctx-sep'; popup.appendChild(s); return; }
    const b=document.createElement('button');
    b.className='ctx-item';
    b.innerHTML=`<span class="ci-ico">${it.icon}</span><span>${it.label}</span>`;
    b.addEventListener('click',()=>{ popup.classList.add('hidden'); it.action&&it.action(); });
    popup.appendChild(b);
  });
  popup.classList.remove('hidden');
  const r=anchor.getBoundingClientRect();
  popup.style.left=Math.min(r.left,window.innerWidth-popup.offsetWidth-10)+'px';
  popup.style.top=Math.min(r.bottom+4,window.innerHeight-popup.offsetHeight-10)+'px';
}
document.addEventListener('pointerdown',e=>{
  if(popup.classList.contains('hidden'))return;
  if(!e.target.closest('#sp2-popup')&&!e.target.closest('#sp2-cmd')&&!e.target.closest('.sp2-addr-caret')) popup.classList.add('hidden');
},true);

/* ============ 右键菜单 ============ */
const catMenu=$('#cat-menu');
const fileMenu=$('#file-menu');
function menuAt(menu,x,y){
  menu.classList.remove('hidden');
  menu.style.left=Math.min(x,window.innerWidth-menu.offsetWidth-10)+'px';
  menu.style.top=Math.min(y,window.innerHeight-menu.offsetHeight-10)+'px';
}
function buildMenu(menu,items){
  menu.innerHTML='';
  items.forEach(it=>{
    if(it.sep){ const s=document.createElement('div'); s.className='ctx-sep'; menu.appendChild(s); return; }
    const b=document.createElement('button');
    b.className='ctx-item'+(it.danger?' danger':'');
    b.innerHTML=`<span class="ci-ico">${it.icon}</span><span>${it.label}</span>`;
    b.addEventListener('click',()=>{ menu.classList.add('hidden'); it.action&&it.action(); });
    menu.appendChild(b);
  });
}
// 条目右键菜单（文件夹 / 文件）
function showItemMenu(x,y,a,isFolder){
  const items=[];
  if(isFolder){
    items.push({icon:'📂',label:'打开',action:()=>setScope('folder',a.id)});
    items.push({icon:'📁',label:'新建子文件夹',action:()=>{ libNewParent=a.id; libNewOpen=true; renderStorage(); }});
    items.push({sep:true});
    items.push({icon:'⧉',label:'复制',action:()=>copyCat(a)});
    items.push({icon:'↑',label:'上传到此文件夹',action:()=>uploadToCat(a)});
    items.push({icon:'↓',label:'下载清单',action:()=>downloadCat(a)});
    items.push({sep:true});
    items.push({icon:'✎',label:'重命名',action:()=>{ libRenameId=a.id; renderStorage(); }});
    items.push({icon:'⌫',label:'删除',danger:true,action:()=>deleteFolder(a)});
  }else{
    items.push({icon:'▣',label:'打开（加入画布）',action:()=>addAssetToCanvas(a.id)});
    items.push({icon:'↗',label:'复制引用',action:()=>shareItem({kind:'asset',id:a.id})});
    items.push({sep:true});
    const folders=folderCats();
    if(folders.length){
      folders.forEach(f=>items.push({icon:'📁',label:'移动到：'+f.name,action:()=>moveAssetTo(a.id,f.id)}));
      items.push({icon:'↩',label:'移到根目录',action:()=>moveAssetTo(a.id,'')});
      items.push({sep:true});
    }
    items.push({icon:'✎',label:'重命名',action:()=>{ libRenameAsset=a.id; renderStorage(); }});
    items.push({icon:'⌫',label:'删除',danger:true,action:()=>deleteAsset(a.id)});
  }
  buildMenu(fileMenu,items);
  menuAt(fileMenu,x,y);
}
// 素材库区域右键：绝不冒泡到画布
function catBoxMenuSetup(){
  storagePanel.addEventListener('contextmenu',e=>{
    e.stopPropagation();                    // 画布的空白处右键菜单不会弹出
    if(e.target.closest('.sp2-row')||e.target.closest('.sp2-gcell'))return;   // 条目自己处理
    const nav=e.target.closest('.sp2-navrow');
    if(nav){
      const c=catById(nav.dataset.cat); if(!c)return;
      e.preventDefault();
      const items=[];
      if(c.kind==='folder'){
        items.push({icon:'📂',label:'打开',action:()=>setScope('folder',c.id)});
        items.push({icon:'📁',label:'新建子文件夹',action:()=>{ libNewParent=c.id; libNewOpen=true; renderStorage(); }});
        items.push({sep:true});
        items.push({icon:'⧉',label:'复制',action:()=>copyCat(c)});
        items.push({icon:'↑',label:'上传到此文件夹',action:()=>uploadToCat(c)});
        items.push({icon:'↓',label:'下载清单',action:()=>downloadCat(c)});
        items.push({sep:true});
        items.push({icon:'✎',label:'重命名',action:()=>{ libRenameId=c.id; renderStorage(); }});
        items.push({icon:'⌫',label:'删除',danger:true,action:()=>deleteFolder(c)});
      }else{
        items.push({icon:'📁',label:'新建文件夹',action:()=>{ libNewParent=libScope.kind==='folder'?libScope.id:null; libNewOpen=true; renderStorage(); }});
        items.push({icon:'↑',label:'上传素材',action:()=>{ libUploadCat=''; fileInput.dataset.mode='lib'; fileInput.multiple=true; fileInput.click(); }});
        items.push({icon:'↓',label:'下载清单',action:()=>downloadCat(c)});
      }
      buildMenu(catMenu,items);
      menuAt(catMenu,e.clientX,e.clientY);
      return;
    }
    e.preventDefault();
    buildMenu(catMenu,[
      {icon:'📁',label:'新建文件夹',action:()=>{ libNewParent=libScope.kind==='folder'?libScope.id:null; libNewOpen=true; renderStorage(); }},
      {icon:'↑',label:'上传素材到此位置',action:()=>{ libUploadCat=libScope.kind==='folder'?libScope.id:''; fileInput.dataset.mode='lib'; fileInput.multiple=true; fileInput.click(); }}
    ]);
    menuAt(catMenu,e.clientX,e.clientY);
  });
  // 点击外部关闭菜单
  document.addEventListener('pointerdown',e=>{
    if(catMenu.classList.contains('hidden'))return;
    if(!e.target.closest('#cat-menu')) catMenu.classList.add('hidden');
  },true);
  document.addEventListener('pointerdown',e=>{
    if(fileMenu.classList.contains('hidden'))return;
    if(!e.target.closest('#file-menu')) fileMenu.classList.add('hidden');
  },true);
}

/* ============ 分类 / 文件夹 / 素材操作 ============ */
function commitNewCat(name){
  const parent=libNewParent||null; libNewParent=null; libNewOpen=false;
  const v=(name||'').trim();
  if(!v){ renderStorage(); return; }
  const cat={ id:'user:'+uid(), name:v, parent, mtime:Date.now() };
  libFolders.push(cat);
  libFolderOrder.push(cat.id);
  saveCats();
  if(parent) libExpanded.add(parent);
  libScope={kind:'folder',id:cat.id};
  renderStorage(); toast('已新建文件夹「'+v+'」');
}
function commitRename(id,name){
  libRenameId=null;
  const v=(name||'').trim();
  if(!v){ renderStorage(); return; }
  const f=folderById(id);
  if(f){ f.name=v; f.mtime=Date.now(); saveCats(); renderStorage(); toast('已重命名为「'+v+'」'); return; }
  renderStorage();
}
function copyCat(c){
  if(c.kind!=='folder'){ downloadCat(c); return; }
  const newId='user:'+uid();
  libFolders.push({ id:newId, name:c.name+' 副本', parent:c.parent||null, mtime:Date.now() });
  const clone=(srcId,parentId)=>{
    childFolders(srcId).forEach(k=>{
      const nid='user:'+uid();
      libFolders.push({ id:nid, name:k.name, parent:parentId, mtime:Date.now() });
      libFolderOrder.push(nid);
      folderAssets(k.id).forEach(a=>state.storage.push({ ...a, id:uid(), catId:nid, mtime:Date.now() }));
      clone(k.id,nid);
    });
  };
  clone(c.id,newId);
  folderAssets(c.id).forEach(a=>state.storage.push({ ...a, id:uid(), catId:newId, mtime:Date.now() }));
  libFolderOrder.push(newId);
  saveCats(); commit();
  libScope={kind:'folder',id:newId};
  renderStorage(); toast('已复制文件夹「'+c.name+'」');
}
function uploadToCat(c){
  libUploadCat=c.kind==='folder'?c.id:'';
  fileInput.dataset.mode='lib';
  fileInput.multiple=true;
  fileInput.click();
}
function downloadCat(c){
  const list=c.kind==='folder'
    ? assetsInFolder(c.id)
    : scopePool().filter(a=>c.id==='all'||assetCatId(a.type)===c.id);
  if(!list.length){ toast('该位置没有素材'); return; }
  const data={
    name:c.name, exportedAt:new Date().toISOString(),
    items:list.map(a=>({name:a.name,type:a.type,size:a.size,used:assetUsage(a.id)}))
  };
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url; link.download=(c.name||'素材库')+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast('已导出「'+c.name+'」清单（'+list.length+' 个素材）');
}
// 同级排序
function reorderCat(srcId,targetId,after){
  const src=folderById(srcId), tgt=folderById(targetId);
  if(src&&tgt&&(src.parent||null)!==(tgt.parent||null))return;
  const sib=childFolders(src?src.parent:null).map(c=>c.id);
  const rest=sib.filter(id=>id!==srcId);
  const idx=rest.indexOf(targetId);
  if(idx<0)return;
  rest.splice(after?idx+1:idx,0,srcId);
  const next=[]; let done=false;
  for(const id of libFolderOrder){
    if(sib.includes(id)){ if(!done){ next.push(...rest); done=true; } continue; }
    next.push(id);
  }
  if(!done) next.push(...rest);
  libFolderOrder=next;
  saveCats(); renderStorage();
}
// 把素材移动到某个文件夹（''=根目录）
function moveAssetTo(assetId,folderId){
  const a=getAsset(assetId); if(!a)return;
  a.catId=folderId||'';
  a.mtime=Date.now();
  commit(); renderStorage();
  const f=folderId?folderById(folderId):null;
  toast(f?`已移动到「${f.name}」`:'已移到根目录');
}
// 把文件夹移动到另一个文件夹下
function moveFolder(srcId,targetId){
  const src=folderById(srcId); if(!src)return;
  if(targetId&&(srcId===targetId||isDescendant(targetId,srcId))){ toast('不能移动到自身子目录'); return; }
  src.parent=targetId||null;
  src.mtime=Date.now();
  if(targetId) libExpanded.add(targetId);
  saveCats(); renderStorage();
  const t=targetId?folderById(targetId):null;
  toast(t?`已移动到「${t.name}」`:'已移动到根目录');
}
function deleteFolder(c){
  const ids=[];
  const collect=fid=>{ ids.push(fid); childFolders(fid).forEach(k=>collect(k.id)); };
  collect(c.id);
  const parent=c.parent||null;
  state.storage.forEach(a=>{ if(ids.includes(assetFolder(a))) a.catId=parent||''; });
  libFolders=libFolders.filter(f=>!ids.includes(f.id));
  libFolders.forEach(f=>{ if(f.parent&&ids.includes(f.parent)) f.parent=parent||null; });
  libFolderOrder=libFolderOrder.filter(id=>!ids.includes(id));
  ids.forEach(id=>libExpanded.delete(id));
  if(ids.includes(libScope.id)) libScope=parent?{kind:'folder',id:parent}:{kind:'all',id:'all'};
  if(libActive&&ids.includes(libActive.id)) libActive=null;
  saveCats(); commit(); renderStorage();
  toast('已删除文件夹「'+c.name+'」');
}
function renameAssetById(id,name){
  const v=(name||'').trim();
  if(!v){ renderStorage(); return; }
  const s=getAsset(id);
  if(s){ s.name=v; s.mtime=Date.now(); }
  state.nodes.forEach(n=>{ (n.files||[]).forEach(f=>{ if(f.assetId===id) f.name=v; }); });
  commit(); renderAll(); renderStorage();
  toast('已重命名为「'+v+'」');
}
async function renameAsset(a){
  const name=await uiPrompt('重命名素材',a.name);
  if(!name||!name.trim()||name.trim()===a.name)return;
  renameAssetById(a.id,name.trim());
}
function deleteAsset(id){
  state.storage=state.storage.filter(a=>a.id!==id);
  state.nodes.forEach(n=>{ if(n.files) n.files=n.files.filter(f=>f.assetId!==id); });
  if(libActive&&libActive.kind==='asset'&&libActive.id===id) libActive=null;
  commit(); renderAll(); renderStorage();
  toast('已删除该素材');
}
// 复制素材（命令栏「复制」）
function duplicateAsset(id){
  const a=getAsset(id); if(!a)return;
  const copy={ ...a, id:uid(), name:a.name+' 副本', mtime:Date.now() };
  state.storage.push(copy);
  commit(); renderStorage();
  toast('已复制「'+a.name+'」');
}
function addAssetToCanvas(assetId){
  const a=getAsset(assetId); if(!a)return;
  const center=centerOfWorld();
  const n={ id:uid(), type:a.type, name:a.name, x:center.x-140, y:center.y-90, w:280, h:175,
    fileName:a.name, fileSize:a.size, meta:'素材库文件', summary:'来自素材库：'+a.name,
    files:[{assetId:a.id,name:a.name,size:a.size,type:a.type}], cover:a.cover||'' };
  state.nodes.push(n); state.selected=new Set([n.id]);
  commit(); renderAll(); toast('已从素材库添加到画布');
}

/* ============ 面板与画布隔离（面板内操作绝不外溢到画布） ============ */
// 素材库面板位于 #stage 内部，因此所有画布级事件都要在这里做守卫
function inLibraryPanel(e){
  const t=e&&e.target;
  return !!(t&&t.closest&&t.closest('#storage-panel'));
}
(function isolateLibraryPanel(){
  const panel=storagePanel;
  // 记录指针是否在面板内（键盘快捷键隔离用）
  panel.addEventListener('pointerenter',()=>{ libPointerInside=true; });
  panel.addEventListener('pointerleave',()=>{ libPointerInside=false; });
  // 滚轮：只滚动面板内部列表，不缩放画布
  panel.addEventListener('wheel',e=>{ e.stopPropagation(); },{passive:true});
  // 外部文件拖入面板 → 归入素材库（而不是落到画布）
  panel.addEventListener('dragover',e=>{
    if(!isExternalDrop(e))return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect='copy';
    dropOverlay.classList.add('hidden');           // 不显示画布的"松手加入"遮罩
    // 落点提示：告诉用户会放到哪里
    if(!panel._dropHint){
      const h=document.createElement('div');
      h.className='sp2-drop-hint';
      panel.appendChild(h); panel._dropHint=h;
    }
    const where=libScope.kind==='folder'?(folderById(libScope.id)?.name||'当前文件夹'):'根目录';
    panel._dropHint.textContent=`释放以导入到「${where}」`;
  });
  panel.addEventListener('drop',e=>{
    if(!isExternalDrop(e))return;
    e.preventDefault(); e.stopPropagation();
    const target=libScope.kind==='folder'?libScope.id:'';
    if(panel._dropHint){ panel._dropHint.remove(); panel._dropHint=null; }
    dropExternalInto(e.dataTransfer,target);
  });
  panel.addEventListener('dragleave',e=>{
    if(e.relatedTarget&&panel.contains(e.relatedTarget))return;
    if(panel._dropHint){ panel._dropHint.remove(); panel._dropHint=null; }
  });
})();

/* ============ 外部文件 / 文件夹导入（Windows 式：拖进哪个文件夹就进哪个） ============ */
// 素材库专用的外部文件判定：只看 dataTransfer.types 是否含 Files
// （不能复用 isExternalFileDrag —— 它会被详情面板的开关影响）
function isExternalDrop(e){
  const types=e&&e.dataTransfer?Array.from(e.dataTransfer.types||[]):[];
  return types.includes('Files');
}
// 递归读取拖入项：文件与文件夹（含子文件夹）
function readEntry(entry){
  return new Promise(resolve=>{
    if(entry.isFile){
      entry.file(f=>resolve({kind:'file',name:f.name,file:f}));
      return;
    }
    if(entry.isDirectory){
      // 逐层读取目录内容（readEntries 一次最多返回 100 条，需循环调用）
      const readAll=reader=>new Promise(res=>{
        const out=[];
        const step=()=>reader.readEntries(ents=>{
          if(!ents.length){ res(out); return; }
          out.push(...ents); step();
        },()=>res(out));
        step();
      });
      readAll(entry.createReader()).then(async ents=>{
        const kids=await Promise.all(ents.map(readEntry));
        resolve({kind:'dir',name:entry.name,children:kids});
      });
      return;
    }
    resolve(null);
  });
}
// 从 DataTransfer 提取所有拖入项（优先用 webkitGetAsEntry 以支持文件夹）
function collectDropped(dt){
  const items=Array.from(dt.items||[]);
  const entries=items.map(it=>it.webkitGetAsEntry?it.webkitGetAsEntry():null).filter(Boolean);
  if(entries.length) return Promise.all(entries.map(readEntry)).then(l=>l.filter(Boolean));
  // 退化路径：只有文件列表
  return Promise.resolve(Array.from(dt.files||[]).map(f=>({kind:'file',name:f.name,file:f,children:[]})));
}
// 把拖入项导入到目标文件夹（folderId='' 表示根目录）
async function importDroppedInto(items,folderId,depth){
  let fileCount=0, dirCount=0;
  for(const it of items){
    if(it.kind==='file'&&it.file){
      const type=detectFileType(it.name);
      const size=fileSizeText(it.file);
      let cover='';
      if(type==='image'){ try{ cover=await readImageCover(it.file); }catch(e){} }
      const id=ensureAsset({name:it.name,cover,size,type,blob:it.file});
      const a=getAsset(id); if(a) a.catId=folderId||'';
      fileCount++;
    }else if(it.kind==='dir'){
      // 在目标下创建同名子文件夹，递归导入其内容
      const fid='user:'+uid();
      libFolders.push({id:fid,name:it.name,parent:folderId||null,mtime:Date.now()});
      libFolderOrder.push(fid);
      dirCount++;
      const sub=await importDroppedInto(it.children||[],fid,(depth||0)+1);
      fileCount+=sub.files; dirCount+=sub.dirs;
    }
  }
  return {files:fileCount,dirs:dirCount};
}
// 外部拖放入口
async function dropExternalInto(dt,folderId){
  const items=await collectDropped(dt);
  if(!items.length){ toast('没有识别到可导入的内容'); return; }
  const target=folderId||'';
  const r=await importDroppedInto(items,target,0);
  if(target) libExpanded.add(target);
  saveCats(); commit(); renderStorage();
  const where=target?(folderById(target)?.name||'该文件夹'):'根目录';
  const parts=[];
  if(r.dirs) parts.push(r.dirs+' 个文件夹');
  if(r.files) parts.push(r.files+' 个文件');
  toast(`已导入 ${parts.join('、')}到「${where}」`);
}

/* ============ 载入自建文件夹与排序 ============ */
try{
  const raw=JSON.parse(localStorage.getItem(CATS_KEY)||'null');
  if(Array.isArray(raw)){ libFolders=raw.map(c=>({id:c.id,name:c.name,parent:null,mtime:c.mtime||0})); }
  else if(raw&&Array.isArray(raw.folders)){
    libFolders=raw.folders.map(c=>({id:c.id,name:c.name,parent:c.parent||null,mtime:c.mtime||0}));
    libOrder=Array.isArray(raw.order)?raw.order:null;
    libFolderOrder=Array.isArray(raw.folderOrder)?raw.folderOrder:[];
    if(Array.isArray(raw.expanded)) libExpanded=new Set(raw.expanded);
  }else if(raw&&Array.isArray(raw.cats)){
    libFolders=raw.cats.map(c=>({id:c.id,name:c.name,parent:null,mtime:c.mtime||0}));
    libOrder=Array.isArray(raw.order)?raw.order:null;
  }
}catch(e){}
catBoxMenuSetup();

// 中文数字（1-99，用于描述性引用序号）
function cnNum(n){
  const d='零一二三四五六七八九';
  if(n<10)return d[n];
  if(n<20)return '十'+(n%10?d[n%10]:'');
  return d[Math.floor(n/10)]+'十'+(n%10?d[n%10]:'');
}
// 描述性引用的类型后缀：第N张图片 / 第N个pdf文件 …
const REF_KIND_SUFFIX={
  image:'张图片', pdf:'个pdf文件', note:'份笔记', xmind:'张思维导图', group:'个资料组'
};
function refDesc(type,i){
  const d=NODE_TYPES[type];
  const suffix=REF_KIND_SUFFIX[type]||('个'+(d?d.title:'文件'));
  return '第'+cnNum(i+1)+suffix;
}

/* ============ Umi-OCR 本地引擎 / 加速配置 ============ */
// 事实（已对本机 Umi-OCR v2.1.5 实测）：
//  · 官方插件只有 PaddleOCR-json 与 RapidOCR-json 两种，没有独立的「CUDA 插件」
//  · 两者都用插件目录下的 onnxruntime.dll 推理（当前是 CPU 版 + MKL-DNN）
//  · 想上 GPU = 把该 dll 换成 onnxruntime-gpu(CUDA) / onnxruntime-directml(DirectML) 版
//  · /api/ocr/get_options 返回的是「参数字典」本身，没有 code/data/title 外壳
const OCR_ENGINES={
  paddle:{
    title:'PaddleOCR-json', gpu:false,
    langs:[['models/config_chinese.txt','简体中文'],['models/config_chinese_cht.txt','繁體中文'],
           ['models/config_en.txt','English'],['models/config_japan.txt','日本語'],
           ['models/config_korean.txt','한국어'],['models/config_cyrillic.txt','Русский']],
    defaultLang:'models/config_chinese.txt',
    keys:{lang:'ocr.language', cls:'ocr.cls', sideLen:'ocr.limit_side_len'},
    tip:'Umi-OCR 自带插件，识别速度较快，当前是 <b>CPU + MKL-DNN</b> 运行。<br>切换位置：Umi-OCR 设置窗口 → 左侧「文字识别」→ <b>「当前接口」下拉框</b>（你现在看到的那一栏）。'
  },
  rapid:{
    title:'RapidOCR-json', gpu:false,
    langs:[['简体中文','简体中文'],['繁體中文','繁體中文'],['English','English'],['日本語','日本語']],
    defaultLang:'简体中文',
    keys:{lang:'language', cls:null, sideLen:'maxSideLen'},
    tip:'需在 Umi-OCR 插件市场安装 <b>RapidOCR-json</b>。它是标准 ONNX 模型，<b>替换 GPU 版 onnxruntime 时兼容性更好</b>。<br>切换位置同上：「当前接口」下拉框。'
  }
};
// 加速后端：靠替换本机 onnxruntime.dll 实现
const OCR_ACCELS={
  cpu:{ title:'CPU', gpu:false,
    tip:'<b>默认状态，无需任何改动。</b>识别在 CPU 上跑（onnxruntime CPU 版 + MKL-DNN 加速）。大 PDF 识别慢属正常现象。' },
  cuda:{ title:'CUDA（NVIDIA）', gpu:true,
    tip:'<b>N 卡专用。</b>Umi-OCR 没有现成 CUDA 插件，正确做法是把插件目录里的 onnxruntime.dll 换成 GPU 版：<br>'+
        '<b>1.</b> 本机需已装 CUDA Runtime 与 cuDNN 9（网页可帮你查是否已装）<br>'+
        '<b>2.</b> 下载 <code>onnxruntime-win-x64-gpu</code> 并解压<br>'+
        '<b>3.</b> 备份原 dll，把新版 <code>onnxruntime.dll</code>、<code>onnxruntime_providers_shared.dll</code> 与 <code>cudnn64_9.dll</code> 放进插件目录<br>'+
        '<b>4.</b> 重启 Umi-OCR<br>'+
        '<span style="color:var(--text-3)">注意：GTX 10 系属 Pascal(sm_61)，无 Tensor Core，建议用 onnxruntime 1.16/1.17 + CUDA 11.8；加速幅度约 CPU 的 2-4 倍。</span>' },
  directml:{ title:'DirectML（AMD / Intel）', gpu:true,
    tip:'<b>AMD / Intel 显卡首选</b>，不需要 CUDA，兼容性最好：<br>'+
        '<b>1.</b> 下载 <code>onnxruntime-win-x64-directml</code> 并解压<br>'+
        '<b>2.</b> 备份原 dll，把新版 <code>onnxruntime.dll</code>、<code>onnxruntime_providers_shared.dll</code>、<code>DirectML.dll</code> 放进插件目录<br>'+
        '<b>3.</b> 重启 Umi-OCR' }
};
function localCfg(){ return (state.cfg.local&&state.cfg.local.umiocr)||{}; }
function xiaomiCfg(){ return (state.cfg.local&&state.cfg.local.xiaomiocr)||{}; }
function ocrKind(){ return (state.cfg.local&&state.cfg.local.ocrKind)==='umi'?'umi':'xiaomi'; }
function localOcrLabel(){ return ocrKind()==='xiaomi'?'Xiaomi-OCR':'Umi-OCR'; }
function ocrEngine(){ const e=localCfg().engine||'paddle'; return OCR_ENGINES[e]?e:'paddle'; }
function ocrAccel(){ const a=localCfg().accel||'cpu'; return OCR_ACCELS[a]?a:'cpu'; }

// 探测本机 Umi-OCR：读 /api/ocr/get_options，按参数键判断引擎并取语言列表
let _umiProbe=null;
async function probeUmiOcr(url){
  const base=(url||'').trim().replace(/\/$/,'');
  try{
    const resp=await fetch(base+'/api/ocr/get_options',{method:'GET'});
    if(!resp.ok) throw new Error('HTTP '+resp.status);
    const d=await resp.json();
    if(!d||typeof d!=='object') throw new Error('返回格式异常');
    const keys=Object.keys(d);
    // Paddle 系参数带 ocr. 前缀；Rapid 系是 language / maxSideLen
    let engine='paddle';
    if(!keys.includes('ocr.language')&&(keys.includes('language')||keys.includes('maxSideLen'))) engine='rapid';
    const def=OCR_ENGINES[engine];
    const langParam=d[def.keys.lang];
    let langs=[];
    if(langParam&&Array.isArray(langParam.optionsList)){
      langs=langParam.optionsList.map(x=>[x[0],String(x[1])]).filter(x=>x[0]!=null);
    }
    if(!langs.length) langs=def.langs;
    _umiProbe={ok:true,engine,keys,opts:d,langs,base};
    return _umiProbe;
  }catch(e){
    _umiProbe={ok:false,error:(e&&e.message||e),base};
    return _umiProbe;
  }
}
// 组装识别 options：优先用本机实际引擎的参数键，并只发送本机支持的键
function ocrOptions(extra){
  const c=localCfg();
  const probeEng=(_umiProbe&&_umiProbe.ok)?_umiProbe.engine:ocrEngine();
  const def=OCR_ENGINES[probeEng]||OCR_ENGINES.paddle;
  const lang=c.lang||def.defaultLang;
  const want={};
  want[def.keys.lang]=lang;
  if(def.keys.cls) want[def.keys.cls]=false;
  if(def.keys.sideLen) want[def.keys.sideLen]=4320;
  want['tbpu.parser']='multi_para';
  want['data.format']='text';
  if(_umiProbe&&_umiProbe.ok&&Array.isArray(_umiProbe.keys)){
    const allow=new Set(_umiProbe.keys);
    for(const k of Object.keys(want)) if(!allow.has(k)) delete want[k];
  }
  return {...want,...(extra||{})};
}

/* ============ 本地后端（自动定位并拉起 Umi-OCR / Xiaomi-OCR） ============ */
let _backendState=null;                 // {backendOnline, umiRunning, xiaomi}
let _xiaomiState=null;
let xiaomiInstallTimer=null;   // 安装轮询定时器（v109）
let xiaomiInstallNote='';
function backendUrl(){ return String(localCfg().url||BACKEND_DEFAULT).trim().replace(/\/$/,''); }
// 探测后端、Umi-OCR 与 Xiaomi-OCR 状态
async function probeBackend(silent){
  const dot=$('#lcb-dot'), note=$('#lcb-note');
  if(!dot) return null;
  // 云端纯浏览器版：没有本地后端，也不去探测 127.0.0.1
  if(CLOUD_MODE){
    _backendState={backendOnline:false,umiRunning:false,path:'',cloud:true};
    _xiaomiState={running:false,installed:false,cloud:true};
    dot.className='lcb-dot off';
    note.textContent='云端版 · 无本地后端';
    return _backendState;
  }
  if(!silent){ dot.className='lcb-dot'; note.textContent='检测中…'; }
  try{
    const r=await fetch(backendUrl()+'/api/status',{method:'GET'});
    if(!r.ok) throw new Error('HTTP '+r.status);
    const d=await r.json();
    const umi=d.umi||{}, xm=d.xiaomi||{};
    _backendState={backendOnline:true,umiRunning:!!umi.running,path:umi.path||'',xiaomi:xm,raw:d};
    _xiaomiState=xm;
    renderXiaomiState(xm);
    dot.className='lcb-dot '+(umi.running?'on':'off');
    const ld=$('#local-dot'); if(ld&&ocrKind()==='umi') ld.classList.toggle('on',!!umi.running);
    note.textContent=umi.running
      ? '后端在线 · Umi-OCR 运行中'
      : (umi.starting ? ('正在启动 Umi-OCR…'+(umi.message?' · '+umi.message:'')) : '后端在线 · Umi-OCR 未运行');
    return _backendState;
  }catch(e){
    _backendState={backendOnline:false,umiRunning:false,path:'',error:String(e&&e.message||e)};
    _xiaomiState={running:false,installed:false,error:String(e&&e.message||e)};
    renderXiaomiState(_xiaomiState);
    dot.className='lcb-dot off';
    note.textContent='后端未运行 · 双击「启动.cmd」';
    return _backendState;
  }
}
function renderXiaomiState(st){
  const dot=$('#lx-dot'), note=$('#lx-note'), dev=$('#lx-device'), tip=$('#lx-tip'), pathEl=$('#lx-path');
  if(!dot) return;
  if(pathEl) pathEl.value=(st&&st.path)||xiaomiCfg().dir||'';
  if(!st||!st.running){
    dot.className='lcb-dot off';
    note.textContent=st&&st.starting?(st.message||'启动中…'):(st&&st.installed===false?'未安装（可一键安装）':'未启动');
    if(dev) dev.textContent='';
    const startBtn=$('#lx-start');
    if(startBtn&&!xiaomiInstallTimer) startBtn.textContent=(st&&st.installed===false)?'安装并启动':'启动 Xiaomi-OCR';
    if(tip){
      tip.innerHTML=st&&st.installed===false
        ? '<span class="warn">未检测到 Xiaomi-OCR-0：点击「安装并启动」会自动下载（模型约 1.7GB + 依赖，预留 4GB 磁盘，10–40 分钟）。便携包默认可用 Umi-OCR，可直接切换。</span>'
        : '点上方「启动 Xiaomi-OCR」，首次加载模型约 30~60 秒。';
    }
    return;
  }
  if(st.loading||!st.ready){
    dot.className='lcb-dot';
    note.textContent='模型加载中…';
    if(dev) dev.textContent='';
    if(tip) tip.innerHTML='Xiaomi-OCR 服务已启动，正在加载 0.8B 模型；加载完成后即可转换。';
    return;
  }
  dot.className='lcb-dot on';
  note.textContent='运行中 · '+(st.device||'本机');
  if(dev) dev.textContent='设备：'+(st.device==='cuda'?'CUDA 显卡加速':'CPU')+' · 端口 '+(st.port||8790);
  if(tip) tip.innerHTML='<b>✓ Xiaomi-OCR-0 已就绪</b>，图片/PDF 转 Markdown 会优先使用它（公式 LaTeX、表格 Markdown）。';
  const ld=$('#local-dot'); if(ld&&ocrKind()==='xiaomi') ld.classList.add('on');
}
async function probeXiaomi(){
  try{
    const r=await fetch(backendUrl()+'/api/xiaomi/status');
    const d=await r.json();
    _xiaomiState=d;
    renderXiaomiState(d);
    return d;
  }catch(e){
    _xiaomiState={running:false,installed:false,error:String(e&&e.message||e)};
    renderXiaomiState(_xiaomiState);
    return _xiaomiState;
  }
}
/* ============ Xiaomi-OCR 一键安装（v109） ============ */
const XIAOMI_INSTALL_CODES={
  starting:'准备安装…', start:'检查环境…', python_ok:'已检测到 Python',
  venv_create:'创建运行环境…', venv_ok:'运行环境就绪',
  pip_upgrade:'更新 pip…', pip_start:'安装依赖…', pip_torch:'安装 PyTorch（较大）…',
  pip_torch_ok:'PyTorch 完成', pip_deps:'安装转换组件…', pip_ok:'依赖安装完成',
  model_start:'开始下载模型…', model_download:'下载模型', model_ok:'模型文件完成', model_skip:'模型文件已存在',
  verify_start:'校验部署（首次加载模型）…', done:'安装完成',
  no_python:'未检测到 Python 3.10+', venv_fail:'创建运行环境失败',
  pip_fail:'依赖安装失败', model_fail:'模型下载失败',
  server_py_missing:'缺少服务脚本', verify_fail:'部署校验失败'
};
function xiaomiCodeText(code,detail){
  const t=XIAOMI_INSTALL_CODES[code]||code||'安装中';
  return detail?(t+'（'+detail+'）'):t;
}
function stopXiaomiInstallPoll(){
  if(xiaomiInstallTimer){ clearInterval(xiaomiInstallTimer); xiaomiInstallTimer=null; }
}
function resetXiaomiInstallBtn(){
  const btn=$('#lx-start');
  if(btn){
    btn.disabled=false;
    btn.textContent=(_xiaomiState&&_xiaomiState.installed===false)?'安装并启动':'启动 Xiaomi-OCR';
  }
}
async function installXiaomi(){
  if(xiaomiInstallTimer){ toast('正在安装中，请稍候…'); return; }
  const ok=await uiConfirm('安装 Xiaomi-OCR-0',
    '将联网下载并安装：模型约 1.7 GB；Python 依赖约 0.3 GB（CPU）或 2.5 GB（NVIDIA 显卡）。'
    +'请预留至少 4 GB 磁盘空间，耗时约 10–40 分钟（取决于网速）。'
    +'要求本机已安装 Python 3.10+。安装完成后会自动启动并校验一次。是否继续？');
  if(!ok) return;
  const note=$('#lx-note'), btn=$('#lx-start');
  if(note) note.textContent='正在准备安装…';
  if(btn){ btn.disabled=true; btn.textContent='安装中…'; }
  try{
    const r=await fetch(backendUrl()+'/api/xiaomi/install',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    const d=await r.json();
    if(!d.ok){ toast('安装启动失败：'+(d.error||'未知错误')); resetXiaomiInstallBtn(); return; }
    startXiaomiInstallPoll();
  }catch(e){
    toast('连不上本地后端：'+(e&&e.message||e));
    resetXiaomiInstallBtn();
  }
}
function startXiaomiInstallPoll(){
  stopXiaomiInstallPoll();
  xiaomiInstallTimer=setInterval(async()=>{
    let d=null;
    try{ d=await (await fetch(backendUrl()+'/api/xiaomi/install/progress')).json(); }
    catch(e){ return; }
    const st=(d&&d.state)||{};
    const pct=Math.max(0,Math.min(100,Number(st.pct)||0));
    const note=$('#lx-note'), tip=$('#lx-tip');
    if(note) note.textContent='安装中 '+pct+'% · '+xiaomiCodeText(st.code,st.detail);
    if(tip) tip.innerHTML='<span class="warn">安装需要联网，请勿关闭本页面；完成后会自动启动并校验一次。</span>';
    if(st.stage==='error'){
      stopXiaomiInstallPoll(); resetXiaomiInstallBtn();
      await probeXiaomi();
      toast('安装失败：'+xiaomiCodeText(st.code,st.detail));
      if(st.code==='no_python'){
        const go=await uiConfirm('需要 Python 3.10+','本机没有检测到 Python 3.10 或更高版本。是否打开 Python 官网下载页？');
        if(go) window.open('https://www.python.org/downloads/windows/','_blank');
      }
      return;
    }
    if(st.stage==='done'&&st.ok){
      stopXiaomiInstallPoll(); resetXiaomiInstallBtn();
      toast('Xiaomi-OCR 安装完成，正在启动…');
      state.cfg.local=state.cfg.local||{};
      state.cfg.local.ocrKind='xiaomi';
      try{ persist(); }catch(e){}
      syncLocalUI();
      const ready=await startXiaomiViaBackend();
      if(!ready||!ready.ready) await probeXiaomi();
    }
  },2000);
}
async function onXiaomiStartClick(){
  if(xiaomiInstallTimer){ toast('正在安装中，请稍候…'); return; }
  const st=await probeXiaomi();
  if(st&&st.installed===false){ await installXiaomi(); return; }
  await startXiaomiViaBackend();
}
async function startXiaomiViaBackend(){
  const note=$('#lx-note');
  if(note) note.textContent='正在启动 Xiaomi-OCR …';
  try{
    const r=await fetch(backendUrl()+'/api/xiaomi/start',{method:'POST'});
    const d=await r.json();
    if(!d.ok&&!d.starting){
      toast('Xiaomi-OCR 启动失败：'+(d.error||'')+(d.hint?' · '+d.hint:''));
      await probeXiaomi();
      return d;
    }
    for(let i=0;i<120;i++){
      await new Promise(rs=>setTimeout(rs,2000));
      const st=await probeXiaomi();
      if(st&&st.ready){
        toast('Xiaomi-OCR 已就绪（'+(st.device==='cuda'?'CUDA':'CPU')+'）');
        return st;
      }
      if(st&&st.error){
        toast('Xiaomi-OCR 加载失败：'+st.error);
        return st;
      }
    }
    toast('Xiaomi-OCR 加载超时，请查看 F:\\ocr\\Xiaomi-OCR-0\\server.log');
    return null;
  }catch(e){
    toast('连不上本地后端，请先双击「启动.cmd」');
    await probeBackend();
    return null;
  }
}
async function openXiaomiFolder(){
  try{
    const r=await fetch(backendUrl()+'/api/xiaomi/open');
    const d=await r.json();
    toast(d.ok?'已打开 Xiaomi-OCR 目录':'未找到目录：'+(d.error||''));
  }catch(e){ toast('连不上本地后端'); }
}
// 一键启动 Umi-OCR（由后端负责定位与拉起）
async function startUmiViaBackend(){
  const note=$('#lcb-note');
  note.textContent='正在启动 Umi-OCR …（首次约 30 秒）';
  try{
    const r=await fetch(backendUrl()+'/api/umi/start',{method:'POST'});
    const d=await r.json();
    if(!d.ok&&!d.starting){
      toast('启动失败：'+(d.error||'')+(d.hint?' · '+d.hint:''));
      await probeBackend();
      return d;
    }
    // 轮询直到 Umi-OCR 监听端口
    for(let i=0;i<45;i++){
      await new Promise(rs=>setTimeout(rs,2000));
      const st=await probeBackend(true);
      if(st&&st.umiRunning){
        toast('Umi-OCR 已启动');
        await refreshUmiProbe();
        return d;
      }
    }
    toast('启动超时，请手动打开 Umi-OCR 看看');
    await probeBackend();
    return d;
  }catch(e){
    toast('连不上本地后端，请先双击「启动.cmd」');
    await probeBackend();
    return null;
  }
}
// 在资源管理器中定位 Umi-OCR.exe
async function openUmiFolder(){
  try{
    const r=await fetch(backendUrl()+'/api/umi/open',{method:'GET'});
    const d=await r.json();
    toast(d.ok?('已定位：'+d.path):('未找到 Umi-OCR：'+(d.error||'')));
  }catch(e){ toast('连不上本地后端'); }
}
// 把 Umi-OCR 主窗口叫出来（默认启动是收进任务栏的）
async function showUmiWindow(){
  try{
    const r=await fetch(backendUrl()+'/api/umi/show',{method:'POST'});
    const d=await r.json();
    toast(d.ok?(d.message||'已显示 Umi-OCR 窗口'):('显示失败：'+(d.error||'')));
  }catch(e){ toast('连不上本地后端'); }
}
// 读取显卡信息并给出 GPU 方案建议
async function loadGpuInfo(){
  const el=$('#lcb-gpu'); if(!el) return;
  el.innerHTML='<span style="color:var(--text-3)">正在检测显卡…</span>';
  try{
    const r=await fetch(backendUrl()+'/api/system');
    const d=await r.json();
    if(!d.gpu){ el.innerHTML='<span style="color:var(--text-3)">未检测到独立显卡信息</span>'; return; }
    el.innerHTML='<b class="gpu-name">'+esc(d.gpu)+'</b><br>'+esc(d.advice||'');
    // 在推荐的后端卡片上打「推荐」标
    document.querySelectorAll('#lc-accels .lc-engine').forEach(b=>b.classList.remove('rec'));
    if(d.accel){
      const card=document.querySelector('#lc-accels .lc-engine[data-accel="'+d.accel+'"]');
      if(card) card.classList.add('rec');
    }
  }catch(e){ el.innerHTML=''; }
}

/* ============ 浮层面板遮罩（让面板成为独立模态层） ============ */
const panelMask=$('#panel-mask');
const FLOAT_PANELS=[settingsPanel,localPanel,promptPanel,convertPanel,guidePanel];
// 有任一面板打开 → 显示遮罩；全部关闭 → 隐藏遮罩
function syncPanelMask(){
  if(!panelMask)return;
  const any=FLOAT_PANELS.some(p=>p&&!p.classList.contains('hidden'));
  panelMask.classList.toggle('hidden',!any);
}
// 打开面板前先关掉其它浮层面板（避免叠在一起互相挡按钮）
function closeOtherPanels(except){
  if(convertPanel!==except&&!convertPanel.classList.contains('hidden')) closeConvertPanel();
  if(promptPanel!==except&&!promptPanel.classList.contains('hidden')) closePromptPanel();
  if(localPanel!==except&&!localPanel.classList.contains('hidden')) closeLocalPanel();
  if(settingsPanel!==except&&!settingsPanel.classList.contains('hidden')) closeSettings();
  if(guidePanel!==except&&!guidePanel.classList.contains('hidden')){
    guidePanel.classList.add('hidden');
    try{ localStorage.setItem('final-aid-guide-seen','1'); }catch(e){}
  }
  syncPanelMask();
}
// 点遮罩 → 关闭当前最上层的面板
if(panelMask) panelMask.addEventListener('click',()=>{
  if(!convertPanel.classList.contains('hidden')) closeConvertPanel();
  else if(!promptPanel.classList.contains('hidden')) closePromptPanel();
  else if(!localPanel.classList.contains('hidden')) closeLocalPanel();
  else if(!settingsPanel.classList.contains('hidden')) closeSettings();
  else if(!guidePanel.classList.contains('hidden')){ guidePanel.classList.add('hidden'); try{localStorage.setItem('final-aid-guide-seen','1');}catch(e){} }
  syncPanelMask();
});

/* ============ 本地模型配置面板（Umi-OCR） ============ */
function fillLangSelect(langs,current){
  const sel=$('#lc-lang'); if(!sel) return;
  sel.innerHTML='';
  langs.forEach(([v,label])=>{ const o=document.createElement('option'); o.value=v; o.textContent=label; sel.appendChild(o); });
  if(current&&langs.some(x=>x[0]===current)) sel.value=current;
}
function syncLocalUI(){
  const c=localCfg();
  const kind=ocrKind();
  document.querySelectorAll('#local-panel .lc-model').forEach(b=>b.classList.toggle('on',b.dataset.model===kind));
  const umiBackend=$('#lc-umi-backend'), umiBox=$('#lc-umi'), xmBox=$('#lc-xiaomi');
  if(umiBackend) umiBackend.classList.toggle('hidden',kind!=='umi');
  if(umiBox) umiBox.classList.toggle('hidden',kind!=='umi');
  if(xmBox) xmBox.classList.toggle('hidden',kind!=='xiaomi');
  const langWrap=$('#lc-lang-wrap'); if(langWrap) langWrap.classList.toggle('hidden',kind!=='umi');
  $('#lc-url').value=c.url||BACKEND_DEFAULT;
  document.querySelectorAll('#lc-engines .lc-engine').forEach(b=>b.classList.toggle('on',b.dataset.engine===ocrEngine()));
  document.querySelectorAll('#lc-accels .lc-engine').forEach(b=>b.classList.toggle('on',b.dataset.accel===ocrAccel()));
  $('#lc-engine-tip').innerHTML=(OCR_ENGINES[ocrEngine()]||OCR_ENGINES.paddle).tip;
  $('#lc-gpu-tip').innerHTML=(OCR_ACCELS[ocrAccel()]||OCR_ACCELS.cpu).tip;
  const cmd=$('#lc-cmd');
  if(cmd) cmd.textContent=accelCommand(ocrAccel());
  const st=$('#lc-status'); st.textContent='未检测'; st.className='lc-status';
  $('#local-dot').classList.toggle('on',kind==='xiaomi'?!!(_xiaomiState&&_xiaomiState.ready):!!c.enabled);
  if(kind==='xiaomi') renderXiaomiState(_xiaomiState||{running:false});
  // 语言列表：优先用探测结果，否则用引擎兜底列表
  const def=OCR_ENGINES[ocrEngine()]||OCR_ENGINES.paddle;
  const langs=(_umiProbe&&_umiProbe.ok&&_umiProbe.langs&&_umiProbe.langs.length)?_umiProbe.langs:def.langs;
  const cur=(c.lang&&langs.some(x=>x[0]===c.lang))?c.lang:langs[0][0];
  fillLangSelect(langs,cur);
  state.cfg.local=state.cfg.local||{};
  state.cfg.local.umiocr=Object.assign({},state.cfg.local.umiocr,{lang:cur});
}
// 生成替换 onnxruntime 的 PowerShell 命令
function accelCommand(accel){
  if(accel==='cpu') return '# 当前就是 CPU 模式，无需任何操作。';
  const pluginPath='F:\\ocr\\Umi-OCR_Paddle_v2.1.5\\UmiOCR-data\\plugins\\win7_x64_PaddleOCR-json';
  const lines=[
    '# 1) 先用这条命令找到你的插件目录（含 plugins 的 onnxruntime.dll）',
    'Get-ChildItem -Path C:\\,D:\\,E:\\,F:\\ -Recurse -Filter onnxruntime.dll -ErrorAction SilentlyContinue |',
    '  Where-Object { $_.FullName -like "*plugins*" } | Select-Object -First 3 -ExpandProperty FullName',
    '',
    '# 2) 把 $p 改成上一步找到的目录，然后执行',
    '$p = "'+pluginPath+'"',
    'Copy-Item "$p\\onnxruntime.dll" "$p\\onnxruntime.dll.bak" -Force',
    'Copy-Item "$p\\onnxruntime_providers_shared.dll" "$p\\onnxruntime_providers_shared.dll.bak" -Force -ErrorAction SilentlyContinue'
  ];
  if(accel==='cuda'){
    lines.push(
      'Copy-Item "<解压目录>\\onnxruntime.dll" $p -Force',
      'Copy-Item "<解压目录>\\onnxruntime_providers_shared.dll" $p -Force',
      'Copy-Item "<解压目录>\\cudnn64_9.dll" $p -Force -ErrorAction SilentlyContinue',
      '# 另需已安装 CUDA 12.x Runtime 与 cuDNN 9'
    );
  }else{
    lines.push(
      'Copy-Item "<解压目录>\\onnxruntime.dll" $p -Force',
      'Copy-Item "<解压目录>\\onnxruntime_providers_shared.dll" $p -Force',
      'Copy-Item "<解压目录>\\DirectML.dll" $p -Force -ErrorAction SilentlyContinue'
    );
  }
  lines.push('# 3) 重启 Umi-OCR，再回到本页点「检测连接与引擎」');
  return lines.join('\n');
}
async function openLocalPanel(){
  syncLocalUI();
  closeOtherPanels(localPanel);
  localPanel.classList.remove('hidden');
  syncPanelMask();
  loadGpuInfo();             // 显卡建议（不阻塞）
  await probeBackend();      // 后端 / Umi / Xiaomi 状态
  if(ocrKind()==='xiaomi') await probeXiaomi();
  else await refreshUmiProbe();   // 打开即自动探测 Umi 引擎
}
function closeLocalPanel(){ localPanel.classList.add('hidden'); syncPanelMask(); }
// 自动探测并回填（引擎 + 语言列表）
async function refreshUmiProbe(){
  const url=$('#lc-url').value.trim().replace(/\/$/,'');
  const st=$('#lc-status');
  st.textContent='检测中…'; st.className='lc-status';
  const p=await probeUmiOcr(url);
  if(!p.ok){
    st.textContent='未连接：'+(p.error||'无法访问'); st.className='lc-status err';
    if(_backendState&&!_backendState.backendOnline){
      $('#lc-engine-tip').innerHTML='<span class="warn">⚠ 本地后端没在运行。<b>双击项目目录下的「启动.cmd」</b>，它会自动拉起 Umi-OCR 并打开本页。</span>';
    }else if(_backendState&&!_backendState.umiRunning){
      $('#lc-engine-tip').innerHTML='<span class="warn">⚠ 后端在线，但 Umi-OCR 没在运行。点上方 <b>「启动 Umi-OCR」</b> 即可（首次约 30 秒）。</span>';
    }else{
      $('#lc-engine-tip').innerHTML='<span class="warn">⚠ 连不上 Umi-OCR。若地址是本地后端，请确认已运行「启动.cmd」；若是直连模式，请确认 Umi-OCR 的「允许HTTP服务」已勾选、端口为 1224。</span>';
    }
    return null;
  }
  // 本机实际引擎优先：自动对齐 UI，避免参数不匹配
  const actual=p.engine;
  const cur=ocrEngine();
  state.cfg.local=state.cfg.local||{};
  state.cfg.local.umiocr=Object.assign({},state.cfg.local.umiocr,{engine:actual});
  const stTxt='已连接 · 当前引擎 '+OCR_ENGINES[actual].title+(cur!==actual?'（已自动对齐）':'');
  syncLocalUI();
  st.textContent=stTxt; st.className='lc-status ok';
  $('#lc-engine-tip').innerHTML='<b>✓ 已连接</b>，检测到本机引擎为 <b>'+OCR_ENGINES[actual].title+'</b>。'+
    '<br>'+(OCR_ENGINES[actual].tip)+
    (cur!==actual?'<br><span class="warn">（原选择是 '+OCR_ENGINES[cur].title+'，已按本机实际引擎自动调整）</span>':'');
  return p;
}
async function testLocalConn(){
  if(ocrKind()==='xiaomi'){
    const st=await probeXiaomi();
    const el=$('#lc-status');
    if(st&&st.ready){ el.textContent='已连接 · Xiaomi-OCR 就绪'; el.className='lc-status ok'; }
    else if(st&&st.running){ el.textContent='Xiaomi-OCR 模型加载中…'; el.className='lc-status'; }
    else { el.textContent='未连接：'+((st&&st.error)||'请先启动 Xiaomi-OCR'); el.className='lc-status err'; }
    return st;
  }
  return refreshUmiProbe();
}
function saveLocalCfg(){
  const url=$('#lc-url').value.trim().replace(/\/$/,'')||BACKEND_DEFAULT;
  const lang=$('#lc-lang').value;
  const engine=ocrEngine(), accel=ocrAccel();
  const kind=ocrKind();
  state.cfg.local=state.cfg.local||{};
  state.cfg.local.ocrKind=kind;
  state.cfg.local.umiocr={enabled:true,url,engine,accel,lang};
  state.cfg.local.xiaomiocr={...xiaomiCfg(),enabled:true,url,port:xiaomiCfg().port||8790,dir:xiaomiCfg().dir||'F:\\ocr\\Xiaomi-OCR-0'};
  $('#local-dot').classList.toggle('on',kind==='xiaomi'?!!(_xiaomiState&&_xiaomiState.ready):true);
  persist(); closeLocalPanel();
  toast(kind==='xiaomi'
    ? '本地配置已保存（Xiaomi-OCR-0 · '+(($('#lx-device')||{}).textContent||'未启动')+'）'
    : '本地配置已保存（Umi-OCR · '+OCR_ENGINES[engine].title+' · '+(OCR_ACCELS[accel].gpu?OCR_ACCELS[accel].title+'（需本机自行替换 dll）':'CPU')+'）');
}

const CONVERT_OPTIONS=[
  {id:'pdf2md',    icon:'▤', label:'PDF 转 md'},
  {id:'word2md',   icon:'▦', label:'Word 转 md'},
  {id:'img2md',    icon:'▧', label:'图片转 md'},
  {id:'xmind2md',  icon:'⌘', label:'Xmind 转 md'},
  {id:'note2md',   icon:'≡', label:'笔记转 md'},
  {id:'ppt2md',    icon:'▥', label:'PPT 转 md'},
  {id:'excel2md',  icon:'▩', label:'Excel 转 md'}
];
let convertNodeId=null;
function openConvertPanel(id){
  const n=getNode(id); if(!n)return;
  convertNodeId=id;
  closeOtherPanels(convertPanel);
  syncPanelMask();
  // 兼容旧存档：若已保存的转换方式不在当前选项里，清掉
  if(n.convertMode&&!CONVERT_OPTIONS.some(o=>o.label===n.convertMode)) n.convertMode='';
  n.convertFailed=false; n.convertDone=false;  // 重开面板清除上次结果态
  const box=$('#cp-opts'); box.innerHTML='';
  CONVERT_OPTIONS.forEach(o=>{
    const b=document.createElement('button');
    b.className='cp-opt'+(n.convertMode===o.label?' on':'');
    b.dataset.mode=o.label;
    b.innerHTML=`<span class="cop-ico">${o.icon}</span><span>${o.label}</span>`;
    b.addEventListener('click',()=>{
      box.querySelectorAll('.cp-opt').forEach(x=>x.classList.remove('on'));
      b.classList.add('on');
    });
    box.appendChild(b);
  });
  syncConvertModeUI(!!n.convertUseAI);
  $('#cp-sub').textContent=`已集合 ${(n.files||[]).length} 个文件 · ${n.convertUseAI?'使用 AI 完成转换':'本地 Umi-OCR 处理'}`;
  $('#cp-note').value=n.convertNote||'';
  $('#cp-layout').checked=n.convertLayout!==false;
  $('#cp-latex').checked=!!n.convertLatex;
  convertPanel.classList.remove('hidden');
}
// 使用 AI 开关状态 → 文案与按钮联动
function syncConvertModeUI(useAI){
  cpUseAI.classList.toggle('on',useAI);
  cpUseAI.setAttribute('aria-checked',useAI?'true':'false');
  $('#cp-mode-title').textContent=useAI?'使用 AI':'本地处理';
  $('#cp-mode-desc').textContent=useAI?'调用 AI 完成转换并生成结果节点':'调用本地 '+localOcrLabel()+' 处理并生成结果节点';
  $('#cp-save').textContent=useAI?'开始转换（AI）':'保存设置';
  const adv=$('#cp-adv'); if(adv) adv.classList.toggle('hidden',useAI);
}
cpUseAI.addEventListener('click',()=>{
  const on=!cpUseAI.classList.contains('on');
  syncConvertModeUI(on);
});
function closeConvertPanel(){ convertPanel.classList.add('hidden'); convertNodeId=null; syncPanelMask(); }
/* ============ Umi-OCR 本地转换 ============ */
// 去 dataURL 前缀，取纯 base64
function bareBase64(dataURL){ return String(dataURL||'').replace(/^data:[^,]+,/,''); }
// 图片 OCR：/api/ocr base64
async function umiOcrImage(url,dataURL,lang){
  const body={base64:bareBase64(dataURL),options:ocrOptions()};
  const resp=await fetch(url.replace(/\/$/,'')+'/api/ocr',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  if(!resp.ok) throw new Error('OCR HTTP '+resp.status);
  const d=await resp.json();
  if(d.code!==100) throw new Error(d.data||('OCR code '+d.code));
  return typeof d.data==='string'?d.data:(Array.isArray(d.data)?d.data.map(x=>x.text).join('\n'):String(d.data||''));
}
// PDF 文档识别：upload → 轮询 result → 清理
async function umiOcrPdf(url,blob,onProgress){
  const base=url.replace(/\/$/,'');
  const fd=new FormData();
  fd.append('file',blob,'doc.pdf');
  fd.append('json',JSON.stringify({'tbpu.parser':'multi_para','data.format':'text'}));
  const up=await fetch(base+'/api/doc/upload',{method:'POST',body:fd});
  if(!up.ok) throw new Error('上传 HTTP '+up.status);
  const u=await up.json();
  if(u.code!==100) throw new Error(u.data||'上传失败');
  const id=u.data;
  // 文档识别耗时较长（大 PDF 可能数分钟），给足 10 分钟
  const deadline=Date.now()+10*60*1000;
  let fullText='';
  try{
    while(Date.now()<deadline){
      const rp=await fetch(base+'/api/doc/result',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id,is_data:true,is_unread:true,format:'text'})
      });
      if(!rp.ok) throw new Error('查询 HTTP '+rp.status);
      const r=await rp.json();
      if(r.code!==100) throw new Error(r.data||'查询失败');
      if(typeof onProgress==='function') onProgress(r);
      const piece=typeof r.data==='string'?r.data:'';
      if(piece) fullText+=(fullText?'\n':'')+piece;   // is_unread:true → 每次只返回新内容，需累积
      if(r.is_done){
        if(r.state==='failure'&&!fullText) throw new Error(r.message||'识别失败');
        return fullText;
      }
      await new Promise(res=>setTimeout(res,600));
    }
    throw new Error('识别超时（已等待 10 分钟，文件可能过大或本机性能不足）');
  }finally{
    try{ await fetch(base+'/api/doc/clear/'+encodeURIComponent(id),{method:'GET'}); }catch(e){}
  }
}

/* ============ Xiaomi-OCR-0 本地转换（经后端转发到 8790） ============ */
let xiaomiBusy=false;   // 全局只允许一个 Xiaomi 识别任务，避免两个 PDF 同时抢 GPU
async function xiaomiOcrRequest(payload){
  const r=await fetch(backendUrl()+'/api/xiaomi/ocr',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
  });
  const d=await r.json().catch(()=>({}));
  if(!r.ok||!d.ok) throw new Error(d.error||('Xiaomi-OCR HTTP '+r.status));
  return d;
}
async function xiaomiOcrImage(dataURL){
  const d=await xiaomiOcrRequest({imageBase64:bareBase64(dataURL),mode:'document',maxTokens:4096});
  return String(d.text||'');
}
async function xiaomiOcrPdf(blob,onProgress){
  const dataURL=await blobToDataURL(blob);
  // 后端每页完成会更新进度；这里轮询，避免长 PDF 看起来卡在 0%
  const timer=setInterval(async()=>{
    try{
      const r=await fetch(backendUrl()+'/api/xiaomi/progress');
      const p=await r.json();
      if(p&&p.active&&typeof onProgress==='function') onProgress(p);
    }catch(e){}
  },1500);
  try{
    const d=await xiaomiOcrRequest({pdfBase64:bareBase64(dataURL),mode:'document',maxTokens:4096,maxPages:30});
    if(typeof onProgress==='function') onProgress({processed:d.processedPages,total:d.totalPages,finished:true});
    return String(d.text||'');
  }finally{ clearInterval(timer); }
}

/* ============ 版面还原（v=92）：分栏排序 / 表格 / 公式 ============ */
// 坐标：取每个文本块的外接矩形
function rectOf(it){
  const box=it&&it.box;
  if(!Array.isArray(box)||!box.length) return null;
  const xs=[],ys=[];
  for(const p of box){
    if(Array.isArray(p)&&p.length>=2){
      const x=Number(p[0]),y=Number(p[1]);
      if(isFinite(x)&&isFinite(y)){ xs.push(x); ys.push(y); }
    }
  }
  if(!xs.length||!ys.length) return null;
  const text=String((it&&it.text)||'').trim();
  if(!text) return null;
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  return {x0,x1,y0,y1,cx:(x0+x1)/2,cy:(y0+y1)/2,w:x1-x0,h:y1-y0,text};
}
// 用“长行”的左边缘聚类检测分栏；表格单元通常很短，不会把表格误判成栏
function detectColumns(items,W){
  const wide=items.filter(it=>it.w>=W*0.18&&it.text.length>=6);
  if(wide.length<6) return null;
  const tol=Math.max(8,W*0.04);
  const seeds=wide.map(it=>it.x0).sort((a,b)=>a-b);
  const clusters=[];
  for(const x of seeds){
    const last=clusters[clusters.length-1];
    if(last&&x-last.center<=tol){ last.n++; last.center=(last.center*(last.n-1)+x)/last.n; }
    else clusters.push({center:x,n:1});
  }
  const cand=clusters.filter(c=>c.n>=4);
  if(cand.length<2) return null;
  let ranges=[];
  for(const c of cand){
    // 排除跨栏标题/图注：它们和某栏同左边缘，会把栏范围撑到整页
    const members=wide.filter(it=>it.w<=W*0.6&&Math.abs(it.x0-c.center)<=tol*2.2);
    if(members.length<3) continue;
    // 用 15%/85% 分位而不是极值：个别超长公式/跨栏行不应把整栏范围撑开到另一栏
    const x0s=members.map(it=>it.x0).sort((a,b)=>a-b);
    const x1s=members.map(it=>it.x1).sort((a,b)=>a-b);
    ranges.push({
      min:x0s[Math.floor(x0s.length*0.15)],
      max:x1s[Math.floor(x1s.length*0.85)],
      n:members.length
    });
  }
  if(ranges.length<2) return null;
  ranges.sort((a,b)=>a.min-b.min);
  const merged=[];
  for(const r of ranges){
    const last=merged[merged.length-1];
    if(last&&r.min<=last.max+W*0.02){ last.max=Math.max(last.max,r.max); last.min=Math.min(last.min,r.min); last.n+=r.n; }
    else merged.push({...r});
  }
  if(merged.length<2) return null;
  const bounds=[0];
  for(let i=0;i<merged.length-1;i++) bounds.push((merged[i].max+merged[i+1].min)/2);
  bounds.push(W);
  for(let i=0;i<bounds.length-1;i++) if(bounds[i+1]-bounds[i]<W*0.15) return null;
  return {bounds};
}
function isSpanningItem(it,W,bounds){
  if(it.w>W*0.72) return true;
  for(let i=1;i<bounds.length-1;i++){
    if(it.x0<bounds[i]-W*0.02&&it.x1>bounds[i]+W*0.02) return true;
  }
  return false;
}
// 阅读顺序：无分栏→从上到下；有分栏→先左栏后右栏；跨栏标题按 y 插入
function groupsInReadingOrder(items,W,H){
  const byY=(a,b)=>a.y0-b.y0||a.x0-b.x0;
  const cols=detectColumns(items,W);
  if(!cols) return [items.slice().sort(byY)];
  const spans=items.filter(it=>isSpanningItem(it,W,cols.bounds));
  const normals=items.filter(it=>!spans.includes(it));
  const bucket=arr=>{
    const out=Array.from({length:cols.bounds.length-1},()=>[]);
    for(const it of arr){
      let idx=out.length-1;
      for(let i=0;i<out.length;i++){ if(it.cx>=cols.bounds[i]&&it.cx<cols.bounds[i+1]){ idx=i; break; } }
      out[idx].push(it);
    }
    return out.filter(g=>g.length).map(g=>g.sort(byY));
  };
  if(!spans.length) return bucket(normals);
  const groups=[]; let y=0;
  for(const sp of spans.sort(byY)){
    if(sp.y0>y) bucket(normals.filter(it=>it.cy>=y&&it.cy<sp.y0)).forEach(g=>groups.push(g));
    groups.push([sp]);
    y=Math.max(y,sp.y1);
  }
  bucket(normals.filter(it=>it.cy>=y)).forEach(g=>groups.push(g));
  return groups;
}
// 同一栏内按 y 聚成行
function rowsFromItems(items){
  const sorted=items.slice().sort((a,b)=>a.y0-b.y0||a.x0-b.x0);
  const rows=[];
  for(const it of sorted){
    const last=rows[rows.length-1];
    const tol=Math.max(it.h,last?last.h:it.h)*0.55;
    if(last&&Math.abs(it.cy-last.y)<=tol){ last.cells.push(it); last.h=Math.max(last.h,it.h); }
    else rows.push({y:it.cy,h:it.h,cells:[it]});
  }
  for(const r of rows) r.cells.sort((a,b)=>a.x0-b.x0);
  return rows;
}
// 公式行判定：数学符号 ≥2，或出现常见数学函数/微分记号
function isFormulaLine(t){
  const s=String(t||'').trim();
  if(!s||s.length>180) return false;
  const syms=(s.match(/[=≈≠≤≥∫∑√∞∂∇πΔΩ±×÷→←⇌^_]/g)||[]).length;
  if(syms>=2) return true;
  return /(\blim\b|\bsin\b|\bcos\b|\btan\b|\blog\b|\bln\b|\bdx\b|\bdy\b|\bdz\b)/i.test(s)&&syms>=1;
}
function tableToMarkdown(tbl){
  const cols=Math.max(...tbl.map(r=>r.cells.length));
  const esc=s=>String(s||'').replace(/\|/g,'\\|').replace(/\s+/g,' ').trim();
  const cells=r=>r.cells.map(c=>esc(c.text)).concat(Array(Math.max(0,cols-r.cells.length)).fill(''));
  let md='| '+cells(tbl[0]).join(' | ')+' |\n';
  md+='| '+Array(cols).fill('---').join(' | ')+' |\n';
  for(let i=1;i<tbl.length;i++) md+='| '+cells(tbl[i]).join(' | ')+' |\n';
  return md.trimEnd();
}
// 把一个栏块渲染成 Markdown：连续多单元格行→表格，公式行单独标注，其余合并成段
function rowsToMarkdown(rows,W){
  let out='',buf='';
  const flush=()=>{ const t=buf.trim(); if(t) out+=t+'\n\n'; buf=''; };
  const pushLine=line=>{
    if(!buf){ buf=line; return; }
    if(/[。！？；.!?;:]$/.test(buf)||/^([一二三四五六七八九十]+[、.]|\d+[.、)]|[-*•]|#{1,6}\s)/.test(line)){ flush(); buf=line; return; }
    const needSpace=/[A-Za-z0-9]$/.test(buf)&&/^[A-Za-z0-9(]/.test(line);
    buf+=(needSpace?' ':'')+line;
  };
  const isCand=r=>r.cells.length>=2&&r.cells.every(c=>c.text.length<=30&&c.w<=W*0.30&&!/[。！？；.!?;]$/.test(c.text));
  const sameCols=(a,b)=>a.cells.length===b.cells.length&&a.cells.every((c,i)=>Math.abs(c.cx-b.cells[i].cx)<=W*0.05);
  for(let i=0;i<rows.length;){
    const r=rows[i];
    if(isCand(r)){
      const tbl=[r]; let j=i+1;
      while(j<rows.length&&isCand(rows[j])&&sameCols(tbl[tbl.length-1],rows[j])){ tbl.push(rows[j]); j++; }
      if(tbl.length>=2){ flush(); out+=tableToMarkdown(tbl)+'\n\n'; i=j; continue; }
    }
    const line=r.cells.map(c=>c.text).join(' ').trim();
    if(!line){ i++; continue; }
    if(r.cells.length===1&&isFormulaLine(line)){ flush(); out+='【公式】'+line+'\n\n'; i++; continue; }
    pushLine(line); i++;
  }
  flush();
  return out.trim();
}
// 单页/单张图 → Markdown
function layoutToMarkdown(items){
  const rects=(Array.isArray(items)?items:[]).map(rectOf).filter(Boolean);
  if(!rects.length) return '';
  const W=Math.max(...rects.map(r=>r.x1))||1;
  const H=Math.max(...rects.map(r=>r.y1))||1;
  const groups=groupsInReadingOrder(rects,W,H);
  return groups.map(g=>rowsToMarkdown(rowsFromItems(g),W)).filter(Boolean).join('\n\n').replace(/\n{3,}/g,'\n\n').trim();
}
// 多页 PDF → Markdown（页间分隔线）
function assembleMarkdownPages(pages){
  const out=[];
  for(const p of (Array.isArray(pages)?pages:[])){
    if(!p||p.code!==100||!Array.isArray(p.data)) continue;
    const md=layoutToMarkdown(p.data);
    if(md) out.push(md);
  }
  return out.join('\n\n---\n\n');
}
// 图片：带坐标的 OCR
async function umiOcrImageDict(url,dataURL){
  const options={...ocrOptions(),'data.format':'dict'};
  const resp=await fetch(url.replace(/\/$/,'')+'/api/ocr',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({base64:bareBase64(dataURL),options})
  });
  if(!resp.ok) throw new Error('OCR HTTP '+resp.status);
  const d=await resp.json();
  if(d.code!==100) throw new Error(d.data||('OCR code '+d.code));
  if(Array.isArray(d.data)) return d.data;
  return [{box:[[0,0],[1,0],[1,1],[0,1]],text:String(d.data||'')}];
}
// PDF：带坐标的文档识别（返回每页原始 dict）
async function umiOcrPdfLayout(url,blob,onProgress){
  const base=url.replace(/\/$/,'');
  const fd=new FormData();
  fd.append('file',blob,'doc.pdf');
  fd.append('json',JSON.stringify({'tbpu.parser':'multi_para'}));
  const up=await fetch(base+'/api/doc/upload',{method:'POST',body:fd});
  if(!up.ok) throw new Error('上传 HTTP '+up.status);
  const u=await up.json();
  if(u.code!==100) throw new Error(u.data||'上传失败');
  const id=u.data;
  const deadline=Date.now()+10*60*1000;
  const pages=[];
  try{
    while(Date.now()<deadline){
      const rp=await fetch(base+'/api/doc/result',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id,is_data:true,is_unread:true,format:'dict'})
      });
      if(!rp.ok) throw new Error('查询 HTTP '+rp.status);
      const r=await rp.json();
      if(r.code!==100) throw new Error(r.data||'查询失败');
      if(typeof onProgress==='function') onProgress(r);
      if(Array.isArray(r.data)&&r.data.length) pages.push(...r.data);
      if(r.is_done){
        if(r.state==='failure'&&!pages.length) throw new Error(r.message||'识别失败');
        return pages;
      }
      await new Promise(res=>setTimeout(res,600));
    }
    throw new Error('识别超时（已等待 10 分钟，文件可能过大或本机性能不足）');
  }finally{
    try{ await fetch(base+'/api/doc/clear/'+encodeURIComponent(id),{method:'GET'}); }catch(e){}
  }
}
// 公式 → LaTeX（可选，调用 AI；失败保留原文并标注）
async function latexifyMarkdown(md){
  const lines=[...new Set(String(md||'').split('\n').filter(l=>l.startsWith('【公式】')).map(l=>l.slice(4).trim()).filter(Boolean))];
  if(!lines.length) return {md,changed:0};
  if(!(await aiReady())) return {md,changed:0,error:'未配置 AI 接口'};
  const cap=lines.slice(0,40);
  const map={};
  for(let i=0;i<cap.length;i+=15){
    const batch=cap.slice(i,i+15);
    const prompt='下面是从 OCR 得到的 '+batch.length+' 条公式行，可能有个别字符识别错误。请逐条转换为 LaTeX，按顺序只输出 JSON 字符串数组，不要解释；无法确定时给出可读的近似写法。\n'
      +batch.map((s,k)=>(k+1)+'. '+s).join('\n');
    const res=await callAIWithMessages([{role:'user',content:[{type:'text',text:prompt}]}]);
    if(!res.ok) continue;
    try{
      let s=String(res.text||'').trim().replace(/^```(?:json)?/i,'').replace(/```$/,'').trim();
      const a=s.indexOf('['),b=s.lastIndexOf(']');
      if(a<0||b<=a) continue;
      const arr=JSON.parse(s.slice(a,b+1));
      if(Array.isArray(arr)) arr.forEach((v,k)=>{ if(typeof v==='string'&&v.trim()&&batch[k]) map[batch[k]]=v.trim(); });
    }catch(e){}
  }
  let changed=0;
  const out=String(md||'').split('\n').map(line=>{
    if(!line.startsWith('【公式】')) return line;
    const raw=line.slice(4).trim();
    const tex=map[raw];
    if(!tex) return line.replace(/^【公式】\s*/,'> **公式**：');
    changed++;
    return '$$\n'+tex+'\n$$';
  }).join('\n');
  return {md:out,changed,error:changed?'':'AI 返回无法解析'};
}

// 转换进度：围绕节点边框跑，跑满后高亮 1 秒
function startConvertProgress(n){
  n.convertDone=false; n.convertFailed=false; n.convertProgress=0; n.convertError='';
  let p=0;
  n._convTimer=setInterval(()=>{
    // 进度渐近到 90%，完成时补满
    p=Math.min(0.9,p+0.06+Math.random()*0.05);
    n.convertProgress=p;
    const el=nodesEl.querySelector('[data-id="'+n.id+'"]');
    if(el){
      el.style.setProperty('--conv-progress',String(p));
      const foot=el.querySelector('.n-foot>span');
      if(foot) foot.textContent='转换中 '+Math.round(p*100)+'%';
    }
  },120);
  renderNodes();
}
function setConvertProgress(n,p){
  n.convertProgress=Math.max(0,Math.min(1,p));
  const el=nodesEl.querySelector('[data-id="'+n.id+'"]');
  if(el){
    el.style.setProperty('--conv-progress',String(n.convertProgress));
    const foot=el.querySelector('.n-foot>span');
    if(foot) foot.textContent='转换中 '+Math.round(n.convertProgress*100)+'%';
  }
}
function finishConvertProgress(n,failed){
  if(n._convTimer){ clearInterval(n._convTimer); n._convTimer=null; }
  n.convertProgress=1;
  if(failed) n.convertFailed=true; else n.convertDone=true;
  n.converting=false;
  renderNodes();                              // 先重建，再加高亮 class（否则会被冲掉）
  const el=nodesEl.querySelector('[data-id="'+n.id+'"]');
  if(el){
    el.style.setProperty('--conv-progress','1');
    el.classList.remove('conv-ok','conv-fail');
    void el.offsetWidth;
    el.classList.add(failed?'conv-fail':'conv-ok');
    setTimeout(()=>{ el.classList.remove('conv-ok','conv-fail'); },1000);  // 高亮 1 秒
  }
}

/* ============ 本地文档解析：Word / Xmind / 笔记 → Markdown（v106） ============ */
// 极简 ZIP 读取：docx / xmind 都是 zip，浏览器原生 DecompressionStream 解 deflate-raw
async function zipIndex(blob){
  const buf=new Uint8Array(await blob.arrayBuffer());
  const dv=new DataView(buf.buffer);
  let eocd=-1;
  for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--){
    if(dv.getUint32(i,true)===0x06054b50){ eocd=i; break; }
  }
  if(eocd<0) throw new Error('不是有效的 docx / xmind / pptx / xlsx（zip）文件');
  const count=dv.getUint16(eocd+10,true);
  let off=dv.getUint32(eocd+16,true);
  const entries=[];
  for(let i=0;i<count;i++){
    if(dv.getUint32(off,true)!==0x02014b50) break;
    const method=dv.getUint16(off+10,true);
    const compSize=dv.getUint32(off+20,true);
    const nameLen=dv.getUint16(off+28,true);
    const extraLen=dv.getUint16(off+30,true);
    const commentLen=dv.getUint16(off+32,true);
    const localOff=dv.getUint32(off+42,true);
    const name=new TextDecoder('utf-8').decode(buf.subarray(off+46,off+46+nameLen));
    entries.push({name,method,compSize,localOff});
    off+=46+nameLen+extraLen+commentLen;
  }
  return {buf,dv,entries};
}
async function unzipEntry(z,entry){
  const {buf,dv}=z;
  const lNameLen=dv.getUint16(entry.localOff+26,true);
  const lExtraLen=dv.getUint16(entry.localOff+28,true);
  const start=entry.localOff+30+lNameLen+lExtraLen;
  const data=buf.subarray(start,start+entry.compSize);
  if(entry.method===0) return new Blob([data]);
  if(entry.method===8){
    if(typeof DecompressionStream!=='function') throw new Error('当前浏览器不支持解压，请换用较新的 Chrome / Edge');
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).blob();
  }
  throw new Error('不支持的压缩方式（method '+entry.method+'）');
}
async function unzipReadBlob(blob,wanted){
  const z=await zipIndex(blob);
  const names=Array.isArray(wanted)?wanted:[wanted];
  const hit=z.entries.find(e=>names.some(w=>e.name===w||e.name.endsWith('/'+w)));
  if(!hit) return null;
  return await unzipEntry(z,hit);
}
async function unzipAll(blob,re){
  const z=await zipIndex(blob);
  const out=[];
  for(const e of z.entries){
    if(!re.test(e.name)) continue;
    try{ out.push({name:e.name,blob:await unzipEntry(z,e)}); }catch(err){}
  }
  return out;
}
// Word(.docx) → Markdown：段落 / 标题样式 / 列表 / 表格
async function docxToMarkdown(blob){
  const entry=await unzipReadBlob(blob,'word/document.xml');
  if(!entry) throw new Error('docx 内未找到 word/document.xml');
  const xml=new DOMParser().parseFromString(await entry.text(),'application/xml');
  if(xml.getElementsByTagName('parsererror').length) throw new Error('docx 内容解析失败');
  const body=xml.getElementsByTagNameNS('*','body')[0];
  if(!body) throw new Error('docx 内容为空');
  const paraText=p=>{
    let s='';
    const walk=el=>{
      for(const c of el.children){
        const ln=c.localName;
        if(ln==='t') s+=c.textContent;
        else if(ln==='tab') s+='\t';
        else if(ln==='br'||ln==='cr') s+='\n';
        else if(ln!=='pPr'&&ln!=='rPr') walk(c);
      }
    };
    walk(p);
    return s.replace(/[ \t]+\n/g,'\n').trim();
  };
  const headingLevel=p=>{
    const st=p.getElementsByTagNameNS('*','pStyle')[0];
    const v=(st&&(st.getAttribute('w:val')||st.getAttribute('val')))||'';
    const m=/^(?:Heading|heading|标题|heading)\s*([1-6])/.exec(v);
    if(m) return Number(m[1]);
    if(/^Title$/i.test(v)) return 1;
    return 0;
  };
  const isList=p=>!!p.getElementsByTagNameNS('*','numPr')[0];
  const cellText=c=>[...c.getElementsByTagNameNS('*','p')].map(paraText).filter(Boolean).join(' ').replace(/\|/g,'\\|');
  const out=[];
  const walkBlocks=parent=>{
    for(const el of parent.children){
      if(el.localName==='p'){
        const t=paraText(el);
        if(!t) continue;
        const h=headingLevel(el);
        if(h) out.push('#'.repeat(h)+' '+t);
        else if(isList(el)) out.push('- '+t);
        else out.push(t);
      }else if(el.localName==='tbl'){
        const rows=[...el.children].filter(r=>r.localName==='tr');
        const cells=rows.map(r=>[...r.children].filter(c=>c.localName==='tc').map(cellText));
        if(cells.length){
          const width=Math.max(...cells.map(r=>r.length));
          const pad=r=>{ while(r.length<width) r.push(''); return r; };
          const t=[];
          t.push('| '+pad(cells[0]).join(' | ')+' |');
          t.push('| '+Array(width).fill('---').join(' | ')+' |');
          for(let i=1;i<cells.length;i++) t.push('| '+pad(cells[i]).join(' | ')+' |');
          out.push(t.join('\n'));
        }
      }else if(el.localName==='sdt'||el.localName==='sdtContent'){
        walkBlocks(el);
      }
    }
  };
  walkBlocks(body);
  const md=out.join('\n\n').trim();
  if(!md) throw new Error('docx 未提取到文字');
  return md;
}
// Xmind → Markdown：优先 content.json（Zen / 新版），退回 content.xml（XMind 8）
async function xmindToMarkdown(blob){
  const lines=[];
  const jsonEntry=await unzipReadBlob(blob,'content.json');
  if(jsonEntry){
    let data=null;
    try{ data=JSON.parse(await jsonEntry.text()); }catch(e){}
    if(data){
      const sheets=Array.isArray(data)?data:[data];
      const walk=(topic,depth)=>{
        if(!topic) return;
        const title=String(topic.title||'').replace(/\s+/g,' ').trim();
        if(title) lines.push('  '.repeat(depth)+'- '+title);
        const ch=topic.children||{};
        [...(ch.attached||[]),...(ch.detached||[])].forEach(k=>walk(k,depth+1));
      };
      sheets.forEach(sh=>{
        const st=String((sh&&sh.title)||'').trim();
        if(st) lines.push('# '+st);
        walk(sh&&sh.rootTopic,0);
        lines.push('');
      });
      const md=lines.join('\n').trim();
      if(md) return md;
    }
  }
  const xmlEntry=await unzipReadBlob(blob,'content.xml');
  if(!xmlEntry) throw new Error('xmind 内未找到 content.json / content.xml');
  const xml=new DOMParser().parseFromString(await xmlEntry.text(),'application/xml');
  if(xml.getElementsByTagName('parsererror').length) throw new Error('xmind 内容解析失败');
  const walkTopic=(topic,depth)=>{
    if(!topic) return;
    const titleEl=[...topic.children].find(c=>c.localName==='title');
    const title=titleEl?titleEl.textContent.replace(/\s+/g,' ').trim():'';
    if(title) lines.push('  '.repeat(depth)+'- '+title);
    for(const c of topic.children){
      if(c.localName!=='children') continue;
      for(const topics of c.children){
        for(const t of topics.children) if(t.localName==='topic') walkTopic(t,depth+1);
      }
    }
  };
  const sheets=[...xml.getElementsByTagNameNS('*','sheet')];
  sheets.forEach(sh=>{
    const t=[...sh.children].find(c=>c.localName==='title');
    if(t&&t.textContent.trim()) lines.push('# '+t.textContent.trim());
    const root=[...sh.children].find(c=>c.localName==='topic');
    walkTopic(root,0);
    lines.push('');
  });
  const md=lines.join('\n').trim();
  if(!md) throw new Error('xmind 未提取到内容');
  return md;
}
// 文字笔记 → Markdown：md/txt 直读，csv 转表格，html 取正文，json/xml 包代码块
async function noteToMarkdown(blob,name){
  const ext=(String(name||'').split('.').pop()||'').toLowerCase();
  const text=await blob.text();
  if(ext==='md'||ext==='markdown'||ext==='txt'||ext==='log') return text;
  if(ext==='csv'){
    const rows=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim()).map(l=>l.split(',').map(c=>c.trim()));
    if(rows.length<2) return text;
    const width=Math.max(...rows.map(r=>r.length));
    const pad=r=>{ while(r.length<width) r.push(''); return r; };
    const md=['| '+pad(rows[0]).join(' | ')+' |','| '+Array(width).fill('---').join(' | ')+' |'];
    for(let i=1;i<rows.length;i++) md.push('| '+pad(rows[i]).join(' | ')+' |');
    return md.join('\n');
  }
  if(ext==='html'||ext==='htm'){
    const doc=new DOMParser().parseFromString(text,'text/html');
    doc.querySelectorAll('script,style,noscript').forEach(x=>x.remove());
    const body=doc.body||doc.documentElement;
    const blocks=[...body.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,td,th,div')]
      .map(el=>el.textContent.replace(/\s+/g,' ').trim()).filter(Boolean);
    return (blocks.length?blocks.join('\n\n'):(body.textContent||'')).trim();
  }
  if(ext==='json'||ext==='xml') return '```'+(ext==='json'?'json':'xml')+'\n'+text.slice(0,200000)+'\n```';
  return text;
}
// 旧版 Word 97-2003(.doc)：复合文档（OLE/CFB）→ 取 WordDocument + 片表(CLX) 还原正文
async function cfbStreams(blob){
  const buf=new Uint8Array(await blob.arrayBuffer());
  const dv=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
  if(buf.length<512||dv.getUint32(0,true)!==0xE011CFD0||dv.getUint32(4,true)!==0xE11AB1A1) throw new Error('不是有效的 .doc（Word 97-2003）文件');
  const sectorSize=1<<dv.getUint16(30,true);
  const miniSize=1<<dv.getUint16(32,true);
  const dirStart=dv.getUint32(48,true);
  const miniCutoff=dv.getUint32(56,true)||4096;
  const miniFatStart=dv.getUint32(60,true);
  const nMiniFat=dv.getUint32(64,true);
  const difatStart=dv.getUint32(68,true);
  const nDifat=dv.getUint32(72,true);
  const sec=s=>buf.subarray(512+s*sectorSize,512+(s+1)*sectorSize);
  const fatSectors=[];
  for(let i=0;i<109;i++){ const v=dv.getUint32(76+i*4,true); if(v!==0xFFFFFFFF) fatSectors.push(v); }
  let ds=difatStart;
  for(let i=0;i<nDifat&&ds!==0xFFFFFFFE&&ds!==0xFFFFFFFF;i++){
    const d=sec(ds), ddv=new DataView(d.buffer,d.byteOffset,d.byteLength);
    for(let k=0;k<sectorSize/4-1;k++){ const v=ddv.getUint32(k*4,true); if(v!==0xFFFFFFFF) fatSectors.push(v); }
    ds=ddv.getUint32(sectorSize-4,true);
  }
  const fat=[];
  for(const fs of fatSectors){
    const d=sec(fs), ddv=new DataView(d.buffer,d.byteOffset,d.byteLength);
    for(let k=0;k<sectorSize/4;k++) fat.push(ddv.getUint32(k*4,true));
  }
  const chain=start=>{
    const out=[]; let s=start,guard=0;
    while(s!==0xFFFFFFFE&&s!==0xFFFFFFFF&&s<fat.length&&guard++<200000){ out.push(s); s=fat[s]; }
    return out;
  };
  const readChain=(start,size)=>{
    const parts=chain(start).map(sec);
    const all=new Uint8Array(parts.length*sectorSize);
    parts.forEach((p,i)=>all.set(p,i*sectorSize));
    return size>=0?all.subarray(0,size):all;
  };
  const dir=readChain(dirStart,-1);
  const ddv=new DataView(dir.buffer,dir.byteOffset,dir.byteLength);
  const entries=[];
  for(let off=0;off+128<=dir.length;off+=128){
    const nameLen=ddv.getUint16(off+64,true);
    if(!nameLen) continue;
    entries.push({
      name:new TextDecoder('utf-16le').decode(dir.subarray(off,off+Math.max(0,nameLen-2))).replace(/\u0000/g,''),
      type:dir[off+66], start:ddv.getUint32(off+116,true), size:ddv.getUint32(off+120,true)
    });
  }
  const root=entries.find(e=>e.type===5);
  const miniStream=root?readChain(root.start,root.size):new Uint8Array(0);
  const miniFat=[];
  if(nMiniFat&&miniFatStart!==0xFFFFFFFE){
    const mf=readChain(miniFatStart,nMiniFat*sectorSize);
    const mdv=new DataView(mf.buffer,mf.byteOffset,mf.byteLength);
    for(let k=0;k<mf.length/4;k++) miniFat.push(mdv.getUint32(k*4,true));
  }
  const readMini=(start,size)=>{
    const parts=[]; let s=start,guard=0;
    while(s!==0xFFFFFFFE&&s!==0xFFFFFFFF&&s<miniFat.length&&guard++<200000){
      parts.push(miniStream.subarray(s*miniSize,(s+1)*miniSize)); s=miniFat[s];
    }
    const all=new Uint8Array(parts.length*miniSize);
    parts.forEach((p,i)=>all.set(p,i*miniSize));
    return all.subarray(0,size);
  };
  const streams={};
  for(const e of entries){
    if(e.type!==2) continue;
    streams[e.name]=e.size<miniCutoff?readMini(e.start,e.size):readChain(e.start,e.size);
  }
  return streams;
}
function cleanWordText(raw){
  let s=String(raw||'');
  s=s.replace(/\x13[\s\S]*?\x14/g,'');                     // 域指令内容
  s=s.replace(/[\x15\x01\x02\x03\x04\x05\x08]/g,'');
  s=s.replace(/\x07/g,'\t');
  s=s.replace(/\x0B/g,'\n');
  s=s.replace(/\x0C/g,'\n\n');
  s=s.replace(/\r/g,'\n\n');
  s=s.replace(/[\u0000-\u0008\u000E-\u001F]/g,'');
  s=s.replace(/[ \t]+\n/g,'\n');
  s=s.replace(/\n{3,}/g,'\n\n');
  return s.trim();
}
async function docToMarkdown(blob){
  const streams=await cfbStreams(blob);
  const wd=streams['WordDocument'];
  if(!wd||!wd.length) throw new Error('.doc 内缺少 WordDocument 流');
  const dv=new DataView(wd.buffer,wd.byteOffset,wd.byteLength);
  const flags=dv.getUint16(10,true);
  const table=streams[(flags&0x0200)?'1Table':'0Table']||streams['1Table']||streams['0Table'];
  let text='';
  try{
    const fcClx=dv.getUint32(0x01A2,true), lcbClx=dv.getUint32(0x01A6,true);
    if(table&&lcbClx&&fcClx+lcbClx<=table.length){
      const clx=table.subarray(fcClx,fcClx+lcbClx);
      let p=-1;
      for(let i=0;i<clx.length;i++){ if(clx[i]===0x02){ p=i; break; } }
      if(p>=0&&p+5<=clx.length){
        const lcb=clx[p+1]|(clx[p+2]<<8)|(clx[p+3]<<16)|(clx[p+4]<<24);
        const plc=clx.subarray(p+5,p+5+lcb);
        const n=(lcb-4)/12;
        if(n>0&&Number.isInteger(n)){
          const cp=new DataView(plc.buffer,plc.byteOffset,plc.byteLength);
          const cps=[];
          for(let i=0;i<=n;i++) cps.push(cp.getUint32(i*4,true));
          const pcdOff=(n+1)*4;
          let out='';
          for(let i=0;i<n;i++){
            const fcRaw=cp.getUint32(pcdOff+i*8+2,true);
            const chars=cps[i+1]-cps[i];
            if(!chars) continue;
            if(fcRaw&0x40000000){
              const start=(fcRaw&0x3FFFFFFF)>>1;
              out+=new TextDecoder('windows-1252').decode(wd.subarray(start,start+chars));
            }else{
              const start=fcRaw&0x3FFFFFFF;
              out+=new TextDecoder('utf-16le').decode(wd.subarray(start,start+chars*2));
            }
          }
          text=out;
        }
      }
    }
  }catch(e){}
  // 片表不可用时的兜底：整段按 UTF-16LE 读，再清洗控制符
  if(!text) text=new TextDecoder('utf-16le').decode(wd);
  const md=cleanWordText(text);
  if(!md) throw new Error('.doc 未提取到文字（可能是加密或图片型文档）');
  return md;
}
// RTF 简易转文本：\par / \line / \tab / \uN / \'hh，去掉字体表等目标组
function rtfToText(raw){
  let s=String(raw||'');
  s=s.replace(/\{\\\*[\s\S]*?\}/g,'');
  s=s.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict|object|header|footer|footnote)[\s\S]*?\}/g,'');
  s=s.replace(/\\'([0-9a-f]{2})/gi,(m,h)=>String.fromCharCode(parseInt(h,16)));
  s=s.replace(/\\u(-?\d+)\s?\??/g,(m,n)=>String.fromCharCode((Number(n)+65536)%65536));
  s=s.replace(/\\par[d]?/g,'\n\n');
  s=s.replace(/\\line/g,'\n').replace(/\\tab/g,'\t');
  s=s.replace(/\\[a-z]+-?\d* ?/gi,'');
  s=s.replace(/[{}]/g,'').replace(/\r/g,'');
  s=s.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n');
  return s.trim();
}

// 清理上一次转换失败留下的旧提示节点（仅“（失败）”结果节点，用户自己的节点不动）
/* ============ PPT / Excel → Markdown（v110，兼容新旧格式） ============ */
function mdTable(rows){
  if(!rows||!rows.length) return '';
  const width=Math.max(...rows.map(r=>r.length));
  const pad=r=>{
    const a=r.slice();
    while(a.length<width) a.push('');
    return a.map(x=>String(x==null?'':x).replace(/\|/g,'\\|').replace(/\r?\n/g,' ').trim());
  };
  const lines=['| '+pad(rows[0]).join(' | ')+' |','| '+Array(width).fill('---').join(' | ')+' |'];
  for(let i=1;i<rows.length;i++) lines.push('| '+pad(rows[i]).join(' | ')+' |');
  return lines.join('\n');
}
function pptParaText(p){
  let s='';
  for(const t of p.getElementsByTagNameNS('*','t')) s+=t.textContent;
  for(const br of p.getElementsByTagNameNS('*','br')) s+='\n';
  return s.replace(/\s+\n/g,'\n').trim();
}
function pptTableMarkdown(tbl){
  const rows=[];
  for(const tr of tbl.children){
    if(tr.localName!=='tr') continue;
    const cells=[];
    for(const tc of tr.children){
      if(tc.localName!=='tc') continue;
      cells.push([...tc.getElementsByTagNameNS('*','p')].map(pptParaText).filter(Boolean).join(' '));
    }
    if(cells.length) rows.push(cells);
  }
  return mdTable(rows);
}
async function pptxToMarkdown(blob){
  const slides=await unzipAll(blob,/^ppt\/slides\/slide\d+\.xml$/);
  if(!slides.length) throw new Error('pptx 内未找到幻灯片');
  slides.sort((a,b)=>{
    const na=Number((a.name.match(/slide(\d+)\.xml$/)||[])[1]||0);
    const nb=Number((b.name.match(/slide(\d+)\.xml$/)||[])[1]||0);
    return na-nb;
  });
  const out=[];
  for(let i=0;i<slides.length;i++){
    const xml=new DOMParser().parseFromString(await slides[i].blob.text(),'application/xml');
    if(xml.getElementsByTagName('parsererror').length) continue;
    const blocks=[];
    const walk=el=>{
      for(const c of el.children){
        const ln=c.localName;
        if(ln==='tbl'){ const t=pptTableMarkdown(c); if(t) blocks.push(t); }
        else if(ln==='p'){ const t=pptParaText(c); if(t) blocks.push(t); }
        else walk(c);
      }
    };
    walk(xml.documentElement);
    if(blocks.length) out.push('## 第 '+(i+1)+' 页\n\n'+blocks.join('\n\n'));
  }
  if(!out.length) throw new Error('pptx 未提取到文字（可能是图片型幻灯片）');
  return out.join('\n\n---\n\n');
}
async function pptToMarkdown(blob){
  const streams=await cfbStreams(blob);
  const st=streams['PowerPoint Document'];
  if(!st||!st.length) throw new Error('.ppt 内缺少 PowerPoint Document 流');
  const dv=new DataView(st.buffer,st.byteOffset,st.byteLength);
  const parts=[];
  const walk=(start,end)=>{
    let p=start,guard=0;
    while(p+8<=end&&guard++<200000){
      const ver=dv.getUint16(p,true),type=dv.getUint16(p+2,true),len=dv.getUint32(p+4,true);
      const body=p+8,next=body+len;
      if(next>end||next<p) break;
      if((ver&0x000F)===0x000F){ walk(body,next); }
      else if(type===0x0FA0){
        const t=new TextDecoder('utf-16le').decode(st.subarray(body,next)).replace(/\u0000/g,'');
        if(t.trim()) parts.push(t);
      }else if(type===0x0FA8){
        const t=new TextDecoder('windows-1252').decode(st.subarray(body,next)).replace(/\u0000/g,'');
        if(t.trim()) parts.push(t);
      }
      p=next;
    }
  };
  walk(0,st.length);
  const text=parts.join('\n\n')
    .replace(/\r/g,'\n').replace(/\u000B/g,'\n')
    .replace(/[\u0000-\u0008\u000E-\u001F]/g,'')
    .split('\n')
    .map(l=>l.trim())
    .filter(l=>l
      && !/^KSO_/.test(l)
      && !/^___PPT|^__WPP/.test(l)
      && !/^#wm#/.test(l)
      && !/^_?\d+\*\*$/.test(l)
      && !/^[*•·]+$/.test(l)
      && !/^单击此处编辑母版/.test(l)
      && !/^第[二三四五]级$/.test(l))
    .join('\n')
    .replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  if(!text) throw new Error('.ppt 未提取到文字（可能是图片型或加密文档）');
  return '> 旧版 .ppt 为二进制格式，以下按文本片段抽取，版式可能丢失\n\n'+text;
}
function xlsColIndex(ref){
  const m=/^([A-Z]+)/.exec(String(ref||''));
  if(!m) return -1;
  let n=0;
  for(const ch of m[1]) n=n*26+(ch.charCodeAt(0)-64);
  return n-1;
}
async function xlsxToMarkdown(blob){
  const z=await zipIndex(blob);
  const read=async name=>{
    const e=z.entries.find(x=>x.name===name);
    return e?await (await unzipEntry(z,e)).text():'';
  };
  const shared=[];
  const ssXml=await read('xl/sharedStrings.xml');
  if(ssXml){
    const d=new DOMParser().parseFromString(ssXml,'application/xml');
    for(const si of d.getElementsByTagNameNS('*','si')){
      shared.push([...si.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join(''));
    }
  }
  const relMap={};
  const relXml=await read('xl/_rels/workbook.xml.rels');
  if(relXml){
    const d=new DOMParser().parseFromString(relXml,'application/xml');
    for(const r of d.getElementsByTagNameNS('*','Relationship')){
      relMap[r.getAttribute('Id')]=r.getAttribute('Target')||'';
    }
  }
  const sheets=[];
  const wbXml=await read('xl/workbook.xml');
  if(wbXml){
    const d=new DOMParser().parseFromString(wbXml,'application/xml');
    for(const s of d.getElementsByTagNameNS('*','sheet')){
      const rid=s.getAttribute('r:id')||s.getAttribute('id')||'';
      let target=relMap[rid]||'';
      if(!target) target='worksheets/sheet'+(s.getAttribute('sheetId')||(sheets.length+1))+'.xml';
      target=target.replace(/^\/?xl\//,'').replace(/^\.\//,'').replace(/^\//,'');
      sheets.push({name:s.getAttribute('name')||('工作表'+(sheets.length+1)),path:'xl/'+target});
    }
  }
  if(!sheets.length) sheets.push({name:'工作表1',path:'xl/worksheets/sheet1.xml'});
  const out=[];
  for(const sh of sheets){
    const xml=await read(sh.path);
    if(!xml) continue;
    const d=new DOMParser().parseFromString(xml,'application/xml');
    const rows=[];
    for(const row of d.getElementsByTagNameNS('*','row')){
      if(rows.length>=500) break;
      const r=[];
      for(const c of row.getElementsByTagNameNS('*','c')){
        const ci=xlsColIndex(c.getAttribute('r')||'');
        if(ci<0||ci>29) continue;
        const t=c.getAttribute('t')||'';
        let v='';
        if(t==='s'){
          const vEl=c.getElementsByTagNameNS('*','v')[0];
          const idx=vEl?Number(vEl.textContent):-1;
          v=shared[idx]||'';
        }else if(t==='inlineStr'){
          v=[...c.getElementsByTagNameNS('*','t')].map(x=>x.textContent).join('');
        }else{
          const vEl=c.getElementsByTagNameNS('*','v')[0];
          v=vEl?vEl.textContent:'';
        }
        r[ci]=v;
      }
      if(r.some(x=>String(x||'').trim())) rows.push(r);
    }
    if(!rows.length) continue;
    out.push('## '+sh.name+'\n\n'+mdTable(rows)+(rows.length>=500?'\n\n> 行数较多，仅导出前 500 行':''));
  }
  if(!out.length) throw new Error('xlsx 未提取到表格内容');
  return out.join('\n\n');
}
async function xlsToMarkdown(blob){
  const streams=await cfbStreams(blob);
  const wb=streams['Workbook']||streams['Book'];
  if(!wb||!wb.length) throw new Error('.xls 内缺少 Workbook 流');
  const dv=new DataView(wb.buffer,wb.byteOffset,wb.byteLength);
  const u8=p=>wb[p];
  const u16=p=>dv.getUint16(p,true);
  const u32=p=>dv.getUint32(p,true);
  const f64=p=>dv.getFloat64(p,true);
  const ssChunks=[],sheetNames=[],cellSheets=[];
  let cur=-1,p=0;
  const put=(r,c,v)=>{
    if(cur<0||r>9999||c>59) return;
    if(!cellSheets[cur]) cellSheets[cur]={};
    const rows=cellSheets[cur];
    (rows[r]=rows[r]||{})[c]=v;
  };
  const rkVal=rk=>{
    let num;
    if(rk&0x02) num=(rk|0)>>2;
    else{
      const ab=new ArrayBuffer(8),d2=new DataView(ab);
      d2.setUint32(0,0,true);
      d2.setUint32(4,rk&0xFFFFFFFC,true);
      num=d2.getFloat64(0,true);
    }
    return (rk&0x01)?num/100:num;
  };
  while(p+4<=wb.length){
    const type=u16(p),len=u16(p+2),body=p+4,next=body+len;
    if(next>wb.length||next<=p) break;
    if(type===0x00FC){ ssChunks.length=0; ssChunks.push(wb.subarray(body,next)); }
    else if(type===0x003C&&ssChunks.length) ssChunks.push(wb.subarray(body,next));
    else if(type===0x0085){
      try{
        let q=body+6;                 // lbPlyPos(4) + grbit(2) 之后才是名称长度
        const cch=u8(q); q+=1;
        const flags=u8(q); q+=1;
        sheetNames.push(flags&0x01?new TextDecoder('utf-16le').decode(wb.subarray(q,q+cch*2)):new TextDecoder('windows-1252').decode(wb.subarray(q,q+cch)));
      }catch(e){}
    }else if(type===0x0809){
      if(len>=4&&u16(body+2)===0x0010) cur++;
    }else if(cur>=0){
      if(type===0x00FD&&len>=10) put(u16(body),u16(body+2),'#'+u32(body+6));
      else if(type===0x0203&&len>=14) put(u16(body),u16(body+2),f64(body+6));
      else if(type===0x027E&&len>=10) put(u16(body),u16(body+2),rkVal(u32(body+6)));
      else if(type===0x00BD&&len>=12){
        const r=u16(body),n=(len-6)/6;
        for(let i=0;i<n;i++) put(r,u16(body+2)+i,rkVal(u32(body+4+i*6+2)));
      }
      else if(type===0x0205&&len>=8) put(u16(body),u16(body+2),'');
      else if(type===0x0006&&len>=20){
        const b=body+6;
        if(!(u8(b+6)===0xFF&&u8(b+7)===0xFF)) put(u16(body),u16(body+2),f64(b));
      }
    }
    p=next;
  }
  const sst=[];
  if(ssChunks.length){
    let buf;
    if(ssChunks.length===1) buf=ssChunks[0];
    else{
      const total=ssChunks.reduce((s,c)=>s+c.length,0);
      buf=new Uint8Array(total);
      let o=0;
      for(const c of ssChunks){ buf.set(c,o); o+=c.length; }
    }
    const bdv=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
    let q=8;
    for(let i=0;i<20000&&q+3<=buf.length;i++){
      const cch=bdv.getUint16(q,true); q+=2;
      if(!cch||cch>4096) break;
      const flags=buf[q]; q+=1;
      const high=flags&0x01,ext=flags&0x04,rich=flags&0x08;
      let cRun=0,cbExt=0;
      if(rich){ if(q+2>buf.length) break; cRun=bdv.getUint16(q,true); q+=2; }
      if(ext){ if(q+4>buf.length) break; cbExt=bdv.getUint32(q,true); q+=4; }
      let s='';
      if(high){
        if(q+cch*2>buf.length) break;
        s=new TextDecoder('utf-16le').decode(buf.subarray(q,q+cch*2)); q+=cch*2;
      }else{
        if(q+cch>buf.length) break;
        s=new TextDecoder('windows-1252').decode(buf.subarray(q,q+cch)); q+=cch;
      }
      q+=cRun*4+cbExt;
      sst.push(s);
    }
  }
  const names=sheetNames.filter(Boolean);
  const head='> 旧版 .xls 为二进制格式，按单元格抽取；合并单元格 / 图表可能丢失';
  const out=[];
  cellSheets.forEach((rows,si)=>{
    if(!rows) return;
    const rowIdx=Object.keys(rows).map(Number).sort((a,b)=>a-b);
    if(!rowIdx.length) return;
    const table=[];
    for(const r of rowIdx.slice(0,500)){
      const cols=rows[r];
      const max=Math.max(...Object.keys(cols).map(Number));
      if(max>29) continue;
      const arr=[];
      let any=false;
      for(let c=0;c<=max;c++){
        let v=cols[c];
        if(typeof v==='string'&&v[0]==='#') v=sst[Number(v.slice(1))]||'';
        arr[c]=v==null?'':String(v);
        if(arr[c]) any=true;
      }
      if(any) table.push(arr);
    }
    if(!table.length) return;
    out.push('## '+(names[si]||('工作表'+(si+1)))+'\n\n'+mdTable(table)+(rowIdx.length>500?'\n\n> 行数较多，仅导出前 500 行':''));
  });
  if(out.length) return head+'\n\n'+out.join('\n\n');
  if(sst.length){
    return head+'\n\n'+(names.length?('## 工作表：'+names.join('、')+'\n\n'):'')
      +sst.filter(s=>String(s||'').trim()).map(s=>'- '+s.trim()).join('\n');
  }
  throw new Error('.xls 未提取到内容');
}

function cleanupFailedConvertResults(n){
  const outs=new Set(state.links.filter(l=>l.from===n.id).map(l=>l.to));
  const victims=state.nodes.filter(x=>outs.has(x.id)&&/（失败）\s*$/.test(String(x.name||'')));
  if(!victims.length) return 0;
  const ids=new Set(victims.map(v=>v.id));
  state.nodes=state.nodes.filter(x=>!ids.has(x.id));
  state.links=state.links.filter(l=>!ids.has(l.from)&&!ids.has(l.to));
  if(detailNodeId&&ids.has(detailNodeId)) closeDetail();
  return victims.length;
}
// 本地转换主流程
async function runLocalConvert(n){
  if(n.converting)return;
  const mode=n.convertMode||'';
  // Word / Xmind / 笔记走纯本地解析，不需要 OCR 服务
  const parseMode=['Word 转 md','Xmind 转 md','笔记转 md','PPT 转 md','Excel 转 md'].includes(mode);
  // 云端纯浏览器版没有本地 OCR 服务：只保留纯前端解析的格式
  if(CLOUD_MODE&&!parseMode){
    toast('云端版不含本地 OCR：PDF / 图片请在本地便携版转换；Word / PPT / Excel / Xmind / 笔记可直接转');
    return;
  }
  const cfg=localCfg();
  const useLayout=n.convertLayout!==false;
  const useLatex=!!n.convertLatex;
  let kind=ocrKind();
  // 便携包只内置 Umi-OCR：没装 Xiaomi 时自动退回 Umi，避免“未就绪”卡住
  if(!parseMode&&kind==='xiaomi'){
    let xs=_xiaomiState;
    if(!xs) xs=await probeXiaomi();
    if(xs&&xs.installed===false){
      kind='umi';
      toast('未安装 Xiaomi-OCR，已自动改用 Umi-OCR');
    }
  }
  const kindLabel=parseMode?'本地解析':(kind==='xiaomi'?'Xiaomi-OCR':'Umi-OCR');
  // 只有真的要 OCR 时才检查 Xiaomi 就绪（Word/Xmind/笔记不占用模型）
  if(kind==='xiaomi'&&!parseMode){
    let xs=_xiaomiState;
    if(!xs||!xs.ready) xs=await probeXiaomi();
    if(!xs||!xs.ready){
      toast('Xiaomi-OCR 未就绪：请先在「本地配置」点「启动 Xiaomi-OCR」，或切换到 Umi-OCR');
      return;
    }
    if(xiaomiBusy){
      toast('已有 Xiaomi 识别任务在进行，请等它完成（大 PDF 会比较慢）');
      return;
    }
    xiaomiBusy=true;
  }
  cleanupFailedConvertResults(n);
  inheritFilesFromSources(n);   // 旧节点没收集文件时，从上游补
  n.converting=true; startConvertProgress(n);
  toast('本地转换中：'+mode+'（'+kindLabel+'）…');
  try{
    // Umi-OCR 首次使用先探测本机引擎，保证参数键匹配
    if(kind==='umi'&&!parseMode&&!_umiProbe) await probeUmiOcr(cfg.url);
    const input=await nodeInputFor(n,{skipSelfOutput:true});
    const extOf=name=>String(name||'').toLowerCase().split('.').pop();
    const modeMatchFile=(name,type,mime)=>{
      const ext=extOf(name);
      if(mode==='图片转 md') return /^image\//.test(mime||'')||type==='image'||['png','jpg','jpeg','gif','webp','bmp','tif','tiff','heic','svg'].includes(ext);
      if(mode==='PDF 转 md') return ext==='pdf'||/pdf/.test(mime||'');
      if(mode==='Word 转 md') return ['docx','doc','rtf','odt','wps'].includes(ext);
      if(mode==='Xmind 转 md') return ['xmind','mind'].includes(ext);
      if(mode==='笔记转 md') return ['md','markdown','txt','csv','json','xml','html','htm','log'].includes(ext);
      if(mode==='PPT 转 md') return ['ppt','pptx','pps','ppsx','pot','potx'].includes(ext);
      if(mode==='Excel 转 md') return ['xls','xlsx','xlsm','csv'].includes(ext);
      return true;
    };
    let medias;
    if(parseMode){
      // 解析类不转 base64，直接用已加载的 blob
      medias=(input.files||[])
        .filter(f=>modeMatchFile(f.name,f.type,(f.blob&&f.blob.type)||''))
        .map(f=>({assetId:f.assetId,name:f.name,type:f.type,blob:f.blob||null,mime:(f.blob&&f.blob.type)||'',dataURL:''}));
      // 文本类资料在 collectNodeInput 里已被读成文本（不进 files），这里补回来
      if(mode==='笔记转 md'){
        const noteExts=['md','markdown','txt','csv','json','xml','html','htm','log'];
        const textItems=(input.texts||[])
          .filter(t=>noteExts.includes(extOf(t.source)))
          .map(t=>({assetId:'',name:t.source||'笔记.md',type:'note',blob:null,mime:'text/plain',dataURL:'',text:t.content}));
        if(textItems.length) medias=[...textItems,...medias];
      }
    }else{
      medias=(await collectAIMedia(n,input)).filter(m=>modeMatchFile(m.name,m.type,m.mime));
    }
    if(!medias.length) throw new Error('没有可转换的「'+mode+'」素材（请先上传对应文件）');
    const results=[],failures=[];
    for(let i=0;i<medias.length;i++){
      const m=medias[i];
      let pagesInfo=null;
      try{
        let text='';
        const isImage=/^image\//.test(m.mime)||/^data:image\//.test(m.dataURL||'');
        const isPdf=/pdf/.test(m.mime)||/\.pdf$/i.test(m.name);
        const ext=extOf(m.name);
        if(parseMode){
          if(m.text!==undefined){
            text=await noteToMarkdown(new Blob([String(m.text||'')],{type:'text/plain'}),m.name);
          }else{
            let blob=m.blob||null;
            if(!blob&&m.assetId){ try{ blob=await idbDB.getFile(m.assetId); }catch(e){} }
            if(!blob) throw new Error('原始文件不可用，请重新上传');
            toast('解析中 '+m.name+' …');
            if(mode==='Word 转 md'){
              if(ext==='docx') text=await docxToMarkdown(blob);
              else if(ext==='doc') text=await docToMarkdown(blob);
              else if(ext==='rtf') text=rtfToText(await blob.text());
              else if(ext==='odt'){
                const odt=await unzipReadBlob(blob,'content.xml');
                if(!odt) throw new Error('odt 内未找到 content.xml');
                const doc=new DOMParser().parseFromString(await odt.text(),'application/xml');
                const ps=[...doc.getElementsByTagNameNS('*','p')].map(p=>p.textContent.trim()).filter(Boolean);
                text=ps.join('\n\n');
              }else{
                throw new Error('不支持的 Word 格式（.'+ext+'）：请另存为 .docx 后重试');
              }
            }else if(mode==='PPT 转 md'){
              if(['pptx','ppsx','potx'].includes(ext)) text=await pptxToMarkdown(blob);
              else if(['ppt','pps','pot'].includes(ext)) text=await pptToMarkdown(blob);
              else throw new Error('不支持的 PPT 格式（.'+ext+'）');
            }else if(mode==='Excel 转 md'){
              if(['xlsx','xlsm'].includes(ext)) text=await xlsxToMarkdown(blob);
              else if(ext==='xls') text=await xlsToMarkdown(blob);
              else if(ext==='csv') text=await noteToMarkdown(blob,m.name);
              else throw new Error('不支持的 Excel 格式（.'+ext+'）');
            }else if(mode==='Xmind 转 md'){
              text=await xmindToMarkdown(blob);
            }else{
              text=await noteToMarkdown(blob,m.name);
            }
          }
        }else if(kind==='xiaomi'){
          if(isImage){
            toast('Xiaomi-OCR 识别中 '+m.name+' …（单图约 20~40 秒）');
            text=await xiaomiOcrImage(m.dataURL);
          }else if(isPdf){
            let blob=null; try{ blob=await idbDB.getFile(m.assetId); }catch(e){}
            if(!blob) throw new Error('PDF 原始文件不可用');
            toast('Xiaomi-OCR 识别中 '+m.name+' …（逐页处理，大文件较慢）');
            const onPg=r=>{
              const done=(r.processed!=null?r.processed:r.processed_count);
              const total=(r.total!=null?r.total:r.pages_count);
              if(done!=null&&total){
                const pct=0.05+0.85*Math.min(1,done/Math.max(1,total));
                setConvertProgress(n,pct);
                toast('Xiaomi-OCR 识别中 '+m.name+' … '+done+'/'+total+' 页'+(r.page_elapsed?('（本页 '+r.page_elapsed+' 秒）'):''));
              }
            };
            text=await xiaomiOcrPdf(blob,onPg);
          }else{
            throw new Error('本地模型不支持该文件类型');
          }
        }else if(isImage){
          if(useLayout){
            const items=await umiOcrImageDict(cfg.url,m.dataURL);
            text=layoutToMarkdown(items);
          }else{
            text=await umiOcrImage(cfg.url,m.dataURL,cfg.lang);
          }
        }else if(isPdf){
          let blob=null; try{ blob=await idbDB.getFile(m.assetId); }catch(e){}
          if(!blob) throw new Error('PDF 原始文件不可用');
          toast('识别中 '+m.name+' …（大文件可能需几分钟）');
          const onPg=r=>{
            if(r.processed_count!=null&&r.pages_count!=null){
              toast('识别中 '+m.name+' … '+r.processed_count+'/'+r.pages_count+' 页');
            }
          };
          if(useLayout){
            const pages=await umiOcrPdfLayout(cfg.url,blob,onPg);
            pagesInfo=Array.isArray(pages)?pages.map((p,idx)=>({page:(p&&p.page)||idx+1,content:String((p&&p.text)||(p&&p.content)||'')})):null;
            text=assembleMarkdownPages(pages);
          }else{
            text=await umiOcrPdf(cfg.url,blob,onPg);
          }
        }else{
          throw new Error('本地模型不支持该文件类型');
        }
        if(!parseMode&&kind!=='xiaomi'&&useLatex&&text){
          const lr=await latexifyMarkdown(text);
          text=lr.md;
          if(lr.changed) toast('公式已转 LaTeX：'+lr.changed+' 处');
          else if(lr.error) toast('公式转 LaTeX 未完成：'+lr.error);
        }
        // 结果文件名 = 源文件名（去扩展）+ .md
        const baseName=String(m.name||'未命名').replace(/\.[^.]+$/,'');
        const mdName=baseName+'.md';
        const content=parseAIResult(text||'（未识别到文字）');
        // 把 md 文本登记为可下载素材
        const blob=new Blob([text||''],{type:'text/markdown'});
        const assetId=ensureAsset({name:mdName,size:fileSizeText(blob),type:'note',blob});
        const r=createResultNode(n,content,parseMode?('本地解析 · '+mode):('本地 '+localOcrLabel()+' · '+mode),{
          name:mdName,type:'note',mdResult:true,mdText:text||'',
          pages:pagesInfo,engine:parseMode?'local':kind,sourceFileIds:m.assetId?[m.assetId]:[],
          convertOptions:{layout:parseMode?false:useLayout,latex:parseMode?false:useLatex},
          files:[{assetId,name:mdName,size:fileSizeText(blob),type:'note'}]
        });
        results.push(r);
      }catch(e){
        // 单个文件失败：不建“失败结果节点”，汇总到转换节点显示
        failures.push({name:m.name||'未命名',msg:String(e&&e.message||e)});
      }
    }
    // 转换节点自身也写一份标准输出（正文以结果节点为准，这里存索引，避免大文本重复占空间）
    const mdResults=results.filter(r=>r.output&&r.output.type==='markdown');
    if(!mdResults.length){
      n.output=null;
      n.convertError=failures.map(f=>f.name+'：'+f.msg).join('；').slice(0,500)||'转换失败';
      finishConvertProgress(n,true);
      toast('转换失败：'+(failures[0]?failures[0].msg:'未知原因'));
      return results;
    }
    const joinedMd=mdResults.map(r=>String(r.output.mdText||'')).join('\n\n---\n\n');
    n.output={
      type:'markdown',
      mdText:joinedMd.length<=200000?joinedMd:'',
      truncated:joinedMd.length>200000,
      resultIds:mdResults.map(r=>r.id),
      pages:mdResults.length===1?(mdResults[0].output.pages||null):null,
      sourceFileIds:mdResults.flatMap(r=>(r.output.sourceFileIds||[])),
      engine:parseMode?'local':kind,
      options:{layout:parseMode?false:useLayout,latex:parseMode?false:useLatex},
      finishAt:Date.now()
    };
    if(failures.length) n.convertError=failures.map(f=>f.name+'：'+f.msg).join('；').slice(0,500);
    if(detailNodeId===n.id&&results.length) openDetail(results[results.length-1].id);
    const ok=results.length;
    const hadFail=!!failures.length;
    finishConvertProgress(n,hadFail);        // 任一文件失败 → 红色
    toast('本地转换完成（'+kindLabel+'）· 成功 '+ok+'/'+medias.length+' 个'
      +(hadFail?('，失败 '+failures.length+' 个：'+failures[0].msg):'（已按文件名生成 .md）'));
    return results;
  }catch(e){
    n.convertError=String(e&&e.message||e);
    finishConvertProgress(n,true);
    toast('本地转换失败：'+(e&&e.message||e));
  }finally{
    if(kind==='xiaomi'&&!parseMode) xiaomiBusy=false;
  }
}

// 用 AI 执行转换：复用素材收集 + callAI，结果写成新节点
async function runAIConvert(n){
  if(n.converting)return;
  cleanupFailedConvertResults(n);
  inheritFilesFromSources(n);
  n.converting=true; startConvertProgress(n);
  toast('AI 转换中：读取素材并发送…');
  try{
    const input=await nodeInputFor(n,{skipSelfOutput:true});
    if(input.meta.empty) throw new Error('没有可转换的上游资料：请先连接资料节点或上传文件');
    const media=await collectAIMedia(n,input);
    const mode=n.convertMode||'格式转换';
    const extra=n.convertNote?('\n\n补充要求：'+n.convertNote):'';
    const textContext=input.texts.map(t=>`【${t.source}】\n${t.content}`).join('\n\n');
    const prompt=`请把提供的资料转换为「${mode}」格式。${extra}\n请直接输出转换后的完整内容，不要解释。`
      +(textContext?`\n\n已知资料文本：\n${textContext}`:'');
    const res=await callAI(prompt,media,'转换：'+mode);
    if(!res.ok){
      n.convertError=res.error==='NO_CONFIG'?'未配置 AI 接口（请打开「AI 设置」填写）':('AI 调用失败：'+(res.error||'未知错误'));
      finishConvertProgress(n,true);
      toast(res.error==='NO_CONFIG'?'未配置 AI 接口，无法转换（请在设置里填 API）':'AI 转换失败：'+res.error);
      return;
    }
    const content=parseAIResult(res.text);
    const r=createResultNode(n,content,'AI 转换 · '+mode+' · '+media.length+' 份素材',{
      mdResult:true,mdText:res.text||'',engine:'ai',
      sourceFileIds:input.files.map(f=>f.assetId).filter(Boolean),
      convertOptions:{layout:false,latex:false}
    });
    // 转换节点记录一份标准输出索引（正文在结果节点）
    n.output={type:'markdown',mdText:String(res.text||'').slice(0,200000),truncated:String(res.text||'').length>200000,
      resultIds:[r.id],pages:null,sourceFileIds:input.files.map(f=>f.assetId).filter(Boolean),
      engine:'ai',options:{layout:false,latex:false},finishAt:Date.now()};
    if(detailNodeId===n.id) openDetail(r.id);
    finishConvertProgress(n,false);
    toast('已生成转换结果节点 · '+mode);
    return r;
  }catch(e){
    n.convertError=String(e&&e.message||e);
    finishConvertProgress(n,true);
    toast('AI 转换失败：'+(e&&e.message||e));
  }
}
function saveConvertPanel(){
  const n=convertNodeId?getNode(convertNodeId):null; if(!n)return;
  const on=$('#cp-opts .cp-opt.on');
  n.convertMode=on?on.dataset.mode:'';
  n.convertNote=$('#cp-note').value.trim();
  n.convertUseAI=cpUseAI.classList.contains('on');   // 默认关闭
  n.convertLayout=$('#cp-layout').checked;
  n.convertLatex=$('#cp-latex').checked;
  commit(); closeConvertPanel(); renderNodes();
  toast(n.convertMode?'已保存「'+n.convertMode+'」设置 · 点节点上的「启动转换」开始':'已保存转换设置 · 请先在面板选择转换目标');
}
$('.cp-close').addEventListener('click',closeConvertPanel);
$('#cp-save').addEventListener('click',saveConvertPanel);

// 详情面板顶部：结果节点只读内容（AI 生成 / 本地转换）
function renderDetailResult(n){
  const box=$('#nd-result'); if(!box)return;
  const out=getNodeOutput(n);
  const isQuiz=!!(out&&out.type==='quiz');
  const quizView=isQuiz?quizSummaryPoints(out):null;
  const md=out&&out.type==='markdown'?String(out.mdText||'').trim():'';
  const summary=isQuiz?quizView.summary:(out&&out.type==='analysis'?String(out.summary||'').trim():'');
  const list=isQuiz?quizView.list:(out?outputPointsText(out):[]);
  const isResult=!!out;
  const hasQuiz=!!(isQuiz&&(out.quiz.htmlPath||out.quiz.jsonPath||out.quiz.bank));
  detailPanel.classList.toggle('has-result',isResult&&!!(summary||list.length||md||hasQuiz));
  if(!isResult||(!summary&&!list.length&&!md&&!hasQuiz)){ box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  $('#nd-result-meta').textContent=isQuiz?('题库 · '+(out.quiz.count||0)+' 题'):outputMetaLabel(out);
  const showMd=!!md;
  const sumEl=$('#nd-result-summary');
  sumEl.textContent=showMd?'':summary;
  sumEl.classList.toggle('hidden',showMd||!summary);
  const ul=$('#nd-result-list'); ul.innerHTML='';
  if(!showMd){
    list.forEach(x=>{ const li=document.createElement('li'); li.textContent=String(x); ul.appendChild(li); });
  }
  ul.classList.toggle('hidden',!ul.children.length);
  const filesBox=$('#nd-result-files');
  if(filesBox){
    filesBox.innerHTML='';
    filesBox.classList.toggle('hidden',!hasQuiz);
    if(hasQuiz){
      if(out.quiz.htmlPath){
        const b=document.createElement('button'); b.className='ndr-file-btn'; b.textContent='打开题库网页';
        b.addEventListener('click',()=>openQuizFile(n,'html'));
        filesBox.appendChild(b);
      }
      if(out.quiz.jsonPath||out.quiz.bank){
        const b=document.createElement('button'); b.className='ndr-file-btn'; b.textContent='导出 JSON';
        b.addEventListener('click',()=>openQuizFile(n,'json'));
        filesBox.appendChild(b);
      }
    }
  }
  const pre=$('#nd-result-md');
  pre.textContent=showMd?md:'';
  pre.classList.toggle('hidden',!showMd);
}
function openDetail(id){
  const n=getNode(id); if(!n)return;
  detailNodeId=id;
  // 顶部缩略图行 = 该节点的 files（可多文件共用此节点）
  ndRefs.innerHTML='';
  normalizeNode(n);
  n.files.forEach((f,i)=>{
    const d=document.createElement('div'); d.className='nd-ref'; d.draggable=true;
    const cv=fileCover(f);
    if(cv) d.innerHTML=`<img src="${cv}" alt=""><span class="n">${i+1}</span>`;
    else d.innerHTML=`<span>${NODE_TYPES[f.type||n.type]?.icon||'▧'}</span><span class="n">${i+1}</span>`;
    d.title='实际引用 · 拖到提示词框可 @ 引用：'+f.name;
    d.addEventListener('dragstart',e=>{
      // 实际引用：文字保留文件名，同时携带真实素材 id（发给 AI 时可据此取真实图片）
      e.dataTransfer.setData('text/plain','@'+f.name+' ');
      if(f.assetId) e.dataTransfer.setData('application/x-asset',f.assetId);
      e.dataTransfer.setData('application/x-ref-kind','real');
      e.dataTransfer.effectAllowed='copy';
      d.classList.add('dragging');
    });
    d.addEventListener('dragend',()=>d.classList.remove('dragging'));
    ndRefs.appendChild(d);
  });
  const add=document.createElement('button'); add.className='nd-add-ref'; add.textContent='＋'; add.title='添加文件到当前节点（可多选）';
  add.addEventListener('click',e=>{ e.stopPropagation(); uploadToNode(id,true); });
  ndRefs.appendChild(add);
  // 引用来源（连入该节点的其它节点），带小链接角标，排在文件之后
  const sources=state.links.filter(l=>l.to===id).map(l=>getNode(l.from)).filter(Boolean);
  if(sources.length){
    const sep=document.createElement('span'); sep.className='nd-refs-sep'; sep.textContent='引用'; ndRefs.appendChild(sep);
    sources.forEach((s,i)=>{
      const d=document.createElement('div'); d.className='nd-ref ref-src'; d.draggable=true;
      if(s.cover) d.innerHTML=`<img src="${s.cover}" alt=""><span class="n">${i+1}</span>`;
      else d.innerHTML=`<span>${NODE_TYPES[s.type]?.icon||'▧'}</span><span class="n">${i+1}</span>`;
      const desc=refDesc(s.type,i);
      d.title='描述性引用 · 拖到提示词框会写 @'+desc+'（不含真实图片）';
      d.addEventListener('dragstart',e=>{
        // 描述性引用：只写描述文字，不携带真实素材（发送 AI 时不会当成真实图片）
        e.dataTransfer.setData('text/plain','@'+desc+' ');
        e.dataTransfer.setData('application/x-ref-kind','desc');
        e.dataTransfer.effectAllowed='copy';
        d.classList.add('dragging');
      });
      d.addEventListener('dragend',()=>d.classList.remove('dragging'));
      ndRefs.appendChild(d);
    });
  }
  ndPrompt.value=n.prompt||'';
  renderDetailResult(n);
  const qa=$('#nd-quiz-actions');
  if(qa) qa.classList.toggle('hidden',!isQuizNode(n));
  // 提示词来源标识：默认 / 已自定义
  const tag=$('#nd-prompt-tag');
  if(tag){
    const isGen=NODE_TYPES[n.type]&&(NODE_TYPES[n.type].group==='gen'||(NODE_TYPES[n.type].group==='tea'&&n.type!=='teacher'));
    const edited=promptIsEdited(n);
    tag.textContent=isGen?(edited?'已自定义':'默认提示词'):'';
    tag.className='nd-ptag'+(edited?' edited':'')+(isGen?'':' hidden');
  }
  const outForPrompt=getNodeOutput(n);
  ndPrompt.placeholder=(outForPrompt&&outForPrompt.summary) ? ('节点内容：'+outForPrompt.summary+'\n\n在此描述你希望怎么处理这个节点…') : '例如：重点讲解第三章的复合函数求导，配合例题…';
  const t=NODE_TYPES[n.type], isGen=t.group==='gen'||(t.group==='tea'&&n.type!=='teacher');
  $('#nd-gen').style.display=isGen?'inline-flex':'none';
  detailPanel.classList.remove('collapsed');
  detailPanel.classList.remove('hidden');
  detailSide=null;          // 换节点时重新选择最优方向
  applyDetailSize();
}
// 浮动输入框：贴到节点旁边，优先右/左，其次下/上；尽量不越界
// 浮动输入框定位：方向锁定（避免每帧重新选方向导致跳来跳去=视觉闪现）
// 用世界坐标直接算屏幕位置，不读 DOM（getBoundingClientRect 会强制同步 layout）
let detailSide=null;   // 锁定的方向：'r' | 'l' | 'b' | 't'（打开期间不变）
function positionDetailNear(n,keepSide){
  if(!n){ closeDetail(); return; }
  const pw=detailPanel.offsetWidth||380, ph=detailPanel.offsetHeight||210, gap=10;
  // 世界坐标 → 屏幕坐标（相对 stage）
  const z=state.vp.zoom;
  const rx=n.x*z+state.vp.x, ry=n.y*z+state.vp.y;
  const rw=n.w*z, rh=n.h*z;
  const cands={
    r:{x:rx+rw+gap,  y:ry-6},                                  // 右侧（首选）
    l:{x:rx-pw-gap, y:ry-6},                                  // 左侧
    b:{x:rx+rw/2-pw/2, y:ry+rh+gap},                          // 下方
    t:{x:rx+rw/2-pw/2, y:ry-ph-gap}                           // 上方
  };
  const order=['r','l','b','t'];
  const fits=c=>c.x>=6&&c.x+pw<=stage.clientWidth-6&&c.y>=6&&c.y+ph<=stage.clientHeight-6;
  // 方向锁定：打开浮窗时选一次，之后拖动全程保持同一侧。
  // 放不下时贴边滑行（clamp），绝不横跳到另一侧——横跳就是用户看到的"闪现"。
  let side=detailSide;
  if(!side){
    side=order.find(s=>fits(cands[s]))||'r';
    detailSide=side;
  }else if(!keepSide&&!fits(cands[side])){
    // 仅在非拖动场景（如改尺寸）允许换方向
    const alt=order.find(s=>s!==side&&fits(cands[s]));
    if(alt){ side=alt; detailSide=side; }
  }
  const c=cands[side];
  const nx=clamp(c.x,6,Math.max(6,stage.clientWidth-pw-6));
  const ny=clamp(c.y,6,Math.max(6,stage.clientHeight-ph-6));
  // 只在真的变了才写样式，避免每帧触发浮窗重排
  if(detailPanel._lx!==nx){ detailPanel.style.left=nx+'px'; detailPanel._lx=nx; }
  if(detailPanel._ly!==ny){ detailPanel.style.top=ny+'px'; detailPanel._ly=ny; }
}
function closeDetail(){
  detailPanel.classList.add('hidden');
  $('#nd-settings').classList.add('hidden');
  detailNodeId=null;
}
/* ============ 浮窗尺寸 / 设置菜单 ============ */
const SIZES={ s:{w:340,h:200}, m:{w:460,h:280}, l:{w:600,h:380} };
let detailSize='m', detailFollow=true, freeW=460, freeH=280;
function applyDetailSize(){
  detailPanel.classList.remove('free-size');
  if(detailSize==='free'){
    detailPanel.style.width=freeW+'px';
    detailPanel.style.height=freeH+'px';
    detailPanel.classList.add('free-size');
  }else{
    const s=SIZES[detailSize];
    detailPanel.style.width=s.w+'px';
    detailPanel.style.height=s.h+'px';
  }
  $$('.nds-sizes button').forEach(b=>b.classList.toggle('on',b.dataset.size===detailSize));
  if(detailNodeId){ const n=getNode(detailNodeId); if(n)positionDetailNear(n); }
}
$('.nd-set').addEventListener('click',e=>{
  e.stopPropagation();
  const m=$('#nd-settings');
  m.classList.toggle('hidden');
  $('.nd-set').classList.toggle('on',!m.classList.contains('hidden'));
});
$('#nd-settings').addEventListener('click',e=>{
  const sz=e.target.closest('.nds-sizes button');
  if(sz){ detailSize=sz.dataset.size; applyDetailSize(); e.stopPropagation(); return; }
  const act=e.target.closest('[data-act]')?.dataset.act;
  if(act==='follow'){ detailFollow=!detailFollow; e.target.closest('.nds-toggle').classList.toggle('on',detailFollow); e.stopPropagation(); return; }
  if(act==='duplicate'){
    // 确保当前详情节点在选中集合里
    if(detailNodeId&&!state.selected.has(detailNodeId)) state.selected=new Set([detailNodeId]);
    duplicateSelected();
    const nid=Array.from(state.selected)[0];
    if(nid) openDetail(nid);
    $('#nd-settings').classList.add('hidden');
  }
  if(act==='delete'){
    if(detailNodeId&&!state.selected.has(detailNodeId)) state.selected=new Set([detailNodeId]);
    deleteSelected(); closeDetail();
  }
  e.stopPropagation();
});
// 自由缩放：拖拽右下角手柄
$('#nd-resize').addEventListener('pointerdown',e=>{
  e.preventDefault(); e.stopPropagation();
  const r=detailPanel.getBoundingClientRect();
  const sx=e.clientX, sy=e.clientY, sw=r.width, sh=r.height;
  const move=ev=>{
    freeW=clamp(sw+ev.clientX-sx,260,Math.min(900,window.innerWidth-80));
    freeH=clamp(sh+ev.clientY-sy,150,Math.min(620,window.innerHeight-80));
    detailPanel.style.width=freeW+'px'; detailPanel.style.height=freeH+'px';
  };
  const up=()=>{ window.removeEventListener('pointermove',move); window.removeEventListener('pointerup',up); };
  window.addEventListener('pointermove',move); window.addEventListener('pointerup',up);
});
document.addEventListener('pointerdown',e=>{ if(!e.target.closest('#nd-settings')&&!e.target.closest('.nd-set')){ $('#nd-settings').classList.add('hidden'); $('.nd-set').classList.remove('on'); } },true);
ndPrompt.addEventListener('input',()=>{
  if(!detailNodeId)return; const n=getNode(detailNodeId); if(!n)return;
  n.prompt=ndPrompt.value;
  n.promptIsDefault=(n.prompt.trim()===defaultPrompt(n.type).trim());
  const tag=$('#nd-prompt-tag');
  if(tag){ const edited=promptIsEdited(n); tag.textContent=edited?'已自定义':'默认提示词'; tag.className='nd-ptag'+(edited?' edited':''); }
  markSaving();
});
// 拖文件格到提示词框 → 根据鼠标位置显示插入点，松开时精确插入
const ndCaret=$('#nd-caret'), ndMirror=$('#nd-mirror'), ndWrap=$('#nd-prompt-wrap');
let dropIndex=null;
// 用隐藏镜像把鼠标坐标换算成 textarea 的字符索引
function caretIndexAt(clientX,clientY){
  const cs=getComputedStyle(ndPrompt);
  const r=ndPrompt.getBoundingClientRect();
  // 镜像与 textarea 同宽、同字体、同内边距
  ndMirror.style.width=r.width+'px';
  ndMirror.style.font=cs.font;
  ndMirror.style.lineHeight=cs.lineHeight;
  ndMirror.style.letterSpacing=cs.letterSpacing;
  ndMirror.style.padding=cs.padding;
  ndMirror.style.border=cs.border;
  ndMirror.classList.remove('hidden');
  ndMirror.textContent=ndPrompt.value;
  // 镜像里放一个探针 span，二分找最接近鼠标位置的字符边界
  const probe=document.createElement('span'); probe.textContent='\u200b';
  ndMirror.appendChild(probe);
  const baseTop=ndMirror.getBoundingClientRect().top;
  const x=clientX-r.left, y=clientY-r.top;
  const len=ndPrompt.value.length;
  const probeAt=i=>{
    ndMirror.textContent=ndPrompt.value.slice(0,i);
    ndMirror.appendChild(probe);
    const pr=probe.getBoundingClientRect();
    return {x:pr.left-ndMirror.getBoundingClientRect().left, y:pr.top-baseTop};
  };
  // 先按行（y）找，再在行内按 x 找
  let lo=0,hi=len;
  while(lo<hi){ const mid=(lo+hi)>>1; if(probeAt(mid).y<=y) lo=mid+1; else hi=mid; }
  let idx=Math.max(0,lo-1);
  // 在该行内按 x 微调
  let l=idx,r2=len;
  while(l<r2){ const mid=(l+r2)>>1; const p=probeAt(mid); if(p.y<=probeAt(idx).y+1 && p.x<=x) l=mid+1; else r2=mid; }
  if(probeAt(l).y<=probeAt(idx).y+1) idx=l;
  ndMirror.classList.add('hidden');
  return Math.max(0,Math.min(len,idx));
}
// 显示插入点竖线
function showDropCaret(idx){
  const cs=getComputedStyle(ndPrompt);
  ndMirror.style.width=ndPrompt.getBoundingClientRect().width+'px';
  ndMirror.style.font=cs.font; ndMirror.style.lineHeight=cs.lineHeight;
  ndMirror.style.letterSpacing=cs.letterSpacing; ndMirror.style.padding=cs.padding;
  ndMirror.style.border=cs.border;
  ndMirror.classList.remove('hidden');
  ndMirror.textContent=ndPrompt.value.slice(0,idx);
  const probe=document.createElement('span'); probe.textContent='\u200b';
  ndMirror.appendChild(probe);
  const mr=ndMirror.getBoundingClientRect(), pr=probe.getBoundingClientRect();
  const wrapRect=ndWrap.getBoundingClientRect(), taRect=ndPrompt.getBoundingClientRect();
  ndCaret.style.left=(probe.offsetLeft)+'px';
  ndCaret.style.top=(probe.offsetTop + ndPrompt.scrollTop)+'px';
  ndMirror.classList.add('hidden'); ndCaret.classList.remove('hidden');
}
function hideDropCaret(){ ndCaret.classList.add('hidden'); dropIndex=null; }

ndPrompt.addEventListener('dragover',e=>{
  e.preventDefault(); e.dataTransfer.dropEffect='copy'; ndPrompt.classList.add('drop-target');
  dropIndex=caretIndexAt(e.clientX,e.clientY);
  showDropCaret(dropIndex);
});
ndPrompt.addEventListener('dragleave',e=>{
  if(e.relatedTarget&&ndPrompt.contains(e.relatedTarget))return;
  ndPrompt.classList.remove('drop-target'); hideDropCaret();
});
ndPrompt.addEventListener('drop',e=>{
  e.preventDefault(); ndPrompt.classList.remove('drop-target');
  const text=e.dataTransfer.getData('text/plain');
  const start=dropIndex??(ndPrompt.selectionStart??ndPrompt.value.length);
  hideDropCaret();
  if(!text)return;
  const before=ndPrompt.value.slice(0,start), after=ndPrompt.value.slice(start);
  const insert=(before && !/\s$/.test(before)?' ':'')+text;
  ndPrompt.value=before+insert+after;
  const pos=(before+insert).length;
  ndPrompt.focus(); ndPrompt.setSelectionRange(pos,pos);
  ndPrompt.dispatchEvent(new Event('input',{bubbles:true}));
  // 实际引用：记录真实素材 id（发送 AI 时可据此取真实图片）；描述性引用不记录
  const kind=e.dataTransfer.getData('application/x-ref-kind');
  const aid=e.dataTransfer.getData('application/x-asset');
  const n=detailNodeId?getNode(detailNodeId):null;
  if(kind==='real'&&aid&&n){
    n.promptAssets=n.promptAssets||[];
    if(!n.promptAssets.includes(aid)) n.promptAssets.push(aid);
    markSaving();
    toast('已 @ 引用真实素材（发送 AI 时附带原图）');
  }else{
    toast('已 @ 引用（描述）');
  }
});
$('.nd-close').addEventListener('click',closeDetail);
$('.nd-expand').addEventListener('click',()=>{
  // 快捷在 小/中/大 之间循环
  const order=['s','m','l'];
  detailSize=order[(order.indexOf(detailSize)+1)%order.length];
  applyDetailSize();
  $('.nd-expand').title='当前尺寸：'+({s:'小',m:'中',l:'大'}[detailSize])+'（点击切换）';
});
$('#nd-gen').addEventListener('click',async()=>{
  if(!detailNodeId)return;
  const n=getNode(detailNodeId); if(!n||n.generating)return;
  openDetail(n.id);                          // 刷新"生成中"状态
  await generateNode(n);                     // 生成完成后详情自动跟随结果节点
});
$('.nd-folder').addEventListener('click',()=>toast('资料库：拖文件到画布即可添加（原型）'));
// 复制结果：md 结果复制全文，生成结果复制摘要 + 列表
$('#nd-result-copy').addEventListener('click',async()=>{
  const n=getNode(detailNodeId); if(!n)return;
  const out=getNodeOutput(n);
  let text='';
  if(out){
    if(out.type==='markdown') text=String(out.mdText||'');
    else if(out.type==='quiz') text=out.quiz&&out.quiz.bank?JSON.stringify(out.quiz.bank,null,2):'';
    else text=[out.summary||'',...outputPointsText(out)].filter(Boolean).join('\n');
  }
  if(!text){ toast('没有可复制的内容'); return; }
  try{ await navigator.clipboard.writeText(text); toast('已复制结果'); }
  catch(e){ toast('复制失败，请手动选择文本'); }
});
/* ============ 动效：新节点/新连线只做一次入场 ============ */
let nodeAnimPrimed=false, linkAnimPrimed=false;
const nodeAnimSeen=new Set(), linkAnimSeen=new Set();
function resetAnimPriming(){
  nodeAnimPrimed=false; linkAnimPrimed=false;
  nodeAnimSeen.clear(); linkAnimSeen.clear();
}
function renderNodes(){
  const t0=performance.now();
  const seen=new Set();
  const vr=viewportWorldRect(320);
  const keepIds=(drag&&drag.type==='node'&&drag.items)?new Set(drag.items.map(x=>x.id)):null;
  for(const n of state.nodes){
    // 视口裁剪：只挂载可见节点（详情面板/正在拖拽的节点除外）
    if(vr&&!nodeInRect(n,vr)&&!(detailNodeId&&n.id===detailNodeId)&&!(keepIds&&keepIds.has(n.id))) continue;
    const t=NODE_TYPES[n.type]||NODE_TYPES.note;
    seen.add(n.id);
    let el=nodesEl.querySelector(`[data-id="${n.id}"]`);
    const isGen = t.group==='gen'||(t.group==='tea'&&n.type!=='teacher');
    const out=getNodeOutput(n);
    const outSig=out?[out.type,(out.mdText||'').length,(out.summary||'').length,((out.points||[]).length),(out.quiz&&out.quiz.count)||0,out.finishAt||0,outputMetaLabel(out)].join('|'):'';
    const sig=JSON.stringify([t.group,t.icon,t.title,isGen,n.status,n.errorMsg||'',n.generating||false,outSig,n.name||'',n.cover||'',n.summary||'',n.teacher||'',n.traits||'',n.style||'',n.convertMode||'',n.converting||false,n.convertProgress||0,n.convertDone||false,n.convertFailed||false,n.convertError||'',n.meta||'',n.quizMode||'',n.quiz?.html||'',n.quiz?.json||'',n.quiz?.count||0,n.files?.length||0,(n.files||[]).map(f=>f.assetId||f.name).join(',')]);
    if(el&&el._sig===sig){
      // 内容没变：只更新位置/尺寸/状态（定位统一用 transform，避免与拖拽写入的 transform 叠加）
      el.style.transform=`translate(${n.x}px,${n.y}px)`;
      el.style.width=n.w+'px'; el.style.height=n.h+'px';
      el.classList.toggle('selected',state.selected.has(n.id));
      el.classList.toggle('link-source',state.linkSource===n.id);
      el.classList.toggle('converting',!!n.converting);
      el.style.setProperty('--conv-progress',String(n.convertProgress||0));
      el.classList.toggle('generating',!!n.generating);
      el.classList.toggle('gen-error',n.status==='error');
      el.style.setProperty('--gen-progress',((n.genProgress||0)*100).toFixed(0)+'%');
      if(n.generating){
        const f=el.querySelector('.n-foot>span');
        if(f&&n.genStage) f.textContent=n.genStage;
      }
      continue;
    }
    if(el) el.remove();
    el=document.createElement('div');
    el._sig=sig;
    const isNewNode=nodeAnimPrimed&&!nodeAnimSeen.has(n.id);
    nodeAnimSeen.add(n.id);
    el.className=`node ${t.group} type-${n.type}`+(state.selected.has(n.id)?' selected':'')+(state.linkSource===n.id?' link-source':'')+(n.converting?' converting':'')+(n.generating?' generating':'')+(n.status==='error'?' gen-error':'');
    el.dataset.id=n.id;
    el.style.transform=`translate(${n.x}px,${n.y}px)`;
    el.style.width=n.w+'px'; el.style.height=n.h+'px';
    el.innerHTML=
      `<div class="accent"></div>`+
      `<div class="n-head"><span class="n-ico">${t.icon}</span><span class="n-title"></span><span class="n-sub">${t.title}</span></div>`+
      nodeBodyHTML(n)+
      `${n.type==='convert'?'<div class="conv-progress"><i></i></div>':''}`+
      `${isGen?'<div class="gen-progress"><i></i></div>':''}`+
      `<div class="n-foot"><span>${n.type==='convert'?(n.converting?'转换中 '+Math.round((n.convertProgress||0)*100)+'%':(n.convertFailed?'转换失败':(n.convertDone?'转换完成':(n.convertMode?'转换 · '+esc(n.convertMode):'待设置转换方式')))):(n.generating?(n.genStage||'生成中…'):(n.status==='error'?'生成失败':(outputMetaLabel(out)?'结果 · '+esc(outputMetaLabel(out)):(isGen?`<i class="status-dot ${n.status==='done'?'done':''}"></i>${n.status==='done'?'已生成':'待生成'}`:esc(t.title)))))}</span>${isGen?`<button class="gen-btn ${n.status==='done'?'done':''} ${n.status==='error'?'retry':''}" ${n.generating?'disabled':''}>${n.generating?'生成中':(n.status==='error'?'重试':(n.status==='done'?'重新生成':'生成'))}</button>`:''}${n.type==='convert'?`<button class="conv-start-btn" ${n.converting?'disabled':''}>${n.converting?'转换中…':'启动转换'}</button>`:''}</div>`+
      `<div class="drag-handle"><span class="drag-pill"></span></div>`+
      `<div class="port port-l" data-port="in">${PLUS}</div>`+
      `<div class="port port-r" data-port="out">${PLUS}</div>`+
      `<div class="del" title="删除">×</div><div class="resize" title="调整大小"></div>`;
    el.querySelector('.n-title').textContent=n.name||'未命名';
    // 「双击上传」角标也可以直接点击（WebView 里双击节点不一定能触发）
    const uploadBadge=el.querySelector('.upload-badge');
    if(uploadBadge){
      uploadBadge.addEventListener('pointerdown',e=>e.stopPropagation());
      uploadBadge.addEventListener('click',e=>{ e.stopPropagation(); uploadToNode(n.id); });
      uploadBadge.addEventListener('dblclick',e=>e.stopPropagation());
    }
    const retryBtn=el.querySelector('.gen-retry-btn');
    if(retryBtn){
      retryBtn.addEventListener('pointerdown',e=>e.stopPropagation());
      retryBtn.addEventListener('click',e=>{ e.stopPropagation(); generateNode(n); });
    }
    if(isNewNode) el.classList.add('node-enter');
    // 资料组 / 生成节点顶部：文件格可直接拖到提示词框做 @ 引用
    if(n.files?.length){
      const cells=el.querySelectorAll('.grp-cell, .n-fstrip .fs-cell');
      cells.forEach(cell=>{
        const i=[...cell.parentNode.children].indexOf(cell);
        const f=n.files[i]; if(!f)return;
        cell.draggable=true;
        cell.addEventListener('dragstart',e=>{
          e.dataTransfer.setData('text/plain','@'+f.name+' ');
          if(f.assetId) e.dataTransfer.setData('application/x-asset',f.assetId);
          e.dataTransfer.setData('application/x-ref-kind','real');
          e.dataTransfer.effectAllowed='copy';
          cell.classList.add('dragging');
        });
        cell.addEventListener('dragend',()=>cell.classList.remove('dragging'));
      });
    }
    nodesEl.appendChild(el);
  }
  // 移除不可见/已删除的节点（nodeAnimSeen 保留，滚回来不重播入场）
  Array.from(nodesEl.children).forEach(c=>{ if(!seen.has(c.dataset.id)) c.remove(); });
  nodeAnimPrimed=true;
  if(detailNodeId&&!detailPanel.classList.contains('hidden')){
    if(!getNode(detailNodeId)) closeDetail();
  }
  renderMinimap();
  hydrateCovers();

  // 选区框与加号跟随选中节点（节点移动/新增后立即同步，避免残留在旧位置）
  syncSelFrame();
}
// 异步补齐封面（从 IndexedDB 读），避免渲染时同步读大 blob
let hydrating=false;
async function hydrateCovers(){
  if(hydrating)return; hydrating=true;
  try{
    let changed=false;
    for(const n of state.nodes){
      const need=(n.files||[]).filter(f=>f.assetId&&!coverCache.has(f.assetId)&&!f.cover);
      if(!need.length) continue;
      for(const f of need){
        const c=await loadCover(f.assetId);
        if(c){ coverCache.set(f.assetId,c); f.cover=c; changed=true; }
      }
      const el=nodesEl.querySelector(`[data-id="${n.id}"]`);
      if(el){
        const img=el.querySelector('.file-thumb img');
        if(img) img.src=fileCover(n.files[0]);
      }
    }
    // 资料组等依赖多文件封面的节点需要整体重渲染
    if(changed) renderNodes();
    // 详情面板与收纳盒同步刷新
    if(detailNodeId&&!detailPanel.classList.contains('hidden')) openDetail(detailNodeId);
    if(!storagePanel.classList.contains('hidden')) renderStorage();
  }finally{ hydrating=false; }
}
function anchorPair(a,b){
  const ac={x:a.x+a.w/2,y:a.y+a.h/2},bc={x:b.x+b.w/2,y:b.y+b.h/2};
  const dx=bc.x-ac.x,dy=bc.y-ac.y;
  if(Math.abs(dx)>=Math.abs(dy)){ const s=Math.sign(dx)||1; return [{x:ac.x+s*a.w/2,y:ac.y},{x:bc.x-s*b.w/2,y:bc.y,h:true}]; }
  const s=Math.sign(dy)||1; return [{x:ac.x,y:ac.y+s*a.h/2},{x:bc.x,y:bc.y-s*b.h/2,v:true}];
}
function renderLinks(){
  // 计算每条连线路径 + 是否点亮（与选中节点相连）
  const items=[];
  const perf=isPerfMode();
  const dragging=stage.classList.contains('is-dragging');
  const vr=viewportWorldRect(120);
  svg.classList.toggle('perf',perf);
  for(const l of state.links){
    const a=getNode(l.from),b=getNode(l.to); if(!a||!b) continue;
    const [p1,p2]=anchorPair(a,b);
    let c1,c2;
    const sgn=(v)=>Math.sign(v)||1;
    const dx=Math.abs(p2.x-p1.x),dy=Math.abs(p2.y-p1.y);
    if(p1.h){ const k=Math.max(dx*.55,60); c1={x:p1.x+sgn(p2.x-p1.x)*k,y:p1.y}; c2={x:p2.x-sgn(p2.x-p1.x)*k,y:p2.y}; }
    else if(p1.v){ const k=Math.max(dy*.55,60); c1={x:p1.x,y:p1.y+sgn(p2.y-p1.y)*k}; c2={x:p2.x,y:p2.y-sgn(p2.y-p1.y)*k}; }
    else { c1=p1;c2=p2; }
    const d=`M${p1.x},${p1.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`;
    const lit=state.selected.has(l.from)||state.selected.has(l.to);
    const ref=l.ref!==false;   // true=引用中（实线）；false=已解除引用（虚线）
    // 视口裁剪：路径包围盒完全在视口外就不建 DOM
    const bb={
      x0:Math.min(p1.x,p2.x,c1.x,c2.x)-24,x1:Math.max(p1.x,p2.x,c1.x,c2.x)+24,
      y0:Math.min(p1.y,p2.y,c1.y,c2.y)-24,y1:Math.max(p1.y,p2.y,c1.y,c2.y)+24
    };
    if(vr&&(bb.x1<vr.x0||bb.x0>vr.x1||bb.y1<vr.y0||bb.y0>vr.y1)) continue;
    items.push({id:l.id,d,lit,ref,bb});
  }
  // 增量更新：复用 path 元素，避免每次重建 SVG DOM（拖动时每帧都会调用）
  if(!svg._defs){
    svg.innerHTML=`<defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--conn)" stroke="none"/></marker>
      <marker id="arrow-lit" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--conn)" stroke="none"/></marker>
    </defs>`;
    svg._defs=true; svg._glows={}; svg._paths={}; svg._dots={}; svg._hits={}; svg._dels={};
  }
  const used={g:new Set(),p:new Set(),d:new Set(),h:new Set(),x:new Set()};
  for(const it of items){
    const isNewLink=linkAnimPrimed&&!linkAnimSeen.has(it.id);
    linkAnimSeen.add(it.id);
    if(!perf){
      let g=svg._glows[it.id];
      if(!g){ g=document.createElementNS('http://www.w3.org/2000/svg','path'); g.setAttribute('class','conn-glow'); svg.appendChild(g); svg._glows[it.id]=g; }
      if(g._d!==it.d){ g.setAttribute('d',it.d); g._d=it.d; }
      const gcls='conn-glow'+(it.lit?' lit':'')+(it.ref?'':' unref');
      if(g._cls!==gcls){ g.setAttribute('class',gcls); g._cls=gcls; }
      if(isNewLink) g.classList.add('conn-in');
      used.g.add(it.id);
    }
    let p=svg._paths[it.id];
    if(!p){
      p=document.createElementNS('http://www.w3.org/2000/svg','path');
      p.setAttribute('class','conn-path');
      p.setAttribute('id','cp-'+it.id);       // 供光点 mpath 引用
      svg.appendChild(p); svg._paths[it.id]=p;
    }
    if(p._d!==it.d){ p.setAttribute('d',it.d); p._d=it.d; }
    p._bbox=it.bb;
    if(p._vis===false){
      p._vis=true; p.style.display='';
      const gg=svg._glows[it.id]; if(gg) gg.style.display='';
      const dd=svg._dots[it.id]; if(dd) dd.dot.style.display='';
      const hh=svg._hits[it.id]; if(hh) hh.grp.style.display='';
    }
    const pcls='conn-path'+(it.lit?' lit':'')+(it.ref?'':' unref')+(state.selectedLink===it.id?' sel':'');
    if(p._cls!==pcls){ p.setAttribute('class',pcls); p._cls=pcls; }
    if(isNewLink) p.classList.add('conn-in');
    const mk=it.lit?'url(#arrow-lit)':'url(#arrow)';
    if(p._mk!==mk){ p.setAttribute('marker-end',mk); p._mk=mk; }
    used.p.add(it.id);
    // 流动光点：用 <mpath> 引用上面的路径元素。
    // 直接改 animateMotion 的 path 属性会导致动画每帧重启（光点跳回起点→视觉闪现）；
    // mpath 引用元素时，路径变形光点会平滑跟随，动画时间轴不中断。
    if(!perf&&!dragging){
      let rec=svg._dots[it.id];
      if(!rec){
        const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');
        dot.setAttribute('r','2.6'); dot.setAttribute('class','conn-dot');
        const am=document.createElementNS('http://www.w3.org/2000/svg','animateMotion');
        am.setAttribute('dur','2.2s'); am.setAttribute('repeatCount','indefinite');
        const mp=document.createElementNS('http://www.w3.org/2000/svg','mpath');
        mp.setAttribute('href','#cp-'+it.id);
        mp.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href','#cp-'+it.id);
        am.appendChild(mp); dot.appendChild(am); svg.appendChild(dot);
        rec={dot,am,mp}; svg._dots[it.id]=rec;
      }
      // 点亮/熄灭只切 class（opacity 过渡），不销毁重建 → 动画不重启
      const dcls='conn-dot'+(it.lit?' lit':'');
      if(rec.dot._cls!==dcls){ rec.dot.setAttribute('class',dcls); rec.dot._cls=dcls; }
      used.d.add(it.id);
    }
    // hover 热区（透明加粗路径）+ 中点删除按钮，包裹在同一 group 内
    // —— 分组是为了让鼠标从连线移到按钮时 hover 不断层（否则按钮会瞬间消失）
    let H0=svg._hits[it.id];
    const wantTag=!perf;
    if(H0&&H0.grp._tag!==wantTag){ H0.grp.remove(); delete svg._hits[it.id]; H0=null; }
    if(!H0){
      const grp=document.createElementNS('http://www.w3.org/2000/svg','g');
      grp.setAttribute('class','conn-grp');
      const hit=document.createElementNS('http://www.w3.org/2000/svg','path');
      hit.setAttribute('class','conn-hit');
      // 点击连线热区 → 选中该连线（高亮，可按 Delete 删除）
      hit.addEventListener('click',e=>{ e.stopPropagation(); selectLink(it.id); });
      hit.addEventListener('mousedown',e=>e.stopPropagation());
      let tag=null,bg=null,ck=null,tx=null;
      if(wantTag){
        // 中点标签：胶囊形状 + ✓ 图标 + 文字（引用中 / 不引用）
        tag=document.createElementNS('http://www.w3.org/2000/svg','g');
        tag.setAttribute('class','conn-tag');
        bg=document.createElementNS('http://www.w3.org/2000/svg','rect');
        bg.setAttribute('class','ct-bg'); bg.setAttribute('height','26'); bg.setAttribute('rx','13');
        ck=document.createElementNS('http://www.w3.org/2000/svg','path');
        ck.setAttribute('class','ct-check'); ck.setAttribute('d','M-3,0 L-0.8,2.4 L3.2,-2.4');
        tx=document.createElementNS('http://www.w3.org/2000/svg','text');
        tx.setAttribute('class','ct-text'); tx.setAttribute('y','4.5');
        tag.appendChild(bg); tag.appendChild(ck); tag.appendChild(tx);
        tag.addEventListener('click',e=>{ e.stopPropagation(); toggleLinkRef(it.id); });
        tag.addEventListener('mousedown',e=>e.stopPropagation());
      }
      grp.appendChild(hit); if(tag) grp.appendChild(tag);
      grp._tag=wantTag;
      svg.appendChild(grp);
      svg._hits[it.id]={grp,hit,del:tag,bg,ck,tx};
    }
    const H=svg._hits[it.id];
    if(H.hit._d!==it.d){ H.hit.setAttribute('d',it.d); H.hit._d=it.d; }
    const selCls=state.selectedLink===it.id?' sel':'';
    if(H.grp._sel!==selCls){ H.grp.setAttribute('class','conn-grp'+selCls); H.grp._sel=selCls; }
    used.h.add(it.id);
    if(H.del){
      // 标签文案与宽度：引用中 → 「✓ 引用素材」；已解除 → 「不引用」
      const label=it.ref?'引用素材':'不引用';
      if(H.tx._t!==label){ H.tx.textContent=label; H.tx._t=label; }
      const w=Math.max(58, 30+label.length*12.5);
      H.tx.setAttribute('x',String(it.ref? 6 : -w/2+w/2- label.length*6.2));
      H.bg.setAttribute('x',String(-w/2)); H.bg.setAttribute('width',String(w));
      H.ck.setAttribute('transform',`translate(${-w/2+15},0)`);
      H.ck.style.display=it.ref?'':'none';
      H.del.setAttribute('class','conn-tag'+(it.ref?'':' off'));
      // 标签定位在路径中点（拖动时跳过 getTotalLength，松开后恢复）
      if(!dragging){
        const mid=midPoint(it.d);
        if(mid){
          const tf=`translate(${mid.x.toFixed(1)},${mid.y.toFixed(1)})`;
          if(H.del._tf!==tf){ H.del.setAttribute('transform',tf); H.del._tf=tf; }
        }
      }
      used.x.add(it.id);
    }
  }
  Object.keys(svg._glows).forEach(k=>{ if(!used.g.has(k)){ svg._glows[k].remove(); delete svg._glows[k]; } });
  Object.keys(svg._paths).forEach(k=>{ if(!used.p.has(k)){ svg._paths[k].remove(); delete svg._paths[k]; } });
  Object.keys(svg._dots).forEach(k=>{ if(!used.d.has(k)){ svg._dots[k].dot.remove(); delete svg._dots[k]; } });
  Object.keys(svg._hits).forEach(k=>{ if(!used.h.has(k)){ svg._hits[k].grp.remove(); delete svg._hits[k]; } });
  linkAnimPrimed=true;
  svg.classList.toggle('hide',!state.showLinks);
}
// 拖拽期间连线最多每帧重绘一次，并跳过标签中点计算
let _linksRaf=null;
function renderLinksThrottled(){
  if(_linksRaf) return;
  _linksRaf=requestAnimationFrame(()=>{ _linksRaf=null; renderLinks(); });
}
// 求路径中点（用 SVG 几何 API 精确取 50% 处）
function midPoint(d){
  try{
    if(!svg._mpPath) svg._mpPath=document.createElementNS('http://www.w3.org/2000/svg','path');
    svg._mpPath.setAttribute('d',d);
    const L=svg._mpPath.getTotalLength();
    if(!L) return null;
    const p=svg._mpPath.getPointAtLength(L/2);
    return {x:p.x,y:p.y};
  }catch(e){ return null; }
}
// 选中连线：取消节点选中，高亮当前连线
function selectLink(id){
  state.selectedLink=id;
  state.selected.clear(); updateSelection();
  renderLinks();
  toast('已选中连线 · 按 Delete 删除');
}
function clearLinkSelection(){ if(state.selectedLink){ state.selectedLink=null; renderLinks(); } }
// 删除当前选中的连线（只删连线，不动节点）
function deleteSelectedLink(){
  const id=state.selectedLink; if(!id)return false;
  state.links=state.links.filter(l=>l.id!==id);
  state.selectedLink=null;
  commit(); renderLinks(); renderMinimap();
  toast('已删除连线');
  return true;
}
// 切换连线引用状态：引用中（实线）↔ 不引用（虚线）
// 连线本身保留；只有节点被删除时连线才真正消失
function toggleLinkRef(id){
  const l=state.links.find(x=>x.id===id); if(!l) return;
  l.ref=l.ref===false;
  commit(); renderLinks();
  toast(l.ref?'已引用该素材':'已取消引用（连线保留为虚线）');
}
function bounds(){
  if(!state.nodes.length) return {x:0,y:0,w:800,h:600};
  let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
  for(const n of state.nodes){ a=Math.min(a,n.x);b=Math.min(b,n.y);c=Math.max(c,n.x+n.w);d=Math.max(d,n.y+n.h); }
  return {x:a,y:b,w:c-a,h:d-b};
}
/* ============ 大画布性能：视口裁剪 ============ */
function viewportWorldRect(margin=240){
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h) return null;
  const z=state.vp.zoom||1,m=margin/z;
  const x0=(-state.vp.x)/z-m,y0=(-state.vp.y)/z-m;
  return {x0,y0,x1:x0+w/z+2*m,y1:y0+h/z+2*m};
}
function nodeInRect(n,r){
  return n.x<r.x1&&n.x+n.w>r.x0&&n.y<r.y1&&n.y+n.h>r.y0;
}
function isPerfMode(){ return state.nodes.length>80||state.links.length>80; }
let _cullTimer=null;
function scheduleCull(){
  if(_cullTimer) return;
  _cullTimer=setTimeout(()=>{
    _cullTimer=null;
    if(!stage.clientWidth||!stage.clientHeight) return;
    renderNodes();
    cullLinks();
    // 交互结束后再做一次完整连线渲染，把视口外的 SVG 真正移除
    if(!drag&&!_panAnim&&!_zoomAnim&&!_settleRAF) renderLinks();
  },120);
}
// 轻量连线裁剪：只切 display，不重算路径（拖动/平移期间用）
function cullLinks(){
  const vr=viewportWorldRect(120);
  if(!vr||!svg._paths) return;
  for(const id of Object.keys(svg._paths)){
    const p=svg._paths[id],b=p._bbox;
    if(!b) continue;
    const vis=!(b.x1<vr.x0||b.x0>vr.x1||b.y1<vr.y0||b.y0>vr.y1);
    if(p._vis===vis) continue;
    p._vis=vis;
    const disp=vis?'':'none';
    p.style.display=disp;
    const g=svg._glows[id]; if(g) g.style.display=disp;
    const d=svg._dots[id]; if(d) d.dot.style.display=disp;
    const h=svg._hits[id]; if(h) h.grp.style.display=disp;
  }
}
function renderMinimap(){
  const bb=bounds(),mw=minimap.clientWidth,mh=minimap.clientHeight; if(!mw||!mh)return;
  const pad=40,ww=bb.w+pad*2,wh=bb.h+pad*2,s=Math.min(mw/ww,mh/wh);
  const ox=-bb.x+pad+(mw/s-ww)/2, oy=-bb.y+pad+(mh/s-wh)/2;
  minimap._map={s,ox,oy};
  // 增量复用：按节点 id 缓存小方块，只改样式
  if(!minimap._cards) minimap._cards={};
  const seen=new Set();
  for(const n of state.nodes){
    seen.add(n.id);
    let d=minimap._cards[n.id];
    if(!d){ d=document.createElement('div'); minimap.insertBefore(d,mmViewport); minimap._cards[n.id]=d; }
    const g=NODE_TYPES[n.type]?.group||'mat';
    if(d.className!=='mm-card '+g) d.className='mm-card '+g;
    d.style.transform=`translate(${((n.x+ox)*s).toFixed(1)}px,${((n.y+oy)*s).toFixed(1)}px)`;
    d.style.width=Math.max(2,n.w*s)+'px'; d.style.height=Math.max(2,n.h*s)+'px';
  }
  for(const id of Object.keys(minimap._cards)){
    if(!seen.has(id)){ minimap._cards[id].remove(); delete minimap._cards[id]; }
  }
  const vx=(-state.vp.x/state.vp.zoom+ox)*s, vy=(-state.vp.y/state.vp.zoom+oy)*s;
  const vw=(stage.clientWidth/state.vp.zoom)*s, vh=(stage.clientHeight/state.vp.zoom)*s;
  mmViewport.style.transform=`translate(${vx.toFixed(1)}px,${vy.toFixed(1)}px)`;
  mmViewport.style.width=vw+'px'; mmViewport.style.height=vh+'px';
}
function renderAll(){ applyVP(); renderNodes(); renderLinks(); updateButtons(); }
function updateButtons(){
  $$('#toolbar .tool').forEach(b=>b.classList.toggle('active',b.dataset.tool===state.tool));
  $('#btn-undo').style.opacity=hIndex>0?'1':'.4';
  $('#btn-redo').style.opacity=hIndex<history.length-1?'1':'.4';
  $('#btn-eye').classList.toggle('on',!state.showLinks);
  $('#mode-select').classList.toggle('active',state.mode==='select');
  $('#mode-pan').classList.toggle('active',state.mode==='pan');
  stage.classList.toggle('linking',state.tool==='link');
  stage.classList.toggle('pan-mode',state.mode==='pan');
}

/* ============ 视口 ============ */
let _panAnim=null, _zoomAnim=null;
let _suppressCtxUntil=0;   // 右键拖动平移后，别紧接着弹出右键菜单
function cancelPanInertia(){ if(_panAnim){ cancelAnimationFrame(_panAnim); _panAnim=null; } }
function cancelZoomAnim(){ if(_zoomAnim&&_zoomAnim.raf){ cancelAnimationFrame(_zoomAnim.raf); _zoomAnim=null; } }
// 松手惯性：速度按指数衰减，最长 280ms（克制，不做长距离滑行）
function startPanInertia(vx,vy){
  cancelPanInertia(); cancelZoomAnim();
  if(!isFinite(vx)||!isFinite(vy)||Math.hypot(vx,vy)<0.04){ markSaving(); return; }
  const t0=performance.now(); let last=t0;
  const step=now=>{
    const dt=Math.min(32,Math.max(1,now-last)); last=now;
    state.vp.x+=vx*dt; state.vp.y+=vy*dt;
    const decay=Math.exp(-0.012*dt); vx*=decay; vy*=decay;
    applyVP();
    if(now-t0<280&&Math.hypot(vx,vy)>0.02){ _panAnim=requestAnimationFrame(step); }
    else { _panAnim=null; markSaving(); renderMinimap(); renderLinks(); }
  };
  _panAnim=requestAnimationFrame(step);
}
// 滚轮/按钮缩放：200ms 时间驱动缓动，保持鼠标下的世界坐标不漂
function zoomAt(px,py,factor){
  const base=_zoomAnim?_zoomAnim.target:state.vp.zoom;
  const target=clamp(base*factor,0.1,3);
  if(Math.abs(target-base)<1e-6) return;
  const wx=(px-state.vp.x)/state.vp.zoom, wy=(py-state.vp.y)/state.vp.zoom;
  const reuse=_zoomAnim?_zoomAnim.raf:0;
  _zoomAnim={target,px,py,wx,wy,raf:reuse,from:state.vp.zoom,start:performance.now()};
  if(reuse) return;
  const step=now=>{
    const a=_zoomAnim; if(!a) return;
    const t=Math.min(1,(now-a.start)/200);
    const e=1-Math.pow(1-t,3);
    state.vp.zoom=a.from+(a.target-a.from)*e;
    state.vp.x=a.px-a.wx*state.vp.zoom;
    state.vp.y=a.py-a.wy*state.vp.zoom;
    if(t<1){ applyVP(); a.raf=requestAnimationFrame(step); }
    else { state.vp.zoom=a.target; state.vp.x=a.px-a.wx*a.target; state.vp.y=a.py-a.wy*a.target; applyVP(); _zoomAnim=null; markSaving(); renderMinimap(); renderLinks(); }
  };
  _zoomAnim.raf=requestAnimationFrame(step);
}
function fitView(){
  cancelPanInertia(); cancelZoomAnim();
  const bb=bounds(),sw=stage.clientWidth,sh=stage.clientHeight;
  const z=clamp(Math.min((sw-140)/bb.w,(sh-140)/bb.h),0.1,2);
  state.vp.zoom=z; state.vp.x=sw/2-(bb.x+bb.w/2)*z; state.vp.y=sh/2-(bb.y+bb.h/2)*z; applyVP();
  markSaving();
}
/* 拖拽收尾：磁吸网格 + 轻微回弹（190ms，位移最多 8px，回弹不足 2px） */
const SNAP_GRID=24;
let _settleRAF=null,_settleFinish=null;
function cancelSettleAnimation(runFinish){
  if(_settleRAF){ cancelAnimationFrame(_settleRAF); _settleRAF=null; }
  if(runFinish&&_settleFinish){ const f=_settleFinish; _settleFinish=null; f(); }
  else _settleFinish=null;
}
function settleNodes(items,altKey,done){
  cancelSettleAnimation(true);
  const lead=items&&items[0]?getNode(items[0].id):null;
  if(!lead){ done(); return; }
  let ox=0,oy=0;
  if(!altKey){
    const th=8/state.vp.zoom;
    const sx=Math.round(lead.x/SNAP_GRID)*SNAP_GRID;
    const sy=Math.round(lead.y/SNAP_GRID)*SNAP_GRID;
    if(Math.abs(sx-lead.x)<=th) ox=sx-lead.x;
    if(Math.abs(sy-lead.y)<=th) oy=sy-lead.y;
  }
  if(!ox&&!oy){ done(); return; }
  const bases=items.map(it=>{ const n=getNode(it.id); return n?{n,x:n.x,y:n.y}:null; }).filter(Boolean);
  const t0=performance.now(), dur=190;
  const easeBack=t=>{ const c1=0.7,c3=c1+1; return 1+c3*Math.pow(t-1,3)+c1*Math.pow(t-1,2); };
  const finish=()=>{
    _settleRAF=null; _settleFinish=null;
    for(const b of bases){
      b.n.x=b.x+ox; b.n.y=b.y+oy;
      const el=nodesEl.querySelector(`[data-id="${b.n.id}"]`);
      if(el) el.style.transform=`translate(${b.n.x}px,${b.n.y}px)`;
    }
    syncSelFrame(); done();
  };
  _settleFinish=finish;
  const step=now=>{
    const t=Math.min(1,(now-t0)/dur), e=easeBack(t);
    for(const b of bases){
      b.n.x=b.x+ox*e; b.n.y=b.y+oy*e;
      const el=nodesEl.querySelector(`[data-id="${b.n.id}"]`);
      if(el) el.style.transform=`translate(${b.n.x}px,${b.n.y}px)`;
    }
    renderLinks(); syncSelFrame();
    if(t<1){ _settleRAF=requestAnimationFrame(step); }
    else finish();
  };
  _settleRAF=requestAnimationFrame(step);
}

/* ============ 节点操作 ============ */
function centerOfWorld(){ return toWorld(stage.clientWidth/2,stage.clientHeight/2); }
function addNode(type, at){
  const t=NODE_TYPES[type]; if(!t)return;
  const pos=at||centerOfWorld();
  const isGen=t.group==='gen'||(t.group==='tea'&&type!=='teacher');
  const n={ id:uid(), type, name:t.title, x:pos.x-140, y:pos.y-90, w:280, h:t.group==='gen'?205:175, status:isGen?'todo':undefined };
  if(type==='convert'){ n.files=[]; n.convertMode=''; n.convertUseAI=false; n.convertNote=''; n.convertLayout=true; n.convertLatex=false; n.summary=''; n.convertProgress=0; n.convertDone=false; n.convertFailed=false; }
  if(QUIZ_TYPES.includes(type)) n.quizMode='template';
  // 生成类：自动填入该类默认提示词（用户不改直接生成就走它）
  if(isGen){ n.prompt=defaultPrompt(type); n.promptIsDefault=true; }
  if(type==='teacher'){ n.teacher='',n.traits='',n.style=''; }
  state.nodes.push(n); state.selected=new Set([n.id]);
  commit(); renderAll(); toast('已添加「'+t.title+'」节点');
  return n;
}
/* ============ AI 服务商预设 ============
   地址已实测（2026-11-22）：除特别标注外，/models 均返回 401 = 地址正确、只差 Key。
   已剔除：百度千帆（用 AK/SK 签名，403 不兼容 Bearer）、讯飞星火（HMAC 签名）、零一万物（410 已下线）。
   cap = 该模型单次输出上限(tokens)；ctx = 上下文窗口；maxtok = 建议默认值。
*/
const AI_PROVIDERS=[
  {id:'deepseek', name:'DeepSeek 深度求索', base:'https://api.deepseek.com',
   models:[{id:'deepseek-flash',cap:393216},{id:'deepseek-chat',cap:8192},{id:'deepseek-reasoner',cap:65536}],
   maxtok:16384, ctx:'上下文 1M',
   tip:'国内直连，不用梯子。deepseek-flash 原生支持看图（传讲义截图首选）。输出上限很大，最大 tokens 给 1.5-3 万比较稳。'},
  {id:'openai', name:'OpenAI（ChatGPT）', base:'https://api.openai.com/v1',
   models:[{id:'gpt-4o',cap:16384},{id:'gpt-4o-mini',cap:16384},{id:'gpt-4.1-mini',cap:32768},
           {id:'gpt-5',cap:128000},{id:'gpt-5-mini',cap:128000}],
   maxtok:16384, ctx:'gpt-4o 128K · gpt-4.1/gpt-5 1M',
   tip:'需要网络代理（国内直连会超时）。gpt-4o 支持看图；gpt-5 系列自动改用 max_completion_tokens 且不传温度。'},
  {id:'qwen', name:'通义千问（阿里百炼）', base:'https://dashscope.aliyuncs.com/compatible-mode/v1',
   models:[{id:'qwen3.8-max',cap:131072},{id:'qwen3.8-flash',cap:32768},{id:'qwen3.7-plus',cap:32768},
           {id:'qwen3.7-flash',cap:32768},{id:'qwen-plus',cap:8192},{id:'qwen-vl-plus',cap:8192}],
   maxtok:32768, ctx:'上下文 1M',
   tip:'国内直连。qwen-vl 系列支持看图；qwen-plus 输出上限只有 8K，长文档建议用 qwen3.8-max（上限 128K）。'},
  {id:'glm', name:'智谱 GLM', base:'https://open.bigmodel.cn/api/paas/v4',
   models:[{id:'glm-5.3',cap:131072},{id:'glm-5.3-flash',cap:32768},{id:'glm-5',cap:131072},
           {id:'glm-4-plus',cap:8192},{id:'glm-4-flash',cap:8192},{id:'glm-4v-plus',cap:8192}],
   maxtok:65536, ctx:'上下文 1M',
   tip:'国内直连。GLM-5.3 默认输出就有 6.5 万，最大可给到 13 万，长文档转 md 很合适。glm-4v 支持看图。'},
  {id:'kimi', name:'Kimi（月之暗面）', base:'https://api.moonshot.cn/v1',
   models:[{id:'kimi-k3',cap:32768},{id:'kimi-k2-turbo-preview',cap:16384},{id:'moonshot-v1-32k',cap:8192}],
   maxtok:32768, ctx:'上下文 1M',
   tip:'国内直连，长文本（百万字）特别强，适合整本讲义一次性读入。'},
  {id:'doubao', name:'豆包（火山方舟）', base:'https://ark.cn-beijing.volces.com/api/v3',
   models:[{id:'doubao-seed-2-1-pro-260915',cap:32768},{id:'doubao-seed-2-1-lite-260915',cap:32768},
           {id:'doubao-seed-2-1-turbo-260628',cap:32768}],
   maxtok:32768, ctx:'上下文 128K-1M',
   tip:'国内直连。模型名要和控制台里开通的「接入点」一致。Seed 系列支持看图。'},
  {id:'siliconflow', name:'硅基流动 SiliconFlow', base:'https://api.siliconflow.cn/v1',
   models:[{id:'deepseek-ai/DeepSeek-V3.2',cap:16384},{id:'Qwen/Qwen3-235B-A22B',cap:32768},{id:'THUDM/glm-4-9b',cap:8192}],
   maxtok:16384, ctx:'按所选模型',
   tip:'国内直连的聚合平台，一个 Key 用多家模型，模型名要带厂商前缀。免费额度多，适合试。'},
  {id:'hunyuan', name:'腾讯混元', base:'https://api.hunyuan.cloud.tencent.com/v1',
   models:[{id:'hunyuan-turbos-latest',cap:32768},{id:'hunyuan-t1-latest',cap:32768},{id:'hunyuan-vision',cap:8192}],
   maxtok:32768, ctx:'上下文 128K+',
   tip:'国内直连，腾讯云出品。hunyuan-vision 支持看图。'},
  {id:'minimax', name:'MiniMax', base:'https://api.minimaxi.com/v1',
   models:[{id:'MiniMax-Text-01',cap:32768},{id:'MiniMax-VL-01',cap:16384},{id:'abab6.5s-chat',cap:4096}],
   maxtok:32768, ctx:'上下文 1M',
   tip:'国内直连，长文本与多模态都行。MiniMax-VL-01 支持看图。'},
  {id:'stepfun', name:'阶跃星辰', base:'https://api.stepfun.com/v1',
   models:[{id:'step-3.5-flash',cap:32768},{id:'step-2-mini',cap:16384}],
   maxtok:16384, ctx:'上下文 128K',
   tip:'国内直连。'},
  {id:'baichuan', name:'百川智能', base:'https://api.baichuan-ai.com/v1',
   models:[{id:'Baichuan4',cap:8192},{id:'Baichuan-Mini-2',cap:4096}],
   maxtok:8192, ctx:'上下文 128K',
   tip:'国内直连。'},
  {id:'openrouter', name:'OpenRouter（海外聚合）', base:'https://openrouter.ai/api/v1',
   models:[{id:'deepseek/deepseek-chat',cap:16384},{id:'openai/gpt-4o-mini',cap:16384},{id:'google/gemini-2.5-flash',cap:65536}],
   maxtok:16384, ctx:'按所选模型',
   tip:'需要代理。一个 Key 调全球多家，模型名带厂商前缀。/models 接口不用 key 也能列模型。'},
  {id:'gemini', name:'Google Gemini', base:'https://generativelanguage.googleapis.com/v1beta/openai',
   models:[{id:'gemini-2.5-pro',cap:65536},{id:'gemini-2.5-flash',cap:65536},{id:'gemini-2.0-flash',cap:8192}],
   maxtok:65536, ctx:'上下文 1M',
   tip:'需要代理。Gemini 的 OpenAI 兼容端点，图片理解很强，输出上限 6.5 万。'},
  {id:'ollama', name:'Ollama（本地模型）', base:'http://localhost:11434/v1',
   models:[{id:'qwen3',cap:32768},{id:'llama3.2',cap:8192},{id:'gemma3',cap:8192}],
   maxtok:8192, ctx:'看你本机显存',
   tip:'完全本地不联网，需要先装好 Ollama 和模型；能按多少全看你显卡。'},
  {id:'custom', name:'自定义（手动填地址）', base:'', models:[],
   maxtok:16384, ctx:'按对方说明',
   tip:'任何 OpenAI 兼容接口：地址填到 /v1 即可，末尾不要再带 /chat/completions。'}
];
function aiProvider(id){ return AI_PROVIDERS.find(p=>p.id===id)||null; }
function aiModelCap(models,model){
  const m=(models||[]).find(x=>x.id===model);
  return m&&m.cap?m.cap:0;
}
// 填充服务商下拉
function fillProviderSelect(current){
  const sel=$('#cfg-provider'); if(!sel) return;
  sel.innerHTML='';
  AI_PROVIDERS.forEach(p=>{
    const o=document.createElement('option');
    o.value=p.id; o.textContent=p.name; sel.appendChild(o);
  });
  sel.value=current&&aiProvider(current)?current:'custom';
  syncProviderUI(sel.value,true);
}
// 服务商 → 地址/模型/最大tokens/提示
function syncProviderUI(id,silent){
  const p=aiProvider(id)||AI_PROVIDERS.find(x=>x.id==='custom');
  const tip=$('#cfg-provider-tip');
  if(tip&&p){
    const cap=aiModelCap(p.models,p.models&&p.models[0]&&p.models[0].id);
    tip.innerHTML=esc(p.tip)+(p.ctx?'<br><b>'+esc(p.ctx)+'</b>'+(cap?' · 输出上限 '+cap.toLocaleString():''):'');
  }
  if(silent) return;
  if(p&&p.base){
    $('#cfg-base').value=p.base;
    if(p.models&&p.models.length){
      $('#cfg-model').value=p.models[0].id;
      fillModelList(p.models);
      if(p.maxtok) $('#cfg-maxtok').value=p.maxtok;
    }
  }
  syncMaxtokHint();
}
// 模型候选（datalist，可在输入框自由改）
function fillModelList(models){
  const dl=$('#cfg-model-list'); if(!dl) return;
  dl.innerHTML='';
  (models||[]).forEach(m=>{
    const id=typeof m==='string'?m:m.id;
    const o=document.createElement('option'); o.value=id; dl.appendChild(o);
  });
}
// 切换模型 → 自动收敛 max tokens，避免超过该模型上限被拒
function onModelChange(){
  const p=aiProvider(($('#cfg-provider')||{}).value);
  if(!p||!p.models||!p.models.length) return;
  const cap=aiModelCap(p.models,$('#cfg-model').value);
  const mt=parseInt($('#cfg-maxtok').value)||0;
  if(cap&&mt>cap){ $('#cfg-maxtok').value=cap; }
  syncMaxtokHint();
}
// max tokens 输入框旁的提示（当前服务商/模型的建议与上限）
function syncMaxtokHint(){
  const hint=$('#lc-maxtok-hint'); if(!hint) return;
  const p=aiProvider(($('#cfg-provider')||{}).value);
  if(!p){ hint.textContent=''; return; }
  const cap=aiModelCap(p.models,$('#cfg-model').value);
  const mt=parseInt($('#cfg-maxtok').value)||0;
  let t='建议 '+p.maxtok.toLocaleString()+'（本应用转 md 内容较长，别设太小）';
  if(cap){
    if(mt>cap) t+='　⚠ 超过该模型上限 '+cap.toLocaleString()+'，请调小';
    else if(mt===cap&&p.maxtok>cap) t+='　已按该模型上限自动设为 '+cap.toLocaleString();
    else t+='　该模型上限 '+cap.toLocaleString();
  }
  hint.textContent=t;
}

/* ============ AI 接口配置（走后端，密钥不出浏览器） ============ */
async function loadAiCfgFromBackend(){
  // 云端纯浏览器版：没有后端，配置与密钥只在当前浏览器
  if(CLOUD_MODE){
    state.cfg.aiHasKey=!!state.cfg.key;
    state.cfg.aiKeyMask=state.cfg.key?('••••'+String(state.cfg.key).slice(-4)):'';
    syncMaxtokHint();
    syncCfgUI();
    return;
  }
  try{
    const r=await fetch(backendUrl()+'/api/ai/config');
    if(!r.ok) return;
    const d=await r.json();
    fillProviderSelect(d.provider||'');
    syncMaxtokHint();
    state.cfg.aiHasKey=!!d.hasKey;
    state.cfg.aiKeyMask=d.keyMask||'';
    if(d.base)  { state.cfg.base=d.base;  $('#cfg-base').value=d.base; }
    if(d.model) { state.cfg.model=d.model; $('#cfg-model').value=d.model; }
    if(d.temp!=null){ state.cfg.temp=d.temp; $('#cfg-temp').value=d.temp; }
    if(d.maxtok!=null){ state.cfg.maxtok=d.maxtok; $('#cfg-maxtok').value=d.maxtok; }
    // 浏览器里存着旧密钥 → 自动迁移到后端，之后浏览器不再保留
    if(!d.hasKey && state.cfg.key && state.cfg.base){
      try{
        const rr=await fetch(backendUrl()+'/api/ai/config',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({base:state.cfg.base,key:state.cfg.key,model:state.cfg.model,temp:state.cfg.temp,maxtok:state.cfg.maxtok})
        });
        if(rr.ok){
          const dd=await rr.json();
          if(dd.hasKey){
            state.cfg.key=''; state.cfg.aiHasKey=true; state.cfg.aiKeyMask=dd.keyMask||'';
            persist();
            toast('密钥已迁移到本机后端');
          }
        }
      }catch(e){}
    }
    syncCfgUI();
  }catch(e){ /* 后端未运行 → 保持浏览器内配置 */ }
}
async function testAiConn(){
  const btn=$('#cfg-test'), st=$('#sp-status');
  const box=$('#cfg-test-result');
  if(btn) btn.disabled=true;
  if(st){ st.textContent='测试中…'; st.classList.remove('on'); }
  if(box){ box.classList.add('hidden'); }
  // 云端纯浏览器版：由浏览器直连服务商，密钥不经过任何服务器
  if(CLOUD_MODE){
    const cfg=state.cfg||{};
    if(!cfg.key||!cfg.base){
      if(st) st.textContent='请先填写接口地址与 API Key';
      toast('请先填写接口地址与 API Key');
      if(btn) btn.disabled=false;
      return;
    }
    const res=await callAIDirect([{role:'user',content:'ping'}]);
    if(res.ok){
      if(st){ st.textContent='连接成功 · 密钥只在本浏览器'; st.classList.add('on'); }
      toast('连接成功（浏览器直连，密钥不上传）');
    }else{
      const msg=String(res.error||'');
      const cors=/Failed to fetch|NetworkError|Load failed/i.test(msg);
      if(st){ st.textContent=cors?'连接失败 · 该服务商可能不允许浏览器直连（CORS）':'连接失败'; st.classList.add('warn'); }
      toast(cors?'连接失败：该接口可能禁止浏览器直连（CORS），请换用支持的接口地址':('连接失败：'+msg));
    }
    if(btn) btn.disabled=false;
    return;
  }
  try{
    const r=await fetch(backendUrl()+'/api/ai/test',{method:'POST'});
    const d=await r.json().catch(()=>({}));
    if(d.ok){
      // 把真实可用模型灌进候选列表，之后可以直接选，不用手打
      if(Array.isArray(d.models)&&d.models.length) fillModelList(d.models.map(x=>({id:x})));
      toast(d.message||'连接成功');
      if(st){
        st.textContent=(d.modelOk===false?'连接成功 · 但模型名有问题':'连接成功');
        st.classList.toggle('on',d.modelOk!==false);
        st.classList.toggle('warn',d.modelOk===false);
      }
      if(box){
        box.classList.remove('hidden');
        const msg=$('#cfg-test-msg'), fx=$('#cfg-fix-model'), md=$('#cfg-test-models');
        if(d.modelOk===false){
          msg.innerHTML='<b class="warn2">模型名不在可用列表</b><br>'+esc(d.hint||'');
          if(d.suggest){
            fx.classList.remove('hidden');
            fx.dataset.model=d.suggest;
            fx.textContent='一键改成 '+d.suggest;
          }else fx.classList.add('hidden');
        }else{
          msg.innerHTML='接口连通正常'+(d.models&&d.models.length?('，可用模型 '+d.models.length+' 个：<b>'+esc(d.models.slice(0,8).join('、'))+'</b>'):'');
          fx.classList.add('hidden');
        }
        if(md) md.innerHTML=Array.isArray(d.models)&&d.models.length
          ? ('<b>可用模型</b>：'+d.models.map(m=>'<code>'+esc(m)+'</code>').join(' ')) : '';
      }
    }else{
      toast('连接失败：'+(d.error||'未知错误'));
      if(st){ st.textContent='连接失败：'+(d.error||''); st.classList.remove('on'); }
      if(box){
        box.classList.remove('hidden');
        const msg=$('#cfg-test-msg'), fx=$('#cfg-fix-model');
        if(msg) msg.innerHTML='<b class="warn2">连接失败</b><br>'+esc(d.error||'');
        if(fx) fx.classList.add('hidden');
      }
    }
  }catch(e){
    toast('连不上本地后端，请先启动后端');
    if(st) st.textContent='后端未运行';
    if(box){ box.classList.remove('hidden'); const msg=$('#cfg-test-msg'); if(msg) msg.innerHTML='<b class="warn2">后端未运行</b><br>请先双击「启动.cmd」'; }
  }finally{ if(btn) btn.disabled=false; }
}
// 一键把模型名改成上游实际的那个
function fixModelName(){
  const btn=$('#cfg-fix-model');
  const m=btn&&btn.dataset.model;
  if(!m) return;
  $('#cfg-model').value=m;
  syncMaxtokHint();
  toast('模型名已改为 '+m);
}

/* ============ 真实 AI 调用：真实素材 + 提示词 → 生成结果 ============ */
// Blob → base64 dataURL（用于多模态图片 / PDF）
function blobToDataURL(blob){
  return new Promise((res,rej)=>{
    const r=new FileReader();
    r.onload=()=>res(r.result); r.onerror=()=>rej(r.error);
    r.readAsDataURL(blob);
  });
}
// 全链路统一的上游数据入口：沿入线递归收集「文本结果 + 原始文件」
// 返回 { texts:[{content,source,weight,page,label}], files:[{id,assetId,name,type,size,blob,weight}], meta }
async function collectNodeInput(node,opts){
  opts=opts||{};
  const texts=[],files=[],seenText=new Set(),seenFile=new Set(),visited=new Set();
  const upstream=[];
  const walk=id=>{
    if(!id||visited.has(id))return;
    visited.add(id);
    const n=getNode(id); if(!n)return;
    upstream.push(n);
    for(const l of state.links) if(l.to===id) walk(l.from);
  };
  for(const l of state.links) if(l.to===node.id) walk(l.from);

  const addText=(content,source,weight,page,label)=>{
    const s=String(content||'').trim();
    if(!s)return;
    const sig=s.replace(/\s+/g,'').slice(0,4000);
    if(seenText.has(sig))return;
    seenText.add(sig);
    texts.push({content:s,source:source||'上游结果',weight:weight||2,page:page||null,label:label||''});
  };
  const addFile=async(f,owner)=>{
    const key=(f&&f.assetId)||((f&&f.name||'')+'|'+(f&&f.size||''));
    if(!f||!key||seenFile.has(key))return;
    seenFile.add(key);
    let blob=null;
    try{ if(f.assetId) blob=await idbDB.getFile(f.assetId); }catch(e){}
    const name=f.name||'素材';
    const pri=materialPriority({name,type:f.type||owner.type,mime:(blob&&blob.type)||''});
    files.push({
      id:f.assetId||key,assetId:f.assetId||'',name,type:f.type||owner.type||'note',
      size:f.size||'',blob,weight:pri.w,label:pri.label
    });
  };
  // 资料文件：有缓存/文本直读 → 变成文本；图片/PDF 无可读文本 → 留作待转换文件
  const addFileAsInput=async(f,owner)=>{
    if(!f)return;
    if(f.assetId&&_textCache.has(f.assetId)){
      const pri=materialPriority({name:f.name,type:f.type||owner.type});
      addText(_textCache.get(f.assetId),f.name,pri.w,1,pri.label);
      return;
    }
    let blob=null;
    try{ if(f.assetId) blob=await idbDB.getFile(f.assetId); }catch(e){}
    const name=f.name||'素材';
    if(blob&&blob.size<=2*1024*1024&&/\.(md|markdown|txt|csv|json|html?|xml|log)$/i.test(name)){
      try{
        const txt=await blob.text();
        if(txt.trim()){
          if(f.assetId) _textCache.set(f.assetId,txt);
          addText(txt,name,2,1,'文本笔记');
          return;
        }
      }catch(e){}
    }
    await addFile(f,owner);
  };
  const addNodeOutput=async(n)=>{
    const out=getNodeOutput(n);
    if(!out) return false;
    // 转换结果 / MD 结果：直接读全文
    if(out.type==='markdown'){
      if(!out.mdText) return false;
      addText(out.mdText,n.name||'转换结果',4,1,'转换结果');
      return true;
    }
    // 生成结果：摘要 + 要点
    const txt=[out.summary||'',...outputPointsText(out)].filter(Boolean).join('\n');
    if(txt.trim()){ addText(txt,n.name||'上游生成',3,null,'上游生成'); return true; }
    return false;
  };

  for(const n of [node,...upstream]){
    if(['pdf','xmind','note','image','group'].includes(n.type)) normalizeNode(n);
    // 自己上一次的结果永远不算输入（否则重试会拿旧结果喂自己）；只取它带的原始文件
    if(n===node){
      for(const f of (n.files||[])) await addFileAsInput(f,n);
      for(const aid of (n.promptAssets||[])){
        const a=getAsset(aid);
        if(a) await addFileAsInput({assetId:a.id,name:a.name,size:a.size||'',type:a.type||'image'},n);
      }
      continue;
    }
    // 转换节点本身没有正文：找它下游的结果节点（执行转换时跳过，避免拿旧结果当输入）
    if(n.type==='convert'&&!(n===node&&opts.skipSelfOutput)){
      const outs=state.links.filter(l=>l.from===n.id).map(l=>getNode(l.to)).filter(Boolean);
      const body=[];
      for(const o of outs){
        const out=getNodeOutput(o);
        if(!out) continue;
        if(out.type==='markdown'&&out.mdText) body.push(out.mdText);
        else body.push([out.summary||'',...outputPointsText(out)].filter(Boolean).join('\n'));
      }
      if(body.length){ addText(body.join('\n\n---\n\n'),(n.name||'转换')+' · 结果',4,1,'转换结果'); continue; }
    }
    if(await addNodeOutput(n)) continue;   // 已有文本结果：不再重复读它带的原始文件
    for(const f of (n.files||[])) await addFileAsInput(f,n);
    for(const aid of (n.promptAssets||[])){
      const a=getAsset(aid);
      if(a) await addFileAsInput({assetId:a.id,name:a.name,size:a.size||'',type:a.type||'image'},n);
    }
  }

  texts.sort((a,b)=>b.weight-a.weight);
  files.sort((a,b)=>b.weight-a.weight);
  const totalChars=texts.reduce((s,t)=>s+t.content.length,0);
  const names=new Set([...texts.map(t=>t.source),...files.map(f=>f.name)]);
  return {
    texts,files,
    meta:{
      totalChars,sourceCount:names.size,
      hasUnconverted:files.length>0,
      empty:!texts.length&&!files.length
    }
  };
}
// 收集节点要发给 AI 的真实素材（实际引用优先：promptAssets + files）
async function collectAIMedia(n,input){
  const inp=input||await collectNodeInput(n);
  const out=[];
  for(const f of inp.files){
    let du='',mime=(f.blob&&f.blob.type)||'';
    if(f.blob){ try{ du=await blobToDataURL(f.blob); }catch(e){} }
    if(!du&&f.assetId){
      const c=await loadCover(f.assetId);
      if(c){ du=c; mime='image/png'; }
    }
    if(!du)continue;
    out.push({assetId:f.assetId||f.id,name:f.name,type:f.type,dataURL:du,mime,blob:f.blob||null});
  }
  return out;
}
/* ============ 多资料联动流水线（v=90） ============ */
// 多份 PDF / 图片 / 笔记 → 本地解析清洗 → 分块 → 超限时分层摘要 → 加权去重 → 汇总生成
const PIPE_CHUNK_CHARS=2000;
const PIPE_MAX_SUMMARIES=20;
const _textCache=new Map();          // assetId → 已解析文本（同一会话内不重复 OCR）
const PIPE_RULES=[
  {re:/(真题|试卷|期末|期中|模拟|考试|答案|题库|测验)/,w:4,label:'历年真题/试卷'},
  {re:/(课件|讲义|ppt|大纲|章节)/i,w:3,label:'课件/讲义'},
  {re:/(笔记|总结|提纲|思维导图|xmind|复习)/i,w:2,label:'笔记/总结'},
  {re:/\.(md|markdown|txt|csv|log)$/i,w:2,label:'文本笔记'},
  {re:/\.(png|jpe?g|webp|bmp|gif)$/i,w:1,label:'截图/拍照'}
];
function materialPriority(m){
  const name=String((m&&m.name)||'');
  for(const r of PIPE_RULES){ if(r.re.test(name)) return {w:r.w,label:r.label}; }
  if(/^image\//.test((m&&m.mime)||'')||(m&&m.type)==='image') return {w:1,label:'截图/拍照'};
  return {w:2,label:'其他资料'};
}
// 粗略 token 估算：中文 1 字 ≈ 1 token，其它字符 ≈ 1/3.5 token（宁多勿少）
function estimateTokens(text){
  const s=String(text||'');
  const cjk=(s.match(/[\u3400-\u9FFF\uF900-\uFAFF]/g)||[]).length;
  return Math.ceil(cjk*1.05+(s.length-cjk)/3.5);
}
// 当前服务商的上下文窗口（从 AI_PROVIDERS 的 ctx 文案里解析）
function ctxWindowTokens(){
  const p=AI_PROVIDERS.find(x=>x.id===((state.cfg||{}).provider));
  const s=String((p&&p.ctx)||'');
  let m=s.match(/(\d+(?:\.\d+)?)\s*M/i);
  if(m) return Math.round(parseFloat(m[1])*1000000);
  m=s.match(/(\d+)\s*K/i);
  if(m) return parseInt(m[1],10)*1024;
  return 32768;
}
// 留给输入的安全预算：上下文 − 输出上限 − 提示词开销，最多按 10 万 token 控制成本
function aiInputBudget(){
  const ctx=ctxWindowTokens();
  const out=Math.max(1024,Number((state.cfg||{}).maxtok)||2048);
  return Math.max(6000,Math.min(ctx-out-2000,100000));
}
function decodeDataURLText(du){
  try{
    const b64=String(du||'').split(',')[1]||'';
    const bin=atob(b64);
    const bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }catch(e){ return ''; }
}
// 清洗：去页码 / 重复页眉页脚 / 多余空行
function cleanExtractedText(text){
  const lines=String(text||'').replace(/\r/g,'').split('\n').map(s=>s.replace(/[ \t]+$/,'').trim());
  const freq={};
  for(const l of lines){ if(l&&l.length<=40) freq[l]=(freq[l]||0)+1; }
  const out=[];
  for(const l of lines){
    if(!l){ if(out.length&&out[out.length-1]!=='') out.push(''); continue; }
    if(/^[-—–_\s]*\d{1,3}[-—–_\s]*$/.test(l)) continue;
    if(/^第\s*\d+\s*页/.test(l)) continue;
    if(l.length<=40&&freq[l]>=4) continue;
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
// 按空行分段切块，单块不超过 max 字
function chunkText(text,max=PIPE_CHUNK_CHARS){
  const parts=String(text||'').split(/\n\s*\n/);
  const out=[]; let cur='';
  const push=s=>{ if(s&&s.trim()) out.push(s.trim()); };
  for(const p of parts){
    if(!p) continue;
    if(p.length>max){
      push(cur); cur='';
      for(let i=0;i<p.length;i+=max) push(p.slice(i,i+max));
      continue;
    }
    if(cur&&(cur.length+2+p.length)>max){ push(cur); cur=''; }
    cur=cur?cur+'\n\n'+p:p;
  }
  push(cur);
  return out;
}
// 单个素材 → 纯文本（文本直读 / 图片走本地 OCR / PDF 走本地文档识别）
async function extractMaterialText(m,onNote,onTick){
  if(m.assetId&&_textCache.has(m.assetId)) return _textCache.get(m.assetId);
  const name=String(m.name||''),mime=String(m.mime||'');
  let text='',ok=false;
  try{
    if(/\.(md|markdown|txt|csv|json|log)$/i.test(name)||/^text\//.test(mime)){
      text=m.blob?await m.blob.text():decodeDataURLText(m.dataURL);
      ok=true;
    }else if(/pdf/i.test(mime)||/\.pdf$/i.test(name)){
      if(!m.blob){
        onNote&&onNote(m,'PDF 原始文件不可用，已跳过正文');
      }else{
        text=await umiOcrPdf(backendUrl(),m.blob,r=>{
          if(r&&r.processed_count!=null&&r.pages_count!=null)
            onTick&&onTick(`识别 ${name} ${r.processed_count}/${r.pages_count} 页`);
        });
        ok=true;
      }
    }else if(/^image\//.test(mime)||/^data:image\//.test(m.dataURL||'')||/\.(png|jpe?g|webp|bmp|gif)$/i.test(name)){
      if(m.dataURL){ text=await umiOcrImage(backendUrl(),m.dataURL); ok=true; }
    }else{
      onNote&&onNote(m,'暂不支持解析该格式，已忽略正文');
    }
  }catch(e){
    onNote&&onNote(m,'解析失败：'+((e&&e.message)||e));
  }
  text=cleanExtractedText(text);
  if(ok&&text&&m.assetId) _textCache.set(m.assetId,text);
  return text;
}
// AI 是否已配置（后端有 Key 或浏览器里有）
async function aiReady(){
  if(state.cfg&&state.cfg.key&&state.cfg.base) return true;
  if(CLOUD_MODE) return false;      // 云端版只看浏览器里自己的配置
  try{
    const r=await fetch(backendUrl()+'/api/ai/config');
    const d=await r.json();
    return !!(d&&d.hasKey);
  }catch(e){ return false; }
}
function normalizePoint(s){
  return String(s||'').replace(/[\s，。；、：:,.!?！？（）()【】\[\]"'“”‘’·\-—_]/g,'').replace(/[的了]/g,'').toLowerCase();
}
// 多资料考点合并：同一考点出现在 ≥2 份资料 → 标记为高优先级
function mergePoints(chunks){
  const list=[];
  for(const c of chunks){
    for(const raw of (c.points||[])){
      const p=String(raw||'').trim();
      if(p.length<3) continue;
      const key=normalizePoint(p);
      if(key.length<3) continue;
      const hit=list.find(x=>x.key===key||(((x.key.includes(key)||key.includes(x.key)))&&Math.min(x.key.length,key.length)>=4));
      if(hit){
        hit.count++;
        hit.sources.add(c.sourceName);
        if(p.length>hit.label.length) hit.label=p;
      }else{
        list.push({key,label:p,count:1,sources:new Set([c.sourceName]),weight:c.weight});
      }
    }
  }
  return list.sort((a,b)=>b.sources.size-a.sources.size||b.count-a.count||b.weight-a.weight);
}
// 解析分层摘要的 JSON（容忍代码块 / 前后废话）
function parseSummaryJSON(text){
  let s=String(text||'').trim().replace(/^```(?:json)?/i,'').replace(/```$/,'').trim();
  const i=s.indexOf('{'),j=s.lastIndexOf('}');
  if(i>=0&&j>i) s=s.slice(i,j+1);
  try{
    const o=JSON.parse(s);
    return {
      summary:String(o.summary||'').trim().slice(0,400),
      points:(Array.isArray(o.points)?o.points:[]).map(x=>String(x||'').trim()).filter(Boolean).slice(0,8),
      score:String(o.score||'').trim().slice(0,60)
    };
  }catch(e){}
  const points=[];let summary='';
  for(const line of s.split(/\r?\n/)){
    const t=line.trim();
    if(!t) continue;
    const p=t.match(/^[-*•\d.、)\s]+(.+)$/);
    if(p&&t.length<=60) points.push(p[1].trim());
    else if(!summary) summary=t;
  }
  return {summary:summary.slice(0,240),points:points.slice(0,8),score:''};
}
// 并发受限的 map（摘要调用最多 2 个并发）
async function mapLimit(items,limit,fn){
  const out=new Array(items.length);let idx=0;
  const workers=Array.from({length:Math.min(limit,items.length)},async()=>{
    while(true){
      const i=idx++;
      if(i>=items.length) return;
      out[i]=await fn(items[i],i);
    }
  });
  await Promise.all(workers);
  return out;
}
// 分层摘要：单块 → 核心考点 + 精简摘要
async function summarizeChunk(c){
  const prompt=`你是备考资料整理助手。下面是一份资料的片段，请提炼核心考点，供后续生成备考方案使用。\n\n来源：${c.sourceName}（优先级 ${c.weight}：${c.label}）\n片段：第 ${c.index+1}/${c.total} 段\n\n${c.text}\n\n只输出一个 JSON 对象，不要代码块、不要解释：\n{"summary":"不超过 180 字的干货摘要","points":["考点1","考点2"],"score":"若有分值占比就写，没有写空字符串"}\n要求：points 最多 8 条，每条不超过 30 字，尽量保留资料原词。`;
  const res=await callAIWithMessages([{role:'user',content:[{type:'text',text:prompt}]}]);
  if(res.ok){
    const o=parseSummaryJSON(res.text);
    if(o.summary||o.points.length) return o;
  }
  return {summary:String(c.text||'').slice(0,240),points:[],score:'',failed:true,error:res.error||''};
}
// 分段太多时按权重抽样，保证每段仍不超过 2000 字、摘要调用不超过 20 次
function sampleChunks(chunks,max){
  if(chunks.length<=max) return {chunks:chunks.slice(),dropped:0};
  const bySrc=new Map();
  for(const c of chunks){
    if(!bySrc.has(c.sourceName)) bySrc.set(c.sourceName,[]);
    bySrc.get(c.sourceName).push(c);
  }
  const srcs=[...bySrc.entries()].map(([name,arr])=>({name,arr,weight:arr[0].weight}));
  const totalW=srcs.reduce((s,x)=>s+x.weight*x.arr.length,0)||1;
  let picked=[];
  for(const s of srcs){
    let quota=Math.max(1,Math.round(max*(s.weight*s.arr.length)/totalW));
    quota=Math.min(quota,s.arr.length);
    const step=s.arr.length/quota;
    for(let i=0;i<quota;i++) picked.push(s.arr[Math.min(s.arr.length-1,Math.floor(i*step))]);
  }
  picked.sort((a,b)=>a.order-b.order);
  if(picked.length>max) picked.length=max;
  const kept=new Set(picked);
  const dropped=chunks.filter(c=>!kept.has(c)).length;
  const perSrc={},idx={};
  for(const c of picked){ perSrc[c.sourceName]=(perSrc[c.sourceName]||0)+1; }
  for(const c of picked){
    idx[c.sourceName]=idx[c.sourceName]||0;
    c.index=idx[c.sourceName]++;
    c.total=perSrc[c.sourceName];
  }
  return {chunks:picked,dropped};
}
// 组装最终 Prompt：资料清单 + 加权摘要 + 重合考点 + 输出要求
function composePipelinePrompt(typeTitle,userPrompt,sources,chunks,opt){
  const includeText=!!(opt&&opt.includeText);
  const maxChars=(opt&&opt.maxChars)||0;
  const overlap=mergePoints(chunks).filter(x=>x.sources.size>=2).slice(0,12);
  const srcLines=sources.map(s=>`- [优先级${s.weight} · ${s.label}] ${s.name}：${s.chars} 字`).join('\n');
  const body=chunks.map(c=>{
    let t=includeText?(c.text||''):(c.summary||'');
    if(maxChars&&t.length>maxChars) t=t.slice(0,maxChars)+'…';
    const head=`【${c.sourceName} · ${c.index+1}/${c.total}${includeText?'':' · 摘要'}】`;
    const score=(!includeText&&c.score)?`\n分值占比：${c.score}`:'';
    return `${head}${score}\n${t}`;
  }).join('\n\n');
  const overlapText=overlap.length?`\n【多资料重合考点（出现在 ≥2 份资料，优先级最高）】\n`
    +overlap.map((p,i)=>`${i+1}. ${p.label}（${p.sources.size} 份资料）`).join('\n')+'\n':'';
  return `你是「期末急救包」的备考助手。请基于下面整理好的资料，完成「${typeTitle}」。\n\n我的要求：${userPrompt}\n\n【资料清单（按优先级加权）】\n${srcLines}\n${overlapText}\n【${includeText?'资料原文（已清洗，按优先级排序）':'分层摘要'}】\n${body}\n\n【输出要求】\n1. 多资料重合的考点必须放在最前面，并标注「重合·必考」。\n2. 资料优先级：历年真题(4) > 课件/讲义(3) > 笔记(2) > 截图(1)；时间有限时优先覆盖高优先级资料。\n3. 不要编造资料里没有的章节或题目；资料不足的地方明确写「资料未覆盖」。\n4. 直接输出结果，不要解释你的处理过程。`;
}
// 摘要仍超预算时按模式压缩：全面=保留段数压摘要；长度优先=先砍低优先级段
function fitPipelinePrompt(typeTitle,userPrompt,sources,chunks,budget,mode){
  const use=chunks.slice();
  const order=new Map(use.map((c,i)=>[c,i]));
  use.sort((a,b)=>b.weight-a.weight||order.get(a)-order.get(b));
  let limit=mode==='compact'?240:1200;
  let text=composePipelinePrompt(typeTitle,userPrompt,sources,use,{maxChars:limit});
  let guard=0;
  while(estimateTokens(text)>budget&&limit>120&&guard++<8){
    limit=Math.max(100,Math.floor(limit*0.7));
    text=composePipelinePrompt(typeTitle,userPrompt,sources,use,{maxChars:limit});
  }
  while(estimateTokens(text)>budget&&use.length>1){
    use.pop();
    text=composePipelinePrompt(typeTitle,userPrompt,sources,use,{maxChars:limit});
  }
  use.sort((a,b)=>order.get(a)-order.get(b));
  return {text,chunks:use,dropped:chunks.length-use.length>0};
}
// 超限时的两个模式（应用内轻量弹窗，不依赖面板体系）
function askBudgetMode(info){
  return new Promise(resolve=>{
    const wrap=document.createElement('div');
    wrap.className='budget-modal';
    wrap.innerHTML=`<div class="bm-card">
      <div class="bm-title">资料较多，请选择处理方式</div>
      <div class="bm-desc">原始资料约 <b>${Math.round(info.rawTok/1000)}k</b> tokens，当前模型单次可安全处理约 <b>${Math.round(info.budget/1000)}k</b> tokens（${info.files} 份素材 / ${info.chunks} 段）。</div>
      <div class="bm-actions">
        <button data-m="compact"><b>优先控制长度</b><span>只保留高优先级资料与核心考点，更快更省</span></button>
        <button data-m="full" class="primary"><b>优先保证全面</b><span>保留全部资料的分层摘要，细节更完整</span></button>
      </div>
      <div class="bm-foot">点空白处默认「保证全面」</div>
    </div>`;
    document.body.appendChild(wrap);
    let done=false;
    const finish=m=>{ if(done)return; done=true; wrap.remove(); document.removeEventListener('keydown',onKey); resolve(m); };
    const onKey=e=>{ if(e.key==='Escape') finish('full'); };
    wrap.addEventListener('click',e=>{
      if(e.target===wrap) return finish('full');
      const b=e.target.closest('button[data-m]');
      if(b) finish(b.dataset.m);
    });
    document.addEventListener('keydown',onKey);
  });
}
// 节点上的三步进度（不重建 DOM，避免闪烁）
function setGenStage(n,label,pct){
  n.genStage=String(label||'');
  n.genProgress=Math.max(0,Math.min(1,Number(pct)||0));
  const el=nodesEl.querySelector(`[data-id="${n.id}"]`);
  if(!el){ renderNodes(); return; }
  el.classList.add('generating');
  el.style.setProperty('--gen-progress',(n.genProgress*100).toFixed(0)+'%');
  const foot=el.querySelector('.n-foot>span');
  if(foot&&n.genStage) foot.textContent=n.genStage;
}
// 主流程：返回 {ok,text,meta,toast} 或 {ok:false,error}
async function runMaterialPipeline(n,prompt,media,typeTitle,input){
  // 未配置 AI 时不浪费本地 OCR，直接走原链路触发 NO_CONFIG 兜底
  if(!(await aiReady())) return await callAI(prompt,media,typeTitle);

  const sources=[],chunks=[],notes=[],keepImages=[],seenSig=new Set();
  let order=0;

  // ── 第 0 步：优先使用上游已有文本（转换结果 / 生成结果 / 文本笔记），避免重复 OCR ──
  for(const t of ((input&&input.texts)||[])){
    if(!t.content)continue;
    sources.push({name:t.source||'上游结果',weight:t.weight||2,label:t.label||'上游文本',chars:t.content.length});
    const parts=chunkText(t.content);
    parts.forEach((txt,k)=>chunks.push({
      sourceName:t.source||'上游结果',weight:t.weight||2,label:t.label||'上游文本',
      index:k,total:parts.length,text:txt,summary:'',points:[],score:'',order:order++
    }));
  }

  // ── 第 1 步：资料拆解 ──
  for(let i=0;i<media.length;i++){
    const m=media[i];
    const short=(m.name&&m.name.length>18)?m.name.slice(0,17)+'…':(m.name||'素材');
    setGenStage(n,`第1步 · 资料拆解 ${i+1}/${media.length} · ${short}`,0.04+0.30*(i/media.length));
    const pri=materialPriority(m);
    const text=await extractMaterialText(
      m,
      (mm,msg)=>notes.push((mm.name||'素材')+'：'+msg),
      msg=>setGenStage(n,`第1步 · ${msg}`,0.04+0.30*(i/media.length))
    );
    if(!text){
      if(/^image\//.test(m.mime||'')||/^data:image\//.test(m.dataURL||'')) keepImages.push(m);
      else notes.push((m.name||'素材')+'：未提取到文字');
      continue;
    }
    const sig=text.replace(/\s/g,'');
    if(sig&&seenSig.has(sig)){ notes.push((m.name||'素材')+'：与已有资料内容完全相同，已跳过'); continue; }
    if(sig) seenSig.add(sig);
    sources.push({name:m.name||'素材',weight:pri.w,label:pri.label,chars:text.length});
    const parts=chunkText(text);
    parts.forEach((t,k)=>chunks.push({
      sourceName:m.name||'素材',weight:pri.w,label:pri.label,
      index:k,total:parts.length,text:t,summary:'',points:[],score:'',order:order++
    }));
  }
  setGenStage(n,'第1步 · 资料拆解完成',0.36);

  if(!chunks.length){
    if(keepImages.length){
      setGenStage(n,'第3步 · 汇总生成（图片直投）',0.7);
      const r=await callAI(prompt,keepImages,typeTitle);
      return r.ok?{...r,meta:'AI 生成 · 图片直投 '+keepImages.length+' 张',toast:'已生成（图片直投）'}:r;
    }
    setGenStage(n,'第3步 · 汇总生成',0.7);
    const r=await callAI(prompt,[],typeTitle);
    return r.ok?{...r,meta:'AI 生成 · 无可用文字素材'}:r;
  }

  const budget=aiInputBudget();
  const rawText=composePipelinePrompt(typeTitle,prompt,sources,chunks,{includeText:true});
  const rawTok=estimateTokens(rawText);
  let usedSummary=false,usedChunks=chunks,mode='auto',overlapCount=0,finalText=rawText;

  // ── 第 2 步：超限才做分层摘要 ──
  if(rawTok>budget){
    usedSummary=true;
    mode=await askBudgetMode({rawTok,budget,files:media.length,chunks:chunks.length});
    const sampled=sampleChunks(chunks,PIPE_MAX_SUMMARIES);
    const work=sampled.chunks;
    setGenStage(n,`第2步 · 分层摘要 0/${work.length}`,0.4);
    let done=0;
    const results=await mapLimit(work,2,async c=>{
      const r=await summarizeChunk(c);
      done++;
      setGenStage(n,`第2步 · 分层摘要 ${done}/${work.length}`,0.4+0.32*(done/work.length));
      return r;
    });
    work.forEach((c,i)=>{
      const r=results[i]||{};
      c.summary=r.summary||c.text.slice(0,240);
      c.points=r.points||[];
      c.score=r.score||'';
      c.failed=!!r.failed;
    });
    const fitted=fitPipelinePrompt(typeTitle,prompt,sources,work,budget,mode);
    finalText=fitted.text;
    usedChunks=fitted.chunks;
    overlapCount=mergePoints(usedChunks).filter(x=>x.sources.size>=2).length;
    if(sampled.dropped) notes.push('资料较多，已按权重抽样 '+work.length+' 段（跳过 '+sampled.dropped+' 段）');
    if(fitted.dropped) notes.push('已按「'+(mode==='compact'?'控制长度':'保证全面')+'」压缩摘要');
  }else{
    setGenStage(n,'第2步 · 分层摘要（资料未超限，跳过）',0.62);
  }

  // ── 第 3 步：汇总生成 ──
  setGenStage(n,'第3步 · 汇总生成',0.78);
  const content=[{type:'text',text:finalText}];
  for(const m of keepImages){
    if(!m.dataURL) continue;
    content.push({type:'text',text:'资料图片：'+m.name});
    content.push({type:'image_url',image_url:{url:m.dataURL,detail:'high'}});
  }
  const res=await callAIWithMessages([{role:'user',content}]);
  if(!res.ok) return res;
  const meta=['AI 生成',media.length+' 份素材',usedSummary?('摘要 '+usedChunks.length+' 段'):'全文直投'];
  if(overlapCount) meta.push('重合考点 '+overlapCount+' 处');
  if(notes.length) meta.push('提示 '+notes.length+' 条');
  return {...res,meta:meta.join(' · '),toast:'已生成结果节点 · '+meta.slice(1).join(' · '),
    pipeline:{sourceCount:media.length,chunks:usedChunks.length,usedSummary,overlap:overlapCount,mode}};
}
// 组装 OpenAI 兼容 messages（文本 + 图片/PDF 多模态）
function buildAIMessages(prompt,media,typeTitle){
  const parts=[{type:'text',text:`你是「期末急救包」的备考助手。请基于我提供的资料，完成「${typeTitle}」任务。\n\n我的要求：${prompt}`}];
  for(const m of media){
    if(!m.dataURL)continue;
    if(/^image\//.test(m.mime)||/data:image\//.test(m.dataURL)){
      parts.push({type:'text',text:`资料图片：${m.name}`});
      parts.push({type:'image_url',image_url:{url:m.dataURL,detail:'high'}});
    }else if(/pdf/.test(m.mime)||/\.pdf$/i.test(m.name)||/data:application\/pdf/.test(m.dataURL)){
      parts.push({type:'text',text:`[PDF 文件：${m.name}]（原型阶段以文件名与元数据作为上下文；后续可接入文档解析）`});
    }else{
      parts.push({type:'text',text:`资料：${m.name}`});
    }
  }
  return [{role:'user',content:parts}];
}
// 调用 AI 接口；返回 {ok,text,error}
async function callAI(prompt,media,typeTitle){
  return callAIWithMessages(buildAIMessages(prompt,media,typeTitle));
}
// 直接发 messages（流水线的摘要 / 汇总复用同一条后端代理链路）
async function callAIWithMessages(messages){
  // 云端纯浏览器版：不经过任何服务器，用户自己的 Key 直连服务商
  if(CLOUD_MODE) return callAIDirect(messages);
  // 1) 优先走本机后端：密钥只存在后端，不经过浏览器
  try{
    const resp=await fetch(backendUrl()+'/api/ai/chat',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ messages })
    });
    const d=await resp.json().catch(()=>({}));
    if(resp.ok){
      const text=d?.choices?.[0]?.message?.content||'';
      if(text) return {ok:true,text,raw:d,via:'backend'};
      return {ok:false,error:'EMPTY'};
    }
    if(d&&d.error==='NO_CONFIG'){
      // 后端没配 → 尝试浏览器直连兜底
    }else{
      const t=d&&(d.detail||d.message||(typeof d.error==='string'?d.error:''))||'';
      return {ok:false,error:t||('HTTP '+resp.status),via:'backend'};
    }
  }catch(e){
    // 后端没运行 → 浏览器直连兜底
  }
  return callAIDirect(messages);
}
// 兜底：浏览器直连 AI 接口（后端不可用时）
async function callAIDirect(messages){
  const cfg=state.cfg||{};
  if(!cfg.key||!cfg.base) return {ok:false,error:'NO_CONFIG'};
  const url=String(cfg.base).replace(/\/$/,'')+'/chat/completions';
  try{
    const model=cfg.model||'deepseek-chat';
    const payload={ model, messages };
    const isNewSeries=/^(gpt-5|gpt-6|o1|o3|o4)/i.test(model);
    if(!isNewSeries) payload.temperature=cfg.temp??0.7;
    if(cfg.maxtok){ if(isNewSeries) payload.max_completion_tokens=cfg.maxtok; else payload.max_tokens=cfg.maxtok; }
    const resp=await fetch(url,{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.key},
      body:JSON.stringify(payload)
    });
    if(!resp.ok){ let d=''; try{ d=(await resp.json())?.error?.message||''; }catch(e){} return {ok:false,error:'HTTP '+resp.status+' '+d}; }
    const data=await resp.json();
    const text=data?.choices?.[0]?.message?.content||'';
    if(!text) return {ok:false,error:'EMPTY'};
    return {ok:true,text,raw:data,via:'direct'};
  }catch(e){ return {ok:false,error:String(e&&e.message||e)}; }
}
// 把 AI 返回的文本解析成 summary + list
function parseAIResult(text){
  const lines=String(text).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const list=[];
  let summary='';
  for(const line of lines){
    const m=line.match(/^[-*•\d.、)]+\s*(.+)$/);
    if(m) list.push(m[1]);
    else if(!summary) summary=line;
    else list.push(line);
  }
  if(!summary) summary=lines[0]||'已生成内容';
  return {summary,list:list.length?list:['详见生成内容']};
}

// 在当前节点右侧创建"生成结果"节点
// 新节点只写标准输出 node.output（v104），旧字段不再写入
function createResultNode(src,content,meta,opts){
  opts=opts||{};
  const t=NODE_TYPES[src.type]||NODE_TYPES.strategy;
  const w=300,h=210;
  const pos=avoidOverlap(src.x+src.w+180,src.y+12,w,h);
  const files=(opts.files)?opts.files.slice():((src.promptAssets||[]).map(id=>{
    const a=getAsset(id); return a?{assetId:a.id,name:a.name,size:a.size||'',type:a.type||'image'}:null;
  }).filter(Boolean));
  const finishAt=Date.now();
  const isMarkdown=!!opts.mdResult;
  const qo=opts.quizOutput||null;
  const output=qo
    ? {type:'quiz',
       quiz:{
         bank:qo.bank,
         htmlPath:qo.saved?(QUIZ_DIR+'/'+qo.saved.html):(qo.htmlPath||''),
         jsonPath:qo.saved?(QUIZ_DIR+'/'+qo.saved.json):(qo.jsonPath||''),
         count:(qo.bank&&qo.bank.questions?qo.bank.questions.length:0),
         typeStats:quizTypeStats(qo.bank),
         difficultyStats:quizDifficultyStats(qo.bank),
         invalidCount:qo.invalidCount||0,
         pipelineMode:qo.pipelineMode||''
       },
       rawText:String(opts.rawText||''),finishAt}
    : isMarkdown
    ? {type:'markdown',mdText:String(opts.mdText!==undefined?opts.mdText:((content&&content.summary)||'')),
       pages:opts.pages||null,sourceFileIds:opts.sourceFileIds||[],engine:opts.engine||'',
       options:opts.convertOptions||{},finishAt}
    : {type:'analysis',summary:String((content&&content.summary)||''),
       points:((content&&content.list)||[]).map(x=>typeof x==='object'
         ? {title:String(x.title||''),content:String(x.content||'')}
         : {title:'',content:String(x)}),
       meta:{label:meta||'',...(opts.pipelineMeta||{})},
       rawText:String(opts.rawText||''),finishAt};
  const r={
    id:uid(), type:opts.type||src.type, name:opts.name||((src.name||t.title)+' · 结果'),
    x:pos.x, y:pos.y, w, h, status:'done',
    output, files, prompt:src.prompt||'', usedPrompt:src.prompt||'', createdAt:finishAt
  };
  state.nodes.push(r);
  // 源节点 → 结果节点，引用连线
  state.links.push({id:uid(),from:src.id,to:r.id,ref:true});
  state.selected=new Set([r.id]);
  commit(); renderAll(); renderMinimap();
  return r;
}

/* ============ 题库：模板模式（v97） ============
   模板在 题库模版/code.html（只读，不修改）；
   每次生成把「默认题库 + AI 生成的 JSON」注入模板副本，
   同时输出一份标准 JSON，统一放到 生成题库/ 目录。 */
const QUIZ_DIR='生成题库';
const QUIZ_TEMPLATE_URL='/题库模版/code.html';
let quizTplPromise=null;

function quizPromptFor(n,extra){
  const isSpeed=n.type==='speedQuiz';
  const scope=isSpeed
    ? '做成「速刷题库」：10~15 道，以单选、判断为主，可少量多选；难度由易到难，覆盖高频考点。'
    : '做成「练习题库」：按章节/模块编排，每章 6~10 道，覆盖单选、多选、判断、填空、简答，题目后附详细解析。';
  return `请基于我提供的资料，${scope}\n\n`
    +`【输出格式：只输出一行紧凑 JSON，不要空格/换行缩进，不要代码块标记，不要任何解释或开场白】\n`
    +`{"title":"题库名称","subject":"科目（可空）","chapter":"章节（可空）","difficulty":2,"questions":[\n`
    +`{"type":"single","q":"题干","opts":["选项1","选项2","选项3","选项4"],"ans":0,"exp":"解析","point":"考点","difficulty":2},\n`
    +`{"type":"multiple","q":"题干","opts":["选项1","选项2","选项3","选项4"],"ans":[0,2],"exp":"解析","point":"考点"},\n`
    +`{"type":"judge","q":"陈述句","ans":true,"exp":"解析"},\n`
    +`{"type":"fill","q":"题干，空格用 ____ 表示","ans":"答案","exp":"解析"},\n`
    +`{"type":"essay","q":"简答题干","ans":"参考答案","exp":"解析"}]}\n\n`
    +`【字段与取值（必须严格遵守）】\n`
    +`1. 字段名只能是这些短名：type / q / opts / ans / exp / point / difficulty；不要自造字段。\n`
    +`2. type 只能是 single / multiple / judge / fill / essay 之一。\n`
    +`3. single：ans 为选项下标（从 0 开始的数字）；multiple：ans 为下标数组（如 [0,2]）；judge：ans 为 true / false；fill / essay：ans 为文本（多空时用数组）。\n`
    +`4. single / multiple 必须给 opts（至少 2 个），选项不要自带 A/B/C/D 前缀。\n`
    +`5. fill 题干里的每个 ____ 对应一个答案；多空时 ans 用数组，顺序与空格一致。\n`
    +`6. difficulty 为 1~5 的整数；exp / point 没有内容时也要给空字符串。\n`
    +`7. 题干、选项、解析里如需引号，必须转义为 \\"；不要出现注释、尾逗号、单引号。\n`
    +`8. 题量底线：速刷题库至少 8 题，练习题库至少 6 题；questions 不能为空。\n`
    +`9. 资料不足时用该科目的通用基础知识补足，但不得编造资料里没有的章节名。\n`
    +(extra?`\n【用户额外要求】\n${extra}`:'');
}
// 从 AI 输出里截取第一个完整 JSON 对象/数组（容忍代码块、前后废话、尾逗号）
function extractQuizJSON(text){
  let raw=String(text||'').replace(/^\uFEFF/,'').trim();
  if(!raw) return '';
  const fence=raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if(fence) raw=fence[1].trim();
  const start=raw.search(/[{[]/);
  if(start<0) return '';
  let depth=0,inStr=false,esc=false;
  for(let i=start;i<raw.length;i++){
    const c=raw[i];
    if(inStr){
      if(esc) esc=false;
      else if(c==='\\') esc=true;
      else if(c==='"') inStr=false;
      continue;
    }
    if(c==='"'){ inStr=true; continue; }
    if(c==='{'||c==='[') depth++;
    else if(c==='}'||c===']'){
      depth--;
      if(depth===0) return raw.slice(start,i+1).replace(/,\s*([}\]])/g,'$1');
    }
  }
  return raw.slice(start).replace(/,\s*([}\]])/g,'$1');
}
const QUIZ_TYPE_ALIAS={
  single:['single','radio','单选','单选题','单项选择'],
  multiple:['multiple','multi','checkbox','多选','多选题','多项选择'],
  judge:['judge','truefalse','tf','判断','判断题','对错题'],
  fill:['fill','blank','填空','填空题'],
  essay:['essay','short','简答','简答题','问答','问答题']
};
function normalizeQuizType(t){
  const s=String(t||'').trim().toLowerCase();
  for(const [k,list] of Object.entries(QUIZ_TYPE_ALIAS)) if(list.includes(s)) return k;
  return '';
}
function stripOptPrefix(s){ return String(s??'').replace(/^\s*[A-Ha-h][\.、\)）:：]\s*/,'').trim(); }
function quizAnsIndex(v,opts){
  if(typeof v==='number') return Number.isInteger(v)?v:-1;
  const s=String(v??'').trim();
  if(/^[A-Ha-h]$/.test(s)) return s.toUpperCase().charCodeAt(0)-65;
  if(/^\d+$/.test(s)) return Number(s);
  const target=stripOptPrefix(s);
  return (opts||[]).findIndex(o=>stripOptPrefix(o)===target);
}
function quizAnsBool(v){
  if(typeof v==='boolean') return v;
  const s=String(v??'').trim().toLowerCase();
  if(['true','t','1','对','正确','是','√','yes'].includes(s)) return true;
  if(['false','f','0','错','错误','否','×','no'].includes(s)) return false;
  return null;
}
function normalizeQuizQuestion(raw,i,errors,invalid){
  const tag=`第 ${i+1} 题`;
  const fail=reason=>{
    errors.push(tag+'：'+reason);
    if(invalid) invalid.push({index:i+1,reason,tag});
    return null;
  };
  if(!raw||typeof raw!=='object'||Array.isArray(raw)) return fail('不是合法的题目对象');
  const type=normalizeQuizType(raw.type);
  if(!type) return fail(`不支持的题型「${raw.type??''}」（只能是 single/multiple/judge/fill/essay）`);
  const q=String(raw.q??raw.question??raw.stem??'').trim();
  if(!q) return fail('缺少题干 q');
  const ansRaw=(raw.ans!==undefined)?raw.ans:raw.answer;
  if(ansRaw===undefined||ansRaw===null||ansRaw==='') return fail('缺少答案 ans');
  const out={
    id:raw.id??`q_${i+1}`, type, q,
    exp:String(raw.exp??raw.explain??raw.explanation??'').trim(),
    point:String(raw.point??raw.knowledge??'').trim(),
    difficulty:clamp(Math.round(Number(raw.difficulty)||2),1,5)
  };
  if(type==='single'||type==='multiple'){
    let opts=raw.opts??raw.options??raw.choices;
    if(!Array.isArray(opts)||opts.length<2) return fail('选择题需要至少 2 个 opts');
    opts=opts.map(o=>String(o&&typeof o==='object'?(o.text??o.label??''):o));
    if(type==='single'){
      const idx=quizAnsIndex(ansRaw,opts);
      if(!Number.isInteger(idx)||idx<0||idx>=opts.length) return fail('单选 ans 应为选项下标（0 开始的数字）');
      out.opts=opts; out.ans=idx;
    }else{
      let arr=Array.isArray(ansRaw)?ansRaw:String(ansRaw).split(/[,，、;；\s]+/).filter(Boolean);
      arr=arr.map(x=>quizAnsIndex(x,opts)).filter(n=>Number.isInteger(n)&&n>=0&&n<opts.length);
      arr=[...new Set(arr)].sort((a,b)=>a-b);
      if(!arr.length) return fail('多选 ans 应为选项下标数组');
      out.opts=opts; out.ans=arr;
    }
  }else if(type==='judge'){
    const b=quizAnsBool(ansRaw);
    if(b===null) return fail('判断题 ans 必须为 true/false');
    out.ans=b;
  }else if(type==='fill'){
    const blanks=(q.match(/_{2,}/g)||[]).length;
    if(Array.isArray(ansRaw)){
      const arr=ansRaw.map(x=>String(x));
      out.ans=(blanks===1&&arr.length>=1)?arr[0]:arr;
    }else{
      const s=String(ansRaw);
      out.ans=(blanks>1&&/[|｜]/.test(s))?s.split(/[|｜]/).map(x=>x.trim()):s;
    }
  }else{
    out.ans=String(ansRaw);
  }
  return out;
}
function normalizeQuizBank(input,fallbackTitle){
  if(input===undefined||input===null) return {ok:false,errors:['没有可导入的题库内容'],invalid:[]};
  if(typeof input!=='object') return {ok:false,errors:['题库结构不合法：顶层应为 JSON 对象（或题目数组）'],invalid:[]};
  if(!Array.isArray(input)){
    if(input.bank&&typeof input.bank==='object') input=input.bank;
    else if(input.data&&typeof input.data==='object'&&!Array.isArray(input.data)) input=input.data;
  }
  let list=[], meta={};
  if(Array.isArray(input)) list=input;
  else if(input&&typeof input==='object'){
    const q=input.questions??input.items;
    if(Array.isArray(q)) list=q;
    else if(q&&typeof q==='object') list=Object.values(q);
    meta={title:input.title,subject:input.subject,chapter:input.chapter,difficulty:input.difficulty};
  }
  if(!Array.isArray(list)) return {ok:false,errors:['没有找到 questions 数组（顶层需包含 questions）'],invalid:[]};
  const errors=[],invalid=[],questions=[];
  list.forEach((it,i)=>{ const q=normalizeQuizQuestion(it,i,errors,invalid); if(q) questions.push(q); });
  if(!questions.length) return {ok:false,errors:errors.length?errors:['没有可导入的题目'],invalid};
  const seen=new Set();
  questions.forEach((q,i)=>{ let id=String(q.id); while(seen.has(id)) id=`${id}_${i}`; seen.add(id); q.id=id; });
  return {ok:true,errors,invalid,bank:{
    title:String(meta.title||fallbackTitle||'未命名题库').trim(),
    subject:String(meta.subject||'').trim(),
    chapter:String(meta.chapter||'').trim(),
    difficulty:clamp(Math.round(Number(meta.difficulty)||2),1,5),
    questions
  }};
}
function parseQuizBankText(text,fallbackTitle){
  const src=String(text||'').trim();
  if(!src) return {ok:false,errors:['AI 没有返回内容'],invalid:[]};
  // 前置结构合法性检查：先确认内容里确实有 JSON 对象/数组
  if(!/[{[][\s\S]*[}\]]/.test(src)) return {ok:false,errors:['没有识别到 JSON：内容应以 { 开头、以 } 结尾'],invalid:[]};
  const raw=extractQuizJSON(src);
  if(!raw) return {ok:false,errors:['没有识别到 JSON：内容应以 { 开头、以 } 结尾'],invalid:[]};
  let data;
  try{ data=JSON.parse(raw); }
  catch(e){
    const msg=String(e&&e.message||e);
    let line=0;
    const m=/line (\d+)/i.exec(msg);
    if(m) line=Number(m[1]);
    if(!line){ const p=/position (\d+)/i.exec(msg); if(p) line=raw.slice(0,Number(p[1])).split('\n').length; }
    const hint=/unexpected|expected|end of input/i.test(msg)?'常见原因：缺少逗号、引号未闭合、尾逗号或括号不匹配':'';
    return {ok:false,errors:[(line?`第 ${line} 行附近 JSON 格式不正确`:'JSON 格式不正确')+(hint?'（'+hint+'）':'')],invalid:[]};
  }
  return normalizeQuizBank(data,fallbackTitle);
}
// 第一次输出为空 / 解析失败时，用一次纯文本请求让它补齐（不重复 OCR）
async function retryQuizBank(n,rawText,firstErrors){
  const extra=promptIsEdited(n)?(n.prompt||'').trim():'';
  const fix=`你上一次输出的题库 JSON 不可用（${(firstErrors||[]).slice(0,2).join('；')||'questions 为空'}）。\n`
    +`请重新生成一份完整、可直接导入的题库，主题：${n.name||'题库'}。${extra?'\n用户要求：'+extra:''}\n`
    +`必须至少 5 道题；只输出一行紧凑 JSON，不要代码块标记或解释，结构：{"title":"题库名","subject":"","chapter":"","difficulty":2,"questions":[...]}。\n`
    +`字段只用短名 type/q/opts/ans/exp/point/difficulty；题型只能是 single/multiple/judge/fill/essay；单选 ans 用选项下标（从 0 开始），多选 ans 用下标数组，判断 ans 用 true/false；选择题必须给 opts。\n`
    +`优先使用资料内容；资料不足时用该科目的通用基础知识补足。\n`
    +(rawText?`\n上一次输出（仅供参考）：\n${String(rawText).slice(0,3000)}`:'');
  setGenStage(n,'题库为空，正在补生成',0.88);
  const res=await callAIWithMessages([{role:'user',content:[{type:'text',text:fix}]}]);
  if(!res.ok) return null;
  return parseQuizBankText(res.text,n.name||'题库');
}
const QUIZ_TYPE_LABELS={single:'单选',multiple:'多选',judge:'判断',fill:'填空',essay:'简答'};
function quizTypeStats(bank){
  const stats={};
  ((bank&&bank.questions)||[]).forEach(q=>{ if(q&&q.type) stats[q.type]=(stats[q.type]||0)+1; });
  return stats;
}
function quizDifficultyStats(bank){
  const stats={};
  ((bank&&bank.questions)||[]).forEach(q=>{ const d=clamp(Math.round(Number(q&&q.difficulty)||2),1,5); stats[d]=(stats[d]||0)+1; });
  return stats;
}
function quizTypeStatsText(stats){
  return Object.keys(QUIZ_TYPE_LABELS).filter(k=>stats&&stats[k]).map(k=>QUIZ_TYPE_LABELS[k]+' '+stats[k]).join(' · ')||'—';
}
function quizDifficultyStatsText(stats){
  return [1,2,3,4,5].filter(d=>stats&&stats[d]).map(d=>'难度'+d+' '+stats[d]).join(' · ')||'—';
}
// 详情/卡片统一从 output.quiz 生成展示文案
function quizSummaryPoints(out){
  const q=(out&&out.quiz)||{};
  const bank=q.bank||{};
  const title=bank.title||'题库';
  const summary=`《${title}》，共 ${q.count||((bank.questions||[]).length)||0} 道题。`;
  const list=[
    `题型分布：${quizTypeStatsText(q.typeStats||quizTypeStats(bank))}`,
    `难度分布：${quizDifficultyStatsText(q.difficultyStats||quizDifficultyStats(bank))}`
  ];
  if(q.invalidCount) list.push(`含 ${q.invalidCount} 道异常题目已自动过滤`);
  if(q.htmlPath||q.jsonPath) list.push(`文件：${q.htmlPath||q.jsonPath}`);
  return {summary,list};
}
function quizResultContent(bank,saved){
  const dist=quizTypeStatsText(quizTypeStats(bank));
  const list=[`题型分布：${dist}`,`共 ${bank.questions.length} 道题`];
  if(saved){ list.push(`网页：${QUIZ_DIR}/${saved.html}`); list.push(`JSON：${QUIZ_DIR}/${saved.json}`); }
  return {summary:`已生成《${bank.title||'题库'}》，共 ${bank.questions.length} 道题。`,list};
}
function safeQuizBase(name){
  const s=String(name||'题库').replace(/\.(json|html?|md|txt)$/i,'').replace(/[\\/:*?"<>|]/g,'_').replace(/\s+/g,' ').trim();
  return (s||'题库').slice(0,60);
}
function quizFileUrl(path){
  return backendUrl()+'/'+String(path||'').split('/').map(encodeURIComponent).join('/');
}
// 打开 / 下载题库文件：统一读 output.quiz；文件缺失时用内存里的 bank 兜底导出
async function openQuizFile(n,kind){
  const out=getNodeOutput(n);
  if(!out||out.type!=='quiz') return;
  const q=out.quiz||{};
  const path=kind==='json'?q.jsonPath:q.htmlPath;
  if(path){
    if(kind==='json'){
      const a=document.createElement('a');
      a.href=quizFileUrl(path); a.download=String(path).split('/').pop();
      document.body.appendChild(a); a.click(); a.remove();
    }else{
      window.open(quizFileUrl(path),'_blank');
    }
    return;
  }
  // 云端纯浏览器版：现场生成刷题网页（不落盘、不上传）
  if(kind==='html'&&q.bank){
    try{
      const html=await quizTemplateHtml(q.bank);
      const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
      const w=window.open(url,'_blank');
      if(!w) toast('浏览器拦截了新窗口，请允许弹窗后重试');
      setTimeout(()=>URL.revokeObjectURL(url),120000);
    }catch(e){ toast('打开失败：'+String(e&&e.message||e)); }
    return;
  }
  if(kind==='json'&&q.bank){
    downloadQuizJSON(q.bank);
    return;
  }
  toast('题库文件尚未生成，请重新生成或导入');
}
// 标准 JSON 导出：文件名取题库标题，非法字符替换为下划线
function downloadQuizJSON(bank){
  const base=safeQuizBase(bank&&bank.title);
  const blob=new Blob([JSON.stringify(bank,null,2)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url; a.download=base+'.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
  toast('已导出 '+base+'.json');
}
// 把标准题库写进节点的 output.quiz（生成 / 导入共用）
async function applyBankToQuizNode(n,bank,opts){
  opts=opts||{};
  let saved=null,saveErr='';
  try{ saved=await saveQuizFiles(n,bank); }
  catch(e){ saveErr=String(e&&e.message||e); }
  n.output={
    type:'quiz',
    quiz:{
      bank,
      htmlPath:(saved&&!saved.clientOnly)?(QUIZ_DIR+'/'+saved.html):'',
      jsonPath:(saved&&!saved.clientOnly)?(QUIZ_DIR+'/'+saved.json):'',
      count:bank.questions.length,
      typeStats:quizTypeStats(bank),
      difficultyStats:quizDifficultyStats(bank),
      invalidCount:opts.invalidCount||0,
      pipelineMode:opts.pipelineMode||''
    },
    rawText:String(opts.rawText||''),
    finishAt:Date.now()
  };
  n.status='done'; n.errorMsg='';
  n.quiz=undefined;      // 旧字段不再写入
  commit(); renderAll();
  return {saved,saveErr};
}

/* ============ 题库导入（v105） ============
   与 AI 生成共用 parseQuizBankText / normalizeQuizBank / saveQuizFiles */
const QUIZ_IMPORT_MAX=10*1024*1024;
const quizImportPanel=$('#quiz-import-panel');
let quizImportTarget=null;      // null = 全局导入（新建节点）
let quizImportParsed=null;
let quizImportFileName='';

function quizExampleBank(){
  return {
    title:'高等数学 · 微分中值定理（示例）',
    subject:'高等数学', chapter:'第三章', difficulty:2,
    questions:[
      {type:'single',q:'下列哪一项不是罗尔定理的条件？',opts:['闭区间上连续','开区间内可导','端点函数值相等','区间内二阶可导'],ans:3,exp:'罗尔定理只要求连续、可导、端点值相等，不要求二阶可导。',point:'罗尔定理',difficulty:2},
      {type:'multiple',q:'关于拉格朗日中值定理，正确的有？',opts:['存在 ξ 使 f\'(ξ)=(f(b)-f(a))/(b-a)','必须满足 f(a)=f(b)','它是罗尔定理的推广','要求函数在闭区间连续、开区间可导'],ans:[0,2,3],exp:'B 是罗尔定理的额外条件，不是拉格朗日定理的要求。',point:'拉格朗日中值定理',difficulty:3},
      {type:'judge',q:'罗尔定理是拉格朗日中值定理在 f(a)=f(b) 时的特例。',ans:true,exp:'端点值相等时，中值定理的结论退化为 f\'(ξ)=0。',point:'两定理关系',difficulty:1},
      {type:'fill',q:'拉格朗日中值定理中，f\'(ξ)=____。',ans:'(f(b)-f(a))/(b-a)',exp:'即区间上的平均变化率。',point:'公式',difficulty:2},
      {type:'essay',q:'简述罗尔定理与拉格朗日中值定理的联系与区别。',ans:'两者都要求闭区间连续、开区间可导；罗尔定理额外要求端点值相等，结论为存在导数为 0 的点；拉格朗日定理去掉端点相等条件，结论推广为导数等于平均变化率。',exp:'答出条件、结论与推广关系即可。',point:'定理关系',difficulty:4}
    ]
  };
}

function openQuizImport(nodeId,tab){
  quizImportTarget=nodeId||null;
  quizImportParsed=null;
  quizImportFileName='';
  if(!quizImportPanel) return;
  const ta=$('#qi-text'); if(ta) ta.value='';
  const sub=$('#qi-sub');
  if(sub) sub.textContent=quizImportTarget?'导入后替换当前题库节点的内容':'导入后会在画布中心新建一个题库节点';
  const pv=$('#qi-preview'); if(pv){ pv.innerHTML=''; pv.classList.add('hidden'); }
  const btn=$('#qi-confirm'); if(btn) btn.disabled=true;
  const err=$('#qi-errlist'); if(err) err.classList.add('hidden');
  setQuizImportTab(tab==='help'?'help':'import');
  quizImportPanel.classList.remove('hidden');
  if(tab!=='help') setTimeout(()=>{ if(ta) ta.focus(); },60);
}
function closeQuizImport(){
  if(!quizImportPanel) return;
  quizImportPanel.classList.add('hidden');
  quizImportParsed=null; quizImportTarget=null; quizImportFileName='';
}
function setQuizImportTab(tab){
  $$('.qi-tab',quizImportPanel).forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  $$('.qi-pane',quizImportPanel).forEach(p=>p.classList.toggle('hidden',p.dataset.pane!==tab));
}
// 把 parseQuizBankText 的报错整理成用户能看懂的列表
function quizImportErrorLines(res){
  const out=[];
  (res.errors||[]).slice(0,20).forEach(e=>out.push(String(e)));
  if(!out.length&&res.invalid&&res.invalid.length){
    res.invalid.slice(0,20).forEach(it=>out.push(`${it.tag||('第 '+it.index+' 题')}：${it.reason||'格式不正确'}`));
  }
  return out;
}
function renderQuizImportPreview(res){
  const box=$('#qi-preview'); if(!box) return;
  const confirmBtn=$('#qi-confirm');
  const errBtn=$('#qi-errlist');
  if(!res||!res.ok){
    const lines=res?quizImportErrorLines(res):['没有可校验的内容'];
    box.innerHTML=`<div class="qi-pv-title bad">校验未通过</div><ul class="qi-pv-list">`
      +lines.map(x=>`<li>${esc(x)}</li>`).join('')+`</ul>`
      +`<div class="qi-pv-tip">请按「格式说明」修正后重试；也可以只导入其中正确的题目。</div>`;
    box.classList.remove('hidden');
    if(confirmBtn) confirmBtn.disabled=true;
    if(errBtn) errBtn.classList.toggle('hidden',!(res&&res.invalid&&res.invalid.length));
    return;
  }
  const bank=res.bank;
  const bad=(res.invalid&&res.invalid.length)||0;
  box.innerHTML=`<div class="qi-pv-title ok">校验通过</div>`
    +`<div class="qi-pv-grid">`
    +`<div><b>题库标题</b><span>${esc(bank.title||'未命名题库')}</span></div>`
    +`<div><b>总题量</b><span>${bank.questions.length} 题</span></div>`
    +`<div><b>题型分布</b><span>${esc(quizTypeStatsText(quizTypeStats(bank)))}</span></div>`
    +`<div><b>难度分布</b><span>${esc(quizDifficultyStatsText(quizDifficultyStats(bank)))}</span></div>`
    +(bad?`<div class="bad"><b>异常题目</b><span>${bad} 题（已自动过滤）</span></div>`:'')
    +`</div>`
    +(bad?`<ul class="qi-pv-list">${res.invalid.slice(0,8).map(it=>`<li>${esc(it.tag+'：'+it.reason)}</li>`).join('')}</ul>`:'');
  box.classList.remove('hidden');
  if(confirmBtn) confirmBtn.disabled=false;
  if(errBtn) errBtn.classList.toggle('hidden',!bad);
}
function validateQuizImportText(text){
  const res=parseQuizBankText(text,'导入题库');
  quizImportParsed=res;
  renderQuizImportPreview(res);
  return res;
}
function quizImportSummaryText(res){
  const bad=(res.invalid&&res.invalid.length)||0;
  return `共识别 ${res.bank.questions.length+bad} 题，成功导入 ${res.bank.questions.length} 题`
    +(bad?`，${bad} 题格式异常`:'');
}
function ensureQuizImportNode(bank){
  if(quizImportTarget){
    const n=getNode(quizImportTarget);
    if(n) return n;
  }
  // 全局导入：在画布中心新建题库节点（与手动添加一致的字段）
  const n=addNode('speedQuiz',centerOfWorld());
  if(!n) return null;
  n.name=bank.title||'导入题库';
  n.quizMode='template';
  commit();
  return n;
}
async function quizImportConfirm(){
  const res=quizImportParsed;
  if(!res||!res.ok||!res.bank){ toast('请先校验题库内容'); return; }
  const confirmBtn=$('#qi-confirm'); if(confirmBtn) confirmBtn.disabled=true;
  const n=ensureQuizImportNode(res.bank);
  if(!n){ toast('创建题库节点失败'); if(confirmBtn) confirmBtn.disabled=false; return; }
  const bad=(res.invalid&&res.invalid.length)||0;
  const {saved,saveErr}=await applyBankToQuizNode(n,res.bank,{invalidCount:bad,rawText:quizImportFileName});
  quizImportParsed=null;
  closeQuizImport();
  openDetail(n.id);
  toast(saved
    ? ('已导入「'+res.bank.title+'」· '+quizImportSummaryText(res))
    : ('题库已导入，但文件保存失败：'+saveErr));
}
function downloadQuizErrorList(){
  const res=quizImportParsed; if(!res) return;
  const data={
    fileName:quizImportFileName||'粘贴内容',
    generatedAt:new Date().toISOString(),
    errors:(res.errors||[]),
    invalid:(res.invalid||[])
  };
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url; a.download='题库导入错误清单.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
  toast('已下载错误清单');
}
function downloadQuizTemplate(){
  downloadQuizJSON(quizExampleBank());
}
async function readQuizImportFile(file){
  if(!file) return;
  if(!/\.json$/i.test(file.name)&&!/json/i.test(file.type)){
    toast('请选择 .json 文件');
    return;
  }
  if(file.size>QUIZ_IMPORT_MAX){ toast('文件超过 10MB，请精简后再导入'); return; }
  quizImportFileName=file.name;
  const text=await file.text();
  const ta=$('#qi-text'); if(ta) ta.value=text;
  validateQuizImportText(text);
}
// 导入面板事件
if(quizImportPanel){
  $('.qi-close',quizImportPanel).addEventListener('click',closeQuizImport);
  quizImportPanel.addEventListener('pointerdown',e=>{ if(e.target===quizImportPanel) closeQuizImport(); });
  $$('.qi-tab',quizImportPanel).forEach(b=>b.addEventListener('click',()=>setQuizImportTab(b.dataset.tab)));
  const pick=$('#qi-pick'), qfile=$('#qi-file'), drop=$('#qi-drop');
  if(pick&&qfile) pick.addEventListener('click',()=>qfile.click());
  if(qfile) qfile.addEventListener('change',async e=>{ const f=(e.target.files||[])[0]; await readQuizImportFile(f); e.target.value=''; });
  if(drop){
    drop.addEventListener('dragover',e=>{ e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
    drop.addEventListener('drop',async e=>{
      e.preventDefault(); drop.classList.remove('over');
      const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
      await readQuizImportFile(f);
    });
  }
  const validateBtn=$('#qi-validate');
  if(validateBtn) validateBtn.addEventListener('click',()=>{
    const text=($('#qi-text')||{}).value||'';
    if(!text.trim()){ toast('请先粘贴 JSON 或拖入文件'); return; }
    quizImportFileName='粘贴内容';
    validateQuizImportText(text);
  });
  const confirmBtn=$('#qi-confirm');
  if(confirmBtn) confirmBtn.addEventListener('click',quizImportConfirm);
  const errBtn=$('#qi-errlist');
  if(errBtn) errBtn.addEventListener('click',downloadQuizErrorList);
  const tplBtn=$('#qi-template');
  if(tplBtn) tplBtn.addEventListener('click',downloadQuizTemplate);
}
let quizTplFallbackUsed=false;
// 发布包缺少「题库模版/」时的兜底：内置一个可用的简易刷题页，保证题库功能不中断
function quizFallbackTemplate(){
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">'
  +'<meta name="viewport" content="width=device-width,initial-scale=1"><title>刷题工作台</title>'
  +'<style>'
  +'*{box-sizing:border-box}body{margin:0;background:#0f1115;color:#e6e9ee;font:14px/1.65 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif}'
  +'.wrap{max-width:820px;margin:0 auto;padding:28px 18px 80px}'
  +'h1{font-size:22px;margin:0 0 6px}#meta{color:#93a09c;font-size:12px;margin-bottom:18px}'
  +'.q{background:#171a1f;border:1px solid #2a2f36;border-radius:12px;padding:16px 18px;margin-bottom:14px}'
  +'.qh{display:flex;align-items:center;gap:8px;margin-bottom:8px}'
  +'.no{width:24px;height:24px;border-radius:6px;background:#232830;color:#9fe3d5;display:flex;align-items:center;justify-content:center;font-size:12px}'
  +'.tp{font-size:11px;color:#93a09c;border:1px solid #2f353d;border-radius:5px;padding:1px 7px}'
  +'.stem{font-size:15px;margin-bottom:10px;white-space:pre-wrap}'
  +'.opts{display:flex;flex-direction:column;gap:7px}'
  +'.opt{display:flex;gap:8px;align-items:flex-start;background:#12151a;border:1px solid #262b32;border-radius:8px;padding:8px 10px;cursor:pointer}'
  +'.opt:hover{border-color:#3f4a55}.opt input{margin-top:3px}'
  +'input.fill,textarea.essay{width:100%;background:#12151a;border:1px solid #262b32;border-radius:8px;color:#e6e9ee;padding:9px 10px;font:inherit;outline:none}'
  +'textarea.essay{min-height:72px;resize:vertical}'
  +'.res{display:none;margin-top:10px;padding:10px 12px;border-radius:8px;font-size:12.5px;line-height:1.7}'
  +'.res.ok,.res.bad,.res.neutral{display:block}'
  +'.res.ok{background:rgba(64,180,140,.12);border:1px solid rgba(64,180,140,.4)}'
  +'.res.bad{background:rgba(224,96,96,.12);border:1px solid rgba(224,96,96,.4)}'
  +'.res.neutral{background:rgba(120,140,170,.1);border:1px solid rgba(120,140,170,.35)}'
  +'.rs{font-weight:600;margin-bottom:3px}.re{color:#9aa3af;margin-top:4px}'
  +'.bar{position:fixed;left:0;right:0;bottom:0;background:#14171c;border-top:1px solid #262b32;padding:10px 18px;display:flex;gap:14px;align-items:center;justify-content:center}'
  +'button{background:#4a9d8f;color:#fff;border:0;border-radius:8px;padding:9px 22px;font:inherit;cursor:pointer}'
  +'button:disabled{opacity:.5;cursor:default}#score{color:#9fe3d5;font-size:13px}'
  +'</style></head><body><div class="wrap"><h1 id="title">题库</h1><div id="meta"></div><div id="list"></div>'
  +'<div class="bar"><button id="submit">提交并查看答案</button><span id="score"></span></div></div>'
  +'<script>'
  +'var state={bank:null,index:0,results:{},wrong:{},marks:new Set(),filterPoints:new Set()};'
  +'function applyTheme(){}function buildOrder(){}'
  +'function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}'
  +'function typeLabel(t){return ({single:"单选",multiple:"多选",judge:"判断",fill:"填空",essay:"简答"})[t]||t}'
  +'function nm(i){return "q"+i}'
  +'function renderAll(){'
  +'var bank=state.bank||{};var qs=bank.questions||[];'
  +'document.getElementById("title").textContent=bank.title||"题库";'
  +'document.getElementById("meta").textContent=[bank.subject,bank.chapter,qs.length+" 题"].filter(Boolean).join(" · ");'
  +'var list=document.getElementById("list");list.innerHTML="";'
  +'qs.forEach(function(q,i){'
  +'var card=document.createElement("div");card.className="q";'
  +'var head=document.createElement("div");head.className="qh";'
  +'head.innerHTML="<span class=\\"no\\">"+(i+1)+"</span><span class=\\"tp\\">"+typeLabel(q.type)+"</span>";'
  +'card.appendChild(head);'
  +'var stem=document.createElement("div");stem.className="stem";stem.innerHTML=q.q||"";card.appendChild(stem);'
  +'var body=document.createElement("div");body.className="opts";'
  +'if(q.type==="single"||q.type==="judge"){'
  +'var opts=q.type==="judge"?[{v:"true",t:"正确"},{v:"false",t:"错误"}]:(q.opts||[]).map(function(o,k){return {v:String(k),t:o}});'
  +'opts.forEach(function(o){var lab=document.createElement("label");lab.className="opt";'
  +'lab.innerHTML="<input type=\\"radio\\" name=\\""+nm(i)+"\\" value=\\""+o.v+"\\"><span>"+esc(o.t)+"</span>";body.appendChild(lab)});'
  +'}else if(q.type==="multiple"){'
  +'(q.opts||[]).forEach(function(o,k){var lab=document.createElement("label");lab.className="opt";'
  +'lab.innerHTML="<input type=\\"checkbox\\" name=\\""+nm(i)+"\\" value=\\""+k+"\\"><span>"+esc(o)+"</span>";body.appendChild(lab)});'
  +'}else if(q.type==="fill"){'
  +'var inp=document.createElement("input");inp.className="fill";inp.name=nm(i);'
  +'inp.placeholder=Array.isArray(q.ans)&&q.ans.length>1?"多空答案用 | 分隔":"填写答案";body.appendChild(inp);'
  +'}else{var ta=document.createElement("textarea");ta.className="essay";ta.name=nm(i);ta.placeholder="写下你的答案";body.appendChild(ta)}'
  +'card.appendChild(body);var res=document.createElement("div");res.className="res";res.id="r-"+i;card.appendChild(res);'
  +'list.appendChild(card)});'
  +'document.getElementById("score").textContent="";document.getElementById("submit").disabled=false;'
  +'}'
  +'function norm(s){return String(s==null?"":s).replace(/\\s+/g,"").toLowerCase()}'
  +'function grade(){var bank=state.bank||{};var qs=bank.questions||[];var right=0,total=0;'
  +'qs.forEach(function(q,i){var box=document.getElementById("r-"+i);if(!box)return;var ok=false,mine="";'
  +'if(q.type==="single"||q.type==="judge"){var el=document.querySelector("input[name=\\""+nm(i)+"\\"]:checked");mine=el?el.value:"";'
  +'ok=q.type==="judge"?((mine==="true")===!!q.ans):(Number(mine)===q.ans);'
  +'}else if(q.type==="multiple"){var els=Array.prototype.slice.call(document.querySelectorAll("input[name=\\""+nm(i)+"\\"]:checked"));'
  +'mine=els.map(function(e){return Number(e.value)}).sort(function(a,b){return a-b});'
  +'ok=JSON.stringify(mine)===JSON.stringify((q.ans||[]).slice().sort(function(a,b){return a-b}));'
  +'}else if(q.type==="fill"){var inp=document.querySelector("[name=\\""+nm(i)+"\\"]");mine=inp?inp.value:"";'
  +'if(Array.isArray(q.ans)){var arr=mine.split("|").map(norm);ok=arr.length===q.ans.length&&q.ans.every(function(a,k){return norm(a)===arr[k]})}'
  +'else ok=norm(mine)===norm(q.ans);'
  +'}else{var ta=document.querySelector("[name=\\""+nm(i)+"\\"]");mine=ta?ta.value:"";ok=null}'
  +'var cls=ok===true?"ok":(ok===false?"bad":"neutral");box.className="res "+cls;'
  +'var ansText="";'
  +'if(q.type==="single"&&q.opts)ansText=q.opts[q.ans];'
  +'else if(q.type==="multiple"&&q.opts)ansText=(q.ans||[]).map(function(k){return q.opts[k]}).join("；");'
  +'else if(q.type==="judge")ansText=q.ans?"正确":"错误";'
  +'else if(Array.isArray(q.ans))ansText=q.ans.join("；");'
  +'else ansText=q.ans==null?"":q.ans;'
  +'box.innerHTML="<div class=\\"rs\\">"+(ok===null?"参考答案":(ok?"回答正确":"回答错误"))+"</div>"'
  +'+"<div class=\\"ra\\">答案："+esc(ansText)+"</div>"+(q.exp?"<div class=\\"re\\">解析："+esc(q.exp)+"</div>":"");'
  +'if(ok!==null){total++;if(ok)right++}});'
  +'document.getElementById("score").textContent="得分："+right+" / "+total+"（简答题不计分）";'
  +'document.getElementById("submit").textContent="重新批改"'
  +'}'
  +'document.addEventListener("DOMContentLoaded",function(){renderAll();'
  +'document.getElementById("submit").addEventListener("click",grade)});'
  +'</script></body></html>';
}
async function getQuizTemplate(){
  if(!quizTplPromise){
    quizTplPromise=fetch(QUIZ_TEMPLATE_URL,{cache:'no-store'}).then(r=>{
      if(!r.ok) throw new Error('HTTP '+r.status);
      return r.text();
    }).catch(err=>{
      // 发布包可能缺少「题库模版/」：退回内置简易刷题页，保证题库功能可用
      console.warn('题库模版不可用，已使用内置简易模版：',err&&err.message||err);
      quizTplFallbackUsed=true;
      return quizFallbackTemplate();
    });
  }
  return quizTplPromise;
}
async function quizTemplateHtml(bank){
  const html=await getQuizTemplate();
  const json=JSON.stringify(bank).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  const inject=`\n<script>window.__QUIZ_BANK__=${json};</script>\n`
    +`<script>(function(){try{`
    +`if(!window.__QUIZ_BANK__)return;`
    +`state.bank=JSON.parse(JSON.stringify(window.__QUIZ_BANK__));`
    +`state.bank.questions.forEach(function(q,i){q.id=q.id||('q_'+(i+1));});`
    +`state.index=0;state.results={};state.wrong={};state.marks=new Set();state.filterPoints=new Set();`
    +`if(typeof applyTheme==='function')applyTheme();`
    +`if(typeof buildOrder==='function')buildOrder();`
    +`if(typeof renderAll==='function')renderAll();`
    +`document.title=(state.bank.title||'题库')+' · 刷题工作台';`
    +`}catch(e){console.warn('题库数据注入失败',e);}})();</script>\n`;
  return /<\/body>/i.test(html)?html.replace(/<\/body>/i,()=>inject+'</body>'):html+inject;
}
async function saveQuizText(name,text){
  const dataURL=await blobToDataURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  const r=await fetch(backendUrl()+'/api/materials/save',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({dir:QUIZ_DIR,name,dataBase64:bareBase64(dataURL)})
  });
  const d=await r.json().catch(()=>({}));
  if(!d.ok) throw new Error(d.error||('保存失败 HTTP '+r.status));
  return d;
}
async function saveQuizFiles(n,bank){
  const html=await quizTemplateHtml(bank);
  const base=safeQuizBase(bank.title||n.name);
  const htmlName=base+'.html', jsonName=base+'.json';
  // 云端纯浏览器版：不落盘、不上传，点「打开网页」时由浏览器现场生成
  if(CLOUD_MODE) return {dir:'',html:htmlName,json:jsonName,count:bank.questions.length,clientOnly:true};
  await saveQuizText(htmlName,html);
  await saveQuizText(jsonName,JSON.stringify(bank,null,2));
  return {dir:QUIZ_DIR,html:htmlName,json:jsonName,count:bank.questions.length};
}

async function generateNode(n){
  if(n.generating)return;
  // 题库节点默认走模板模式：AI 只负责产出标准 JSON，再由模板生成可刷题网页
  const quizTpl=isQuizNode(n)&&quizModeOf(n)==='template';
  // 没提示词就当场补默认（兼容旧节点）
  if(!n.prompt){ n.prompt=defaultPrompt(n.type); n.promptIsDefault=true; }
  const prompt=quizTpl?quizPromptFor(n,promptIsEdited(n)?(n.prompt||'').trim():''):(n.prompt||'').trim();
  n.usedPrompt=quizTpl?(n.prompt||'').trim():prompt;
  // 上游文件统一由 collectNodeInput 递归收集，这里不再复制到当前节点，避免转换结果 + 原始 PDF 被重复 OCR
  if(n.status==='error') n.status='todo';
  n.errorMsg='';
  n.generating=true; n.genStage='准备资料'; n.genProgress=0.02;
  renderNodes();
  toast('正在读取资料…');
  try{
    const input=await nodeInputFor(n);
    if(input.meta.empty) throw new Error('没有找到可用的上游资料：请先连接资料/转换节点，或在节点上传文件');
    // 题库只消费文本：上游有 MD / 文本结果就直接用，不再重复解析源文件
    if(quizTpl&&!input.texts.length){
      throw new Error('题库生成需要文本资料：请先把上游 PDF / 图片转换为 Markdown，再生成题库');
    }
    const media=quizTpl?[]:await collectAIMedia(n,input);
    const typeTitle=(NODE_TYPES[n.type]||{}).title||'生成内容';
    const res=await runMaterialPipeline(n,prompt,media,typeTitle,input);
    if(res.ok){
      if(quizTpl){
        let parsed=parseQuizBankText(res.text,n.name||typeTitle);
        // 空题库 / 解析失败：用一次纯文本请求补生成，避免直接失败
        if(!parsed.ok||!parsed.bank||!parsed.bank.questions.length){
          const retry=await retryQuizBank(n,res.text,(parsed.errors||[]).slice(0,3));
          if(retry&&retry.ok&&retry.bank&&retry.bank.questions.length) parsed=retry;
        }
        if(!parsed.ok||!parsed.bank||!parsed.bank.questions.length){
          const errs=(parsed.errors&&parsed.errors.length)?parsed.errors.slice(0,3):['AI 返回的 questions 为空'];
          n.status='error';
          n.errorMsg='有效题目不足，请调整提示词或精简资料重试（'+errs[0]+'）';
          renderNodes(); commit();
          toast('题库生成失败：'+errs[0]);
          return null;
        }
        setGenStage(n,'正在生成题库网页',0.92);
        let saved=null,saveErr='';
        try{ saved=await saveQuizFiles(n,parsed.bank); }
        catch(e){ saveErr=String(e&&e.message||e); }
        const invalidCount=(parsed.invalid&&parsed.invalid.length)||0;
        const pipelineMode=(res.pipeline&&res.pipeline.usedSummary)?'summary':'full';
        const content=quizResultContent(parsed.bank,saved);
        const meta='AI 题库 · '+parsed.bank.questions.length+' 题'
          +(invalidCount?('（过滤 '+invalidCount+' 道异常题）'):'')
          +' · '+(saved?'模板模式':'文件保存失败');
        const r=createResultNode(n,content,meta,{
          name:(n.name||typeTitle)+' · 题库',
          rawText:res.text||'',
          quizOutput:{bank:parsed.bank,saved,invalidCount,pipelineMode}
        });
        if(detailNodeId===n.id) openDetail(r.id);
        toast(saved
          ? ('已生成题库网页与 JSON：'+QUIZ_DIR+'/'+saved.html+(invalidCount?(' · 已过滤 '+invalidCount+' 道异常题'):''))
          : ('题库已生成，但保存失败：'+saveErr));
        return r;
      }
      const content=parseAIResult(res.text);
      const r=createResultNode(n,content,res.meta||('AI 生成 · '+media.length+' 份素材'),{
        rawText:res.text||'',
        pipelineMeta:{
          sourceCount:(res.pipeline&&res.pipeline.sourceCount)||media.length,
          summarySegments:(res.pipeline&&res.pipeline.chunks)||0,
          overlapPoints:(res.pipeline&&res.pipeline.overlap)||0,
          pipelineMode:(res.pipeline&&res.pipeline.usedSummary)?'summary':'full'
        }
      });
      if(detailNodeId===n.id) openDetail(r.id);
      toast(res.toast||('已生成结果节点 · 含 '+media.length+' 份素材'));
      return r;
    }
    // 失败：不再用 SAMPLE 假数据兜底，把具体原因写回节点，等待用户重试
    const msg=res.error==='NO_CONFIG'
      ? '未配置 AI 接口（请打开右上角「AI 设置」填写）'
      : ('AI 调用失败：'+(res.error||'未知错误'));
    n.status='error';
    n.errorMsg=msg;
    n.output=null;
    renderNodes(); commit();
    toast('生成失败：'+msg);
    return null;
  }catch(e){
    const msg=String(e&&e.message||e);
    n.status='error';
    n.errorMsg=msg;
    n.output=null;
    toast('生成失败：'+msg);
    return null;
  }finally{
    n.generating=false; n.genStage=''; n.genProgress=0;
    renderNodes(); commit();       // 清掉"生成中"并落盘，避免刷新后卡住
  }
}
// 提示词是否被用户改过（与当前默认不同即视为改过）
function promptIsEdited(n){
  const cur=(n.prompt||'').trim();
  return !!cur && cur!==defaultPrompt(n.type).trim();
}
function deleteSelected(){
  if(!state.selected.size)return;
  const ids=Array.from(state.selected);
  const idSet=new Set(ids);
  const els=ids.map(id=>nodesEl.querySelector(`[data-id="${id}"]`)).filter(Boolean);
  cancelSettleAnimation(false);
  const commitDelete=()=>{
    state.nodes=state.nodes.filter(n=>!idSet.has(n.id));
    state.links=state.links.filter(l=>!idSet.has(l.from)&&!idSet.has(l.to));
    state.selected.clear(); commit(); renderAll();
    hideSelToolbar(); hideSelPlus(); hideSelFrame();
    if(detailNodeId&&idSet.has(detailNodeId)) closeDetail();
  };
  if(!els.length){ commitDelete(); return; }
  els.forEach(el=>el.classList.add('node-leaving'));
  setTimeout(commitDelete,160);   // 160ms 淡出，之后才真正删数据
}
function duplicateSelected(){
  const ids=Array.from(state.selected); if(!ids.length)return;
  const copies=ids.map(id=>{const n=getNode(id);return {...n,id:uid(),x:n.x+30,y:n.y+30,name:n.name+' 副本'};});
  state.nodes.push(...copies); state.selected=new Set(copies.map(n=>n.id)); commit(); renderAll();
}
async function renameSelected(){
  if(state.selected.size!==1)return;
  const n=getNode(Array.from(state.selected)[0]);
  const name=await uiPrompt('重命名节点',n.name);
  if(name!==null){ n.name=name.trim()||'未命名'; commit(); renderNodes(); }
}
function setTool(t){ state.tool=t; if(t!=='link')state.linkSource=null; updateButtons(); renderNodes(); }
function setMode(m){ state.mode=m; updateButtons(); }

/* ============ 文件处理（原型：作为资料节点展示） ============ */
/* ============ 文件类型识别 & 拖入建节点 ============ */
// 读取文件大小可读文本
function fileSizeText(f){
  return f.size<1024*1024 ? Math.max(1,Math.round(f.size/1024))+' KB' : (f.size/1024/1024).toFixed(1)+' MB';
}
// 生成文件缩略图（仅图片）
async function readImageCover(f){
  try{ return await new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(f);}); }
  catch(e){ return ''; }
}
// 把一批文件按类型归类
function groupFilesByKind(files){
  const buckets={pdf:[],xmind:[],image:[],note:[]};
  for(const f of files){ buckets[detectFileType(f.name)].push(f); }
  return buckets;
}
// 落点避让：仅当与已有节点"几乎完全重叠"时才挪开，避免节点严丝合缝叠在一起。
// 在落点周围按网格搜索最近空位（垂直优先，符合阅读动线），尽量贴近用户指定的位置。
const pendingNodes=[];
function avoidOverlap(x,y,w,h){
  const all=state.nodes.concat(pendingNodes);
  // 重叠判定：既看比例，也看绝对面积
  // —— 比例高说明"几乎压在同一个位置"；绝对面积大说明"盖住了大半个已有节点"
  const overlapInfo=(px,py)=>{
    let worst=0, area=0;
    for(const n of all){
      const ox=Math.min(px+w,n.x+n.w)-Math.max(px,n.x);
      const oy=Math.min(py+h,n.y+n.h)-Math.max(py,n.y);
      if(ox>0&&oy>0){ const a=ox*oy; if(a/(w*h)>worst)worst=a/(w*h); if(a>area)area=a; }
    }
    return {ratio:worst, area};
  };
  const info=overlapInfo(x,y);
  // 盖住已有节点一半以上、或与自己 85% 重叠 → 需要挪开
  if(info.ratio<0.85 && info.area < (w*h)*0.5) return {x,y};
  const free=(px,py)=>{ const i=overlapInfo(px,py); return i.ratio<0.15 && i.area<(w*h)*0.15; };
  // 步距取"与已有节点的最大尺寸 + 间隙"，确保错开后一定不重叠
  let maxW=w, maxH=h;
  for(const n of all){ if(n.w>maxW)maxW=n.w; if(n.h>maxH)maxH=n.h; }
  const gx=maxW+18, gy=maxH+18;
  // 垂直优先：上下逐格找；再水平；最后组合
  for(let k=1;k<=8;k++){
    for(const dy of [k,-k]){
      const nx=x, ny=y+dy*gy;
      if(free(nx,ny)) return {x:nx,y:ny};
    }
  }
  for(let k=1;k<=8;k++){
    for(const dx of [k,-k]){
      const nx=x+dx*gx, ny=y;
      if(free(nx,ny)) return {x:nx,y:ny};
    }
  }
  for(let k=1;k<=8;k++){
    for(const dx of [k,-k]) for(const dy of [k,-k]){
      const nx=x+dx*gx, ny=y+dy*gy;
      if(free(nx,ny)) return {x:nx,y:ny};
    }
  }
  return {x,y};
}

// 从外面拖入文件：1 个 → 按类型建节点；多个 → 建一个「资料组」节点
// at: 世界坐标（鼠标松开位置），缺省则放在画布中心
async function handleFiles(files, at){
  const arr=Array.from(files).filter(Boolean); if(!arr.length)return;
  const center=at||centerOfWorld();
  // 单文件：按识别出的类型建对应节点
  if(arr.length===1){
    const f=arr[0], type=detectFileType(f.name);
    const size=fileSizeText(f);
    const w=280,h=180;
    // 先定位置并占位，再读图（避免并发拖入时 await 期间算出同一位置）
    const pos=avoidOverlap(center.x-w/2, center.y-h/2, w, h);
    const n={
      id:uid(), type, name:f.name, fileName:f.name, fileSize:size, meta:kindLabel(type),
      summary:`已识别为${kindLabel(type)}，可连线到生成节点作为输入。`,
      cover:'', x:pos.x, y:pos.y, w, h, files:[]
    };
    pendingNodes.push(n);
    if(type==='image'){ n.cover=await readImageCover(f); }
    const assetId=ensureAsset({ name:f.name, cover:n.cover, size, type, blob:f });
    n.files.push({ assetId, name:f.name, size, type });
    state.nodes.push(n);
    pendingNodes.splice(pendingNodes.indexOf(n),1);
    commit(); renderAll();
    toast(`已识别为「${kindLabel(type)}」并加入画布`);
    return;
  }
  // 多文件：合并为一个「资料组」节点
  const buckets=groupFilesByKind(arr);
  const kinds=Object.keys(buckets).filter(k=>buckets[k].length);
  const names=arr.map(f=>f.name);
  const groupName=names.length===1?names[0]:`资料组 · ${names.length} 个文件`;
  const gw=300, gh=235;
  const gpos=avoidOverlap(center.x-gw/2, center.y-gh/2, gw, gh);
  const node={
    id:uid(), type:'group', name:groupName, fileName:groupName,
    fileSize:'', meta:'', summary:'', cover:'', files:[],
    x:gpos.x, y:gpos.y, w:gw, h:gh
  };
  pendingNodes.push(node);                   // 先占位，避免并发拖入时重叠
  // 登记所有文件到收纳盒（按名称+大小去重），节点只存引用
  for(const f of arr){
    const type=detectFileType(f.name);
    let cover='';
    if(type==='image') cover=await readImageCover(f);
    const size=fileSizeText(f);
    const assetId=ensureAsset({ name:f.name, cover, size, type, blob:f });
    node.files.push({ assetId, name:f.name, size, type });
  }
  // 组信息：按类型统计
  const parts=kinds.map(k=>`${kindLabel(k)} ${buckets[k].length}`).join(' · ');
  node.meta=parts;
  node.summary=`共 ${arr.length} 个文件（${parts}）：`+names.slice(0,3).join('、')+(names.length>3?' 等':'');
  // 首图做封面
  const firstImg=node.files.find(f=>f.type==='image');
  node.cover=firstImg?(fileCover(firstImg)||''):'';
  state.nodes.push(node);
  pendingNodes.splice(pendingNodes.indexOf(node),1);
  commit(); renderAll();
  toast(`已建立「资料组」节点，含 ${arr.length} 个文件（${parts}）`);
}

/* ============ 添加节点面板 ============ */
function buildAddPanel(filter=''){
  const q=filter.trim().toLowerCase(); addBody.innerHTML='';
  for(const g of GROUPS){
    const types=g.types.filter(t=>!q||NODE_TYPES[t].title.toLowerCase().includes(q)||NODE_TYPES[t].desc.toLowerCase().includes(q));
    if(!types.length)continue;
    const box=document.createElement('div'); box.className='add-group';
    box.innerHTML=`<div class="add-group-title">${g.label}</div>`;
    for(const t of types){
      const d=NODE_TYPES[t],b=document.createElement('button');
      b.className='add-opt '+g.key; b.dataset.type=t;
      b.innerHTML=`<span class="ao-ico">${d.icon}</span><span><span class="ao-t">${d.title}</span><span class="ao-d">${d.desc}</span></span>`;
      b.style.flexDirection='column'; b.style.alignItems='flex-start';
      b.querySelector('span:last-child').style.display='flex'; b.querySelector('span:last-child').style.flexDirection='column';
      b.addEventListener('click',()=>{ addNode(t,addAnchor); closeAdd(); });
      box.appendChild(b);
    }
    addBody.appendChild(box);
  }
}
function openAdd(at){ addAnchor=at||null; buildAddPanel(''); addSearch.value=''; addPanel.classList.remove('hidden'); setTimeout(()=>addSearch.focus(),50); }
function closeAdd(){ addPanel.classList.add('hidden'); addAnchor=null; }

/* ============ 端口菜单 ============ */
function openPortMenu(fromId, x, y, at){
  portFrom=fromId; portMenu.innerHTML='';
  const title=document.createElement('div'); title.className='pm-title'; title.textContent='基于当前节点生成…'; portMenu.appendChild(title);
  const genTypes=['convert','strategy','speedPlan','speedQuiz','practicePlan','practiceQuiz','thinking','evaluation','questionStyle'];
  for(const t of genTypes){
    const d=NODE_TYPES[t],b=document.createElement('button');
    b.className='pm-opt'+(d.group==='tea'?' tea':'')+(d.group==='conv'?' conv':''); b.dataset.type=t;
    b.innerHTML=`<span class="pm-ico">${d.icon}</span><span>${d.title}</span>`;
    b.addEventListener('click',async()=>{
      const src=getNode(portFrom);
      portMenu.classList.add('hidden');
      if(!src) return;
      await createChildNode([src],t,at||null);
    });
    portMenu.appendChild(b);
  }
  portMenu.style.left=Math.min(x,window.innerWidth-260)+'px';
  portMenu.style.top=Math.min(y,window.innerHeight-450)+'px';
  portMenu.classList.remove('hidden');
}

/* ============ 框选右侧加号：集合所有文件生成新节点 ============ */
// 选中节点里收集到的全部文件（按 assetId 去重）
// 从一组节点里收集全部文件（按 assetId / 文件名+大小 去重）
function collectFilesFromNodes(nodes){
  const files=[],seen=new Set();
  for(const n of (nodes||[])){
    for(const f of (n.files||[])){
      const key=f.assetId||(f.name+'|'+f.size);
      if(seen.has(key))continue;
      seen.add(key);
      files.push({assetId:f.assetId,name:f.name,size:f.size||'',type:f.type||n.type});
    }
  }
  return files;
}
function collectSelectionFiles(){
  return collectFilesFromNodes([...state.selected].map(id=>getNode(id)).filter(Boolean));
}
// 兼容旧节点/旧操作：files 为空时，从上游引用节点补文件
function inheritFilesFromSources(n){
  if(!n||(n.files||[]).length) return false;
  const srcs=state.links.filter(l=>l.to===n.id).map(l=>getNode(l.from)).filter(Boolean);
  const files=collectFilesFromNodes(srcs);
  if(!files.length) return false;
  n.files=files;
  n.input=null;   // 文件变了，创建时预填充的上游快照作废
  n.meta=files.length+' 个文件';
  if(n.type==='convert'&&(!n.summary||/右击|点击节点设置/.test(n.summary))) n.summary=`已集合 ${files.length} 个文件 · 点节点设置转换方式`;
  renderNodes(); markSaving();
  return true;
}
// 框选完成后保留虚线选区框（参考图：框右侧挂一个加号）
function showSelFrame(){
  const b=selectionBounds(); if(!b){ hideSelFrame(); return; }
  marqueeEl.classList.remove('hidden');
  marqueeEl.classList.add('persist');
  marqueeEl.style.left=b.l+'px';
  marqueeEl.style.top=b.t+'px';
  marqueeEl.style.width=b.w+'px';
  marqueeEl.style.height=b.h+'px';
}
function hideSelFrame(){ marqueeEl.classList.remove('persist'); marqueeEl.classList.add('hidden'); }
// 选区框与加号跟随当前选中的节点（节点移动后必须同步，否则框留在原地像"节点飞了"）
function syncSelFrame(){
  if(state.selected.size){ showSelFrame(); showSelPlus(); }
  else { hideSelFrame(); hideSelPlus(); }
}
// 显示/隐藏加号（贴在选区右边缘中部）
function showSelPlus(){
  const b=selectionBounds(); if(!b){ hideSelPlus(); return; }
  selPlus.classList.remove('hidden');
  const x=b.r+9, y=b.t+b.h/2-13;
  selPlus.style.left=Math.max(4,x)+'px';
  selPlus.style.top=Math.max(4,y)+'px';
}
function hideSelPlus(){ selPlus.classList.add('hidden'); }
// 打开「基于框选的所有文件生成…」菜单
function openSelGenMenu(){
  const files=collectSelectionFiles();
  const nodes=[...state.selected].map(id=>getNode(id)).filter(Boolean);
  if(!nodes.length){ toast('请先选中节点'); return; }
  selGenMenu.innerHTML='';
  const title=document.createElement('div');
  title.className='pm-title';
  title.innerHTML=`<span class="pm-title-l"><b>基于框选的所有文件生成…</b><span class="cnt">${nodes.length} 个节点 · ${files.length} 个文件</span></span>`
    +`<button class="pm-set" title="设置各类默认提示词"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>`;
  title.querySelector('.pm-set').addEventListener('click',e=>{
    e.stopPropagation(); closeSelGenMenu(); openPromptPanel();
  });
  selGenMenu.appendChild(title);
  const genTypes=['convert','strategy','speedPlan','speedQuiz','practicePlan','practiceQuiz','thinking','evaluation','questionStyle'];
  for(const t of genTypes){
    const d=NODE_TYPES[t],b=document.createElement('button');
    b.className='pm-opt'+(d.group==='tea'?' tea':'')+(d.group==='conv'?' conv':''); b.dataset.type=t;
    b.innerHTML=`<span class="pm-ico">${d.icon}</span><span>${d.title}</span>`;
    b.addEventListener('click',()=>{
      selGenMenu.classList.add('hidden');
      if(t==='convert') createConvertFromSelection();
      else generateFromSelection(t);
    });
    selGenMenu.appendChild(b);
  }
  // 定位：加号按钮下方；空间不够则放上方
  const pr=selPlus.getBoundingClientRect();
  const mw=262, mh=Math.min(440,genTypes.length*34+40);
  let x=pr.right+8, y=pr.top-8;
  if(x+mw>window.innerWidth-8) x=pr.left-mw-8;
  if(x<8) x=8;
  if(y+mh>window.innerHeight-8) y=Math.max(8,pr.bottom-mh+8);
  selGenMenu.style.left=x+'px';
  selGenMenu.style.top=y+'px';
  selGenMenu.classList.remove('hidden');
}
function closeSelGenMenu(){ selGenMenu.classList.add('hidden'); }
/* ============ 下游节点统一创建入口（v104） ============ */
// 一次性输入快照：不存 blob（原始文件仍在 IndexedDB，用时按 assetId 取）
const CHILD_INPUT_MAX_CHARS=200000;
function snapshotNodeInput(input){
  const texts=[]; let used=0,truncated=false;
  for(const t of ((input&&input.texts)||[])){
    const c=String(t.content||'');
    if(used+c.length>CHILD_INPUT_MAX_CHARS){ truncated=true; break; }
    used+=c.length;
    texts.push({content:c,source:t.source,weight:t.weight,page:t.page||null,label:t.label||''});
  }
  const files=((input&&input.files)||[]).map(f=>({
    id:f.id||f.assetId||'',assetId:f.assetId||'',name:f.name||'',type:f.type||'note',
    size:f.size||'',weight:f.weight||2,label:f.label||''
  }));
  return {texts,files,meta:{...((input&&input.meta)||{}),truncated},at:Date.now()};
}
// 上游指纹：连线变了、或上游结果被重新生成，创建时的输入快照就作废
function upstreamSig(id){
  const parts=[],seen=new Set();
  const walk=x=>{
    if(!x||seen.has(x))return;
    seen.add(x);
    const n=getNode(x); if(!n)return;
    const out=getNodeOutput(n);
    parts.push(n.id+':'+(out
      ?[out.type,(out.mdText||'').length,(out.summary||'').length,((out.points||[]).length),(out.quiz&&out.quiz.count)||0,out.finishAt||0].join('|')
      :'-'));
    for(const l of state.links) if(l.to===x) walk(l.from);
    // 转换节点的正文在下游结果里：结果增删/重转也要让快照失效
    if(n.type==='convert') for(const l of state.links) if(l.from===x) walk(l.to);
  };
  for(const l of state.links) if(l.to===id) walk(l.from);
  return parts.sort().join(',');
}
// 读取节点输入：优先用创建时预填充的 input（只消费一次），否则实时收集
async function nodeInputFor(n,opts){
  opts=opts||{};
  let pre=n&&n.input;
  // 快照只在「链路与上游结果都没变」时可用，否则回到实时收集（v111 修复多上游漏读）
  if(pre&&pre.sig!==upstreamSig(n.id)) pre=null;
  if(pre&&(!Array.isArray(pre.texts)||!Array.isArray(pre.files)||(pre.meta&&pre.meta.truncated))) pre=null;
  if(pre&&!pre.texts.length&&!pre.files.length) pre=null;   // 空快照不顶用（建节点时上游还没产出）
  if(pre){
    n.input=null;                     // 快照只用一次，避免上游变动后仍读旧数据
    const files=[];
    for(const f of pre.files){
      let blob=null;
      if(f.assetId){ try{ blob=await idbDB.getFile(f.assetId); }catch(e){} }
      files.push({...f,blob});
    }
    return {texts:pre.texts.map(t=>({...t})),files,meta:pre.meta||{}};
  }
  n&&(n.input=null);
  return await collectNodeInput(n,opts);
}
// 全项目唯一的下游节点创建入口：
// 1) 预填充上游输入  2) 自动连线（已存在不重复）  3) 自动排版
async function createChildNode(parentNodes,type,position){
  const t=NODE_TYPES[type];
  if(!t){ toast('未知节点类型'); return null; }
  const raw=Array.isArray(parentNodes)?parentNodes:[parentNodes];
  const parents=[],seen=new Set();
  for(const p of raw){
    if(!p||seen.has(p.id)||!getNode(p.id))continue;
    seen.add(p.id); parents.push(p);
  }
  if(!parents.length){ toast('请先选中节点'); return null; }

  const isGen=t.group==='gen'||(t.group==='tea'&&type!=='teacher');
  const w=300, h=type==='convert'?180:(t.group==='gen'?210:180);
  // 排版：显式坐标 > 单父节点右侧 180px 垂直居中 > 多父节点几何中心右侧
  let pos;
  if(position&&Number.isFinite(position.x)&&Number.isFinite(position.y)){
    pos=avoidOverlap(position.x,position.y,w,h);
  }else if(parents.length===1){
    const p=parents[0];
    pos=avoidOverlap(p.x+p.w+180,p.y+(p.h-h)/2,w,h);
  }else{
    const l=Math.min(...parents.map(p=>p.x)),r=Math.max(...parents.map(p=>p.x+p.w));
    const tp=Math.min(...parents.map(p=>p.y)),bt=Math.max(...parents.map(p=>p.y+p.h));
    pos=avoidOverlap((l+r)/2+180,(tp+bt)/2-h/2,w,h);
  }

  const files=collectFilesFromNodes(parents);
  const n={ id:uid(), type, name:t.title, x:pos.x, y:pos.y, w, h, files, status:isGen?'todo':undefined };
  if(type==='convert'){
    n.convertMode=''; n.convertUseAI=false; n.convertNote='';
    n.convertLayout=true; n.convertLatex=false;
    n.summary=files.length?`已集合 ${files.length} 个文件 · 点节点设置转换方式`:'右击/框选资料后再转换';
    n.prompt=''; n.convertProgress=0; n.convertDone=false; n.convertFailed=false;
  }
  if(QUIZ_TYPES.includes(type)) n.quizMode='template';
  if(isGen){ n.prompt=defaultPrompt(type); n.promptIsDefault=true; }
  if(type==='teacher'){ n.teacher=''; n.traits=''; n.style=''; }

  state.nodes.push(n);
  for(const p of parents){
    if(state.links.some(l=>l.from===p.id&&l.to===n.id)) continue;
    state.links.push({id:uid(),from:p.id,to:n.id,ref:true});
  }
  // 预填充：下游启动任务时直接读 n.input，无需再次遍历上游（sig 变了会自动作废）
  n.input=snapshotNodeInput(await collectNodeInput(n));
  n.input.sig=upstreamSig(n.id);

  state.selected=new Set([n.id]);
  commit(); renderAll(); renderMinimap();
  hideSelPlus(); hideSelToolbar(); closeSelGenMenu();
  return n;
}
// 兼容旧调用：转换节点只是 createChildNode 的一个类型
function createConvertFromNodes(sources,at){ return createChildNode(sources,'convert',at); }
function createConvertFromSelection(){
  return createChildNode([...state.selected].map(id=>getNode(id)).filter(Boolean),'convert');
}

/* ============ 默认提示词设置面板 ============ */
const PROMPT_TYPES=['strategy','speedPlan','speedQuiz','practicePlan','practiceQuiz','thinking','evaluation','questionStyle'];
function openPromptPanel(){
  closeOtherPanels(promptPanel);
  syncPanelMask();
  ppBody.innerHTML='';
  for(const t of PROMPT_TYPES){
    const d=NODE_TYPES[t];
    const item=document.createElement('div');
    item.className='pp-item'+(d.group==='tea'?' tea':'');
    const isCustom=!!(state.cfg.prompts&&state.cfg.prompts[t]);
    item.innerHTML=`<div class="pp-item-head"><span class="pp-item-ico">${d.icon}</span>`
      +`<span class="pp-item-name">${d.title}</span>`
      +`<span class="pp-item-badge">${isCustom?'已自定义':'默认'}</span></div>`
      +`<textarea data-type="${t}" spellcheck="false"></textarea>`;
    item.querySelector('textarea').value=defaultPrompt(t);
    ppBody.appendChild(item);
  }
  promptPanel.classList.remove('hidden');
}
function closePromptPanel(){ promptPanel.classList.add('hidden'); syncPanelMask(); }
function savePromptPanel(){
  const map={};
  const oldDefaults={};
  state.nodes.forEach(n=>oldDefaults[n.id]=(n.prompt||'').trim());
  ppBody.querySelectorAll('textarea[data-type]').forEach(ta=>{
    const v=ta.value.trim();
    if(v&&v!==DEFAULT_PROMPTS[ta.dataset.type]) map[ta.dataset.type]=v;  // 只存与内置不同的
  });
  state.cfg.prompts=map;
  // 把仍未手工改过的节点同步到新的默认提示词（体现"不改就走默认"）
  let synced=0;
  state.nodes.forEach(n=>{
    const t=NODE_TYPES[n.type];
    if(!t||!(t.group==='gen'||(t.group==='tea'&&n.type!=='teacher')))return;
    if(n.promptIsDefault!==false && (n.prompt||'').trim()===oldDefaults[n.id]){
      n.prompt=defaultPrompt(n.type); n.promptIsDefault=true; synced++;
    }
  });
  persist(); if(synced)commit(); closePromptPanel();
  toast('默认提示词已保存'+(synced?' · 已同步 '+synced+' 个未修改的节点':''));
}
async function resetPromptPanel(){
  if(!(await uiConfirm('恢复默认提示词','把 8 类默认提示词全部恢复为内置版本？')))return;
  ppBody.querySelectorAll('textarea[data-type]').forEach(ta=>{ ta.value=DEFAULT_PROMPTS[ta.dataset.type]; });
  state.cfg.prompts={}; persist();
  toast('已恢复内置默认提示词（点保存生效）');
}
// 面板按钮
$('.pp-close').addEventListener('click',closePromptPanel);
$('.pp-save').addEventListener('click',savePromptPanel);
$('.pp-reset').addEventListener('click',resetPromptPanel);
// 从框选生成新节点：统一走 createChildNode（预填充输入 + 自动连线 + 自动排版）
async function generateFromSelection(type){
  const t=NODE_TYPES[type]; if(!t)return null;
  const sources=[...state.selected].map(id=>getNode(id)).filter(Boolean);
  if(!sources.length){ toast('请先选中节点'); return null; }
  closeSelGenMenu();
  const n=await createChildNode(sources,type);
  if(!n) return null;
  toast(`已基于 ${sources.length} 个节点创建「${t.title}」，开始生成…`);
  generateNode(n);
  return n;
}

/* ============ 框选后的操作：整理 / 批量下载 / 创建分组 ============ */
const SEL_GRID_GAP=26;      // 网格间距
// 1) 整理：把选中的节点按网格排列（保持原有行列关系，自动对齐）
function arrangeSelection(){
  const ids=[...state.selected];
  const nodes=ids.map(id=>getNode(id)).filter(Boolean);
  if(nodes.length<2){ toast('至少选中 2 个节点才能整理'); return; }
  // 按当前 y 排序分组，同一行内按 x 排序 → 保留用户的视觉布局，再对齐成整齐网格
  const sorted=[...nodes].sort((a,b)=>a.y-b.y||a.x-b.x);
  const rows=[];
  let cur=null;
  for(const n of sorted){
    // 与上一节点 y 差值小于半个节点高度 → 视为同一行
    if(!cur||Math.abs(n.y-cur[0].y)>n.h*0.6){ cur=[n]; rows.push(cur); }
    else cur.push(n);
  }
  // 计算统一列宽/行高（用最大值，保证不重叠）
  const colW=Math.max(...nodes.map(n=>n.w))+SEL_GRID_GAP;
  const rowH=Math.max(...nodes.map(n=>n.h))+SEL_GRID_GAP;
  // 以选区左上角为基准
  const minX=Math.min(...nodes.map(n=>n.x));
  const minY=Math.min(...nodes.map(n=>n.y));
  // 每行列数：取各行最大值
  const maxCols=Math.max(...rows.map(r=>r.length));
  rows.forEach((row,ri)=>{
    row.forEach((n,ci)=>{
      n.x=minX+ci*colW;
      n.y=minY+ri*rowH;
    });
  });
  commit(); renderAll(); renderMinimap();
  toast(`已整理 ${nodes.length} 个节点（${rows.length} 行 × ${maxCols} 列）`);
}
// 2) 批量下载：把选中节点里的文件逐个下载
async function downloadSelection(){
  const ids=[...state.selected];
  const nodes=ids.map(id=>getNode(id)).filter(Boolean);
  if(!nodes.length){ toast('没有选中的节点'); return; }
  // 收集文件（按 assetId 去重）
  const files=[];
  const seen=new Set();
  for(const n of nodes){
    for(const f of (n.files||[])){
      const key=f.assetId||f.name;
      if(seen.has(key))continue;
      seen.add(key);
      files.push(f);
    }
  }
  if(!files.length){ toast('选中的节点里没有文件'); return; }
  let ok=0,miss=0;
  for(const f of files){
    let blob=null;
    if(f.assetId){ try{ blob=await idbDB.getFile(f.assetId); }catch(e){} }
    if(!blob){ miss++; continue; }
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url; a.download=f.name||'file';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),4000);
    ok++;
    // 浏览器可能拦截连续下载，逐个间隔
    await new Promise(r=>setTimeout(r,220));
  }
  if(ok) toast(`已下载 ${ok} 个文件${miss?`，${miss} 个无原始数据`:''}`);
  else toast(`没有可下载的原始文件（${miss} 个文件仅存了元数据）`);
}
// 3) 创建分组：把选中节点收进一个资料组节点
function groupSelection(){
  const ids=[...state.selected];
  const nodes=ids.map(id=>getNode(id)).filter(Boolean);
  if(nodes.length<2){ toast('至少选中 2 个节点才能创建分组'); return; }
  // 收集组内文件
  const files=[];
  const seen=new Set();
  for(const n of nodes){
    for(const f of (n.files||[])){
      const key=f.assetId||f.name;
      if(seen.has(key))continue;
      seen.add(key);
      files.push({assetId:f.assetId,name:f.name,size:f.size,type:f.type||n.type});
    }
  }
  if(!files.length){ toast('选中的节点里没有文件，无法建组'); return; }
  // 分组节点放在选区右侧
  const minX=Math.min(...nodes.map(n=>n.x));
  const maxX=Math.max(...nodes.map(n=>n.x+n.w));
  const minY=Math.min(...nodes.map(n=>n.y));
  const gw=300, gh=Math.min(235,Math.max(175,files.length*42+70));
  const gx=maxX+60;
  const gname=`分组 · ${files.length} 个文件`;
  const gnode={
    id:uid(), type:'group', name:gname, fileName:gname, fileSize:'', meta:'', summary:'',
    cover:'', x:gx, y:minY, w:gw, h:gh, files
  };
  // 组信息：按类型统计
  const byType={};
  files.forEach(f=>{ const t=f.type||'note'; byType[t]=(byType[t]||0)+1; });
  gnode.meta=Object.keys(byType).map(t=>`${kindLabel(t)} ${byType[t]}`).join(' · ');
  gnode.summary=`包含 ${files.length} 个文件：${files.slice(0,3).map(f=>f.name).join('、')}${files.length>3?' 等':''}`;
  const firstImg=files.find(f=>f.type==='image');
  gnode.cover=firstImg?(fileCover(firstImg)||''):'';
  state.nodes.push(gnode);
  // 原节点降级为"已归组"：保留但不再单独展示文件
  nodes.forEach(n=>{
    n.groupId=gnode.id;
    n.files=(n.files||[]).filter(()=>false);
    n.summary=n.summary||'已归入「'+gname+'」';
  });
  state.selected=new Set([gnode.id]);
  commit(); renderAll(); renderMinimap();
  hideSelToolbar();
  toast(`已创建分组「${gname}」，收纳 ${nodes.length} 个节点`);
}

/* ============ 框选（rubber band selection） ============ */
// 屏幕矩形（stage 坐标）
function rectNorm(a,b){
  return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)};
}
// 显示/隐藏框选矩形
function showMarquee(a,b){
  const r=rectNorm(a,b);
  marqueeEl.classList.remove('hidden');
  marqueeEl.style.left=r.x+'px';
  marqueeEl.style.top=r.y+'px';
  marqueeEl.style.width=r.w+'px';
  marqueeEl.style.height=r.h+'px';
}
function hideMarquee(){ marqueeEl.classList.add('hidden'); }
// 节点世界矩形 → 屏幕矩形
function nodeScreenRect(n){
  const z=state.vp.zoom;
  return {x:state.vp.x+n.x*z,y:state.vp.y+n.y*z,w:n.w*z,h:n.h*z};
}
// 两矩形是否相交（相交即算被框中，与 Windows 一致）
function rectIntersect(a,b){
  return !(a.x+a.w<b.x||b.x+b.w<a.x||a.y+a.h<b.y||b.y+b.h<a.y);
}
// 计算框选命中的节点
function marqueeHits(r){
  return state.nodes.filter(n=>{
    const s=nodeScreenRect(n);
    return rectIntersect(r,s);
  }).map(n=>n.id);
}
// 框选进行中：实时更新选中集合
function updateMarqueeSelection(drag){
  const r=rectNorm(drag.start,drag.cur);
  const hits=marqueeHits(r);
  const ids=new Set(drag.base||[]);
  hits.forEach(id=>ids.add(id));
  state.selected=ids;
  updateSelection();
  // 实时高亮：命中的节点加 box-hit 描边
  const hitSet=new Set(hits);
  $$('.node',nodesEl).forEach(el=>el.classList.toggle('box-hit',hitSet.has(el.dataset.id)));
}
// 选区包围盒（屏幕坐标）
function selectionBounds(){
  if(!state.selected.size) return null;
  let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
  state.selected.forEach(id=>{
    const n=getNode(id); if(!n)return;
    const s=nodeScreenRect(n);
    l=Math.min(l,s.x); t=Math.min(t,s.y);
    r=Math.max(r,s.x+s.w); b=Math.max(b,s.y+s.h);
  });
  return {l,t,r,b,w:r-l,h:b-t};
}
// 显示框外浮动工具条（贴在选区上/下方外侧）
function showSelToolbar(){
  if(!state.selected.size){ hideSelToolbar(); return; }
  const b=selectionBounds(); if(!b){ hideSelToolbar(); return; }
  const st=stage.getBoundingClientRect();
  selToolbar.classList.remove('hidden');
  // 先测量再定位，避免溢出
  const tw=selToolbar.offsetWidth||200, th=selToolbar.offsetHeight||36;
  let x=b.l+b.w/2-tw/2;
  let y=b.t-th-10;                       // 默认放在框的上方外侧
  if(y<st.top+56) y=b.b+10;              // 上方放不下 → 放下方外侧
  x=clamp(x,st.left+8,st.left+stage.clientWidth-tw-8);
  y=clamp(y,st.top+58,st.top+stage.clientHeight-th-8);
  selToolbar.style.left=x+'px';
  selToolbar.style.top=y+'px';
}
function hideSelToolbar(){ selToolbar.classList.add('hidden'); }
// 加号按钮：集合框选的所有文件生成新节点
selPlus.addEventListener('pointerdown',e=>e.stopPropagation());
selPlus.addEventListener('click',e=>{
  e.stopPropagation();
  if(selGenMenu.classList.contains('hidden'))openSelGenMenu();
  else closeSelGenMenu();
});
// 工具条按钮
selToolbar.querySelectorAll('.stb-btn').forEach(b=>{
  b.addEventListener('click',e=>{
    e.stopPropagation();
    const act=b.dataset.act;
    if(act==='arrange') arrangeSelection();
    else if(act==='download') downloadSelection();
    else if(act==='group') groupSelection();
  });
});
// 点击工具条以外区域 → 收起工具条（但不清空已选中的节点）
document.addEventListener('pointerdown',e=>{
  const inAnyPanel=e.target.closest('#prompt-panel,#convert-panel,#local-panel,#settings-panel,#guide-panel,#panel-mask');
  if(!promptPanel.classList.contains('hidden')&&!inAnyPanel)closePromptPanel();
  if(!convertPanel.classList.contains('hidden')&&!inAnyPanel)closeConvertPanel();
  if(!localPanel.classList.contains('hidden')&&!e.target.closest('#local-panel'))closeLocalPanel();
  if(!e.target.closest('#sel-gen-menu')&&!e.target.closest('#sel-plus'))closeSelGenMenu();
  if(selToolbar.classList.contains('hidden'))return;
  if(e.target.closest('#sel-toolbar')||e.target.closest('#sel-plus')||e.target.closest('#sel-gen-menu'))return;
  if(e.target.closest('#storage-panel,#node-detail,.ctx-menu,.menu,.settings-panel,.guide-panel'))return;
  hideSelToolbar();
},true);
// Esc → 取消选择并收起工具条
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){ closeSelGenMenu(); closePromptPanel(); closeConvertPanel(); closeLocalPanel(); }
  if(e.key==='Escape'&&!selToolbar.classList.contains('hidden')){
    state.selected.clear(); updateSelection(); hideSelToolbar(); hideSelPlus(); hideSelFrame();
  }
},true);

/* ============ 指针交互 ============ */
stage.addEventListener('pointerdown',e=>{
  if(e.target.closest('#toolbar,#bottombar,#minimap-panel,#add-panel,#storage-panel,.menu,.ctx-menu,.blank-menu,.port-menu,.settings-panel,.guide-panel,#node-detail,#sel-plus,#sel-gen-menu,#prompt-panel,#convert-panel,#local-panel'))return;
  if(inLibraryPanel(e))return;   // 素材库面板内操作不影响画布
  // 连线引用标签：必须提前返回，否则会进入平移分支并 setPointerCapture，
  // 导致 click 事件无法在标签上触发
  // 连线引用标签 / 连线热区：提前返回，避免 setPointerCapture 吞掉 click
  if(e.target.closest('.conn-tag'))return;
  if(e.target.closest('.conn-hit'))return;
  if(e.target.closest('textarea,input'))return;
  // 任何按下都打断惯性/缩放/吸附动画，保证跟手（吸附动画要落到终点）
  cancelPanInertia(); cancelZoomAnim(); cancelSettleAnimation(true);
  const p=stagePoint(e), nodeEl=e.target.closest('.node');
  // 右键：空白处按下 → 进入平移分支（拖动可平移画布，不动则弹菜单）
  if(e.button===2&&!nodeEl){
    drag={type:'pan',start:p,vp:{...state.vp},moved:false,rightPan:true,vx:0,vy:0,lastX:p.x,lastY:p.y,lastT:performance.now()};
    stage.setPointerCapture(e.pointerId); stage.classList.add('panning'); return;
  }
  if(e.button===2)return;   // 节点上的右键 → 交给 contextmenu 处理

  // 题库节点：模式开关 / 打开网页 / 下载 JSON
  const qm=e.target.closest('[data-quiz-mode]');
  if(qm&&nodeEl){
    e.stopPropagation();
    const n=getNode(nodeEl.dataset.id);
    if(n){
      n.quizMode=qm.dataset.quizMode==='ai'?'ai':'template';
      commit(); renderNodes();
      toast(n.quizMode==='ai'?'已切换到「在线 AI 生成」':'已切换到「模板模式」：生成可刷题网页 + JSON');
    }
    return;
  }
  if(e.target.classList.contains('quiz-open-btn')&&nodeEl){
    e.stopPropagation(); const n=getNode(nodeEl.dataset.id); if(n)openQuizFile(n,'html'); return;
  }
  if(e.target.classList.contains('quiz-json-btn')&&nodeEl){
    e.stopPropagation(); const n=getNode(nodeEl.dataset.id); if(n)openQuizFile(n,'json'); return;
  }

  // 生成按钮
  if(e.target.classList.contains('gen-btn')&&nodeEl){
    const n=getNode(nodeEl.dataset.id); if(n)generateNode(n); return;
  }
  // 启动转换按钮
  if(e.target.classList.contains('conv-start-btn')&&nodeEl){
    e.stopPropagation();
    const n=getNode(nodeEl.dataset.id);
    if(n){
      if(!n.convertMode){ toast('请先点节点设置「需要怎么转换」'); openConvertPanel(n.id); return; }
      if(n.convertUseAI) runAIConvert(n); else runLocalConvert(n);
    }
    return;
  }
  if(e.target.classList.contains('del')&&nodeEl){ state.selected=new Set([nodeEl.dataset.id]); deleteSelected(); return; }

  // 加号端口：拖拽连线 / 单击弹菜单
  const portEl=e.target.closest('.port');
  if(portEl&&nodeEl){
    const id=nodeEl.dataset.id; state.linkSource=id; nodeEl.classList.add('link-source');
    drag={type:'connect',from:id,start:p,cur:p,moved:false};
    stage.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }

  if(state.tool==='link'){
    if(nodeEl){
      const id=nodeEl.dataset.id;
      if(!state.linkSource){ state.linkSource=id; toast('再点目标节点以连线'); }
      else if(state.linkSource!==id){
        if(!state.links.some(l=>l.from===state.linkSource&&l.to===id)){ state.links.push({id:uid(),from:state.linkSource,to:id,ref:true}); commit(); }
        state.linkSource=null; setTool('select');
      } else state.linkSource=null;
      renderNodes(); renderLinks();
    } else { state.linkSource=null; renderNodes(); }
    return;
  }
  if(state.mode==='pan'||e.button===1){ drag={type:'pan',start:p,vp:{...state.vp},moved:false,vx:0,vy:0,lastX:p.x,lastY:p.y,lastT:performance.now()}; stage.setPointerCapture(e.pointerId); stage.classList.add('panning'); return; }
  if(e.target.classList.contains('resize')&&nodeEl){
    const n=getNode(nodeEl.dataset.id); stage.classList.add('is-dragging'); drag={type:'resize',id:n.id,start:p,w:n.w,h:n.h,moved:false}; stage.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  if(nodeEl){
    const id=nodeEl.dataset.id;
    // 第二次按下同一个节点：取消上一次待打开的详情，避免它盖住节点导致 dblclick 丢失
    const now=performance.now();
    if(_lastNodeClick&&_lastNodeClick.id===id&&now-_lastNodeClick.at<450){
      clearTimeout(openDetail._t);
      dblPending=true;
      setTimeout(()=>{ dblPending=false; },700);
    }
    if(state.linkSource&&state.linkSource!==id){
      if(!state.links.some(l=>l.from===state.linkSource&&l.to===id)){ state.links.push({id:uid(),from:state.linkSource,to:id,ref:true}); commit(); toast('已连线'); }
      state.linkSource=null; setTool('select'); renderNodes(); renderLinks(); return;
    }
    if(!state.selected.has(id)){ if(e.shiftKey)state.selected.add(id); else state.selected=new Set([id]); }
    updateSelection();
    // 单选/Shift 多选后同样显示选区框与加号
    showSelFrame(); showSelPlus();
    stage.classList.add('is-dragging');
    drag={type:'node',start:p,moved:false,clickId:id,items:Array.from(state.selected).map(nid=>{const n=getNode(nid);return{id:nid,x:n.x,y:n.y,el:nodesEl.querySelector(`[data-id="${nid}"]`)};})};
    stage.setPointerCapture(e.pointerId); e.preventDefault();
  }else{
    // 空白处左键拖动 → 框选；不拖动则视为单击空白（清空选择）
    // Shift 拖动 = 追加到现有选择；否则从空集合开始框选
    const base=e.shiftKey?new Set(state.selected):new Set();
    state.selected=new Set(base);
    updateSelection();
    drag={type:'marquee',start:p,cur:p,base,moved:false};
    stage.setPointerCapture(e.pointerId);
    showMarquee(p,p);
  }
});
function drawConnectLine(screenPt){
  const from=getNode(state.linkSource); if(!from)return;
  const a={x:from.x+from.w/2,y:from.y+from.h/2},w=toWorld(screenPt.x,screenPt.y);
  let path=svg.querySelector('#temp-conn');
  if(!path){ path=document.createElementNS('http://www.w3.org/2000/svg','path'); path.id='temp-conn'; path.setAttribute('fill','none'); path.setAttribute('stroke','#5cb3a4'); path.setAttribute('stroke-width','2'); path.setAttribute('stroke-dasharray','5 4'); svg.appendChild(path); }
  path.setAttribute('d',`M${a.x},${a.y} C${a.x+Math.abs(w.x-a.x)*.4},${a.y} ${w.x-Math.abs(w.x-a.x)*.4},${w.y} ${w.x},${w.y}`);
}
function clearConnectLine(){ const p=svg.querySelector('#temp-conn'); if(p)p.remove(); }
stage.addEventListener('pointermove',e=>{
  if(!drag)return;
  const p=stagePoint(e),dx=p.x-drag.start.x,dy=p.y-drag.start.y;
  if(Math.abs(dx)+Math.abs(dy)>2)drag.moved=true;
  if(drag.type==='connect'){ drag.cur=p; drawConnectLine(p); }
  else if(drag.type==='marquee'){
    drag.cur=p;
    showMarquee(drag.start,p);
    updateMarqueeSelection(drag);
  }
  else if(drag.type==='pan'){
    const now=performance.now();
    const dt=Math.max(8,now-(drag.lastT||now));
    const ivx=(p.x-(drag.lastX==null?p.x:drag.lastX))/dt;
    const ivy=(p.y-(drag.lastY==null?p.y:drag.lastY))/dt;
    drag.vx=(drag.vx||0)*0.65+ivx*0.35;
    drag.vy=(drag.vy||0)*0.65+ivy*0.35;
    drag.lastX=p.x; drag.lastY=p.y; drag.lastT=now;
    state.vp.x=drag.vp.x+dx; state.vp.y=drag.vp.y+dy; applyVP();
  }
  else if(drag.type==='node'){
    const wx=dx/state.vp.zoom,wy=dy/state.vp.zoom;
    for(const it of drag.items){
      const n=getNode(it.id); if(n){n.x=it.x+wx;n.y=it.y+wy;}
      const el=it.el||(it.el=nodesEl.querySelector(`[data-id="${it.id}"]`));
      if(el){ el.style.transform=`translate(${it.x+wx}px,${it.y+wy}px)`; }
    }
    renderLinksThrottled();
    syncSelFrame();
    // 浮动输入框实时跟随被拖动的节点（方向锁定，不会左右乱跳）
    if(detailFollow&&detailNodeId&&!detailPanel.classList.contains('hidden')
       &&drag.items.some(it=>it.id===detailNodeId)){
      const dn=getNode(detailNodeId); if(dn)positionDetailNear(dn,true);
    }
  } else if(drag.type==='resize'){
    const n=getNode(drag.id); if(n){ n.w=Math.max(180,drag.w+dx/state.vp.zoom); n.h=Math.max(175,drag.h+dy/state.vp.zoom); const el=nodesEl.querySelector(`[data-id="${drag.id}"]`); if(el){el.style.width=n.w+'px';el.style.height=n.h+'px';} renderLinksThrottled(); syncSelFrame(); }
  }
});
function endDrag(e){
  if(!drag)return; const was=drag; drag=null; stage.classList.remove('panning');
  if(was.type==='marquee'){
    hideMarquee();
    $$('.node',nodesEl).forEach(el=>el.classList.remove('box-hit'));
    if(was.moved){
      // 完成框选：保留虚线选区框，显示框外浮动工具条 + 框右侧加号
      updateSelection();
      showSelFrame();
      showSelToolbar();
      showSelPlus();
      return;                                    // 框选结束，不再走下面的空白点击逻辑
    }
    // 没有真正拖动 → 视为点击空白：清空选择并收起工具条
    state.selected.clear(); updateSelection(); clearLinkSelection(); hideSelToolbar(); hideSelPlus(); hideSelFrame(); closeDetail();
    return;
  }
  if(was.type==='connect'){
    clearConnectLine();
    let targetId=null;
    if(e){ const under=document.elementFromPoint(e.clientX,e.clientY); const tNode=under&&under.closest('.node'); if(tNode&&tNode.dataset.id!==was.from)targetId=tNode.dataset.id; }
    if(targetId){
      if(!state.links.some(l=>l.from===was.from&&l.to===targetId)){ state.links.push({id:uid(),from:was.from,to:targetId,ref:true}); commit(); toast('已连线'); }
      state.linkSource=null; setTool('select');
    }else if(!was.moved){
      // 单击加号：弹出生成菜单
      openPortMenu(was.from,e?e.clientX:300,e?e.clientY:300);
    }else{
      // 拖到空白处松手：在落点创建下游节点（第四个创建入口）
      const sp=e?stagePoint(e):{x:300,y:300};
      const wp=toWorld(sp.x,sp.y);
      state.linkSource=null;
      openPortMenu(was.from,e?e.clientX:300,e?e.clientY:300,{x:wp.x-150,y:wp.y-90});
    }
    renderNodes(); renderLinks();
  }
  const afterMove=()=>{
    stage.classList.remove('is-dragging');
    renderLinks();
    commit(); renderMinimap();
    if(!selToolbar.classList.contains('hidden'))showSelToolbar();   // 工具条跟随选区
    if(!selPlus.classList.contains('hidden'))showSelPlus();          // 加号跟随选区
    // 浮动输入框跟随节点（保持锁定方向，不横跳）
    if(detailFollow&&detailNodeId&&!detailPanel.classList.contains('hidden')){
      const dn=getNode(detailNodeId); if(dn)positionDetailNear(dn,true);
    }
  };
  if(was.type==='node'&&was.moved){
    settleNodes(was.items, e&&e.altKey, afterMove);   // 磁吸 + 回弹，结束后再写历史
  }else if(was.type==='resize'&&was.moved){
    afterMove();
  }else if((was.type==='node'||was.type==='resize')&&!was.moved){
    stage.classList.remove('is-dragging');
  }
  if(was.type==='pan'&&was.moved){
    if(was.rightPan) _suppressCtxUntil=performance.now()+350;
    const idle=performance.now()-(was.lastT||0);
    if(idle<90&&Math.hypot(was.vx||0,was.vy||0)>0.05) startPanInertia(was.vx||0,was.vy||0);
    else { markSaving(); renderMinimap(); renderLinks(); }
  }
  // 单击节点（未拖动）：打开详情；单击空白（未拖动）：关闭详情
  if(was.type==='node'&&!was.moved&&was.clickId){
    clearTimeout(openDetail._t);
    const now=performance.now();
    const second=_lastNodeClick&&_lastNodeClick.id===was.clickId&&now-_lastNodeClick.at<450;
    _lastNodeClick={id:was.clickId,at:now};
    if(second){ dblPending=true; setTimeout(()=>{ dblPending=false; },700); return; }
    openDetail._t=setTimeout(()=>{
      if(dblPending)return;
      // 再点同一个节点 → 收起；点别的节点 → 切换
      const clicked=getNode(was.clickId);
      if(e&&e.target&&e.target.closest('.conv-start-btn,.gen-btn,.del,.upload-badge'))return;
      if(clicked&&clicked.type==='convert'){ openConvertPanel(was.clickId); return; }
      if(detailNodeId===was.clickId&&!detailPanel.classList.contains('hidden')){ closeDetail(); return; }
      openDetail(was.clickId);
    },320);
  }
  if(was.type==='pan'&&!was.moved&&!was.rightPan){ closeDetail(); closeStorage(); }
}
stage.addEventListener('pointerup',endDrag);
stage.addEventListener('pointercancel',endDrag);

// 双击节点：上传文件作为该节点的资料/缩略图
let dblTargetId=null, dblPending=false, _lastNodeClick=null;
stage.addEventListener('dblclick',e=>{
  if(inLibraryPanel(e))return;
  const nodeEl=e.target.closest('.node');
  if(!nodeEl)return;
  dblPending=true;
  clearTimeout(openDetail._t);
  closeDetail();
  uploadToNode(nodeEl.dataset.id);
  setTimeout(()=>{ dblPending=false; },400);
});
stage.addEventListener('wheel',e=>{
  if(inLibraryPanel(e))return;                       // 面板内滚轮不缩放画布
  e.preventDefault(); const p=stagePoint(e); zoomAt(p.x,p.y,Math.pow(0.999,e.deltaY));
},{passive:false});

/* ============ 键盘 ============ */
document.addEventListener('keydown',e=>{
  const typing=/INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if(typing)return;
  // 指针在素材库面板内时，画布级快捷键不生效（Esc / Ctrl+A 仍生效）
  const libFocus=libPointerInside&&!storagePanel.classList.contains('hidden');
  if(libFocus&&!['Escape','a','A'].includes(e.key)&&!((e.ctrlKey||e.metaKey)&&['a','A'].includes(e.key)))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){ e.preventDefault(); e.shiftKey?redo():undo(); return; }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){ e.preventDefault(); redo(); return; }
  if(e.key==='Delete'||e.key==='Backspace'){
    e.preventDefault();
    if(!deleteSelectedLink()) deleteSelected();   // 有选中连线先删连线，否则删节点
  }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){ e.preventDefault(); duplicateSelected(); }
  if(e.code==='Space'&&!e.repeat){ e.preventDefault(); setMode('pan'); }
  if(e.key==='Escape'){
    // 素材库多选模式下 Esc 只退出多选，不关面板
    if(libMulti && !storagePanel.classList.contains('hidden')){
      libMulti=false; libSel.clear(); renderStorage(); return;
    }
    closeAdd(); closeMenus(); closeSettings(); closeDetail(); closeStorage(); guidePanel.classList.add('hidden'); state.linkSource=null; clearLinkSelection(); setTool('select');
  }
  // Ctrl 进入素材库多选模式
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&!storagePanel.classList.contains('hidden')&&document.activeElement!==storageSearch){
    e.preventDefault(); libMulti=true; renderStorage(); toast('已进入多选模式，点击素材进行选择');
  }
  if(e.key==='f')fitView();
});
document.addEventListener('keyup',e=>{ if(e.code==='Space'&&state.mode==='pan')setMode('select'); });
function closeMenus(){ [contextMenu,blankMenu,portMenu,moreMenu].forEach(m=>m.classList.add('hidden')); }
function closeSettings(){ settingsPanel.classList.add('hidden'); syncPanelMask(); }

/* ============ 右键菜单 ============ */
stage.addEventListener('contextmenu',e=>{
  if(inLibraryPanel(e))return;                       // 面板内右键不弹画布菜单
  e.preventDefault(); if(performance.now()<_suppressCtxUntil) return;   // 右键拖动平移结束，不弹菜单
  const nodeEl=e.target.closest('.node');
  closeMenus();
  if(nodeEl){
    if(!state.selected.has(nodeEl.dataset.id)){ state.selected=new Set([nodeEl.dataset.id]); renderNodes(); renderLinks(); }
    const hasFiles=state.nodes.some(n=>state.selected.has(n.id)&&(n.files||[]).length);
    const convBtn=contextMenu.querySelector('[data-action="convert"]');
    if(convBtn) convBtn.classList.toggle('hidden',!hasFiles);
    contextMenu.style.left=Math.min(e.clientX,window.innerWidth-180)+'px';
    contextMenu.style.top=Math.min(e.clientY,window.innerHeight-230)+'px';
    contextMenu.classList.remove('hidden');
  }else{
    const bp=stagePoint(e); blankAt=toWorld(bp.x,bp.y);
    blankMenu.style.left=Math.min(e.clientX,window.innerWidth-240)+'px';
    blankMenu.style.top=Math.min(e.clientY,window.innerHeight-300)+'px';
    blankMenu.classList.remove('hidden');
  }
});
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#context-menu'))contextMenu.classList.add('hidden');
  if(!e.target.closest('#blank-menu'))blankMenu.classList.add('hidden');
  if(!e.target.closest('#port-menu'))portMenu.classList.add('hidden');
  if(!e.target.closest('#add-panel')&&!e.target.closest('#btn-add'))closeAdd();
  if(!e.target.closest('#storage-panel')&&!e.target.closest('[data-tool="storage"]'))closeStorage();
  if(!e.target.closest('#more-menu')&&!e.target.closest('#btn-more'))moreMenu.classList.add('hidden');
});

/* ============ 小地图 ============ */
minimap.addEventListener('pointerdown',e=>{
  const r=minimap.getBoundingClientRect(),m=minimap._map; if(!m)return;
  const wx=(e.clientX-r.left)/m.s-m.ox,wy=(e.clientY-r.top)/m.s-m.oy;
  state.vp.x=stage.clientWidth/2-wx*state.vp.zoom; state.vp.y=stage.clientHeight/2-wy*state.vp.zoom; applyVP();
});
$('#mm-fold').addEventListener('click',()=>{
  const p=$('#minimap-panel'); p.classList.toggle('folded');
  $('#mm-fold').textContent=p.classList.contains('folded')?'+':'−'; setTimeout(renderMinimap,0);
});

/* ============ 按钮 ============ */
$('#btn-add').addEventListener('click',e=>{
  e.stopPropagation();
  if(addPanel.classList.contains('hidden'))openAdd(); else closeAdd();
});
addSearch.addEventListener('input',()=>buildAddPanel(addSearch.value));
$$('#toolbar .tool').forEach(b=>b.addEventListener('click',()=>{
  const t=b.dataset.tool;
  if(t==='material'){ fileInput.dataset.mode='file'; fileInput.click(); }
  else if(t==='storage'){ storagePanel.classList.contains('hidden')?openStorage():closeStorage(); }
  else if(t==='fit')fitView();
  else setTool(t);
}));
$('#mode-select').addEventListener('click',()=>setMode('select'));
$('#mode-pan').addEventListener('click',()=>setMode('pan'));
$('#btn-fit').addEventListener('click',fitView);
$('#btn-zoom-in').addEventListener('click',()=>zoomAt(stage.clientWidth/2,stage.clientHeight/2,1.2));
$('#btn-zoom-out').addEventListener('click',()=>zoomAt(stage.clientWidth/2,stage.clientHeight/2,1/1.2));
zoomLabel.addEventListener('click',()=>{
  const p={x:stage.clientWidth/2,y:stage.clientHeight/2},old=state.vp.zoom;
  state.vp.x=p.x-(p.x-state.vp.x)/old; state.vp.y=p.y-(p.y-state.vp.y)/old; state.vp.zoom=1; applyVP();
});
$('#btn-eye').addEventListener('click',()=>{ state.showLinks=!state.showLinks; renderLinks(); updateButtons(); toast(state.showLinks?'显示连线':'隐藏连线'); });
$('#btn-undo').addEventListener('click',undo);
$('#btn-redo').addEventListener('click',redo);
$('#project-name').addEventListener('change',e=>{
  state.projectName=e.target.value.trim()||'未命名画布';
  e.target.value=state.projectName;
  const c=state.canvases[state.activeCanvasId];
  if(c) c.name=state.projectName;
  renderCanvasList(); markSaving();
});

// 设置面板
$('#btn-settings').addEventListener('click',()=>{
  syncCfgUI();
  if(settingsPanel.classList.contains('hidden')) closeOtherPanels(settingsPanel);
  settingsPanel.classList.toggle('hidden');
  syncPanelMask(); loadAiCfgFromBackend();
});
$('#btn-local').addEventListener('click',e=>{ e.stopPropagation(); openLocalPanel(); });
// OCR 引擎卡片（对应 Umi-OCR 的「当前接口」）
document.querySelectorAll('#lc-engines .lc-engine').forEach(b=>b.addEventListener('click',()=>{
  const e=b.dataset.engine;
  state.cfg.local=state.cfg.local||{}; state.cfg.local.umiocr=state.cfg.local.umiocr||{};
  state.cfg.local.umiocr.engine=e;
  state.cfg.local.umiocr.lang=OCR_ENGINES[e].defaultLang;  // 换引擎重置语言
  syncLocalUI();
}));
// 加速后端卡片（CPU / CUDA / DirectML）
document.querySelectorAll('#lc-accels .lc-engine').forEach(b=>b.addEventListener('click',()=>{
  const a=b.dataset.accel;
  state.cfg.local=state.cfg.local||{}; state.cfg.local.umiocr=state.cfg.local.umiocr||{};
  state.cfg.local.umiocr.accel=a;
  syncLocalUI();
}));
// 复制替换命令
$('#lc-copy').addEventListener('click',async()=>{
  const txt=accelCommand(ocrAccel());
  try{
    await navigator.clipboard.writeText(txt);
    toast('命令已复制到剪贴板');
  }catch(e){
    const ta=$('#lc-cmd'); ta.focus(); ta.select();
    toast('已选中命令，按 Ctrl+C 复制');
  }
});
$('#lcb-start').addEventListener('click',startUmiViaBackend);
$('#lcb-open').addEventListener('click',openUmiFolder);
$('#lcb-show').addEventListener('click',showUmiWindow);
// 本地 OCR 切换：Xiaomi-OCR / Umi-OCR
document.querySelectorAll('#local-panel .lc-model').forEach(b=>b.addEventListener('click',()=>{
  state.cfg.local=state.cfg.local||{};
  state.cfg.local.ocrKind=b.dataset.model==='umi'?'umi':'xiaomi';
  syncLocalUI();
  if(ocrKind()==='xiaomi') probeXiaomi();
  else probeBackend();
}));
$('#lx-start').addEventListener('click',onXiaomiStartClick);
$('#lx-open').addEventListener('click',openXiaomiFolder);
$('#lc-test').addEventListener('click',testLocalConn);
$('#lc-save').addEventListener('click',saveLocalCfg);
$('#local-panel .lc-save').addEventListener('click',saveLocalCfg);
// 每个面板的按钮用精确选择器绑定，避免 .sp-close/.sp-cancel 撞车
$('#local-panel .sp-close').addEventListener('click',closeLocalPanel);
$('#local-panel .sp-cancel').addEventListener('click',closeLocalPanel);
$('#settings-panel .sp-close').addEventListener('click',closeSettings);
$('#settings-panel .sp-cancel').addEventListener('click',closeSettings);
$('#settings-panel .sp-save').addEventListener('click',async()=>{
  const base=$('#cfg-base').value.trim();
  const keyIn=$('#cfg-key').value.trim();
  const model=$('#cfg-model').value.trim();
  const temp=parseFloat($('#cfg-temp').value)||0.7;
  const maxtok=parseInt($('#cfg-maxtok').value)||2048;
  state.cfg={ ...state.cfg, base, model, temp, maxtok };
  // 云端纯浏览器版：密钥只写进本浏览器的 localStorage，绝不发送到任何服务器
  if(CLOUD_MODE){
    state.cfg.key=keyIn;
    state.cfg.aiHasKey=!!keyIn;
    state.cfg.aiKeyMask=keyIn?('••••'+keyIn.slice(-4)):'';
    persist(); syncCfgUI(); closeSettings();
    toast(keyIn?'已保存 · 密钥仅存本浏览器，不会上传':'已保存');
    return;
  }
  // 优先把密钥存进本机后端（浏览器不留密钥）
  let inBackend=false;
  try{
    const r=await fetch(backendUrl()+'/api/ai/config',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({base,key:keyIn,model,temp,maxtok,provider:($('#cfg-provider')||{}).value||''})
    });
    if(r.ok){ const d=await r.json(); inBackend=!!d.hasKey; state.cfg.aiKeyMask=d.keyMask||''; state.cfg.aiHasKey=inBackend; }
  }catch(e){ /* 后端未运行 */ }
  if(inBackend){
    state.cfg.key='';                 // 浏览器不留密钥
    persist(); syncCfgUI(); closeSettings();
    toast('已保存 · 密钥存于本机后端');
  }else{
    state.cfg.key=keyIn;              // 后端不可用 → 暂存浏览器
    state.cfg.aiHasKey=false;
    persist(); syncCfgUI(); closeSettings();
    toast(keyIn?'已保存 · 后端未运行，密钥暂存浏览器（建议启动后端后再存一次）':'已保存');
  }
});
$('#cfg-test').addEventListener('click',testAiConn);
$('#cfg-fix-model').addEventListener('click',fixModelName);
// 服务商切换 → 自动填地址与模型
$('#cfg-provider').addEventListener('change',e=>{ syncProviderUI(e.target.value,false); });
$('#cfg-model').addEventListener('change',onModelChange);
$('#cfg-model').addEventListener('input',onModelChange);
$('#cfg-maxtok').addEventListener('input',syncMaxtokHint);
// 手动改地址 → 视为自定义
$('#cfg-base').addEventListener('input',()=>{
  const cur=($('#cfg-provider')||{}).value;
  const p=aiProvider(cur);
  if(p&&p.base&&$('#cfg-base').value.trim()!==p.base.replace(/\/$/,'')){
    $('#cfg-provider').value='custom';
    const cp=aiProvider('custom');
    $('#cfg-provider-tip').innerHTML=cp?esc(cp.tip):'';
    fillModelList([]);
  }
});
// 引导
$('#sp2-export-mcp').addEventListener('click',exportMaterialsToMcp);
$('#btn-guide').addEventListener('click',()=>{ closeOtherPanels(guidePanel); guidePanel.classList.remove('hidden'); syncPanelMask(); });
$('.gp-close').addEventListener('click',()=>{ guidePanel.classList.add('hidden'); syncPanelMask(); localStorage.setItem('final-aid-guide-seen','1'); });
$('.gp-ok').addEventListener('click',()=>{ guidePanel.classList.add('hidden'); syncPanelMask(); localStorage.setItem('final-aid-guide-seen','1'); });

// 更多菜单
$('#btn-more').addEventListener('click',e=>{ e.stopPropagation(); moreMenu.classList.toggle('hidden'); });
async function handleMenu(action){
  if(action==='new'){ newCanvas(); }
  if(action==='clear'){ if(state.nodes.length&&await uiConfirm('清空画布','所有节点和连线都会被删除，且无法恢复。',true)){ state.nodes=[];state.links=[];state.selected.clear();commit();renderAll(); } }
  if(action==='export'){
    const data={version:1,name:state.projectName,nodes:state.nodes,links:state.links};
    const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),a=document.createElement('a');
    a.href=URL.createObjectURL(blob); a.download=(state.projectName||'期末急救包')+'.json'; a.click(); URL.revokeObjectURL(a.href); toast('已导出 JSON');
  }
  if(action==='import'){ fileInput.dataset.mode='json'; fileInput.click(); }
  if(action==='quiz'){ openQuizImport(null); }
  moreMenu.classList.add('hidden');
}
$$('#more-menu button').forEach(b=>b.addEventListener('click',()=>handleMenu(b.dataset.action)));
// 题库节点详情里的导入 / 格式说明
const ndQuizImport=$('#nd-quiz-import'), ndQuizHelp=$('#nd-quiz-help');
if(ndQuizImport) ndQuizImport.addEventListener('click',()=>{ if(detailNodeId) openQuizImport(detailNodeId); });
if(ndQuizHelp) ndQuizHelp.addEventListener('click',()=>openQuizImport(detailNodeId,'help'));

// 菜单项
$$('#context-menu .ctx-item').forEach(b=>b.addEventListener('click',async()=>{
  const a=b.dataset.action,id=Array.from(state.selected)[0];
  if(a==='generate'&&id){ const n=getNode(id); if(NODE_TYPES[n.type].group==='mat')openPortMenu(id,parseInt(contextMenu.style.left),parseInt(contextMenu.style.top)); else generateNode(n); }
  if(a==='convert'){
    const sources=[...state.selected].map(nid=>getNode(nid)).filter(Boolean);
    const n=await createConvertFromNodes(sources);
    if(n) openConvertPanel(n.id);
  }
  if(a==='duplicate')duplicateSelected();
  if(a==='rename')renameSelected();
  if(a==='delete')deleteSelected();
  contextMenu.classList.add('hidden');
}));
$$('#blank-menu .blank-item').forEach(b=>b.addEventListener('click',()=>{
  const a=b.dataset.action,at=blankAt||centerOfWorld();
  if(a==='material')fileInput.dataset.mode='file',fileInput.click();
  if(a==='generate'){ addAnchor=at; openAdd(at); }
  if(a==='teacher'){ addAnchor=at; openAdd(at); }
  if(a==='fit')fitView();
  if(a==='link'){ setTool('link'); toast('连线模式：点起点节点再点终点节点'); }
  if(a==='storage')openStorage();
  if(a==='paste')toast('剪贴板内容需在浏览器授权后可用');
  if(a==='upload'){ fileInput.dataset.mode='file'; fileInput.click(); }
  blankMenu.classList.add('hidden');
}));
/* ============ 多画布（一门课一张画布） ============ */
function hasRunningTasks(){ return state.nodes.some(n=>n.generating||n.converting); }
function setSidebarOpen(open,save){
  const app=document.getElementById('app');
  if(app) app.classList.toggle('cs-side',!!open);
  const btn=$('#cs-open'); if(btn) btn.classList.toggle('hidden',!!open);
  if(save!==false) localStorage.setItem(SIDEBAR_KEY,open?'1':'0');
}
function canvasOrdered(){
  return Object.values(state.canvases).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
}
function renderCanvasList(){
  const box=$('#cs-list'); if(!box) return;
  const list=canvasOrdered();
  box.innerHTML=list.map(c=>{
    const active=c.id===state.activeCanvasId;
    const name=esc(c.name||'未命名画布');
    const count=(c.nodes||[]).length;
    return `<div class="cs-item${active?' active':''}" data-id="${c.id}" title="${name}">
      <span class="cs-dot"></span>
      <span class="cs-name">${name}</span>
      <span class="cs-num">${count}</span>
      <span class="cs-ops">
        <button data-act="rename" title="重命名"><svg viewBox="0 0 24 24"><path d="M4 20h4L18 10l-4-4L4 16z"/><path d="M14 6l4 4"/></svg></button>
        <button data-act="del" title="删除"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </span>
    </div>`;
  }).join('');
  const total=$('#cs-total'); if(total) total.textContent=list.length+' 张';
}
// 切换画布前先把当前画布内容写回，再装载目标画布
function switchCanvas(id){
  if(!id||id===state.activeCanvasId) return false;
  if(hasRunningTasks()){ toast('请等当前生成/转换完成再切换画布'); return false; }
  const target=state.canvases[id]; if(!target) return false;
  syncActiveCanvas();
  state.activeCanvasId=id;
  state.nodes=target.nodes||[]; state.links=target.links||[];
  state.vp=target.vp||{ x:40, y:36, zoom:0.72 };
  state.projectName=target.name||'未命名画布';
  state.selected.clear(); state.selectedLink=null; state.linkSource=null;
  $('#project-name').value=state.projectName;
  closeDetail(); hideSelToolbar(); hideSelPlus(); hideSelFrame();
  history=[snapshot()]; hIndex=0;
  resetAnimPriming();
  applyVP(); renderAll(); renderCanvasList(); persist();
  toast('已切换到「'+state.projectName+'」');
  return true;
}
async function newCanvas(){
  if(hasRunningTasks()){ toast('请等当前生成/转换完成后再新建画布'); return; }
  const name=(await uiPrompt('新建画布','新画布','例如：高等数学 / 线性代数 / 大学物理')||'').trim();
  if(!name) return;
  syncActiveCanvas();
  const id='c_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  state.canvases[id]={ id, name, nodes:[], links:[], vp:{ x:40, y:36, zoom:0.72 }, createdAt:Date.now(), mtime:Date.now() };
  state.activeCanvasId=id;
  state.nodes=[]; state.links=[]; state.vp={ x:40, y:36, zoom:0.72 };
  state.projectName=name; $('#project-name').value=name;
  state.selected.clear(); state.selectedLink=null; state.linkSource=null;
  closeDetail(); hideSelToolbar(); hideSelPlus(); hideSelFrame();
  history=[snapshot()]; hIndex=0;
  resetAnimPriming();
  applyVP(); renderAll(); renderCanvasList(); persist();
  toast('已新建画布「'+name+'」');
}
async function renameCanvas(id){
  const c=state.canvases[id]; if(!c) return;
  const name=(await uiPrompt('重命名画布',c.name||'未命名画布')||'').trim();
  if(!name) return;
  c.name=name; c.mtime=Date.now();
  if(id===state.activeCanvasId){ state.projectName=name; $('#project-name').value=name; }
  renderCanvasList(); persist();
  toast('已重命名为「'+name+'」');
}
async function deleteCanvas(id){
  const ids=Object.keys(state.canvases);
  if(ids.length<=1){ toast('至少保留一张画布'); return; }
  if(hasRunningTasks()){ toast('请等当前生成/转换完成后再删除画布'); return; }
  const c=state.canvases[id]; if(!c) return;
  if(!(await uiConfirm('删除画布「'+(c.name||'未命名画布')+'」？','其中的节点和连线会一起删除，且无法恢复。',true))) return;
  const wasActive=id===state.activeCanvasId;
  delete state.canvases[id];
  if(wasActive){
    const next=canvasOrdered()[0];
    state.activeCanvasId=next.id;
    state.nodes=next.nodes||[]; state.links=next.links||[];
    state.vp=next.vp||{ x:40, y:36, zoom:0.72 };
    state.projectName=next.name||'未命名画布'; $('#project-name').value=state.projectName;
    state.selected.clear(); state.selectedLink=null; state.linkSource=null;
    closeDetail(); hideSelToolbar(); hideSelPlus(); hideSelFrame();
    history=[snapshot()]; hIndex=0;
    resetAnimPriming();
    applyVP(); renderAll();
  }
  renderCanvasList(); persist();
  toast('已删除画布「'+(c.name||'未命名画布')+'」');
}
// 画布侧边栏交互
$('#cs-toggle').addEventListener('click',()=>setSidebarOpen(false));
$('#cs-open').addEventListener('click',()=>setSidebarOpen(true));
$('#cs-new').addEventListener('click',newCanvas);
$('#cs-list').addEventListener('click',e=>{
  const item=e.target.closest('.cs-item'); if(!item) return;
  const id=item.dataset.id;
  const op=e.target.closest('button[data-act]');
  if(op){
    e.stopPropagation();
    if(op.dataset.act==='rename') renameCanvas(id);
    else if(op.dataset.act==='del') deleteCanvas(id);
    return;
  }
  switchCanvas(id);
});

/* ============ 文件输入 / 拖放 / 粘贴 ============ */
// 批量上传文件到指定节点：同类型文件共用该节点，追加到 files 数组
async function applyFilesToNode(n, files){
  normalizeNode(n);
  const added=[];
  for(const f of files){
    const type=detectFileType(f.name);
    const size=fileSizeText(f);
    let cover='';
    if(type==='image') cover=await readImageCover(f);
    const assetId=ensureAsset({ name:f.name, cover, size, type, blob:f });
    added.push({ assetId, name:f.name, size, type });   // 只存引用，封面在收纳盒里
  }
  n.files.push(...added);
  // 节点自身字段镜像第一个文件（保持兼容）
  const first=n.files[0];
  n.cover=fileCover(first)||n.cover; n.fileName=first.name; n.fileSize=first.size;
  n.name=n.name&&!/^文件\d*$/.test(n.name)?n.name:first.name;
  n.meta=n.files.length+' 个文件';
  n.input=null;   // 文件变了，创建时预填充的上游快照作废
  n.summary=(n.summary&&!n.summary.startsWith('资料已更新')?n.summary:'')+ (n.summary?' ':'') +'共 '+n.files.length+' 个文件：'+n.files.map(f=>f.name).slice(0,3).join('、');
  commit(); renderNodes(); renderMinimap();
  if(!detailPanel.classList.contains('hidden') && detailNodeId===n.id) openDetail(n.id);
  toast('已添加 '+added.length+' 个文件到该节点（共 '+n.files.length+' 个）');
}
function uploadToNode(id,multi){
  dblTargetId=id;
  fileInput.dataset.mode='node';
  fileInput.multiple = multi!==false;
  fileInput.click();
}
fileInput.addEventListener('change',async e=>{
  const files=Array.from(e.target.files||[]),mode=fileInput.dataset.mode; fileInput.dataset.mode='';
  if(mode==='json'){
    if(!files[0])return;
    try{ const d=JSON.parse(await files[0].text()); if(!Array.isArray(d.nodes))throw 0;
      state.nodes=d.nodes;state.links=d.links||[];state.projectName=d.name||'导入的画布';$('#project-name').value=state.projectName;
      const cv=state.canvases[state.activeCanvasId]; if(cv) cv.name=state.projectName;
      state.selected.clear();commit();resetAnimPriming();renderAll();fitView();renderCanvasList();persist();toast('导入成功');
    }catch(err){ toast('JSON 格式不正确'); }
  } else if(mode==='node'){
    if(!files[0]||!dblTargetId){ e.target.value=''; return; }
    const n=getNode(dblTargetId); dblTargetId=null;
    if(!n){ e.target.value=''; return; }
    await applyFilesToNode(n,files);
  } else if(mode==='lib'){
    // 上传到素材库指定文件夹（'' = 根目录）
    const catId=libUploadCat||''; libUploadCat=null;
    if(!files.length){ e.target.value=''; return; }
    for(const f of files){
      const type=detectFileType(f.name);
      const size=fileSizeText(f);
      let cover='';
      if(type==='image') cover=await readImageCover(f);
      const id=ensureAsset({name:f.name,cover,size,type,blob:f});
      const a=getAsset(id);
      if(a) a.catId=catId;
    }
    commit(); renderStorage();
    const cat=catById(catId);
    toast('已上传 '+files.length+' 个素材'+(cat&&cat.kind==='folder'?'到「'+cat.name+'」':''));
  } else await handleFiles(files);
  e.target.value='';
});
let dragDepth=0; const dropOverlay=$('#drop-overlay');
// 只认"外部真实文件"拖入：详情面板打开时不触发，内部 @引用拖动(text/plain)也不触发
function isExternalFileDrag(e){
  if(!detailPanel.classList.contains('hidden'))return false;
  const types=e.dataTransfer?Array.from(e.dataTransfer.types):[];
  if(types.includes('text/plain')&&!types.includes('Files'))return false;
  return types.includes('Files');
}
stage.addEventListener('dragenter',e=>{ if(!isExternalFileDrag(e))return; if(inLibraryPanel(e))return; e.preventDefault(); dragDepth++; dropOverlay.classList.remove('hidden'); });
stage.addEventListener('dragover',e=>{ if(inLibraryPanel(e))return; e.preventDefault(); });
stage.addEventListener('dragleave',e=>{ if(!isExternalFileDrag(e))return; if(inLibraryPanel(e))return; dragDepth--; if(dragDepth<=0){dragDepth=0;dropOverlay.classList.add('hidden');} });
stage.addEventListener('drop',e=>{
  if(!isExternalFileDrag(e))return;
  if(inLibraryPanel(e))return;                       // 落到面板 → 进素材库，不进画布
  e.preventDefault(); dragDepth=0; dropOverlay.classList.add('hidden');
  if(e.dataTransfer.files.length){
    // 节点生成在鼠标松开的位置（而不是画布中心）
    const p=stagePoint(e);
    handleFiles(e.dataTransfer.files, toWorld(p.x,p.y));
  }
});
document.addEventListener('paste',e=>{
  const items=Array.from(e.clipboardData?.items||[]);
  const imgs=items.filter(i=>i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
  if(imgs.length){ e.preventDefault(); handleFiles(imgs); }
});

/* ============ 提示 ============ */
function toast(msg){ toastEl.textContent=msg;toastEl.classList.remove('hidden');clearTimeout(toast._t);toast._t=setTimeout(()=>toastEl.classList.add('hidden'),2000); }
// 内置输入/确认弹窗：部分 WebView 禁用了 prompt()/confirm()，这里统一用 DOM 弹窗
function uiDialog(opts){
  return new Promise(resolve=>{
    const wrap=document.createElement('div');
    wrap.className='ui-modal';
    const card=document.createElement('div');
    card.className='ui-card'+(opts.danger?' danger':'');
    const title=document.createElement('div'); title.className='ui-title'; title.textContent=opts.title||'';
    card.appendChild(title);
    if(opts.desc){ const d=document.createElement('div'); d.className='ui-desc'; d.textContent=opts.desc; card.appendChild(d); }
    let input=null;
    if(opts.input){
      input=document.createElement('input');
      input.className='ui-input'; input.type='text';
      input.value=opts.value||''; input.placeholder=opts.placeholder||'';
      card.appendChild(input);
    }
    const actions=document.createElement('div'); actions.className='ui-actions';
    const cancel=document.createElement('button'); cancel.className='ui-btn ui-cancel'; cancel.textContent=opts.cancelText||'取消';
    const ok=document.createElement('button'); ok.className='ui-btn ui-ok'; ok.textContent=opts.okText||'确定';
    actions.appendChild(cancel); actions.appendChild(ok); card.appendChild(actions);
    wrap.appendChild(card);
    let done=false;
    const finish=v=>{ if(done)return; done=true; wrap.remove(); document.removeEventListener('keydown',onKey,true); resolve(v); };
    const onKey=e=>{
      if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); finish(opts.input?null:false); }
      else if(e.key==='Enter'&&(!opts.input||document.activeElement===input)){ e.preventDefault(); e.stopPropagation(); finish(opts.input?input.value:true); }
    };
    cancel.addEventListener('click',()=>finish(opts.input?null:false));
    ok.addEventListener('click',()=>finish(opts.input?input.value:true));
    wrap.addEventListener('pointerdown',e=>{ if(e.target===wrap) finish(opts.input?null:false); });
    document.addEventListener('keydown',onKey,true);
    document.body.appendChild(wrap);
    setTimeout(()=>{ if(input){ input.focus(); input.select(); } else ok.focus(); },30);
  });
}
function uiPrompt(title,value,desc){ return uiDialog({title,value,desc,input:true}); }
function uiConfirm(title,desc,danger){ return uiDialog({title,desc,input:false,danger,okText:danger?'删除':'确定'}); }
window.addEventListener('resize',()=>renderMinimap());

/* ============ 画布指令执行（MCP → 后端 → 本页） ============ */
// 外部 AI（Claude Desktop / Cursor 等）通过 MCP 发起指令 → 后端投递 → 这里在页面里真正干活
function canvasNodeBrief(n){
  const out=getNodeOutput(n);
  return { id:n.id, type:n.type, name:n.name,
    summary:out?String(out.summary||'').slice(0,160):'',
    files:(n.files||[]).map(f=>f.name),
    convertMode:n.convertMode||'', genMeta:outputMetaLabel(out), status:n.status||'',
    isMd:!!(out&&out.type==='markdown'), x:n.x, y:n.y };
}
async function execCanvasAction(action, p){
  p=p||{};
  switch(action){
    case 'get_state':
      return { project:state.projectName, nodeCount:state.nodes.length,
        nodes:state.nodes.map(canvasNodeBrief),
        links:state.links.map(l=>({id:l.id,from:l.from,to:l.to,ref:!!l.ref})),
        materials:state.storage.map(a=>({id:a.id,name:a.name,type:a.type,size:a.size})) };
    case 'list_nodes':
      return { count:state.nodes.length, nodes:state.nodes.map(canvasNodeBrief) };
    case 'create_node': {
      const type=NODE_TYPES[p.type]?p.type:'note';
      const at=(p.x!=null&&p.y!=null)?{x:Number(p.x),y:Number(p.y)}:null;
      const n=addNode(type,at);
      if(p.name) n.name=String(p.name);
      commit(); renderAll();
      return { id:n.id, type:n.type, name:n.name };
    }
    case 'import_material': {
      const b64=String(p.dataBase64||'');
      if(!b64) throw new Error('缺少文件数据 dataBase64');
      const bin=atob(b64);
      const buf=new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++) buf[i]=bin.charCodeAt(i);
      const name=String(p.name||'未命名文件');
      const file=new File([buf],name);
      const size=fileSizeText(file);
      const type=detectFileType(name);
      const target=p.nodeId?getNode(String(p.nodeId)):null;
      if(p.nodeId&&!target) throw new Error('目标节点不存在: '+p.nodeId);
      let cover='';
      if(type==='image') cover=await readImageCover(file);
      const assetId=ensureAsset({ name, cover, size, type, blob:file });
      if(target){
        target.files=target.files||[];
        target.files.push({ assetId, name, size, type });
        commit(); renderAll();
        return { assetId, name, nodeId:target.id, attached:true };
      }
      const at=(p.x!=null&&p.y!=null)?{x:Number(p.x),y:Number(p.y)}:null;
      await handleFiles([file],at);          // 复用既有导入：建节点 + 存 IndexedDB + 登记素材
      const created=state.nodes[state.nodes.length-1];
      return { assetId, name, nodeId:created&&created.id||'', attached:false };
    }
    case 'run_convert': {
      const n=getNode(String(p.nodeId||''));
      if(!n) throw new Error('节点不存在: '+p.nodeId);
      if(p.mode) n.convertMode=String(p.mode);
      if(p.useAI!=null) n.convertUseAI=!!p.useAI;
      if(!n.convertMode) throw new Error('未指定转换方式（mode）');
      const r=n.convertUseAI?await runAIConvert(n):await runLocalConvert(n);
      const rs=Array.isArray(r)?r:(r?[r]:[]);
      return { nodeId:n.id, mode:n.convertMode,
        results:rs.filter(Boolean).map(x=>{
          const o=getNodeOutput(x);
          return { id:x.id, name:x.name, genMeta:outputMetaLabel(o), summary:String((o&&o.summary)||'').slice(0,200) };
        }) };
    }
    case 'run_generate': {
      const n=getNode(String(p.nodeId||''));
      if(!n) throw new Error('节点不存在: '+p.nodeId);
      if(p.prompt){ n.prompt=String(p.prompt); n.promptIsDefault=false; }
      const r=await generateNode(n);
      const ro=getNodeOutput(r);
      return { nodeId:n.id, resultId:(r&&r.id)||'', name:(r&&r.name)||'',
        genMeta:outputMetaLabel(ro), summary:String((ro&&ro.summary)||'').slice(0,300) };
    }
    case 'connect': {
      const a=getNode(String(p.from||'')), b=getNode(String(p.to||''));
      if(!a||!b) throw new Error('节点不存在: '+(!a?p.from:p.to));
      if(state.links.some(l=>l.from===a.id&&l.to===b.id)) return { ok:true, exists:true };
      const id=uid();
      state.links.push({ id, from:a.id, to:b.id, ref:true });
      commit(); renderAll();
      return { ok:true, linkId:id, from:a.id, to:b.id };
    }
    case 'delete_node': {
      const id=String(p.id||p.nodeId||'');
      if(!getNode(id)) throw new Error('节点不存在: '+id);
      state.nodes=state.nodes.filter(x=>x.id!==id);
      state.links=state.links.filter(l=>l.from!==id&&l.to!==id);
      commit(); renderAll();
      return { ok:true, deleted:id };
    }
    default: throw new Error('未知动作: '+action);
  }
}
// 轮询领取后端投递的指令
let canvasLoopStarted=false;
async function canvasLoop(){
  if(canvasLoopStarted) return;
  if(CLOUD_MODE) return;          // 云端版没有本地后端，不轮询画布指令
  canvasLoopStarted=true;
  for(;;){
    try{
      window.__cvPoll=(window.__cvPoll||0)+1;
      if(!window.__cvClient) window.__cvClient='cv-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
      const r=await fetch(backendUrl()+'/api/canvas/poll',{headers:{'X-Canvas-Client':window.__cvClient}});
      if(!r.ok) throw new Error('HTTP '+r.status);
      const d=await r.json();
      if(d&&d.id){
        window.__cvLast=d.action;
        const payload={ id:d.id, ok:true, result:null };
        try{ payload.result=await execCanvasAction(d.action,d.params||{}); }
        catch(e){ payload.ok=false; payload.error=String(e&&e.message||e); }
        try{
          await fetch(backendUrl()+'/api/canvas/result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        }catch(e){}
      }
    }catch(e){
      await new Promise(r=>setTimeout(r,3000));
    }
  }
}

/* ============ 启动 ============ */
// 云端纯浏览器版：改写本地相关文案、禁用本地服务入口（密钥与数据都只在浏览器内）
function applyCloudModeUI(){
  if(!CLOUD_MODE) return;
  const settingsNote=$('#settings-panel .sp-note');
  if(settingsNote) settingsNote.innerHTML='<b>云端纯浏览器版</b>：API Key 只保存在你自己的浏览器里，<b>不会上传、不会被其他用户看到</b>；换浏览器或清理缓存后需要重填。';
  const localNote=$('#local-panel .sp-note');
  if(localNote) localNote.innerHTML='<b>云端纯浏览器版</b>：不含本地 OCR 服务。PDF / 图片转换请使用本地便携版；密钥与画布数据都只存在你自己的浏览器中。';
  const lcbNote=$('#lcb-note'); if(lcbNote) lcbNote.textContent='云端版 · 无本地后端';
  const lxNote=$('#lx-note'); if(lxNote) lxNote.textContent='云端版不可用';
  const lxTip=$('#lx-tip'); if(lxTip) lxTip.innerHTML='<span class="warn">云端版不启动本地模型：所有数据只在你的浏览器中。</span>';
  ['#lcb-start','#lcb-open','#lcb-show','#lx-start','#lx-open','#lc-test','#lc-save','#sp2-export-mcp'].forEach(sel=>{
    const el=$(sel); if(!el) return;
    if('disabled' in el) el.disabled=true;
    el.title='云端纯浏览器版不可用';
  });
  const ld=$('#local-dot'); if(ld) ld.classList.remove('on');
}
load();
applyDetailSize();
applyCloudModeUI();
canvasLoop();
setTimeout(()=>{ probeBackend(true).catch(()=>{}); }, 400);
