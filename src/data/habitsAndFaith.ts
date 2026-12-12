import { shuffleOptionsDeterministic } from '../lib/shuffle';

export interface HabitDefinition {
  code: string;
  number: number;
  title: string;
  tagline: string;
  gearChecklist: string[];
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const RAW_SEVEN_HABITS: HabitDefinition[] = [
  {
    code: 'bangun_pagi',
    number: 1,
    title: 'Bangun Pagi',
    tagline: 'Melatih disiplin diri, kesehatan tubuh, dan kesiapan belajar sejak fajar.',
    gearChecklist: [
      'Menyetel alarm pagi sebelum pukul 05.30',
      'Merapikan tempat tidur dan bantal segera setelah bangun',
      'Minum segelas air putih hangat',
      'Menyiapkan jadwal kegiatan pagi hari',
    ],
    question:
      'Mengapa membiasakan bangun pagi dan merapikan tempat tidur membantu prestasi belajar di sekolah?',
    options: [
      'Membuat pikiran lebih tenang, tidak terburu-buru, dan siap menerima pelajaran pertama.',
      'Agar bisa bermain gim berjam-jam sebelum berangkat sekolah.',
      'Supaya bisa melewatkan sarapan pagi setiap hari.',
      'Karena bangun pagi menggantikan waktu tidur malam yang kurang.',
    ],
    correctIndex: 0,
    explanation:
      'Bangun pagi memberi waktu cukup untuk persiapan fisik dan mental sehingga siswa datang ke sekolah dengan fokus optimal.',
  },
  {
    code: 'beribadah',
    number: 2,
    title: 'Beribadah',
    tagline: 'Memperkuat keimanan, akhlak mulia, rasa syukur, dan saling menghormati.',
    gearChecklist: [
      'Menyiapkan perlengkapan ibadah yang bersih sesuai agama',
      'Membersihkan diri sebelum berdoa atau beribadah',
      'Menenangkan hati dengan niat yang tulus',
      'Mendoakan kebaikan bagi orang tua, guru, dan teman',
    ],
    question:
      'Bagaimana wujud sikap anak yang taat beribadah saat melihat teman berbeda agama sedang menjalankan ibadahnya?',
    options: [
      'Menjaga ketenangan, menghormati ruang ibadahnya, dan tetap bersahabat dengan baik.',
      'Mengganggu atau menertawakan tata cara ibadah teman tersebut.',
      'Memaksa teman agar mengikuti cara ibadah kita sendiri.',
      'Menjauhi teman tersebut di kelas dan kerja kelompok.',
    ],
    correctIndex: 0,
    explanation:
      'Setiap agama mengajarkan kasih sayang, akhlak mulia, dan toleransi saling menghormati antarumat beragama.',
  },
  {
    code: 'berolahraga',
    number: 3,
    title: 'Berolahraga',
    tagline: 'Menjaga kebugaran jasmani, daya tahan tubuh, dan energi positif jauh dari narkoba.',
    gearChecklist: [
      'Mengenakan sepatu dan pakaian olahraga yang nyaman',
      'Membawa botol air minum pribadi',
      'Melakukan peregangan/pemanasan selama 5 menit',
      'Menentukan target gerak aktif minimal 20–30 menit',
    ],
    question:
      'Ketika diajak teman mencoba rokok elektrik atau zat terlarang agar terlihat keren saat nongkrong, langkah sehat anak hebat adalah...',
    options: [
      'Menolak tegas, mengalihkan ke aktivitas olahraga positif seperti futsal atau bersepeda.',
      'Mencoba sekali saja agar tidak dianggap penakut oleh kelompok.',
      'Ikut menyimpan barang terlarang tersebut di dalam tas sekolah.',
      'Diam saja dan tidak melapor jika terjadi pemaksaan di lingkungan sekolah.',
    ],
    correctIndex: 0,
    explanation:
      'Olahraga membangun kepercayaan diri yang sehat dan menjadi benteng kuat untuk menolak penyalahgunaan narkoba maupun rokok.',
  },
  {
    code: 'makan_sehat',
    number: 4,
    title: 'Makan Sehat & Bergizi',
    tagline: 'Memilih asupan gizi seimbang untuk pertumbuhan otak dan stamina remaja SMP.',
    gearChecklist: [
      'Porsi karbohidrat dan protein seimbang (Isi Piringku)',
      'Menambahkan sayur dan buah segar setiap hari',
      'Membawa botol air putih dan menghindari minuman tinggi gula',
      'Memastikan kebersihan makanan dan mencuci tangan sebelum makan',
    ],
    question:
      'Seorang siswa sering mengantuk di kelas pukul 10.00 setelah sarapan mi instan dan minuman bersoda manis. Perubahan terbaik adalah...',
    options: [
      'Mengganti menu dengan nasi/roti gandum, telur atau tempe, sayur, buah, dan air putih.',
      'Menambah dua kaleng minuman bersoda lagi saat jam istirahat.',
      'Tidak sarapan sama sekali agar tidak mengantuk di kelas.',
      'Hanya makan keripik kemasan yang mengandung banyak pewarna.',
    ],
    correctIndex: 0,
    explanation:
      'Gula sederhana berlebih menyebabkan lonjakan lalu penurunan energi drastis. Gizi seimbang menjaga konsentrasi belajar tetap stabil.',
  },
  {
    code: 'gemar_belajar',
    number: 5,
    title: 'Gemar Belajar',
    tagline: 'Mengasah rasa ingin tahu, literasi, numerasi, dan berpikir kritis melawan hoaks.',
    gearChecklist: [
      'Menyiapkan buku catatan, pulpen, dan perangkat belajar',
      'Merapikan meja belajar agar bebas gangguan',
      'Menjadwalkan sesi fokus belajar 25 menit tanpa notifikasi hiburan',
      'Menulis satu pertanyaan kritis dari bacaan hari ini',
    ],
    question:
      'Saat membaca berita viral di media sosial yang judulnya sangat emosional, kebiasaan anak yang gemar belajar adalah...',
    options: [
      'Memeriksa sumber resmi, tanggal terbit, dan membandingkan dengan situs tepercaya sebelum percaya.',
      'Langsung membagikan tautannya ke semua grup agar menjadi yang paling cepat tahu.',
      'Hanya membaca judul besarnya tanpa membaca isi dan data pendukung.',
      'Mempercayai berita hanya karena sudah disukai ribuan akun.',
    ],
    correctIndex: 0,
    explanation:
      'Gemar belajar berarti melatih berpikir kritis dan verifikasi fakta agar terhindar dari bahaya hoaks dan disinformasi.',
  },
  {
    code: 'bermasyarakat',
    number: 6,
    title: 'Bermasyarakat',
    tagline: 'Peduli sesama, gotong royong, dan menciptakan sekolah bebas bullying.',
    gearChecklist: [
      'Membiasakan senyum, salam, sapa kepada warga sekolah dan tetangga',
      'Menyiapkan diri ikut kerja bakti atau piket kelas bersama',
      'Menjaga lisan dan ketikan media sosial agar tidak menyakiti orang lain',
      'Siap membela atau mendampingi teman yang dirundung',
    ],
    question:
      'Jika melihat seorang teman diejek terus-menerus di grup chat kelas karena penampilannya, sikap bermasyarakat yang tepat adalah...',
    options: [
      'Tidak ikut menertawakan, menegur pelaku dengan sopan, mendukung korban, dan melapor ke guru/wali kelas.',
      'Ikut mengirim stiker tawa agar tetap dianggap kompak di grup.',
      'Merekam layar lalu menyebarkannya ke sekolah lain.',
      'Membiarkan saja karena menganggap itu hanya candaan biasa.',
    ],
    correctIndex: 0,
    explanation:
      'Mencegah bullying membutuhkan keberanian menjadi upstander: menghentikan perundungan, menguatkan korban, dan melapor ke pihak berwenang di sekolah.',
  },
  {
    code: 'tidur_cepat',
    number: 7,
    title: 'Tidur Cepat',
    tagline: 'Memberi waktu istirahat berkualitas 8–9 jam bagi pertumbuhan otak remaja.',
    gearChecklist: [
      'Menonaktifkan notifikasi gawai 30 menit sebelum jam tidur',
      'Menyiapkan buku pelajaran dan seragam sekolah untuk esok hari',
      'Menggosok gigi serta mencuci tangan dan kaki',
      'Berdoa dan tidur sebelum pukul 21.30',
    ],
    question:
      'Siswa SMP membutuhkan tidur 8–9 jam per malam. Apa akibat paling nyata jika sering begadang bermain gim hingga pukul 01.00?',
    options: [
      'Daya ingat menurun, emosi mudah tersinggung, dan sulit berkonsentrasi memecahkan soal di sekolah.',
      'Tinggi badan akan bertambah dua kali lebih cepat saat begadang.',
      'Kemampuan menghitung cepat meningkat drastis keesokan paginya.',
      'Tubuh menjadi kebal dari segala penyakit tanpa istirahat.',
    ],
    correctIndex: 0,
    explanation:
      'Saat tidur nyenyak, otak mengonsolidasikan memori belajar dan memulihkan keseimbangan emosi remaja.',
  },
];

export const SEVEN_HABITS: HabitDefinition[] = RAW_SEVEN_HABITS.map((h) => {
  const s = shuffleOptionsDeterministic(h.options, h.correctIndex, `habit:${h.code}`);
  return { ...h, options: s.options, correctIndex: s.correctIndex };
});

export interface FaithPlaceDefinition {
  religion: 'Islam' | 'Kristen' | 'Katolik' | 'Hindu' | 'Buddha' | 'Khonghucu';
  buildingName: string;
  colorHex: string;
  greeting: string;
  prepChecklist: string[];
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const RAW_FAITH_PLACES: FaithPlaceDefinition[] = [
  {
    religion: 'Islam',
    buildingName: 'Masjid Al-Ikhlas',
    colorHex: '#10B981',
    greeting: 'Assalamu’alaikum! Selamat datang di Masjid Al-Ikhlas SMILE LEARNING QUEST.',
    prepChecklist: [
      'Menjaga wudu dan kebersihan diri',
      'Memakai pakaian bersih dan sopan (sarung/mukena/peci)',
      'Menyiapkan sajadah dan mushaf atau buku doa',
      'Menghadirkan niat tulus dan menjaga ketenangan masjid',
    ],
    question:
      'Dalam ajaran Islam, menjaga lisan serta menjauhi ghibah dan penghinaan (bullying) adalah bagian dari akhlak mulia. Bagaimana sikap pelajar Muslim saat teman menyebarkan kabar hoaks tentang teman lain?',
    options: [
      'Melakukan tabayyun (memeriksa kebenaran berita), tidak ikut menyebarkan, dan menasihati dengan santun.',
      'Langsung meneruskan gosip tersebut agar grup tetap ramai.',
      'Ikut menghakimi teman sebelum mendengar penjelasannya.',
      'Membuat akun anonim untuk membalas dengan ejekan yang sama.',
    ],
    correctIndex: 0,
    explanation:
      'Tabayyun (klarifikasi fakta sebelum percaya atau menyebarkan) dan menjaga lisan mencegah fitnah, hoaks, dan perundungan.',
  },
  {
    religion: 'Kristen',
    buildingName: 'Gereja Kristen Damai',
    colorHex: '#2563EB',
    greeting: 'Syalom! Selamat datang di Gereja Kristen Damai SMILE LEARNING QUEST.',
    prepChecklist: [
      'Menyiapkan Alkitab atau buku renungan remaja',
      'Mengenakan pakaian yang rapi dan sopan',
      'Menenangkan hati dan saling mengampuni',
      'Berdoa untuk ketekunan belajar dan kedamaian sekolah',
    ],
    question:
      'Nilai kasih terhadap sesama mengajarkan pelajar untuk melindungi yang lemah dan menjauhi zat perusak tubuh (narkoba). Bagaimana penerapan kasih tersebut di lingkungan SMP?',
    options: [
      'Mengajak teman yang tersisih untuk bergabung dalam kelompok belajar dan menolak pergaulan narkoba.',
      'Hanya berteman dengan siswa yang nilainya paling tinggi saja.',
      'Membiarkan teman terjerumus rokok atau narkoba asalkan bukan urusan kita.',
      'Menghina teman yang kesulitan memahami pelajaran.',
    ],
    correctIndex: 0,
    explanation:
      'Mengasihi sesama berarti merangkul teman yang terpinggirkan agar terhindar dari bullying serta saling menjaga dari bahaya narkoba.',
  },
  {
    religion: 'Katolik',
    buildingName: 'Gereja Katolik Santo Yosef',
    colorHex: '#1D4ED8',
    greeting: 'Berkah Dalem! Selamat datang di Gereja Katolik Santo Yosef.',
    prepChecklist: [
      'Menyiapkan Alkitab atau buku doa pribadi',
      'Berpakaian rapi, bersih, dan penuh hormat',
      'Memeriksa batin dengan jujur dan rendah hati',
      'Mendoakan sesama siswa, guru, dan keluarga',
    ],
    question:
      'Dalam ajaran Katolik, tubuh adalah bait Roh Kudus yang harus dihormati dan dijaga kesehatannya. Sikap paling tepat menghadapi tantangan pergaulan remaja adalah...',
    options: [
      'Menolak segala bentuk narkoba, miras, dan kekerasan, serta aktif dalam kegiatan sosial sekolah.',
      'Mengikuti tren berbahaya demi pengakuan dari kakak kelas.',
      'Menyembunyikan perbuatan bullying agar nama kelas tetap terlihat baik.',
      'Mengabaikan kesehatan diri karena menganggap masa remaja masih panjang.',
    ],
    correctIndex: 0,
    explanation:
      'Menghormati martabat diri dan sesama diwujudkan dengan menjauhi narkoba, menolak perundungan, dan berkontribusi bagi kebaikan bersama.',
  },
  {
    religion: 'Hindu',
    buildingName: 'Pura Tirta Dharma',
    colorHex: '#EA580C',
    greeting: 'Om Swastyastu! Selamat datang di Pura Tirta Dharma.',
    prepChecklist: [
      'Membersihkan diri dan mengenakan pakaian sembahyang yang bersih',
      'Menyiapkan sarana persembahyangan (bunga/canang) dengan tulus',
      'Menjaga kesucian pikiran, perkataan, dan perbuatan (Tri Kaya Parisudha)',
      'Mengambil sikap duduk tenang untuk berdoa',
    ],
    question:
      'Ajaran Tri Kaya Parisudha menekankan keselarasan Manacika (pikiran baik), Wacika (perkataan baik), dan Kayika (perbuatan baik). Bagaimana penerapannya untuk mencegah hoaks dan bullying di sekolah?',
    options: [
      'Berpikir jernih memeriksa fakta, menulis komentar yang santun, dan berbuat menolong teman.',
      'Menulis komentar kasar di media sosial selama tidak diucapkan langsung.',
      'Menyebarkan berita bohong untuk bercanda dengan teman.',
      'Diam melihat perkelahian antarteman di lapangan sekolah.',
    ],
    correctIndex: 0,
    explanation:
      'Wacika dan Manacika yang suci menuntun siswa berkata jujur, menyaring hoaks, dan menghindari ucapan yang menyakiti orang lain.',
  },
  {
    religion: 'Buddha',
    buildingName: 'Vihara Bodhi Citta',
    colorHex: '#D97706',
    greeting: 'Namo Buddhaya! Selamat datang di Vihara Bodhi Citta.',
    prepChecklist: [
      'Mengenakan pakaian sopan, bersih, dan bernuansa tenang',
      'Menyiapkan hati yang penuh cinta kasih (Metta) dan perhatian penuh',
      'Melatih pernapasan tenang sebelum berdoa/meditasi',
      'Menghindari ucapan salah dan sikap menyakiti makhluk lain',
    ],
    question:
      'Dalam Pancasila Buddhis, umat diajak menghindari zat yang melemahkan kesadaran (narkoba/alkohol) serta ucapan tidak benar. Mengapa kesadaran jernih sangat penting bagi pelajar SMP?',
    options: [
      'Membuat pikiran fokus belajar, mampu mengambil keputusan bijak, dan terhindar dari kecanduan narkoba.',
      'Supaya bisa mengendalikan orang lain dengan emosi.',
      'Karena kesadaran hanya dibutuhkan saat ujian akhir saja.',
      'Agar bisa mengikuti semua ajakan teman tanpa berpikir panjang.',
    ],
    correctIndex: 0,
    explanation:
      'Menjauhi zat adiktif menjaga kejernihan batin dan konsentrasi belajar sehingga siswa mampu bersikap bijaksana dan welas asih.',
  },
  {
    religion: 'Khonghucu',
    buildingName: 'Klenteng Litang Kebajikan',
    colorHex: '#DC2626',
    greeting: 'Wei De Dong Tian! Selamat datang di Litang Kebajikan.',
    prepChecklist: [
      'Berpakaian rapi sebagai wujud hormat dan tata krama (Li)',
      'Menyiapkan sarana penghormatan dengan hati tulus',
      'Mengingat nilai Zhong (setia/jujur) dan Shu (tepa selira/empati)',
      'Menyampaikan doa syukur dan tekad berbakti kepada orang tua serta guru',
    ],
    question:
      'Konsep Shu (tepa selira) mengajarkan: "Apa yang tidak ingin orang lain lakukan kepadamu, janganlah kamu lakukan kepada orang lain." Bagaimana kaitan prinsip ini dengan anti-bullying?',
    options: [
      'Kita tidak boleh mengejek, mengucilkan, atau mem-bully teman karena kita pun tidak ingin diperlakukan demikian.',
      'Boleh membalas ejekan teman dengan ejekan yang lebih menyakitkan.',
      'Hanya bersikap baik kepada teman yang memberi keuntungan pribadi.',
      'Mengabaikan aturan sekolah saat guru tidak berada di kelas.',
    ],
    correctIndex: 0,
    explanation:
      'Empati (Shu) adalah kunci menghapus perundungan: memperlakukan setiap teman dengan hormat sebagaimana kita ingin dihormati.',
  },
];

export const FAITH_PLACES: FaithPlaceDefinition[] = RAW_FAITH_PLACES.map((f) => {
  const s = shuffleOptionsDeterministic(f.options, f.correctIndex, `faith:${f.religion}`);
  return { ...f, options: s.options, correctIndex: s.correctIndex };
});
