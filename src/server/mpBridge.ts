import crypto from 'node:crypto';
import { hasSqlConfig, pool } from '../db/index.ts';
import type { AvatarConfig } from '../db/schema.ts';
import type { SafeUser } from './auth.ts';

export const MP_INSTANCE_ID = crypto.randomUUID();
export const MAX_PLAYERS_PER_ROOM = 20;

export const ALL_ISLAND_SLUGS = [
  'smile-central',
  'english-island',
  'literacy-island',
  'numeracy-island',
  'hots-island',
  'life-skill-island',
  'harmony-island',
  'master-island',
  'innovation-island',
  'summit-island',
  'bonus-sky-arena',
  'bonus-galaxy-festival',
] as const;

export const ALLOWED_ISLAND_SET = new Set<string>(ALL_ISLAND_SLUGS);

const MP_KEY_PREFIX = 'mp_live:';
const LIVE_TTL_MS = 14000;
const CLEANUP_TTL_MS = 35000;

export interface BridgePlayerRow {
  userId: number;
  instanceId: string;
  characterName: string;
  gradeLevel: number;
  level: number;
  xp: number;
  avatarConfig: AvatarConfig | null;
  islandSlug: string;
  roomId: string;
  x: number;
  y: number;
  z: number;
  ry: number;
  animState: 'idle' | 'walk' | 'run' | 'jump';
  partyCode: string | null;
  lastEmote: string | null;
  lastEmoteAt: number;
  updatedAtMs: number;
}

let lastCleanupAt = 0;

export function sanitizeIslandSlug(slug: string): string {
  return ALLOWED_ISLAND_SET.has(slug) ? slug : 'smile-central';
}

export async function upsertMpPlayer(player: {
  userId: number;
  instanceId: string;
  characterName: string;
  gradeLevel: number;
  level: number;
  xp: number;
  avatarConfig: AvatarConfig | null;
  islandSlug: string;
  roomId: string;
  x: number;
  y: number;
  z: number;
  ry: number;
  animState: 'idle' | 'walk' | 'run' | 'jump';
  partyCode: string | null;
  lastEmote?: string | null;
  lastEmoteAt?: number;
}): Promise<void> {
  if (!hasSqlConfig()) return;
  const key = `${MP_KEY_PREFIX}${player.userId}`;
  const nowMs = Date.now();
  const payload = {
    userId: player.userId,
    instanceId: player.instanceId,
    characterName: player.characterName.slice(0, 60),
    gradeLevel: player.gradeLevel,
    level: player.level,
    xp: player.xp,
    avatarConfig: player.avatarConfig ?? null,
    islandSlug: player.islandSlug,
    roomId: player.roomId,
    x: player.x,
    y: player.y,
    z: player.z,
    ry: player.ry,
    animState: player.animState,
    partyCode: player.partyCode,
    lastEmote: player.lastEmote ?? null,
    lastEmoteAt: player.lastEmoteAt ?? 0,
    updatedAtMs: nowMs,
  };
  try {
    await pool.query(
      `
      INSERT INTO game_config (key, value, updated_at)
      VALUES ($1, $2::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET
        value = jsonb_build_object(
          'userId', ($2::jsonb)->'userId',
          'instanceId', ($2::jsonb)->'instanceId',
          'characterName', ($2::jsonb)->'characterName',
          'gradeLevel', ($2::jsonb)->'gradeLevel',
          'level', ($2::jsonb)->'level',
          'xp', ($2::jsonb)->'xp',
          'avatarConfig', ($2::jsonb)->'avatarConfig',
          'islandSlug', ($2::jsonb)->'islandSlug',
          'roomId', ($2::jsonb)->'roomId',
          'x', ($2::jsonb)->'x',
          'y', ($2::jsonb)->'y',
          'z', ($2::jsonb)->'z',
          'ry', ($2::jsonb)->'ry',
          'animState', ($2::jsonb)->'animState',
          'partyCode', ($2::jsonb)->'partyCode',
          'lastEmote', COALESCE(NULLIF(($2::jsonb)->>'lastEmote', ''), game_config.value->>'lastEmote'),
          'lastEmoteAt', GREATEST(
            COALESCE((($2::jsonb)->>'lastEmoteAt')::bigint, 0),
            COALESCE((game_config.value->>'lastEmoteAt')::bigint, 0)
          ),
          'updatedAtMs', ($2::jsonb)->'updatedAtMs'
        ),
        updated_at = NOW()
      `,
      [key, JSON.stringify(payload)],
    );
  } catch (err) {
    console.warn('upsertMpPlayer error:', err instanceof Error ? err.message : err);
  }
}

export async function deleteMpPlayer(userId: number, onlyInstanceId?: string): Promise<void> {
  if (!hasSqlConfig()) return;
  const key = `${MP_KEY_PREFIX}${userId}`;
  try {
    if (onlyInstanceId) {
      await pool.query(
        "DELETE FROM game_config WHERE key = $1 AND value->>'instanceId' = $2",
        [key, onlyInstanceId],
      );
    } else {
      await pool.query('DELETE FROM game_config WHERE key = $1', [key]);
    }
  } catch {
    // ignore
  }
}

export async function fetchAllLiveMpPlayers(): Promise<BridgePlayerRow[]> {
  if (!hasSqlConfig()) return [];
  try {
    const now = Date.now();
    if (now - lastCleanupAt > 15000) {
      lastCleanupAt = now;
      const cutoff = now - CLEANUP_TTL_MS;
      void pool
        .query(
          "DELETE FROM game_config WHERE key LIKE 'mp_live:%' AND COALESCE((value->>'updatedAtMs')::bigint, 0) < $1",
          [cutoff],
        )
        .catch(() => {});
    }

    const res = await pool.query<{ value: Record<string, unknown> }>(
      "SELECT value FROM game_config WHERE key LIKE 'mp_live:%' AND updated_at > NOW() - INTERVAL '15 seconds'",
    );

    const minTimestamp = now - LIVE_TTL_MS;
    const rows: BridgePlayerRow[] = [];
    for (const row of res.rows) {
      const v = row.value || {};
      const updatedAtMs = Number(v.updatedAtMs || 0);
      if (updatedAtMs < minTimestamp) continue;
      const userId = Number(v.userId);
      if (!Number.isFinite(userId) || userId <= 0) continue;
      const islandSlug = sanitizeIslandSlug(String(v.islandSlug || 'smile-central'));
      rows.push({
        userId,
        instanceId: String(v.instanceId || ''),
        characterName: String(v.characterName || 'Petualang'),
        gradeLevel: Number(v.gradeLevel || 7),
        level: Number(v.level || 1),
        xp: Number(v.xp || 0),
        avatarConfig: (v.avatarConfig as AvatarConfig | null) ?? null,
        islandSlug,
        roomId: String(v.roomId || `${islandSlug}-1`),
        x: Number(v.x || 0),
        y: Number(v.y ?? 0.5),
        z: Number(v.z ?? 10),
        ry: Number(v.ry || 0),
        animState:
          v.animState === 'walk' || v.animState === 'run' || v.animState === 'jump'
            ? v.animState
            : 'idle',
        partyCode: typeof v.partyCode === 'string' ? v.partyCode : null,
        lastEmote: typeof v.lastEmote === 'string' ? v.lastEmote : null,
        lastEmoteAt: Number(v.lastEmoteAt || 0),
        updatedAtMs,
      });
    }
    return rows;
  } catch (err) {
    console.warn('fetchAllLiveMpPlayers error:', err instanceof Error ? err.message : err);
    return [];
  }
}

export async function processHttpMultiplayerHeartbeat(
  user: SafeUser,
  body: {
    islandSlug?: unknown;
    x?: unknown;
    y?: unknown;
    z?: unknown;
    ry?: unknown;
    animState?: unknown;
  },
) {
  const requestedIsland = sanitizeIslandSlug(
    String(body.islandSlug || user.currentIsland || 'smile-central'),
  );
  const liveRows = await fetchAllLiveMpPlayers();

  const islandCounts: Record<string, number> = {};
  for (const slug of ALL_ISLAND_SLUGS) islandCounts[slug] = 0;
  for (const row of liveRows) {
    islandCounts[row.islandSlug] = (islandCounts[row.islandSlug] || 0) + 1;
  }

  const alreadyInRequested = liveRows.some(
    (r) => r.userId === user.id && r.islandSlug === requestedIsland,
  );
  if (!alreadyInRequested && (islandCounts[requestedIsland] || 0) >= MAX_PLAYERS_PER_ROOM) {
    const suggestions = ALL_ISLAND_SLUGS.filter((slug) => slug !== requestedIsland)
      .map((slug) => ({
        islandSlug: slug,
        count: islandCounts[slug] || 0,
        maxPlayers: MAX_PLAYERS_PER_ROOM,
      }))
      .filter((s) => s.count < MAX_PLAYERS_PER_ROOM)
      .sort((a, b) => a.count - b.count);

    return {
      full: true as const,
      requestedIsland,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      suggestions,
      islandCounts,
    };
  }

  const roomId = `${requestedIsland}-1`;
  const xRaw = Number(body.x);
  const yRaw = Number(body.y);
  const zRaw = Number(body.z);
  const ryRaw = Number(body.ry);
  const x = Number.isFinite(xRaw) ? Math.max(-124, Math.min(124, xRaw)) : 0;
  const y = Number.isFinite(yRaw) ? Math.max(-3, Math.min(45, yRaw)) : 0.5;
  const z = Number.isFinite(zRaw) ? Math.max(-124, Math.min(124, zRaw)) : 10;
  const ry = Number.isFinite(ryRaw) ? ryRaw : 0;
  const animRaw = body.animState;
  const animState: 'idle' | 'walk' | 'run' | 'jump' =
    animRaw === 'walk' || animRaw === 'run' || animRaw === 'jump' ? animRaw : 'idle';

  await upsertMpPlayer({
    userId: user.id,
    instanceId: `http-${MP_INSTANCE_ID}`,
    characterName: user.avatarConfig?.characterName || user.displayName,
    gradeLevel: user.gradeLevel,
    level: user.level,
    xp: user.xp ?? 0,
    avatarConfig: user.avatarConfig ?? null,
    islandSlug: requestedIsland,
    roomId,
    x,
    y,
    z,
    ry,
    animState,
    partyCode: null,
  });

  const refreshed = await fetchAllLiveMpPlayers();
  const nextCounts: Record<string, number> = {};
  for (const slug of ALL_ISLAND_SLUGS) nextCounts[slug] = 0;
  const roomPlayers = [];
  for (const r of refreshed) {
    nextCounts[r.islandSlug] = (nextCounts[r.islandSlug] || 0) + 1;
    if (r.islandSlug === requestedIsland) {
      roomPlayers.push({
        userId: r.userId,
        characterName: r.characterName,
        gradeLevel: r.gradeLevel,
        level: r.level,
        xp: r.xp,
        avatarConfig: r.avatarConfig,
        islandSlug: r.islandSlug,
        roomId: r.roomId,
        x: r.x,
        y: r.y,
        z: r.z,
        ry: r.ry,
        animState: r.animState,
        partyCode: r.partyCode,
      });
    }
  }

  return {
    full: false as const,
    roomId,
    islandSlug: requestedIsland,
    myUserId: user.id,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    players: roomPlayers,
    islandCounts: nextCounts,
  };
}
