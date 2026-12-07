import { PDFDocument, StandardFonts } from 'pdf-lib';
import { strToU8, unzipSync, zipSync } from 'fflate';
import fontUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import { APP_NAME } from '../src/brand.js';
import { allTools } from '../src/catalog.js';
import { loadEngine } from '../src/engine-registry.js';
import { pdf } from '../src/engines/pdf.js';
import { data } from '../src/engines/data.js';
import { visual } from '../src/engines/visual.js';
import { filesSecurity } from '../src/engines/files-security.js';

export const captureTools = new Set(['screen-recorder', 'webcam-recorder', 'webcam-photo', 'voice-recorder']);
const mime = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', csv: 'text/csv', json: 'application/json', wav: 'audio/wav', mp4: 'video/mp4' };
const fixture = async name => {
  const response = await fetch(new URL('./fixtures/' + name, import.meta.url));
  if (!response.ok) throw new Error('Missing fixture ' + name);
  return new File([await response.blob()], name, { type: mime[name.split('.').at(-1)] });
};
const defaults = engine => Object.fromEntries(engine.fields.map(field => [
  field.name, field.type === 'file' ? [] : field.default ?? (field.type === 'checkbox' ? false : ''),
]));
const run = (engine, values) => engine.run({ ...defaults(engine), ...values });
const assert = (assertion, detail) => { if (!assertion) throw new Error(detail); };
const asFile = ({ blob, name }) => new File([blob], name, { type: blob.type });

async function archive(name, entries) {
  return new File([zipSync(Object.fromEntries(Object.entries(entries).map(([path, text]) => [path, strToU8(text)])))], name);
}
async function pdfFixtures(png) {
  const extra = await PDFDocument.create();
  const page = extra.addPage();
  const font = await extra.embedFont(StandardFonts.Helvetica);
  const field = extra.getForm().createTextField('testField');
  field.setText('Fixture value');
  field.addToPage(page, { x: 50, y: 50, width: 150, height: 18, font });
  page.drawImage(await extra.embedPng(await png.arrayBuffer()), { x: 75, y: 160, width: 300, height: 200 });
  await extra.attach(strToU8('ok'), 'sample.txt');
  return {
    attached: new File([await extra.save()], 'form.pdf', { type: 'application/pdf' }),
    docx: await archive('workshop.docx', {
      '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/document.xml': '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Word fixture text.</w:t></w:r></w:p></w:body></w:document>',
    }),
    pptx: await archive('workshop.pptx', {
      'ppt/presentation.xml': '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldSz cx="12192000" cy="6858000"/></p:presentation>',
      'ppt/slides/slide1.xml': '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>PowerPoint fixture text.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
    }),
  };
}

export async function makeBrowserFixtures() {
  const [png, jpg, workshop, appendix, json, csv, wav, mp4] = await Promise.all([
    'rgba-grid.png', 'color-chart.jpg', 'workshop.pdf', 'appendix.pdf', 'project.json', 'inventory.csv', 'tone.wav', 'test-pattern.mp4',
  ].map(fixture));
  const images = [png, jpg], documents = [workshop, appendix];
  const [font, generated, gif, zip] = await Promise.all([
    fetch(fontUrl).then(async response => new File([await response.blob()], 'inter.woff2')),
    pdfFixtures(png),
    run(visual['gif-maker'], { files: images, side: 160 }).then(([output]) => asFile(output)),
    run(filesSecurity['zip-create'], { files: [png, workshop, json, csv] }).then(([output]) => asFile(output)),
  ]);
  const password = 'browser-smoke-fixture';
  const [encryptedText, encryptedFile, jwt, protectedPdf] = await Promise.all([
    run(filesSecurity['encrypt-text'], { password }),
    run(filesSecurity['encrypt-file'], { files: [png], password }).then(([output]) => asFile(output)),
    run(filesSecurity['jwt-generator'], { password }),
    run(pdf['pdf-protect'], { files: [workshop], newPassword: password }).then(([output]) => asFile(output)),
  ]);
  const { attached, docx, pptx } = generated;
  const overrides = {
    'base64': { files: [json] },
    'batch-rename': { files: [png, jpg] },
    'csv-chart': { files: [csv], label: 'item', value: 'quantity' },
    'csv-studio': { files: [csv] },
    'decrypt-file': { files: [encryptedFile], password },
    'decrypt-text': { input: encryptedText, password },
    'docx-to-pdf': { files: [docx] },
    'duplicate-files': { files: [png, new File([png], 'duplicate.png', { type: png.type }), jpg] },
    'encrypt-file': { files: [png], password },
    'encrypt-text': { password },
    'file-compare': { first: [png], second: [jpg] },
    'font-inspector': { files: [font] },
    'gif-frames': { files: [gif] },
    'html-to-pdf': { text: '<h1>Heading</h1><p>HTML content</p>' },
    'http-client': { url: new URL('./fixtures/project.json', import.meta.url).href, send: true },
    'images-to-pdf': { files: images },
    'jwt-decoder': { input: jwt, secret: password },
    'jwt-generator': { password },
    'jwt-inspect': { input: jwt, secret: password },
    'markdown-to-pdf': { text: '# Heading\n\n- Markdown content' },
    'pdf-annotate': { message: 'A workshop note' },
    'pdf-attachments': { files: [attached] },
    'pdf-change-password': { files: [protectedPdf], password, newPassword: 'new-smoke-password' },
    'pdf-compare': { other: [appendix], mode: 'Difference', pages: '1' },
    'pdf-crop': { left: 10, right: 10 },
    'pdf-delete-blank': { pages: '2' },
    'pdf-delete-pages': { pages: '2' },
    'pdf-duplicate': { pages: '2' },
    'pdf-editor': { message: 'Annotation' },
    'pdf-extract': { pages: '3,1' },
    'pdf-flatten': { files: [attached] },
    'pdf-images': { files: [attached] },
    'pdf-interleave': { other: [appendix] },
    'pdf-margins': { left: 10, right: 10 },
    'pdf-merge': { files: documents },
    'pdf-protect': { newPassword: password },
    'pdf-redact': { search: 'WORKSHOP' },
    'pdf-reorder': { pages: '3,1-2' },
    'pdf-sign': { signature: 'Community Tester' },
    'pdf-studio': { message: 'Annotation' },
    'pdf-unlock': { files: [protectedPdf], password },
    'pdf-watermark': { message: 'Workshop' },
    'pptx-to-pdf': { files: [pptx] },
    'text-to-pdf': { text: 'Plain unicode 漢字 demo' },
    'webcam-photo': { delay: 0 },
    'zip-browser': { files: [zip], entry: json.name },
    'zip-tool': { files: [zip], entry: json.name },
  };
  return { png, jpg, workshop, appendix, json, csv, wav, mp4, images, documents, overrides };
}

function fileValues(field, fixtures) {
  const formats = field.accept || '';
  if (field.required === false) return [];
  let sources;
  if (formats.includes('.pdf') || formats.includes('application/pdf')) sources = fixtures.documents;
  else if (formats.includes('video/') && !formats.includes('audio/')) sources = [fixtures.mp4];
  else if (formats.includes('audio/')) sources = [fixtures.wav, fixtures.wav];
  else if (formats.includes('text/csv')) sources = [fixtures.csv];
  else if (formats.includes('image/svg+xml') && !formats.includes('image/*')) return [];
  else if (/optional/i.test(field.label || '') || field.name !== 'files') return [];
  else sources = fixtures.images;
  return field.multiple ? sources : sources.slice(0, 1);
}

export function browserInputs(slug, engine, fixtures) {
  const localFiles = Object.fromEntries(engine.fields.filter(field => field.type === 'file').map(field => [field.name, fileValues(field, fixtures)]));
  const capture = captureTools.has(slug) && slug !== 'webcam-photo' ? { duration: .6, audio: false, wav: slug === 'voice-recorder' } : {};
  return { ...defaults(engine), ...localFiles, ...fixtures.overrides[slug], ...capture };
}

export async function withSyntheticCapture(run) {
  const devices = navigator.mediaDevices;
  const originalUser = devices.getUserMedia, originalDisplay = devices.getDisplayMedia;
  const acquired = [];
  let audio, draw;
  function videoTrack() {
    const canvas = document.createElement('canvas');
    canvas.width = 160; canvas.height = 100;
    const context = canvas.getContext('2d');
    let hue = 0;
    const frame = () => {
      context.fillStyle = `hsl(${hue++ * 35 % 360} 80% 56%)`;
      context.fillRect(0, 0, canvas.width, canvas.height);
    };
    frame();
    draw = setInterval(frame, 70);
    return canvas.captureStream(15).getVideoTracks()[0];
  }
  async function audioTrack() {
    audio = new AudioContext();
    const tone = audio.createOscillator(), destination = audio.createMediaStreamDestination();
    tone.frequency.value = 440; tone.connect(destination); tone.start();
    await audio.resume();
    return destination.stream.getAudioTracks()[0];
  }
  async function source({ video, audio } = {}) {
    const tracks = [];
    if (video) tracks.push(videoTrack());
    if (audio) tracks.push(await audioTrack());
    acquired.push(...tracks);
    return new MediaStream(tracks);
  }
  try {
    devices.getUserMedia = source;
    devices.getDisplayMedia = source;
    return await run();
  } finally {
    devices.getUserMedia = originalUser;
    if (originalDisplay) devices.getDisplayMedia = originalDisplay;
    else delete devices.getDisplayMedia;
    acquired.forEach(track => track.stop());
    clearInterval(draw);
    await audio?.close();
  }
}

export async function verifyBrowserResult(slug, result, fixtures) {
  if (typeof result === 'string') {
    if (slug === 'decrypt-text') assert(result === 'Local text', 'Plaintext did not round-trip');
    if (['jwt-decoder','jwt-inspect'].includes(slug)) assert(result.includes('Valid HMAC'), 'HMAC signature mismatch');
    if (slug === 'http-client') assert(result.startsWith('HTTP 200') && result.includes(APP_NAME), 'HTTP request did not return the same-origin fixture');
    if (slug === 'html-decode') assert(result === '<span>' + APP_NAME + ' & friends</span>', 'Decoded text mismatch');
    return;
  }
  assert(Array.isArray(result) && result.length > 0, 'No result');
  for (const item of result) {
    assert(item.blob?.size || typeof item.html === 'string' || typeof item.text === 'string', 'Empty result ' + (item.name || ''));
    if (item.blob?.type === 'application/pdf' && !['pdf-protect','pdf-change-password','pdf-restrict'].includes(slug)) {
      const parsed = await PDFDocument.load(await item.blob.arrayBuffer());
      assert(parsed.getPageCount() >= 1, 'PDF has no pages');
      if (slug === 'pdf-merge') assert(parsed.getPageCount() === 4, 'Merged page count mismatch');
      if (slug === 'pdf-unlock') assert(parsed.getPageCount() === 3, 'Unlocked page count mismatch');
    }
    if (slug === 'pdf-split') assert(Object.keys(unzipSync(new Uint8Array(await item.blob.arrayBuffer()))).length === 3, 'Wrong count in split archive');
    if (slug === 'pdf-attachments' && item.name === 'sample.txt') assert(await item.blob.text() === 'ok', 'Attached file bytes changed');
    if (slug === 'decrypt-file') {
      const observed = new Uint8Array(await item.blob.arrayBuffer());
      const original = new Uint8Array(await fixtures.png.arrayBuffer());
      assert(observed.length === original.length && observed.every((byte, i) => byte === original[i]), 'Decrypted file differs');
    }
    if (['zip-browser','zip-tool'].includes(slug)) assert(await item.blob.text() === await fixtures.json.text(), 'Extracted file differs');
  }
}

export async function runBrowserSmoke({ categories } = {}) {
  const fixtures = await makeBrowserFixtures();
  const results = [];
  const selected = categories ? allTools.filter(tool => categories.includes(tool.category)) : allTools;
  for (const tool of selected) {
    const { slug } = tool;
    try {
      const engine = await loadEngine(tool);
      assert(engine, 'Tool route could not load an implementation');
      const runner = engine.run ? engine : pdf[slug] || data[slug];
      if (!runner) {
        assert(typeof engine.Component === 'function', 'Missing interactive workspace');
        results.push({ slug, status: 'interactive' });
        continue;
      }
      if (runner.model) {
        // AI tools need a real (large) model download before inference — out of scope here.
        results.push({ slug, status: 'needs-model' });
        continue;
      }
      const values = browserInputs(slug, runner, fixtures);
      const execute = () => runner.run(values);
      const result = await (captureTools.has(slug) ? withSyntheticCapture(execute) : execute());
      await verifyBrowserResult(slug, result, fixtures);
      results.push({ slug, status: 'pass' });
    } catch (error) {
      results.push({ slug, status: 'fail', error: error.message });
    }
  }
  return results;
}
