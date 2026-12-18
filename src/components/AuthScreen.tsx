import { useEffect, useState } from 'react';
import { getRedirectResult, signInWithPopup, signInWithRedirect, type User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, Timestamp } from 'firebase/firestore';
import { ArrowLeft, CheckCircle2, Copy, ExternalLink, Eye, EyeOff, HelpCircle, KeyRound, Shield, UserCheck } from 'lucide-react';
import { apiFetch, isApiUnavailableError, setAuthToken } from '../lib/api';
import {
  auth,
  db,
  ensureAnonymousFirebaseSession,
  FIREBASE_PROJECT_ID,
  googleAuthProvider,
} from '../lib/firebase';
import {
  loginLocalAccount,
  lookupLocalAccountRecovery,
  registerLocalAccount,
  resetLocalAccountPassword,
} from '../lib/localAuthFallback';
import { isRevokedLegacyTappiTimestamp, isTappiLegacyRevokedAccount } from '../lib/qris';
import type { ClassInfo, SchoolInfo, UserProfile } from '../types/game';

const OWNER_ADMIN_EMAIL = 'opa.alam03@gmail.com';
const FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;
const FIREBASE_FIRESTORE_URL = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore`;

async function buildFirebaseFallbackUser(
  fbUser: FirebaseUser,
  targetRole: 'student' | 'admin',
  gradeLevel: 7 | 8 | 9,
  overrideDisplayName?: string,
): Promise<UserProfile> {
  const email = (fbUser.email || '').trim();
  const isOwnerEmail = Boolean(fbUser.emailVerified && email.toLowerCase() === OWNER_ADMIN_EMAIL);
  let isAdmin = isOwnerEmail;

  if (!isAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
      if (adminSnap.exists() && adminSnap.data()?.role === 'admin') {
        isAdmin = true;
      }
    } catch {
      // ignore if Firestore admins doc unreadable
    }
  }

  if (targetRole === 'admin' && !isAdmin) {
    throw new Error(
      `Akun Google (${email || fbUser.uid}) belum terdaftar sebagai Administrator. Gunakan akun Google pemilik (${OWNER_ADMIN_EMAIL}).`,
    );
  }

  let premiumUnlocked = false;
  try {
    const unlockSnap = await getDoc(doc(db, 'user_unlocks', fbUser.uid));
    if (unlockSnap.exists() && unlockSnap.data()?.premiumLevelUnlocked === true) {
      const activatedRaw = unlockSnap.data()?.activatedAt;
      const activatedAtMs =
        activatedRaw instanceof Timestamp
          ? activatedRaw.toMillis()
          : typeof activatedRaw === 'number'
            ? activatedRaw
            : 0;
      const revokedLegacy =
        isTappiLegacyRevokedAccount(fbUser.uid, fbUser.email) &&
        isRevokedLegacyTappiTimestamp(activatedAtMs);
      if (!revokedLegacy) {
        premiumUnlocked = true;
      }
    }
  } catch {
    // ignore if no unlock doc
  }

  const cleanName = (overrideDisplayName?.trim() || fbUser.displayName || email.split('@')[0] || 'Petualang').slice(0, 40);
  let savedIsland = 'smile-central';
  try {
    const rawSaved = localStorage.getItem(`smile_last_island_${fbUser.uid}`);
    if (rawSaved) savedIsland = rawSaved;
  } catch {
    // ignore storage errors
  }
  return {
    id: 0,
    uid: fbUser.uid,
    email: email || `${fbUser.uid}@firebase.local`,
    username: null,
    displayName: cleanName,
    role: isAdmin ? 'admin' : 'student',
    schoolId: null,
    classId: null,
    gradeLevel,
    religion: 'Islam',
    currentIsland: savedIsland,
    avatarConfig: {
      gender: 'male',
      hairStyle: 'short',
      hairColor: '#1E293B',
      shirtColor: isAdmin ? '#0F172A' : '#2563EB',
      pantsColor: '#1E3A8A',
      shoeColor: '#FFFFFF',
      skinColor: '#F3C6A5',
      accessory: 'backpack',
      characterName: cleanName.split(' ')[0] || 'Petualang',
    },
    xp: 0,
    coins: isAdmin ? 100 : 50,
    level: 1,
    hearts: 5,
    maxHearts: 5,
    collectedKeys: [],
    badges: [],
    unlockedAccessories: [
      'none',
      'backpack',
      'glasses',
      ...(premiumUnlocked ? ['premium:level_4_10'] : []),
    ],
    premiumUnlocked,
  };
}

function formatFirebaseError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-blocked') {
    return 'Pop-up login Google diblokir browser. Mengalihkan ke halaman login Google...';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Jendela login Google ditutup sebelum selesai. Silakan klik tombol Google lagi.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Domain aplikasi belum terdaftar di Firebase Authorized Domains.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Koneksi jaringan ke Google gagal. Periksa koneksi internet Anda.';
  }
  return err instanceof Error ? err.message : 'Gagal masuk menggunakan akun Google.';
}

interface AuthScreenProps {
  onBack: () => void;
  onAuthenticated: (
    user: UserProfile,
    school: SchoolInfo | null,
    classRoom: ClassInfo | null,
    isNewAccount?: boolean,
  ) => void;
}

const LOGO_SRC = '/assets/SMILE_logo_transparent.png';

const GRADE_OPTIONS = [
  { grade: 7, label: 'Kelas VII' },
  { grade: 8, label: 'Kelas VIII' },
  { grade: 9, label: 'Kelas IX' },
] as const;

const SECURITY_QUESTIONS = [
  'Apa nama hewan peliharaan atau hewan favoritmu?',
  'Apa makanan kesukaanmu?',
  'Siapa nama sahabat terdekatmu?',
  'Apa cita-citamu di masa depan?',
] as const;

export function AuthScreen({ onBack, onAuthenticated }: AuthScreenProps) {
  const [role, setRole] = useState<'student' | 'admin'>('student');
  const [mode, setMode] = useState<'register' | 'login' | 'forgot'>('login');
  const [gradeLevel, setGradeLevel] = useState<7 | 8 | 9>(7);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [securityQuestion, setSecurityQuestion] = useState<string>(SECURITY_QUESTIONS[0]);
  const [securityAnswer, setSecurityAnswer] = useState('');

  // Forgot password state
  const [forgotUsername, setForgotUsername] = useState('');
  const [forgotStep, setForgotStep] = useState<'lookup' | 'verify'>('lookup');
  const [forgotInfo, setForgotInfo] = useState<{
    method: 'google' | 'security_question' | 'admin_code_only';
    hasSecurityQuestion: boolean;
    question: string | null;
    hasActiveAdminCode: boolean;
    message?: string;
  } | null>(null);
  const [forgotUseAdminCode, setForgotUseAdminCode] = useState(false);
  const [forgotAnswer, setForgotAnswer] = useState('');
  const [forgotAdminCode, setForgotAdminCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotRequestName, setForgotRequestName] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  const [adminStatus, setAdminStatus] = useState<{
    hasEnvPasscode: boolean;
    hasClaimedAdmin: boolean;
    allowGoogleAdmin?: boolean;
  } | null>(null);
  const [alreadyRegisteredHint, setAlreadyRegisteredHint] = useState(false);
  const [notRegisteredHint, setNotRegisteredHint] = useState(false);
  const [showFirebaseHelp, setShowFirebaseHelp] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentHostname = typeof window !== 'undefined' ? window.location.hostname : '';

  const finishLogin = async (isNewAccount = false) => {
    const me = await apiFetch<{
      user: UserProfile;
      school: SchoolInfo | null;
      classRoom: ClassInfo | null;
    }>('/api/me');
    onAuthenticated(me.user, me.school, me.classRoom, isNewAccount);
  };

  const completeGoogleAuthWithFallback = async (
    fbUser: FirebaseUser,
    targetRole: 'student' | 'admin',
    customName?: string,
  ) => {
    const cleanCustomName = customName?.trim();
    const syncPayload = {
      gradeLevel: targetRole === 'student' && mode === 'register' ? gradeLevel : undefined,
      role: targetRole,
      ...(cleanCustomName && cleanCustomName.length >= 2 ? { displayName: cleanCustomName } : {}),
    };

    const runSync = async (forceRefresh: boolean) => {
      const idToken = await fbUser.getIdToken(forceRefresh);
      setAuthToken(idToken, 'firebase');
      return apiFetch<{ user: UserProfile; isNewUser?: boolean }>('/api/auth/google-sync', {
        method: 'POST',
        body: JSON.stringify(syncPayload),
      });
    };

    try {
      const syncRes = await runSync(false);
      await finishLogin(Boolean(syncRes.isNewUser));
    } catch (syncErr) {
      const msg = syncErr instanceof Error ? syncErr.message : '';
      // Retry once with force-refreshed Firebase ID token if session was rejected
      if (msg.includes('Sesi tidak valid') || msg.includes('401') || msg.includes('Autentikasi')) {
        try {
          const retryRes = await runSync(true);
          await finishLogin(Boolean(retryRes.isNewUser));
          return;
        } catch (retryErr) {
          const retryMsg = retryErr instanceof Error ? retryErr.message : '';
          if (
            retryMsg.includes('bukan akun Administrator') ||
            retryMsg.includes('belum terdaftar sebagai Administrator') ||
            retryMsg.includes('Sesi tidak valid')
          ) {
            throw retryErr;
          }
        }
      }

      // Propagate strict permission / role rejections instead of falling back
      if (
        msg.includes('bukan akun Administrator') ||
        msg.includes('belum terdaftar sebagai Administrator')
      ) {
        throw syncErr;
      }

      // Only fall back to direct Firebase Auth + Firestore if backend API/DB is unavailable
      if (!isApiUnavailableError(syncErr)) {
        throw syncErr;
      }

      const fallbackUser = await buildFirebaseFallbackUser(
        fbUser,
        targetRole,
        gradeLevel,
        customName,
      );
      onAuthenticated(fallbackUser, null, null, mode === 'register');
    }
  };

  useEffect(() => {
    apiFetch<{ hasEnvPasscode: boolean; hasClaimedAdmin: boolean; allowGoogleAdmin?: boolean }>(
      '/api/auth/admin-status',
    )
      .then(setAdminStatus)
      .catch(() => {});

    getRedirectResult(auth)
      .then(async (result) => {
        if (!result?.user) return;
        setLoading(true);
        try {
          const pendingRole =
            sessionStorage.getItem('smile_pending_google_role') === 'admin' ? 'admin' : 'student';
          sessionStorage.removeItem('smile_pending_google_role');
          await completeGoogleAuthWithFallback(result.user, pendingRole);
        } catch (err) {
          setError(formatFirebaseError(err));
        } finally {
          setLoading(false);
        }
      })
      .catch(() => {});
  }, []);

  const handleGoogleSignIn = async (targetRole: 'student' | 'admin' = role) => {
    setError(null);
    setAlreadyRegisteredHint(false);
    setNotRegisteredHint(false);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      await completeGoogleAuthWithFallback(cred.user, targetRole, displayName);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setShowFirebaseHelp(true);
      }
      if (code === 'auth/popup-blocked') {
        const inIframe = typeof window !== 'undefined' && window.self !== window.top;
        if (inIframe) {
          setError(
            'Pop-up login Google diblokir oleh browser. Izinkan pop-up di ikon bilah alamat browser, atau gunakan Username & Kata Sandi di bawah ini.',
          );
          return;
        }
        try {
          sessionStorage.setItem('smile_pending_google_role', targetRole);
          await signInWithRedirect(auth, googleAuthProvider);
          return;
        } catch (redirErr) {
          setError(formatFirebaseError(redirErr));
        }
      } else {
        setError(formatFirebaseError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleClassroomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotSuccess(null);
    setAlreadyRegisteredHint(false);
    setNotRegisteredHint(false);

    const normalizedUsername = username.trim().toLowerCase().replace(/\s+/g, '_');
    if (normalizedUsername !== username) {
      setUsername(normalizedUsername);
    }

    if (normalizedUsername.length < 3 || !/^[a-z0-9_.@-]+$/.test(normalizedUsername)) {
      setError(
        'Username minimal 3 karakter dan hanya boleh berisi huruf kecil, angka, titik (.), atau garis bawah (_).',
      );
      return;
    }

    const minPwdLen = role === 'admin' && needsAdminClaim ? 6 : 4;
    if (password.length < minPwdLen) {
      setError(`Kata sandi minimal ${minPwdLen} karakter.`);
      return;
    }

    if (role === 'student' && mode === 'register') {
      if (displayName.trim().length < 2) {
        setError('Nama Panggilan / Tampilan minimal 2 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok. Periksa kembali kata sandi Anda.');
        return;
      }
      if (securityAnswer.trim().length < 2) {
        setError('Jawaban pertanyaan keamanan minimal 2 karakter (untuk pemulihan jika lupa sandi).');
        return;
      }
    }

    setLoading(true);
    try {
      if (role === 'admin' && adminStatus && !adminStatus.hasEnvPasscode && !adminStatus.hasClaimedAdmin) {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/admin-claim', {
          method: 'POST',
          body: JSON.stringify({
            username: normalizedUsername || 'admin',
            displayName: displayName.trim() || 'Administrator',
            password,
          }),
        });
        setAuthToken(res.token, 'classroom');
        await finishLogin(false);
        return;
      }

      const res = await apiFetch<{ token: string; user: UserProfile; isNewUser?: boolean }>(
        '/api/auth/classroom-login',
        {
          method: 'POST',
          body: JSON.stringify({
            role,
            gradeLevel,
            displayName: displayName.trim(),
            username: normalizedUsername,
            password,
            securityQuestion: mode === 'register' ? securityQuestion : undefined,
            securityAnswer: mode === 'register' ? securityAnswer.trim() : undefined,
            isRegister: role !== 'admin' && mode === 'register',
          }),
        },
      );
      setAuthToken(res.token, 'classroom');
      if (role !== 'admin') {
        void ensureAnonymousFirebaseSession();
      }
      await finishLogin(Boolean(res.isNewUser));
    } catch (err: unknown) {
      if (isApiUnavailableError(err)) {
        if (role === 'admin') {
          setError(
            'Server database belum aktif di domain ini. Untuk masuk sebagai Administrator, klik tombol "Masuk Admin dengan Akun Google (opa.alam03@gmail.com)" di atas.',
          );
        } else {
          try {
            const localUser =
              mode === 'register'
                ? await registerLocalAccount({
                    username: normalizedUsername,
                    password,
                    displayName: displayName.trim(),
                    gradeLevel,
                    securityQuestion,
                    securityAnswer: securityAnswer.trim(),
                  })
                : await loginLocalAccount({
                    username: normalizedUsername,
                    password,
                  });
            setAuthToken(null, null);
            void ensureAnonymousFirebaseSession();
            onAuthenticated(localUser, null, null, mode === 'register');
            return;
          } catch (localErr: unknown) {
            const localMsg =
              localErr instanceof Error ? localErr.message : 'Gagal masuk ke SMILE LEARNING QUEST.';
            setError(localMsg);
            if (mode === 'register' && localMsg.toLowerCase().includes('sudah terdaftar')) {
              setAlreadyRegisteredHint(true);
            }
            if (mode === 'login' && localMsg.toLowerCase().includes('belum terdaftar')) {
              setNotRegisteredHint(true);
            }
          }
        }
      } else {
        const msg = err instanceof Error ? err.message : 'Gagal masuk ke SMILE LEARNING QUEST.';
        setError(msg);
        if (role === 'student' && mode === 'register' && msg.toLowerCase().includes('sudah terdaftar')) {
          setAlreadyRegisteredHint(true);
        }
        if (role === 'student' && mode === 'login' && msg.toLowerCase().includes('belum terdaftar')) {
          setNotRegisteredHint(true);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotSuccess(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        method: 'google' | 'security_question' | 'admin_code_only';
        hasSecurityQuestion: boolean;
        question: string | null;
        hasActiveAdminCode: boolean;
        message?: string;
      }>('/api/auth/forgot-password/lookup', {
        method: 'POST',
        body: JSON.stringify({ username: forgotUsername.trim() }),
      });
      setForgotInfo(res);
      setForgotUseAdminCode(!res.hasSecurityQuestion || res.hasActiveAdminCode);
      setForgotStep('verify');
    } catch (err: unknown) {
      if (isApiUnavailableError(err)) {
        try {
          const localRes = lookupLocalAccountRecovery(forgotUsername.trim());
          setForgotInfo(localRes);
          setForgotUseAdminCode(false);
          setForgotStep('verify');
        } catch (localErr: unknown) {
          setError(localErr instanceof Error ? localErr.message : 'Gagal mencari akun.');
        }
      } else {
        setError(err instanceof Error ? err.message : 'Gagal mencari akun.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotSuccess(null);
    if (forgotNewPassword.length < 4) {
      setError('Kata sandi baru minimal 4 karakter.');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/forgot-password/reset', {
        method: 'POST',
        body: JSON.stringify({
          username: forgotUsername.trim(),
          securityAnswer: forgotUseAdminCode ? undefined : forgotAnswer.trim(),
          adminResetCode: forgotUseAdminCode ? forgotAdminCode.trim().toUpperCase() : undefined,
          newPassword: forgotNewPassword,
        }),
      });
      setForgotSuccess(res.message);
      setUsername(forgotUsername.trim());
      setPassword('');
      setForgotAnswer('');
      setForgotAdminCode('');
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      setForgotStep('lookup');
      setForgotInfo(null);
      setMode('login');
    } catch (err: unknown) {
      if (isApiUnavailableError(err) && !forgotUseAdminCode) {
        try {
          const localRes = await resetLocalAccountPassword({
            username: forgotUsername.trim(),
            securityAnswer: forgotAnswer.trim(),
            newPassword: forgotNewPassword,
          });
          setForgotSuccess(localRes.message);
          setUsername(forgotUsername.trim());
          setPassword('');
          setForgotAnswer('');
          setForgotAdminCode('');
          setForgotNewPassword('');
          setForgotConfirmPassword('');
          setForgotStep('lookup');
          setForgotInfo(null);
          setMode('login');
        } catch (localErr: unknown) {
          setError(localErr instanceof Error ? localErr.message : 'Gagal memperbarui kata sandi.');
        }
      } else {
        setError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRequestAdminReset = async () => {
    setError(null);
    setForgotSuccess(null);
    if (!forgotRequestName.trim()) {
      setError('Masukkan Nama Panggilan / Tampilan yang terdaftar untuk meminta kode reset ke Administrator.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        '/api/auth/forgot-password/request-admin',
        {
          method: 'POST',
          body: JSON.stringify({
            username: forgotUsername.trim(),
            displayName: forgotRequestName.trim(),
          }),
        },
      );
      setForgotSuccess(res.message);
    } catch (err: unknown) {
      if (isApiUnavailableError(err)) {
        setError(
          'Pengajuan kode reset ke Administrator memerlukan koneksi database aktif. Gunakan jawaban pertanyaan keamanan yang dibuat saat mendaftar.',
        );
      } else {
        setError(err instanceof Error ? err.message : 'Gagal mengirim permintaan ke Administrator.');
      }
    } finally {
      setLoading(false);
    }
  };

  const needsAdminClaim =
    role === 'admin' && adminStatus && !adminStatus.hasEnvPasscode && !adminStatus.hasClaimedAdmin;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4">
      <div className="mx-auto w-full max-w-xl">
        <button
          type="button"
          onClick={onBack}
          className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-blue-700 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Halaman Pembuka</span>
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-4 pb-6 border-b border-slate-100">
            <img
              src={LOGO_SRC}
              alt="Logo SMILE Smart Media Interaktif Layar Edukasi"
              referrerPolicy="no-referrer"
              className="h-14 w-auto object-contain shrink-0"
            />
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">Masuk ke SMILE LEARNING QUEST</h1>
              <p className="text-xs text-slate-500">
                Gunakan akun yang sama untuk menyimpan Level 1–10 dan melanjutkan petualangan kapan saja
              </p>
            </div>
          </div>

          {/* Role Switcher: Hanya Pemain & Administrator (Menu Guru dihapus) */}
          <div className="mt-6 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            {(
              [
                { id: 'student', label: 'Akun Pemain', icon: UserCheck },
                { id: 'admin', label: 'Administrator', icon: Shield },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = role === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setRole(item.id);
                    if (item.id === 'admin') setMode('login');
                    setError(null);
                    setAlreadyRegisteredHint(false);
                    setNotRegisteredHint(false);
                    setForgotSuccess(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 px-3 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-700 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Google Sign-In option (tersedia untuk Akun Pemain maupun Administrator) */}
          {mode !== 'forgot' && (
            <div className="mt-5">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleGoogleSignIn(role)}
                className={`flex w-full items-center justify-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer ${
                  role === 'admin'
                    ? 'border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>
                  {role === 'admin'
                    ? 'Masuk Admin dengan Akun Google (opa.alam03@gmail.com)'
                    : 'Masuk / Daftar Cepat dengan Google'}
                </span>
              </button>

              <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-slate-200" />
                <span>
                  {role === 'admin'
                    ? 'atau gunakan Username & Kata Sandi Admin'
                    : 'atau gunakan Username & Kata Sandi'}
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>
            </div>
          )}

          {role !== 'admin' && (
            <div className="flex items-center gap-2 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setAlreadyRegisteredHint(false);
                  setNotRegisteredHint(false);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                  mode === 'login' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setAlreadyRegisteredHint(false);
                  setNotRegisteredHint(false);
                  setForgotSuccess(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                  mode === 'register' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                Daftar Akun Baru
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setForgotStep('lookup');
                  setForgotInfo(null);
                  setError(null);
                  setAlreadyRegisteredHint(false);
                  setNotRegisteredHint(false);
                  setForgotSuccess(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                  mode === 'forgot' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                Lupa Sandi
              </button>
            </div>
          )}

          {forgotSuccess && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{forgotSuccess}</span>
            </div>
          )}

          {/* Forgot Password Flow */}
          {role !== 'admin' && mode === 'forgot' ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900">
                <div className="font-bold flex items-center gap-1.5">
                  <HelpCircle className="h-4 w-4" />
                  <span>Pemulihan Kata Sandi Akun</span>
                </div>
                <p className="mt-1 leading-relaxed text-blue-800">
                  Jawab pertanyaan keamanan yang dibuat saat mendaftar untuk langsung mengganti kata
                  sandi, atau ajukan kode reset satu kali pakai ke Administrator.
                </p>
              </div>

              {forgotStep === 'lookup' ? (
                <form onSubmit={handleForgotLookup} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Username Akun yang Lupa Sandi
                    </label>
                    <input
                      type="text"
                      value={forgotUsername}
                      onChange={(e) => setForgotUsername(e.target.value)}
                      placeholder="Masukkan username akun Anda"
                      required
                      minLength={3}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-blue-700 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? 'Memeriksa Akun...' : 'Lanjutkan Pemulihan Sandi'}
                  </button>
                </form>
              ) : forgotInfo?.method === 'google' ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 leading-relaxed">
                    {forgotInfo.message}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setForgotStep('lookup');
                    }}
                    className="w-full rounded-xl bg-blue-700 py-3 text-sm font-bold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    Kembali ke Halaman Masuk
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotResetSubmit} className="space-y-4">
                  <div className="flex items-center justify-between rounded-lg bg-slate-100 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-700">
                      Akun: <strong className="text-slate-900">{forgotUsername}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotStep('lookup');
                        setForgotInfo(null);
                        setError(null);
                      }}
                      className="font-bold text-blue-700 hover:underline cursor-pointer"
                    >
                      Ganti Username
                    </button>
                  </div>

                  {forgotInfo?.hasSecurityQuestion && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotUseAdminCode(false);
                          setError(null);
                        }}
                        className={`rounded-md py-1.5 font-semibold cursor-pointer ${
                          !forgotUseAdminCode ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        Jawab Pertanyaan Keamanan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotUseAdminCode(true);
                          setError(null);
                        }}
                        className={`rounded-md py-1.5 font-semibold cursor-pointer ${
                          forgotUseAdminCode ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        Pakai Kode Reset Admin
                      </button>
                    </div>
                  )}

                  {!forgotUseAdminCode && forgotInfo?.question ? (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <div className="text-xs font-bold text-slate-700">
                        Pertanyaan Keamanan Anda:
                      </div>
                      <div className="text-sm font-semibold text-blue-800">
                        {forgotInfo.question}
                      </div>
                      <input
                        type="text"
                        value={forgotAnswer}
                        onChange={(e) => setForgotAnswer(e.target.value)}
                        placeholder="Ketik jawaban yang Anda buat saat mendaftar"
                        required
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                      <div className="text-xs font-bold text-amber-900">
                        Reset Sandi dengan Kode Administrator
                      </div>
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        Belum punya kode reset? Ajukan ke Administrator di bawah ini, lalu masukkan
                        kode 8 karakter yang diberikan Administrator.
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={forgotRequestName}
                          onChange={(e) => setForgotRequestName(e.target.value)}
                          placeholder="Nama Panggilan terdaftar"
                          className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={loading}
                          onClick={handleRequestAdminReset}
                          className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          Ajukan ke Admin
                        </button>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Kode Reset dari Administrator
                        </label>
                        <input
                          type="text"
                          value={forgotAdminCode}
                          onChange={(e) => setForgotAdminCode(e.target.value.toUpperCase())}
                          placeholder="Contoh: A1B2C3D4"
                          required
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono-tabular uppercase focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Kata Sandi Baru
                      </label>
                      <input
                        type="password"
                        value={forgotNewPassword}
                        onChange={(e) => setForgotNewPassword(e.target.value)}
                        placeholder="Min. 4 karakter"
                        required
                        minLength={4}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Ulangi Kata Sandi Baru
                      </label>
                      <input
                        type="password"
                        value={forgotConfirmPassword}
                        onChange={(e) => setForgotConfirmPassword(e.target.value)}
                        placeholder="Ketik ulang kata sandi"
                        required
                        minLength={4}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-blue-700 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            /* Login / Register / Admin Form */
            <form onSubmit={handleClassroomSubmit} className="mt-4 space-y-4">
              {role === 'admin' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Shield className="h-4 w-4 text-blue-700" />
                      <span>Menu Khusus Administrator</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFirebaseHelp((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>{showFirebaseHelp ? 'Tutup Link Firebase' : 'Buka Link Firebase Console'}</span>
                    </button>
                  </div>
                  <p className="leading-relaxed text-slate-600">
                    Kelola pengaturan Top Up QRIS dalam game, persetujuan laporan transfer, reset
                    sandi akun, dan konfigurasi pulau.
                  </p>
                  {showFirebaseHelp && (
                    <div className="rounded-lg border border-blue-200 bg-white p-3 space-y-2 text-[11px]">
                      <div className="font-bold text-slate-900">
                        Pengaturan Domain Resmi &amp; Database Firebase ({FIREBASE_PROJECT_ID})
                      </div>
                      <p className="text-slate-600">
                        Jika tombol login Google di domain deploy belum aktif, salin domain ini lalu
                        tambahkan di <strong>Firebase Console &rarr; Authentication &rarr; Settings &rarr; Authorized domains</strong>:
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded bg-slate-100 px-2 py-1 font-mono-tabular text-slate-800">
                          {currentHostname || '-'}
                        </code>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(currentHostname);
                              setCopiedDomain(true);
                              setTimeout(() => setCopiedDomain(false), 1800);
                            } catch {
                              // ignore
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-900 cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                          <span>{copiedDomain ? 'Tersalin!' : 'Salin Domain'}</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <a
                          href={FIREBASE_AUTH_SETTINGS_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 font-bold text-white hover:bg-blue-800"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Buka Firebase Authorized Domains</span>
                        </a>
                        <a
                          href={FIREBASE_FIRESTORE_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Buka Database Firestore</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {needsAdminClaim && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <div className="font-bold flex items-center gap-1.5">
                    <KeyRound className="h-4 w-4" />
                    <span>Pengaturan Administrator Pertama</span>
                  </div>
                  <p className="mt-1 leading-relaxed">
                    Belum ada kata sandi administrator yang diklaim. Buat username dan kata sandi
                    administrator pertama di bawah ini.
                  </p>
                </div>
              )}

              {role !== 'admin' && mode === 'register' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nama Panggilan / Tampilan
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Contoh: Arya"
                      required
                      maxLength={40}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Pilih Kelas SMP
                    </label>
                    <select
                      value={gradeLevel}
                      onChange={(e) => setGradeLevel(Number(e.target.value) as 7 | 8 | 9)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold focus:border-blue-600 focus:outline-none"
                    >
                      {GRADE_OPTIONS.map((opt) => (
                        <option key={opt.grade} value={opt.grade}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {needsAdminClaim && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Administrator
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Contoh: Administrator Utama"
                    required
                    maxLength={40}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={role === 'admin' ? 'admin' : 'Contoh: arya_7'}
                    required
                    minLength={3}
                    autoCapitalize="none"
                    autoCorrect="off"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                  {mode === 'register' && role !== 'admin' && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Huruf kecil, angka, titik, atau _, min. 3 karakter.
                    </p>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Kata Sandi
                    </label>
                    {role !== 'admin' && mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setForgotUsername(username);
                          setMode('forgot');
                          setForgotStep('lookup');
                          setError(null);
                          setNotRegisteredHint(false);
                        }}
                        className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                      >
                        Lupa Kata Sandi?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === 'register' ? 'Buat kata sandi (min. 4 karakter)' : 'Kata sandi akun Anda'
                      }
                      required
                      minLength={role === 'admin' && needsAdminClaim ? 6 : 4}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-9 text-sm focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {role !== 'admin' && mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Konfirmasi Kata Sandi
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi kata sandi yang Anda buat"
                        required
                        minLength={4}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-9 text-sm focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={showConfirmPassword ? 'Sembunyikan konfirmasi sandi' : 'Lihat konfirmasi sandi'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                    <div className="text-xs font-bold text-slate-800">
                      Pertanyaan Keamanan (Untuk Pemulihan Jika Lupa Kata Sandi)
                    </div>
                    <select
                      value={securityQuestion}
                      onChange={(e) => setSecurityQuestion(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium focus:border-blue-600 focus:outline-none"
                    >
                      {SECURITY_QUESTIONS.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={securityAnswer}
                      onChange={(e) => setSecurityAnswer(e.target.value)}
                      placeholder="Ketik jawaban keamanan Anda (mudah diingat)"
                      required
                      minLength={2}
                      maxLength={100}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </>
              )}

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 space-y-2">
                  <div>{error}</div>
                  {alreadyRegisteredHint && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                        setAlreadyRegisteredHint(false);
                      }}
                      className="inline-flex items-center rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
                    >
                      Beralih ke Tab Masuk Akun &rarr;
                    </button>
                  )}
                  {notRegisteredHint && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError(null);
                        setNotRegisteredHint(false);
                      }}
                      className="inline-flex items-center rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
                    >
                      Beralih ke Tab Daftar Akun Baru &rarr;
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-blue-700 py-3 text-sm font-bold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {loading
                  ? 'Memproses...'
                  : needsAdminClaim
                    ? 'Tetapkan Kata Sandi & Masuk Admin'
                    : role === 'admin'
                      ? 'Masuk Dashboard Administrator'
                      : mode === 'register'
                        ? 'Daftar & Mulai Bermain'
                        : 'Masuk ke Dunia SMILE LEARNING QUEST'}
              </button>

              {role !== 'admin' && (
                <div className="text-center text-xs text-slate-600 pt-1">
                  {mode === 'login' ? (
                    <>
                      Pemain baru?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('register');
                          setError(null);
                          setNotRegisteredHint(false);
                        }}
                        className="font-bold text-blue-700 hover:underline cursor-pointer"
                      >
                        Daftar Akun Baru di sini
                      </button>
                    </>
                  ) : (
                    <>
                      Sudah punya akun?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('login');
                          setError(null);
                          setAlreadyRegisteredHint(false);
                        }}
                        className="font-bold text-blue-700 hover:underline cursor-pointer"
                      >
                        Masuk Akun di sini
                      </button>
                    </>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
