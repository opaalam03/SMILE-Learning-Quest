import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Compass,
  Flame,
  Heart,
  HeartHandshake,
  HeartPulse,
  Lightbulb,
  PhoneCall,
  Shield,
  Sparkles,
  Stethoscope,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types/game';
import { playSuccessSound } from '../utils/soundEffects';

export type CivicStationType = 'fire' | 'police' | 'hospital' | 'uks' | 'pmr' | 'pramuka' | 'lighthouse';

interface CivicQuestion {
  id: string;
  topic: string;
  prompt: string;
  options: string[];
}

interface CivicBuildingQuizModalProps {
  station: CivicStationType;
  soundEnabled?: boolean;
  onStationSolved?: (station: CivicStationType) => void;
  onWrongAnswer?: (reason?: string) => void;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

export function CivicBuildingQuizModal({
  station,
  soundEnabled = true,
  onStationSolved,
  onWrongAnswer,
  onClose,
  onUpdated,
}: CivicBuildingQuizModalProps) {
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [questions, setQuestions] = useState<CivicQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [correctTotal, setCorrectTotal] = useState(0);
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    correctIndex: number;
    explanation: string;
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<{
      station: CivicStationType;
      title: string;
      subtitle: string;
      questions: CivicQuestion[];
    }>(`/api/civic/questions?station=${station}`)
      .then((res) => {
        if (!active) return;
        const nextQuestions = Array.isArray(res?.questions) ? res.questions : [];
        setTitle(typeof res?.title === 'string' ? res.title : '');
        setSubtitle(typeof res?.subtitle === 'string' ? res.subtitle : '');
        setQuestions(nextQuestions);
        setCurrentIdx(0);
        setSelectedIdx(null);
        setFeedback(null);
        setCorrectTotal(0);
        if (nextQuestions.length === 0) {
          setError('Pertanyaan gedung belum tersedia saat ini. Silakan coba lagi.');
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setQuestions([]);
        setError(err instanceof Error ? err.message : 'Gagal memuat pertanyaan gedung.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [station]);

  const safeQuestions = Array.isArray(questions) ? questions : [];
  const currentQuestion = safeQuestions[currentIdx];

  const headerColor =
    station === 'fire'
      ? 'bg-red-700'
      : station === 'police'
        ? 'bg-blue-800'
        : station === 'uks'
          ? 'bg-emerald-700'
          : station === 'pmr'
            ? 'bg-rose-700'
            : station === 'pramuka'
              ? 'bg-amber-800'
              : station === 'lighthouse'
                ? 'bg-red-800'
                : 'bg-rose-700';

  const HeaderIcon =
    station === 'fire'
      ? Flame
      : station === 'police'
        ? Shield
        : station === 'uks'
          ? Stethoscope
          : station === 'pmr'
            ? HeartHandshake
            : station === 'pramuka'
              ? Compass
              : station === 'lighthouse'
                ? Lightbulb
                : HeartPulse;

  const boxStyle =
    station === 'fire'
      ? 'border-red-200 bg-red-50'
      : station === 'police'
        ? 'border-blue-200 bg-blue-50'
        : station === 'uks'
          ? 'border-emerald-200 bg-emerald-50'
          : station === 'pramuka' || station === 'lighthouse'
            ? 'border-amber-200 bg-amber-50'
            : 'border-rose-200 bg-rose-50';

  const emergencyLabel =
    station === 'fire'
      ? 'Darurat: 112 / 113'
      : station === 'police'
        ? 'Darurat: 110 / 112'
        : station === 'uks'
          ? 'Trias UKS · Kesehatan Sekolah'
          : station === 'pmr'
            ? 'Tri Bakti PMR · Darurat 118'
            : station === 'pramuka'
              ? 'Dasa Darma · Siaga Tangguh'
              : station === 'lighthouse'
                ? 'Navigasi Laut · Menara Suar'
                : 'Darurat: 118 / 119';

  const quickTips =
    station === 'fire'
      ? [
          'Api minyak wajan: tutup rapat dengan tutup panci/kain basah, JANGAN disiram air.',
          'Api listrik: matikan MCB utama dahulu dan pakai APAR CO2/Serbuk Kering.',
          'Gempa/kebakaran: gunakan tangga darurat, merunduk di bawah asap, hubungi 112 / 113.',
        ]
      : station === 'police'
        ? [
            'Tertib lalu lintas: pakai helm SNI, patuhi rambu, dan menyeberang di zebra cross.',
            'Anti-narkoba & rokok: berani berkata TIDAK pada zat adiktif dan lapor guru/orang tua.',
            'Cegah kejahatan & hoaks: jaga data pribadi, cek kebenaran berita, hindari perundungan.',
          ]
        : station === 'uks'
          ? [
              'Trias UKS meliputi Pendidikan Kesehatan, Pelayanan Kesehatan, dan Pembinaan Lingkungan Sehat.',
              'Cuci tangan pakai sabun 6 langkah sebelum makan dan setelah beraktivitas di lapangan.',
              'Jika teman pingsan saat upacara: bawa ke tempat teduh, longgarkan kerah/ikat pinggang, dan beri ruang bernapas.',
            ]
          : station === 'pmr'
            ? [
                'Tri Bakti PMR: meningkatkan keterampilan hidup sehat, berkarya & berbakti di masyarakat, serta mempererat persahabatan.',
                'Luka lecet ringan: cuci dengan air bersih mengalir sebelum diberi antiseptik.',
                'Dugaan patah tulang: lakukan pembidaian yang melewati dua sendi di dekat area cedera.',
              ]
            : station === 'pramuka'
              ? [
                  'Lambang Gerakan Pramuka adalah Tunas Kelapa: berguna bagi sesama, tangguh, dan berakar kuat.',
                  'Simpul Mati dipakai menyambung dua tali sama besar dan mengakhiri ikatan tandu P3K.',
                  'Prinsip alam terbuka: bawa kembali semua sampahmu, patuhi arah kompas, dan hormati alam.',
                ]
              : station === 'lighthouse'
                ? [
                    'Jawab benar minimal 1 soal di sini untuk membuka gerbang tangga spiral menuju puncak mercusuar.',
                    'Mercusuar memancarkan berkas Lensa Fresnel agar kapal menghindari batu karang di malam hari & kabut.',
                    'Saat memanjat menara tinggi, tetap berjalan mengikuti anak tangga & berhati-hati di balkon pengaman.',
                  ]
                : [
                    'Luka bakar ringan: aliri air bersih sejuk 10–20 menit, jangan dioles pasta gigi.',
                    'Mimisan: condongkan kepala sedikit ke depan dan pencet cuping hidung 10 menit.',
                    'Jaga daya tahan tubuh dengan gizi seimbang MBG & tidur 8–9 jam per malam.',
                  ];

  const handleSubmit = async () => {
    if (!currentQuestion || selectedIdx === null) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        isCorrect: boolean;
        correctIndex: number;
        explanation: string;
        xpAwarded: number;
        coinsAwarded: number;
        heartBonus: number;
        user: UserProfile;
      }>('/api/civic/submit', {
        method: 'POST',
        body: JSON.stringify({
          station,
          questionId: currentQuestion.id,
          selectedIndex: selectedIdx,
        }),
      });
      setFeedback(res);
      if (res.isCorrect) {
        setCorrectTotal((c) => c + 1);
        onStationSolved?.(station);
        playSuccessSound(soundEnabled);
      } else {
        onWrongAnswer?.(title || `Pos ${station.toUpperCase()}`);
      }
      onUpdated(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim jawaban.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    setFeedback(null);
    setSelectedIdx(null);
    setCurrentIdx((idx) => idx + 1);
  };

  const isCompletedAll = safeQuestions.length > 0 && currentIdx >= safeQuestions.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className={`flex items-center justify-between px-6 py-4 text-white ${headerColor}`}>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <HeaderIcon className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white/80">
                Misi Edukasi Layanan Masyarakat
              </div>
              <h2 className="text-lg font-extrabold">{title || 'Pos Layanan Pulau'}</h2>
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
          {subtitle && (
            <p className="text-xs font-medium text-slate-600 leading-relaxed">{subtitle}</p>
          )}

          {/* Ringkasan Panduan Singkat Gedung */}
          <div className={`rounded-xl border p-4 space-y-2 ${boxStyle}`}>
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-900">
              <span>Bekal Pengetahuan di Gedung Ini</span>
              <span className="inline-flex items-center gap-1 text-slate-700">
                <PhoneCall className="h-3.5 w-3.5" />
                {emergencyLabel}
              </span>
            </div>
            <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
              {quickTips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          </div>

          {station === 'lighthouse' && correctTotal > 0 && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
              Tangga Mercusuar Terbuka! Tutup jendela ini atau selesaikan sisa soal, lalu panjat tangga spiral ke balkon puncak.
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-sm font-semibold text-slate-500">
              Memuat pertanyaan keselamatan...
            </div>
          ) : isCompletedAll ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <h3 className="text-base font-extrabold text-emerald-950">
                Semua Pertanyaan Selesai!
              </h3>
              <p className="text-xs text-emerald-800">
                Kamu menjawab benar <strong>{correctTotal}</strong> dari{' '}
                <strong>{safeQuestions.length}</strong> skenario keselamatan di gedung ini.
              </p>
              <div className="pt-2 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentIdx(0);
                    setSelectedIdx(null);
                    setFeedback(null);
                    setCorrectTotal(0);
                  }}
                  className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  Ulangi Latihan
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Lanjut Jelajah Pulau
                </button>
              </div>
            </div>
          ) : currentQuestion ? (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span className="text-slate-900 font-extrabold">{currentQuestion.topic}</span>
                <span className="tabular-nums">
                  Soal {currentIdx + 1} / {safeQuestions.length}
                </span>
              </div>

              <p className="text-sm font-bold text-slate-900 leading-relaxed">
                {currentQuestion.prompt}
              </p>

              <div className="space-y-2">
                {(Array.isArray(currentQuestion.options) ? currentQuestion.options : []).map((opt, idx) => {
                  const chosen = selectedIdx === idx;
                  const showCorrect = feedback && idx === feedback.correctIndex;
                  const showWrong = feedback && chosen && !feedback.isCorrect;

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={Boolean(feedback)}
                      onClick={() => setSelectedIdx(idx)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left text-xs font-semibold transition-colors cursor-pointer ${
                        showCorrect
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                          : showWrong
                            ? 'border-red-500 bg-red-50 text-red-950'
                            : chosen
                              ? 'border-blue-600 bg-blue-50 text-blue-950'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-extrabold text-slate-800">
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span className="leading-relaxed">{opt}</span>
                    </button>
                  );
                })}
              </div>

              {feedback && (
                <div
                  className={`rounded-xl border p-4 text-xs leading-relaxed space-y-2 ${
                    feedback.isCorrect
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border-amber-300 bg-amber-50 text-amber-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-extrabold">
                    <span className="inline-flex items-center gap-1.5">
                      {feedback.isCorrect ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <XCircle className="h-4 w-4 text-amber-600" />
                      )}
                      {feedback.isCorrect
                        ? 'Tepat Sekali! Penangananmu Benar.'
                        : 'Kurang Tepat (-0,5 Hati) — Pelajari Penjelasannya:'}
                    </span>
                    {feedback.isCorrect && (
                      <span className="inline-flex items-center gap-2 text-emerald-800 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Sparkles className="h-3.5 w-3.5" />+{feedback.xpAwarded} XP
                        </span>
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <Coins className="h-3.5 w-3.5" />+{feedback.coinsAwarded}
                        </span>
                        {feedback.heartBonus > 0 && (
                          <span className="inline-flex items-center gap-1 text-rose-600">
                            <Heart className="h-3.5 w-3.5 fill-rose-500" />+{feedback.heartBonus}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  <p>{feedback.explanation}</p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                {!feedback ? (
                  <button
                    type="button"
                    disabled={selectedIdx === null || submitting}
                    onClick={handleSubmit}
                    className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
                  >
                    {submitting ? 'Memeriksa...' : 'Kirim Jawaban'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    {currentIdx + 1 < safeQuestions.length
                      ? 'Pertanyaan Berikutnya'
                      : 'Lihat Ringkasan Hasil'}
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
