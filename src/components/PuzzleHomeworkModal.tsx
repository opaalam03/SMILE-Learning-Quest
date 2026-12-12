import { useState } from 'react';
import { BookOpen, CheckCircle2, Coins, KeyRound, Map, Sparkles, X, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { shuffleOptionsRandom } from '../lib/shuffle';
import type { UserProfile } from '../types/game';

interface PuzzleHomeworkModalProps {
  user: UserProfile;
  islandSlug: string;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

export function PuzzleHomeworkModal({
  user,
  islandSlug,
  onClose,
  onUpdated,
}: PuzzleHomeworkModalProps) {
  const [tab, setTab] = useState<'homework' | 'map_puzzle'>('homework');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    explanation: string;
    xpAwarded: number;
    coinsAwarded: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const islandKeyPrefix = `key_${islandSlug}_`;
  const islandKeysCount = (user.collectedKeys || []).filter((k) =>
    k.startsWith(islandKeyPrefix),
  ).length;
  const totalKeysCount = (user.collectedKeys || []).length;

  const homeworkPrompt = {
    question:
      'Kamu menemukan daftar tugas Pekerjaan Rumah (PR) di Perpustakaan: "Siswa harus menyeberang dengan aman di zona sekolah, memverifikasi kabar berantai sebelum membagikan, serta menyisihkan waktu belajar 25 menit". Manakah ringkasan tindakan paling tepat?',
    options: [
      'Mematuhi aturan lalu lintas/helm, cek fakta berita di sumber resmi, dan membuat jadwal belajar teratur bebas distraksi.',
      'Menyebarkan berita viral secepatnya tanpa membaca isi agar menjadi yang tercepat di grup kelas.',
      'Menyelesaikan tugas sekolah dengan menyalin seluruh pekerjaan teman tanpa membaca.',
      'Mengendarai kendaraan secepat mungkin di area ramai tanpa memperhatikan pejalan kaki.',
    ],
  };

  const mapPuzzlePrompt = {
    question:
      'Teka-Teki Kunci Peta Kepulauan: Peta utama menghubungkan 3 lokasi strategis agar penjelajah tidak tersesat — Perpustakaan (Utara-Timur), Rumah Sakit (Barat-Selatan), dan Menara Lompat (Selatan). Berdasarkan petunjuk kunci peta, manakah kombinasi rute penyelamatan teraman saat nyawa tinggal 1 Hati?',
    options: [
      'Melompat lagi dari puncak Menara Lompat tanpa melihat tempat mendarat.',
      'Menuju Rumah Sakit terlebih dahulu untuk memulihkan fisik (5/5 Hati), lalu ke Perpustakaan membuka catatan peta & belajar.',
      'Berlari ke tepi laut terdalam tanpa menyiapkan perlengkapan apa pun.',
      'Mengabaikan papan petunjuk dan menebak jawaban tanpa membaca.',
    ],
  };

  const [shuffledByTab] = useState(() => ({
    homework: shuffleOptionsRandom(homeworkPrompt.options, 0),
    map_puzzle: shuffleOptionsRandom(mapPuzzlePrompt.options, 1),
  }));

  const activeData = tab === 'homework' ? homeworkPrompt : mapPuzzlePrompt;
  const activeShuffled = shuffledByTab[tab];
  const canSolvePuzzle = tab === 'homework' || totalKeysCount >= 1;

  const handleTabSwitch = (nextTab: 'homework' | 'map_puzzle') => {
    setTab(nextTab);
    setSelectedIdx(null);
    setFeedback(null);
    setError(null);
  };

  const handleSubmit = async () => {
    if (selectedIdx === null || !canSolvePuzzle) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        isCorrect: boolean;
        explanation: string;
        xpAwarded: number;
        coinsAwarded: number;
        user: UserProfile;
      }>('/api/homework/complete', {
        method: 'POST',
        body: JSON.stringify({
          missionType: tab,
          selectedIndex: activeShuffled.mapToOriginal[selectedIdx],
        }),
      });
      setFeedback({
        isCorrect: res.isCorrect,
        explanation: res.explanation,
        xpAwarded: res.xpAwarded,
        coinsAwarded: res.coinsAwarded,
      });
      if (res.isCorrect) {
        onUpdated(res.user);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim jawaban misi perpustakaan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-blue-800 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <BookOpen className="h-5 w-5 text-yellow-300" />
            </div>
            <div>
              <div className="text-xs font-semibold text-yellow-300">
                Perpustakaan &amp; Eksplorasi Kunci Rahasia
              </div>
              <h2 className="text-lg font-extrabold">Misi PR &amp; Teka-Teki Kunci Peta</h2>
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

        <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-3 gap-2">
          <button
            type="button"
            onClick={() => handleTabSwitch('homework')}
            className={`inline-flex items-center gap-2 rounded-t-xl px-4 py-2.5 text-xs font-extrabold cursor-pointer border-b-2 ${
              tab === 'homework'
                ? 'border-blue-700 bg-white text-blue-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span>Misi Pekerjaan Rumah (PR)</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('map_puzzle')}
            className={`inline-flex items-center gap-2 rounded-t-xl px-4 py-2.5 text-xs font-extrabold cursor-pointer border-b-2 ${
              tab === 'map_puzzle'
                ? 'border-amber-600 bg-white text-amber-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Map className="h-4 w-4" />
            <span>Teka-Teki Kunci Peta ({totalKeysCount} Kunci)</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {tab === 'map_puzzle' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-extrabold text-amber-950">
                <span className="flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-amber-700" />
                  Koleksi Kunci Peta Pulau Ini: {islandKeysCount} / 3 (Total: {totalKeysCount} Kunci)
                </span>
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                Kunci Peta tersebar di 3 tempat: <strong>(1) Puncak Menara Lompat Bertingkat</strong>,{' '}
                <strong>(2) Samping Gedung Perpustakaan</strong>, dan{' '}
                <strong>(3) Taman Pohon Kelapa Timur</strong>. Minimal temukan 1 kunci untuk
                membuka teka-teki peta!
              </p>
            </div>
          )}

          {!canSolvePuzzle ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center space-y-2">
              <KeyRound className="h-8 w-8 text-amber-600 mx-auto" />
              <div className="text-sm font-extrabold text-slate-900">
                Belum Ada Kunci Peta yang Ditemukan
              </div>
              <p className="text-xs text-slate-600">
                Jelajahi pulau, lompati Menara Bertingkat, atau periksa area sekitar Perpustakaan
                dan Taman Timur untuk mengambil kunci emas pertamamu!
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm font-bold text-slate-900 leading-relaxed">
                {activeData.question}
              </p>

              <div className="space-y-2">
                {activeShuffled.options.map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={Boolean(feedback?.isCorrect)}
                    onClick={() => setSelectedIdx(idx)}
                    className={`flex w-full items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition-colors cursor-pointer ${
                      selectedIdx === idx
                        ? 'border-blue-700 bg-blue-50 font-semibold text-blue-950'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-bold text-blue-700">{['A', 'B', 'C', 'D'][idx]}.</span>
                    <span>{opt}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-xl border p-4 space-y-1.5 ${
                feedback.isCorrect
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5">
                  {feedback.isCorrect ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-600" />
                  )}
                  {feedback.isCorrect ? 'Berhasil! (+1 Hati Dipulihkan)' : 'Coba Periksa Kembali'}
                </span>
                {feedback.xpAwarded > 0 && (
                  <span className="flex items-center gap-2 tabular-nums">
                    <Sparkles className="h-3.5 w-3.5 text-blue-700" />+{feedback.xpAwarded} XP
                    <Coins className="h-3.5 w-3.5 text-amber-600" />+{feedback.coinsAwarded}
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed">{feedback.explanation}</p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Tutup
            </button>
            {canSolvePuzzle && !feedback?.isCorrect && (
              <button
                type="button"
                disabled={submitting || selectedIdx === null}
                onClick={handleSubmit}
                className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Memeriksa...' : 'Kirim Jawaban'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
