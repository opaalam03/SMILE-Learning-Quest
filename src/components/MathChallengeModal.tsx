import { useCallback, useEffect, useState } from 'react';
import { Calculator, CheckCircle2, Coins, RefreshCw, Sparkles, X, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types/game';

interface MathChallengeModalProps {
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
  onWrongAnswer?: (wrongCount: number) => void;
}

interface MathPromptItem {
  index: number;
  op: '+' | '-' | '×' | '÷';
  opLabel: string;
  prompt: string;
}

interface MathSubmitResult {
  correctCount: number;
  total: number;
  xpAwarded: number;
  coinsAwarded: number;
  results: {
    prompt: string;
    opLabel: string;
    userAnswer: number | null;
    correctAnswer: number;
    isCorrect: boolean;
  }[];
  user: UserProfile;
}

export function MathChallengeModal({
  onClose,
  onUpdated,
  onWrongAnswer,
}: MathChallengeModalProps) {
  const [challengeId, setChallengeId] = useState<string>('');
  const [questions, setQuestions] = useState<MathPromptItem[]>([]);
  const [answers, setAnswers] = useState<string[]>(['', '', '', '', '']);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<MathSubmitResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const startRound = useCallback(async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    setAnswers(['', '', '', '', '']);
    setCurrentIdx(0);
    try {
      const res = await apiFetch<{ challengeId: string; questions: MathPromptItem[] }>(
        '/api/math-challenge/start',
        { method: 'POST' },
      );
      const nextQuestions = Array.isArray(res?.questions) ? res.questions : [];
      setChallengeId(res?.challengeId || '');
      setQuestions(nextQuestions);
      if (nextQuestions.length === 0) {
        setError('Soal hitung cepat belum tersedia saat ini. Silakan coba lagi.');
      }
    } catch (err: unknown) {
      setQuestions([]);
      setError(err instanceof Error ? err.message : 'Gagal memuat tantangan hitung cepat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    startRound();
  }, [startRound]);

  const currentQuestion = Array.isArray(questions) ? questions[currentIdx] : undefined;
  const currentAnswer = answers[currentIdx] ?? '';

  const updateCurrentAnswer = (val: string) => {
    const cleaned = val.replace(/[^0-9-]/g, '').slice(0, 6);
    setAnswers((prev) => prev.map((item, idx) => (idx === currentIdx ? cleaned : item)));
  };

  const handleStepOrSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentAnswer.trim()) return;

    if (currentIdx < 4) {
      setCurrentIdx((i) => i + 1);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const numericAnswers = answers.map((a) => Number(a.trim()));
      const res = await apiFetch<MathSubmitResult>('/api/math-challenge/submit', {
        method: 'POST',
        body: JSON.stringify({ challengeId, answers: numericAnswers }),
      });
      setResult(res);
      onUpdated(res.user);
      const wrongCount = Math.max(0, res.total - res.correctCount);
      if (wrongCount > 0) {
        onWrongAnswer?.(wrongCount);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memeriksa jawaban.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-blue-700 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <Calculator className="h-6 w-6 text-yellow-300" />
            <div>
              <div className="text-xs font-semibold text-yellow-300">
                Tambah Poin Tantangan · + − × ÷
              </div>
              <h2 className="text-lg font-extrabold">Tantangan Hitung Cepat (5 Soal)</h2>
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
          {loading ? (
            <div className="py-12 text-center text-sm font-medium text-slate-500">
              Menyiapkan 5 soal operasi dasar (+, −, ×, ÷)...
            </div>
          ) : error ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
                {error}
              </div>
              <button
                type="button"
                onClick={startRound}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Coba Muat Ulang
              </button>
            </div>
          ) : result ? (
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Hasil Tantangan 5 Nomor
                </div>
                <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
                  {result.correctCount} / {result.total} Benar
                </div>
                <div className="flex items-center justify-center gap-4 text-sm font-extrabold tabular-nums">
                  <span className="inline-flex items-center gap-1 text-blue-700">
                    <Sparkles className="h-4 w-4" />+{result.xpAwarded} XP
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <Coins className="h-4 w-4" />+{result.coinsAwarded} Koin
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                {result.results.map((r, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
                      r.isCorrect
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                        : 'border-red-200 bg-red-50/70 text-red-950'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {r.isCorrect ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="h-4 w-4 text-red-600 shrink-0" />
                      )}
                      <div>
                        <span className="font-bold font-mono-tabular">
                          No.{idx + 1}: {r.prompt} = {r.correctAnswer}
                        </span>
                        <span className="ml-2 text-slate-500">({r.opLabel})</span>
                      </div>
                    </div>
                    <div className="font-mono-tabular font-bold">
                      Jawabanmu: {r.userAnswer ?? '-'}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Kembali ke Pulau
                </button>
                <button
                  type="button"
                  onClick={startRound}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Main Lagi (5 Soal Baru)</span>
                </button>
              </div>
            </div>
          ) : currentQuestion ? (
            <form onSubmit={handleStepOrSubmit} className="space-y-5">
              {/* Stepper Progress */}
              <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                <span className="tabular-nums">Soal {currentIdx + 1} dari 5</span>
                <span className="text-blue-700">{currentQuestion.opLabel}</span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {questions.map((q, idx) => (
                  <button
                    key={q.index}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`h-2 rounded-full transition-colors cursor-pointer ${
                      idx === currentIdx
                        ? 'bg-blue-700'
                        : answers[idx]?.trim()
                          ? 'bg-emerald-500'
                          : 'bg-slate-200'
                    }`}
                    aria-label={`Nomor ${idx + 1}`}
                  />
                ))}
              </div>

              {/* Equation Card */}
              <div className="rounded-2xl border border-blue-200 bg-sky-50 py-8 px-4 text-center">
                <div className="text-4xl sm:text-5xl font-extrabold text-slate-900 font-mono-tabular tracking-tight">
                  {currentQuestion.prompt} = ?
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Ketik Jawaban Angka:
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={currentAnswer}
                  onChange={(e) => updateCurrentAnswer(e.target.value)}
                  placeholder="Masukkan hasil perhitungan..."
                  className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-center text-2xl font-extrabold font-mono-tabular focus:border-blue-700 focus:outline-none"
                />
              </div>

              {/* Quick Touch Keypad */}
              <div className="grid grid-cols-6 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => updateCurrentAnswer(currentAnswer + digit)}
                    className="rounded-lg border border-slate-200 bg-slate-50 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer tabular-nums"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => updateCurrentAnswer(currentAnswer.slice(0, -1))}
                  className="col-span-2 rounded-lg border border-amber-200 bg-amber-50 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  Hapus
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  Sebelumnya
                </button>
                <button
                  type="submit"
                  disabled={submitting || !currentAnswer.trim()}
                  className="rounded-xl bg-blue-700 px-6 py-2.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Memeriksa...'
                    : currentIdx < 4
                      ? 'Lanjut Soal Berikutnya →'
                      : 'Kirim Semua 5 Jawaban'}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
