import crypto from 'node:crypto';
import type { Express } from 'express';
import { and, desc, eq, gte, isNotNull, like, or, sql } from 'drizzle-orm';
import { FAITH_PLACES, SEVEN_HABITS } from '../data/habitsAndFaith.ts';
import { db, hasSqlConfig, isDatabaseConnectionError } from '../db/index.ts';
import {
  classes,
  gameConfig,
  habitCompletions,
  islands,
  questProgress,
  questions,
  quests,
  quizAttempts,
  rewardsCatalog,
  schools,
  users,
  worshipLogs,
  type AvatarConfig,
} from '../db/schema.ts';
import {
  DEFAULT_AVATAR,
  hashPassword,
  requireAuth,
  requireRole,
  sanitizeUser,
  signSessionToken,
  verifyPassword,
  type AuthRequest,
} from './auth.ts';
import { shuffleOptionsDeterministic } from '../lib/shuffle.ts';
import {
  ALL_ISLAND_SLUGS,
  MAX_PLAYERS_PER_ROOM,
  createHttpMpParty,
  deleteMpPlayer,
  fetchAllLiveMpPlayers,
  getHttpMpPartyState,
  inviteHttpMpParty,
  joinHttpMpParty,
  leaveHttpMpParty,
  processHttpMultiplayerHeartbeat,
} from './mpBridge.ts';
import type { SmileQuestMultiplayerServer } from './multiplayer.ts';
import { registerQrisRoutes } from './qrisRoutes.ts';
import { ensureSeedData } from './seed.ts';

function computeLevel(xp: number): number {
  return Math.min(10, Math.max(1, Math.floor(xp / 150) + 1));
}

export function registerRoutes(app: Express, mpServer: SmileQuestMultiplayerServer) {
  // Simple in-memory rate limiter for auth & abuse-sensitive endpoints
  const routeRateBuckets = new Map<string, { count: number; resetAt: number }>();
  const checkRouteRateLimit = (key: string, maxRequests: number, windowMs: number): boolean => {
    const now = Date.now();
    if (routeRateBuckets.size > 1000) {
      for (const [k, v] of routeRateBuckets.entries()) {
        if (now >= v.resetAt) routeRateBuckets.delete(k);
      }
    }
    const cur = routeRateBuckets.get(key);
    if (!cur || now >= cur.resetAt) {
      routeRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (cur.count >= maxRequests) return false;
    cur.count += 1;
    return true;
  };

  // Shared precise 0.5-step hearts persistence helpers (keeps users.hearts & hearts_precise in sync)
  const readPreciseHearts = async (userId: number, fallbackHearts: number, maxH: number) => {
    const key = `hearts_precise:${userId}`;
    const rows = await db.select().from(gameConfig).where(eq(gameConfig.key, key)).limit(1);
    const val = (rows[0]?.value as { hearts?: number } | undefined)?.hearts;
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Math.max(0, Math.min(maxH, Math.round(val * 2) / 2));
    }
    return Math.max(0, Math.min(maxH, fallbackHearts));
  };

  const writePreciseHearts = async (userId: number, value: number) => {
    const key = `hearts_precise:${userId}`;
    const rounded = Math.max(0, Math.round(value * 2) / 2);
    await db
      .insert(gameConfig)
      .values({ key, value: { hearts: rounded }, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: gameConfig.key,
        set: { value: { hearts: rounded }, updatedAt: new Date() },
      });
    return rounded;
  };

  const syncAddedHearts = async (userId: number, currentIntHearts: number, maxH: number, delta: number) => {
    if (delta <= 0) {
      return { precise: await readPreciseHearts(userId, currentIntHearts, maxH), intHearts: currentIntHearts };
    }
    const curPrecise = await readPreciseHearts(userId, currentIntHearts, maxH);
    const nextPrecise = Math.min(maxH, Math.round((curPrecise + delta) * 2) / 2);
    await writePreciseHearts(userId, nextPrecise);
    return { precise: nextPrecise, intHearts: Math.max(1, Math.ceil(nextPrecise)) };
  };

  const lastDamageAtByUser = new Map<number, number>();
  const lastHealXpAtByUser = new Map<number, number>();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      dbConfigured: hasSqlConfig(),
      supportsWs: Boolean(mpServer.isRealtime),
      multiplayer: mpServer.getActiveStats(),
    });
  });

  app.get('/api/multiplayer/rooms', async (_req, res) => {
    const stats = mpServer.getActiveStats();
    const islandCounts = { ...stats.islandCounts };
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
      islandPlayers[slug] = [...(stats.islandPlayers?.[slug] || [])];
    }
    let totalOnline = stats.totalOnline;
    try {
      if (hasSqlConfig()) {
        const liveRows = await fetchAllLiveMpPlayers();
        if (liveRows.length > 0 || !mpServer.isRealtime) {
          const merged: Record<string, number> = {};
          for (const slug of ALL_ISLAND_SLUGS) merged[slug] = 0;
          for (const row of liveRows) {
            merged[row.islandSlug] = (merged[row.islandSlug] || 0) + 1;
            const list = islandPlayers[row.islandSlug] || [];
            if (!list.some((p) => p.userId === row.userId)) {
              list.push({
                userId: row.userId,
                characterName: row.characterName,
                level: row.level,
                xp: row.xp,
                islandSlug: row.islandSlug,
                partyCode: row.partyCode,
              });
              islandPlayers[row.islandSlug] = list;
            }
          }
          for (const slug of ALL_ISLAND_SLUGS) {
            islandPlayers[slug].sort((a, b) => b.xp - a.xp || b.level - a.level || a.userId - b.userId);
            islandCounts[slug] = Math.max(
              islandCounts[slug] || 0,
              merged[slug] || 0,
              islandPlayers[slug].length,
            );
          }
          totalOnline = Math.max(totalOnline, liveRows.length);
        }
      }
    } catch (err) {
      console.warn('GET /api/multiplayer/rooms error:', err);
    }
    res.json({
      supportsWs: Boolean(mpServer.isRealtime),
      maxPlayers: stats.maxPlayers ?? MAX_PLAYERS_PER_ROOM,
      totalOnline,
      islandCounts,
      islandPlayers,
    });
  });

  app.post('/api/multiplayer/heartbeat', requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await processHttpMultiplayerHeartbeat(req.authUser!, req.body || {});
      res.json(result);
    } catch (err) {
      console.error('POST /api/multiplayer/heartbeat error:', err);
      res.status(500).json({ error: 'Gagal menyinkronkan posisi multiplayer.' });
    }
  });

  app.post('/api/multiplayer/leave', requireAuth, async (req: AuthRequest, res) => {
    try {
      await deleteMpPlayer(req.authUser!.id);
      res.json({ ok: true });
    } catch {
      res.json({ ok: true });
    }
  });

  app.post('/api/multiplayer/party/create', requireAuth, async (req: AuthRequest, res) => {
    try {
      const party = await createHttpMpParty(req.authUser!, String(req.body?.islandSlug || ''));
      res.json({ party });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal membuat kode kelompok.',
      });
    }
  });

  app.post('/api/multiplayer/party/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const party = await joinHttpMpParty(req.authUser!, String(req.body?.code || ''));
      res.json({ party });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal bergabung ke kelompok.',
      });
    }
  });

  app.post('/api/multiplayer/party/leave', requireAuth, async (req: AuthRequest, res) => {
    try {
      await leaveHttpMpParty(req.authUser!.id, String(req.body?.code || ''));
      res.json({ party: null });
    } catch {
      res.json({ party: null });
    }
  });

  app.post('/api/multiplayer/party/invite', requireAuth, async (req: AuthRequest, res) => {
    try {
      const party = await inviteHttpMpParty(
        req.authUser!,
        String(req.body?.code || ''),
        String(req.body?.questTitle || ''),
        String(req.body?.islandSlug || ''),
      );
      res.json({ ok: true, party });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengirim ajakan kelompok.',
      });
    }
  });

  app.get('/api/multiplayer/party/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const code = String(req.query?.code || '');
      const party = await getHttpMpPartyState(req.authUser!.id, code);
      res.json({ party });
    } catch {
      res.json({ party: null });
    }
  });

  registerQrisRoutes(app);

  app.use('/api', async (req, res, next) => {
    if (req.path === '/health' || req.path === '/multiplayer/rooms') {
      return next();
    }
    if (!hasSqlConfig()) {
      return res.status(503).json({
        error: 'Database server belum terhubung. Fitur Firebase tetap berjalan aktif.',
      });
    }
    try {
      await ensureSeedData();
      next();
    } catch (err) {
      console.error('Seed initialization error:', err);
      res.status(503).json({ error: 'Database sedang disiapkan. Silakan coba beberapa saat lagi.' });
    }
  });

  app.get('/api/schools/public', async (_req, res) => {
    try {
      const schoolRows = await db
        .select({
          id: schools.id,
          code: schools.code,
          name: schools.name,
          city: schools.city,
        })
        .from(schools)
        .where(eq(schools.isActive, true));

      const classRows = await db
        .select({
          id: classes.id,
          schoolId: classes.schoolId,
          name: classes.name,
          gradeLevel: classes.gradeLevel,
        })
        .from(classes);

      res.json({ schools: schoolRows, classes: classRows });
    } catch (err) {
      console.error('Failed to load public schools:', err);
      if (isDatabaseConnectionError(err)) {
        return res.status(503).json({ error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.' });
      }
      res.status(500).json({ error: 'Gagal memuat daftar sekolah.' });
    }
  });

  app.get('/api/auth/admin-status', async (_req, res) => {
    try {
      const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
      const existingAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), isNotNull(users.passwordHash)))
        .limit(1);
      res.json({
        hasEnvPasscode,
        hasClaimedAdmin: existingAdmins.length > 0,
        allowGoogleAdmin: true,
      });
    } catch (err) {
      console.error('Admin status error:', err);
      if (isDatabaseConnectionError(err)) {
        return res.status(503).json({ error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.' });
      }
      res.status(500).json({ error: 'Gagal memeriksa status administrator.' });
    }
  });

  app.post('/api/auth/admin-claim', async (_req, res) => {
    return res.status(403).json({
      error: 'Akses Administrator hanya menggunakan akun Google Master Admin (opa.alam03@gmail.com).',
    });
  });

  app.post('/api/admin/set-password', requireAuth, requireRole('admin'), async (_req: AuthRequest, res) => {
    return res.status(403).json({
      error: 'Login kata sandi administrator dinonaktifkan. Hanya akun Google Master Admin (opa.alam03@gmail.com) yang diizinkan.',
    });
  });

  app.post('/api/auth/classroom-login', async (req, res) => {
    try {
      const loginKey = `login:${req.ip || 'unknown'}:${String(req.body?.username || '').trim().toLowerCase()}`;
      if (!checkRouteRateLimit(loginKey, 15, 5 * 60_000)) {
        return res.status(429).json({
          error: 'Terlalu banyak percobaan masuk. Mohon tunggu beberapa menit lalu coba lagi.',
        });
      }
      const role = String(req.body?.role || 'student');
      const schoolCode = String(req.body?.schoolCode || '').trim().toUpperCase();
      const username = String(req.body?.username || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const displayName = String(req.body?.displayName || '').trim().slice(0, 40);
      const schoolName =
        typeof req.body?.schoolName === 'string' ? req.body.schoolName.trim().slice(0, 80) : '';
      const classIdRaw = Number(req.body?.classId);
      const gradeLevelRaw = Number(req.body?.gradeLevel);
      const religionRaw = String(req.body?.religion || 'Islam');
      const securityQuestion = String(req.body?.securityQuestion || '').trim().slice(0, 160);
      const securityAnswer = String(req.body?.securityAnswer || '').trim().slice(0, 120);
      const isRegister = Boolean(req.body?.isRegister);

      if (role === 'teacher') {
        return res.status(403).json({
          error: 'Menu login guru tidak tersedia. Silakan masuk sebagai Pemain atau Administrator.',
        });
      }

      if (!username || username.length < 3 || !/^[a-z0-9_.@-]+$/.test(username)) {
        return res.status(400).json({
          error: 'Username harus minimal 3 karakter (huruf, angka, titik, @, atau garis bawah, tanpa spasi).',
        });
      }
      if (!password || password.length < 4) {
        return res.status(400).json({ error: 'Kata sandi minimal 4 karakter.' });
      }

      if (role === 'admin') {
        return res.status(403).json({
          error: 'Login Administrator dengan username dan kata sandi telah dinonaktifkan. Gunakan akun Google Master Admin (opa.alam03@gmail.com).',
        });
      }

      const schoolRows = schoolCode
        ? await db
            .select()
            .from(schools)
            .where(and(eq(schools.code, schoolCode), eq(schools.isActive, true)))
            .limit(1)
        : await db
            .select()
            .from(schools)
            .where(eq(schools.isActive, true))
            .orderBy(schools.id)
            .limit(1);
      const school = schoolRows[0];
      if (!school) {
        return res.status(404).json({
          error: 'Data sekolah default belum tersedia.',
        });
      }

      const classroomUid = `classroom:${school.code}:${username}`;
      const existing = await db
        .select()
        .from(users)
        .where(or(eq(users.username, username), eq(users.uid, classroomUid)))
        .limit(1);

      if (existing[0]) {
        if (isRegister) {
          return res.status(409).json({
            error: 'Username sudah terdaftar. Silakan masuk menggunakan akun yang sudah ada.',
          });
        }
        if (!existing[0].passwordHash || !verifyPassword(password, existing[0].passwordHash)) {
          return res.status(401).json({ error: 'Username atau kata sandi salah.' });
        }
        if (existing[0].role === 'admin') {
          return res.status(403).json({
            error: 'Akun ini adalah Administrator. Silakan masuk melalui menu Administrator.',
          });
        }
        const syncedLoginH = await syncAddedHearts(
          existing[0].id,
          existing[0].hearts,
          existing[0].maxHearts,
          1,
        );
        const nextHearts = syncedLoginH.intHearts;
        const reqReligion = String(req.body?.religion || '');
        const nextReligion = FAITH_PLACES.some((f) => f.religion === reqReligion)
          ? reqReligion
          : existing[0].religion;
        const updated = await db
          .update(users)
          .set({ hearts: nextHearts, religion: nextReligion, lastActiveAt: new Date() })
          .where(eq(users.id, existing[0].id))
          .returning();
        const safe = sanitizeUser(updated[0]);
        const token = signSessionToken({ id: safe.id, uid: safe.uid, role: safe.role });
        return res.json({
          token,
          user: { ...safe, hearts: syncedLoginH.precise },
          isNewUser: false,
          loginHeartRestored: nextHearts > existing[0].hearts,
        });
      }

      if (!isRegister) {
        return res.status(404).json({
          error: 'Akun belum terdaftar. Pilih "Daftar Akun Baru" terlebih dahulu.',
        });
      }

      if (role !== 'student') {
        return res.status(400).json({ error: 'Peran pendaftaran tidak valid.' });
      }

      if (displayName.length < 2) {
        return res.status(400).json({
          error: 'Nama panggilan / tampilan minimal 2 karakter.',
        });
      }

      if (!securityQuestion || securityAnswer.length < 2) {
        return res.status(400).json({
          error: 'Pertanyaan dan jawaban keamanan wajib diisi untuk pemulihan jika lupa kata sandi.',
        });
      }

      let selectedClassId: number | null = null;
      let gradeLevel = [7, 8, 9].includes(gradeLevelRaw) ? gradeLevelRaw : 7;
      const classRows = await db
        .select()
        .from(classes)
        .where(eq(classes.schoolId, school.id));
      const matched =
        classRows.find((c) => c.gradeLevel === gradeLevel) ||
        classRows.find((c) => c.id === classIdRaw) ||
        classRows[0];
      if (matched) {
        selectedClassId = matched.id;
        if (![7, 8, 9].includes(gradeLevelRaw)) {
          gradeLevel = matched.gradeLevel;
        }
      }

      const validReligion = FAITH_PLACES.some((f) => f.religion === religionRaw)
        ? religionRaw
        : 'Islam';
      const cleanDisplayName = displayName || username;

      const inserted = await db
        .insert(users)
        .values({
          uid: `classroom:${school.code}:${username}`,
          email: `${username}@${school.code.toLowerCase()}.smilelearningquest.local`,
          username,
          passwordHash: hashPassword(password),
          displayName: cleanDisplayName,
          role: 'student',
          schoolId: school.id,
          classId: selectedClassId,
          gradeLevel,
          religion: validReligion,
          currentIsland: 'smile-central',
          avatarConfig: {
            ...DEFAULT_AVATAR,
            characterName: cleanDisplayName.split(' ')[0] || 'Petualang',
            shirtColor: '#2563EB',
          },
          xp: 0,
          coins: 50,
          level: 1,
          badges: [],
          unlockedAccessories: ['none', 'backpack', 'glasses'],
        })
        .returning();

      const safe = sanitizeUser(inserted[0]);
      await db
        .insert(gameConfig)
        .values({
          key: `recovery_user:${safe.id}`,
          value: {
            question: securityQuestion,
            answerHash: hashPassword(securityAnswer.toLowerCase()),
            failedAttempts: 0,
            lockedUntil: 0,
            updatedAt: new Date().toISOString(),
          },
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: gameConfig.key,
          set: {
            value: {
              question: securityQuestion,
              answerHash: hashPassword(securityAnswer.toLowerCase()),
              failedAttempts: 0,
              lockedUntil: 0,
              updatedAt: new Date().toISOString(),
            },
            updatedAt: new Date(),
          },
        });

      if (schoolName) {
        await db
          .insert(gameConfig)
          .values({
            key: `user_school:${safe.id}`,
            value: { name: schoolName, updatedAt: new Date().toISOString() },
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: gameConfig.key,
            set: {
              value: { name: schoolName, updatedAt: new Date().toISOString() },
              updatedAt: new Date(),
            },
          });
      }

      const token = signSessionToken({ id: safe.id, uid: safe.uid, role: safe.role });
      res.status(201).json({
        token,
        user: { ...safe, schoolName: schoolName || null },
        isNewUser: true,
      });
    } catch (err) {
      console.error('Classroom login error:', err);
      if ((err as { code?: string })?.code === '23505') {
        return res.status(409).json({
          error: 'Username sudah terdaftar. Silakan masuk menggunakan akun yang sudah ada.',
        });
      }
      if (isDatabaseConnectionError(err)) {
        return res.status(503).json({
          error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.',
        });
      }
      res.status(500).json({ error: 'Terjadi kesalahan saat proses autentikasi.' });
    }
  });

  app.post('/api/auth/google-sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const schoolCode = String(req.body?.schoolCode || '').trim().toUpperCase();
      const classIdRaw = Number(req.body?.classId);
      const gradeLevelRaw = Number(req.body?.gradeLevel);
      const customDisplayName =
        typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 40) : '';
      const customSchoolName =
        typeof req.body?.schoolName === 'string' ? req.body.schoolName.trim().slice(0, 80) : '';
      const displayName = customDisplayName.length >= 2 ? customDisplayName : authUser.displayName;
      const religionRaw = String(req.body?.religion || authUser.religion || 'Islam');

      const schoolRows = schoolCode
        ? await db.select().from(schools).where(eq(schools.code, schoolCode)).limit(1)
        : await db.select().from(schools).where(eq(schools.isActive, true)).orderBy(schools.id).limit(1);
      const school = schoolRows[0];

      const hasExplicitGrade = [7, 8, 9].includes(gradeLevelRaw);
      let nextClassId = authUser.classId;
      let nextGrade = hasExplicitGrade ? gradeLevelRaw : authUser.gradeLevel;
      if (school && (hasExplicitGrade || !authUser.classId)) {
        const classRows = await db
          .select()
          .from(classes)
          .where(eq(classes.schoolId, school.id));
        const matched =
          (hasExplicitGrade
            ? classRows.find((c) => c.gradeLevel === gradeLevelRaw)
            : undefined) ||
          classRows.find((c) => c.id === classIdRaw) ||
          classRows.find((c) => c.gradeLevel === authUser.gradeLevel) ||
          classRows[0];
        if (matched) {
          nextClassId = matched.id;
          if (!hasExplicitGrade) {
            nextGrade = matched.gradeLevel;
          }
        }
      }

      const requestedRole = String(req.body?.role || 'student');
      if (requestedRole === 'admin' && authUser.role !== 'admin') {
        return res.status(403).json({
          error:
            'Akses ditolak. Hanya akun Google Master Admin (opa.alam03@gmail.com) yang dapat masuk ke halaman Administrator.',
        });
      }

      const nextRole = authUser.role === 'admin' ? 'admin' : 'student';

      const validReligion = FAITH_PLACES.some((f) => f.religion === religionRaw)
        ? religionRaw
        : 'Islam';
      const syncedGoogleH = await syncAddedHearts(
        authUser.id,
        authUser.hearts,
        authUser.maxHearts,
        1,
      );
      const nextHearts = syncedGoogleH.intHearts;
      const createdAtMs = authUser.createdAt ? new Date(authUser.createdAt).getTime() : 0;
      const isNewUser =
        createdAtMs > 0 &&
        Date.now() - createdAtMs < 30_000 &&
        authUser.xp === 0 &&
        authUser.level === 1;

      const updated = await db
        .update(users)
        .set({
          displayName,
          role: nextRole,
          religion: validReligion,
          schoolId: school?.id ?? authUser.schoolId,
          classId: nextRole === 'student' ? nextClassId : null,
          gradeLevel: nextGrade,
          hearts: nextHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      if (customSchoolName) {
        await db
          .insert(gameConfig)
          .values({
            key: `user_school:${authUser.id}`,
            value: { name: customSchoolName, updatedAt: new Date().toISOString() },
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: gameConfig.key,
            set: {
              value: { name: customSchoolName, updatedAt: new Date().toISOString() },
              updatedAt: new Date(),
            },
          });
      }

      res.json({
        user: {
          ...sanitizeUser(updated[0]),
          hearts: syncedGoogleH.precise,
          ...(customSchoolName ? { schoolName: customSchoolName } : {}),
        },
        isNewUser,
      });
    } catch (err) {
      console.error('Google sync error:', err);
      if (isDatabaseConnectionError(err)) {
        return res.status(503).json({
          error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.',
        });
      }
      res.status(500).json({ error: 'Gagal menyinkronkan profil akun Google.' });
    }
  });

  // Lupa Kata Sandi (Forgot Password) - 2-path verified flow (Security Question OR Admin 1-Time Code)
  interface RecoveryRecord {
    question?: string;
    answerHash?: string;
    adminResetCodeHash?: string;
    adminResetExpiresAt?: number;
    failedAttempts?: number;
    lockedUntil?: number;
    updatedAt?: string;
  }

  interface ResetRequestItem {
    id: string;
    userId: number;
    username: string;
    displayName: string;
    note: string;
    status: 'pending' | 'issued' | 'completed' | 'dismissed';
    createdAt: string;
    issuedAt?: string;
  }

  async function getResetRequests(): Promise<ResetRequestItem[]> {
    const rows = await db
      .select()
      .from(gameConfig)
      .where(eq(gameConfig.key, 'password_reset_requests'))
      .limit(1);
    const arr = rows[0]?.value?.items;
    return Array.isArray(arr) ? (arr as ResetRequestItem[]) : [];
  }

  async function saveResetRequests(items: ResetRequestItem[]): Promise<void> {
    await db
      .insert(gameConfig)
      .values({ key: 'password_reset_requests', value: { items }, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: gameConfig.key,
        set: { value: { items }, updatedAt: new Date() },
      });
  }

  app.post('/api/auth/forgot-password/lookup', async (req, res) => {
    try {
      if (!checkRouteRateLimit(`fp_lookup:${req.ip || 'unknown'}`, 15, 5 * 60_000)) {
        return res.status(429).json({
          error: 'Terlalu banyak permintaan cek akun. Mohon tunggu beberapa menit.',
        });
      }
      const username = String(req.body?.username || '').trim().toLowerCase();
      if (!username || username.length < 3) {
        return res.status(400).json({ error: 'Masukkan username akun terlebih dahulu.' });
      }
      const found = await db.select().from(users).where(eq(users.username, username)).limit(1);
      const user = found[0];
      if (!user) {
        return res.status(404).json({
          error: 'Username tidak ditemukan. Periksa kembali penulisan username akun Anda.',
        });
      }
      if (user.role === 'admin') {
        return res.status(403).json({
          error: 'Pemulihan sandi mandiri tidak tersedia untuk Administrator. Atur ulang lewat variabel server ADMIN_PASSCODE.',
        });
      }
      if (!user.passwordHash && !user.uid.startsWith('classroom:')) {
        return res.json({
          method: 'google',
          hasSecurityQuestion: false,
          hasActiveAdminCode: false,
          question: null,
          message: 'Akun ini terhubung dengan Google. Silakan klik tombol Masuk dengan Akun Google.',
        });
      }

      const recRows = await db
        .select()
        .from(gameConfig)
        .where(eq(gameConfig.key, `recovery_user:${user.id}`))
        .limit(1);
      const rec = (recRows[0]?.value || {}) as RecoveryRecord;
      const hasActiveAdminCode = Boolean(
        rec.adminResetCodeHash && rec.adminResetExpiresAt && rec.adminResetExpiresAt > Date.now(),
      );

      res.json({
        method: rec.answerHash ? 'security_question' : 'admin_code_only',
        hasSecurityQuestion: Boolean(rec.answerHash),
        question: rec.question || null,
        hasActiveAdminCode,
      });
    } catch (err) {
      console.error('Forgot password lookup error:', err);
      if (isDatabaseConnectionError(err)) {
        return res.status(503).json({
          error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.',
        });
      }
      res.status(500).json({ error: 'Gagal memeriksa data pemulihan akun.' });
    }
  });

  app.post('/api/auth/forgot-password/reset', async (req, res) => {
    try {
      if (!checkRouteRateLimit(`fp_reset:${req.ip || 'unknown'}`, 10, 5 * 60_000)) {
        return res.status(429).json({
          error: 'Terlalu banyak percobaan reset kata sandi. Mohon tunggu beberapa menit.',
        });
      }
      const username = String(req.body?.username || '').trim().toLowerCase();
      const securityAnswer = String(req.body?.securityAnswer || '').trim().toLowerCase();
      const adminResetCode = String(req.body?.adminResetCode || '').trim().toUpperCase();
      const newPassword = String(req.body?.newPassword || '');

      if (!username || newPassword.length < 4) {
        return res.status(400).json({
          error: 'Username dan kata sandi baru (minimal 4 karakter) wajib diisi.',
        });
      }
      if (!securityAnswer && !adminResetCode) {
        return res.status(400).json({
          error: 'Isi jawaban pertanyaan keamanan atau kode reset dari Administrator.',
        });
      }

      const found = await db.select().from(users).where(eq(users.username, username)).limit(1);
      const user = found[0];
      if (!user || user.role === 'admin') {
        return res.status(404).json({ error: 'Akun tidak ditemukan atau tidak memenuhi syarat reset.' });
      }

      const recKey = `recovery_user:${user.id}`;
      const recRows = await db.select().from(gameConfig).where(eq(gameConfig.key, recKey)).limit(1);
      const rec = (recRows[0]?.value || {}) as RecoveryRecord;

      if (rec.lockedUntil && Date.now() < rec.lockedUntil) {
        const waitMin = Math.max(1, Math.ceil((rec.lockedUntil - Date.now()) / 60000));
        return res.status(429).json({
          error: `Terlalu banyak percobaan gagal. Silakan tunggu ${waitMin} menit lagi.`,
        });
      }

      let verified = false;
      if (adminResetCode && rec.adminResetCodeHash && rec.adminResetExpiresAt) {
        if (Date.now() <= rec.adminResetExpiresAt && verifyPassword(adminResetCode, rec.adminResetCodeHash)) {
          verified = true;
        }
      }
      if (!verified && securityAnswer && rec.answerHash) {
        if (verifyPassword(securityAnswer, rec.answerHash)) {
          verified = true;
        }
      }

      if (!verified) {
        const nextAttempts = (rec.failedAttempts ?? 0) + 1;
        const lockedUntil = nextAttempts >= 5 ? Date.now() + 10 * 60 * 1000 : 0;
        await db
          .insert(gameConfig)
          .values({
            key: recKey,
            value: {
              ...rec,
              failedAttempts: nextAttempts,
              lockedUntil,
              updatedAt: new Date().toISOString(),
            },
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: gameConfig.key,
            set: {
              value: {
                ...rec,
                failedAttempts: nextAttempts,
                lockedUntil,
                updatedAt: new Date().toISOString(),
              },
              updatedAt: new Date(),
            },
          });
        return res.status(401).json({
          error: adminResetCode
            ? 'Kode reset tidak cocok atau sudah kedaluwarsa.'
            : 'Jawaban pertanyaan keamanan belum tepat.',
        });
      }

      await db
        .update(users)
        .set({ passwordHash: hashPassword(newPassword), lastActiveAt: new Date() })
        .where(eq(users.id, user.id));

      await db
        .insert(gameConfig)
        .values({
          key: recKey,
          value: {
            question: rec.question,
            answerHash: rec.answerHash,
            failedAttempts: 0,
            lockedUntil: 0,
            updatedAt: new Date().toISOString(),
          },
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: gameConfig.key,
          set: {
            value: {
              question: rec.question,
              answerHash: rec.answerHash,
              failedAttempts: 0,
              lockedUntil: 0,
              updatedAt: new Date().toISOString(),
            },
            updatedAt: new Date(),
          },
        });

      const reqs = await getResetRequests();
      const updatedReqs = reqs.map((r) =>
        r.userId === user.id && (r.status === 'pending' || r.status === 'issued')
          ? { ...r, status: 'completed' as const }
          : r,
      );
      await saveResetRequests(updatedReqs);

      res.json({
        ok: true,
        message: 'Kata sandi baru berhasil disimpan! Silakan masuk menggunakan kata sandi baru Anda.',
      });
    } catch (err) {
      console.error('Forgot password reset error:', err);
      if (isDatabaseConnectionError(err)) {
        return res.status(503).json({
          error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.',
        });
      }
      res.status(500).json({ error: 'Gagal memperbarui kata sandi.' });
    }
  });

  app.post('/api/auth/forgot-password/request-admin', async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim().toLowerCase();
      const displayName = String(req.body?.displayName || '').trim();
      const note = String(req.body?.note || '').trim().slice(0, 120);

      if (!username || !displayName) {
        return res.status(400).json({
          error: 'Masukkan username dan nama tampilan akun sebagai verifikasi pengajuan.',
        });
      }

      const found = await db.select().from(users).where(eq(users.username, username)).limit(1);
      const user = found[0];
      if (!user || user.role === 'admin') {
        return res.status(404).json({ error: 'Akun pemain tidak ditemukan.' });
      }
      if (user.displayName.trim().toLowerCase() !== displayName.toLowerCase()) {
        return res.status(401).json({
          error: 'Nama tampilan tidak cocok dengan data akun terdaftar.',
        });
      }

      const existingReqs = await getResetRequests();
      const alreadyPending = existingReqs.find(
        (r) => r.userId === user.id && r.status === 'pending',
      );
      if (alreadyPending) {
        return res.json({
          ok: true,
          message: 'Pengajuan reset sandi Anda sudah tercatat dan menunggu kode dari Administrator.',
        });
      }

      const nextReqs: ResetRequestItem[] = [
        {
          id: crypto.randomUUID(),
          userId: user.id,
          username: user.username || username,
          displayName: user.displayName,
          note: note || 'Lupa kata sandi & jawaban keamanan',
          status: 'pending' as const,
          createdAt: new Date().toISOString(),
        },
        ...existingReqs,
      ].slice(0, 80);

      await saveResetRequests(nextReqs);
      res.json({
        ok: true,
        message:
          'Permintaan reset sandi terkirim ke Administrator! Setelah Administrator membuat kode reset, masukkan kode tersebut di layar ini.',
      });
    } catch (err) {
      console.error('Request admin reset error:', err);
      if (isDatabaseConnectionError(err)) {
        return res.status(503).json({
          error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.',
        });
      }
      res.status(500).json({ error: 'Gagal mengirim permintaan reset ke Administrator.' });
    }
  });

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const u = req.authUser!;
      const school = u.schoolId
        ? (await db.select().from(schools).where(eq(schools.id, u.schoolId)).limit(1))[0] ?? null
        : null;
      const customSchoolRow = await db
        .select()
        .from(gameConfig)
        .where(eq(gameConfig.key, `user_school:${u.id}`))
        .limit(1);
      const customSchoolVal = customSchoolRow[0]?.value as { name?: string } | undefined;
      const customSchoolName =
        typeof customSchoolVal?.name === 'string' && customSchoolVal.name.trim()
          ? customSchoolVal.name.trim()
          : null;
      const classRoom = u.classId
        ? (await db.select().from(classes).where(eq(classes.id, u.classId)).limit(1))[0] ?? null
        : null;
      res.json({
        user: { ...u, schoolName: customSchoolName },
        school: customSchoolName
          ? {
              id: school?.id ?? 0,
              code: school?.code ?? 'CUSTOM',
              name: customSchoolName,
              city: school?.city ?? '',
            }
          : school,
        classRoom,
      });
    } catch (err) {
      console.error('GET /api/me failed:', err);
      if (isDatabaseConnectionError(err)) {
        return res.status(503).json({
          error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.',
        });
      }
      res.status(500).json({ error: 'Gagal memuat profil pengguna.' });
    }
  });

  // Save current island checkpoint so player resumes seamlessly on next login
  app.post('/api/me/checkpoint', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const allowedIslands = new Set([
        'smile-central',
        'literacy-island',
        'numeracy-island',
        'english-island',
        'hots-island',
        'life-skill-island',
        'harmony-island',
        'master-island',
        'innovation-island',
        'summit-island',
        'bonus-sky-arena',
        'bonus-galaxy-festival',
      ]);
      const premiumIslands = new Set([
        'life-skill-island',
        'harmony-island',
        'master-island',
        'innovation-island',
        'summit-island',
        'bonus-sky-arena',
        'bonus-galaxy-festival',
      ]);
      const rawSlug = String(req.body?.currentIsland || authUser.currentIsland || 'smile-central');
      if (premiumIslands.has(rawSlug) && !authUser.premiumUnlocked && authUser.role !== 'admin') {
        return res.status(403).json({
          error: 'Level 4 sampai Level 10 memerlukan aktivasi Top-Up QRIS terlebih dahulu.',
        });
      }
      const slug = allowedIslands.has(rawSlug) ? rawSlug : 'smile-central';
      const [updated] = await db
        .update(users)
        .set({ currentIsland: slug, lastActiveAt: new Date() })
        .where(eq(users.id, authUser.id))
        .returning();
      res.json({ user: sanitizeUser(updated) });
    } catch (err) {
      console.error('Checkpoint save error:', err);
      res.status(500).json({ error: 'Gagal menyimpan posisi progres.' });
    }
  });

  app.post('/api/me/stations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const allowedIslands = new Set([
        'smile-central',
        'literacy-island',
        'numeracy-island',
        'english-island',
        'hots-island',
        'life-skill-island',
        'harmony-island',
        'master-island',
        'innovation-island',
        'summit-island',
        'bonus-sky-arena',
        'bonus-galaxy-festival',
      ]);
      const allowedStations = new Set([
        'habit',
        'math',
        'library',
        'hospital',
        'police',
        'fire',
        'uks',
        'pmr',
        'pramuka',
        'market',
        'english_village',
        'lighthouse',
        'tall_building',
        'fishing',
        'boat_race',
        'kite',
        'marble',
        'trash_bin',
        'maze_finish',
      ]);

      const islandSlug = String(req.body?.islandSlug || '').trim();
      const stationKind = String(req.body?.stationKind || '').trim();
      if (!allowedIslands.has(islandSlug) || !allowedStations.has(stationKind)) {
        return res.status(400).json({ error: 'Data pulau atau stasiun tidak valid.' });
      }

      const key = `stations_progress:${authUser.id}`;
      const existingRows = await db
        .select()
        .from(gameConfig)
        .where(eq(gameConfig.key, key))
        .limit(1);
      const currentMap = ((existingRows[0]?.value as Record<string, unknown>) || {}) as Record<
        string,
        string[]
      >;
      const prevList = Array.isArray(currentMap[islandSlug]) ? currentMap[islandSlug] : [];
      const isNewCompletion = !prevList.includes(stationKind);
      const nextList = Array.from(new Set([...prevList, stationKind])).filter((s) =>
        allowedStations.has(s),
      );
      const nextMap: Record<string, string[]> = {
        ...currentMap,
        [islandSlug]: nextList,
      };

      await db
        .insert(gameConfig)
        .values({ key, value: nextMap, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: gameConfig.key,
          set: { value: nextMap, updatedAt: new Date() },
        });

      let healthyHeartBonusXp = 0;
      let updatedUserPayload: ReturnType<typeof sanitizeUser> | undefined;
      if (isNewCompletion) {
        const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
        const curHearts = fresh?.hearts ?? 5;
        const maxHearts = fresh?.maxHearts ?? 5;
        if (fresh && curHearts >= maxHearts) {
          healthyHeartBonusXp = 10;
          const newXp = (fresh.xp ?? 0) + healthyHeartBonusXp;
          const newLevel = computeLevel(newXp);
          const [updated] = await db
            .update(users)
            .set({ xp: newXp, level: newLevel, lastActiveAt: new Date() })
            .where(eq(users.id, authUser.id))
            .returning();
          if (updated) {
            updatedUserPayload = sanitizeUser(updated);
          }
        }
      }

      res.json({
        completedStationsByIsland: nextMap,
        healthyHeartBonusXp,
        ...(updatedUserPayload ? { user: updatedUserPayload } : {}),
      });
    } catch (err) {
      console.error('Station progress save error:', err);
      res.status(500).json({ error: 'Gagal menyimpan progres stasiun.' });
    }
  });

  app.patch('/api/me/avatar', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const raw = (req.body?.avatarConfig || {}) as Partial<AvatarConfig>;
      const characterName = String(raw.characterName || authUser.displayName)
        .trim()
        .slice(0, 24);
      if (!characterName) {
        return res.status(400).json({ error: 'Nama karakter wajib diisi.' });
      }

      const unlocked = new Set(authUser.unlockedAccessories || ['none', 'backpack', 'glasses']);
      const accessory =
        raw.accessory && unlocked.has(raw.accessory) ? raw.accessory : 'backpack';

      const nextAvatar: AvatarConfig = {
        gender: raw.gender === 'female' ? 'female' : 'male',
        hairStyle:
          raw.hairStyle === 'spiky' ||
          raw.hairStyle === 'bob' ||
          raw.hairStyle === 'ponytail' ||
          raw.hairStyle === 'long' ||
          raw.hairStyle === 'bald'
            ? raw.hairStyle
            : 'short',
        hairColor: /^#[0-9a-fA-F]{6}$/.test(String(raw.hairColor || ''))
          ? String(raw.hairColor)
          : '#1E293B',
        shirtColor: /^#[0-9a-fA-F]{6}$/.test(String(raw.shirtColor || ''))
          ? String(raw.shirtColor)
          : '#2563EB',
        pantsColor: /^#[0-9a-fA-F]{6}$/.test(String(raw.pantsColor || ''))
          ? String(raw.pantsColor)
          : '#1E3A8A',
        shoeColor: /^#[0-9a-fA-F]{6}$/.test(String(raw.shoeColor || ''))
          ? String(raw.shoeColor)
          : '#FFFFFF',
        skinColor: /^#[0-9a-fA-F]{6}$/.test(String(raw.skinColor || ''))
          ? String(raw.skinColor)
          : '#F3C6A5',
        accessory,
        characterName,
      };

      const gradeRaw = Number(req.body?.gradeLevel);
      const nextGrade =
        gradeRaw === 7 || gradeRaw === 8 || gradeRaw === 9 ? gradeRaw : authUser.gradeLevel;

      const religionRaw = String(req.body?.religion || authUser.religion || 'Islam');
      const nextReligion = FAITH_PLACES.some((f) => f.religion === religionRaw)
        ? religionRaw
        : authUser.religion;

      const updated = await db
        .update(users)
        .set({
          avatarConfig: nextAvatar,
          gradeLevel: nextGrade,
          religion: nextReligion,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      const safe = sanitizeUser(updated[0]);
      mpServer.syncPlayerProfile(safe.id, {
        characterName: nextAvatar.characterName,
        avatarConfig: nextAvatar,
        gradeLevel: safe.gradeLevel,
      });

      res.json({ user: safe });
    } catch (err) {
      console.error('Avatar update error:', err);
      res.status(500).json({ error: 'Gagal menyimpan konfigurasi avatar.' });
    }
  });

  app.get('/api/world/data', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const allIslands = await db.select().from(islands).orderBy(islands.orderIndex);
      const allQuests = await db
        .select()
        .from(quests)
        .where(eq(quests.isActive, true))
        .orderBy(quests.id);
      const myProgress = await db
        .select()
        .from(questProgress)
        .where(eq(questProgress.userId, authUser.id));
      const myHabits = await db
        .select()
        .from(habitCompletions)
        .where(eq(habitCompletions.userId, authUser.id));
      const myWorship = await db
        .select()
        .from(worshipLogs)
        .where(eq(worshipLogs.userId, authUser.id));
      const catalog = await db.select().from(rewardsCatalog).orderBy(rewardsCatalog.id);

      const leaderboardRows = await db
        .select({
          id: users.id,
          displayName: users.displayName,
          avatarConfig: users.avatarConfig,
          gradeLevel: users.gradeLevel,
          xp: users.xp,
          coins: users.coins,
          level: users.level,
          badges: users.badges,
        })
        .from(users)
        .where(
          authUser.schoolId
            ? and(eq(users.schoolId, authUser.schoolId), eq(users.role, 'student'))
            : eq(users.role, 'student'),
        )
        .orderBy(desc(users.xp))
        .limit(15);

      const safeLeaderboard = leaderboardRows.map((row) => ({
        id: row.id,
        characterName: row.avatarConfig?.characterName || row.displayName,
        gradeLevel: row.gradeLevel,
        xp: row.xp,
        coins: row.coins,
        level: row.level,
        badgeCount: row.badges?.length ?? 0,
      }));

      const stationRows = await db
        .select()
        .from(gameConfig)
        .where(eq(gameConfig.key, `stations_progress:${authUser.id}`))
        .limit(1);
      const completedStationsByIsland = (stationRows[0]?.value || {}) as Record<string, string[]>;

      res.json({
        islands: allIslands,
        quests: allQuests,
        progress: myProgress,
        habitCompletions: myHabits,
        worshipLogs: myWorship,
        completedStationsByIsland,
        rewards: catalog,
        leaderboard: safeLeaderboard,
        multiplayer: mpServer.getActiveStats(),
      });
    } catch (err) {
      console.error('World data error:', err);
      if (isDatabaseConnectionError(err)) {
        return res.status(503).json({
          error: 'Database server belum terhubung. Gunakan koneksi Firebase atau mode lokal.',
        });
      }
      res.status(500).json({ error: 'Gagal memuat data dunia SMILE LEARNING QUEST.' });
    }
  });

  // 7 Kebiasaan Anak Indonesia Hebat completion endpoint (per Level 1..8)
  app.post('/api/habits/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const levelNumber = Math.min(10, Math.max(1, Number(req.body?.levelNumber || authUser.level)));
      const habitCode = String(req.body?.habitCode || '').trim();
      const preparedItems = Array.isArray(req.body?.preparedItems)
        ? req.body.preparedItems.map((x: unknown) => String(x))
        : [];
      const selectedIndex = Number(req.body?.selectedIndex);
      const reflectionNote = String(req.body?.reflectionNote || '').trim().slice(0, 200);

      const habit = SEVEN_HABITS.find((h) => h.code === habitCode);
      if (!habit) {
        return res.status(404).json({ error: 'Kebiasaan tidak ditemukan.' });
      }
      if (preparedItems.length < habit.gearChecklist.length) {
        return res.status(400).json({
          error: 'Centang semua persiapan & perlengkapan terlebih dahulu sebelum menyelesaikan misi kebiasaan.',
        });
      }
      const isCorrect = selectedIndex === habit.correctIndex;
      if (!isCorrect) {
        return res.json({
          isCorrect: false,
          correctIndex: habit.correctIndex,
          explanation: habit.explanation,
          xpAwarded: 0,
          coinsAwarded: 0,
          user: authUser,
        });
      }

      const existing = await db
        .select()
        .from(habitCompletions)
        .where(
          and(
            eq(habitCompletions.userId, authUser.id),
            eq(habitCompletions.levelNumber, levelNumber),
            eq(habitCompletions.habitCode, habitCode),
          ),
        )
        .limit(1);

      let xpAwarded = 0;
      let coinsAwarded = 0;
      if (!existing[0]) {
        xpAwarded = 30;
        coinsAwarded = 10;
        await db.insert(habitCompletions).values({
          userId: authUser.id,
          levelNumber,
          habitCode,
          preparedItems,
          reflectionNote,
          xpAwarded,
          coinsAwarded,
        });
      }

      const [freshUser] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const newXp = (freshUser?.xp ?? 0) + xpAwarded;
      const newCoins = (freshUser?.coins ?? 0) + coinsAwarded;
      const newLevel = computeLevel(newXp);
      const syncedHabitH = await syncAddedHearts(
        authUser.id,
        freshUser?.hearts ?? 5,
        freshUser?.maxHearts ?? 5,
        1,
      );
      const newHearts = syncedHabitH.intHearts;

      const [updatedUser] = await db
        .update(users)
        .set({ xp: newXp, coins: newCoins, level: newLevel, hearts: newHearts, lastActiveAt: new Date() })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        isCorrect: true,
        correctIndex: habit.correctIndex,
        explanation: habit.explanation,
        xpAwarded,
        coinsAwarded,
        user: sanitizeUser(updatedUser),
      });
    } catch (err) {
      console.error('Complete habit error:', err);
      res.status(500).json({ error: 'Gagal menyimpan misi 7 Kebiasaan.' });
    }
  });

  // House of Worship mission completion endpoint
  app.post('/api/worship/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const religion = String(req.body?.religion || authUser.religion);
      const levelNumber = Math.min(8, Math.max(1, Number(req.body?.levelNumber || authUser.level)));
      const preparedItems = Array.isArray(req.body?.preparedItems)
        ? req.body.preparedItems.map((x: unknown) => String(x))
        : [];
      const selectedIndex = Number(req.body?.selectedIndex);

      const faith = FAITH_PLACES.find((f) => f.religion === religion);
      if (!faith) {
        return res.status(404).json({ error: 'Rumah ibadah tidak ditemukan.' });
      }
      if (preparedItems.length < faith.prepChecklist.length) {
        return res.status(400).json({
          error: 'Lengkapi seluruh persiapan & perlengkapan ibadah terlebih dahulu.',
        });
      }
      if (selectedIndex !== faith.correctIndex) {
        return res.json({
          isCorrect: false,
          correctIndex: faith.correctIndex,
          explanation: faith.explanation,
          xpAwarded: 0,
          coinsAwarded: 0,
          user: authUser,
        });
      }

      const alreadyToday = await db
        .select()
        .from(worshipLogs)
        .where(
          and(
            eq(worshipLogs.userId, authUser.id),
            eq(worshipLogs.levelNumber, levelNumber),
            eq(worshipLogs.religion, religion),
          ),
        )
        .limit(1);

      let xpAwarded = 0;
      let coinsAwarded = 0;
      if (!alreadyToday[0]) {
        xpAwarded = 45;
        coinsAwarded = 15;
        await db.insert(worshipLogs).values({
          userId: authUser.id,
          religion,
          levelNumber,
          preparedItems,
          xpAwarded,
          coinsAwarded,
        });
      }

      const [freshUser] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const newXp = (freshUser?.xp ?? 0) + xpAwarded;
      const newCoins = (freshUser?.coins ?? 0) + coinsAwarded;
      const newLevel = computeLevel(newXp);
      const syncedWorshipH = await syncAddedHearts(
        authUser.id,
        freshUser?.hearts ?? 5,
        freshUser?.maxHearts ?? 5,
        1,
      );
      const newHearts = syncedWorshipH.intHearts;

      const [updatedUser] = await db
        .update(users)
        .set({
          religion,
          xp: newXp,
          coins: newCoins,
          level: newLevel,
          hearts: newHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        isCorrect: true,
        correctIndex: faith.correctIndex,
        explanation: faith.explanation,
        xpAwarded,
        coinsAwarded,
        user: sanitizeUser(updatedUser),
      });
    } catch (err) {
      console.error('Worship mission error:', err);
      res.status(500).json({ error: 'Gagal menyelesaikan misi rumah ibadah.' });
    }
  });

  // 5-Question Basic Arithmetic Challenge (+, -, x, /) for Challenge Points (XP & Coins)
  interface MathQuestionInternal {
    op: '+' | '-' | '×' | '÷';
    opLabel: string;
    prompt: string;
    answer: number;
  }
  const mathSessions = new Map<
    string,
    { userId: number; questions: MathQuestionInternal[]; createdAt: number; completed: boolean }
  >();

  function buildFiveMathQuestions(level: number): MathQuestionInternal[] {
    const ops: ('+' | '-' | '×' | '÷')[] = ['+', '-', '×', '÷'];
    const extraOp = ops[Math.floor(Math.random() * ops.length)];
    const sequence = [...ops, extraOp].sort(() => Math.random() - 0.5);
    const scale = Math.min(3, Math.max(1, Math.ceil(level / 3)));

    return sequence.map((op) => {
      if (op === '+') {
        const a = 12 + Math.floor(Math.random() * (45 * scale));
        const b = 11 + Math.floor(Math.random() * (38 * scale));
        return { op, opLabel: 'Penjumlahan', prompt: `${a} + ${b}`, answer: a + b };
      }
      if (op === '-') {
        const b = 10 + Math.floor(Math.random() * (32 * scale));
        const diff = 8 + Math.floor(Math.random() * (40 * scale));
        const a = b + diff;
        return { op, opLabel: 'Pengurangan', prompt: `${a} − ${b}`, answer: diff };
      }
      if (op === '×') {
        const a = 3 + Math.floor(Math.random() * (9 + scale * 3));
        const b = 3 + Math.floor(Math.random() * (9 + scale * 2));
        return { op, opLabel: 'Perkalian', prompt: `${a} × ${b}`, answer: a * b };
      }
      const divisor = 2 + Math.floor(Math.random() * (8 + scale * 2));
      const quotient = 3 + Math.floor(Math.random() * (11 + scale * 3));
      const dividend = divisor * quotient;
      return { op: '÷', opLabel: 'Pembagian', prompt: `${dividend} ÷ ${divisor}`, answer: quotient };
    });
  }

  app.post('/api/math-challenge/start', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const now = Date.now();
      for (const [key, sess] of mathSessions.entries()) {
        if (now - sess.createdAt > 15 * 60 * 1000) {
          mathSessions.delete(key);
        }
      }

      const generated = buildFiveMathQuestions(authUser.level || 1);
      const challengeId = crypto.randomUUID();
      mathSessions.set(challengeId, {
        userId: authUser.id,
        questions: generated,
        createdAt: now,
        completed: false,
      });

      res.json({
        challengeId,
        questions: generated.map((q, idx) => ({
          index: idx,
          op: q.op,
          opLabel: q.opLabel,
          prompt: q.prompt,
        })),
      });
    } catch (err) {
      console.error('Start math challenge error:', err);
      res.status(500).json({ error: 'Gagal memulai tantangan hitung cepat.' });
    }
  });

  app.post('/api/math-challenge/submit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const challengeId = String(req.body?.challengeId || '');
      const answersRaw = req.body?.answers;

      const session = mathSessions.get(challengeId);
      if (!session || session.userId !== authUser.id) {
        return res.status(404).json({ error: 'Sesi tantangan tidak ditemukan atau sudah kedaluwarsa.' });
      }
      if (session.completed) {
        return res.status(409).json({ error: 'Tantangan ini sudah dinilai sebelumnya.' });
      }
      if (!Array.isArray(answersRaw) || answersRaw.length !== 5) {
        return res.status(400).json({ error: 'Harap isi jawaban untuk semua 5 nomor soal.' });
      }

      session.completed = true;
      mathSessions.delete(challengeId);

      let correctCount = 0;
      const results = session.questions.map((q, idx) => {
        const parsed = Number(answersRaw[idx]);
        const isCorrect = Number.isFinite(parsed) && parsed === q.answer;
        if (isCorrect) correctCount += 1;
        return {
          prompt: q.prompt,
          opLabel: q.opLabel,
          userAnswer: Number.isFinite(parsed) ? parsed : null,
          correctAnswer: q.answer,
          isCorrect,
        };
      });

      const xpAwarded = correctCount * 10 + (correctCount === 5 ? 10 : 0);
      const coinsAwarded = correctCount * 4 + (correctCount === 5 ? 5 : 0);

      const [freshUser] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const newXp = (freshUser?.xp ?? 0) + xpAwarded;
      const newCoins = (freshUser?.coins ?? 0) + coinsAwarded;
      const newLevel = computeLevel(newXp);
      const heartBonus = correctCount >= 4 ? 1 : 0;
      const syncedMathH = await syncAddedHearts(
        authUser.id,
        freshUser?.hearts ?? 5,
        freshUser?.maxHearts ?? 5,
        heartBonus,
      );
      const newHearts = syncedMathH.intHearts;

      const [updatedUser] = await db
        .update(users)
        .set({
          xp: newXp,
          coins: newCoins,
          level: newLevel,
          hearts: newHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        correctCount,
        total: 5,
        xpAwarded,
        coinsAwarded,
        heartBonus,
        results,
        user: sanitizeUser(updatedUser),
      });
    } catch (err) {
      console.error('Submit math challenge error:', err);
      res.status(500).json({ error: 'Gagal menilai jawaban tantangan hitung cepat.' });
    }
  });

  // Hearts / Health system: fall damage, half-heart quiz penalty & UKS/Rumah Sakit recovery

  app.get('/api/me/hearts/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const maxH = fresh?.maxHearts ?? 5;
      const precise = await readPreciseHearts(authUser.id, fresh?.hearts ?? maxH, maxH);
      res.json({ hearts: precise, maxHearts: maxH });
    } catch {
      res.status(500).json({ error: 'Gagal memuat status hati.' });
    }
  });

  app.post('/api/me/hearts/half-damage', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const maxH = fresh?.maxHearts ?? 5;
      const curPrecise = await readPreciseHearts(authUser.id, fresh?.hearts ?? maxH, maxH);
      const reduced = Math.max(0, Math.round((curPrecise - 0.5) * 2) / 2);
      const droppedToZero = reduced <= 0;
      const finalPrecise = droppedToZero ? 0.5 : reduced;
      const finalInt = Math.max(1, Math.ceil(finalPrecise));

      await writePreciseHearts(authUser.id, finalPrecise);
      const [updated] = await db
        .update(users)
        .set({ hearts: finalInt, lastActiveAt: new Date() })
        .where(eq(users.id, authUser.id))
        .returning();

      res.json({
        hearts: finalPrecise,
        maxHearts: maxH,
        droppedToZero,
        lowHealth: finalPrecise <= 1.5,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Half heart damage error:', err);
      res.status(500).json({ error: 'Gagal memperbarui status hati.' });
    }
  });

  app.post('/api/me/hearts/damage', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const nowMs = Date.now();
      const lastDmg = lastDamageAtByUser.get(authUser.id) ?? 0;
      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const maxH = fresh?.maxHearts ?? 5;
      const curPrecise = await readPreciseHearts(authUser.id, fresh?.hearts ?? maxH, maxH);
      if (nowMs - lastDmg < 2500) {
        return res.json({
          hearts: curPrecise,
          respawned: false,
          lowHealth: curPrecise <= 1.5,
          user: sanitizeUser(fresh),
        });
      }
      if (lastDamageAtByUser.size > 1000) {
        for (const [k, ts] of lastDamageAtByUser.entries()) {
          if (nowMs - ts > 60_000) lastDamageAtByUser.delete(k);
        }
      }
      lastDamageAtByUser.set(authUser.id, nowMs);
      const reduced = Math.round((curPrecise - 1) * 2) / 2;
      const respawned = reduced <= 0;
      const finalPrecise = respawned ? 1 : reduced;
      const finalHearts = Math.max(1, Math.ceil(finalPrecise));

      await writePreciseHearts(authUser.id, finalPrecise);
      const [updated] = await db
        .update(users)
        .set({ hearts: finalHearts, lastActiveAt: new Date() })
        .where(eq(users.id, authUser.id))
        .returning();

      res.json({
        hearts: finalPrecise,
        respawned,
        lowHealth: finalPrecise <= 1.5,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Heart damage error:', err);
      res.status(500).json({ error: 'Gagal memperbarui status nyawa.' });
    }
  });

  app.post('/api/me/hearts/heal', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const maxH = fresh?.maxHearts ?? 5;
      const prevPrecise = await readPreciseHearts(authUser.id, fresh?.hearts ?? maxH, maxH);
      const nowMs = Date.now();
      const lastHealXp = lastHealXpAtByUser.get(authUser.id) ?? 0;
      const canGainHealXp = prevPrecise < maxH && nowMs - lastHealXp >= 180_000;
      const xpBonus = canGainHealXp ? 10 : 0;
      if (canGainHealXp) {
        if (lastHealXpAtByUser.size > 1000) {
          for (const [k, ts] of lastHealXpAtByUser.entries()) {
            if (nowMs - ts > 180_000) lastHealXpAtByUser.delete(k);
          }
        }
        lastHealXpAtByUser.set(authUser.id, nowMs);
      }
      const newXp = (fresh?.xp ?? 0) + xpBonus;
      const newLevel = computeLevel(newXp);
      const source = req.body?.source === 'uks' ? 'uks' : 'hospital';

      await writePreciseHearts(authUser.id, maxH);
      const [updated] = await db
        .update(users)
        .set({
          hearts: maxH,
          xp: newXp,
          level: newLevel,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      res.json({
        healed: true,
        source,
        hearts: maxH,
        xpBonus,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Hospital/UKS heal error:', err);
      res.status(500).json({ error: 'Gagal memulihkan kesehatan di UKS / Rumah Sakit.' });
    }
  });

  // Track daily coin pickups persistently in gameConfig + persistent puzzle keys
  app.post('/api/world/pickup', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const kind = String(req.body?.kind || '');
      const itemId = String(req.body?.itemId || '').trim().slice(0, 64);
      if (!itemId || (kind !== 'coin' && kind !== 'key')) {
        return res.status(400).json({ error: 'Item tidak valid.' });
      }

      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      if (!fresh) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

      if (kind === 'key') {
        const currentKeys = fresh.collectedKeys || [];
        if (currentKeys.includes(itemId)) {
          return res.json({ alreadyCollected: true, xpAwarded: 0, coinsAwarded: 0, user: sanitizeUser(fresh) });
        }
        const nextKeys = [...currentKeys, itemId];
        const newXp = fresh.xp + 25;
        const newCoins = fresh.coins + 15;
        const newLevel = computeLevel(newXp);
        const [updated] = await db
          .update(users)
          .set({
            collectedKeys: nextKeys,
            xp: newXp,
            coins: newCoins,
            level: newLevel,
            lastActiveAt: new Date(),
          })
          .where(eq(users.id, authUser.id))
          .returning();

        mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });
        return res.json({ alreadyCollected: false, xpAwarded: 25, coinsAwarded: 15, user: sanitizeUser(updated) });
      }

      const dayKey = new Date().toISOString().slice(0, 10);
      const coinConfigKey = `coins_daily:${authUser.id}:${dayKey}`;
      const existingRows = await db
        .select()
        .from(gameConfig)
        .where(eq(gameConfig.key, coinConfigKey))
        .limit(1);
      const rawItems = (existingRows[0]?.value as { items?: string[] } | undefined)?.items;
      const claimedList = Array.isArray(rawItems) ? rawItems.map(String) : [];
      if (claimedList.includes(itemId)) {
        return res.json({ alreadyCollected: true, xpAwarded: 0, coinsAwarded: 0, user: sanitizeUser(fresh) });
      }
      if (claimedList.length >= 120) {
        return res.json({ alreadyCollected: true, xpAwarded: 0, coinsAwarded: 0, user: sanitizeUser(fresh) });
      }
      const nextClaimed = [...claimedList, itemId];
      await db
        .insert(gameConfig)
        .values({ key: coinConfigKey, value: { items: nextClaimed }, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: gameConfig.key,
          set: { value: { items: nextClaimed }, updatedAt: new Date() },
        });

      const newCoins = fresh.coins + 5;
      const [updated] = await db
        .update(users)
        .set({ coins: newCoins, lastActiveAt: new Date() })
        .where(eq(users.id, authUser.id))
        .returning();

      res.json({ alreadyCollected: false, xpAwarded: 0, coinsAwarded: 5, user: sanitizeUser(updated) });
    } catch (err) {
      console.error('World pickup error:', err);
      res.status(500).json({ error: 'Gagal mengambil hadiah dunia 3D.' });
    }
  });

  // Library Homework (PR) & Map Key Puzzle verification
  app.post('/api/homework/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const missionType = String(req.body?.missionType || 'homework');
      const selectedIndex = Number(req.body?.selectedIndex);

      const expectedIndex = missionType === 'map_puzzle' ? 1 : 0;
      if (selectedIndex !== expectedIndex) {
        return res.json({
          isCorrect: false,
          explanation:
            missionType === 'map_puzzle'
              ? 'Periksa kembali petunjuk kompas pulau: kunci rahasia membuka rute belajar tercepat antara Perpustakaan, Rumah Sakit, dan Menara Bertingkat.'
              : 'Baca kembali rangkuman tugas Pekerjaan Rumah (PR) di Perpustakaan dengan teliti.',
          xpAwarded: 0,
          coinsAwarded: 0,
          user: authUser,
        });
      }

      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const xpAwarded = 45;
      const coinsAwarded = 20;
      const newXp = (fresh?.xp ?? 0) + xpAwarded;
      const newCoins = (fresh?.coins ?? 0) + coinsAwarded;
      const newLevel = computeLevel(newXp);
      const syncedHwH = await syncAddedHearts(
        authUser.id,
        fresh?.hearts ?? 5,
        fresh?.maxHearts ?? 5,
        1,
      );
      const newHearts = syncedHwH.intHearts;

      const [updated] = await db
        .update(users)
        .set({
          xp: newXp,
          coins: newCoins,
          level: newLevel,
          hearts: newHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        isCorrect: true,
        explanation:
          missionType === 'map_puzzle'
            ? 'Teka-teki Kunci Peta berhasil dipecahkan! Peta rahasia kepulauan terbuka dan +1 Hati dipulihkan.'
            : 'Pekerjaan Rumah (PR) di Perpustakaan selesai dengan tuntas! Kamu mendapat +45 XP, +20 Koin, dan +1 Hati.',
        xpAwarded,
        coinsAwarded,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Homework puzzle error:', err);
      res.status(500).json({ error: 'Gagal menyimpan misi perpustakaan.' });
    }
  });

  // Eco Cleanup & Waste Sorting Challenge completion endpoint
  app.post('/api/cleanup/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const trashItemsRaw = Array.isArray(req.body?.trashItems) ? req.body.trashItems : [];
      const trashItems = trashItemsRaw
        .map((item: unknown) => String(item).trim().slice(0, 64))
        .filter(Boolean)
        .slice(0, 5);
      const selectedIndex = Number(req.body?.selectedIndex);

      if (trashItems.length === 0) {
        return res.status(400).json({
          error: 'Pungut minimal 1 sampah di pulau terlebih dahulu sebelum membuangnya ke tong sampah.',
        });
      }

      if (selectedIndex !== 0) {
        return res.json({
          isCorrect: false,
          explanation:
            'Ingat prinsip pilah sampah: Daun kering/sisa buah masuk Tong Hijau (Organik), botol plastik & kaleng ke Tong Kuning (Anorganik), dan kertas/karton ke Tong Biru!',
          xpAwarded: 0,
          coinsAwarded: 0,
          heartBonus: 0,
          user: authUser,
        });
      }

      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const count = trashItems.length;
      const xpAwarded = count * 10 + 15;
      const coinsAwarded = count * 5 + 5;
      const heartBonus = count >= 3 ? 1 : 0;

      const newXp = (fresh?.xp ?? 0) + xpAwarded;
      const newCoins = (fresh?.coins ?? 0) + coinsAwarded;
      const newLevel = computeLevel(newXp);
      const syncedCleanH = await syncAddedHearts(
        authUser.id,
        fresh?.hearts ?? 5,
        fresh?.maxHearts ?? 5,
        heartBonus,
      );
      const newHearts = syncedCleanH.intHearts;

      const [updated] = await db
        .update(users)
        .set({
          xp: newXp,
          coins: newCoins,
          level: newLevel,
          hearts: newHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        isCorrect: true,
        cleanedCount: count,
        explanation: `Hebat! ${count} sampah berhasil dipilah dan dibuang ke Tong Sampah dengan benar. Lingkungan pulau menjadi bersih dan asri!`,
        xpAwarded,
        coinsAwarded,
        heartBonus,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Cleanup complete error:', err);
      res.status(500).json({ error: 'Gagal memproses misi kebersihan pulau.' });
    }
  });

  // Misi Khusus Tuan Guru (Eco-Cleanup Stewardship & Collaborative Group Task)
  app.post('/api/tuan-guru/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const missionType = req.body?.missionType === 'group' ? 'group' : 'eco';
      const selectedIndex = Number(req.body?.selectedIndex);
      const carriedTrashCount = Math.max(0, Math.min(5, Number(req.body?.carriedTrashCount || 0)));

      if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
        return res.status(400).json({ error: 'Pilih salah satu jawaban terlebih dahulu.' });
      }

      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      if (!fresh) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

      if (selectedIndex !== 0) {
        return res.json({
          isCorrect: false,
          explanation:
            missionType === 'eco'
              ? 'Tuan Guru Menjawab: "Belum tepat, Nak. Alam hijau—pohon pinus, bambu, dan semak berbunga—akan lestari apabila kita memungut sampah lalu memilahnya ke tong Organik, Anorganik, dan Kertas tanpa merusak tanaman. Coba pikirkan kembali pilihan yang paling menjaga alam."'
              : 'Tuan Guru Menjawab: "Belum tepat, Nak. Tugas kelompok akan terasa ringan dan berkah apabila setiap anggota berbagi peran secara adil, berdiskusi santun, dan memeriksa kebenaran sumber informasi bersama-sama."',
          xpAwarded: 0,
          coinsAwarded: 0,
          heartBonus: 0,
          badgeUnlocked: false,
          user: sanitizeUser(fresh),
        });
      }

      const xpAwarded = 60;
      const bonusCoins = missionType === 'eco' && carriedTrashCount >= 1 ? 10 : 0;
      const coinsAwarded = 25 + bonusCoins;
      const prevHearts = fresh.hearts ?? 5;
      const maxHearts = fresh.maxHearts ?? 5;
      const syncedTgH = await syncAddedHearts(authUser.id, prevHearts, maxHearts, 1);
      const newHearts = syncedTgH.intHearts;
      const heartBonus = newHearts > prevHearts ? 1 : 0;

      const newXp = fresh.xp + xpAwarded;
      const newCoins = fresh.coins + coinsAwarded;
      const newLevel = computeLevel(newXp);
      const hadBadge = (fresh.badges || []).includes('tuan_guru_scholar');
      const nextBadges = Array.from(new Set([...(fresh.badges || []), 'tuan_guru_scholar']));

      const [updated] = await db
        .update(users)
        .set({
          xp: newXp,
          coins: newCoins,
          level: newLevel,
          hearts: newHearts,
          badges: nextBadges,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        isCorrect: true,
        missionType,
        explanation:
          missionType === 'eco'
            ? `Tuan Guru Menjawab: "Alhamdulillah dan luar biasa, Nak! Kepedulianmu menjaga kebersihan pulau dan merawat pepohonan rindang adalah wujud akhlak mulia kepada alam semesta.${bonusCoins > 0 ? ' Terima kasih juga sudah membawa sampah untuk dipilah (+10 Koin bonus)!' : ''}"`
            : 'Tuan Guru Menjawab: "Bagus sekali, Nak! Semangat gotong royong, musyawarah yang santun, dan saling membantu dalam kebaikan adalah bekal pemimpin masa depan. Terus pertahankan!"',
        xpAwarded,
        coinsAwarded,
        heartBonus,
        badgeUnlocked: !hadBadge,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Tuan Guru mission error:', err);
      res.status(500).json({ error: 'Gagal menyimpan misi khusus Tuan Guru.' });
    }
  });

  // Tanya Nasehat Tuan Guru (Interactive Wisdom Answers)
  app.post('/api/tuan-guru/advice', requireAuth, (req, res) => {
    const topic = String(req.body?.topic || 'ilmu').trim();
    const ADVICE_MAP: Record<string, { title: string; answer: string; action: string }> = {
      ilmu: {
        title: 'Nasehat Menuntut Ilmu',
        answer:
          'Tuan Guru Menjawab: "Ilmu itu ibarat cahaya, Nak. Jangan belajar hanya untuk mengejar nilai ujian, melainkan agar kamu paham, bermanfaat bagi sesama, dan rendah hati meski sudah tahu banyak hal. Catat poin penting setiap hari dan jangan malu bertanya saat belum mengerti."',
        action: 'Luangkan 25 menit hari ini untuk mengulang pelajaran yang paling menantang bagimu.',
      },
      adab: {
        title: 'Nasehat Adab & Pergaulan',
        answer:
          'Tuan Guru Menjawab: "Sebelum ilmu tinggi, utamakan adab yang baik. Hormati guru dan orang tuamu, pilih teman yang mengajak pada kebaikan, serta biasakan mengucap tolong, maaf, dan terima kasih. Jangan pernah merundung atau menertawakan kekurangan teman."',
        action: 'Sapa teman dengan ramah dan bantu minimal satu teman belajar hari ini.',
      },
      sukses: {
        title: 'Nasehat Kesuksesan & Disiplin',
        answer:
          'Tuan Guru Menjawab: "Kesuksesan besar selalu dibangun dari kebiasaan kecil yang konsisten: bangun tepat waktu, menepati janji, tidak menunda tugas, dan jujur dalam setiap usaha. Saat gagal, bangkitlah dan pelajari letak kekeliruannya."',
        action: 'Selesaikan satu tugas sekolah lebih awal sebelum bermain.',
      },
      alam: {
        title: 'Nasehat Menjaga Alam & Kebersihan',
        answer:
          'Tuan Guru Menjawab: "Kebersihan adalah sebagian dari iman dan tanda pikiran yang jernih. Membuang sampah sesuai jenisnya, menghemat air serta listrik, dan merawat tanaman di sekitar sekolah adalah cara kita mensyukuri bumi titipan Tuhan."',
        action: 'Pungut dan pilah sampah di sekitar kelas atau halaman rumah hari ini.',
      },
    };
    const chosen = ADVICE_MAP[topic] || ADVICE_MAP.ilmu;
    res.json({ topic, ...chosen });
  });

  // 5-Participant 3D Vehicle Race Reward Endpoint (Car, Motorcycle, Scooter)
  app.post('/api/race/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const vehicleType = String(req.body?.vehicleType || 'car');
      if (!['car', 'motorcycle', 'scooter'].includes(vehicleType)) {
        return res.status(400).json({ error: 'Jenis kendaraan balap tidak valid.' });
      }

      const rawRank = Number(req.body?.rank);
      const rank = Number.isInteger(rawRank) ? Math.min(5, Math.max(1, rawRank)) : 5;
      const rawCoins = Number(req.body?.coinsCollected || 0);
      const coinsCollected = Number.isFinite(rawCoins)
        ? Math.min(50, Math.max(0, Math.floor(rawCoins)))
        : 0;

      const rankXpTable = [110, 80, 55, 38, 25];
      const rankCoinTable = [50, 32, 20, 12, 8];
      const xpAwarded = rankXpTable[rank - 1];
      const coinsAwarded = rankCoinTable[rank - 1] + coinsCollected * 2;

      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      if (!fresh) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

      const prevHearts = fresh.hearts ?? 5;
      const maxHearts = fresh.maxHearts ?? 5;
      const syncedRaceH = await syncAddedHearts(authUser.id, prevHearts, maxHearts, rank <= 3 ? 1 : 0);
      const nextHearts = syncedRaceH.intHearts;
      const heartBonus = nextHearts > prevHearts ? 1 : 0;

      const newXp = fresh.xp + xpAwarded;
      const newCoins = fresh.coins + coinsAwarded;
      const newLevel = computeLevel(newXp);

      const [updated] = await db
        .update(users)
        .set({
          xp: newXp,
          coins: newCoins,
          level: newLevel,
          hearts: nextHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        vehicleType,
        rank,
        coinsCollected,
        xpAwarded,
        coinsAwarded,
        heartBonus,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Vehicle race complete error:', err);
      res.status(500).json({ error: 'Gagal menyimpan hasil balapan kendaraan.' });
    }
  });

  // Taman Labirin 3D Maze Challenge Completion Endpoint
  app.post('/api/maze/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const islandSlug = String(req.body?.islandSlug || authUser.currentIsland || 'smile-central')
        .trim()
        .slice(0, 64);
      const rawDuration = Number(req.body?.durationSec || 30);
      const durationSec = Number.isFinite(rawDuration)
        ? Math.min(600, Math.max(2, Math.round(rawDuration)))
        : 30;
      const rawCoins = Number(req.body?.coinsCollected || 0);
      const coinsCollected = Number.isFinite(rawCoins)
        ? Math.min(3, Math.max(0, Math.floor(rawCoins)))
        : 0;

      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      if (!fresh) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

      const speedBonusXp = durationSec <= 45 ? 15 : 0;
      const xpAwarded = 55 + speedBonusXp;
      const coinsAwarded = 25 + coinsCollected * 10;
      const prevHearts = fresh.hearts ?? 5;
      const maxHearts = fresh.maxHearts ?? 5;
      const syncedMazeH = await syncAddedHearts(authUser.id, prevHearts, maxHearts, 1);
      const nextHearts = syncedMazeH.intHearts;
      const heartBonus = nextHearts > prevHearts ? 1 : 0;

      const newXp = fresh.xp + xpAwarded;
      const newCoins = fresh.coins + coinsAwarded;
      const newLevel = computeLevel(newXp);

      const [updated] = await db
        .update(users)
        .set({
          xp: newXp,
          coins: newCoins,
          level: newLevel,
          hearts: nextHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        islandSlug,
        durationSec,
        coinsCollected,
        xpAwarded,
        coinsAwarded,
        heartBonus,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Maze complete error:', err);
      res.status(500).json({ error: 'Gagal menyimpan hasil tantangan Taman Labirin.' });
    }
  });

  // Mini-Games Reward Endpoint (Memancing, Puncak Menara, Pasar Cerdas, Lomba Perahu)
  app.post('/api/minigame/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const gameType = String(req.body?.gameType || '');
      if (!['fishing', 'tower', 'market', 'boat_race', 'english_village', 'kite', 'marble'].includes(gameType)) {
        return res.status(400).json({ error: 'Jenis mini-game tidak valid.' });
      }

      const rawScore = Number(req.body?.score || 0);
      const score = Number.isFinite(rawScore) ? Math.min(100, Math.max(0, Math.floor(rawScore))) : 0;
      const rawCoins = Number(req.body?.coinsCollected || 0);
      const coinsCollected = Number.isFinite(rawCoins)
        ? Math.min(40, Math.max(0, Math.floor(rawCoins)))
        : 0;
      const rawRank = Number(req.body?.rank || 5);
      const rank = Number.isInteger(rawRank) ? Math.min(5, Math.max(1, rawRank)) : 5;

      let xpAwarded = 40;
      let coinsAwarded = 20;
      let grantHeart = false;

      if (gameType === 'fishing') {
        const fishCount = Math.min(5, score);
        xpAwarded = 35 + fishCount * 12;
        coinsAwarded = 15 + fishCount * 8;
        grantHeart = fishCount >= 3;
      } else if (gameType === 'tower') {
        const floorsCleared = Math.min(5, score);
        xpAwarded = 30 + floorsCleared * 15;
        coinsAwarded = 15 + floorsCleared * 9;
        grantHeart = floorsCleared >= 5;
      } else if (gameType === 'market') {
        const roundsPassed = Math.min(3, score);
        xpAwarded = 35 + roundsPassed * 18;
        coinsAwarded = 20 + roundsPassed * 10;
        grantHeart = roundsPassed >= 3;
      } else if (gameType === 'english_village') {
        const correctCount = Math.min(5, score);
        xpAwarded = 30 + correctCount * 14;
        coinsAwarded = 15 + correctCount * 7;
        grantHeart = correctCount >= 4;
      } else if (gameType === 'kite' || gameType === 'marble') {
        xpAwarded = 30 + Math.round(score * 0.65);
        coinsAwarded = 15 + Math.round(score * 0.35);
        grantHeart = score >= 40;
      } else {
        const rankXpTable = [105, 78, 55, 38, 25];
        const rankCoinTable = [45, 30, 18, 12, 8];
        xpAwarded = rankXpTable[rank - 1];
        coinsAwarded = rankCoinTable[rank - 1] + coinsCollected * 2;
        grantHeart = rank <= 3;
      }

      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      if (!fresh) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

      const prevHearts = fresh.hearts ?? 5;
      const maxHearts = fresh.maxHearts ?? 5;
      const syncedMgH = await syncAddedHearts(authUser.id, prevHearts, maxHearts, grantHeart ? 1 : 0);
      const nextHearts = syncedMgH.intHearts;
      const heartBonus = nextHearts > prevHearts ? 1 : 0;

      const newXp = fresh.xp + xpAwarded;
      const newCoins = fresh.coins + coinsAwarded;
      const newLevel = computeLevel(newXp);

      const [updated] = await db
        .update(users)
        .set({
          xp: newXp,
          coins: newCoins,
          level: newLevel,
          hearts: nextHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        gameType,
        score,
        rank,
        xpAwarded,
        coinsAwarded,
        heartBonus,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Minigame complete error:', err);
      res.status(500).json({ error: 'Gagal menyimpan hasil mini-game.' });
    }
  });

  app.get('/api/quests/:id/questions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const questId = Number(req.params.id);
      if (!Number.isInteger(questId) || questId <= 0) {
        return res.status(400).json({ error: 'ID misi tidak valid.' });
      }
      const questRows = await db.select().from(quests).where(eq(quests.id, questId)).limit(1);
      if (!questRows[0]) {
        return res.status(404).json({ error: 'Misi tidak ditemukan.' });
      }
      const rawRows = await db
        .select({
          id: questions.id,
          questId: questions.questId,
          islandSlug: questions.islandSlug,
          gradeLevel: questions.gradeLevel,
          competency: questions.competency,
          indicator: questions.indicator,
          difficulty: questions.difficulty,
          questionFormat: questions.questionFormat,
          promptText: questions.promptText,
          stimulusData: questions.stimulusData,
          options: questions.options,
          correctIndex: questions.correctIndex,
        })
        .from(questions)
        .where(and(eq(questions.questId, questId), eq(questions.isActive, true)))
        .orderBy(questions.id);

      const qRows = rawRows.map(({ correctIndex, ...rest }) => {
        const shuffled = shuffleOptionsDeterministic(
          rest.options,
          correctIndex,
          `${req.authUser!.id}:${rest.id}`,
        );
        return {
          ...rest,
          options: shuffled.options,
        };
      });

      const previousAttempts = await db
        .select({
          questionId: quizAttempts.questionId,
          isCorrect: quizAttempts.isCorrect,
        })
        .from(quizAttempts)
        .where(and(eq(quizAttempts.userId, req.authUser!.id), eq(quizAttempts.questId, questId)));

      res.json({
        quest: questRows[0],
        questions: qRows,
        previousAttempts,
      });
    } catch (err) {
      console.error('Load quest questions error:', err);
      res.status(500).json({ error: 'Gagal memuat soal misi.' });
    }
  });

  app.post('/api/quests/:id/submit-answer', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const questId = Number(req.params.id);
      const questionId = Number(req.body?.questionId);
      const selectedIndex = Number(req.body?.selectedIndex);

      if (
        !Number.isInteger(questId) ||
        !Number.isInteger(questionId) ||
        !Number.isInteger(selectedIndex) ||
        selectedIndex < 0 ||
        selectedIndex > 3
      ) {
        return res.status(400).json({ error: 'Payload jawaban tidak valid.' });
      }

      const [questRow] = await db.select().from(quests).where(eq(quests.id, questId)).limit(1);
      const [questionRow] = await db
        .select()
        .from(questions)
        .where(and(eq(questions.id, questionId), eq(questions.questId, questId)))
        .limit(1);

      if (!questRow || !questionRow) {
        return res.status(404).json({ error: 'Soal atau misi tidak ditemukan.' });
      }

      const shuffled = shuffleOptionsDeterministic(
        questionRow.options,
        questionRow.correctIndex,
        `${authUser.id}:${questionRow.id}`,
      );
      const isCorrect = selectedIndex === shuffled.correctIndex;

      const alreadyCorrect = await db
        .select({ id: quizAttempts.id })
        .from(quizAttempts)
        .where(
          and(
            eq(quizAttempts.userId, authUser.id),
            eq(quizAttempts.questionId, questionId),
            eq(quizAttempts.isCorrect, true),
          ),
        )
        .limit(1);

      const xpPerQuestion = questionRow.difficulty === 'HOTS' ? 50 : 35;
      const coinsPerQuestion = questionRow.difficulty === 'HOTS' ? 15 : 10;

      const xpAwarded = isCorrect && alreadyCorrect.length === 0 ? xpPerQuestion : 0;
      const coinsAwarded = isCorrect && alreadyCorrect.length === 0 ? coinsPerQuestion : 0;

      await db.insert(quizAttempts).values({
        userId: authUser.id,
        questionId,
        questId,
        selectedIndex,
        isCorrect,
        xpAwarded,
        coinsAwarded,
      });

      const questQuestions = await db
        .select({ id: questions.id })
        .from(questions)
        .where(and(eq(questions.questId, questId), eq(questions.isActive, true)));

      const correctQuestionsRows = await db
        .selectDistinct({ questionId: quizAttempts.questionId })
        .from(quizAttempts)
        .where(
          and(
            eq(quizAttempts.userId, authUser.id),
            eq(quizAttempts.questId, questId),
            eq(quizAttempts.isCorrect, true),
          ),
        );

      const totalQuestions = questQuestions.length;
      const solvedCount = correctQuestionsRows.length;
      const isQuestNowComplete = totalQuestions > 0 && solvedCount >= totalQuestions;

      const existingProg = await db
        .select()
        .from(questProgress)
        .where(and(eq(questProgress.userId, authUser.id), eq(questProgress.questId, questId)))
        .limit(1);

      let bonusXp = 0;
      let bonusCoins = 0;
      let unlockedBadge: string | null = null;

      if (isQuestNowComplete && existingProg[0]?.status !== 'completed') {
        bonusXp = questRow.xpReward;
        bonusCoins = questRow.coinReward;
        if (questRow.badgeReward && !(authUser.badges || []).includes(questRow.badgeReward)) {
          unlockedBadge = questRow.badgeReward;
        }
      }

      const totalXpDelta = xpAwarded + bonusXp;
      const totalCoinsDelta = coinsAwarded + bonusCoins;

      await db
        .insert(questProgress)
        .values({
          userId: authUser.id,
          questId,
          status: isQuestNowComplete ? 'completed' : 'in_progress',
          score: solvedCount,
          totalQuestions,
          xpEarned: (existingProg[0]?.xpEarned ?? 0) + totalXpDelta,
          coinsEarned: (existingProg[0]?.coinsEarned ?? 0) + totalCoinsDelta,
          completedAt: isQuestNowComplete ? new Date() : null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [questProgress.userId, questProgress.questId],
          set: {
            status: isQuestNowComplete ? 'completed' : 'in_progress',
            score: solvedCount,
            totalQuestions,
            xpEarned: sql`${questProgress.xpEarned} + ${totalXpDelta}`,
            coinsEarned: sql`${questProgress.coinsEarned} + ${totalCoinsDelta}`,
            completedAt: isQuestNowComplete ? new Date() : null,
            updatedAt: new Date(),
          },
        });

      const [freshUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, authUser.id))
        .limit(1);

      const newXp = (freshUser?.xp ?? 0) + totalXpDelta;
      const newCoins = (freshUser?.coins ?? 0) + totalCoinsDelta;
      const newLevel = computeLevel(newXp);
      const nextBadges = unlockedBadge
        ? Array.from(new Set([...(freshUser?.badges || []), unlockedBadge]))
        : freshUser?.badges || [];
      const maxH = freshUser?.maxHearts ?? 5;
      const prevPrecise = await readPreciseHearts(authUser.id, freshUser?.hearts ?? maxH, maxH);
      const nextPrecise = isQuestNowComplete
        ? Math.min(maxH, Math.round((prevPrecise + 1) * 2) / 2)
        : prevPrecise;
      if (isQuestNowComplete) {
        await writePreciseHearts(authUser.id, nextPrecise);
      }
      const newHearts = Math.max(1, Math.ceil(nextPrecise));

      const [updatedUser] = await db
        .update(users)
        .set({
          xp: newXp,
          coins: newCoins,
          level: newLevel,
          hearts: newHearts,
          badges: nextBadges,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        isCorrect,
        correctIndex: shuffled.correctIndex,
        explanation: questionRow.explanation,
        xpAwarded: totalXpDelta,
        coinsAwarded: totalCoinsDelta,
        questCompleted: isQuestNowComplete,
        hearts: nextPrecise,
        heartGained: isQuestNowComplete ? Math.max(0, nextPrecise - prevPrecise) : 0,
        unlockedBadge,
        solvedCount,
        totalQuestions,
        user: sanitizeUser(updatedUser),
      });
    } catch (err) {
      console.error('Submit answer error:', err);
      res.status(500).json({ error: 'Gagal memvalidasi jawaban.' });
    }
  });

  app.post('/api/rewards/unlock', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const code = String(req.body?.code || '').trim();
      const [item] = await db
        .select()
        .from(rewardsCatalog)
        .where(and(eq(rewardsCatalog.code, code), eq(rewardsCatalog.category, 'accessory')))
        .limit(1);

      if (!item) {
        return res.status(404).json({ error: 'Aksesori tidak ditemukan.' });
      }
      const [freshUser] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      if (!freshUser) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

      const currentUnlocked = freshUser.unlockedAccessories || ['none', 'backpack', 'glasses'];
      if (currentUnlocked.includes(code)) {
        return res.json({ user: sanitizeUser(freshUser), message: 'Aksesori sudah dimiliki.' });
      }
      if (freshUser.coins < item.costCoins) {
        return res.status(400).json({
          error: `Koin belum cukup. Dibutuhkan ${item.costCoins} koin.`,
        });
      }

      const [updated] = await db
        .update(users)
        .set({
          coins: freshUser.coins - item.costCoins,
          unlockedAccessories: [...currentUnlocked, code],
        })
        .where(eq(users.id, authUser.id))
        .returning();

      res.json({ user: sanitizeUser(updated), message: `${item.name} berhasil dibuka!` });
    } catch (err) {
      console.error('Unlock reward error:', err);
      res.status(500).json({ error: 'Gagal membuka aksesori.' });
    }
  });

  // Teacher & Admin APIs
  app.get(
    '/api/teacher/overview',
    requireAuth,
    requireRole('teacher', 'admin'),
    async (req: AuthRequest, res) => {
      try {
        const authUser = req.authUser!;
        const classRows = await db
          .select()
          .from(classes)
          .where(authUser.schoolId ? eq(classes.schoolId, authUser.schoolId) : sql`true`);

        const studentRows = await db
          .select({
            id: users.id,
            displayName: users.displayName,
            classId: users.classId,
            gradeLevel: users.gradeLevel,
            xp: users.xp,
            coins: users.coins,
            level: users.level,
            badges: users.badges,
            lastActiveAt: users.lastActiveAt,
          })
          .from(users)
          .where(
            authUser.schoolId
              ? and(eq(users.schoolId, authUser.schoolId), eq(users.role, 'student'))
              : eq(users.role, 'student'),
          )
          .orderBy(desc(users.xp));

        const attempts = await db
          .select({
            id: quizAttempts.id,
            userId: quizAttempts.userId,
            questionId: quizAttempts.questionId,
            isCorrect: quizAttempts.isCorrect,
            xpAwarded: quizAttempts.xpAwarded,
            answeredAt: quizAttempts.answeredAt,
            islandSlug: questions.islandSlug,
            competency: questions.competency,
            promptText: questions.promptText,
          })
          .from(quizAttempts)
          .innerJoin(questions, eq(quizAttempts.questionId, questions.id))
          .orderBy(desc(quizAttempts.answeredAt))
          .limit(200);

        const progressRows = await db.select().from(questProgress);

        const studentStats = studentRows.map((s) => {
          const sAttempts = attempts.filter((a) => a.userId === s.id);
          const litAttempts = sAttempts.filter((a) => a.islandSlug === 'literacy-island');
          const numAttempts = sAttempts.filter((a) => a.islandSlug === 'numeracy-island');
          const completedQuests = progressRows.filter(
            (p) => p.userId === s.id && p.status === 'completed',
          ).length;

          const calcAcc = (arr: typeof sAttempts) =>
            arr.length === 0
              ? null
              : Math.round((arr.filter((a) => a.isCorrect).length / arr.length) * 100);

          const className = classRows.find((c) => c.id === s.classId)?.name ?? `Kelas ${s.gradeLevel}`;
          return {
            ...s,
            className,
            completedQuests,
            totalAttempts: sAttempts.length,
            literacyAccuracy: calcAcc(litAttempts),
            numeracyAccuracy: calcAcc(numAttempts),
          };
        });

        const compMap = new Map<string, { competency: string; total: number; correct: number }>();
        for (const a of attempts) {
          const cur = compMap.get(a.competency) || {
            competency: a.competency,
            total: 0,
            correct: 0,
          };
          cur.total += 1;
          if (a.isCorrect) cur.correct += 1;
          compMap.set(a.competency, cur);
        }

        const recentHistory = attempts.slice(0, 25).map((a) => {
          const st = studentRows.find((s) => s.id === a.userId);
          return {
            id: a.id,
            studentName: st?.displayName ?? 'Siswa',
            islandSlug: a.islandSlug,
            competency: a.competency,
            isCorrect: a.isCorrect,
            xpAwarded: a.xpAwarded,
            answeredAt: a.answeredAt,
          };
        });

        res.json({
          classes: classRows,
          students: studentStats,
          competencies: Array.from(compMap.values()),
          recentHistory,
        });
      } catch (err) {
        console.error('Teacher overview error:', err);
        res.status(500).json({ error: 'Gagal memuat data dashboard guru.' });
      }
    },
  );

  app.get(
    '/api/teacher/questions',
    requireAuth,
    requireRole('teacher', 'admin'),
    async (_req, res) => {
      try {
        const allQuestions = await db.select().from(questions).orderBy(desc(questions.id));
        const allQuests = await db.select().from(quests).orderBy(quests.id);
        res.json({ questions: allQuestions, quests: allQuests });
      } catch (err) {
        console.error('Teacher questions error:', err);
        res.status(500).json({ error: 'Gagal memuat bank soal.' });
      }
    },
  );

  app.post(
    '/api/teacher/questions',
    requireAuth,
    requireRole('teacher', 'admin'),
    async (req: AuthRequest, res) => {
      try {
        const {
          questId,
          islandSlug,
          gradeLevel,
          competency,
          indicator,
          difficulty,
          questionFormat,
          promptText,
          stimulusData,
          options,
          correctIndex,
          explanation,
        } = req.body || {};

        if (
          !islandSlug ||
          !competency ||
          !promptText ||
          !Array.isArray(options) ||
          options.length !== 4 ||
          !explanation
        ) {
          return res.status(400).json({
            error: 'Lengkapi pulau, kompetensi, pertanyaan, 4 pilihan jawaban, dan pembahasan.',
          });
        }

        const cleanOptions = options.map((o: unknown) => String(o).trim());
        if (cleanOptions.some((o: string) => !o)) {
          return res.status(400).json({ error: 'Semua 4 pilihan jawaban harus diisi.' });
        }

        const cIdx = Number(correctIndex);
        if (!Number.isInteger(cIdx) || cIdx < 0 || cIdx > 3) {
          return res.status(400).json({ error: 'Indeks jawaban benar harus antara 0 dan 3.' });
        }

        const inserted = await db
          .insert(questions)
          .values({
            questId: questId ? Number(questId) : null,
            islandSlug: String(islandSlug),
            gradeLevel: [7, 8, 9].includes(Number(gradeLevel)) ? Number(gradeLevel) : 7,
            competency: String(competency).trim(),
            indicator: String(indicator || competency).trim(),
            difficulty: ['Mudah', 'Sedang', 'HOTS'].includes(String(difficulty))
              ? String(difficulty)
              : 'HOTS',
            questionFormat: ['text', 'passage', 'table', 'chart', 'case_study'].includes(
              String(questionFormat),
            )
              ? String(questionFormat)
              : 'text',
            promptText: String(promptText).trim(),
            stimulusData: stimulusData || null,
            options: cleanOptions,
            correctIndex: cIdx,
            explanation: String(explanation).trim(),
            createdByUserId: req.authUser!.id,
            isActive: true,
          })
          .returning();

        res.status(201).json({ question: inserted[0] });
      } catch (err) {
        console.error('Create question error:', err);
        res.status(500).json({ error: 'Gagal menyimpan soal baru ke bank soal.' });
      }
    },
  );

  app.delete(
    '/api/teacher/questions/:id',
    requireAuth,
    requireRole('teacher', 'admin'),
    async (req, res) => {
      try {
        const qId = Number(req.params.id);
        if (!Number.isInteger(qId) || qId <= 0) {
          return res.status(400).json({ error: 'ID soal tidak valid.' });
        }
        await db.update(questions).set({ isActive: false }).where(eq(questions.id, qId));
        res.json({ ok: true });
      } catch (err) {
        console.error('Delete question error:', err);
        res.status(500).json({ error: 'Gagal menonaktifkan soal.' });
      }
    },
  );

  app.get(
    '/api/admin/overview',
    requireAuth,
    requireRole('admin'),
    async (_req, res) => {
      try {
        const allSchools = await db.select().from(schools).orderBy(schools.id);
        const allClasses = await db.select().from(classes).orderBy(classes.id);
        const allUsers = await db
          .select({
            id: users.id,
            displayName: users.displayName,
            username: users.username,
            role: users.role,
            schoolId: users.schoolId,
            classId: users.classId,
            gradeLevel: users.gradeLevel,
            xp: users.xp,
            coins: users.coins,
            level: users.level,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(desc(users.id));
        const allIslands = await db.select().from(islands).orderBy(islands.orderIndex);
        const allQuests = await db.select().from(quests).orderBy(quests.id);
        const allRewards = await db.select().from(rewardsCatalog).orderBy(rewardsCatalog.id);
        const cfgRows = await db.select().from(gameConfig).where(eq(gameConfig.key, 'core'));
        const topupCfg = await getTopupConfig();
        const topupReqs = await getTopupRequests();
        const topupLogs = await getTopupLogs();
        const resetReqs = await getResetRequests();
        const attemptsCount = await db.select({ total: sql<number>`count(*)::int` }).from(quizAttempts);

        const customSchoolRows = await db
          .select({ key: gameConfig.key, value: gameConfig.value })
          .from(gameConfig)
          .where(like(gameConfig.key, 'user_school:%'));
        const schoolNameByUserId = new Map<number, string>();
        for (const row of customSchoolRows) {
          const uidNum = Number(row.key.replace('user_school:', ''));
          const val = row.value as { name?: string } | undefined;
          if (Number.isInteger(uidNum) && uidNum > 0 && typeof val?.name === 'string' && val.name.trim()) {
            schoolNameByUserId.set(uidNum, val.name.trim());
          }
        }
        const usersWithSchool = allUsers.map((u) => ({
          ...u,
          schoolName: schoolNameByUserId.get(u.id) ?? null,
        }));

        res.json({
          schools: allSchools,
          classes: allClasses,
          users: usersWithSchool,
          islands: allIslands,
          quests: allQuests,
          rewards: allRewards,
          config: cfgRows[0]?.value ?? {},
          topupConfig: topupCfg,
          topupRequests: topupReqs,
          topupLogs,
          passwordResetRequests: resetReqs,
          stats: {
            totalUsers: allUsers.length,
            totalStudents: allUsers.filter((u) => u.role === 'student').length,
            totalTeachers: allUsers.filter((u) => u.role === 'teacher').length,
            totalAttempts: attemptsCount[0]?.total ?? 0,
            multiplayer: mpServer.getActiveStats(),
          },
        });
      } catch (err) {
        console.error('Admin overview error:', err);
        res.status(500).json({ error: 'Gagal memuat data administrator.' });
      }
    },
  );

  app.post('/api/admin/schools', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const code = String(req.body?.code || '').trim().toUpperCase();
      const name = String(req.body?.name || '').trim();
      const city = String(req.body?.city || '').trim();
      if (!code || !name || !city) {
        return res.status(400).json({ error: 'Kode sekolah, nama sekolah, dan kota wajib diisi.' });
      }
      const inserted = await db
        .insert(schools)
        .values({ code, name, city, isActive: true })
        .returning();
      res.status(201).json({ school: inserted[0] });
    } catch (err) {
      console.error('Admin create school error:', err);
      res.status(500).json({ error: 'Gagal menambah sekolah. Pastikan kode sekolah unik.' });
    }
  });

  app.post('/api/admin/classes', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const schoolId = Number(req.body?.schoolId);
      const name = String(req.body?.name || '').trim();
      const gradeLevel = Number(req.body?.gradeLevel);
      const teacherName = String(req.body?.teacherName || '').trim();
      if (!schoolId || !name || ![7, 8, 9].includes(gradeLevel)) {
        return res.status(400).json({ error: 'Data kelas tidak valid.' });
      }
      const inserted = await db
        .insert(classes)
        .values({ schoolId, name, gradeLevel, teacherName })
        .returning();
      res.status(201).json({ classRoom: inserted[0] });
    } catch (err) {
      console.error('Admin create class error:', err);
      res.status(500).json({ error: 'Gagal menambah kelas.' });
    }
  });

  app.patch('/api/admin/users/:id/role', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: 'ID pengguna tidak valid.' });
      }
      const role = String(req.body?.role || '');
      if (!['student', 'teacher'].includes(role)) {
        return res.status(403).json({
          error: 'Peran admin hanya diperuntukkan bagi akun Google Master Admin (opa.alam03@gmail.com).',
        });
      }
      const [targetUser] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      if (!targetUser) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      if ((targetUser.email || '').trim().toLowerCase() === 'opa.alam03@gmail.com') {
        return res.status(403).json({ error: 'Peran akun Master Admin tidak dapat diubah.' });
      }
      const [updated] = await db
        .update(users)
        .set({ role })
        .where(eq(users.id, targetId))
        .returning();
      res.json({ user: sanitizeUser(updated) });
    } catch (err) {
      console.error('Admin update role error:', err);
      res.status(500).json({ error: 'Gagal mengubah peran pengguna.' });
    }
  });

  app.patch('/api/admin/islands/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const islandId = Number(req.params.id);
      if (!Number.isInteger(islandId) || islandId <= 0) {
        return res.status(400).json({ error: 'ID pulau tidak valid.' });
      }
      const isUnlockedDefault = Boolean(req.body?.isUnlockedDefault);
      const minLevel = Math.min(20, Math.max(1, Math.round(Number(req.body?.minLevel || 1))));
      const [updated] = await db
        .update(islands)
        .set({ isUnlockedDefault, minLevel })
        .where(eq(islands.id, islandId))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Pulau tidak ditemukan.' });
      res.json({ island: updated });
    } catch (err) {
      console.error('Admin update island error:', err);
      res.status(500).json({ error: 'Gagal memperbarui status pulau.' });
    }
  });

  app.patch('/api/admin/config', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const value = (req.body?.value || {}) as Record<string, unknown>;
      const [updated] = await db
        .insert(gameConfig)
        .values({ key: 'core', value, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: gameConfig.key,
          set: { value, updatedAt: new Date() },
        })
        .returning();
      res.json({ config: updated.value });
    } catch (err) {
      console.error('Admin config error:', err);
      res.status(500).json({ error: 'Gagal menyimpan konfigurasi game.' });
    }
  });

  // Top Up Configuration & Management (Administrator + In-Game Shop)
  interface TopupPackage {
    id: string;
    name: string;
    coins: number;
    bonusXp: number;
    healHearts: boolean;
    priceLabel: string;
    active: boolean;
  }

  interface TopupConfig {
    enabled: boolean;
    note: string;
    packages: TopupPackage[];
  }

  interface TopupRequestItem {
    id: string;
    userId: number;
    username: string;
    displayName: string;
    packageId: string;
    packageName: string;
    coins: number;
    bonusXp: number;
    healHearts: boolean;
    note: string;
    status: 'pending' | 'approved' | 'rejected';
    createdAt: string;
    resolvedAt?: string;
    resolvedBy?: string;
  }

  interface TopupLogItem {
    id: string;
    userId: number;
    displayName: string;
    coins: number;
    bonusXp: number;
    healHearts: boolean;
    source: 'direct_admin' | 'request_approved';
    note: string;
    adminName: string;
    createdAt: string;
  }

  const DEFAULT_TOPUP_CONFIG: TopupConfig = {
    enabled: true,
    note: 'Ajukan paket Top Up Koin di bawah ini. Administrator akan memverifikasi dan mengirimkan koin ke akun Anda.',
    packages: [
      {
        id: 'pkg-50',
        name: 'Paket Pemula 50 Koin',
        coins: 50,
        bonusXp: 0,
        healHearts: false,
        priceLabel: 'Voucher Dasar',
        active: true,
      },
      {
        id: 'pkg-150',
        name: 'Paket Penjelajah 150 Koin',
        coins: 150,
        bonusXp: 25,
        healHearts: false,
        priceLabel: 'Voucher Prestasi',
        active: true,
      },
      {
        id: 'pkg-500',
        name: 'Paket Juara 500 Koin',
        coins: 500,
        bonusXp: 75,
        healHearts: true,
        priceLabel: 'Voucher Spesial',
        active: true,
      },
    ],
  };

  async function getTopupConfig(): Promise<TopupConfig> {
    const rows = await db
      .select()
      .from(gameConfig)
      .where(eq(gameConfig.key, 'topup_config'))
      .limit(1);
    const val = rows[0]?.value as Partial<TopupConfig> | undefined;
    if (!val || !Array.isArray(val.packages)) {
      return DEFAULT_TOPUP_CONFIG;
    }
    return {
      enabled: typeof val.enabled === 'boolean' ? val.enabled : true,
      note: typeof val.note === 'string' ? val.note : DEFAULT_TOPUP_CONFIG.note,
      packages: val.packages,
    };
  }

  async function getTopupRequests(): Promise<TopupRequestItem[]> {
    const rows = await db
      .select()
      .from(gameConfig)
      .where(eq(gameConfig.key, 'topup_requests'))
      .limit(1);
    const arr = rows[0]?.value?.items;
    return Array.isArray(arr) ? (arr as TopupRequestItem[]) : [];
  }

  async function getTopupLogs(): Promise<TopupLogItem[]> {
    const rows = await db
      .select()
      .from(gameConfig)
      .where(eq(gameConfig.key, 'topup_logs'))
      .limit(1);
    const arr = rows[0]?.value?.items;
    return Array.isArray(arr) ? (arr as TopupLogItem[]) : [];
  }

  async function appendTopupLog(entry: TopupLogItem): Promise<void> {
    const current = await getTopupLogs();
    const next = [entry, ...current].slice(0, 100);
    await db
      .insert(gameConfig)
      .values({ key: 'topup_logs', value: { items: next }, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: gameConfig.key,
        set: { value: { items: next }, updatedAt: new Date() },
      });
  }

  app.get('/api/topup/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const cfg = await getTopupConfig();
      const allReqs = await getTopupRequests();
      const myRequests = allReqs.filter((r) => r.userId === authUser.id).slice(0, 15);
      res.json({
        config: {
          enabled: cfg.enabled,
          note: cfg.note,
          packages: cfg.packages.filter((p) => p.active),
        },
        myRequests,
      });
    } catch (err) {
      console.error('Get topup status error:', err);
      res.status(500).json({ error: 'Gagal memuat status Top Up.' });
    }
  });

  app.post('/api/topup/request', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const packageId = String(req.body?.packageId || '').trim();
      const note = String(req.body?.note || '').trim().slice(0, 120);

      const cfg = await getTopupConfig();
      if (!cfg.enabled) {
        return res.status(403).json({
          error: 'Layanan pengajuan Top Up sedang dinonaktifkan oleh Administrator.',
        });
      }

      const pkg = cfg.packages.find((p) => p.id === packageId && p.active);
      if (!pkg) {
        return res.status(404).json({ error: 'Paket Top Up tidak ditemukan atau tidak aktif.' });
      }

      const allReqs = await getTopupRequests();
      const myPending = allReqs.filter(
        (r) => r.userId === authUser.id && r.status === 'pending',
      );
      if (myPending.length >= 3) {
        return res.status(400).json({
          error: 'Anda masih memiliki 3 pengajuan Top Up yang menunggu persetujuan Administrator.',
        });
      }

      const item: TopupRequestItem = {
        id: crypto.randomUUID(),
        userId: authUser.id,
        username: authUser.username || authUser.email,
        displayName: authUser.displayName,
        packageId: pkg.id,
        packageName: pkg.name,
        coins: pkg.coins,
        bonusXp: pkg.bonusXp,
        healHearts: pkg.healHearts,
        note: note || 'Pengajuan dari Toko Penjelajah',
        status: 'pending',
        createdAt: new Date().toISOString(),
      };

      const nextReqs = [item, ...allReqs].slice(0, 120);
      await db
        .insert(gameConfig)
        .values({ key: 'topup_requests', value: { items: nextReqs }, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: gameConfig.key,
          set: { value: { items: nextReqs }, updatedAt: new Date() },
        });

      res.status(201).json({
        request: item,
        message: `Pengajuan ${pkg.name} berhasil dikirim ke Administrator!`,
      });
    } catch (err) {
      console.error('Create topup request error:', err);
      res.status(500).json({ error: 'Gagal mengirim pengajuan Top Up.' });
    }
  });

  app.put('/api/admin/topup/config', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const enabled = Boolean(req.body?.enabled);
      const note = String(req.body?.note || DEFAULT_TOPUP_CONFIG.note).trim().slice(0, 240);
      const rawPackages = Array.isArray(req.body?.packages) ? req.body.packages : [];

      const sanitizedPackages: TopupPackage[] = rawPackages
        .slice(0, 12)
        .map((p: Record<string, unknown>, idx: number) => {
          const coins = Math.max(1, Math.min(100000, Math.round(Number(p.coins || 50))));
          const bonusXp = Math.max(0, Math.min(10000, Math.round(Number(p.bonusXp || 0))));
          const name = String(p.name || `Paket ${coins} Koin`).trim().slice(0, 60);
          const priceLabel = String(p.priceLabel || 'Paket Resmi').trim().slice(0, 40);
          const id = String(p.id || `pkg-${idx + 1}`).trim().slice(0, 40);
          return {
            id,
            name,
            coins,
            bonusXp,
            healHearts: Boolean(p.healHearts),
            priceLabel,
            active: p.active !== false,
          };
        });

      if (sanitizedPackages.length === 0) {
        return res.status(400).json({ error: 'Minimal harus ada 1 paket Top Up.' });
      }

      const nextCfg: TopupConfig = { enabled, note, packages: sanitizedPackages };
      await db
        .insert(gameConfig)
        .values({ key: 'topup_config', value: nextCfg as unknown as Record<string, unknown>, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: gameConfig.key,
          set: { value: nextCfg as unknown as Record<string, unknown>, updatedAt: new Date() },
        });

      res.json({ topupConfig: nextCfg });
    } catch (err) {
      console.error('Admin update topup config error:', err);
      res.status(500).json({ error: 'Gagal menyimpan pengaturan Top Up.' });
    }
  });

  app.post('/api/admin/topup/direct', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
    try {
      const adminUser = req.authUser!;
      const userId = Number(req.body?.userId);
      const coins = Math.round(Number(req.body?.coins || 0));
      const bonusXp = Math.max(0, Math.min(10000, Math.round(Number(req.body?.bonusXp || 0))));
      const healHearts = Boolean(req.body?.healHearts);
      const note = String(req.body?.note || 'Top Up langsung oleh Administrator').trim().slice(0, 120);

      if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({ error: 'Pilih akun penerima Top Up yang valid.' });
      }
      if (!Number.isFinite(coins) || coins < 1 || coins > 100000) {
        return res.status(400).json({ error: 'Jumlah koin Top Up harus antara 1 hingga 100.000.' });
      }

      const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!target) {
        return res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      }

      const nextXp = target.xp + bonusXp;
      const nextLevel = computeLevel(nextXp);
      const nextHearts = healHearts ? target.maxHearts : target.hearts;

      const [updated] = await db
        .update(users)
        .set({
          coins: sql`${users.coins} + ${coins}`,
          xp: nextXp,
          level: nextLevel,
          hearts: nextHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning();

      mpServer.syncPlayerProfile(userId, { level: nextLevel, xp: nextXp });

      await appendTopupLog({
        id: crypto.randomUUID(),
        userId: updated.id,
        displayName: updated.displayName,
        coins,
        bonusXp,
        healHearts,
        source: 'direct_admin',
        note,
        adminName: adminUser.displayName,
        createdAt: new Date().toISOString(),
      });

      res.json({
        user: sanitizeUser(updated),
        message: `Top Up +${coins} Koin${bonusXp > 0 ? ` & +${bonusXp} XP` : ''} berhasil dikirim ke ${updated.displayName}.`,
      });
    } catch (err) {
      console.error('Admin direct topup error:', err);
      res.status(500).json({ error: 'Gagal memproses Top Up langsung.' });
    }
  });

  app.post(
    '/api/admin/topup/requests/:requestId/resolve',
    requireAuth,
    requireRole('admin'),
    async (req: AuthRequest, res) => {
      try {
        const adminUser = req.authUser!;
        const requestId = String(req.params.requestId || '').trim();
        const action = req.body?.action === 'reject' ? 'reject' : 'approve';

        const result = await db.transaction(async (tx) => {
          const rows = await tx
            .select()
            .from(gameConfig)
            .where(eq(gameConfig.key, 'topup_requests'))
            .for('update')
            .limit(1);
          const list = Array.isArray(rows[0]?.value?.items)
            ? (rows[0].value.items as TopupRequestItem[])
            : [];
          const idx = list.findIndex((r) => r.id === requestId);
          if (idx === -1) {
            return { status: 404 as const, error: 'Permintaan Top Up tidak ditemukan.' };
          }
          const reqItem = list[idx];
          if (reqItem.status !== 'pending') {
            return { status: 409 as const, error: 'Permintaan Top Up ini sudah diproses sebelumnya.' };
          }

          let creditedUser: typeof users.$inferSelect | null = null;
          if (action === 'approve') {
            const [target] = await tx
              .select()
              .from(users)
              .where(eq(users.id, reqItem.userId))
              .limit(1);
            if (!target) {
              return { status: 404 as const, error: 'Akun pemohon tidak ditemukan.' };
            }
            const nextXp = target.xp + reqItem.bonusXp;
            const nextLevel = computeLevel(nextXp);
            const nextHearts = reqItem.healHearts ? target.maxHearts : target.hearts;
            const [upd] = await tx
              .update(users)
              .set({
                coins: sql`${users.coins} + ${reqItem.coins}`,
                xp: nextXp,
                level: nextLevel,
                hearts: nextHearts,
                lastActiveAt: new Date(),
              })
              .where(eq(users.id, reqItem.userId))
              .returning();
            creditedUser = upd;
          }

          const updatedList = [...list];
          updatedList[idx] = {
            ...reqItem,
            status: action === 'approve' ? 'approved' : 'rejected',
            resolvedAt: new Date().toISOString(),
            resolvedBy: adminUser.displayName,
          };

          await tx
            .insert(gameConfig)
            .values({
              key: 'topup_requests',
              value: { items: updatedList },
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: gameConfig.key,
              set: { value: { items: updatedList }, updatedAt: new Date() },
            });

          return { status: 200 as const, reqItem: updatedList[idx], creditedUser };
        });

        if (result.status !== 200) {
          return res.status(result.status).json({ error: result.error });
        }

        if (result.creditedUser) {
          mpServer.syncPlayerProfile(result.creditedUser.id, {
            level: result.creditedUser.level,
            xp: result.creditedUser.xp,
          });
          await appendTopupLog({
            id: crypto.randomUUID(),
            userId: result.creditedUser.id,
            displayName: result.creditedUser.displayName,
            coins: result.reqItem.coins,
            bonusXp: result.reqItem.bonusXp,
            healHearts: result.reqItem.healHearts,
            source: 'request_approved',
            note: `Persetujuan paket ${result.reqItem.packageName}`,
            adminName: adminUser.displayName,
            createdAt: new Date().toISOString(),
          });
        }

        res.json({
          request: result.reqItem,
          message:
            action === 'approve'
              ? `Top Up ${result.reqItem.packageName} untuk ${result.reqItem.displayName} disetujui!`
              : `Pengajuan Top Up dari ${result.reqItem.displayName} ditolak.`,
        });
      } catch (err) {
        console.error('Resolve topup request error:', err);
        res.status(500).json({ error: 'Gagal memproses pengajuan Top Up.' });
      }
    },
  );

  app.post(
    '/api/admin/password-resets/:userId/issue',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      try {
        const userId = Number(req.params.userId);
        if (!Number.isInteger(userId) || userId <= 0) {
          return res.status(400).json({ error: 'ID akun tidak valid.' });
        }
        const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
        if (!target || target.role === 'admin') {
          return res.status(404).json({ error: 'Akun pemain tidak ditemukan.' });
        }

        const resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
        const expiresAt = Date.now() + 30 * 60 * 1000;
        const recKey = `recovery_user:${target.id}`;
        const recRows = await db.select().from(gameConfig).where(eq(gameConfig.key, recKey)).limit(1);
        const existingRec = (recRows[0]?.value || {}) as RecoveryRecord;

        await db
          .insert(gameConfig)
          .values({
            key: recKey,
            value: {
              ...existingRec,
              adminResetCodeHash: hashPassword(resetCode),
              adminResetExpiresAt: expiresAt,
              failedAttempts: 0,
              lockedUntil: 0,
              updatedAt: new Date().toISOString(),
            },
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: gameConfig.key,
            set: {
              value: {
                ...existingRec,
                adminResetCodeHash: hashPassword(resetCode),
                adminResetExpiresAt: expiresAt,
                failedAttempts: 0,
                lockedUntil: 0,
                updatedAt: new Date().toISOString(),
              },
              updatedAt: new Date(),
            },
          });

        const reqs = await getResetRequests();
        const nextReqs = reqs.map((r) =>
          r.userId === target.id && r.status === 'pending'
            ? { ...r, status: 'issued' as const, issuedAt: new Date().toISOString() }
            : r,
        );
        await saveResetRequests(nextReqs);

        res.json({
          resetCode,
          expiresAt,
          username: target.username,
          displayName: target.displayName,
        });
      } catch (err) {
        console.error('Issue reset code error:', err);
        res.status(500).json({ error: 'Gagal membuat kode reset sandi.' });
      }
    },
  );

  app.post(
    '/api/admin/password-resets/:userId/dismiss',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      try {
        const userId = Number(req.params.userId);
        const reqs = await getResetRequests();
        const nextReqs = reqs.map((r) =>
          r.userId === userId && r.status === 'pending'
            ? { ...r, status: 'dismissed' as const }
            : r,
        );
        await saveResetRequests(nextReqs);
        res.json({ ok: true });
      } catch (err) {
        console.error('Dismiss reset request error:', err);
        res.status(500).json({ error: 'Gagal menutup permintaan reset.' });
      }
    },
  );

  // Civic Building Quizzes (Pos Pemadam Kebakaran, Pos Polisi, Rumah Sakit)
  interface CivicQuestionDef {
    id: string;
    topic: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }

  const CIVIC_QUIZ_BANK: Record<
    'fire' | 'police' | 'hospital' | 'uks' | 'pmr' | 'pramuka' | 'lighthouse',
    { title: string; subtitle: string; questions: CivicQuestionDef[] }
  > = {
    fire: {
      title: 'Pos Pemadam Kebakaran & Siaga Bencana',
      subtitle: 'Uji kesiapsiagaan memadamkan api, evakuasi, dan menghadapi bencana alam',
      questions: [
        {
          id: 'fire_1',
          topic: 'Cara Memadamkan Api Minyak Goreng',
          prompt:
            'Saat membantu di dapur, wajan berisi minyak goreng tiba-tiba menyala api. Tindakan paling aman dan tepat untuk memadamkannya adalah...',
          options: [
            'Menutup wajan rapat dengan tutup panci logam atau kain/handuk basah yang diperas, lalu mematikan kompor.',
            'Langsung menyiram wajan dengan segayung air keran dari jarak dekat.',
            'Meniup api sekuat tenaga sambil memindahkan wajan ke ruang tamu.',
            'Menyemprotkan cairan pembersih kaca ke atas wajan yang menyala.',
          ],
          correctIndex: 0,
          explanation:
            'Jangan pernah menyiram minyak terbakar dengan air karena uap air akan meledakkan percikan minyak! Tutup rapat sumber oksigennya dengan tutup panci atau kain basah.',
        },
        {
          id: 'fire_2',
          topic: 'Kebakaran Listrik (Korsleting)',
          prompt:
            'Jika stopkontak atau kabel listrik mengeluarkan percikan api dan asap, langkah pertama yang benar adalah...',
          options: [
            'Menurunkan sakelar utama (MCB) listrik jika aman dan gunakan APAR jenis CO2/Serbuk Kering, bukan air.',
            'Menyiram stopkontak dengan air ember sebanyak mungkin agar cepat padam.',
            'Menarik kabel yang terbakar langsung dengan tangan kosong.',
            'Menutup stopkontak dengan tumpukan kertas kering.',
          ],
          correctIndex: 0,
          explanation:
            'Air menghantarkan listrik dan sangat berbahaya pada korsleting! Putuskan aliran listrik dari MCB terlebih dahulu dan pakai APAR serbuk kering/CO2.',
        },
        {
          id: 'fire_3',
          topic: 'Hadapi Bencana Gempa Bumi',
          prompt:
            'Kamu sedang belajar di lantai 3 gedung sekolah ketika tiba-tiba terjadi gempa bumi kuat. Prosedur penyelamatan yang tepat adalah...',
          options: [
            'Merunduk, lindungi kepala di bawah meja kokoh (Drop, Cover, Hold On), lalu keluar lewat tangga darurat ke titik kumpul setelah guncangan mereda.',
            'Berlari berebutan masuk ke dalam lift agar lebih cepat sampai di lantai dasar.',
            'Berdiri tepat di sebelah kaca jendela besar untuk melihat situasi di luar.',
            'Melompat langsung dari jendela lantai 3.',
          ],
          correctIndex: 0,
          explanation:
            'Saat gempa terjadi, lindungi kepala dan leher, jauhi kaca atau lemari tinggi, dan gunakan tangga darurat (bukan lift) menuju area terbuka.',
        },
        {
          id: 'fire_4',
          topic: 'Evakuasi Asap & Nomor Darurat',
          prompt:
            'Bila ruangan sekolah mulai dipenuhi asap kebakaran, cara berjalan keluar yang benar serta nomor panggilan darurat terpadu di Indonesia adalah...',
          options: [
            'Berjalan merangkak dekat lantai dengan menutup hidung memakai kain basah, lalu hubungi 112 atau 113.',
            'Berlari tegak lurus sambil berteriak tanpa menutup hidung.',
            'Bersembunyi di dalam lemari kelas hingga asap hilang sendiri.',
            'Mengunggah foto asap dulu ke media sosial sebelum mencari pintu keluar.',
          ],
          correctIndex: 0,
          explanation:
            'Asap panas naik ke atas sehingga udara lebih bersih berada dekat lantai. Tutup hidung/mulut, ikuti rambu EXIT, dan hubungi 112 (darurat nasional) atau 113 (Damkar).',
        },
      ],
    },
    police: {
      title: 'Pos Polisi Keamanan & Tertib Pelajar',
      subtitle: 'Pelajari keselamatan lalu lintas, anti-narkoba, serta pencegahan kejahatan & hoaks',
      questions: [
        {
          id: 'pol_1',
          topic: 'Keselamatan Berlalu Lintas',
          prompt:
            'Saat dibonceng sepeda motor ke sekolah atau melintasi jalan raya depan sekolah, aturan keselamatan lalu lintas yang wajib dipatuhi adalah...',
          options: [
            'Memakai helm berstandar SNI hingga berbunyi klik, mematuhi lampu lalu lintas, dan menyeberang di zebra cross.',
            'Melepas helm saat jalan terlihat sepi agar rambut tidak berantakan.',
            'Menyeberang sambil menatap layar ponsel tanpa melihat kanan-kiri.',
            'Melawan arus lalu lintas di trotoar supaya lebih cepat tiba.',
          ],
          correctIndex: 0,
          explanation:
            'Helm SNI terkunci rapat melindungi kepala dari cedera fatal, sedangkan menyeberang di zebra cross dan fokus tanpa gawai mencegah kecelakaan.',
        },
        {
          id: 'pol_2',
          topic: 'Pencegahan Narkoba & Zat Adiktif',
          prompt:
            'Seseorang yang baru kamu kenal menawarkan permen atau rokok elektrik (vape) dengan iming-iming "bikin tambah pintar dan keren". Sikap tegas yang benar adalah...',
          options: [
            'Menolak dengan tegas, segera menjauh ke area aman, dan melapor kepada guru BK, orang tua, atau Pos Polisi.',
            'Mencobanya sekali saja karena takut dianggap tidak setia kawan.',
            'Menyimpan barang tersebut di dalam tas agar tidak ketahuan siapa pun.',
            'Membagikannya kepada adik kelas sebagai bahan percobaan.',
          ],
          correctIndex: 0,
          explanation:
            'Narkoba dan zat adiktif sering disamarkan lewat jajanan atau ajakan pergaulan. Berani berkata TIDAK dan segera melapor melindungi dirimu serta teman lainnya.',
        },
        {
          id: 'pol_3',
          topic: 'Mencegah Kejahatan & Keamanan Diri',
          prompt:
            'Untuk mencegah kejahatan jalanan maupun penipuan digital saat pulang sekolah atau bermain internet, kebiasaan paling aman adalah...',
          options: [
            'Tidak membagikan lokasi rumah, jadwal pulang, atau OTP/kata sandi secara publik, dan berjalan bersama teman di rute ramai.',
            'Mengunggah foto kartu pelajar dan alamat lengkap di profil media sosial terbuka.',
            'Menerima ajakan naik kendaraan orang asing yang mengaku teman orang tua tanpa verifikasi.',
            'Mengklik tautan hadiah misterius yang meminta PIN akun.',
          ],
          correctIndex: 0,
          explanation:
            'Menjaga kerahasiaan data pribadi, tidak mudah percaya orang asing, dan selalu konfirmasi ke orang tua/guru mencegah penculikan maupun penipuan digital.',
        },
        {
          id: 'pol_4',
          topic: 'Anti-Hoaks & Anti-Perundungan',
          prompt:
            'Kamu menerima pesan berantai berisi berita menghebohkan tentang teman sekolah tanpa sumber jelas. Tindakan pelajar bijak adalah...',
          options: [
            'Tidak langsung meneruskan pesan, periksa fakta melalui sumber resmi, dan hentikan penyebaran perundungan digital.',
            'Segera menyebarkannya ke semua grup kelas agar menjadi orang pertama yang tahu.',
            'Menambahkan komentar mengejek supaya pesan semakin ramai.',
            'Mempercayai isi pesan sepenuhnya tanpa mengecek kebenarannya.',
          ],
          correctIndex: 0,
          explanation:
            'Saring sebelum sharing! Menyebarkan hoaks atau perundungan daring dapat merugikan orang lain dan melanggar aturan hukum maupun etika pelajar.',
        },
      ],
    },
    hospital: {
      title: 'Rumah Sakit & Edukasi P3K Pelajar',
      subtitle: 'Pertanyaan cepat pertolongan pertama, gizi seimbang, dan pola hidup sehat',
      questions: [
        {
          id: 'hosp_1',
          topic: 'Pertolongan Pertama Luka Bakar Ringan',
          prompt:
            'Jika lengan terkena knalpot atau air panas ringan, tindakan Pertolongan Pertama (P3K) yang benar menurut medis adalah...',
          options: [
            'Aliri bagian luka dengan air bersih bersuhu normal/sejuk selama 10–20 menit lalu tutup kasa steril.',
            'Mengoleskan pasta gigi, mentega, atau kecap di atas luka bakar.',
            'Memecahkan lepuhan kulit yang muncul menggunakan jarum.',
            'Mengompres luka langsung dengan es batu keras tanpa pelapis.',
          ],
          correctIndex: 0,
          explanation:
            'Air mengalir sejuk menurunkan suhu jaringan kulit dengan aman. Pasta gigi atau mentega justru memerangkap panas dan memicu infeksi!',
        },
        {
          id: 'hosp_2',
          topic: 'Pola Makan & Tidur Pelajar SMP',
          prompt:
            'Agar fokus belajar dan daya tahan tubuh tetap prima setiap hari, pola gizi dan istirahat yang dianjurkan untuk siswa SMP adalah...',
          options: [
            'Makan bergizi seimbang (karbohidrat, protein, sayur, buah, air putih) dan tidur berkualitas 8–9 jam per malam.',
            'Melewatkan sarapan dan minum minuman bersoda manis sebagai pengganti air putih.',
            'Begadang bermain gim hingga pukul 02.00 pagi sebelum berangkat sekolah.',
            'Hanya makan makanan cepat saji setiap hari tanpa sayur dan buah.',
          ],
          correctIndex: 0,
          explanation:
            'Gizi seimbang dan tidur 8–9 jam membantu konsolidasi memori otak serta menjaga energi tubuh tetap optimal sepanjang hari.',
        },
        {
          id: 'hosp_3',
          topic: 'Penanganan Mimisan Saat Upacara',
          prompt:
            'Temanmu tiba-tiba mengalami mimisan saat berbaris di lapangan sekolah. Posisi tubuh yang paling tepat saat menolongnya adalah...',
          options: [
            'Duduk tenang, condongkan kepala sedikit ke DEPAN, lalu pencet cuping hidung lunak selama 10 menit sambil bernapas lewat mulut.',
            'Mendongakkan kepala ke belakang tinggi-tinggi agar darah masuk kembali ke tenggorokan.',
            'Berlari keliling lapangan sambil menutup kedua mata.',
            'Menyumbat hidung dengan kertas koran bekas.',
          ],
          correctIndex: 0,
          explanation:
            'Condongkan tubuh dan kepala sedikit ke depan agar darah tidak tertelan ke tenggorokan atau menyumbat jalan napas, lalu tekan lembut cuping hidung.',
        },
      ],
    },
    uks: {
      title: 'Gedung UKS (Usaha Kesehatan Sekolah)',
      subtitle: 'Pengetahuan Trias UKS, kebersihan sekolah, dan penanganan keluhan siswa di sekolah',
      questions: [
        {
          id: 'uks_1',
          topic: 'Tiga Pilar Utama (Trias UKS)',
          prompt:
            'Program Usaha Kesehatan Sekolah (UKS) memiliki 3 pilar utama yang disebut Trias UKS. Ketiga pilar tersebut adalah...',
          options: [
            'Pendidikan Kesehatan, Pelayanan Kesehatan, dan Pembinaan Lingkungan Sekolah Sehat.',
            'Lomba Olahraga, Kantin Bebas, dan Tugas Pekerjaan Rumah.',
            'Ujian Nasional, Upacara Bendera, dan Piket Perpustakaan.',
            'Jual Beli Buku, Parkir Sepeda, dan Ekstrakurikuler Musik.',
          ],
          correctIndex: 0,
          explanation:
            'Trias UKS terdiri dari Pendidikan Kesehatan (pengetahuan hidup sehat), Pelayanan Kesehatan (pemeriksaan & P3K), serta Pembinaan Lingkungan Sekolah Sehat (kebersihan & bebas jentik).',
        },
        {
          id: 'uks_2',
          topic: 'Penanganan Siswa Pingsan di Upacara',
          prompt:
            'Saat upacara berlangsung, seorang siswa merasa pusing lalu pingsan. Langkah pertama tim UKS sekolah yang tepat adalah...',
          options: [
            'Pindahkan ke ruang UKS/tempat teduh, baringkan telentang dengan kaki sedikit ditinggikan, longgarkan kerah/ikat pinggang, dan beri udara segar.',
            'Langsung memaksa memberi minum segelas es saat ia masih belum sadar.',
            'Mengerumuni siswa tersebut rapat-rapat agar semua teman bisa menonton.',
            'Menyuruhnya langsung berlari keliling lapangan begitu membuka mata.',
          ],
          correctIndex: 0,
          explanation:
            'Meninggikan posisi kaki membantu aliran darah kembali ke otak, sedangkan melonggarkan pakaian & menjaga sirkulasi udara membantu pemulihan kesadaran. Jangan beri minum sebelum sadar penuh!',
        },
        {
          id: 'uks_3',
          topic: 'Kebiasaan Cuci Tangan 6 Langkah',
          prompt:
            'Mengapa petugas UKS selalu mengingatkan mencuci tangan pakai sabun dan air mengalir selama minimal 20 detik sebelum makan dan setelah dari toilet?',
          options: [
            'Sabun dan air mengalir meluruhkan kuman, virus, dan kotoran penyebab diare serta infeksi saluran napas.',
            'Agar tangan berbau wangi saja tanpa perlu membilas kotoran.',
            'Hanya agar kuku terlihat mengilap saat diperiksa guru.',
            'Supaya waktu istirahat di kantin habis sebelum membeli makanan.',
          ],
          correctIndex: 0,
          explanation:
            'Mencuci tangan pakai sabun dengan 6 langkah benar memutus rantai penularan penyakit menular seperti diare, flu, dan cacingan.',
        },
        {
          id: 'uks_4',
          topic: 'Pencegahan Demam Berdarah (3M Plus)',
          prompt:
            'Dalam program pembinaan lingkungan sehat UKS, gerakan 3M Plus untuk mencegah nyamuk Aedes aegypti penyebab Demam Berdarah (DBD) adalah...',
          options: [
            'Menguras tempat penampungan air, Menutup rapat wadah air, dan Memanfaatkan/Mendaur ulang barang bekas yang menampung air hujan.',
            'Menumpuk botol bekas terbuka di belakang sekolah agar terisi air hujan.',
            'Membiarkan bak mandi sekolah tidak dikuras selama dua bulan.',
            'Menyalakan kipas angin seharian di ruang kosong.',
          ],
          correctIndex: 0,
          explanation:
            'Nyamuk Aedes aegypti berkembang biak di genangan air bersih. Menguras, Menutup, dan Mendaur ulang barang bekas memutus siklus jentik nyamuk.',
        },
      ],
    },
    pmr: {
      title: 'Markas PMR (Palang Merah Remaja)',
      subtitle: 'Pengetahuan Kepalangmerahan, Tri Bakti PMR, dan keterampilan pertolongan pertama',
      questions: [
        {
          id: 'pmr_1',
          topic: 'Tri Bakti PMR (Palang Merah Remaja)',
          prompt:
            'Setiap anggota PMR Madya (SMP) berpedoman pada Tri Bakti PMR. Isi dari Tri Bakti PMR yang benar adalah...',
          options: [
            'Meningkatkan keterampilan hidup sehat, berkarya dan berbakti di masyarakat, serta mempererat persahabatan nasional dan internasional.',
            'Menang lomba lari, mengumpulkan poin game, dan menguasai semua alat musik.',
            'Membuat peraturan lalu lintas, memadamkan hutan, dan menjual seragam.',
            'Menghafal daftar belanja, menghindari olahraga, dan berdiam diri di kelas.',
          ],
          correctIndex: 0,
          explanation:
            'Tri Bakti PMR mengajarkan remaja untuk hidup sehat, aktif menolong sesama di sekolah dan masyarakat, serta membangun persahabatan penuh kemanusiaan.',
        },
        {
          id: 'pmr_2',
          topic: 'Prinsip Dasar Kemanusiaan & Kesamaan',
          prompt:
            'Saat terjadi kecelakaan ringan di lapangan olahraga antara dua regu yang bertanding, sikap anggota PMR sesuai Prinsip Dasar Kepalangmerahan adalah...',
          options: [
            'Memberikan pertolongan kepada korban yang paling membutuhkan terlebih dahulu tanpa membeda-bedakan regu, suku, maupun status.',
            'Hanya menolong pemain dari regu kelasnya sendiri saja.',
            'Menunggu pertandingan selesai satu jam lagi sebelum mengecek kondisi luka.',
            'Memilih menolong teman dekat saja meskipun lukanya lebih ringan.',
          ],
          correctIndex: 0,
          explanation:
            'Prinsip Kemanusiaan, Kesamaan, dan Kenetralan menuntut relawan PMR menolong siapa saja tanpa diskriminasi, mengutamakan tingkat kegawatdaruratan korban.',
        },
        {
          id: 'pmr_3',
          topic: 'Prinsip Pembidaian Dugaan Patah Tulang',
          prompt:
            'Jika teman jatuh saat olahraga dan diduga mengalami patah/retak tulang lengan bawah, aturan pemasangan bidai (spalk) oleh tim PMR adalah...',
          options: [
            'Pasang bidai yang cukup panjang melewati dua sendi (di atas dan di bawah area cedera) dengan balutan rapi agar tulang tidak bergeser.',
            'Mengurut atau menarik keras lengan yang bengkak supaya lurus seketika.',
            'Mengikat bidai sangat pendek hanya tepat di tengah tulang tanpa melewati sendi.',
            'Menyuruh korban melakukan push-up untuk memastikan tulangnya kuat.',
          ],
          correctIndex: 0,
          explanation:
            'Pembidaian harus melewati dua sendi guna menghentikan gerakan tulang yang patah sehingga mengurangi nyeri dan mencegah kerusakan jaringan lebih parah.',
        },
        {
          id: 'pmr_4',
          topic: 'Penanganan Luka Lecet Terbuka',
          prompt:
            'Urutan pertolongan pertama PMR untuk merawat luka lecet lutut akibat terjatuh di aspal berpasir adalah...',
          options: [
            'Cuci tangan, bersihkan pasir/kotoran luka dengan air bersih mengalir atau NaCl 0,9%, oleskan antiseptik di tepi luka, lalu tutup kasa steril.',
            'Langsung menempelkan plester kotor di atas luka yang masih penuh pasir.',
            'Meniup-niup luka berulang kali dengan mulut lalu menggosoknya dengan tisu kasar.',
            'Membiarkan luka terbuka terkena debu lapangan.',
          ],
          correctIndex: 0,
          explanation:
            'Membersihkan kotoran dengan air mengalir mencegah infeksi tetanus dan bakteri, lalu kasa steril melindungi jaringan kulit selama masa penyembuhan.',
        },
      ],
    },
    pramuka: {
      title: 'Sanggar Pramuka (Praja Muda Karana)',
      subtitle: 'Pengetahuan Dasa Darma, Tunas Kelapa, tali-temali, kompas, dan cinta alam',
      questions: [
        {
          id: 'pram_1',
          topic: 'Makna Lambang Tunas Kelapa',
          prompt:
            'Lambang Gerakan Pramuka Indonesia adalah bayangan Tunas Kelapa (Cikal). Salah satu arti filosofis pohon kelapa bagi anggota Pramuka adalah...',
          options: [
            'Setiap bagian pohon kelapa berguna bagi kehidupan — melambangkan Pramuka yang serbaguna, berjiwa tegak lurus, dan kuat berakar di mana saja.',
            'Pohon kelapa hanya bisa tumbuh di ruang ber-AC dan tidak butuh sinar matahari.',
            'Buah kelapa mudah pecah sehingga tidak boleh dibawa berkemah.',
            'Daun kelapa hanya digunakan untuk hiasan dinding kelas.',
          ],
          correctIndex: 0,
          explanation:
            'Pohon kelapa (akar, batang, daun, hingga buahnya) serbaguna dan tangguh tumbuh di berbagai tempat — simbol Pramuka yang berguna bagi nusa, bangsa, dan sesama.',
        },
        {
          id: 'pram_2',
          topic: 'Tali-Temali: Simpul Mati vs Simpul Pangkal',
          prompt:
            'Saat mendirikan tenda dan membuat tandu darurat dalam kegiatan Pramuka, simpul yang paling tepat untuk menyambung dua utas tali yang sama besar dan tidak licin adalah...',
          options: [
            'Simpul Mati (Reef Knot) karena kuat mengunci sambungan dua tali dan mudah dibuka kembali saat ditekan.',
            'Simpul Pita Sepatu agar mudah terlepas ketika ditarik.',
            'Melilitkan tali asal-asalan tanpa simpul pengunci.',
            'Memotong tali menjadi pendek lalu merekatkannya dengan selotip kertas.',
          ],
          correctIndex: 0,
          explanation:
            'Simpul Mati digunakan untuk menyambung dua tali sama besar atau mengakhiri balutan P3K, sedangkan Simpul Pangkal untuk mengikat tali pada tongkat/tiang.',
        },
        {
          id: 'pram_3',
          topic: 'Navigasi Kompas & Arah Mata Angin',
          prompt:
            'Dalam penjelajahan regu Pramuka, jika kamu menghadap tepat ke arah Utara (0°), lalu berputar 90° ke kanan, maka kamu sekarang menghadap ke arah...',
          options: [
            'Timur (90°)',
            'Barat (270°)',
            'Selatan (180°)',
            'Barat Laut (315°)',
          ],
          correctIndex: 0,
          explanation:
            'Pada kompas, urutan searah jarum jam dimulai dari Utara (0°) → Timur (90°) → Selatan (180°) → Barat (270°).',
        },
        {
          id: 'pram_4',
          topic: 'Dasa Darma Pramuka & Cinta Alam',
          prompt:
            'Sesuai Dasa Darma Pramuka ke-2 ("Cinta alam dan kasih sayang sesama manusia"), aturan etika berkemah di alam bebas yang wajib ditaati adalah...',
          options: [
            'Memastikan api unggun padam sempurna sebelum meninggalkan lokasi, tidak menebang pohon sehat, dan membawa pulang seluruh sampah.',
            'Meninggalkan bara api unggun menyala di dekat semak kering.',
            'Mengukir nama regu di batang pohon hidup menggunakan pisau.',
            'Membuang sisa plastik ke sungai pegunungan.',
          ],
          correctIndex: 0,
          explanation:
            'Pramuka sejati menjaga kelestarian alam dengan prinsip "Leave No Trace" — tidak merusak tumbuhan, memadamkan api sempurna, dan membawa pulang sampah.',
        },
      ],
    },
    lighthouse: {
      title: 'Mercusuar Pantai & Navigasi Laut',
      subtitle: 'Jawab pertanyaan tentang fungsi mercusuar, optik cahaya, dan keselamatan pelayaran untuk membuka tangga menuju puncak menara',
      questions: [
        {
          id: 'lh_1',
          topic: 'Fungsi Utama Mercusuar Bagi Kapal Laut',
          prompt:
            'Mengapa hampir setiap pulau dan pelabuhan penting membangun mercusuar tinggi berpola garis merah-putih di ujung pantai?',
          options: [
            'Sebagai penanda navigasi agar kapal dapat mengenali garis pantai, menghindari karang dangkal, dan menemukan jalur masuk pelabuhan dengan aman.',
            'Hanya sebagai menara hiasan supaya pantai terlihat lebih tinggi.',
            'Untuk menampung air hujan bagi nelayan di tengah laut.',
            'Untuk memancing ikan besar agar mendekat ke batu karang.',
          ],
          correctIndex: 0,
          explanation:
            'Mercusuar memberi panduan visual siang (warna kontras merah-putih) dan malam (sorotan cahaya berputar) agar kapal tidak kandas menabrak karang atau gosong dangkal.',
        },
        {
          id: 'lh_2',
          topic: 'Lensa Fresnel & Jangkauan Cahaya',
          prompt:
            'Di ruang lentera puncak mercusuar terdapat susunan kaca konsentris bernama Lensa Fresnel. Apa fungsi lensa khusus tersebut?',
          options: [
            'Memfokuskan cahaya lampu menjadi berkas sorotan tajam sehingga terlihat belasan hingga puluhan kilometer jauhnya di laut.',
            'Mengubah warna langit di malam hari menjadi merah muda.',
            'Menyerap seluruh cahaya supaya menara tidak terlihat kapal.',
            'Menghasilkan suara klakson keras setiap satu jam.',
          ],
          correctIndex: 0,
          explanation:
            'Lensa Fresnel membelokkan dan memusatkan sinar lampu ke arah horizontal laut dengan bobot kaca yang jauh lebih ringan daripada lensa padat biasa.',
        },
        {
          id: 'lh_3',
          topic: 'Karakteristik Kedipan Lampu Suar',
          prompt:
            'Setiap mercusuar memiliki pola putaran atau kedipan cahaya unik yang tercatat pada peta laut. Mengapa polanya dibuat berbeda-beda antar pulau?',
          options: [
            'Supaya nakhoda kapal langsung mengenali mercusuar pulau mana yang sedang dilihat dan mengetahui posisi tepatnya di peta.',
            'Karena lampu mercusuar sering rusak dan berkedip secara acak.',
            'Agar burung laut tidak berani terbang melintas di atas pulau.',
            'Supaya penumpang kapal bisa menebak suhu udara.',
          ],
          correctIndex: 0,
          explanation:
            'Seperti sidik jari, pola kedipan (light characteristic) membantu pelaut membedakan satu mercusuar dari mercusuar lain saat berlayar malam hari atau berkabut.',
        },
        {
          id: 'lh_4',
          topic: 'Keselamatan Saat Menaiki Tangga Menara Tinggi',
          prompt:
            'Saat menaiki tangga spiral luar menuju balkon atas mercusuar yang berangin kencang, langkah keselamatan yang benar adalah...',
          options: [
            'Melangkah hati-hati mengikuti anak tangga, berpegangan di sisi pagar pengaman, dan tidak melompat keluar dari pagar balkon.',
            'Berlari saling dorong di anak tangga sempit dan berdiri di atas pagar pembatas.',
            'Melempar benda keras ke bawah ke arah pantai.',
            'Menutup mata sepanjang jalan naik sampai ke puncak.',
          ],
          correctIndex: 0,
          explanation:
            'Menara suar berada di area pesisir yang tinggi dan berangin; menjaga keseimbangan di pagar pengaman dan tertib saat naik-turun menjaga keselamatan bersama.',
        },
      ],
    },
  };

  app.get('/api/civic/questions', requireAuth, (req: AuthRequest, res) => {
    const stationRaw = String(req.query.station || 'fire').trim();
    if (
      stationRaw !== 'fire' &&
      stationRaw !== 'police' &&
      stationRaw !== 'hospital' &&
      stationRaw !== 'uks' &&
      stationRaw !== 'pmr' &&
      stationRaw !== 'pramuka' &&
      stationRaw !== 'lighthouse'
    ) {
      return res.status(400).json({ error: 'Jenis gedung tidak valid.' });
    }
    const bank = CIVIC_QUIZ_BANK[stationRaw];
    const userId = req.authUser!.id;
    res.json({
      station: stationRaw,
      title: bank.title,
      subtitle: bank.subtitle,
      questions: bank.questions.map((q) => {
        const shuffled = shuffleOptionsDeterministic(q.options, q.correctIndex, `${userId}:civic:${q.id}`);
        return {
          id: q.id,
          topic: q.topic,
          prompt: q.prompt,
          options: shuffled.options,
        };
      }),
    });
  });

  app.post('/api/civic/submit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const stationRaw = String(req.body?.station || '').trim();
      const questionId = String(req.body?.questionId || '').trim();
      const selectedIndex = Number(req.body?.selectedIndex);

      if (
        stationRaw !== 'fire' &&
        stationRaw !== 'police' &&
        stationRaw !== 'hospital' &&
        stationRaw !== 'uks' &&
        stationRaw !== 'pmr' &&
        stationRaw !== 'pramuka' &&
        stationRaw !== 'lighthouse'
      ) {
        return res.status(400).json({ error: 'Jenis gedung tidak valid.' });
      }
      if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
        return res.status(400).json({ error: 'Pilihan jawaban harus antara A sampai D.' });
      }

      const bank = CIVIC_QUIZ_BANK[stationRaw];
      const q = bank.questions.find((item) => item.id === questionId);
      if (!q) {
        return res.status(404).json({ error: 'Pertanyaan gedung tidak ditemukan.' });
      }

      const shuffled = shuffleOptionsDeterministic(q.options, q.correctIndex, `${authUser.id}:civic:${q.id}`);
      const isCorrect = selectedIndex === shuffled.correctIndex;
      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      if (!fresh) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

      if (!isCorrect) {
        return res.json({
          isCorrect: false,
          correctIndex: shuffled.correctIndex,
          explanation: q.explanation,
          xpAwarded: 0,
          coinsAwarded: 0,
          heartBonus: 0,
          user: sanitizeUser(fresh),
        });
      }

      const xpAwarded = 25;
      const coinsAwarded = 12;
      const prevHearts = fresh.hearts ?? 5;
      const maxHearts = fresh.maxHearts ?? 5;
      const syncedCivicH = await syncAddedHearts(authUser.id, prevHearts, maxHearts, 1);
      const nextHearts = syncedCivicH.intHearts;
      const heartBonus = nextHearts > prevHearts ? 1 : 0;
      const newXp = fresh.xp + xpAwarded;
      const newLevel = computeLevel(newXp);

      const [updated] = await db
        .update(users)
        .set({
          xp: newXp,
          coins: fresh.coins + coinsAwarded,
          level: newLevel,
          hearts: nextHearts,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();

      mpServer.syncPlayerProfile(authUser.id, { level: newLevel, xp: newXp });

      res.json({
        isCorrect: true,
        correctIndex: shuffled.correctIndex,
        explanation: q.explanation,
        xpAwarded,
        coinsAwarded,
        heartBonus,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Civic quiz submit error:', err);
      res.status(500).json({ error: 'Gagal memvalidasi jawaban pos layanan.' });
    }
  });

  // Toko Penjelajah: Perlengkapan Game, Booster Ilmu, Tips Sukses/Belajar/Pergaulan
  interface ShopItemDef {
    id: string;
    name: string;
    category: 'tips' | 'knowledge' | 'gear';
    summary: string;
    costCoins: number;
    effectType: 'unlock_card' | 'accessory' | 'heal_hearts' | 'xp_boost';
    accessoryCode?: 'explorer_hat' | 'headphones';
    healAmount?: number;
    xpAmount?: number;
    guideTitle?: string;
    guideBullets?: string[];
    actionChallenge?: string;
  }

  const EXPLORER_SHOP_CATALOG: ShopItemDef[] = [
    {
      id: 'tips_sukses',
      name: 'Panduan 5 Kunci Sukses Pelajar SMP',
      category: 'tips',
      summary: 'Strategi menyusun target mingguan, disiplin diri, dan pantang menyerah.',
      costCoins: 18,
      effectType: 'unlock_card',
      guideTitle: '5 Kebiasaan Emas Menuju Pelajar Sukses',
      guideBullets: [
        'Tulis 1 target kecil setiap pagi sebelum mulai belajar agar pikiran fokus pada hasil nyata.',
        'Terapkan aturan "Mulai 5 Menit": saat malas datang, kerjakan tugas selama 5 menit dulu — momentum akan terbentuk.',
        'Catat kesalahan latihan soal di buku khusus supaya tidak mengulang kekeliruan yang sama saat ujian.',
        'Jaga integritas: jujur saat mengerjakan kuis jauh lebih berharga daripada nilai instan hasil menyontek.',
        'Rayakan kemajuan kecil setiap minggu dan ucapkan syukur atas usaha yang sudah dilakukan.',
      ],
      actionChallenge: 'Tentukan 1 target belajarmu hari ini dan selesaikan minimal 1 misi pulau!',
    },
    {
      id: 'tips_belajar',
      name: 'Trik Belajar Cepat: Pomodoro & Peta Pikiran',
      category: 'tips',
      summary: 'Cara mengingat materi lebih lama tanpa stres dan kelelahan.',
      costCoins: 20,
      effectType: 'unlock_card',
      guideTitle: 'Trik Belajar Cerdas Anti-Lupa',
      guideBullets: [
        'Gunakan teknik Pomodoro: fokus penuh 25 menit tanpa gawai, lalu istirahat peregangan 5 menit.',
        'Ubah paragraf panjang menjadi Peta Pikiran (Mind Map) dengan kata kunci dan gambar sederhana.',
        'Ajarkan kembali materi yang baru dipahami kepada teman atau ceritakan ulang dengan kata-katamu sendiri (Teknik Feynman).',
        'Ulangi catatan singkat pada hari ke-1, ke-3, dan ke-7 agar tersimpan di memori jangka panjang.',
      ],
      actionChallenge: 'Coba baca ringkasan 1 pulau lalu jelaskan inti materinya dalam 2 kalimat!',
    },
    {
      id: 'tips_pergaulan',
      name: 'Kompas Pergaulan Sehat, Empati & Anti-Bullying',
      category: 'tips',
      summary: 'Cara memilih teman positif, berkomunikasi santun, dan menolak ajakan buruk.',
      costCoins: 16,
      effectType: 'unlock_card',
      guideTitle: 'Seni Bergaul yang Baik & Menyenangkan',
      guideBullets: [
        'Pilih lingkaran teman yang saling mendukung dalam belajar, berolahraga, dan menjaga akhlak baik.',
        'Praktikkan 3 kata ajaib setiap hari: Tolong, Maaf, dan Terima Kasih.',
        'Dengarkan teman sampai selesai sebelum memotong pembicaraan — orang yang mau mendengar selalu disukai.',
        'Berani menolak ajakan negatif (bolos, merokok/vape, mengejek teman) dengan kalimat tegas tapi sopan.',
        'Jika melihat teman diejek atau dikucilkan, jadilah teman pembela (upstander) dan lapor ke guru.',
      ],
      actionChallenge: 'Kirim emote semangat kepada teman di ruangan atau bantu 1 teman dalam misi kelompok!',
    },
    {
      id: 'motivasi_percaya_diri',
      name: 'Motivasi Berani Tampil & Percaya Diri di Kelas',
      category: 'tips',
      summary: 'Mengatasi rasa gugup presentasi dan membangun mental juara.',
      costCoins: 22,
      effectType: 'unlock_card',
      guideTitle: 'Trik Percaya Diri Saat Bicara & Presentasi',
      guideBullets: [
        'Tarik napas perlahan 4 detik, tahan 4 detik, embuskan 4 detik sebelum maju berbicara.',
        'Siapkan kalimat pembuka singkat yang jelas dan tatap area dahi atau bahu teman jika masih grogi.',
        'Ingat: salah menjawab bukan akhir segalanya — justru pintu untuk belajar hal baru!',
        'Kuasai 3 poin utama saja dari topikmu daripada menghafal seluruh teks kata demi kata.',
      ],
      actionChallenge: 'Ucapkan 1 kalimat bahasa Inggris dengan lantang di Kampung Inggris!',
    },
    {
      id: 'ilmu_sains_energi',
      name: 'Ensiklopedia Mini: Energi Terbarukan & Listrik Aman',
      category: 'knowledge',
      summary: 'Materi IPA praktis tentang panel surya, tenaga angin, dan hemat energi.',
      costCoins: 20,
      effectType: 'unlock_card',
      guideTitle: 'Ilmu Pengetahuan: Energi Bersih Masa Depan',
      guideBullets: [
        'Energi surya mengubah cahaya matahari menjadi listrik melalui sel fotovoltaik tanpa asap polusi.',
        'Turbin angin memanfaatkan energi kinetik angin untuk memutar generator listrik.',
        'Rumus Daya Listrik dasar: P = V × I (Watt = Volt × Ampere). Matikan alat elektronik saat tidak dipakai.',
        'Baterai bekas dan limbah elektronik termasuk limbah khusus — jangan dibuang sembarangan ke tanah.',
      ],
      actionChallenge: 'Cek peralatan listrik di kamar sebelum tidur sebagai bagian 7 Kebiasaan!',
    },
    {
      id: 'ilmu_matematika_praktis',
      name: 'Kartu Rumus Cepat: Layang-Layang, Pythagoras & Peluang',
      category: 'knowledge',
      summary: 'Bekal berhitung cerdas untuk permainan layang-layang dan kelereng.',
      costCoins: 22,
      effectType: 'unlock_card',
      guideTitle: 'Matematika Praktis di Permainan Nusantara',
      guideBullets: [
        'Luas Layang-Layang = (d1 × d2) / 2, dengan d1 dan d2 sebagai kedua diagonal yang saling tegak lurus.',
        'Teorema Pythagoras (a² + b² = c²): sangat berguna menghitung tinggi layang-layang (b) dari panjang benang miring (c) dan jarak datar (a). Contoh tripel: 3-4-5 atau 6-8-10!',
        'Peluang sederhana P(A) = n(A) / n(S). Misalnya 3 kelereng emas dari 12 total kelereng memiliki peluang 3/12 = 1/4 = 25%.',
        'Perbandingan & Diskon: Harga bayar = Harga awal × (100% − %Diskon).',
      ],
      actionChallenge: 'Terapkan rumus ini di Mini-Game Layang-Layang & Bermain Kelereng!',
    },
    {
      id: 'ilmu_literasi_digital',
      name: 'Panduan Cerdas Literasi Digital & Anti-Hoaks',
      category: 'knowledge',
      summary: 'Kenali cek fakta berita, keamanan sandi, dan jejak digital.',
      costCoins: 18,
      effectType: 'unlock_card',
      guideTitle: 'Pelajar Tangguh di Era Digital',
      guideBullets: [
        'Terapkan rumus Saring Sebelum Sharing: Cek Sumber, Cek Tanggal, dan Bandingkan dengan minimal 2 media kredibel.',
        'Buat kata sandi kuat (minimal 8 karakter kombinasi huruf & angka) dan jangan pernah bagikan kode OTP.',
        'Jejak digital bersifat permanen — tulis komentar yang sopan dan membangun di internet.',
      ],
      actionChallenge: 'Jawab pertanyaan keamanan digital di Pos Polisi dengan benar!',
    },
    {
      id: 'explorer_hat',
      name: 'Topi Penjelajah Nusantara',
      category: 'gear',
      summary: 'Aksesori resmi penjelajah untuk dipasang di Avatar 3D milikmu.',
      costCoins: 35,
      effectType: 'accessory',
      accessoryCode: 'explorer_hat',
    },
    {
      id: 'headphones',
      name: 'Headphone Fokus Belajar',
      category: 'gear',
      summary: 'Aksesori keren Avatar 3D untuk menemani misi belajar dan balapan.',
      costCoins: 45,
      effectType: 'accessory',
      accessoryCode: 'headphones',
    },
    {
      id: 'vitamin_hati',
      name: 'Paket Vitamin & Jus Buah (+2 Hati)',
      category: 'gear',
      summary: 'Pulihkan langsung hingga +2 Nyawa (Hati) saat sedang berpetualang.',
      costCoins: 15,
      effectType: 'heal_hearts',
      healAmount: 2,
    },
    {
      id: 'buku_pintar_xp',
      name: 'Modul Latihan HOTS Spesial (+55 XP)',
      category: 'gear',
      summary: 'Menambah +55 XP langsung untuk mempercepat kenaikan Level petualangmu.',
      costCoins: 25,
      effectType: 'xp_boost',
      xpAmount: 55,
    },
  ];

  app.get('/api/shop/catalog', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      const ownedSet = new Set(fresh?.unlockedAccessories || ['none', 'backpack', 'glasses']);

      const items = EXPLORER_SHOP_CATALOG.map((item) => {
        const owned =
          item.effectType === 'unlock_card'
            ? ownedSet.has(`shop:${item.id}`)
            : item.effectType === 'accessory' && item.accessoryCode
              ? ownedSet.has(item.accessoryCode)
              : false;
        return {
          id: item.id,
          name: item.name,
          category: item.category,
          summary: item.summary,
          costCoins: item.costCoins,
          effectType: item.effectType,
          accessoryCode: item.accessoryCode,
          owned,
          guideTitle: owned ? item.guideTitle : undefined,
          guideBullets: owned ? item.guideBullets : undefined,
          actionChallenge: owned ? item.actionChallenge : undefined,
        };
      });

      res.json({ items, coins: fresh?.coins ?? authUser.coins });
    } catch (err) {
      console.error('Shop catalog error:', err);
      res.status(500).json({ error: 'Gagal memuat katalog toko penjelajah.' });
    }
  });

  app.post('/api/shop/buy', requireAuth, async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const itemId = String(req.body?.itemId || '').trim();
      const item = EXPLORER_SHOP_CATALOG.find((entry) => entry.id === itemId);
      if (!item) {
        return res.status(404).json({ error: 'Barang toko tidak ditemukan.' });
      }

      const [fresh] = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
      if (!fresh) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

      const currentUnlocked = fresh.unlockedAccessories || ['none', 'backpack', 'glasses'];
      const permanentCode =
        item.effectType === 'unlock_card'
          ? `shop:${item.id}`
          : item.effectType === 'accessory'
            ? item.accessoryCode || item.id
            : null;

      if (permanentCode && currentUnlocked.includes(permanentCode)) {
        return res.status(400).json({ error: 'Item atau materi ini sudah kamu miliki.' });
      }

      const maxHearts = fresh.maxHearts ?? 5;
      const curPreciseHearts = await readPreciseHearts(authUser.id, fresh.hearts ?? 5, maxHearts);
      if (item.effectType === 'heal_hearts') {
        if (curPreciseHearts >= maxHearts) {
          return res.status(400).json({
            error: 'Nyawa (Hati) milikmu sudah penuh! Simpan koinmu untuk kebutuhan lain.',
          });
        }
      }

      if (fresh.coins < item.costCoins) {
        return res.status(400).json({
          error: `Koin belum cukup (${fresh.coins}/${item.costCoins} Koin). Selesaikan misi atau mini-game untuk menambah koin!`,
        });
      }

      const nextUnlocked = permanentCode ? [...currentUnlocked, permanentCode] : currentUnlocked;
      const nextPreciseHearts =
        item.effectType === 'heal_hearts'
          ? Math.min(maxHearts, Math.round((curPreciseHearts + (item.healAmount ?? 2)) * 2) / 2)
          : curPreciseHearts;
      const nextHearts =
        item.effectType === 'heal_hearts' ? Math.max(1, Math.ceil(nextPreciseHearts)) : fresh.hearts ?? 5;
      const nextXp =
        item.effectType === 'xp_boost' ? fresh.xp + (item.xpAmount ?? 55) : fresh.xp;
      const nextLevel = computeLevel(nextXp);

      const [updated] = await db
        .update(users)
        .set({
          coins: sql`${users.coins} - ${item.costCoins}`,
          unlockedAccessories: nextUnlocked,
          hearts: nextHearts,
          xp: nextXp,
          level: nextLevel,
          lastActiveAt: new Date(),
        })
        .where(and(eq(users.id, authUser.id), gte(users.coins, item.costCoins)))
        .returning();

      if (!updated) {
        return res.status(400).json({ error: 'Koin tidak mencukupi untuk transaksi ini.' });
      }
      if (item.effectType === 'heal_hearts') {
        await writePreciseHearts(authUser.id, nextPreciseHearts);
      }

      mpServer.syncPlayerProfile(authUser.id, { level: nextLevel, xp: nextXp });

      res.json({
        purchasedItemId: item.id,
        message:
          item.effectType === 'unlock_card'
            ? `${item.name} terbuka! Sekarang kamu bisa membaca seluruh tips & ilmunya.`
            : item.effectType === 'accessory'
              ? `${item.name} berhasil dibeli! Pasang di menu Avatar kapan saja.`
              : item.effectType === 'heal_hearts'
                ? `Vitamin diminum! Nyawa pulih menjadi ${updated.hearts}/${updated.maxHearts} Hati.`
                : `Modul dipelajari! +${item.xpAmount} XP langsung ditambahkan.`,
        unlockedItem:
          item.effectType === 'unlock_card'
            ? {
                id: item.id,
                guideTitle: item.guideTitle,
                guideBullets: item.guideBullets,
                actionChallenge: item.actionChallenge,
              }
            : null,
        user: sanitizeUser(updated),
      });
    } catch (err) {
      console.error('Shop buy error:', err);
      res.status(500).json({ error: 'Gagal memproses pembelian di Toko Penjelajah.' });
    }
  });
}
