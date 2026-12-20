import { useEffect, useState } from 'react';
import { Award, BookOpen, CheckCircle2, ChevronRight, Coins, Sparkles, X, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { QuestionItem, QuestInfo, StimulusData, UserProfile } from '../types/game';

interface QuizModalProps {
  questId: number;
  onClose: () => void;
  onProgressUpdated: (updatedUser: UserProfile) => void;
  onWrongAnswer?: (reason?: string) => void;
  onQuestCompletedHeart?: (hearts: number, heartGained: number) => void;
}

interface SubmitResult {
  isCorrect: boolean;
  correctIndex: number;
  explanation: string;
  xpAwarded: number;
  coinsAwarded: number;
  questCompleted: boolean;
  unlockedBadge: string | null;
  solvedCount: number;
  totalQuestions: number;
  hearts?: number;
  heartGained?: number;
  user: UserProfile;
}

function StimulusRenderer({ stimulus }: { stimulus: StimulusData | null }) {
  if (!stimulus) return null;

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      {stimulus.passageTitle && (
        <div className="flex items-center gap-2 text-sm font-bold text-blue-900">
          <BookOpen className="h-4 w-4 text-blue-700 shrink-0" />
          <span>{stimulus.passageTitle}</span>
        </div>
      )}

      {stimulus.passageBody && (
        <p className="text-sm leading-relaxed text-slate-700">{stimulus.passageBody}</p>
      )}

      {stimulus.passageSource && (
        <div className="text-[11px] font-medium text-slate-500">
          Sumber: {stimulus.passageSource}
        </div>
      )}

      {stimulus.tableHeaders && stimulus.tableRows && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-blue-700 text-white">
              <tr>
                {stimulus.tableHeaders.map((h, idx) => (
                  <th key={idx} className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stimulus.tableRows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-slate-800 tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {stimulus.chartLabels && stimulus.chartValues && stimulus.chartValues.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          {stimulus.chartTitle && (
            <div className="mb-3 text-xs font-bold text-slate-800">{stimulus.chartTitle}</div>
          )}
          {stimulus.chartType === 'line' ? (
            <SvgLineChart
              labels={stimulus.chartLabels}
              values={stimulus.chartValues}
              unit={stimulus.chartUnit || ''}
            />
          ) : (
            <SvgBarChart
              labels={stimulus.chartLabels}
              values={stimulus.chartValues}
              unit={stimulus.chartUnit || ''}
            />
          )}
        </div>
      )}
    </div>
  );
}

function SvgBarChart({ labels, values, unit }: { labels: string[]; values: number[]; unit: string }) {
  const maxVal = Math.max(...values, 1) * 1.15;
  const w = 460;
  const h = 190;
  const padL = 38;
  const padB = 28;
  const padT = 18;
  const plotW = w - padL - 16;
  const plotH = h - padB - padT;
  const barW = Math.min(44, (plotW / values.length) * 0.6);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full max-w-lg h-auto">
      {[0, 0.5, 1].map((frac, idx) => {
        const y = padT + plotH * (1 - frac);
        const val = Math.round(maxVal * frac);
        return (
          <g key={idx}>
            <line x1={padL} y1={y} x2={w - 10} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
            <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#64748B">
              {val}
            </text>
          </g>
        );
      })}
      {values.map((v, i) => {
        const cx = padL + (plotW / values.length) * (i + 0.5);
        const barH = (v / maxVal) * plotH;
        const y = padT + plotH - barH;
        return (
          <g key={i}>
            <rect x={cx - barW / 2} y={y} width={barW} height={barH} rx={4} fill="#2563EB" />
            <text x={cx} y={y - 5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#1E3A8A">
              {v} {unit}
            </text>
            <text x={cx} y={h - 8} textAnchor="middle" fontSize="11" fill="#334155">
              {labels[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function SvgLineChart({ labels, values, unit }: { labels: string[]; values: number[]; unit: string }) {
  const maxVal = Math.max(...values, 1) * 1.2;
  const w = 460;
  const h = 190;
  const padL = 38;
  const padB = 28;
  const padT = 20;
  const plotW = w - padL - 24;
  const plotH = h - padB - padT;

  const pts = values.map((v, i) => {
    const x = padL + (values.length === 1 ? plotW / 2 : (plotW / (values.length - 1)) * i);
    const y = padT + plotH - (v / maxVal) * plotH;
    return { x, y, v, label: labels[i] };
  });
  const pathD = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full max-w-lg h-auto">
      {[0, 0.5, 1].map((frac, idx) => {
        const y = padT + plotH * (1 - frac);
        const val = Math.round(maxVal * frac);
        return (
          <g key={idx}>
            <line x1={padL} y1={y} x2={w - 16} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
            <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#64748B">
              {val}
            </text>
          </g>
        );
      })}
      <path d={pathD} fill="none" stroke="#1D4ED8" strokeWidth="3" strokeLinecap="round" />
      {pts.map((p, idx) => (
        <g key={idx}>
          <circle cx={p.x} cy={p.y} r="5" fill="#FACC15" stroke="#1D4ED8" strokeWidth="2.5" />
          <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize="10" fontWeight="700" fill="#0F172A">
            {p.v} {unit}
          </text>
          <text x={p.x} y={h - 8} textAnchor="middle" fontSize="11" fill="#334155">
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function QuizModal({
  questId,
  onClose,
  onProgressUpdated,
  onWrongAnswer,
  onQuestCompletedHeart,
}: QuizModalProps) {
  const [quest, setQuest] = useState<QuestInfo | null>(null);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [solvedIds, setSolvedIds] = useState<Set<number>>(new Set());
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{
      quest: QuestInfo;
      questions: QuestionItem[];
      previousAttempts: { questionId: number; isCorrect: boolean }[];
    }>(`/api/quests/${questId}/questions`)
      .then((res) => {
        if (!active) return;
        const nextQuestions = Array.isArray(res?.questions) ? res.questions : [];
        const attempts = Array.isArray(res?.previousAttempts) ? res.previousAttempts : [];
        setQuest(res?.quest ?? null);
        setQuestions(nextQuestions);
        const solved = new Set(
          attempts.filter((a) => a.isCorrect).map((a) => a.questionId),
        );
        setSolvedIds(solved);
        const firstUnsolved = nextQuestions.findIndex((q) => !solved.has(q.id));
        setCurrentIdx(firstUnsolved >= 0 ? firstUnsolved : 0);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setQuestions([]);
        setError(err instanceof Error ? err.message : 'Gagal memuat soal.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [questId]);

  const currentQuestion = Array.isArray(questions) ? questions[currentIdx] : undefined;

  const handleSubmitAnswer = async () => {
    if (!currentQuestion || selectedIdx === null) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<SubmitResult>(`/api/quests/${questId}/submit-answer`, {
        method: 'POST',
        body: JSON.stringify({
          questionId: currentQuestion.id,
          selectedIndex: selectedIdx,
        }),
      });
      setResult(res);
      if (res.isCorrect) {
        setSolvedIds((prev) => new Set(prev).add(currentQuestion.id));
        if (res.questCompleted && typeof res.heartGained === 'number' && res.heartGained > 0) {
          onQuestCompletedHeart?.(res.hearts ?? res.user.hearts ?? 5, res.heartGained);
        }
      } else {
        onWrongAnswer?.(quest?.title || 'Kuis Misi');
      }
      onProgressUpdated(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim jawaban.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    setResult(null);
    setSelectedIdx(null);
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((i) => i + 1);
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-blue-700 px-6 py-4 text-white">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-yellow-300">
              {quest ? `${quest.npcName} · ${quest.islandSlug.replace(/-/g, ' ').toUpperCase()}` : 'Memuat Misi...'}
            </div>
            <h2 className="truncate text-lg font-extrabold">
              {quest?.title || 'Tantangan Belajar SMILE LEARNING QUEST'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
            aria-label="Tutup jendela misi"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-sm font-medium text-slate-500">
              Menyiapkan soal HOTS & stimulus pembelajaran...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          ) : !currentQuestion ? (
            <div className="py-10 text-center text-sm text-slate-600">
              Belum ada soal aktif untuk misi ini. Guru dapat menambahkan soal lewat Dashboard Guru.
            </div>
          ) : (
            <>
              {/* Question Stepper & Metadata (zero-pill unboxed text with separators) */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs text-slate-500">
                <div className="font-semibold text-slate-800 tabular-nums">
                  Soal {currentIdx + 1} dari {questions.length}
                  {solvedIds.has(currentQuestion.id) && (
                    <span className="ml-2 text-emerald-700 font-bold">· Sudah Terjawab Benar</span>
                  )}
                </div>
                <div className="flex items-center gap-2 font-medium">
                  <span className="text-blue-700">{currentQuestion.competency}</span>
                  <span aria-hidden="true">·</span>
                  <span>Tingkat {currentQuestion.difficulty}</span>
                </div>
              </div>

              <StimulusRenderer stimulus={currentQuestion.stimulusData} />

              <div className="space-y-2">
                <div className="text-[11px] font-medium text-slate-500">
                  Indikator: {currentQuestion.indicator}
                </div>
                <p className="text-base font-bold leading-snug text-slate-900">
                  {currentQuestion.promptText}
                </p>
              </div>

              {/* Options */}
              <div className="space-y-2.5">
                {currentQuestion.options.map((opt, idx) => {
                  const letter = ['A', 'B', 'C', 'D'][idx] || String(idx + 1);
                  const isChosen = selectedIdx === idx;
                  const isRevealedCorrect = result && result.correctIndex === idx;
                  const isRevealedWrong =
                    result && !result.isCorrect && isChosen && result.correctIndex !== idx;

                  let styleClass =
                    'border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50/40';
                  if (isRevealedCorrect) {
                    styleClass = 'border-emerald-600 bg-emerald-50 text-emerald-950';
                  } else if (isRevealedWrong) {
                    styleClass = 'border-red-500 bg-red-50 text-red-900';
                  } else if (isChosen) {
                    styleClass = 'border-blue-700 bg-blue-50 text-blue-950 ring-1 ring-blue-700';
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={Boolean(result)}
                      onClick={() => setSelectedIdx(idx)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-colors cursor-pointer disabled:cursor-default ${styleClass}`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                          isChosen || isRevealedCorrect
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="flex-1 leading-relaxed">{opt}</span>
                    </button>
                  );
                })}
              </div>

              {/* Pedagogical Explanation Feedback */}
              {result && (
                <div
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    result.isCorrect
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                      : 'border-amber-200 bg-amber-50 text-amber-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-sm">
                      {result.isCorrect ? (
                        <>
                          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                          <span>Jawaban Tepat!</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="h-5 w-5 text-red-600" />
                          <span>Belum Tepat (-0,5 Hati) — Pelajari Pembahasannya</span>
                        </>
                      )}
                    </div>
                    {result.xpAwarded > 0 && (
                      <div className="flex items-center gap-3 text-xs font-bold tabular-nums">
                        <span className="inline-flex items-center gap-1 text-blue-700">
                          <Sparkles className="h-3.5 w-3.5" />+{result.xpAwarded} XP
                        </span>
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <Coins className="h-3.5 w-3.5" />+{result.coinsAwarded} Koin
                        </span>
                      </div>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm leading-relaxed">{result.explanation}</p>

                  {result.questCompleted && (
                    <div className="flex items-center gap-2 rounded-lg bg-white/80 px-3 py-2 text-xs font-bold text-blue-800 border border-blue-200">
                      <Award className="h-4 w-4 text-amber-500 shrink-0" />
                      <span>
                        Misi Selesai! ({result.solvedCount}/{result.totalQuestions} soal)
                        {result.heartGained && result.heartGained > 0
                          ? ` · +${result.heartGained} Hati utuh`
                          : ''}
                        {result.unlockedBadge ? ` · Lencana terbuka: ${result.unlockedBadge}` : ''}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        {!loading && currentQuestion && (
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-4">
            <div className="flex items-center gap-1.5">
              {questions.map((q, idx) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setSelectedIdx(null);
                    setCurrentIdx(idx);
                  }}
                  className={`h-2.5 w-6 rounded-full transition-colors cursor-pointer ${
                    idx === currentIdx
                      ? 'bg-blue-700'
                      : solvedIds.has(q.id)
                        ? 'bg-emerald-500'
                        : 'bg-slate-300'
                  }`}
                  aria-label={`Pindah ke soal ${idx + 1}`}
                />
              ))}
            </div>

            {!result ? (
              <button
                type="button"
                disabled={selectedIdx === null || submitting}
                onClick={handleSubmitAnswer}
                className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Memeriksa...' : 'Kirim Jawaban'}
              </button>
            ) : result.isCorrect ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <span>{currentIdx + 1 < questions.length ? 'Soal Berikutnya' : 'Selesai Misi'}</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setSelectedIdx(null);
                }}
                className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-500 cursor-pointer"
              >
                Coba Jawab Lagi
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
