import type { UserProfile } from '../types/game';

const STORAGE_KEY = 'smile_local_accounts_v1';

interface StoredLocalAccount {
  passwordHash: string;
  securityQuestion: string;
  securityAnswerHash: string;
  profile: UserProfile;
  updatedAt: number;
}

type LocalAccountsMap = Record<string, StoredLocalAccount>;

function readStore(): LocalAccountsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as LocalAccountsMap) : {};
  } catch {
    return {};
  }
}

function writeStore(store: LocalAccountsMap) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

function randomSaltHex(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashSecret(secret: string): Promise<string> {
  const salt = randomSaltHex();
  const hash = await sha256Hex(`${salt}:${secret}`);
  return `${salt}:${hash}`;
}

async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expected] = parts;
  if (!salt || !expected) return false;
  const actual = await sha256Hex(`${salt}:${secret}`);
  return actual === expected;
}

export async function registerLocalAccount(input: {
  username: string;
  password: string;
  displayName: string;
  schoolName?: string;
  gradeLevel: 7 | 8 | 9;
  securityQuestion: string;
  securityAnswer: string;
}): Promise<UserProfile> {
  const uname = input.username.trim().toLowerCase();
  const store = readStore();
  if (store[uname]) {
    throw new Error('Username sudah terdaftar. Silakan masuk menggunakan akun yang sudah ada.');
  }

  const cleanName = (input.displayName.trim() || uname).slice(0, 40);
  const cleanSchoolName = input.schoolName?.trim().slice(0, 80) || null;
  const profile: UserProfile = {
    id: 0,
    uid: `local:${uname}`,
    email: `${uname}@smilelearningquest.local`,
    username: uname,
    displayName: cleanName,
    role: 'student',
    schoolId: null,
    schoolName: cleanSchoolName,
    classId: null,
    gradeLevel: input.gradeLevel,
    religion: 'Islam',
    currentIsland: 'smile-central',
    avatarConfig: {
      gender: 'male',
      hairStyle: 'short',
      hairColor: '#1E293B',
      shirtColor: '#2563EB',
      pantsColor: '#1E3A8A',
      shoeColor: '#FFFFFF',
      skinColor: '#F3C6A5',
      accessory: 'backpack',
      characterName: cleanName.split(' ')[0] || 'Petualang',
    },
    xp: 0,
    coins: 50,
    level: 1,
    hearts: 5,
    maxHearts: 5,
    collectedKeys: [],
    badges: [],
    unlockedAccessories: ['none', 'backpack', 'glasses'],
    premiumUnlocked: false,
  };

  store[uname] = {
    passwordHash: await hashSecret(input.password),
    securityQuestion: input.securityQuestion,
    securityAnswerHash: await hashSecret(input.securityAnswer.trim().toLowerCase()),
    profile,
    updatedAt: Date.now(),
  };
  writeStore(store);
  return profile;
}

export async function loginLocalAccount(input: {
  username: string;
  password: string;
}): Promise<UserProfile> {
  const uname = input.username.trim().toLowerCase();
  const store = readStore();
  const record = store[uname];
  if (!record) {
    throw new Error('Akun belum terdaftar. Pilih "Daftar Akun Baru" terlebih dahulu.');
  }
  const ok = await verifySecret(input.password, record.passwordHash);
  if (!ok) {
    throw new Error('Username atau kata sandi salah.');
  }
  const restoredHearts = Math.min(record.profile.maxHearts || 5, (record.profile.hearts || 0) + 1);
  const updatedProfile: UserProfile = {
    ...record.profile,
    hearts: restoredHearts,
  };
  store[uname] = { ...record, profile: updatedProfile, updatedAt: Date.now() };
  writeStore(store);
  return updatedProfile;
}

export function lookupLocalAccountRecovery(username: string): {
  method: 'security_question' | 'admin_code_only';
  hasSecurityQuestion: boolean;
  question: string | null;
  hasActiveAdminCode: boolean;
} {
  const uname = username.trim().toLowerCase();
  const store = readStore();
  const record = store[uname];
  if (!record) {
    throw new Error('Username tidak ditemukan. Periksa kembali penulisan username akun Anda.');
  }
  return {
    method: record.securityAnswerHash ? 'security_question' : 'admin_code_only',
    hasSecurityQuestion: Boolean(record.securityAnswerHash),
    question: record.securityQuestion || null,
    hasActiveAdminCode: false,
  };
}

export async function resetLocalAccountPassword(input: {
  username: string;
  securityAnswer: string;
  newPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  const uname = input.username.trim().toLowerCase();
  const store = readStore();
  const record = store[uname];
  if (!record) {
    throw new Error('Akun tidak ditemukan.');
  }
  const ok = await verifySecret(input.securityAnswer.trim().toLowerCase(), record.securityAnswerHash);
  if (!ok) {
    throw new Error('Jawaban pertanyaan keamanan belum tepat.');
  }
  store[uname] = {
    ...record,
    passwordHash: await hashSecret(input.newPassword),
    updatedAt: Date.now(),
  };
  writeStore(store);
  return {
    ok: true,
    message: 'Kata sandi berhasil diperbarui! Silakan masuk dengan kata sandi baru Anda.',
  };
}

export function updateLocalAccountProfile(profile: UserProfile) {
  if (!profile.uid?.startsWith('local:') || !profile.username) return;
  const uname = profile.username.trim().toLowerCase();
  const store = readStore();
  const existing = store[uname];
  if (!existing) return;
  store[uname] = {
    ...existing,
    profile: { ...profile, id: 0 },
    updatedAt: Date.now(),
  };
  writeStore(store);
}
