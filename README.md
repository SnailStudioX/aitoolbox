<p align="center"><img src="public/mark.svg" width="72" height="72" alt="AIToolbox mark"></p>

# AIToolbox

**An open-source, browser-local toolbox — 546 tools for images, PDFs, data, code and text, in English and Chinese, with every file processed on your device.**

No uploads, no accounts. The tools run on Canvas, WebAssembly, Web Audio and Web Crypto inside the browser tab.

中文说明见 [README.zh-CN.md](README.zh-CN.md) · [English](README.md)

## Highlights

- **Bilingual site** — English and Chinese (`/zh/` router, language switch, ~935-entry UI dictionary, `name_zh`/`description_zh` on all 699 catalog entries, `hreflang` en/zh/x-default in every pre-rendered page and in the sitemap).
- **SEO layer** — pre-rendered static pages with readable body content, canonical URLs, `og:url`, robots meta, `sitemap.xml` (1,128 URLs) and `robots.txt` per build.
- **AI tools** — five on-device AI tools (background removal, image OCR, speech-to-text, text summarizer, EN↔ZH translation) running on self-hosted quantized ONNX weights via transformers.js. Built but currently hidden — see [AI tools](#ai-tools-hidden-by-default).
- **Vendored `qpdf-wasm`** — pinned at `vendor/qpdf-wasm/` (Apache-2.0) and installed through a `file:` reference; builds never fetch it from the npm registry.
- **QA tooling** — `qa/i18n-check.mjs` (dictionary and catalog parity) and `qa/browser-smoke.js` (headless browser checks across every category).

## Features

| Feature | What's in the box |
|---|---|
| **546 tools, 12 categories** | Images (99), PDF (61), Data (38), Developer (134), Text (68), Design (45), Files (17), Utilities (90), Business (32), Social (33), Security (36), Media (41) |
| **Private by design** | Files are read in the browser; outputs are downloaded from local blob URLs. Nothing is uploaded. |
| **Bilingual** | Full English and Chinese UI, `/zh/` pages, `hreflang` for search engines |
| **Static and fast** | One `dist/` folder; tool and category pages are real static directories, no server needed |
| **WebMCP ready** | Exposes `find_tools` / `open_tool` and per-tool capabilities to browser agents |
| **Bundled fonts, pinned deps** | Inter and IBM Plex Mono bundled via `@fontsource`; 34 runtime libraries, all client-side |

Category counts list catalog entries per category; a tool can appear in more than one category, so they add up to more than the 546 unique tool routes. The five hidden AI tools are not included in any count above.

## Quick start

Requires **Node.js 22.12+** and npm ≥ 11.

```sh
npm ci        # --ignore-scripts is fine too; the qpdf dependency is vendored
npm run dev   # Vite dev server
```

Open the URL Vite prints. Drop or choose a file from the dashboard, or search with **Ctrl/⌘ K**. **Ctrl/⌘ O** opens the file picker. Recent filenames, favorites and appearance settings live in browser storage.

```sh
npm run build     # vite build + scripts/build-routes.js (pre-rendered pages, sitemap, robots)
npm run preview   # serve dist/ locally
```

The build writes a fully static site to `dist/`. Camera, microphone, screen capture, clipboard and cryptography features require HTTPS or localhost.

## Languages

Every page exists twice, `/` (English) and `/zh/` (Chinese), generated from the same catalog. The language switch in the header preserves the current route. UI strings live in `src/i18n/zh.js`; catalog translations live in `qa/reference-catalog.json` (`name_zh`, `description_zh`). `qa/i18n-check.mjs` fails the QA run when a dictionary key or catalog translation goes missing.

## Project layout

```
src/
  main.jsx          app shell, router, dashboard, search, Settings
  catalog.js        catalog + categories, feature-flag filtering
  features.js       build-time feature switches (AI_ENABLED)
  engine-registry.js  lazy engine loading per category
  engines/          image/PDF/data/text/developer/design/security engines (plain JS/WASM)
  ai/               model manager (transformers.js sources, browser cache)
  i18n/             locale router + Chinese dictionary
  webmcp.js         WebMCP tool exposure for browser agents
  agent-prompt.js   "Copy AI prompt" text for Codex / Claude Code / OpenCode / Antigravity
  style.css         theme and layout
scripts/
  build-routes.js   pre-renders tool/category pages, sitemap.xml, robots.txt
  fetch-models.sh   downloads the self-hosted ONNX models into models-store/
qa/
  reference-catalog.json   the shared catalog (699 entries, 551 unique tools; 5 AI tools hidden by default)
  i18n-check.mjs           dictionary/catalog parity check
  browser-smoke.js         headless browser smoke over all engines
  fixtures/                synthetic test files with expected results
vendor/qpdf-wasm/          pinned Apache-2.0 qpdf build
models-store/              ONNX model weights (gitignored, not part of the build)
```

## AI tools (hidden by default)

The AI category is fully built — background removal, image OCR, speech-to-text (Whisper, optional SRT export), text summarizer and EN↔ZH translation — but hidden from the public site: no sidebar entry, no tool pages, no sitemap URLs, no "AI model source" setting. The single switch is `AI_ENABLED` in `src/features.js`.

Model weights (~1.2 GB, q8 ONNX) live in `models-store/`, which is gitignored and never copied into `dist/`. To re-enable:

1. Set `AI_ENABLED = true` in `src/features.js`.
2. Restore the models into the build path: `cp -al models-store public/models` (hard links; or `bash scripts/fetch-models.sh` to re-download from hf-mirror).
3. `npm run build` — the models are then bundled into `dist/models/`.

## How processing works

- Image and video tools use Canvas, native codecs, WebAssembly and browser media APIs. Audio tools use Web Audio. PDF tools use PDF.js, pdf-lib and qpdf WebAssembly. Web Crypto performs encryption, hashing and key generation.
- The host serves the app and its assets only. Files are read in the browser and generated files download from local blob URLs. Hardware acceleration depends on the browser and device. The HTTP Client is opt-in and sends requests only to a URL you enter.
- Some tools share input and result panels. Specialized layouts, option ranges, codecs and export formats can differ from the reference. Office-to-PDF conversion preserves common content but complex layouts may be simplified. Hardware recording depends on the platform and permissions.

## SEO and static output

`npm run build` produces, every time:

- **563 pages × 2 locales = 1,126 pre-rendered pages**, each with title, description, canonical, `og:url`, `hreflang` (en / zh / x-default) and readable body content;
- `sitemap.xml` with **1,128 URLs** (both home pages plus every page in both locales);
- `robots.txt` pointing at the sitemap.

Set `SITE_URL` (default `https://aitoolbox.online`) to change the origin used in canonical URLs and the sitemap. Set `AITOOLBOX_ASSET_BASE` to a slash-delimited base path when deploying to a subdirectory.

## WebMCP

Use **Copy AI prompt** on the dashboard or a tool page, then paste the prompt into an agent such as Codex, Claude Code, OpenCode or Antigravity, and add your task below it.

In a browser that supports WebMCP, an agent can call `find_tools` to search all tool routes and `open_tool` to open a workspace. Each workspace then exposes its own tool, such as `json_formatter`, `unit_converter` or `pdf_merge`; it unregisters when you leave its page. Agent inputs are validated and results appear in the existing UI.

Choose local files and enter credentials in the workspace. WebMCP responses contain status and download counts for file operations and omit generated passwords and other secrets. The browser's normal camera, microphone and screen permissions still apply. The HTTP Client requires a user to review and send a staged request.

For local testing, enable `chrome://flags/#enable-webmcp-testing` and relaunch Chrome; inspect tools under **DevTools → Application → WebMCP**. For an HTTPS deployment in the [Chrome WebMCP origin trial](https://developer.chrome.com/docs/ai/webmcp), set `AITOOLBOX_WEBMCP_ORIGIN_TRIAL_TOKEN` before building. The normal tool interface works without WebMCP.

## QA and test inputs

```sh
node qa/i18n-check.mjs     # dictionary + catalog translation parity
node qa/browser-smoke.js   # headless browser smoke, needs dev/preview running
```

[QA fixtures](qa/fixtures/README.md) include synthetic PNG, JPEG, PDF, JSON, CSV, audio and video files with expected results. The [browser verification record](qa/README.md) lists what was exercised — 537 passing engine checks and 9 passing interactive workspaces on the branding release. Physical camera/microphone permissions, the OS screen picker and full per-option parity remain unverified.

## Deployment

`dist/` is a plain static site — any static host works (the repo also includes a minimal `vercel.json`). The recommended production setup for mainland China + overseas reachability is documented in [`DEPLOY_PLAN.md`](DEPLOY_PLAN.md): a single CDN deployment (EdgeOne Makers, global including mainland) with a Vercel mirror as fallback, domain already ICP-registered.

Platforms with a per-file size cap — Aliyun ESA Pages allows 25MB per file — should build with `npm run build:deploy`: it runs the normal build, then strips the hidden AI assets (`ai-*`, `transformers*`, `ort-wasm-*`) from `dist/` so no file exceeds the cap.

CI installs with `npm ci --ignore-scripts`; the vendored qpdf package is installed via its `file:` reference.

## Acknowledgements

- **Third-party libraries** — 34 runtime dependencies, all client-side. Highlights: React, Vite, PDF.js, pdf-lib, qpdf (Apache-2.0, vendored), JSZip, fflate, Mammoth, PapaParse, markdown-it, marked, DOMPurify, mathjs, @huggingface/transformers, jsQR, qrcode, JsBarcode, exifr, diff, jsonpath-plus, sql-formatter, turndown, yaml, colorjs.io, lucide-react, and the Inter / IBM Plex Mono typefaces (SIL OFL). Each dependency retains its own license — see `package.json` and the packages' LICENSE files.

## License

MIT — see [`LICENSE`](LICENSE).
