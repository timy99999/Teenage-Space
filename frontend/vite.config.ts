import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import appSeo from './src/data/appSeo.json';

/** Messengers read link previews without running the site's code, so /app gets its own copy
 *  of index.html with the tags already in it (vercel.json serves it). */
function appPreviewPage(): Plugin {
  return {
    name: 'app-preview-page',
    enforce: 'post',
    generateBundle(_, bundle) {
      const index = bundle['index.html'];
      if (index?.type !== 'asset') throw new Error('index.html is missing from the bundle');
      const tags = [
        `<title>${appSeo.title}</title>`,
        `<meta name="description" content="${appSeo.description}" />`,
        `<meta property="og:title" content="${appSeo.title}" />`,
        `<meta property="og:description" content="${appSeo.description}" />`,
        '<meta property="og:type" content="website" />',
        '<meta property="og:url" content="https://teenagespace.com/app" />',
        '<meta property="og:image" content="https://teenagespace.com/icons/icon-512.png" />'
      ].join('\n    ');
      const html = String(index.source);
      if (!html.includes('<title>Teenage Space</title>')) throw new Error('index.html has no title to replace');
      this.emitFile({
        type: 'asset',
        fileName: 'app.html',
        source: html.replace('<title>Teenage Space</title>', tags)
      });
    }
  };
}

/** The first screen waits for the API: the connection is opened while the code loads. */
function preconnectApi(url: string | undefined): Plugin {
  return {
    name: 'preconnect-api',
    transformIndexHtml: () =>
      url?.startsWith('https://')
        ? [{ tag: 'link', attrs: { rel: 'preconnect', href: new URL(url).origin, crossorigin: true }, injectTo: 'head-prepend' }]
        : []
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), preconnectApi(loadEnv(mode, process.cwd()).VITE_API_URL), appPreviewPage()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    }
  }
}));
