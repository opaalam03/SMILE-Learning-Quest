export interface DailyScheduleSlot {
  id: string;
  habitCode: string;
  number: number;
  title: string;
  category:
    | 'Bangun Pagi'
    | 'Ibadah'
    | 'Olahraga'
    | 'Makan Sehat'
    | 'Belajar'
    | 'Bermasyarakat'
    | 'Istirahat';
  startHHMM: string;
  endHHMM: string;
  reminderNote: string;
}

export const DAILY_HABIT_SCHEDULE: DailyScheduleSlot[] = [
  {
    id: 'bangun_pagi',
    habitCode: 'bangun_pagi',
    number: 1,
    title: 'Bangun Pagi & Merapikan Tempat Tidur',
    category: 'Bangun Pagi',
    startHHMM: '04:30',
    endHHMM: '05:45',
    reminderNote: 'Waktunya bangun pagi dengan semangat, merapikan tempat tidur, dan minum air putih.',
  },
  {
    id: 'ibadah_pagi',
    habitCode: 'beribadah',
    number: 2,
    title: 'Waktu Ibadah & Doa Pagi',
    category: 'Ibadah',
    startHHMM: '05:45',
    endHHMM: '06:15',
    reminderNote: 'Saatnya beribadah dan berdoa sesuai agamamu sebelum memulai aktivitas.',
  },
  {
    id: 'olahraga_pagi',
    habitCode: 'berolahraga',
    number: 3,
    title: 'Waktu Berolahraga & Peregangan',
    category: 'Olahraga',
    startHHMM: '06:15',
    endHHMM: '07:00',
    reminderNote: 'Ayo peregangan ringan atau jalan sehat agar tubuh bugar sepanjang hari.',
  },
  {
    id: 'makan_pagi',
    habitCode: 'makan_sehat',
    number: 4,
    title: 'Waktu Makan Sehat (Sarapan Bergizi)',
    category: 'Makan Sehat',
    startHHMM: '07:00',
    endHHMM: '07:45',
    reminderNote: 'Waktunya sarapan makanan bergizi seimbang sebelum belajar.',
  },
  {
    id: 'belajar_pagi',
    habitCode: 'gemar_belajar',
    number: 5,
    title: 'Waktu Gemar Belajar Pagi',
    category: 'Belajar',
    startHHMM: '07:45',
    endHHMM: '12:00',
    reminderNote: 'Fokus menyimak materi pelajaran, membaca, dan menyelesaikan misi literasi/numerasi.',
  },
  {
    id: 'ibadah_siang',
    habitCode: 'beribadah',
    number: 2,
    title: 'Waktu Ibadah Siang',
    category: 'Ibadah',
    startHHMM: '12:00',
    endHHMM: '12:30',
    reminderNote: 'Jeda sejenak di siang hari untuk menunaikan ibadah dan bersyukur.',
  },
  {
    id: 'makan_siang',
    habitCode: 'makan_sehat',
    number: 4,
    title: 'Waktu Makan Siang Sehat & Bergizi',
    category: 'Makan Sehat',
    startHHMM: '12:30',
    endHHMM: '13:30',
    reminderNote: 'Waktunya makan siang bergizi lengkap (karbohidrat, lauk, sayur, buah, dan air putih).',
  },
  {
    id: 'istirahat_siang',
    habitCode: 'tidur_cepat',
    number: 7,
    title: 'Waktu Istirahat Siang Sejenak',
    category: 'Istirahat',
    startHHMM: '13:30',
    endHHMM: '15:30',
    reminderNote: 'Saatnya beristirahat sejenak, merapikan buku, dan menyegarkan pikiran.',
  },
  {
    id: 'olahraga_masyarakat_sore',
    habitCode: 'bermasyarakat',
    number: 6,
    title: 'Waktu Bermasyarakat & Olahraga Sore',
    category: 'Bermasyarakat',
    startHHMM: '15:30',
    endHHMM: '17:30',
    reminderNote: 'Bantu orang tua/teman, ikut kegiatan positif, atau berolahraga sore bersama.',
  },
  {
    id: 'istirahat_sore',
    habitCode: 'beribadah',
    number: 2,
    title: 'Waktu Istirahat Sore, Ibadah & Makan Malam',
    category: 'Ibadah',
    startHHMM: '17:30',
    endHHMM: '19:00',
    reminderNote: 'Saatnya membersihkan diri, beribadah petang, dan makan malam bersama keluarga.',
  },
  {
    id: 'belajar_malam',
    habitCode: 'gemar_belajar',
    number: 5,
    title: 'Waktu Gemar Belajar & Mengerjakan PR',
    category: 'Belajar',
    startHHMM: '19:00',
    endHHMM: '21:00',
    reminderNote: 'Sesi belajar mandiri, membaca buku, dan menyiapkan perlengkapan sekolah esok hari.',
  },
  {
    id: 'tidur_cepat',
    habitCode: 'tidur_cepat',
    number: 7,
    title: 'Waktu Istirahat & Tidur Cepat',
    category: 'Istirahat',
    startHHMM: '21:00',
    endHHMM: '04:30',
    reminderNote: 'Simpan hasil belajarmu, matikan layar, berdoa, dan beristirahat tidur tepat waktu.',
  },
];

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function isTimeInSlot(nowMinutes: number, slot: DailyScheduleSlot): boolean {
  const start = toMinutes(slot.startHHMM);
  const end = toMinutes(slot.endHHMM);
  if (start <= end) {
    return nowMinutes >= start && nowMinutes < end;
  }
  // Overnight wrap (e.g., 21:00 - 04:30)
  return nowMinutes >= start || nowMinutes < end;
}

export function getCurrentHabitScheduleSlot(now: Date): DailyScheduleSlot {
  const mins = now.getHours() * 60 + now.getMinutes();
  return (
    DAILY_HABIT_SCHEDULE.find((slot) => isTimeInSlot(mins, slot)) ||
    DAILY_HABIT_SCHEDULE[DAILY_HABIT_SCHEDULE.length - 1]
  );
}

export function getNextHabitScheduleSlot(now: Date): DailyScheduleSlot {
  const cur = getCurrentHabitScheduleSlot(now);
  const idx = DAILY_HABIT_SCHEDULE.findIndex((s) => s.id === cur.id);
  return DAILY_HABIT_SCHEDULE[(idx + 1) % DAILY_HABIT_SCHEDULE.length];
}

export function formatClockNow(now: Date) {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const h = now.getHours();
  const period =
    h >= 4 && h < 11 ? 'Pagi' : h >= 11 && h < 15 ? 'Siang' : h >= 15 && h < 18 ? 'Sore' : 'Malam';
  const dateLabel = now.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return {
    hhmm: `${hh}:${mm}`,
    hhmmss: `${hh}:${mm}:${ss}`,
    period,
    dateLabel,
  };
}

export function playGentleAlarmChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // ignore if audio context blocked
  }
}
