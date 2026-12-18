import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDatabaseConnectionError } from '../db/index.ts';
import { createExpressApp } from './app.ts';

let cachedApp: ReturnType<typeof createExpressApp> | null = null;

type VercelAugmentedReq = IncomingMessage & {
  body?: unknown;
  _body?: boolean;
  originalUrl?: string;
  readableEnded?: boolean;
  complete?: boolean;
};

function safeSetProp(obj: object, key: string, value: unknown) {
  try {
    Object.defineProperty(obj, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  } catch {
    try {
      (obj as Record<string, unknown>)[key] = value;
    } catch {
      // ignore read-only non-configurable properties
    }
  }
}

function prepareVercelRequest(req: VercelAugmentedReq) {
  const rawUrl = req.url || '/';
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const vpath = parsed.searchParams.get('__vpath');
    if (vpath !== null) {
      parsed.searchParams.delete('__vpath');
      const qs = parsed.searchParams.toString();
      const normalizedPath = vpath.replace(/^\/+/, '');
      safeSetProp(req, 'url', `/api/${normalizedPath}${qs ? `?${qs}` : ''}`);
      try {
        delete req.originalUrl;
      } catch {
        // ignore if non-configurable
      }
    } else if (!parsed.pathname.startsWith('/api/') && parsed.pathname !== '/api') {
      const cleanPath = parsed.pathname.replace(/^\/+/, '');
      const qs = parsed.searchParams.toString();
      safeSetProp(req, 'url', `/api/${cleanPath}${qs ? `?${qs}` : ''}`);
      try {
        delete req.originalUrl;
      } catch {
        // ignore if non-configurable
      }
    }
  } catch {
    // keep rawUrl if URL parsing fails
  }

  const hasBodyMethod =
    req.method === 'POST' ||
    req.method === 'PUT' ||
    req.method === 'PATCH' ||
    req.method === 'DELETE';

  // Vercel Node.js runtime can pre-read/populate req.body while leaving content-length set.
  // Marking _body = true prevents express.json()/raw-body from reading an ended stream and crashing.
  try {
    const preBody = req.body;
    if (preBody !== undefined) {
      if (typeof preBody === 'string') {
        const trimmed = preBody.trim();
        try {
          safeSetProp(req, 'body', trimmed ? JSON.parse(trimmed) : {});
        } catch {
          // leave non-JSON string as-is
        }
      } else if (Buffer.isBuffer(preBody)) {
        const trimmed = preBody.toString('utf8').trim();
        try {
          safeSetProp(req, 'body', trimmed ? JSON.parse(trimmed) : {});
        } catch {
          // leave non-JSON buffer as-is
        }
      }
      safeSetProp(req, '_body', true);
    } else if (hasBodyMethod && (req.readableEnded || req.complete)) {
      safeSetProp(req, 'body', {});
      safeSetProp(req, '_body', true);
    }
  } catch {
    safeSetProp(req, 'body', {});
    safeSetProp(req, '_body', true);
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (!cachedApp) {
      cachedApp = createExpressApp();
    }

    prepareVercelRequest(req as VercelAugmentedReq);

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
      res.once('error', done);
      cachedApp!(
        req as Parameters<ReturnType<typeof createExpressApp>>[0],
        res as Parameters<ReturnType<typeof createExpressApp>>[1],
      );
    });
  } catch (err) {
    console.error('Vercel serverless handler error:', err);
    if (!res.headersSent) {
      const dbDown = isDatabaseConnectionError(err);
      res.statusCode = dbDown ? 503 : 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: dbDown
            ? 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.'
            : 'Terjadi gangguan sementara pada server API.',
        }),
      );
    }
  }
}
