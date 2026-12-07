import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.AITOOLBOX_ASSET_BASE || '/',
  preview: { allowedHosts: true },
  plugins: [{
    name: 'aitoolbox-webmcp-origin-trial',
    transformIndexHtml() {
      const token = process.env.AITOOLBOX_WEBMCP_ORIGIN_TRIAL_TOKEN?.trim();
      if (token) return [{ tag: 'meta', attrs: { 'http-equiv': 'origin-trial', content: token }, injectTo: 'head-prepend' }];
    },
  }],
});
