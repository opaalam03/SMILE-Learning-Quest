import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

export interface BgmTrack {
  id: string;
  title: string;
  subtitle: string;
  src: string;
}

export const BGM_TRACKS: BgmTrack[] = [
  {
    id: 'happy-island',
    title: 'Happy Island Adventure',
    subtitle: 'Santai & ceria menjelajah pulau',
    src: '/assets/aistudio/HAPPY_ISLAND_ADVENTURE_006c0692.mp3',
  },
  {
    id: 'smile-learning-quest',
    title: 'Smile Learning Quest',
    subtitle: 'Petualangan penuh semangat',
    src: '/assets/aistudio/Smile_Learning_Quest_5625ae55.mp3',
  },
  {
    id: 'smile-quest-3',
    title: 'Energi Petualangan',
    subtitle: 'Irama cepat & penuh energi',
    src: '/assets/aistudio/Smile_Quest__3__3d7f6511.mp3',
  },
  {
    id: 'smile-quest-4',
    title: 'Irama Semangat Belajar',
    subtitle: 'Melodi fokus & menyenangkan',
    src: '/assets/aistudio/Smile_Quest__4__94dc69df.mp3',
  },
  {
    id: 'smile-quest-6',
    title: 'Festival Pulau Smile',
    subtitle: 'Meriah untuk lomba & misi',
    src: '/assets/aistudio/Smile_Quest__6__c043a438.mp3',
  },
];

const STORAGE_KEY = 'smile_bgm_prefs_v1';
const DEFAULT_VOLUME = 0.35;

interface StoredPrefs {
  volume: number;
  muted: boolean;
  trackIndex: number;
  repeatOne: boolean;
}

function loadPrefs(): StoredPrefs {
  if (typeof window === 'undefined') {
    return { volume: DEFAULT_VOLUME, muted: false, trackIndex: 0, repeatOne: false };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { volume: DEFAULT_VOLUME, muted: false, trackIndex: 0, repeatOne: false };
    }
    const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
    const volume =
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? Math.min(1, Math.max(0, parsed.volume))
        : DEFAULT_VOLUME;
    const trackIndex =
      typeof parsed.trackIndex === 'number' &&
      Number.isInteger(parsed.trackIndex) &&
      parsed.trackIndex >= 0 &&
      parsed.trackIndex < BGM_TRACKS.length
        ? parsed.trackIndex
        : 0;
    return {
      volume,
      muted: Boolean(parsed.muted),
      trackIndex,
      repeatOne: Boolean(parsed.repeatOne),
    };
  } catch {
    return { volume: DEFAULT_VOLUME, muted: false, trackIndex: 0, repeatOne: false };
  }
}

function savePrefs(prefs: StoredPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export interface BackgroundMusicContextValue {
  tracks: BgmTrack[];
  trackIndex: number;
  currentTrack: BgmTrack;
  isPlaying: boolean;
  muted: boolean;
  volume: number;
  repeatOne: boolean;
  togglePlay: () => void;
  toggleMute: () => void;
  setVolume: (value: number) => void;
  stepVolume: (delta: number) => void;
  selectTrack: (index: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  toggleRepeatOne: () => void;
}

const BackgroundMusicContext = createContext<BackgroundMusicContextValue | null>(null);

export function useBackgroundMusic(): BackgroundMusicContextValue {
  const ctx = useContext(BackgroundMusicContext);
  if (!ctx) {
    throw new Error('useBackgroundMusic must be used inside BackgroundMusicProvider');
  }
  return ctx;
}

export function BackgroundMusicProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(() => loadPrefs(), []);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastNonZeroVolumeRef = useRef<number>(
    initial.volume > 0 ? initial.volume : DEFAULT_VOLUME,
  );
  const hasInteractedRef = useRef(false);
  const userPausedRef = useRef(false);

  const [trackIndex, setTrackIndex] = useState<number>(initial.trackIndex);
  const [volume, setVolumeState] = useState<number>(initial.volume);
  const [muted, setMuted] = useState<boolean>(initial.muted);
  const [repeatOne, setRepeatOne] = useState<boolean>(initial.repeatOne);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const currentTrack = BGM_TRACKS[trackIndex] ?? BGM_TRACKS[0];

  // Persist user preferences
  useEffect(() => {
    savePrefs({ volume, muted, trackIndex, repeatOne });
  }, [volume, muted, trackIndex, repeatOne]);

  // Sync audio element volume & mute state
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
    audio.muted = muted;
  }, [volume, muted]);

  // Helper to safely invoke play()
  const tryPlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      // Browser blocked autoplay until next user interaction
      setIsPlaying(false);
    }
  }, []);

  // Swap track source when trackIndex changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const targetSrc = currentTrack.src;
    if (!audio.getAttribute('src') || audio.getAttribute('src') !== targetSrc) {
      audio.setAttribute('src', targetSrc);
      audio.load();
    }
    if (hasInteractedRef.current && !userPausedRef.current && !muted) {
      void tryPlay();
    }
  }, [currentTrack.src, muted, tryPlay]);

  // Start music automatically on first user gesture if not muted
  useEffect(() => {
    const onFirstGesture = () => {
      if (hasInteractedRef.current) return;
      hasInteractedRef.current = true;
      if (!userPausedRef.current && !muted) {
        void tryPlay();
      }
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart'];
    for (const ev of events) {
      window.addEventListener(ev, onFirstGesture, { passive: true, once: true });
    }
    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, onFirstGesture);
      }
    };
  }, [muted, tryPlay]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    hasInteractedRef.current = true;
    if (!audio) return;
    if (audio.paused) {
      userPausedRef.current = false;
      if (muted) {
        setMuted(false);
        if (volume <= 0) {
          setVolumeState(lastNonZeroVolumeRef.current || DEFAULT_VOLUME);
        }
      }
      void tryPlay();
    } else {
      userPausedRef.current = true;
      audio.pause();
      setIsPlaying(false);
    }
  }, [muted, tryPlay, volume]);

  const toggleMute = useCallback(() => {
    hasInteractedRef.current = true;
    setMuted((prev) => {
      const next = !prev;
      if (!next) {
        if (volume <= 0) {
          setVolumeState(lastNonZeroVolumeRef.current || DEFAULT_VOLUME);
        }
        if (!userPausedRef.current) {
          // Ensure playback resumes when unmuting
          queueMicrotask(() => {
            void tryPlay();
          });
        }
      }
      return next;
    });
  }, [tryPlay, volume]);

  const setVolume = useCallback((value: number) => {
    hasInteractedRef.current = true;
    const clamped = Math.min(1, Math.max(0, Math.round(value * 100) / 100));
    setVolumeState(clamped);
    if (clamped > 0) {
      lastNonZeroVolumeRef.current = clamped;
      setMuted((prev) => {
        if (prev) {
          if (!userPausedRef.current) {
            queueMicrotask(() => {
              void tryPlay();
            });
          }
          return false;
        }
        return prev;
      });
    } else {
      setMuted(true);
    }
  }, [tryPlay]);

  const stepVolume = useCallback(
    (delta: number) => {
      setVolume((muted ? 0 : volume) + delta);
    },
    [muted, setVolume, volume],
  );

  const selectTrack = useCallback(
    (index: number) => {
      hasInteractedRef.current = true;
      userPausedRef.current = false;
      const safeIndex = ((index % BGM_TRACKS.length) + BGM_TRACKS.length) % BGM_TRACKS.length;
      if (safeIndex === trackIndex) {
        const audio = audioRef.current;
        if (audio) {
          if (audio.paused) {
            if (muted) setMuted(false);
            void tryPlay();
          } else {
            audio.currentTime = 0;
          }
        }
        return;
      }
      if (muted) setMuted(false);
      setTrackIndex(safeIndex);
    },
    [muted, trackIndex, tryPlay],
  );

  const nextTrack = useCallback(() => {
    selectTrack(trackIndex + 1);
  }, [selectTrack, trackIndex]);

  const prevTrack = useCallback(() => {
    selectTrack(trackIndex - 1);
  }, [selectTrack, trackIndex]);

  const toggleRepeatOne = useCallback(() => {
    setRepeatOne((prev) => !prev);
  }, []);

  const handleEnded = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (repeatOne) {
      audio.currentTime = 0;
      void tryPlay();
    } else {
      setTrackIndex((prev) => (prev + 1) % BGM_TRACKS.length);
    }
  }, [repeatOne, tryPlay]);

  const value = useMemo<BackgroundMusicContextValue>(
    () => ({
      tracks: BGM_TRACKS,
      trackIndex,
      currentTrack,
      isPlaying,
      muted,
      volume,
      repeatOne,
      togglePlay,
      toggleMute,
      setVolume,
      stepVolume,
      selectTrack,
      nextTrack,
      prevTrack,
      toggleRepeatOne,
    }),
    [
      trackIndex,
      currentTrack,
      isPlaying,
      muted,
      volume,
      repeatOne,
      togglePlay,
      toggleMute,
      setVolume,
      stepVolume,
      selectTrack,
      nextTrack,
      prevTrack,
      toggleRepeatOne,
    ],
  );

  return (
    <BackgroundMusicContext.Provider value={value}>
      <audio
        ref={audioRef}
        src={currentTrack.src}
        preload="auto"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={handleEnded}
        className="hidden"
      />
      {children}
    </BackgroundMusicContext.Provider>
  );
}

interface BackgroundMusicPanelProps {
  onClose?: () => void;
  english?: boolean;
}

export function BackgroundMusicPanel({ onClose, english = false }: BackgroundMusicPanelProps) {
  const {
    tracks,
    trackIndex,
    currentTrack,
    isPlaying,
    muted,
    volume,
    repeatOne,
    togglePlay,
    toggleMute,
    setVolume,
    stepVolume,
    selectTrack,
    nextTrack,
    prevTrack,
    toggleRepeatOne,
  } = useBackgroundMusic();

  const effectivePercent = muted ? 0 : Math.round(volume * 100);

  return (
    <div className="w-full rounded-2xl border border-white/15 bg-slate-900/95 p-3.5 text-white shadow-2xl backdrop-blur-md">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              muted || !isPlaying
                ? 'bg-slate-800 text-slate-400'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            <Music className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-extrabold tracking-tight text-white">
              {english ? 'Background Music' : 'Musik Latar Game'}
            </div>
            <div className="truncate text-[10px] text-slate-300">
              {muted
                ? english
                  ? 'Muted'
                  : 'Sedang MUTE (hening)'
                : isPlaying
                  ? currentTrack.title
                  : english
                    ? 'Paused · tap Play'
                    : 'Jeda · tekan Putar'}
            </div>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={english ? 'Close music panel' : 'Tutup panel musik'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Transport Controls */}
      <div className="mt-3 flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={prevTrack}
          title={english ? 'Previous track' : 'Lagu sebelumnya'}
          aria-label={english ? 'Previous track' : 'Lagu sebelumnya'}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-slate-800/80 text-white hover:bg-slate-700 cursor-pointer"
        >
          <SkipBack className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={togglePlay}
          className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-extrabold text-slate-950 shadow-sm hover:bg-emerald-400 cursor-pointer"
        >
          {isPlaying && !muted ? (
            <>
              <Pause className="h-4 w-4 fill-current" />
              <span>{english ? 'Pause' : 'Jeda'}</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-current" />
              <span>{english ? 'Play' : 'Putar'}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={nextTrack}
          title={english ? 'Next track' : 'Lagu berikutnya'}
          aria-label={english ? 'Next track' : 'Lagu berikutnya'}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-slate-800/80 text-white hover:bg-slate-700 cursor-pointer"
        >
          <SkipForward className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={toggleRepeatOne}
          title={
            repeatOne
              ? english
                ? 'Repeat single track'
                : 'Ulangi 1 lagu ini'
              : english
                ? 'Auto-play all 5 tracks'
                : 'Ganti otomatis 5 lagu'
          }
          aria-label={english ? 'Toggle repeat mode' : 'Ubah mode ulangi lagu'}
          className={`flex h-9 w-9 items-center justify-center rounded-xl border cursor-pointer transition-colors ${
            repeatOne
              ? 'border-yellow-300/60 bg-yellow-400/20 text-yellow-200'
              : 'border-white/10 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
          }`}
        >
          {repeatOne ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
        </button>
      </div>

      {/* Volume + Mute Controls */}
      <div className="mt-3 rounded-xl border border-white/10 bg-slate-800/70 p-2.5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-bold text-slate-200 tabular-nums">
            Volume: <span className="text-emerald-300">{effectivePercent}%</span>
          </span>
          <button
            type="button"
            onClick={toggleMute}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-extrabold cursor-pointer transition-colors ${
              muted
                ? 'bg-rose-500 text-white hover:bg-rose-400'
                : 'bg-slate-700 text-slate-100 hover:bg-slate-600'
            }`}
          >
            {muted ? (
              <>
                <VolumeX className="h-3.5 w-3.5" />
                <span>{english ? 'UNMUTE' : 'Aktifkan'}</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
                <span>MUTE</span>
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => stepVolume(-0.1)}
            title={english ? 'Decrease volume' : 'Perkecil volume'}
            aria-label={english ? 'Decrease volume' : 'Perkecil volume'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-900/80 text-white hover:bg-slate-700 cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={effectivePercent}
            aria-label={english ? 'Background music volume' : 'Volume musik latar'}
            onChange={(e) => setVolume(Number(e.target.value) / 100)}
            className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-slate-700 accent-emerald-400"
          />

          <button
            type="button"
            onClick={() => stepVolume(0.1)}
            title={english ? 'Increase volume' : 'Perbesar volume'}
            aria-label={english ? 'Increase volume' : 'Perbesar volume'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-900/80 text-white hover:bg-slate-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Track List */}
      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <span>{english ? 'Choose Track (5)' : 'Pilih Musik Latar (5)'}</span>
          <span>
            {repeatOne
              ? english
                ? 'Loop 1'
                : 'Ulang 1'
              : english
                ? 'Auto Next'
                : 'Otomatis'}
          </span>
        </div>
        <div className="max-h-48 space-y-1 overflow-y-auto pr-0.5">
          {tracks.map((track, idx) => {
            const active = idx === trackIndex;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => selectTrack(idx)}
                className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-400/60 bg-emerald-500/15 text-white'
                    : 'border-white/5 bg-slate-800/50 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-extrabold tabular-nums ${
                    active
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-slate-700/80 text-slate-300'
                  }`}
                >
                  {active && isPlaying && !muted ? '♪' : idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold leading-tight">{track.title}</div>
                  <div className="truncate text-[10px] text-slate-400">{track.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Compact floating music toggle shown on screens outside GamePlayView
 * (Landing Page, Login, Avatar Creator, Dashboards) so players can always
 * control or mute background music.
 */
export function BackgroundMusicFloatingControl() {
  const { isPlaying, muted, toggleMute, currentTrack } = useBackgroundMusic();
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed bottom-4 left-4 z-40 flex flex-col items-start gap-2">
      {open && (
        <div className="w-[min(300px,calc(100vw-2rem))]">
          <BackgroundMusicPanel onClose={() => setOpen(false)} />
        </div>
      )}
      <div className="flex items-center gap-1 rounded-full border border-white/20 bg-slate-900/90 p-1 text-white shadow-xl backdrop-blur-md">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold hover:bg-white/10 cursor-pointer"
          title="Pengaturan Musik Latar (5 lagu & volume)"
        >
          <Music
            className={`h-3.5 w-3.5 shrink-0 ${
              muted ? 'text-rose-300' : isPlaying ? 'text-emerald-300 animate-pulse' : 'text-slate-300'
            }`}
          />
          <span className="max-w-[130px] truncate hidden sm:inline">
            {muted ? 'Musik MUTE' : currentTrack.title}
          </span>
          <span className="sm:hidden">{muted ? 'MUTE' : 'Musik'}</span>
        </button>
        <button
          type="button"
          onClick={toggleMute}
          title={muted ? 'Aktifkan musik latar' : 'MUTE musik latar'}
          aria-label={muted ? 'Aktifkan musik latar' : 'MUTE musik latar'}
          className={`flex h-7 w-7 items-center justify-center rounded-full cursor-pointer transition-colors ${
            muted
              ? 'bg-rose-500 text-white hover:bg-rose-400'
              : 'bg-white/10 text-emerald-300 hover:bg-white/20'
          }`}
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
}
