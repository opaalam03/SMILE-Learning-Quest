import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { AvatarConfig, PartyState, RoomPlayer, UserProfile } from '../types/game';
import {
  auth,
  db,
  ensureAnonymousFirebaseSession,
  handleFirestoreError,
  hasFirebaseMpAuth,
  OperationType,
} from './firebase';

export const FIRESTORE_MP_MAX_PLAYERS = 20;
// 3 minutes so Chrome-throttled background tabs (which tick ~1x/min) stay visible online
const STALE_PRESENCE_MS = 180000;
let serverClockOffsetMs: number | null = null;

function isPresenceFresh(updatedRaw: unknown, nowMs: number, hasPendingWrites = false): boolean {
  if (!(updatedRaw instanceof Timestamp)) {
    return hasPendingWrites || serverClockOffsetMs === null;
  }
  const estimatedServerNow = serverClockOffsetMs !== null ? nowMs - serverClockOffsetMs : nowMs;
  return estimatedServerNow - updatedRaw.toMillis() <= STALE_PRESENCE_MS;
}

const ALLOWED_ISLAND_LIST = [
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

const ALLOWED_ISLANDS = new Set<string>(ALLOWED_ISLAND_LIST);

// Split into <=6-island chunks so Firestore rules static analyzer proves every `in` query satisfies `isAllowedIsland(resource.data.islandSlug)`
const ISLAND_QUERY_CHUNKS: string[][] = [
  ALLOWED_ISLAND_LIST.slice(0, 6),
  ALLOWED_ISLAND_LIST.slice(6),
];

const ALLOWED_GENDERS = new Set(['male', 'female']);
const ALLOWED_HAIRS = new Set(['short', 'spiky', 'bob', 'ponytail', 'long', 'bald']);
const ALLOWED_ACCESSORIES = new Set([
  'none',
  'backpack',
  'glasses',
  'explorer_hat',
  'headphones',
]);

export function sanitizeMpIslandSlug(slug: string): string {
  return ALLOWED_ISLANDS.has(slug) ? slug : 'smile-central';
}

export function computeStableSlotId(uid: string, numericId?: number): number {
  if (
    typeof numericId === 'number' &&
    Number.isInteger(numericId) &&
    numericId > 0 &&
    numericId <= 2147483647
  ) {
    return numericId;
  }
  let hash = 2166136261;
  const src = String(uid || 'guest');
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Range [100000, 2099999999] so it never collides with small SQL IDs
  return 100000 + (Math.abs(hash >>> 0) % 2000000000);
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function normalizeAngle(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return Math.round(a * 100) / 100;
}

function sanitizeColor(val: unknown, fallback: string): string {
  const s = typeof val === 'string' ? val.trim().slice(0, 24) : '';
  return s.length >= 3 ? s : fallback;
}

export function sanitizeAvatarForMp(avatar: AvatarConfig | null): AvatarConfig | null {
  if (!avatar || typeof avatar !== 'object') return null;
  const gender = ALLOWED_GENDERS.has(avatar.gender) ? avatar.gender : 'male';
  const hairStyle = ALLOWED_HAIRS.has(avatar.hairStyle) ? avatar.hairStyle : 'short';
  const accessory = ALLOWED_ACCESSORIES.has(avatar.accessory) ? avatar.accessory : 'none';
  const characterName =
    String(avatar.characterName || 'Petualang').trim().slice(0, 60) || 'Petualang';
  return {
    gender,
    hairStyle,
    hairColor: sanitizeColor(avatar.hairColor, '#1f2937'),
    shirtColor: sanitizeColor(avatar.shirtColor, '#2563eb'),
    pantsColor: sanitizeColor(avatar.pantsColor, '#334155'),
    shoeColor: sanitizeColor(avatar.shoeColor, '#0f172a'),
    skinColor: sanitizeColor(avatar.skinColor, '#f1c27d'),
    accessory,
    characterName,
  };
}

function captureFirestoreContext(error: unknown, op: OperationType, path: string): void {
  try {
    handleFirestoreError(error, op, path);
  } catch {
    // Error is logged cleanly with authInfo + operationType + path
  }
}

async function getSignedInMpUser(allowAnonAutoSignIn = true) {
  try {
    await auth.authStateReady();
  } catch {
    // ignore
  }
  if (hasFirebaseMpAuth(auth.currentUser)) {
    return { user: auth.currentUser!, anonDisabled: false };
  }
  if (!allowAnonAutoSignIn) {
    return { user: null, anonDisabled: false };
  }
  const anon = await ensureAnonymousFirebaseSession();
  return { user: anon.user, anonDisabled: anon.disabled };
}

export interface MpPresenceInput {
  uid: string;
  slotId: number;
  characterName: string;
  gradeLevel: number;
  level: number;
  xp: number;
  avatarConfig: AvatarConfig | null;
  islandSlug: string;
  x: number;
  y: number;
  z: number;
  ry: number;
  animState: 'idle' | 'walk' | 'run' | 'jump';
  partyCode: string | null;
  lastEmote: string;
  lastEmoteAtMs: number;
}

export async function writeMpPresence(input: MpPresenceInput): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseMpAuth(fbUser) || !fbUser || fbUser.uid !== input.uid) {
    return false;
  }
  const safeUid = fbUser.uid;
  const path = `mp_presence/${safeUid}`;
  const animState =
    input.animState === 'walk' || input.animState === 'run' || input.animState === 'jump'
      ? input.animState
      : 'idle';

  const payload = {
    uid: safeUid,
    slotId: Math.round(clamp(input.slotId, 1, 2147483647)),
    characterName:
      String(input.characterName || 'Petualang').trim().slice(0, 60) || 'Petualang',
    gradeLevel: Math.round(clamp(input.gradeLevel, 1, 12)),
    level: Math.round(clamp(input.level, 1, 20)),
    xp: Math.round(clamp(input.xp, 0, 10000000)),
    avatarConfig: sanitizeAvatarForMp(input.avatarConfig),
    islandSlug: sanitizeMpIslandSlug(input.islandSlug),
    x: Math.round(clamp(input.x, -195, 195) * 100) / 100,
    y: Math.round(clamp(input.y, -15, 95) * 100) / 100,
    z: Math.round(clamp(input.z, -195, 195) * 100) / 100,
    ry: normalizeAngle(input.ry),
    animState,
    partyCode: String(input.partyCode || '').trim().slice(0, 16),
    lastEmote: String(input.lastEmote || '').trim().slice(0, 24),
    lastEmoteAtMs: Math.max(0, Math.round(Number(input.lastEmoteAtMs || 0))),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'mp_presence', safeUid), payload);
    return true;
  } catch (error) {
    captureFirestoreContext(error, OperationType.WRITE, path);
    return false;
  }
}

export async function deleteMpPresence(uid: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseMpAuth(fbUser) || !fbUser || fbUser.uid !== uid) return;
  try {
    await deleteDoc(doc(db, 'mp_presence', uid));
  } catch {
    // Best-effort cleanup on unmount/logout; stale filter cleans up after timeout
  }
}

export interface LivePresenceSnapshot {
  players: RoomPlayer[];
  latestEmotes: Array<{ userId: number; emoteId: string; atMs: number }>;
}

export interface IslandDirectoryPlayer {
  userId: number;
  characterName: string;
  level: number;
  xp: number;
  islandSlug: string;
  partyCode: string | null;
}

export interface IslandDirectorySnapshot {
  counts: Record<string, number>;
  playersByIsland: Record<string, IslandDirectoryPlayer[]>;
  totalOnline: number;
  error?: string;
}

function buildDirectoryFromDocs(
  docs: Array<{
    id: string;
    data: () => Record<string, unknown>;
    metadata: { hasPendingWrites: boolean };
  }>,
  now: number,
  myUid: string | undefined,
): IslandDirectorySnapshot {
  const counts: Record<string, number> = {};
  const playersByIsland: Record<string, IslandDirectoryPlayer[]> = {};
  for (const slug of ALLOWED_ISLAND_LIST) {
    counts[slug] = 0;
    playersByIsland[slug] = [];
  }

  for (const d of docs) {
    const raw = d.data();
    const updatedRaw = raw.updatedAt;
    if (myUid && d.id === myUid && updatedRaw instanceof Timestamp && !d.metadata.hasPendingWrites) {
      serverClockOffsetMs = now - updatedRaw.toMillis();
    }
  }

  let totalOnline = 0;
  const seenUids = new Set<string>();
  for (const d of docs) {
    if (seenUids.has(d.id)) continue;
    seenUids.add(d.id);
    const raw = d.data();
    const updatedRaw = raw.updatedAt;
    const isMine = Boolean(myUid && d.id === myUid);
    if (!isMine && !isPresenceFresh(updatedRaw, now, d.metadata.hasPendingWrites)) {
      continue;
    }
    const slug = sanitizeMpIslandSlug(String(raw.islandSlug || 'smile-central'));
    const slotId = Number(raw.slotId);
    const safeUserId = Number.isFinite(slotId) && slotId > 0 ? slotId : computeStableSlotId(d.id);
    const partyCodeRaw =
      typeof raw.partyCode === 'string' && raw.partyCode.trim() ? raw.partyCode.trim() : null;
    playersByIsland[slug].push({
      userId: safeUserId,
      characterName: String(raw.characterName || 'Petualang'),
      level: Number(raw.level || 1),
      xp: Number(raw.xp || 0),
      islandSlug: slug,
      partyCode: partyCodeRaw,
    });
    counts[slug] = (counts[slug] || 0) + 1;
    totalOnline += 1;
  }

  for (const slug of ALLOWED_ISLAND_LIST) {
    playersByIsland[slug].sort((a, b) => b.xp - a.xp || b.level - a.level || a.userId - b.userId);
  }
  return { counts, playersByIsland, totalOnline };
}

export function subscribeIslandPresence(
  islandSlug: string,
  onUpdate: (snapshot: LivePresenceSnapshot) => void,
  onError?: (err: unknown) => void,
): () => void {
  const safeSlug = sanitizeMpIslandSlug(islandSlug);
  const q = query(
    collection(db, 'mp_presence'),
    where('islandSlug', '==', safeSlug),
    limit(25),
  );

  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const players: RoomPlayer[] = [];
      const latestEmotes: Array<{ userId: number; emoteId: string; atMs: number }> = [];

      const myUid = auth.currentUser?.uid;
      for (const docSnap of snap.docs) {
        const raw = docSnap.data();
        const updatedRaw = raw.updatedAt;
        if (
          myUid &&
          docSnap.id === myUid &&
          updatedRaw instanceof Timestamp &&
          !docSnap.metadata.hasPendingWrites
        ) {
          serverClockOffsetMs = now - updatedRaw.toMillis();
        }
      }

      for (const docSnap of snap.docs) {
        const raw = docSnap.data();
        const updatedRaw = raw.updatedAt;
        const isMine = Boolean(myUid && docSnap.id === myUid);
        if (
          !isMine &&
          !isPresenceFresh(updatedRaw, now, snap.metadata.hasPendingWrites)
        ) {
          continue;
        }
        const slotNum = Number(raw.slotId);
        const userId =
          Number.isFinite(slotNum) && slotNum > 0 ? slotNum : computeStableSlotId(docSnap.id);

        const pSlug = sanitizeMpIslandSlug(String(raw.islandSlug || safeSlug));
        const animRaw = raw.animState;
        const animState: RoomPlayer['animState'] =
          animRaw === 'walk' || animRaw === 'run' || animRaw === 'jump' ? animRaw : 'idle';
        const partyCodeStr =
          typeof raw.partyCode === 'string' && raw.partyCode ? raw.partyCode : null;

        players.push({
          userId,
          characterName: String(raw.characterName || 'Petualang'),
          gradeLevel: Number(raw.gradeLevel || 7),
          level: Number(raw.level || 1),
          xp: Number(raw.xp || 0),
          avatarConfig: (raw.avatarConfig as AvatarConfig | null) ?? null,
          islandSlug: pSlug,
          roomId: `${pSlug}-1`,
          x: Number(raw.x || 0),
          y: Number(raw.y ?? 0.5),
          z: Number(raw.z ?? 10),
          ry: Number(raw.ry || 0),
          animState,
          partyCode: partyCodeStr,
        });

        const emoteId = typeof raw.lastEmote === 'string' ? raw.lastEmote.trim() : '';
        const atMs = Number(raw.lastEmoteAtMs || 0);
        if (emoteId && atMs > 0 && now - atMs <= 9000) {
          latestEmotes.push({ userId, emoteId, atMs });
        }
      }

      onUpdate({ players, latestEmotes });
    },
    (error) => {
      captureFirestoreContext(error, OperationType.LIST, `mp_presence(${safeSlug})`);
      onError?.(error);
    },
  );
}

/**
 * Live directory subscription across all 12 islands using two <=6-item `in` listeners.
 * Eliminates polling and avoids any >10-item `in` rule evaluation limits.
 */
export function subscribeAllIslandsDirectory(
  onUpdate: (snapshot: IslandDirectorySnapshot) => void,
  onError?: (err: unknown) => void,
): () => void {
  const chunkDocs = new Map<
    number,
    Array<{
      id: string;
      data: () => Record<string, unknown>;
      metadata: { hasPendingWrites: boolean };
    }>
  >();

  const emitMerged = () => {
    const allDocs: Array<{
      id: string;
      data: () => Record<string, unknown>;
      metadata: { hasPendingWrites: boolean };
    }> = [];
    for (const list of chunkDocs.values()) {
      allDocs.push(...list);
    }
    onUpdate(buildDirectoryFromDocs(allDocs, Date.now(), auth.currentUser?.uid));
  };

  const unsubs = ISLAND_QUERY_CHUNKS.map((chunk, idx) => {
    const q = query(
      collection(db, 'mp_presence'),
      where('islandSlug', 'in', chunk),
      limit(60),
    );
    return onSnapshot(
      q,
      (snap) => {
        chunkDocs.set(idx, snap.docs);
        emitMerged();
      },
      (error) => {
        captureFirestoreContext(error, OperationType.LIST, `mp_presence(chunk-${idx})`);
        onError?.(error);
      },
    );
  });

  // Periodic local re-evaluation so expired docs drop off without extra Firestore reads
  const pruneTimer = setInterval(emitMerged, 30000);

  return () => {
    clearInterval(pruneTimer);
    for (const unsub of unsubs) unsub();
  };
}

export async function fetchMpIslandDirectory(): Promise<IslandDirectorySnapshot> {
  const counts: Record<string, number> = {};
  const playersByIsland: Record<string, IslandDirectoryPlayer[]> = {};
  for (const slug of ALLOWED_ISLAND_LIST) {
    counts[slug] = 0;
    playersByIsland[slug] = [];
  }

  let fbUser = auth.currentUser;
  if (!hasFirebaseMpAuth(fbUser)) {
    try {
      await auth.authStateReady();
      fbUser = auth.currentUser;
    } catch {
      // ignore
    }
  }
  if (!hasFirebaseMpAuth(fbUser)) {
    return { counts, playersByIsland, totalOnline: 0 };
  }

  try {
    const snaps = await Promise.all(
      ISLAND_QUERY_CHUNKS.map((chunk) =>
        getDocs(
          query(collection(db, 'mp_presence'), where('islandSlug', 'in', chunk), limit(60)),
        ),
      ),
    );
    const allDocs = snaps.flatMap((s) => s.docs);
    return buildDirectoryFromDocs(allDocs, Date.now(), auth.currentUser?.uid);
  } catch (error) {
    captureFirestoreContext(error, OperationType.LIST, 'mp_presence');
    // Fallback to per-island equality queries if batched `in` query is rejected
    try {
      const snaps = await Promise.all(
        ALLOWED_ISLAND_LIST.map((slug) =>
          getDocs(
            query(collection(db, 'mp_presence'), where('islandSlug', '==', slug), limit(25)),
          ),
        ),
      );
      const allDocs = snaps.flatMap((s) => s.docs);
      return buildDirectoryFromDocs(allDocs, Date.now(), auth.currentUser?.uid);
    } catch (fallbackErr) {
      captureFirestoreContext(fallbackErr, OperationType.LIST, 'mp_presence(fallback)');
      const msg = fallbackErr instanceof Error ? fallbackErr.message : 'Gagal membaca daftar pemain online.';
      return { counts, playersByIsland, totalOnline: 0, error: msg };
    }
  }
}

export async function fetchMpIslandCounts(): Promise<Record<string, number>> {
  const dir = await fetchMpIslandDirectory();
  return dir.counts;
}

function generatePartyCode(): string {
  const num = 100 + Math.floor(Math.random() * 900);
  return `TIM-${num}`;
}

export async function createMpParty(islandSlug: string): Promise<string> {
  const { user: fbUser, anonDisabled } = await getSignedInMpUser(true);
  if (!fbUser) {
    throw new Error(
      anonDisabled
        ? 'Login Anonim di Firebase belum diaktifkan. Aktifkan "Anonymous" di Firebase Authentication > Sign-in method agar akun tanpa Google bisa membuat kode kelompok.'
        : 'Sesi Firebase belum aktif. Periksa koneksi internet Anda lalu coba lagi.',
    );
  }
  const safeSlug = sanitizeMpIslandSlug(islandSlug);

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generatePartyCode();
    const partyRef = doc(db, 'mp_parties', code);
    try {
      const existing = await getDoc(partyRef);
      if (existing.exists()) continue;

      await setDoc(partyRef, {
        code,
        islandSlug: safeSlug,
        leaderUid: fbUser.uid,
        memberUids: [fbUser.uid],
        inviteQuestTitle: '',
        inviteFromName: '',
        inviteSeq: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return code;
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('already exists') || msg.includes('permission')) {
        // Collision on pre-existing code triggers permission denied on update vs create; retry new code first
        if (attempt < 4 && !msg.includes('unauthenticated')) {
          continue;
        }
      }
      captureFirestoreContext(error, OperationType.CREATE, `mp_parties/${code}`);
      throw new Error('Gagal membuat kode kelompok belajar di Firestore. Coba lagi.');
    }
  }
  throw new Error('Gagal membuat kode kelompok unik. Silakan coba lagi.');
}

export async function joinMpParty(
  rawCode: string,
): Promise<{ code: string; islandSlug: string }> {
  const { user: fbUser, anonDisabled } = await getSignedInMpUser(true);
  if (!fbUser) {
    throw new Error(
      anonDisabled
        ? 'Login Anonim di Firebase belum diaktifkan. Aktifkan "Anonymous" di Firebase Authentication > Sign-in method agar akun tanpa Google bisa bergabung ke kelompok.'
        : 'Sesi Firebase belum aktif. Periksa koneksi internet Anda lalu coba lagi.',
    );
  }
  const code = String(rawCode || '').trim().toUpperCase();
  if (!/^TIM-[0-9]{3}$/.test(code)) {
    throw new Error('Format kode harus TIM-XXX (contoh: TIM-123).');
  }
  const partyRef = doc(db, 'mp_parties', code);
  try {
    const snap = await getDoc(partyRef);
    if (!snap.exists()) {
      throw new Error(`Kode kelompok ${code} tidak ditemukan atau sudah bubar.`);
    }
    const data = snap.data();
    const partyIsland = sanitizeMpIslandSlug(String(data.islandSlug || 'smile-central'));
    const members = Array.isArray(data.memberUids)
      ? data.memberUids.map((v) => String(v))
      : [];
    if (members.includes(fbUser.uid)) {
      return { code, islandSlug: partyIsland };
    }
    if (members.length >= 4) {
      throw new Error('Kelompok sudah penuh (maksimal 4 pemain).');
    }
    await updateDoc(partyRef, {
      memberUids: [...members, fbUser.uid],
      updatedAt: serverTimestamp(),
    });
    return { code, islandSlug: partyIsland };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('TIM-') ||
        error.message.includes('penuh') ||
        error.message.includes('ditemukan'))
    ) {
      throw error;
    }
    captureFirestoreContext(error, OperationType.UPDATE, `mp_parties/${code}`);
    throw new Error('Gagal bergabung ke kelompok belajar. Periksa kode dan coba lagi.');
  }
}

export async function leaveMpParty(code: string): Promise<void> {
  const { user: fbUser } = await getSignedInMpUser(false);
  if (!fbUser || !code) return;
  const normalized = code.trim().toUpperCase();
  if (!/^TIM-[0-9]{3}$/.test(normalized)) return;

  const partyRef = doc(db, 'mp_parties', normalized);
  try {
    const snap = await getDoc(partyRef);
    if (!snap.exists()) return;
    const data = snap.data();
    const members = Array.isArray(data.memberUids)
      ? data.memberUids.map((v) => String(v))
      : [];
    if (!members.includes(fbUser.uid)) return;
    const remaining = members.filter((m) => m !== fbUser.uid);
    if (remaining.length === 0) {
      await deleteDoc(partyRef);
    } else {
      await updateDoc(partyRef, {
        memberUids: remaining,
        leaderUid: remaining[0],
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    captureFirestoreContext(error, OperationType.UPDATE, `mp_parties/${normalized}`);
  }
}

export async function sendMpPartyChallenge(
  code: string,
  questTitle: string,
  fromName: string,
  islandSlug: string,
): Promise<boolean> {
  const { user: fbUser } = await getSignedInMpUser(false);
  if (!fbUser || !code) return false;
  const normalized = code.trim().toUpperCase();
  if (!/^TIM-[0-9]{3}$/.test(normalized)) return false;

  const partyRef = doc(db, 'mp_parties', normalized);
  const safeQuest = String(questTitle || 'Tantangan Pulau').trim().slice(0, 80) || 'Tantangan Pulau';
  const safeFrom = String(fromName || 'Teman').trim().slice(0, 60) || 'Teman';
  const safeIsland = sanitizeMpIslandSlug(islandSlug);

  try {
    await updateDoc(partyRef, {
      inviteQuestTitle: safeQuest,
      inviteFromName: safeFrom,
      inviteSeq: increment(1),
      islandSlug: safeIsland,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    captureFirestoreContext(error, OperationType.UPDATE, `mp_parties/${normalized}`);
    return false;
  }
}

export function subscribeMpParty(
  partyCode: string,
  myUid: string,
  onPartyChange: (party: PartyState | null) => void,
  onChallengeInvite: (invite: { fromName: string; questTitle: string; islandSlug: string }) => void,
): () => void {
  const normalized = partyCode.trim().toUpperCase();
  if (!/^TIM-[0-9]{3}$/.test(normalized)) {
    onPartyChange(null);
    return () => {};
  }

  let active = true;
  let lastInviteSeq: number | null = null;
  let latestMemberUids: string[] = [];
  let latestPartyIsland = 'smile-central';

  type MemberMeta = {
    userId: number;
    characterName: string;
    level: number;
    islandSlug?: string;
    isOnline?: boolean;
  };
  const profileCache = new Map<string, MemberMeta>();
  const memberUnsubs = new Map<string, () => void>();

  const emitParty = () => {
    if (!active || latestMemberUids.length === 0) return;
    const members = latestMemberUids.map((u) => {
      const cached = profileCache.get(u);
      return (
        cached || {
          userId: computeStableSlotId(u),
          characterName: 'Teman Tim',
          level: 1,
          isOnline: false,
        }
      );
    });
    onPartyChange({
      code: normalized,
      islandSlug: latestPartyIsland,
      memberIds: members.map((m) => m.userId),
      members,
    });
  };

  const syncMemberSubscriptions = (uids: string[]) => {
    const targetSet = new Set(uids);
    for (const [u, unsubMember] of memberUnsubs.entries()) {
      if (!targetSet.has(u)) {
        unsubMember();
        memberUnsubs.delete(u);
      }
    }
    for (const u of uids) {
      if (memberUnsubs.has(u)) continue;
      const unsubMember = onSnapshot(
        doc(db, 'mp_presence', u),
        (pSnap) => {
          if (!active) return;
          if (pSnap.exists()) {
            const pData = pSnap.data();
            const now = Date.now();
            if (u === myUid && pData.updatedAt instanceof Timestamp && !pSnap.metadata.hasPendingWrites) {
              serverClockOffsetMs = now - pData.updatedAt.toMillis();
            }
            const online =
              u === myUid ||
              isPresenceFresh(pData.updatedAt, now, pSnap.metadata.hasPendingWrites);
            profileCache.set(u, {
              userId: Number(pData.slotId || computeStableSlotId(u)),
              characterName: String(pData.characterName || 'Siswa'),
              level: Number(pData.level || 1),
              islandSlug: sanitizeMpIslandSlug(String(pData.islandSlug || latestPartyIsland)),
              isOnline: online,
            });
          } else {
            profileCache.set(u, {
              userId: computeStableSlotId(u),
              characterName: 'Teman Tim',
              level: 1,
              isOnline: false,
            });
          }
          emitParty();
        },
        () => {
          if (!active) return;
          if (!profileCache.has(u)) {
            profileCache.set(u, {
              userId: computeStableSlotId(u),
              characterName: 'Teman Tim',
              level: 1,
              isOnline: false,
            });
            emitParty();
          }
        },
      );
      memberUnsubs.set(u, unsubMember);
    }
  };

  const unsub = onSnapshot(
    doc(db, 'mp_parties', normalized),
    (snap) => {
      if (!active) return;
      if (!snap.exists()) {
        latestMemberUids = [];
        syncMemberSubscriptions([]);
        onPartyChange(null);
        return;
      }
      const raw = snap.data();
      const memberUids = Array.isArray(raw.memberUids)
        ? raw.memberUids.map((v) => String(v))
        : [];
      if (!memberUids.includes(myUid)) {
        latestMemberUids = [];
        syncMemberSubscriptions([]);
        onPartyChange(null);
        return;
      }

      latestMemberUids = memberUids;
      latestPartyIsland = sanitizeMpIslandSlug(String(raw.islandSlug || 'smile-central'));

      const seq = Number(raw.inviteSeq || 0);
      if (lastInviteSeq === null) {
        lastInviteSeq = seq;
      } else if (seq > lastInviteSeq) {
        lastInviteSeq = seq;
        const title = String(raw.inviteQuestTitle || '').trim();
        const fromName = String(raw.inviteFromName || 'Teman').trim();
        const inviteIsland = latestPartyIsland;
        if (title) {
          onChallengeInvite({ fromName, questTitle: title, islandSlug: inviteIsland });
        }
      }

      syncMemberSubscriptions(memberUids);
      emitParty();
    },
    (error) => {
      captureFirestoreContext(error, OperationType.GET, `mp_parties/${normalized}`);
    },
  );

  return () => {
    active = false;
    unsub();
    for (const unsubMember of memberUnsubs.values()) {
      unsubMember();
    }
    memberUnsubs.clear();
  };
}

export async function saveFirestorePlayerSave(
  user: UserProfile,
  completedStationsByIsland: Record<string, string[]>,
): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseMpAuth(fbUser) || !fbUser) {
    return false;
  }
  const safeStations: Record<string, string[]> = {};
  for (const [slug, list] of Object.entries(completedStationsByIsland || {}).slice(0, 20)) {
    if (!ALLOWED_ISLANDS.has(slug) || !Array.isArray(list)) continue;
    safeStations[slug] = list.slice(0, 24).map((s) => String(s).slice(0, 32));
  }
  const payload = {
    uid: fbUser.uid,
    displayName: String(user.displayName || 'Petualang').trim().slice(0, 60) || 'Petualang',
    gradeLevel: Math.round(clamp(user.gradeLevel, 1, 12)),
    currentIsland: sanitizeMpIslandSlug(user.currentIsland),
    xp: Math.round(clamp(user.xp, 0, 10000000)),
    coins: Math.round(clamp(user.coins, 0, 10000000)),
    level: Math.round(clamp(user.level, 1, 20)),
    hearts: Math.round(clamp(user.hearts, 0, 20) * 2) / 2,
    collectedKeys: Array.isArray(user.collectedKeys)
      ? user.collectedKeys.slice(0, 30).map((v) => String(v).slice(0, 40))
      : [],
    badges: Array.isArray(user.badges)
      ? user.badges.slice(0, 50).map((v) => String(v).slice(0, 40))
      : [],
    unlockedAccessories: Array.isArray(user.unlockedAccessories)
      ? user.unlockedAccessories.slice(0, 30).map((v) => String(v).slice(0, 40))
      : ['none', 'backpack', 'glasses'],
    avatarConfig: sanitizeAvatarForMp(user.avatarConfig),
    completedStationsByIsland: safeStations,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'player_saves', fbUser.uid), payload);
    return true;
  } catch (error) {
    captureFirestoreContext(error, OperationType.WRITE, `player_saves/${fbUser.uid}`);
    return false;
  }
}

export async function loadFirestorePlayerSave(): Promise<{
  xp?: number;
  coins?: number;
  level?: number;
  hearts?: number;
  currentIsland?: string;
  collectedKeys?: string[];
  badges?: string[];
  unlockedAccessories?: string[];
  avatarConfig?: AvatarConfig | null;
  completedStationsByIsland?: Record<string, string[]>;
} | null> {
  const fbUser = auth.currentUser;
  if (!hasFirebaseMpAuth(fbUser) || !fbUser) {
    return null;
  }
  try {
    const snap = await getDoc(doc(db, 'player_saves', fbUser.uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      xp: typeof d.xp === 'number' ? d.xp : undefined,
      coins: typeof d.coins === 'number' ? d.coins : undefined,
      level: typeof d.level === 'number' ? d.level : undefined,
      hearts: typeof d.hearts === 'number' ? d.hearts : undefined,
      currentIsland: typeof d.currentIsland === 'string' ? d.currentIsland : undefined,
      collectedKeys: Array.isArray(d.collectedKeys) ? d.collectedKeys.map(String) : undefined,
      badges: Array.isArray(d.badges) ? d.badges.map(String) : undefined,
      unlockedAccessories: Array.isArray(d.unlockedAccessories)
        ? d.unlockedAccessories.map(String)
        : undefined,
      avatarConfig: (d.avatarConfig as AvatarConfig | null) ?? undefined,
      completedStationsByIsland:
        d.completedStationsByIsland && typeof d.completedStationsByIsland === 'object'
          ? (d.completedStationsByIsland as Record<string, string[]>)
          : undefined,
    };
  } catch {
    return null;
  }
}
