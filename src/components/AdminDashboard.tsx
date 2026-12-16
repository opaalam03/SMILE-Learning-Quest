import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Bell,
  Coins,
  Globe,
  KeyRound,
  School,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { auth, db } from '../lib/firebase';
import type { ClassInfo, IslandInfo, SchoolInfo, UserProfile } from '../types/game';
import { playGentleAlarmChime } from '../utils/habitAlarms';
import { AdminQrisCenter } from './AdminQrisCenter';

interface AdminDashboardProps {
  user: UserProfile;
  onBackToGame: () => void;
}

interface AdminUserRow {
  id: number;
  displayName: string;
  username: string | null;
  role: string;
  schoolId: number | null;
  gradeLevel: number;
  xp: number;
  coins: number;
  level: number;
}

interface TopupRequestItem {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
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

interface PasswordResetRequestItem {
  id: string;
  userId: number;
  username: string;
  displayName: string;
  note: string;
  status: 'pending' | 'issued' | 'completed' | 'dismissed';
  createdAt: string;
}

const GRADE_LABEL: Record<number, string> = {
  7: 'Kelas VII',
  8: 'Kelas VIII',
  9: 'Kelas IX',
};

export function AdminDashboard({ user, onBackToGame }: AdminDashboardProps) {
  const [tab, setTab] = useState<'topup' | 'users' | 'config' | 'schools'>('topup');
  const [schools, setSchools] = useState<SchoolInfo[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [islands, setIslands] = useState<IslandInfo[]>([]);
  const [stats, setStats] = useState<{
    totalUsers: number;
    totalStudents: number;
    totalTeachers: number;
    totalAttempts: number;
    multiplayer: { totalOnline: number; roomCount: number };
  } | null>(null);
  const [config, setConfig] = useState<Record<string, unknown>>({});

  // Top Up logs & live Firebase verification requests state
  const [topupRequests, setTopupRequests] = useState<TopupRequestItem[]>([]);
  const [topupLogs, setTopupLogs] = useState<TopupLogItem[]>([]);
  const [fsPendingVerifications, setFsPendingVerifications] = useState<
    Array<{ id: string; senderName: string; senderEmail: string; uniqueNominal: number }>
  >([]);
  const prevPendingVerifCountRef = useRef(0);

  // Password Reset state
  const [resetRequests, setResetRequests] = useState<PasswordResetRequestItem[]>([]);
  const [issuedCodeBanner, setIssuedCodeBanner] = useState<{
    username: string;
    displayName: string;
    resetCode: string;
  } | null>(null);

  // School/Class forms
  const [newSchoolCode, setNewSchoolCode] = useState('');
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newSchoolCity, setNewSchoolCity] = useState('');
  const [newClassSchoolId, setNewClassSchoolId] = useState<number>(1);
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState(7);

  // Admin Login Credentials setup
  const [adminCredUsername, setAdminCredUsername] = useState('admin');
  const [adminCredDisplayName, setAdminCredDisplayName] = useState(user.displayName || 'Administrator');
  const [adminCredPassword, setAdminCredPassword] = useState('');
  const [adminCredConfirm, setAdminCredConfirm] = useState('');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAdmin = useCallback(async () => {
    try {
      const res = await apiFetch<{
        schools: SchoolInfo[];
        classes: ClassInfo[];
        users: AdminUserRow[];
        islands: IslandInfo[];
        config: Record<string, unknown>;
        topupRequests: TopupRequestItem[];
        topupLogs: TopupLogItem[];
        passwordResetRequests: PasswordResetRequestItem[];
        stats: typeof stats;
      }>('/api/admin/overview');
      setSchools(res.schools);
      setClasses(res.classes);
      setUsersList(res.users);
      setIslands(res.islands);
      setConfig(res.config || {});
      setTopupRequests(res.topupRequests || []);
      setTopupLogs(res.topupLogs || []);
      setResetRequests(res.passwordResetRequests || []);
      setStats(res.stats);
      if (res.schools[0]) setNewClassSchoolId(res.schools[0].id);
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : '';
      if (user.id === 0 || errMsg.includes('Database server belum terhubung') || errMsg.includes('DATABASE_URL')) {
        setMsg(
          'Mode Langsung Firebase Aktif — Pusat Top-Up QRIS, Kode Acak & Notifikasi Verifikasi Real-Time siap dipakai. (Opsional: isi DATABASE_URL PostgreSQL di Vercel Environment Variables jika ingin mengaktifkan daftar siswa, sekolah, & leaderboard global).',
        );
      } else {
        setErr(errMsg || 'Gagal memuat Dashboard Administrator.');
      }
    }
  }, [user.id]);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  useEffect(() => {
    let unsubPending = () => {};
    const attach = (hasUser: boolean) => {
      unsubPending();
      if (!hasUser) {
        setFsPendingVerifications([]);
        return;
      }
      unsubPending = onSnapshot(
        query(collection(db, 'topup_reports'), where('status', '==', 'pending')),
        (snap) => {
          const list = snap.docs.map((d) => {
            const raw = d.data();
            return {
              id: d.id,
              senderName: String(raw.senderName || 'Pemain'),
              senderEmail: String(raw.senderEmail || ''),
              uniqueNominal: Number(raw.uniqueNominal || raw.baseNominal || 30000),
            };
          });
          setFsPendingVerifications(list);
          if (list.length > prevPendingVerifCountRef.current) {
            playGentleAlarmChime();
          }
          prevPendingVerifCountRef.current = list.length;
        },
        () => {},
      );
    };
    if (auth.currentUser) {
      attach(true);
    }
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      attach(Boolean(u));
    });
    return () => {
      unsubAuth();
      unsubPending();
    };
  }, []);



  const handleIssueResetCode = async (targetId: number) => {
    setMsg(null);
    setErr(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        resetCode: string;
        username: string;
        displayName: string;
      }>(`/api/admin/password-resets/${targetId}/issue`, {
        method: 'POST',
      });
      setIssuedCodeBanner({
        username: res.username || '-',
        displayName: res.displayName,
        resetCode: res.resetCode,
      });
      setMsg(`Kode reset satu kali pakai dibuat untuk ${res.displayName}.`);
      await loadAdmin();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal membuat kode reset sandi.');
    } finally {
      setBusy(false);
    }
  };

  const handleDismissReset = async (targetId: number) => {
    setMsg(null);
    setErr(null);
    try {
      await apiFetch(`/api/admin/password-resets/${targetId}/dismiss`, { method: 'POST' });
      await loadAdmin();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal menutup permintaan reset.');
    }
  };

  const handleSaveAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (adminCredPassword.length < 6) {
      setErr('Kata sandi administrator minimal 6 karakter.');
      return;
    }
    if (adminCredPassword !== adminCredConfirm) {
      setErr('Konfirmasi kata sandi administrator tidak cocok.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; username: string; message: string }>(
        '/api/admin/set-password',
        {
          method: 'POST',
          body: JSON.stringify({
            username: adminCredUsername.trim().toLowerCase(),
            displayName: adminCredDisplayName.trim(),
            password: adminCredPassword,
          }),
        },
      );
      setMsg(res.message);
      setAdminCredPassword('');
      setAdminCredConfirm('');
      await loadAdmin();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan kata sandi administrator.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/admin/schools', {
        method: 'POST',
        body: JSON.stringify({
          code: newSchoolCode,
          name: newSchoolName,
          city: newSchoolCity,
        }),
      });
      setNewSchoolCode('');
      setNewSchoolName('');
      setNewSchoolCity('');
      setMsg('Sekolah baru berhasil ditambahkan.');
      loadAdmin();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal menambah sekolah.');
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/admin/classes', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: newClassSchoolId,
          name: newClassName,
          gradeLevel: newClassGrade,
        }),
      });
      setNewClassName('');
      setMsg('Kelas baru berhasil ditambahkan.');
      loadAdmin();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal menambah kelas.');
    }
  };

  const handleChangeRole = async (targetId: number, role: string) => {
    setMsg(null);
    try {
      await apiFetch(`/api/admin/users/${targetId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setMsg('Peran pengguna berhasil diperbarui.');
      loadAdmin();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal mengubah peran.');
    }
  };

  const handleToggleIsland = async (island: IslandInfo) => {
    try {
      await apiFetch(`/api/admin/islands/${island.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isUnlockedDefault: !island.isUnlockedDefault,
          minLevel: island.minLevel,
        }),
      });
      loadAdmin();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal memperbarui pulau.');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/admin/config', {
        method: 'PATCH',
        body: JSON.stringify({ value: config }),
      });
      setMsg('Konfigurasi game disimpan.');
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan konfigurasi.');
    }
  };

  const pendingTopupCount =
    topupRequests.filter((r) => r.status === 'pending').length + fsPendingVerifications.length;
  const pendingResetCount = resetRequests.filter((r) => r.status === 'pending').length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-amber-700 flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5" />
              <span>SMILE LEARNING QUEST · Konsol Administrator ({user.displayName})</span>
            </div>
            <h1 className="text-xl font-extrabold text-slate-900">
              Pengaturan Top Up Game, Akun Pemain &amp; Konfigurasi Pulau
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab('topup')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  tab === 'topup'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : fsPendingVerifications.length > 0
                      ? 'bg-rose-100 text-rose-800 animate-pulse'
                      : 'text-slate-600'
                }`}
              >
                <Coins className="h-3.5 w-3.5 text-amber-600" />
                <span>
                  Top Up Game{pendingTopupCount > 0 ? ` (${pendingTopupCount})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTab('users')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  tab === 'users' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>
                  Akun &amp; Reset Sandi{pendingResetCount > 0 ? ` (${pendingResetCount})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTab('config')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  tab === 'config' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Pulau &amp; Game</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('schools')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  tab === 'schools' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                <School className="h-3.5 w-3.5" />
                <span>Kelas</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onBackToGame}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span>Kembali ke Dunia 3D</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        {stats && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Total Akun Terdaftar</div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums">{stats.totalUsers}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Akun Pemain</div>
              <div className="mt-1 text-2xl font-extrabold text-blue-700 tabular-nums">
                {stats.totalStudents}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Antrean Top Up</div>
              <div className="mt-1 text-2xl font-extrabold text-amber-600 tabular-nums">
                {pendingTopupCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Online Realtime</div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
                {stats.multiplayer.totalOnline}
              </div>
            </div>
          </div>
        )}

        {fsPendingVerifications.length > 0 && tab !== 'topup' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-rose-400 bg-rose-50 px-5 py-3.5 text-xs text-rose-950 shadow-sm">
            <div className="flex items-center gap-2.5">
              <Bell className="h-5 w-5 text-rose-600 animate-pulse shrink-0" />
              <div>
                <span className="font-extrabold">
                  Pemberitahuan Admin Opa: {fsPendingVerifications.length} pelanggan butuh verifikasi!
                </span>{' '}
                <span className="text-rose-800">
                  ({fsPendingVerifications.map((p) => p.senderName).join(', ')})
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTab('topup')}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
            >
              Verifikasi Sekarang
            </button>
          </div>
        )}

        {msg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
            {msg}
          </div>
        )}
        {err && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
            {err}
          </div>
        )}

        {issuedCodeBanner && (
          <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-extrabold text-amber-900">
                Kode Reset Sandi 1 Kali Pakai (Berlaku 30 Menit)
              </div>
              <div className="mt-1 text-xs text-amber-800">
                Berikan kode berikut kepada{' '}
                <strong>
                  {issuedCodeBanner.displayName} ({issuedCodeBanner.username})
                </strong>{' '}
                untuk dimasukkan pada menu Lupa Sandi:
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="rounded-xl bg-white border border-amber-300 px-4 py-2 text-lg font-extrabold tracking-widest text-slate-900 font-mono-tabular">
                {issuedCodeBanner.resetCode}
              </span>
              <button
                type="button"
                onClick={() => setIssuedCodeBanner(null)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {tab === 'topup' && (
          <div className="space-y-6">
            <AdminQrisCenter />

            {/* Top Up Transaction Logs */}
            {topupLogs.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
                <h2 className="font-extrabold text-slate-900">Riwayat Top Up Terbaru</h2>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Penerima</th>
                        <th className="px-4 py-2.5 font-semibold">Nominal</th>
                        <th className="px-4 py-2.5 font-semibold">Sumber</th>
                        <th className="px-4 py-2.5 font-semibold">Catatan</th>
                        <th className="px-4 py-2.5 font-semibold">Admin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {topupLogs.slice(0, 20).map((log) => (
                        <tr key={log.id}>
                          <td className="px-4 py-2.5 font-bold text-slate-900">{log.displayName}</td>
                          <td className="px-4 py-2.5 font-mono-tabular font-bold text-amber-700">
                            +{log.coins} Koin{log.bonusXp > 0 ? ` (+${log.bonusXp} XP)` : ''}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {log.source === 'direct_admin' ? 'Top Up Langsung' : 'Persetujuan Paket'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{log.note}</td>
                          <td className="px-4 py-2.5 text-slate-600">{log.adminName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'users' && (
          <div className="space-y-6">
            {/* Pengaturan Username & Kata Sandi Login Administrator */}
            <form
              onSubmit={handleSaveAdminPassword}
              className="rounded-2xl border border-blue-200 bg-blue-50/70 p-6 space-y-4"
            >
              <div className="flex items-center gap-2 font-extrabold text-slate-900">
                <Shield className="h-4 w-4 text-blue-700" />
                <span>Atur Username &amp; Kata Sandi Masuk Administrator</span>
              </div>
              <p className="text-xs text-slate-600">
                Tetapkan atau ubah username dan kata sandi Administrator agar Anda selalu bisa masuk
                baik menggunakan Akun Google (opa.alam03@gmail.com) maupun Username &amp; Kata Sandi.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  minLength={3}
                  value={adminCredUsername}
                  onChange={(e) => setAdminCredUsername(e.target.value)}
                  placeholder="Username Admin (cth: admin)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={adminCredDisplayName}
                  onChange={(e) => setAdminCredDisplayName(e.target.value)}
                  placeholder="Nama Tampilan Admin"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={adminCredPassword}
                  onChange={(e) => setAdminCredPassword(e.target.value)}
                  placeholder="Kata Sandi Baru (min. 6)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={adminCredConfirm}
                  onChange={(e) => setAdminCredConfirm(e.target.value)}
                  placeholder="Ulangi Kata Sandi"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Menyimpan...' : 'Simpan Kata Sandi Administrator'}
              </button>
            </form>

            {/* Password Reset Requests from Players */}
            {resetRequests.filter((r) => r.status === 'pending').length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 space-y-3">
                <h2 className="font-extrabold text-amber-950 flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-amber-700" />
                  <span>Permintaan Reset Kata Sandi Pemain</span>
                </h2>
                <div className="space-y-2">
                  {resetRequests
                    .filter((r) => r.status === 'pending')
                    .map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3.5"
                      >
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">
                            {r.displayName}{' '}
                            <span className="font-mono-tabular text-slate-500">({r.username})</span>
                          </div>
                          <div className="text-[11px] text-slate-600">{r.note}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleIssueResetCode(r.userId)}
                            className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
                          >
                            Buat Kode Reset
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDismissReset(r.userId)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            Abaikan
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="mb-4 font-extrabold text-slate-900">
                Manajemen Akun, Koin &amp; Reset Kata Sandi
              </h2>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Nama</th>
                      <th className="px-4 py-3 font-semibold">Username</th>
                      <th className="px-4 py-3 font-semibold">Kelas</th>
                      <th className="px-4 py-3 font-semibold">Peran</th>
                      <th className="px-4 py-3 font-semibold text-right">Koin &amp; Level</th>
                      <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3 font-bold text-slate-900">{u.displayName}</td>
                        <td className="px-4 py-3 text-slate-600 font-mono-tabular">
                          {u.username || '-'}
                        </td>
                        <td className="px-4 py-3 text-slate-700 font-semibold">
                          {GRADE_LABEL[u.gradeLevel] || `Kelas ${u.gradeLevel}`}
                        </td>
                        <td className="px-4 py-3 font-semibold text-blue-700">
                          {u.role === 'admin' ? 'Administrator' : 'Pemain'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular">
                          {u.coins} Koin · Lv.{u.level}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {u.role !== 'admin' && (
                              <button
                                type="button"
                                onClick={() => handleIssueResetCode(u.id)}
                                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                              >
                                Kode Reset
                              </button>
                            )}
                            <select
                              value={u.role}
                              onChange={(e) => handleChangeRole(u.id, e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
                            >
                              <option value="student">Pemain</option>
                              <option value="admin">Admin</option>
                            </select>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'config' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center gap-2 font-extrabold text-slate-900">
                <Globe className="h-4 w-4 text-blue-700" />
                <span>Pengaturan Pulau Pembelajaran</span>
              </div>
              <div className="divide-y divide-slate-100">
                {islands.map((isl) => (
                  <div key={isl.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{isl.name}</div>
                      <div className="text-slate-500">Min. Level {isl.minLevel}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleIsland(isl)}
                      className={`rounded-lg px-3 py-1.5 font-bold cursor-pointer ${
                        isl.isUnlockedDefault
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {isl.isUnlockedDefault ? 'Terbuka Default' : 'Terkunci Level'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleSaveConfig}
              className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 h-fit"
            >
              <h2 className="font-extrabold text-slate-900">Konfigurasi Parameter Game</h2>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul Musim Aktif
                </label>
                <input
                  type="text"
                  value={String(config.activeSeasonTitle || '')}
                  onChange={(e) => setConfig({ ...config, activeSeasonTitle: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kapasitas Maks. Room
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={Number(config.maxPlayersPerRoom || 20)}
                    onChange={(e) =>
                      setConfig({ ...config, maxPlayersPerRoom: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    XP Per Level
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={1000}
                    value={Number(config.xpPerLevel || 200)}
                    onChange={(e) => setConfig({ ...config, xpPerLevel: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
              >
                Simpan Konfigurasi
              </button>
            </form>
          </div>
        )}

        {tab === 'schools' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              <h2 className="font-extrabold text-slate-900">Sekolah Terdaftar</h2>
              <div className="divide-y divide-slate-100">
                {schools.map((s) => (
                  <div key={s.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <div className="font-bold text-slate-900">{s.name}</div>
                      <div className="text-xs text-slate-500">{s.city}</div>
                    </div>
                    <span className="font-mono-tabular text-xs font-bold text-blue-700">
                      {s.code}
                    </span>
                  </div>
                ))}
              </div>
              <form onSubmit={handleCreateSchool} className="space-y-3 border-t border-slate-100 pt-4">
                <div className="text-xs font-bold text-slate-700">Tambah Sekolah Baru</div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Kode (SMILE-02)"
                    value={newSchoolCode}
                    onChange={(e) => setNewSchoolCode(e.target.value.toUpperCase())}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Nama Sekolah"
                    value={newSchoolName}
                    onChange={(e) => setNewSchoolName(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Kota"
                    value={newSchoolCity}
                    onChange={(e) => setNewSchoolCity(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
                >
                  Simpan Sekolah
                </button>
              </form>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              <h2 className="font-extrabold text-slate-900">Daftar Kelas SMP</h2>
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {classes.map((c) => {
                  const sc = schools.find((s) => s.id === c.schoolId);
                  return (
                    <div key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <div className="font-bold text-slate-900">
                          {GRADE_LABEL[c.gradeLevel] || `Kelas ${c.name}`}
                        </div>
                        <div className="text-xs text-slate-500">{sc?.name}</div>
                      </div>
                      <span className="text-xs font-semibold text-slate-600">
                        Tingkat {c.gradeLevel}
                      </span>
                    </div>
                  );
                })}
              </div>
              <form onSubmit={handleCreateClass} className="space-y-3 border-t border-slate-100 pt-4">
                <div className="text-xs font-bold text-slate-700">Tambah Kelas Baru</div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newClassSchoolId}
                    onChange={(e) => setNewClassSchoolId(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 px-2 py-2 text-xs"
                  >
                    {schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Nama (VII / VIII / IX)"
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <select
                    value={newClassGrade}
                    onChange={(e) => setNewClassGrade(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 px-2 py-2 text-xs"
                  >
                    <option value={7}>Kelas VII</option>
                    <option value={8}>Kelas VIII</option>
                    <option value={9}>Kelas IX</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Simpan Kelas
                </button>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
