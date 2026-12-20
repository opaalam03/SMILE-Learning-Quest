import { useState } from 'react';
import { CheckCircle2, Heart, HeartPulse, ShieldCheck, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types/game';

interface HospitalModalProps {
  user: UserProfile;
  displayHearts?: number;
  onClose: () => void;
  onUpdated: (user: UserProfile, healedHearts?: number) => void;
  onOpenQuiz?: () => void;
}

function formatHeartsValue(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1).replace('.', ',');
}

export function HospitalModal({
  user,
  displayHearts,
  onClose,
  onUpdated,
  onOpenQuiz,
}: HospitalModalProps) {
  const [healing, setHealing] = useState(false);
  const [healedMessage, setHealedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hearts = typeof displayHearts === 'number' ? displayHearts : (user.hearts ?? 5);
  const maxHearts = user.maxHearts ?? 5;

  const handleHeal = async () => {
    setHealing(true);
    setError(null);
    try {
      const res = await apiFetch<{
        healed: boolean;
        xpBonus: number;
        hearts?: number;
        user: UserProfile;
      }>('/api/me/hearts/heal', {
        method: 'POST',
        body: JSON.stringify({ source: 'hospital' }),
      });
      const nextHearts = typeof res.hearts === 'number' ? res.hearts : (res.user.hearts ?? maxHearts);
      onUpdated(res.user, nextHearts);
      setHealedMessage(
        res.xpBonus > 0
          ? `Kesehatan pulih penuh (${formatHeartsValue(nextHearts)}/${res.user.maxHearts ?? maxHearts} Hati)! Kamu juga mendapat +${res.xpBonus} XP hidup sehat.`
          : `Kondisi fisikmu sudah prima (${formatHeartsValue(nextHearts)}/${res.user.maxHearts ?? maxHearts} Hati)! Terus jaga kebugaran dan jawab soal dengan teliti.`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghubungi layanan Pos Medis.');
    } finally {
      setHealing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-rose-700 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <HeartPulse className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-xs font-semibold text-rose-200">Layanan Kesehatan Sekolah</div>
              <h2 className="text-lg font-extrabold">Rumah Sakit &amp; Pos Medis</h2>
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
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rose-900">Status Nyawa (Hati) Saat Ini</span>
              <span className="text-sm font-extrabold text-rose-700 tabular-nums">
                {formatHeartsValue(hearts)} / {maxHearts} Hati
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              {Array.from({ length: maxHearts }).map((_, idx) => {
                const isFull = hearts >= idx + 1;
                const isHalf = !isFull && hearts >= idx + 0.5;
                return (
                  <span key={idx} className="relative inline-flex h-7 w-7 items-center justify-center">
                    <Heart
                      className={`h-7 w-7 transition-transform ${
                        isFull ? 'fill-rose-600 text-rose-600 scale-100' : 'text-rose-200 scale-95'
                      }`}
                    />
                    {isHalf && (
                      <span className="pointer-events-none absolute inset-y-0 left-0 w-1/2 overflow-hidden">
                        <Heart className="h-7 w-7 fill-rose-600 text-rose-600 scale-95" />
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
            <p className="mt-2.5 text-xs text-rose-800 leading-relaxed">
              <strong>Aturan Hati:</strong> Jawaban salah mengurangi <strong>-0,5 Hati</strong>, jatuh
              dari ketinggian mengurangi <strong>-1 Hati</strong>, setiap misi selesai menambah{' '}
              <strong>+1 Hati utuh</strong>, dan berkunjung ke <strong>UKS</strong> atau{' '}
              <strong>Rumah Sakit</strong> mengisi penuh Hati ({maxHearts}/{maxHearts}). Pertahankan
              Hati penuh untuk bonus <strong>+10 XP Sehat</strong> di setiap pos baru!
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              <span>Edukasi Hidup Sehat (Healthy Habits)</span>
            </div>
            <ul className="list-disc pl-5 text-xs text-emerald-900 space-y-1.5 leading-relaxed">
              <li>
                <strong>Gizi Seimbang (MBG):</strong> Konsumsi karbohidrat, protein, sayur, buah, dan
                air putih cukup agar energi stabil sepanjang hari.
              </li>
              <li>
                <strong>Tidur Berkualitas:</strong> Siswa SMP dianjurkan tidur 8–9 jam setiap malam
                supaya daya ingat dan konsentrasi terjaga.
              </li>
              <li>
                <strong>Jauhi Zat Berbahaya:</strong> Tolak tegas rokok, vape, minuman keras, dan
                narkoba demi masa depan yang sehat dan cemerlang.
              </li>
            </ul>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {healedMessage && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>{healedMessage}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Kembali Menjelajah
            </button>
            {onOpenQuiz && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQuiz();
                }}
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
              >
                Jawab Kuis P3K (+XP &amp; Koin)
              </button>
            )}
            <button
              type="button"
              disabled={healing}
              onClick={handleHeal}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              <span>
                {healing
                  ? 'Memulihkan...'
                  : hearts < maxHearts
                    ? 'Pulihkan Fisik (Isi Penuh Hati)'
                    : 'Cek Kesehatan Rutin'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
