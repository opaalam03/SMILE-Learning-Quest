import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  CircleDot,
  Coins,
  Crosshair,
  Flag,
  Heart,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { shuffleOptionsRandom } from '../lib/shuffle';
import type { UserProfile } from '../types/game';

interface MarbleGameModalProps {
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

interface MarbleBall {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  isGold?: boolean;
  out: boolean;
}

interface MarbleMathQuestion {
  id: string;
  title: string;
  prompt: string;
  options: string[];
  correctIdx: number;
  explanation: string;
}

type RaceDifficulty = 'normal' | 'sandstorm' | 'master';

interface RaceRacer {
  id: number;
  name: string;
  colorName: string;
  color: string;
  ring: string;
  wx: number; // world forward distance along track (0 .. TRACK_LEN)
  lane: number; // 0..4 parallel lanes
  visualLane: number; // smoothly interpolated lane for rendering
  vx: number; // forward speed along slope
  jumpZ: number; // height above track surface (for spring jumps)
  vz: number;
  spin: number;
  progress: number; // 0..100
  boostTimer: number;
  sandTimer: number;
  aiThinkCooldown: number;
  finishedOrder: number | null;
  finishTimeMs: number | null;
}

interface RaceParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface TrackItem {
  id: number;
  wx: number;
  lane: number;
  kind: 'turbo' | 'sand' | 'spring' | 'rock';
  width: number;
}

const RACE_WIDTH = 440;
const RACE_HEIGHT = 320;
const MARBLE_R = 9;
const START_WX = 64;
const FINISH_WX = 1760;
const TRACK_LEN = 1840;
const LANE_COUNT = 5;
const LANE_SPACING = 22;

// Downhill base inclination (pixels vertical drop per world px) + steep wave hills
const BASE_SLOPE = 0.24; // ~13.5 deg constant downhill forward incline

function getTrackWaveY(wx: number): number {
  // Adds thrilling rolling hills & steep drops along the downhill mountain slope
  return (
    Math.sin(wx * 0.0085) * 18 +
    Math.sin(wx * 0.021) * 7 +
    (wx > 580 && wx < 980 ? ((wx - 580) / 400) * 34 : wx >= 980 ? 34 : 0)
  );
}

// Positive value means steeper downhill forward acceleration!
function getLocalSlopeSteepness(wx: number): number {
  const dy1 = BASE_SLOPE * 4 + (getTrackWaveY(wx + 4) - getTrackWaveY(wx));
  return dy1 / 4; // dimensionless tan(theta), ~0.10 to ~0.48
}

function buildTrackItems(): TrackItem[] {
  const items: TrackItem[] = [];
  let idSeq = 1;
  // Fair, varied lane hazards & boosters from wx=210 to wx=1660
  const segments = [210, 340, 470, 610, 750, 890, 1030, 1170, 1310, 1450, 1590];
  segments.forEach((segX, sIdx) => {
    const turboLane = (sIdx * 2 + 1) % LANE_COUNT;
    const sandLane = (sIdx * 2 + 3) % LANE_COUNT;
    const rockLane = (sIdx * 3 + 2) % LANE_COUNT;
    const springLane = (sIdx * 2 + 4) % LANE_COUNT;

    items.push({ id: idSeq++, wx: segX + 10, lane: turboLane, kind: 'turbo', width: 52 });
    if (sandLane !== turboLane) {
      items.push({ id: idSeq++, wx: segX + 35, lane: sandLane, kind: 'sand', width: 58 });
    }
    if (sIdx % 2 === 0 && springLane !== turboLane && springLane !== sandLane) {
      items.push({ id: idSeq++, wx: segX + 5, lane: springLane, kind: 'spring', width: 38 });
    }
    if (sIdx >= 1 && rockLane !== turboLane && rockLane !== springLane) {
      items.push({ id: idSeq++, wx: segX + 68, lane: rockLane, kind: 'rock', width: 24 });
    }
  });
  return items;
}

const RACE_ITEMS = buildTrackItems();

const RACE_PARTICIPANTS = [
  { id: 1, name: 'Merah Merapi', colorName: 'Merah', color: '#EF4444', ring: '#991B1B' },
  { id: 2, name: 'Biru Samudra', colorName: 'Biru', color: '#2563EB', ring: '#1E3A8A' },
  { id: 3, name: 'Hijau Zamrud', colorName: 'Hijau', color: '#10B981', ring: '#065F46' },
  { id: 4, name: 'Emas Nusantara', colorName: 'Emas', color: '#FACC15', ring: '#92400E' },
  { id: 5, name: 'Ungu Angkasa', colorName: 'Ungu', color: '#A855F7', ring: '#581C87' },
];

const DIFFICULTY_META: Record<
  RaceDifficulty,
  {
    label: string;
    desc: string;
    aiSpeedFactor: number;
    maxBonus: number;
    windStrength: number;
    sandDrag: number;
    aiLaneSkill: number;
  }
> = {
  normal: {
    label: 'Normal',
    desc: 'Turunan seimbang · Bonus Juara +35',
    aiSpeedFactor: 0.96,
    maxBonus: 35,
    windStrength: 0,
    sandDrag: 0.91,
    aiLaneSkill: 0.35,
  },
  sandstorm: {
    label: 'Badai Pasir',
    desc: 'Angin berubah & pasir lebih berat · Bonus +40',
    aiSpeedFactor: 1.04,
    maxBonus: 40,
    windStrength: 0.045,
    sandDrag: 0.85,
    aiLaneSkill: 0.58,
  },
  master: {
    label: 'Master Turbo',
    desc: 'Lawan gesit mengejar turbo · Bonus +45',
    aiSpeedFactor: 1.12,
    maxBonus: 45,
    windStrength: 0.065,
    sandDrag: 0.84,
    aiLaneSkill: 0.82,
  },
};

function createInitialRacers(): RaceRacer[] {
  // ALL 5 racers start side-by-side at the EXACT SAME starting line (START_WX) — nobody starts in last place!
  return RACE_PARTICIPANTS.map((p, idx) => ({
    id: p.id,
    name: p.name,
    colorName: p.colorName,
    color: p.color,
    ring: p.ring,
    wx: START_WX,
    lane: idx,
    visualLane: idx,
    vx: 0,
    jumpZ: 0,
    vz: 0,
    spin: 0,
    progress: 0,
    boostTimer: 0,
    sandTimer: 0,
    aiThinkCooldown: 20 + idx * 7,
    finishedOrder: null,
    finishTimeMs: null,
  }));
}

function playRaceTone(freq: number, dur = 0.11) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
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

const MARBLE_MATH_BANK: MarbleMathQuestion[] = [
  {
    id: 'mb_1',
    title: 'Hitung Sisa Kelereng dalam Kalang',
    prompt:
      'Di dalam lingkaran ada 12 kelereng. Pada sentilan pertama kamu mengeluarkan 4 kelereng, lalu sentilan kedua mengeluarkan 3 kelereng lagi. Berapa sisa kelereng di dalam lingkaran?',
    options: ['5 butir', '7 butir', '4 butir', '6 butir'],
    correctIdx: 0,
    explanation: 'Sisa kelereng = 12 − (4 + 3) = 12 − 7 = 5 butir.',
  },
  {
    id: 'mb_2',
    title: 'Rasio Kelereng Biru dan Merah',
    prompt:
      'Perbandingan kelereng biru dan merah dalam kantong adalah 2 : 3. Jika jumlah seluruh kelereng adalah 20 butir, berapa banyak kelereng biru?',
    options: ['8 butir', '12 butir', '10 butir', '6 butir'],
    correctIdx: 0,
    explanation: 'Kelereng biru = (2 / (2 + 3)) × 20 = (2 / 5) × 20 = 8 butir.',
  },
  {
    id: 'mb_3',
    title: 'Peluang Mengenai Kelereng Emas',
    prompt:
      'Di arena terdapat 8 kelereng biasa dan 2 kelereng emas (total 10 butir). Jika 1 kelereng tersentil keluar secara acak, berapa persen peluang yang keluar adalah kelereng emas?',
    options: ['20%', '25%', '10%', '40%'],
    correctIdx: 0,
    explanation: 'Peluang = 2 / 10 = 0,20 = 20%.',
  },
  {
    id: 'mb_4',
    title: 'Berbagi Kelereng Sama Rata',
    prompt:
      'Kamu memenangkan 24 kelereng dan ingin membagikannya sama rata kepada 4 orang teman bermain (termasuk dirimu, jadi total 4 anak). Berapa butir kelereng diterima tiap anak?',
    options: ['6 butir', '8 butir', '4 butir', '5 butir'],
    correctIdx: 0,
    explanation: '24 ÷ 4 = 6 butir kelereng per anak secara adil.',
  },
];

const CENTER_X = 180;
const CENTER_Y = 145;
const RING_R = 86;

function createInitialTargets(): MarbleBall[] {
  const palette = ['#2563EB', '#10B981', '#EC4899', '#38BDF8', '#A855F7', '#EF4444'];
  const list: MarbleBall[] = [
    {
      id: 0,
      x: CENTER_X,
      y: CENTER_Y,
      vx: 0,
      vy: 0,
      r: 11,
      color: '#FACC15',
      isGold: true,
      out: false,
    },
  ];
  palette.forEach((col, i) => {
    const a = (i / palette.length) * Math.PI * 2;
    list.push({
      id: i + 1,
      x: CENTER_X + Math.cos(a) * 34,
      y: CENTER_Y + Math.sin(a) * 34,
      vx: 0,
      vy: 0,
      r: 10,
      color: col,
      out: false,
    });
  });
  return list;
}

export function MarbleGameModal({ onClose, onUpdated }: MarbleGameModalProps) {
  const [mode, setMode] = useState<'flick' | 'race'>('race');

  // --- Mode 1: Sentil Kelereng (Kalang) ---
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetsRef = useRef<MarbleBall[]>(createInitialTargets());
  const strikerRef = useRef<MarbleBall>({
    id: 99,
    x: CENTER_X,
    y: 262,
    vx: 0,
    vy: 0,
    r: 12,
    color: '#0F172A',
    out: false,
  });
  const isMovingRef = useRef(false);

  const [aimDeg, setAimDeg] = useState(0);
  const [powerPct, setPowerPct] = useState(72);
  const [shotsLeft, setShotsLeft] = useState(5);
  const [knockedOutCount, setKnockedOutCount] = useState(0);
  const [aimGuideUnlocked, setAimGuideUnlocked] = useState(false);

  // --- Mode 2: Balapan Kelereng 5 Peserta Menuruni Lereng Miring ---
  const raceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const racersRef = useRef<RaceRacer[]>(createInitialRacers());
  const particlesRef = useRef<RaceParticle[]>([]);
  const raceStartedAtRef = useRef<number>(0);
  const finishCounterRef = useRef<number>(0);
  const windForceRef = useRef<number>(0);
  const gaugePosRef = useRef<number>(50);
  const camWxRef = useRef<number>(START_WX);
  const lastPedalAtRef = useRef<number>(0);

  const [difficulty, setDifficulty] = useState<RaceDifficulty>('normal');
  const [pickedRacerId, setPickedRacerId] = useState<number>(1);
  const [raceStatus, setRaceStatus] = useState<'idle' | 'running' | 'finished'>('idle');
  const [raceStandings, setRaceStandings] = useState<RaceRacer[]>(createInitialRacers());
  const [raceBestBonus, setRaceBestBonus] = useState(0);
  const [turboCharges, setTurboCharges] = useState(3);
  const [gaugePct, setGaugePct] = useState(50);
  const [windLabel, setWindLabel] = useState('Tenang');
  const [commentary, setCommentary] = useState<string>(
    'Semua peserta start sejajar! Gunakan ↑/↓ pindah jalur ke Pad TURBO, → untuk pacu maju, dan Spasi untuk Turbo!',
  );

  // --- Shuffled Math Questions ---
  const [mathQuestions] = useState<MarbleMathQuestion[]>(() =>
    MARBLE_MATH_BANK.map((q) => {
      const s = shuffleOptionsRandom(q.options, q.correctIdx);
      return { ...q, options: s.options, correctIdx: s.correctIndex };
    }),
  );
  const [mathIdx, setMathIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [mathCorrectCount, setMathCorrectCount] = useState(0);
  const [answeredIds, setAnsweredIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [rewardResult, setRewardResult] = useState<{
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  const totalScore = Math.min(100, knockedOutCount * 10 + mathCorrectCount * 15 + raceBestBonus);

  const spawnSparks = useCallback((x: number, y: number, color: string, count = 8) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.8 + Math.random() * 2.4;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 0.5,
        life: 18 + Math.floor(Math.random() * 12),
        maxLife: 30,
        color,
        size: 2 + Math.random() * 2.2,
      });
    }
    if (particlesRef.current.length > 100) {
      particlesRef.current.splice(0, particlesRef.current.length - 100);
    }
  }, []);

  const handleChangeLane = useCallback(
    (delta: -1 | 1) => {
      if (raceStatus !== 'running') return;
      const target = racersRef.current.find((r) => r.id === pickedRacerId);
      if (!target || target.finishedOrder !== null) return;
      const nextLane = Math.max(0, Math.min(LANE_COUNT - 1, target.lane + delta));
      if (nextLane !== target.lane) {
        target.lane = nextLane;
        playRaceTone(delta < 0 ? 520 : 440, 0.06);
      }
    },
    [pickedRacerId, raceStatus],
  );

  const handlePedalForward = useCallback(() => {
    if (raceStatus !== 'running') return;
    const now = Date.now();
    if (now - lastPedalAtRef.current < 160) return;
    lastPedalAtRef.current = now;
    const target = racersRef.current.find((r) => r.id === pickedRacerId);
    if (!target || target.finishedOrder !== null) return;
    target.vx = Math.min(8.2, target.vx + 0.65);
    target.boostTimer = Math.max(target.boostTimer, 10);
    playRaceTone(490, 0.05);
  }, [pickedRacerId, raceStatus]);

  const handleTurboBoost = useCallback(() => {
    if (raceStatus !== 'running' || turboCharges <= 0) return;
    const target = racersRef.current.find((r) => r.id === pickedRacerId);
    if (!target || target.finishedOrder !== null) return;

    const g = gaugePosRef.current;
    const isPerfect = g >= 34 && g <= 66;
    const isGood = g >= 20 && g <= 80;

    setTurboCharges((c) => Math.max(0, c - 1));

    if (isPerfect) {
      target.vx = Math.min(9.5, target.vx + 3.4);
      target.boostTimer = 46;
      playRaceTone(784, 0.14);
      setCommentary(`TURBO SEMPURNA! ${target.name} meluncur kencang menuruni lereng!`);
    } else if (isGood) {
      target.vx = Math.min(8.2, target.vx + 1.9);
      target.boostTimer = 26;
      playRaceTone(587, 0.1);
      setCommentary(`Dorongan bagus! ${target.name} menambah laju ke depan!`);
    } else {
      target.vx = Math.min(7.2, target.vx + 0.75);
      playRaceTone(280, 0.1);
      setCommentary(`Kurang tepat di zona hijau! Bidik tengah pengukur untuk turbo penuh.`);
    }
  }, [pickedRacerId, raceStatus, turboCharges]);

  useEffect(() => {
    if (mode !== 'race' || raceStatus !== 'running') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        handleTurboBoost();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        handleChangeLane(-1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        handleChangeLane(1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        handlePedalForward();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleChangeLane, handlePedalForward, handleTurboBoost, mode, raceStatus]);

  // Mode 1 Effect: Kalang Circular Canvas
  useEffect(() => {
    if (mode !== 'flick') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;

    const stepPhysics = () => {
      const striker = strikerRef.current;
      const all = [striker, ...targetsRef.current.filter((m) => !m.out)];

      let anyMoving = false;
      for (const b of all) {
        b.x += b.vx;
        b.y += b.vy;
        b.vx *= 0.965;
        b.vy *= 0.965;
        if (Math.hypot(b.vx, b.vy) < 0.08) {
          b.vx = 0;
          b.vy = 0;
        } else {
          anyMoving = true;
        }
      }

      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i];
          const b = all[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = a.r + b.r;
          if (dist > 0.001 && dist < minDist) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;
            a.x -= nx * (overlap * 0.5);
            a.y -= ny * (overlap * 0.5);
            b.x += nx * (overlap * 0.5);
            b.y += ny * (overlap * 0.5);

            const dvx = a.vx - b.vx;
            const dvy = a.vy - b.vy;
            const dot = dvx * nx + dvy * ny;
            if (dot > 0) {
              a.vx -= dot * nx * 0.92;
              a.vy -= dot * ny * 0.92;
              b.vx += dot * nx * 0.92;
              b.vy += dot * ny * 0.92;
            }
          }
        }
      }

      let newlyOut = 0;
      for (const m of targetsRef.current) {
        if (!m.out && Math.hypot(m.x - CENTER_X, m.y - CENTER_Y) > RING_R + 6) {
          m.out = true;
          newlyOut += m.isGold ? 2 : 1;
        }
      }
      if (newlyOut > 0) {
        setKnockedOutCount((prev) => prev + newlyOut);
      }

      if (isMovingRef.current && !anyMoving) {
        isMovingRef.current = false;
        striker.x = CENTER_X;
        striker.y = 262;
        striker.vx = 0;
        striker.vy = 0;
      }
    };

    const draw = () => {
      stepPhysics();

      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#FEF3C7';
      ctx.fillRect(0, 0, w, h);

      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, RING_R, 0, Math.PI * 2);
      ctx.fillStyle = '#FDE68A';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#EA580C';
      ctx.stroke();

      const striker = strikerRef.current;
      if (!isMovingRef.current) {
        const rad = ((aimDeg - 90) * Math.PI) / 180;
        const guideLen = aimGuideUnlocked ? 190 : 75;
        ctx.save();
        ctx.strokeStyle = aimGuideUnlocked ? '#059669' : '#64748B';
        ctx.lineWidth = aimGuideUnlocked ? 2.5 : 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(striker.x, striker.y);
        ctx.lineTo(striker.x + Math.cos(rad) * guideLen, striker.y + Math.sin(rad) * guideLen);
        ctx.stroke();
        ctx.restore();
      }

      for (const m of targetsRef.current) {
        if (m.out) continue;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = m.color;
        ctx.fill();
        ctx.lineWidth = m.isGold ? 2.5 : 1.5;
        ctx.strokeStyle = m.isGold ? '#B45309' : '#1E293B';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(m.x - m.r * 0.3, m.y - m.r * 0.3, m.r * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(striker.x, striker.y, striker.r, 0, Math.PI * 2);
      ctx.fillStyle = '#1D4ED8';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(`Sisa Sentilan: ${shotsLeft}`, 12, 20);
      ctx.fillText(`Poin Keluar: ${knockedOutCount}`, w - 102, 20);

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [mode, aimDeg, aimGuideUnlocked, knockedOutCount, shotsLeft]);

  // Mode 2 Effect: Downhill 5-Lane Forward Marble Race with Real Inclination, Lane Switching & Turbo
  useEffect(() => {
    if (mode !== 'race') return;
    const canvas = raceCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let tick = 0;
    const diffCfg = DIFFICULTY_META[difficulty];

    // Map world (wx, laneIndex, jumpZ) to visible inclined screen (sx, sy)
    const worldToScreen = (wx: number, laneVal: number, jumpZ = 0) => {
      const camX = camWxRef.current;
      const baseCamY = camX * BASE_SLOPE + getTrackWaveY(camX);
      const worldY = wx * BASE_SLOPE + getTrackWaveY(wx);
      const sx = 95 + (wx - camX);
      // Clear downward incline across screen plus lane offset
      const sy = 92 + (worldY - baseCamY) + laneVal * LANE_SPACING - jumpZ;
      return { sx, sy };
    };

    const stepPhysics = () => {
      const racers = racersRef.current;

      for (const r of racers) {
        if (r.finishedOrder !== null) continue;

        if (r.boostTimer > 0) r.boostTimer -= 1;
        if (r.sandTimer > 0) r.sandTimer -= 1;

        const isMine = r.id === pickedRacerId;

        // Smart AI lane navigation
        if (!isMine) {
          r.aiThinkCooldown -= 1;
          if (r.aiThinkCooldown <= 0) {
            r.aiThinkCooldown = 14 + Math.floor(Math.random() * 14);
            const ahead = RACE_ITEMS.filter(
              (it) => it.wx > r.wx + 12 && it.wx < r.wx + 140,
            );
            const hazardInLane = ahead.some(
              (it) => it.lane === r.lane && (it.kind === 'rock' || it.kind === 'sand'),
            );
            const turboNearby = ahead.find((it) => it.kind === 'turbo');
            if ((hazardInLane || turboNearby) && Math.random() < diffCfg.aiLaneSkill) {
              if (turboNearby && turboNearby.lane !== r.lane) {
                r.lane += turboNearby.lane > r.lane ? 1 : -1;
              } else if (hazardInLane) {
                const candidate = r.lane === 0 ? 1 : r.lane === LANE_COUNT - 1 ? LANE_COUNT - 2 : r.lane + (Math.random() < 0.5 ? -1 : 1);
                r.lane = Math.max(0, Math.min(LANE_COUNT - 1, candidate));
              }
            }
          }
        }

        // Downhill slope gravity acceleration: F_slope ~ sin(theta)
        const slopeSteep = getLocalSlopeSteepness(r.wx);
        const aiSpeedScale = isMine
          ? 1.02
          : diffCfg.aiSpeedFactor * (0.94 + Math.random() * 0.14);
        const slopeAcc = (0.065 + Math.max(0.05, slopeSteep) * 0.24) * aiSpeedScale;

        r.vx += slopeAcc + windForceRef.current * 0.45;
        r.vx *= 0.985; // rolling air resistance

        // Jump physics over obstacles
        if (r.jumpZ > 0 || r.vz > 0) {
          r.jumpZ += r.vz;
          r.vz -= 0.42;
          if (r.jumpZ <= 0) {
            r.jumpZ = 0;
            r.vz = 0;
          }
        }

        // Smooth lane interpolation
        r.visualLane += (r.lane - r.visualLane) * 0.25;

        // Track item interactions (only when on ground or hitting spring/turbo)
        let inSand = false;
        for (const it of RACE_ITEMS) {
          if (
            Math.abs(r.lane - it.lane) < 0.45 &&
            r.wx >= it.wx - 8 &&
            r.wx <= it.wx + it.width
          ) {
            if (it.kind === 'turbo' && r.jumpZ < 10) {
              r.vx = Math.min(9.2, r.vx + 0.36);
              if (r.boostTimer < 8) {
                r.boostTimer = 24;
                if (isMine) {
                  setTurboCharges((c) => Math.min(3, c + 1));
                  setCommentary(`⚡ Pad TURBO! ${r.name} melesat (+1 Muatan Turbo)!`);
                  playRaceTone(700, 0.08);
                }
              }
              const pos = worldToScreen(r.wx, r.visualLane, r.jumpZ);
              if (Math.random() < 0.35) spawnSparks(pos.sx, pos.sy + 4, '#10B981', 2);
            } else if (it.kind === 'spring' && r.jumpZ < 4) {
              r.vz = 4.6;
              r.jumpZ = 2;
              r.vx = Math.min(8.8, r.vx + 1.35);
              r.boostTimer = Math.max(r.boostTimer, 22);
              const pos = worldToScreen(r.wx, r.visualLane, r.jumpZ);
              spawnSparks(pos.sx, pos.sy, '#38BDF8', 6);
              if (isMine) {
                playRaceTone(620, 0.09);
              }
            } else if (it.kind === 'sand' && r.jumpZ < 5) {
              inSand = true;
              r.vx *= diffCfg.sandDrag;
              r.sandTimer = Math.max(r.sandTimer, 10);
              const pos = worldToScreen(r.wx, r.visualLane, r.jumpZ);
              if (Math.random() < 0.25) spawnSparks(pos.sx, pos.sy + 5, '#F59E0B', 1);
            } else if (it.kind === 'rock' && r.jumpZ < 8) {
              r.vx = Math.max(1.85, r.vx * 0.62);
              r.vz = 2.4;
              r.jumpZ = 3;
              const pos = worldToScreen(r.wx, r.visualLane, r.jumpZ);
              spawnSparks(pos.sx, pos.sy, '#EF4444', 5);
              if (isMine) {
                playRaceTone(210, 0.09);
                setCommentary(`Awas batu! Gunakan ↑/↓ untuk berpindah jalur menghindari rintangan.`);
              }
            }
          }
        }

        // Guarantee brisk forward roll — NEVER stuck or stopped!
        const minSpeed = inSand ? 1.55 : 2.65 * aiSpeedScale;
        const maxSpeed = r.boostTimer > 0 ? 9.5 : 5.9 * aiSpeedScale;
        if (r.vx < minSpeed) r.vx = minSpeed;
        if (r.vx > maxSpeed) r.vx *= 0.96;

        r.wx += r.vx;
        r.spin += r.vx * 0.24;
        r.progress = Math.min(
          99,
          Math.max(0, Math.round(((r.wx - START_WX) / (FINISH_WX - START_WX)) * 100)),
        );

        if (r.wx >= FINISH_WX) {
          finishCounterRef.current += 1;
          r.finishedOrder = finishCounterRef.current;
          r.finishTimeMs = Date.now() - raceStartedAtRef.current;
          r.progress = 100;
          r.wx = FINISH_WX + (5 - r.finishedOrder) * 6;
          r.vx = 0;
          const pos = worldToScreen(r.wx, r.visualLane, 0);
          spawnSparks(pos.sx, pos.sy, r.color, 14);
          if (r.finishedOrder === 1) {
            playRaceTone(880, 0.18);
            setCommentary(`🏁 ${r.name} menyentuh garis FINIS PERTAMA!`);
          }
        }
      }

      // Smoothly follow player's marble (unless player finished, then follow pack)
      const mine = racers.find((r) => r.id === pickedRacerId) || racers[0];
      const targetCamX = Math.max(START_WX, Math.min(FINISH_WX - 260, mine.wx - 15));
      camWxRef.current += (targetCamX - camWxRef.current) * 0.16;
    };

    const drawRace = () => {
      tick += 1;

      if (raceStatus === 'running') {
        const gVal = 50 + Math.sin(tick * 0.1) * 46;
        gaugePosRef.current = Math.max(4, Math.min(96, gVal));
        if (tick % 2 === 0) {
          setGaugePct(Math.round(gaugePosRef.current));
        }

        if (diffCfg.windStrength > 0 && tick % 95 === 1) {
          const dir = Math.random() < 0.5 ? -1 : 1;
          windForceRef.current = dir * diffCfg.windStrength;
          setWindLabel(dir > 0 ? 'Angin Dorong (+)' : 'Angin Lawan (-)');
        }

        stepPhysics();

        if (tick % 4 === 0 || finishCounterRef.current === racersRef.current.length) {
          const sorted = [...racersRef.current].sort((a, b) => {
            if (a.finishedOrder !== null && b.finishedOrder !== null) {
              return a.finishedOrder - b.finishedOrder;
            }
            if (a.finishedOrder !== null) return -1;
            if (b.finishedOrder !== null) return 1;
            return b.wx - a.wx;
          });
          setRaceStandings(sorted.map((x) => ({ ...x })));

          if (finishCounterRef.current === racersRef.current.length) {
            setRaceStatus('finished');
            const myRank = sorted.findIndex((r) => r.id === pickedRacerId) + 1;
            const bonus =
              myRank === 1
                ? diffCfg.maxBonus
                : myRank === 2
                  ? Math.round(diffCfg.maxBonus * 0.72)
                  : myRank === 3
                    ? Math.round(diffCfg.maxBonus * 0.52)
                    : 15;
            setRaceBestBonus((prev) => Math.max(prev, bonus));
          }
        }
      }

      // Update particles
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const pt = particlesRef.current[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.05;
        pt.life -= 1;
        if (pt.life <= 0) particlesRef.current.splice(i, 1);
      }

      // Sky & sunlit downhill mountain backdrop
      const sky = ctx.createLinearGradient(0, 0, 0, RACE_HEIGHT);
      sky.addColorStop(0, '#BAE6FD');
      sky.addColorStop(0.55, '#FEF9C3');
      sky.addColorStop(1, '#DCFCE7');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, RACE_WIDTH, RACE_HEIGHT);

      // Parallax distant hills
      ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
      ctx.beginPath();
      ctx.moveTo(0, RACE_HEIGHT);
      for (let sx = 0; sx <= RACE_WIDTH; sx += 22) {
        const hillY = 58 + Math.sin((sx + camWxRef.current * 0.15) * 0.02) * 14 + sx * 0.08;
        ctx.lineTo(sx, hillY);
      }
      ctx.lineTo(RACE_WIDTH, RACE_HEIGHT);
      ctx.closePath();
      ctx.fill();

      // Draw continuous 5-lane inclined downhill wooden/clay track surface
      const camX = camWxRef.current;
      const wxStart = Math.max(0, camX - 110);
      const wxEnd = Math.min(TRACK_LEN, camX + RACE_WIDTH - 40);
      const stepX = 16;

      // Track bed polygon under all 5 lanes
      ctx.save();
      ctx.beginPath();
      for (let wx = wxStart; wx <= wxEnd; wx += stepX) {
        const p = worldToScreen(wx, -0.55, 0);
        if (wx === wxStart) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      for (let wx = wxEnd; wx >= wxStart; wx -= stepX) {
        const p = worldToScreen(wx, LANE_COUNT - 0.35, 0);
        ctx.lineTo(p.sx, p.sy + 14);
      }
      ctx.closePath();
      ctx.fillStyle = '#B45309';
      ctx.fill();
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Upper playing deck
      ctx.beginPath();
      for (let wx = wxStart; wx <= wxEnd; wx += stepX) {
        const p = worldToScreen(wx, -0.55, 0);
        if (wx === wxStart) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      for (let wx = wxEnd; wx >= wxStart; wx -= stepX) {
        const p = worldToScreen(wx, LANE_COUNT - 0.35, 0);
        ctx.lineTo(p.sx, p.sy);
      }
      ctx.closePath();
      ctx.fillStyle = '#F59E0B';
      ctx.fill();

      // 5 individual sloped lane lines
      for (let l = 0; l < LANE_COUNT; l++) {
        ctx.beginPath();
        for (let wx = wxStart; wx <= wxEnd; wx += stepX) {
          const p = worldToScreen(wx, l, 0);
          if (wx === wxStart) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        ctx.strokeStyle = 'rgba(255, 251, 235, 0.55)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([8, 6]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();

      // Distance markers along top rail + slope angle indicator
      for (let dist = 100; dist <= FINISH_WX; dist += 250) {
        if (dist < wxStart || dist > wxEnd) continue;
        const p = worldToScreen(dist, -0.75, 0);
        ctx.fillStyle = '#1E3A8A';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText(`${Math.round((dist - START_WX) / 1.7)}m`, p.sx - 8, p.sy - 6);
      }

      // Draw START gate (even line for all 5 marbles!)
      if (START_WX >= wxStart && START_WX <= wxEnd) {
        const topP = worldToScreen(START_WX, -0.45, 0);
        const botP = worldToScreen(START_WX, LANE_COUNT - 0.45, 0);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(topP.sx, topP.sy);
        ctx.lineTo(botP.sx, botP.sy);
        ctx.stroke();
        ctx.fillStyle = '#1E3A8A';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText('START SEJAJAR', topP.sx - 18, topP.sy - 8);
      }

      // Draw Checkered FINISH gate
      if (FINISH_WX >= wxStart && FINISH_WX <= wxEnd) {
        const topF = worldToScreen(FINISH_WX, -0.5, 0);
        const botF = worldToScreen(FINISH_WX, LANE_COUNT - 0.4, 0);
        ctx.strokeStyle = '#065F46';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(topF.sx, topF.sy);
        ctx.lineTo(botF.sx, botF.sy);
        ctx.stroke();
        ctx.fillStyle = '#065F46';
        ctx.fillRect(topF.sx - 18, topF.sy - 20, 42, 15);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText('FINIS', topF.sx - 10, topF.sy - 9);
      }

      // Draw Turbo Pads, Springs, Sand Traps & Rocks on lanes
      for (const it of RACE_ITEMS) {
        if (it.wx + it.width < wxStart || it.wx > wxEnd) continue;
        const p1 = worldToScreen(it.wx, it.lane, 0);
        const p2 = worldToScreen(it.wx + it.width, it.lane, 0);
        if (it.kind === 'turbo') {
          ctx.strokeStyle = '#10B981';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(p1.sx, p1.sy);
          ctx.lineTo(p2.sx, p2.sy);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 8px sans-serif';
          ctx.fillText('>> TURBO', p1.sx + 4, (p1.sy + p2.sy) * 0.5 + 3);
        } else if (it.kind === 'sand') {
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.moveTo(p1.sx, p1.sy);
          ctx.lineTo(p2.sx, p2.sy);
          ctx.stroke();
          ctx.fillStyle = '#78350F';
          ctx.font = 'bold 7.5px sans-serif';
          ctx.fillText('PASIR', p1.sx + 10, (p1.sy + p2.sy) * 0.5 + 3);
        } else if (it.kind === 'spring') {
          ctx.strokeStyle = '#0284C7';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(p1.sx, p1.sy);
          ctx.lineTo(p2.sx, p2.sy);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 7.5px sans-serif';
          ctx.fillText('PEGAS ▲', p1.sx + 2, (p1.sy + p2.sy) * 0.5 + 3);
        } else if (it.kind === 'rock') {
          const cx = (p1.sx + p2.sx) * 0.5;
          const cy = (p1.sy + p2.sy) * 0.5 - 2;
          ctx.beginPath();
          ctx.arc(cx, cy, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#DC2626';
          ctx.fill();
          ctx.strokeStyle = '#7F1D1D';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // Particles
      for (const pt of particlesRef.current) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Sort drawing by lane top-to-bottom for crisp depth
      const sortedDraw = [...racersRef.current].sort((a, b) => a.visualLane - b.visualLane);
      for (const r of sortedDraw) {
        const pos = worldToScreen(r.wx, r.visualLane, r.jumpZ);
        if (pos.sx < -20 || pos.sx > RACE_WIDTH + 20) continue;

        // Shadow on inclined deck
        const shadowPos = worldToScreen(r.wx, r.visualLane, 0);
        ctx.beginPath();
        ctx.ellipse(shadowPos.sx, shadowPos.sy + 5, 8, 3.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.fill();

        if (r.boostTimer > 0) {
          ctx.beginPath();
          ctx.arc(pos.sx - 6, pos.sy, MARBLE_R + 4, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(34, 197, 94, 0.34)';
          ctx.fill();
        }
        if (r.id === pickedRacerId) {
          ctx.beginPath();
          ctx.arc(pos.sx, pos.sy, MARBLE_R + 3.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 2;
          ctx.setLineDash([3, 2]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        ctx.beginPath();
        ctx.arc(pos.sx, pos.sy, MARBLE_R, 0, Math.PI * 2);
        ctx.fillStyle = r.color;
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = r.ring;
        ctx.stroke();

        // Rotating glint to emphasize fast forward downhill roll!
        ctx.beginPath();
        ctx.arc(
          pos.sx + Math.cos(r.spin) * 3.2,
          pos.sy + Math.sin(r.spin) * 3.2,
          2.4,
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fill();

        ctx.fillStyle = r.id === 4 ? '#0F172A' : '#FFFFFF';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(r.id), pos.sx, pos.sy + 3);
        ctx.textAlign = 'left';
      }

      // Top Mini-Radar showing all 5 racers across the entire downhill slope!
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(10, 8, RACE_WIDTH - 20, 22);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(10, 8, RACE_WIDTH - 20, 22);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 8.5px sans-serif';
      ctx.fillText('START', 15, 22);
      ctx.fillText('FINIS 🏁', RACE_WIDTH - 52, 22);

      const barLeft = 52;
      const barRight = RACE_WIDTH - 58;
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(barLeft, 19);
      ctx.lineTo(barRight, 19);
      ctx.stroke();

      for (const r of racersRef.current) {
        const frac = Math.max(0, Math.min(1, (r.wx - START_WX) / (FINISH_WX - START_WX)));
        const rx = barLeft + frac * (barRight - barLeft);
        ctx.beginPath();
        ctx.arc(rx, 19, r.id === pickedRacerId ? 5 : 3.8, 0, Math.PI * 2);
        ctx.fillStyle = r.color;
        ctx.fill();
        ctx.strokeStyle = r.id === pickedRacerId ? '#FFFFFF' : '#0F172A';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      raf = requestAnimationFrame(drawRace);
    };

    raf = requestAnimationFrame(drawRace);
    return () => cancelAnimationFrame(raf);
  }, [difficulty, mode, pickedRacerId, raceStatus, spawnSparks]);

  const handleStartMarbleRace = () => {
    const fresh = createInitialRacers().map((r) => ({
      ...r,
      wx: START_WX,
      vx: 2.3 + Math.random() * 0.25,
    }));
    racersRef.current = fresh;
    camWxRef.current = START_WX;
    particlesRef.current = [];
    finishCounterRef.current = 0;
    windForceRef.current = 0;
    raceStartedAtRef.current = Date.now();
    setTurboCharges(3);
    setWindLabel(difficulty === 'normal' ? 'Tenang' : 'Siaga Angin');
    setCommentary(
      `Start sejajar dimulai! Tekan ↑/↓ pindah jalur ke TURBO, → untuk pacu, dan Spasi saat jarum di hijau!`,
    );
    setRaceStandings(fresh);
    setRaceStatus('running');
  };

  const handleResetMarbleRace = () => {
    const fresh = createInitialRacers();
    racersRef.current = fresh;
    camWxRef.current = START_WX;
    particlesRef.current = [];
    finishCounterRef.current = 0;
    windForceRef.current = 0;
    setTurboCharges(3);
    setWindLabel('Tenang');
    setCommentary(
      'Semua peserta start sejajar! Gunakan ↑/↓ pindah jalur ke Pad TURBO, → untuk pacu maju, dan Spasi untuk Turbo!',
    );
    setRaceStandings(fresh);
    setRaceStatus('idle');
  };

  const handleShoot = () => {
    if (isMovingRef.current || shotsLeft <= 0) return;
    const rad = ((aimDeg - 90) * Math.PI) / 180;
    const speed = 5.5 + (powerPct / 100) * 8.5;
    strikerRef.current.x = CENTER_X;
    strikerRef.current.y = 262;
    strikerRef.current.vx = Math.cos(rad) * speed;
    strikerRef.current.vy = Math.sin(rad) * speed;
    isMovingRef.current = true;
    setShotsLeft((s) => Math.max(0, s - 1));
  };

  const handleResetArena = () => {
    targetsRef.current = createInitialTargets();
    strikerRef.current.x = CENTER_X;
    strikerRef.current.y = 262;
    strikerRef.current.vx = 0;
    strikerRef.current.vy = 0;
    isMovingRef.current = false;
    setShotsLeft(5);
  };

  const currentMath = mathQuestions[mathIdx];

  const handleCheckMath = () => {
    if (!currentMath || selectedOpt === null) return;
    const isOk = selectedOpt === currentMath.correctIdx;
    if (!answeredIds.includes(currentMath.id)) {
      setAnsweredIds((prev) => [...prev, currentMath.id]);
      if (isOk) {
        setMathCorrectCount((c) => c + 1);
        setAimGuideUnlocked(true);
        setShotsLeft((s) => s + 1);
      }
    }
    setFeedback({
      ok: isOk,
      text: isOk
        ? `Benar! Garis Bidik Presisi & +1 Sentilan terbuka! ${currentMath.explanation}`
        : `Belum tepat. ${currentMath.explanation}`,
    });
  };

  const handleClaim = async () => {
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        xpAwarded: number;
        coinsAwarded: number;
        heartBonus: number;
        user: UserProfile;
      }>('/api/minigame/complete', {
        method: 'POST',
        body: JSON.stringify({
          gameType: 'marble',
          score: Math.max(15, totalScore),
        }),
      });
      onUpdated(res.user);
      setRewardResult({
        xpAwarded: res.xpAwarded,
        coinsAwarded: res.coinsAwarded,
        heartBonus: res.heartBonus,
      });
    } catch {
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-blue-800 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <CircleDot className="h-5 w-5 text-yellow-300" />
            </div>
            <div>
              <div className="text-xs font-semibold text-blue-200">
                Mini-Game Tradisional, Balap Lereng Miring 5 Jalur &amp; Berhitung
              </div>
              <h2 className="text-lg font-extrabold">
                Arena Kelereng: Balapan Lereng Miring 5 Peserta &amp; Sentil Kalang
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {rewardResult ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <h3 className="text-base font-extrabold text-emerald-950">
                Permainan &amp; Balapan Kelereng Selesai!
              </h3>
              <p className="text-xs text-emerald-800">
                Skor Total: <strong className="tabular-nums">{totalScore}/100</strong> · Poin
                Sentil: <strong>{knockedOutCount}</strong> · Bonus Balapan:{' '}
                <strong>+{raceBestBonus}</strong> · Hitungan Benar:{' '}
                <strong>{mathCorrectCount}/4</strong>
              </p>
              <div className="flex items-center justify-center gap-4 pt-1 text-sm font-extrabold tabular-nums">
                <span className="inline-flex items-center gap-1 text-blue-700">
                  <Sparkles className="h-4 w-4" />+{rewardResult.xpAwarded} XP
                </span>
                <span className="inline-flex items-center gap-1 text-amber-600">
                  <Coins className="h-4 w-4" />+{rewardResult.coinsAwarded} Koin
                </span>
                {rewardResult.heartBonus > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-600">
                    <Heart className="h-4 w-4 fill-rose-500" />+{rewardResult.heartBonus} Hati
                  </span>
                )}
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Kembali ke Pulau
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Mode Switcher Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-100 p-1.5">
                <div className="flex flex-1 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMode('race')}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                      mode === 'race'
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Balapan Kelereng 5 Peserta</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('flick')}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                      mode === 'flick'
                        ? 'bg-blue-700 text-white shadow'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>Sentil Kelereng (Kalang)</span>
                  </button>
                </div>
                <div className="px-2 text-xs font-extrabold text-slate-700 tabular-nums">
                  Skor Gabungan: <span className="text-blue-700">{totalScore}/100</span>
                </div>
              </div>

              {mode === 'race' ? (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {/* Left: Multi-Tier Race Track & Interactive Turbo Control */}
                  <div className="space-y-3">
                    <canvas
                      ref={raceCanvasRef}
                      width={RACE_WIDTH}
                      height={RACE_HEIGHT}
                      className="mx-auto w-full max-w-[440px] rounded-2xl border border-amber-300 shadow-inner"
                    />

                    {/* Lane Switching, Pedal Sprint & Precision Turbo Gauge */}
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2.5">
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          disabled={raceStatus !== 'running'}
                          onClick={() => handleChangeLane(-1)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white py-2 text-[11px] font-extrabold text-slate-800 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5 text-blue-700" />
                          <span>Naik Jalur</span>
                        </button>
                        <button
                          type="button"
                          disabled={raceStatus !== 'running'}
                          onClick={() => handleChangeLane(1)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white py-2 text-[11px] font-extrabold text-slate-800 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5 text-blue-700" />
                          <span>Turun Jalur</span>
                        </button>
                        <button
                          type="button"
                          disabled={raceStatus !== 'running'}
                          onClick={handlePedalForward}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-700 py-2 text-[11px] font-extrabold text-white hover:bg-blue-800 disabled:opacity-45 cursor-pointer"
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                          <span>Pacu Maju</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-xs font-extrabold text-emerald-950">
                        <span className="inline-flex items-center gap-1.5">
                          <Zap className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Pengukur Turbo (Spasi)</span>
                        </span>
                        <span className="tabular-nums text-emerald-800">
                          Muatan Turbo: {turboCharges}/3
                        </span>
                      </div>
                      <div className="relative h-5 w-full overflow-hidden rounded-lg border border-slate-300 bg-slate-200">
                        <div
                          className="absolute inset-y-0 bg-amber-300/60"
                          style={{ left: '20%', width: '60%' }}
                        />
                        <div
                          className="absolute inset-y-0 border-x-2 border-emerald-700 bg-emerald-500/70"
                          style={{ left: '34%', width: '32%' }}
                        />
                        <div
                          className="absolute inset-y-0.5 w-2.5 -translate-x-1/2 rounded bg-slate-950 shadow"
                          style={{ left: `${gaugePct}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        disabled={raceStatus !== 'running' || turboCharges <= 0}
                        onClick={handleTurboBoost}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-45 cursor-pointer"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>
                          {raceStatus === 'running'
                            ? `Dorong Turbo Sekarang! (Spasi · Sisa ${turboCharges})`
                            : 'Aktif Saat Balapan Berlangsung'}
                        </span>
                      </button>
                    </div>

                    {/* Difficulty & Participant Picker */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-slate-800">
                          Tingkat Tantangan:
                        </span>
                        <div className="flex items-center gap-1">
                          {(['normal', 'sandstorm', 'master'] as RaceDifficulty[]).map((d) => (
                            <button
                              key={d}
                              type="button"
                              disabled={raceStatus === 'running'}
                              onClick={() => setDifficulty(d)}
                              className={`rounded-lg px-2.5 py-1 text-[10px] font-extrabold transition-colors cursor-pointer disabled:opacity-60 ${
                                difficulty === d
                                  ? 'bg-blue-700 text-white'
                                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {DIFFICULTY_META[d].label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-5 gap-1.5">
                        {RACE_PARTICIPANTS.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={raceStatus === 'running'}
                            onClick={() => setPickedRacerId(p.id)}
                            className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 text-[10px] font-bold transition-all cursor-pointer disabled:opacity-70 ${
                              pickedRacerId === p.id
                                ? 'border-slate-900 bg-white ring-2 ring-blue-500'
                                : 'border-slate-200 bg-white/80 hover:border-slate-400'
                            }`}
                          >
                            <span
                              className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black shadow"
                              style={{
                                backgroundColor: p.color,
                                color: p.id === 4 ? '#0F172A' : '#FFFFFF',
                                border: `2px solid ${p.ring}`,
                              }}
                            >
                              {p.id}
                            </span>
                            <span className="truncate w-full text-center text-slate-800">
                              {p.colorName}
                            </span>
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={raceStatus === 'running'}
                          onClick={handleStartMarbleRace}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>
                            {raceStatus === 'running'
                              ? 'Balapan Berlangsung...'
                              : raceStatus === 'finished'
                                ? 'Balap Lagi!'
                                : 'Mulai Balap Sejajar!'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleResetMarbleRace}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right: Live Commentary, Standings & Legend */}
                  <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                          <Trophy className="h-4 w-4 text-amber-500" />
                          <span>Klasemen Balapan Kelereng</span>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800">
                          <Wind className="h-3 w-3" />
                          <span>{windLabel}</span>
                        </span>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-800">
                        {commentary}
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 text-[10px] font-bold">
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-1.5 py-1 text-emerald-800 text-center">
                          TURBO: +1 Cas
                        </div>
                        <div className="rounded-lg border border-sky-200 bg-sky-50 px-1.5 py-1 text-sky-800 text-center">
                          PEGAS: Lompat
                        </div>
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-1.5 py-1 text-amber-900 text-center">
                          PASIR: Pelan
                        </div>
                        <div className="rounded-lg border border-rose-200 bg-rose-50 px-1.5 py-1 text-rose-800 text-center">
                          BATU: Hindari
                        </div>
                      </div>

                      <div className="space-y-2">
                        {raceStandings.map((r, rankIdx) => {
                          const isMine = r.id === pickedRacerId;
                          const medal =
                            r.finishedOrder === 1
                              ? '🥇'
                              : r.finishedOrder === 2
                                ? '🥈'
                                : r.finishedOrder === 3
                                  ? '🥉'
                                  : `#${rankIdx + 1}`;
                          return (
                            <div
                              key={r.id}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                                isMine
                                  ? 'border-blue-500 bg-blue-50 font-extrabold'
                                  : 'border-slate-200 bg-white font-semibold'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-6 text-center font-black text-slate-700 tabular-nums">
                                  {medal}
                                </span>
                                <span
                                  className="h-4 w-4 rounded-full shrink-0 border"
                                  style={{ backgroundColor: r.color, borderColor: r.ring }}
                                />
                                <span className="truncate text-slate-900">
                                  {r.name} {isMine ? '(Jagoanmu)' : ''}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
                                  <div
                                    className="h-full bg-emerald-500 transition-all"
                                    style={{ width: `${r.progress}%` }}
                                  />
                                </div>
                                <span className="w-14 text-right text-[11px] text-slate-700">
                                  {r.finishedOrder !== null && r.finishTimeMs !== null
                                    ? `${(r.finishTimeMs / 1000).toFixed(2)}d`
                                    : `${r.progress}%`}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {raceStatus === 'finished' && (
                        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-950">
                          {raceStandings[0]?.id === pickedRacerId
                            ? `Selamat! Kelereng jagoanmu (${raceStandings[0].name}) Juara #1!`
                            : `Balapan selesai! Juara #1 diraih oleh ${raceStandings[0]?.name}. Bonus skor balapanmu: +${raceBestBonus} poin!`}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => setMode('flick')}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Main Sentil &amp; Soal Hitungan
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleClaim}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        {submitting ? 'Menyimpan...' : 'Selesai & Klaim Hadiah'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {/* Left: Circular Marble Arena Canvas */}
                  <div className="space-y-3">
                    <canvas
                      ref={canvasRef}
                      width={360}
                      height={290}
                      className="mx-auto w-full max-w-[360px] rounded-2xl border border-amber-300 shadow-inner"
                    />

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                      <div>
                        <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                          <span>Sudut Bidik Kelereng</span>
                          <span className="tabular-nums">{aimDeg}°</span>
                        </div>
                        <input
                          type="range"
                          min={-42}
                          max={42}
                          value={aimDeg}
                          onChange={(e) => setAimDeg(Number(e.target.value))}
                          className="mt-1 w-full accent-blue-700"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                          <span>Kekuatan Sentilan</span>
                          <span className="tabular-nums">{powerPct}%</span>
                        </div>
                        <input
                          type="range"
                          min={35}
                          max={100}
                          value={powerPct}
                          onChange={(e) => setPowerPct(Number(e.target.value))}
                          className="mt-1 w-full accent-orange-600"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={shotsLeft <= 0}
                          onClick={handleShoot}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-blue-800 disabled:opacity-45 cursor-pointer"
                        >
                          <Crosshair className="h-3.5 w-3.5" />
                          Sentil Kelereng! ({shotsLeft})
                        </button>
                        <button
                          type="button"
                          onClick={handleResetArena}
                          title="Susun ulang lingkaran kelereng"
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Susun Ulang
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right: Learning & Shuffled Math Challenges */}
                  <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                        <span className="text-blue-800 font-extrabold">{currentMath.title}</span>
                        <span className="tabular-nums">
                          Belajar {mathIdx + 1} / {mathQuestions.length}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-slate-900 leading-relaxed">
                        {currentMath.prompt}
                      </p>

                      <div className="space-y-2">
                        {currentMath.options.map((opt, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={Boolean(feedback)}
                            onClick={() => setSelectedOpt(idx)}
                            className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition-colors cursor-pointer ${
                              feedback && idx === currentMath.correctIdx
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                                : feedback && selectedOpt === idx && !feedback.ok
                                  ? 'border-red-500 bg-red-50 text-red-950'
                                  : selectedOpt === idx
                                    ? 'border-blue-700 bg-blue-50 text-blue-950'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                            }`}
                          >
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-100 text-[10px] font-extrabold">
                              {String.fromCharCode(65 + idx)}
                            </span>
                            <span>{opt}</span>
                          </button>
                        ))}
                      </div>

                      {feedback && (
                        <div
                          className={`rounded-xl border p-3 text-xs font-semibold leading-relaxed ${
                            feedback.ok
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                              : 'border-amber-300 bg-amber-50 text-amber-950'
                          }`}
                        >
                          {feedback.text}
                        </div>
                      )}

                      <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] font-semibold text-blue-900">
                        Tips: Menjawab soal benar membuka <strong>Garis Bidik Presisi</strong> &amp;
                        memberi <strong>+1 Sentilan Tambahan</strong>! Skor saat ini:{' '}
                        <strong className="tabular-nums">{totalScore}/100</strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      {!feedback ? (
                        <button
                          type="button"
                          disabled={selectedOpt === null}
                          onClick={handleCheckMath}
                          className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-blue-800 disabled:opacity-45 cursor-pointer"
                        >
                          Jawab (+1 Sentilan &amp; Bidik)
                        </button>
                      ) : mathIdx + 1 < mathQuestions.length ? (
                        <button
                          type="button"
                          onClick={() => {
                            setMathIdx((i) => i + 1);
                            setSelectedOpt(null);
                            setFeedback(null);
                          }}
                          className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          Soal Berikutnya
                        </button>
                      ) : (
                        <span className="text-xs font-extrabold text-emerald-700">
                          Semua Soal Selesai!
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleClaim}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        {submitting ? 'Menyimpan...' : 'Selesai & Klaim Hadiah'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
