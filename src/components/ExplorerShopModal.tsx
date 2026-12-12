import { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Coins,
  Heart,
  Lightbulb,
  ShoppingBag,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types/game';

interface ShopCatalogItem {
  id: string;
  name: string;
  category: 'tips' | 'knowledge' | 'gear';
  summary: string;
  costCoins: number;
  effectType: 'unlock_card' | 'accessory' | 'heal_hearts' | 'xp_boost';
  accessoryCode?: string;
  owned: boolean;
  guideTitle?: string;
  guideBullets?: string[];
  actionChallenge?: string;
}

interface TopupPackage {
  id: string;
  name: string;
  coins: number;
  bonusXp: number;
  healHearts: boolean;
  priceLabel: string;
}

interface TopupRequestItem {
  id: string;
  packageName: string;
  coins: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

interface ExplorerShopModalProps {
  user: UserProfile;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

export function ExplorerShopModal({ user, onClose, onUpdated }: ExplorerShopModalProps) {
  const [items, setItems] = useState<ShopCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'all' | 'tips' | 'knowledge' | 'gear' | 'topup'>('all');
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [readingItem, setReadingItem] = useState<ShopCatalogItem | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Top up state
  const [topupEnabled, setTopupEnabled] = useState(true);
  const [topupNote, setTopupNote] = useState('');
  const [topupPackages, setTopupPackages] = useState<TopupPackage[]>([]);
  const [myTopupRequests, setMyTopupRequests] = useState<TopupRequestItem[]>([]);
  const [requestNote, setRequestNote] = useState('');
  const [requestingId, setRequestingId] = useState<string | null>(null);

  const loadCatalog = async () => {
    setLoading(true);
    try {
      const [shopRes, topupRes] = await Promise.all([
        apiFetch<{ items: ShopCatalogItem[]; coins: number }>('/api/shop/catalog'),
        apiFetch<{
          config: { enabled: boolean; note: string; packages: TopupPackage[] };
          myRequests: TopupRequestItem[];
        }>('/api/topup/status'),
      ]);
      setItems(shopRes.items);
      setTopupEnabled(topupRes.config.enabled);
      setTopupNote(topupRes.config.note);
      setTopupPackages(topupRes.config.packages);
      setMyTopupRequests(topupRes.myRequests);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat katalog toko.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog();
  }, []);

  const handleRequestTopup = async (pkgId: string) => {
    setRequestingId(pkgId);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/topup/request', {
        method: 'POST',
        body: JSON.stringify({ packageId: pkgId, note: requestNote.trim() }),
      });
      setStatusMsg(res.message);
      setRequestNote('');
      await loadCatalog();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengajukan Top Up.');
    } finally {
      setRequestingId(null);
    }
  };

  const handleBuy = async (item: ShopCatalogItem) => {
    setBuyingId(item.id);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        purchasedItemId: string;
        message: string;
        unlockedItem: {
          id: string;
          guideTitle: string;
          guideBullets: string[];
          actionChallenge: string;
        } | null;
        user: UserProfile;
      }>('/api/shop/buy', {
        method: 'POST',
        body: JSON.stringify({ itemId: item.id }),
      });

      onUpdated(res.user);
      setStatusMsg(res.message);
      await loadCatalog();
      if (res.unlockedItem) {
        setReadingItem({
          ...item,
          owned: true,
          guideTitle: res.unlockedItem.guideTitle,
          guideBullets: res.unlockedItem.guideBullets,
          actionChallenge: res.unlockedItem.actionChallenge,
        });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Pembelian gagal.');
    } finally {
      setBuyingId(null);
    }
  };

  const filtered = items.filter((item) => tab === 'all' || item.category === tab);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-amber-600 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <ShoppingBag className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-xs font-semibold text-amber-100">
                Toko Penjelajah &amp; Pustaka Motivasi
              </div>
              <h2 className="text-lg font-extrabold">
                Perlengkapan Game, Ilmu Pengetahuan &amp; Tips Sukses
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 rounded-xl bg-slate-900/25 px-3 py-1.5 text-sm font-extrabold tabular-nums">
              <Coins className="h-4 w-4 text-yellow-200" />
              <span>{user.coins} Koin</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white cursor-pointer"
              aria-label="Tutup"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua Barang' },
                { id: 'tips', label: 'Tips Sukses, Belajar & Pergaulan' },
                { id: 'knowledge', label: 'Materi Ilmu Pengetahuan' },
                { id: 'gear', label: 'Perlengkapan & Energi Game' },
                { id: 'topup', label: 'Top Up Koin' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setTab(btn.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                  tab === btn.id
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-xs font-bold text-slate-600 tabular-nums">
            <span className="inline-flex items-center gap-1 text-rose-600">
              <Heart className="h-3.5 w-3.5 fill-rose-500" />
              {user.hearts ?? 5}/{user.maxHearts ?? 5} Hati
            </span>
            <span className="inline-flex items-center gap-1 text-blue-700">
              <Sparkles className="h-3.5 w-3.5" />
              {user.xp} XP
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* Reading Drawer for Unlocked Knowledge / Tips Card */}
          {readingItem && readingItem.guideBullets && (
            <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 space-y-3 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">
                    Kartu Terbuka — Siap Dipraktikkan
                  </div>
                  <h3 className="mt-0.5 text-base font-extrabold text-slate-900">
                    {readingItem.guideTitle || readingItem.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReadingItem(null)}
                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  Tutup Bacaan
                </button>
              </div>
              <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-800 leading-relaxed">
                {readingItem.guideBullets.map((b, idx) => (
                  <li key={idx}>{b}</li>
                ))}
              </ul>
              {readingItem.actionChallenge && (
                <div className="rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-xs font-bold text-emerald-900">
                  Aksi Tantangan: {readingItem.actionChallenge}
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm font-semibold text-slate-500">
              Memuat rak Toko Penjelajah...
            </div>
          ) : tab === 'topup' ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                <div className="font-extrabold">Layanan Top Up Koin (Diatur Administrator)</div>
                <p className="mt-1 leading-relaxed text-amber-900">
                  {topupEnabled
                    ? topupNote
                    : 'Layanan pengajuan Top Up saat ini sedang dinonaktifkan oleh Administrator.'}
                </p>
              </div>

              {topupEnabled && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Catatan untuk Administrator (Opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={requestNote}
                      onChange={(e) => setRequestNote(e.target.value)}
                      placeholder="Contoh: Voucher Prestasi atau tambahan koin misi"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {topupPackages.map((pkg) => (
                      <div
                        key={pkg.id}
                        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                      >
                        <div className="space-y-1.5">
                          <span className="inline-block rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            {pkg.priceLabel}
                          </span>
                          <h3 className="text-sm font-extrabold text-slate-900">{pkg.name}</h3>
                          <div className="text-lg font-extrabold text-amber-600 tabular-nums">
                            +{pkg.coins} Koin
                          </div>
                          {(pkg.bonusXp > 0 || pkg.healHearts) && (
                            <div className="text-[11px] font-semibold text-emerald-700">
                              Bonus: {pkg.bonusXp > 0 ? `+${pkg.bonusXp} XP` : ''}{' '}
                              {pkg.healHearts ? '· Hati Penuh' : ''}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={requestingId === pkg.id}
                          onClick={() => handleRequestTopup(pkg.id)}
                          className="mt-4 w-full rounded-xl bg-amber-600 py-2 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                        >
                          {requestingId === pkg.id ? 'Mengirim...' : 'Ajukan Top Up'}
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {myTopupRequests.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                  <div className="text-xs font-extrabold text-slate-800">
                    Riwayat Pengajuan Top Up Anda
                  </div>
                  <div className="divide-y divide-slate-200">
                    {myTopupRequests.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between py-2 text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-900">{r.packageName}</span>{' '}
                          <span className="text-amber-700 font-mono-tabular">
                            (+{r.coins} Koin)
                          </span>
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            r.status === 'pending'
                              ? 'bg-amber-100 text-amber-900'
                              : r.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {r.status === 'pending'
                            ? 'Menunggu Admin'
                            : r.status === 'approved'
                              ? 'Disetujui'
                              : 'Ditolak'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filtered.map((item) => {
                const CategoryIcon =
                  item.category === 'tips'
                    ? item.id.includes('pergaulan')
                      ? Users
                      : Lightbulb
                    : item.category === 'knowledge'
                      ? BookOpen
                      : ShoppingBag;

                const catLabel =
                  item.category === 'tips'
                    ? 'Tips & Motivasi'
                    : item.category === 'knowledge'
                      ? 'Ilmu Pengetahuan'
                      : 'Kebutuhan Game';

                const catBg =
                  item.category === 'tips'
                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                    : item.category === 'knowledge'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200';

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                      item.owned
                        ? 'border-emerald-300 bg-emerald-50/40'
                        : 'border-slate-200 bg-white hover:border-amber-300'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-extrabold ${catBg}`}
                        >
                          <CategoryIcon className="h-3.5 w-3.5" />
                          {catLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-700 tabular-nums">
                          <Coins className="h-3.5 w-3.5 text-amber-500" />
                          {item.costCoins} Koin
                        </span>
                      </div>
                      <h3 className="text-sm font-extrabold text-slate-900">{item.name}</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>
                    </div>

                    <div className="mt-4 flex items-center justify-end gap-2">
                      {item.owned ? (
                        item.effectType === 'unlock_card' ? (
                          <button
                            type="button"
                            onClick={() => setReadingItem(item)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            <span>Baca Tips &amp; Ilmu</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-100 px-3 py-1.5 text-xs font-extrabold text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Sudah Dimiliki
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={buyingId === item.id || user.coins < item.costCoins}
                          onClick={() => handleBuy(item)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-45 cursor-pointer"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          <span>
                            {buyingId === item.id
                              ? 'Memproses...'
                              : user.coins < item.costCoins
                                ? 'Koin Kurang'
                                : 'Beli Sekarang'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
