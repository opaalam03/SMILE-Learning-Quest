import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { AvatarConfig } from '../db/schema.ts';
import { authenticateToken } from './auth.ts';
import {
  ALL_ISLAND_SLUGS,
  ALLOWED_ISLAND_SET,
  MAX_PLAYERS_PER_ROOM,
  MP_INSTANCE_ID,
  deleteMpPlayer,
  fetchAllLiveMpPlayers,
  upsertMpPlayer,
  type BridgePlayerRow,
} from './mpBridge.ts';

export const ALLOWED_EMOTES = new Set([
  'wave',
  'cheer',
  'think',
  'hi',
  'lets_learn',
  'great_job',
  'need_help',
  'follow_me',
]);

export interface RoomPlayer {
  userId: number;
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
}

export interface RoomSuggestion {
  islandSlug: string;
  count: number;
  maxPlayers: number;
}

interface ClientSession {
  ws: WebSocket;
  userId: number;
  roomId: string;
  islandSlug: string;
}

export { MAX_PLAYERS_PER_ROOM };

export class SmileQuestMultiplayerServer {
  public readonly isRealtime = true;
  private wss: WebSocketServer;
  private rooms = new Map<string, Map<number, RoomPlayer>>();
  private externalPlayers = new Map<number, BridgePlayerRow>();
  private dirtyUserIds = new Set<number>();
  private lastBridgeSyncAt = new Map<number, number>();
  private clientsByUserId = new Map<number, ClientSession>();
  private parties = new Map<string, { code: string; islandSlug: string; memberIds: number[] }>();
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private idleTickCounter = 0;
  private pollingBridge = false;

  constructor(httpServer: HttpServer) {
    this.wss = new WebSocketServer({ noServer: true });

    httpServer.on('upgrade', (request, socket, head) => {
      const urlStr = request.url || '';
      if (!urlStr.startsWith('/ws')) {
        return;
      }
      this.wss.handleUpgrade(request, socket, head, (ws) => {
        this.wss.emit('connection', ws, request);
      });
    });

    this.wss.on('connection', async (ws, request) => {
      const url = new URL(request.url || '/ws', 'http://localhost');
      const token = url.searchParams.get('token') || '';
      const requestedIsland = this.sanitizeIsland(url.searchParams.get('island') || 'smile-central');

      const user = await authenticateToken(token);
      if (!user) {
        ws.send(JSON.stringify({ type: 'error', message: 'Autentikasi multiplayer gagal.' }));
        ws.close(4001, 'Unauthorized');
        return;
      }

      // Close previous socket for same user if reconnecting
      const previous = this.clientsByUserId.get(user.id);
      if (previous && previous.ws !== ws) {
        this.removePlayerFromRoom(user.id);
        try {
          previous.ws.close(4000, 'Replaced by new session');
        } catch {
          // ignore
        }
      }

      // Remove from external cache if migrating from another instance/HTTP fallback to this WS
      this.externalPlayers.delete(user.id);

      let activeIsland = requestedIsland;
      let redirectedFromFull = false;

      if (this.isIslandFull(requestedIsland)) {
        const suggestions = this.getAvailableSuggestions(requestedIsland);
        if (suggestions.length === 0) {
          ws.send(
            JSON.stringify({
              type: 'room:full',
              requestedIsland,
              redirectIsland: null,
              maxPlayers: MAX_PLAYERS_PER_ROOM,
              suggestions: [],
            }),
          );
          ws.close(4002, 'All levels full');
          return;
        }
        activeIsland = suggestions[0].islandSlug;
        redirectedFromFull = true;
      }

      const roomId = this.getRoomIdForIsland(activeIsland);
      const spawnPos = this.getSpawnForIsland(activeIsland);
      const player: RoomPlayer = {
        userId: user.id,
        characterName: user.avatarConfig?.characterName || user.displayName,
        gradeLevel: user.gradeLevel,
        level: user.level,
        xp: user.xp ?? 0,
        avatarConfig: user.avatarConfig ?? null,
        islandSlug: activeIsland,
        roomId,
        x: spawnPos.x,
        y: spawnPos.y,
        z: spawnPos.z,
        ry: 0,
        animState: 'idle',
        partyCode: null,
      };

      const session: ClientSession = { ws, userId: user.id, roomId, islandSlug: activeIsland };
      this.clientsByUserId.set(user.id, session);
      this.getOrCreateRoom(roomId).set(user.id, player);

      this.sendFullRoomState(session);
      this.broadcastToRoom(roomId, { type: 'player:joined', player }, user.id);
      this.broadcastRoomCounts();
      void this.pushPlayerToBridge(player);

      if (redirectedFromFull && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'room:full',
            requestedIsland,
            redirectIsland: activeIsland,
            maxPlayers: MAX_PLAYERS_PER_ROOM,
            suggestions: this.getAvailableSuggestions(requestedIsland),
          }),
        );
      }

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
          this.handleMessage(session, msg);
        } catch {
          // Ignore malformed JSON frames
        }
      });

      ws.on('close', () => {
        const active = this.clientsByUserId.get(user.id);
        if (active && active.ws === ws) {
          this.removePlayerFromRoom(user.id);
          this.clientsByUserId.delete(user.id);
          this.dirtyUserIds.delete(user.id);
          this.lastBridgeSyncAt.delete(user.id);
          void deleteMpPlayer(user.id, MP_INSTANCE_ID);
          this.broadcastRoomCounts();
        }
      });
    });

    // Periodic bridge sync between ais-dev / ais-pre / HTTP fallback clients (reduced DB load)
    this.syncTimer = setInterval(() => {
      void this.tickBridge();
    }, 1200);
  }

  private async pushPlayerToBridge(
    player: RoomPlayer,
    emote?: { emote: string; at: number },
  ): Promise<void> {
    this.lastBridgeSyncAt.set(player.userId, Date.now());
    this.dirtyUserIds.delete(player.userId);
    await upsertMpPlayer({
      ...player,
      instanceId: MP_INSTANCE_ID,
      lastEmote: emote?.emote,
      lastEmoteAt: emote?.at,
    });
  }

  private async tickBridge(): Promise<void> {
    if (this.pollingBridge) return;
    this.pollingBridge = true;
    try {
      this.idleTickCounter += 1;
      const now = Date.now();

      // Flush dirty local movements + 5s keepalive for idle local WS players
      for (const session of this.clientsByUserId.values()) {
        const player = this.rooms.get(session.roomId)?.get(session.userId);
        if (!player) continue;
        const lastSync = this.lastBridgeSyncAt.get(player.userId) ?? 0;
        if (this.dirtyUserIds.has(player.userId) || now - lastSync >= 4500) {
          await this.pushPlayerToBridge(player);
        }
      }

      // Poll every 1200ms when local WS clients exist, or every ~6s when idle
      if (this.clientsByUserId.size === 0 && this.idleTickCounter % 5 !== 0) {
        return;
      }

      const rows = await fetchAllLiveMpPlayers();
      const nextExternal = new Map<number, BridgePlayerRow>();
      for (const row of rows) {
        if (row.instanceId === MP_INSTANCE_ID) continue;
        if (this.clientsByUserId.has(row.userId)) continue;
        nextExternal.set(row.userId, row);
      }

      let countsChanged = false;

      // Detect left or room-switched external players
      for (const [uid, prev] of this.externalPlayers.entries()) {
        const next = nextExternal.get(uid);
        if (!next) {
          countsChanged = true;
          this.broadcastToRoom(prev.roomId, { type: 'player:left', userId: uid });
        } else if (next.roomId !== prev.roomId) {
          countsChanged = true;
          this.broadcastToRoom(prev.roomId, { type: 'player:left', userId: uid });
          this.broadcastToRoom(next.roomId, {
            type: 'player:joined',
            player: this.toRoomPlayer(next),
          });
        }
      }

      // Detect new, updated, moved, or emoting external players
      for (const [uid, next] of nextExternal.entries()) {
        const prev = this.externalPlayers.get(uid);
        if (!prev) {
          countsChanged = true;
          this.broadcastToRoom(next.roomId, {
            type: 'player:joined',
            player: this.toRoomPlayer(next),
          });
          continue;
        }
        if (prev.roomId === next.roomId) {
          if (
            prev.characterName !== next.characterName ||
            prev.level !== next.level ||
            prev.xp !== next.xp
          ) {
            this.broadcastToRoom(next.roomId, {
              type: 'player:updated',
              player: this.toRoomPlayer(next),
            });
          } else if (
            Math.abs(prev.x - next.x) > 0.01 ||
            Math.abs(prev.y - next.y) > 0.01 ||
            Math.abs(prev.z - next.z) > 0.01 ||
            Math.abs(prev.ry - next.ry) > 0.01 ||
            prev.animState !== next.animState
          ) {
            this.broadcastToRoom(next.roomId, {
              type: 'player:moved',
              userId: next.userId,
              x: next.x,
              y: next.y,
              z: next.z,
              ry: next.ry,
              animState: next.animState,
            });
          }
          if (next.lastEmote && next.lastEmoteAt > prev.lastEmoteAt) {
            this.broadcastToRoom(next.roomId, {
              type: 'player:emote',
              userId: next.userId,
              characterName: next.characterName,
              emote: next.lastEmote,
              timestamp: next.lastEmoteAt,
            });
          }
        }
      }

      this.externalPlayers = nextExternal;
      if (countsChanged) {
        this.broadcastRoomCounts();
      }
    } finally {
      this.pollingBridge = false;
    }
  }

  private toRoomPlayer(row: BridgePlayerRow): RoomPlayer {
    return {
      userId: row.userId,
      characterName: row.characterName,
      gradeLevel: row.gradeLevel,
      level: row.level,
      xp: row.xp,
      avatarConfig: row.avatarConfig,
      islandSlug: row.islandSlug,
      roomId: row.roomId,
      x: row.x,
      y: row.y,
      z: row.z,
      ry: row.ry,
      animState: row.animState,
      partyCode: row.partyCode,
    };
  }

  public getActiveStats() {
    const islandCounts: Record<string, number> = {};
    const islandPlayers: Record<
      string,
      Array<{
        userId: number;
        characterName: string;
        level: number;
        xp: number;
        islandSlug: string;
        partyCode: string | null;
      }>
    > = {};
    for (const slug of ALL_ISLAND_SLUGS) {
      islandCounts[slug] = 0;
      islandPlayers[slug] = [];
    }
    const seenUserIds = new Set<number>();
    for (const room of this.rooms.values()) {
      for (const p of room.values()) {
        seenUserIds.add(p.userId);
        islandCounts[p.islandSlug] = (islandCounts[p.islandSlug] || 0) + 1;
        islandPlayers[p.islandSlug]?.push({
          userId: p.userId,
          characterName: p.characterName,
          level: p.level,
          xp: p.xp,
          islandSlug: p.islandSlug,
          partyCode: p.partyCode,
        });
      }
    }
    for (const ext of this.externalPlayers.values()) {
      if (seenUserIds.has(ext.userId)) continue;
      seenUserIds.add(ext.userId);
      islandCounts[ext.islandSlug] = (islandCounts[ext.islandSlug] || 0) + 1;
      islandPlayers[ext.islandSlug]?.push({
        userId: ext.userId,
        characterName: ext.characterName,
        level: ext.level,
        xp: ext.xp,
        islandSlug: ext.islandSlug,
        partyCode: ext.partyCode,
      });
    }
    for (const slug of ALL_ISLAND_SLUGS) {
      islandPlayers[slug].sort((a, b) => b.xp - a.xp || b.level - a.level || a.userId - b.userId);
    }
    const activeRooms = new Set<string>(this.rooms.keys());
    for (const ext of this.externalPlayers.values()) {
      activeRooms.add(ext.roomId);
    }
    return {
      totalOnline: seenUserIds.size,
      roomCount: activeRooms.size,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      islandCounts,
      islandPlayers,
    };
  }

  public syncPlayerProfile(
    userId: number,
    patch: Partial<Pick<RoomPlayer, 'characterName' | 'level' | 'xp' | 'avatarConfig' | 'gradeLevel'>>,
  ) {
    const session = this.clientsByUserId.get(userId);
    if (!session) return;
    const room = this.rooms.get(session.roomId);
    const player = room?.get(userId);
    if (!player) return;
    Object.assign(player, patch);
    this.broadcastToRoom(session.roomId, { type: 'player:updated', player });
    void this.pushPlayerToBridge(player);
  }

  private sanitizeIsland(slug: string): string {
    return ALLOWED_ISLAND_SET.has(slug) ? slug : 'smile-central';
  }

  private getSpawnForIsland(slug: string) {
    const jitter = () => (Math.random() - 0.5) * 4;
    if (slug === 'literacy-island') return { x: jitter(), y: 0.5, z: 12 + jitter() };
    if (slug === 'numeracy-island') return { x: jitter(), y: 0.5, z: 12 + jitter() };
    if (slug === 'english-island') return { x: jitter(), y: 0.5, z: 12 + jitter() };
    return { x: jitter(), y: 0.5, z: 10 + jitter() };
  }

  private getRoomIdForIsland(islandSlug: string): string {
    return `${islandSlug}-1`;
  }

  private getCombinedPlayersForRoom(roomId: string): RoomPlayer[] {
    const byId = new Map<number, RoomPlayer>();
    const localRoom = this.rooms.get(roomId);
    if (localRoom) {
      for (const p of localRoom.values()) {
        byId.set(p.userId, p);
      }
    }
    for (const ext of this.externalPlayers.values()) {
      if (ext.roomId === roomId && !byId.has(ext.userId)) {
        byId.set(ext.userId, this.toRoomPlayer(ext));
      }
    }
    return Array.from(byId.values());
  }

  private getIslandPlayerCount(islandSlug: string): number {
    return this.getCombinedPlayersForRoom(this.getRoomIdForIsland(islandSlug)).length;
  }

  private isIslandFull(islandSlug: string): boolean {
    return this.getIslandPlayerCount(islandSlug) >= MAX_PLAYERS_PER_ROOM;
  }

  private getAvailableSuggestions(excludeSlug: string): RoomSuggestion[] {
    return ALL_ISLAND_SLUGS.filter((slug) => slug !== excludeSlug)
      .map((slug) => ({
        islandSlug: slug,
        count: this.getIslandPlayerCount(slug),
        maxPlayers: MAX_PLAYERS_PER_ROOM,
      }))
      .filter((item) => item.count < MAX_PLAYERS_PER_ROOM)
      .sort((a, b) => a.count - b.count);
  }

  private getOrCreateRoom(roomId: string): Map<number, RoomPlayer> {
    let room = this.rooms.get(roomId);
    if (!room) {
      room = new Map();
      this.rooms.set(roomId, room);
    }
    return room;
  }

  private removePlayerFromRoom(userId: number) {
    const session = this.clientsByUserId.get(userId);
    if (!session) return;
    const room = this.rooms.get(session.roomId);
    const existing = room?.get(userId);
    if (existing?.partyCode) {
      this.leaveParty(userId, existing.partyCode);
    }
    if (room) {
      room.delete(userId);
      if (room.size === 0) {
        this.rooms.delete(session.roomId);
      } else {
        this.broadcastToRoom(session.roomId, { type: 'player:left', userId });
      }
    }
  }

  private broadcastRoomCounts() {
    const stats = this.getActiveStats();
    const serialized = JSON.stringify({
      type: 'room:counts',
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      islandCounts: stats.islandCounts,
      islandPlayers: stats.islandPlayers,
      totalOnline: stats.totalOnline,
    });
    for (const s of this.clientsByUserId.values()) {
      if (s.ws.readyState === WebSocket.OPEN) {
        s.ws.send(serialized);
      }
    }
  }

  private sendFullRoomState(session: ClientSession) {
    const players = this.getCombinedPlayersForRoom(session.roomId);
    if (players.length === 0) return;
    const me = players.find((p) => p.userId === session.userId);
    const party = me?.partyCode ? this.parties.get(me.partyCode) ?? null : null;
    const stats = this.getActiveStats();
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(
        JSON.stringify({
          type: 'room:state',
          roomId: session.roomId,
          islandSlug: session.islandSlug,
          myUserId: session.userId,
          maxPlayers: MAX_PLAYERS_PER_ROOM,
          players,
          party,
          islandCounts: stats.islandCounts,
          islandPlayers: stats.islandPlayers,
        }),
      );
    }
  }

  private broadcastToRoom(roomId: string, payload: unknown, excludeUserId?: number) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const serialized = JSON.stringify(payload);
    for (const player of room.values()) {
      if (excludeUserId !== undefined && player.userId === excludeUserId) continue;
      const targetSession = this.clientsByUserId.get(player.userId);
      if (targetSession && targetSession.ws.readyState === WebSocket.OPEN) {
        targetSession.ws.send(serialized);
      }
    }
  }

  private leaveParty(userId: number, code: string) {
    const party = this.parties.get(code);
    if (!party) return;
    party.memberIds = party.memberIds.filter((id) => id !== userId);
    if (party.memberIds.length === 0) {
      this.parties.delete(code);
      return;
    }
    for (const memberId of party.memberIds) {
      const s = this.clientsByUserId.get(memberId);
      if (s && s.ws.readyState === WebSocket.OPEN) {
        s.ws.send(JSON.stringify({ type: 'party:updated', party }));
      }
    }
  }

  private handleMessage(session: ClientSession, msg: Record<string, unknown>) {
    const type = typeof msg.type === 'string' ? msg.type : '';
    const room = this.rooms.get(session.roomId);
    const player = room?.get(session.userId);
    if (!player || !room) return;

    if (type === 'player:move') {
      const x = Number(msg.x);
      const y = Number(msg.y);
      const z = Number(msg.z);
      const ry = Number(msg.ry);
      if ([x, y, z, ry].some((v) => !Number.isFinite(v))) return;

      // Clamp world boundaries server-side across full Circle / Square / Diamond islands & piers
      player.x = Math.max(-124, Math.min(124, x));
      player.y = Math.max(-3, Math.min(45, y));
      player.z = Math.max(-124, Math.min(124, z));
      player.ry = ry;
      const anim = msg.animState;
      player.animState =
        anim === 'walk' || anim === 'run' || anim === 'jump' ? anim : 'idle';
      this.dirtyUserIds.add(player.userId);

      this.broadcastToRoom(
        session.roomId,
        {
          type: 'player:moved',
          userId: player.userId,
          x: player.x,
          y: player.y,
          z: player.z,
          ry: player.ry,
          animState: player.animState,
        },
        session.userId,
      );
      return;
    }

    if (type === 'player:sync_stats') {
      const nextXp = Number(msg.xp);
      let changed = false;
      // Accept only reasonable monotonic XP increments and derive level strictly from XP
      if (Number.isFinite(nextXp) && nextXp >= player.xp && nextXp - player.xp <= 400 && nextXp !== player.xp) {
        player.xp = Math.round(nextXp);
        const derivedLevel = Math.min(10, Math.max(1, Math.floor(player.xp / 150) + 1));
        player.level = derivedLevel;
        changed = true;
      }
      if (changed) {
        this.broadcastToRoom(session.roomId, { type: 'player:updated', player });
        void this.pushPlayerToBridge(player);
      }
      return;
    }

    if (type === 'player:emote') {
      const emote = typeof msg.emote === 'string' ? msg.emote : '';
      if (!ALLOWED_EMOTES.has(emote)) return;
      const now = Date.now();
      this.broadcastToRoom(session.roomId, {
        type: 'player:emote',
        userId: player.userId,
        characterName: player.characterName,
        emote,
        timestamp: now,
      });
      void this.pushPlayerToBridge(player, { emote, at: now });
      return;
    }

    if (type === 'room:switch') {
      const nextIsland = this.sanitizeIsland(String(msg.islandSlug || 'smile-central'));
      if (nextIsland === session.islandSlug) return;

      if (this.isIslandFull(nextIsland)) {
        if (session.ws.readyState === WebSocket.OPEN) {
          session.ws.send(
            JSON.stringify({
              type: 'room:full',
              requestedIsland: nextIsland,
              redirectIsland: null,
              maxPlayers: MAX_PLAYERS_PER_ROOM,
              suggestions: this.getAvailableSuggestions(nextIsland),
            }),
          );
        }
        return;
      }

      this.removePlayerFromRoom(session.userId);
      const nextRoomId = this.getRoomIdForIsland(nextIsland);
      const spawn = this.getSpawnForIsland(nextIsland);
      session.islandSlug = nextIsland;
      session.roomId = nextRoomId;
      player.islandSlug = nextIsland;
      player.roomId = nextRoomId;
      player.partyCode = null;
      player.x = spawn.x;
      player.y = spawn.y;
      player.z = spawn.z;
      player.animState = 'idle';

      this.getOrCreateRoom(nextRoomId).set(player.userId, player);
      this.sendFullRoomState(session);
      this.broadcastToRoom(nextRoomId, { type: 'player:joined', player }, player.userId);
      this.broadcastRoomCounts();
      void this.pushPlayerToBridge(player);
      return;
    }

    if (type === 'party:create') {
      if (player.partyCode) {
        this.leaveParty(player.userId, player.partyCode);
      }
      let code = `TIM-${Math.floor(100 + Math.random() * 900)}`;
      for (let attempt = 0; attempt < 30 && this.parties.has(code); attempt++) {
        code = `TIM-${Math.floor(100 + Math.random() * 900)}`;
      }
      if (this.parties.has(code)) {
        session.ws.send(JSON.stringify({ type: 'error', message: 'Semua kode kelompok sedang penuh, coba sebentar lagi.' }));
        return;
      }
      const party = { code, islandSlug: session.islandSlug, memberIds: [player.userId] };
      this.parties.set(code, party);
      player.partyCode = code;
      session.ws.send(JSON.stringify({ type: 'party:updated', party }));
      this.broadcastToRoom(session.roomId, { type: 'player:updated', player }, player.userId);
      return;
    }

    if (type === 'party:join') {
      const code = String(msg.code || '').trim().toUpperCase();
      const party = this.parties.get(code);
      if (!party) {
        session.ws.send(JSON.stringify({ type: 'error', message: 'Kode kelompok tidak ditemukan.' }));
        return;
      }
      if (party.memberIds.length >= 4) {
        session.ws.send(JSON.stringify({ type: 'error', message: 'Kelompok sudah penuh (maks. 4 siswa).' }));
        return;
      }
      if (player.partyCode && player.partyCode !== code) {
        this.leaveParty(player.userId, player.partyCode);
      }
      if (!party.memberIds.includes(player.userId)) {
        party.memberIds.push(player.userId);
      }
      player.partyCode = code;
      for (const memberId of party.memberIds) {
        const s = this.clientsByUserId.get(memberId);
        if (s && s.ws.readyState === WebSocket.OPEN) {
          s.ws.send(JSON.stringify({ type: 'party:updated', party }));
        }
      }
      this.broadcastToRoom(session.roomId, { type: 'player:updated', player });
      return;
    }

    if (type === 'party:leave') {
      if (player.partyCode) {
        this.leaveParty(player.userId, player.partyCode);
        player.partyCode = null;
        session.ws.send(JSON.stringify({ type: 'party:updated', party: null }));
        this.broadcastToRoom(session.roomId, { type: 'player:updated', player });
      }
      return;
    }

    if (type === 'party:invite_quest') {
      if (!player.partyCode) return;
      const party = this.parties.get(player.partyCode);
      if (!party) return;
      const questTitle = String(msg.questTitle || 'Tantangan Kelompok').slice(0, 80);
      const islandSlug = this.sanitizeIsland(String(msg.islandSlug || session.islandSlug));
      for (const memberId of party.memberIds) {
        const s = this.clientsByUserId.get(memberId);
        if (s && s.ws.readyState === WebSocket.OPEN) {
          s.ws.send(
            JSON.stringify({
              type: 'party:challenge_ping',
              fromName: player.characterName,
              questTitle,
              islandSlug,
            }),
          );
        }
      }
    }
  }
}
