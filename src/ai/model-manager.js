// Shared transformers.js runtime for the AI tools. Singleton pipeline cache keyed by
// task+model+dtype, mirror endpoint setting (Settings → AI model source), WebGPU
// detection, aggregated download progress, and cancellation while files download.
import { APP_SLUG } from '../brand.js';

export const AI_SOURCES = {
  // Self-hosted: model files live under /models/ on this site (see scripts/fetch-models.sh).
  self: { host: '/models/', template: '{model}/' },
  'hf-mirror': { host: 'https://hf-mirror.com/', template: '{model}/resolve/{revision}/' },
  huggingface: { host: 'https://huggingface.co/', template: '{model}/resolve/{revision}/' },
  // ModelScope mirrors part of the Hugging Face catalog under /models/<id>/resolve/master/.
  modelscope: { host: 'https://modelscope.cn/', template: 'models/{model}/resolve/{revision}/' },
};
const STORAGE_KEY = APP_SLUG + '-ai-source';

export function sourceSetting() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return AI_SOURCES[value] ? value : 'self';
  } catch {
    return 'self';
  }
}

let configuredSource = null;
function configureEnv(tfs, source) {
  if (configuredSource === source) return;
  tfs.env.allowLocalModels = false;
  tfs.env.useBrowserCache = true;
  tfs.env.remoteHost = AI_SOURCES[source].host;
  tfs.env.remotePathTemplate = AI_SOURCES[source].template;
  configuredSource = source;
}

// Resolved once per page load: true when a WebGPU adapter is usable, false for the
// wasm/CPU fallback (the UI warns about the expected slowdown).
let gpuCheck = null;
export function webgpuAvailable() {
  if (!gpuCheck) {
    gpuCheck = navigator.gpu?.requestAdapter
      ? navigator.gpu.requestAdapter().then(adapter => Boolean(adapter)).catch(() => false)
      : Promise.resolve(false);
  }
  return gpuCheck;
}

// Per-model observable state: idle | loading | ready | error, plus download progress
// ({file, loaded, total}) and the cached pipeline once ready.
export const modelKey = def => [def.task, def.modelId, def.dtype].join('|');
const states = new Map();
const inflight = new Map();
const controllers = new Map();
const listeners = new Set();

export const modelState = def => states.get(modelKey(def));
export function subscribeModels(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function setStage(def, patch) {
  states.set(modelKey(def), { ...states.get(modelKey(def)), ...patch });
  listeners.forEach(listener => listener());
}

export function cancelModel(def) {
  controllers.get(modelKey(def))?.abort();
}

// Load (or reuse) the pipeline for a tool's model descriptor
// { task, modelId, dtype, approxMB }. Pass { signal } to abort a download in flight.
export async function loadModel(def, { signal } = {}) {
  const key = modelKey(def);
  const ready = states.get(key);
  if (ready?.status === 'ready') return ready.pipeline;
  if (inflight.has(key)) return inflight.get(key);

  const controller = new AbortController();
  const stop = () => controller.abort();
  signal?.addEventListener('abort', stop, { once: true });
  controllers.set(key, controller);

  const run = (async () => {
    const tfs = await import('@huggingface/transformers');
    const source = sourceSetting();
    configureEnv(tfs, source);
    const files = new Map();
    const throwIfStopped = () => {
      if (signal?.aborted || controller.signal.aborted) throw new Error('Model download was cancelled.');
    };
    setStage(def, { status: 'loading', file: '', loaded: 0, total: 0, message: '' });
    const progress_callback = data => {
      if (data.status === 'progress' && data.file) files.set(data.file, { loaded: data.loaded ?? 0, total: data.total ?? 0 });
      throwIfStopped();
      let loaded = 0;
      let total = 0;
      for (const file of files.values()) { loaded += file.loaded; total += file.total; }
      setStage(def, { status: 'loading', file: data.file ?? '', loaded, total });
    };
    try {
      const pipeline = await tfs.pipeline(def.task, def.modelId, {
        dtype: def.dtype,
        device: await webgpuAvailable() ? 'webgpu' : 'wasm',
        revision: source === 'modelscope' ? 'master' : 'main',
        progress_callback,
      });
      throwIfStopped();
      setStage(def, { status: 'ready', file: '', loaded: 0, total: 0, message: '', pipeline });
      return pipeline;
    } catch (error) {
      const message = signal?.aborted || controller.signal.aborted ? 'Model download was cancelled.' : error?.message ?? String(error);
      setStage(def, { status: 'error', file: '', loaded: 0, total: 0, message });
      throw error;
    } finally {
      signal?.removeEventListener('abort', stop);
      controllers.delete(key);
      inflight.delete(key);
    }
  })();

  inflight.set(key, run);
  return run;
}
