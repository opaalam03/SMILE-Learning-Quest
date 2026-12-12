import { CheckCircle2, Clock, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import {
  DAILY_HABIT_SCHEDULE,
  formatClockNow,
  getCurrentHabitScheduleSlot,
  type DailyScheduleSlot,
} from '../utils/habitAlarms';

interface AlarmSettingsModalProps {
  now: Date;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onSelectHabitFromSchedule: (habitCode: string) => void;
  onClose: () => void;
}

const CATEGORY_BADGE_STYLE: Record<DailyScheduleSlot['category'], string> = {
  'Bangun Pagi': 'bg-sky-100 text-sky-900 border-sky-200',
  Ibadah: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  Olahraga: 'bg-orange-100 text-orange-900 border-orange-200',
  'Makan Sehat': 'bg-lime-100 text-lime-900 border-lime-200',
  Belajar: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  Bermasyarakat: 'bg-teal-100 text-teal-900 border-teal-200',
  Istirahat: 'bg-slate-200 text-slate-800 border-slate-300',
};

export function AlarmSettingsModal({
  now,
  soundEnabled,
  onToggleSound,
  onSelectHabitFromSchedule,
  onClose,
}: AlarmSettingsModalProps) {
  const clock = formatClockNow(now);
  const currentSlot = getCurrentHabitScheduleSlot(now);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-900 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <Clock className="h-6 w-6 text-yellow-300" />
            <div>
              <div className="text-xs font-semibold text-emerald-300">
                Jadwal Otomatis 7 Kebiasaan · {clock.dateLabel} ({clock.period})
              </div>
              <h2 className="text-lg font-extrabold flex items-center gap-2">
                <span>Jam Pulau &amp; Jadwal Harian</span>
                <span className="font-mono-tabular text-yellow-300">{clock.hhmmss}</span>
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
          {/* Active Now Highlight */}
          <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-emerald-800">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                <span>Jadwal Berlangsung Sekarang ({currentSlot.startHHMM} – {currentSlot.endHHMM})</span>
              </div>
              <button
                type="button"
                onClick={onToggleSound}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                  soundEnabled
                    ? 'border-emerald-300 bg-emerald-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>{soundEnabled ? 'Nada Pengingat Aktif' : 'Nada Pengingat Bisu'}</span>
              </button>
            </div>
            <div className="text-base font-extrabold text-slate-900">{currentSlot.title}</div>
            <p className="text-xs text-slate-700 leading-relaxed">{currentSlot.reminderNote}</p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onSelectHabitFromSchedule(currentSlot.habitCode)}
                className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Buka Misi 7 Kebiasaan Saat Ini
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Waktu ibadah, makan sehat, olahraga, belajar, dan istirahat sudah disusun otomatis
            mengikuti jam perangkat saat ini tanpa perlu diatur manual.
          </p>

          <div className="space-y-2">
            {DAILY_HABIT_SCHEDULE.map((slot) => {
              const isActive = slot.id === currentSlot.id;
              return (
                <div
                  key={slot.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                    isActive
                      ? 'border-emerald-500 bg-emerald-50/70 shadow-sm'
                      : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-yellow-300 font-mono-tabular">
                        {slot.startHHMM} – {slot.endHHMM}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${CATEGORY_BADGE_STYLE[slot.category]}`}
                      >
                        {slot.category}
                      </span>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Aktif Sekarang
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">{slot.title}</div>
                    <p className="text-xs text-slate-600">{slot.reminderNote}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectHabitFromSchedule(slot.habitCode)}
                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      isActive
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Kerjakan Misi
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
