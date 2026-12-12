import { useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Coins,
  Compass,
  Heart,
  MessageCircle,
  Recycle,
  Sparkles,
  Trees,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { shuffleOptionsRandom } from '../lib/shuffle';
import type { PartyState, UserProfile } from '../types/game';
import type { CarriedTrashItem } from './TrashCleanupModal';

interface TuanGuruModalProps {
  islandSlug: string;
  foundMode: boolean;
  hasBadge: boolean;
  carriedTrash: CarriedTrashItem[];
  party: PartyState | null;
  onInviteParty?: () => void;
  onClose: () => void;
  onMissionSuccess: (user: UserProfile, badgeUnlocked: boolean) => void;
}

const ISLAND_CLUES: Record<string, { direction: string; landmark: string }> = {
  'smile-central': {
    direction: 'Berkeliling pantai melihat laut, singgah di gedung kota (UKS, PMR, Pramuka, Perpustakaan, RS, Polisi, Damkar, Pasar), lalu naik ke Gedung 5 Lantai',
    landmark: 'Ikuti bintang emas di atas kepala Tuan Guru lewat Radar Minimap di pojok layar — kadang beliau berhenti di tepi pantai atau puncak gedung tinggi!',
  },
  'literacy-island': {
    direction: 'Berjalan dari tepi pantai lalu berkeliling mengunjungi Perpustakaan, UKS, PMR, Pramuka, Pos Polisi, Damkar hingga Gedung Bertingkat 5 Lantai',
    landmark: 'Gunakan Radar Minimap untuk melihat titik bintang emas Tuan Guru (termasuk angka lantai jika beliau sedang berada di atas gedung bertingkat)',
  },
  'numeracy-island': {
    direction: 'Menyusuri pantai Numerasi, singgah di gedung-gedung layanan kota, dan sesekali naik tangga ke puncak Gedung 5 Lantai',
    landmark: 'Tuan Guru berhenti sejenak di depan tiap gedung & pantai sebelum melanjutkan perjalanan',
  },
  'hots-island': {
    direction: 'Berkeliling dari pesisir pantai menuju UKS, PMR, Pramuka, Perpustakaan, Damkar, Pasar, lalu naik ke dek atap Gedung 5 Lantai',
    landmark: 'Bintang emas di atas kepala Tuan Guru mudah dilacak melalui Minimap Pulau',
  },
  'life-skill-island': {
    direction: 'Memandang laut di pesisir, menyapa gedung layanan masyarakat di tengah kota, dan naik ke puncak observatorium Gedung 5 Lantai',
    landmark: 'Lihat penanda emas Tuan Guru di Radar Minimap agar langsung berpapasan dengannya',
  },
  'harmony-island': {
    direction: 'Berjalan santai dari pantai Harmoni menuju gedung-gedung belajar di kota dan menanjak ke atap Gedung 5 Lantai',
    landmark: 'Bintang emas bergerak dan jubah hijau-putih Tuan Guru terlihat jelas di lantai dasar maupun dek atas gedung',
  },
  'master-island': {
    direction: 'Meninjau pesisir laut, mengunjungi gedung layanan (RS, Polisi, Damkar, UKS, PMR, Pramuka, Pasar), dan menaiki Gedung 5 Lantai',
    landmark: 'Pantau radar emas di pojok layar untuk mengetahui posisi terbaru Tuan Guru',
  },
  'innovation-island': {
    direction: 'Berpatroli dari pantai ke deretan gedung layanan & Kampung Inggris, lalu naik tangga hingga atap Gedung 5 Lantai',
    landmark: 'Tuan Guru berjalan berkeliling secara aktif dan berhenti sejenak menikmati pemandangan laut & gedung',
  },
  'summit-island': {
    direction: 'Berkeliling Nusantara dari tepi pantai, gedung-gedung kota, hingga puncak tertinggi Gedung 5 Lantai',
    landmark: 'Periksa penanda bintang emas di Minimap Pulau untuk melacak posisinya',
  },
  'bonus-sky-arena': {
    direction: 'Menyusuri pantai Arena Bonus, berkunjung ke semua gedung layanan kota, lalu naik ke dek atap Gedung 5 Lantai',
    landmark: 'Pantau titik emas Tuan Guru di Radar Minimap saat berkeliling pulau',
  },
  'bonus-galaxy-festival': {
    direction: 'Berpatroli dari tepi pantai Starlight, berkeliling gedung layanan kota, sampai ke puncak Gedung 5 Lantai',
    landmark: 'Tuan Guru berpindah tempat secara aktif dengan lentera bintang emas di atas kepalanya',
  },
  'english-island': {
    direction: 'Strolling along the beach overlook, visiting town civic & learning buildings, and climbing the 5-Story Tower rooftop',
    landmark: 'Track the golden star icon on the Island Minimap to spot Master Tutor walking or admiring the sea view!',
  },
};

const MISSION_CONTENT = {
  eco: {
    title: 'Misi Gotong Royong & Kelestarian Alam',
    subtitle: 'Tugas Pungut Sampah & Rawat Pepohonan Pulau',
    question:
      'Tuan Guru mengajakmu menjaga taman pohon pinus, bambu, dan semak berbunga di pulau ini agar tetap asri. Langkah terbaik yang harus dilakukan pelajar SMP adalah...',
    options: [
      'Memungut sampah di sekitar taman lalu memilahnya ke Tong Organik, Anorganik, dan Kertas tanpa merusak tanaman hijau.',
      'Menumpuk semua sampah plastik di bawah akar pohon pinus supaya tersembunyi dari pandangan pemain lain.',
      'Memetik seluruh bunga dan mematahkan ranting bambu agar jalur lari terasa lebih lapang.',
      'Membiarkan sampah berserakan karena menganggap hujan akan membawanya hanyut ke laut.',
    ],
  },
  group: {
    title: 'Misi Tugas Kelompok & Musyawarah Belajar',
    subtitle: 'Tugas Kolaborasi & Penalaran Kritis Bersama Teman',
    question:
      'Saat kelompok belajarmu mendapat tugas proyek HOTS yang rumit dari Tuan Guru dan waktu pengumpulan semakin dekat, sikap kolaborasi yang paling tepat adalah...',
    options: [
      'Membagi peran sesuai kekuatan tiap anggota, berdiskusi santun, dan memeriksa kebenaran data bersama sebelum menyimpulkan.',
      'Menyerahkan seluruh pekerjaan kepada satu teman yang paling pintar sementara anggota lain bermain saja.',
      'Menyalin hasil kelompok lain tanpa membaca ulang maupun mengecek kebenaran sumber informasinya.',
      'Memaksakan pendapat sendiri dan menolak mendengarkan usul teman sekelompok agar cepat selesai.',
    ],
  },
};

export function TuanGuruModal({
  islandSlug,
  foundMode,
  hasBadge,
  carriedTrash,
  party,
  onInviteParty,
  onClose,
  onMissionSuccess,
}: TuanGuruModalProps) {
  const [missionType, setMissionType] = useState<'eco' | 'group'>('eco');
  const [shuffledMissions] = useState(() => ({
    eco: shuffleOptionsRandom(MISSION_CONTENT.eco.options, 0),
    group: shuffleOptionsRandom(MISSION_CONTENT.group.options, 0),
  }));
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    isCorrect: boolean;
    explanation: string;
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
    badgeUnlocked: boolean;
  } | null>(null);
  const [adviceLoading, setAdviceLoading] = useState(false);
  const [adviceTopic, setAdviceTopic] = useState<'ilmu' | 'adab' | 'sukses' | 'alam' | null>(null);
  const [adviceReply, setAdviceReply] = useState<{
    topic: string;
    title: string;
    answer: string;
    action: string;
  } | null>(null);

  const handleAskAdvice = async (topic: 'ilmu' | 'adab' | 'sukses' | 'alam') => {
    setAdviceTopic(topic);
    setAdviceLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        topic: string;
        title: string;
        answer: string;
        action: string;
      }>('/api/tuan-guru/advice', {
        method: 'POST',
        body: JSON.stringify({ topic }),
      });
      setAdviceReply(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat nasehat Tuan Guru.');
    } finally {
      setAdviceLoading(false);
    }
  };

  const clue = ISLAND_CLUES[islandSlug] || ISLAND_CLUES['smile-central'];
  const currentMission = MISSION_CONTENT[missionType];
  const activeShuffled = shuffledMissions[missionType];

  const handleSubmit = async () => {
    if (selectedIndex === null) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        isCorrect: boolean;
        explanation: string;
        xpAwarded: number;
        coinsAwarded: number;
        heartBonus: number;
        badgeUnlocked: boolean;
        user: UserProfile;
      }>('/api/tuan-guru/complete', {
        method: 'POST',
        body: JSON.stringify({
          missionType,
          selectedIndex: activeShuffled.mapToOriginal[selectedIndex],
          carriedTrashCount: carriedTrash.length,
        }),
      });

      setResult({
        isCorrect: res.isCorrect,
        explanation: res.explanation,
        xpAwarded: res.xpAwarded,
        coinsAwarded: res.coinsAwarded,
        heartBonus: res.heartBonus,
        badgeUnlocked: res.badgeUnlocked,
      });

      if (res.isCorrect) {
        onMissionSuccess(res.user, res.badgeUnlocked);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim jawaban misi Tuan Guru.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-emerald-900 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <Trees className="h-6 w-6 text-yellow-300" />
            <div>
              <div className="text-xs font-semibold text-emerald-200">
                {islandSlug === 'english-island'
                  ? 'Special Island Exploration Quest (Pengantar Bahasa Indonesia)'
                  : 'Misi Khusus Penjelajahan Pulau'}
              </div>
              <h2 className="text-lg font-extrabold">
                {foundMode
                  ? islandSlug === 'english-island'
                    ? 'Met Master Tutor (Tuan Guru)!'
                    : 'Bertemu Tuan Guru!'
                  : islandSlug === 'english-island'
                    ? 'Find Master Tutor Around the Island'
                    : 'Cari Tuan Guru di Pulau'}
              </h2>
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
          {!foundMode ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
                  <Compass className="h-5 w-5 text-amber-600" />
                  <span>Petunjuk Lokasi Tuan Guru di Pulau Ini</span>
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  <strong>Rute Perjalanan:</strong> {clue.direction}
                </p>
                <p className="text-xs text-amber-900 leading-relaxed">
                  <strong>Ciri &amp; Pelacakan:</strong> {clue.landmark}. Carilah sosok guru berpeci
                  hitam, berbaju koko putih, dan berselendang emas dengan cahaya bintang di atas
                  kepalanya!
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-xs text-emerald-950">
                <div className="font-extrabold text-sm">Hadiah Misi Khusus Tuan Guru:</div>
                <div className="flex flex-wrap gap-2 font-extrabold">
                  <span className="rounded-lg bg-blue-600 px-2.5 py-1 text-white">+60 XP</span>
                  <span className="rounded-lg bg-amber-400 px-2.5 py-1 text-slate-950">
                    +25 Koin (+10 jika bawa sampah)
                  </span>
                  <span className="rounded-lg bg-rose-600 px-2.5 py-1 text-white">+1 Hati</span>
                  <span className="rounded-lg bg-emerald-700 px-2.5 py-1 text-white">
                    {hasBadge ? 'Lencana Sudah Dimiliki' : 'Lencana Murid Teladan Tuan Guru'}
                  </span>
                </div>
                <p className="pt-1 text-emerald-800 leading-relaxed">
                  Tips: Pungut minimal 1 sampah di taman sambil berjalan mencari Tuan Guru untuk
                  mendapat bonus koin tambahan saat berdiskusi dengan beliau!
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-emerald-700 py-3 text-xs font-extrabold text-white hover:bg-emerald-800 cursor-pointer"
              >
                Mulai Mencari Tuan Guru di Dunia 3D
              </button>
            </div>
          ) : result?.isCorrect ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5 text-center space-y-3">
                <CheckCircle2 className="mx-auto h-11 w-11 text-emerald-600" />
                <h3 className="text-base font-extrabold text-emerald-950">
                  Misi Khusus Tuan Guru Selesai!
                </h3>
                <div className="rounded-xl border border-emerald-200 bg-white p-3.5 text-left text-xs text-emerald-950 leading-relaxed">
                  {result.explanation}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs font-extrabold">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-white tabular-nums">
                    <Sparkles className="h-3.5 w-3.5" />+{result.xpAwarded} XP
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 text-slate-950 tabular-nums">
                    <Coins className="h-3.5 w-3.5" />+{result.coinsAwarded} Koin
                  </span>
                  {result.heartBonus > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 text-white tabular-nums">
                      <Heart className="h-3.5 w-3.5 fill-white" />+{result.heartBonus} Hati
                    </span>
                  )}
                  {result.badgeUnlocked && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1 text-white">
                      <Award className="h-3.5 w-3.5" />
                      Lencana: Murid Teladan Tuan Guru
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
                  <MessageCircle className="h-4 w-4 text-amber-700" />
                  <span>Dengarkan Nasehat Tuan Guru Lainnya</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      ['ilmu', 'Menuntut Ilmu'],
                      ['adab', 'Adab & Pergaulan'],
                      ['sukses', 'Sukses & Disiplin'],
                      ['alam', 'Menjaga Alam'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      disabled={adviceLoading}
                      onClick={() => handleAskAdvice(key)}
                      className={`rounded-lg border px-2.5 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                        adviceTopic === key
                          ? 'border-emerald-600 bg-emerald-700 text-white'
                          : 'border-amber-200 bg-white text-slate-800 hover:bg-amber-100'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {adviceLoading && (
                  <p className="text-xs font-semibold text-amber-900">Tuan Guru sedang menyiapkan nasehat...</p>
                )}
                {adviceReply && !adviceLoading && (
                  <div className="rounded-xl border border-emerald-200 bg-white p-3.5 space-y-1.5 text-xs">
                    <div className="font-extrabold text-emerald-900">{adviceReply.title}</div>
                    <p className="text-slate-800 leading-relaxed">{adviceReply.answer}</p>
                    <p className="text-[11px] font-semibold text-emerald-700">
                      Langkah Nyata: {adviceReply.action}
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-slate-900 py-3 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer"
              >
                Lanjutkan Petualangan di Pulau
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 leading-relaxed">
                <span className="font-extrabold">Tuan Guru Menjawab &amp; Menyapa:</span> &ldquo;Selamat!
                Kamu berhasil menemukanku yang sedang berkeliling pulau. Pilih nasehat yang ingin
                kamu dengarkan atau kerjakan satu tugas khusus di bawah ini!&rdquo;
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
                  <BookOpen className="h-4 w-4 text-amber-700" />
                  <span>Nasehat Tuan Guru (Klik Topik untuk Bertanya)</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      ['ilmu', 'Menuntut Ilmu'],
                      ['adab', 'Adab & Pergaulan'],
                      ['sukses', 'Sukses & Disiplin'],
                      ['alam', 'Menjaga Alam'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      disabled={adviceLoading}
                      onClick={() => handleAskAdvice(key)}
                      className={`rounded-lg border px-2.5 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                        adviceTopic === key
                          ? 'border-emerald-600 bg-emerald-700 text-white'
                          : 'border-amber-200 bg-white text-slate-800 hover:bg-amber-100'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {adviceLoading && (
                  <p className="text-xs font-semibold text-amber-900">Tuan Guru sedang menyiapkan nasehat...</p>
                )}
                {adviceReply && !adviceLoading && (
                  <div className="rounded-xl border border-emerald-200 bg-white p-3.5 space-y-1.5 text-xs">
                    <div className="font-extrabold text-emerald-900">{adviceReply.title}</div>
                    <p className="text-slate-800 leading-relaxed">{adviceReply.answer}</p>
                    <p className="text-[11px] font-semibold text-emerald-700">
                      Langkah Nyata: {adviceReply.action}
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setMissionType('eco');
                    setSelectedIndex(null);
                    setResult(null);
                  }}
                  className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    missionType === 'eco'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Recycle className="h-5 w-5 text-emerald-600 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold">Misi Pungut Sampah &amp; Alam</div>
                    <div className="text-[11px] text-slate-600">
                      {carriedTrash.length > 0
                        ? `Membawa ${carriedTrash.length} sampah (+10 Koin bonus)`
                        : 'Edukasi kebersihan & kelestarian hutan'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMissionType('group');
                    setSelectedIndex(null);
                    setResult(null);
                  }}
                  className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    missionType === 'group'
                      ? 'border-blue-600 bg-blue-50 text-blue-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Users className="h-5 w-5 text-blue-600 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold">Misi Tugas Kelompok</div>
                    <div className="text-[11px] text-slate-600">
                      {party
                        ? `Kelompok ${party.code} (${party.memberIds.length} anggota)`
                        : 'Diskusi & strategi kerja sama tim'}
                    </div>
                  </div>
                </button>
              </div>

              {missionType === 'group' && party && onInviteParty && (
                <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
                  <span>Kelompok {party.code} aktif — ajak temanmu ke taman Tuan Guru!</span>
                  <button
                    type="button"
                    onClick={onInviteParty}
                    className="rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    Kirim Ajakan
                  </button>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <div className="text-xs font-bold text-emerald-700">{currentMission.subtitle}</div>
                  <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                    {currentMission.title}
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed mt-1.5">
                    {currentMission.question}
                  </p>
                </div>

                <div className="space-y-2">
                  {activeShuffled.options.map((opt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSelectedIndex(idx);
                        setResult(null);
                      }}
                      className={`w-full rounded-xl border p-3 text-left text-xs leading-relaxed transition-colors cursor-pointer ${
                        selectedIndex === idx
                          ? 'border-emerald-600 bg-emerald-50 font-bold text-emerald-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>

                {result && !result.isCorrect && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                    <XCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{result.explanation}</span>
                  </div>
                )}

                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    {error}
                  </div>
                )}

                <button
                  type="button"
                  disabled={selectedIndex === null || submitting}
                  onClick={handleSubmit}
                  className="w-full rounded-xl bg-emerald-700 py-3 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Menyimpan Misi...'
                    : `Selesaikan Misi Tuan Guru (+60 XP, +${missionType === 'eco' && carriedTrash.length > 0 ? 35 : 25} Koin)`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
