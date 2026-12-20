import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Crown,
  GraduationCap,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  Sparkles,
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
  premiumUnlocked?: boolean;
  isAdmin?: boolean;
  onOpenTopUp?: () => void;
  onWrongAnswer?: (reason?: string) => void;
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

type VocabCategory = 'months' | 'days' | 'colors' | 'food' | 'animals';

interface PictureVocabItem {
  id: string;
  emoji: string;
  swatch?: string;
  word: string;
  phonetic: string;
  indonesian: string;
  hint: string;
  exampleEn: string;
  exampleId: string;
}

const VOCAB_CATEGORY_META: Record<VocabCategory, { label: string; desc: string }> = {
  months: { label: 'Bulan (12)', desc: '12 nama bulan dalam Bahasa Inggris lengkap dengan pengucapan.' },
  days: { label: 'Hari (7)', desc: '7 nama hari dalam seminggu untuk menceritakan jadwalmu.' },
  colors: { label: 'Warna (8)', desc: 'Kosakata warna dasar disertai contoh warna visual.' },
  food: { label: 'Buah & Makanan', desc: 'Nama buah dan makanan sehat sehari-hari.' },
  animals: { label: 'Hewan', desc: 'Nama hewan populer beserta contoh kalimat singkat.' },
};

const PICTURE_VOCAB: Record<VocabCategory, PictureVocabItem[]> = {
  months: [
    { id: 'jan', emoji: '🎆', word: 'January', phonetic: '/ˈdʒænjuəri/', indonesian: 'Januari', hint: 'Bulan ke-1 · Awal tahun', exampleEn: 'School starts again in January.', exampleId: 'Sekolah dimulai kembali pada bulan Januari.' },
    { id: 'feb', emoji: '🌧️', word: 'February', phonetic: '/ˈfebruəri/', indonesian: 'Februari', hint: 'Bulan ke-2 · 28/29 hari', exampleEn: 'February is the shortest month.', exampleId: 'Februari adalah bulan terpendek.' },
    { id: 'mar', emoji: '🌱', word: 'March', phonetic: '/mɑːrtʃ/', indonesian: 'Maret', hint: 'Bulan ke-3', exampleEn: 'Flowers bloom in March.', exampleId: 'Bunga-bunga bermekaran di bulan Maret.' },
    { id: 'apr', emoji: '🌦️', word: 'April', phonetic: '/ˈeɪprəl/', indonesian: 'April', hint: 'Bulan ke-4', exampleEn: 'We celebrate Kartini Day in April.', exampleId: 'Kita memperingati Hari Kartini pada bulan April.' },
    { id: 'may', emoji: '📚', word: 'May', phonetic: '/meɪ/', indonesian: 'Mei', hint: 'Bulan ke-5', exampleEn: 'National Education Day is in May.', exampleId: 'Hari Pendidikan Nasional jatuh di bulan Mei.' },
    { id: 'jun', emoji: '☀️', word: 'June', phonetic: '/dʒuːn/', indonesian: 'Juni', hint: 'Bulan ke-6', exampleEn: 'The school holiday begins in June.', exampleId: 'Libur sekolah dimulai pada bulan Juni.' },
    { id: 'jul', emoji: '🎒', word: 'July', phonetic: '/dʒuˈlaɪ/', indonesian: 'Juli', hint: 'Bulan ke-7', exampleEn: 'The new semester starts in July.', exampleId: 'Semester baru dimulai pada bulan Juli.' },
    { id: 'aug', emoji: '🇮🇩', word: 'August', phonetic: '/ˈɔːɡəst/', indonesian: 'Agustus', hint: 'Bulan ke-8', exampleEn: 'Indonesia Independence Day is in August.', exampleId: 'Hari Kemerdekaan Indonesia ada di bulan Agustus.' },
    { id: 'sep', emoji: '🍂', word: 'September', phonetic: '/sepˈtembər/', indonesian: 'September', hint: 'Bulan ke-9', exampleEn: 'My birthday is in September.', exampleId: 'Ulang tahunku pada bulan September.' },
    { id: 'oct', emoji: '🤝', word: 'October', phonetic: '/ɒkˈtəʊbər/', indonesian: 'Oktober', hint: 'Bulan ke-10', exampleEn: 'Youth Pledge Day is in October.', exampleId: 'Hari Sumpah Pemuda diperingati di bulan Oktober.' },
    { id: 'nov', emoji: '🏅', word: 'November', phonetic: '/nəʊˈvembər/', indonesian: 'November', hint: 'Bulan ke-11', exampleEn: 'Heroes Day is celebrated in November.', exampleId: 'Hari Pahlawan dirayakan pada bulan November.' },
    { id: 'dec', emoji: '🎉', word: 'December', phonetic: '/dɪˈsembər/', indonesian: 'Desember', hint: 'Bulan ke-12 · Akhir tahun', exampleEn: 'December is the last month of the year.', exampleId: 'Desember adalah bulan terakhir dalam setahun.' },
  ],
  days: [
    { id: 'mon', emoji: '🌅', word: 'Monday', phonetic: '/ˈmʌndeɪ/', indonesian: 'Senin', hint: 'Hari ke-1', exampleEn: 'We have a flag ceremony on Monday.', exampleId: 'Kami melaksanakan upacara bendera pada hari Senin.' },
    { id: 'tue', emoji: '📖', word: 'Tuesday', phonetic: '/ˈtjuːzdeɪ/', indonesian: 'Selasa', hint: 'Hari ke-2', exampleEn: 'English class is on Tuesday.', exampleId: 'Pelajaran Bahasa Inggris ada pada hari Selasa.' },
    { id: 'wed', emoji: '🔬', word: 'Wednesday', phonetic: '/ˈwenzdeɪ/', indonesian: 'Rabu', hint: 'Hari ke-3', exampleEn: 'We visit the science lab on Wednesday.', exampleId: 'Kami mengunjungi lab sains pada hari Rabu.' },
    { id: 'thu', emoji: '🎨', word: 'Thursday', phonetic: '/ˈθɜːrzdeɪ/', indonesian: 'Kamis', hint: 'Hari ke-4', exampleEn: 'Art club meets every Thursday.', exampleId: 'Ekskul seni bertemu setiap hari Kamis.' },
    { id: 'fri', emoji: '⚽', word: 'Friday', phonetic: '/ˈfraɪdeɪ/', indonesian: 'Jumat', hint: 'Hari ke-5', exampleEn: 'We exercise together on Friday morning.', exampleId: 'Kami berolahraga bersama pada Jumat pagi.' },
    { id: 'sat', emoji: '⛺', word: 'Saturday', phonetic: '/ˈsætərdeɪ/', indonesian: 'Sabtu', hint: 'Hari ke-6', exampleEn: 'Scouts practice on Saturday afternoon.', exampleId: 'Pramuka berlatih pada Sabtu sore.' },
    { id: 'sun', emoji: '👨‍👩‍👧‍👦', word: 'Sunday', phonetic: '/ˈsʌndeɪ/', indonesian: 'Minggu', hint: 'Hari ke-7 · Akhir pekan', exampleEn: 'I relax with my family on Sunday.', exampleId: 'Saya bersantai bersama keluarga di hari Minggu.' },
  ],
  colors: [
    { id: 'red', emoji: '🔴', swatch: '#EF4444', word: 'Red', phonetic: '/red/', indonesian: 'Merah', hint: 'Warna bendera atas', exampleEn: 'She wears a red ribbon.', exampleId: 'Dia memakai pita berwarna merah.' },
    { id: 'blue', emoji: '🔵', swatch: '#2563EB', word: 'Blue', phonetic: '/bluː/', indonesian: 'Biru', hint: 'Warna langit & laut', exampleEn: 'The ocean looks bright blue today.', exampleId: 'Laut terlihat biru cerah hari ini.' },
    { id: 'yellow', emoji: '🟡', swatch: '#EAB308', word: 'Yellow', phonetic: '/ˈjeləʊ/', indonesian: 'Kuning', hint: 'Warna matahari', exampleEn: 'Bananas are yellow when ripe.', exampleId: 'Pisang berwarna kuning saat matang.' },
    { id: 'green', emoji: '🟢', swatch: '#16A34A', word: 'Green', phonetic: '/ɡriːn/', indonesian: 'Hijau', hint: 'Warna dedaunan', exampleEn: 'The island trees are lush green.', exampleId: 'Pepohonan pulau berwarna hijau subur.' },
    { id: 'orange', emoji: '🟠', swatch: '#F97316', word: 'Orange', phonetic: '/ˈɒrɪndʒ/', indonesian: 'Oranye / Jingga', hint: 'Warna senja', exampleEn: 'The sunset sky turns orange.', exampleId: 'Langit senja berubah menjadi jingga.' },
    { id: 'purple', emoji: '🟣', swatch: '#9333EA', word: 'Purple', phonetic: '/ˈpɜːrpəl/', indonesian: 'Ungu', hint: 'Campuran merah & biru', exampleEn: 'He bought a purple notebook.', exampleId: 'Dia membeli buku catatan berwarna ungu.' },
    { id: 'black', emoji: '⚫', swatch: '#0F172A', word: 'Black', phonetic: '/blæk/', indonesian: 'Hitam', hint: 'Warna gelap pekat', exampleEn: 'Wear black shoes to school.', exampleId: 'Pakai sepatu hitam ke sekolah.' },
    { id: 'white', emoji: '⚪', swatch: '#FFFFFF', word: 'White', phonetic: '/waɪt/', indonesian: 'Putih', hint: 'Warna awan bersih', exampleEn: 'Clouds are soft and white.', exampleId: 'Awan tampak lembut dan putih.' },
  ],
  food: [
    { id: 'apple', emoji: '🍎', word: 'Apple', phonetic: '/ˈæpəl/', indonesian: 'Apel', hint: 'Buah segar renyah', exampleEn: 'An apple a day is healthy.', exampleId: 'Satu buah apel sehari menyehatkan.' },
    { id: 'banana', emoji: '🍌', word: 'Banana', phonetic: '/bəˈnɑːnə/', indonesian: 'Pisang', hint: 'Buah kaya energi', exampleEn: 'I eat a banana before sports.', exampleId: 'Saya makan pisang sebelum olahraga.' },
    { id: 'orange_f', emoji: '🍊', word: 'Orange', phonetic: '/ˈɒrɪndʒ/', indonesian: 'Jeruk', hint: 'Kaya vitamin C', exampleEn: 'This sweet orange is delicious.', exampleId: 'Jeruk manis ini lezat sekali.' },
    { id: 'watermelon', emoji: '🍉', word: 'Watermelon', phonetic: '/ˈwɔːtərmelən/', indonesian: 'Semangka', hint: 'Buah berair segar', exampleEn: 'Watermelon keeps us refreshed.', exampleId: 'Semangka membuat tubuh terasa segar.' },
    { id: 'rice', emoji: '🍚', word: 'Rice', phonetic: '/raɪs/', indonesian: 'Nasi', hint: 'Makanan pokok', exampleEn: 'We eat warm rice for lunch.', exampleId: 'Kami makan nasi hangat saat makan siang.' },
    { id: 'bread', emoji: '🍞', word: 'Bread', phonetic: '/bred/', indonesian: 'Roti', hint: 'Sarapan praktis', exampleEn: 'She toasted two slices of bread.', exampleId: 'Dia memanggang dua lembar roti.' },
    { id: 'milk', emoji: '🥛', word: 'Milk', phonetic: '/mɪlk/', indonesian: 'Susu', hint: 'Minuman berkalsium', exampleEn: 'Drink a glass of milk in the morning.', exampleId: 'Minumlah segelas susu di pagi hari.' },
    { id: 'egg', emoji: '🥚', word: 'Egg', phonetic: '/eɡ/', indonesian: 'Telur', hint: 'Sumber protein', exampleEn: 'A boiled egg gives great protein.', exampleId: 'Telur rebus memberi protein yang baik.' },
  ],
  animals: [
    { id: 'cat', emoji: '🐱', word: 'Cat', phonetic: '/kæt/', indonesian: 'Kucing', hint: 'Hewan peliharaan', exampleEn: 'The cute cat sleeps on the sofa.', exampleId: 'Kucing lucu itu tidur di sofa.' },
    { id: 'dog', emoji: '🐶', word: 'Dog', phonetic: '/dɒɡ/', indonesian: 'Anjing', hint: 'Hewan setia', exampleEn: 'The dog runs in the park.', exampleId: 'Anjing itu berlari di taman.' },
    { id: 'bird', emoji: '🐦', word: 'Bird', phonetic: '/bɜːrd/', indonesian: 'Burung', hint: 'Hewan bersayap', exampleEn: 'A little bird sings in the tree.', exampleId: 'Seekor burung kecil bernyanyi di pohon.' },
    { id: 'fish', emoji: '🐟', word: 'Fish', phonetic: '/fɪʃ/', indonesian: 'Ikan', hint: 'Hidup di air', exampleEn: 'Colorful fish swim near the pier.', exampleId: 'Ikan warna-warni berenang dekat dermaga.' },
    { id: 'elephant', emoji: '🐘', word: 'Elephant', phonetic: '/ˈelɪfənt/', indonesian: 'Gajah', hint: 'Berbelalai panjang', exampleEn: 'The elephant is very strong.', exampleId: 'Gajah itu sangat kuat.' },
    { id: 'lion', emoji: '🦁', word: 'Lion', phonetic: '/ˈlaɪən/', indonesian: 'Singa', hint: 'Raja hutan', exampleEn: 'The lion roars loudly.', exampleId: 'Singa itu mengaum dengan keras.' },
    { id: 'butterfly', emoji: '🦋', word: 'Butterfly', phonetic: '/ˈbʌtərflaɪ/', indonesian: 'Kupu-kupu', hint: 'Serangga bersayap indah', exampleEn: 'A blue butterfly landed on the leaf.', exampleId: 'Seekor kupu-kupu biru hinggap di daun.' },
    { id: 'rabbit', emoji: '🐰', word: 'Rabbit', phonetic: '/ˈræbɪt/', indonesian: 'Kelinci', hint: 'Bertelinga panjang', exampleEn: 'The rabbit loves fresh carrots.', exampleId: 'Kelinci suka wortel segar.' },
  ],
};

interface BonusQuestion {
  topic: string;
  promptEn: string;
  hintId: string;
  options: string[];
  correctIndex: number;
  explanationId: string;
}

const BONUS_LESSON_INTRO: Record<GradeLevel, { title: string; points: string[] }> = {
  7: {
    title: 'Bonus Kelas 7: Months, Days, Time & Daily Routines',
    points: [
      'Gunakan "in" untuk nama bulan (in August, in January).',
      'Gunakan "on" untuk nama hari (on Monday, on Friday).',
      'Gunakan "at" untuk jam tepat (at 7 o’clock).',
    ],
  },
  8: {
    title: 'Bonus Kelas 8: Recount, Superlatives & Future Plans',
    points: [
      'Superlative kata pendek memakai "the + -est" (the tallest, the fastest).',
      'Rencana masa depan memakai "will + V1" atau "be going to + V1".',
      'Cerita lampau (Recount) memakai Verb 2 (went, saw, visited).',
    ],
  },
  9: {
    title: 'Bonus Kelas 9: Narrative, Passive Voice & Conditional Type 1',
    points: [
      'Conditional Type 1: If + Present Simple, will + V1.',
      'Passive lampau: was/were + Verb 3 (was built, were planted).',
      'Connector sebab-akibat: because (+ kalimat), because of (+ frasa benda).',
    ],
  },
};

const BONUS_QUESTIONS: Record<GradeLevel, BonusQuestion[]> = {
  7: [
    {
      topic: 'Preposisi Bulan (in / on / at)',
      promptEn: 'Indonesia celebrates Independence Day ___ August.',
      hintId: 'Untuk nama bulan saja, gunakan "in".',
      options: ['in', 'on', 'at'],
      correctIndex: 0,
      explanationId: 'Nama bulan tanpa tanggal selalu diawali preposisi "in" (in August).',
    },
    {
      topic: 'Preposisi Hari (in / on / at)',
      promptEn: 'We have a flag ceremony ___ Monday morning.',
      hintId: 'Untuk nama hari, gunakan "on".',
      options: ['at', 'on', 'in'],
      correctIndex: 1,
      explanationId: 'Hari selalu berpasangan dengan "on" (on Monday morning).',
    },
    {
      topic: 'Urutan Bulan',
      promptEn: 'Which month comes right after September?',
      hintId: 'Bulan ke-10 dalam kalender Masehi.',
      options: ['August', 'October', 'December'],
      correctIndex: 1,
      explanationId: 'Setelah September (bulan 9) adalah October (bulan 10).',
    },
    {
      topic: 'Preposisi Waktu',
      promptEn: 'The English Village opens ___ 8 o’clock every day.',
      hintId: 'Untuk jam spesifik, gunakan "at".',
      options: ['on', 'in', 'at'],
      correctIndex: 2,
      explanationId: 'Waktu jam tepat selalu menggunakan "at" (at 8 o’clock).',
    },
    {
      topic: 'Kosakata Warna & Benda',
      promptEn: 'Leaves on a healthy tree are usually ___.',
      hintId: 'Bahasa Inggris dari warna hijau.',
      options: ['green', 'purple', 'black'],
      correctIndex: 0,
      explanationId: '"Green" berarti hijau.',
    },
  ],
  8: [
    {
      topic: 'Superlative Degree',
      promptEn: 'February is the ___ month of the year.',
      hintId: 'Paling pendek di antara semua bulan.',
      options: ['shorter', 'shortest', 'short'],
      correctIndex: 1,
      explanationId: 'Superlative memakai "the + kata sifat + -est" yaitu "the shortest".',
    },
    {
      topic: 'Future Tense (will)',
      promptEn: 'Tomorrow, our class will ___ the Science Island.',
      hintId: 'Setelah kata "will", gunakan Verb 1.',
      options: ['visit', 'visited', 'visiting'],
      correctIndex: 0,
      explanationId: 'Setelah modal "will", kata kerja selalu berbentuk dasar (Verb 1): "visit".',
    },
    {
      topic: 'Recount Text (Verb 2)',
      promptEn: 'Last Sunday, Dina ___ to the library to borrow a dictionary.',
      hintId: 'Bentuk lampau (Verb 2) dari kata "go".',
      options: ['goes', 'went', 'gone'],
      correctIndex: 1,
      explanationId: 'Penanda waktu lampau "Last Sunday" memakai Verb 2 dari go yaitu "went".',
    },
    {
      topic: 'Be Going To',
      promptEn: 'They ___ going to plant mangrove trees next week.',
      hintId: 'Subjek "They" berpasangan dengan to be jamak.',
      options: ['is', 'am', 'are'],
      correctIndex: 2,
      explanationId: 'Subjek jamak "They" berpasangan dengan "are going to".',
    },
    {
      topic: 'Perbandingan Buah & Makanan',
      promptEn: 'A watermelon is much ___ than a small apple.',
      hintId: 'Semangka lebih besar daripada apel kecil.',
      options: ['bigger', 'biggest', 'big'],
      correctIndex: 0,
      explanationId: 'Membandingkan dua benda memakai bentuk comparative "bigger than".',
    },
  ],
  9: [
    {
      topic: 'Conditional Type 1',
      promptEn: 'If you study consistently, you ___ pass the exam easily.',
      hintId: 'Hasil yang mungkin terjadi di masa depan.',
      options: ['will', 'would', 'were'],
      correctIndex: 0,
      explanationId: 'Pola Conditional Type 1 adalah If + V1, subjek + will + V1.',
    },
    {
      topic: 'Past Passive Voice',
      promptEn: 'This island bridge ___ built two years ago.',
      hintId: 'Subjek tunggal "bridge" + penanda lampau "two years ago".',
      options: ['is', 'was', 'were'],
      correctIndex: 1,
      explanationId: 'Pasif lampau untuk subjek tunggal memakai "was + Verb 3" (was built).',
    },
    {
      topic: 'Connector Sebab-Akibat',
      promptEn: 'The outdoor quiz was postponed ___ the heavy rain.',
      hintId: '"the heavy rain" adalah frasa kata benda (noun phrase).',
      options: ['because', 'because of', 'although'],
      correctIndex: 1,
      explanationId: 'Di depan frasa benda ("the heavy rain"), gunakan "because of".',
    },
    {
      topic: 'Present Passive (Plural)',
      promptEn: 'Ten new English words ___ learned by the students every day.',
      hintId: 'Subjek jamak "Ten new English words".',
      options: ['are', 'is', 'was'],
      correctIndex: 0,
      explanationId: 'Kalimat pasif jamak di masa kini memakai "are + Verb 3" (are learned).',
    },
    {
      topic: 'Narrative Conjunction',
      promptEn: '___ she checked the compass, she immediately found the right exit.',
      hintId: 'Menunjukkan urutan kejadian: "setelah".',
      options: ['After', 'Unless', 'During'],
      correctIndex: 0,
      explanationId: '"After" berarti setelah dan diikuti klausa lengkap (S + V).',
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
  premiumUnlocked = false,
  isAdmin = false,
  onOpenTopUp,
  onWrongAnswer,
  onClose,
  onUpdated,
}: EnglishVillageModalProps) {
  const initialGrade: GradeLevel = userGrade === 8 ? 8 : userGrade === 9 ? 9 : 7;
  const [grade, setGrade] = useState<GradeLevel>(initialGrade);
  const [mode, setMode] = useState<'OBJECTS' | 'VOCAB' | 'QUIZ' | 'BONUS' | 'SUMMARY'>('OBJECTS');
  const [vocabCat, setVocabCat] = useState<VocabCategory>('months');
  const [vocabQuizActive, setVocabQuizActive] = useState(false);
  const [vocabQuizItems, setVocabQuizItems] = useState<
    Array<{ item: PictureVocabItem; options: string[]; correctIndex: number }>
  >([]);
  const [vocabQuizIdx, setVocabQuizIdx] = useState(0);
  const [vocabQuizChoice, setVocabQuizChoice] = useState<number | null>(null);
  const [vocabQuizScore, setVocabQuizScore] = useState(0);
  const [bonusQuizActive, setBonusQuizActive] = useState(false);
  const [summaryLabel, setSummaryLabel] = useState<string>('Tantangan 5 Soal');

  const [qIndex, setQIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [reward, setReward] = useState<{
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  const isBonusUnlocked = Boolean(premiumUnlocked || isAdmin);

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

  const buildShuffledBonus = useCallback((g: GradeLevel) => {
    return BONUS_QUESTIONS[g].map((q) => {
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
  const [bonusQuestions, setBonusQuestions] = useState<BonusQuestion[]>(() =>
    BONUS_QUESTIONS[initialGrade].map((q) => {
      const s = shuffleOptionsRandom(q.options, q.correctIndex);
      return { ...q, options: s.options, correctIndex: s.correctIndex };
    }),
  );

  const objects = GRADE_OBJECTS[grade];
  const activeQuestion = questions[qIndex];
  const activeBonusQuestion = bonusQuestions[qIndex];

  const handleGradeChange = (nextGrade: GradeLevel) => {
    setGrade(nextGrade);
    setQuestions(buildShuffledQuestions(nextGrade));
    setBonusQuestions(buildShuffledBonus(nextGrade));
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
    setBonusQuizActive(false);
    setSummaryLabel(`Tantangan 5 Soal Kelas ${grade}`);
    setMode('QUIZ');
  };

  const startBonusQuiz = () => {
    setBonusQuestions(buildShuffledBonus(grade));
    setQIndex(0);
    setSelectedChoice(null);
    setScore(0);
    setReward(null);
    setBonusQuizActive(true);
    setSummaryLabel(`Level Bonus Kelas ${grade}`);
    setMode('BONUS');
  };

  const startVocabQuiz = (cat: VocabCategory) => {
    const pool = [...PICTURE_VOCAB[cat]];
    const picked = pool.sort(() => Math.random() - 0.5).slice(0, Math.min(5, pool.length));
    const built = picked.map((item) => {
      const distractors = pool
        .filter((x) => x.id !== item.id)
        .sort(() => Math.random() - 0.5)
        .slice(0, 2)
        .map((x) => x.word);
      const opts = [item.word, ...distractors];
      const sh = shuffleOptionsRandom(opts, 0);
      return { item, options: sh.options, correctIndex: sh.correctIndex };
    });
    setVocabQuizItems(built);
    setVocabQuizIdx(0);
    setVocabQuizChoice(null);
    setVocabQuizScore(0);
    setVocabQuizActive(true);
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
    } else {
      onWrongAnswer?.('Kampung Inggris');
    }
  };

  const handlePickBonusOption = (optIdx: number) => {
    if (selectedChoice !== null || !activeBonusQuestion) return;
    setSelectedChoice(optIdx);
    if (optIdx === activeBonusQuestion.correctIndex) {
      setScore((s) => s + 1);
    } else {
      onWrongAnswer?.(`Level Bonus Kelas ${grade}`);
    }
  };

  const handlePickVocabOption = (optIdx: number) => {
    if (vocabQuizChoice !== null) return;
    const cur = vocabQuizItems[vocabQuizIdx];
    if (!cur) return;
    setVocabQuizChoice(optIdx);
    if (optIdx === cur.correctIndex) {
      setVocabQuizScore((s) => s + 1);
    } else {
      onWrongAnswer?.('Tebak Kosakata Bergambar');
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

  const handleNextBonusQuestion = () => {
    const nextIdx = qIndex + 1;
    if (nextIdx >= bonusQuestions.length) {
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

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/80 p-1">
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
              onClick={() => {
                setVocabQuizActive(false);
                setMode('VOCAB');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'VOCAB'
                  ? 'bg-white text-emerald-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>Kosakata Bergambar</span>
            </button>
            <button
              type="button"
              onClick={startQuiz}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'QUIZ' || (mode === 'SUMMARY' && !bonusQuizActive)
                  ? 'bg-indigo-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Tantangan 5 Soal
            </button>
            <button
              type="button"
              onClick={() => {
                setBonusQuizActive(false);
                setMode('BONUS');
              }}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'BONUS' || (mode === 'SUMMARY' && bonusQuizActive)
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : isBonusUnlocked
                    ? 'text-amber-800 hover:text-amber-950'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isBonusUnlocked ? (
                <Crown className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              <span>Level Bonus</span>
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
          ) : mode === 'VOCAB' ? (
            <div className="space-y-4">
              {/* Category Pills */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(VOCAB_CATEGORY_META) as VocabCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setVocabCat(cat);
                        setVocabQuizActive(false);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer border transition-colors ${
                        vocabCat === cat
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                      }`}
                    >
                      {VOCAB_CATEGORY_META[cat].label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    vocabQuizActive ? setVocabQuizActive(false) : startVocabQuiz(vocabCat)
                  }
                  className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
                >
                  {vocabQuizActive ? 'Kembali ke Kartu' : 'Tebak Gambar (5 Soal)'}
                </button>
              </div>

              <p className="text-xs text-slate-600">{VOCAB_CATEGORY_META[vocabCat].desc}</p>

              {vocabQuizActive ? (
                vocabQuizIdx >= vocabQuizItems.length ? (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-3">
                    <Award className="mx-auto h-10 w-10 text-amber-500" />
                    <h4 className="text-base font-extrabold text-emerald-950">
                      Tebak Kosakata {VOCAB_CATEGORY_META[vocabCat].label} Selesai!
                    </h4>
                    <p className="text-xs text-emerald-800">
                      Skor kamu: <strong>{vocabQuizScore} / {vocabQuizItems.length}</strong> Benar
                    </p>
                    <div className="flex justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startVocabQuiz(vocabCat)}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Ulangi Tebak Gambar
                      </button>
                      <button
                        type="button"
                        onClick={() => setVocabQuizActive(false)}
                        className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Lihat Kartu Lagi
                      </button>
                    </div>
                  </div>
                ) : (
                  (() => {
                    const cur = vocabQuizItems[vocabQuizIdx];
                    return (
                      <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
                        <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                          <span>Tebak Gambar · {VOCAB_CATEGORY_META[vocabCat].label}</span>
                          <span className="tabular-nums">
                            Soal {vocabQuizIdx + 1}/{vocabQuizItems.length} · Skor {vocabQuizScore}
                          </span>
                        </div>
                        <div className="flex flex-col items-center gap-2 rounded-xl bg-white border border-slate-200 p-5 text-center">
                          {cur.item.swatch ? (
                            <div
                              className="h-16 w-28 rounded-xl border-2 border-slate-300 shadow-sm"
                              style={{ backgroundColor: cur.item.swatch }}
                            />
                          ) : (
                            <span className="text-5xl leading-none">{cur.item.emoji}</span>
                          )}
                          <div className="text-sm font-extrabold text-slate-900 mt-1">
                            Bahasa Indonesia: <span className="text-emerald-700">{cur.item.indonesian}</span>
                          </div>
                          <div className="text-[11px] text-slate-500">{cur.item.hint}</div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {cur.options.map((opt, idx) => {
                            const answered = vocabQuizChoice !== null;
                            const isCorrectOpt = idx === cur.correctIndex;
                            const isSelected = idx === vocabQuizChoice;
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={answered}
                                onClick={() => handlePickVocabOption(idx)}
                                className={`min-h-[46px] rounded-xl border px-3 py-2.5 text-sm font-extrabold cursor-pointer ${
                                  answered
                                    ? isCorrectOpt
                                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                                      : isSelected
                                        ? 'border-rose-500 bg-rose-50 text-rose-900'
                                        : 'border-slate-200 bg-slate-50 text-slate-400'
                                    : 'border-slate-300 bg-white text-slate-900 hover:border-emerald-500 hover:bg-emerald-50'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {vocabQuizChoice !== null && (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                            <div className="flex items-center gap-2 font-bold">
                              {vocabQuizChoice === cur.correctIndex ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                              ) : (
                                <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
                              )}
                              <span>
                                {vocabQuizChoice === cur.correctIndex
                                  ? `Benar! ${cur.item.word} ${cur.item.phonetic}`
                                  : `Kurang tepat (-0,5 Hati). Jawaban: ${cur.item.word}`}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setVocabQuizChoice(null);
                                setVocabQuizIdx((i) => i + 1);
                              }}
                              className="rounded-lg bg-emerald-600 px-4 py-1.5 font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Lanjut →
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()
                )
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {PICTURE_VOCAB[vocabCat].map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
                    >
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-50 border border-slate-200">
                        {item.swatch ? (
                          <div
                            className="h-10 w-10 rounded-lg border border-slate-300 shadow-inner"
                            style={{ backgroundColor: item.swatch }}
                          />
                        ) : (
                          <span className="text-3xl leading-none">{item.emoji}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-sm font-extrabold text-slate-900">{item.word}</span>
                            <span className="ml-1.5 text-[11px] font-mono text-slate-500">
                              {item.phonetic}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => speakEnglish(`${item.word}. ${item.exampleEn}`)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer shrink-0"
                            title="Dengarkan"
                          >
                            <Volume2 className="h-3 w-3" />
                            <span>Suara</span>
                          </button>
                        </div>
                        <div className="text-xs font-bold text-emerald-700">
                          {item.indonesian} · <span className="text-slate-500 font-medium">{item.hint}</span>
                        </div>
                        <p className="text-xs text-slate-800 leading-snug">{item.exampleEn}</p>
                        <p className="text-[11px] text-slate-500 leading-snug">{item.exampleId}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : mode === 'BONUS' ? (
            !isBonusUnlocked ? (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center space-y-4">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/30 text-amber-700">
                  <Lock className="h-7 w-7" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="text-base font-extrabold text-slate-900">
                    Level Bonus Bahasa Inggris Kelas {grade} Terkunci
                  </h3>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Pelajaran standar (<strong>Benda &amp; Kosakata</strong>,{' '}
                    <strong>Kosakata Bergambar</strong>, dan <strong>Tantangan 5 Soal</strong>) tetap
                    gratis selamanya. <strong>Level Bonus sesuai kelas (Kelas 7, 8 &amp; 9)</strong>{' '}
                    akan otomatis terbuka bersamaan setelah kamu melakukan <strong>Top Up</strong>.
                  </p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-white/80 p-3.5 text-left max-w-md mx-auto text-xs text-slate-700 space-y-1">
                  <div className="font-extrabold text-amber-800 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Isi {BONUS_LESSON_INTRO[grade].title}:</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                    {BONUS_LESSON_INTRO[grade].points.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {onOpenTopUp && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenTopUp();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400 cursor-pointer"
                    >
                      <Crown className="h-4 w-4" />
                      <span>Buka via Top Up (Otomatis Aktif)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMode('VOCAB')}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Belajar Kosakata Bergambar
                  </button>
                </div>
              </div>
            ) : !bonusQuizActive ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm">
                      <Crown className="h-5 w-5 text-amber-600" />
                      <span>{BONUS_LESSON_INTRO[grade].title}</span>
                    </div>
                    <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                      TERBUKA
                    </span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-800">
                    {BONUS_LESSON_INTRO[grade].points.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={startBonusQuiz}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-800 cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4 text-yellow-300" />
                      <span>Mulai Tantangan Level Bonus Kelas {grade} (5 Soal)</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span className="text-amber-700 font-bold">
                    Level Bonus Kelas {grade} · {activeBonusQuestion.topic}
                  </span>
                  <span className="font-bold text-indigo-700 tabular-nums">
                    Soal {qIndex + 1}/{bonusQuestions.length} · Skor {score}
                  </span>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 text-center space-y-2">
                  <p className="text-base font-extrabold text-slate-900 leading-snug">
                    {activeBonusQuestion.promptEn}
                  </p>
                  <p className="text-xs text-slate-600">Petunjuk: {activeBonusQuestion.hintId}</p>
                  <button
                    type="button"
                    onClick={() => speakEnglish(activeBonusQuestion.promptEn.replace('___', 'blank'))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-50 cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Dengarkan Kalimat</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {activeBonusQuestion.options.map((opt, idx) => {
                    const answered = selectedChoice !== null;
                    const isCorrectOpt = idx === activeBonusQuestion.correctIndex;
                    const isSelected = idx === selectedChoice;
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={answered}
                        onClick={() => handlePickBonusOption(idx)}
                        className={`min-h-[48px] rounded-xl border px-4 py-3 text-sm font-extrabold transition-colors cursor-pointer ${
                          answered
                            ? isCorrectOpt
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                              : isSelected
                                ? 'border-rose-500 bg-rose-50 text-rose-900'
                                : 'border-slate-200 bg-slate-50 text-slate-400'
                            : 'border-slate-300 bg-white text-slate-900 hover:border-amber-500 hover:bg-amber-50'
                        }`}
                      >
                        {String.fromCharCode(65 + idx)}. {opt}
                      </button>
                    );
                  })}
                </div>
                {selectedChoice !== null && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-start gap-2.5 text-xs">
                      {selectedChoice === activeBonusQuestion.correctIndex ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-extrabold text-slate-900">
                          {selectedChoice === activeBonusQuestion.correctIndex
                            ? 'Tepat sekali! Excellent!'
                            : `Belum tepat (-0,5 Hati) — Jawaban benar: "${activeBonusQuestion.options[activeBonusQuestion.correctIndex]}"`}
                        </div>
                        <p className="mt-0.5 text-slate-600">{activeBonusQuestion.explanationId}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleNextBonusQuestion}
                      className="min-h-[42px] rounded-xl bg-amber-500 px-5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {qIndex + 1 >= bonusQuestions.length ? 'Lihat Hasil & Hadiah' : 'Soal Berikutnya'}
                    </button>
                  </div>
                )}
              </div>
            )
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
                          : `Belum tepat (-0,5 Hati) — Jawaban benar: "${activeQuestion.options[activeQuestion.correctIndex]}"`}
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
                    {summaryLabel} Selesai!
                  </div>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    Skor jawaban benar: <strong className="tabular-nums">{score}/5</strong> soal Bahasa Inggris Kelas {grade}.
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
                  onClick={bonusQuizActive ? startBonusQuiz : startQuiz}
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
