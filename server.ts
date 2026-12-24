import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { createExpressApp } from './src/server/app.ts';
import { SmileQuestMultiplayerServer } from './src/server/multiplayer.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const httpServer = http.createServer();
  const mpServer = new SmileQuestMultiplayerServer(httpServer);
  const app = createExpressApp(mpServer);
  httpServer.on('request', app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-vite-hmr-client-connect',
          transform(code, id) {
            if (id.includes('/vite/dist/client/client.mjs') || id.endsWith('@vite/client')) {
              return {
                code: code
                  .replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* HMR disabled */',
                  )
                  .replace('wsTransport.send(data);', '/* HMR disabled */'),
                map: null,
              };
            }
            return null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SMILE LEARNING QUEST server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SMILE LEARNING QUEST server:', err);
  process.exit(1);
});
