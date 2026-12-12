import { useCallback, useEffect, useRef, useState } from 'react';
import { Anchor, Award, CheckCircle2, Fish, RefreshCw, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AvatarConfig, UserProfile } from '../types/game';

interface FishingGameModalProps {
  islandName: string;
  playerName?: string;
  playerAvatar?: AvatarConfig | null;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

type FishBodyShape = 'snapper' | 'tuna' | 'milkfish' | 'grouper' | 'pomfret';
type FishPattern = 'stripes' | 'spots' | 'lateral' | 'waves' | 'gradient';

interface CatchItem {
  id: string;
  name: string;
  latin: string;
  weightKg: string;
  rarity: 'Umum' | 'Favorit' | 'Langka';
  habitat: string;
  fact: string;
  color: string;
  belly: string;
  finColor: string;
  patternColor: string;
  shape: FishBodyShape;
  pattern: FishPattern;
}

const NUSANTARA_FISH: CatchItem[] = [
  {
    id: 'kakap',
    name: 'Ikan Kakap Merah',
    latin: 'Lutjanus campechanus',
    weightKg: '1.8 kg',
    rarity: 'Favorit',
    habitat: 'Terumbu Pesisir',
    fact: 'Kaya protein & omega-3 untuk kecerdasan otak dan pertumbuhan anak.',
    color: '#DC2626',
    belly: '#FECACA',
    finColor: '#F59E0B',
    patternColor: '#991B1B',
    shape: 'snapper',
    pattern: 'gradient',
  },
  {
    id: 'cakalang',
    name: 'Ikan Cakalang',
    latin: 'Katsuwonus pelamis',
    weightKg: '2.4 kg',
    rarity: 'Umum',
    habitat: 'Laut Terbuka',
    fact: 'Perenang cepat laut Nusantara dengan garis perut perak khas perairan Indonesia Timur.',
    color: '#1D4ED8',
    belly: '#E2E8F0',
    finColor: '#3B82F6',
    patternColor: '#0F172A',
    shape: 'tuna',
    pattern: 'stripes',
  },
  {
    id: 'bandeng',
    name: 'Ikan Bandeng',
    latin: 'Chanos chanos',
    weightKg: '1.2 kg',
    rarity: 'Umum',
    habitat: 'Muara & Tambak',
    fact: 'Ikan air payau bergizi tinggi yang kaya kalsium dan vitamin D untuk tulang kuat.',
    color: '#0284C7',
    belly: '#F8FAFC',
    finColor: '#7DD3FC',
    patternColor: '#BAE6FD',
    shape: 'milkfish',
    pattern: 'lateral',
  },
  {
    id: 'tongkol',
    name: 'Ikan Tongkol',
    latin: 'Euthynnus affinis',
    weightKg: '2.1 kg',
    rarity: 'Umum',
    habitat: 'Selat Nusantara',
    fact: 'Sumber zat besi dan protein penting agar tubuh tetap bugar saat belajar.',
    color: '#1E3A8A',
    belly: '#CBD5E1',
    finColor: '#60A5FA',
    patternColor: '#0F172A',
    shape: 'tuna',
    pattern: 'waves',
  },
  {
    id: 'kerapu',
    name: 'Ikan Kerapu Macan',
    latin: 'Epinephelus fuscoguttatus',
    weightKg: '2.6 kg',
    rarity: 'Langka',
    habitat: 'Karang Sehat',
    fact: 'Hidup di terumbu karang yang bersih—menjaga laut bebas sampah melindungi rumahnya!',
    color: '#B45309',
    belly: '#FDE68A',
    finColor: '#D97706',
    patternColor: '#451A03',
    shape: 'grouper',
    pattern: 'spots',
  },
  {
    id: 'baronang',
    name: 'Ikan Baronang',
    latin: 'Siganus guttatus',
    weightKg: '0.9 kg',
    rarity: 'Umum',
    habitat: 'Padang Lamun',
    fact: 'Pemakan alga alami yang menjaga ekosistem padang lamun dan karang tetap seimbang.',
    color: '#0F766E',
    belly: '#99F6E4',
    finColor: '#FACC15',
    patternColor: '#FEF08A',
    shape: 'snapper',
    pattern: 'spots',
  },
  {
    id: 'kuwe',
    name: 'Ikan Kuwe Gerong',
    latin: 'Caranx ignobilis',
    weightKg: '3.4 kg',
    rarity: 'Langka',
    habitat: 'Arus Karang',
    fact: 'Ikan tangguh berbadan pipih perak dengan sirip sabit kuat penjelajah arus laut.',
    color: '#475569',
    belly: '#F1F5F9',
    finColor: '#F59E0B',
    patternColor: '#CBD5E1',
    shape: 'pomfret',
    pattern: 'lateral',
  },
  {
    id: 'tenggiri',
    name: 'Ikan Tenggiri',
    latin: 'Scomberomorus commerson',
    weightKg: '2.9 kg',
    rarity: 'Favorit',
    habitat: 'Perairan Pesisir',
    fact: 'Populer untuk olahan bergizi Nusantara seperti pempek dan otak-otak kaya protein.',
    color: '#0369A1',
    belly: '#E0F2FE',
    finColor: '#38BDF8',
    patternColor: '#1E293B',
    shape: 'milkfish',
    pattern: 'stripes',
  },
  {
    id: 'tuna_sirip_kuning',
    name: 'Tuna Sirip Kuning',
    latin: 'Thunnus albacares',
    weightKg: '4.1 kg',
    rarity: 'Langka',
    habitat: 'Samudra Dalam',
    fact: 'Ikan kebanggaan laut Indonesia dengan sirip kuning keemasan dan kandungan DHA tinggi.',
    color: '#1E40AF',
    belly: '#E2E8F0',
    finColor: '#FACC15',
    patternColor: '#FDE047',
    shape: 'tuna',
    pattern: 'gradient',
  },
  {
    id: 'bawal_bintang',
    name: 'Ikan Bawal Bintang',
    latin: 'Trachinotus blochii',
    weightKg: '1.5 kg',
    rarity: 'Favorit',
    habitat: 'Teluk Tenang',
    fact: 'Memiliki tubuh wajik berkilau keemasan yang kaya vitamin B12 dan mineral laut.',
    color: '#64748B',
    belly: '#F8FAFC',
    finColor: '#FBBF24',
    patternColor: '#FEF3C7',
    shape: 'pomfret',
    pattern: 'gradient',
  },
];

function FishIllustration({
  fish,
  className = 'h-16 w-24',
}: {
  fish: CatchItem;
  className?: string;
}) {
  const isTuna = fish.shape === 'tuna';
  const isMilk = fish.shape === 'milkfish';
  const isPomfret = fish.shape === 'pomfret';
  const isGrouper = fish.shape === 'grouper';

  const rx = isPomfret ? 28 : isMilk ? 40 : 35;
  const ry = isPomfret ? 23 : isMilk ? 13 : isGrouper ? 20 : 18;
  const cx = 66;
  const cy = 40;

  return (
    <svg viewBox="0 0 120 80" className={className} aria-label={fish.name}>
      {/* Tail fin (caudal) */}
      {isTuna || isMilk || isPomfret ? (
        <polygon
          points={`34,${cy} 10,16 20,${cy} 10,64`}
          fill={fish.finColor}
          stroke={fish.patternColor}
          strokeWidth="1.2"
        />
      ) : (
        <path
          d={`M 36 ${cy} Q 14 18 14 ${cy} Q 14 62 36 ${cy} Z`}
          fill={fish.finColor}
          stroke={fish.patternColor}
          strokeWidth="1.2"
        />
      )}

      {/* Dorsal (top) fin */}
      {isTuna ? (
        <polygon points={`48,24 62,8 78,24`} fill={fish.finColor} />
      ) : isPomfret ? (
        <polygon points={`46,20 56,5 76,20`} fill={fish.finColor} />
      ) : (
        <path d={`M 42 25 Q 62 9 82 26 Z`} fill={fish.finColor} />
      )}

      {/* Ventral (bottom) fin */}
      <polygon points={`50,55 60,69 72,56`} fill={fish.finColor} opacity="0.92" />

      {/* Main body */}
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={fish.color} />

      {/* Lighter belly gradient */}
      <path
        d={`M ${cx - rx + 4} ${cy + 2} Q ${cx} ${cy + ry + 5} ${cx + rx - 4} ${cy + 2} Q ${cx} ${cy + 5} ${cx - rx + 4} ${cy + 2} Z`}
        fill={fish.belly}
        opacity="0.88"
      />

      {/* Species-specific skin patterns */}
      {fish.pattern === 'stripes' && (
        <g stroke={fish.patternColor} strokeWidth="2.4" strokeLinecap="round" opacity="0.65">
          <line x1="46" y1={cy - 10} x2="46" y2={cy + 8} />
          <line x1="55" y1={cy - 12} x2="55" y2={cy + 10} />
          <line x1="64" y1={cy - 12} x2="64" y2={cy + 10} />
          <line x1="73" y1={cy - 11} x2="73" y2={cy + 9} />
        </g>
      )}
      {fish.pattern === 'spots' && (
        <g fill={fish.patternColor} opacity="0.72">
          <circle cx="46" cy={cy - 5} r="2.6" />
          <circle cx="56" cy={cy - 9} r="2.2" />
          <circle cx="58" cy={cy + 2} r="2.8" />
          <circle cx="68" cy={cy - 6} r="2.5" />
          <circle cx="71" cy={cy + 4} r="2.3" />
          <circle cx="79" cy={cy - 3} r="2.1" />
        </g>
      )}
      {fish.pattern === 'waves' && (
        <path
          d={`M 42 ${cy - 8} Q 49 ${cy - 14} 56 ${cy - 8} T 70 ${cy - 8} T 82 ${cy - 6}`}
          fill="none"
          stroke={fish.patternColor}
          strokeWidth="2.4"
          opacity="0.7"
        />
      )}
      {fish.pattern === 'lateral' && (
        <line
          x1={cx - rx + 8}
          y1={cy - 1}
          x2={cx + rx - 14}
          y2={cy - 2}
          stroke={fish.patternColor}
          strokeWidth="2"
          opacity="0.75"
        />
      )}

      {/* Pectoral side fin */}
      <polygon
        points={`74,${cy + 2} 60,${cy + 12} 66,${cy + 1}`}
        fill={fish.finColor}
        opacity="0.9"
      />

      {/* Gill arc & mouth */}
      <path
        d={`M 83 ${cy - 10} Q 78 ${cy} 83 ${cy + 10}`}
        fill="none"
        stroke="#0F172A"
        strokeWidth="1.6"
        opacity="0.45"
      />
      <path
        d={`M ${cx + rx - 2} ${cy + 3} L ${cx + rx - 9} ${cy + 4}`}
        stroke="#0F172A"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.6"
      />

      {/* Bright eye */}
      <circle cx={cx + rx - 12} cy={cy - 5} r="4.2" fill="#FFFFFF" />
      <circle cx={cx + rx - 11} cy={cy - 5} r="2.2" fill="#0F172A" />
      <circle cx={cx + rx - 10} cy={cy - 6} r="0.8" fill="#FFFFFF" />
    </svg>
  );
}

type Phase = 'IDLE' | 'WAITING' | 'BITING' | 'REELING' | 'CAUGHT_CARD' | 'SUMMARY';

function playTone(freq: number, dur = 0.14, type: OscillatorType = 'sine') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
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
    // ignore audio block
  }
}

export function FishingGameModal({
  islandName,
  playerName = 'Kamu',
  playerAvatar,
  onClose,
  onUpdated,
}: FishingGameModalProps) {
  const TARGET_CATCHES = 3;
  const [phase, setPhase] = useState<Phase>('IDLE');
  const [catches, setCatches] = useState<CatchItem[]>([]);
  const [activeFish, setActiveFish] = useState<CatchItem>(NUSANTARA_FISH[0]);
  const [tension, setTension] = useState(50);
  const [reelProgress, setReelProgress] = useState(0);
  const [swimTick, setSwimTick] = useState(0);
  const [statusNote, setStatusNote] = useState(
    'Tekan "Lempar Kail" untuk mulai memancing dari dermaga bersama Pak Nelayan.',
  );
  const [submitting, setSubmitting] = useState(false);
  const [reward, setReward] = useState<{
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  const isPullingRef = useRef(false);
  const tensionRef = useRef(50);
  const progressRef = useRef(0);
  const waitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const biteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loopRef = useRef<number | null>(null);
  const phaseRef = useRef<Phase>('IDLE');
  phaseRef.current = phase;

  // Ambient underwater fish & wave animation tick
  useEffect(() => {
    const id = setInterval(() => {
      setSwimTick((t) => (t + 1) % 3600);
    }, 70);
    return () => clearInterval(id);
  }, []);

  const clearAllTimers = useCallback(() => {
    if (waitTimerRef.current) clearTimeout(waitTimerRef.current);
    if (biteTimeoutRef.current) clearTimeout(biteTimeoutRef.current);
    if (loopRef.current) cancelAnimationFrame(loopRef.current);
    waitTimerRef.current = null;
    biteTimeoutRef.current = null;
    loopRef.current = null;
  }, []);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  const submitFinalCatch = useCallback(
    async (count: number) => {
      setSubmitting(true);
      try {
        const res = await apiFetch<{
          xpAwarded: number;
          coinsAwarded: number;
          heartBonus: number;
          user: UserProfile;
        }>('/api/minigame/complete', {
          method: 'POST',
          body: JSON.stringify({ gameType: 'fishing', score: count }),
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

  const castLine = useCallback(() => {
    clearAllTimers();
    isPullingRef.current = false;
    setPhase('WAITING');
    setStatusNote('Pelampung mengapung di air laut... Tunggu sampai ikan menyambar umpan!');
    playTone(392, 0.12, 'triangle');

    const delayMs = 1100 + Math.random() * 1400;
    waitTimerRef.current = setTimeout(() => {
      if (phaseRef.current !== 'WAITING') return;
      const picked = NUSANTARA_FISH[Math.floor(Math.random() * NUSANTARA_FISH.length)];
      setActiveFish(picked);
      setPhase('BITING');
      setStatusNote('Ada tarikan ikan! Segera tekan "Tarik Kail Sekarang!" sebelum lepas!');
      playTone(659, 0.16, 'sine');

      biteTimeoutRef.current = setTimeout(() => {
        if (phaseRef.current === 'BITING') {
          setPhase('IDLE');
          setStatusNote('Ikan sempat melepaskan umpan. Lempar kail sekali lagi!');
          playTone(240, 0.2, 'sawtooth');
        }
      }, 3200);
    }, delayMs);
  }, [clearAllTimers]);

  const startReeling = useCallback(() => {
    clearAllTimers();
    tensionRef.current = 50;
    progressRef.current = 18;
    setTension(50);
    setReelProgress(18);
    setPhase('REELING');
    setStatusNote('Tahan tombol "Tarik Kail" saat di zona hijau agar ikan naik ke dermaga!');
    playTone(523, 0.14, 'triangle');

    let lastTime = performance.now();
    const tick = (now: number) => {
      if (phaseRef.current !== 'REELING') return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const wave = Math.sin(now / 260) * 14;
      const pullDelta = isPullingRef.current ? 46 : -34;
      tensionRef.current = Math.max(0, Math.min(100, tensionRef.current + (pullDelta + wave) * dt));
      setTension(Math.round(tensionRef.current));

      const inGreenZone = tensionRef.current >= 25 && tensionRef.current <= 78;
      if (inGreenZone) {
        progressRef.current = Math.min(100, progressRef.current + 36 * dt);
      } else {
        progressRef.current = Math.max(5, progressRef.current - 11 * dt);
      }
      setReelProgress(Math.round(progressRef.current));

      if (progressRef.current >= 100) {
        isPullingRef.current = false;
        playTone(784, 0.2, 'sine');
        setPhase('CAUGHT_CARD');
        setCatches((prev) => [...prev, activeFish]);
        return;
      }

      loopRef.current = requestAnimationFrame(tick);
    };
    loopRef.current = requestAnimationFrame(tick);
  }, [activeFish, clearAllTimers]);

  const handlePrimaryActionDown = () => {
    if (phase === 'IDLE') {
      castLine();
    } else if (phase === 'BITING') {
      startReeling();
    } else if (phase === 'REELING') {
      isPullingRef.current = true;
    }
  };

  const handlePrimaryActionUp = () => {
    isPullingRef.current = false;
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          if (phaseRef.current === 'IDLE') castLine();
          else if (phaseRef.current === 'BITING') startReeling();
        }
        if (phaseRef.current === 'REELING') {
          isPullingRef.current = true;
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isPullingRef.current = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [castLine, startReeling]);

  const handleNextOrFinish = () => {
    if (catches.length >= TARGET_CATCHES) {
      setPhase('SUMMARY');
      submitFinalCatch(catches.length);
    } else {
      castLine();
    }
  };

  const resetSession = () => {
    clearAllTimers();
    isPullingRef.current = false;
    setCatches([]);
    setReward(null);
    setTension(50);
    setReelProgress(0);
    setPhase('IDLE');
    setStatusNote('Tekan "Lempar Kail" untuk mulai memancing dari dermaga bersama Pak Nelayan.');
  };

  const inSafeZone = tension >= 25 && tension <= 78;

  // Player character styling derived from playerAvatar
  const skinCol = playerAvatar?.skinColor || '#F3C6A5';
  const shirtCol = playerAvatar?.shirtColor || '#2563EB';
  const pantsCol = playerAvatar?.pantsColor || '#1E3A8A';
  const hairCol = playerAvatar?.hairColor || '#1E293B';
  const isBald = playerAvatar?.hairStyle === 'bald';
  const isLongHair = playerAvatar?.hairStyle === 'long' || playerAvatar?.hairStyle === 'ponytail';
  const hasHat = playerAvatar?.accessory === 'explorer_hat';
  const hasGlasses = playerAvatar?.accessory === 'glasses';

  // Animated positions for swimming fish & bobber
  const bobFloatY =
    phase === 'BITING'
      ? 152 + Math.sin(swimTick * 0.9) * 5
      : phase === 'REELING'
        ? 142 + Math.sin(swimTick * 0.6) * 3
        : 141 + Math.sin(swimTick * 0.25) * 2.5;
  const bobX = phase === 'REELING' ? 320 - (reelProgress / 100) * 65 : 335;
  const rodBendY = phase === 'BITING' ? 70 : phase === 'REELING' ? 84 : 52;
  const rodTipX = phase === 'REELING' ? 236 : 246;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Clean Header */}
        <div className="flex items-center justify-between bg-sky-800 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <Fish className="h-6 w-6 text-yellow-300 shrink-0" />
            <div>
              <div className="text-xs font-medium text-sky-200">
                Dermaga Nelayan · {islandName}
              </div>
              <h2 className="text-lg font-extrabold">Memancing Ikan Nusantara (10 Jenis Ikan)</h2>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm font-bold text-yellow-300 tabular-nums">
              Tangkapan {catches.length}/{TARGET_CATCHES}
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

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {phase === 'SUMMARY' ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <Award className="h-9 w-9 text-amber-500 shrink-0" />
                <div>
                  <div className="text-base font-extrabold text-emerald-950">
                    Hebat, {playerName}! {catches.length} Ikan Nusantara Berhasil Ditangkap!
                  </div>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    Hasil tangkapan sehat kaya protein &amp; omega-3 untuk warga pulau.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50">
                {catches.map((fish, idx) => (
                  <div
                    key={`${fish.id}_${idx}`}
                    className="flex items-center gap-3 px-4 py-3 text-xs"
                  >
                    <div className="shrink-0 rounded-lg border border-sky-200 bg-white p-1.5">
                      <FishIllustration fish={fish} className="h-10 w-16" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-slate-900">{fish.name}</span>
                        <span className="text-[10px] font-semibold text-sky-700">
                          ({fish.rarity} · {fish.habitat})
                        </span>
                      </div>
                      <div className="text-slate-600 mt-0.5">{fish.fact}</div>
                    </div>
                    <span className="font-mono-tabular font-bold text-sky-700 shrink-0 ml-2">
                      {fish.weightKg}
                    </span>
                  </div>
                ))}
              </div>

              {submitting ? (
                <div className="text-center text-xs font-semibold text-slate-500 py-2">
                  Menyimpan hadiah XP &amp; Koin...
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

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetSession}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Main Lagi</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-sky-700 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-sky-800 cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : phase === 'CAUGHT_CARD' ? (
            <div className="space-y-4 text-center py-2">
              <div className="mx-auto flex h-28 w-40 items-center justify-center rounded-2xl bg-gradient-to-b from-sky-50 to-cyan-100 border border-sky-200 shadow-inner">
                <FishIllustration fish={activeFish} className="h-20 w-32" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    Berhasil Ditangkap · {activeFish.weightKg} · {activeFish.rarity}
                  </span>
                </div>
                <h3 className="mt-1 text-xl font-extrabold text-slate-900">{activeFish.name}</h3>
                <div className="text-[11px] italic text-slate-500">
                  {activeFish.latin} · Habitat: {activeFish.habitat}
                </div>
                <p className="mx-auto mt-2 max-w-md text-xs text-slate-600 leading-relaxed">
                  {activeFish.fact}
                </p>
              </div>
              <button
                type="button"
                onClick={handleNextOrFinish}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {catches.length >= TARGET_CATCHES ? 'Klaim Hadiah Memancing' : 'Lanjut Lempar Kail'}
                </span>
              </button>
            </div>
          ) : (
            <>
              {/* Natural Illustrated Pier with Player Avatar + Pak Nelayan NPC + Swimming Fish */}
              <div className="relative overflow-hidden rounded-xl border border-sky-200 bg-gradient-to-b from-sky-200 via-sky-100 to-cyan-700">
                <svg viewBox="0 0 640 275" className="w-full h-56 sm:h-64 block">
                  <defs>
                    <linearGradient id="oceanGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.9" />
                      <stop offset="55%" stopColor="#0369A1" stopOpacity="0.95" />
                      <stop offset="100%" stopColor="#0F172A" stopOpacity="0.98" />
                    </linearGradient>
                    <linearGradient id="sunBeam" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#0284C7" stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  {/* Warm tropical sky, sun & soft clouds */}
                  <circle cx="565" cy="46" r="24" fill="#FDE047" />
                  <circle cx="565" cy="46" r="34" fill="#FEF08A" opacity="0.32" />
                  <g fill="#FFFFFF" opacity="0.88">
                    <ellipse cx="290" cy="36" rx="28" ry="11" />
                    <ellipse cx="315" cy="33" rx="22" ry="12" />
                    <ellipse cx="445" cy="52" rx="30" ry="10" />
                  </g>

                  {/* Distant green island & fishing sailboat on the horizon */}
                  <path d="M 380 142 Q 445 96 525 142 Z" fill="#10B981" />
                  <path d="M 480 142 Q 555 108 625 142 Z" fill="#059669" />
                  <g transform={`translate(${545 - ((swimTick * 0.35) % 85)}, 129)`}>
                    <polygon points="0,10 26,10 21,15 5,15" fill="#78350F" />
                    <line x1="13" y1="10" x2="13" y2="-10" stroke="#451A03" strokeWidth="1.5" />
                    <polygon points="13,-9 24,8 13,8" fill="#FFFFFF" />
                  </g>

                  {/* Sandy shore & coconut palm tree on left */}
                  <path d="M 0 116 Q 60 110 105 142 L 0 142 Z" fill="#FDE68A" />
                  <path d="M 16 116 Q 22 72 34 42" fill="none" stroke="#92400E" strokeWidth="8" strokeLinecap="round" />
                  <g fill="#16A34A">
                    <path d="M 34 42 Q 8 34 2 50 Q 20 45 34 42 Z" />
                    <path d="M 34 42 Q 16 20 8 28 Q 25 32 34 42 Z" />
                    <path d="M 34 42 Q 56 20 66 34 Q 48 34 34 42 Z" />
                    <path d="M 34 42 Q 62 42 64 56 Q 48 48 34 42 Z" />
                  </g>

                  {/* Ocean water & underwater sunbeams */}
                  <rect x="0" y="140" width="640" height="135" fill="url(#oceanGrad)" />
                  <polygon points="260,140 315,140 355,275 215,275" fill="url(#sunBeam)" />
                  <polygon points="430,140 480,140 535,275 390,275" fill="url(#sunBeam)" />

                  {/* Swaying seagrass & reef rocks at seabed */}
                  <g fill="#1E293B" opacity="0.55">
                    <ellipse cx="145" cy="268" rx="36" ry="12" />
                    <ellipse cx="485" cy="266" rx="44" ry="14" />
                  </g>
                  <g stroke="#10B981" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.72">
                    <path d="M 275 275 Q 268 250 278 232" />
                    <path d="M 285 275 Q 292 252 284 228" />
                    <path d="M 465 275 Q 456 246 468 224" />
                    <path d="M 555 275 Q 562 248 552 230" />
                  </g>

                  {/* Wooden Pier Pilings submerged into the water */}
                  <rect x="28" y="122" width="14" height="115" fill="#78350F" />
                  <rect x="112" y="122" width="14" height="120" fill="#78350F" />
                  <rect x="188" y="122" width="14" height="125" fill="#78350F" />
                  <rect x="28" y="142" width="14" height="22" fill="#451A03" opacity="0.7" />
                  <rect x="112" y="142" width="14" height="22" fill="#451A03" opacity="0.7" />
                  <rect x="188" y="142" width="14" height="22" fill="#451A03" opacity="0.7" />

                  {/* Pier Wooden Deck & Handrail */}
                  <rect x="0" y="114" width="212" height="14" rx="3" fill="#B45309" />
                  <rect x="0" y="124" width="212" height="5" fill="#78350F" />
                  <rect x="0" y="92" width="110" height="5" rx="2" fill="#92400E" />
                  <rect x="28" y="92" width="6" height="24" fill="#78350F" />
                  <rect x="100" y="92" width="6" height="24" fill="#78350F" />

                  {/* Catch bucket with fish tail beside pier anglers */}
                  <polygon points="84,96 104,96 101,114 87,114" fill="#0EA5E9" stroke="#0369A1" strokeWidth="1.5" />
                  <polygon points="94,88 100,96 89,96" fill="#EF4444" />

                  {/* NPC PAK NELAYAN sitting on wooden crate with bamboo caping hat */}
                  <g transform="translate(122, 68)">
                    {/* Wooden crate */}
                    <rect x="-12" y="28" width="24" height="18" rx="2" fill="#92400E" stroke="#78350F" strokeWidth="1.5" />
                    {/* Legs & boots */}
                    <path d="M 4 28 L 16 32 L 16 45" stroke="#1E3A8A" strokeWidth="6" strokeLinecap="round" fill="none" />
                    {/* Torso */}
                    <rect x="-7" y="9" width="16" height="21" rx="4" fill="#0284C7" />
                    {/* Head */}
                    <circle cx="2" cy="1" r="8" fill="#E5B28A" />
                    <circle cx="5" cy="0" r="1.2" fill="#0F172A" />
                    {/* Traditional Caping / Straw Hat */}
                    <polygon points="-13,-3 17,-3 2,-13" fill="#FDE047" stroke="#D97706" strokeWidth="1.2" />
                    {/* Arm holding bamboo rod */}
                    <line x1="6" y1="14" x2="18" y2="18" stroke="#E5B28A" strokeWidth="4.5" strokeLinecap="round" />
                    <line x1="15" y1="20" x2="48" y2="2" stroke="#D97706" strokeWidth="2.5" strokeLinecap="round" />
                    <text x="-18" y="-17" fontSize="8.5" fontWeight="bold" fill="#0F172A">
                      Pak Nelayan
                    </text>
                  </g>

                  {/* PLAYER AVATAR ("Orang Kita") fishing at the edge of the pier */}
                  <g transform={`translate(174, ${phase === 'REELING' ? 62 : 64})`}>
                    {/* Legs sitting over pier edge */}
                    <path d="M 2 32 L 15 38 L 17 50" stroke={pantsCol} strokeWidth="6.5" strokeLinecap="round" fill="none" />
                    {/* Torso with player's shirt color */}
                    <rect x="-7" y="10" width="16" height="24" rx="5" fill={shirtCol} />
                    {/* Hair back if long */}
                    {isLongHair && !isBald && (
                      <rect x="-8" y="-4" width="9" height="18" rx="4" fill={hairCol} />
                    )}
                    {/* Head */}
                    <circle cx="2" cy="1" r="8.5" fill={skinCol} />
                    {!isBald && (
                      <path d="M -6 -1 Q 2 -11 10 -1 Z" fill={hairCol} />
                    )}
                    {hasHat && (
                      <g>
                        <rect x="-8" y="-7" width="20" height="3" rx="1.5" fill="#D97706" />
                        <rect x="-5" y="-12" width="14" height="6" rx="2" fill="#B45309" />
                      </g>
                    )}
                    {hasGlasses && (
                      <rect x="2" y="-2" width="7" height="3.5" rx="1" fill="none" stroke="#0F172A" strokeWidth="1.2" />
                    )}
                    <circle cx="6" cy="0" r="1.2" fill="#0F172A" />
                    {/* Arm gripping fishing rod */}
                    <line
                      x1="6"
                      y1="15"
                      x2={phase === 'REELING' ? 14 : 18}
                      y2={phase === 'REELING' ? 11 : 17}
                      stroke={skinCol}
                      strokeWidth="4.5"
                      strokeLinecap="round"
                    />
                    <rect x="-14" y="-24" width="38" height="12" rx="4" fill="#0F172A" opacity="0.78" />
                    <text x="5" y="-15.5" fontSize="7.5" fontWeight="bold" textAnchor="middle" fill="#FEF08A">
                      {playerName.slice(0, 8)}
                    </text>
                  </g>

                  {/* Player's Flexible Fishing Rod & Line */}
                  <path
                    d={`M 188 80 Q 218 ${rodBendY - 12} ${rodTipX} ${rodBendY}`}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                  {phase !== 'IDLE' && (
                    <line
                      x1={rodTipX}
                      y1={rodBendY}
                      x2={bobX}
                      y2={bobFloatY}
                      stroke="#FFFFFF"
                      strokeWidth="1.8"
                      strokeDasharray={phase === 'WAITING' ? '4 3' : undefined}
                    />
                  )}

                  {/* Water surface wave crest */}
                  <path
                    d="M 0 140 Q 40 134 80 140 T 160 140 T 240 140 T 320 140 T 400 140 T 480 140 T 560 140 T 640 140"
                    fill="none"
                    stroke="#BAE6FD"
                    strokeWidth="3"
                  />

                  {/* Bobber & Splash Ripples */}
                  {phase !== 'IDLE' && (
                    <g transform={`translate(${bobX}, ${bobFloatY})`}>
                      <circle r="7.5" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2.2" />
                      <path d="M -7 0 A 7 7 0 0 0 7 0 Z" fill="#FFFFFF" />
                      {phase === 'BITING' && (
                        <>
                          <ellipse cx="0" cy="2" rx="22" ry="6" fill="none" stroke="#FEF08A" strokeWidth="2.5" />
                          <ellipse cx="0" cy="2" rx="34" ry="9" fill="none" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.7" />
                        </>
                      )}
                    </g>
                  )}

                  {/* Multiple Colorful Illustrated Fish Swimming Toward the Angler */}
                  {NUSANTARA_FISH.slice(0, 5).map((swimFish, idx) => {
                    const baseSpeed = 1.45 + idx * 0.32;
                    const rawX = (idx * 135 - swimTick * baseSpeed) % 500;
                    const fishX = 145 + (rawX < 0 ? rawX + 500 : rawX);
                    const fishY = 172 + idx * 19 + Math.sin(swimTick * 0.16 + idx) * 4;
                    return (
                      <g
                        key={swimFish.id}
                        transform={`translate(${fishX}, ${fishY}) scale(-0.45, 0.45)`}
                        opacity={phase === 'REELING' || phase === 'BITING' ? 0.65 : 0.9}
                      >
                        <ellipse cx="0" cy="0" rx="28" ry="14" fill={swimFish.color} />
                        <ellipse cx="0" cy="4" rx="20" ry="7" fill={swimFish.belly} opacity="0.8" />
                        <polygon points="-24,0 -42,-12 -36,0 -42,12" fill={swimFish.finColor} />
                        <circle cx="17" cy="-4" r="3" fill="#FFFFFF" />
                        <circle cx="18" cy="-4" r="1.5" fill="#0F172A" />
                      </g>
                    );
                  })}

                  {/* Active Fish tugging right near the hook facing directly toward the angler */}
                  {(phase === 'BITING' || phase === 'REELING') && (
                    <g
                      transform={`translate(${bobX + 16}, ${bobFloatY + 34 + Math.sin(swimTick * 0.8) * 4}) scale(-0.55, 0.55)`}
                    >
                      <ellipse cx="0" cy="0" rx="30" ry="16" fill={activeFish.color} stroke="#FEF08A" strokeWidth="2.5" />
                      <polygon points="-26,0 -46,-14 -38,0 -46,14" fill={activeFish.finColor} />
                      <circle cx="18" cy="-4" r="3.5" fill="#FFFFFF" />
                      <circle cx="19" cy="-4" r="1.8" fill="#0F172A" />
                    </g>
                  )}
                </svg>

                <div className="bg-slate-900/90 px-4 py-2.5 text-center text-xs font-bold text-white">
                  {statusNote}
                </div>
              </div>

              {/* Interactive Tarik-Ulur Meter during Reeling */}
              {phase === 'REELING' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-700">Ketegangan Senar (Jaga di Zona Hijau)</span>
                      <span className={inSafeZone ? 'text-emerald-700' : 'text-rose-700'}>
                        {inSafeZone ? 'Stabil' : tension < 25 ? 'Terlalu Kendur' : 'Terlalu Kencang'} · {tension}%
                      </span>
                    </div>
                    <div className="relative h-6 w-full overflow-hidden rounded-lg bg-slate-200">
                      <div
                        className="absolute inset-y-0 bg-emerald-400/45 border-x-2 border-emerald-600"
                        style={{ left: '25%', width: '53%' }}
                      />
                      <div
                        className="absolute inset-y-0.5 w-3 -translate-x-1/2 rounded bg-slate-900 shadow"
                        style={{ left: `${tension}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-700">Progres Tarikan Ikan</span>
                      <span className="text-sky-700 tabular-nums">{reelProgress}%</span>
                    </div>
                    <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full bg-sky-600 transition-transform"
                        style={{ width: `${reelProgress}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Caught List Preview + Main Interactive Button */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Anchor className="h-4 w-4 text-sky-700 shrink-0" />
                  <span>
                    {catches.length === 0
                      ? 'Target: Tangkap 3 ikan Nusantara untuk hadiah XP, Koin & Hati.'
                      : `Sudah didapat: ${catches.map((c) => c.name).join(', ')}`}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={phase === 'WAITING'}
                  onMouseDown={handlePrimaryActionDown}
                  onMouseUp={handlePrimaryActionUp}
                  onMouseLeave={handlePrimaryActionUp}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    handlePrimaryActionDown();
                  }}
                  onTouchEnd={(e) => {
                    e.preventDefault();
                    handlePrimaryActionUp();
                  }}
                  className={`min-h-[46px] min-w-[195px] rounded-xl px-6 py-3 text-sm font-extrabold shadow-md transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-wait ${
                    phase === 'BITING'
                      ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                      : phase === 'REELING'
                        ? 'bg-emerald-600 text-white active:bg-emerald-700'
                        : 'bg-sky-700 text-white hover:bg-sky-800'
                  }`}
                >
                  {phase === 'IDLE'
                    ? 'Lempar Kail'
                    : phase === 'WAITING'
                      ? 'Menunggu Umpan...'
                      : phase === 'BITING'
                        ? 'Tarik Kail Sekarang!'
                        : 'Tahan: Tarik Kail'}
                </button>
              </div>

              {/* Illustrated Guide of All 10 Nusantara Fish Species */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    Jenis &amp; Gambar Ikan Perairan Dermaga (10 Spesies)
                  </span>
                  <span className="text-[11px] font-semibold text-sky-700">
                    Spasi / Klik Tombol untuk Memancing
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {NUSANTARA_FISH.map((f) => {
                    const caught = catches.some((c) => c.id === f.id);
                    return (
                      <div
                        key={f.id}
                        className={`flex flex-col items-center rounded-lg border p-2 text-center ${
                          caught
                            ? 'border-emerald-400 bg-emerald-50/70'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <FishIllustration fish={f} className="h-10 w-16" />
                        <div className="mt-1 text-[11px] font-bold text-slate-900 leading-tight">
                          {f.name}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {caught ? '✓ Tertangkap' : `${f.rarity} · ${f.weightKg}`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
