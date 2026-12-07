const tfs = await import('@huggingface/transformers');
tfs.env.allowRemoteModels = true; tfs.env.allowLocalModels = false;
tfs.env.remoteHost = 'http://127.0.0.1:4173/models/';
tfs.env.remotePathTemplate = '{model}/';
for (const task of ['text2text-generation','translation']) {
  try {
    const p = await tfs.pipeline(task, 'Xenova/opus-mt-en-zh', { dtype: 'q8', device: 'cpu', progress_callback: d => { if (d.status==='done') console.log('done', d.file); } });
    const out = await p('Cloudflare tunnels are great, but mainland China users need a local CDN.');
    console.log(task, '=>', JSON.stringify(out));
  } catch (e) { console.log(task, 'ERR:', e.message, '\n', (e.stack||'').split('\n').slice(1,4).join('\n')); }
}
