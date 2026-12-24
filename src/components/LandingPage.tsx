import { ArrowRight, BookOpen, Compass, HeartHandshake, ShieldCheck, Users, Volume2, VolumeX } from 'lucide-react';
import { useBackgroundMusic } from './BackgroundMusicProvider';
import { PWAInstallButton } from './PWAInstallUI';

interface LandingPageProps {
  onStartLogin: () => void;
}

export const SMILE_LOGO_SRC = '/assets/SMILE_logo_transparent.png';
const HERO_SRC = '/src/assets/images/hero_smile_central_1796395485441.jpg';

const ISLAND_LEVELS = [
  {
    level: 'Pulau Bahasa (Lv.1+)',
    grade: 'Materi Kelas VII–IX',
    name: 'KAMPUNG INGGRIS ISLAND',
    desc: 'Pulau imersif berbahasa Inggris dengan objek nyata 3D & misi dasar bahasa Inggris berpengantar Indonesia.',
    img: '/src/assets/images/card_literacy_island_1796395485633.jpg',
  },
  {
    level: 'Level 1',
    grade: 'Materi Kelas VII',
    name: 'SMILE CENTRAL',
    desc: 'Pulau pusat, Pos 7 Kebiasaan Anak Indonesia Hebat, misi mencari Tuan Guru, dan dasar anti-bullying.',
    img: HERO_SRC,
  },
  {
    level: 'Level 2',
    grade: 'Materi Kelas VII',
    name: 'LITERACY & NUMERACY ISLAND',
    desc: 'Analisis bacaan pesisir, deteksi pesan berantai hoaks, serta hitung persentase kantin sehat.',
    img: '/src/assets/images/card_literacy_island_1796395485633.jpg',
  },
  {
    level: 'Level 3',
    grade: 'Materi Kelas VIII',
    name: 'HOTS ISLAND',
    desc: 'Menara Logika untuk uji klaim iklan nutrisi, interpretasi grafik tren, dan penalaran kritis.',
    img: '/src/assets/images/card_hots_island_1796432737766.jpg',
  },
  {
    level: 'Level 4',
    grade: 'Materi Kelas VIII',
    name: 'LIFE SKILL & INTEGRITY ISLAND',
    desc: 'Benteng remaja melawan cyberbullying, bahaya narkoba (NAPZA), serta literasi lingkungan.',
    img: '/src/assets/images/card_lifeskill_island_1796432737111.jpg',
  },
  {
    level: 'Level 5',
    grade: 'Materi Kelas VIII',
    name: 'HARMONY ISLAND',
    desc: 'Plaza Taman Harmoni, pendalaman nilai akhlak mulia, toleransi, dan 7 Kebiasaan Anak Hebat.',
    img: '/src/assets/images/card_harmony_island_1796432737756.jpg',
  },
  {
    level: 'Level 6',
    grade: 'Materi Kelas IX',
    name: 'MASTER ISLAND',
    desc: 'Arena kolaborasi kasus gabungan literasi, numerasi, dan kebijakan berkelanjutan tingkat lanjut.',
    img: '/src/assets/images/card_master_island_1796432737732.jpg',
  },
  {
    level: 'Level 7–8',
    grade: 'Materi Kelas IX',
    name: 'INNOVATION & CHAMPION SUMMIT',
    desc: 'Grafik energi surya, anti-disinformasi grafis, dan kepemimpinan sekolah bebas narkoba & bullying.',
    img: '/src/assets/images/card_summit_island_1796432737358.jpg',
  },
  {
    level: 'Level 9–10 (Bonus)',
    grade: 'Arena Bonus Juara',
    name: 'SKY CIRCUIT & STARLIGHT FESTIVAL',
    desc: 'Dua pulau permainan bonus: tantangan lintasan balap 5 peserta (mobil, motor, skuter) & festival bintang.',
    img: HERO_SRC,
  },
];

export function LandingPage({ onStartLogin }: LandingPageProps) {
  const { muted, toggleMute } = useBackgroundMusic();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:gap-5 sm:px-6 lg:gap-6">
          <a
            href="#top"
            className="flex min-w-0 items-center gap-2 text-base font-extrabold tracking-tight text-blue-700 sm:gap-2.5 sm:text-lg font-display"
          >
            <img
              src={SMILE_LOGO_SRC}
              alt="Logo SMILE Smart Media Interaktif Layar Edukasi"
              referrerPolicy="no-referrer"
              className="h-8 w-auto shrink-0 object-contain sm:h-10"
            />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[11px] font-bold tracking-normal text-slate-600 sm:text-xs">
                Smart Media Interaktif Layar Edukasi
              </span>
              <span className="truncate text-sm font-extrabold tracking-tight text-blue-700 sm:text-base">
                LEARNING QUEST
              </span>
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-5 xl:gap-7 text-sm font-medium text-slate-600">
            <a href="#kepulauan" className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0">
              Peta 10 Level
            </a>
            <a href="#karakter" className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0">
              7 Kebiasaan &amp; Karakter
            </a>
            <a href="#multiplayer" className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0">
              Multiplayer
            </a>
            <a href="#keamanan" className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0">
              Anti-Bullying & Hoaks
            </a>
          </nav>

          <div className="flex shrink-0 flex-col items-stretch gap-1">
            <button
              type="button"
              onClick={onStartLogin}
              className="inline-flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg bg-blue-700 px-2.5 sm:px-3 py-1.5 font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="text-[10px] sm:text-[11px] leading-tight">Masuk Bermain</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-pressed={!muted}
              aria-label={muted ? 'Aktifkan suara musik latar' : 'Bisukan suara musik latar'}
              title={muted ? 'Klik untuk menyalakan musik latar' : 'Klik untuk membisukan musik latar'}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[10px] sm:text-[11px] font-semibold leading-tight transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                muted
                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              {muted ? (
                <>
                  <VolumeX className="h-3 w-3 shrink-0" />
                  <span>Musik Mute</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3 w-3 shrink-0" />
                  <span>Ada Suara</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="mx-auto max-w-7xl px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-center space-y-6 lg:col-span-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                <span>Smart Media Interaktif Layar Edukasi</span>
                <span aria-hidden="true">·</span>
                <span>Level 1 hingga Level 10 (+Bonus)</span>
              </div>

              <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl text-balance leading-[1.12]">
                Explore, Learn, Think, and Play Together.
              </h1>

              <p className="text-base leading-relaxed text-slate-600 max-w-xl">
                Petualangan dunia virtual 3D berjenjang Level 1–10 untuk siswa SMP. Menggabungkan
                literasi, numerasi, HOTS, balap kendaraan 5 peserta, misi Tuan Guru, pencegahan
                bullying &amp; narkoba, serta 7 Kebiasaan Anak Indonesia Hebat.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={onStartLogin}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-base font-bold text-white shadow-sm transition-colors hover:bg-blue-800 whitespace-nowrap cursor-pointer"
                >
                  <span>Mulai atau Lanjutkan Level</span>
                  <ArrowRight className="h-5 w-5" />
                </button>
                <a
                  href="#kepulauan"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
                >
                  Jelajahi Peta Level 1–10
                </a>
                <PWAInstallButton />
              </div>

              <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-6">
                <div>
                  <div className="text-2xl font-extrabold text-blue-700 tabular-nums">10 Level</div>
                  <div className="text-xs text-slate-500">8 Utama + 2 Bonus</div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-emerald-600 tabular-nums">7 Kebiasaan</div>
                  <div className="text-xs text-slate-500">Anak Indonesia Hebat</div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-amber-600 tabular-nums">12 Pulau 3D</div>
                  <div className="text-xs text-slate-500">Kampung Inggris &amp; Balap 3D</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="relative h-full min-h-[360px] overflow-hidden rounded-2xl border border-slate-200 bg-sky-100 shadow-sm">
                <img
                  src={HERO_SRC}
                  alt="Dunia Virtual 3D Kepulauan SMILE LEARNING QUEST"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent p-6 text-white">
                  <div className="text-xs font-semibold text-yellow-300">
                    Progres Tersimpan Otomatis ke Akun
                  </div>
                  <div className="mt-1 text-lg font-bold">
                    Selesaikan level, keluar kapan saja, dan lanjutkan petualangan dengan akun yang sama.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Peta 8 Level Kepulauan */}
        <section id="kepulauan" className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-semibold text-blue-700">Kurikulum Berjenjang 10 Level</div>
              <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">
                Peta Kepulauan Level 1 sampai Level 10
              </h2>
              <p className="text-sm text-slate-600">
                Level 1–2 dirancang untuk materi Kelas VII, Level 3–5 untuk Kelas VIII, Level
                6–8 untuk Kelas IX, serta Level 9–10 sebagai dua pulau permainan bonus.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {ISLAND_LEVELS.map((isl) => (
                <article
                  key={isl.name}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 flex flex-col"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-sky-100">
                    <img
                      src={isl.img}
                      alt={isl.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex-1 space-y-2 p-5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                      <span>{isl.level}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700">{isl.grade}</span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900">{isl.name}</h3>
                    <p className="text-xs leading-relaxed text-slate-600">{isl.desc}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Pillars */}
        <section id="karakter" className="mx-auto max-w-7xl px-6 py-16">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Compass className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900">7 Kebiasaan Anak Hebat</h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Misi persiapan perlengkapan bangun pagi, beribadah, berolahraga, makan bergizi,
                gemar belajar, bermasyarakat, dan tidur cepat di setiap level.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <HeartHandshake className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Misi Tuan Guru &amp; Alam Hijau</h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Temukan Tuan Guru di balik rimbunan pohon pinus dan bambu untuk menjalankan misi
                kebersihan pulau serta tugas kelompok kolaboratif.
              </p>
            </div>

            <div id="keamanan" className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Anti-Bullying, Hoaks & Narkoba</h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Studi kasus kontekstual melatih ketahanan remaja SMP menolak perundungan,
                disinformasi media, dan bahaya NAPZA.
              </p>
            </div>

            <div id="multiplayer" className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <Users className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Multiplayer Otomatis (20 Pemain)</h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Bermain real-time otomatis hingga 20 pemain per level tanpa perlu membuat atau
                memasukkan kode tim, baik dengan akun Google maupun tanpa akun Google.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-xs text-slate-500 sm:flex-row">
          <div className="flex items-center gap-2 font-semibold text-slate-700">
            <BookOpen className="h-4 w-4 text-blue-700" />
            <span>SMILE LEARNING QUEST — Smart Media Interaktif Layar Edukasi</span>
          </div>
          <div>Explore • Learn • Think • Play Together</div>
        </div>
      </footer>
    </div>
  );
}
