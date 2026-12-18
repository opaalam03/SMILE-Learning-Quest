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
import type { AvatarConfig, PartyState, RoomPlayer } from '../types/game';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export const FIRESTORE_MP_MAX_PLAYERS = 20;
const STALE_PRESENCE_MS = 28000;

const ALLOWED_ISLANDS = new Set<string>([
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
]);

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

async function getVerifiedGoogleUser() {
  try {
    await auth.authStateReady();
  } catch {
    // ignore
  }
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    return null;
  }
  return fbUser;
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
  if (!fbUser || !fbUser.emailVerified || fbUser.uid !== input.uid) {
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
  if (!fbUser || !fbUser.emailVerified || fbUser.uid !== uid) return;
  try {
    await deleteDoc(doc(db, 'mp_presence', uid));
  } catch {
    // Best-effort cleanup on unmount/logout; stale filter cleans up after 28s
  }
}

export interface LivePresenceSnapshot {
  players: RoomPlayer[];
  latestEmotes: Array<{ userId: number; emoteId: string; atMs: number }>;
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

      for (const docSnap of snap.docs) {
        const raw = docSnap.data();
        const updatedRaw = raw.updatedAt;
        const updatedAtMs =
          updatedRaw instanceof Timestamp
            ? updatedRaw.toMillis()
            : snap.metadata.hasPendingWrites
              ? now
              : now;
        if (updatedRaw instanceof Timestamp && now - updatedAtMs > STALE_PRESENCE_MS) {
          continue;
        }
        const userId = Number(raw.slotId);
        if (!Number.isFinite(userId) || userId <= 0) continue;

        const pSlug = sanitizeMpIslandSlug(String(raw.islandSlug || safeSlug));
        const animRaw = raw.animState;
        const animState: RoomPlayer['animState'] =
          animRaw === 'walk' || animRaw === 'run' || animRaw === 'jump' ? animRaw : 'idle';
        const partyCodeStr = typeof raw.partyCode === 'string' && raw.partyCode ? raw.partyCode : null;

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

export async function fetchMpIslandCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const slug of ALLOWED_ISLANDS) counts[slug] = 0;

  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return counts;

  try {
    const snap = await getDocs(query(collection(db, 'mp_presence'), limit(80)));
    const now = Date.now();
    for (const d of snap.docs) {
      const raw = d.data();
      const updatedRaw = raw.updatedAt;
      if (updatedRaw instanceof Timestamp && now - updatedRaw.toMillis() > STALE_PRESENCE_MS) {
        continue;
      }
      const slug = sanitizeMpIslandSlug(String(raw.islandSlug || 'smile-central'));
      counts[slug] = (counts[slug] || 0) + 1;
    }
    return counts;
  } catch (error) {
    captureFirestoreContext(error, OperationType.LIST, 'mp_presence');
    return counts;
  }
}

function generatePartyCode(): string {
  const num = 100 + Math.floor(Math.random() * 900);
  return `TIM-${num}`;
}

export async function createMpParty(islandSlug: string): Promise<string> {
  const fbUser = await getVerifiedGoogleUser();
  if (!fbUser) {
    throw new Error('Silakan masuk dengan akun Google terverifikasi untuk membuat kelompok.');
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

export async function joinMpParty(rawCode: string): Promise<string> {
  const fbUser = await getVerifiedGoogleUser();
  if (!fbUser) {
    throw new Error('Silakan masuk dengan akun Google terverifikasi untuk bergabung kelompok.');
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
    const members = Array.isArray(data.memberUids)
      ? data.memberUids.map((v) => String(v))
      : [];
    if (members.includes(fbUser.uid)) {
      return code;
    }
    if (members.length >= 4) {
      throw new Error('Kelompok sudah penuh (maksimal 4 pemain).');
    }
    await updateDoc(partyRef, {
      memberUids: [...members, fbUser.uid],
      updatedAt: serverTimestamp(),
    });
    return code;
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
  const fbUser = await getVerifiedGoogleUser();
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
  const fbUser = await getVerifiedGoogleUser();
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
  const profileCache = new Map<string, { userId: number; characterName: string; level: number }>();

  const unsub = onSnapshot(
    doc(db, 'mp_parties', normalized),
    async (snap) => {
      if (!active) return;
      if (!snap.exists()) {
        onPartyChange(null);
        return;
      }
      const raw = snap.data();
      const memberUids = Array.isArray(raw.memberUids)
        ? raw.memberUids.map((v) => String(v))
        : [];
      if (!memberUids.includes(myUid)) {
        onPartyChange(null);
        return;
      }

      const seq = Number(raw.inviteSeq || 0);
      if (lastInviteSeq === null) {
        lastInviteSeq = seq;
      } else if (seq > lastInviteSeq) {
        lastInviteSeq = seq;
        const title = String(raw.inviteQuestTitle || '').trim();
        const fromName = String(raw.inviteFromName || 'Teman').trim();
        const inviteIsland = sanitizeMpIslandSlug(String(raw.islandSlug || 'smile-central'));
        if (title) {
          onChallengeInvite({ fromName, questTitle: title, islandSlug: inviteIsland });
        }
      }

      const missingUids = memberUids.filter((u) => !profileCache.has(u));
      if (missingUids.length > 0) {
        await Promise.all(
          missingUids.map(async (u) => {
            try {
              const pSnap = await getDoc(doc(db, 'mp_presence', u));
              if (pSnap.exists()) {
                const pData = pSnap.data();
                profileCache.set(u, {
                  userId: Number(pData.slotId || computeStableSlotId(u)),
                  characterName: String(pData.characterName || 'Siswa'),
                  level: Number(pData.level || 1),
                });
              } else {
                profileCache.set(u, {
                  userId: computeStableSlotId(u),
                  characterName: 'Teman Tim',
                  level: 1,
                });
              }
            } catch {
              profileCache.set(u, {
                userId: computeStableSlotId(u),
                characterName: 'Teman Tim',
                level: 1,
              });
            }
          }),
        );
      }

      if (!active) return;

      const members = memberUids.map((u) => {
        const cached = profileCache.get(u);
        return (
          cached || {
            userId: computeStableSlotId(u),
            characterName: 'Teman Tim',
            level: 1,
          }
        );
      });

      onPartyChange({
        code: normalized,
        islandSlug: sanitizeMpIslandSlug(String(raw.islandSlug || 'smile-central')),
        memberIds: members.map((m) => m.userId),
        members,
      });
    },
    (error) => {
      captureFirestoreContext(error, OperationType.GET, `mp_parties/${normalized}`);
    },
  );

  return () => {
    active = false;
    unsub();
  };
}
