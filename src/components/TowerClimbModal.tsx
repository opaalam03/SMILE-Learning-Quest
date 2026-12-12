import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Building2, CheckCircle2, Clock, RefreshCw, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { shuffleOptionsRandom } from '../lib/shuffle';
import type { UserProfile } from '../types/game';

interface TowerClimbModalProps {
  islandName: string;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

interface FloorQuiz {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const FLOOR_QUIZZES: FloorQuiz[] = [
  {
    prompt: 'Energi terbarukan yang dimanfaatkan panel surya di atap gedung berasal dari...',
    options: ['Cahaya matahari', 'Batu bara', 'Minyak bumi'],
    correctIndex: 0,
    explanation: 'Panel surya mengubah cahaya matahari menjadi listrik bersih ramah lingkungan.',
  },
  {
    prompt: 'Jika sebuah kotak berjarak 4 lantai dengan tinggi 3 meter per lantai, berapakah ketinggiannya?',
    options: ['7 meter', '12 meter', '16 meter'],
    correctIndex: 1,
    explanation: '4 lantai × 3 meter = 12 meter.',
  },
  {
    prompt: 'Saat menuruni tangga darurat gedung tinggi, tindakan paling aman adalah...',
    options: ['Berlari sambil mendorong', 'Berjalan tenang berpegangan rel', 'Menggunakan lift saat listrik padam'],
    correctIndex: 1,
    explanation: 'Berjalan tenang dan berpegangan rel tangga mencegah tergelincir.',
  },
  {
    prompt: 'Gaya yang selalu menarik benda jatuh ke arah pusat bumi disebut gaya...',
    options: ['Magnet', 'Gravitasi', 'Pegas'],
    correctIndex: 1,
    explanation: 'Gaya gravitasi menarik seluruh benda bermassa ke permukaan bumi.',
  },
];

type TowerPhase = 'MENU' | 'PLAYING' | 'SUMMARY';

function playClimbSound(freq: number, dur = 0.14) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, dur * 1000 + 80);
  } catch {
    // ignore
  }
}

export function TowerClimbModal({ islandName, onClose, onUpdated }: TowerClimbModalProps) {
  const TOTAL_FLOORS = 5;
  const TIME_LIMIT = 75;

  const [phase, setPhase] = useState<TowerPhase>('MENU');
  const [currentFloor, setCurrentFloor] = useState(1); // 1..5
  const [timeLeft, setTimeLeft] = useState(TIME_LIMIT);
  const [pointerPos, setPointerPos] = useState(50);
  const [shuffledQuizzes, setShuffledQuizzes] = useState<FloorQuiz[]>(() =>
    FLOOR_QUIZZES.map((q) => {
      const s = shuffleOptionsRandom(q.options, q.correctIndex);
      return { ...q, options: s.options, correctIndex: s.correctIndex };
    }),
  );
  const [quizIndex, setQuizIndex] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [floorsCleared, setFloorsCleared] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [reward, setReward] = useState<{
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  const phaseRef = useRef<TowerPhase>('MENU');
  phaseRef.current = phase;
  const floorRef = useRef(1);
  floorRef.current = currentFloor;

  const isBalanceFloor = currentFloor % 2 === 1; // Lantai 1, 3, 5 = Keseimbangan; Lantai 2, 4 = Teka-Teki Pintu

  const finishClimb = useCallback(
    async (cleared: number) => {
      setPhase('SUMMARY');
      setFloorsCleared(cleared);
      setSubmitting(true);
      try {
        const res = await apiFetch<{
          xpAwarded: number;
          coinsAwarded: number;
          heartBonus: number;
          user: UserProfile;
        }>('/api/minigame/complete', {
          method: 'POST',
          body: JSON.stringify({ gameType: 'tower', score: cleared }),
        });
        setReward({
          xpAwarded: res.xpAwarded,
          coinsAwarded: res.coinsAwarded,
          heartBonus: res.heartBonus,
        });
        onUpdated(res.user);
      } catch {
        setReward({ xpAwarded: 45, coinsAwarded: 25, heartBonus: 0 });
      } finally {
        setSubmitting(false);
      }
    },
    [onUpdated],
  );

  // Countdown timer during active play
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          finishClimb(Math.max(0, floorRef.current - 1));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [phase, finishClimb]);

  // Smooth oscillating balance pointer for odd floors (1, 3, 5)
  useEffect(() => {
    if (phase !== 'PLAYING' || !isBalanceFloor) return;
    let rafId = 0;
    const start = performance.now();
    const speed = 2.1 + currentFloor * 0.32;
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      const pct = 50 + Math.sin(elapsed * speed) * 46;
      setPointerPos(Math.max(4, Math.min(96, pct)));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase, isBalanceFloor, currentFloor]);

  const startGame = () => {
    setShuffledQuizzes(
      FLOOR_QUIZZES.map((q) => {
        const s = shuffleOptionsRandom(q.options, q.correctIndex);
        return { ...q, options: s.options, correctIndex: s.correctIndex };
      }),
    );
    setCurrentFloor(1);
    setTimeLeft(TIME_LIMIT);
    setFloorsCleared(0);
    setFeedback(null);
    setReward(null);
    setQuizIndex(Math.floor(Math.random() * FLOOR_QUIZZES.length));
    setPhase('PLAYING');
    playClimbSound(523);
  };

  const advanceFloor = useCallback(() => {
    playClimbSound(659 + currentFloor * 45);
    if (currentFloor >= TOTAL_FLOORS) {
      finishClimb(TOTAL_FLOORS);
    } else {
      setCurrentFloor((f) => f + 1);
      setQuizIndex((q) => (q + 1) % FLOOR_QUIZZES.length);
      setFeedback(`Lantai ${currentFloor} berhasil dilewati! Naik ke Lantai ${currentFloor + 1}.`);
    }
  }, [currentFloor, finishClimb]);

  const handleBalanceAttempt = useCallback(() => {
    if (phaseRef.current !== 'PLAYING' || floorRef.current % 2 === 0) return;
    const inGreen = pointerPos >= 30 && pointerPos <= 70;
    if (inGreen) {
      advanceFloor();
    } else {
      playClimbSound(220, 0.18);
      setTimeLeft((t) => Math.max(1, t - 3));
      setFeedback('Langkah meleset dari zona hijau (-3 detik). Coba tekan tepat di tengah!');
    }
  }, [pointerPos, advanceFloor]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && phaseRef.current === 'PLAYING' && floorRef.current % 2 === 1) {
        e.preventDefault();
        handleBalanceAttempt();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBalanceAttempt]);

  const handleQuizChoice = (choiceIdx: number) => {
    const quiz = shuffledQuizzes[quizIndex];
    if (choiceIdx === quiz.correctIndex) {
      advanceFloor();
    } else {
      playClimbSound(220, 0.18);
      setTimeLeft((t) => Math.max(1, t - 4));
      setFeedback(`Jawaban kurang tepat (-4 detik). Petunjuk: ${quiz.explanation}`);
    }
  };

  const activeQuiz = shuffledQuizzes[quizIndex];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-slate-900 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <Building2 className="h-6 w-6 text-amber-400 shrink-0" />
            <div>
              <div className="text-xs font-medium text-slate-300">
                Gedung Petualang · {islandName}
              </div>
              <h2 className="text-lg font-extrabold">Tantangan Puncak Menara 5 Lantai</h2>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {phase === 'PLAYING' && (
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-300 font-mono-tabular">
                <Clock className="h-4 w-4" />
                {timeLeft}d
              </span>
            )}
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

        <div className="flex-1 overflow-y-auto p-6">
          {phase === 'MENU' ? (
            <div className="space-y-5">
              <p className="text-sm text-slate-700 leading-relaxed">
                Daki gedung 5 tingkat dari <strong>Lantai 1</strong> sampai{' '}
                <strong>Puncak Atap Observatorium</strong> sebelum waktu habis:
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1">
                  <div className="font-bold text-slate-900">1. Jembatan Keseimbangan (Lt. 1, 3, 5)</div>
                  <p className="text-slate-600">
                    Tekan tombol saat penunjuk mendarat tepat di zona hijau.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1">
                  <div className="font-bold text-slate-900">2. Pintu Teka-Teki (Lt. 2, 4)</div>
                  <p className="text-slate-600">
                    Jawab pertanyaan sains singkat untuk membuka akses tangga berikutnya.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Nanti Saja
                </button>
                <button
                  type="button"
                  onClick={startGame}
                  className="min-h-[44px] rounded-xl bg-amber-400 px-6 py-2.5 text-sm font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
                >
                  Mulai Panjat Menara
                </button>
              </div>
            </div>
          ) : phase === 'SUMMARY' ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <Award className="h-9 w-9 text-amber-500 shrink-0" />
                <div>
                  <div className="text-base font-extrabold text-emerald-950">
                    {floorsCleared >= TOTAL_FLOORS
                      ? 'Puncak Atap Lantai 5 Berhasil Dicapai!'
                      : `Berhasil Mencapai ${floorsCleared} dari 5 Lantai`}
                  </div>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    Sisa waktu: <span className="font-mono-tabular font-bold">{timeLeft} detik</span>
                  </p>
                </div>
              </div>

              {submitting ? (
                <div className="text-center text-xs font-semibold text-slate-500 py-2">
                  Menyimpan hadiah ke profil...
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
                  onClick={startGame}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Main Lagi</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
              {/* Left 4 cols: Visual 5-Floor Tower Ladder */}
              <div className="md:col-span-4 flex flex-col-reverse gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                {[1, 2, 3, 4, 5].map((fl) => {
                  const isCurrent = fl === currentFloor;
                  const isDone = fl < currentFloor;
                  return (
                    <div
                      key={fl}
                      className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs font-bold border ${
                        isCurrent
                          ? 'border-amber-400 bg-amber-100 text-slate-900'
                          : isDone
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-400'
                      }`}
                    >
                      <span>{fl === 5 ? 'Lt. 5 · Puncak' : `Lantai ${fl}`}</span>
                      {isDone ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : isCurrent ? (
                        <span className="text-[11px] font-extrabold text-amber-700">Aktif</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Right 8 cols: Active Floor Challenge */}
              <div className="md:col-span-8 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-500">
                    Lantai {currentFloor} dari {TOTAL_FLOORS} ·{' '}
                    {isBalanceFloor ? 'Jembatan Keseimbangan' : 'Teka-Teki Pintu'}
                  </div>

                  {isBalanceFloor ? (
                    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-sm font-bold text-slate-900">
                        Ketuk tombol di bawah saat penunjuk masuk di zona hijau!
                      </p>
                      <div className="relative h-8 w-full overflow-hidden rounded-lg bg-slate-200">
                        <div
                          className="absolute inset-y-0 bg-emerald-400/50 border-x-2 border-emerald-600"
                          style={{ left: '30%', width: '40%' }}
                        />
                        <div
                          className="absolute inset-y-0.5 w-3.5 -translate-x-1/2 rounded bg-slate-950 shadow"
                          style={{ left: `${pointerPos}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleBalanceAttempt}
                        className="min-h-[46px] w-full rounded-xl bg-amber-400 py-3 text-sm font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
                      >
                        Langkahkan Kaki Sekarang (Spasi)
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-sm font-bold text-slate-900 leading-snug">
                        {activeQuiz.prompt}
                      </p>
                      <div className="space-y-2">
                        {activeQuiz.options.map((opt, idx) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => handleQuizChoice(idx)}
                            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-left text-xs font-bold text-slate-800 hover:border-blue-500 hover:bg-blue-50 cursor-pointer"
                          >
                            {String.fromCharCode(65 + idx)}. {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {feedback && (
                  <div className="rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
                    {feedback}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
