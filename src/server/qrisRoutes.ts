import crypto from 'node:crypto';
import type { Express, NextFunction, Response } from 'express';
import { eq, or, sql } from 'drizzle-orm';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { db, hasSqlConfig, isDatabaseConnectionError } from '../db/index.ts';
import { gameConfig, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  authenticateToken,
  isLikelyFirebaseJwt,
  requireAuth,
  requireRole,
  sanitizeUser,
  type AuthRequest,
} from './auth.ts';

const redeemAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRedeemRateLimit(key: string, maxAttempts = 8, windowMs = 5 * 60_000): boolean {
  const now = Date.now();
  if (redeemAttempts.size > 500) {
    for (const [k, v] of redeemAttempts.entries()) {
      if (now >= v.resetAt) redeemAttempts.delete(k);
    }
  }
  const entry = redeemAttempts.get(key);
  if (!entry || now >= entry.resetAt) {
    redeemAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) return false;
  entry.count += 1;
  return true;
}

// Serialize concurrent QRIS code/report mutations across requests and serverless instances
const QRIS_ADVISORY_LOCK_KEY = 72491043;
let qrisLocalQueue: Promise<void> = Promise.resolve();

async function withQrisLock<T>(
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = qrisLocalQueue;
  qrisLocalQueue = prev.then(() => gate);
  await prev;
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${QRIS_ADVISORY_LOCK_KEY})`);
      return await fn(tx);
    });
  } finally {
    release();
  }
}

async function verifyFirestoreUserUnlock(
  idToken: string,
  expectedUid: string,
  expectedCode: string,
): Promise<boolean> {
  if (!isLikelyFirebaseJwt(idToken) || !firebaseConfig?.projectId || !firebaseConfig?.firestoreDatabaseId) {
    return false;
  }
  try {
    const projectId = encodeURIComponent(firebaseConfig.projectId);
    const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId);
    const uid = encodeURIComponent(expectedUid);
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/user_unlocks/${uid}`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return false;
    const doc = (await resp.json()) as {
      fields?: {
        premiumLevelUnlocked?: { booleanValue?: boolean };
        activatedCode?: { stringValue?: string };
      };
    };
    const unlocked = doc.fields?.premiumLevelUnlocked?.booleanValue === true;
    const activatedCode = String(doc.fields?.activatedCode?.stringValue || '').trim().toUpperCase();
    return unlocked && activatedCode === expectedCode;
  } catch {
    return false;
  }
}

function requireSqlDb(_req: AuthRequest, res: Response, next: NextFunction) {
  if (!hasSqlConfig()) {
    return res.status(503).json({
      error: 'Database server belum terhubung. Gunakan koneksi Firebase langsung.',
      dbConfigured: false,
    });
  }
  next();
}

interface QrisSettingsServer {
  danaAccountName: string;
  danaNumber: string;
  nominalText: string;
  nominalAmount: number;
  masterWaNumber: string;
  qrisImageDataUrl: string;
  updatedAt: string;
  updatedBy: string;
}

interface TopupCodeServer {
  code: string;
  nominal: number;
  label: string;
  status: 'unused' | 'assigned' | 'active';
  assignedToName: string;
  assignedToWa: string;
  reportId: string;
  redeemedByUid: string;
  redeemedByEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface TopupReportServer {
  id: string;
  uid: string;
  altUid?: string;
  senderName: string;
  senderEmail: string;
  studentSlot: string;
  waNumber: string;
  note?: string;
  baseNominal: number;
  uniqueNominal: number;
  status: 'pending' | 'ready_to_send' | 'active' | 'rejected';
  assignedCode: string;
  waSent: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

function normalizeWaServer(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

const DEFAULT_QRIS_SETTINGS: QrisSettingsServer = {
  danaAccountName: 'Admin SMILE Learning Quest',
  danaNumber: '+6285117662883',
  nominalText: 'Rp 30.000 (Akses Permanen Seluruh Level 4–10)',
  nominalAmount: 30000,
  masterWaNumber: '+6285117662883',
  qrisImageDataUrl: '',
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
};

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createRandomSmlCode(): string {
  const bytes = crypto.randomBytes(9);
  const seg = (offset: number) => {
    let out = '';
    for (let i = 0; i < 3; i++) {
      out += CODE_ALPHABET[bytes[offset + i] % CODE_ALPHABET.length];
    }
    return out;
  };
  return `SML-${seg(0)}-${seg(3)}-${seg(6)}`;
}

function extractLast3Digits(wa: string): number {
  const digits = wa.replace(/\D/g, '');
  if (digits.length >= 3) {
    const val = Number(digits.slice(-3));
    if (Number.isFinite(val) && val > 0) return val;
    return 100;
  }
  return 789;
}

async function getConfigJson<T>(key: string, fallback: T): Promise<T> {
  if (!hasSqlConfig()) return fallback;
  const rows = await db.select().from(gameConfig).where(eq(gameConfig.key, key)).limit(1);
  if (!rows[0]?.value) return fallback;
  return rows[0].value as T;
}

async function setConfigJson(key: string, value: Record<string, unknown>): Promise<void> {
  if (!hasSqlConfig()) return;
  await db
    .insert(gameConfig)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: gameConfig.key,
      set: { value, updatedAt: new Date() },
    });
}

async function getStoredQrisSettings(): Promise<QrisSettingsServer> {
  const stored = await getConfigJson<Partial<QrisSettingsServer>>('qris_settings', {});
  return {
    danaAccountName:
      typeof stored.danaAccountName === 'string' && stored.danaAccountName.trim()
        ? stored.danaAccountName
        : DEFAULT_QRIS_SETTINGS.danaAccountName,
    danaNumber:
      typeof stored.danaNumber === 'string' && stored.danaNumber.trim()
        ? stored.danaNumber
        : DEFAULT_QRIS_SETTINGS.danaNumber,
    nominalText:
      typeof stored.nominalText === 'string' && stored.nominalText.trim()
        ? stored.nominalText
        : DEFAULT_QRIS_SETTINGS.nominalText,
    nominalAmount:
      typeof stored.nominalAmount === 'number' && Number.isFinite(stored.nominalAmount)
        ? Math.max(1000, Math.round(stored.nominalAmount))
        : DEFAULT_QRIS_SETTINGS.nominalAmount,
    masterWaNumber:
      typeof stored.masterWaNumber === 'string' && stored.masterWaNumber.trim()
        ? stored.masterWaNumber
        : DEFAULT_QRIS_SETTINGS.masterWaNumber,
    qrisImageDataUrl:
      typeof stored.qrisImageDataUrl === 'string' ? stored.qrisImageDataUrl : '',
    updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : DEFAULT_QRIS_SETTINGS.updatedAt,
    updatedBy: typeof stored.updatedBy === 'string' ? stored.updatedBy : 'system',
  };
}

type QrisTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function getConfigJsonTx<T>(tx: QrisTx, key: string, fallback: T): Promise<T> {
  const rows = await tx.select().from(gameConfig).where(eq(gameConfig.key, key)).limit(1);
  if (!rows[0]?.value) return fallback;
  return rows[0].value as T;
}

async function setConfigJsonTx(tx: QrisTx, key: string, value: Record<string, unknown>): Promise<void> {
  await tx
    .insert(gameConfig)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: gameConfig.key,
      set: { value, updatedAt: new Date() },
    });
}

async function getStoredCodes(tx?: QrisTx): Promise<TopupCodeServer[]> {
  const data = tx
    ? await getConfigJsonTx<{ items?: TopupCodeServer[] }>(tx, 'qris_codes', { items: [] })
    : await getConfigJson<{ items?: TopupCodeServer[] }>('qris_codes', { items: [] });
  return Array.isArray(data.items) ? data.items : [];
}

async function saveStoredCodes(items: TopupCodeServer[], tx?: QrisTx): Promise<void> {
  if (tx) {
    await setConfigJsonTx(tx, 'qris_codes', { items: items.slice(0, 1000) });
  } else {
    await setConfigJson('qris_codes', { items: items.slice(0, 1000) });
  }
}

async function getStoredReports(tx?: QrisTx): Promise<TopupReportServer[]> {
  const data = tx
    ? await getConfigJsonTx<{ items?: TopupReportServer[] }>(tx, 'qris_reports', { items: [] })
    : await getConfigJson<{ items?: TopupReportServer[] }>('qris_reports', { items: [] });
  return Array.isArray(data.items) ? data.items : [];
}

async function saveStoredReports(items: TopupReportServer[], tx?: QrisTx): Promise<void> {
  if (tx) {
    await setConfigJsonTx(tx, 'qris_reports', { items: items.slice(0, 500) });
  } else {
    await setConfigJson('qris_reports', { items: items.slice(0, 500) });
  }
}

const CODE_STATUS_RANK: Record<TopupCodeServer['status'], number> = {
  unused: 1,
  assigned: 2,
  active: 3,
};

const REPORT_STATUS_RANK: Record<TopupReportServer['status'], number> = {
  pending: 1,
  rejected: 2,
  ready_to_send: 3,
  active: 4,
};

function mergeServerCodes(existing: TopupCodeServer[], incoming: TopupCodeServer[]): TopupCodeServer[] {
  const byCode = new Map<string, TopupCodeServer>();
  for (const item of existing) {
    if (item?.code) byCode.set(item.code, item);
  }
  for (const item of incoming) {
    if (!item?.code) continue;
    const prev = byCode.get(item.code);
    if (!prev) {
      byCode.set(item.code, item);
      continue;
    }
    const prevRank = CODE_STATUS_RANK[prev.status] || 0;
    const nextRank = CODE_STATUS_RANK[item.status] || 0;
    const useIncoming =
      nextRank > prevRank ||
      (nextRank === prevRank && (item.updatedAtMs || 0) >= (prev.updatedAtMs || 0));
    const winner = useIncoming ? item : prev;
    const loser = useIncoming ? prev : item;
    byCode.set(item.code, {
      ...winner,
      assignedToName: winner.assignedToName || loser.assignedToName || '',
      assignedToWa: winner.assignedToWa || loser.assignedToWa || '',
      reportId: winner.reportId || loser.reportId || '',
      redeemedByUid: winner.redeemedByUid || loser.redeemedByUid || '',
      redeemedByEmail: winner.redeemedByEmail || loser.redeemedByEmail || '',
      createdAtMs: Math.min(prev.createdAtMs || Date.now(), item.createdAtMs || Date.now()),
      updatedAtMs: Math.max(prev.updatedAtMs || 0, item.updatedAtMs || 0),
    });
  }
  return Array.from(byCode.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

function mergeServerReports(
  existing: TopupReportServer[],
  incoming: TopupReportServer[],
  codes: TopupCodeServer[] = [],
): TopupReportServer[] {
  const activeCodeSet = new Set(codes.filter((c) => c.status === 'active').map((c) => c.code));
  const byId = new Map<string, TopupReportServer>();
  for (const item of existing) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (!item?.id) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
      continue;
    }
    const prevRank = REPORT_STATUS_RANK[prev.status] || 0;
    const nextRank = REPORT_STATUS_RANK[item.status] || 0;
    const useIncoming =
      nextRank > prevRank ||
      (nextRank === prevRank && (item.updatedAtMs || 0) >= (prev.updatedAtMs || 0));
    const winner = useIncoming ? item : prev;
    const loser = useIncoming ? prev : item;
    byId.set(item.id, {
      ...winner,
      assignedCode: winner.assignedCode || loser.assignedCode || '',
      waSent: Boolean(winner.waSent || loser.waSent),
      createdAtMs: Math.min(prev.createdAtMs || Date.now(), item.createdAtMs || Date.now()),
      updatedAtMs: Math.max(prev.updatedAtMs || 0, item.updatedAtMs || 0),
    });
  }
  return Array.from(byId.values())
    .map((rep) =>
      rep.assignedCode && activeCodeSet.has(rep.assignedCode) && rep.status !== 'active'
        ? { ...rep, status: 'active' as const }
        : rep,
    )
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export function registerQrisRoutes(app: Express) {
  // Public-authenticated QRIS configuration for players
  app.get('/api/qris/public', async (req: AuthRequest, res) => {
    try {
      if (!hasSqlConfig()) {
        return res.json({
          settings: DEFAULT_QRIS_SETTINGS,
          premiumUnlocked: false,
          activatedCode: '',
          activatedAt: '',
          dbConfigured: false,
        });
      }
      // Optionally authenticate if token provided
      const settings = await getStoredQrisSettings();
      let premiumUnlocked = false;
      let activatedCode = '';
      let activatedAt = '';

      const authHeader = req.headers.authorization;
      let myReports: Array<{
        id: string;
        uniqueNominal: number;
        status: string;
        assignedCode: string;
        createdAtMs: number;
      }> = [];
      let latestReadyCode = '';

      let authUser: Awaited<ReturnType<typeof authenticateToken>> = null;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        authUser = await authenticateToken(authHeader.slice(7).trim()).catch(() => null);
      }

      if (authUser) {
        premiumUnlocked = authUser.premiumUnlocked;
        if (authUser.premiumUnlocked) {
          const codes = await getStoredCodes();
          const foundCode = codes.find(
            (c) => c.status === 'active' && c.redeemedByUid === authUser.uid,
          );
          if (foundCode) {
            activatedCode = foundCode.code;
            activatedAt = foundCode.updatedAtMs
              ? new Date(foundCode.updatedAtMs).toISOString()
              : '';
          }
        } else {
          const allReports = await getStoredReports();
          const normalizedEmail = (authUser.email || '').trim().toLowerCase();
          // Strictly scope reports to the signed-in user (never match arbitrary ?wa= query params)
          myReports = allReports
            .filter((r) => {
              if (r.uid === authUser.uid || (r.altUid && r.altUid === authUser.uid)) return true;
              if (
                normalizedEmail &&
                !normalizedEmail.endsWith('@smilelearningquest.local') &&
                (r.senderEmail || '').trim().toLowerCase() === normalizedEmail
              ) {
                return true;
              }
              return false;
            })
            .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
            .slice(0, 5)
            .map((r) => ({
              id: r.id,
              uniqueNominal: r.uniqueNominal || r.baseNominal || 30000,
              status: r.status,
              assignedCode: r.assignedCode || '',
              createdAtMs: r.createdAtMs || Date.now(),
            }));
          const ready = myReports.find((r) => r.status === 'ready_to_send' && r.assignedCode);
          if (ready) {
            latestReadyCode = ready.assignedCode;
          }
        }
      } else {
        // Unauthenticated requests only receive public merchant QRIS settings, never user report/code status
        myReports = [];
        latestReadyCode = '';
      }

      res.json({
        settings,
        premiumUnlocked,
        activatedCode,
        activatedAt,
        myReports,
        latestReadyCode,
      });
    } catch (err) {
      console.error('GET /api/qris/public error:', err);
      if (isDatabaseConnectionError(err)) {
        return res.json({
          settings: DEFAULT_QRIS_SETTINGS,
          premiumUnlocked: false,
          activatedCode: '',
          activatedAt: '',
          dbConfigured: false,
        });
      }
      res.status(500).json({ error: 'Gagal memuat pengaturan QRIS Top-Up.' });
    }
  });

  // Player submits "Saya Sudah Transfer" report -> saves to PG & mirrors client reportId
  app.post('/api/qris/report', requireSqlDb, requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const senderName = String(req.body?.senderName || authUser.displayName || '').trim().slice(0, 60);
      const waNumber = String(req.body?.waNumber || '').trim().slice(0, 30);
      const note = String(req.body?.note || '').trim().slice(0, 160);
      const studentSlot = String(req.body?.studentSlot || `Kelas ${authUser.gradeLevel}`).trim().slice(0, 40);
      const rawBodyEmail = String(req.body?.senderEmail || '').trim().toLowerCase().slice(0, 128);
      const authEmailLower = String(authUser.email || '').trim().toLowerCase();
      // Only let classroom synthetic accounts supply a contact email; Google accounts stay locked to their verified email
      const senderEmail = authEmailLower.endsWith('@smilelearningquest.local')
        ? (rawBodyEmail || authEmailLower)
        : authEmailLower;
      const requestedId = String(req.body?.reportId || '').trim().slice(0, 64);

      if (!senderName || waNumber.replace(/\D/g, '').length < 6) {
        return res.status(400).json({
          error: 'Masukkan nama pengirim dan nomor WhatsApp aktif (minimal 6 digit) agar Admin bisa mengirim kode aktivasi.',
        });
      }

      const settings = await getStoredQrisSettings();
      const baseNominal = settings.nominalAmount;
      const uniqueNominal = baseNominal + extractLast3Digits(waNumber);
      const nowMs = Date.now();
      const safeRequestedId = /^[a-zA-Z0-9_-]{8,64}$/.test(requestedId) ? requestedId : '';
      const generatedReportId = `dana_${crypto.randomBytes(6).toString('hex')}_${nowMs}`;
      const effectiveUid = authUser.uid;
      const normWa = normalizeWaServer(waNumber);

      const outcome = await withQrisLock(async (tx) => {
        const existingReports = await getStoredReports(tx);
        const recentPending = existingReports.find((r) => {
          if (r.status !== 'pending' || nowMs - (r.createdAtMs || 0) >= 60_000) return false;
          if (r.uid === effectiveUid || r.altUid === effectiveUid) return true;
          if (
            senderEmail &&
            !senderEmail.endsWith('@smilelearningquest.local') &&
            (r.senderEmail || '').trim().toLowerCase() === senderEmail
          ) {
            return true;
          }
          if (normWa.length >= 8 && normalizeWaServer(r.waNumber) === normWa) return true;
          return false;
        });
        if (recentPending) {
          const waitSec = Math.max(1, Math.ceil((60_000 - (nowMs - (recentPending.createdAtMs || nowMs))) / 1000));
          return { rateLimited: true as const, waitSec };
        }

        // Prevent overwriting another user's or already-processed report ID
        const existingByRequestedId = safeRequestedId
          ? existingReports.find((r) => r.id === safeRequestedId)
          : undefined;
        const reportId =
          safeRequestedId && !existingByRequestedId ? safeRequestedId : generatedReportId;

        const record: TopupReportServer = {
          id: reportId,
          uid: effectiveUid,
          senderName,
          senderEmail,
          studentSlot,
          waNumber,
          note,
          baseNominal,
          uniqueNominal,
          status: 'pending',
          assignedCode: '',
          waSent: false,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };

        await saveStoredReports([record, ...existingReports], tx);
        return { rateLimited: false as const, record };
      });

      if (outcome.rateLimited) {
        return res.status(429).json({
          error: `Permintaan verifikasi Anda baru saja dicatat. Mohon tunggu ${outcome.waitSec} detik sebelum mengirim ulang agar antrean Admin tidak menumpuk.`,
        });
      }

      res.status(201).json({
        report: outcome.record,
        masterWaNumber: settings.masterWaNumber,
        message: 'Konfirmasi transfer berhasil dikirim ke antrean Real-Time Admin.',
      });
    } catch (err) {
      console.error('POST /api/qris/report error:', err);
      res.status(500).json({ error: 'Gagal mengirim konfirmasi transfer QRIS.' });
    }
  });

  // Player redeems single-use SML-XXX-XXX-XXX code -> unlocks Level 4-10 permanently
  app.post('/api/qris/redeem', requireSqlDb, requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const rateKey = `redeem:${authUser.uid}:${req.ip || 'unknown'}`;
      if (!checkRedeemRateLimit(rateKey)) {
        return res.status(429).json({
          error: 'Terlalu banyak percobaan kode aktivasi. Mohon tunggu 5 menit lalu coba lagi.',
        });
      }

      const rawCode = String(req.body?.code || '').trim().toUpperCase();
      if (!/^SML-[A-Z0-9]{3}-[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(rawCode)) {
        return res.status(400).json({
          error: 'Format kode tidak valid. Gunakan format SML-XXX-XXX-XXX dari Admin.',
        });
      }

      const redeemResult = await withQrisLock(async (tx) => {
        const [freshUser] = await tx.select().from(users).where(eq(users.id, authUser.id)).limit(1);
        if (!freshUser) {
          return { status: 404 as const, body: { error: 'Akun pemain tidak ditemukan.' } };
        }
        if ((freshUser.unlockedAccessories || []).includes('premium:level_4_10')) {
          return {
            status: 200 as const,
            body: {
              message: 'Akses penuh Level 4–10 sudah aktif permanen pada akun Anda!',
              user: sanitizeUser(freshUser),
            },
          };
        }

        // Check & update PostgreSQL code store atomically inside advisory lock
        const codes = await getStoredCodes(tx);
        const idx = codes.findIndex((c) => c.code === rawCode);
        if (idx === -1) {
          return {
            status: 404 as const,
            body: {
              error: 'Kode aktivasi tidak ditemukan. Pastikan penulisan SML-XXX-XXX-XXX sudah benar.',
            },
          };
        }
        if (codes[idx].status === 'active') {
          return {
            status: 409 as const,
            body: {
              error: 'Kode aktivasi ini sudah pernah digunakan sebelumnya.',
            },
          };
        }
        const boundEmail = (codes[idx].redeemedByEmail || '').trim().toLowerCase();
        const callerEmail = (authUser.email || '').trim().toLowerCase();
        if (codes[idx].status === 'assigned' && boundEmail && boundEmail !== callerEmail) {
          return {
            status: 403 as const,
            body: {
              error: 'Kode aktivasi ini sudah dialokasikan untuk akun pembeli lain.',
            },
          };
        }

        const nowMs = Date.now();
        const linkedReportId = codes[idx].reportId || '';
        codes[idx] = {
          ...codes[idx],
          status: 'active',
          redeemedByUid: authUser.uid,
          redeemedByEmail: authUser.email,
          updatedAtMs: nowMs,
        };
        await saveStoredCodes(codes, tx);

        // Also mark matching report active in PG
        const reports = await getStoredReports(tx);
        const nextReports = reports.map((r) =>
          r.assignedCode === rawCode || (linkedReportId && r.id === linkedReportId)
            ? { ...r, status: 'active' as const, updatedAtMs: nowMs }
            : r,
        );
        await saveStoredReports(nextReports, tx);

        const nextUnlocked = Array.from(
          new Set([...(freshUser.unlockedAccessories || ['none', 'backpack', 'glasses']), 'premium:level_4_10']),
        );
        const [updatedUser] = await tx
          .update(users)
          .set({ unlockedAccessories: nextUnlocked, lastActiveAt: new Date() })
          .where(eq(users.id, authUser.id))
          .returning();

        return {
          status: 200 as const,
          body: {
            message: 'Selamat! Akses permanen Level 4 sampai Level 10 berhasil dibuka.',
            activatedCode: rawCode,
            user: sanitizeUser(updatedUser),
          },
        };
      });

      return res.status(redeemResult.status).json(redeemResult.body);
    } catch (err) {
      console.error('POST /api/qris/redeem error:', err);
      res.status(500).json({ error: 'Gagal memvalidasi kode aktivasi.' });
    }
  });

  // Sync unlock into PostgreSQL ONLY after verifying ownership against Firestore user_unlocks or an active PG record
  app.post('/api/qris/sync-unlock', requireSqlDb, requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const rawCode = String(req.body?.code || '').trim().toUpperCase();
      if (!/^SML-[A-Z0-9]{3}-[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(rawCode)) {
        return res.status(400).json({ error: 'Kode aktivasi tidak valid.' });
      }

      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const providedIdToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      const firebaseToken = isLikelyFirebaseJwt(bearerToken) ? bearerToken : providedIdToken;

      const codes = await getStoredCodes();
      const idx = codes.findIndex((c) => c.code === rawCode);
      if (idx !== -1 && codes[idx].status === 'active' && codes[idx].redeemedByUid && codes[idx].redeemedByUid !== authUser.uid) {
        return res.status(409).json({ error: 'Kode aktivasi ini sudah digunakan oleh akun lain.' });
      }
      const boundEmail = idx !== -1 ? (codes[idx].redeemedByEmail || '').trim().toLowerCase() : '';
      const callerEmail = (authUser.email || '').trim().toLowerCase();
      if (idx !== -1 && codes[idx].status === 'assigned' && boundEmail && boundEmail !== callerEmail) {
        return res.status(403).json({ error: 'Kode aktivasi ini sudah dialokasikan untuk akun pembeli lain.' });
      }

      // Always verify against Firestore user_unlocks/{uid} unless PG already holds this code redeemed by this user
      const alreadyOwnedInPg =
        idx !== -1 && codes[idx].status === 'active' && codes[idx].redeemedByUid === authUser.uid;
      if (!alreadyOwnedInPg) {
        if (!firebaseToken) {
          return res.status(403).json({
            error: 'Verifikasi Firebase diperlukan untuk menyinkronkan kode aktivasi.',
          });
        }
        let verifiedUid = authUser.uid;
        try {
          const decoded = await adminAuth.verifyIdToken(firebaseToken);
          verifiedUid = decoded.uid;
          if (verifiedUid !== authUser.uid) {
            return res.status(403).json({ error: 'Token Firebase tidak cocok dengan akun yang sedang masuk.' });
          }
        } catch {
          return res.status(401).json({ error: 'Token Firebase tidak valid atau kedaluwarsa.' });
        }
        const firestoreVerified = await verifyFirestoreUserUnlock(firebaseToken, verifiedUid, rawCode);
        if (!firestoreVerified) {
          return res.status(403).json({
            error: 'Status aktivasi kode belum terverifikasi di server Firestore.',
          });
        }
      }

      const [freshUser] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      if (!freshUser) return res.status(404).json({ error: 'Akun tidak ditemukan.' });

      const nextUnlocked = Array.from(
        new Set([...(freshUser.unlockedAccessories || ['none', 'backpack', 'glasses']), 'premium:level_4_10']),
      );
      const [updatedUser] = await db
        .update(users)
        .set({ unlockedAccessories: nextUnlocked, lastActiveAt: new Date() })
        .where(eq(users.id, authUser.id))
        .returning();

      const nowMs = Date.now();
      if (idx !== -1) {
        codes[idx] = {
          ...codes[idx],
          status: 'active',
          redeemedByUid: authUser.uid,
          redeemedByEmail: authUser.email,
          updatedAtMs: nowMs,
        };
        await saveStoredCodes(codes);
      } else {
        codes.unshift({
          code: rawCode,
          nominal: 30000,
          label: 'Aktivasi Firestore Terverifikasi',
          status: 'active',
          assignedToName: authUser.displayName,
          assignedToWa: '',
          reportId: '',
          redeemedByUid: authUser.uid,
          redeemedByEmail: authUser.email,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        });
        await saveStoredCodes(codes);
      }

      res.json({ user: sanitizeUser(updatedUser) });
    } catch (err) {
      console.error('POST /api/qris/sync-unlock error:', err);
      res.status(500).json({ error: 'Gagal menyinkronkan status pembukaan level.' });
    }
  });

  // Admin: Verify Firebase ID Token (admin collection document managed via client SDK + Firestore Rules)
  app.post('/api/admin/firebase/register-admin', requireSqlDb, requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
    try {
      const idToken = String(req.body?.idToken || '').trim();
      if (!isLikelyFirebaseJwt(idToken)) {
        return res.status(400).json({ error: 'Token Google Firebase tidak valid.' });
      }
      const decoded = await adminAuth.verifyIdToken(idToken);
      res.json({ ok: true, uid: decoded.uid, email: decoded.email || '' });
    } catch (err) {
      console.error('Verify Firebase admin token error:', err);
      res.status(401).json({ error: 'Token Google Firebase tidak valid atau kedaluwarsa.' });
    }
  });

  // Admin: Get QRIS settings, codes, and reports snapshot
  app.get('/api/admin/qris/state', requireSqlDb, requireAuth, requireRole('admin'), async (_req, res) => {
    try {
      const settings = await getStoredQrisSettings();
      const codes = await getStoredCodes();
      const reports = await getStoredReports();
      res.json({ settings, codes, reports });
    } catch (err) {
      console.error('GET /api/admin/qris/state error:', err);
      res.status(500).json({ error: 'Gagal memuat pusat QRIS Admin.' });
    }
  });

  // Admin: Save QRIS image & DANA/WA settings
  app.put('/api/admin/qris/settings', requireSqlDb, requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const danaAccountName = String(req.body?.danaAccountName || '').trim().slice(0, 80);
      const danaNumber = String(req.body?.danaNumber || '').trim().slice(0, 40);
      const nominalText = String(req.body?.nominalText || '').trim().slice(0, 120);
      const nominalAmount = Math.max(1000, Math.min(10000000, Math.round(Number(req.body?.nominalAmount || 30000))));
      const masterWaNumber = String(req.body?.masterWaNumber || '').trim().slice(0, 40);
      const qrisImageDataUrl = String(req.body?.qrisImageDataUrl || '');

      if (!danaAccountName || !danaNumber || !masterWaNumber) {
        return res.status(400).json({
          error: 'Nama akun DANA, nomor DANA/Merchant, dan nomor WhatsApp Master Admin wajib diisi.',
        });
      }
      if (qrisImageDataUrl.length > 350000) {
        return res.status(400).json({ error: 'Ukuran gambar QRIS terlalu besar (maksimal ~340KB).' });
      }
      if (
        qrisImageDataUrl &&
        !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(qrisImageDataUrl)
      ) {
        return res.status(400).json({ error: 'Format gambar QRIS harus berupa PNG, JPG, atau WebP.' });
      }

      const nextSettings: QrisSettingsServer = {
        danaAccountName,
        danaNumber,
        nominalText: nominalText || `Rp ${nominalAmount.toLocaleString('id-ID')} (Akses Permanen Seluruh Level 4–10)`,
        nominalAmount,
        masterWaNumber,
        qrisImageDataUrl,
        updatedAt: new Date().toISOString(),
        updatedBy: authUser.uid,
      };

      await setConfigJson('qris_settings', nextSettings as unknown as Record<string, unknown>);

      res.json({ settings: nextSettings, message: 'Gambar QRIS dan pengaturan DANA Admin berhasil disimpan.' });
    } catch (err) {
      console.error('PUT /api/admin/qris/settings error:', err);
      res.status(500).json({ error: 'Gagal menyimpan pengaturan QRIS Admin.' });
    }
  });

  // Admin: Generate batch of permanent SML-XXX-XXX-XXX codes
  app.post('/api/admin/qris/codes/generate', requireSqlDb, requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const count = Math.min(50, Math.max(1, Math.round(Number(req.body?.count || 5))));
      const nominal = Math.max(1000, Math.min(10000000, Math.round(Number(req.body?.nominal || 30000))));
      const label = String(req.body?.label || 'Akses Penuh SMILE').trim().slice(0, 80);

      const existing = await getStoredCodes();
      const existingSet = new Set(existing.map((c) => c.code));
      const nowMs = Date.now();
      const created: TopupCodeServer[] = [];

      while (created.length < count) {
        const candidate = createRandomSmlCode();
        if (!existingSet.has(candidate)) {
          existingSet.add(candidate);
          created.push({
            code: candidate,
            nominal,
            label,
            status: 'unused',
            assignedToName: '',
            assignedToWa: '',
            reportId: '',
            redeemedByUid: '',
            redeemedByEmail: '',
            createdAtMs: nowMs,
            updatedAtMs: nowMs,
          });
        }
      }

      const nextList = [...created, ...existing];
      await saveStoredCodes(nextList);

      res.status(201).json({
        created,
        codes: nextList,
        message: `${created.length} kode acak permanen berhasil dibuat.`,
      });
    } catch (err) {
      console.error('POST /api/admin/qris/codes/generate error:', err);
      res.status(500).json({ error: 'Gagal membuat kode aktivasi baru.' });
    }
  });

  // Admin: Sync codes created directly on Firestore client or update PG mirror (merge, never overwrite)
  app.post('/api/admin/qris/sync-mirror', requireSqlDb, requireAuth, requireRole('admin'), async (req, res) => {
    try {
      let currentCodes = await getStoredCodes();
      if (Array.isArray(req.body?.codes)) {
        const incomingCodes = (req.body.codes as TopupCodeServer[]).filter(
          (c) => c && typeof c.code === 'string' && c.code.length >= 8 && c.code.length <= 32,
        );
        currentCodes = mergeServerCodes(currentCodes, incomingCodes);
        await saveStoredCodes(currentCodes);
      }
      if (Array.isArray(req.body?.reports)) {
        const incomingReports = (req.body.reports as TopupReportServer[]).filter(
          (r) => r && typeof r.id === 'string' && r.id.length >= 4 && r.id.length <= 64,
        );
        const currentReports = await getStoredReports();
        const mergedReports = mergeServerReports(
          currentReports,
          incomingReports,
          currentCodes,
        );
        await saveStoredReports(mergedReports);
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Sync mirror error:', err);
      res.status(500).json({ error: 'Gagal menyinkronkan data QRIS.' });
    }
  });

  // Admin: Approve report & assign code
  app.post('/api/admin/qris/reports/:reportId/approve', requireSqlDb, requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const reportId = String(req.params.reportId || '').trim();
      const requestedCode = String(req.body?.code || '').trim().toUpperCase();
      const markWaSent = Boolean(req.body?.waSent ?? true);

      const reports = await getStoredReports();
      const rIdx = reports.findIndex((r) => r.id === reportId);
      if (rIdx === -1) {
        return res.status(404).json({ error: 'Laporan transfer tidak ditemukan.' });
      }

      const codes = await getStoredCodes();
      let codeIdx = requestedCode
        ? codes.findIndex((c) => c.code === requestedCode && c.status !== 'active')
        : codes.findIndex((c) => c.status === 'unused');

      const nowMs = Date.now();
      if (codeIdx === -1) {
        // Generate an instant fresh code if stock is empty
        const freshCode: TopupCodeServer = {
          code: requestedCode || createRandomSmlCode(),
          nominal: reports[rIdx].baseNominal || 30000,
          label: `Top-Up ${reports[rIdx].senderName}`,
          status: 'assigned',
          assignedToName: reports[rIdx].senderName,
          assignedToWa: reports[rIdx].waNumber,
          reportId,
          redeemedByUid: '',
          redeemedByEmail: '',
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        codes.unshift(freshCode);
        codeIdx = 0;
      } else {
        codes[codeIdx] = {
          ...codes[codeIdx],
          status: 'assigned',
          assignedToName: reports[rIdx].senderName,
          assignedToWa: reports[rIdx].waNumber,
          reportId,
          updatedAtMs: nowMs,
        };
      }

      const assignedCode = codes[codeIdx].code;
      reports[rIdx] = {
        ...reports[rIdx],
        status: 'ready_to_send',
        assignedCode,
        waSent: markWaSent,
        updatedAtMs: nowMs,
      };

      await saveStoredCodes(codes);
      await saveStoredReports(reports);

      res.json({
        report: reports[rIdx],
        assignedCode,
        codes,
        reports,
      });
    } catch (err) {
      console.error('POST /api/admin/qris/reports/:id/approve error:', err);
      res.status(500).json({ error: 'Gagal menyetujui laporan transfer.' });
    }
  });

  // Admin: Quick manual approval (1 ready-to-send code)
  app.post('/api/admin/qris/quick-approve', requireSqlDb, requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const buyerName = String(req.body?.buyerName || 'Pembeli Manual').trim().slice(0, 60);
      const buyerWa = String(req.body?.buyerWa || '').trim().slice(0, 30);
      const buyerEmail = String(req.body?.buyerEmail || '').trim().toLowerCase().slice(0, 128);
      const note = String(req.body?.note || '').trim().slice(0, 160);
      const requestedCode = String(req.body?.code || '').trim().toUpperCase();

      const settings = await getStoredQrisSettings();
      const codes = await getStoredCodes();
      let codeIdx = requestedCode
        ? codes.findIndex((c) => c.code === requestedCode && c.status === 'unused')
        : codes.findIndex((c) => c.status === 'unused');

      const nowMs = Date.now();
      const reportId = `manual_${crypto.randomBytes(5).toString('hex')}_${nowMs}`;

      if (codeIdx === -1) {
        codes.unshift({
          code: requestedCode || createRandomSmlCode(),
          nominal: settings.nominalAmount,
          label: buyerName,
          status: 'assigned',
          assignedToName: buyerName,
          assignedToWa: buyerWa,
          reportId,
          redeemedByUid: '',
          redeemedByEmail: buyerEmail,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        });
        codeIdx = 0;
      } else {
        codes[codeIdx] = {
          ...codes[codeIdx],
          status: 'assigned',
          assignedToName: buyerName,
          assignedToWa: buyerWa,
          reportId,
          redeemedByEmail: buyerEmail || codes[codeIdx].redeemedByEmail || '',
          updatedAtMs: nowMs,
        };
      }

      const assignedCode = codes[codeIdx].code;
      const newReport: TopupReportServer = {
        id: reportId,
        uid: 'manual_admin',
        senderName: buyerName,
        senderEmail: buyerEmail || 'manual-admin@smilelearningquest.local',
        studentSlot: 'Manual WA',
        waNumber: buyerWa || '-',
        note,
        baseNominal: settings.nominalAmount,
        uniqueNominal: settings.nominalAmount,
        status: 'ready_to_send',
        assignedCode,
        waSent: true,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };

      const reports = await getStoredReports();
      const nextReports = [newReport, ...reports];
      await saveStoredCodes(codes);
      await saveStoredReports(nextReports);

      res.json({ assignedCode, report: newReport, codes, reports: nextReports });
    } catch (err) {
      console.error('POST /api/admin/qris/quick-approve error:', err);
      res.status(500).json({ error: 'Gagal memproses persetujuan manual cepat.' });
    }
  });

  // Admin: Delete report
  app.delete('/api/admin/qris/reports/:reportId', requireSqlDb, requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const reportId = String(req.params.reportId || '').trim();
      const reports = await getStoredReports();
      const nextReports = reports.filter((r) => r.id !== reportId);
      await saveStoredReports(nextReports);

      res.json({ ok: true, reports: nextReports });
    } catch (err) {
      console.error('DELETE /api/admin/qris/reports/:id error:', err);
      res.status(500).json({ error: 'Gagal menghapus laporan transfer.' });
    }
  });

  // Admin: Revoke/cancel a user's activation so they must request verification again
  app.post('/api/admin/qris/revoke-user', requireSqlDb, requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const targetUid = String(req.body?.uid || '').trim();
      const targetEmail = String(req.body?.email || '').trim().toLowerCase();
      const targetCode = String(req.body?.code || '').trim().toUpperCase();
      const targetReportId = String(req.body?.reportId || '').trim();

      if (!targetUid && !targetEmail && !targetCode && !targetReportId) {
        return res.status(400).json({ error: 'Target akun atau kode yang akan dibatalkan diperlukan.' });
      }

      // 1. Remove 'premium:level_4_10' from matching PG users via targeted query
      const userConds = [];
      if (targetUid) userConds.push(eq(users.uid, targetUid));
      if (targetEmail) userConds.push(eq(users.email, targetEmail));
      if (userConds.length > 0) {
        const matchedUsers = await db
          .select()
          .from(users)
          .where(userConds.length === 1 ? userConds[0] : or(...userConds));
        for (const u of matchedUsers) {
          const nextAcc = (u.unlockedAccessories || []).filter((acc) => acc !== 'premium:level_4_10');
          await db
            .update(users)
            .set({ unlockedAccessories: nextAcc, lastActiveAt: new Date() })
            .where(eq(users.id, u.id));
        }
      }

      // 2. Collect linked report/code identifiers & remove matching reports
      const existingReports = await getStoredReports();
      const matchedReportIds = new Set<string>();
      const matchedCodes = new Set<string>();
      if (targetReportId) matchedReportIds.add(targetReportId);
      if (targetCode) matchedCodes.add(targetCode);

      const nextReports = existingReports.filter((r) => {
        const match =
          (targetReportId && r.id === targetReportId) ||
          (targetUid && (r.uid === targetUid || r.altUid === targetUid)) ||
          (targetEmail && (r.senderEmail || '').trim().toLowerCase() === targetEmail) ||
          (targetCode && (r.assignedCode || '').trim().toUpperCase() === targetCode);
        if (match) {
          matchedReportIds.add(r.id);
          if (r.assignedCode) matchedCodes.add(r.assignedCode.trim().toUpperCase());
        }
        return !match;
      });
      await saveStoredReports(nextReports);

      // 3. Reset matching codes back to unused stock
      const nowMs = Date.now();
      const existingCodes = await getStoredCodes();
      const nextCodes = existingCodes.map((c) => {
        const match =
          matchedCodes.has(c.code.trim().toUpperCase()) ||
          (targetUid && c.redeemedByUid === targetUid) ||
          (targetEmail && (c.redeemedByEmail || '').trim().toLowerCase() === targetEmail) ||
          (c.reportId && matchedReportIds.has(c.reportId));
        if (!match) return c;
        return {
          ...c,
          status: 'unused' as const,
          assignedToName: '',
          assignedToWa: '',
          reportId: '',
          redeemedByUid: '',
          redeemedByEmail: '',
          updatedAtMs: nowMs,
        };
      });
      await saveStoredCodes(nextCodes);

      res.json({
        ok: true,
        codes: nextCodes,
        reports: nextReports,
        message: 'Aktivasi akun berhasil dibatalkan.',
      });
    } catch (err) {
      console.error('POST /api/admin/qris/revoke-user error:', err);
      res.status(500).json({ error: 'Gagal membatalkan aktivasi akun pengguna.' });
    }
  });
}
