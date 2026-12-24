import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  KeyRound,
  Lock,
  LogIn,
  MessageCircle,
  QrCode,
  Send,
  ShieldCheck,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { auth, db, googleAuthProvider } from '../lib/firebase';
import {
  buildAdminProofMessage,
  buildWhatsAppLink,
  computeUniqueNominal,
  computeWaDispatchKey,
  DEFAULT_QRIS_SETTINGS,
  formatRupiah,
  getWaSuffixDetails,
  isRevokedLegacyTappiTimestamp,
  isTappiLegacyRevokedAccount,
  isValidSlqCodeFormat,
  TAPPI_REVOKED_REPORT_IDS,
  type QrisSettingsData,
} from '../lib/qris';
import type { UserProfile } from '../types/game';

interface QrisUnlockModalProps {
  user: UserProfile;
  targetIslandLabel?: string;
  prefillCode?: string;
  onClose: () => void;
  onUnlocked: (updatedUser: UserProfile) => void;
}

function VerifiedAccessCard({
  displayName,
  accountSub,
  activatedCode,
  isExamplePreview,
  onClose,
}: {
  displayName: string;
  accountSub: string;
  activatedCode: string;
  isExamplePreview?: boolean;
  onClose?: () => void;
}) {
  return (
    <div className="space-y-4">
      {isExamplePreview && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-bold text-blue-900">
          Contoh Tampilan Laporan Verifikasi Setelah Pembayaran &amp; Kode Diaktifkan:
        </div>
      )}

      {/* Top Account & Privilege Summary Card (Matching user screenshot) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm font-semibold text-slate-700 max-w-md leading-relaxed">
            Terima kasih telah mendukung pengembangan media belajar{' '}
            <strong>SMILE LEARNING QUEST</strong>. Seluruh Pulau &amp; Level 4 sampai Level 10
            terbuka selamanya.
          </p>
          <div className="inline-flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2">
            <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0" />
            <div className="text-left">
              <div className="text-xs font-extrabold text-slate-900">{displayName}</div>
              <div className="text-[11px] font-medium text-slate-600">{accountSub}</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs">
            <span className="font-extrabold text-emerald-800">Gratis Selamanya:</span>{' '}
            <span className="text-emerald-900">
              Kampung Inggris &amp; Petualangan Level 1–3 untuk semua kelas (VII, VIII, IX).
            </span>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs">
            <span className="font-extrabold text-amber-800">Akses Kode Permanen:</span>{' '}
            <span className="text-amber-950">
              Pulau Level 4–10, Bonus Sirkuit &amp; Bonus Festival terbuka selamanya.
            </span>
          </div>
        </div>
      </div>

      {/* Main Verified Receipt Card */}
      <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/40 p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <div className="space-y-1">
            <div className="inline-block rounded-md bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-emerald-800 uppercase">
              LAPORAN VERIFIKASI PENGGUNA · AKTIF PERMANEN
            </div>
            <h3 className="text-base sm:text-xl font-extrabold text-slate-900">
              Kode Anda Sudah Terverifikasi &amp; Game Bebas Dimainkan!
            </h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              Selamat! Kode akses Anda telah diterima dan diverifikasi oleh sistem{' '}
              <strong>SMILE LEARNING QUEST</strong>. Seluruh fitur pulau dan level 1–10 kini sudah
              dapat digunakan tanpa adanya pembatasan waktu maupun level.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-emerald-200 bg-white p-3">
            <div className="text-[10px] font-bold uppercase text-slate-400">STATUS VERIFIKASI</div>
            <div className="mt-1 text-xs font-extrabold text-emerald-700">
              Terverifikasi &amp; Aktif Selamanya
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-white p-3">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              FITUR GAME TERBUKA
            </div>
            <div className="mt-1 text-xs font-extrabold text-slate-900">
              Peta Pulau, Kampung Inggris &amp; Pintas Level 1–10
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-white p-3">
            <div className="text-[10px] font-bold uppercase text-slate-400">BATASAN BERMAIN</div>
            <div className="mt-1 text-xs font-extrabold text-blue-700">Tanpa Batas Waktu</div>
          </div>
        </div>

        {activatedCode && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-xs">
            <span className="font-bold text-slate-600">Kode Permanen Terdaftar:</span>
            <span className="font-mono-tabular font-extrabold text-emerald-800 tracking-wider">
              {activatedCode}
            </span>
          </div>
        )}

        {onClose && !isExamplePreview && (
          <button
            type="button"
            onClick={onClose}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
          >
            <Unlock className="h-4 w-4" />
            <span>Lanjutkan Jelajahi Level 1 – Level 10 Sekarang</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function QrisUnlockModal({
  user,
  targetIslandLabel,
  prefillCode,
  onClose,
  onUnlocked,
}: QrisUnlockModalProps) {
  const storageSuffix = String(user.id || user.uid || 'guest');
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [settings, setSettings] = useState<QrisSettingsData>(DEFAULT_QRIS_SETTINGS);
  const [senderName, setSenderName] = useState(() => {
    try {
      return localStorage.getItem(`smile_topup_name_${storageSuffix}`) || user.displayName || '';
    } catch {
      return user.displayName || '';
    }
  });
  const [waNumber, setWaNumber] = useState(() => {
    try {
      return localStorage.getItem(`smile_topup_wa_${storageSuffix}`) || '';
    } catch {
      return '';
    }
  });
  const [note, setNote] = useState('');
  const [activationCode, setActivationCode] = useState(() =>
    prefillCode && isValidSlqCodeFormat(prefillCode) ? prefillCode.trim().toUpperCase() : '',
  );
  const [activatedCode, setActivatedCode] = useState('');
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [lastSubmittedReportId, setLastSubmittedReportId] = useState('');
  const [copiedProofMsg, setCopiedProofMsg] = useState(false);
  const [fsUidReports, setFsUidReports] = useState<
    Array<{
      id: string;
      uniqueNominal: number;
      status: string;
      assignedCode: string;
      createdAtMs: number;
    }>
  >([]);
  const [fsEmailReports, setFsEmailReports] = useState<
    Array<{
      id: string;
      uniqueNominal: number;
      status: string;
      assignedCode: string;
      createdAtMs: number;
    }>
  >([]);
  const [waDispatchReport, setWaDispatchReport] = useState<{
    id: string;
    uniqueNominal: number;
    status: string;
    assignedCode: string;
    createdAtMs: number;
  } | null>(null);
  const [backendReports, setBackendReports] = useState<
    Array<{
      id: string;
      uniqueNominal: number;
      status: string;
      assignedCode: string;
      createdAtMs: number;
    }>
  >([]);
  const [showSampleReceipt, setShowSampleReceipt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastAutoFilledCodeRef = useRef<string>('');
  const activationCodeRef = useRef<string>('');
  activationCodeRef.current = activationCode;
  const waNumberRef = useRef<string>(waNumber);
  waNumberRef.current = waNumber;

  useEffect(() => {
    try {
      if (waNumber.trim()) {
        localStorage.setItem(`smile_topup_wa_${storageSuffix}`, waNumber);
      }
      if (senderName.trim()) {
        localStorage.setItem(`smile_topup_name_${storageSuffix}`, senderName);
      }
    } catch {
      // ignore localStorage restrictions
    }
  }, [senderName, storageSuffix, waNumber]);

  const myReports = useMemo(() => {
    const rank = (st: string) =>
      st === 'active' ? 4 : st === 'ready_to_send' ? 3 : st === 'rejected' ? 2 : 1;
    const byId = new Map<
      string,
      {
        id: string;
        uniqueNominal: number;
        status: string;
        assignedCode: string;
        createdAtMs: number;
      }
    >();
    const isTappiUser = isTappiLegacyRevokedAccount(
      fbUser?.uid || user.uid,
      fbUser?.email || user.email,
    );
    const combined = [
      ...backendReports,
      ...fsEmailReports,
      ...fsUidReports,
      ...(waDispatchReport ? [waDispatchReport] : []),
    ].filter((r) => {
      if (TAPPI_REVOKED_REPORT_IDS.has(r.id)) return false;
      if (isTappiUser && isRevokedLegacyTappiTimestamp(r.createdAtMs)) return false;
      return true;
    });
    for (const r of combined) {
      const prev = byId.get(r.id);
      if (!prev) {
        byId.set(r.id, r);
      } else {
        const takeNext =
          rank(r.status) > rank(prev.status) ||
          (rank(r.status) === rank(prev.status) && Boolean(r.assignedCode && !prev.assignedCode));
        const winner = takeNext ? r : prev;
        const loser = takeNext ? prev : r;
        byId.set(r.id, {
          ...winner,
          assignedCode: winner.assignedCode || loser.assignedCode || '',
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [backendReports, fbUser?.email, fbUser?.uid, fsEmailReports, fsUidReports, user.email, user.uid, waDispatchReport]);

  const readyReport = useMemo(() => {
    const newestPending = myReports.find((r) => r.status === 'pending');
    const minCreatedMs = newestPending ? newestPending.createdAtMs : 0;
    return (
      myReports.find(
        (r) =>
          r.status === 'ready_to_send' &&
          r.createdAtMs >= minCreatedMs &&
          isValidSlqCodeFormat((r.assignedCode || '').trim().toUpperCase()),
      ) || null
    );
  }, [myReports]);

  const incomingReadyCode = useMemo(() => {
    if (readyReport?.assignedCode) {
      return readyReport.assignedCode.trim().toUpperCase();
    }
    if (prefillCode && isValidSlqCodeFormat(prefillCode)) {
      return prefillCode.trim().toUpperCase();
    }
    return '';
  }, [prefillCode, readyReport]);

  useEffect(() => {
    if (!incomingReadyCode || user.premiumUnlocked) return;
    if (lastAutoFilledCodeRef.current !== incomingReadyCode) {
      lastAutoFilledCodeRef.current = incomingReadyCode;
      setActivationCode(incomingReadyCode);
      setStatusMsg(
        `Pembayaran sudah diverifikasi Admin Opa! Kode aktivasi (${incomingReadyCode}) otomatis masuk di kotak bawah — klik "Aktifkan & Koneksi Game Menyeluruh" sekarang.`,
      );
    }
  }, [incomingReadyCode, user.premiumUnlocked]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!fbUser || !fbUser.emailVerified || user.premiumUnlocked) {
      setFsUidReports([]);
      setFsEmailReports([]);
      return;
    }
    const mapSnap = (snap: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) =>
      snap.docs.map((d) => {
        const raw = d.data();
        const createdVal = raw.createdAt;
        const createdAtMs =
          createdVal instanceof Timestamp
            ? createdVal.toMillis()
            : typeof createdVal === 'number'
              ? createdVal
              : Date.now();
        return {
          id: d.id,
          uniqueNominal: Number(raw.uniqueNominal || raw.baseNominal || 30000),
          status: String(raw.status || 'pending'),
          assignedCode: String(raw.assignedCode || '').trim().toUpperCase(),
          createdAtMs,
        };
      });

    const unsubUid = onSnapshot(
      query(collection(db, 'topup_reports'), where('uid', '==', fbUser.uid)),
      (snap) => {
        const rows = mapSnap(snap);
        setFsUidReports(rows);
        if (rows.length > 0) setReportSubmitted(true);
      },
      () => {},
    );

    const normalizedEmail = (fbUser.email || '').trim().toLowerCase();
    let unsubEmail = () => {};
    if (normalizedEmail) {
      unsubEmail = onSnapshot(
        query(collection(db, 'topup_reports'), where('senderEmail', '==', normalizedEmail)),
        (snap) => {
          const rows = mapSnap(snap);
          setFsEmailReports(rows);
          if (rows.length > 0) setReportSubmitted(true);
        },
        () => {},
      );
    }

    return () => {
      unsubUid();
      unsubEmail();
    };
  }, [fbUser, user.premiumUnlocked]);

  useEffect(() => {
    // Real-time WA dispatch channel (works across devices even before Google link!)
    let activeWa = true;
    let unsubWa = () => {};
    if (!user.premiumUnlocked && waNumber.replace(/\D/g, '').length >= 8) {
      void computeWaDispatchKey(waNumber).then((waKey) => {
        if (!activeWa || !waKey) return;
        unsubWa = onSnapshot(
          doc(db, 'wa_dispatches', waKey),
          async (snap) => {
            if (!activeWa || !snap.exists()) {
              setWaDispatchReport(null);
              return;
            }
            const data = snap.data();
            const updRaw = data.updatedAt;
            const updMs = updRaw instanceof Timestamp ? updRaw.toMillis() : Number(updRaw || 0);
            if (
              isTappiLegacyRevokedAccount(auth.currentUser?.uid || user.uid, auth.currentUser?.email || user.email) &&
              isRevokedLegacyTappiTimestamp(updMs)
            ) {
              setWaDispatchReport(null);
              return;
            }
            const code = String(data.assignedCode || '').trim().toUpperCase();
            const status = String(data.status || 'ready_to_send');
            if (status !== 'ready_to_send' || !isValidSlqCodeFormat(code)) {
              setWaDispatchReport(null);
              return;
            }
            // Verify code hasn't been redeemed already if Google user is signed in
            if (auth.currentUser?.emailVerified) {
              try {
                const codeSnap = await getDoc(doc(db, 'topup_codes', code));
                if (codeSnap.exists() && codeSnap.data()?.status === 'active') {
                  setWaDispatchReport(null);
                  return;
                }
              } catch {
                // ignore optional check
              }
            }
            if (!activeWa) return;
            setWaDispatchReport({
              id: `wa_${waKey.slice(0, 10)}`,
              uniqueNominal: computeUniqueNominal(settings.nominalAmount, waNumber),
              status: 'ready_to_send',
              assignedCode: code,
              createdAtMs:
                data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now(),
            });
          },
          () => {},
        );
      });
    } else {
      setWaDispatchReport(null);
    }

    return () => {
      activeWa = false;
      unsubWa();
    };
  }, [settings.nominalAmount, user.email, user.premiumUnlocked, user.uid, waNumber]);

  useEffect(() => {
    const cleanWa = waNumber.trim();
    if (user.premiumUnlocked || cleanWa.replace(/\D/g, '').length < 8) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{
          myReports?: Array<{
            id: string;
            uniqueNominal: number;
            status: string;
            assignedCode: string;
            createdAtMs: number;
          }>;
        }>('/api/qris/public');
        if (active && Array.isArray(res.myReports) && res.myReports.length > 0) {
          setBackendReports(res.myReports);
          setReportSubmitted(true);
        }
      } catch {
        // Optional backend poll
      }
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [user.premiumUnlocked, waNumber]);

  useEffect(() => {
    let active = true;
    const buildPublicEndpoint = () => '/api/qris/public';

    const loadQris = async () => {
      // 1. Always read public merchant QRIS settings directly from Firestore (works for ALL accounts)
      try {
        const snap = await getDoc(doc(db, 'qris_settings', 'main'));
        if (active && snap.exists()) {
          const fsData = snap.data() as Partial<QrisSettingsData>;
          setSettings((prev) => ({
            ...prev,
            danaAccountName: fsData.danaAccountName || prev.danaAccountName,
            danaNumber: fsData.danaNumber || prev.danaNumber,
            nominalText: fsData.nominalText || prev.nominalText,
            nominalAmount: Number(fsData.nominalAmount || prev.nominalAmount),
            masterWaNumber: fsData.masterWaNumber || prev.masterWaNumber,
            qrisImageDataUrl: fsData.qrisImageDataUrl || prev.qrisImageDataUrl,
          }));
        }
      } catch {
        // Fallback to backend API below
      }

      if (auth.currentUser && user.premiumUnlocked) {
        try {
          const unlockSnap = await getDoc(doc(db, 'user_unlocks', auth.currentUser.uid));
          if (active && unlockSnap.exists()) {
            const code = String(unlockSnap.data()?.activatedCode || '');
            if (code) setActivatedCode(code);
          }
        } catch {
          // Ignore unlock read error
        }
      }

      // 2. Also fetch from backend API mirror if available, preserving non-empty QRIS image & checking incoming admin code
      const pollBackendPublic = async () => {
        try {
          const res = await apiFetch<{
            settings: QrisSettingsData;
            activatedCode?: string;
            myReports?: Array<{
              id: string;
              uniqueNominal: number;
              status: string;
              assignedCode: string;
              createdAtMs: number;
            }>;
          }>(buildPublicEndpoint());
          if (!active) return;
          if (res.settings) {
            setSettings((prev) => ({
              ...prev,
              danaAccountName: res.settings.danaAccountName || prev.danaAccountName,
              danaNumber: res.settings.danaNumber || prev.danaNumber,
              nominalText: res.settings.nominalText || prev.nominalText,
              nominalAmount: Number(res.settings.nominalAmount || prev.nominalAmount),
              masterWaNumber: res.settings.masterWaNumber || prev.masterWaNumber,
              qrisImageDataUrl: prev.qrisImageDataUrl || res.settings.qrisImageDataUrl || '',
            }));
          }
          if (res.activatedCode) {
            setActivatedCode((prev) => prev || res.activatedCode || '');
          }
          if (Array.isArray(res.myReports) && res.myReports.length > 0) {
            setBackendReports(res.myReports);
            setReportSubmitted(true);
          }
        } catch {
          // Backend optional when Firestore is active
        }
      };

      await pollBackendPublic();
    };
    void loadQris();

    // Poll backend mirror every 3s while awaiting Admin approval (supports Username/Password users too)
    let intervalId: number | undefined;
    if (!user.premiumUnlocked && typeof window !== 'undefined') {
      intervalId = window.setInterval(async () => {
        try {
          const res = await apiFetch<{
            myReports?: Array<{
              id: string;
              uniqueNominal: number;
              status: string;
              assignedCode: string;
              createdAtMs: number;
            }>;
          }>(buildPublicEndpoint());
          if (active && Array.isArray(res.myReports) && res.myReports.length > 0) {
            setBackendReports(res.myReports);
            setReportSubmitted(true);
          }
        } catch {
          // Ignore optional backend polling error
        }
      }, 3000);
    }

    return () => {
      active = false;
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [user.premiumUnlocked]);

  const waSuffix = useMemo(() => getWaSuffixDetails(waNumber), [waNumber]);
  const uniqueNominal = useMemo(
    () => computeUniqueNominal(settings.nominalAmount, waNumber),
    [settings.nominalAmount, waNumber],
  );
  const exampleNominal = (settings.nominalAmount || 30000) + 789;

  const activeReportId = lastSubmittedReportId || myReports[0]?.id || '';
  const activeSenderEmail = fbUser?.email || user.email || '';

  const adminProofMessageText = useMemo(
    () =>
      buildAdminProofMessage({
        reportId: activeReportId || 'dana_xxxxxxxx_xxxxxxxx',
        senderName: senderName.trim() || user.displayName || 'Nama Anda',
        senderEmail: activeSenderEmail || 'email@gmail.com',
        studentName: user.displayName || senderName.trim() || 'Nama Murid',
        waNumber: waNumber.trim() || '08xxxxxxxxxx',
        baseNominal: settings.nominalAmount || 30000,
        uniqueNominal: waSuffix.hasEnoughDigits ? uniqueNominal : exampleNominal,
        note: note.trim(),
      }),
    [
      activeReportId,
      activeSenderEmail,
      exampleNominal,
      note,
      senderName,
      settings.nominalAmount,
      uniqueNominal,
      user.displayName,
      waNumber,
      waSuffix.hasEnoughDigits,
    ],
  );

  const adminWaUrl = useMemo(() => {
    const targetWa = settings.masterWaNumber || DEFAULT_QRIS_SETTINGS.masterWaNumber;
    return buildWhatsAppLink(targetWa, adminProofMessageText);
  }, [adminProofMessageText, settings.masterWaNumber]);

  const handleCopyProofMessage = async () => {
    try {
      await navigator.clipboard.writeText(adminProofMessageText);
      setCopiedProofMsg(true);
      window.setTimeout(() => setCopiedProofMsg(false), 2200);
    } catch {
      setErrorMsg('Gagal menyalin pesan otomatis. Silakan blok lalu salin teks secara manual.');
    }
  };

  const handleConnectGoogleInModal = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      setFbUser(cred.user);
      setStatusMsg(
        `Akun Google (${cred.user.email || cred.user.uid}) terhubung! Sekarang laporan transfer dan aktivasi kode tersinkron otomatis ke Admin Firebase.`,
      );
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('Jendela login Google ditutup sebelum selesai. Klik lagi untuk menghubungkan.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungkan akun Google.');
      }
    } finally {
      setBusy(false);
    }
  };

  const submitTransferReport = async (silentIfSubmitted = false): Promise<boolean> => {
    if (silentIfSubmitted && reportSubmitted) return true;
    const activeFbUser = auth.currentUser;
    const fbUid = activeFbUser?.uid || '';
    const cleanName = (senderName.trim() || user.displayName || 'Pemain').slice(0, 60);
    const cleanWa = waNumber.trim().slice(0, 30);
    const cleanNote = note.trim().slice(0, 160);
    const studentSlot = `Kelas ${user.gradeLevel === 7 ? 'VII' : user.gradeLevel === 8 ? 'VIII' : 'IX'}`;

    if (cleanWa.replace(/\D/g, '').length < 6 || cleanWa.length < 6) {
      if (!silentIfSubmitted) {
        setErrorMsg(
          'Masukkan nomor WhatsApp aktif (minimal 6 digit) agar Admin bisa memverifikasi dan mengirim kode aktivasi.',
        );
      }
      return false;
    }

    const baseNom = Math.max(1000, Math.round(settings.nominalAmount || 30000));
    const uniqNom = Math.max(1000, Math.round(computeUniqueNominal(baseNom, cleanWa)));
    const nowMs = Date.now();

    // Prevent accidental/spam multiple pending submissions within cooldown window
    const recentSamePending = myReports.find(
      (r) =>
        r.status === 'pending' &&
        r.uniqueNominal === uniqNom &&
        nowMs - r.createdAtMs < 300_000,
    );
    if (recentSamePending) {
      setLastSubmittedReportId(recentSamePending.id);
      if (!silentIfSubmitted) {
        setStatusMsg(
          `Permintaan verifikasi untuk nominal ${formatRupiah(uniqNom)} sudah ada di antrean Admin Opa. Silakan tunggu Admin mengecek mutasi DANA dan klik Verifikasi — kode akan masuk otomatis.`,
        );
      }
      setReportSubmitted(true);
      return true;
    }

    try {
      const lastSentRaw = Number(localStorage.getItem(`smile_topup_cooldown_${storageSuffix}`) || '0');
      if (lastSentRaw > 0 && nowMs - lastSentRaw < 60_000) {
        const waitSec = Math.max(1, Math.ceil((60_000 - (nowMs - lastSentRaw)) / 1000));
        if (!silentIfSubmitted) {
          setErrorMsg(
            `Laporan baru saja dikirim. Tunggu ${waitSec} detik sebelum mengirim ulang agar tidak memenuhi antrean Admin.`,
          );
        }
        return false;
      }
    } catch {
      // ignore storage errors
    }

    const clientReportId = `dana_${Math.random().toString(36).slice(2, 10)}_${nowMs}`;

    let savedToFirestore = false;
    let fsErrorMessage = '';
    if (activeFbUser && activeFbUser.emailVerified) {
      try {
        await setDoc(doc(db, 'topup_reports', clientReportId), {
          uid: activeFbUser.uid,
          senderName: cleanName,
          senderEmail: (activeFbUser.email || user.email || '').trim().toLowerCase().slice(0, 128),
          studentSlot: studentSlot.slice(0, 40),
          waNumber: cleanWa,
          ...(cleanNote ? { note: cleanNote } : {}),
          baseNominal: baseNom,
          uniqueNominal: uniqNom,
          status: 'pending',
          assignedCode: '',
          waSent: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        savedToFirestore = true;
      } catch (fsErr) {
        console.warn('Gagal mengirim laporan langsung ke Firestore:', fsErr);
        fsErrorMessage = fsErr instanceof Error ? fsErr.message : 'Gagal menulis laporan ke Firebase.';
      }
    }

    let savedToBackend = false;
    let backendMessage = '';
    try {
      const res = await apiFetch<{
        message: string;
        report?: {
          id: string;
          baseNominal: number;
          uniqueNominal: number;
          studentSlot: string;
        };
      }>('/api/qris/report', {
        method: 'POST',
        body: JSON.stringify({
          reportId: clientReportId,
          senderName: cleanName,
          waNumber: cleanWa,
          note: cleanNote,
          studentSlot,
          firebaseUid: fbUid,
          senderEmail: activeFbUser?.email || user.email,
        }),
      });
      savedToBackend = true;
      backendMessage = res.message || '';
    } catch {
      // Backend optional if Firestore succeeded
    }

    if (savedToFirestore || savedToBackend) {
      try {
        localStorage.setItem(`smile_topup_cooldown_${storageSuffix}`, String(Date.now()));
      } catch {
        // ignore storage errors
      }
      setLastSubmittedReportId(clientReportId);
      setReportSubmitted(true);
      setStatusMsg(
        `${backendMessage || 'Permintaan verifikasi SUDAH MASUK ke Admin Opa secara Real-Time!'} Setelah Admin Opa mengklik Verifikasi, kode akses otomatis masuk ke akun Anda untuk langsung dihubungkan.`,
      );
      return true;
    }

    if (!silentIfSubmitted) {
      if (!activeFbUser || !activeFbUser.emailVerified) {
        setErrorMsg(
          'Laporan belum terkirim ke antrean Admin karena akun Anda belum terhubung dengan Google Firebase. Klik tombol "Hubungkan Akun Google" di bagian konfirmasi lalu kirim ulang, atau kirim bukti langsung melalui tombol WhatsApp Admin.',
        );
      } else {
        setErrorMsg(
          `Gagal mengirim laporan ke akun Admin (${fsErrorMessage || 'periksa koneksi internet Anda'}). Silakan coba lagi atau kirim bukti melalui WhatsApp Admin.`,
        );
      }
    }
    return false;
  };

  const handleSubmitTransferReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await submitTransferReport(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim laporan transfer.');
    } finally {
      setBusy(false);
    }
  };

  const redeemCodeValue = async (rawInput: string) => {
    const cleaned = rawInput.trim().toUpperCase();
    if (!isValidSlqCodeFormat(cleaned)) {
      setErrorMsg('Format kode aktivasi harus SML-XXX-XXX-XXX.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const activeFbUser = auth.currentUser;
      let syncedFromFirestore = false;
      let fsFailureKind: 'none' | 'already_used' | 'not_found' | 'permission' | 'other' = 'none';
      let fsFailureDetail = '';

      if (activeFbUser && activeFbUser.emailVerified) {
        const safeDisplayName =
          (user.displayName || activeFbUser.displayName || 'Pemain').trim().slice(0, 60) || 'Pemain';
        try {
          await runTransaction(db, async (tx) => {
            const codeRef = doc(db, 'topup_codes', cleaned);
            const codeSnap = await tx.get(codeRef);
            if (!codeSnap.exists()) {
              throw new Error('NOT_FOUND_IN_FS');
            }
            const data = codeSnap.data();
            if (data.status === 'active') {
              throw new Error('ALREADY_USED');
            }
            tx.update(codeRef, {
              status: 'active',
              redeemedByUid: activeFbUser.uid,
              redeemedByEmail: activeFbUser.email || '',
              updatedAt: serverTimestamp(),
            });
            tx.set(doc(db, 'user_unlocks', activeFbUser.uid), {
              uid: activeFbUser.uid,
              email: (activeFbUser.email || '').slice(0, 128),
              displayName: safeDisplayName,
              premiumLevelUnlocked: true,
              activatedCode: cleaned,
              activatedAt: serverTimestamp(),
            });
          });
          syncedFromFirestore = true;
        } catch (fsErr) {
          const msg = fsErr instanceof Error ? fsErr.message : '';
          const code = (fsErr as { code?: string })?.code || '';
          if (msg === 'ALREADY_USED') {
            throw new Error('Kode aktivasi ini sudah pernah digunakan.');
          } else if (msg === 'NOT_FOUND_IN_FS') {
            fsFailureKind = 'not_found';
          } else if (code === 'permission-denied' || msg.toLowerCase().includes('permission')) {
            fsFailureKind = 'permission';
            fsFailureDetail = msg;
          } else {
            fsFailureKind = 'other';
            fsFailureDetail = msg;
          }
        }
      }

      if (syncedFromFirestore) {
        let updatedUser: UserProfile = {
          ...user,
          premiumUnlocked: true,
          unlockedAccessories: Array.from(
            new Set([...(user.unlockedAccessories || ['none', 'backpack', 'glasses']), 'premium:level_4_10']),
          ),
        };
        try {
          const res = await apiFetch<{ user: UserProfile }>('/api/qris/sync-unlock', {
            method: 'POST',
            body: JSON.stringify({ code: cleaned }),
          });
          if (res.user) {
            updatedUser = res.user;
          }
        } catch {
          // Local & Firestore unlock already active even if backend API is unavailable
        }
        setActivatedCode(cleaned);
        onUnlocked(updatedUser);
      } else {
        try {
          const res = await apiFetch<{
            message: string;
            activatedCode?: string;
            user: UserProfile;
          }>('/api/qris/redeem', {
            method: 'POST',
            body: JSON.stringify({ code: cleaned }),
          });
          setActivatedCode(res.activatedCode || cleaned);
          onUnlocked(res.user);
        } catch (apiErr) {
          if (fsFailureKind === 'not_found') {
            throw new Error(
              `Kode ${cleaned} tidak ditemukan di database Firebase. Pastikan penulisan kode SML-XXX-XXX-XXX sudah benar dan Admin telah menyetujuinya saat terhubung Google Admin.`,
            );
          }
          if (fsFailureKind === 'permission') {
            throw new Error(
              `Gagal memvalidasi kode di Firebase (${fsFailureDetail || 'izin akun diperlukan'}). Pastikan akun Google terhubung lalu coba lagi.`,
            );
          }
          if (!activeFbUser || !activeFbUser.emailVerified) {
            throw new Error(
              'Untuk mengaktifkan kode pada versi online ini, hubungkan akun Google Anda terlebih dahulu melalui tombol "Hubungkan Akun Google" di atas, lalu tekan Aktifkan.',
            );
          }
          throw apiErr;
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengaktifkan kode Level 4–10.');
    } finally {
      setBusy(false);
    }
  };

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    await redeemCodeValue(activationCode);
  };

  const isUnlocked = Boolean(user.premiumUnlocked);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-teal-400/35 bg-slate-50 shadow-2xl">
        {/* Header (Matches Screenshot 2 style when unlocked, or unlock header) */}
        <div
          className={`flex items-center justify-between px-6 py-4 text-white ${
            isUnlocked
              ? 'bg-gradient-to-r from-teal-900 via-cyan-800 to-teal-700'
              : 'bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
              {isUnlocked ? <Unlock className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <div>
              <div className="inline-block rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 uppercase">
                AKSES PENUH SMILE LEARNING QUEST · WEB
              </div>
              <h2 className="mt-1 text-base sm:text-lg font-extrabold">
                {isUnlocked
                  ? 'Akses Permanen SMILE LEARNING QUEST Sudah Aktif!'
                  : 'Top-Up QRIS: Buka Akses Penuh & Pintas Level 2–10'}
              </h2>
              {!isUnlocked && (
                <p className="text-xs text-blue-200">
                  {targetIslandLabel
                    ? `Menuju ${targetIslandLabel}: scan QRIS untuk akses pintas langsung ke semua level! (Level 1 & Kampung Inggris gratis, Level 2–3 terbuka normal setelah menuntaskan tantangan level sebelumnya).`
                    : 'Scan QRIS DANA, transfer sesuai 3 digit akhir WA, lalu masukkan kode SML dari Admin untuk membuka akses pintas seluruh Level 2–10.'}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-200 hover:bg-white/15 hover:text-white cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {isUnlocked ? (
            <VerifiedAccessCard
              displayName={user.displayName}
              accountSub={user.email || user.username || 'Akun Terdaftar'}
              activatedCode={activatedCode}
              onClose={onClose}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {/* Left: Scan QRIS Poster */}
                <div className="rounded-2xl border border-blue-200 bg-white p-4 space-y-3 flex flex-col items-center text-center shadow-sm">
                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1 text-[11px] font-extrabold text-white">
                    <QrCode className="h-3.5 w-3.5" />
                    <span>1. Scan QRIS / DANA Admin</span>
                  </div>

                  {settings.qrisImageDataUrl ? (
                    <div className="rounded-2xl border-2 border-slate-200 bg-white p-2.5 shadow-sm">
                      <img
                        src={settings.qrisImageDataUrl}
                        alt="QRIS Pembayaran SMILE LEARNING QUEST"
                        className="max-h-60 w-auto object-contain rounded-lg"
                      />
                    </div>
                  ) : (
                    <div className="flex h-48 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-slate-500">
                      <QrCode className="h-12 w-12 mb-2 text-slate-400" />
                      <div className="text-xs font-bold text-slate-700">
                        Gambar QRIS belum diunggah Admin
                      </div>
                      <div className="text-[11px] mt-1">
                        Transfer ke DANA: <strong>{settings.danaNumber}</strong>
                      </div>
                    </div>
                  )}

                  <div className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Penerima:</span>
                      <span className="font-extrabold text-slate-900">
                        {settings.danaAccountName}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">No. DANA:</span>
                      <span className="font-mono-tabular font-extrabold text-blue-700">
                        {settings.danaNumber}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Paket:</span>
                      <span className="font-bold text-slate-800 text-right">
                        {settings.nominalText}
                      </span>
                    </div>
                  </div>

                  <div className="w-full rounded-xl border border-amber-300 bg-amber-50 p-3 text-left text-[11px] leading-relaxed text-amber-950 flex items-start gap-2">
                    <Camera className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                    <div className="space-y-1.5">
                      <div>
                        <strong>Informasi Penting:</strong> Harap untuk mengirimkan tampilan tangkap
                        layar atau bukti telah melakukan top up.
                      </div>
                      <div className="border-t border-amber-200/80 pt-1.5">
                        Jika Ada Kendala Silahkan Hubungi Admin Melalui WhatsApp{' '}
                        <a
                          href="https://wa.me/6285117662883"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-extrabold text-emerald-800 underline decoration-emerald-600/60 hover:text-emerald-950 whitespace-nowrap"
                        >
                          +6285117662883
                        </a>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right: Transfer Confirmation & WA Admin */}
                <div className="space-y-4">
                  <form
                    onSubmit={handleSubmitTransferReport}
                    className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-sm"
                  >
                    <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-extrabold text-white">
                      <Send className="h-3.5 w-3.5" />
                      <span>2. Minta Verifikasi ke Admin Opa</span>
                    </div>

                    {(!fbUser || !fbUser.emailVerified) && (
                      <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-2">
                        <div className="text-[11px] font-bold text-blue-950">
                          Hubungkan akun Google agar laporan transfer masuk otomatis ke dashboard Admin dan kode dapat diaktivasi langsung:
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleConnectGoogleInModal}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-[11px] font-extrabold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          <span>Hubungkan Akun Google</span>
                        </button>
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Nama Pengirim Transfer
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={60}
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Nomor WhatsApp Aktif (3 Digit Akhir Jadi Kode Unik)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={25}
                        placeholder="Contoh: 085299166789"
                        value={waNumber}
                        onChange={(e) => setWaNumber(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono-tabular font-semibold"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Keterangan Tambahan (Opsional)
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        placeholder="Contoh: Untuk Kelas VII / TF DANA a.n. Budi"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>

                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1">
                      <div className="text-[11px] font-bold text-amber-900">
                        {waSuffix.hasEnoughDigits
                          ? 'Nominal Wajib Ditransfer via QRIS / DANA:'
                          : 'Aturan Nominal Transfer (+ 3 Angka Akhir WA):'}
                      </div>
                      <div className="text-lg font-extrabold text-emerald-700 font-mono-tabular">
                        {waSuffix.hasEnoughDigits
                          ? formatRupiah(uniqueNominal)
                          : `Contoh: ${formatRupiah(exampleNominal)}`}
                      </div>
                      <div className="text-[10px] text-amber-900 leading-relaxed">
                        {waSuffix.hasEnoughDigits ? (
                          <>
                            Rincian:{' '}
                            <strong>{formatRupiah(settings.nominalAmount || 30000)}</strong> + 3
                            angka terakhir WA Anda (<strong>{waSuffix.suffixPadded}</strong>) ={' '}
                            <strong>{formatRupiah(uniqueNominal)}</strong>.
                          </>
                        ) : (
                          <>
                            Tambahkan 3 angka terakhir nomor WA Anda ke nominal pokok. Misalkan 3
                            angka terakhir nomor WA adalah <strong>789</strong>, maka yang harus
                            dibayarkan via QRIS adalah <strong>{formatRupiah(exampleNominal)}</strong>.
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy || !waNumber.trim()}
                      className="w-full flex flex-col items-center justify-center gap-0.5 rounded-xl bg-blue-700 px-3 py-2.5 text-center text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                    >
                      <span className="inline-flex items-center justify-center gap-2 text-xs font-extrabold">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>
                          {busy
                            ? 'Mengirim Permintaan Verifikasi...'
                            : 'Minta Verifikasi Pembayaran ke Admin'}
                        </span>
                      </span>
                      {!busy && (
                        <span className="text-[10px] font-semibold text-amber-200 leading-tight">
                          (Jangan Lupa Mengirimkan bukti screenshot top up Anda)
                        </span>
                      )}
                    </button>

                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-emerald-950">
                          Format Pesan / Laporan ke WA Admin
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyProofMessage}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer shrink-0"
                        >
                          {copiedProofMsg ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              <span>Tersalin!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Salin Pesan</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="rounded-lg border border-emerald-200/80 bg-white p-2.5 text-[10px] leading-relaxed text-slate-700 whitespace-pre-wrap font-mono-tabular break-words select-all">
                        {adminProofMessageText}
                      </div>

                      <div className="text-[10px] text-emerald-900 leading-snug">
                        Format otomatis menyesuaikan data akun &amp; laporan Anda (contoh di atas
                        dapat langsung dikirim lalu lampirkan screenshot bukti transfer).
                      </div>

                      {adminWaUrl && (
                        <a
                          href={adminWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (waNumber.trim().replace(/\D/g, '').length >= 6) {
                              void submitTransferReport(true);
                            }
                          }}
                          className={`w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-extrabold transition-colors text-center ${
                            reportSubmitted
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          <MessageCircle className="h-4 w-4 shrink-0" />
                          <span>
                            Kirim Laporan &amp; Bukti SS ke WA Admin ({settings.masterWaNumber || '+6285117662883'})
                          </span>
                        </a>
                      )}
                    </div>

                    {myReports.length > 0 && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-900">
                          <Clock className="h-3.5 w-3.5 text-emerald-700" />
                          <span>Status Laporan Transfer Anda (Real-Time)</span>
                        </div>
                        {myReports.slice(0, 2).map((rep) => (
                          <div
                            key={rep.id}
                            className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-[11px] space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono-tabular font-bold text-slate-800">
                                {formatRupiah(rep.uniqueNominal)}
                              </span>
                              {rep.status === 'ready_to_send' && rep.assignedCode ? (
                                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 uppercase">
                                  Terverifikasi Admin · Kode Masuk
                                </span>
                              ) : rep.status === 'active' ? (
                                <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800 uppercase">
                                  Sudah Aktif
                                </span>
                              ) : (
                                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 uppercase">
                                  Menunggu Verifikasi Admin Opa
                                </span>
                              )}
                            </div>
                            {rep.status === 'ready_to_send' && rep.assignedCode && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                                <span className="font-mono-tabular font-extrabold text-emerald-800">
                                  {rep.assignedCode}
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setActivationCode(rep.assignedCode);
                                    void redeemCodeValue(rep.assignedCode);
                                  }}
                                  className="rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
                                >
                                  Klik Koneksi Game Penuh
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </form>
                </div>
              </div>

              {/* Step 3: Enter Activation Code (Auto-populated when Admin approves) */}
              <form
                onSubmit={handleRedeemCode}
                className={`rounded-2xl border-2 p-4 sm:p-5 space-y-3 transition-colors ${
                  incomingReadyCode
                    ? 'border-emerald-400 bg-emerald-50/70'
                    : 'border-amber-300 bg-amber-50/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                    <KeyRound className={`h-4 w-4 ${incomingReadyCode ? 'text-emerald-600' : 'text-amber-600'}`} />
                    <span>3. Kode Aktivasi Permanen dari Admin</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSampleReceipt((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>
                      {showSampleReceipt
                        ? 'Tutup Contoh Status Aktif'
                        : 'Lihat Contoh Status Jika Kode Aktif'}
                    </span>
                  </button>
                </div>

                {incomingReadyCode && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-extrabold text-emerald-800">
                    <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                      Pembayaran diverifikasi Admin Opa! Kode ({incomingReadyCode}) otomatis terkirim ke akun Anda — klik tombol di kanan untuk koneksi game secara menyeluruh.
                    </span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    placeholder="SML-XXX-XXX-XXX"
                    value={activationCode}
                    onChange={(e) => setActivationCode(e.target.value.toUpperCase())}
                    className={`flex-1 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-extrabold tracking-widest text-slate-900 font-mono-tabular uppercase bg-white ${
                      incomingReadyCode && activationCode.trim().toUpperCase() === incomingReadyCode
                        ? 'border-emerald-500 ring-2 ring-emerald-200'
                        : 'border-slate-300'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={busy || activationCode.trim().length < 12}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-xs font-extrabold disabled:opacity-60 cursor-pointer ${
                      incomingReadyCode
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                    }`}
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Aktifkan &amp; Koneksi Game Menyeluruh (Lv.1–10)</span>
                  </button>
                </div>
              </form>

              {showSampleReceipt && (
                <VerifiedAccessCard
                  displayName={user.displayName}
                  accountSub={user.email || user.username || 'Akun Anda'}
                  activatedCode="SML-A7K-9M2-P4Q (Contoh Kode Anda)"
                  isExamplePreview
                />
              )}

              {statusMsg && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                  {statusMsg}
                </div>
              )}
              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                  {errorMsg}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
