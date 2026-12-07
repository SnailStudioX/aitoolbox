<p align="center"><img src="public/mark.svg" width="72" height="72" alt="AIToolbox mark"></p>

# AIToolbox

[English](README.md)

**开源、纯浏览器本地的工具箱 —— 546 个工具，覆盖图片、PDF、数据、代码与文本，中英双语，所有文件都在你的设备上处理。**

不上传、无账号。工具全部运行在浏览器标签页内的 Canvas、WebAssembly、Web Audio 与 Web Crypto 之上。

## 项目简介

AIToolbox 是一个免费开源的工具箱，提供 546 个浏览器本地工具，分布在 12 个分类中。站点提供完整的英文与中文界面（`/zh/` 路由 + 语言切换），每个页面都有预渲染的静态版本，方便搜索引擎收录。

你的文件自始至终不会离开浏览器：工具在本地读取并处理文件，结果通过本地 blob URL 下载。没有上传，没有账号，也没有服务器端处理。

## 特性

| 特性 | 说明 |
|---|---|
| **546 个工具、12 个分类** | 图片 (99)、PDF (61)、数据 (38)、开发者 (134)、文本 (68)、设计 (45)、文件 (17)、实用工具 (90)、商务 (32)、社交 (33)、安全 (36)、音视频 (41) |
| **隐私优先** | 文件在浏览器内读取，结果从本地 blob URL 下载，不上传任何内容 |
| **中英双语** | 完整的英文和中文界面、`/zh/` 页面，并为搜索引擎提供 `hreflang` |
| **纯静态、速度快** | 一个 `dist/` 目录；工具页和分类页都是真实的静态目录，无需服务器 |
| **WebMCP 就绪** | 向浏览器智能体暴露 `find_tools` / `open_tool` 及各工具自身的能力 |
| **字体内置、依赖锁定** | Inter 与 IBM Plex Mono 通过 `@fontsource` 内置；34 个运行时依赖，全部在客户端运行 |

分类数量按目录条目统计；一个工具可以出现在多个分类中，因此各分类之和大于 546 个唯一工具路由。五个隐藏的 AI 工具不计入以上任何数字。

## 快速开始

需要 **Node.js 22.12+** 和 npm ≥ 11。

```sh
npm ci        # 加 --ignore-scripts 也可以；qpdf 依赖已内置在仓库中
npm run dev   # 启动 Vite 开发服务器
```

打开 Vite 输出的地址，从仪表盘拖入或选择文件，也可以用 **Ctrl/⌘ K** 搜索，**Ctrl/⌘ O** 打开文件选择器。最近文件名、收藏和外观设置保存在浏览器本地存储中。

```sh
npm run build     # vite build + scripts/build-routes.js（预渲染页面、sitemap、robots）
npm run preview   # 本地预览 dist/
```

构建会把完全静态的站点写入 `dist/`。摄像头、麦克风、屏幕捕获、剪贴板和加密功能需要 HTTPS 或 localhost。

## 项目结构

```
src/
  main.jsx          应用外壳、路由、仪表盘、搜索、设置
  catalog.js        目录与分类，按功能开关过滤
  features.js       构建期功能开关（AI_ENABLED）
  engine-registry.js 按分类懒加载引擎
  engines/          图片/PDF/数据/文本/开发者/设计/安全引擎（纯 JS/WASM）
  ai/               模型管理器（transformers.js 来源、浏览器缓存）
  i18n/             语言路由 + 中文字典
  webmcp.js         面向浏览器智能体的 WebMCP 工具暴露
  agent-prompt.js   "Copy AI prompt" 文本（Codex / Claude Code / OpenCode / Antigravity）
  style.css         主题与布局
scripts/
  build-routes.js   预渲染工具/分类页、sitemap.xml、robots.txt
  fetch-models.sh   下载自托管 ONNX 模型到 models-store/
qa/
  reference-catalog.json   共享目录（699 条目、551 个唯一工具；5 个 AI 工具默认隐藏）
  i18n-check.mjs           字典/目录一致性检查
  browser-smoke.js         覆盖全部引擎的无头浏览器冒烟测试
  fixtures/                带预期结果的合成测试文件
vendor/qpdf-wasm/          内置的 Apache-2.0 qpdf 构建
models-store/              ONNX 模型权重（已 gitignore，不参与构建）
```

## AI 工具（默认隐藏）

AI 分类已完整构建 —— 背景移除、图片 OCR、语音转文字（Whisper，可选 SRT 导出）、文本摘要与中英互译 —— 但对公开站点隐藏：没有侧边栏入口、没有工具页、不进 sitemap，设置里也没有 "AI model source"。唯一的开关是 `src/features.js` 中的 `AI_ENABLED`。

模型权重（约 1.2 GB，q8 ONNX）放在 `models-store/`，该目录已 gitignore，永远不会复制进 `dist/`。重新开启的步骤：

1. 在 `src/features.js` 中设置 `AI_ENABLED = true`。
2. 把模型恢复到构建路径：`cp -al models-store public/models`（硬链接；或运行 `bash scripts/fetch-models.sh` 从 hf-mirror 重新下载）。
3. `npm run build` —— 模型随后会被打包进 `dist/models/`。

## 部署

`dist/` 是纯静态站点，任何静态托管平台都可以直接部署（仓库里也附带了一个最小化的 `vercel.json`）。面向中国大陆与海外可达性的生产部署方案（单 CDN 主部署 + Vercel 镜像回退）见 [`DEPLOY_PLAN.md`](DEPLOY_PLAN.md)（英文）。

对有单文件体积上限的平台（如阿里云 ESA Pages，单文件 25MB），请使用 `npm run build:deploy`：先执行常规构建，再删除 `dist/` 中隐藏的 AI 资源（`ai-*`、`transformers*`、`ort-wasm-*`），确保没有文件超限。

CI 使用 `npm ci --ignore-scripts` 安装依赖；内置的 qpdf 包通过其 `file:` 引用安装。

## 许可证

MIT —— 见 [`LICENSE`](LICENSE)。