// AI tools: every model runs in-browser through transformers.js (see src/ai/model-manager.js
// for the shared pipeline cache, mirror endpoint, WebGPU detection and download progress).
// Field labels use the tag factories so they flow into the zh dictionary automatically.
import { area, pick, flag, files, output } from './common.js';
import { loadModel } from '../ai/model-manager.js';

const cancelled = () => new Error('Model download was cancelled.');
const stopIfAborted = signal => { if (signal?.aborted) throw cancelled(); };

// Downloaded weights per tool are the int8 ("q8") ONNX variants: the only quantized
// files small enough for browser download on every model checked (sizes in approxMB
// match the files actually fetched).
const QWEN = { task: 'text-generation', modelId: 'onnx-community/Qwen2.5-0.5B-Instruct', dtype: 'q8', approxMB: 500 };
const OPUS = {
  'en-zh': { task: 'text2text-generation', modelId: 'Xenova/opus-mt-en-zh', dtype: 'q8', approxMB: 115 },
  'zh-en': { task: 'text2text-generation', modelId: 'Xenova/opus-mt-zh-en', dtype: 'q8', approxMB: 115 },
};
const ISNET = { task: 'background-removal', modelId: 'onnx-community/ISNet-ONNX', dtype: 'q8', approxMB: 45 };
const WHISPER = { task: 'automatic-speech-recognition', modelId: 'Xenova/whisper-base', dtype: 'q8', approxMB: 80 };
const TROCR = { task: 'image-to-text', modelId: 'Xenova/trocr-base-printed', dtype: 'q8', approxMB: 325 };

const firstFile = list => Array.isArray(list) ? list[0] : list;
const withObjectUrl = async (file, use) => {
  const url = URL.createObjectURL(file);
  try {
    return await use(url);
  } finally {
    URL.revokeObjectURL(url);
  }
};

// Marian models cap context around 512 tokens; cut at sentence-ish boundaries.
const chunks = (text, size = 450) => {
  const parts = [];
  let rest = text;
  while (rest.length > size) {
    const window = rest.slice(0, size);
    const cut = Math.max(window.lastIndexOf('.'), window.lastIndexOf('!'), window.lastIndexOf('?'), window.lastIndexOf('\n'), window.lastIndexOf(' '));
    const split = cut > size * 0.4 ? cut + 1 : size;
    parts.push(rest.slice(0, split));
    rest = rest.slice(split);
  }
  if (rest.trim()) parts.push(rest);
  return parts;
};

async function decodeAudio(file) {
  const AudioCtor = window.AudioContext ?? window.webkitAudioContext;
  const context = new AudioCtor();
  try {
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    const mixed = new Float32Array(buffer.length);
    for (let channel = 0; channel < buffer.numberOfChannels; ++channel) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < mixed.length; ++i) mixed[i] += data[i];
    }
    if (buffer.numberOfChannels > 1) for (let i = 0; i < mixed.length; ++i) mixed[i] /= buffer.numberOfChannels;
    return { audio: mixed, sampling_rate: buffer.sampleRate };
  } finally {
    void context.close();
  }
}

const srtTime = seconds => {
  const value = Math.max(0, Math.round(seconds * 1000));
  const pad = (n, width) => String(n).padStart(width, '0');
  return `${pad(Math.floor(value / 3600000), 2)}:${pad(Math.floor(value / 60000) % 60, 2)}:${pad(Math.floor(value / 1000) % 60, 2)},${pad(value % 1000, 3)}`;
};
const toSrt = chunks => chunks.map((chunk, index) =>
  `${index + 1}\n${srtTime(chunk.timestamp?.[0] ?? 0)} --> ${srtTime(chunk.timestamp?.[1] ?? (chunk.timestamp?.[0] ?? 0) + 2)}\n${chunk.text.trim()}\n`
).join('\n');

export const ai = {
  'ai-text-summarizer': {
    model: QWEN,
    fields: [area('input', 'Text to summarize', 'Paste an article, report, or set of meeting notes here, then run the tool.')],
    run: async (values, ctx) => {
      const text = (values.input ?? '').trim();
      if (!text) throw new Error('Enter some text to summarize.');
      stopIfAborted(ctx?.signal);
      const summarizer = await loadModel(QWEN, ctx);
      stopIfAborted(ctx?.signal);
      const bounded = text.length > 5000 ? text.slice(0, 5000) : text;
      const result = await summarizer([
        { role: 'system', content: 'You are a concise summarizer. Reply with short bullet points in the same language as the input text.' },
        { role: 'user', content: 'Summarize this text as short bullet points:\n\n' + bounded },
      ], { max_new_tokens: 256, do_sample: false });
      stopIfAborted(ctx?.signal);
      const turns = Array.isArray(result) ? result[0]?.generated_text : result?.generated_text;
      const answer = Array.isArray(turns) ? turns.at(-1)?.content ?? '' : String(turns ?? '');
      return answer.trim();
    },
  },

  'ai-translation': {
    // The model depends on the chosen direction, so the panel resolves it from values.
    model: values => OPUS[values?.direction] ?? OPUS['en-zh'],
    fields: [
      area('input', 'Text to translate', 'Paste a sentence or paragraph and pick the translation direction.'),
      pick('direction', 'Translation direction', [
        { value: 'en-zh', label: 'English → Chinese' },
        { value: 'zh-en', label: 'Chinese → English' },
      ], 'en-zh'),
    ],
    run: async (values, ctx) => {
      const text = (values.input ?? '').trim();
      if (!text) throw new Error('Enter some text to translate.');
      stopIfAborted(ctx?.signal);
      const translator = await loadModel(OPUS[values.direction] ?? OPUS['en-zh'], ctx);
      stopIfAborted(ctx?.signal);
      if (typeof translator !== 'function') {
        throw new Error('DEBUG translator=' + typeof translator + ' keys=' + Object.keys(Object(translator)).slice(0, 8).join(','));
      }
      const translated = [];
      for (const chunk of chunks(text)) {
        let result;
        try {
          result = await translator(chunk);
        } catch (e) {
          throw new Error('RUNDBG: ' + String(e && (e.stack || e.message) || e).slice(0, 400));
        }
        const list = Array.isArray(result) ? result : [result];
        translated.push(...list.map(item => item.translation_text ?? item.output_text ?? ''));
        stopIfAborted(ctx?.signal);
      }
      return translated.join('\n');
    },
  },

  'ai-background-removal': {
    model: ISNET,
    fields: [files('files', 'Choose an image', 'image/png,image/jpeg,image/webp')],
    run: async (values, ctx) => {
      const file = firstFile(values.files);
      if (!file) throw new Error('Choose an image first.');
      stopIfAborted(ctx?.signal);
      const segmenter = await loadModel(ISNET, ctx);
      stopIfAborted(ctx?.signal);
      const result = await withObjectUrl(file, url => segmenter(url));
      stopIfAborted(ctx?.signal);
      const cutout = Array.isArray(result) ? result[0] : result;
      const blob = await new Promise((resolve, reject) => cutout.toCanvas().toBlob(
        png => png ? resolve(png) : reject(new Error('Could not encode the transparent PNG.')), 'image/png'));
      return [{ name: (file.name.replace(/\.[^.]+$/, '') || 'image') + '-cutout.png', blob }];
    },
  },

  'ai-speech-to-text': {
    model: WHISPER,
    fields: [
      files('files', 'Choose an audio file', 'audio/*,.mp3,.wav,.ogg,.m4a,.flac'),
      pick('language', 'Spoken language', [
        { value: 'auto', label: 'Auto-detect' },
        { value: 'en', label: 'English' },
        { value: 'zh', label: 'Chinese' },
      ], 'auto'),
      flag('srt', 'Export SRT subtitles', true),
    ],
    run: async (values, ctx) => {
      const file = firstFile(values.files);
      if (!file) throw new Error('Choose an audio file first.');
      stopIfAborted(ctx?.signal);
      const audio = await decodeAudio(file);
      stopIfAborted(ctx?.signal);
      const recognizer = await loadModel(WHISPER, ctx);
      stopIfAborted(ctx?.signal);
      const result = await recognizer(audio, {
        ...(values.language === 'auto' ? {} : { language: values.language }),
        return_timestamps: Boolean(values.srt),
      });
      stopIfAborted(ctx?.signal);
      const text = (typeof result === 'string' ? result : result?.text ?? '').trim();
      if (!values.srt) return text;
      const timed = Array.isArray(result?.chunks) ? result.chunks : [];
      const base = (file.name.replace(/\.[^.]+$/, '') || 'audio');
      const srt = toSrt(timed);
      return [
        ...output(base + '-transcript.txt', text),
        ...(srt ? output(base + '-subtitles.srt', srt, 'application/x-subrip') : []),
      ];
    },
  },

  'ai-image-ocr': {
    model: TROCR,
    fields: [files('files', 'Choose an image', 'image/png,image/jpeg,image/webp')],
    run: async (values, ctx) => {
      const file = firstFile(values.files);
      if (!file) throw new Error('Choose an image first.');
      stopIfAborted(ctx?.signal);
      const reader = await loadModel(TROCR, ctx);
      stopIfAborted(ctx?.signal);
      const result = await withObjectUrl(file, url => reader(url));
      stopIfAborted(ctx?.signal);
      const list = Array.isArray(result) ? result : [result];
      return list.map(item => item?.generated_text ?? '').join('\n').trim();
    },
  },
};
