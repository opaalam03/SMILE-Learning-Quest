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
  app.use(express.json({ limit: '1mb' }));
  registerRoutes(app, mpServer ?? SERVERLESS_MP_FALLBACK);
  return app;
}
