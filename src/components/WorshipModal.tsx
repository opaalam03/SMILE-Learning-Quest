import { useState } from 'react';
import { CheckCircle2, ClipboardCheck, Coins, HeartHandshake, Sparkles, X, XCircle } from 'lucide-react';
import { FAITH_PLACES, type FaithPlaceDefinition } from '../data/habitsAndFaith';
import { apiFetch } from '../lib/api';
import { shuffleOptionsRandom, type ShuffledOptionsResult } from '../lib/shuffle';
import type { UserProfile, WorshipLogInfo } from '../types/game';

interface WorshipModalProps {
  userReligion: string;
  initialReligion?: string;
  currentLevel: number;
  worshipLogs: WorshipLogInfo[];
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

export function WorshipModal({
  userReligion,
  initialReligion,
  currentLevel,
  worshipLogs,
  onClose,
  onUpdated,
}: WorshipModalProps) {
  const startFaith =
    FAITH_PLACES.find((f) => f.religion === (initialReligion || userReligion)) ||
    FAITH_PLACES[0];

  const [selectedFaith, setSelectedFaith] = useState<FaithPlaceDefinition>(startFaith);
  const [shuffledFaithQuiz, setShuffledFaithQuiz] = useState<ShuffledOptionsResult>(() =>
    shuffleOptionsRandom(startFaith.options, startFaith.correctIndex),
  );
  const [showOtherFaiths, setShowOtherFaiths] = useState(false);
  const [checkedPrep, setCheckedPrep] = useState<string[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    explanation: string;
    xpAwarded: number;
    coinsAwarded: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const completedHere = worshipLogs.some(
    (w) => w.levelNumber === currentLevel && w.religion === selectedFaith.religion,
  );
  const isOwnFaith = selectedFaith.religion === userReligion;

  const switchFaith = (faith: FaithPlaceDefinition) => {
    setSelectedFaith(faith);
    setShuffledFaithQuiz(shuffleOptionsRandom(faith.options, faith.correctIndex));
    setCheckedPrep([]);
    setSelectedIdx(null);
    setFeedback(null);
    setError(null);
  };

  const togglePrep = (item: string) => {
    setCheckedPrep((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  const handleSubmit = async () => {
    if (selectedIdx === null) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        isCorrect: boolean;
        explanation: string;
        xpAwarded: number;
        coinsAwarded: number;
        user: UserProfile;
      }>('/api/worship/complete', {
        method: 'POST',
        body: JSON.stringify({
          religion: selectedFaith.religion,
          levelNumber: currentLevel,
          preparedItems: checkedPrep,
          selectedIndex: shuffledFaithQuiz.mapToOriginal[selectedIdx],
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
      setError(err instanceof Error ? err.message : 'Gagal menyelesaikan misi ibadah.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-blue-800 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <HeartHandshake className="h-6 w-6 text-yellow-300" />
            <div>
              <div className="text-xs font-semibold text-yellow-300">
                Rumah Ibadah ({selectedFaith.religion}) · Level {currentLevel}
              </div>
              <h2 className="text-lg font-extrabold">{selectedFaith.buildingName}</h2>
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
          {/* Player's Selected Religion Status + Optional Tolerance Switcher */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">
                Agama Pilihan Akunmu:{' '}
                <span className="text-blue-700 font-extrabold">{userReligion}</span>
                {!isOwnFaith && (
                  <span className="ml-2 text-amber-700">(Mode Kunjungan Toleransi)</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!isOwnFaith && (
                  <button
                    type="button"
                    onClick={() => {
                      const own = FAITH_PLACES.find((f) => f.religion === userReligion);
                      if (own) switchFaith(own);
                    }}
                    className="rounded-lg bg-blue-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    Ke Rumah Ibadah {userReligion}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowOtherFaiths((v) => !v)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {showOtherFaiths ? 'Sembunyikan Pilihan Lain' : 'Lihat Rumah Ibadah Lain'}
                </button>
              </div>
            </div>

            {showOtherFaiths && (
              <div className="grid grid-cols-3 gap-2 pt-1 sm:grid-cols-6">
                {FAITH_PLACES.map((f) => {
                  const active = f.religion === selectedFaith.religion;
                  return (
                    <button
                      key={f.religion}
                      type="button"
                      onClick={() => switchFaith(f)}
                      className={`rounded-lg border py-1.5 px-2 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'border-blue-700 bg-blue-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {f.religion}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 flex items-center justify-between gap-3">
            <p className="text-xs sm:text-sm font-semibold text-blue-950">
              {selectedFaith.greeting}
            </p>
            {completedHere && (
              <span className="text-xs font-bold text-emerald-700 shrink-0">
                Selesai di Lv.{currentLevel}
              </span>
            )}
          </div>

          {/* Persiapan Ibadah */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-950">
              <ClipboardCheck className="h-4 w-4 text-emerald-700" />
              <span>Persiapan & Perlengkapan Ibadah ({selectedFaith.religion})</span>
            </div>
            <div className="space-y-2">
              {selectedFaith.prepChecklist.map((item) => (
                <label
                  key={item}
                  className="flex items-center gap-2.5 rounded-lg bg-white px-3 py-2 text-xs font-medium text-slate-800 border border-emerald-100 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checkedPrep.includes(item)}
                    onChange={() => togglePrep(item)}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Misi Pendalaman Agama & Akhlak Mulia */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-blue-800">
              Misi Pendalaman Iman & Karakter Mulia (+45 XP · +15 Koin)
            </div>
            <p className="text-sm font-bold text-slate-900">{selectedFaith.question}</p>
            <div className="space-y-2">
              {shuffledFaithQuiz.options.map((opt, idx) => (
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
                  {feedback.isCorrect ? 'Ibadah & Misi Iman Selesai!' : 'Belum Tepat'}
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

          <div className="flex justify-end">
            {feedback?.isCorrect ? (
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                Kembali ke Dunia 3D
              </button>
            ) : (
              <button
                type="button"
                disabled={
                  submitting ||
                  selectedIdx === null ||
                  checkedPrep.length < selectedFaith.prepChecklist.length
                }
                onClick={handleSubmit}
                className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Memproses...' : 'Selesaikan Ibadah & Misi'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
