import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { APP_NAME } from '../src/brand.js';
import { HIDDEN_CATEGORIES, isToolHidden } from '../src/features.js';
import zh from '../src/i18n/zh.js';

const dist = new URL('../dist/', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('../qa/reference-catalog.json', import.meta.url), 'utf8'));
const template = await readFile(new URL('index.html', dist), 'utf8');
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const categoryNames = { ai: 'AI', images: 'Images', pdf: 'PDF', data: 'Data', developer: 'Developer', text: 'Text', design: 'Design', files: 'Files', utilities: 'Utilities', business: 'Business', social: 'Social', security: 'Security', media: 'Media' };

// Same lookup the browser uses: miss → English.
const t = key => zh[key] ?? key;
const tf = (key, vars) => t(key).replace(/\{(\w+)\}/g, (match, name) => name in vars ? String(vars[name]) : match);

// Single source of truth for absolute page URLs (canonical, og:url, hreflang, sitemap, robots
// all go through this). SITE_URL is the deployment origin, overridable per build. The /zh/
// mirror passes locale as the second argument and every consumer picks it up automatically.
const SITE_URL = (process.env.SITE_URL || 'https://aitoolbox.online').replace(/\/+$/, '');
const urlFor = (path = '', locale = '', trailingSlash = true) =>
  SITE_URL + (locale ? '/' + locale : '') + (path ? '/' + String(path).replace(/^\/+|\/+$/g, '') + (trailingSlash ? '/' : '') : '/');
const alternates = path => [
  '<link rel="alternate" hreflang="en" href="' + urlFor(path) + '" />',
  '<link rel="alternate" hreflang="zh" href="' + urlFor(path, 'zh') + '" />',
  '<link rel="alternate" hreflang="x-default" href="' + urlFor(path) + '" />',
].join('\n    ');

// Same feature flag the app uses (src/features.js): hidden categories produce no
// pregenerated tool/category pages, and the sitemap below derives from this list.
const unique = [...new Map(Object.values(catalog).flat().map(tool => [tool.slug, tool])).values()].filter(tool => !isToolHidden(tool));

const visibleCategories = Object.entries(categoryNames).filter(([id]) => !HIDDEN_CATEGORIES.includes(id));
// English lives at the site root: only 'zh' maps to a path segment, so canonical/og:url
// never grow an /en/ prefix (hreflang + sitemap already follow this convention).
const localeDir = locale => (locale === 'zh' ? 'zh' : '');
const homeLabel = locale => (locale === 'zh' ? t('Home') : 'Home');
const toolName = (tool, locale) => locale === 'zh' ? (tool.name_zh || tool.name) : tool.name;
const toolDescription = (tool, locale) => locale === 'zh' ? (tool.description_zh || tool.description) : tool.description;
const categoryName = (id, locale) => locale === 'zh' ? t(categoryNames[id]) : categoryNames[id];

const headExtras = (path, locale, jsonLd = '') => [
  '<link rel="canonical" href="' + urlFor(path, localeDir(locale)) + '" />',
  '<meta property="og:url" content="' + urlFor(path, localeDir(locale)) + '" />',
  alternates(path),
  '<meta name="robots" content="index,follow" />',
  jsonLd,
].filter(Boolean).join('\n    ');

// The og:image/twitter block lives in the template with site-wide defaults; every page build
// swaps in its own title/description (og and twitter stay in sync), keeps og:image on
// SITE_URL and og:image:alt in step with the live tool count.
const ogImage = urlFor('og.png', '', false);
const ogImageAlt = APP_NAME + ' — everything you need, right in your browser. ' + unique.length + ' free tools.';
const headRewrites = (title, description, ogDescription = description) => html => html
  .replace(/<title>.*?<\/title>/, () => '<title>' + title + '</title>')
  .replace(/(<meta name="description" content=")[^"]*/, (_, prefix) => prefix + description)
  .replace(/(<meta property="og:title" content=")[^"]*/, (_, prefix) => prefix + title)
  .replace(/(<meta property="og:description" content=")[^"]*/, (_, prefix) => prefix + ogDescription)
  .replace(/(<meta name="twitter:title" content=")[^"]*/, (_, prefix) => prefix + title)
  .replace(/(<meta name="twitter:description" content=")[^"]*/, (_, prefix) => prefix + ogDescription)
  .replace(/(<meta property="og:image" content=")[^"]*/, (_, prefix) => prefix + ogImage)
  .replace(/(<meta name="twitter:image" content=")[^"]*/, (_, prefix) => prefix + ogImage)
  .replace(/(<meta property="og:image:alt" content=")[^"]*/, (_, prefix) => prefix + escape(ogImageAlt));

// JSON-LD: hand-built objects, stringified, with '<' escaped so no value can ever close the
// script tag early. Crawlers that skip JS still read the structured data from static HTML.
const ld = value => '<script type="application/ld+json">' + JSON.stringify(value).replace(/</g, '\\u003c') + '</script>';
const breadcrumbLd = items => ld({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], position) => ({ '@type': 'ListItem', position: position + 1, name, item })),
});
const toolBreadcrumbLd = (tool, locale) => breadcrumbLd([
  [homeLabel(locale), urlFor('', localeDir(locale))],
  [categoryName(tool.category, locale), urlFor(tool.category, localeDir(locale))],
  [toolName(tool, locale), urlFor('tools/' + tool.slug, localeDir(locale))],
]);
const categoryBreadcrumbLd = (id, locale) => breadcrumbLd([
  [homeLabel(locale), urlFor('', localeDir(locale))],
  [categoryName(id, locale), urlFor(id, localeDir(locale))],
]);

// The five static pages read oddly under the "{tool} in your browser" template, so each
// carries a sentence of its own. English is literal, Chinese comes from the dictionary.
const staticDesc = {
  recent: 'Files you opened recently, by name and size. The list stays in this browser.',
  favorites: 'The tools you starred, one click away. Favorites stay in this browser.',
  privacy: 'How AIToolbox handles your files: everything runs in your browser and nothing is uploaded.',
  settings: 'Theme, appearance and the data AIToolbox keeps in this browser.',
  about: 'What AIToolbox is and how it works: browser-local tools, a bilingual UI and an open-source codebase.',
};

// Per-page meta description: tool and category pages quote their (translated) description,
// static pages use staticDesc, both locales dictionary-driven.
function toolDesc(path, name, locale) {
  if (path in staticDesc) return locale === 'zh' ? t(staticDesc[path]) : staticDesc[path];
  if (locale === 'zh') return tf('{tool} in your browser with {app}.', { tool: name, app: APP_NAME });
  return name + ' in your browser with ' + APP_NAME + '.';
}

// /about/ crawler-facing copy. It mirrors the runtime render in src/main.jsx string for
// string and in the same order, so the static body and the app cannot drift apart: English
// stays literal (the dictionary only carries zh) and every key also appears in main.jsx,
// where qa/i18n-check.mjs picks it up.
const aboutBody = (locale, count) => {
  const zhLocale = locale === 'zh';
  const tx = key => escape(zhLocale ? t(key) : key);
  const p = text => '<p>' + text + '</p>';
  const li = key => '<li>' + tx(key) + '</li>';
  const a = (href, text) => '<a href="' + href + '">' + escape(text) + '</a>';
  const fork = 'https://github.com/SnailStudioX/aitoolbox'; // git remote origin
  return [
    // The intro carries the live tool count, so it is spelled out per locale like toolDesc().
    p(escape(zhLocale
      ? tf('AIToolbox is a free, open-source toolbox of {count} browser-local tools for images, PDFs, data, code and text. Files are read and processed on your device — nothing is uploaded and there are no accounts.', { count })
      : 'AIToolbox is a free, open-source toolbox of ' + count + ' browser-local tools for images, PDFs, data, code and text. Files are read and processed on your device — nothing is uploaded and there are no accounts.')),
    '<h2>' + tx('How it works') + '</h2>',
    p(tx('Files are read and processed entirely in your browser — Canvas, WebAssembly, Web Audio and Web Crypto do all the work.')),
    p(tx('Nothing is uploaded and there are no accounts. The static host only serves the site code, and generated files download from local blob URLs.')),
    '<h2>' + tx('Open source') + '</h2>',
    p(tx('AIToolbox is MIT-licensed. The AIToolbox name, wordmark and mark are original to this project.')),
    p(a(fork, zhLocale ? t('Source and issue tracker') : 'Source and issue tracker')),
    '<h2>' + tx('Features') + '</h2>',
    '<ul>' + [
      // The count bullet carries the live tool count too, spelled out per locale like the intro.
      '<li>' + escape(zhLocale
        ? tf('{count} tools across 12 categories — images, PDFs, data, developer, text, design, files, utilities, business, social, security and media.', { count })
        : count + ' tools across 12 categories — images, PDFs, data, developer, text, design, files, utilities, business, social, security and media.') + '</li>',
      li('Bilingual site — English and Chinese, with a /zh/ router, a language switch and hreflang en/zh/x-default on every pre-rendered page.'),
      li('SEO layer — pre-rendered pages with readable body content, canonical URLs, og:url, robots meta, sitemap.xml, robots.txt and llms.txt on every build.'),
      li('Five on-device AI tools — background removal, image OCR, speech-to-text, text summarizer and EN↔ZH translation on self-hosted quantized ONNX weights. Built, but hidden by default.'),
      li('Vendored qpdf-wasm — pinned in the repository and installed through a file: reference, so builds never fetch it from the npm registry.'),
      li('QA tooling — dictionary and catalog parity checks plus a headless browser smoke test across every category.'),
    ].join('') + '</ul>',
  ].join('');
};

const routeList = locale => [
  ...unique.map(tool => ({
    kind: 'tool',
    tool,
    path: 'tools/' + tool.slug,
    name: toolName(tool, locale),
    heading: toolDescription(tool, locale),
    breadcrumb: [homeLabel(locale), categoryName(tool.category, locale), toolName(tool, locale)].join(' / '),
  })),
  ...visibleCategories.map(([id, name]) => ({
    kind: 'category',
    categoryId: id,
    path: id,
    name: locale === 'zh' ? (zh[name + ' tools'] ?? zh[name] + '工具') : name + ' tools',
    heading: locale === 'zh'
      ? tf('{tool} in your browser with {app}.', { tool: zh[name + ' tools'] ?? zh[name] + '工具', app: APP_NAME })
      : name + ' tools in your browser with ' + APP_NAME + '.',
  })),
  // Static pages: English keeps the literal route name (the dictionary only carries zh),
  // and /about/ carries the full crawler-facing body described above.
  ...[['recent', 'Recent files'], ['favorites', 'Favorites'], ['privacy', 'Privacy'], ['settings', 'Settings'], ['about', 'About this project']]
    .map(([path, name]) => ({ kind: 'static', path, name: locale === 'zh' ? t(name) : name, body: path === 'about' ? aboutBody(locale, unique.length) : '' })),
];

const locales = [['en', ''], ['zh', 'zh']];
for (const [locale, dir] of locales) {
  const routes = routeList(locale);
  await Promise.all(routes.map(async ({ kind, tool, categoryId, path, name, heading, breadcrumb, body }) => {
    const folder = new URL((dir ? dir + '/' : '') + path + '/', dist);
    const title = escape(name + ' · ' + APP_NAME);
    const description = escape(toolDesc(path, name, locale));
    // Static render-state content inside #root; React replaces it on hydration. That is
    // intentional — it is what search crawlers that do not execute JS can read. Routes with
    // a ready-made body (only /about/) use it verbatim, everything else gets h1 + lede.
    const staticBody = '<h1>' + escape(name) + '</h1>' +
      (body || ((heading ? '<p>' + escape(heading) + '</p>' : '') + (breadcrumb ? '<p>' + escape(breadcrumb) + '</p>' : '')));
    const jsonLd = kind === 'tool' ? toolBreadcrumbLd(tool, locale)
      : kind === 'category' ? categoryBreadcrumbLd(categoryId, locale)
      : '';
    await mkdir(folder, { recursive: true });
    await writeFile(new URL('index.html', folder), headRewrites(title, description)(template)
      .replace('<html lang="en">', () => '<html lang="' + (locale === 'zh' ? 'zh-CN' : 'en') + '">')
      .replace('</head>', () => headExtras(path, locale, jsonLd) + '\n  </head>')
      .replace('<div id="root"></div>', () => '<div id="root">' + staticBody + '</div>'));
  }));
}

// Home page gets the same head treatment; #root content is the brand intro. English copy is
// literal (the dictionary only carries translations); Chinese copy keeps going through t().
for (const [locale, dir] of locales) {
  const zhLocale = locale === 'zh';
  const homeTitle = zhLocale
    ? APP_NAME + ' — ' + unique.length + ' 个免费浏览器本地工具'
    : APP_NAME + ' — ' + unique.length + ' Free Browser Tools for Images, PDFs & More';
  const homeDescription = zhLocale
    ? t('AIToolbox offers free tools for images, PDFs, data and text that process files in your browser.')
    : 'AIToolbox offers free tools for images, PDFs, data and text that process files in your browser.';
  const homeOgDescription = zhLocale
    ? t('Free, browser-local tools for images, PDFs, data and more.')
    : 'Free, browser-local tools for images, PDFs, data and more.';
  const homeIntro = zhLocale
    ? t('Free browser-local tools for images, PDFs, data, text and more.')
    : 'Free browser-local tools for images, PDFs, data, text and more.';
  const jsonLd = ld({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: APP_NAME,
    url: urlFor('', dir),
    description: homeDescription,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  });
  const home = headRewrites(escape(homeTitle), escape(homeDescription), escape(homeOgDescription))(template)
    .replace('<html lang="en">', () => '<html lang="' + (zhLocale ? 'zh-CN' : 'en') + '">')
    .replace('</head>', () => headExtras('', locale, jsonLd) + '\n  </head>')
    .replace('<div id="root"></div>', () => '<div id="root"><h1>' + escape(APP_NAME) + '</h1><p>' + escape(homeIntro) + '</p></div>');
  await writeFile(new URL((dir ? dir + '/' : '') + 'index.html', dist), home);
}

// 404 keeps the template head (og/twitter defaults) plus noindex; the canonical points at
// the home page so every HTML file in dist carries one.
await writeFile(new URL('404.html', dist), template
  .replace('</head>', () => '    <link rel="canonical" href="' + urlFor('') + '" />\n    <meta name="robots" content="noindex" />\n  </head>'));

const lastmod = new Date().toISOString().slice(0, 10);
const sitemapUrl = (path, locale) => {
  const loc = urlFor(path, locale);
  return '  <url><loc>' + loc + '</loc>\n' +
    '    <lastmod>' + lastmod + '</lastmod>\n' +
    '    <xhtml:link rel="alternate" hreflang="en" href="' + urlFor(path) + '" />\n' +
    '    <xhtml:link rel="alternate" hreflang="zh" href="' + urlFor(path, 'zh') + '" />\n' +
    '    <xhtml:link rel="alternate" hreflang="x-default" href="' + urlFor(path) + '" />\n' +
    '  </url>';
};
const sitemapPaths = ['', ...routeList('en').map(route => route.path)];
await writeFile(new URL('sitemap.xml', dist), '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
  locales.flatMap(([, dir]) => sitemapPaths.map(path => sitemapUrl(path, dir))).join('\n') + '\n</urlset>\n');
await writeFile(new URL('robots.txt', dist), 'User-agent: *\nAllow: /\n\nSitemap: ' + urlFor('sitemap.xml', '', false) + '\n');

// llms.txt: English plain-text catalog for LLM crawlers — every tool on one line with an
// absolute URL, grouped by category. Category lines deliberately avoid the "- [" prefix so a
// grep for tool links counts exactly the tools.
const toolsByCategory = visibleCategories.map(([id]) => [id, unique.filter(tool => tool.category === id)]);
// Shared by llms.txt and the llms-full.txt dump below so the two can never disagree about
// what the site is.
const llmsIntro = APP_NAME + ' is a free, open-source toolbox of ' + unique.length + ' tools for images, PDFs, data, text and more. Everything runs locally in your browser — no file is ever uploaded to a server.';
const llmsTxt = [
  '# ' + APP_NAME,
  '',
  '> ' + llmsIntro,
  '',
  '## Categories',
  '',
  ...toolsByCategory.map(([id, tools]) => '- ' + categoryNames[id] + ': ' + tools.length + ' tools — ' + urlFor(id)),
  '',
  '## Tools',
  '',
  ...toolsByCategory.flatMap(([id, tools]) => [
    '### ' + categoryNames[id],
    '',
    ...tools.map(tool => '- [' + tool.name + '](' + urlFor('tools/' + tool.slug) + '): ' + tool.description),
    '',
  ]),
].join('\n');
await writeFile(new URL('llms.txt', dist), llmsTxt);

// llms-full.txt: the llms.txt catalog plus everything a crawler cannot infer from it — the
// Chinese mirror of every tool inline, the sitemap pointer and the WebMCP tool names. Each
// tool is still exactly one line, pipe-separated, so grep/awk stay easy:
//   - [English name](en url): English description | 中文: 中文名 — 中文描述 | zh: zh url
// The 中文 segment is dropped only when a tool has neither name_zh nor description_zh; the
// zh URL always stays, because every pregenerated page has a /zh/ mirror.
const sourceUrl = 'https://github.com/SnailStudioX/aitoolbox'; // git remote origin
const llmsFullTxt = [
  '# ' + APP_NAME,
  '',
  '> ' + llmsIntro,
  '',
  '> Full version of ' + urlFor('llms.txt', '', false) + ' — complete bilingual catalog.',
  '> Every tool runs entirely in the browser; no file is ever uploaded.',
  '',
  '## For AI agents',
  '',
  '- Machine-readable catalog: ' + urlFor('llms.txt', '', false) + ' (this file is the full version).',
  '- Sitemap: ' + urlFor('sitemap.xml', '', false),
  '- The site exposes WebMCP tools (browser Model Context Protocol): in a Chrome launched',
  '  with --enable-features=WebMCP, the dashboard registers `find_tools` and `open_tool`;',
  '  each tool workspace registers its own callable tool when ready (e.g. slug',
  '  json-formatter registers `json_formatter` with params json/operation/indentation/',
  '  sort_keys/json_lines).',
  '- Chinese mirror of every page lives under the /zh/ path prefix (hreflang en/zh/x-default).',
  '',
  '## Categories',
  '',
  ...toolsByCategory.map(([id, tools]) => '- ' + categoryNames[id] + ': ' + tools.length + ' tools — ' + urlFor(id)),
  '',
  '## Tools',
  '',
  ...toolsByCategory.flatMap(([id, tools]) => [
    '### ' + categoryNames[id],
    '',
    ...tools.map(tool => '- [' + toolName(tool) + '](' + urlFor('tools/' + tool.slug) + '): ' + toolDescription(tool) +
      (tool.name_zh || tool.description_zh
        ? ' | 中文: ' + (tool.name_zh || tool.name) + ' — ' + (tool.description_zh || tool.description)
        : '') +
      ' | zh: ' + urlFor('tools/' + tool.slug, 'zh')),
    '',
  ]),
  '## About',
  '',
  // Same sentences the /about/ page renders (aboutBody above), minus the markup.
  APP_NAME + ' is a free, open-source toolbox of ' + unique.length + ' browser-local tools for images, PDFs, data, code and text. Files are read and processed on your device — nothing is uploaded and there are no accounts.',
  '',
  APP_NAME + ' is MIT-licensed. The ' + APP_NAME + ' name, wordmark and mark are original to this project.',
  '',
  'Source and issue tracker: ' + sourceUrl,
  '',
].join('\n');
await writeFile(new URL('llms-full.txt', dist), llmsFullTxt);

console.log('Generated ' + (routeList('en').length * 2) + ' direct-entry pages (' + routeList('en').length + ' × en+zh), sitemap.xml (' + (sitemapPaths.length * 2) + ' urls with lastmod ' + lastmod + '), llms.txt (' + unique.length + ' tools), llms-full.txt (' + unique.length + ' tools), 404.html and robots.txt for ' + SITE_URL + '.');