import zh from './zh.js';

// Locale is decided by the URL prefix (/zh/ → 'zh', anything else → 'en').
// English is the fallback everywhere: t() returns the source string whenever the
// locale is 'en' or the dictionary has no entry.
let current = 'en';

export function detectLocale(pathname = '/') {
  return /^\/zh(\/|$)/.test(pathname) ? 'zh' : 'en';
}
export function setLocale(locale) {
  current = locale === 'zh' ? 'zh' : 'en';
  if (typeof document !== 'undefined') document.documentElement.lang = current === 'zh' ? 'zh-CN' : 'en';
}
export const getLocale = () => current;
export const localePrefix = () => current === 'zh' ? '/zh' : '';

export function t(str, locale = current) {
  if (!str || typeof str !== 'string' || locale !== 'zh') return str;
  return zh[str] ?? str;
}
// tf() fills {placeholder} slots, so composed strings ('{count} files', 'Page {page} of {total}')
// stay one dictionary entry. In English it just substitutes — output matches the old template literal.
export function tf(key, vars = {}, locale = current) {
  const template = t(key, locale);
  return template.replace(/\{(\w+)\}/g, (match, name) => name in vars ? String(vars[name]) : match);
}

// Engine errors are thrown with English text; the ones with dynamic parts use these
// anchored patterns. Captured English field labels are looked up in the dictionary too.
const escapeRe = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Plain strings in the parts lists are literals (escaped); cap() marks a raw capture group.
const cap = source => ({ source });
const errorTemplates = [
  ['{label} must be between {min} and {max}.', [cap('(.+)'), ' must be between ', cap('([^\\s.]+)'), ' and ', cap('([^\\s.]+)'), '.'], 0],
  ['Check shadow layer {n}.', ['Check shadow layer ', cap('(\\d+)'), '.'], -1],
  ['Choose a {name} file first.', ['Choose a ', cap('(.+)'), ' file first', '.'], 0],
  ['Enter a valid {label}.', ['Enter a valid ', cap('(.+)'), '.'], 0],
  ['Enter {label}.', ['Enter ', cap('(.+)'), '.'], 0],
  ['Invalid page range "{token}". Use numbers or ranges such as 2, 4-6.',
    ['Invalid page range "', cap('(.*)'), '". Use numbers or ranges such as 2, 4-6', '.'], -1],
  ['Page range "{token}" falls outside 1–{max}.', ['Page range "', cap('([^"]*)'), '" falls outside 1–', cap('(\\d+)'), '.'], -1],
  ['The image is outside page {n}.', ['The image is outside page ', cap('(\\d+)'), '.'], -1],
  ['The margins leave no visible area on page {n}.', ['The margins leave no visible area on page ', cap('(\\d+)'), '.'], -1],
  ['This browser could not encode {type} at the selected size.', ['This browser could not encode ', cap('(.+)'), ' at the selected size', '.'], -1],
  ['This form field has an unsupported type: {type}.', ['This form field has an unsupported type: ', cap('(.+)'), '.'], -1],
].map(([key, parts, labelIndex]) => ({
  key,
  labelIndex,
  rx: new RegExp('^' + parts.map(part => part.source ?? escapeRe(part)).join('') + '$'),
}));

// te() translates an error message: exact dictionary hit first, then dynamic templates.
export function te(message) {
  if (current !== 'zh' || typeof message !== 'string' || !message) return message;
  if (zh[message]) return zh[message];
  for (const { rx, key, labelIndex } of errorTemplates) {
    const match = rx.exec(message);
    if (!match) continue;
    const vars = {};
    const names = [...key.matchAll(/\{(\w+)\}/g)].map(m => m[1]);
    names.forEach((name, index) => {
      const captured = match[index + 1];
      vars[name] = index === labelIndex ? t(captured) : captured;
    });
    return tf(key, vars);
  }
  return message;
}

// Catalog entries carry name_zh/description_zh; pick the field for the current locale.
export const fieldOf = (item, name) => current === 'zh' ? (item?.[name + '_zh'] || item?.[name]) : item?.[name];

// Composed category titles ('Utilities tools' → 实用工具, not 实用工具工具): full-phrase
// dictionary entries win in zh; English keeps the plain concatenation.
export const categoryTools = name => current === 'zh' ? (zh[name + ' tools'] ?? zh[name] + '工具') : name + ' tools';

if (typeof location !== 'undefined') setLocale(detectLocale(location.pathname));
