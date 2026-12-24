import express from 'express';
import type { AvatarConfig } from '../db/schema.ts';
import type { SmileQuestMultiplayerServer } from './multiplayer.ts';
import { registerRoutes } from './routes.ts';

const SERVERLESS_MP_FALLBACK = {
  isRealtime: false,
  getActiveStats() {
    return {
      totalOnline: 0,
      roomCount: 0,
      maxPlayers: 20,
      islandCounts: {} as Record<string, number>,
      islandPlayers: {} as Record<
        string,
        Array<{
          userId: number;
          characterName: string;
          level: number;
          xp: number;
          islandSlug: string;
          partyCode: string | null;
        }>
      >,
    };
  },
  syncPlayerProfile(
    _userId: number,
    _patch: {
      characterName?: string;
      avatarConfig?: AvatarConfig;
      level?: number;
      xp?: number;
      gradeLevel?: number;
    },
  ) {
    // No persistent WebSocket rooms in serverless mode
  },
} as unknown as SmileQuestMultiplayerServer;

export function createExpressApp(mpServer?: SmileQuestMultiplayerServer) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  registerRoutes(app, mpServer ?? SERVERLESS_MP_FALLBACK);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      console.error('Express error middleware:', err);
      if (res.headersSent) return;
      const rawStatus =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 500;
      const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
      const message =
        status === 400
          ? 'Format data permintaan tidak valid.'
          : status === 413
            ? 'Ukuran data yang dikirim terlalu besar.'
            : 'Terjadi kesalahan sementara pada server API.';
      res.status(status).json({ error: message });
    },
  );

  return app;
}
