import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFile } from 'node:fs/promises';
import path from 'path';
import {defineConfig, loadEnv, type Plugin} from 'vite';

const SHOWCASE_POST_PAGE = /^\/showcase\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

function localMediaApi(env: Record<string, string>): Plugin {
  return {
    name: 'ccis-local-media-api',
    configureServer(server) {
      const devActivity = import('./api/_lib/dev-activity.ts').then(module => module.createDevActivity());
      server.middlewares.use(async (request, response, next) => {
        const pathname = request.url?.split('?')[0];
        // Students Showcase link previews (development only): /showcase/<id> gets the post's
        // preview tags in the page head, as api/showcase/page.ts does on Vercel.
        const postPage = pathname ? SHOWCASE_POST_PAGE.exec(pathname) : null;
        if (postPage && request.method === 'GET' && env.VITE_ENABLE_SHOWCASE === 'true' && process.env.SHOWCASE_ENABLED === 'true') {
          const { buildShowcaseSharePage, loadSharePagePost } = await import('./api/_lib/showcase-share-page.ts');
          const source = await readFile(path.resolve(__dirname, 'index.html'), 'utf8');
          const html = await server.transformIndexHtml(request.url ?? '/', source);
          const post = await loadSharePagePost(postPage[1].toLowerCase(), process.env);
          const port = server.config.server.port ?? 3000;
          response.setHeader('Content-Type', 'text/html; charset=utf-8');
          response.end(buildShowcaseSharePage(html, post, {
            origin: `http://localhost:${port}`,
            mediaBase: env.VITE_SHOWCASE_MEDIA_BASE_URL,
          }));
          return;
        }
        if (pathname === '/api/media/optimize') {
          const { default: handler } = await import('./api/media/optimize.ts');
          await handler(request, response);
          return;
        }
        if (pathname === '/api/activity') {
          await (await devActivity).heartbeat(request, response);
          return;
        }
        if (pathname === '/api/activity/admin') {
          await (await devActivity).summary(request, response);
          return;
        }
        // Students Showcase photos (the handler answers 404 unless SHOWCASE_ENABLED=true: from
        // .env.local for `npm run dev`, from DEV_SHOWCASE_ENABLED in .env.old for dev:showcase).
        if (pathname === '/api/showcase/media') {
          const { default: handler } = await import('./api/showcase/media.ts');
          await handler(request, response);
          return;
        }
        // Showcase photos through the dev server, for networks that cannot reach r2.dev.
        if (pathname?.startsWith('/showcase-media/')) {
          const { serveShowcaseDevMedia } = await import('./api/_lib/showcase-dev-media.ts');
          await serveShowcaseDevMedia(pathname.slice('/showcase-media/'.length), response);
          return;
        }
        next();
      });
    },
  };
}

/**
 * Students Showcase (development only): its photos come from the R2 public origin, which the
 * page's Content-Security-Policy does not list. With the flag on and a valid https base URL,
 * this adds that one origin to img-src; otherwise the page is left exactly as it is.
 * (vercel.json sends its own CSP header; it is updated only when the showcase is released.)
 */
function showcaseMediaCsp(env: Record<string, string>): Plugin {
  return {
    name: 'ccis-showcase-media-csp',
    transformIndexHtml(html) {
      if (env.VITE_ENABLE_SHOWCASE !== 'true' || !env.VITE_SHOWCASE_MEDIA_BASE_URL) return html;
      let origin: string;
      try {
        const url = new URL(env.VITE_SHOWCASE_MEDIA_BASE_URL);
        if (url.protocol !== 'https:') return html;
        origin = url.origin;
      } catch {
        return html;
      }
      return html.replace(/img-src ([^;]*);/, (_match, sources: string) => `img-src ${sources} ${origin};`);
    },
  };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // `npm run dev:showcase` targets the showcase DEV project. Its settings live in .env.old under
  // DEV_ names (DEV_VITE_SUPABASE_URL, ...); here each DEV_X takes the place of X, both for this
  // file and for the browser (Vite gives process.env VITE_ values priority over env files).
  // .env.local holds only the production (Vercel) settings.
  if (mode === 'showcase-dev') {
    Object.assign(env, loadEnv('old', process.cwd(), 'DEV_'));
    if (!env.DEV_VITE_SUPABASE_URL?.includes('mzfrlsavcktkpbhzcmyg') || !env.DEV_VITE_SUPABASE_PUBLISHABLE_KEY) {
      throw new Error('dev:showcase needs the Showcase development URL and publishable key in .env.old.');
    }
    for (const [name, value] of Object.entries(env)) {
      if (!name.startsWith('DEV_') || !value) continue;
      const target = name.slice('DEV_'.length);
      env[target] = value;
      process.env[target] = value;
    }
    process.env.SUPABASE_URL = env.VITE_SUPABASE_URL;
    process.env.SUPABASE_PUBLISHABLE_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  }
  process.env.VITE_SUPABASE_URL ??= env.VITE_SUPABASE_URL;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??= env.VITE_SUPABASE_PUBLISHABLE_KEY;
  // The local showcase photo endpoints read these on the dev server only; they never reach the
  // browser (no VITE_ prefix) and are not set for builds. `npm run dev` uses .env.local (the
  // production project and bucket, like the live site); `npm run dev:showcase` the dev project.
  if (command === 'serve') {
    for (const name of ['SHOWCASE_ENABLED', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']) {
      if (env[name] !== undefined) process.env[name] ??= env[name];
    }
  }
  const release = process.env.VITE_APP_RELEASE || process.env.VERCEL_GIT_COMMIT_SHA || 'local';

  return {
    define: {
      'import.meta.env.VITE_APP_RELEASE': JSON.stringify(release),
    },
    plugins: [localMediaApi(env), showcaseMediaCsp(env), react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâ€”file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      // Strip all console.* calls from the production bundle.
      // Dev server is unaffected — logs still work during development.
      minify: 'esbuild' as const,
      target: 'esnext',
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('pdfjs-dist')) return 'vendor-pdf';
            if (id.includes('recharts')) return 'vendor-charts';
            if (id.includes('html5-qrcode')) return 'vendor-scanner';
            if (id.includes('html2canvas-pro') || id.includes('qrcode.react')) return 'vendor-export';
            if (id.includes('@supabase')) return 'vendor-supabase';
            // Before the react rule ("@tanstack/react-query" contains "react"): only showcase
            // screens load TanStack Query, so it must not ride along in vendor-react.
            if (id.includes('@tanstack')) return 'vendor-query';
            if (id.includes('react') || id.includes('scheduler')) return 'vendor-react';
            if (id.includes('gsap') || id.includes('motion')) return 'vendor-motion';
            return undefined;
          },
        },
      },
    },
    esbuild: {
      // Drop console logs and debugger statements in production only
      drop: process.env.NODE_ENV === 'production' ? (['console', 'debugger'] as ('console' | 'debugger')[]) : [],
    },
  };
});
