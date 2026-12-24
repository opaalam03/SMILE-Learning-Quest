import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Dumbbell,
  FileText,
  Newspaper,
  Orbit,
  PawPrint,
  Sparkles,
  Telescope,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import { playSuccessSound } from '../utils/soundEffects';

/* ============================================================
 * 1. TAMAN BERMAIN ANAK (Playground)
 * ============================================================ */
interface PlaygroundModalProps {
  soundEnabled: boolean;
  onClose: () => void;
}

const PLAYGROUND_RIDES = [
  {
    id: 'perosotan',
    name: 'Perosotan Merah-Kuning',
    emoji: '🛝',
    color: 'from-rose-500 to-amber-500',
    tip: 'Naik tangga satu per satu, tunggu teman selesai meluncur, lalu meluncur dengan posisi duduk!',
    message: 'Wuuuuusss! Meluncur kencang dan mendarat aman di matras empuk!',
  },
  {
    id: 'luncuran',
    name: 'Main Luncuran Ganda (Pelangi)',
    emoji: '🌈',
    color: 'from-cyan-500 to-orange-500',
    tip: 'Lomba meluncur bersama teman! Pastikan jalur depan kosong sebelum meluncur.',
    message: 'Asyik! Kamu berhasil meluncur di jalur pelangi dengan tawa ceria!',
  },
  {
    id: 'ayunan',
    name: 'Ayunan Ganda',
    emoji: '🪁',
    color: 'from-teal-500 to-blue-500',
    tip: 'Pegang kedua tali dengan kuat dan jangan berdiri di depan ayunan yang sedang bergerak.',
    message: 'Swoosh! Angin sepoi-sepoi terasa sejuk saat berayun tinggi!',
  },
  {
    id: 'jungkat',
    name: 'Jungkat-Jungkit',
    emoji: '⚖️',
    color: 'from-violet-500 to-fuchsia-500',
    tip: 'Bermain seimbang bersama teman dan beri tahu teman sebelum turun agar aman.',
    message: 'Naik... turun... seru sekali bermain jungkat-jungkit seimbang!',
  },
];

export function PlaygroundModal({ soundEnabled, onClose }: PlaygroundModalProps) {
  const [activeRideId, setActiveRideId] = useState<string | null>(null);
  const [rideCount, setRideCount] = useState<Record<string, number>>({});
  const [riding, setRiding] = useState(false);
  const rideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rideTimerRef.current !== null) {
        window.clearTimeout(rideTimerRef.current);
      }
    };
  }, []);

  const activeRide = PLAYGROUND_RIDES.find((r) => r.id === activeRideId) ?? PLAYGROUND_RIDES[0];
  const totalRides = Object.values(rideCount).reduce((a, b) => a + b, 0);

  const handlePlayRide = (rideId: string) => {
    if (rideTimerRef.current !== null) {
      window.clearTimeout(rideTimerRef.current);
    }
    setActiveRideId(rideId);
    setRiding(true);
    rideTimerRef.current = window.setTimeout(() => {
      rideTimerRef.current = null;
      setRiding(false);
      setRideCount((prev) => ({ ...prev, [rideId]: (prev[rideId] || 0) + 1 }));
      if (soundEnabled) playSuccessSound(soundEnabled);
    }, 850);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-sky-600 to-emerald-600 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🛝</span>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-yellow-200">
                Area Rekreasi Pulau
              </div>
              <h2 className="text-lg font-extrabold">Taman Bermain Anak</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
            <span>Pilih wahana di bawah untuk bermain bersama!</span>
            <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-white tabular-nums">
              {totalRides}× Bermain
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {PLAYGROUND_RIDES.map((ride) => {
              const count = rideCount[ride.id] || 0;
              const selected = activeRide.id === ride.id;
              return (
                <button
                  key={ride.id}
                  type="button"
                  onClick={() => handlePlayRide(ride.id)}
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-sky-500 bg-sky-50 shadow-md ring-2 ring-sky-200'
                      : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${ride.color} text-xl text-white shadow-sm`}
                    >
                      {ride.emoji}
                    </span>
                    {count > 0 && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700 tabular-nums">
                        {count}×
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 text-sm font-extrabold text-slate-900">{ride.name}</div>
                  <div className="mt-1 text-xs leading-relaxed text-slate-600">{ride.tip}</div>
                </button>
              );
            })}
          </div>

          <div
            className={`rounded-2xl border p-4 text-center transition-all ${
              riding
                ? 'border-amber-300 bg-amber-50 animate-pulse'
                : 'border-sky-200 bg-sky-50'
            }`}
          >
            <div className="text-3xl mb-1">{activeRide.emoji}</div>
            <div className="text-sm font-extrabold text-slate-900">
              {riding ? `Sedang bermain ${activeRide.name}...` : activeRide.message}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              Tips aman: selalu antre dengan tertib dan saling menjaga teman.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
 * 2. POJOK BACA (Buku, Majalah, Surat Kabar, Cerpen)
 * ============================================================ */
type ReadingCategory = 'buku' | 'majalah' | 'koran' | 'cerpen';

interface ReadingItem {
  id: string;
  category: ReadingCategory;
  title: string;
  author: string;
  readTime: string;
  summary: string;
  paragraphs: string[];
  moral: string;
}

const READING_ITEMS: ReadingItem[] = [
  // Buku Bacaan
  {
    id: 'bk-bakau',
    category: 'buku',
    title: 'Penjaga Hijau di Tepi Pantai (Hutan Bakau)',
    author: 'Pustaka Pulau Smile',
    readTime: '2 mnt',
    summary: 'Mengenal manfaat akar bakau yang melindungi pulau dari ombak dan menjadi rumah ikan kecil.',
    paragraphs: [
      'Di pesisir pulau yang luas, deretan pohon bakau berdiri kokoh dengan akar-akar yang saling menggenggam tanah. Ketika ombak besar datang, akar bakau meredam kekuatannya sehingga garis pantai tetap aman.',
      'Di sela-sela akar bakau, kepiting kecil, udang, dan anak ikan tumbuh dengan tenang. Itulah mengapa menjaga hutan bakau berarti menjaga kehidupan laut sekaligus melindungi rumah kita sendiri.',
    ],
    moral: 'Pesan buku: Menjaga alam pesisir dimulai dari tidak membuang sampah ke laut.',
  },
  {
    id: 'bk-air',
    category: 'buku',
    title: 'Perjalanan Setetes Air Bersih',
    author: 'Tim Sains Anak',
    readTime: '2 mnt',
    summary: 'Bagaimana air hujan meresap ke tanah, berubah menjadi mata air, lalu sampai ke rumah kita.',
    paragraphs: [
      'Matahari menghangatkan air laut sehingga menguap menjadi awan. Saat awan terasa berat di langit, turunlah hujan yang menyirami pepohonan dan meresap ke dalam tanah berakar.',
      'Air yang kita pakai mandi, minum, dan menyiram tanaman berasal dari siklus panjang itu. Mematikan keran saat menggosok gigi sudah membantu menghemat berliter-liter air bersih setiap hari.',
    ],
    moral: 'Pesan buku: Hemat air hari ini, hijaukan masa depan esok hari.',
  },
  // Majalah
  {
    id: 'mj-bekal',
    category: 'majalah',
    title: 'Majalah Pelajar: Kreasi Bekal Sehat Warna-Warni',
    author: 'Redaksi Ceria',
    readTime: '2 mnt',
    summary: 'Menu bekal bergizi seimbang supaya tubuh kuat belajar dan bermain sepanjang hari.',
    paragraphs: [
      'Isi piring sehat terdiri dari karbohidrat (nasi/ubi/roti), protein (telur/ikan/tempe/tahu), sayur hijau, dan buah segar. Bekal berwarna cerah membuat selera makan bertambah!',
      'Membawa botol minum sendiri dari rumah juga membantu mengurangi sampah plastik sekali pakai di sekolah sekaligus menjaga tubuh tetap terhidrasi.',
    ],
    moral: 'Tips majalah: Kurangi minuman manis berlebih, perbanyak air putih dan buah.',
  },
  {
    id: 'mj-listrik',
    category: 'majalah',
    title: 'Majalah Sains Mini: Rahasia Hemat Energi di Rumah',
    author: 'Edisi Teknologi Hijau',
    readTime: '1 mnt',
    summary: 'Tiga kebiasaan sederhana yang menurunkan tagihan listrik dan menjaga bumi tetap sejuk.',
    paragraphs: [
      'Pertama, buka jendela di pagi hari agar cahaya matahari dan udara segar masuk alami. Kedua, matikan lampu dan kipas angin saat meninggalkan ruangan.',
      'Ketiga, cabut pengisi daya (charger) setelah baterai penuh. Langkah kecil yang dilakukan bersama akan membawa perubahan besar!',
    ],
    moral: 'Tips majalah: Jadilah duta hemat energi mulai dari kamar sendiri.',
  },
  // Surat Kabar
  {
    id: 'kr-literasi',
    category: 'koran',
    title: 'Koran Pulau Smile: Festival Literasi Disambut Antusias',
    author: 'Warta Siswa',
    readTime: '1 mnt',
    summary: 'Ratusan siswa berkumpul di Pojok Baca dan Perpustakaan untuk membaca bersama.',
    paragraphs: [
      'SMILE CENTRAL — Suasana taman terasa hangat pagi ini ketika siswa-siswi dari berbagai kelas bergantian mengunjungi Pojok Baca. Mereka membaca buku cerita, majalah sains, dan surat kabar sekolah.',
      'Menurut pembina perpustakaan, kebiasaan membaca 15 menit setiap hari mampu memperkaya kosakata, melatih fokus, dan menumbuhkan rasa ingin tahu.',
    ],
    moral: 'Catatan redaksi: Selalu cek sumber berita sebelum membagikan kabar ke grup.',
  },
  {
    id: 'kr-hoaks',
    category: 'koran',
    title: 'Koran Pulau Smile: 3 Langkah Cerdas Cek Berita Hoaks',
    author: 'Liputan Digital',
    readTime: '2 mnt',
    summary: 'Jangan langsung percaya pesan berantai dengan judul mengejutkan!',
    paragraphs: [
      '1) Baca isi berita secara utuh, jangan hanya judulnya. 2) Periksa siapa penulis dan dari lembaga resmi mana berita itu berasal.',
      '3) Tanyakan kepada guru atau orang tua jika kamu ragu. Menyaring informasi adalah tanda pelajar modern yang bijak.',
    ],
    moral: 'Ingat: Saring sebelum sharing!',
  },
  // Cerpen
  {
    id: 'cp-pensil',
    category: 'cerpen',
    title: 'Pensil Biru Milik Raka',
    author: 'Cerpen Nusantara',
    readTime: '2 mnt',
    summary: 'Kisah sederhana tentang kejujuran dan persahabatan di kelas VII.',
    paragraphs: [
      'Pagi itu Raka mencari pensil birunya yang hilang di bawah meja. Tiba-tiba Dinda datang sambil tersenyum, "Raka, ini pensilmu ya? Tadi jatuh dekat rak buku."',
      'Raka sangat senang karena pensil itu hadiah dari kakaknya. Ia mengucapkan terima kasih dan mengajak Dinda menggambar peta pulau bersama saat jam istirahat. Sejak hari itu, keduanya menjadi sahabat yang saling percaya.',
    ],
    moral: 'Amanat cerpen: Kejujuran kecil selalu melahirkan kepercayaan yang besar.',
  },
  {
    id: 'cp-layang',
    category: 'cerpen',
    title: 'Layang-Layang di Atas Bukit Angin',
    author: 'Cerpen Anak Pulau',
    readTime: '2 mnt',
    summary: 'Belajar sabar saat menghadapi angin yang tidak menentu.',
    paragraphs: [
      'Bima hampir menyerah karena layang-layangnya terus turun saat angin melemah. Kakeknya berkata lembut, "Layang-layang justru terbang tinggi ketika kita sabar menarik benang melawan arah angin."',
      'Bima mencoba lagi dengan tenang. Tak lama kemudian, layang-layangnya melayang tinggi menari di langit biru. Ia tersenyum bangga karena tidak mudah putus asa.',
    ],
    moral: 'Amanat cerpen: Kesabaran dan ketekunan membuat kita terbang lebih tinggi.',
  },
];

const READ_STORAGE_KEY = 'smile_reading_corner_read_v1';

interface ReadingCornerModalProps {
  soundEnabled: boolean;
  onClose: () => void;
}

export function ReadingCornerModal({ soundEnabled, onClose }: ReadingCornerModalProps) {
  const [category, setCategory] = useState<ReadingCategory>('buku');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(READ_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const filtered = READING_ITEMS.filter((it) => it.category === category);
  const activeItem =
    READING_ITEMS.find((it) => it.id === selectedId) ?? filtered[0] ?? null;

  const markAsRead = (id: string) => {
    setReadIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (soundEnabled) playSuccessSound(soundEnabled);
      return next;
    });
  };

  const tabs: { id: ReadingCategory; label: string; icon: typeof BookOpen }[] = [
    { id: 'buku', label: 'Buku Bacaan', icon: BookOpen },
    { id: 'majalah', label: 'Majalah', icon: Sparkles },
    { id: 'koran', label: 'Surat Kabar', icon: Newspaper },
    { id: 'cerpen', label: 'Cerpen', icon: FileText },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-teal-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-teal-700 to-emerald-700 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <BookOpen className="h-5 w-5 text-yellow-200" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-yellow-200">
                Literasi Pulau · {readIds.length}/{READING_ITEMS.length} Dibaca
              </div>
              <h2 className="text-lg font-extrabold">Pojok Baca</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-teal-50/70 px-4 pt-3 pb-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = category === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setCategory(t.id);
                  setSelectedId(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold cursor-pointer transition-colors ${
                  active
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-teal-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="grid flex-1 gap-4 overflow-y-auto p-5 md:grid-cols-5">
          {/* List */}
          <div className="space-y-2 md:col-span-2">
            {filtered.map((item) => {
              const isSelected = activeItem?.id === item.id;
              const isRead = readIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-teal-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-extrabold text-slate-900 leading-snug">
                      {item.title}
                    </div>
                    {isRead && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {item.author} · {item.readTime}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Reader */}
          <div className="flex flex-col rounded-2xl border border-amber-200 bg-amber-50/50 p-4 md:col-span-3">
            {activeItem ? (
              <>
                <div className="text-[11px] font-bold uppercase tracking-wide text-teal-700">
                  {tabs.find((t) => t.id === activeItem.category)?.label} · {activeItem.author}
                </div>
                <h3 className="mt-1 text-base font-extrabold text-slate-900">
                  {activeItem.title}
                </h3>
                <p className="mt-1 text-xs italic text-slate-600">{activeItem.summary}</p>
                <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-800">
                  {activeItem.paragraphs.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}
                </div>
                <div className="mt-4 rounded-xl border border-teal-200 bg-white p-3 text-xs font-bold text-teal-900">
                  {activeItem.moral}
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => markAsRead(activeItem.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold cursor-pointer ${
                      readIds.includes(activeItem.id)
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-teal-700 text-white hover:bg-teal-600'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {readIds.includes(activeItem.id)
                      ? 'Sudah Selesai Dibaca ✓'
                      : 'Tandai Selesai Membaca'}
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
 * 3. GEDUNG TEROPONG ANTARIKSA (Observatorium)
 * ============================================================ */
interface CelestialBody {
  id: string;
  name: string;
  type: string;
  distance: string;
  size: string;
  fact: string;
  colorClass: string;
  hasRing?: boolean;
}

const CELESTIAL_BODIES: CelestialBody[] = [
  {
    id: 'bulan',
    name: 'Bulan',
    type: 'Satelit Alami Bumi',
    distance: '384.400 km dari Bumi',
    size: 'Diameter ±3.474 km',
    fact: 'Bulan memantulkan cahaya Matahari dan menyebabkan pasang surut air laut di Bumi.',
    colorClass: 'from-slate-200 via-slate-300 to-slate-500',
  },
  {
    id: 'mars',
    name: 'Mars',
    type: 'Planet Berbatu (Planet Merah)',
    distance: '±225 juta km dari Bumi',
    size: 'Diameter ±6.779 km',
    fact: 'Warna merah Mars berasal dari debu besi oksida (karat) dan ia memiliki gunung tertinggi di Tata Surya, Olympus Mons!',
    colorClass: 'from-orange-400 via-red-500 to-rose-800',
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    type: 'Raksasa Gas Terbesar',
    distance: '±778 juta km dari Matahari',
    size: 'Diameter ±139.820 km',
    fact: 'Jupiter adalah planet terbesar di Tata Surya dan memiliki badai raksasa bernama Bintik Merah Besar.',
    colorClass: 'from-amber-200 via-orange-400 to-amber-700',
  },
  {
    id: 'saturnus',
    name: 'Saturnus',
    type: 'Raksasa Gas Bercincin',
    distance: '±1,4 miliar km dari Matahari',
    size: 'Diameter ±116.460 km',
    fact: 'Cincin indah Saturnus tersusun dari miliaran potongan es dan batu yang mengorbit planetnya.',
    colorClass: 'from-yellow-200 via-amber-300 to-yellow-600',
    hasRing: true,
  },
  {
    id: 'bimasakti',
    name: 'Galaksi Bima Sakti',
    type: 'Kumpulan Miliaran Bintang',
    distance: 'Rumah Tata Surya kita',
    size: 'Lebar ±105.700 tahun cahaya',
    fact: 'Bumi, Matahari, dan seluruh planet berada di dalam Galaksi Bima Sakti yang berbentuk spiral.',
    colorClass: 'from-indigo-300 via-purple-500 to-slate-900',
  },
];

interface ObservatoryModalProps {
  soundEnabled: boolean;
  onClose: () => void;
}

export function ObservatoryModal({ soundEnabled, onClose }: ObservatoryModalProps) {
  const [targetId, setTargetId] = useState('saturnus');
  const [zoom, setZoom] = useState(1.1);
  const body = CELESTIAL_BODIES.find((c) => c.id === targetId) ?? CELESTIAL_BODIES[0];

  const handleSelect = (id: string) => {
    setTargetId(id);
    if (soundEnabled) playSuccessSound(soundEnabled);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-indigo-400/40 bg-slate-900 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-indigo-950 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/25">
              <Telescope className="h-5 w-5 text-yellow-300" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-200">
                Gedung Teropong Antariksa
              </div>
              <h2 className="text-lg font-extrabold">Observatorium Bintang &amp; Planet</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-5 overflow-y-auto p-5 md:grid-cols-2">
          {/* Telescope Viewport */}
          <div className="flex flex-col items-center justify-center gap-3">
            <div className="relative flex h-60 w-60 items-center justify-center overflow-hidden rounded-full border-4 border-indigo-400/60 bg-[radial-gradient(circle_at_center,#1e1b4b_0%,#020617_80%)] shadow-[0_0_40px_rgba(99,102,241,0.35)]">
              {/* Subtle stars */}
              <span className="absolute top-8 left-12 h-1 w-1 rounded-full bg-white/90" />
              <span className="absolute top-16 right-14 h-1.5 w-1.5 rounded-full bg-yellow-200/80" />
              <span className="absolute bottom-14 left-16 h-1 w-1 rounded-full bg-cyan-200/80" />
              <span className="absolute bottom-10 right-12 h-1 w-1 rounded-full bg-white/80" />
              {/* Crosshair */}
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-cyan-400/25" />
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-cyan-400/25" />

              {/* Celestial body */}
              <div
                className="relative flex items-center justify-center transition-transform duration-500"
                style={{ transform: `scale(${zoom})` }}
              >
                {body.hasRing && (
                  <div className="absolute h-10 w-36 -rotate-12 rounded-full border-4 border-amber-200/75" />
                )}
                <div
                  className={`h-20 w-20 rounded-full bg-gradient-to-br ${body.colorClass} shadow-[inset_-10px_-10px_20px_rgba(0,0,0,0.45)]`}
                />
              </div>
              <div className="absolute bottom-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200">
                Zoom {zoom.toFixed(1)}× · {body.name}
              </div>
            </div>

            <div className="flex w-full max-w-[240px] items-center gap-2 text-xs text-slate-300">
              <Orbit className="h-4 w-4 text-cyan-300 shrink-0" />
              <span className="shrink-0">Perbesar</span>
              <input
                type="range"
                min={0.7}
                max={1.6}
                step={0.1}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 accent-cyan-400 cursor-pointer"
              />
            </div>
          </div>

          {/* Controls + Info */}
          <div className="space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-200">
              Arahkan Teropong ke:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CELESTIAL_BODIES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                    item.id === body.id
                      ? 'bg-indigo-500 text-white'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {item.name}
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-800/80 p-4 space-y-2">
              <div className="text-lg font-extrabold text-yellow-300">{body.name}</div>
              <div className="text-xs font-semibold text-cyan-200">{body.type}</div>
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                <div className="rounded-lg bg-slate-900/70 p-2">
                  <div className="text-slate-400">Jarak</div>
                  <div className="font-bold text-white">{body.distance}</div>
                </div>
                <div className="rounded-lg bg-slate-900/70 p-2">
                  <div className="text-slate-400">Ukuran</div>
                  <div className="font-bold text-white">{body.size}</div>
                </div>
              </div>
              <p className="pt-1 text-xs leading-relaxed text-slate-200">{body.fact}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
 * 4. KEBUN BINATANG PULAU (Zoo)
 * ============================================================ */
interface ZooAnimal {
  id: string;
  name: string;
  english: string;
  emoji: string;
  diet: string;
  habitat: string;
  soundLabel: string;
  fact: string;
}

const ZOO_ANIMALS: ZooAnimal[] = [
  {
    id: 'burung',
    name: 'Burung Kakak Tua',
    english: 'Cockatoo',
    emoji: '🦜',
    diet: 'Herbivora (biji & buah)',
    habitat: 'Hutan tropis & pepohonan tinggi',
    soundLabel: 'Kicau merdu: "Cuit-cuit, halo!"',
    fact: 'Burung kakak tua cerdas dan bisa menirukan suara manusia. Mereka membantu menyebarkan biji buah di hutan.',
  },
  {
    id: 'jerapah',
    name: 'Jerapah',
    english: 'Giraffe',
    emoji: '🦒',
    diet: 'Herbivora (daun akasia)',
    habitat: 'Padang savana Afrika',
    soundLabel: 'Dengungan pelan dari lehernya yang panjang',
    fact: 'Jerapah adalah hewan darat tertinggi di dunia. Lehernya membantu menjangkau daun segar di puncak pohon.',
  },
  {
    id: 'gajah',
    name: 'Gajah',
    english: 'Elephant',
    emoji: '🐘',
    diet: 'Herbivora (rumput, buah, ranting)',
    habitat: 'Hutan & padang rumput',
    soundLabel: 'Terompet belalai: "Prrroooott!"',
    fact: 'Belalai gajah memiliki ribuan otot sehingga dapat dipakai untuk minum, bernapas, bahkan mengambil buah kecil.',
  },
  {
    id: 'singa',
    name: 'Singa',
    english: 'Lion',
    emoji: '🦁',
    diet: 'Karnivora (pemakan daging)',
    habitat: 'Padang savana terbuka',
    soundLabel: 'Auman gagah: "Groooaaar!"',
    fact: 'Singa hidup berkelompok yang disebut pride. Surai lebat di kepala singa jantan melindunginya dan membuatnya tampak gagah.',
  },
  {
    id: 'kura',
    name: 'Kura-kura',
    english: 'Turtle',
    emoji: '🐢',
    diet: 'Omnivora (daun & serangga kecil)',
    habitat: 'Kolam, sungai & tepi rawa',
    soundLabel: 'Langkah pelan & hembusan napas tenang',
    fact: 'Tempura keras kura-kura adalah bagian dari tulangnya yang melindungi tubuh dari bahaya.',
  },
  {
    id: 'rusa',
    name: 'Rusa',
    english: 'Deer',
    emoji: '🦌',
    diet: 'Herbivora (rumput & tunas daun)',
    habitat: 'Hutan hijau & padang rumput',
    soundLabel: 'Suara lembut di balik semak',
    fact: 'Rusa memiliki pendengaran yang sangat tajam dan dapat berlari lincah di antara pepohonan hutan.',
  },
];

interface ZooModalProps {
  soundEnabled: boolean;
  onClose: () => void;
}

export function ZooModal({ soundEnabled, onClose }: ZooModalProps) {
  const [selectedId, setSelectedId] = useState(ZOO_ANIMALS[0].id);
  const animal = ZOO_ANIMALS.find((a) => a.id === selectedId) ?? ZOO_ANIMALS[0];

  const speakAnimal = (a: ZooAnimal) => {
    if (!soundEnabled) return;
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(
          `${a.name}. Dalam bahasa Inggris disebut ${a.english}. ${a.fact}`,
        );
        u.lang = 'id-ID';
        window.speechSynthesis.speak(u);
      }
    } catch {
      // ignore if speech API unsupported
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-green-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-green-700 to-emerald-600 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <PawPrint className="h-5 w-5 text-yellow-200" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-yellow-200">
                Edukasi Satwa &amp; Alam
              </div>
              <h2 className="text-lg font-extrabold">Kebun Binatang Pulau</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-4 overflow-y-auto p-5 md:grid-cols-5">
          <div className="grid grid-cols-2 gap-2 md:col-span-2">
            {ZOO_ANIMALS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`flex flex-col items-center justify-center rounded-2xl border p-3 text-center transition-all cursor-pointer ${
                  item.id === animal.id
                    ? 'border-green-600 bg-green-50 shadow-sm ring-2 ring-green-200'
                    : 'border-slate-200 bg-white hover:border-green-300'
                }`}
              >
                <span className="text-3xl">{item.emoji}</span>
                <span className="mt-1 text-xs font-extrabold text-slate-900">{item.name}</span>
                <span className="text-[10px] text-slate-500">{item.english}</span>
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-green-200 bg-green-50/50 p-4 space-y-3 md:col-span-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-4xl">{animal.emoji}</span>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">{animal.name}</h3>
                  <div className="text-xs font-semibold text-green-700">
                    Bahasa Inggris: {animal.english}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => speakAnimal(animal)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-green-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-green-600 cursor-pointer"
              >
                <Volume2 className="h-4 w-4" />
                Bacakan
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 text-xs">
              <div className="rounded-xl bg-white p-3 border border-green-100">
                <div className="font-bold text-slate-500">Makanan</div>
                <div className="mt-0.5 font-extrabold text-slate-900">{animal.diet}</div>
              </div>
              <div className="rounded-xl bg-white p-3 border border-green-100">
                <div className="font-bold text-slate-500">Habitat</div>
                <div className="mt-0.5 font-extrabold text-slate-900">{animal.habitat}</div>
              </div>
            </div>

            <div className="rounded-xl bg-white p-3 border border-green-100 text-xs">
              <div className="font-bold text-slate-500">Ciri / Suara</div>
              <div className="mt-0.5 font-semibold text-emerald-800">{animal.soundLabel}</div>
            </div>

            <p className="text-sm leading-relaxed text-slate-800">{animal.fact}</p>

            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-bold text-amber-900">
              Pesan konservasi: Jangan memberi makan sembarangan dan jangan mengganggu hewan!
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
 * 5. GEDUNG OLAHRAGA (GOR)
 * ============================================================ */
const SPORTS_GUIDES = [
  {
    name: 'Basket',
    emoji: '🏀',
    desc: 'Permainan beregu 5 lawan 5 yang melatih kelincahan, kerja sama, dan fokus memasukkan bola ke ring.',
  },
  {
    name: 'Bulutangkis',
    emoji: '🏸',
    desc: 'Olahraga raket cepat yang melatih refleks, koordinasi mata-tangan, dan daya tahan tubuh.',
  },
  {
    name: 'Futsal',
    emoji: '⚽',
    desc: 'Sepak bola dalam ruangan 5 lawan 5 yang mengutamakan sportivitas, operan cepat, dan strategi tim.',
  },
  {
    name: 'Senam & Peregangan',
    emoji: '🤸',
    desc: 'Selalu lakukan pemanasan 5 menit sebelum berolahraga agar otot siap dan terhindar dari cedera.',
  },
];

interface SportsHallModalProps {
  soundEnabled: boolean;
  onClose: () => void;
}

export function SportsHallModal({ soundEnabled, onClose }: SportsHallModalProps) {
  const [gameActive, setGameActive] = useState(false);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(12);
  const [ballPos, setBallPos] = useState({ x: 50, y: 50 });

  useEffect(() => {
    if (!gameActive) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setGameActive(false);
          if (soundEnabled) playSuccessSound(soundEnabled);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [gameActive, soundEnabled]);

  const moveBall = () => {
    setBallPos({
      x: 15 + Math.round(Math.random() * 70),
      y: 20 + Math.round(Math.random() * 60),
    });
  };

  const startGame = () => {
    setScore(0);
    setTimeLeft(12);
    setGameActive(true);
    moveBall();
  };

  const hitBall = () => {
    if (!gameActive) return;
    setScore((s) => s + 1);
    moveBall();
    if (soundEnabled) playSuccessSound(soundEnabled);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-orange-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-orange-600 to-blue-700 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <Dumbbell className="h-5 w-5 text-yellow-200" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-yellow-200">
                Bugar, Sportif &amp; Sehat
              </div>
              <h2 className="text-lg font-extrabold">Gedung Olahraga (GOR)</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          {/* Mini Game */}
          <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  Latihan Refleks Bola Basket
                </div>
                <div className="text-xs text-slate-600">
                  Tangkap bola sebanyak mungkin dalam 12 detik!
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-extrabold tabular-nums">
                <span className="rounded-lg bg-white px-2.5 py-1 text-orange-700 border border-orange-200">
                  Skor: {score}
                </span>
                <span className="rounded-lg bg-white px-2.5 py-1 text-blue-700 border border-blue-200">
                  Waktu: {timeLeft}d
                </span>
              </div>
            </div>

            <div className="relative h-44 w-full overflow-hidden rounded-xl border border-blue-300 bg-gradient-to-b from-sky-800 to-blue-900">
              {gameActive ? (
                <button
                  type="button"
                  onClick={hitBall}
                  style={{ left: `${ballPos.x}%`, top: `${ballPos.y}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 text-4xl transition-transform hover:scale-110 active:scale-90 cursor-pointer"
                  aria-label="Klik bola basket"
                >
                  🏀
                </button>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-white">
                  {timeLeft === 0 && (
                    <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-yellow-300">
                      <Trophy className="h-4 w-4" />
                      Hebat! Skor akhir kamu: {score} tangkapan
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={startGame}
                    className="rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-extrabold text-white shadow-lg hover:bg-orange-400 cursor-pointer"
                  >
                    {timeLeft === 0 ? 'Main Lagi' : 'Mulai Latihan Refleks'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Sports Guides */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            {SPORTS_GUIDES.map((sport) => (
              <div
                key={sport.name}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3"
              >
                <span className="text-2xl shrink-0">{sport.emoji}</span>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">{sport.name}</div>
                  <div className="mt-0.5 text-xs leading-relaxed text-slate-600">{sport.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
