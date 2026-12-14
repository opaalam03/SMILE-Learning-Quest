import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Bell,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  auth,
  db,
  FIREBASE_PROJECT_ID,
  googleAuthProvider,
  OperationType,
  testFirestoreLatency,
} from '../lib/firebase';
import {
  buildBuyerCodeMessage,
  buildWhatsAppLink,
  compressQrisImageFile,
  computeWaDispatchKey,
  DEFAULT_QRIS_SETTINGS,
  formatReportTimestamp,
  formatRupiah,
  generatePermanentCode,
  isRevokedLegacyTappiTimestamp,
  isTappiLegacyRevokedAccount,
  TAPPI_REVOKED_REPORT_IDS,
  type QrisSettingsData,
  type TopupCodeRecord,
  type TopupReportRecord,
} from '../lib/qris';

function tsToMs(val: unknown): number {
  if (!val) return Date.now();
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val !== null && 'seconds' in val) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

function triggerWaAnchor(url: string) {
  if (!url) return;
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

const CODE_STATUS_RANK: Record<TopupCodeRecord['status'], number> = {
  unused: 1,
  assigned: 2,
  active: 3,
};

const REPORT_STATUS_RANK: Record<TopupReportRecord['status'], number> = {
  pending: 1,
  rejected: 2,
  ready_to_send: 3,
  active: 4,
};

function mergeCodesLists(existing: TopupCodeRecord[], incoming: TopupCodeRecord[]): TopupCodeRecord[] {
  const byCode = new Map<string, TopupCodeRecord>();
  for (const item of existing) {
    const normCode = String(item?.code || '').trim().toUpperCase();
    if (normCode) byCode.set(normCode, { ...item, code: normCode });
  }
  for (const rawItem of incoming) {
    const normCode = String(rawItem?.code || '').trim().toUpperCase();
    if (!normCode) continue;
    const item = { ...rawItem, code: normCode };
    const prev = byCode.get(normCode);
    if (!prev) {
      byCode.set(normCode, item);
      continue;
    }
    const prevRank = CODE_STATUS_RANK[prev.status] || 0;
    const nextRank = CODE_STATUS_RANK[item.status] || 0;
    const useIncoming =
      nextRank > prevRank ||
      (nextRank === prevRank && (item.updatedAtMs || 0) >= (prev.updatedAtMs || 0));
    const winner = useIncoming ? item : prev;
    const loser = useIncoming ? prev : item;
    byCode.set(normCode, {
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

function mergeReportsLists(
  existing: TopupReportRecord[],
  incoming: TopupReportRecord[],
  activeCodesList: TopupCodeRecord[] = [],
  deletedIds?: Set<string>,
): TopupReportRecord[] {
  const activeCodeSet = new Set(
    activeCodesList.filter((c) => c.status === 'active').map((c) => c.code),
  );
  const byId = new Map<string, TopupReportRecord>();
  for (const item of existing) {
    if (item?.id && !deletedIds?.has(item.id)) byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (!item?.id || deletedIds?.has(item.id)) continue;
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

export function AdminQrisCenter() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [fbAdminReady, setFbAdminReady] = useState(false);
  const [latencyInfo, setLatencyInfo] = useState<{
    ok: boolean;
    latencyMs: number;
    error?: string;
  } | null>(null);

  const [settings, setSettings] = useState<QrisSettingsData>(DEFAULT_QRIS_SETTINGS);
  const [codes, setCodes] = useState<TopupCodeRecord[]>([]);
  const [reports, setReports] = useState<TopupReportRecord[]>([]);
  const [unlockedUsers, setUnlockedUsers] = useState<
    Array<{
      uid: string;
      email: string;
      displayName: string;
      activatedCode: string;
      activatedAtMs: number;
    }>
  >([]);

  // Generator & quick approve inputs
  const [genCount, setGenCount] = useState<number>(5);
  const [genNominal, setGenNominal] = useState<number>(30000);
  const [genLabel, setGenLabel] = useState<string>('Akses Penuh SMILE');
  const [quickBuyerName, setQuickBuyerName] = useState<string>('');
  const [quickBuyerWa, setQuickBuyerWa] = useState<string>('');
  const [quickBuyerEmail, setQuickBuyerEmail] = useState<string>('');
  const [quickNote, setQuickNote] = useState<string>('');
  const [selectedTargetReportId, setSelectedTargetReportId] = useState<string>('auto');

  // Table filter
  const [reportTab, setReportTab] = useState<'pending' | 'done'>('pending');
  const [codeListTab, setCodeListTab] = useState<'ready' | 'sent'>('ready');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const deletedReportIdsRef = useRef<Set<string>>(new Set());
  const autoCleanedLegacyRef = useRef<Set<string>>(new Set());
  const syncedActiveWaRef = useRef<Set<string>>(new Set());
  const codesRef = useRef<TopupCodeRecord[]>([]);
  codesRef.current = codes;

  const loadBackendState = useCallback(async () => {
    try {
      const res = await apiFetch<{
        settings: QrisSettingsData;
        codes: TopupCodeRecord[];
        reports: TopupReportRecord[];
      }>('/api/admin/qris/state');
      if (res.settings) setSettings((prev) => ({ ...prev, ...res.settings, qrisImageDataUrl: prev.qrisImageDataUrl || res.settings.qrisImageDataUrl || '' }));
      const nextCodes = Array.isArray(res.codes) ? res.codes : [];
      if (nextCodes.length > 0) {
        setCodes((prev) => mergeCodesLists(prev, nextCodes));
      }
      if (Array.isArray(res.reports)) {
        setReports((prev) =>
          mergeReportsLists(prev, res.reports, nextCodes.length > 0 ? nextCodes : codesRef.current, deletedReportIdsRef.current),
        );
      }
    } catch (err) {
      console.warn('Gagal memuat mirror QRIS server:', err);
    }
  }, []);

  const runLatencyCheck = useCallback(async () => {
    const res = await testFirestoreLatency();
    setLatencyInfo(res);
    return res;
  }, []);

  useEffect(() => {
    void loadBackendState();
    void runLatencyCheck();
  }, [loadBackendState, runLatencyCheck]);

  // Watch Firebase Auth state & verify client Firestore admin privileges safely
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFbUser(u);
      if (u) {
        try {
          try {
            const idToken = await u.getIdToken();
            await apiFetch('/api/admin/firebase/register-admin', {
              method: 'POST',
              body: JSON.stringify({ idToken }),
            });
          } catch {
            // Optional server sync; client Firestore works independently
          }
          if ((u.email || '').toLowerCase() === 'opa.alam03@gmail.com' && u.emailVerified) {
            const adminRef = doc(db, 'admins', u.uid);
            const adminSnap = await getDoc(adminRef);
            if (!adminSnap.exists()) {
              await setDoc(adminRef, {
                email: u.email,
                role: 'admin',
                createdAt: serverTimestamp(),
              });
            }
            setFbAdminReady(true);
          } else {
            const adminSnap = await getDoc(doc(db, 'admins', u.uid));
            if (adminSnap.exists() && adminSnap.data()?.role === 'admin') {
              setFbAdminReady(true);
            } else {
              setFbAdminReady(false);
            }
          }
        } catch {
          setFbAdminReady(false);
        }
      } else {
        setFbAdminReady(false);
      }
    });
    return () => unsub();
  }, []);

  const settingsRef = useRef<QrisSettingsData>(settings);
  settingsRef.current = settings;
  const autoSyncedQrisRef = useRef(false);

  // Real-time Firestore listeners (gated on Firebase Google Admin sign-in)
  useEffect(() => {
    if (!fbUser || !fbAdminReady) return;

    const unsubSettings = onSnapshot(
      doc(db, 'qris_settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<QrisSettingsData>;
          setSettings((prev) => ({
            ...prev,
            danaAccountName: data.danaAccountName || prev.danaAccountName,
            danaNumber: data.danaNumber || prev.danaNumber,
            nominalText: data.nominalText || prev.nominalText,
            nominalAmount: Number(data.nominalAmount || prev.nominalAmount),
            masterWaNumber: data.masterWaNumber || prev.masterWaNumber,
            qrisImageDataUrl: data.qrisImageDataUrl || prev.qrisImageDataUrl,
          }));
          if (!data.qrisImageDataUrl && settingsRef.current.qrisImageDataUrl && !autoSyncedQrisRef.current) {
            autoSyncedQrisRef.current = true;
            void setDoc(doc(db, 'qris_settings', 'main'), {
              danaAccountName: settingsRef.current.danaAccountName || DEFAULT_QRIS_SETTINGS.danaAccountName,
              danaNumber: settingsRef.current.danaNumber || DEFAULT_QRIS_SETTINGS.danaNumber,
              nominalText: settingsRef.current.nominalText || DEFAULT_QRIS_SETTINGS.nominalText,
              nominalAmount: Math.max(1000, Math.round(Number(settingsRef.current.nominalAmount || 30000))),
              masterWaNumber: settingsRef.current.masterWaNumber || DEFAULT_QRIS_SETTINGS.masterWaNumber,
              qrisImageDataUrl: settingsRef.current.qrisImageDataUrl,
              updatedAt: serverTimestamp(),
              updatedBy: fbUser.uid,
            }).catch(() => {});
          }
        } else if (settingsRef.current.qrisImageDataUrl && !autoSyncedQrisRef.current) {
          autoSyncedQrisRef.current = true;
          void setDoc(doc(db, 'qris_settings', 'main'), {
            danaAccountName: settingsRef.current.danaAccountName || DEFAULT_QRIS_SETTINGS.danaAccountName,
            danaNumber: settingsRef.current.danaNumber || DEFAULT_QRIS_SETTINGS.danaNumber,
            nominalText: settingsRef.current.nominalText || DEFAULT_QRIS_SETTINGS.nominalText,
            nominalAmount: Math.max(1000, Math.round(Number(settingsRef.current.nominalAmount || 30000))),
            masterWaNumber: settingsRef.current.masterWaNumber || DEFAULT_QRIS_SETTINGS.masterWaNumber,
            qrisImageDataUrl: settingsRef.current.qrisImageDataUrl,
            updatedAt: serverTimestamp(),
            updatedBy: fbUser.uid,
          }).catch(() => {});
        }
      },
      (err) => {
        console.warn('Firestore qris_settings listener:', OperationType.GET, err.message);
      },
    );

    const unsubCodes = onSnapshot(
      query(collection(db, 'topup_codes'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        const rawList: TopupCodeRecord[] = snap.docs.map((d) => {
          const raw = d.data();
          return {
            code: String(raw.code || d.id),
            nominal: Number(raw.nominal || 30000),
            label: String(raw.label || ''),
            status: (raw.status as TopupCodeRecord['status']) || 'unused',
            assignedToName: String(raw.assignedToName || ''),
            assignedToWa: String(raw.assignedToWa || ''),
            reportId: String(raw.reportId || ''),
            redeemedByUid: String(raw.redeemedByUid || ''),
            redeemedByEmail: String(raw.redeemedByEmail || ''),
            createdAtMs: tsToMs(raw.createdAt),
            updatedAtMs: tsToMs(raw.updatedAt),
          };
        });
        const list = rawList.map((c) => {
          const isLegacyTappiCode =
            c.status !== 'unused' &&
            isRevokedLegacyTappiTimestamp(c.updatedAtMs) &&
            (isTappiLegacyRevokedAccount(c.redeemedByUid, c.redeemedByEmail) ||
              (c.reportId && TAPPI_REVOKED_REPORT_IDS.has(c.reportId)) ||
              c.assignedToName.trim().toLowerCase() === 'tappi tandi');
          if (isLegacyTappiCode) {
            if (!autoCleanedLegacyRef.current.has(`code:${c.code}`)) {
              autoCleanedLegacyRef.current.add(`code:${c.code}`);
              void updateDoc(doc(db, 'topup_codes', c.code), {
                status: 'unused',
                assignedToName: '',
                assignedToWa: '',
                reportId: '',
                redeemedByUid: '',
                redeemedByEmail: '',
                updatedAt: serverTimestamp(),
              }).catch(() => {});
              if (c.assignedToWa) {
                void computeWaDispatchKey(c.assignedToWa).then((waKey) => {
                  if (waKey) void deleteDoc(doc(db, 'wa_dispatches', waKey)).catch(() => {});
                });
              }
            }
            return {
              ...c,
              status: 'unused' as const,
              assignedToName: '',
              assignedToWa: '',
              reportId: '',
              redeemedByUid: '',
              redeemedByEmail: '',
            };
          }
          return c;
        });
        if (list.length > 0) {
          setCodes((prev) => mergeCodesLists(prev, list));
          const activeCodeList = list.filter((c) => c.status === 'active');
          const activeCodeSet = new Set(activeCodeList.map((c) => c.code));
          if (activeCodeSet.size > 0) {
            for (const ac of activeCodeList) {
              if (ac.assignedToWa && ac.assignedToWa !== '-') {
                void computeWaDispatchKey(ac.assignedToWa).then((waKey) => {
                  if (!waKey) return;
                  const syncKey = `${waKey}:${ac.code}`;
                  if (syncedActiveWaRef.current.has(syncKey)) return;
                  syncedActiveWaRef.current.add(syncKey);
                  void updateDoc(doc(db, 'wa_dispatches', waKey), {
                    assignedCode: ac.code,
                    status: 'active',
                    updatedAt: serverTimestamp(),
                  }).catch(() => {});
                });
              }
            }
            setReports((prev) => {
              let changed = false;
              const next = prev.map((rep) => {
                if (rep.assignedCode && activeCodeSet.has(rep.assignedCode) && rep.status !== 'active') {
                  changed = true;
                  void updateDoc(doc(db, 'topup_reports', rep.id), {
                    status: 'active',
                    updatedAt: serverTimestamp(),
                  }).catch(() => {});
                  return { ...rep, status: 'active' as const, updatedAtMs: Date.now() };
                }
                return rep;
              });
              return changed ? next : prev;
            });
          }
          void apiFetch('/api/admin/qris/sync-mirror', {
            method: 'POST',
            body: JSON.stringify({ codes: list }),
          }).catch(() => {});
        }
      },
      (err) => {
        console.warn('Firestore topup_codes listener:', OperationType.LIST, err.message);
      },
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'topup_reports'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        const rawList: TopupReportRecord[] = snap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            uid: String(raw.uid || ''),
            senderName: String(raw.senderName || 'Pemain'),
            senderEmail: String(raw.senderEmail || '-'),
            studentSlot: String(raw.studentSlot || 'Pemain'),
            waNumber: String(raw.waNumber || '-'),
            note: String(raw.note || ''),
            baseNominal: Number(raw.baseNominal || 30000),
            uniqueNominal: Number(raw.uniqueNominal || 30000),
            status: (raw.status as TopupReportRecord['status']) || 'pending',
            assignedCode: String(raw.assignedCode || ''),
            waSent: Boolean(raw.waSent),
            createdAtMs: tsToMs(raw.createdAt),
            updatedAtMs: tsToMs(raw.updatedAt),
          };
        });
        const list = rawList.filter((r) => {
          const isLegacyTappiRep =
            TAPPI_REVOKED_REPORT_IDS.has(r.id) ||
            (isTappiLegacyRevokedAccount(r.uid, r.senderEmail) &&
              isRevokedLegacyTappiTimestamp(r.createdAtMs));
          if (isLegacyTappiRep) {
            deletedReportIdsRef.current.add(r.id);
            if (!autoCleanedLegacyRef.current.has(`rep:${r.id}`)) {
              autoCleanedLegacyRef.current.add(`rep:${r.id}`);
              void deleteDoc(doc(db, 'topup_reports', r.id)).catch(() => {});
              if (r.waNumber && r.waNumber !== '-') {
                void computeWaDispatchKey(r.waNumber).then((waKey) => {
                  if (waKey) void deleteDoc(doc(db, 'wa_dispatches', waKey)).catch(() => {});
                });
              }
            }
            return false;
          }
          return true;
        });
        setReports((prev) =>
          mergeReportsLists(prev, list, codesRef.current, deletedReportIdsRef.current),
        );
        if (list.length > 0) {
          void apiFetch('/api/admin/qris/sync-mirror', {
            method: 'POST',
            body: JSON.stringify({ reports: list }),
          }).catch(() => {});
        }
      },
      (err) => {
        console.warn('Firestore topup_reports listener:', OperationType.LIST, err.message);
      },
    );

    const unsubUnlocks = onSnapshot(
      collection(db, 'user_unlocks'),
      (snap) => {
        const rawList = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              uid: String(raw.uid || d.id),
              email: String(raw.email || ''),
              displayName: String(raw.displayName || 'Pemain'),
              activatedCode: String(raw.activatedCode || '').trim().toUpperCase(),
              activatedAtMs: tsToMs(raw.activatedAt),
            };
          })
          .sort((a, b) => b.activatedAtMs - a.activatedAtMs);
        const list = rawList.filter((u) => {
          const isLegacyTappiUnlock =
            isTappiLegacyRevokedAccount(u.uid, u.email) &&
            isRevokedLegacyTappiTimestamp(u.activatedAtMs);
          if (isLegacyTappiUnlock) {
            if (!autoCleanedLegacyRef.current.has(`unlock:${u.uid}`)) {
              autoCleanedLegacyRef.current.add(`unlock:${u.uid}`);
              void deleteDoc(doc(db, 'user_unlocks', u.uid)).catch(() => {});
              if (u.activatedCode) {
                void updateDoc(doc(db, 'topup_codes', u.activatedCode), {
                  status: 'unused',
                  assignedToName: '',
                  assignedToWa: '',
                  reportId: '',
                  redeemedByUid: '',
                  redeemedByEmail: '',
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
              }
              void apiFetch('/api/admin/qris/revoke-user', {
                method: 'POST',
                body: JSON.stringify({
                  uid: u.uid,
                  email: u.email,
                  code: u.activatedCode,
                }),
              }).catch(() => {});
            }
            return false;
          }
          return true;
        });
        setUnlockedUsers(list);
      },
      (err) => {
        console.warn('Firestore user_unlocks listener:', OperationType.LIST, err.message);
      },
    );

    return () => {
      unsubSettings();
      unsubCodes();
      unsubReports();
      unsubUnlocks();
    };
  }, [fbUser, fbAdminReady]);

  const handleGoogleAdminConnect = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      try {
        const idToken = await cred.user.getIdToken();
        await apiFetch('/api/admin/firebase/register-admin', {
          method: 'POST',
          body: JSON.stringify({ idToken }),
        });
      } catch {
        // Optional server sync
      }
      let hasFsAdmin = false;
      if ((cred.user.email || '').toLowerCase() === 'opa.alam03@gmail.com' && cred.user.emailVerified) {
        const adminRef = doc(db, 'admins', cred.user.uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            email: cred.user.email,
            role: 'admin',
            createdAt: serverTimestamp(),
          });
        }
        hasFsAdmin = true;
      } else {
        const adminSnap = await getDoc(doc(db, 'admins', cred.user.uid));
        hasFsAdmin = adminSnap.exists() && adminSnap.data()?.role === 'admin';
      }
      setFbAdminReady(hasFsAdmin);
      await runLatencyCheck();
      setStatusMsg(
        hasFsAdmin
          ? `Terhubung penuh ke Firestore sebagai Admin: ${cred.user.email || cred.user.uid}`
          : `Terhubung sebagai ${cred.user.email || cred.user.uid}. Sinkronisasi QRIS server aktif otomatis.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungkan akun Google Admin.');
    }
  };

  const handleGoogleAdminSignOut = async () => {
    try {
      await signOut(auth);
      setFbAdminReady(false);
      setStatusMsg('Koneksi Google Admin dilepaskan. Sinkronisasi server tetap aktif.');
    } catch {
      // ignore
    }
  };

  const handleQrisFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressQrisImageFile(file);
      setSettings((prev) => ({ ...prev, qrisImageDataUrl: compressed }));
      setStatusMsg('Gambar QRIS siap disimpan. Klik "Simpan Gambar QRIS & Pengaturan" untuk menerapkan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses file gambar QRIS.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveQrisSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload = {
        danaAccountName: settings.danaAccountName.trim() || DEFAULT_QRIS_SETTINGS.danaAccountName,
        danaNumber: settings.danaNumber.trim() || DEFAULT_QRIS_SETTINGS.danaNumber,
        nominalText: settings.nominalText.trim() || DEFAULT_QRIS_SETTINGS.nominalText,
        nominalAmount: Math.max(1000, Math.round(Number(settings.nominalAmount || 30000))),
        masterWaNumber: settings.masterWaNumber.trim() || DEFAULT_QRIS_SETTINGS.masterWaNumber,
        qrisImageDataUrl: settings.qrisImageDataUrl || '',
      };

      let savedFirestore = false;
      if (fbUser && fbAdminReady) {
        try {
          await setDoc(doc(db, 'qris_settings', 'main'), {
            ...payload,
            updatedAt: serverTimestamp(),
            updatedBy: fbUser.uid,
          });
          savedFirestore = true;
        } catch (fsErr) {
          console.warn('Firestore qris_settings save error:', fsErr);
        }
      }

      let savedBackend = false;
      let serverMsg = '';
      try {
        const res = await apiFetch<{ settings: QrisSettingsData; message: string }>(
          '/api/admin/qris/settings',
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          },
        );
        if (res.settings) {
          setSettings(res.settings);
        }
        serverMsg = res.message || '';
        savedBackend = true;
      } catch {
        // Optional server mirror
      }

      if (!savedFirestore && !savedBackend) {
        throw new Error(
          'Klik tombol "Hubungkan Google Admin" di kanan atas terlebih dahulu agar gambar QRIS tersimpan ke Firebase untuk semua akun.',
        );
      }

      setStatusMsg(
        serverMsg ||
          'Gambar QRIS dan pengaturan DANA Admin berhasil disimpan ke Firebase dan langsung tampil di semua akun!',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan QRIS.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateCodes = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const count = Math.min(50, Math.max(1, Math.round(Number(genCount || 5))));
      const nominal = Math.max(1000, Math.round(Number(genNominal || 30000)));
      const label = (genLabel.trim() || 'Akses Penuh SMILE').slice(0, 80);

      let created: TopupCodeRecord[] = [];
      let savedFirestore = false;
      if (fbUser && fbAdminReady) {
        const existingSet = new Set(codes.map((c) => c.code));
        const nowMs = Date.now();
        while (created.length < count) {
          const candidate = generatePermanentCode();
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
        try {
          const batch = writeBatch(db);
          for (const item of created) {
            batch.set(doc(db, 'topup_codes', item.code), {
              code: item.code,
              nominal: item.nominal,
              label: item.label,
              status: 'unused',
              assignedToName: '',
              assignedToWa: '',
              reportId: '',
              redeemedByUid: '',
              redeemedByEmail: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          savedFirestore = true;
          setCodes((prev) => mergeCodesLists(prev, created));
        } catch (fsErr) {
          console.warn('Firestore generate codes error:', fsErr);
        }
      }

      let savedBackend = false;
      let serverMsg = '';
      try {
        if (savedFirestore && created.length > 0) {
          await apiFetch('/api/admin/qris/sync-mirror', {
            method: 'POST',
            body: JSON.stringify({ codes: mergeCodesLists(codesRef.current, created) }),
          });
          savedBackend = true;
        } else {
          const res = await apiFetch<{
            created: TopupCodeRecord[];
            codes: TopupCodeRecord[];
            message: string;
          }>('/api/admin/qris/codes/generate', {
            method: 'POST',
            body: JSON.stringify({ count, nominal, label }),
          });
          setCodes((prev) => mergeCodesLists(prev, res.codes || []));
          created = res.created;
          serverMsg = res.message || '';
          savedBackend = true;
        }
      } catch {
        // Backend optional when Firestore succeeded
      }

      if (!savedFirestore && !savedBackend) {
        throw new Error(
          'Hubungkan Google Admin di kanan atas untuk membuat dan menyimpan kode acak permanen.',
        );
      }

      setStatusMsg(serverMsg || `${created.length} kode acak permanen berhasil dibuat.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat kode acak permanen.');
    } finally {
      setBusy(false);
    }
  };

  const pendingReports = useMemo(
    () => reports.filter((r) => r.status === 'pending'),
    [reports],
  );
  const unusedCodes = useMemo(() => codes.filter((c) => c.status === 'unused'), [codes]);
  const activeCodes = useMemo(() => codes.filter((c) => c.status === 'active'), [codes]);
  const sentOrUsedCodes = useMemo(
    () => codes.filter((c) => c.status === 'assigned' || c.status === 'active'),
    [codes],
  );
  const nextReadyCode = useMemo(
    () => unusedCodes[0]?.code || generatePermanentCode(),
    [unusedCodes],
  );

  const resolvedQuickTarget = useMemo(() => {
    const cleanEmail = quickBuyerEmail.trim().toLowerCase();
    const cleanWaDigits = quickBuyerWa.replace(/\D/g, '');
    const cleanName = quickBuyerName.trim().toLowerCase();

    if (selectedTargetReportId === 'manual') {
      return null;
    }
    if (selectedTargetReportId !== 'auto') {
      const explicit = pendingReports.find((r) => r.id === selectedTargetReportId);
      if (explicit) return explicit;
    }
    if (cleanEmail || cleanWaDigits.length >= 6 || cleanName.length >= 3) {
      const byInput = pendingReports.find((r) => {
        if (cleanEmail && (r.senderEmail || '').trim().toLowerCase() === cleanEmail) {
          return true;
        }
        if (cleanWaDigits.length >= 6) {
          const repDigits = (r.waNumber || '').replace(/\D/g, '');
          const tailLen = Math.min(8, cleanWaDigits.length);
          if (repDigits.length >= tailLen && repDigits.slice(-tailLen) === cleanWaDigits.slice(-tailLen)) {
            return true;
          }
        }
        if (!cleanEmail && cleanWaDigits.length < 6 && cleanName.length >= 3) {
          return (r.senderName || '').trim().toLowerCase().includes(cleanName);
        }
        return false;
      });
      if (byInput) return byInput;
      return null;
    }
    return pendingReports[0] || null;
  }, [pendingReports, quickBuyerEmail, quickBuyerName, quickBuyerWa, selectedTargetReportId]);

  const handleQuickApproveAndWa = async (
    overrideCode?: string,
    mode: 'wa' | 'direct' | 'copy_mark' = 'wa',
  ) => {
    const cleanEmailInput = quickBuyerEmail.trim().toLowerCase().slice(0, 128);
    const cleanWaDigits = quickBuyerWa.replace(/\D/g, '');
    const targetCode = (overrideCode || nextReadyCode).trim().toUpperCase();

    if (mode === 'copy_mark') {
      try {
        await navigator.clipboard.writeText(targetCode);
        setCopiedCode(targetCode);
        setTimeout(() => setCopiedCode(null), 1800);
      } catch {
        // Ignore clipboard restriction
      }
    }

    const cleanNameInput = quickBuyerName.trim().toLowerCase();
    const matchedPending =
      resolvedQuickTarget ||
      pendingReports.find((r) => {
        if (cleanEmailInput && (r.senderEmail || '').trim().toLowerCase() === cleanEmailInput) {
          return true;
        }
        if (cleanWaDigits.length >= 6) {
          const repDigits = (r.waNumber || '').replace(/\D/g, '');
          const tailLen = Math.min(8, cleanWaDigits.length);
          return repDigits.length >= tailLen && repDigits.slice(-tailLen) === cleanWaDigits.slice(-tailLen);
        }
        if (!cleanEmailInput && cleanWaDigits.length < 6 && cleanNameInput.length >= 3) {
          return (r.senderName || '').trim().toLowerCase().includes(cleanNameInput);
        }
        return false;
      });

    if (matchedPending) {
      await handleApproveReportAndWa(matchedPending, targetCode, mode === 'wa');
      setQuickBuyerName('');
      setQuickBuyerWa('');
      setQuickBuyerEmail('');
      setQuickNote('');
      setSelectedTargetReportId('auto');
      return;
    }

    if (mode === 'direct' && !cleanEmailInput && cleanWaDigits.length < 8) {
      setErrorMsg(
        'Untuk mengirim langsung ke akun pengguna tanpa laporan masuk, isi No. WA (minimal 8 digit) atau Email Google pembeli terlebih dahulu.',
      );
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const buyerName = (quickBuyerName.trim() || 'Pembeli Manual').slice(0, 60);
      const buyerWa = quickBuyerWa.trim().slice(0, 30);
      const cleanNote = quickNote.trim().slice(0, 160);
      const nominal = Math.max(1000, Math.round(settings.nominalAmount || 30000));
      let assignedCode = targetCode;
      const nowMs = Date.now();
      const manualReportId = `manual_${Math.random().toString(36).slice(2, 10)}_${nowMs}`;

      let newReport: TopupReportRecord = {
        id: manualReportId,
        uid: fbUser?.uid || 'manual_admin',
        senderName: buyerName,
        senderEmail: cleanEmailInput || 'manual-admin@smilelearningquest.local',
        studentSlot: 'Manual WA',
        waNumber: buyerWa || '-',
        note: cleanNote,
        baseNominal: nominal,
        uniqueNominal: nominal,
        status: 'ready_to_send',
        assignedCode,
        waSent: true,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };

      let savedFirestore = false;
      if (fbUser && fbAdminReady) {
        try {
          const codeRef = doc(db, 'topup_codes', assignedCode);
          const codeSnap = await getDoc(codeRef);
          const waKey = buyerWa ? await computeWaDispatchKey(buyerWa) : '';
          const batch = writeBatch(db);
          if (codeSnap.exists()) {
            batch.update(codeRef, {
              nominal,
              label: buyerName.slice(0, 80),
              status: 'assigned',
              assignedToName: buyerName,
              assignedToWa: buyerWa || '-',
              reportId: manualReportId.slice(0, 64),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(codeRef, {
              code: assignedCode,
              nominal,
              label: buyerName.slice(0, 80),
              status: 'assigned',
              assignedToName: buyerName,
              assignedToWa: buyerWa || '-',
              reportId: manualReportId.slice(0, 64),
              redeemedByUid: '',
              redeemedByEmail: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          const reportRef = doc(db, 'topup_reports', manualReportId);
          batch.set(reportRef, {
            uid: fbUser.uid,
            senderName: buyerName,
            senderEmail: newReport.senderEmail,
            studentSlot: 'Manual WA',
            waNumber: buyerWa.length >= 6 ? buyerWa : '000000',
            ...(cleanNote ? { note: cleanNote } : {}),
            baseNominal: nominal,
            uniqueNominal: nominal,
            status: 'pending',
            assignedCode: '',
            waSent: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (waKey) {
            batch.set(doc(db, 'wa_dispatches', waKey), {
              assignedCode,
              status: 'ready_to_send',
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          await updateDoc(reportRef, {
            status: 'ready_to_send',
            assignedCode,
            waSent: mode === 'wa',
            updatedAt: serverTimestamp(),
          });
          savedFirestore = true;
        } catch (fsErr) {
          console.warn('Firestore quick-approve sync:', OperationType.WRITE, fsErr);
        }
      }

      let savedBackend = false;
      try {
        const res = await apiFetch<{
          assignedCode: string;
          report: TopupReportRecord;
          codes: TopupCodeRecord[];
          reports: TopupReportRecord[];
        }>('/api/admin/qris/quick-approve', {
          method: 'POST',
          body: JSON.stringify({
            buyerName,
            buyerWa,
            buyerEmail: cleanEmailInput,
            note: cleanNote,
            code: assignedCode,
          }),
        });
        if (!savedFirestore) {
          assignedCode = res.assignedCode;
          newReport = res.report;
          setCodes((prev) => mergeCodesLists(prev, res.codes || []));
          setReports((prev) =>
            mergeReportsLists(prev, res.reports || [], res.codes || codesRef.current, deletedReportIdsRef.current),
          );
        }
        savedBackend = true;
      } catch {
        // Optional server mirror; Firestore handles source of truth
      }

      if (savedFirestore) {
        setCodes((prev) =>
          mergeCodesLists(prev, [
            {
              code: assignedCode,
              nominal,
              label: buyerName.slice(0, 80),
              status: 'assigned',
              assignedToName: buyerName,
              assignedToWa: buyerWa || '-',
              reportId: manualReportId.slice(0, 64),
              redeemedByUid: '',
              redeemedByEmail: '',
              createdAtMs: nowMs,
              updatedAtMs: nowMs,
            },
          ]),
        );
        setReports((prev) => [newReport, ...prev.filter((r) => r.id !== newReport.id)]);
      }

      if (!savedFirestore && !savedBackend) {
        setErrorMsg(
          'Kode belum tersimpan ke Firebase! Klik "Hubungkan Google Admin" di kanan atas terlebih dahulu agar kode dapat masuk ke akun pengguna.',
        );
      }

      if (mode === 'wa') {
        const targetPhone = buyerWa || settings.masterWaNumber;
        const waMsg = buildBuyerCodeMessage({
          buyerName,
          code: assignedCode,
          nominal,
          note: cleanNote,
        });
        const waUrl = buildWhatsAppLink(targetPhone, waMsg);
        if (waUrl) {
          triggerWaAnchor(waUrl);
        }
      }

      setQuickBuyerName('');
      setQuickBuyerWa('');
      setQuickBuyerEmail('');
      setQuickNote('');
      if (savedFirestore || savedBackend) {
        const destLabel = cleanEmailInput || (buyerWa ? `WA ${buyerWa}` : '');
        setStatusMsg(
          mode === 'copy_mark'
            ? destLabel
              ? `Kode ${assignedCode} disalin & otomatis dikirim ke akun ${destLabel}. Kode baru siap di kotak!`
              : `Kode ${assignedCode} disalin & dipindahkan ke riwayat terkirim.`
            : destLabel
              ? `Kode ${assignedCode} disetujui & otomatis masuk ke kotak kode milik ${destLabel}!`
              : `Kode ${assignedCode} dipindahkan ke riwayat terkirim dan disiapkan untuk WhatsApp.`,
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyetujui kode manual.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveReportAndWa = async (
    rep: TopupReportRecord,
    overrideCode?: string,
    openWa = true,
  ) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      let chosenCode = (overrideCode || unusedCodes[0]?.code || generatePermanentCode())
        .trim()
        .toUpperCase();

      let savedFirestore = false;
      if (fbUser && fbAdminReady) {
        try {
          const codeRef = doc(db, 'topup_codes', chosenCode);
          const reportRef = doc(db, 'topup_reports', rep.id);
          const waKey = rep.waNumber ? await computeWaDispatchKey(rep.waNumber) : '';
          const [codeSnap, reportSnap] = await Promise.all([
            getDoc(codeRef),
            getDoc(reportRef),
          ]);
          const batch = writeBatch(db);
          if (codeSnap.exists()) {
            batch.update(codeRef, {
              nominal: Math.max(1000, Math.round(rep.baseNominal || 30000)),
              label: `Top-Up ${rep.senderName}`.slice(0, 80),
              status: 'assigned',
              assignedToName: rep.senderName.slice(0, 60),
              assignedToWa: rep.waNumber.slice(0, 30),
              reportId: rep.id.slice(0, 64),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(codeRef, {
              code: chosenCode,
              nominal: Math.max(1000, Math.round(rep.baseNominal || 30000)),
              label: `Top-Up ${rep.senderName}`.slice(0, 80),
              status: 'assigned',
              assignedToName: rep.senderName.slice(0, 60),
              assignedToWa: rep.waNumber.slice(0, 30),
              reportId: rep.id.slice(0, 64),
              redeemedByUid: '',
              redeemedByEmail: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          if (waKey) {
            batch.set(doc(db, 'wa_dispatches', waKey), {
              assignedCode: chosenCode,
              status: 'ready_to_send',
              updatedAt: serverTimestamp(),
            });
          }
          if (reportSnap.exists()) {
            batch.update(reportRef, {
              status: 'ready_to_send',
              assignedCode: chosenCode,
              waSent: openWa,
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
          } else {
            // Two-step create+update so Firestore rules (isValidTopupReportCreate -> pending) pass cleanly
            batch.set(reportRef, {
              uid: fbUser.uid,
              senderName: rep.senderName.slice(0, 60) || 'Pemain',
              senderEmail: (rep.senderEmail || '').trim().toLowerCase().slice(0, 128),
              studentSlot: (rep.studentSlot || 'Pemain').slice(0, 40) || 'Pemain',
              waNumber: rep.waNumber.trim().length >= 6 ? rep.waNumber.trim().slice(0, 30) : '000000',
              ...(rep.note ? { note: rep.note.slice(0, 160) } : {}),
              baseNominal: Math.max(1000, Math.round(rep.baseNominal || 30000)),
              uniqueNominal: Math.max(1000, Math.round(rep.uniqueNominal || rep.baseNominal || 30000)),
              status: 'pending',
              assignedCode: '',
              waSent: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
            await updateDoc(reportRef, {
              status: 'ready_to_send',
              assignedCode: chosenCode,
              waSent: openWa,
              updatedAt: serverTimestamp(),
            });
          }
          savedFirestore = true;
          const approvedMs = Date.now();
          setCodes((prev) =>
            mergeCodesLists(prev, [
              {
                code: chosenCode,
                nominal: Math.max(1000, Math.round(rep.baseNominal || 30000)),
                label: `Top-Up ${rep.senderName}`.slice(0, 80),
                status: 'assigned',
                assignedToName: rep.senderName.slice(0, 60),
                assignedToWa: rep.waNumber.slice(0, 30),
                reportId: rep.id.slice(0, 64),
                redeemedByUid: '',
                redeemedByEmail: '',
                createdAtMs: approvedMs,
                updatedAtMs: approvedMs,
              },
            ]),
          );
          setReports((prev) =>
            prev.map((item) =>
              item.id === rep.id
                ? {
                    ...item,
                    status: 'ready_to_send',
                    assignedCode: chosenCode,
                    waSent: openWa,
                    updatedAtMs: approvedMs,
                  }
                : item,
            ),
          );
        } catch (fsErr) {
          console.warn('Firestore approve report sync:', OperationType.UPDATE, fsErr);
        }
      }

      let savedBackend = false;
      try {
        const res = await apiFetch<{
          report: TopupReportRecord;
          assignedCode: string;
          codes: TopupCodeRecord[];
          reports: TopupReportRecord[];
        }>(`/api/admin/qris/reports/${rep.id}/approve`, {
          method: 'POST',
          body: JSON.stringify({
            code: chosenCode,
            waSent: openWa,
          }),
        });
        if (!savedFirestore) {
          chosenCode = res.assignedCode || chosenCode;
          setCodes((prev) => mergeCodesLists(prev, res.codes || []));
          setReports((prev) =>
            mergeReportsLists(prev, res.reports || [], res.codes || codesRef.current, deletedReportIdsRef.current),
          );
        }
        savedBackend = true;
      } catch {
        // Optional server mirror; Firestore already persisted approval & code
      }

      if (!savedFirestore && !savedBackend) {
        setErrorMsg(
          `Kode ${chosenCode} belum tersimpan ke Firebase! Klik "Hubungkan Google Admin" terlebih dahulu agar kode otomatis masuk ke kotak pengguna.`,
        );
      } else {
        setStatusMsg(
          openWa
            ? `Laporan ${rep.senderName} disetujui! Kode ${chosenCode} otomatis masuk ke kotak kode pengguna & siap dikirim ke WA ${rep.waNumber}.`
            : `Kode ${chosenCode} berhasil dikirim langsung ke kotak kode akun ${rep.senderName} (${rep.waNumber})!`,
        );
      }

      if (openWa) {
        const waUrl = buildWhatsAppLink(
          rep.waNumber,
          buildBuyerCodeMessage({
            buyerName: rep.senderName,
            code: chosenCode,
            nominal: rep.uniqueNominal || rep.baseNominal,
            note: rep.note,
          }),
        );
        if (waUrl) {
          triggerWaAnchor(waUrl);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyetujui laporan.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeUserActivation = async (target: {
    uid?: string;
    email?: string;
    displayName?: string;
    activatedCode?: string;
    reportId?: string;
    waNumbers?: string[];
  }) => {
    const cleanUid = String(target.uid || '').trim();
    const cleanEmail = String(target.email || '').trim().toLowerCase();
    const cleanCode = String(target.activatedCode || '').trim().toUpperCase();
    const cleanReportId = String(target.reportId || '').trim();
    const displayLabel = target.displayName || cleanEmail || cleanUid || cleanCode;

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const matchedReportIds = new Set<string>();
      const matchedCodes = new Set<string>();
      const waSet = new Set<string>(
        (target.waNumbers || []).map((w) => w.trim()).filter((w) => w.replace(/\D/g, '').length >= 6),
      );
      if (cleanReportId) matchedReportIds.add(cleanReportId);
      if (cleanCode) matchedCodes.add(cleanCode);

      for (const r of reports) {
        const isMatch =
          (cleanReportId && r.id === cleanReportId) ||
          (cleanUid && r.uid === cleanUid) ||
          (cleanEmail && (r.senderEmail || '').trim().toLowerCase() === cleanEmail) ||
          (cleanCode && (r.assignedCode || '').trim().toUpperCase() === cleanCode);
        if (isMatch) {
          matchedReportIds.add(r.id);
          if (r.assignedCode) matchedCodes.add(r.assignedCode.trim().toUpperCase());
          if (r.waNumber && r.waNumber.replace(/\D/g, '').length >= 6) waSet.add(r.waNumber.trim());
        }
      }

      for (const c of codes) {
        const isMatch =
          matchedCodes.has(c.code.trim().toUpperCase()) ||
          (cleanUid && c.redeemedByUid === cleanUid) ||
          (cleanEmail && (c.redeemedByEmail || '').trim().toLowerCase() === cleanEmail) ||
          (c.reportId && matchedReportIds.has(c.reportId));
        if (isMatch) {
          matchedCodes.add(c.code.trim().toUpperCase());
          if (c.reportId) matchedReportIds.add(c.reportId);
          if (c.assignedToWa && c.assignedToWa.replace(/\D/g, '').length >= 6) {
            waSet.add(c.assignedToWa.trim());
          }
        }
      }

      let revokedFs = false;
      if (fbUser && fbAdminReady) {
        if (cleanUid) {
          await deleteDoc(doc(db, 'user_unlocks', cleanUid)).catch(() => {});
        }
        for (const rId of matchedReportIds) {
          deletedReportIdsRef.current.add(rId);
          await deleteDoc(doc(db, 'topup_reports', rId)).catch(() => {});
        }
        for (const codeStr of matchedCodes) {
          await updateDoc(doc(db, 'topup_codes', codeStr), {
            status: 'unused',
            assignedToName: '',
            assignedToWa: '',
            reportId: '',
            redeemedByUid: '',
            redeemedByEmail: '',
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        for (const waRaw of waSet) {
          const waKey = await computeWaDispatchKey(waRaw);
          if (waKey) {
            await deleteDoc(doc(db, 'wa_dispatches', waKey)).catch(() => {});
          }
        }
        revokedFs = true;
      }

      let revokedPg = false;
      try {
        const res = await apiFetch<{
          ok: boolean;
          codes?: TopupCodeRecord[];
          reports?: TopupReportRecord[];
        }>('/api/admin/qris/revoke-user', {
          method: 'POST',
          body: JSON.stringify({
            uid: cleanUid,
            email: cleanEmail,
            code: cleanCode,
            reportId: cleanReportId,
          }),
        });
        if (Array.isArray(res.codes)) setCodes(mergeCodesLists([], res.codes));
        if (Array.isArray(res.reports)) {
          setReports(
            mergeReportsLists([], res.reports, res.codes || codesRef.current, deletedReportIdsRef.current),
          );
        }
        revokedPg = true;
      } catch {
        // Optional PG sync
      }

      if (!revokedFs && !revokedPg) {
        throw new Error(
          'Hubungkan Google Admin di kanan atas terlebih dahulu agar pembatalan aktivasi akun di Firebase berhasil.',
        );
      }

      const nowMs = Date.now();
      setReports((prev) => prev.filter((r) => !matchedReportIds.has(r.id)));
      setCodes((prev) =>
        prev.map((c) =>
          matchedCodes.has(c.code.trim().toUpperCase())
            ? {
                ...c,
                status: 'unused',
                assignedToName: '',
                assignedToWa: '',
                reportId: '',
                redeemedByUid: '',
                redeemedByEmail: '',
                updatedAtMs: nowMs,
              }
            : c,
        ),
      );
      if (cleanUid || cleanEmail || cleanCode) {
        setUnlockedUsers((prev) =>
          prev.filter((u) => {
            if (cleanUid && u.uid === cleanUid) return false;
            if (cleanEmail && u.email.trim().toLowerCase() === cleanEmail) return false;
            if (cleanCode && u.activatedCode === cleanCode) return false;
            return true;
          }),
        );
      }

      setStatusMsg(
        `Aktivasi akun ${displayLabel} berhasil dibatalkan! Akun tersebut kini kembali terkunci dan harus meminta verifikasi ulang ke Admin.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membatalkan aktivasi akun.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    setErrorMsg(null);
    try {
      let deleted = false;
      if (fbUser && fbAdminReady) {
        try {
          await deleteDoc(doc(db, 'topup_reports', reportId));
          deleted = true;
        } catch {
          // ignore
        }
      }
      try {
        const res = await apiFetch<{ reports: TopupReportRecord[] }>(
          `/api/admin/qris/reports/${reportId}`,
          { method: 'DELETE' },
        );
        if (!deleted && res.reports) {
          setReports((prev) =>
            mergeReportsLists(prev.filter((r) => r.id !== reportId), res.reports, codesRef.current, deletedReportIdsRef.current),
          );
        }
        deleted = true;
      } catch {
        // Optional server mirror
      }
      if (deleted) {
        deletedReportIdsRef.current.add(reportId);
        setReports((prev) => prev.filter((r) => r.id !== reportId));
        setStatusMsg('Laporan top-up dihapus.');
      } else {
        setErrorMsg('Gagal menghapus laporan. Hubungkan Google Admin terlebih dahulu.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus laporan.');
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleExportReport = () => {
    window.print();
  };

  const pendingWaitingCount = useMemo(
    () => reports.filter((r) => r.status === 'pending').length,
    [reports],
  );
  const processTabReports = useMemo(
    () => reports.filter((r) => r.status === 'pending' || r.status === 'ready_to_send'),
    [reports],
  );
  const completedTabReports = useMemo(
    () => reports.filter((r) => r.status === 'active' || (r.status === 'ready_to_send' && r.waSent)),
    [reports],
  );
  const verifiedTotalRp = useMemo(
    () =>
      reports
        .filter((r) => r.status === 'active' || r.status === 'ready_to_send')
        .reduce((acc, r) => acc + (r.uniqueNominal || r.baseNominal || 0), 0),
    [reports],
  );

  const activatedAccountsList = useMemo(() => {
    const items = new Map<
      string,
      {
        key: string;
        uid: string;
        email: string;
        displayName: string;
        activatedCode: string;
        activatedAtMs: number;
      }
    >();
    for (const u of unlockedUsers) {
      const k = u.uid || u.email.toLowerCase() || u.activatedCode;
      if (!k) continue;
      items.set(k, { key: k, ...u });
    }
    for (const c of activeCodes) {
      const uid = c.redeemedByUid || '';
      const email = (c.redeemedByEmail || '').trim().toLowerCase();
      const exists = Array.from(items.values()).some(
        (it) =>
          (uid && it.uid === uid) ||
          (email && it.email.trim().toLowerCase() === email) ||
          (c.code && it.activatedCode === c.code),
      );
      if (!exists) {
        const k = uid || email || c.code;
        items.set(k, {
          key: k,
          uid,
          email: c.redeemedByEmail || '',
          displayName: c.assignedToName || c.label || c.redeemedByEmail || 'Pemain',
          activatedCode: c.code,
          activatedAtMs: c.updatedAtMs || Date.now(),
        });
      }
    }
    return Array.from(items.values()).sort((a, b) => b.activatedAtMs - a.activatedAtMs);
  }, [activeCodes, unlockedUsers]);

  const visibleReports = reportTab === 'pending' ? processTabReports : completedTabReports;

  return (
    <div className="space-y-6">
      {/* Live Verification Request Notification Banner for Admin Opa */}
      {pendingReports.length > 0 && (
        <section className="rounded-2xl border-2 border-rose-400 bg-gradient-to-r from-amber-50 via-rose-50 to-amber-50 p-5 shadow-md space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white animate-pulse">
                <Bell className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wide text-rose-700">
                  PEMBERITAHUAN VERIFIKASI MASUK ({pendingReports.length} PELANGGAN)
                </div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Pelanggan Meminta Verifikasi! Klik Verifikasi agar Kode Otomatis Terkirim ke Akunnya
                </h3>
              </div>
            </div>
            {!fbAdminReady && (
              <button
                type="button"
                onClick={handleGoogleAdminConnect}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-blue-800 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Hubungkan Google Admin</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {pendingReports.map((rep) => (
              <div
                key={rep.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-white px-4 py-3 shadow-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-900">{rep.senderName}</span>
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 uppercase">
                      Menunggu Verifikasi Admin
                    </span>
                    <span className="font-mono-tabular text-xs font-extrabold text-emerald-700">
                      {formatRupiah(rep.uniqueNominal || rep.baseNominal)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Akun: <strong>{rep.senderEmail || '-'}</strong> · WA:{' '}
                    <span className="font-mono-tabular font-semibold">{rep.waNumber}</span> ·{' '}
                    {rep.studentSlot} · {formatReportTimestamp(rep.createdAtMs)}
                  </div>
                  {rep.note && <div className="text-[11px] text-slate-500">Catatan: {rep.note}</div>}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApproveReportAndWa(rep, undefined, false)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer shadow-sm"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Verifikasi &amp; Kirim Kode Otomatis ke Akun</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApproveReportAndWa(rep, undefined, true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Verifikasi + WA</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteReport(rep.id)}
                    className="rounded-xl border border-red-200 bg-white p-2 text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Hapus permintaan"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Activated Accounts & 1-Click Revoke Card */}
      {(activatedAccountsList.length > 0 || !fbAdminReady) && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-rose-600" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Akun Pengguna Sudah Teraktivasi ({activatedAccountsList.length})
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              Batalkan aktivasi akun bila ingin menguji ulang alur verifikasi dari awal.
            </span>
          </div>

          {!fbAdminReady && activatedAccountsList.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
              <span>
                Klik <strong>Hubungkan Google Admin</strong> (opa.alam03@gmail.com) untuk melihat &amp; membatalkan aktivasi akun pengguna (seperti Tappi Tandi) di Firebase.
              </span>
              <button
                type="button"
                onClick={handleGoogleAdminConnect}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Hubungkan Google Admin</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {activatedAccountsList.map((acc) => (
                <div
                  key={acc.key}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900">{acc.displayName}</span>
                      {acc.email && (
                        <span className="text-slate-500 font-medium">({acc.email})</span>
                      )}
                      {acc.activatedCode && (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono-tabular text-[11px] font-extrabold text-emerald-800">
                          {acc.activatedCode}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Diaktifkan: {formatReportTimestamp(acc.activatedAtMs)}
                      {acc.uid ? ` · UID: ${acc.uid.slice(0, 10)}...` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleRevokeUserActivation({
                        uid: acc.uid,
                        email: acc.email,
                        displayName: acc.displayName,
                        activatedCode: acc.activatedCode,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-extrabold text-rose-700 hover:bg-rose-100 disabled:opacity-60 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Batalkan Aktivasi</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Top Status & KPI Header (Screenshot 1) */}
      <section className="rounded-2xl border-2 border-amber-300 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Pusat Top-Up DANA QR, Kode Acak &amp; Laporan Admin
              </h2>
              <p className="text-xs font-semibold text-emerald-700">
                {fbUser
                  ? `Terhubung ke Firebase sebagai Admin: ${fbUser.email || fbUser.uid}`
                  : 'Mode Sinkronisasi Server · Klik Masuk Google Admin untuk koneksi Real-Time Firebase penuh'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadBackendState()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Cloud className="h-3.5 w-3.5 text-slate-500" />
              <span>Sinkronisasi Database</span>
            </button>
            <a
              href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5 text-blue-700" />
              <span>Firebase Console</span>
            </a>
            <button
              type="button"
              onClick={() => void runLatencyCheck()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Uji Koneksi Firebase</span>
            </button>
            {fbUser ? (
              <button
                type="button"
                onClick={handleGoogleAdminSignOut}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar Google</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoogleAdminConnect}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Hubungkan Google Admin</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Firestore Connection Banner */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2 text-xs font-semibold ${
            latencyInfo?.ok !== false
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <Wifi className="h-3.5 w-3.5 shrink-0" />
            <span>
              {latencyInfo
                ? latencyInfo.ok
                  ? `Terhubung langsung ke Firestore (${latencyInfo.latencyMs} ms). Siap digunakan saat dipublikasikan.`
                  : latencyInfo.error || 'Menunggu koneksi Firestore...'
                : 'Memeriksa latensi koneksi Firestore...'}
            </span>
          </div>
          <span className="font-mono-tabular text-[11px] opacity-80">
            Project: {FIREBASE_PROJECT_ID}
          </span>
        </div>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4">
            <div className="text-xs font-semibold text-blue-700">Total Laporan Masuk</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {reports.length}
              </span>
              <span className="text-xs font-bold text-amber-700 tabular-nums">
                ({pendingWaitingCount} menunggu)
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
            <div className="text-xs font-semibold text-emerald-700">
              Total Top-Up Terverifikasi
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
              {formatRupiah(verifiedTotalRp)}
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
            <div className="text-xs font-semibold text-amber-800">Kode Belum Dipakai</div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
              {unusedCodes.length}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-xs font-semibold text-slate-600">Kode Sudah Aktif</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
              {activeCodes.length}
            </div>
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Two Column Admin Setup: Upload QRIS + Permanent Code Generator (Screenshot 1) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left Card: Upload Gambar QRIS / DANA Admin */}
        <form
          onSubmit={handleSaveQrisSettings}
          className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">
            <QrCode className="h-5 w-5 text-blue-700" />
            <span>Upload Gambar QRIS / DANA Admin</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-start">
            <div className="sm:col-span-5 flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-3 min-h-[168px]">
              {settings.qrisImageDataUrl ? (
                <img
                  src={settings.qrisImageDataUrl}
                  alt="Preview QRIS DANA Admin"
                  className="max-h-40 w-auto rounded-lg object-contain border border-slate-200 bg-white p-1"
                />
              ) : (
                <div className="flex flex-col items-center text-center text-slate-400 py-4">
                  <QrCode className="h-14 w-14 mb-2 opacity-60" />
                  <span className="text-[11px] font-semibold">Belum ada gambar QRIS</span>
                </div>
              )}
            </div>

            <div className="sm:col-span-7 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
              <div className="text-xs font-extrabold text-slate-900">
                Upload Gambar Utuh QRIS / DANA
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Langsung unggah foto atau tangkapan layar poster QRIS DANA Anda (JPG, PNG, WEBP)
                tanpa perlu memasukkan teks atau link.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleQrisFileChange}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{settings.qrisImageDataUrl ? 'Ganti Gambar QRIS' : 'Unggah Gambar QRIS'}</span>
                </button>
                {settings.qrisImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => setSettings((prev) => ({ ...prev, qrisImageDataUrl: '' }))}
                    className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nama Akun DANA Penerima
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={settings.danaAccountName}
                onChange={(e) => setSettings({ ...settings, danaAccountName: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nomor DANA / Merchant
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={settings.danaNumber}
                onChange={(e) => setSettings({ ...settings, danaNumber: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono-tabular font-semibold text-slate-900"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Keterangan Nominal / Paket
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={settings.nominalText}
                  onChange={(e) => setSettings({ ...settings, nominalText: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Harga Dasar (Rp)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={10000000}
                  required
                  value={settings.nominalAmount}
                  onChange={(e) =>
                    setSettings({ ...settings, nominalAmount: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono-tabular font-bold text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nomor WhatsApp Master Admin (tujuan permintaan kode pembeli)
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={settings.masterWaNumber}
                onChange={(e) => setSettings({ ...settings, masterWaNumber: e.target.value })}
                placeholder="+6285117662883"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono-tabular font-semibold text-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-blue-600 py-3 text-xs font-extrabold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Menyimpan...' : 'Simpan Gambar QRIS & Pengaturan'}
          </button>
        </form>

        {/* Right Card: Generator Kode Acak Permanen (Tak Terbatas) */}
        <div className="rounded-2xl border-2 border-amber-300 bg-white p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">
            <KeyRound className="h-5 w-5 text-amber-600" />
            <span>Generator Kode Acak Permanen (Tak Terbatas)</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Setiap kode dibuat secara kriptografis (
            <strong className="font-mono-tabular">SML-XXX-XXX-XXX</strong>) dengan variasi 9
            karakter acak (lebih dari 35 triliun kombinasi unik), khusus{' '}
            <strong>SMILE LEARNING QUEST</strong> dan hanya bisa dipakai satu kali untuk membuka
            akses permanen Level 4–10.
          </p>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Jumlah Kode
              </label>
              <select
                value={genCount}
                onChange={(e) => setGenCount(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
              >
                <option value={1}>1 Kode</option>
                <option value={5}>5 Kode</option>
                <option value={10}>10 Kode</option>
                <option value={25}>25 Kode</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Nominal (Rp)
              </label>
              <input
                type="number"
                min={1000}
                max={10000000}
                value={genNominal}
                onChange={(e) => setGenNominal(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono-tabular font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Label / Pembeli
              </label>
              <input
                type="text"
                maxLength={80}
                value={genLabel}
                onChange={(e) => setGenLabel(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-900"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleGenerateCodes}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Buat {genCount} Kode Acak Permanen</span>
          </button>

          {/* Persetujuan Manual Cepat */}
          <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">
                PERSETUJUAN MANUAL CEPAT (1 KODE BARU SIAP KIRIM)
              </div>
              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                Anti-Duplikat Otomatis
              </span>
            </div>

            {pendingReports.length > 0 && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-extrabold text-blue-950">
                    Target Otomatis ke Akun Pelapor ({pendingReports.length} menunggu):
                  </label>
                  {resolvedQuickTarget && (
                    <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                      Otomatis masuk kotak kode: {resolvedQuickTarget.senderName}
                    </span>
                  )}
                </div>
                <select
                  value={selectedTargetReportId}
                  onChange={(e) => setSelectedTargetReportId(e.target.value)}
                  className="w-full rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                >
                  <option value="auto">
                    Otomatis Pelapor Terbaru: {pendingReports[0].senderName} ({pendingReports[0].waNumber} · {formatRupiah(pendingReports[0].uniqueNominal || pendingReports[0].baseNominal)})
                  </option>
                  {pendingReports.slice(1).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.senderName} · WA {r.waNumber} · {formatRupiah(r.uniqueNominal || r.baseNominal)}
                    </option>
                  ))}
                  <option value="manual">Input Pembeli Baru Manual (Isi Form di Bawah)</option>
                </select>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  KODE BARU BELUM PERNAH DIKIRIM / DIPAKAI
                </div>
                <div className="text-sm sm:text-base font-extrabold tracking-wider text-slate-900 font-mono-tabular break-all">
                  {nextReadyCode}
                </div>
              </div>
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 tabular-nums">
                Stok Siap: {unusedCodes.length}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Nama pembeli (opsional)"
                value={quickBuyerName}
                onChange={(e) => setQuickBuyerName(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="No. WA pembeli (opsional, 08xxx)"
                value={quickBuyerWa}
                onChange={(e) => setQuickBuyerWa(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono-tabular"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="email"
                maxLength={128}
                placeholder="Email Google pembeli (opsional, otomatis masuk ke akunnya)"
                value={quickBuyerEmail}
                onChange={(e) => setQuickBuyerEmail(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="text"
                maxLength={160}
                placeholder="Keterangan tambahan (opsional, misal: Kelas VII)"
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleQuickApproveAndWa(nextReadyCode, 'direct')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-3 py-2.5 text-xs font-extrabold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span>Kirim Langsung ke Akun</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleQuickApproveAndWa(nextReadyCode, 'wa')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Kirim ke WA &amp; Kode Baru</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleQuickApproveAndWa(nextReadyCode, 'copy_mark')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                {copiedCode === nextReadyCode ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-slate-600 shrink-0" />
                )}
                <span>Salin &amp; Tandai Terkirim</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-500 leading-snug">
              Klik <strong>Kirim Langsung ke Akun</strong> agar kode otomatis muncul di kotak kode pengguna tanpa perlu WA, atau klik <strong>Kirim ke WA</strong> untuk mengirim sekaligus membuka WhatsApp.
            </p>
          </div>

          {/* Code Inventory Tabs: Kode Siap Kirim vs Sudah Dikirim / Terpakai */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCodeListTab('ready')}
                className={`rounded-xl px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer tabular-nums ${
                  codeListTab === 'ready'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Kode Siap Kirim ({unusedCodes.length})
              </button>
              <button
                type="button"
                onClick={() => setCodeListTab('sent')}
                className={`rounded-xl px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer tabular-nums ${
                  codeListTab === 'sent'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Sudah Dikirim / Terpakai ({sentOrUsedCodes.length})
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
              {codeListTab === 'ready' ? (
                unusedCodes.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    Belum ada stok kode siap kirim. Klik &ldquo;Buat Kode Acak Permanen&rdquo; di
                    atas untuk menambah stok.
                  </div>
                ) : (
                  unusedCodes.map((c) => (
                    <div
                      key={c.code}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <div className="font-mono-tabular text-xs sm:text-sm font-extrabold text-slate-900">
                          {c.code}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {c.label || 'Akses Penuh SMILE'} · {formatRupiah(c.nominal || 30000)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickApproveAndWa(c.code, 'direct')}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                          title="Kirim otomatis ke kotak kode akun pengguna"
                        >
                          <Send className="h-3 w-3" />
                          <span>Ke Akun</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickApproveAndWa(c.code, 'wa')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>Kirim WA</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(c.code)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          title="Salin kode"
                        >
                          {copiedCode === c.code ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))
                )
              ) : sentOrUsedCodes.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  Belum ada kode yang dikirim atau diaktifkan.
                </div>
              ) : (
                sentOrUsedCodes.map((c) => {
                  const resendWaHref = buildWhatsAppLink(
                    c.assignedToWa || quickBuyerWa || settings.masterWaNumber,
                    buildBuyerCodeMessage({
                      buyerName: c.assignedToName || c.label || 'Pembeli',
                      code: c.code,
                      nominal: c.nominal || 30000,
                    }),
                  );
                  return (
                    <div
                      key={c.code}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-xs sm:text-sm font-extrabold text-slate-900">
                            {c.code}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                              c.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-sky-100 text-sky-900'
                            }`}
                          >
                            {c.status === 'active' ? 'Aktif Terpakai' : 'Terkirim'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {c.assignedToName || c.label || 'Pembeli'}
                          {c.assignedToWa && c.assignedToWa !== '-' ? ` (${c.assignedToWa})` : ''} ·{' '}
                          {formatRupiah(c.nominal || 30000)}
                          {c.redeemedByEmail ? ` · Dipakai: ${c.redeemedByEmail}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {c.status !== 'active' && resendWaHref && (
                          <a
                            href={resendWaHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-700"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>Kirim WA</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(c.code)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          title="Salin kode"
                        >
                          {copiedCode === c.code ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Real-Time Top-Up Reports Table (Screenshot 2) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
              Laporan Masuk Top-Up &amp; Aktivasi Kode (Real-Time Firebase)
            </h3>
            <p className="text-xs text-slate-500">
              Setiap pengguna yang menekan &ldquo;Telah Melakukan Transfer&rdquo; tercatat otomatis
              di sini untuk langsung disetujui.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Laporan Top-Up (PDF)</span>
          </button>
        </div>

        {!fbAdminReady && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-xs text-amber-950">
            <div className="space-y-0.5 max-w-2xl">
              <div className="font-extrabold">
                {fbUser
                  ? `Akun Google saat ini (${fbUser.email || fbUser.uid}) bukan Admin Firebase!`
                  : 'Koneksi Real-Time Laporan Firebase Belum Dihubungkan'}
              </div>
              <p className="text-[11px] font-medium text-amber-900">
                Hubungkan akun Google Admin (<strong>opa.alam03@gmail.com</strong>) agar setiap laporan transfer dari pemain langsung masuk di tabel ini dan kode yang dikirim dapat diaktivasi oleh pemain.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGoogleAdminConnect}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-blue-800 cursor-pointer shrink-0"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Hubungkan Google Admin Sekarang</span>
            </button>
          </div>
        )}

        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
          Ada <strong>{pendingWaitingCount}</strong> laporan konfirmasi transfer menunggu
          persetujuan Anda. Cocokkan mutasi DANA (
          <strong>
            {formatRupiah(settings.nominalAmount || 30000)} + 3 digit akhir nomor WA pengirim
          </strong>
          , misal akhiran <strong>789</strong> →{' '}
          <strong>{formatRupiah((settings.nominalAmount || 30000) + 789)}</strong>) &amp; Screenshot
          (SS) bukti TF di WhatsApp, lalu klik{' '}
          <strong>&ldquo;Setujui &amp; Kirim WA&rdquo;</strong>.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReportTab('pending')}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold cursor-pointer ${
              reportTab === 'pending'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Perlu Diproses ({processTabReports.length})
          </button>
          <button
            type="button"
            onClick={() => setReportTab('done')}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold cursor-pointer ${
              reportTab === 'done'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Sudah Dikirim &amp; Aktif ({completedTabReports.length})
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-bold">Waktu</th>
                <th className="px-4 py-3 font-bold">Pengirim / Akun Google</th>
                <th className="px-4 py-3 font-bold">Kelas / Murid</th>
                <th className="px-4 py-3 font-bold">Nominal</th>
                <th className="px-4 py-3 font-bold">Catatan (No. WA &amp; Keterangan)</th>
                <th className="px-4 py-3 font-bold">Status &amp; Kode</th>
                <th className="px-4 py-3 font-bold">Aksi Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleReports.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Belum ada laporan pada kategori ini. Laporan baru dari pemain akan muncul di
                    sini secara real-time.
                  </td>
                </tr>
              ) : (
                visibleReports.map((rep) => {
                  const buyerWaHref =
                    rep.assignedCode && rep.waNumber
                      ? buildWhatsAppLink(
                          rep.waNumber,
                          buildBuyerCodeMessage({
                            buyerName: rep.senderName,
                            code: rep.assignedCode,
                            nominal: rep.uniqueNominal || rep.baseNominal,
                            note: rep.note,
                          }),
                        )
                      : '';
                  return (
                    <tr
                      key={rep.id}
                      className={
                        rep.status === 'pending' ? 'bg-amber-50/35' : 'bg-white'
                      }
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-slate-700 font-mono-tabular whitespace-nowrap">
                          {formatReportTimestamp(rep.createdAtMs)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-tabular truncate max-w-[140px]">
                          ID: {rep.id}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-extrabold text-slate-900">{rep.senderName}</div>
                        <div className="text-[11px] text-slate-500">{rep.senderEmail}</div>
                      </td>
                      <td className="px-4 py-3 align-top font-semibold text-slate-700 whitespace-nowrap">
                        {rep.studentSlot}
                      </td>
                      <td className="px-4 py-3 align-top font-extrabold text-emerald-700 font-mono-tabular whitespace-nowrap">
                        {formatRupiah(rep.uniqueNominal || rep.baseNominal)}
                      </td>
                      <td className="px-4 py-3 align-top text-slate-700">
                        <div className="font-mono-tabular font-semibold">{rep.waNumber}</div>
                        {rep.note && (
                          <div className="mt-1 text-[11px] text-slate-500 max-w-[200px] leading-snug">
                            {rep.note}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top space-y-1.5">
                        {rep.status === 'pending' ? (
                          <span className="inline-block rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 uppercase">
                            MENUNGGU VERIFIKASI
                          </span>
                        ) : rep.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 uppercase">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>AKTIF PERMANEN</span>
                          </span>
                        ) : (
                          <span className="inline-block rounded-md bg-sky-100 px-2 py-0.5 text-[10px] font-extrabold text-sky-900 uppercase">
                            KODE SIAP DIKIRIM {rep.waSent ? '(WA SIAP)' : '(BELUM TERKIRIM)'}
                          </span>
                        )}

                        {rep.assignedCode && (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 font-mono-tabular text-[11px] font-extrabold text-slate-900">
                              <span>{rep.assignedCode}</span>
                              <button
                                type="button"
                                onClick={() => void handleCopyCode(rep.assignedCode)}
                                className="rounded p-0.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                                title="Salin kode"
                              >
                                {copiedCode === rep.assignedCode ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                            {buyerWaHref && (
                              <a
                                href={buyerWaHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                              >
                                <MessageCircle className="h-3 w-3" />
                                <span>Kirim WA Pembeli</span>
                              </a>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        {rep.status === 'pending' ? (
                          <div className="flex flex-col items-start gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleApproveReportAndWa(rep, undefined, false)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>Kirim Kode ke Akun</span>
                            </button>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleApproveReportAndWa(rep, undefined, true)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>Setujui &amp; Kirim WA</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteReport(rep.id)}
                                className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Hapus laporan"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : rep.status === 'active' ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold text-emerald-700">
                              Teraktivasi ✓
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleRevokeUserActivation({
                                  uid: rep.uid,
                                  email: rep.senderEmail,
                                  displayName: rep.senderName,
                                  activatedCode: rep.assignedCode,
                                  reportId: rep.id,
                                  waNumbers: [rep.waNumber],
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-extrabold text-rose-700 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Batalkan</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-slate-500">
                              Siap Kirim
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteReport(rep.id)}
                              className="rounded-lg border border-red-200 bg-white p-1 text-red-600 hover:bg-red-50 cursor-pointer"
                              title="Hapus laporan"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dedicated Printable A4 PDF Report (Hidden on Screen, Isolated via @media print) */}
      <section id="qris-pdf-report" className="hidden print:block text-slate-900">
        <div className="border-b-2 border-slate-800 pb-3 mb-4 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              LAPORAN TOP-UP QRIS &amp; AKTIVASI KODE PERMANEN
            </h1>
            <p className="text-xs font-bold text-slate-700 mt-0.5">
              SMILE LEARNING QUEST · Rekapitulasi Pembayaran DANA QRIS &amp; Kode SML-XXX-XXX-XXX
            </p>
          </div>
          <div className="text-right text-[11px] text-slate-600">
            <div>Dicetak: {formatReportTimestamp(Date.now())}</div>
            <div>Penerima DANA: {settings.danaAccountName} ({settings.danaNumber})</div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3 mb-4 text-xs">
          <div className="border border-slate-300 rounded-lg p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500">Total Laporan</div>
            <div className="text-base font-extrabold tabular-nums">{reports.length}</div>
          </div>
          <div className="border border-slate-300 rounded-lg p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500">Menunggu</div>
            <div className="text-base font-extrabold tabular-nums">{pendingWaitingCount}</div>
          </div>
          <div className="border border-slate-300 rounded-lg p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500">Total Terverifikasi</div>
            <div className="text-base font-extrabold tabular-nums">
              {formatRupiah(verifiedTotalRp)}
            </div>
          </div>
          <div className="border border-slate-300 rounded-lg p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500">Kode Aktif / Siap</div>
            <div className="text-base font-extrabold tabular-nums">
              {activeCodes.length} / {unusedCodes.length}
            </div>
          </div>
        </div>

        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-100 border-y border-slate-400 text-left">
              <th className="py-2 px-2 font-bold">No</th>
              <th className="py-2 px-2 font-bold">Waktu</th>
              <th className="py-2 px-2 font-bold">Pengirim / Akun</th>
              <th className="py-2 px-2 font-bold">Kelas</th>
              <th className="py-2 px-2 font-bold">No. WA &amp; Keterangan</th>
              <th className="py-2 px-2 font-bold">Nominal</th>
              <th className="py-2 px-2 font-bold">Kode Aktivasi</th>
              <th className="py-2 px-2 font-bold">Status</th>
            </tr>
          </thead>
          <tbody>
            {reports.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-4 px-2 text-center text-slate-500 border-b border-slate-200">
                  Belum ada data transaksi Top-Up.
                </td>
              </tr>
            ) : (
              reports.map((rep, index) => (
                <tr key={rep.id} className="border-b border-slate-200">
                  <td className="py-1.5 px-2 align-top tabular-nums">{index + 1}</td>
                  <td className="py-1.5 px-2 align-top font-mono-tabular whitespace-nowrap">
                    {formatReportTimestamp(rep.createdAtMs)}
                  </td>
                  <td className="py-1.5 px-2 align-top">
                    <div className="font-bold">{rep.senderName}</div>
                    <div className="text-[10px] text-slate-600">{rep.senderEmail}</div>
                  </td>
                  <td className="py-1.5 px-2 align-top whitespace-nowrap">{rep.studentSlot}</td>
                  <td className="py-1.5 px-2 align-top">
                    <div className="font-mono-tabular">{rep.waNumber}</div>
                    {rep.note && <div className="text-[10px] text-slate-600">{rep.note}</div>}
                  </td>
                  <td className="py-1.5 px-2 align-top font-mono-tabular font-bold whitespace-nowrap">
                    {formatRupiah(rep.uniqueNominal || rep.baseNominal)}
                  </td>
                  <td className="py-1.5 px-2 align-top font-mono-tabular font-bold">
                    {rep.assignedCode || '-'}
                  </td>
                  <td className="py-1.5 px-2 align-top font-bold">
                    {rep.status === 'active'
                      ? 'AKTIF'
                      : rep.status === 'ready_to_send'
                        ? 'DISETUJUI'
                        : 'MENUNGGU'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
