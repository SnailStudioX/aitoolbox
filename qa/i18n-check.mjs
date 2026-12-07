// i18n coverage checker — asserts zh dictionary completeness. Run: node qa/i18n-check.mjs
import { readFileSync } from 'node:fs';
import zh from '../src/i18n/zh.js';
import { textTools } from '../src/engines/text.js';
import { developer } from '../src/engines/developer.js';

let failures = 0;
const unescapeKey = k => k.replace(/\\'/g, "'").replace(/\\n/g, '\n');
const fail = (...args) => { failures++; console.log('FAIL:', ...args); };

// 1. No duplicate keys in the zh dictionary source.
const zhSrc = readFileSync(new URL('../src/i18n/zh.js', import.meta.url), 'utf8');
const seen = new Map();
for (const line of zhSrc.split('\n')) {
  const m = line.match(/^  '((?:[^'\\]|\\.)*)':/);
  if (!m) continue;
  if (seen.has(m[1])) fail('duplicate dictionary key:', m[1]);
  seen.set(m[1], true);
}
console.log('dictionary entries:', seen.size);

// 2. Catalog: every entry carries name_zh + description_zh with CJK text.
const catalog = JSON.parse(readFileSync(new URL('../qa/reference-catalog.json', import.meta.url), 'utf8'));
let entries = 0, zhOk = 0;
const cjk = /[一-鿿]/;
// Slugs are unique inside a category; the same tool may intentionally appear in two
// categories (build-routes deduplicates pages through a slug Map).
const seenSlugs = new Set();
const uniqueSlugs = new Set();
for (const [category, items] of Object.entries(catalog)) {
  for (const item of items) {
    entries++;
    const key = category + '/' + item.slug;
    if (seenSlugs.has(key)) fail('duplicate slug in category ' + category + ':', item.slug);
    seenSlugs.add(key);
    uniqueSlugs.add(item.slug);
    const nameOk = cjk.test(item.name_zh || '') || /^[A-Z0-9 /⇄±×→-]+$/.test(item.name_zh || '');
    if (item.name_zh && item.description_zh && nameOk && cjk.test(item.description_zh)) zhOk++;
    else fail('catalog entry missing zh fields:', item.slug);
  }
}
console.log('catalog entries with name_zh/description_zh:', zhOk + '/' + entries);
console.log('unique slugs:', uniqueSlugs.size + '/' + entries);
if (zhOk !== entries) fail('catalog zh coverage incomplete');
const aiSlugs = (catalog.ai ?? []).map(item => item.slug).sort();
const aiExpected = ['ai-background-removal', 'ai-image-ocr', 'ai-speech-to-text', 'ai-text-summarizer', 'ai-translation'];
if (JSON.stringify(aiSlugs) !== JSON.stringify(aiExpected)) fail('ai category slugs:', aiSlugs.join(','));

// 3. Engine field labels + error literals must all be in the dictionary (engines call the factories).
// Order matters below: section 6 uses engineFiles[0] for the calculators source.
const engineFiles = ['calculators', 'ai', 'common', 'data', 'design', 'developer', 'files-security', 'pdf', 'text', 'visual']
  .map(f => readFileSync(new URL('../src/engines/' + f + '.js', import.meta.url), 'utf8'));
const labels = new Set();
for (const src of engineFiles) {
  for (const name of ['text', 'area', 'number', 'pick', 'flag', 'files']) {
    let idx = 0;
    while ((idx = src.indexOf(name + '(', idx)) >= 0) {
      const before = src[idx - 1];
      if (before && /[A-Za-z0-9_.$]/.test(before)) { idx++; continue; }
      let depth = 1, j = idx + name.length + 1;
      while (j < src.length && depth > 0) { const c = src[j]; if (c === '(') depth++; else if (c === ')') depth--; j++; }
      let d = 0, q = null, parts = [''];
      for (const c of src.slice(idx + name.length + 1, j - 1)) {
        if (q) { if (c === q) q = null; parts[parts.length - 1] += c; continue; }
        if (c === "'" || c === '"' || c === '`') { q = c; parts[parts.length - 1] += c; continue; }
        if (c === '(' || c === '[' || c === '{') d++;
        if (c === ')' || c === ']' || c === '}') d--;
        if (c === ',' && d === 0) { parts.push(''); continue; }
        parts[parts.length - 1] += c;
      }
      if (parts.length >= 2) {
        const a = parts[1].trim();
        if (/^['"][^'"]*['"]$/.test(a)) labels.add(a.slice(1, -1));
      }
      idx = j;
    }
  }
  for (const m of src.matchAll(/label:\s*'([^']+)'/g)) labels.add(m[1]);
}
labels.add('Valid through'); labels.add('Due date');
let labelHits = 0;
for (const label of labels) { if (label in zh) labelHits++; else fail('engine label missing from dictionary:', label); }
console.log('engine labels covered:', labelHits + '/' + labels.size);

const errors = new Set();
for (const src of engineFiles) {
  for (const m of src.matchAll(/new Error\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*\)/g)) errors.add(m[2]);
}
let errorHits = 0;
for (const err of errors) { if (err in zh) errorHits++; else fail('engine error missing from dictionary:', err); }
console.log('engine error literals covered:', errorHits + '/' + errors.size);

// 4. Every t()/tf()/seg() key used in UI + build scripts must be in the dictionary.
const uiFiles = ['src/main.jsx', 'src/webmcp.js', 'src/agent-prompt.js', 'src/csv-studio.jsx', 'src/json-studio.jsx', 'src/pdf-workspace.jsx', 'src/keyboard-tester.jsx', 'scripts/build-routes.js'];
const keys = new Set();
for (const f of uiFiles) {
  const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const m of src.matchAll(/\b(?:t|tf|seg)\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(unescapeKey(m[1]));
  for (const m of src.matchAll(/[?:]\s*'((?:[^'\\]|\\.)*)'\s*,\s*\{/g)) keys.add(unescapeKey(m[1]));
}
keys.delete('clipboard.txt');
// chrome strings routed through t(name) from maps:
for (const k of ['Home', 'Recent', 'Favorites', 'Privacy', 'Settings', 'Open source', 'About this project', 'Dashboard', 'Recent files']) keys.add(k);
// category labels + descriptions (catalog.js):
for (const m of readFileSync(new URL('../src/catalog.js', import.meta.url), 'utf8').matchAll(/(\w+): \['([^']+)', '([^']+)'/g)) { keys.add(m[2]); keys.add(m[3]); }
let uiHits = 0;
for (const key of keys) { if (key in zh) uiHits++; else fail('UI key missing from dictionary:', key); }
console.log('UI/build keys covered:', uiHits + '/' + keys.size);

// 5. Error templates declared in i18n/index.js must exist in the dictionary.
const i18nSrc = readFileSync(new URL('../src/i18n/index.js', import.meta.url), 'utf8');
let templates = 0, templateHits = 0;
for (const m of i18nSrc.matchAll(/^\s{2}\['([^']+)',/gm)) {
  templates++;
  if (m[1] in zh) templateHits++; else fail('error template missing from dictionary:', m[1]);
}
console.log('error templates covered:', templateHits + '/' + templates);

// 6. zh display sweep: unit/timezone pick options and localized sample defaults must have zh values.
// Select values stay English in the engines; the dictionary only carries display aliases.
const calcSrc = engineFiles[0];
const unitsStart = calcSrc.indexOf('const units = {');
const units = new Function('return ' + calcSrc.slice(unitsStart + 6, calcSrc.indexOf('\n}', unitsStart) + 2))();
const unitOptions = Object.values(units).flatMap(Object.keys);
let unitHits = 0;
for (const u of unitOptions) { if (u in zh) unitHits++; else fail('unit option missing zh alias:', u); }
console.log('unit option display aliases:', unitHits + '/' + unitOptions.length);

const cjkValue = v => cjk.test(v || '');
const international = new Set(['UTC', 'ISO 8601']); // international names stay untranslated
const zones = calcSrc.match(/const zones = \[([^\]]*)\]/)[1].split(',').map(s => s.trim().slice(1, -1));
let zoneHits = 0;
for (const z of zones) { if (z === 'UTC' || (z in zh && cjkValue(zh[z]))) zoneHits++; else fail('time zone missing zh alias:', z); }
console.log('time zone zh aliases (calculators zones):', zoneHits + '/' + zones.length);

const tsFields = developer['timestamp-converter'].fields;
const tsOptions = [...tsFields.find(f => f.name === 'zone').options, ...tsFields.find(f => f.name === 'mode').options];
let tsHits = 0;
for (const o of tsOptions) { if (international.has(o) || (o in zh && cjkValue(zh[o]))) tsHits++; else fail('timestamp-converter option missing zh alias:', o); }
console.log('timestamp-converter options (UTC/ISO 8601 stay international):', tsHits + '/' + tsOptions.length);

const samples = [
  ['word-counter input', textTools['word-counter'].fields[0].default],
  ['markdown-editor input', textTools['markdown-editor'].fields[0].default],
  ['regex-tester test text', developer['regex-tester'].fields.find(f => f.name === 'input').default],
  ['find-replace find default', textTools['find-replace'].fields.find(f => f.name === 'search').default],
];
let sampleHits = 0;
for (const [what, sample] of samples) {
  if (!(sample in zh)) fail('sample text missing zh entry:', what);
  else if (!cjkValue(zh[sample])) fail('sample zh value has no CJK text:', what);
  else sampleHits++;
}
console.log('localized sample defaults:', sampleHits + '/' + samples.length);

const total = seen.size + entries * 0; // dictionary + catalog reported separately
console.log('TOTAL translated strings:', seen.size + ' dictionary + ' + zhOk + ' catalog fields (' + (zhOk * 2) + ' fields) =', seen.size + zhOk * 2);
console.log(failures ? 'FAILURES: ' + failures : 'ALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
