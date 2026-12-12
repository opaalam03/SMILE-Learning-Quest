import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  RefreshCw,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { shuffleOptionsRandom } from '../lib/shuffle';
import type { UserProfile } from '../types/game';

interface EnglishVillageModalProps {
  islandName: string;
  userGrade?: number;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

type GradeLevel = 7 | 8 | 9;

type ObjectKey =
  | 'book'
  | 'chair'
  | 'lamp'
  | 'bag'
  | 'clock'
  | 'pencil'
  | 'umbrella'
  | 'bicycle'
  | 'bottle'
  | 'camera'
  | 'guitar'
  | 'ruler'
  | 'compass'
  | 'trash_bin'
  | 'globe'
  | 'telescope'
  | 'dictionary'
  | 'solar_panel';

interface EnglishObjectCard {
  key: ObjectKey;
  word: string;
  phonetic: string;
  indonesian: string;
  exampleEn: string;
  exampleId: string;
}

interface EnglishQuestion {
  objectKey: ObjectKey;
  topic: string;
  promptEn: string;
  hintId: string;
  options: string[];
  correctIndex: number;
  explanationId: string;
}

const GRADE_OBJECTS: Record<GradeLevel, EnglishObjectCard[]> = {
  7: [
    {
      key: 'book',
      word: 'Book',
      phonetic: '/bʊk/',
      indonesian: 'Buku',
      exampleEn: 'I read an English book every morning.',
      exampleId: 'Saya membaca sebuah buku bahasa Inggris setiap pagi.',
    },
    {
      key: 'chair',
      word: 'Chair',
      phonetic: '/tʃeər/',
      indonesian: 'Kursi',
      exampleEn: 'Please sit on the wooden chair.',
      exampleId: 'Silakan duduk di atas kursi kayu.',
    },
    {
      key: 'lamp',
      word: 'Lamp',
      phonetic: '/læmp/',
      indonesian: 'Lampu',
      exampleEn: 'Turn on the lamp when you study at night.',
      exampleId: 'Nyalakan lampu saat kamu belajar di malam hari.',
    },
    {
      key: 'bag',
      word: 'Backpack',
      phonetic: '/ˈbækpæk/',
      indonesian: 'Tas Ransel',
      exampleEn: 'Put your notebook inside the backpack.',
      exampleId: 'Masukkan buku catatanmu ke dalam tas ransel.',
    },
    {
      key: 'clock',
      word: 'Clock',
      phonetic: '/klɒk/',
      indonesian: 'Jam Dinding',
      exampleEn: 'Look at the clock! It is seven o’clock.',
      exampleId: 'Lihat jam dinding! Sekarang pukul tujuh tepat.',
    },
    {
      key: 'pencil',
      word: 'Pencil',
      phonetic: '/ˈpensəl/',
      indonesian: 'Pensil',
      exampleEn: 'I write my name with a pencil.',
      exampleId: 'Saya menulis namaku dengan sebatang pensil.',
    },
  ],
  8: [
    {
      key: 'umbrella',
      word: 'Umbrella',
      phonetic: '/ʌmˈbrelə/',
      indonesian: 'Payung',
      exampleEn: 'Yesterday I brought an umbrella because it rained.',
      exampleId: 'Kemarin saya membawa payung karena turun hujan.',
    },
    {
      key: 'bicycle',
      word: 'Bicycle',
      phonetic: '/ˈbaɪsɪkəl/',
      indonesian: 'Sepeda',
      exampleEn: 'A bicycle is slower than a motorcycle.',
      exampleId: 'Sepeda lebih pelan daripada sepeda motor.',
    },
    {
      key: 'bottle',
      word: 'Water Bottle',
      phonetic: '/ˈwɔːtər ˈbɒtəl/',
      indonesian: 'Botol Minum',
      exampleEn: 'My water bottle is lighter than my school bag.',
      exampleId: 'Botol minumku lebih ringan daripada tas sekolahku.',
    },
    {
      key: 'camera',
      word: 'Camera',
      phonetic: '/ˈkæmərə/',
      indonesian: 'Kamera',
      exampleEn: 'She took a picture of the island with her camera.',
      exampleId: 'Dia mengambil foto pulau dengan kameranya.',
    },
    {
      key: 'guitar',
      word: 'Guitar',
      phonetic: '/ɡɪˈtɑːr/',
      indonesian: 'Gitar',
      exampleEn: 'He played the guitar at the school festival.',
      exampleId: 'Dia bermain gitar di festival sekolah.',
    },
    {
      key: 'ruler',
      word: 'Ruler',
      phonetic: '/ˈruːlər/',
      indonesian: 'Penggaris',
      exampleEn: 'This ruler is longer than the pencil.',
      exampleId: 'Penggaris ini lebih panjang daripada pensil.',
    },
  ],
  9: [
    {
      key: 'compass',
      word: 'Compass',
      phonetic: '/ˈkʌmpəs/',
      indonesian: 'Kompas',
      exampleEn: 'A compass is used to find North and South.',
      exampleId: 'Kompas digunakan untuk menentukan arah Utara dan Selatan.',
    },
    {
      key: 'trash_bin',
      word: 'Trash Bin',
      phonetic: '/træʃ bɪn/',
      indonesian: 'Tong Sampah',
      exampleEn: 'Plastic bottles are placed into the yellow trash bin.',
      exampleId: 'Botol plastik dimasukkan ke tong sampah kuning.',
    },
    {
      key: 'globe',
      word: 'Globe',
      phonetic: '/ɡləʊb/',
      indonesian: 'Bola Dunia',
      exampleEn: 'Oceans and continents are shown on a globe.',
      exampleId: 'Samudra dan benua ditunjukkan pada bola dunia.',
    },
    {
      key: 'telescope',
      word: 'Telescope',
      phonetic: '/ˈtelɪskəʊp/',
      indonesian: 'Teleskop',
      exampleEn: 'Distant stars are observed through a telescope.',
      exampleId: 'Bintang-bintang jauh diamati melalui teleskop.',
    },
    {
      key: 'dictionary',
      word: 'Dictionary',
      phonetic: '/ˈdɪkʃəneri/',
      indonesian: 'Kamus',
      exampleEn: 'New English words are found in a dictionary.',
      exampleId: 'Kata bahasa Inggris baru ditemukan di dalam kamus.',
    },
    {
      key: 'solar_panel',
      word: 'Solar Panel',
      phonetic: '/ˈsəʊlər ˈpænəl/',
      indonesian: 'Panel Surya',
      exampleEn: 'Clean electricity is produced by a solar panel.',
      exampleId: 'Listrik bersih dihasilkan oleh panel surya.',
    },
  ],
};

const GRADE_QUESTIONS: Record<GradeLevel, EnglishQuestion[]> = {
  7: [
    {
      objectKey: 'clock',
      topic: 'Nama Benda (Everyday Objects)',
      promptEn: 'Look at the object above! What is this in English?',
      hintId: 'Benda penunjuk waktu di dinding.',
      options: ['Clock', 'Chair', 'Pencil'],
      correctIndex: 0,
      explanationId: '"Clock" berarti jam dinding, sedangkan chair adalah kursi dan pencil adalah pensil.',
    },
    {
      objectKey: 'book',
      topic: 'Articles Dasar (a / an)',
      promptEn: 'I read ___ English book on the table every morning.',
      hintId: 'Gunakan "an" sebelum bunyi vokal seperti "English".',
      options: ['a', 'an', 'are'],
      correctIndex: 1,
      explanationId: 'Karena kata "English" diawali bunyi huruf vokal (E), kata sandang yang tepat adalah "an".',
    },
    {
      objectKey: 'chair',
      topic: 'To Be Dasar (is / are)',
      promptEn: 'There ___ one wooden chair next to the desk.',
      hintId: 'Jumlah kursinya hanya satu (singular).',
      options: ['am', 'are', 'is'],
      correctIndex: 2,
      explanationId: 'Untuk satu benda (one wooden chair), kita memakai "There is".',
    },
    {
      objectKey: 'lamp',
      topic: 'Kosakata Benda Rumah',
      promptEn: 'When the room is dark at night, we turn on the ___.',
      hintId: 'Lihat gambar benda bercahaya di atas.',
      options: ['lamp', 'backpack', 'book'],
      correctIndex: 0,
      explanationId: '"Lamp" artinya lampu untuk menerangi ruangan.',
    },
    {
      objectKey: 'bag',
      topic: 'Preposisi Sederhana (in / on)',
      promptEn: 'My pencil and notebook are inside the ___.',
      hintId: 'Benda tempat membawa buku ke sekolah.',
      options: ['clock', 'chair', 'backpack'],
      correctIndex: 2,
      explanationId: '"Backpack" berarti tas ransel sekolah.',
    },
  ],
  8: [
    {
      objectKey: 'umbrella',
      topic: 'Fungsi Benda Sehari-hari',
      promptEn: 'Look at the object! We bring an ___ when it rains.',
      hintId: 'Pelindung tubuh dari air hujan.',
      options: ['umbrella', 'guitar', 'ruler'],
      correctIndex: 0,
      explanationId: '"Umbrella" artinya payung.',
    },
    {
      objectKey: 'bicycle',
      topic: 'Perbandingan Dasar (Comparative)',
      promptEn: 'A bicycle is ___ than a car, and it keeps us healthy.',
      hintId: 'Sepeda melaju lebih pelan dibanding mobil.',
      options: ['slowest', 'slower', 'more slow'],
      correctIndex: 1,
      explanationId: 'Untuk membandingkan dua benda (bicycle vs car), tambahkan -er pada kata pendek: "slower than".',
    },
    {
      objectKey: 'camera',
      topic: 'Past Tense Sederhana (Lampau)',
      promptEn: 'Yesterday, Maya ___ a photo of the island with her camera.',
      hintId: 'Bentuk lampau (Verb 2) dari kata "take".',
      options: ['take', 'takes', 'took'],
      correctIndex: 2,
      explanationId: 'Karena ada keterangan waktu lampau "Yesterday", kita memakai Verb 2 dari take yaitu "took".',
    },
    {
      objectKey: 'guitar',
      topic: 'Kalimat Lampau (Did + Verb 1)',
      promptEn: 'Did you ___ the guitar at the festival last night?',
      hintId: 'Setelah kata "Did", kata kerja kembali ke bentuk dasar (Verb 1).',
      options: ['play', 'played', 'playing'],
      correctIndex: 0,
      explanationId: 'Dalam kalimat tanya lampau dengan "Did", gunakan Verb 1 tanpa akhiran: "play".',
    },
    {
      objectKey: 'ruler',
      topic: 'Perbandingan Panjang Benda',
      promptEn: 'Look at the ruler! A 30 cm ruler is ___ than a small eraser.',
      hintId: 'Penggaris lebih panjang daripada penghapus kecil.',
      options: ['shorter', 'longer', 'heaviest'],
      correctIndex: 1,
      explanationId: '"Longer than" berarti lebih panjang daripada.',
    },
  ],
  9: [
    {
      objectKey: 'compass',
      topic: 'Fungsi Benda & Passive Dasar',
      promptEn: 'Look at the explorer object! A ___ is used to show North and South.',
      hintId: 'Alat penunjuk arah mata angin.',
      options: ['compass', 'dictionary', 'trash bin'],
      correctIndex: 0,
      explanationId: '"Compass" adalah kompas yang digunakan untuk menunjukkan arah mata angin.',
    },
    {
      objectKey: 'dictionary',
      topic: 'Passive Voice Dasar (is/are + Verb 3)',
      promptEn: 'New English words are ___ clearly in this dictionary.',
      hintId: 'Bentuk pasif: kata kerja bentuk ketiga (Verb 3) dari "explain".',
      options: ['explain', 'explaining', 'explained'],
      correctIndex: 2,
      explanationId: 'Kalimat pasif sederhana memakai pola "are + Verb 3", yaitu "are explained" (dijelaskan).',
    },
    {
      objectKey: 'trash_bin',
      topic: 'Passive Present Sederhana',
      promptEn: 'Organic leaves ___ placed into the green trash bin every morning.',
      hintId: 'Subjek jamak "Organic leaves" berpasangan dengan to-be jamak.',
      options: ['is', 'are', 'was'],
      correctIndex: 1,
      explanationId: 'Karena "Organic leaves" berbentuk jamak, pasangan to-be yang benar adalah "are".',
    },
    {
      objectKey: 'telescope',
      topic: 'Benda Sains & Observasi',
      promptEn: 'Look at the object! Stars and planets can be observed using a ___.',
      hintId: 'Alat optik untuk mengamati benda langit.',
      options: ['telescope', 'globe', 'solar panel'],
      correctIndex: 0,
      explanationId: '"Telescope" adalah teleskop untuk mengamati bintang dan planet.',
    },
    {
      objectKey: 'solar_panel',
      topic: 'Teks Deskripsi & Teknologi Hijau',
      promptEn: 'Clean electricity on the island ___ generated by a solar panel.',
      hintId: '"Clean electricity" adalah kata benda tunggal (uncountable).',
      options: ['is', 'are', 'were'],
      correctIndex: 0,
      explanationId: 'Kata "Clean electricity" dianggap tunggal sehingga memakai "is generated" (dihasilkan).',
    },
  ],
};

function speakEnglish(text: string) {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = 0.92;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis restrictions
  }
}

function ObjectIllustration({ objectKey, size = 'lg' }: { objectKey: ObjectKey; size?: 'sm' | 'lg' }) {
  const cls = size === 'sm' ? 'h-16 w-16' : 'h-28 w-36';
  return (
    <svg viewBox="0 0 120 96" className={cls} aria-hidden="true">
      {objectKey === 'book' && (
        <g>
          <rect x="20" y="20" width="76" height="56" rx="6" fill="#DC2626" />
          <rect x="28" y="24" width="64" height="48" rx="4" fill="#FFFFFF" />
          <rect x="20" y="20" width="12" height="56" rx="3" fill="#991B1B" />
          <line x1="40" y1="38" x2="80" y2="38" stroke="#94A3B8" strokeWidth="4" strokeLinecap="round" />
          <line x1="40" y1="50" x2="72" y2="50" stroke="#94A3B8" strokeWidth="4" strokeLinecap="round" />
          <line x1="40" y1="62" x2="66" y2="62" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      {objectKey === 'chair' && (
        <g>
          <rect x="34" y="14" width="52" height="34" rx="5" fill="#B45309" />
          <rect x="32" y="48" width="56" height="10" rx="3" fill="#92400E" />
          <rect x="36" y="58" width="8" height="26" rx="2" fill="#78350F" />
          <rect x="76" y="58" width="8" height="26" rx="2" fill="#78350F" />
        </g>
      )}
      {objectKey === 'lamp' && (
        <g>
          <polygon points="34,46 86,46 74,16 46,16" fill="#FACC15" stroke="#CA8A04" strokeWidth="3" />
          <rect x="56" y="46" width="8" height="26" fill="#475569" />
          <rect x="40" y="72" width="40" height="10" rx="4" fill="#334155" />
          <circle cx="60" cy="50" r="6" fill="#FEF08A" />
        </g>
      )}
      {objectKey === 'bag' && (
        <g>
          <path d="M46 22 C46 12 74 12 74 22" fill="none" stroke="#065F46" strokeWidth="6" strokeLinecap="round" />
          <rect x="32" y="22" width="56" height="60" rx="14" fill="#10B981" />
          <rect x="40" y="46" width="40" height="26" rx="7" fill="#059669" />
          <line x1="48" y1="54" x2="72" y2="54" stroke="#FEF08A" strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      {objectKey === 'clock' && (
        <g>
          <circle cx="60" cy="48" r="34" fill="#1E3A8A" />
          <circle cx="60" cy="48" r="27" fill="#FFFFFF" />
          <line x1="60" y1="48" x2="60" y2="28" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
          <line x1="60" y1="48" x2="76" y2="48" stroke="#DC2626" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="60" cy="48" r="4" fill="#0F172A" />
        </g>
      )}
      {objectKey === 'pencil' && (
        <g transform="rotate(-25 60 48)">
          <rect x="24" y="40" width="60" height="16" rx="2" fill="#FACC15" />
          <rect x="16" y="40" width="10" height="16" rx="2" fill="#FB7185" />
          <polygon points="84,40 102,48 84,56" fill="#FDE68A" />
          <polygon points="96,45 102,48 96,51" fill="#0F172A" />
        </g>
      )}
      {objectKey === 'umbrella' && (
        <g>
          <path d="M18 48 C18 20 102 20 102 48 Z" fill="#2563EB" />
          <path d="M38 48 C38 22 82 22 82 48 Z" fill="#60A5FA" />
          <line x1="60" y1="48" x2="60" y2="78" stroke="#475569" strokeWidth="5" strokeLinecap="round" />
          <path d="M60 78 C60 86 72 86 72 78" fill="none" stroke="#475569" strokeWidth="5" strokeLinecap="round" />
        </g>
      )}
      {objectKey === 'bicycle' && (
        <g>
          <circle cx="32" cy="64" r="16" fill="none" stroke="#0F172A" strokeWidth="5" />
          <circle cx="88" cy="64" r="16" fill="none" stroke="#0F172A" strokeWidth="5" />
          <polyline points="32,64 52,38 78,38 88,64 56,64 32,64" fill="none" stroke="#0284C7" strokeWidth="5" strokeLinejoin="round" />
          <line x1="46" y1="32" x2="58" y2="32" stroke="#1E293B" strokeWidth="5" strokeLinecap="round" />
          <line x1="74" y1="30" x2="84" y2="30" stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      {objectKey === 'bottle' && (
        <g>
          <rect x="48" y="12" width="24" height="12" rx="3" fill="#0369A1" />
          <rect x="40" y="24" width="40" height="60" rx="10" fill="#38BDF8" />
          <rect x="44" y="42" width="32" height="20" rx="3" fill="#E0F2FE" />
        </g>
      )}
      {objectKey === 'camera' && (
        <g>
          <rect x="44" y="18" width="24" height="12" rx="3" fill="#334155" />
          <rect x="22" y="28" width="76" height="48" rx="10" fill="#1E293B" />
          <circle cx="60" cy="52" r="16" fill="#94A3B8" />
          <circle cx="60" cy="52" r="10" fill="#0EA5E9" />
          <circle cx="84" cy="38" r="4" fill="#FACC15" />
        </g>
      )}
      {objectKey === 'guitar' && (
        <g transform="rotate(-15 60 48)">
          <circle cx="46" cy="58" r="18" fill="#D97706" />
          <circle cx="56" cy="46" r="13" fill="#F59E0B" />
          <circle cx="48" cy="56" r="6" fill="#451A03" />
          <rect x="64" y="22" width="32" height="8" rx="3" fill="#78350F" />
        </g>
      )}
      {objectKey === 'ruler' && (
        <g>
          <rect x="14" y="34" width="92" height="28" rx="4" fill="#FACC15" stroke="#B45309" strokeWidth="2.5" />
          {[26, 38, 50, 62, 74, 86, 98].map((lx) => (
            <line key={lx} x1={lx} y1="34" x2={lx} y2={lx % 24 === 2 ? '48' : '44'} stroke="#78350F" strokeWidth="3" />
          ))}
        </g>
      )}
      {objectKey === 'compass' && (
        <g>
          <circle cx="60" cy="48" r="32" fill="#B45309" />
          <circle cx="60" cy="48" r="25" fill="#FEFCE8" />
          <polygon points="60,26 66,48 54,48" fill="#DC2626" />
          <polygon points="60,70 66,48 54,48" fill="#1E3A8A" />
          <circle cx="60" cy="48" r="3.5" fill="#0F172A" />
        </g>
      )}
      {objectKey === 'trash_bin' && (
        <g>
          <rect x="34" y="20" width="52" height="10" rx="3" fill="#15803D" />
          <rect x="38" y="30" width="44" height="52" rx="5" fill="#22C55E" />
          <line x1="50" y1="40" x2="50" y2="72" stroke="#DCFCE7" strokeWidth="4" strokeLinecap="round" />
          <line x1="60" y1="40" x2="60" y2="72" stroke="#DCFCE7" strokeWidth="4" strokeLinecap="round" />
          <line x1="70" y1="40" x2="70" y2="72" stroke="#DCFCE7" strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      {objectKey === 'globe' && (
        <g>
          <circle cx="60" cy="42" r="26" fill="#0284C7" />
          <path d="M46 32 Q62 24 68 38 Q56 48 44 42 Z" fill="#22C55E" />
          <path d="M64 46 Q78 44 74 58 Q62 60 60 50 Z" fill="#22C55E" />
          <rect x="56" y="68" width="8" height="12" fill="#475569" />
          <rect x="42" y="78" width="36" height="8" rx="4" fill="#334155" />
        </g>
      )}
      {objectKey === 'telescope' && (
        <g>
          <polygon points="28,36 86,20 92,36 34,48" fill="#1D4ED8" />
          <circle cx="89" cy="28" r="9" fill="#93C5FD" />
          <line x1="58" y1="44" x2="40" y2="82" stroke="#475569" strokeWidth="5" strokeLinecap="round" />
          <line x1="58" y1="44" x2="78" y2="82" stroke="#475569" strokeWidth="5" strokeLinecap="round" />
        </g>
      )}
      {objectKey === 'dictionary' && (
        <g>
          <rect x="24" y="16" width="72" height="64" rx="6" fill="#1E3A8A" />
          <rect x="24" y="16" width="14" height="64" rx="3" fill="#172554" />
          <rect x="46" y="30" width="38" height="22" rx="4" fill="#FACC15" />
          <text x="65" y="45" textAnchor="middle" fill="#0F172A" fontSize="13" fontWeight="bold">
            A–Z
          </text>
        </g>
      )}
      {objectKey === 'solar_panel' && (
        <g>
          <polygon points="22,60 38,24 98,24 82,60" fill="#1E40AF" stroke="#93C5FD" strokeWidth="3" />
          <line x1="50" y1="24" x2="36" y2="60" stroke="#60A5FA" strokeWidth="2.5" />
          <line x1="72" y1="24" x2="58" y2="60" stroke="#60A5FA" strokeWidth="2.5" />
          <line x1="30" y1="42" x2="90" y2="42" stroke="#60A5FA" strokeWidth="2.5" />
          <rect x="56" y="60" width="8" height="18" fill="#475569" />
          <rect x="42" y="76" width="36" height="8" rx="3" fill="#334155" />
        </g>
      )}
    </svg>
  );
}

export function EnglishVillageModal({
  islandName,
  userGrade = 7,
  onClose,
  onUpdated,
}: EnglishVillageModalProps) {
  const initialGrade: GradeLevel = userGrade === 8 ? 8 : userGrade === 9 ? 9 : 7;
  const [grade, setGrade] = useState<GradeLevel>(initialGrade);
  const [mode, setMode] = useState<'OBJECTS' | 'QUIZ' | 'SUMMARY'>('OBJECTS');
  const [qIndex, setQIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [reward, setReward] = useState<{
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
    };
  }, []);

  const buildShuffledQuestions = useCallback((g: GradeLevel) => {
    return GRADE_QUESTIONS[g].map((q) => {
      const s = shuffleOptionsRandom(q.options, q.correctIndex);
      return { ...q, options: s.options, correctIndex: s.correctIndex };
    });
  }, []);

  const [questions, setQuestions] = useState<EnglishQuestion[]>(() =>
    GRADE_QUESTIONS[initialGrade].map((q) => {
      const s = shuffleOptionsRandom(q.options, q.correctIndex);
      return { ...q, options: s.options, correctIndex: s.correctIndex };
    }),
  );

  const objects = GRADE_OBJECTS[grade];
  const activeQuestion = questions[qIndex];

  const handleGradeChange = (nextGrade: GradeLevel) => {
    setGrade(nextGrade);
    setQuestions(buildShuffledQuestions(nextGrade));
    setQIndex(0);
    setSelectedChoice(null);
    setScore(0);
    setReward(null);
    if (mode === 'SUMMARY') setMode('OBJECTS');
  };

  const startQuiz = () => {
    setQuestions(buildShuffledQuestions(grade));
    setQIndex(0);
    setSelectedChoice(null);
    setScore(0);
    setReward(null);
    setMode('QUIZ');
  };

  const submitQuizSummary = useCallback(
    async (finalScore: number) => {
      setMode('SUMMARY');
      setSubmitting(true);
      try {
        const res = await apiFetch<{
          xpAwarded: number;
          coinsAwarded: number;
          heartBonus: number;
          user: UserProfile;
        }>('/api/minigame/complete', {
          method: 'POST',
          body: JSON.stringify({ gameType: 'english_village', score: finalScore }),
        });
        setReward({
          xpAwarded: res.xpAwarded,
          coinsAwarded: res.coinsAwarded,
          heartBonus: res.heartBonus,
        });
        onUpdated(res.user);
      } catch {
        setReward({ xpAwarded: 45, coinsAwarded: 22, heartBonus: 0 });
      } finally {
        setSubmitting(false);
      }
    },
    [onUpdated],
  );

  const handlePickOption = (optIdx: number) => {
    if (selectedChoice !== null) return;
    setSelectedChoice(optIdx);
    if (optIdx === activeQuestion.correctIndex) {
      setScore((s) => s + 1);
    }
  };

  const handleNextQuestion = () => {
    const nextIdx = qIndex + 1;
    if (nextIdx >= questions.length) {
      submitQuizSummary(score);
    } else {
      setQIndex(nextIdx);
      setSelectedChoice(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-indigo-900 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <GraduationCap className="h-6 w-6 text-yellow-300 shrink-0" />
            <div>
              <div className="text-xs font-medium text-indigo-200">
                Kampung Inggris · Miss Clara · {islandName}
              </div>
              <h2 className="text-lg font-extrabold">Belajar Bahasa Inggris &amp; Benda (Kelas 7, 8 &amp; 9)</h2>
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

        {/* Grade & Mode Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/80 p-1">
            {([7, 8, 9] as GradeLevel[]).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => handleGradeChange(g)}
                className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  grade === g
                    ? 'bg-white text-indigo-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kelas {g}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-200/80 p-1">
            <button
              type="button"
              onClick={() => setMode('OBJECTS')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'OBJECTS'
                  ? 'bg-white text-indigo-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Benda &amp; Kosakata</span>
            </button>
            <button
              type="button"
              onClick={startQuiz}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'QUIZ' || mode === 'SUMMARY'
                  ? 'bg-indigo-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Tantangan 5 Soal
            </button>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {mode === 'OBJECTS' ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {grade === 7
                      ? 'Materi Dasar Kelas 7: Benda Sekitar, Article (a/an) & To Be (is/are)'
                      : grade === 8
                        ? 'Materi Dasar Kelas 8: Benda Harian, Perbandingan (-er than) & Past Tense'
                        : 'Materi Dasar Kelas 9: Benda Sains/Lingkungan & Kalimat Pasif Sederhana'}
                  </h3>
                  <p className="text-xs text-slate-600">
                    Ketuk tombol suara untuk mendengar pelafalan Bahasa Inggris setiap benda, lalu coba Tantangan 5 Soal.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startQuiz}
                  className="min-h-[40px] rounded-xl bg-indigo-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-indigo-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Mulai Kuis Kelas {grade}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {objects.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-start gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5"
                  >
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-50 border border-slate-100">
                      <ObjectIllustration objectKey={item.key} size="sm" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-extrabold text-slate-900">{item.word}</span>
                          <span className="ml-1.5 text-[11px] font-mono text-slate-500">{item.phonetic}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => speakEnglish(`${item.word}. ${item.exampleEn}`)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer shrink-0"
                          title="Dengarkan pelafalan Bahasa Inggris"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          <span>Dengarkan</span>
                        </button>
                      </div>
                      <div className="text-xs font-bold text-emerald-700">Arti: {item.indonesian}</div>
                      <p className="text-xs text-slate-800 font-medium leading-snug">{item.exampleEn}</p>
                      <p className="text-[11px] text-slate-500 leading-snug">{item.exampleId}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : mode === 'QUIZ' ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>
                  Kelas {grade} · {activeQuestion.topic}
                </span>
                <span className="font-bold text-indigo-700 tabular-nums">
                  Soal {qIndex + 1}/{questions.length} · Skor {score}
                </span>
              </div>

              {/* Object Visual + English Question */}
              <div className="flex flex-col sm:flex-row items-center gap-5 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
                <div className="flex h-32 w-40 shrink-0 items-center justify-center rounded-xl bg-white border border-slate-200 shadow-sm">
                  <ObjectIllustration objectKey={activeQuestion.objectKey} size="lg" />
                </div>
                <div className="flex-1 space-y-2 text-center sm:text-left">
                  <p className="text-base font-extrabold text-slate-900 leading-snug">
                    {activeQuestion.promptEn}
                  </p>
                  <p className="text-xs text-slate-600">Petunjuk: {activeQuestion.hintId}</p>
                  <button
                    type="button"
                    onClick={() => speakEnglish(activeQuestion.promptEn.replace('___', 'blank'))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Dengarkan Kalimat</span>
                  </button>
                </div>
              </div>

              {/* Answer Choices */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {activeQuestion.options.map((opt, idx) => {
                  const answered = selectedChoice !== null;
                  const isCorrectOpt = idx === activeQuestion.correctIndex;
                  const isSelected = idx === selectedChoice;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={answered}
                      onClick={() => handlePickOption(idx)}
                      className={`min-h-[48px] rounded-xl border px-4 py-3 text-sm font-extrabold transition-colors cursor-pointer ${
                        answered
                          ? isCorrectOpt
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                            : isSelected
                              ? 'border-rose-500 bg-rose-50 text-rose-900'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                          : 'border-slate-300 bg-white text-slate-900 hover:border-indigo-500 hover:bg-indigo-50'
                      }`}
                    >
                      {String.fromCharCode(65 + idx)}. {opt}
                    </button>
                  );
                })}
              </div>

              {/* Feedback & Next Button */}
              {selectedChoice !== null && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-start gap-2.5 text-xs">
                    {selectedChoice === activeQuestion.correctIndex ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-extrabold text-slate-900">
                        {selectedChoice === activeQuestion.correctIndex
                          ? 'Tepat sekali! Good job!'
                          : `Belum tepat — Jawaban benar: "${activeQuestion.options[activeQuestion.correctIndex]}"`}
                      </div>
                      <p className="mt-0.5 text-slate-600">{activeQuestion.explanationId}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleNextQuestion}
                    className="min-h-[42px] rounded-xl bg-indigo-700 px-5 py-2 text-xs font-extrabold text-white hover:bg-indigo-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {qIndex + 1 >= questions.length ? 'Lihat Hasil & Hadiah' : 'Soal Berikutnya'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <Award className="h-9 w-9 text-amber-500 shrink-0" />
                <div>
                  <div className="text-base font-extrabold text-emerald-950">
                    Latihan Kampung Inggris Kelas {grade} Selesai!
                  </div>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    Skor jawaban benar: <strong className="tabular-nums">{score}/5</strong> soal dasar Bahasa Inggris &amp; Benda.
                  </p>
                </div>
              </div>

              {submitting ? (
                <div className="text-center text-xs font-semibold text-slate-500 py-2">
                  Menyimpan hadiah belajar Bahasa Inggris...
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
                  onClick={() => setMode('OBJECTS')}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Lihat Benda Lagi
                </button>
                <button
                  type="button"
                  onClick={startQuiz}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Main Lagi</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-indigo-700 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-800 cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
