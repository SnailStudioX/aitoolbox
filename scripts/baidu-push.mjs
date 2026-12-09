// 百度普通收录主动推送 / Baidu "ordinary inclusion" active push (data.zz.baidu.com).
//
// Usage:
//   BAIDU_PUSH_TOKEN=xxx node scripts/baidu-push.mjs [--dry-run] [--limit N]
//
//   BAIDU_PUSH_TOKEN  required (except with --dry-run). The token from 百度搜索资源平台 →
//                     普通收录 → 推送（新）. Never commit it; pass it through the environment.
//   BAIDU_PUSH_SITE   optional, defaults to https://aitoolbox.online. Must be the site the
//                     token belongs to, or Baidu answers notSameSite.
//   --dry-run         count and preview the URLs, make no network call, ignore the token.
//   --limit N         push only the first N URLs — Baidu's daily quota is small (often 10),
//                     so prefer a handful of fresh/changed pages per run over the whole sitemap.
//
// WHY: the site is static and served from a CDN, so there is no server log to ping Baidu with
// and no sitemap ping channel that works reliably from here. Active push is the only channel
// that gets a new tool page indexed the same day; the sitemap is the fallback.
//
// URLs come from dist/sitemap.xml, which scripts/build-routes.js regenerates on every build —
// run `npm run build` first, or this pushes whatever the last build produced.
//
// Exit code: 0 when Baidu answered with a parseable payload (even if remain is 0), 1 when the
// token/site/sitemap are unusable, the request failed, or the body was not JSON.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DEFAULT_SITE = 'https://aitoolbox.online';
const PREVIEW = 3; // URLs shown at the head and tail of a --dry-run listing.

const fail = message => {
  console.error(message);
  process.exit(1);
};

// ── flags ────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');

let limit = Infinity;
const limitAt = args.indexOf('--limit');
if (limitAt !== -1) {
  const raw = args[limitAt + 1];
  if (!/^\d+$/.test(raw ?? '') || Number(raw) < 1) {
    fail('--limit 需要一个正整数 / --limit needs a positive integer. Example: --limit 10');
  }
  limit = Number(raw);
}

const site = (process.env.BAIDU_PUSH_SITE || DEFAULT_SITE).replace(/\/+$/, '');
const token = process.env.BAIDU_PUSH_TOKEN || '';

// Query-string safety: both values go into the URL unencoded (that is the form Baidu documents),
// so anything that could break out of the query is rejected rather than escaped. The token is
// only inspected when a request would actually be made — --dry-run ignores it.
if (/[&#?\s]/.test(site)) fail('BAIDU_PUSH_SITE 含有非法字符 / contains illegal characters: ' + JSON.stringify(site));
if (!dryRun && /[&#?\s]/.test(token)) fail('BAIDU_PUSH_TOKEN 含有非法字符 / contains illegal characters: ' + JSON.stringify(token));

if (!dryRun && !token) {
  fail([
    '缺少 BAIDU_PUSH_TOKEN，无法推送。 / Missing BAIDU_PUSH_TOKEN, cannot push.',
    '',
    '获取方式 / Where to get it: 百度搜索资源平台 → 普通收录 → 推送（新） → 主动推送 token',
    '                             (Baidu Search Resource Platform → Ordinary Inclusion → Push → token)',
    '',
    '用法 / Usage:',
    '  BAIDU_PUSH_TOKEN=xxx node scripts/baidu-push.mjs [--dry-run] [--limit N]',
    '',
    '只想看看会推送哪些链接？ / Just want to see what would be pushed?',
    '  node scripts/baidu-push.mjs --dry-run',
  ].join('\n'));
}

// ── URLs from the sitemap ────────────────────────────────────────────────────
const sitemapPath = new URL('../dist/sitemap.xml', import.meta.url);
let xml;
try {
  xml = await readFile(sitemapPath, 'utf8');
} catch {
  fail('读不到 dist/sitemap.xml，请先运行 npm run build。 / Cannot read dist/sitemap.xml — run `npm run build` first.');
}

const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1].trim());
if (!urls.length) fail('dist/sitemap.xml 里没有找到任何 <loc>。 / No <loc> entries found in dist/sitemap.xml.');

const batch = urls.slice(0, limit);
if (limit < urls.length) console.log('--limit ' + limit + '：只推送前 ' + batch.length + ' 条（共 ' + urls.length + ' 条）。 / pushing the first ' + batch.length + ' of ' + urls.length + ' URLs.');

const preview = list => list.map(url => '  ' + url).join('\n');
if (dryRun) {
  console.log('dry-run（不发送请求 / no request sent）');
  console.log('  site:  ' + site);
  console.log('  来源:  ' + fileURLToPath(sitemapPath));
  console.log('  URL 数: ' + urls.length + '（本次将推送 ' + batch.length + ' 条 / would push ' + batch.length + '）');
  console.log('  前 ' + Math.min(PREVIEW, batch.length) + ' 条 / first:');
  console.log(preview(batch.slice(0, PREVIEW)));
  if (batch.length > PREVIEW * 2) {
    console.log('  ...');
    console.log('  后 ' + PREVIEW + ' 条 / last:');
    console.log(preview(batch.slice(-PREVIEW)));
  }
  process.exit(0);
}

// A site that does not own the URLs being pushed is guaranteed to come back notSameSite, so
// say so before spending quota on the request. Checked against the batch, not the whole
// sitemap, so --limit does not trip a warning about URLs it is not sending.
if (!batch.every(url => url.startsWith(site))) {
  console.error('警告 / warning: 待推送链接里有不属于 ' + site + ' 的，百度会按 notSameSite 拒绝。 / some URLs to push are not under ' + site + ' and Baidu will reject them as notSameSite.');
}

// One line of Chinese guidance per outcome, so the raw counts are never the whole story.
function hint(data) {
  if (data.error) {
    const reason = data.error === 401
      ? 'token 无效，请到百度搜索资源平台「普通收录 → 推送（新）」重新复制 token。 / invalid token'
      : (data.message || '请对照百度文档检查 site 与 token。 / check site and token');
    return '推送失败 / push failed: error ' + data.error + ' — ' + reason;
  }
  const notes = [];
  if (data.success > 0) notes.push('推送成功 ' + data.success + ' 条。 / pushed ' + data.success + ' URLs.');
  if (data.remain === 0) notes.push('当日配额已用尽，请明天再推送。 / daily quota exhausted.');
  else if (typeof data.remain === 'number') notes.push('今日剩余配额 ' + data.remain + ' 条。 / ' + data.remain + ' left today.');
  if (data.notSameSite) notes.push('有 ' + data.notSameSite + ' 条链接与 site 不属于同一站点。 / notSameSite.');
  if (data.notValid) notes.push('有 ' + data.notValid + ' 条链接不合法（需站内可抓取且收录规则允许）。 / notValid.');
  return notes.length ? notes.join(' ') : '本次没有链接被接收，通常是重复推送或链接不合法。 / nothing accepted — likely duplicates or invalid URLs.';
}

// ── push ─────────────────────────────────────────────────────────────────────
const endpoint = 'http://data.zz.baidu.com/urls?site=' + site + '&token=' + token;
// Buffer, not a string: the body must reach the socket byte-for-byte, with no re-encoding.
const body = Buffer.from(batch.join('\n'), 'utf8');

console.log('推送 ' + batch.length + ' 条链接到 ' + site + ' … / pushing ' + batch.length + ' URLs …');

let response;
try {
  response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' }, // fetch sets Content-Length from the Buffer
    body,
  });
} catch (cause) {
  fail('请求失败 / request failed: ' + (cause && cause.message ? cause.message : String(cause)));
}

const text = await response.text();
let data;
try {
  data = JSON.parse(text);
} catch {
  fail('百度返回的不是 JSON（HTTP ' + response.status + '）/ Baidu did not return JSON (HTTP ' + response.status + '):\n' + text.slice(0, 500));
}

console.log('HTTP ' + response.status + ' ' + JSON.stringify(data));
console.log(hint(data));
if (data.error) process.exit(1);