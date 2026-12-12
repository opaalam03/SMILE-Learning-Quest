import { useState } from 'react';
import { CheckCircle2, ClipboardCheck, Coins, Shuffle, Sparkles, X, XCircle } from 'lucide-react';
import { SEVEN_HABITS, type HabitDefinition } from '../data/habitsAndFaith';
import { apiFetch } from '../lib/api';
import { shuffleOptionsRandom, type ShuffledOptionsResult } from '../lib/shuffle';
import type { HabitCompletionInfo, UserProfile } from '../types/game';

interface HabitsModalProps {
  currentLevel: number;
  completions: HabitCompletionInfo[];
  initialHabitCode?: string | null;
  autoPickMode?: boolean;
  currentHour?: number;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

function getTimeAlignedHabitCodes(hour: number): string[] {
  if (hour >= 4 && hour < 7) return ['bangun_pagi', 'beribadah'];
  if (hour >= 7 && hour < 11) return ['berolahraga', 'gemar_belajar'];
  if (hour >= 11 && hour < 15) return ['makan_sehat', 'beribadah'];
  if (hour >= 15 && hour < 18) return ['berolahraga', 'bermasyarakat'];
  if (hour >= 18 && hour < 20) return ['beribadah', 'gemar_belajar'];
  return ['tidur_cepat', 'gemar_belajar'];
}

function pickInitialHabit(
  initialHabitCode?: string | null,
  autoPickMode?: boolean,
  currentHour?: number,
): { habit: HabitDefinition | null; modeLabel: string | null } {
  if (initialHabitCode) {
    return {
      habit: SEVEN_HABITS.find((h) => h.code === initialHabitCode) ?? null,
      modeLabel: null,
    };
  }
  if (!autoPickMode) {
    return { habit: null, modeLabel: null };
  }
  const hour = currentHour ?? new Date().getHours();
  const useTimeMatched = Math.random() < 0.6;
  if (useTimeMatched) {
    const candidates = getTimeAlignedHabitCodes(hour);
    const chosenCode = candidates[Math.floor(Math.random() * candidates.length)];
    const found = SEVEN_HABITS.find((h) => h.code === chosenCode) ?? SEVEN_HABITS[0];
    return {
      habit: found,
      modeLabel: `Dipilih Otomatis · Sesuai Waktu Sekarang (${String(hour).padStart(2, '0')}:00)`,
    };
  }
  const randomHabit = SEVEN_HABITS[Math.floor(Math.random() * SEVEN_HABITS.length)];
  return {
    habit: randomHabit,
    modeLabel: 'Dipilih Otomatis · Mode Acak 7 Kebiasaan',
  };
}

export function HabitsModal({
  currentLevel,
  completions,
  initialHabitCode,
  autoPickMode = false,
  currentHour,
  onClose,
  onUpdated,
}: HabitsModalProps) {
  const [selectedLevel, setSelectedLevel] = useState<number>(currentLevel);
  const [initialPick] = useState(() =>
    pickInitialHabit(initialHabitCode, autoPickMode, currentHour),
  );
  const [activeHabit, setActiveHabit] = useState<HabitDefinition | null>(initialPick.habit);
  const [shuffledQuiz, setShuffledQuiz] = useState<ShuffledOptionsResult | null>(() =>
    initialPick.habit
      ? shuffleOptionsRandom(initialPick.habit.options, initialPick.habit.correctIndex)
      : null,
  );
  const [autoModeLabel, setAutoModeLabel] = useState<string | null>(initialPick.modeLabel);
  const [checkedGear, setCheckedGear] = useState<string[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [reflectionNote, setReflectionNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    explanation: string;
    xpAwarded: number;
    coinsAwarded: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const completedInSelectedLevel = new Set(
    completions
      .filter((c) => c.levelNumber === selectedLevel)
      .map((c) => c.habitCode),
  );

  const openHabit = (h: HabitDefinition, label: string | null = null) => {
    setActiveHabit(h);
    setShuffledQuiz(shuffleOptionsRandom(h.options, h.correctIndex));
    setAutoModeLabel(label);
    setCheckedGear([]);
    setSelectedIdx(null);
    setReflectionNote('');
    setFeedback(null);
    setError(null);
  };

  const handlePickRandom = () => {
    const others = SEVEN_HABITS.filter((h) => h.code !== activeHabit?.code);
    const pool = others.length > 0 ? others : SEVEN_HABITS;
    const next = pool[Math.floor(Math.random() * pool.length)];
    openHabit(next, 'Mode Acak 7 Kebiasaan');
  };

  const toggleGear = (item: string) => {
    setCheckedGear((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  const handleSubmit = async () => {
    if (!activeHabit || selectedIdx === null) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        isCorrect: boolean;
        explanation: string;
        xpAwarded: number;
        coinsAwarded: number;
        user: UserProfile;
      }>('/api/habits/complete', {
        method: 'POST',
        body: JSON.stringify({
          levelNumber: selectedLevel,
          habitCode: activeHabit.code,
          preparedItems: checkedGear,
          selectedIndex: shuffledQuiz ? shuffledQuiz.mapToOriginal[selectedIdx] : selectedIdx,
          reflectionNote,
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
      setError(err instanceof Error ? err.message : 'Gagal mengirim misi kebiasaan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-emerald-700 px-6 py-4 text-white">
          <div>
            <div className="text-xs font-semibold text-yellow-300">
              Misi Karakter di Setiap Level · Level 1–8
            </div>
            <h2 className="text-lg font-extrabold">
              7 Kebiasaan Anak Indonesia Hebat
            </h2>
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
          {!activeHabit ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <p className="text-xs text-slate-600 max-w-md">
                  Siapkan perlengkapan di setiap kebiasaan untuk membangun karakter hebat dan
                  kumpulkan XP serta Koin di tiap Level.
                </p>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-700">Pilih Level:</span>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      disabled={lvl > currentLevel}
                      onClick={() => setSelectedLevel(lvl)}
                      className={`h-7 w-7 rounded-lg text-xs font-bold tabular-nums cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        selectedLevel === lvl
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {SEVEN_HABITS.map((h) => {
                  const done = completedInSelectedLevel.has(h.code);
                  return (
                    <button
                      key={h.code}
                      type="button"
                      onClick={() => openHabit(h)}
                      className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                        done
                          ? 'border-emerald-300 bg-emerald-50/70'
                          : 'border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/30'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-blue-700">Kebiasaan 0{h.number}</span>
                          {done ? (
                            <span className="text-emerald-700">Selesai Lv.{selectedLevel}</span>
                          ) : (
                            <span className="text-amber-700">+30 XP · +10 Koin</span>
                          )}
                        </div>
                        <div className="mt-1 text-base font-extrabold text-slate-900">{h.title}</div>
                        <p className="mt-1 text-xs text-slate-600 leading-relaxed">{h.tagline}</p>
                      </div>
                      <div className="mt-3 text-xs font-bold text-emerald-700">
                        {done ? 'Lihat Persiapan & Ulasan' : 'Siapkan Perlengkapan →'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveHabit(null);
                    setAutoModeLabel(null);
                  }}
                  className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                >
                  ← Kembali ke Daftar 7 Kebiasaan (Level {selectedLevel})
                </button>
                <button
                  type="button"
                  onClick={handlePickRandom}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>Acak Kebiasaan Lain</span>
                </button>
              </div>

              <div>
                {autoModeLabel && (
                  <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-md bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold text-amber-900">
                    <Sparkles className="h-3.5 w-3.5 text-amber-700" />
                    <span>{autoModeLabel}</span>
                  </div>
                )}
                <div className="text-xs font-bold text-emerald-700">
                  Kebiasaan {activeHabit.number} · Level {selectedLevel}
                </div>
                <h3 className="text-xl font-extrabold text-slate-900">{activeHabit.title}</h3>
                <p className="text-xs text-slate-600 mt-1">{activeHabit.tagline}</p>
              </div>

              {/* Persiapan & Perlengkapan */}
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
                  <ClipboardCheck className="h-4 w-4 text-amber-700" />
                  <span>Langkah 1: Persiapan & Perlengkapan (Centang Semua)</span>
                </div>
                <div className="space-y-2">
                  {activeHabit.gearChecklist.map((item) => {
                    const checked = checkedGear.includes(item);
                    return (
                      <label
                        key={item}
                        className="flex items-center gap-2.5 rounded-lg bg-white px-3 py-2 text-xs font-medium text-slate-800 border border-amber-100 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleGear(item)}
                          className="h-4 w-4 accent-emerald-600"
                        />
                        <span>{item}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Komitmen singkat */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Catatan Persiapan / Komitmenmu Hari Ini (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={150}
                  value={reflectionNote}
                  onChange={(e) => setReflectionNote(e.target.value)}
                  placeholder="Contoh: Saya sudah menyiapkan sepatu olahraga dan botol minum."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {/* Tantangan Pemahaman */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-blue-800">
                  Langkah 2: Jawab Tantangan Kebiasaan
                </div>
                <p className="text-sm font-bold text-slate-900">{activeHabit.question}</p>
                <div className="space-y-2">
                  {(shuffledQuiz?.options ?? activeHabit.options).map((opt, idx) => (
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
                      <span className="font-bold text-blue-700">
                        {['A', 'B', 'C', 'D'][idx]}.
                      </span>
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
                      {feedback.isCorrect ? 'Misi Kebiasaan Hebat Selesai!' : 'Belum Tepat'}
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
                    onClick={() => setActiveHabit(null)}
                    className="rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    Lanjut Kebiasaan Lain
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      submitting ||
                      selectedIdx === null ||
                      checkedGear.length < activeHabit.gearChecklist.length
                    }
                    onClick={handleSubmit}
                    className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? 'Menyimpan...' : 'Selesaikan Misi Kebiasaan'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
