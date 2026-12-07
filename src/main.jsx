import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Archive, ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, BriefcaseBusiness, Calculator, ChevronRight,
  Clipboard, Clock3, Code2, Database, File, FileText, House, Image, Menu, Moon, Palette, Plus,
  Search, Settings, Shield, Sparkles, Star, Sun, Tv, Type, X, MessageCircle, PanelLeftClose, FolderOpen, Check,
  CodeXml, Copy, PackageOpen, Layers3,
} from 'lucide-react';
import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/600.css';
import './style.css';
import { allTools, byCategory, categories, quickActions, suggestions, toolDescription, toolName, toolsBySlug, toolUrl } from './catalog.js';
import { categoryTools, getLocale, localePrefix, t, te, tf } from './i18n/index.js';
import { bytes } from './engines/common.js';
import { loadEngine } from './engine-registry.js';
import { cancelModel, loadModel, modelState, subscribeModels, webgpuAvailable } from './ai/model-manager.js';
import { APP_NAME, APP_SLUG } from './brand.js';
import { AI_ENABLED } from './features.js';
import { buildAgentPrompt } from './agent-prompt.js';
import { engineRegistration, engineResult, textResult, useCatalogWebMcp, useWebMcpReview, useWebMcpTool, WebMcpReview } from './webmcp.js';

const icons = { ai: Sparkles, images: Image, pdf: FileText, data: Database, developer: Code2, text: Type, design: Palette, files: Archive, utilities: Calculator, business: BriefcaseBusiness, social: MessageCircle, security: Shield, media: Tv };
const labels = { '/': 'Dashboard', '/recent/': 'Recent files', '/favorites/': 'Favorites', '/privacy/': 'Privacy', '/settings/': 'Settings', '/about/': 'About this project' };
const preferred = ['screenshot-studio', 'pdf-studio', 'json-studio', 'regex-tester', 'diff-checker', 'qr-generator', 'uuid-generator', 'timestamp-converter'];
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
const normalizeRoute = path => path.replace(/\/?$/, '/');
const sitePath = () => base && location.pathname.startsWith(base + '/') ? location.pathname.slice(base.length) : location.pathname === base ? '/' : location.pathname;
// /zh/... mirrors every page in Chinese; the router works on the locale-relative path
// and the prefix is re-added when generating links, so English routes are untouched.
const stripLocale = path => path.replace(/^\/zh(?=\/|$)/, '') || '/';
const routePath = () => stripLocale(normalizeRoute(sitePath()));
const storageKey = key => APP_SLUG + '-' + key;
function readStored(key, fallback) {
  try {
    const value = localStorage.getItem(storageKey(key));
    return JSON.parse(value) ?? fallback;
  } catch {
    return fallback;
  }
}
function useStored(key, fallback) {
  const [value, set] = useState(() => readStored(key, fallback));
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(key), JSON.stringify(value));
    } catch { /* Storage is optional. */ }
  }, [key, value]);
  return [value, set];
}

function CategoryIcon({ name, className = '' }) {
  const Icon = icons[name] || File;
  return <span className={'category-icon ' + className} style={{ '--accent': categories[name]?.[2] }}><Icon /></span>;
}
function Hotkey({ code }) {
  return <span className="hotkey"><kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'}</kbd><kbd>{code}</kbd></span>;
}
function Link({ to, nav, children, ...props }) {
  return <a href={base + localePrefix() + to} {...props} onClick={event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    nav(to);
    props.onClick?.(event);
  }}>{children}</a>;
}

function App() {
  const [path, setPath] = useState(routePath);
  const [favorites, setFavorites] = useStored('favorites', []);
  const [history, setHistory] = useStored('recent', []);
  const [theme, setTheme] = useStored('theme', 'dark');
  const [collapsed, setCollapsed] = useStored('sidebar-collapsed', false);
  const [aiSource, setAiSource] = useStored('ai-source', 'self');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [pending, setPending] = useState([]);
  const [input, setInput] = useState([]);
  const [message, setMessage] = useState('');
  const [promptText, setPromptText] = useState('');
  const [loaded, setLoaded] = useState(null);
  const [dragging, setDragging] = useState(false);
  const dropDepth = useRef(0);
  const picker = useRef(null);
  const scroll = useRef(null);
  const parts = path.split('/');
  const tool = parts[1] === 'tools' ? toolsBySlug[parts[2]] : null;
  const category = tool?.category || (categories[parts[1]] ? parts[1] : '');
  const displayName = (tool ? toolName(tool) : '') || (category ? t(categories[category][0]) : '') || (labels[path] ? t(labels[path]) : t('Page not found'));
  const engine = tool && loaded?.slug === tool.slug ? loaded.engine : null;
  const engineError = tool && loaded?.slug === tool.slug ? loaded.error : '';
  useEffect(() => {
    if (!tool) return;
    let active = true;
    loadEngine(tool).then(engine => {
      if (active) setLoaded({ slug: tool.slug, engine, error: engine ? '' : 'This tool could not be found in the build.' });
    }).catch(() => {
      if (active) setLoaded({ slug: tool.slug, error: 'Could not load this tool. Refresh the page to try again.' });
    });
    return () => { active = false; };
  }, [tool]);

  useCatalogWebMcp(base, path, nav);

  function nav(to, files = []) {
    const next = normalizeRoute(to);
    if (path !== next) window.history.pushState(null, '', base + localePrefix() + next);
    setPath(next);
    setInput(files);
    setPending([]);
    setSearch(false);
    setMobileMenu(false);
    scroll.current?.scrollTo(0, 0);
  }
  useEffect(() => {
    const onPop = () => { setPath(routePath()); setInput([]); setSearch(false); setPending([]); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // Home mirrors the static SEO <title> build-routes.js writes (same literals, dynamic tool
  // count) so the JS-rendered title matches what crawlers read in the pregenerated HTML.
  useEffect(() => {
    document.title = path === '/'
      ? (getLocale() === 'zh'
        ? APP_NAME + ' — ' + allTools.length + ' 个免费浏览器本地工具'
        : APP_NAME + ' — ' + allTools.length + ' Free Browser Tools for Images, PDFs & More')
      : displayName + ' · ' + APP_NAME;
  }, [path, displayName]);
  useEffect(() => {
    const system = matchMedia('(prefers-color-scheme: light)');
    const update = () => { document.documentElement.dataset.theme = theme === 'system' ? (system.matches ? 'light' : 'dark') : theme; };
    update();
    system.addEventListener('change', update);
    return () => system.removeEventListener('change', update);
  }, [theme]);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(''), 3500);
    return () => clearTimeout(id);
  }, [message]);

  function remember(files) {
    const items = files.map(file => ({ name: file.name, size: file.size, type: file.type, lastOpened: Date.now() }));
    setHistory(current => [...items, ...current.filter(x => !items.some(y => x.name === y.name && x.size === y.size))].slice(0, 25));
  }
  function receive(files, keepTool = false) {
    const items = Array.from(files ?? []);
    if (!items.length) return;
    remember(items);
    if (keepTool && engine && (engine.fields?.some(field => field.type === 'file' || field.type === 'textarea') || engine.Component)) setInput(items);
    else setPending(items);
  }
  async function paste() {
    try {
      if (navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        const files = [];
        for (const [index, item] of items.entries()) {
          const type = item.types.find(value => value.startsWith('image/')) || item.types.find(value => value === 'text/plain');
          if (type) {
            const blob = await item.getType(type);
            const ext = type.startsWith('image/') ? type.slice(6) : (/^\s*[\[{]/.test(await blob.text()) ? 'json' : 'txt');
            files.push(new File([blob], `clipboard-${index + 1}.${ext}`, { type }));
          }
        }
        if (files.length) { receive(files, true); return; }
      }
      const value = await navigator.clipboard.readText();
      if (value) receive([pastedFile(value)], true);
      else setMessage('Clipboard is empty.');
    } catch { setMessage('Use the paste shortcut or drop the file here.'); }
  }
  async function copyAgentPrompt() {
    const siteUrl = new URL(base + localePrefix() + '/', location.origin).href;
    const pageUrl = new URL(base + localePrefix() + path, location.origin).href;
    const sessionId = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
    const prompt = buildAgentPrompt({ siteUrl, pageUrl, tool, sessionId });
    try {
      await navigator.clipboard.writeText(prompt);
      setMessage('Prompt copied. Paste it into your AI agent.');
    } catch {
      setPromptText(prompt);
    }
  }

  function pastedFile(value) {
    const isJson = /^\s*[\[{]/.test(value);
    return new File([value], isJson ? 'clipboard.json' : 'clipboard.txt', { type: isJson ? 'application/json' : 'text/plain' });
  }
  useEffect(() => {
    function shortcuts(event) {
      if (event.key === 'Escape') { setSearch(false); setPending([]); setMobileMenu(false); setPromptText(''); }
      if (!event.metaKey && !event.ctrlKey) return;
      if (event.key.toLowerCase() === 'k') { event.preventDefault(); setSearch(open => !open); }
      if (event.key.toLowerCase() === 'o') { event.preventDefault(); picker.current?.click(); }
    }
    function onPaste(event) {
      if (event.target.closest?.('textarea,input,[contenteditable="true"]')) return;
      const files = event.clipboardData?.files;
      const value = event.clipboardData?.getData('text/plain');
      if (files?.length) receive(files, true);
      else if (value) receive([pastedFile(value)], true);
    }
    window.addEventListener('keydown', shortcuts);
    window.addEventListener('paste', onPaste);
    return () => { window.removeEventListener('keydown', shortcuts); window.removeEventListener('paste', onPaste); };
  });
  const isFavorite = slug => favorites.includes(slug);
  const toggle = slug => setFavorites(current => current.includes(slug) ? current.filter(item => item !== slug) : [...current, slug]);
  const cardProps = { nav, isFavorite, toggle };
  const enabled = allTools.length;

  return <div className={'app' + (collapsed ? ' collapsed' : '')}
    onDragEnter={event => { if (!Array.from(event.dataTransfer.types).includes('Files')) return; event.preventDefault(); dropDepth.current++; setDragging(true); }}
    onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
    onDragLeave={() => { if (dropDepth.current > 0) dropDepth.current--; if (!dropDepth.current) setDragging(false); }}
    onDrop={event => { event.preventDefault(); dropDepth.current = 0; setDragging(false); receive(event.dataTransfer.files, true); }}>
    <a className="skip" href="#main">{t('Skip to content')}</a>
    <input ref={picker} type="file" multiple hidden onChange={event => { receive(event.target.files, true); event.target.value = ''; }} />
    <aside className={'sidebar' + (mobileMenu ? ' mobile-open' : '')} aria-label={t('Sidebar')}>
      <div className="sidebar-brand">
        <Link nav={nav} to="/" className="brand" aria-label={APP_NAME}><img src={base + "/mark.svg"} alt="" /><span>{APP_NAME}</span></Link>
        <button className="icon bare collapse" aria-label={t('Toggle sidebar')} onClick={() => setCollapsed(!collapsed)}><PanelLeftClose size={17} /></button>
        <button className="icon bare mobile-close" aria-label={t('Close menu')} onClick={() => setMobileMenu(false)}><X size={20} /></button>
      </div>
      <div className="sidebar-body">
        <button className="btn side-search" aria-label={t('Search everything')} title={t('Search everything')} onClick={() => setSearch(true)}><Search size={16}/><span>{t('Search everything')}</span><Hotkey code="K"/></button>
        <nav className="primary-nav">
          {[['/', House, 'Home'], ['/recent/', Clock3, 'Recent'], ['/favorites/', Star, 'Favorites']].map(([to, Icon, name]) =>
            <Link key={to} to={to} nav={nav} title={t(name)} className={'nav-link' + (path === to ? ' current' : '')} aria-current={path === to ? 'page' : undefined}><Icon size={17}/><span>{t(name)}</span></Link>)}
        </nav>
        <p className="eyebrow side-label">{t('Tools')}</p>
        <nav className="category-nav">
          {Object.entries(categories).map(([id, [name, , color]]) =>
            <div key={id} style={{ '--accent': color }}>
              <Link to={'/' + id + '/'} nav={nav} title={t(name)} className={'nav-link' + (category === id ? ' category-current' : '')}><CategoryIcon name={id} /><span>{t(name)}</span><small>{byCategory[id].length}</small><ChevronRight size={13} className="chevron"/></Link>
              {category === id && !collapsed && <div className="nav-sub">{byCategory[id].slice(0, 2).map(item =>
                <Link key={item.slug} nav={nav} to={toolUrl(item.slug)}>{toolName(item)}</Link>)}
                {tool && <Link nav={nav} to={'/' + id + '/'}>{tf('Browse all {count} →', {count: byCategory[id].length})}</Link>}</div>}
            </div>)}
        </nav>
      </div>
      <nav className="sidebar-footer">
        {[['/about/', CodeXml, 'Open source'], ['/privacy/', Shield, 'Privacy'], ['/settings/', Settings, 'Settings']].map(([to, Icon, name]) =>
          <Link nav={nav} to={to} title={t(name)} key={to} className={'nav-link' + (path === to ? ' current' : '')}><Icon size={17}/><span>{t(name)}</span></Link>)}
      </nav>
    </aside>
    <div className="content">
      <header className="bar">
        <button className="icon bare mobile-close" aria-label={t('Open menu')} onClick={() => setMobileMenu(!mobileMenu)}><Menu size={21}/></button>
        {tool ? <>
          <CategoryIcon name={category} className="header-category"/>
          <div className="bar-title"><Link nav={nav} to={'/' + category + '/'} className="eyebrow">{t(categories[category][0])}</Link><strong>{toolName(tool)}</strong></div>
          <button className={'icon bare favorite' + (isFavorite(tool.slug) ? ' saved' : '')} aria-pressed={isFavorite(tool.slug)} aria-label={isFavorite(tool.slug) ? t('Remove favorite') : t('Add favorite')} onClick={() => toggle(tool.slug)}><Star size={18}/></button>
        </> : <>
          <span className="eyebrow">{displayName}</span>
          {path === '/' && <div className="top-shortcuts">
            <button onClick={() => setSearch(true)}><Hotkey code="K"/> {t('search')}</button>
            <button onClick={() => picker.current?.click()}><Hotkey code="O"/> {t('open a file')}</button>
            <button onClick={paste}><Hotkey code="V"/> {t('paste')}</button>
          </div>}
        </>}
        <div className="bar-actions">
          {tool && <button className="btn ai-header-action" aria-label={t('Copy AI prompt')} title={t('Copy AI prompt')} onClick={copyAgentPrompt}>
            <Copy size={15}/><span>{t('Copy AI prompt')}</span>
          </button>}
          <span className="local badge"><i /> {t('Local')}</span>
          <a className="lang-link" href={base + (getLocale() === 'zh' ? path : '/zh' + path)} aria-label={t('Switch language')} title={t('Switch language')}>{getLocale() === 'zh' ? 'EN' : '中文'}</a>
          <button className="icon boxed" aria-label={t('Toggle light or dark theme')} onClick={() => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')}>{document.documentElement.dataset.theme === 'light' ? <Moon size={16}/> : <Sun size={16}/>}</button>
          <Link nav={nav} to="/settings/" className="icon boxed settings-icon" aria-label={t('Settings')}><Settings size={16}/></Link>
        </div>
      </header>
      <main id="main" ref={scroll} tabIndex={-1}>
        {path === '/' ? <Dashboard {...cardProps} enabled={enabled} history={history} favorites={favorites} picker={picker} paste={paste} copyAgentPrompt={copyAgentPrompt}/>
          : tool ? <ToolPage key={tool.slug} tool={tool} engine={engine} error={engineError} incoming={input} remember={remember} notify={setMessage} {...cardProps}/>
          : category ? <CategoryPage key={category} name={category} {...cardProps}/>
          : path === '/favorites/' ? <div className="shell"><h1>{t('Favorites')}</h1>{favorites.length ? <div className="tool-grid">{favorites.map(slug => toolsBySlug[slug] && <ToolCard key={slug} item={toolsBySlug[slug]} {...cardProps}/>)}</div> : <Empty icon={Star} title={t('Pin your favorite tools')} copy={t('Use a tool’s star button to save it here.')}/>}</div>
          : path === '/recent/' ? <div className="shell"><div className="section-title"><h1>{t('Recent files')}</h1>{history.length > 0 && <button className="btn" onClick={() => setHistory([])}>{t('Clear history')}</button>}</div><Recents history={history} /></div>
          : path === '/settings/' ? <div className="shell narrow"><h1>{t('Settings')}</h1><section className="panel stack"><label className="field"><span>{t('Appearance')}</span><select value={theme} onChange={event => setTheme(event.target.value)}><option value="dark">{t('Dark')}</option><option value="light">{t('Light')}</option><option value="system">{t('System')}</option></select></label>{AI_ENABLED && <><label className="field"><span>{t('AI model source')}</span><select value={aiSource} onChange={event => setAiSource(event.target.value)}><option value="self">{t('This site (self-hosted, recommended)')}</option><option value="hf-mirror">{t('hf-mirror.com (recommended in mainland China)')}</option><option value="huggingface">huggingface.co</option><option value="modelscope">{t('modelscope.cn (partial mirror)')}</option></select></label><p className="muted">{t('Where AI tools download model files. Changes apply the next time a model loads; loaded models keep working.')}</p></>}<div><h2>{t('Browser data')}</h2><p>{t('Clear locally saved favorites and recent filenames.')}</p><button className="btn" onClick={() => { setFavorites([]); setHistory([]); setMessage('Local data cleared.'); }}>{t('Clear local data')}</button></div></section></div>
          : path === '/privacy/' ? <div className="shell narrow prose"><h1>{t('Privacy')}</h1><p>{t('Tools process the files and text you provide inside your browser. The static host delivers the website and its code. File tools never upload your inputs or outputs. The HTTP Client contacts the destination you enter only when you enable and send a request.')}</p><p>{t('When you use a browser agent, WebMCP shares tool responses with that agent. File contents, credentials and generated secrets stay in the workspace.')}</p><p>{t('Favorites, display settings and recent file metadata are saved in this browser. You can clear them from')} <Link nav={nav} to="/settings/">{t('Settings')}</Link>. {t('Recent files record names and sizes. Reopening a file requires choosing it again.')}</p></div>
          : path === '/about/' ? <AboutPage count={enabled}/>
          : <div className="shell"><h1>{t('Page not found')}</h1><Link className="btn" nav={nav} to="/"><ArrowLeft size={16}/> {t('Return home')}</Link></div>}
      </main>
    </div>
    {dragging && <div className="drag-shade"><PackageOpen size={52}/> {t('Drop files to open')}</div>}
    {search && <SearchDialog close={() => setSearch(false)} nav={nav}/>}
    {promptText && <Dialog close={() => setPromptText('')} title={t('Copy AI prompt')}>
      <p className="muted">{t('Copy this text and paste it into your AI agent.')}</p>
      <textarea className="agent-prompt-text" aria-label={t('AI prompt')} data-autofocus readOnly rows={8} value={promptText} onFocus={event => event.currentTarget.select()}/>
    </Dialog>}
    {pending.length > 0 && <Dialog close={() => setPending([])} title={pending.length === 1 ? pending[0].name : tf('{count} files', {count: pending.length})}>
      <p className="muted">{tf('Choose what to do with {target}.', {target: pending.length === 1 ? tf('this {size} file', {size: bytes(pending[0].size)}) : t('these files')})}</p>
      <div className="option-list">{suggestions(pending[0]).filter(slug => toolsBySlug[slug]).concat('file-inspector').filter((slug, index, list) => list.indexOf(slug) === index && toolsBySlug[slug]).map(slug => (
        <button key={slug} onClick={() => nav(toolUrl(slug), pending)}><CategoryIcon name={toolsBySlug[slug].category}/><span>{toolName(toolsBySlug[slug])}<small>{toolDescription(toolsBySlug[slug])}</small></span><ArrowRight size={16}/></button>
      ))}</div>
    </Dialog>}
    {message && <div className="toast" role="status">{t(message)}</div>}
  </div>;
}

// About page: what the site is, how it works and what it includes. The copy is
// mirrored string for string by aboutBody() in scripts/build-routes.js, which pre-renders the
// same prose for crawlers — keep the two in sync (qa/i18n-check.mjs covers every key here).
function AboutPage({ count }) {
  return <div className="shell narrow prose">
    <h1>{t('About this project')}</h1>
    <p>{tf('AIToolbox is a free, open-source toolbox of {count} browser-local tools for images, PDFs, data, code and text. Files are read and processed on your device — nothing is uploaded and there are no accounts.', {count})}</p>
    <h2>{t('How it works')}</h2>
    <p>{t('Files are read and processed entirely in your browser — Canvas, WebAssembly, Web Audio and Web Crypto do all the work.')}</p>
    <p>{t('Nothing is uploaded and there are no accounts. The static host only serves the site code, and generated files download from local blob URLs.')}</p>
    <h2>{t('Open source')}</h2>
    <p>{t('AIToolbox is MIT-licensed. The AIToolbox name, wordmark and mark are original to this project.')}</p>
    <p><a href="https://github.com/SnailStudioX/aitoolbox" rel="noreferrer">{t('Source and issue tracker')}</a></p>
    <h2>{t('Features')}</h2>
    <ul>
      <li>{tf('{count} tools across 12 categories — images, PDFs, data, developer, text, design, files, utilities, business, social, security and media.', {count})}</li>
      <li>{t('Bilingual site — English and Chinese, with a /zh/ router, a language switch and hreflang en/zh/x-default on every pre-rendered page.')}</li>
      <li>{t('SEO layer — pre-rendered pages with readable body content, canonical URLs, og:url, robots meta, sitemap.xml, robots.txt and llms.txt on every build.')}</li>
      <li>{t('Five on-device AI tools — background removal, image OCR, speech-to-text, text summarizer and EN↔ZH translation on self-hosted quantized ONNX weights. Built, but hidden by default.')}</li>
      <li>{t('Vendored qpdf-wasm — pinned in the repository and installed through a file: reference, so builds never fetch it from the npm registry.')}</li>
      <li>{t('QA tooling — dictionary and catalog parity checks plus a headless browser smoke test across every category.')}</li>
    </ul>
  </div>;
}

function Dashboard({ nav, enabled, history, favorites, picker, paste, copyAgentPrompt, ...cards }) {
  const props = { nav, ...cards };
  return <div className="shell dashboard">
    <div className="hero-grid">
      <section>
        <p className="eyebrow hero-label"><i/> {APP_NAME} · {t('Runs in your browser')}</p>
        <h1>{t('Everything')}<br/>{t('you need.')}<small>{t('Right in your')} <mark>{t('browser.')}</mark></small></h1>
        <p className="intro">{t('Images. PDFs. Data. Code. Files.')} <strong>{t('All processed directly inside your browser,')}</strong> {t('so your files stay on this device.')}</p>
        <div className="hero-ai-action">
          <button className="btn" onClick={copyAgentPrompt}><Copy size={15}/> {t('Copy AI prompt')}</button>
          <span>{t('Paste into Codex, Claude Code, OpenCode, or Antigravity.')}</span>
        </div>
        <section className="drop-card" aria-label={t('Universal drop')}>
          <div className="drop-top"><div className="drop-plus"><Plus size={36} strokeWidth={3}/></div><span className="badge">{t('Universal drop')}</span></div>
          <h2>{t('Drop anything')}</h2><p>{t('Choose a file and pick a tool.')}</p>
          <div className="drop-actions"><button className="btn primary" onClick={() => picker.current?.click()}>{t('Choose file')}</button><button className="btn pale" onClick={paste}><Clipboard size={16}/> {t('Paste')} <Hotkey code="V"/></button></div>
          <p className="eyebrow drop-caption"><i/> {t('Processing stays on this device')}</p>
        </section>
        <div className="stats">
          <div><small>{t('Available tools')}</small><strong>{enabled}</strong></div>
          <div><small>{t('Categories')}</small><strong>{Object.keys(categories).length}</strong></div>
          <div><small>{t('Uploads')}</small><strong>0</strong></div>
        </div>
      </section>
      <section className="featured">
        <div className="status-card"><span className="stamp"><Code2 size={20}/></span><strong>{t('Open-source toolbox')}</strong><Link to="/about/" nav={nav}>{t('About')} <ArrowRight size={14}/></Link></div>
        <p className="eyebrow">{t('Featured tools')}</p>
        <div className="featured-grid">{preferred.map(slug => toolsBySlug[slug] && <ToolCard key={slug} item={toolsBySlug[slug]} compact {...props}/>)}</div>
      </section>
    </div>
    <section className="home-section">
      <h2>{t('Quick actions')}</h2><div className="quick-grid">{quickActions.map(slug => <Link key={slug} nav={nav} to={toolUrl(slug)} className="btn"><CategoryIcon name={toolsBySlug[slug]?.category}/>{toolName(toolsBySlug[slug])}</Link>)}</div>
    </section>
    <div className="split-section">
      <section className="home-section"><div className="section-title"><h2>{t('Recent files')}</h2><Link nav={nav} to="/recent/" className="eyebrow">{t('All →')}</Link></div><Recents history={history.slice(0, 3)}/></section>
      <section className="home-section"><h2>{t('Your tools')}</h2>{favorites.length ? <div className="quick-grid">{favorites.slice(0, 6).map(slug => <Link className="btn" nav={nav} to={toolUrl(slug)} key={slug}>{toolName(toolsBySlug[slug])}</Link>)}</div> : <Empty icon={Star} title={t('Pin your favorites')} copy={t('Tap the star on any tool to keep it here.')}/>}</section>
    </div>
    <section className="home-section">
      <h2>{t('Browse categories')}</h2>
      <div className="category-grid">{Object.entries(categories).map(([id, [name,,color]]) => <Link key={id} to={'/' + id + '/'} nav={nav} className="category-tile" style={{ '--accent':color }}><CategoryIcon name={id}/><strong>{t(name)}</strong><ArrowRight size={16}/></Link>)}</div>
    </section>
    {Object.entries(categories).map(([id, [name, desc, color]]) => <section key={id} className="home-section category-section" style={{'--accent':color}}>
      <div className="section-title"><div><h2>{categoryTools(name)}</h2><p className="muted">{t(desc)}</p></div><Link to={'/' + id + '/'} nav={nav} className="btn">{tf('Browse {name}', {name: t(name)})} <ArrowRight size={15}/></Link></div>
      <div className="tool-grid">{byCategory[id].slice(0, 6).map(item => <ToolCard key={item.slug} item={item} {...props}/>)}</div>
    </section>)}
    <footer><Link nav={nav} to="/privacy/">{t('Privacy')}</Link><Link nav={nav} to="/about/">{tf('About {app}', {app: APP_NAME})}</Link><span>{t('Works locally in your browser.')}</span></footer>
  </div>;
}

function Recents({ history }) {
  if (!history.length) return <Empty icon={Clock3} title={t('Nothing here yet')} copy={t('Filenames appear here when you open local files.')} />;
  return <ul className="recents">{history.map(item => <li key={item.name + item.size}><File size={18}/><span>{item.name}</span><small>{bytes(item.size)}</small></li>)}</ul>;
}
function Empty({ icon: Icon, title, copy }) {
  return <div className="empty"><Icon size={24}/><strong>{title}</strong><p>{copy}</p></div>;
}
function ToolCard({ item, nav, isFavorite, toggle, compact }) {
  return <article className={'tool-card' + (compact ? ' compact' : '')}>
    <Link nav={nav} to={toolUrl(item.slug)} className="tool-link">
      <CategoryIcon name={item.category}/><div><h3>{toolName(item)}</h3><p>{toolDescription(item)}</p></div><ArrowRight size={16} className="card-arrow"/>
    </Link>
    {!compact && <button className={'favorite icon bare' + (isFavorite(item.slug) ? ' saved' : '')} aria-label={tf(isFavorite(item.slug) ? 'Remove favorite {name}' : 'Add favorite {name}', {name: toolName(item)})} aria-pressed={isFavorite(item.slug)} onClick={() => toggle(item.slug)}><Star size={16}/></button>}
  </article>;
}
function CategoryPage({ name, ...props }) {
  const [query, setQuery] = useState('');
  const [label, desc, color] = categories[name];
  const items = byCategory[name].filter(item => matches(item, query));
  return <div className="shell category-page" style={{ '--accent': color }}>
    <div className="category-hero"><CategoryIcon name={name}/><h1>{categoryTools(label)}</h1><p>{t(desc)}</p></div>
    <div className="filters"><label className="search-field"><Search size={18}/><input aria-label={tf('Search {name} tools', {name: categoryTools(label)})} placeholder={tf('Search {name} tools', {name: categoryTools(label)})} type="search" value={query} onChange={e => setQuery(e.target.value)}/></label>
      <span className="eyebrow">{tf('{count} tools', {count: items.length})}</span></div>
    <div className="tool-grid">{items.map(item => <ToolCard key={item.slug} item={item} {...props}/>)}</div>
    {!items.length && <Empty icon={Search} title={t('No matching tools')} copy={t('Try a different search term.')}/>}
  </div>;
}
function matches(item, query) {
  const hay = (item.name + ' ' + item.description + ' ' + item.slug + ' ' + (categories[item.category]?.[0] || '') + (getLocale() === 'zh' ? ' ' + (item.name_zh ?? '') + ' ' + (item.description_zh ?? '') : '')).toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => hay.includes(word));
}

function Dialog({ title, children, close }) {
  const box = useRef(null);
  const before = useRef(document.activeElement);
  useEffect(() => {
    const node = box.current;
    const first = node?.querySelector('[data-autofocus]') ?? node?.querySelector('button');
    first?.focus();
    return () => before.current?.focus();
  }, []);
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
    <section className="modal panel" role="dialog" aria-modal="true" aria-label={title} ref={box} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (event.key !== 'Tab') return;
      const focus = [...box.current.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], select:not(:disabled)')];
      const index = focus.indexOf(document.activeElement);
      if (event.shiftKey && index === 0) { event.preventDefault(); focus.at(-1)?.focus(); }
      if (!event.shiftKey && index === focus.length - 1) { event.preventDefault(); focus[0]?.focus(); }
    }}>
      <div className="section-title"><h2>{title}</h2><button className="icon boxed" aria-label={t('Close dialog')} onClick={close}><X size={19}/></button></div>
      {children}
    </section>
  </div>;
}
function SearchDialog({ close, nav }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const options = (query.trim() ? allTools.filter(item => matches(item, query)).sort((a,b) => {
    const score = item => (item.name.toLowerCase().startsWith(query.toLowerCase()) ? 2 : 0);
    return score(b) - score(a);
  }).slice(0, 30) : quickActions.map(slug => toolsBySlug[slug])).filter(Boolean);
  return <Dialog title={t('Search everything')} close={close}>
    <label className="search-field"><Search size={20}/><input data-autofocus type="search" placeholder={t('Search by tool, file type or task')} aria-label={t('Search all tools')} value={query} onChange={event => { setQuery(event.target.value); setActive(0); }}
      onKeyDown={event => {
        if (event.key === 'Enter' && options[active]) { event.preventDefault(); nav(toolUrl(options[active].slug)); }
        if (['ArrowDown','ArrowUp'].includes(event.key)) { event.preventDefault(); const next = Math.max(0, Math.min(options.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))); setActive(next); document.getElementById('search-result-' + next)?.scrollIntoView({ block: 'nearest' }); }
      }}/></label>
    <div className="option-list">{options.map((item, index) => <Link id={'search-result-' + index} className={index === active ? 'highlighted' : ''} key={item.slug} nav={nav} to={toolUrl(item.slug)}>
      <CategoryIcon name={item.category}/><span>{toolName(item)}<small>{toolDescription(item)}</small></span><ArrowRight size={15}/>
    </Link>)}</div>
    {!options.length && <p className="muted">{t('No matching tools.')}</p>}
  </Dialog>;
}

function ToolPage({ tool, engine, error, incoming, remember, notify, ...cards }) {
  const related = byCategory[tool.category]?.filter(item => item.slug !== tool.slug).slice(0, 5) || [];
  const [showRelated, setShowRelated] = useState(false);
  const Component = engine?.Component;
  return <div className={Component ? 'custom-workspace' : 'shell tool-workspace'} style={{ '--accent': categories[tool.category]?.[2] }}>
    {Component ? <Component tool={tool} incoming={incoming} remember={remember} notify={notify}/> :
      <>
        <div className="tool-heading"><CategoryIcon name={tool.category}/><div><h1>{toolName(tool)}</h1><p className="muted">{toolDescription(tool)}</p></div></div>
        {engine ? <EngineForm tool={tool} engine={engine} incoming={incoming} remember={remember} notify={notify}/> :
          error ? <p className="error" role="alert">{te(error)}</p> : <div className="panel" role="status">{t('Loading tool…')}</div>}
      </>}
    {related.length > 0 && <section className="related shell">
      <button className="btn" aria-expanded={showRelated} onClick={() => setShowRelated(!showRelated)}><Layers3 size={15}/> {t('Related tools')}</button>
      {showRelated && <div className="tool-grid">{related.map(item => <ToolCard key={item.slug} item={item} {...cards}/>)}</div>}
    </section>}
  </div>;
}

// Model card for AI tools (engine.model = { task, modelId, dtype, approxMB }, or a
// function of the current values when the model depends on an input such as direction).
function AiModelPanel({ engine, values }) {
  const def = typeof engine.model === 'function' ? engine.model(values) : engine.model;
  const [, bump] = useState(0);
  useEffect(() => subscribeModels(() => bump(n => n + 1)), []);
  const [gpu, setGpu] = useState(null);
  useEffect(() => { void webgpuAvailable().then(setGpu); }, []);
  const state = modelState(def) ?? {};
  const status = state.status ?? 'idle';
  const percent = state.total ? Math.min(100, Math.round(state.loaded / state.total * 100)) : 0;
  const load = () => { void loadModel(def).catch(() => { /* Surfaced through the panel state. */ }); };
  return <div className={'ai-model ' + status}>
    <div className="ai-model-row">
      <div className="ai-model-name">
        <strong>{t('Local AI model')}</strong>
        <small>{def.modelId} · {status === 'loading' && state.total
          ? tf('{loaded} of {total}', { loaded: bytes(state.loaded), total: bytes(state.total) })
          : tf('about {size}', { size: bytes(def.approxMB * 1048576) })}</small>
      </div>
      {status === 'idle' && <button type="button" className="btn accent" onClick={load}>{tf('Load model (about {size}, first download only — cached afterwards)', { size: def.approxMB + ' MB' })}</button>}
      {status === 'loading' && <button type="button" className="btn" onClick={() => cancelModel(def)}>{t('Cancel download')}</button>}
      {status === 'error' && <button type="button" className="btn" onClick={load}>{t('Retry')}</button>}
      {status === 'ready' && <span className="ai-ready"><Check size={15}/> {t('Model ready')}</span>}
    </div>
    {status === 'loading' && <><progress value={percent} max="100" aria-label={t('Model download progress')}/><small>{state.file ? state.file + ' · ' : ''}{percent}%</small></>}
    {status === 'error' && state.message && <p className="error" role="alert">{te(state.message)}</p>}
    <small className="muted">{gpu === null ? t('Checking WebGPU support…') : gpu ? t('WebGPU detected — inference runs on your graphics card.') : t('WebGPU unavailable — running on CPU, which is slower.')}</small>
  </div>;
}

// Free-text defaults are sample/demo strings, so zh looks them up in the dictionary
// (miss → English). Select *values* stay English so engine comparisons keep working;
// only their display labels are translated in <Field>.
const localizedDefault = field => (field.type === 'text' || field.type === 'textarea') && typeof field.default === 'string' ? t(field.default) : field.default;
const defaults = fields => Object.fromEntries(fields.map(field => [field.name, field.type === 'file' ? [] : localizedDefault(field) ?? (field.type === 'checkbox' ? false : '')]));
function EngineForm({ tool, engine, incoming, remember, notify }) {
  const [values, setValues] = useState(() => defaults(engine.fields));
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const job = useRef(false);
  const manual = useRef(null);
  const review = useWebMcpReview();
  const registration = useMemo(() => engineRegistration(tool, engine.fields), [tool, engine]);
  const fileField = engine.fields.find(field => field.type === 'file');
  const textField = engine.fields.find(field => field.type === 'textarea');
  useEffect(() => {
    if (!incoming.length) return;
    if (fileField) setValues(current => ({ ...current, [fileField.name]: fileField.multiple ? incoming : incoming.slice(0, 1) }));
    else if (textField) {
      let active = true;
      incoming[0].text().then(value => { if (active) setValues(current => ({ ...current, [textField.name]: value })); }).catch(e => { if (active) setError(e.message); });
      return () => { active = false; };
    }
  }, [incoming, fileField, textField]);

  async function process(input, signal) {
    if (signal?.aborted) return { status: 'cancelled' };
    const privateResult = registration.privateResult || registration.localFields.some(field => field.type === 'file' && input[field.name]?.length);
    job.current = true;
    setError(''); setBusy(true); setResult(null);
    try {
      const processed = await engine.run(input, { signal });
      if (signal?.aborted) return { status: 'cancelled' };
      setResult(processed ?? '');
      return engineResult(processed, privateResult);
    } catch (e) {
      if (signal?.aborted) return { status: 'cancelled' };
      const message = e?.message || String(e);
      setError(message);
      return { status: 'error', ...textResult(privateResult ? 'Processing failed. See the tool workspace for details.' : message) };
    } finally {
      job.current = false;
      setBusy(false);
    }
  }

  function run(event) {
    event.preventDefault();
    if (job.current) return;
    if (review.isPending() && tool.slug === 'http-client' && !values.send) {
      setError('Review the request and enable sending before continuing.');
      return;
    }
    const pending = review.take();
    const controller = new AbortController();
    manual.current = controller;
    const signal = pending?.signal ? (AbortSignal.any ? AbortSignal.any([controller.signal, pending.signal]) : pending.signal) : controller.signal;
    void process(values, signal).then(report => { if (manual.current === controller) manual.current = null; pending?.resolve(report); });
  }

  useWebMcpTool(registration.definition, (input, signal) => {
    if (job.current || review.isPending()) return { status: 'busy', message: 'A request is already in progress in this workspace.' };
    const local = Object.fromEntries(registration.localFields.map(field => [field.name, values[field.name]]));
    const next = { ...defaults(engine.fields), ...input, ...local };
    if (tool.slug === 'http-client') next.send = false;
    const missingFile = registration.localFields.some(field =>
      field.type === 'file' && field.required !== false && !next[field.name]?.length);
    if (registration.alwaysReview || missingFile) {
      return review.begin(signal, () => { setValues(next); setError(''); setResult(null); });
    }
    setValues(next);
    manual.current = null;
    return process(next, signal);
  });

  const action = engine.action || t(/^(image-convert|audio-converter|video-converter)$/.test(tool.slug) ? 'Convert' : tool.slug === 'pdf-merge' ? 'Merge PDF' : tool.slug === 'pdf-split' ? 'Split PDF' : tool.slug === 'pdf-compress' || tool.slug === 'image-compress' ? 'Compress' : /generator|zip-create/.test(tool.slug) ? 'Generate' : 'Run tool');

  return <div className="workspace-grid">
    <form className="panel stack" onSubmit={run}>
      <div className="section-title"><h2>{t('Input')}</h2><button type="button" className="quiet" onClick={() => { review.finish({ status: 'cancelled' }); setValues(defaults(engine.fields)); setResult(null); setError(''); }}>{t('Reset')}</button></div>
      {review.pending && <WebMcpReview onCancel={() => review.finish({ status: 'cancelled' })}><p>{t('Review the inputs, select any required files, then use the run button below.')}</p></WebMcpReview>}
      {engine.model && <AiModelPanel engine={engine} values={values}/>}
      {engine.fields.map(field => <Field key={field.name} field={field} value={values[field.name]}
        change={value => { setValues(current => ({ ...current, [field.name]: value })); if (field.type === 'file' && value.length) remember(value); }}/>
      )}
      <div className="form-actions"><button type="submit" className="btn accent" disabled={busy}>{busy ? t('Working…') : action} <ArrowRight size={16}/></button>{busy && engine.model && <button type="button" className="btn" onClick={() => manual.current?.abort()}>{t('Cancel')}</button>}</div>
    </form>
    <section className="panel stack result-panel" aria-live="polite">
      <div className="section-title"><h2>{t('Result')}</h2><span className="eyebrow"><i/> {t('Browser-local')}</span></div>
      {error && <p className="error" role="alert">{te(error)}</p>}
      {busy && (engine.model
        ? <p className="muted ai-running"><span className="spinner" aria-hidden="true"/> {t('Running model…')} <small>{t('Cancel stops the download or before the next step.')}</small></p>
        : <p className="muted">{t('Processing on this device…')}</p>)}
      {!busy && result === null && !error && <Empty icon={PackageOpen} title={t('Results appear here')} copy={t('Enter your input and run the tool.')}/>}
      {result !== null && (Array.isArray(result) ? result.map((file, index) => <ResultFile key={file.name + index} file={file} notify={notify}/>) :
        <ResultText value={typeof result === 'string' ? result : JSON.stringify(result, null, 2)} notify={notify}/>)}
    </section>
  </div>;
}

function Field({ field, value, change }) {
  function reorder(from, to) {
    const next = [...value];
    [next[from], next[to]] = [next[to], next[from]];
    change(next);
  }
  const props = { name: field.name, id: 'field-' + field.name, required: field.required };
  if (field.type === 'file') return <div className="field">
    <label className="file-picker" htmlFor={props.id}><FolderOpen size={22}/><span>{t(field.label)}</span><small>{field.multiple ? t('Select one or more files') : t('Select a local file')}</small>
      <input {...props} required={false} type="file" accept={field.accept} multiple={field.multiple} webkitdirectory={field.directory ? '' : undefined} onChange={event => { change(Array.from(event.target.files)); event.target.value = ''; }}/>
    </label>
    {value?.length > 0 && <ul className="file-list">{value.map((file, index) => <li key={file.name + index}><File size={15}/><span>{file.name}</span><small>{bytes(file.size)}</small>
      {value.length > 1 && <div className="file-order">
        <button type="button" className="icon bare" disabled={index === 0} title={t('Move up')} aria-label={tf('Move {name} up', {name: file.name})} onClick={() => reorder(index, index - 1)}><ArrowUp size={14}/></button>
        <button type="button" className="icon bare" disabled={index === value.length - 1} title={t('Move down')} aria-label={tf('Move {name} down', {name: file.name})} onClick={() => reorder(index, index + 1)}><ArrowDown size={14}/></button>
      </div>}<button type="button" className="icon bare" aria-label={tf('Remove {name}', {name: file.name})} onClick={() => change(value.filter((_, position) => position !== index))}><X size={15}/></button></li>)}</ul>}
  </div>;
  if (field.type === 'checkbox') return <label className="check"><input {...props} type="checkbox" checked={Boolean(value)} onChange={event => change(event.target.checked)}/>{t(field.label)}</label>;
  return <label className="field" htmlFor={props.id}><span>{t(field.label)}</span>
    {field.type === 'textarea' ? <textarea {...props} value={value} rows={field.rows || 7} spellCheck={false} placeholder={field.placeholder} onChange={event => change(event.target.value)}/>
      : field.type === 'select' ? <select {...props} value={value} onChange={event => change(event.target.value)}>{field.options.map(option => typeof option === 'string' || typeof option === 'number' ? <option key={option} value={option}>{t(String(option))}</option> : <option key={option.value} value={option.value}>{t(option.label)}</option>)}</select>
      : <input {...props} type={field.type} value={value} min={field.min} max={field.max} step={field.type === 'number' ? field.step || 'any' : undefined} placeholder={field.placeholder} onChange={event => change(field.type === 'number' && event.target.value !== '' ? Number(event.target.value) : event.target.value)}/>}
  </label>;
}

export function saveDownload(name, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function copyText(value, notify) {
  try { await navigator.clipboard.writeText(value); notify?.('Copied to clipboard.'); }
  catch { notify?.('Clipboard access is unavailable. Select the result to copy it.'); }
}
function ResultFile({ file, notify }) {
  const [url, setUrl] = useState('');
  const type = file.blob?.type || '';
  const srcdoc = file.html == null ? '' : '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; script-src ' +
    (file.scripts ? "\'unsafe-inline\'" : "\'none\'") + '; base-uri \'none\'; form-action \'none\'">' +
    String(file.html).replace(/<meta\b[^>]*>/gi, '');
  useEffect(() => {
    setUrl('');
    if (!file.blob || !(type.startsWith('image/') || type.startsWith('video/') || type.startsWith('audio/') || type === 'application/pdf')) return;
    const url = URL.createObjectURL(file.blob);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file.blob, type]);
  const preview = typeof file.preview === 'string' && /^(data:image\/|blob:)/.test(file.preview) ? file.preview : '';
  return <div className="output">
    {srcdoc && <iframe className="safe-preview" title={file.name || 'Preview'} sandbox={file.scripts ? 'allow-scripts' : ''} srcDoc={srcdoc}/>}
    {(preview || (url && type.startsWith('image/'))) && <img className="output-preview" src={preview || url} alt={file.name || 'Result preview'}/>}
    {url && type.startsWith('audio/') && <audio src={url} controls/>}
    {url && type.startsWith('video/') && <video src={url} controls/>}
    {url && type === 'application/pdf' && <object data={url} type={type} className="pdf-preview" aria-label={file.name}/>}
    {file.text != null && <ResultText value={String(file.text)} notify={notify}/>}
    {file.blob && <button type="button" className="btn" onClick={() => saveDownload(file.name || 'result', file.blob)}><ArrowDownToLine size={17}/> {file.name || t('Download')} <small>{bytes(file.blob.size)}</small></button>}
  </div>;
}
function ResultText({ value, notify }) {
  return <div className="text-result"><pre>{value === '' ? t('(empty result)') : value}</pre>
    <button className="btn" type="button" onClick={() => copyText(value, notify)}><Copy size={14}/> {t('Copy')}</button></div>;
}

createRoot(document.getElementById('root')).render(<App/>);
