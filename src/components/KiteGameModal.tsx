import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, Coins, Heart, Sparkles, Wind, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { shuffleOptionsRandom } from '../lib/shuffle';
import type { UserProfile } from '../types/game';

interface KiteGameModalProps {
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

interface KiteChallenge {
  id: string;
  title: string;
  prompt: string;
  options: string[];
  correctIdx: number;
  explanation: string;
}

const KITE_MATH_CHALLENGES: KiteChallenge[] = [
  {
    id: 'kite_pythagoras',
    title: 'Perhitungan Tinggi Layang-Layang (Pythagoras)',
    prompt:
      'Panjang tali layang-layang yang terulur lurus adalah 50 meter. Jarak datar anak yang memegang benang ke titik tepat di bawah layang-layang adalah 30 meter. Berapa ketinggian layang-layang tersebut?',
    options: ['40 meter', '20 meter', '35 meter', '80 meter'],
    correctIdx: 0,
    explanation:
      'Menggunakan Teorema Pythagoras: h = √(50² − 30²) = √(2500 − 900) = √1600 = 40 meter.',
  },
  {
    id: 'kite_area',
    title: 'Luas Kertas Layang-Layang (Belah Ketupat)',
    prompt:
      'Kamu membuat layang-layang Nusantara dengan panjang kerangka diagonal pertama (d1) = 60 cm dan diagonal kedua (d2) = 40 cm. Berapa luas kertas yang dibutuhkan?',
    options: ['1.200 cm²', '2.400 cm²', '100 cm²', '600 cm²'],
    correctIdx: 0,
    explanation: 'Luas layang-layang = (d1 × d2) / 2 = (60 × 40) / 2 = 2.400 / 2 = 1.200 cm².',
  },
  {
    id: 'kite_string',
    title: 'Hitung Sisa Panjang Tali Gulungan',
    prompt:
      'Gulungan benangmu berisi 120 meter. Kamu mengulur 48 meter lalu mengulur lagi 27 meter saat angin kencang, kemudian menarik kembali 15 meter. Berapa meter tali yang sedang terbentang di udara?',
    options: ['60 meter', '75 meter', '90 meter', '45 meter'],
    correctIdx: 0,
    explanation: 'Tali terbentang = 48 + 27 − 15 = 75 − 15 = 60 meter.',
  },
  {
    id: 'kite_speed',
    title: 'Kecepatan Naik & Ketinggian',
    prompt:
      'Tiupan angin sore membuat layang-layang naik stabil 2,5 meter setiap detik. Jika awalnya berada di ketinggian 18 meter, berapa ketinggiannya setelah 8 detik?',
    options: ['38 meter', '28,5 meter', '20,5 meter', '42 meter'],
    correctIdx: 0,
    explanation: 'Kenaikan = 2,5 × 8 = 20 meter. Ketinggian akhir = 18 + 20 = 38 meter.',
  },
];

export function KiteGameModal({ onClose, onUpdated }: KiteGameModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [challenges] = useState<KiteChallenge[]>(() =>
    KITE_MATH_CHALLENGES.map((c) => {
      const s = shuffleOptionsRandom(c.options, c.correctIdx);
      return { ...c, options: s.options, correctIdx: s.correctIndex };
    }),
  );
  const [stringLen, setStringLen] = useState(32); // meters (15..75)
  const [windSpeed, setWindSpeed] = useState(14); // km/h
  const [stabilityPts, setStabilityPts] = useState(0);
  const [challengeIdx, setChallengeIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [answeredIds, setAnsweredIds] = useState<string[]>([]);
  const [mathCorrectCount, setMathCorrectCount] = useState(0);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [rewardResult, setRewardResult] = useState<{
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  const angleRad = Math.min(1.18, Math.max(0.45, 0.48 + (windSpeed / 30) * 0.62));
  const altitudeM = Math.round(stringLen * Math.sin(angleRad));
  const horizM = Math.round(stringLen * Math.cos(angleRad));
  const angleDeg = Math.round((angleRad * 180) / Math.PI);
  const inOptimalZone = altitudeM >= 22 && altitudeM <= 48;

  // Dynamic breeze fluctuation
  useEffect(() => {
    const id = setInterval(() => {
      setWindSpeed((prev) => {
        const delta = Math.round((Math.random() - 0.48) * 4);
        return Math.min(26, Math.max(8, prev + delta));
      });
      setStabilityPts((p) => (inOptimalZone ? Math.min(20, p + 1) : p));
    }, 1100);
    return () => clearInterval(id);
  }, [inOptimalZone]);

  // Animated sky + NPC kite flyer (tarik & ulur-ulur) + kite canvas
  const manualPulseRef = useRef<{ kind: 'tarik' | 'ulur'; until: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let t = 0;

    const render = () => {
      t += 0.03;
      const w = canvas.width;
      const h = canvas.height;

      // Sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0284C7');
      sky.addColorStop(0.72, '#BAE6FD');
      sky.addColorStop(1, '#ECFDF5');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Sun
      ctx.beginPath();
      ctx.arc(w - 58, 48, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#FDE047';
      ctx.fill();

      // Moving clouds
      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      for (let i = 0; i < 3; i++) {
        const cx = ((t * (14 + windSpeed * 0.4) + i * 190) % (w + 120)) - 60;
        const cy = 42 + i * 38;
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.arc(cx + 18, cy - 6, 22, 0, Math.PI * 2);
        ctx.arc(cx + 38, cy, 16, 0, Math.PI * 2);
        ctx.fill();
      }

      // Green meadow hill
      ctx.fillStyle = '#16A34A';
      ctx.fillRect(0, h - 34, w, 34);
      ctx.fillStyle = '#15803D';
      ctx.fillRect(0, h - 10, w, 10);

      // Optimal altitude zone guide band
      const optTop = h - 34 - 48 * 3.1;
      const optBot = h - 34 - 22 * 3.1;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.fillRect(0, optTop, w, optBot - optTop);
      ctx.strokeStyle = 'rgba(5, 150, 105, 0.5)';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(0, optTop);
      ctx.lineTo(w, optTop);
      ctx.moveTo(0, optBot);
      ctx.lineTo(w, optBot);
      ctx.stroke();
      ctx.setLineDash([]);

      // Repeating Pull & Release (Tarik -> Ulur-ulur -> Tarik) cycle (0..1 every ~6.5s)
      const cycleSec = (t * 0.52) % 1;
      const nowMs = performance.now();
      const manual = manualPulseRef.current;
      let actionPhase: 'tarik' | 'ulur' = cycleSec < 0.42 || cycleSec >= 0.84 ? 'tarik' : 'ulur';
      if (manual && nowMs < manual.until) {
        actionPhase = manual.kind;
      }

      // Continuous arm pull/feed offset (-1 = pulled back taut, +1 = extended forward feeding slack)
      let reachNorm = 0;
      if (cycleSec < 0.42) {
        // Double brisk tug backward (tarik)
        const p = cycleSec / 0.42;
        reachNorm = -0.75 - Math.sin(p * Math.PI * 2) * 0.25;
      } else if (cycleSec < 0.84) {
        // Gradual 3-pulse feed forward (diulur-ulur)
        const p = (cycleSec - 0.42) / 0.42;
        reachNorm = -0.35 + p * 1.25 + Math.sin(p * Math.PI * 6) * 0.16;
      } else {
        // Quick reel-in transition back to tarik
        const p = (cycleSec - 0.84) / 0.16;
        reachNorm = 0.85 - p * 1.6;
      }
      if (manual && nowMs < manual.until) {
        reachNorm = manual.kind === 'tarik' ? -0.95 : 0.95;
      }

      // Animated NPC Kite Flyer on the grass
      const anchorX = 62;
      const anchorY = h - 34;
      const lean = reachNorm * 0.11; // negative = leans back pulling, positive = leans forward feeding

      ctx.save();
      ctx.translate(anchorX, anchorY);

      // Soft ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Braced back leg & front leg + shoes
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#1E3A8A';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-3, -19);
      ctx.lineTo(-10 - reachNorm * 2, -3);
      ctx.moveTo(4, -19);
      ctx.lineTo(10 + reachNorm * 2, -3);
      ctx.stroke();

      // White sneakers
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.ellipse(-11 - reachNorm * 2, -2, 5.5, 3, 0, 0, Math.PI * 2);
      ctx.ellipse(11 + reachNorm * 2, -2, 5.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tilting torso + head
      ctx.save();
      ctx.translate(0, -19);
      ctx.rotate(lean);

      // Shirt torso
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.roundRect(-8.5, -22, 17, 23, 5);
      ctx.fill();
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(-8.5, -10, 17, 3.5);

      // Back arm holding string tension
      const spoolX = 14 + reachNorm * 7;
      const spoolY = -18 - reachNorm * 2;
      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 4.8;
      ctx.beginPath();
      ctx.moveTo(-4, -17);
      ctx.lineTo(spoolX - 6, spoolY + 2);
      ctx.stroke();

      // Head tilted upward looking at kite
      ctx.save();
      ctx.translate(1, -29);
      ctx.rotate(-0.22);
      ctx.fillStyle = '#FDBA74';
      ctx.beginPath();
      ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
      ctx.fill();

      // Explorer cap / hair
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(-1, -2, 8.4, Math.PI * 0.92, Math.PI * 2.05);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.ellipse(2, -5.5, 9.5, 2.5, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Eye looking toward kite
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(4.6, -1.2, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Front arm + wooden kite spool (gulungan benang)
      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(4, -17);
      ctx.lineTo(spoolX, spoolY);
      ctx.stroke();

      // Spool reel
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.arc(spoolX, spoolY, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(spoolX, spoolY, 3.2, t * 4, t * 4 + Math.PI * 1.4);
      ctx.stroke();

      ctx.restore();
      ctx.restore();

      // World hand/spool position for string origin
      const handWorldX = anchorX + Math.cos(lean) * (14 + reachNorm * 7) - Math.sin(lean) * (-18 - reachNorm * 2);
      const handWorldY = anchorY - 19 + Math.sin(lean) * (14 + reachNorm * 7) + Math.cos(lean) * (-18 - reachNorm * 2);

      // Kite screen position synced dynamically with tarik (pulls down/closer & taut) vs ulur (rises higher/further)
      const pullShiftX = reachNorm * 14;
      const pullShiftY = -reachNorm * 10;
      const swayX = Math.sin(t * 2.4) * (4 + windSpeed * 0.25) + pullShiftX;
      const swayY = Math.cos(t * 3.1) * 4 + pullShiftY;
      const kiteX = Math.max(120, Math.min(w - 44, anchorX + horizM * 3.6 + swayX));
      const kiteY = Math.max(34, Math.min(anchorY - 46, anchorY - altitudeM * 3.1 + swayY));

      // Curved kite string (taut when tarik, deeper bow sag when ulur)
      const bowSag = actionPhase === 'tarik' ? 6 : 24 + reachNorm * 8;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(handWorldX, handWorldY);
      ctx.quadraticCurveTo(
        (handWorldX + kiteX) / 2,
        (handWorldY + kiteY) / 2 + bowSag,
        kiteX,
        kiteY,
      );
      ctx.stroke();

      // Fluttering tail ribbons
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(kiteX, kiteY + 22);
      ctx.bezierCurveTo(
        kiteX - 18 + Math.sin(t * 6) * 8,
        kiteY + 38,
        kiteX - 8 + Math.cos(t * 5) * 10,
        kiteY + 55,
        kiteX - 24 + Math.sin(t * 7) * 9,
        kiteY + 72,
      );
      ctx.stroke();

      // Diamond kite body
      ctx.save();
      ctx.translate(kiteX, kiteY);
      ctx.rotate(0.28 + Math.sin(t * 2.2) * 0.08 + reachNorm * 0.07);
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(18, 0);
      ctx.lineTo(0, 26);
      ctx.lineTo(-18, 0);
      ctx.closePath();
      ctx.fillStyle = '#F43F5E';
      ctx.fill();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Inner yellow diamond
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 12);
      ctx.lineTo(-9, 0);
      ctx.closePath();
      ctx.fillStyle = '#FACC15';
      ctx.fill();
      ctx.restore();

      // Altitude & NPC action cue inside canvas
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(`Tinggi: ${altitudeM} m`, 12, 22);
      ctx.fillText(`Jarak Datar: ${horizM} m`, 12, 38);

      ctx.fillStyle = actionPhase === 'tarik' ? 'rgba(190, 18, 60, 0.88)' : 'rgba(2, 132, 199, 0.88)';
      ctx.beginPath();
      ctx.roundRect(10, 46, 138, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(actionPhase === 'tarik' ? 'Tarik Benang...' : 'Ulur-ulur Benang...', 18, 61);

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [altitudeM, horizM, windSpeed]);

  const currentQ = challenges[challengeIdx];
  const totalScore = Math.min(100, stabilityPts + mathCorrectCount * 20);

  const handleCheckMath = () => {
    if (!currentQ || selectedOpt === null) return;
    const isOk = selectedOpt === currentQ.correctIdx;
    if (!answeredIds.includes(currentQ.id)) {
      setAnsweredIds((prev) => [...prev, currentQ.id]);
      if (isOk) {
        setMathCorrectCount((c) => c + 1);
      }
    }
    setFeedback({
      ok: isOk,
      text: isOk
        ? `Benar! ${currentQ.explanation}`
        : `Belum tepat. ${currentQ.explanation}`,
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
          gameType: 'kite',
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
        <div className="flex items-center justify-between bg-rose-600 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <Wind className="h-5 w-5 text-yellow-200" />
            </div>
            <div>
              <div className="text-xs font-semibold text-rose-100">
                Mini-Game Tradisional &amp; Matematika
              </div>
              <h2 className="text-lg font-extrabold">
                Terbangkan Layang-Layang &amp; Hitung Geometri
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
                Penerbangan Layang-Layang &amp; Perhitungan Selesai!
              </h3>
              <p className="text-xs text-emerald-800">
                Skor Akhir: <strong className="tabular-nums">{totalScore}/100</strong> · Jawaban
                Matematika Benar: <strong>{mathCorrectCount}/4</strong>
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
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Left: Live Kite Flight Simulation */}
              <div className="space-y-3">
                <canvas
                  ref={canvasRef}
                  width={420}
                  height={250}
                  className="w-full rounded-2xl border border-sky-200 shadow-inner"
                />

                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] font-bold text-slate-500">Panjang Tali</div>
                    <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                      {stringLen} m
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] font-bold text-slate-500">Sudut Angin</div>
                    <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                      {angleDeg}° · {windSpeed} km/j
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] font-bold text-slate-500">Tinggi (h)</div>
                    <div className="text-sm font-extrabold text-emerald-700 tabular-nums">
                      {altitudeM} m
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] font-bold text-slate-500">Skor</div>
                    <div className="text-sm font-extrabold text-rose-600 tabular-nums">
                      {totalScore}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Kontrol Benang (Jaga di Zona Hijau 22–48 m)</span>
                    <span
                      className={`font-extrabold ${
                        inOptimalZone ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {inOptimalZone ? 'Terbang Stabil ✓' : 'Sesuaikan Tali'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        manualPulseRef.current = { kind: 'tarik', until: performance.now() + 650 };
                        setStringLen((s) => Math.max(15, s - 4));
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-extrabold text-white hover:bg-slate-700 cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                      Tarik Benang (-4m)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        manualPulseRef.current = { kind: 'ulur', until: performance.now() + 650 };
                        setStringLen((s) => Math.min(72, s + 4));
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-sky-700 cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                      Ulur Benang (+4m)
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Kite Math Calculations */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                    <span className="text-rose-700 font-extrabold">{currentQ.title}</span>
                    <span className="tabular-nums">
                      Hitungan {challengeIdx + 1} / {challenges.length}
                    </span>
                  </div>

                  <p className="text-xs font-bold text-slate-900 leading-relaxed">
                    {currentQ.prompt}
                  </p>

                  <div className="space-y-2">
                    {currentQ.options.map((opt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => setSelectedOpt(idx)}
                        className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition-colors cursor-pointer ${
                          feedback && idx === currentQ.correctIdx
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                            : feedback && selectedOpt === idx && !feedback.ok
                              ? 'border-red-500 bg-red-50 text-red-950'
                              : selectedOpt === idx
                                ? 'border-rose-600 bg-rose-50 text-rose-950'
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
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  {!feedback ? (
                    <button
                      type="button"
                      disabled={selectedOpt === null}
                      onClick={handleCheckMath}
                      className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-45 cursor-pointer"
                    >
                      Cek Perhitungan (+20 Skor)
                    </button>
                  ) : challengeIdx + 1 < challenges.length ? (
                    <button
                      type="button"
                      onClick={() => {
                        setChallengeIdx((i) => i + 1);
                        setSelectedOpt(null);
                        setFeedback(null);
                      }}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      Soal Hitungan Berikutnya
                    </button>
                  ) : (
                    <span className="text-xs font-extrabold text-emerald-700">
                      Semua Hitungan Selesai!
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
        </div>
      </div>
    </div>
  );
}
