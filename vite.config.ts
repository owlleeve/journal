import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/**
 * Dev-only middleware that executes the exact Vercel Serverless handlers
 * (`api/cloudinary/sign.ts` and `api/cloudinary/delete.ts`) locally inside Node
 * so local development works on Windows without symlink EPERM issues.
 * Server secrets stay strictly in Node's `process.env` and are never exposed to the browser.
 */
function localApiDevPlugin(): Plugin {
  return {
    name: 'owlleeve-local-api-dev',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv('development', process.cwd(), '');
      for (const key of [
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
        'OWNER_UID',
        'FIREBASE_PROJECT_ID',
        'VITE_FIREBASE_PROJECT_ID',
      ]) {
        if (env[key] && !process.env[key]) {
          process.env[key] = env[key];
        }
      }

      server.middlewares.use(async (req, res, next) => {
        const parsedUrl = new URL(req.url || '/', 'http://localhost');
        const pathname = parsedUrl.pathname;
        if (
          pathname !== '/api/cloudinary/sign' &&
          pathname !== '/api/cloudinary/delete' &&
          pathname !== '/api/cloudinary/private-media'
        ) {
          next();
          return;
        }

        try {
          let parsedBody: unknown = {};
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            const rawBody = Buffer.concat(chunks).toString('utf8');
            parsedBody = rawBody ? JSON.parse(rawBody) : {};
          }

          const query: Record<string, string> = {};
          parsedUrl.searchParams.forEach((value, key) => {
            query[key] = value;
          });

          const modPath =
            pathname === '/api/cloudinary/sign'
              ? '/api/cloudinary/sign.ts'
              : pathname === '/api/cloudinary/delete'
                ? '/api/cloudinary/delete.ts'
                : '/api/cloudinary/private-media.ts';
          const mod = await server.ssrLoadModule(modPath);

          const vercelReq = Object.assign(req, { body: parsedBody, query });
          const vercelRes = Object.assign(res, {
            status(code: number) {
              res.statusCode = code;
              return vercelRes;
            },
            json(payload: unknown) {
              if (!res.headersSent) {
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
              }
              res.end(JSON.stringify(payload));
            },
            send(payload: Buffer | string) {
              res.end(payload);
            },
          });

          await mod.default(vercelReq, vercelRes);
        } catch (err) {
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : 'Local API dev error',
              })
            );
          }
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiDevPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          markdown: ['react-markdown', 'remark-gfm'],
          vendor: [
            'react',
            'react-dom',
            'react-router-dom',
            '@tanstack/react-query',
            'fuse.js',
            'jszip',
          ],
        },
      },
    },
  },
});
