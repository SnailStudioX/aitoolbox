// Strip the AI engine's chunks from dist/ before deploying (npm run build:deploy).
//
// WHY: hosts with a per-file size cap reject oversized uploads — Aliyun ESA Pages allows
// 25MB per file, and the AI engine ships ort-wasm-simd-threaded.asyncify-*.wasm (~26MB,
// the onnxruntime-web runtime), so a plain `npm run build` cannot deploy there. The AI
// category is hidden (AI_ENABLED = false in src/features.js): no page or tool route can
// reach loadEngine('ai'), so these chunks are dead weight at runtime and safe to delete.
//
// CAVEAT: the engine registry's `ai: () => import('./engines/ai.js')` entry is
// unconditional, so the main bundle still carries the (unreachable) lazy-loader reference
// to the stripped chunk. When re-enabling AI (AI_ENABLED = true), do NOT deploy with this
// script: the assets must come back, and the 25MB cap must be solved for real — split the
// wasm or host it on OSS and load it from a remote URL.
//
// The default `npm run build` is deliberately untouched; this only ever runs via
// build:deploy, so local/dev builds keep emitting the full asset set.

import { readdir, stat, unlink } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const LIMIT = 25 * 1024 * 1024; // ESA Pages per-file cap; mirrors `find -size +25M`.
const mb = bytes => (bytes / 1048576).toFixed(2) + ' MB';

// AI-only chunk names, checked against what the build actually emits (the ai engine chunk,
// the @huggingface/transformers bundle — only src/ai/* imports it — and the onnxruntime
// wasm binary; onnxruntime*/webgpu* chunks are covered in case a future release emits them).
// Everything else in dist/assets belongs to a visible engine (avif_enc-*, qpdf-*, ...) and
// must stay — do not widen these patterns without checking what they would swallow.
const AI_CHUNK = /^ai-.*\.js$|^transformers.*\.(js|mjs)$|^ort-wasm-.*\.(js|mjs|wasm)$|^onnxruntime|^webgpu/i;
// Post-condition mirror of the deploy check: nothing named like an AI artifact may remain.
const AI_LEFTOVER = /^ai-|transformers|ort-wasm|onnx|webgpu/i;

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

const fail = message => { console.error('strip-ai-assets: ' + message); process.exit(1); };

let removed = 0;
let saved = 0;
try {
  for await (const file of walk(dist)) {
    if (!AI_CHUNK.test(basename(file))) continue;
    const { size } = await stat(file);
    await unlink(file);
    removed += 1;
    saved += size;
    console.log('removed ' + relative(dist, file) + ' (' + mb(size) + ')');
  }
} catch (error) {
  fail('cannot read ' + dist + ' — run the build first? (' + error.message + ')');
}

// Post-conditions: the tree must be free of AI artifacts and of anything over the cap,
// or the deploy would fail halfway — exit non-zero with the offending paths instead.
const leftovers = [];
let largest = { size: -1, path: '' };
for await (const file of walk(dist)) {
  if (AI_LEFTOVER.test(basename(file))) leftovers.push(relative(dist, file));
  const { size } = await stat(file);
  if (size > largest.size) largest = { size, path: relative(dist, file) };
}
if (leftovers.length) fail('AI assets still present after stripping: ' + leftovers.join(', '));
if (largest.size > LIMIT) fail(largest.path + ' is ' + mb(largest.size) + ', over the 25MB cap — split it or host it externally (see header).');

console.log('Stripped ' + removed + ' AI-only asset(s), ' + mb(saved) + ' saved. Largest remaining file: ' + largest.path + ' (' + mb(largest.size) + ') — dist/ fits the 25MB per-file cap.');