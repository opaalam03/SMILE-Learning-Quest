import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db, isDatabaseConnectionError } from '../db/index.ts';
import { classes, schools, users, type AvatarConfig } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

function loadOrCreateRuntimeSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) {
    return process.env.SESSION_SECRET.trim();
  }
  const secretPath = path.join(os.tmpdir(), 'smilequest-session.secret');
  try {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) {
      return existing;
    }
  } catch {
    // create below
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // ignore if tmpdir is read-only
  }
  return generated;
}

const RUNTIME_SESSION_SECRET = loadOrCreateRuntimeSessionSecret();

export const DEFAULT_AVATAR: AvatarConfig = {
  gender: 'male',
  hairStyle: 'short',
  hairColor: '#1E293B',
  shirtColor: '#2563EB',
  pantsColor: '#1E3A8A',
  skinColor: '#F3C6A5',
  accessory: 'backpack',
  characterName: 'Petualang',
};

export type SafeUser = Omit<typeof users.$inferSelect, 'passwordHash'> & {
  premiumUnlocked: boolean;
};

export interface AuthRequest extends Request {
  authUser?: SafeUser;
}

export function sanitizeUser(row: typeof users.$inferSelect): SafeUser {
  const { passwordHash: _omit, ...safe } = row;
  const unlocked = Array.isArray(row.unlockedAccessories) ? row.unlockedAccessories : [];
  return {
    ...safe,
    premiumUnlocked: unlocked.includes('premium:level_4_10'),
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

interface SessionPayload {
  userId: number;
  uid: string;
  role: string;
  exp: number;
}

export function signSessionToken(user: { id: number; uid: string; role: string }): string {
  const payload: SessionPayload = {
    userId: user.id,
    uid: user.uid,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `sq.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('sq.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  try {
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export const OWNER_ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || 'opa.alam03@gmail.com'
)
  .trim()
  .toLowerCase();

export async function getOrCreateFirebaseUser(
  uid: string,
  email: string,
  displayName?: string,
  emailVerified = false,
): Promise<SafeUser> {
  const isVerifiedOwnerAdmin = Boolean(
    emailVerified && email.trim().toLowerCase() === OWNER_ADMIN_EMAIL,
  );
  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);

  if (existing[0]) {
    const nextRole = isVerifiedOwnerAdmin
      ? 'admin'
      : existing[0].role === 'admin'
        ? 'student'
        : existing[0].role;
    const needsUpdate = existing[0].email !== email || existing[0].role !== nextRole;
    if (!needsUpdate) {
      return sanitizeUser(existing[0]);
    }
    const updated = await db
      .update(users)
      .set({ email, role: nextRole })
      .where(eq(users.uid, uid))
      .returning();
    return sanitizeUser(updated[0]);
  }

  const defaultSchool = await db
    .select()
    .from(schools)
    .where(eq(schools.code, 'SMILE-01'))
    .limit(1);
  const schoolId = defaultSchool[0]?.id ?? null;

  let classId: number | null = null;
  if (schoolId) {
    const defaultClass = await db
      .select()
      .from(classes)
      .where(eq(classes.schoolId, schoolId))
      .limit(1);
    classId = defaultClass[0]?.id ?? null;
  }

  const safeName = (displayName?.trim() || email.split('@')[0] || 'Petualang SMILE').slice(0, 40);

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email,
      displayName: safeName,
      role: isVerifiedOwnerAdmin ? 'admin' : 'student',
      schoolId,
      classId,
      gradeLevel: 7,
      avatarConfig: { ...DEFAULT_AVATAR, characterName: safeName.split(' ')[0] || 'Petualang' },
      xp: 0,
      coins: 50,
      level: 1,
      badges: [],
      unlockedAccessories: ['none', 'backpack', 'glasses'],
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        ...(isVerifiedOwnerAdmin ? { role: 'admin' } : {}),
        lastActiveAt: new Date(),
      },
    })
    .returning();

  return sanitizeUser(inserted[0]);
}

export function isLikelyFirebaseJwt(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed || trimmed.startsWith('sq.')) return false;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return false;
  if (!parts[0] || !parts[1] || !parts[2]) return false;
  try {
    const headerJson = Buffer.from(parts[0], 'base64url').toString('utf8');
    const header = JSON.parse(headerJson) as { alg?: unknown; kid?: unknown };
    return typeof header?.alg === 'string' && typeof header?.kid === 'string';
  } catch {
    return false;
  }
}

export async function authenticateToken(token: string): Promise<SafeUser | null> {
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanToken || cleanToken === 'null' || cleanToken === 'undefined') {
    return null;
  }

  if (cleanToken.startsWith('sq.')) {
    const sessionPayload = verifySessionToken(cleanToken);
    if (!sessionPayload) return null;
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, sessionPayload.userId))
      .limit(1);
    if (!rows[0]) return null;
    return sanitizeUser(rows[0]);
  }

  if (!isLikelyFirebaseJwt(cleanToken)) {
    return null;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(cleanToken);
    return await getOrCreateFirebaseUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@smilelearningquest.local`,
      decoded.name,
      Boolean(decoded.email_verified),
    );
  } catch (err) {
    console.warn(
      'Firebase ID token verification failed:',
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Autentikasi diperlukan. Silakan masuk terlebih dahulu.' });
  }
  const token = authHeader.slice(7).trim();
  try {
    const user = await authenticateToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
    }
    req.authUser = user;
    next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    if (isDatabaseConnectionError(err)) {
      return res.status(503).json({
        error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.',
      });
    }
    return res.status(401).json({ error: 'Gagal memverifikasi sesi pengguna.' });
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    }
    if (!roles.includes(req.authUser.role)) {
      return res.status(403).json({
        error: 'Akses ditolak. Peran Anda tidak memiliki izin untuk fitur ini.',
      });
    }
    next();
  };
}
