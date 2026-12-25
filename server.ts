import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { ProxyEngine } from './src/server/proxyEngine.ts';
import { createGatewayRouter } from './src/server/gateway.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  const proxyEngine = new ProxyEngine();
  const gatewayRouter = createGatewayRouter(proxyEngine);

  app.use(gatewayRouter);

  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProduction && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GhostSurf gateway listening on http://localhost:${PORT}`);
    // Progressive non-blocking startup: aggregate and rank free proxies in background
    proxyEngine.start();
  });
}

startServer().catch((err) => {
  console.error('Failed to start GhostSurf server:', err);
  process.exit(1);
});
