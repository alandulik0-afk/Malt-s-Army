import dotenv from 'dotenv';
dotenv.config();

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { attachAuth, enforceCsrf } from './server/auth.ts';
import { getSetting, initDatabase } from './server/db.ts';
import { setupWebSocket } from './server/ws.ts';
import { authRouter } from './server/routes/auth.ts';
import { jablkoRouter } from './server/routes/jablko.ts';
import { memberRouter } from './server/routes/member.ts';
import { ownerRouter } from './server/routes/owner.ts';
import { publicRouter } from './server/routes/public.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

initDatabase();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Basic security headers (no X-Frame-Options so AI Studio preview iframe works cleanly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use('/api', enforceCsrf, attachAuth);

  // Global maintenance mode: only Owners can use the full API while the public site is paused.
  app.use('/api', (req, res, next) => {
    if (getSetting('site_paused', 'false') !== 'true' || req.authUser?.isOwner) {
      next();
      return;
    }
    const publicRead = req.method === 'GET' && ['/site', '/health', '/owner/bootstrap-status'].includes(req.path);
    const signInRoutes = ['/auth/login', '/auth/me', '/auth/logout', '/owner/unlock', '/owner/setup'];
    if (publicRead || signInRoutes.includes(req.path)) {
      next();
      return;
    }
    res.status(503).json({
      error: "Malt's Army is temporarily paused by the Owners. Please try again later.",
      sitePaused: true,
    });
  });

  app.use('/api', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/jablko', jablkoRouter);
  app.use('/api/owner', ownerRouter);
  app.use('/api', memberRouter);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized error handler preventing internal details from leaking
  app.use(
    (
      err: Error & { status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err?.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON payload.' });
        return;
      }
      if (err?.type === 'entity.too.large') {
        res.status(413).json({ error: 'Upload payload is too large. Please use a smaller image.' });
        return;
      }
      console.error('Server error:', err);
      res.status(err?.status || 500).json({
        error: 'An unexpected server error occurred. Please try again.',
      });
    }
  );

  const server = http.createServer(app);

  if (!isProduction) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : true,
        ws: hmrDisabled ? false : { server, path: '/__vite_hmr' },
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed) {
            next();
            return;
          }
          const patched = transformed.code
            .replace('transport.connect(createHMRHandler(handleMessage));', '/* HMR disabled */')
            .replace('await wsTransport.disconnect();', '/* HMR disabled */')
            .replace('wsTransport.send(data);', '/* HMR disabled */')
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;'
            )
            .replace(
              'else throw new SendBeforeConnectError("invoke was called before connect");',
              'else return;'
            );
          res.setHeader('Content-Type', 'application/javascript');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  setupWebSocket(server);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Malt's Army server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
