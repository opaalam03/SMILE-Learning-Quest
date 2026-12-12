import { useCallback, useMemo, useState } from 'react';
import { Award, CheckCircle2, Coins, RefreshCw, ShoppingBag, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types/game';

interface SmartMarketModalProps {
  islandName: string;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

interface MarketItem {
  id: string;
  name: string;
  price: number;
  category: 'Kebutuhan' | 'Keinginan';
  note: string;
}

interface MarketScenario {
  title: string;
  mission: string;
  budget: number;
  minSavings: number;
  items: MarketItem[];
}

const SCENARIOS: MarketScenario[] = [
  {
    title: 'Misi 1: Bekal Sekolah & Menabung',
    mission: 'Pilih 2 barang Kebutuhan Pokok untuk sekolah dan sisakan minimal Rp5.000 untuk ditabung.',
    budget: 20000,
    minSavings: 5000,
    items: [
      { id: 'buku', name: 'Buku Tulis Sekolah', price: 6000, category: 'Kebutuhan', note: 'Untuk mencatat pelajaran' },
      { id: 'nasi', name: 'Nasi & Lauk Sehat', price: 8000, category: 'Kebutuhan', note: 'Energi belajar sepanjang hari' },
      { id: 'gantungan', name: 'Gantungan Tas Mainan', price: 11000, category: 'Keinginan', note: 'Hiasan tas tambahan' },
      { id: 'soda', name: 'Minuman Soda Manis', price: 7000, category: 'Keinginan', note: 'Kurang sehat untuk harian' },
    ],
  },
  {
    title: 'Misi 2: Alat Kebersihan Kelas',
    mission: 'Pilih 2 barang Kebutuhan Pokok untuk piket kelas dan sisakan tabungan minimal Rp6.000.',
    budget: 25000,
    minSavings: 6000,
    items: [
      { id: 'sapu', name: 'Sapu Lidi Taman', price: 9000, category: 'Kebutuhan', note: 'Membersihkan halaman sekolah' },
      { id: 'lap', name: 'Kain Lap & Sabun', price: 8000, category: 'Kebutuhan', note: 'Membersihkan meja kelas' },
      { id: 'stiker', name: 'Paket Stiker Koleksi', price: 10000, category: 'Keinginan', note: 'Koleksi hobi pribadi' },
      { id: 'komik', name: 'Komik Edisi Spesial', price: 14000, category: 'Keinginan', note: 'Bacaan hiburan berbayar' },
    ],
  },
  {
    title: 'Misi 3: Siap Hadapi Musim Hujan',
    mission: 'Pilih 2 barang Kebutuhan Pokok saat hujan dan sisakan tabungan minimal Rp7.000.',
    budget: 30000,
    minSavings: 7000,
    items: [
      { id: 'jas', name: 'Jas Hujan Lipat', price: 12000, category: 'Kebutuhan', note: 'Melindungi dari hujan saat berangkat' },
      { id: 'tumbler', name: 'Botol Minum Isi Ulang', price: 10000, category: 'Kebutuhan', note: 'Hemat biaya dan kurangi plastik' },
      { id: 'kacamata', name: 'Kacamata Warna Mainan', price: 11000, category: 'Keinginan', note: 'Aksesori gaya semata' },
      { id: 'permen', name: 'Paket Permen Impor', price: 9000, category: 'Keinginan', note: 'Camilan manis berlebih' },
    ],
  },
];

function formatRp(amount: number): string {
  return `Rp${amount.toLocaleString('id-ID')}`;
}

export function SmartMarketModal({ islandName, onClose, onUpdated }: SmartMarketModalProps) {
  const [roundIdx, setRoundIdx] = useState(0);
  const [step, setStep] = useState<'BASKET' | 'CHANGE' | 'SUMMARY'>('BASKET');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [roundsPassed, setRoundsPassed] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reward, setReward] = useState<{
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  const scenario = SCENARIOS[roundIdx];
  const selectedItems = scenario.items.filter((i) => selectedIds.includes(i.id));
  const totalSpend = selectedItems.reduce((sum, i) => sum + i.price, 0);
  const remainingMoney = scenario.budget - totalSpend;

  const changeOptions = useMemo(() => {
    const exact = scenario.budget - totalSpend;
    const alt1 = Math.max(1000, exact - 2000);
    const alt2 = exact + 3000;
    const list = [exact, alt1, alt2];
    // deterministic shuffle per round
    return list.sort((a, b) => ((a + roundIdx * 1000) % 7000) - ((b + roundIdx * 1000) % 7000));
  }, [scenario.budget, totalSpend, roundIdx]);

  const toggleItem = (id: string) => {
    setFeedback(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleCheckoutBasket = () => {
    if (selectedItems.length !== 2) {
      setFeedback('Pilih tepat 2 barang sebelum menuju kasir.');
      return;
    }
    const allNeeds = selectedItems.every((i) => i.category === 'Kebutuhan');
    if (!allNeeds) {
      setFeedback('Masih ada barang "Keinginan" di keranjang! Utamakan 2 barang "Kebutuhan".');
      return;
    }
    if (remainingMoney < scenario.minSavings) {
      setFeedback(`Sisa uang harus minimal ${formatRp(scenario.minSavings)} agar bisa ditabung.`);
      return;
    }
    setFeedback(null);
    setStep('CHANGE');
  };

  const submitAllRounds = useCallback(
    async (passedCount: number) => {
      setSubmitting(true);
      try {
        const res = await apiFetch<{
          xpAwarded: number;
          coinsAwarded: number;
          heartBonus: number;
          user: UserProfile;
        }>('/api/minigame/complete', {
          method: 'POST',
          body: JSON.stringify({ gameType: 'market', score: passedCount }),
        });
        setReward({
          xpAwarded: res.xpAwarded,
          coinsAwarded: res.coinsAwarded,
          heartBonus: res.heartBonus,
        });
        onUpdated(res.user);
      } catch {
        setReward({ xpAwarded: 55, coinsAwarded: 30, heartBonus: 0 });
      } finally {
        setSubmitting(false);
      }
    },
    [onUpdated],
  );

  const handleAnswerChange = (chosenAmount: number) => {
    const exact = scenario.budget - totalSpend;
    if (chosenAmount !== exact) {
      setFeedback(`Hitungan kembalian belum tepat. Coba hitung: ${formatRp(scenario.budget)} - ${formatRp(totalSpend)}.`);
      return;
    }

    const nextPassed = roundsPassed + 1;
    setRoundsPassed(nextPassed);
    setFeedback(null);

    if (roundIdx + 1 >= SCENARIOS.length) {
      setStep('SUMMARY');
      submitAllRounds(nextPassed);
    } else {
      setRoundIdx((r) => r + 1);
      setSelectedIds([]);
      setStep('BASKET');
    }
  };

  const resetGame = () => {
    setRoundIdx(0);
    setStep('BASKET');
    setSelectedIds([]);
    setRoundsPassed(0);
    setFeedback(null);
    setReward(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-amber-700 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <ShoppingBag className="h-6 w-6 text-yellow-200 shrink-0" />
            <div>
              <div className="text-xs font-medium text-amber-100">
                Literasi Finansial · {islandName}
              </div>
              <h2 className="text-lg font-extrabold">Pasar Pulau &amp; Belanja Cerdas</h2>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm font-bold text-yellow-200 tabular-nums">
              Misi {Math.min(roundIdx + 1, SCENARIOS.length)}/{SCENARIOS.length}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
              aria-label="Tutup"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {step === 'SUMMARY' ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <Award className="h-9 w-9 text-amber-500 shrink-0" />
                <div>
                  <div className="text-base font-extrabold text-emerald-950">
                    Belanja Cerdas &amp; Menabung Berhasil!
                  </div>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    Kamu berhasil membedakan Kebutuhan Pokok vs Keinginan dan menghitung kembalian dengan tepat pada seluruh {roundsPassed} misi.
                  </p>
                </div>
              </div>

              {submitting ? (
                <div className="text-center text-xs font-semibold text-slate-500 py-2">
                  Menyimpan hadiah belanja cerdas...
                </div>
              ) : reward ? (
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                    <div className="text-[11px] font-bold text-blue-700">Hadiah XP</div>
                    <div className="mt-1 text-lg font-extrabold text-blue-900 tabular-nums">
                      +{reward.xpAwarded}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <div className="text-[11px] font-bold text-amber-700">Hadiah Koin</div>
                    <div className="mt-1 text-lg font-extrabold text-amber-900 tabular-nums">
                      +{reward.coinsAwarded}
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                    <div className="text-[11px] font-bold text-rose-700">Bonus Hati</div>
                    <div className="mt-1 text-lg font-extrabold text-rose-900 tabular-nums">
                      +{reward.heartBonus}
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={resetGame}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Main Lagi</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-amber-700 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-amber-800 cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : step === 'BASKET' ? (
            <>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1.5">
                <div className="text-sm font-extrabold text-slate-900">{scenario.title}</div>
                <p className="text-xs text-slate-700">{scenario.mission}</p>
                <div className="pt-1 flex flex-wrap items-center gap-3 text-xs font-bold text-slate-800 tabular-nums">
                  <span>Uang Saku: {formatRp(scenario.budget)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Target Tabungan: Min. {formatRp(scenario.minSavings)}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {scenario.items.map((item) => {
                  const chosen = selectedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleItem(item.id)}
                      className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                        chosen
                          ? 'border-emerald-600 bg-emerald-50'
                          : 'border-slate-200 bg-white hover:border-amber-400'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
                          <span className={item.category === 'Kebutuhan' ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                            {item.category}
                          </span>
                          {chosen && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                        </div>
                        <div className="mt-1 text-sm font-extrabold text-slate-900">{item.name}</div>
                        <p className="mt-0.5 text-xs text-slate-600">{item.note}</p>
                      </div>
                      <div className="mt-3 text-sm font-extrabold text-slate-900 font-mono-tabular">
                        {formatRp(item.price)}
                      </div>
                    </button>
                  );
                })}
              </div>

              {feedback && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800">
                  {feedback}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="text-xs text-slate-700 space-y-0.5 tabular-nums">
                  <div>
                    Keranjang ({selectedItems.length}/2): <strong>{formatRp(totalSpend)}</strong>
                  </div>
                  <div className={remainingMoney >= scenario.minSavings ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                    Sisa untuk Tabungan: {formatRp(remainingMoney)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCheckoutBasket}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-amber-700 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Coins className="h-4 w-4" />
                  <span>Bayar di Kasir</span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-500">Langkah Kasir · Hitung Kembalian</div>
                <div className="text-base font-extrabold text-slate-900">
                  Kamu membayar dengan {formatRp(scenario.budget)} untuk total belanja {formatRp(totalSpend)}.
                </div>
                <p className="text-xs text-slate-700">
                  Berapakah uang kembalian (tabungan) yang harus kamu terima?
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {changeOptions.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleAnswerChange(opt)}
                    className="min-h-[52px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-extrabold text-slate-900 font-mono-tabular hover:border-emerald-600 hover:bg-emerald-50 cursor-pointer"
                  >
                    {formatRp(opt)}
                  </button>
                ))}
              </div>

              {feedback && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800">
                  {feedback}
                </div>
              )}

              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setStep('BASKET');
                  }}
                  className="text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  ← Kembali ubah keranjang
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
