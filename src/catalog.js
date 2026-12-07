import reference from '../qa/reference-catalog.json';
import { fieldOf } from './i18n/index.js';
import { HIDDEN_CATEGORIES, isToolHidden } from './features.js';

// Locale-aware accessors: catalog entries carry name_zh/description_zh and the
// current locale (URL prefix /zh/) decides which field the UI shows.
export const toolName = tool => fieldOf(tool, 'name');
export const toolDescription = tool => fieldOf(tool, 'description');

// Feature-flagged category list: entries for hidden categories (see features.js)
// stay in the source so flipping AI_ENABLED back on restores everything, but the
// exported object drops them so nav, dashboard, search and the router never see them.
export const categories = Object.fromEntries(Object.entries({
  ai: ['AI', 'Run AI models locally: summarize, translate, remove backgrounds, transcribe and OCR.', '#8ed6ff'],
  images: ['Images', 'Edit, convert and optimize images.', '#6883ff'],
  pdf: ['PDF', 'Merge, split, organize, sign and convert documents.', '#ff7465'],
  data: ['Data', 'Explore, clean and convert CSV and JSON.', '#b5f244'],
  developer: ['Developer', 'Formatters, encoders and generators for code.', '#beacff'],
  text: ['Text', 'Write, clean, count and transform text.', '#ffd84d'],
  design: ['Design', 'Work with color, typography, SVG and CSS.', '#ff94cc'],
  files: ['Files', 'Inspect, rename, compare and archive files.', '#5ce2a4'],
  utilities: ['Utilities', 'Convert units, calculate values and generate codes.', '#ffac62'],
  business: ['Business', 'Create documents and run business calculations.', '#f6bc83'],
  social: ['Social', 'Format copy and images for social platforms.', '#efaddd'],
  security: ['Security', 'Generate passwords, hash files and encrypt data.', '#71dbce'],
  media: ['Media', 'Work with audio and video directly in your browser.', '#93d6ff'],
}).filter(([id]) => !HIDDEN_CATEGORIES.includes(id)));

export const quickActions = [
  'photo-editor', 'image-compress', 'image-convert', 'pdf-merge', 'pdf-split',
  'pdf-compress', 'csv-studio', 'json-formatter', 'password-generator',
  'unit-converter', 'zip-create', 'word-counter',
];

const bySlug = new Map();
for (const items of Object.values(reference)) {
  for (const item of items) if (!isToolHidden(item)) bySlug.set(item.slug, item);
}

export const toolsBySlug = Object.fromEntries(bySlug);
export const allTools = [...bySlug.values()];
// Same filtering as the category list above: hidden categories are dropped and
// any hidden tools inside kept categories are removed from their item lists.
export const byCategory = Object.fromEntries(Object.entries(reference)
  .filter(([id]) => !HIDDEN_CATEGORIES.includes(id))
  .map(([id, items]) => [id, items.filter(item => !isToolHidden(item))]));
export const toolUrl = slug => `/tools/${slug}/`;

export function suggestions(file) {
  const name = file.name.toLowerCase();
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|svg|bmp|ico)$/.test(name)) {
    return ['photo-editor', 'image-compress', 'image-convert', 'image-resize'];
  }
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    return ['pdf-viewer', 'pdf-editor', 'pdf-merge', 'pdf-split', 'pdf-compress'];
  }
  if (/\.jsonl?$/.test(name) || file.type === 'application/json') {
    return ['json-formatter', 'json-validator', 'json-to-csv'];
  }
  if (/\.(csv|tsv)$/.test(name)) return ['csv-studio', 'csv-cleaner', 'csv-to-json'];
  if (file.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a)$/.test(name)) {
    return ['audio-trimmer', 'audio-converter', 'audio-waveform', 'file-inspector'];
  }
  if (file.type.startsWith('video/') || /\.(mp4|webm|mov)$/.test(name)) {
    return ['video-trimmer', 'video-to-gif', 'video-frame-extractor', 'file-inspector'];
  }
  if (name.endsWith('.zip')) return ['zip-browser', 'zip-tool', 'file-inspector'];
  if (/\.(txt|md|log)$/.test(name)) return ['word-counter', 'markdown-editor', 'text-cleaner'];
  return ['file-inspector', 'file-hash', 'zip-create', 'base64'];
}
