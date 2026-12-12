import { useState } from 'react';
import { CheckCircle2, Coins, Heart, Recycle, Sparkles, Trash2, X, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { shuffleOptionsRandom } from '../lib/shuffle';
import type { UserProfile } from '../types/game';

export interface CarriedTrashItem {
  id: string;
  label: string;
  category: 'Organik' | 'Anorganik' | 'Kertas';
}

interface TrashCleanupModalProps {
  carriedTrash: CarriedTrashItem[];
  onClose: () => void;
  onCleanupSuccess: (user: UserProfile, cleanedCount: number) => void;
}

const SORTING_OPTIONS = [
  'Daun kering masuk Tong Hijau (Organik), botol plastik & kaleng ke Tong Kuning (Anorganik), dan kertas/kardus ke Tong Biru.',
  'Campurkan botol plastik, daun kering, dan kaleng ke dalam satu tong yang sama agar lebih cepat.',
  'Buang sisa bungkus jajan ke laut atau pasir pantai agar tidak terlihat di taman pulau.',
  'Kertas dan kardus dibuang ke Tong Hijau agar cepat terurai bersama plastik.',
];

export function TrashCleanupModal({
  carriedTrash,
  onClose,
  onCleanupSuccess,
}: TrashCleanupModalProps) {
  const [shuffledSorting] = useState(() => shuffleOptionsRandom(SORTING_OPTIONS, 0));
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    isCorrect: boolean;
    explanation: string;
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  const handleSubmit = async () => {
    if (carriedTrash.length === 0 || selectedIndex === null) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        isCorrect: boolean;
        cleanedCount?: number;
        explanation: string;
        xpAwarded: number;
        coinsAwarded: number;
        heartBonus: number;
        user: UserProfile;
      }>('/api/cleanup/complete', {
        method: 'POST',
        body: JSON.stringify({
          trashItems: carriedTrash.map((t) => t.id),
          selectedIndex: shuffledSorting.mapToOriginal[selectedIndex],
        }),
      });

      setResult({
        isCorrect: res.isCorrect,
        explanation: res.explanation,
        xpAwarded: res.xpAwarded,
        coinsAwarded: res.coinsAwarded,
        heartBonus: res.heartBonus,
      });

      if (res.isCorrect) {
        onCleanupSuccess(res.user, carriedTrash.length);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses pembuangan sampah.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-emerald-800 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <Recycle className="h-6 w-6 text-yellow-300" />
            <div>
              <div className="text-xs font-semibold text-emerald-200">
                Aksi Peduli Lingkungan Pulau
              </div>
              <h2 className="text-lg font-extrabold">Stasiun Tong Sampah Pilah</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {result?.isCorrect ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5 text-center space-y-2">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <h3 className="text-base font-extrabold text-emerald-950">
                  Pulau Bersih, Belajar Nyaman!
                </h3>
                <p className="text-xs text-emerald-900 leading-relaxed">{result.explanation}</p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-xs font-extrabold">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-white">
                    <Sparkles className="h-3.5 w-3.5" />+{result.xpAwarded} XP
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 text-slate-950">
                    <Coins className="h-3.5 w-3.5" />+{result.coinsAwarded} Koin
                  </span>
                  {result.heartBonus > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 text-white">
                      <Heart className="h-3.5 w-3.5 fill-white" />+{result.heartBonus} Hati
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-slate-900 py-3 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer"
              >
                Kembali Menjelajahi Pulau
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                    <Trash2 className="h-4 w-4 text-emerald-700" />
                    <span>Sampah di Tasmu ({carriedTrash.length}/5)</span>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700">
                    Buang minimal 3 sampah untuk +1 Hati!
                  </span>
                </div>

                {carriedTrash.length === 0 ? (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Tas sampahmu masih kosong. Jalan mengelilingi taman pulau dan sentuh botol
                    plastik, kaleng, daun kering, atau kertas bekas yang berserakan untuk
                    memungutnya!
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {carriedTrash.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs"
                      >
                        <span className="font-bold text-slate-900">{item.label}</span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${
                            item.category === 'Organik'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.category === 'Anorganik'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {item.category}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {carriedTrash.length > 0 && (
                <div className="space-y-3">
                  <div className="text-xs font-extrabold text-slate-900">
                    Konfirmasi Pemilahan Sampah Sebelum Membuang:
                  </div>
                  <div className="space-y-2">
                    {shuffledSorting.options.map((opt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setSelectedIndex(idx);
                          setResult(null);
                        }}
                        className={`w-full rounded-xl border p-3 text-left text-xs leading-relaxed transition-colors cursor-pointer ${
                          selectedIndex === idx
                            ? 'border-emerald-600 bg-emerald-50 font-bold text-emerald-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>

                  {result && !result.isCorrect && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                      <XCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>{result.explanation}</span>
                    </div>
                  )}

                  {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={selectedIndex === null || submitting}
                    onClick={handleSubmit}
                    className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    {submitting
                      ? 'Menyimpan...'
                      : `Buang & Pilah ${carriedTrash.length} Sampah (+${carriedTrash.length * 10 + 15} XP)`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
