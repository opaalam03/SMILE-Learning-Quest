import { count, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classes,
  gameConfig,
  islands,
  questions,
  quests,
  rewardsCatalog,
  schools,
  type StimulusData,
} from '../db/schema.ts';
import { shuffleOptionsDeterministic } from '../lib/shuffle.ts';

interface SeedQuestion {
  questCode: string;
  islandSlug: string;
  gradeLevel: number;
  competency: string;
  indicator: string;
  difficulty: string;
  questionFormat: string;
  promptText: string;
  stimulusData?: StimulusData;
  options: string[];
  correctIndex: number;
  explanation: string;
}

let seedPromise: Promise<void> | null = null;

export async function ensureSeedData(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeed().catch(async (err) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('Connection terminated') || msg.includes('ECONNRESET')) {
      return runSeed().catch((retryErr) => {
        seedPromise = null;
        throw retryErr;
      });
    }
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

const REQUIRED_TABLES = [
  'schools',
  'classes',
  'users',
  'islands',
  'quests',
  'questions',
  'quest_progress',
  'quiz_attempts',
  'habit_completions',
  'worship_logs',
  'rewards_catalog',
  'game_config',
] as const;

async function ensureSchemaTables(): Promise<void> {
  // Check existing tables first so restricted runtime DB users (e.g. Cloud SQL app user)
  // never execute CREATE TABLE DDL when the schema is already provisioned.
  try {
    const existingRes = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'schools', 'classes', 'users', 'islands', 'quests', 'questions',
          'quest_progress', 'quiz_attempts', 'habit_completions',
          'worship_logs', 'rewards_catalog', 'game_config'
        )
    `);
    const rows = Array.isArray((existingRes as { rows?: unknown[] })?.rows)
      ? (existingRes as { rows: Array<{ table_name?: string }> }).rows
      : [];
    const existingSet = new Set(rows.map((r) => r.table_name).filter(Boolean));
    if (REQUIRED_TABLES.every((t) => existingSet.has(t))) {
      return;
    }
  } catch {
    // Fall through to CREATE TABLE IF NOT EXISTS below if metadata query fails.
  }

  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS schools (
        id serial PRIMARY KEY,
        code text NOT NULL UNIQUE,
        name text NOT NULL,
        city text NOT NULL,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS classes (
        id serial PRIMARY KEY,
        school_id integer NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        name text NOT NULL,
        grade_level integer NOT NULL DEFAULT 7,
        teacher_name text NOT NULL DEFAULT '',
        created_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS users (
        id serial PRIMARY KEY,
        uid text NOT NULL UNIQUE,
        email text NOT NULL,
        username text UNIQUE,
        password_hash text,
        display_name text NOT NULL,
        role text NOT NULL DEFAULT 'student',
        school_id integer REFERENCES schools(id),
        class_id integer REFERENCES classes(id),
        grade_level integer NOT NULL DEFAULT 7,
        religion text NOT NULL DEFAULT 'Islam',
        current_island text NOT NULL DEFAULT 'smile-central',
        avatar_config jsonb,
        xp integer NOT NULL DEFAULT 0,
        coins integer NOT NULL DEFAULT 50,
        level integer NOT NULL DEFAULT 1,
        hearts integer NOT NULL DEFAULT 5,
        max_hearts integer NOT NULL DEFAULT 5,
        collected_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
        badges jsonb NOT NULL DEFAULT '[]'::jsonb,
        unlocked_accessories jsonb NOT NULL DEFAULT '["none","backpack","glasses"]'::jsonb,
        last_active_at timestamp DEFAULT now(),
        created_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS islands (
        id serial PRIMARY KEY,
        slug text NOT NULL UNIQUE,
        name text NOT NULL,
        description text NOT NULL,
        category text NOT NULL,
        is_unlocked_default boolean NOT NULL DEFAULT false,
        min_level integer NOT NULL DEFAULT 1,
        order_index integer NOT NULL DEFAULT 0
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS quests (
        id serial PRIMARY KEY,
        island_slug text NOT NULL,
        code text NOT NULL UNIQUE,
        title text NOT NULL,
        description text NOT NULL,
        quest_type text NOT NULL DEFAULT 'main',
        npc_name text NOT NULL,
        grade_level integer NOT NULL DEFAULT 7,
        xp_reward integer NOT NULL DEFAULT 100,
        coin_reward integer NOT NULL DEFAULT 30,
        badge_reward text,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS questions (
        id serial PRIMARY KEY,
        quest_id integer REFERENCES quests(id) ON DELETE SET NULL,
        island_slug text NOT NULL,
        grade_level integer NOT NULL DEFAULT 7,
        competency text NOT NULL,
        indicator text NOT NULL,
        difficulty text NOT NULL DEFAULT 'HOTS',
        question_format text NOT NULL DEFAULT 'text',
        prompt_text text NOT NULL,
        stimulus_data jsonb,
        options jsonb NOT NULL,
        correct_index integer NOT NULL,
        explanation text NOT NULL,
        created_by_user_id integer REFERENCES users(id),
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS quest_progress (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        quest_id integer NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
        status text NOT NULL DEFAULT 'in_progress',
        score integer NOT NULL DEFAULT 0,
        total_questions integer NOT NULL DEFAULT 0,
        xp_earned integer NOT NULL DEFAULT 0,
        coins_earned integer NOT NULL DEFAULT 0,
        completed_at timestamp,
        updated_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS quest_progress_user_quest_idx
      ON quest_progress (user_id, quest_id)
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS quiz_attempts (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        question_id integer NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
        quest_id integer REFERENCES quests(id) ON DELETE SET NULL,
        selected_index integer NOT NULL,
        is_correct boolean NOT NULL,
        xp_awarded integer NOT NULL DEFAULT 0,
        coins_awarded integer NOT NULL DEFAULT 0,
        answered_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS habit_completions (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        level_number integer NOT NULL DEFAULT 1,
        habit_code text NOT NULL,
        prepared_items jsonb NOT NULL DEFAULT '[]'::jsonb,
        reflection_note text NOT NULL DEFAULT '',
        xp_awarded integer NOT NULL DEFAULT 30,
        coins_awarded integer NOT NULL DEFAULT 10,
        completed_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS habit_user_level_code_idx
      ON habit_completions (user_id, level_number, habit_code)
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS worship_logs (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        religion text NOT NULL,
        level_number integer NOT NULL DEFAULT 1,
        prepared_items jsonb NOT NULL DEFAULT '[]'::jsonb,
        xp_awarded integer NOT NULL DEFAULT 40,
        coins_awarded integer NOT NULL DEFAULT 15,
        completed_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS rewards_catalog (
        id serial PRIMARY KEY,
        code text NOT NULL UNIQUE,
        name text NOT NULL,
        category text NOT NULL,
        description text NOT NULL,
        cost_coins integer NOT NULL DEFAULT 0,
        required_xp integer NOT NULL DEFAULT 0
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS game_config (
        id serial PRIMARY KEY,
        key text NOT NULL UNIQUE,
        value jsonb NOT NULL,
        updated_at timestamp DEFAULT now()
      )
    `);
  } catch (err) {
    const causeCode = (err as { code?: string; cause?: { code?: string } })?.code ||
      (err as { cause?: { code?: string } })?.cause?.code;
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    if (causeCode === '42501' || msg.includes('permission denied')) {
      console.warn('Skipping schema DDL bootstrap (insufficient privileges for CREATE TABLE).');
      return;
    }
    throw err;
  }
}

async function runSeed(): Promise<void> {
  await ensureSchemaTables();

  // 1. Ensure default school & classes
  const existingSchools = await db.select({ total: count() }).from(schools);
  if ((existingSchools[0]?.total ?? 0) === 0) {
    const insertedSchool = await db
      .insert(schools)
      .values({
        code: 'SMILE-01',
        name: 'SMP Negeri 1 Nusantara',
        city: 'Jakarta',
        isActive: true,
      })
      .returning();
    const schoolId = insertedSchool[0].id;

    await db.insert(classes).values([
      { schoolId, name: 'VII', gradeLevel: 7, teacherName: '' },
      { schoolId, name: 'VIII', gradeLevel: 8, teacherName: '' },
      { schoolId, name: 'IX', gradeLevel: 9, teacherName: '' },
    ]);
  }

  // 2. Ensure all 8 Level-mapped islands exist idempotently (Levels 1-2: Grade 7, Levels 3-5: Grade 8, Levels 6-8: Grade 9)
  const desiredIslands = [
    {
      slug: 'smile-central',
      name: 'SMILE CENTRAL',
      description:
        'Level 1: Pulau pusat pertemuan siswa, Pos 7 Kebiasaan Hebat, misi Tuan Guru, dan dasar keselamatan digital.',
      category: 'central',
      isUnlockedDefault: true,
      minLevel: 1,
      orderIndex: 1,
    },
    {
      slug: 'literacy-island',
      name: 'LITERACY ISLAND',
      description:
        'Level 2: Membaca teks informatif, menemukan informasi tersurat/tersirat, dan etika berkomunikasi tanpa bullying.',
      category: 'literacy',
      isUnlockedDefault: false,
      minLevel: 2,
      orderIndex: 2,
    },
    {
      slug: 'numeracy-island',
      name: 'NUMERACY ISLAND',
      description:
        'Level 2: Operasi hitung kontekstual, pecahan, persentase, tabel kantin sehat, dan grafik dasar.',
      category: 'numeracy',
      isUnlockedDefault: false,
      minLevel: 2,
      orderIndex: 3,
    },
    {
      slug: 'hots-island',
      name: 'HOTS ISLAND',
      description:
        'Level 3: Menara logika untuk analisis masalah, interpretasi grafik & tabel, serta deteksi bahaya hoaks.',
      category: 'hots',
      isUnlockedDefault: false,
      minLevel: 3,
      orderIndex: 4,
    },
    {
      slug: 'life-skill-island',
      name: 'LIFE SKILL & INTEGRITY ISLAND',
      description:
        'Level 4: Pencegahan bullying, bahaya narkoba, literasi keuangan remaja, dan kelestarian lingkungan.',
      category: 'lifeskill',
      isUnlockedDefault: false,
      minLevel: 4,
      orderIndex: 5,
    },
    {
      slug: 'harmony-island',
      name: 'HARMONY ISLAND',
      description:
        'Level 5: Plaza Taman Harmoni, pendalaman nilai akhlak mulia, toleransi, dan 7 Kebiasaan Anak Indonesia Hebat.',
      category: 'harmony',
      isUnlockedDefault: false,
      minLevel: 5,
      orderIndex: 6,
    },
    {
      slug: 'master-island',
      name: 'MASTER ISLAND',
      description:
        'Level 6: Arena kolaborasi tantangan gabungan literasi, numerasi, dan evaluasi studi kasus tingkat lanjut.',
      category: 'master',
      isUnlockedDefault: false,
      minLevel: 6,
      orderIndex: 7,
    },
    {
      slug: 'innovation-island',
      name: 'INNOVATION & MEDIA ISLAND',
      description:
        'Level 7: Sains terapan, energi hijau, analisis grafik surya, dan verifikasi disinformasi media digital.',
      category: 'innovation',
      isUnlockedDefault: false,
      minLevel: 7,
      orderIndex: 8,
    },
    {
      slug: 'summit-island',
      name: 'NUSANTARA CHAMPION SUMMIT',
      description:
        'Level 8: Puncak penjelajah SMP! Pengambilan keputusan berbasis data, kepemimpinan anti-narkoba & anti-bullying sekolah.',
      category: 'summit',
      isUnlockedDefault: false,
      minLevel: 8,
      orderIndex: 9,
    },
    {
      slug: 'bonus-sky-arena',
      name: 'SKY CIRCUIT ARENA (BONUS)',
      description:
        'Level 9 (Permainan Bonus): Arena sirkuit balap mobil, motor & skuter serta tantangan ketangkasan logika cepat.',
      category: 'bonus',
      isUnlockedDefault: false,
      minLevel: 9,
      orderIndex: 10,
    },
    {
      slug: 'bonus-galaxy-festival',
      name: 'STARLIGHT FESTIVAL ISLAND (BONUS)',
      description:
        'Level 10 (Permainan Bonus): Festival puncak perayaan penjelajah SMILE penuh koin, teka-teki seru & tantangan grand champion.',
      category: 'bonus',
      isUnlockedDefault: false,
      minLevel: 10,
      orderIndex: 11,
    },
    {
      slug: 'english-island',
      name: 'KAMPUNG INGGRIS ISLAND',
      description:
        'Pulau Kampung Inggris (Semua Papan & Lingkungan Berbahasa Inggris): Belajar kosakata benda, sapaan, dan tata bahasa dasar Kelas 7, 8 & 9 dengan pengantar Bahasa Indonesia.',
      category: 'english',
      isUnlockedDefault: true,
      minLevel: 1,
      orderIndex: 0,
    },
  ];

  for (const isl of desiredIslands) {
    await db
      .insert(islands)
      .values(isl)
      .onConflictDoUpdate({
        target: islands.slug,
        set: {
          name: isl.name,
          description: isl.description,
          category: isl.category,
          isUnlockedDefault: isl.isUnlockedDefault,
          minLevel: isl.minLevel,
          orderIndex: isl.orderIndex,
        },
      });
  }

  // 3. Ensure all Quests across Levels 1-8 exist idempotently
  const desiredQuests = [
    {
      islandSlug: 'smile-central',
      code: 'SQ-CENTRAL-01',
      title: 'Orientasi Penjelajah & Anti-Bullying Dasar',
      description:
        'Level 1: Pahami keselamatan digital, aturan main, dan sikap saling menghargai antarsiswa.',
      questType: 'main',
      npcName: 'Pemandu Arka',
      gradeLevel: 7,
      xpReward: 100,
      coinReward: 30,
      badgeReward: 'pioneer_smile',
    },
    {
      islandSlug: 'literacy-island',
      code: 'SQ-LIT-01',
      title: 'Misteri Ekosistem Pesisir Nusantara',
      description:
        'Level 2: Analisis teks informatif tentang hutan bakau dan temukan makna tersurat serta tersirat.',
      questType: 'main',
      npcName: 'Kak Maya (Pustakawan)',
      gradeLevel: 7,
      xpReward: 120,
      coinReward: 40,
      badgeReward: 'literacy_explorer',
    },
    {
      islandSlug: 'numeracy-island',
      code: 'SQ-NUM-01',
      title: 'Audit Data Kantin Sehat SMP',
      description:
        'Level 2: Hitung harga paket sehat, persentase diskon, dan rasio bahan minuman bergizi.',
      questType: 'main',
      npcName: 'Pak Dimas (Surveyor)',
      gradeLevel: 7,
      xpReward: 120,
      coinReward: 40,
      badgeReward: 'numeracy_strategist',
    },
    {
      islandSlug: 'hots-island',
      code: 'SQ-HOTS-01',
      title: 'Menara Logika: Detektif Hoaks & Grafik Media',
      description:
        'Level 3: Uji klaim iklan nutrisi dengan tabel, identifikasi pesan hoaks, dan baca grafik tren.',
      questType: 'main',
      npcName: 'Jurnalis Raka',
      gradeLevel: 8,
      xpReward: 140,
      coinReward: 50,
      badgeReward: 'fact_guardian',
    },
    {
      islandSlug: 'life-skill-island',
      code: 'SQ-LIFE-01',
      title: 'Benteng Remaja: Anti-Bullying & Tolak Narkoba',
      description:
        'Level 4: Pecahkan studi kasus perundungan siber, bahaya zat adiktif NAPZA, dan pengelolaan uang saku.',
      questType: 'main',
      npcName: 'Konselor Nadia',
      gradeLevel: 8,
      xpReward: 150,
      coinReward: 55,
      badgeReward: 'integrity_shield',
    },
    {
      islandSlug: 'harmony-island',
      code: 'SQ-HARMONY-01',
      title: 'Harmoni Iman & Akhlak Nusantara',
      description:
        'Level 5: Telusuri nilai keagamaan, toleransi beribadah, dan penguatan karakter anti-bullying.',
      questType: 'main',
      npcName: 'Tetua Bijak Dharma',
      gradeLevel: 8,
      xpReward: 150,
      coinReward: 55,
      badgeReward: 'harmony_keeper',
    },
    {
      islandSlug: 'master-island',
      code: 'SQ-MASTER-01',
      title: 'Tantangan Kolaborasi Literasi & Numerasi',
      description:
        'Level 6: Evaluasi data kependudukan, perbandingan logistik, dan argumen kebijakan pesisir.',
      questType: 'main',
      npcName: 'Komandan Tari',
      gradeLevel: 9,
      xpReward: 160,
      coinReward: 60,
      badgeReward: 'master_scholar',
    },
    {
      islandSlug: 'innovation-island',
      code: 'SQ-INNOV-01',
      title: 'Laboratorium Energi Surya & Anti-Disinformasi',
      description:
        'Level 7: Analisis grafik produksi energi surya dan evaluasi kebenaran berita teknologi viral.',
      questType: 'main',
      npcName: 'Peneliti Bima',
      gradeLevel: 9,
      xpReward: 170,
      coinReward: 65,
      badgeReward: 'island_navigator',
    },
    {
      islandSlug: 'summit-island',
      code: 'SQ-SUMMIT-01',
      title: 'Puncak Pemimpin Muda Bebas Narkoba & Bullying',
      description:
        'Level 8: Tantangan akhir pengambilan keputusan strategis berbasis data untuk sekolah aman dan hebat.',
      questType: 'main',
      npcName: 'Ketua Dewan Sinta',
      gradeLevel: 9,
      xpReward: 200,
      coinReward: 100,
      badgeReward: 'nusantara_champion',
    },
    {
      islandSlug: 'bonus-sky-arena',
      code: 'SQ-BONUS-09',
      title: 'Sirkuit Bonus: Keselamatan Berkendara & Strategi Lintasan',
      description:
        'Level 9 Bonus: Kuasai strategi kecepatan, jarak aman, dan ketangkasan sebelum melaju di arena balap 5 peserta.',
      questType: 'main',
      npcName: 'Kapten Sirkuit Reno',
      gradeLevel: 9,
      xpReward: 220,
      coinReward: 120,
      badgeReward: 'bonus_racer_lv9',
    },
    {
      islandSlug: 'bonus-galaxy-festival',
      code: 'SQ-BONUS-10',
      title: 'Festival Starlight: Grand Challenge Penjelajah Hebat',
      description:
        'Level 10 Bonus: Tantangan bonus lintas pengetahuan, kerja sama kreatif, dan perayaan puncak juara SMILE LEARNING QUEST.',
      questType: 'main',
      npcName: 'Maestro Lintang',
      gradeLevel: 9,
      xpReward: 250,
      coinReward: 150,
      badgeReward: 'grand_legend_lv10',
    },
    {
      islandSlug: 'english-island',
      code: 'SQ-ENG-01',
      title: 'Misi Kampung Inggris: Kosakata Benda & Bahasa Inggris Dasar (Kelas 7–9)',
      description:
        'Pengantar Bahasa Indonesia: Jelajahi Pulau Kampung Inggris yang seluruh petunjuk 3D-nya berbahasa Inggris, lalu jawab tantangan benda sekitar, sapaan, dan kalimat dasar Kelas 7, 8 & 9.',
      questType: 'main',
      npcName: 'Miss Clara (Tutor)',
      gradeLevel: 7,
      xpReward: 150,
      coinReward: 55,
      badgeReward: 'english_explorer',
    },
  ];

  for (const q of desiredQuests) {
    await db
      .insert(quests)
      .values({ ...q, isActive: true })
      .onConflictDoUpdate({
        target: quests.code,
        set: {
          islandSlug: q.islandSlug,
          title: q.title,
          description: q.description,
          npcName: q.npcName,
          gradeLevel: q.gradeLevel,
          xpReward: q.xpReward,
          coinReward: q.coinReward,
          badgeReward: q.badgeReward,
        },
      });
  }

  const allQuests = await db.select().from(quests);
  const questMap = new Map(allQuests.map((q) => [q.code, q.id]));

  // 4. Insert HOTS questions idempotently (keyed by promptText)
  const existingQuestions = await db.select({ promptText: questions.promptText }).from(questions);
  const existingPrompts = new Set(existingQuestions.map((x) => x.promptText));

  const desiredQuestions: SeedQuestion[] = [
    // Level 1 (Grade 7 - Smile Central)
    {
      questCode: 'SQ-CENTRAL-01',
      islandSlug: 'smile-central',
      gradeLevel: 7,
      competency: 'Keselamatan Digital & Etika',
      indicator: 'Menentukan tindakan aman saat berinteraksi di ruang virtual sekolah',
      difficulty: 'Mudah',
      questionFormat: 'case_study',
      promptText:
        'Saat menjelajahi SMILE CENTRAL, ada akun yang memintamu mengirimkan alamat rumah dan nomor HP agar diberi koin. Sikap paling tepat adalah...',
      stimulusData: {
        passageTitle: 'Piagam Penjelajah Aman SMILE',
        passageBody:
          'Siswa dilarang membagikan informasi pribadi di ruang virtual. Semua hadiah koin hanya berasal dari misi resmi yang divalidasi server.',
      },
      options: [
        'Menolak permintaan tersebut, tidak membagikan data pribadi, dan melapor ke guru jika diulang.',
        'Memberikan nomor HP saja karena dianggap tidak berbahaya.',
        'Menuliskan alamat lengkap rumah di nama karakter.',
        'Meminta teman memberikan kata sandi akunnya.',
      ],
      correctIndex: 0,
      explanation:
        'Data pribadi (alamat, nomor HP, kata sandi) wajib dijaga kerahasiaannya. Hadiah resmi hanya diberikan oleh sistem setelah menyelesaikan misi.',
    },
    {
      questCode: 'SQ-CENTRAL-01',
      islandSlug: 'smile-central',
      gradeLevel: 7,
      competency: 'Pencegahan Bullying Awal',
      indicator: 'Mengenali tindakan perundungan verbal di kelas dan cara merespons',
      difficulty: 'Mudah',
      questionFormat: 'case_study',
      promptText:
        'Budi baru pindah sekolah dan logat bicaranya berbeda dengan teman-teman di kelas. Beberapa anak menirukan logat Budi sambil tertawa setiap ia membaca di depan kelas. Termasuk apakah tindakan tersebut dan apa yang sebaiknya kamu lakukan?',
      options: [
        'Termasuk bullying verbal; tegur teman dengan baik, dampingi Budi, dan beri tahu guru jika berlanjut.',
        'Hanya bercanda biasa sehingga boleh dilakukan setiap hari.',
        'Ikut menertawakan supaya tidak dijauhi teman lain.',
        'Menyuruh Budi tidak usah berbicara lagi di kelas.',
      ],
      correctIndex: 0,
      explanation:
        'Mengejek atau menirukan logat teman berulang kali hingga membuat korban malu adalah bullying verbal. Siswa hebat menghargai keberagaman dan membela teman.',
    },

    // Level 2 (Grade 7 - Literacy Island)
    {
      questCode: 'SQ-LIT-01',
      islandSlug: 'literacy-island',
      gradeLevel: 7,
      competency: 'Memahami Informasi Tersurat & Tersirat',
      indicator: 'Mengidentifikasi peran hutan bakau dari teks informatif',
      difficulty: 'Mudah',
      questionFormat: 'passage',
      promptText:
        'Berdasarkan teks "Sabuk Hijau Pesisir Nusantara", mengapa akar tunjang pohon bakau sangat penting bagi ekosistem pantai?',
      stimulusData: {
        passageTitle: 'Sabuk Hijau Pesisir Nusantara',
        passageBody:
          'Akar tunjang pohon bakau yang rapat mampu meredam energi gelombang pasang hingga 60 persen sehingga mencegah abrasi pantai. Selain itu, celah-celah akar bakau menjadi tempat pemijahan dan perlindungan bagi ikan kecil, udang, serta kepiting dari predator.',
      },
      options: [
        'Meredam gelombang pasang hingga 60% dan menjadi tempat perlindungan biota laut kecil.',
        'Mengubah air laut menjadi air tawar siap minum.',
        'Mempercepat pengikisan garis pantai setiap tahun.',
        'Menghalangi perahu nelayan berlayar ke laut.',
      ],
      correctIndex: 0,
      explanation:
        'Teks menyebutkan secara jelas bahwa akar bakau meredam gelombang 60% (mencegah abrasi) dan melindungi ikan kecil, udang, serta kepiting.',
    },
    {
      questCode: 'SQ-LIT-01',
      islandSlug: 'literacy-island',
      gradeLevel: 7,
      competency: 'Literasi Anti-Hoaks Dasar',
      indicator: 'Mengidentifikasi pesan berantai yang tidak memiliki sumber resmi',
      difficulty: 'Sedang',
      questionFormat: 'passage',
      promptText:
        'Sebuah pesan berantai menulis: "BESOK SEKOLAH LIBUR 2 MINGGU! Kata tetangga yang dengar dari teman kakak, wajib sebarkan ke 10 grup!". Mengapa pesan ini tidak layak dipercaya?',
      options: [
        'Sumbernya anonim berantai tanpa surat resmi sekolah dan memakai kalimat desakan emosional.',
        'Karena jumlah kata dalam pesan terlalu pendek.',
        'Pesan boleh dipercaya jika dikirim pada malam hari.',
        'Karena belum diteruskan kepada 10 grup lain.',
      ],
      correctIndex: 0,
      explanation:
        'Pengumuman sekolah hanya sah melalui surat resmi kepala sekolah, wali kelas, atau portal resmi sekolah—bukan kabar berantai anonim.',
    },

    // Level 2 (Grade 7 - Numeracy Island)
    {
      questCode: 'SQ-NUM-01',
      islandSlug: 'numeracy-island',
      gradeLevel: 7,
      competency: 'Operasi Hitung & Persentase Kontekstual',
      indicator: 'Menghitung total biaya dan diskon pembelian makanan sehat',
      difficulty: 'Sedang',
      questionFormat: 'table',
      promptText:
        'Panitia lomba memesan 20 porsi Nasi Uduk Sehat dan 20 gelas Jus Jambu. Jika kantin memberi diskon 10% untuk total belanja minimal Rp300.000, berapa total yang harus dibayar?',
      stimulusData: {
        passageTitle: 'Menu Kantin Sehat SMP',
        tableHeaders: ['Menu', 'Harga Satuan', 'Kategori'],
        tableRows: [
          ['Nasi Uduk Sehat', 'Rp12.000', 'Makanan Utama'],
          ['Salad Buah Segar', 'Rp10.000', 'Camilan'],
          ['Jus Jambu Tanpa Gula', 'Rp6.000', 'Minuman'],
        ],
      },
      options: ['Rp324.000', 'Rp360.000', 'Rp342.000', 'Rp300.000'],
      correctIndex: 0,
      explanation:
        'Total awal = (20 x 12.000) + (20 x 6.000) = Rp360.000. Diskon 10% = Rp36.000. Total bayar = Rp360.000 - Rp36.000 = Rp324.000.',
    },

    // Level 3 (Grade 8 - HOTS Island)
    {
      questCode: 'SQ-HOTS-01',
      islandSlug: 'hots-island',
      gradeLevel: 8,
      competency: 'Evaluasi Klaim & Anti-Hoaks Data',
      indicator: 'Memeriksa klaim iklan dengan membandingkan tabel fakta nutrisi',
      difficulty: 'HOTS',
      questionFormat: 'table',
      promptText:
        'Iklan di media sosial mengklaim: "Minuman B paling rendah gula untuk pelajar!". Berdasarkan tabel kandungan per 250 ml, evaluasi manakah yang benar?',
      stimulusData: {
        passageTitle: 'Tabel Uji Laboratorium Minuman (per 250 ml)',
        tableHeaders: ['Produk', 'Gula (g)', 'Vitamin C (mg)', 'Natrium (mg)'],
        tableRows: [
          ['Minuman A', '12 g', '45 mg', '30 mg'],
          ['Minuman B', '24 g', '90 mg', '45 mg'],
          ['Minuman C', '8 g', '30 mg', '20 mg'],
        ],
      },
      options: [
        'Klaim iklan menyesatkan (hoaks promosi); Minuman B justru memiliki kadar gula tertinggi (24 g).',
        'Klaim iklan benar karena Vitamin C Minuman B paling tinggi.',
        'Minuman C memiliki kadar gula lebih tinggi dari Minuman B.',
        'Tabel tidak menunjukkan perbedaan kandungan gula.',
      ],
      correctIndex: 0,
      explanation:
        'Kadar gula Minuman B (24 g) adalah yang paling tinggi dibanding A (12 g) dan C (8 g). Memeriksa data tabel melindungi kita dari hoaks iklan.',
    },
    {
      questCode: 'SQ-HOTS-01',
      islandSlug: 'hots-island',
      gradeLevel: 8,
      competency: 'Interpretasi Grafik & Tren',
      indicator: 'Menghitung persentase kenaikan pada grafik batang',
      difficulty: 'HOTS',
      questionFormat: 'chart',
      promptText:
        'Grafik menunjukkan penjualan Salad Buah selama 5 hari. Berapa persen kenaikan dari hari Rabu ke Jumat, dan kapan stok terbanyak harus disiapkan?',
      stimulusData: {
        chartType: 'bar',
        chartTitle: 'Penjualan Salad Buah Mingguan (Porsi)',
        chartUnit: 'porsi',
        chartLabels: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'],
        chartValues: [30, 35, 40, 45, 60],
      },
      options: [
        'Naik 50%; stok terbanyak disiapkan pada hari Jumat.',
        'Naik 20%; stok terbanyak disiapkan pada hari Senin.',
        'Naik 33%; stok terbanyak disiapkan pada hari Kamis.',
        'Naik 60%; stok terbanyak disiapkan pada hari Rabu.',
      ],
      correctIndex: 0,
      explanation:
        'Kenaikan Rabu (40) ke Jumat (60) = 20 porsi. Persentase = (20/40) x 100% = 50%. Penjualan tertinggi pada hari Jumat.',
    },

    // Level 4 (Grade 8 - Life Skill & Integrity Island: Bullying, Hoaks, Narkoba)
    {
      questCode: 'SQ-LIFE-01',
      islandSlug: 'life-skill-island',
      gradeLevel: 8,
      competency: 'Pencegahan Cyberbullying & Hukum Etika',
      indicator: 'Mengevaluasi dampak perundungan digital dan langkah perlindungan korban',
      difficulty: 'HOTS',
      questionFormat: 'case_study',
      promptText:
        'Foto editan memalukan milik seorang siswi disebarkan di grup kelas tanpa izin sehingga ia tidak mau masuk sekolah karena stres berat. Langkah paling tepat dan bertanggung jawab adalah...',
      stimulusData: {
        passageTitle: 'Studi Kasus Keamanan Ruang Digital SMP',
        passageBody:
          'Cyberbullying melalui penyebaran foto tanpa izin melanggar norma kesopanan dan aturan perlindungan anak. Menyimpan bukti tangkapan layar dan melapor kepada guru BK atau orang tua membantu menghentikan penyebaran secara cepat.',
      },
      options: [
        'Tidak meneruskan foto tersebut, menyimpan bukti tangkapan layar, menguatkan korban, dan melapor ke guru BK/wali kelas.',
        'Ikut menyimpan foto tersebut sebagai koleksi lelucon pribadi.',
        'Menyalahkan korban karena tidak pandai mengunci akun media sosial.',
        'Membuat foto editan balasan terhadap pelaku agar impas.',
      ],
      correctIndex: 0,
      explanation:
        'Menghentikan rantai penyebaran, mendokumentasikan bukti, memberi dukungan empati kepada korban, dan melapor ke guru BK adalah penanganan cyberbullying yang efektif.',
    },
    {
      questCode: 'SQ-LIFE-01',
      islandSlug: 'life-skill-island',
      gradeLevel: 8,
      competency: 'Pencegahan Bahaya Narkoba (NAPZA)',
      indicator: 'Menganalisis risiko kesehatan dan cara menolak tekanan teman sebaya',
      difficulty: 'HOTS',
      questionFormat: 'passage',
      promptText:
        'Seseorang di luar gerbang sekolah menawarkan permen atau pil gratis dengan janji "bikin semangat belajar dan tidak pernah capek". Mengapa tawaran ini sangat berbahaya dan apa tindakan terbaik?',
      stimulusData: {
        passageTitle: 'Waspada Modus Narkoba pada Remaja',
        passageBody:
          'Penyalahgunaan NAPZA (Narkotika, Psikotropika, dan Zat Adiktif) sering menyamar dalam bentuk permen, cairan vape, atau pil penambah energi. Zat adiktif merusak sel saraf otak remaja, memicu kecanduan berat, serta menghancurkan masa depan akademik dan hukum.',
      },
      options: [
        'Kemungkinan mengandung zat adiktif/narkoba yang merusak otak; tolak tegas, segera menjauh, dan laporkan ke guru piket atau satpam sekolah.',
        'Menerima permen tersebut lalu memberikannya ke adik kelas.',
        'Mencoba setengah butir dulu untuk membuktikan khasiatnya.',
        'Membeli lagi jika rasanya manis seperti permen biasa.',
      ],
      correctIndex: 0,
      explanation:
        'Narkoba sering disamarkan sebagai permen atau suplemen gratis untuk menjebak remaja. Menolak tegas dan melapor ke pihak sekolah melindungi diri serta teman lainnya.',
    },

    // Level 5 (Grade 8 - Harmony & Faith Island)
    {
      questCode: 'SQ-HARMONY-01',
      islandSlug: 'harmony-island',
      gradeLevel: 8,
      competency: 'Pendalaman Agama, Toleransi & Akhlak Mulia',
      indicator: 'Menerapkan nilai keagamaan dalam menjaga kerukunan dan kejujuran',
      difficulty: 'HOTS',
      questionFormat: 'case_study',
      promptText:
        'Di sebuah kelompok kerja sekolah terdapat siswa Muslim, Kristen, Hindu, dan Buddha. Waktu kerja kelompok bertepatan dengan jadwal ibadah salah satu anggota. Keputusan kelompok yang mencerminkan pendalaman nilai agama dan toleransi adalah...',
      options: [
        'Memberi waktu jeda yang cukup bagi anggota tersebut untuk beribadah dengan tenang, lalu melanjutkan tugas bersama.',
        'Memaksanya menunda ibadah demi menyelesaikan tugas lebih cepat.',
        'Mengeluarkannya dari kelompok karena dianggap memperlambat pekerjaan.',
        'Menertawakan perlengkapan ibadah yang dibawanya.',
      ],
      correctIndex: 0,
      explanation:
        'Semua agama menjunjung tinggi penghormatan terhadap kebebasan beribadah dan kerja sama yang adil serta penuh kasih.',
    },
    {
      questCode: 'SQ-HARMONY-01',
      islandSlug: 'harmony-island',
      gradeLevel: 8,
      competency: 'Integritas Spiritual Anti-Narkoba & Anti-Hoaks',
      indicator: 'Menghubungkan ajaran kejujuran dan menjaga diri dengan kehidupan remaja',
      difficulty: 'Sedang',
      questionFormat: 'text',
      promptText:
        'Seluruh ajaran agama melarang perbuatan merusak akal sehat dan menyebarkan fitnah. Dalam kehidupan sehari-hari siswa SMP, wujud ketaatan paling nyata adalah...',
      options: [
        'Menjauhi narkoba serta rokok, jujur saat ujian, dan selalu menyaring kebenaran berita sebelum dibagikan.',
        'Hanya rajin beribadah saat menjelang pengumuman rapor saja.',
        'Membagikan berita bohong asalkan tujuannya membuat teman tertawa.',
        'Mengikuti pergaulan bebas agar memiliki banyak pengikut.',
      ],
      correctIndex: 0,
      explanation:
        'Ketaatan beragama tercermin dalam kejujuran, menjaga kesehatan jiwa raga dari narkoba, dan menghindari fitnah/hoaks.',
    },

    // Level 6 (Grade 9 - Master Island)
    {
      questCode: 'SQ-MASTER-01',
      islandSlug: 'master-island',
      gradeLevel: 9,
      competency: 'Evaluasi Kebijakan & Penalaran Kompleks',
      indicator: 'Menentukan solusi terbaik berdasarkan data abrasi dan ekonomi warga',
      difficulty: 'HOTS',
      questionFormat: 'case_study',
      promptText:
        'Garis pantai desa menyusut 3 meter/tahun akibat penebangan 80% bakau, namun warga tetap butuh penghasilan tambak udang. Kebijakan berbasis bukti mana yang paling tepat?',
      stimulusData: {
        passageTitle: 'Laporan Riset Pesisir Desa Bahari',
        passageBody:
          'Model silvofishery (tambak ramah lingkungan yang mempertahankan sabuk bakau selebar 50 meter di bibir pantai) terbukti menjaga produktivitas udang sekaligus meredam gelombang.',
      },
      options: [
        'Menerapkan silvofishery dengan mempertahankan sabuk hijau bakau selebar 50 meter.',
        'Membuka tambak baru tepat di bibir pantai tanpa pohon sama sekali.',
        'Menghentikan seluruh aktivitas ekonomi warga tanpa solusi pengganti.',
        'Mengganti seluruh pohon dengan pasir buatan tiap 6 bulan.',
      ],
      correctIndex: 0,
      explanation:
        'Silvofishery menyeimbangkan perlindungan ekologis (sabuk bakau 50 m) dengan keberlanjutan ekonomi budidaya udang.',
    },

    // Level 7 (Grade 9 - Innovation & Media Island)
    {
      questCode: 'SQ-INNOV-01',
      islandSlug: 'innovation-island',
      gradeLevel: 9,
      competency: 'Penalaran Grafik Energi & Literasi Media',
      indicator: 'Menghitung surplus energi panel surya dari grafik garis',
      difficulty: 'HOTS',
      questionFormat: 'chart',
      promptText:
        'Grafik menunjukkan produksi energi panel surya (kWh) dari pukul 08.00 sampai 16.00. Jika konsumsi fasilitas belajar tetap 5 kWh per slot, pada jam mana saja terjadi surplus dan berapa total surplusnya?',
      stimulusData: {
        chartType: 'line',
        chartTitle: 'Produksi Energi Panel Surya (kWh)',
        chartUnit: 'kWh',
        chartLabels: ['08.00', '10.00', '12.00', '14.00', '16.00'],
        chartValues: [3, 7, 11, 8, 4],
      },
      options: [
        'Pukul 10.00, 12.00, dan 14.00 dengan total surplus 11 kWh.',
        'Pukul 08.00 dan 16.00 dengan total surplus 7 kWh.',
        'Hanya pukul 12.00 dengan surplus 6 kWh.',
        'Semua slot waktu mengalami defisit energi.',
      ],
      correctIndex: 0,
      explanation:
        'Surplus terjadi saat produksi > 5 kWh: 10.00 (7-5=2), 12.00 (11-5=6), dan 14.00 (8-5=3). Total = 2 + 6 + 3 = 11 kWh.',
    },
    {
      questCode: 'SQ-INNOV-01',
      islandSlug: 'innovation-island',
      gradeLevel: 9,
      competency: 'Verifikasi Disinformasi Grafis',
      indicator: 'Mendeteksi manipulasi judul dan konteks grafik di media sosial',
      difficulty: 'HOTS',
      questionFormat: 'case_study',
      promptText:
        'Sebuah akun mengunggah potongan grafik tanpa label sumbu dan menulis: "Bukti bahwa minum air putih menyebabkan kenaikan kasus flu 300%!". Kesalahan penalaran dan ciri hoaks ilmiah pada unggahan itu adalah...',
      options: [
        'Menghilangkan label sumbu/sumber riset dan menyamakan korelasi kebetulan sebagai sebab-akibat.',
        'Karena grafik seharusnya selalu berwarna merah.',
        'Karena unggahan tersebut tidak disertai musik latar.',
        'Grafik tanpa angka tetap sah asalkan dibagikan ribuan orang.',
      ],
      correctIndex: 0,
      explanation:
        'Manipulasi visual sering membuang skala sumbu, menyembunyikan sumber penelitian, serta mencampuradukkan korelasi dengan kausalitas.',
    },

    // Level 8 (Grade 9 - Nusantara Champion Summit)
    {
      questCode: 'SQ-SUMMIT-01',
      islandSlug: 'summit-island',
      gradeLevel: 9,
      competency: 'Kepemimpinan Siswa & Keputusan Berbasis Data',
      indicator: 'Merancang program sekolah bebas bullying dan narkoba berbasis survei',
      difficulty: 'HOTS',
      questionFormat: 'table',
      promptText:
        'Berdasarkan survei keamanan siswa di bawah, permasalahan mana yang paling mendesak ditangani terlebih dahulu oleh tim OSIS dan Guru BK, serta langkah paling efektifnya?',
      stimulusData: {
        passageTitle: 'Hasil Survei Iklim Aman Sekolah (300 Responden SMP)',
        tableHeaders: ['Isu Keamanan', 'Persentase Pernah Melihat/Mengalami', 'Area Paling Sering'],
        tableRows: [
          ['Ejekan di Grup Chat (Cyberbullying)', '38%', 'Media Sosial Kelas'],
          ['Hoaks Pengumuman Sekolah', '29%', 'Pesan Berantai'],
          ['Tawaran Rokok/Zat Adiktif di Luar Gerbang', '14%', 'Warung Sekitar'],
        ],
      },
      options: [
        'Prioritas utama menangani cyberbullying (38%) melalui piagam etika grup kelas & kanal lapor aman, sambil memperkuat patroli edukasi bahaya hoaks dan zat adiktif.',
        'Menghapus seluruh pelajaran informatika dan melarang siswa berdiskusi kelompok.',
        'Mengabaikan tawaran zat adiktif karena persentasenya baru 14%.',
        'Menghukum seluruh 300 responden tanpa edukasi pencegahan.',
      ],
      correctIndex: 0,
      explanation:
        'Pengambilan keputusan HOTS memprioritaskan masalah tertinggi berbasis data (38% cyberbullying) sekaligus tetap menjalankan pencegahan terhadap hoaks (29%) dan risiko zat adiktif/narkoba (14%).',
    },
    // Level 9 Bonus (Sky Circuit Arena)
    {
      questCode: 'SQ-BONUS-09',
      islandSlug: 'bonus-sky-arena',
      gradeLevel: 9,
      competency: 'Fisika Gerak & Strategi Lintasan',
      indicator: 'Menghitung waktu tempuh lintasan tanjakan & menghindari rintangan',
      difficulty: 'Sedang',
      questionFormat: 'text',
      promptText:
        'Dalam lomba balap bonus sepanjang 450 meter, kendaraan melaju rata-rata 30 meter/detik. Namun setiap menabrak tong kayu atau tumpukan pasir kecepatannya melambat 4 detik. Jika pembalap melewati seluruh rintangan tanpa menabrak sama sekali, berapa detik waktu tempuhnya menuju finis?',
      options: [
        '15 detik, karena 450 meter dibagi kecepatan 30 m/detik menghasilkan 15 detik tanpa penalti.',
        '23 detik, karena tanjakan pasti menambah penalti 8 detik.',
        '11 detik, karena bonus koin mengurangi jarak tempuh.',
        '30 detik, karena ada 5 peserta yang start bersamaan.',
      ],
      correctIndex: 0,
      explanation:
        'Waktu tempuh = Jarak / Kecepatan = 450 / 30 = 15 detik. Menghindari tong kayu dan tumpukan pasir menjaga laju tetap optimal!',
    },
    {
      questCode: 'SQ-BONUS-09',
      islandSlug: 'bonus-sky-arena',
      gradeLevel: 9,
      competency: 'Keselamatan Jalan Raya & Sportivitas',
      indicator: 'Menerapkan etika sportivitas dan kewaspadaan saat berkendara',
      difficulty: 'Mudah',
      questionFormat: 'text',
      promptText:
        'Saat menuruni turunan tajam sambil menyalip peserta lain di arena balap maupun jalan raya, sikap paling bijak dan sportif adalah...',
      options: [
        'Menjaga kendali lajur kiri-kanan dengan tenang, mewaspadai hambatan di depan, dan tetap menghormati peserta lain.',
        'Menyenggol peserta lain agar keluar dari jalur balapan.',
        'Menutup mata saat menuruni turunan supaya terasa lebih cepat.',
        'Berhenti di tengah jalur agar pembalap di belakang menabrak.',
      ],
      correctIndex: 0,
      explanation:
        'Mengendalikan lajur dengan cermat di tanjakan/turunan dan menjunjung sportivitas adalah kunci menang dengan terhormat.',
    },
    // Level 10 Bonus (Starlight Festival Island)
    {
      questCode: 'SQ-BONUS-10',
      islandSlug: 'bonus-galaxy-festival',
      gradeLevel: 9,
      competency: 'Literasi Proyek & Kolaborasi Kreatif',
      indicator: 'Merancang festival sekolah yang inklusif, ramah lingkungan, dan bebas hoaks',
      difficulty: 'HOTS',
      questionFormat: 'text',
      promptText:
        'Sebagai panitia Level 10 Starlight Festival di sekolah, timmu ingin mengadakan pameran karya siswa sekaligus lomba kendaraan mini ramah lingkungan. Agar acara sukses dan bebas sampah plastik, langkah terbaik tim adalah...',
      options: [
        'Menyediakan stasiun pilah sampah 3 warna, memverifikasi jadwal acara lewat kanal resmi sekolah, dan membagi tugas piket secara adil.',
        'Membagikan brosur berisi kabar heboh palsu agar pengunjung penasaran datang.',
        'Membuang semua sisa dekorasi kayu ke taman pohon pinus setelah acara usai.',
        'Hanya mengundang satu kelompok saja dan melarang siswa lain berpartisipasi.',
      ],
      correctIndex: 0,
      explanation:
        'Perayaan terbaik memadukan kreativitas, kepedulian lingkungan (pilah sampah), informasi jujur anti-hoaks, dan kolaborasi seluruh siswa.',
    },
    {
      questCode: 'SQ-BONUS-10',
      islandSlug: 'bonus-galaxy-festival',
      gradeLevel: 9,
      competency: 'Numerasi Bonus Festival',
      indicator: 'Menghitung total poin bonus gabungan koin dan misi',
      difficulty: 'Sedang',
      questionFormat: 'text',
      promptText:
        'Seorang penjelajah di Starlight Festival mengumpulkan 18 koin emas bernilai 5 poin per koin, lalu mendapat bonus juara 1 lomba balap sebesar 40 poin dan tambahan 25% dari total poin koinnya. Berapakah total poin bonusnya?',
      options: [
        '152,5 poin (90 poin koin + 40 poin juara + 22,5 poin bonus 25%).',
        '130 poin (hanya poin koin dan juara).',
        '112,5 poin (poin juara tidak dihitung).',
        '190 poin.',
      ],
      correctIndex: 0,
      explanation:
        'Poin koin = 18 × 5 = 90. Bonus 25% dari 90 = 22,5. Ditambah 40 poin juara = 90 + 40 + 22,5 = 152,5 poin.',
    },

    // Kampung Inggris Island (Grade 7, 8, 9 - Indonesian guidance + English learning & objects)
    {
      questCode: 'SQ-ENG-01',
      islandSlug: 'english-island',
      gradeLevel: 7,
      competency: 'Kosakata Benda & Artikel (a / an) - Kelas 7',
      indicator: 'Menggunakan kata sandang a/an dan nama benda sekolah dalam Bahasa Inggris',
      difficulty: 'Mudah',
      questionFormat: 'passage',
      stimulusData: {
        passageTitle: 'Pengantar Bahasa Indonesia · Materi Dasar Kelas 7',
        passageBody:
          'Di Pulau Kampung Inggris, semua papan petunjuk benda ditulis dalam Bahasa Inggris, seperti Book (Buku), Bag (Tas), Lamp (Lampu), dan Umbrella (Payung). Ingat aturan dasar: gunakan "an" sebelum bunyi vokal (a, i, u, e, o) dan "a" sebelum bunyi konsonan.',
      },
      promptText:
        'Kamu melihat sebuah tas sekolah (bag), sebuah buku (book), dan sebuah payung (umbrella) di meja Miss Clara. Kalimat Bahasa Inggris manakah yang paling tepat?',
      options: [
        'On the desk, there is a bag, a book, and an umbrella.',
        'On the desk, there is an bag, an book, and a umbrella.',
        'On the desk, there are a bag, a book, and an umbrella.',
        'On the desk, there is a bags, a books, and an umbrellas.',
      ],
      correctIndex: 0,
      explanation:
        'Kata "bag" dan "book" diawali bunyi konsonan sehingga memakai "a", sedangkan "umbrella" diawali bunyi vokal sehingga memakai "an".',
    },
    {
      questCode: 'SQ-ENG-01',
      islandSlug: 'english-island',
      gradeLevel: 7,
      competency: 'Sapaan Sopan & To Be (am / is / are) - Kelas 7',
      indicator: 'Merespons sapaan pagi dan menanyakan lokasi benda dalam Bahasa Inggris',
      difficulty: 'Mudah',
      questionFormat: 'passage',
      stimulusData: {
        passageTitle: 'Pengantar Bahasa Indonesia · Dialog Sapaan Kelas 7',
        passageBody:
          'Setiap bertemu tutor di Kampung Inggris, biasakan menyapa dengan sopan. "Good morning!" digunakan pada pagi hari, "I am fine/great, thank you" untuk menjawab kabar, dan "is" dipakai untuk satu benda tunggal seperti "my English book".',
      },
      promptText:
        'Miss Clara menyapamu di plaza: "Good morning! How are you today? Where is your English book?" Respons Bahasa Inggris yang benar adalah...',
      options: [
        'Good morning, Miss! I am great, thank you. My English book is inside my bag.',
        'Good night, Miss! I are great. My English book are inside my bag.',
        'Good morning, Miss! You is great. My English book am inside my bag.',
        'Goodbye, Miss! I am fine yesterday. My English book were on my bag.',
      ],
      correctIndex: 0,
      explanation:
        'Subjek "I" berpasangan dengan "am", dan benda tunggal "My English book" berpasangan dengan "is".',
    },
    {
      questCode: 'SQ-ENG-01',
      islandSlug: 'english-island',
      gradeLevel: 8,
      competency: 'Kalimat Lampau (Simple Past Tense) - Kelas 8',
      indicator: 'Menyusun kalimat peristiwa lampau dengan kata kerja bentuk kedua (Verb 2)',
      difficulty: 'Sedang',
      questionFormat: 'passage',
      stimulusData: {
        passageTitle: 'Pengantar Bahasa Indonesia · Materi Dasar Kelas 8',
        passageBody:
          'Untuk menceritakan kegiatan yang sudah terjadi kemarin (yesterday) atau minggu lalu (last week), Bahasa Inggris memakai Simple Past Tense dengan kata kerja bentuk ke-2 (Verb 2), misalnya borrow → borrowed, take → took, bring → brought.',
      },
      promptText:
        'Kemarin di English Library, Rina meminjam sebuah kamus (dictionary) dan mengambil foto dengan kamera (camera). Manakah kalimat Bahasa Inggris yang benar?',
      options: [
        'Yesterday, Rina borrowed a dictionary and took a photo with her camera.',
        'Yesterday, Rina borrow a dictionary and take a photo with her camera.',
        'Yesterday, Rina is borrowing a dictionary and takes a photo with her camera.',
        'Yesterday, Rina borrowed a dictionary and taked a photo with her camera.',
      ],
      correctIndex: 0,
      explanation:
        'Karena ada keterangan waktu lampau "Yesterday", kata kerja harus berbentuk Verb 2: "borrowed" (beraturan) dan "took" (tak beraturan dari take).',
    },
    {
      questCode: 'SQ-ENG-01',
      islandSlug: 'english-island',
      gradeLevel: 8,
      competency: 'Perbandingan Benda (Comparative Degree) - Kelas 8',
      indicator: 'Membandingkan dua benda nyata berdasarkan sifat atau harganya',
      difficulty: 'Sedang',
      questionFormat: 'passage',
      stimulusData: {
        passageTitle: 'Pengantar Bahasa Indonesia · Perbandingan Benda Kelas 8',
        passageBody:
          'Saat membandingkan dua benda di English Market, kata sifat pendek (1 suku kata) ditambah akhiran "-er + than" (contoh: cheaper than = lebih murah dari). Kata sifat panjang (2+ suku kata) memakai "more ... than" (contoh: more expensive than = lebih mahal dari).',
      },
      promptText:
        'Di English Market, sebuah penggaris (ruler) berharga $2 sedangkan sebuah gitar (guitar) berharga $45. Kalimat perbandingan Bahasa Inggris yang tepat adalah...',
      options: [
        'The ruler is cheaper than the guitar, and the guitar is more expensive than the ruler.',
        'The ruler is more cheap than the guitar, and the guitar is expensiver than the ruler.',
        'The ruler is cheapest than the guitar, and the guitar is expensive than the ruler.',
        'The ruler are cheaper from the guitar, and the guitar are more expensive.',
      ],
      correctIndex: 0,
      explanation:
        '"Cheap" adalah kata sifat pendek → "cheaper than". "Expensive" adalah kata sifat panjang → "more expensive than".',
    },
    {
      questCode: 'SQ-ENG-01',
      islandSlug: 'english-island',
      gradeLevel: 9,
      competency: 'Kalimat Pasif (Present Passive Voice) - Kelas 9',
      indicator: 'Menjelaskan kegunaan benda dengan pola is/are + Verb 3',
      difficulty: 'Sedang',
      questionFormat: 'passage',
      stimulusData: {
        passageTitle: 'Pengantar Bahasa Indonesia · Materi Dasar Kelas 9',
        passageBody:
          'Untuk menjelaskan fungsi atau proses suatu benda (seperti solar panel = panel surya atau telescope = teleskop), kelas 9 menggunakan Present Passive Voice berpola: Subjek + is/are + Verb 3 (contoh: is used = digunakan, are observed = diamati).',
      },
      promptText:
        'Di taman sains Kampung Inggris ada teleskop (telescope) dan panel surya (solar panel). Kalimat pasif Bahasa Inggris manakah yang tepat untuk menjelaskan fungsi keduanya?',
      options: [
        'A telescope is used to observe distant stars, and sunlight is converted into electricity by a solar panel.',
        'A telescope is using to observe distant stars, and sunlight converts by a solar panel.',
        'A telescope are used to observe distant stars, and sunlight are convert into electricity.',
        'A telescope used to observed distant stars, and sunlight was converting into electricity.',
      ],
      correctIndex: 0,
      explanation:
        'Benda tunggal "A telescope" dan "sunlight" memakai "is + Verb 3" ("is used" dan "is converted").',
    },
    {
      questCode: 'SQ-ENG-01',
      islandSlug: 'english-island',
      gradeLevel: 9,
      competency: 'Memahami Instruksi & Petunjuk Lingkungan - Kelas 9',
      indicator: 'Merespons instruksi papan pengumuman berbahasa Inggris di area publik',
      difficulty: 'Sedang',
      questionFormat: 'passage',
      stimulusData: {
        passageTitle: 'Pengantar Bahasa Indonesia · Literasi Papan Petunjuk Kelas 9',
        passageBody:
          'Karena seluruh pulau Kampung Inggris menggunakan Bahasa Inggris, siswa perlu memahami papan petunjuk (public notice) seperti "Recycling Bins: Put plastic bottles in the yellow bin" dan "Keep the library quiet".',
      },
      promptText:
        'Saat melihat tanda "RECYCLING BINS · Sort plastic, paper, and organic waste" serta tanda "ENGLISH LIBRARY · Please speak softly", respons Bahasa Inggris yang paling sesuai adalah...',
      options: [
        'Sure! I will put my plastic bottle into the yellow recycling bin and read quietly in the library.',
        'Okay! I will throw all plastic bottles onto the grass and shout inside the library.',
        'No problem! I will burn the paper waste and lock the library door.',
        'Alright! I am sleeping inside the recycling bin and singing loudly.',
      ],
      correctIndex: 0,
      explanation:
        'Papan tersebut meminta kita memilah botol plastik ke tong daur ulang kuning ("yellow recycling bin") dan berbicara pelan / tenang ("read quietly") di perpustakaan.',
    },
  ];

  for (const q of desiredQuestions) {
    if (existingPrompts.has(q.promptText)) continue;
    const shuffled = shuffleOptionsDeterministic(q.options, q.correctIndex, `seed:${q.promptText}`);
    await db.insert(questions).values({
      questId: questMap.get(q.questCode) ?? null,
      islandSlug: q.islandSlug,
      gradeLevel: q.gradeLevel,
      competency: q.competency,
      indicator: q.indicator,
      difficulty: q.difficulty,
      questionFormat: q.questionFormat,
      promptText: q.promptText,
      stimulusData: q.stimulusData ?? null,
      options: shuffled.options,
      correctIndex: shuffled.correctIndex,
      explanation: q.explanation,
      isActive: true,
    });
  }

  // 5. Rewards catalog upserts
  const desiredRewards = [
    {
      code: 'pioneer_smile',
      name: 'Lencana Perintis SMILE',
      category: 'badge',
      description: 'Menyelesaikan misi orientasi Level 1 di SMILE Central.',
      costCoins: 0,
      requiredXp: 50,
    },
    {
      code: 'literacy_explorer',
      name: 'Penjelajah Literasi',
      category: 'badge',
      description: 'Menaklukkan tantangan bacaan di Literacy Island.',
      costCoins: 0,
      requiredXp: 150,
    },
    {
      code: 'numeracy_strategist',
      name: 'Ahli Strategi Numerasi',
      category: 'badge',
      description: 'Menyelesaikan audit data & grafik di Numeracy Island.',
      costCoins: 0,
      requiredXp: 150,
    },
    {
      code: 'fact_guardian',
      name: 'Penjaga Fakta Anti-Hoaks',
      category: 'badge',
      description: 'Menaklukkan Menara Logika HOTS Island (Level 3).',
      costCoins: 0,
      requiredXp: 300,
    },
    {
      code: 'integrity_shield',
      name: 'Perisai Anti-Bullying & Narkoba',
      category: 'badge',
      description: 'Lulus misi Life Skill & Integrity Island (Level 4).',
      costCoins: 0,
      requiredXp: 450,
    },
    {
      code: 'harmony_keeper',
      name: 'Duta Harmoni Nusantara',
      category: 'badge',
      description: 'Menyelesaikan misi toleransi & pendalaman iman (Level 5).',
      costCoins: 0,
      requiredXp: 600,
    },
    {
      code: 'master_scholar',
      name: 'Cendekiawan Master',
      category: 'badge',
      description: 'Menuntaskan kolaborasi kasus lanjutan Master Island (Level 6).',
      costCoins: 0,
      requiredXp: 750,
    },
    {
      code: 'island_navigator',
      name: 'Navigator Inovasi Digital',
      category: 'badge',
      description: 'Lulus tantangan energi surya & anti-disinformasi (Level 7).',
      costCoins: 0,
      requiredXp: 900,
    },
    {
      code: 'nusantara_champion',
      name: 'Juara Anak Indonesia Hebat',
      category: 'badge',
      description: 'Mencapai Puncak Level 8 Nusantara Champion Summit.',
      costCoins: 0,
      requiredXp: 1050,
    },
    {
      code: 'tuan_guru_scholar',
      name: 'Murid Teladan Tuan Guru',
      category: 'badge',
      description: 'Menemukan Tuan Guru di hutan pulau dan menuntaskan misi khusus bersama beliau.',
      costCoins: 0,
      requiredXp: 0,
    },
    {
      code: 'bonus_racer_lv9',
      name: 'Juara Sirkuit Bonus Lv.9',
      category: 'badge',
      description: 'Menaklukkan Sky Circuit Arena Level 9 dan tantangan balap lintasan.',
      costCoins: 0,
      requiredXp: 1200,
    },
    {
      code: 'grand_legend_lv10',
      name: 'Legenda Starlight Lv.10',
      category: 'badge',
      description: 'Menyelesaikan Pulau Bonus Level 10 Starlight Festival Island.',
      costCoins: 0,
      requiredXp: 1350,
    },
    {
      code: 'english_explorer',
      name: 'Duta Kampung Inggris',
      category: 'badge',
      description: 'Menyelesaikan misi Bahasa Inggris & pengenalan benda Kelas 7–9 di Pulau Kampung Inggris.',
      costCoins: 0,
      requiredXp: 0,
    },
    {
      code: 'explorer_hat',
      name: 'Topi Penjelajah Tropis',
      category: 'accessory',
      description: 'Aksesori topi petualang untuk avatar 3D di dunia SMILE.',
      costCoins: 60,
      requiredXp: 0,
    },
    {
      code: 'headphones',
      name: 'Headphone Fokus Belajar',
      category: 'accessory',
      description: 'Aksesori headphone biru-kuning untuk avatar 3D kamu.',
      costCoins: 90,
      requiredXp: 0,
    },
  ];

  for (const r of desiredRewards) {
    await db
      .insert(rewardsCatalog)
      .values(r)
      .onConflictDoUpdate({
        target: rewardsCatalog.code,
        set: {
          name: r.name,
          description: r.description,
          costCoins: r.costCoins,
          requiredXp: r.requiredXp,
        },
      });
  }

  const coreValue = {
    xpPerLevel: 150,
    maxLevel: 10,
    maxPlayersPerRoom: 20,
    allowStudentRegistration: true,
    activeSeasonTitle: 'Musim 7 Kebiasaan & Bonus Sirkuit 2026',
  };
  await db
    .insert(gameConfig)
    .values({ key: 'core', value: coreValue })
    .onConflictDoUpdate({
      target: gameConfig.key,
      set: { value: coreValue, updatedAt: new Date() },
    });
}
