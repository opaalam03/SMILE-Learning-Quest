import type { IncomingMessage, ServerResponse } from 'node:http';
import { createExpressApp } from './app.ts';

let cachedApp: ReturnType<typeof createExpressApp> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (!cachedApp) {
      cachedApp = createExpressApp();
    }

    const rawUrl = req.url || '/';
    if (rawUrl.startsWith('/api/index')) {
      const parsed = new URL(rawUrl, 'http://localhost');
      const vpath = parsed.searchParams.get('__vpath');
      if (vpath !== null) {
        parsed.searchParams.delete('__vpath');
        const qs = parsed.searchParams.toString();
        const normalizedPath = vpath.replace(/^\/+/, '');
        req.url = `/api/${normalizedPath}${qs ? `?${qs}` : ''}`;
      }
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      res.once('finish', done);
      res.once('close', done);
      cachedApp!(
        req as Parameters<ReturnType<typeof createExpressApp>>[0],
        res as Parameters<ReturnType<typeof createExpressApp>>[1],
      );
    });
  } catch (err) {
    console.error('Vercel serverless handler error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: 'Terjadi gangguan sementara pada server API.',
        }),
      );
    }
  }
}
