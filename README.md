# 期末急救包 · 备考画布

一个**纯本地运行**的期末备考工作台：把讲义 / 真题 / 课堂笔记拖进画布 → 本地 OCR 或本地解析转成 Markdown → 交给大模型生成备考策略与题库 → 直接在网页里刷题。

- 零 npm 依赖：后端只用 Node 内置模块，`node server.js` 即可启动
- 数据不出本机：画布在 localStorage + IndexedDB，AI Key 存在本机 `backend-config.json`
- 也可以作为**纯前端静态站点**部署（云端模式）：Key 只存访客浏览器，不上传、不共享

## 功能

| 模块 | 说明 |
|---|---|
| 画布 | 节点 + 连线自由编排、框选批量操作、多画布（一门课一张）、小地图、撤销重做 |
| 资料转换 | PDF / 图片走 OCR；Word（`.docx`/`.doc`/`.rtf`/`.odt`）、PPT（`.pptx`/`.ppt`）、Excel（`.xlsx`/`.xls`/`.csv`）、Xmind、笔记（`.md`/`.txt`/`.html`）纯前端解析 |
| AI 生成 | 备考策略、速刷方案、速刷题库、练习方案、练习题库；老师档案 / 思路分析 / 多维评估 / 出题策略 |
| 题库 | 模板模式生成可直接刷题的 HTML（含模拟考试、交卷判分、错题清单）+ 标准 JSON 导入导出 |
| 本地 OCR | Umi-OCR（便携包内置）或 Xiaomi-OCR-0（可在「本地配置」里一键安装） |
| MCP | `mcp-server.js` 让外部 AI 通过本地后端驱动画布 |

## 快速开始（本地）

```bash
# 1) 需要 Node.js 18+（开发机实测 v24）
node --version

# 2) 启动（Windows 也可双击 启动.cmd）
node server.js

# 3) 浏览器打开
#    http://127.0.0.1:8777/
```

然后：

1. 右上角「AI 设置」→ 选服务商 → 填自己的 API Key → 保存（写入本机 `backend-config.json`）
2. 需要 PDF / 图片 OCR：在「本地配置」里启动 Umi-OCR，或一键安装 Xiaomi-OCR-0（模型约 1.7 GB，需要 Python 3.10+）
3. 把资料拖进画布，框选后点「转换」或直接生成

环境变量：`PORT`（默认 8777）、`UMI_PORT`（默认 1224）。

## 云端纯浏览器版（可选）

把 `index.html`、`app.js`、`styles.css`、`题库模版/` 部署到任意静态托管即可。从**非本机地址**打开时会自动进入纯浏览器模式：

- 不连接本地后端，AI Key 只写入访客自己的 `localStorage`，AI 请求由浏览器直连服务商（受服务商 CORS 限制）
- 画布、素材、题库都只存在访客自己的浏览器，彼此不可见
- PDF / 图片 OCR 不可用（没有本地服务）；Word / PPT / Excel / Xmind / 笔记仍可转换
- 题库不落盘，点「打开网页」时由浏览器现场生成刷题页面

## 安全说明

- **不要提交 `backend-config.json`**：里面是本机明文 API Key。仓库已用 `.gitignore` 排除，模板见 `backend-config.example.json`
- `mcp-config.json` / `mcp-client-config.json` 含本机路径，同样不提交；参考 `mcp-config.example.json`
- 日志 `backend.log`、用户数据 `materials/`、`生成题库/`、运行时 `runtime/`、发布产物 `dist/` 均不应入库
- 云端模式不会把密钥或用户数据发到任何服务器

## 目录结构

```
.
├── index.html                 页面骨架（浮层面板必须在 </main> 之后）
├── app.js                     前端全部逻辑（单文件、零框架）
├── styles.css                 样式
├── server.js                  本地后端（静态托管 + OCR/AI 代理 + 画布指令队列）
├── mcp-server.js              MCP Server（stdio + JSON-RPC 2.0，零依赖）
├── 启动.cmd / 停止.cmd         Windows 一键启动 / 停止
├── launch-hidden.vbs          隐藏窗口启动 node
├── install-xiaomi.ps1         Xiaomi-OCR 一键安装脚本
├── umi-window.ps1             Umi-OCR 窗口控制（纯 ASCII）
├── 打包发布.ps1               生成便携版发布包
├── 题库模版/
│   ├── code.html              刷题网页模板（生成题库时注入 JSON）
│   └── 题库模块设计方案.txt     题库模块设计说明
├── xiaomi-ocr/
│   └── xiaomi_ocr_server.py   Xiaomi-OCR 本地服务（可选）
├── 使用说明.txt               给最终用户的三步上手
├── 更新日志.md                版本演进
├── 交接文档.md                架构、流程与踩坑清单（建议先读）
└── 代码索引.md                文件 → 模块 → 函数 → 数据流
```

## 文档

- [使用说明.txt](使用说明.txt)：面向最终用户
- [更新日志.md](更新日志.md)：每个版本做了什么、怎么验证
- [交接文档.md](交接文档.md)：架构、关键流程、易出问题的点
- [代码索引.md](代码索引.md)：按行号定位函数

## 第三方组件

见 [第三方组件与许可.txt](第三方组件与许可.txt)（Umi-OCR、Node.js、PaddleOCR、Xiaomi-OCR 等，版权归各自作者所有）。

## 许可证

本仓库未随附开源许可证。如需公开发布，请自行添加 `LICENSE`（例如 MIT / Apache-2.0），并确认 `题库模版/code.html` 等素材的分发授权。
