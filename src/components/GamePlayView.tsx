import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, query, Timestamp, where } from 'firebase/firestore';
import {
  Award,
  Bell,
  BookOpen,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDot,
  ClipboardCheck,
  Clock,
  Coins,
  Compass,
  Fish,
  Flag,
  Gamepad2,
  GraduationCap,
  Heart,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  MapPin,
  Maximize2,
  Minimize2,
  MoreVertical,
  Music,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Smile,
  Sparkles,
  Store,
  Timer,
  Trash2,
  Trees,
  Trophy,
  UserCog,
  Users,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import type {
  InteractiveHotspot,
  IslandRadarSnapshot,
  VehicleType,
} from '../babylon/islandScenes';
import { getMazeLayoutForIsland } from '../babylon/mazeLayouts';
import { getIslandSpecialFacilityBadges } from '../babylon/newLandmarks';
import { apiFetch, getActiveToken, setAuthToken } from '../lib/api';
import {
  auth,
  db,
  ensureAnonymousFirebaseSession,
  FIREBASE_PROJECT_ID,
  googleAuthProvider,
  hasFirebaseMpAuth,
} from '../lib/firebase';
import {
  computeStableSlotId,
  deleteMpPresence,
  fetchMpIslandDirectory,
  FIRESTORE_MP_MAX_PLAYERS,
  type IslandDirectoryPlayer,
  loadFirestorePlayerSave,
  saveFirestorePlayerSave,
  subscribeAllIslandsDirectory,
  subscribeIslandPresence,
  writeMpPresence,
} from '../lib/firestoreMultiplayer';
import {
  computeWaDispatchKey,
  isRevokedLegacyTappiTimestamp,
  isTappiLegacyRevokedAccount,
  isValidSlqCodeFormat,
  TAPPI_REVOKED_REPORT_IDS,
} from '../lib/qris';
import type {
  HabitCompletionInfo,
  IslandInfo,
  LeaderboardEntry,
  QuestInfo,
  QuestProgressInfo,
  RewardItem,
  RoomPlayer,
  RoomSuggestion,
  SchoolInfo,
  UserProfile,
} from '../types/game';
import {
  formatClockNow,
  getCurrentHabitScheduleSlot,
  playGentleAlarmChime,
  type DailyScheduleSlot,
} from '../utils/habitAlarms';
import { playSuccessSound } from '../utils/soundEffects';
import { AlarmSettingsModal } from './AlarmSettingsModal';
import { BabylonWorldCanvas } from './BabylonWorldCanvas';
import { BackgroundMusicPanel, useBackgroundMusic } from './BackgroundMusicProvider';
import { BoatRaceModal } from './BoatRaceModal';
import { CivicBuildingQuizModal, type CivicStationType } from './CivicBuildingQuizModal';
import { EnglishVillageModal } from './EnglishVillageModal';
import { ExplorerShopModal } from './ExplorerShopModal';
import {
  ObservatoryModal,
  PlaygroundModal,
  ReadingCornerModal,
  SportsHallModal,
  ZooModal,
} from './FacilityModals';
import { FishingGameModal } from './FishingGameModal';
import { HabitsModal } from './HabitsModal';
import { HospitalModal } from './HospitalModal';
import { PWAInstallButton } from './PWAInstallUI';
import { IslandMinimap } from './IslandMinimap';
import { KiteGameModal } from './KiteGameModal';
import { SMILE_LOGO_SRC } from './LandingPage';
import { MarbleGameModal } from './MarbleGameModal';
import { MathChallengeModal } from './MathChallengeModal';
import { PuzzleHomeworkModal } from './PuzzleHomeworkModal';
import { QrisUnlockModal } from './QrisUnlockModal';
import { QuizModal } from './QuizModal';
import { SmartMarketModal } from './SmartMarketModal';
import { TowerClimbModal } from './TowerClimbModal';
import { TrashCleanupModal, type CarriedTrashItem } from './TrashCleanupModal';
import { TuanGuruModal } from './TuanGuruModal';
import { VehicleRaceModal, type RaceVehicleType } from './VehicleRaceModal';

interface GamePlayViewProps {
  user: UserProfile;
  school: SchoolInfo | null;
  onUserUpdated: (user: UserProfile) => void;
  onOpenAvatar: () => void;
  onOpenTeacherDashboard: () => void;
  onOpenAdminDashboard: () => void;
  onLogout: () => void;
}

const MODERATED_EMOTES = [
  { id: 'hi', label: 'Hai!' },
  { id: 'lets_learn', label: 'Ayo Belajar!' },
  { id: 'great_job', label: 'Hebat!' },
  { id: 'need_help', label: 'Bantu Aku' },
  { id: 'follow_me', label: 'Ikuti Aku' },
  { id: 'wave', label: 'Salam' },
  { id: 'cheer', label: 'Semangat!' },
  { id: 'think', label: 'Berpikir...' },
];

const MODERATED_EMOTES_ENG: Record<string, string> = {
  hi: 'Hi!',
  lets_learn: "Let's Learn!",
  great_job: 'Great Job!',
  need_help: 'Help Me',
  follow_me: 'Follow Me',
  wave: 'Wave',
  cheer: 'Cheer Up!',
  think: 'Thinking...',
};

const ARCHIPELAGO_TABS = [
  { slug: 'english-island', label: 'Kampung Inggris', minLevel: 1 },
  { slug: 'smile-central', label: 'Lv.1 Central', minLevel: 1 },
  { slug: 'literacy-island', label: 'Lv.2 Literacy', minLevel: 2 },
  { slug: 'numeracy-island', label: 'Lv.2 Numeracy', minLevel: 2 },
  { slug: 'hots-island', label: 'Lv.3 HOTS', minLevel: 3 },
  { slug: 'life-skill-island', label: 'Lv.4 Life Skill', minLevel: 4 },
  { slug: 'harmony-island', label: 'Lv.5 Harmoni', minLevel: 5 },
  { slug: 'master-island', label: 'Lv.6 Master', minLevel: 6 },
  { slug: 'innovation-island', label: 'Lv.7 Inovasi', minLevel: 7 },
  { slug: 'summit-island', label: 'Lv.8 Summit', minLevel: 8 },
  { slug: 'bonus-sky-arena', label: 'Lv.9 Bonus Sirkuit', minLevel: 9 },
  { slug: 'bonus-galaxy-festival', label: 'Lv.10 Bonus Festival', minLevel: 10 },
];

const PROGRESSION_TABS = ARCHIPELAGO_TABS.filter((t) => t.slug !== 'english-island');

const REQUIRED_ISLAND_STATIONS: { kind: string; label: string }[] = [
  { kind: 'habit', label: 'Pos 7 Kebiasaan' },
  { kind: 'math', label: 'Hitung Cepat' },
  { kind: 'library', label: 'Perpustakaan' },
  { kind: 'hospital', label: 'Rumah Sakit' },
  { kind: 'police', label: 'Kantor Polisi' },
  { kind: 'fire', label: 'Pos Damkar' },
  { kind: 'uks', label: 'UKS' },
  { kind: 'pmr', label: 'PMR' },
  { kind: 'pramuka', label: 'Pramuka' },
  { kind: 'market', label: 'Pasar Cerdas' },
  { kind: 'english_village', label: 'Kampung Inggris' },
  { kind: 'lighthouse', label: 'Mercusuar' },
  { kind: 'tall_building', label: 'Gedung 5 Lantai' },
  { kind: 'fishing', label: 'Memancing' },
  { kind: 'boat_race', label: 'Balap Perahu' },
  { kind: 'kite', label: 'Layang-Layang' },
  { kind: 'marble', label: 'Kelereng' },
  { kind: 'trash_bin', label: 'Pemilah Sampah' },
  { kind: 'maze_finish', label: 'Taman Labirin' },
];

const STATION_META_BY_KIND = new Map(REQUIRED_ISLAND_STATIONS.map((s) => [s.kind, s]));

// Curated core challenges per level (5 at lower levels, scaling gently to 8 at peak Lv.10).
// All other stations remain freely playable as bonus activities for extra XP & coins.
const ISLAND_CORE_STATION_KINDS: Record<string, string[]> = {
  'english-island': ['english_village', 'library', 'kite', 'habit'],
  'smile-central': ['habit', 'math', 'hospital', 'fishing', 'trash_bin'],
  'literacy-island': ['library', 'habit', 'english_village', 'maze_finish', 'kite'],
  'numeracy-island': ['math', 'market', 'lighthouse', 'marble', 'trash_bin'],
  'hots-island': ['library', 'math', 'uks', 'tall_building', 'boat_race'],
  'life-skill-island': ['market', 'police', 'fire', 'pmr', 'trash_bin', 'fishing'],
  'harmony-island': ['pramuka', 'hospital', 'habit', 'english_village', 'maze_finish', 'kite'],
  'master-island': ['math', 'library', 'tall_building', 'lighthouse', 'boat_race', 'marble'],
  'innovation-island': ['market', 'english_village', 'fire', 'pramuka', 'tall_building', 'maze_finish'],
  'summit-island': ['habit', 'math', 'library', 'police', 'tall_building', 'lighthouse', 'boat_race'],
  'bonus-sky-arena': ['boat_race', 'kite', 'marble', 'fishing', 'maze_finish', 'lighthouse', 'tall_building'],
  'bonus-galaxy-festival': [
    'habit',
    'math',
    'library',
    'market',
    'english_village',
    'hospital',
    'tall_building',
    'maze_finish',
  ],
};

function getCoreStationsForIsland(slug: string): { kind: string; label: string }[] {
  const kinds = ISLAND_CORE_STATION_KINDS[slug] || ISLAND_CORE_STATION_KINDS['smile-central'];
  return kinds
    .map((k) => STATION_META_BY_KIND.get(k))
    .filter((item): item is { kind: string; label: string } => Boolean(item));
}

export function GamePlayView({
  user,
  school,
  onUserUpdated,
  onOpenAvatar,
  onOpenTeacherDashboard,
  onOpenAdminDashboard,
  onLogout,
}: GamePlayViewProps) {
  const [islandSlug, setIslandSlug] = useState<string>(() => {
    let startSlug = user.currentIsland || 'smile-central';
    if (user.id === 0 && startSlug === 'smile-central') {
      try {
        const saved = localStorage.getItem(`smile_last_island_${user.uid || user.id}`);
        if (saved) startSlug = saved;
      } catch {
        // ignore storage restrictions
      }
    }
    const tab = ARCHIPELAGO_TABS.find((t) => t.slug === startSlug);
    if (
      startSlug !== 'english-island' &&
      tab &&
      tab.minLevel >= 4 &&
      !user.premiumUnlocked &&
      user.role !== 'admin'
    ) {
      return 'smile-central';
    }
    return startSlug;
  });
  const [islands, setIslands] = useState<IslandInfo[]>([]);
  const [quests, setQuests] = useState<QuestInfo[]>([]);
  const [progress, setProgress] = useState<QuestProgressInfo[]>([]);
  const [habitCompletions, setHabitCompletions] = useState<HabitCompletionInfo[]>([]);
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  // Multiplayer WebSocket / Firestore / HTTP state
  const wsRef = useRef<WebSocket | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsMyUserId, setWsMyUserId] = useState<number | null>(null);
  const [mpMode, setMpMode] = useState<'none' | 'ws' | 'http' | 'firestore'>('none');
  const mpModeRef = useRef<'none' | 'ws' | 'http' | 'firestore'>('none');
  mpModeRef.current = mpMode;
  const fsEmoteRef = useRef<{ id: string; atMs: number }>({ id: '', atMs: 0 });
  const fsTriggerSyncRef = useRef<((force?: boolean) => void) | null>(null);
  const seenFsEmoteAtRef = useRef<Map<number, number>>(new Map());
  const lastLocalPoseRef = useRef<{
    x: number;
    y: number;
    z: number;
    ry: number;
    animState: 'idle' | 'walk' | 'run' | 'jump';
  }>({ x: 0, y: 0.5, z: 10, ry: 0, animState: 'idle' });
  const httpSyncTriggerRef = useRef<(() => void) | null>(null);
  const [roomId, setRoomId] = useState('smile-central-1');
  const [maxPlayers, setMaxPlayers] = useState(20);
  const maxPlayersRef = useRef(20);
  maxPlayersRef.current = maxPlayers;
  const [remotePlayers, setRemotePlayers] = useState<RoomPlayer[]>([]);
  const [islandCounts, setIslandCounts] = useState<Record<string, number>>({});
  const [islandPlayers, setIslandPlayers] = useState<Record<string, IslandDirectoryPlayer[]>>({});
  const [mpPresenceError, setMpPresenceError] = useState<string | null>(null);
  const seenPeerIdsRef = useRef<Set<number>>(new Set());
  const [recentJoinBanner, setRecentJoinBanner] = useState<{
    name: string;
    count: number;
  } | null>(null);
  const recentJoinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [top3Collapsed, setTop3Collapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768 || window.innerHeight <= 520;
  });
  const [roomFullModal, setRoomFullModal] = useState<{
    requestedSlug: string;
    redirectSlug: string | null;
    maxPlayers: number;
    suggestions: RoomSuggestion[];
  } | null>(null);
  const islandSlugRef = useRef(islandSlug);
  islandSlugRef.current = islandSlug;
  const prevIslandRef = useRef(islandSlug);
  const [mpAuthBusy, setMpAuthBusy] = useState(false);
  const [fbAuthUid, setFbAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [latestEmote, setLatestEmote] = useState<{ userId: number; text: string; seq: number } | null>(null);
  const emoteSeqRef = useRef(0);

  const getIslandLabel = useCallback((slug?: string | null): string => {
    if (!slug) return 'Lv.1 Central';
    return ARCHIPELAGO_TABS.find((t) => t.slug === slug)?.label || slug;
  }, []);

  // Interaction & UI modals
  const [nearbyHotspot, setNearbyHotspot] = useState<InteractiveHotspot | null>(null);
  const [activeQuestId, setActiveQuestId] = useState<number | null>(null);
  const [showHabitsModal, setShowHabitsModal] = useState(false);
  const [habitsAutoPick, setHabitsAutoPick] = useState(false);
  const [initialHabitCode, setInitialHabitCode] = useState<string | null>(null);
  const [showMathModal, setShowMathModal] = useState(false);
  const [showAlarmSettings, setShowAlarmSettings] = useState(false);
  const [showHospitalModal, setShowHospitalModal] = useState(false);
  const [showPuzzleHomeworkModal, setShowPuzzleHomeworkModal] = useState(false);
  const [showTrashModal, setShowTrashModal] = useState(false);
  const [showTuanGuruModal, setShowTuanGuruModal] = useState(false);
  const [showRaceModal, setShowRaceModal] = useState(false);
  const [showFishingModal, setShowFishingModal] = useState(false);
  const [showTowerClimbModal, setShowTowerClimbModal] = useState(false);
  const [showMarketModal, setShowMarketModal] = useState(false);
  const [showBoatRaceModal, setShowBoatRaceModal] = useState(false);
  const [showEnglishVillageModal, setShowEnglishVillageModal] = useState(false);
  const [showShopModal, setShowShopModal] = useState(false);
  const [showKiteModal, setShowKiteModal] = useState(false);
  const [showMarbleModal, setShowMarbleModal] = useState(false);
  const [showPlaygroundModal, setShowPlaygroundModal] = useState(false);
  const [showReadingCornerModal, setShowReadingCornerModal] = useState(false);
  const [showObservatoryModal, setShowObservatoryModal] = useState(false);
  const [showZooModal, setShowZooModal] = useState(false);
  const [showSportsHallModal, setShowSportsHallModal] = useState(false);
  const [showQrisModal, setShowQrisModal] = useState(false);
  const [incomingAdminCode, setIncomingAdminCode] = useState<string | null>(null);
  const lastToastedCodeRef = useRef<string>('');
  const [adminPendingVerifications, setAdminPendingVerifications] = useState<
    Array<{ id: string; senderName: string; uniqueNominal: number }>
  >([]);
  const prevAdminPendingRef = useRef<number>(0);
  const hadFsUnlockRef = useRef<boolean>(false);
  const userRef = useRef<UserProfile>(user);
  userRef.current = user;
  const [qrisTargetLabel, setQrisTargetLabel] = useState<string | undefined>(undefined);
  const [pendingShortcutSlug, setPendingShortcutSlug] = useState<string | null>(null);
  const [shortcutPrompt, setShortcutPrompt] = useState<{
    slug: string;
    label: string;
    minLevel: number;
    blockerSlug: string;
    blockerName: string;
    questsDone: number;
    questsTotal: number;
    stationsDone: number;
    stationsTotal: number;
  } | null>(null);
  const [tuanGuruFound, setTuanGuruFound] = useState(false);
  const [carriedTrash, setCarriedTrash] = useState<CarriedTrashItem[]>([]);
  const [resetTrashSignal, setResetTrashSignal] = useState(0);
  const [resetMazeSignal, setResetMazeSignal] = useState(0);
  const [teleportCommand, setTeleportCommand] = useState<{
    target: 'tall_building' | 'maze';
    seq: number;
  } | null>(null);
  const [mazeState, setMazeState] = useState<{
    active: boolean;
    islandSlug: string;
    startedAtMs: number;
    coins: number;
  } | null>(null);
  const [mazeShowHint, setMazeShowHint] = useState(false);
  const [mazeResult, setMazeResult] = useState<{
    durationSec: number;
    coinsCollected: number;
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);
  const mazeSubmittingRef = useRef(false);
  const [civicInfoPanel, setCivicInfoPanel] = useState<CivicStationType | null>(null);
  const [activeVehicle, setActiveVehicle] = useState<{
    id: string;
    label: string;
    vehicleType: VehicleType;
  } | null>(null);
  const [dismountSignal, setDismountSignal] = useState(0);
  const [respawnSignal, setRespawnSignal] = useState(0);
  const [interactSignal, setInteractSignal] = useState(0);
  const [savingExit, setSavingExit] = useState(false);
  const [activePanel, setActivePanel] = useState<
    null | 'quests' | 'party' | 'leaderboard' | 'board' | 'islands' | 'minigames'
  >(null);
  const [toast, setToast] = useState<string | null>(null);
  const [displayHearts, setDisplayHearts] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(`smile_hearts_${user.uid || user.id}`);
      const parsed = saved ? Number(saved) : NaN;
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    } catch {
      // ignore
    }
    return user.hearts ?? 5;
  });
  const [hudMenuOpen, setHudMenuOpen] = useState(false);
  const [musicMenuOpen, setMusicMenuOpen] = useState(false);
  const { isPlaying: bgmPlaying, muted: bgmMuted } = useBackgroundMusic();
  const [isCompactLandscape, setIsCompactLandscape] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight <= 520 && window.innerWidth > window.innerHeight;
  });
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        try {
          screen.orientation?.unlock?.();
        } catch {
          // ignore
        }
      } else if (rootEl.requestFullscreen) {
        await rootEl.requestFullscreen();
        try {
          const orient = screen.orientation as ScreenOrientation & {
            lock?: (o: string) => Promise<void>;
          };
          if (window.innerWidth < 900 && orient?.lock) {
            await orient.lock('landscape');
          }
        } catch {
          // orientation lock optional
        }
      } else if (rootEl.webkitRequestFullscreen) {
        await rootEl.webkitRequestFullscreen();
      } else {
        showToast(
          islandSlug === 'english-island'
            ? 'On iPhone/Safari: tap Share → Add to Home Screen for fullscreen!'
            : 'Di iPhone/Safari: tekan Bagikan → Tambah ke Layar Utama untuk layar penuh!',
        );
      }
    } catch {
      showToast(
        islandSlug === 'english-island'
          ? 'Fullscreen blocked by browser. Try rotating your phone sideways!'
          : 'Layar penuh dibatasi browser. Coba putar ponsel miring (landscape)!',
      );
    }
  }, [islandSlug]);

  // Real-time island clock & automatic daily 7 Kebiasaan schedule
  const [now, setNow] = useState<Date>(() => new Date());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [lowGraphics, setLowGraphics] = useState<boolean>(() => {
    try {
      return localStorage.getItem('smile_low_graphics') === '1';
    } catch {
      return false;
    }
  });
  const toggleLowGraphics = () => {
    setLowGraphics((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('smile_low_graphics', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [hornSignal, setHornSignal] = useState(0);
  const [radarSnapshot, setRadarSnapshot] = useState<IslandRadarSnapshot | null>(null);
  const [serverStationsByIsland, setServerStationsByIsland] = useState<Record<string, string[]>>({});
  const readLocalStations = useCallback(
    (slug: string): string[] => {
      try {
        const primaryRaw = localStorage.getItem(
          `smile_completed_${user.uid || user.id}_${slug}`,
        );
        const legacyRaw = localStorage.getItem(`smile_completed_${user.id}_${slug}`);
        const a = primaryRaw ? JSON.parse(primaryRaw) : [];
        const b = legacyRaw ? JSON.parse(legacyRaw) : [];
        return Array.from(
          new Set([
            ...(Array.isArray(a) ? a : []),
            ...(Array.isArray(b) ? b : []),
          ]),
        );
      } catch {
        return [];
      }
    },
    [user.id, user.uid],
  );
  const [completedStations, setCompletedStations] = useState<string[]>(() => {
    try {
      const start = user.currentIsland || 'smile-central';
      const primaryRaw = localStorage.getItem(`smile_completed_${user.uid || user.id}_${start}`);
      const legacyRaw = localStorage.getItem(`smile_completed_${user.id}_${start}`);
      const a = primaryRaw ? JSON.parse(primaryRaw) : [];
      const b = legacyRaw ? JSON.parse(legacyRaw) : [];
      return Array.from(
        new Set([
          ...(Array.isArray(a) ? a : []),
          ...(Array.isArray(b) ? b : []),
        ]),
      );
    } catch {
      return [];
    }
  });
  const [activeScheduleReminder, setActiveScheduleReminder] = useState<DailyScheduleSlot | null>(
    null,
  );
  const lastNotifiedSlotKeyRef = useRef<string>(
    `${new Date().toISOString().slice(0, 10)}_${getCurrentHabitScheduleSlot(new Date()).id}`,
  );

  useEffect(() => {
    const localList = readLocalStations(islandSlug);
    const srvList = Array.isArray(serverStationsByIsland[islandSlug])
      ? serverStationsByIsland[islandSlug]
      : [];
    setCompletedStations(Array.from(new Set([...localList, ...srvList])));
  }, [islandSlug, readLocalStations, serverStationsByIsland]);

  // Sync non-SQL fallback progress with Firestore player_saves/{uid} (Google & Anonymous sessions)
  const fsSaveLoadedUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (user.id > 0) return;
    let active = true;
    const syncInitial = async () => {
      await auth.authStateReady().catch(() => {});
      if (!hasFirebaseMpAuth(auth.currentUser)) {
        await ensureAnonymousFirebaseSession();
      }
      const fbU = auth.currentUser;
      if (!active || !hasFirebaseMpAuth(fbU) || !fbU) return;
      if (fsSaveLoadedUidRef.current === fbU.uid) return;
      fsSaveLoadedUidRef.current = fbU.uid;
      const saved = await loadFirestorePlayerSave();
      if (!active || !saved) return;
      if (saved.completedStationsByIsland) {
        setServerStationsByIsland((prev) => {
          const merged = { ...prev };
          for (const [slug, arr] of Object.entries(saved.completedStationsByIsland || {})) {
            merged[slug] = Array.from(new Set([...(merged[slug] || []), ...(arr || [])]));
          }
          return merged;
        });
      }
      const cur = userRef.current;
      const savedXp = typeof saved.xp === 'number' ? saved.xp : cur.xp;
      const shouldMerge =
        savedXp > cur.xp ||
        (savedXp === cur.xp &&
          ((typeof saved.coins === 'number' && saved.coins > cur.coins) ||
            (typeof saved.hearts === 'number' && saved.hearts !== cur.hearts) ||
            (saved.collectedKeys?.length ?? 0) > (cur.collectedKeys?.length ?? 0) ||
            (saved.badges?.length ?? 0) > (cur.badges?.length ?? 0) ||
            Boolean(saved.avatarConfig && !cur.avatarConfig)));
      if (shouldMerge) {
        onUserUpdated({
          ...cur,
          xp: Math.max(cur.xp, savedXp),
          coins: typeof saved.coins === 'number' ? Math.max(cur.coins, saved.coins) : cur.coins,
          level: typeof saved.level === 'number' ? Math.max(cur.level, saved.level) : cur.level,
          hearts: typeof saved.hearts === 'number' ? saved.hearts : cur.hearts,
          collectedKeys: saved.collectedKeys?.length ? saved.collectedKeys : cur.collectedKeys,
          badges: saved.badges?.length ? saved.badges : cur.badges,
          avatarConfig: cur.avatarConfig ?? saved.avatarConfig ?? null,
          unlockedAccessories: saved.unlockedAccessories?.length
            ? Array.from(new Set([...cur.unlockedAccessories, ...saved.unlockedAccessories]))
            : cur.unlockedAccessories,
        });
      }
    };
    void syncInitial();
    return () => {
      active = false;
    };
  }, [user.id, onUserUpdated]);

  useEffect(() => {
    if (user.id > 0) return;
    const timer = setTimeout(() => {
      if (!hasFirebaseMpAuth(auth.currentUser)) return;
      void saveFirestorePlayerSave(user, serverStationsByIsland);
    }, 2000);
    return () => clearTimeout(timer);
  }, [user, serverStationsByIsland]);

  // Sync precise 0.5-step hearts from backend for authenticated SQL players
  useEffect(() => {
    if (user.id <= 0) return;
    let active = true;
    apiFetch<{ hearts: number; maxHearts: number }>('/api/me/hearts/state')
      .then((res) => {
        if (!active) return;
        if (typeof res?.hearts === 'number' && Number.isFinite(res.hearts)) {
          setDisplayHearts(res.hearts);
          try {
            localStorage.setItem(`smile_hearts_${user.uid || user.id}`, String(res.hearts));
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        // fallback to user.hearts
      });
    return () => {
      active = false;
    };
  }, [user.id, user.uid]);

  // Real-time sync for Firestore user_unlocks (unlocks OR revokes immediately across devices)
  useEffect(() => {
    let active = true;
    let unsubUnlock = () => {};

    const watchUnlock = (uid: string | null) => {
      unsubUnlock();
      if (!uid) return;
      unsubUnlock = onSnapshot(
        doc(db, 'user_unlocks', uid),
        (snap) => {
          if (!active) return;
          const curUser = userRef.current;
          const rawData = snap.exists() ? snap.data() : null;
          const activatedRaw = rawData?.activatedAt;
          const activatedAtMs =
            activatedRaw instanceof Timestamp
              ? activatedRaw.toMillis()
              : typeof activatedRaw === 'number'
                ? activatedRaw
                : 0;
          const isRevokedLegacy =
            Boolean(rawData) &&
            isTappiLegacyRevokedAccount(uid, String(rawData?.email || curUser.email || '')) &&
            isRevokedLegacyTappiTimestamp(activatedAtMs);

          if (snap.exists() && rawData?.premiumLevelUnlocked === true && !isRevokedLegacy) {
            hadFsUnlockRef.current = true;
            const activatedCode = String(rawData?.activatedCode || '').trim().toUpperCase();
            if (!curUser.premiumUnlocked) {
              onUserUpdated({
                ...curUser,
                premiumUnlocked: true,
                unlockedAccessories: Array.from(
                  new Set([
                    ...(curUser.unlockedAccessories || ['none', 'backpack', 'glasses']),
                    'premium:level_4_10',
                  ]),
                ),
              });
              if (activatedCode) {
                void apiFetch('/api/qris/sync-unlock', {
                  method: 'POST',
                  body: JSON.stringify({ code: activatedCode }),
                }).catch(() => {});
              }
            }
          } else if (curUser.premiumUnlocked && (hadFsUnlockRef.current || curUser.id === 0 || isRevokedLegacy)) {
            hadFsUnlockRef.current = false;
            lastToastedCodeRef.current = '';
            setIncomingAdminCode(null);
            onUserUpdated({
              ...curUser,
              premiumUnlocked: false,
              unlockedAccessories: (curUser.unlockedAccessories || []).filter(
                (acc) => acc !== 'premium:level_4_10',
              ),
            });
            setToast(
              'Aktivasi akses penuh akun Anda telah dibatalkan oleh Admin. Silakan ajukan verifikasi ulang di menu Top-Up.',
            );
          }
        },
        () => {},
      );
    };

    if (auth.currentUser) {
      watchUnlock(auth.currentUser.uid);
    }
    const unsubAuth = onAuthStateChanged(auth, (fbU) => {
      watchUnlock(fbU?.uid || null);
    });
    return () => {
      active = false;
      unsubAuth();
      unsubUnlock();
    };
  }, [onUserUpdated]);

  // Real-time listener for incoming Admin-approved Top-Up codes so players see them even outside the modal
  useEffect(() => {
    if (user.premiumUnlocked) {
      setIncomingAdminCode(null);
      lastToastedCodeRef.current = '';
      return;
    }
    let unsubUid = () => {};
    let unsubEmail = () => {};
    let unsubWa = () => {};
    let activeListener = true;
    let latestPendingCreatedMs = 0;
    const isTappiAccount = isTappiLegacyRevokedAccount(
      auth.currentUser?.uid || user.uid,
      auth.currentUser?.email || user.email,
    );
    const handleSnap = (docs: Array<{ id?: string; data: () => Record<string, unknown> }>) => {
      const filtered = docs.filter((d) => {
        if (d.id && TAPPI_REVOKED_REPORT_IDS.has(d.id)) return false;
        const raw = d.data();
        const createdRaw = raw.createdAt;
        const createdMs =
          createdRaw instanceof Timestamp ? createdRaw.toMillis() : Number(createdRaw || 0);
        if (
          isTappiLegacyRevokedAccount(String(raw.uid || ''), String(raw.senderEmail || '')) &&
          isRevokedLegacyTappiTimestamp(createdMs)
        ) {
          return false;
        }
        return true;
      });
      const sorted = [...filtered].sort((a, b) => {
        const aRaw = a.data().createdAt;
        const bRaw = b.data().createdAt;
        const aMs = aRaw instanceof Timestamp ? aRaw.toMillis() : Number(aRaw || 0);
        const bMs = bRaw instanceof Timestamp ? bRaw.toMillis() : Number(bRaw || 0);
        return bMs - aMs;
      });
      const newestDoc = sorted[0];
      if (newestDoc?.data().status === 'pending') {
        const pRaw = newestDoc.data().createdAt;
        latestPendingCreatedMs =
          pRaw instanceof Timestamp ? pRaw.toMillis() : Number(pRaw || Date.now());
        setIncomingAdminCode(null);
        lastToastedCodeRef.current = '';
        return;
      }
      latestPendingCreatedMs = 0;
      const readyDoc = sorted.find((d) => {
        const raw = d.data();
        return raw.status === 'ready_to_send' && typeof raw.assignedCode === 'string' && raw.assignedCode.trim().length >= 8;
      });
      if (readyDoc) {
        const code = String(readyDoc.data().assignedCode || '').trim().toUpperCase();
        setIncomingAdminCode(code);
        if (lastToastedCodeRef.current !== code) {
          lastToastedCodeRef.current = code;
          setToast(
            `Verifikasi Admin berhasil! Kode (${code}) sudah masuk otomatis — klik "Kode Masuk! Aktifkan" di atas.`,
          );
        }
      } else if (sorted.length === 0) {
        setIncomingAdminCode(null);
        lastToastedCodeRef.current = '';
      }
    };

    const subscribeUser = (uid: string, email: string | null) => {
      unsubUid();
      unsubEmail();
      unsubUid = onSnapshot(
        query(collection(db, 'topup_reports'), where('uid', '==', uid)),
        (snap) => handleSnap(snap.docs),
        () => {},
      );
      const cleanEmail = (email || '').trim().toLowerCase();
      if (cleanEmail) {
        unsubEmail = onSnapshot(
          query(collection(db, 'topup_reports'), where('senderEmail', '==', cleanEmail)),
          (snap) => handleSnap(snap.docs),
          () => {},
        );
      }
    };

    try {
      const savedWa = localStorage.getItem(`smile_topup_wa_${String(user.id || user.uid || 'guest')}`) || '';
      if (savedWa.replace(/\D/g, '').length >= 8) {
        void computeWaDispatchKey(savedWa).then((waKey) => {
          if (!activeListener || !waKey) return;
          unsubWa = onSnapshot(
            doc(db, 'wa_dispatches', waKey),
            async (snap) => {
              if (!activeListener || !snap.exists()) return;
              const data = snap.data();
              const updRaw = data.updatedAt;
              const updMs = updRaw instanceof Timestamp ? updRaw.toMillis() : Number(updRaw || 0);
              if (isTappiAccount && isRevokedLegacyTappiTimestamp(updMs)) {
                setIncomingAdminCode(null);
                return;
              }
              if (latestPendingCreatedMs > 0 && updMs > 0 && updMs < latestPendingCreatedMs) {
                setIncomingAdminCode(null);
                return;
              }
              const code = String(data.assignedCode || '').trim().toUpperCase();
              if (data.status === 'ready_to_send' && isValidSlqCodeFormat(code)) {
                if (auth.currentUser?.emailVerified) {
                  try {
                    const codeSnap = await getDoc(doc(db, 'topup_codes', code));
                    if (codeSnap.exists() && codeSnap.data()?.status === 'active') {
                      setIncomingAdminCode(null);
                      return;
                    }
                  } catch {
                    // ignore optional check
                  }
                }
                if (!activeListener) return;
                setIncomingAdminCode(code);
                if (lastToastedCodeRef.current !== code) {
                  lastToastedCodeRef.current = code;
                  setToast(
                    `Verifikasi Admin berhasil! Kode (${code}) sudah masuk otomatis — klik "Kode Masuk! Aktifkan" di atas.`,
                  );
                }
              }
            },
            () => {},
          );
        });
      }
    } catch {
      // ignore localStorage restrictions
    }

    if (auth.currentUser && auth.currentUser.emailVerified) {
      subscribeUser(auth.currentUser.uid, auth.currentUser.email);
    }
    const unsubAuth = onAuthStateChanged(auth, (fbU) => {
      if (fbU && fbU.emailVerified) {
        subscribeUser(fbU.uid, fbU.email);
      } else {
        unsubUid();
        unsubEmail();
      }
    });

    return () => {
      activeListener = false;
      unsubAuth();
      unsubUid();
      unsubEmail();
      unsubWa();
    };
  }, [showQrisModal, user.email, user.id, user.premiumUnlocked, user.uid]);

  // Real-time verification request notifications for Admin Opa while exploring the 3D world
  useEffect(() => {
    if (user.role !== 'admin') {
      setAdminPendingVerifications([]);
      return;
    }
    let unsubPending = () => {};
    const attachAdminPending = (hasFb: boolean) => {
      unsubPending();
      if (!hasFb) {
        setAdminPendingVerifications([]);
        return;
      }
      unsubPending = onSnapshot(
        query(collection(db, 'topup_reports'), where('status', '==', 'pending')),
        (snap) => {
          const list = snap.docs.map((d) => {
            const raw = d.data();
            return {
              id: d.id,
              senderName: String(raw.senderName || 'Pelanggan'),
              uniqueNominal: Number(raw.uniqueNominal || raw.baseNominal || 30000),
            };
          });
          setAdminPendingVerifications(list);
          if (list.length > prevAdminPendingRef.current) {
            playGentleAlarmChime();
            const names = list.slice(0, 2).map((p) => p.senderName).join(', ');
            setToast(
              `Pemberitahuan Admin: ${names} meminta verifikasi pembayaran! Klik tombol "Verifikasi (${list.length})" di kanan atas.`,
            );
          }
          prevAdminPendingRef.current = list.length;
        },
        () => {},
      );
    };

    if (auth.currentUser) {
      attachAdminPending(true);
    }
    const unsubAuth = onAuthStateChanged(auth, (fbU) => {
      attachAdminPending(Boolean(fbU));
    });
    return () => {
      unsubAuth();
      unsubPending();
    };
  }, [user.role]);

  const markStationCompleted = useCallback(
    (stationKind: string, playChime = true) => {
      const alreadyLocal =
        completedStations.includes(stationKind) ||
        (Array.isArray(serverStationsByIsland[islandSlug]) &&
          serverStationsByIsland[islandSlug].includes(stationKind));

      setCompletedStations((prev) => {
        if (prev.includes(stationKind)) return prev;
        const next = [...prev, stationKind];
        try {
          localStorage.setItem(
            `smile_completed_${user.uid || user.id}_${islandSlug}`,
            JSON.stringify(next),
          );
          localStorage.setItem(`smile_completed_${user.id}_${islandSlug}`, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
      setServerStationsByIsland((prev) => {
        const cur = Array.isArray(prev[islandSlug]) ? prev[islandSlug] : [];
        if (cur.includes(stationKind)) return prev;
        return { ...prev, [islandSlug]: [...cur, stationKind] };
      });
      const pushBonusToast = (msg: string) => {
        setToast(msg);
        setTimeout(() => {
          setToast((cur) => (cur === msg ? null : cur));
        }, 4200);
      };
      if (user.id > 0) {
        void apiFetch<{
          completedStationsByIsland?: Record<string, string[]>;
          healthyHeartBonusXp?: number;
          user?: UserProfile;
        }>('/api/me/stations', {
          method: 'POST',
          body: JSON.stringify({ islandSlug, stationKind }),
        })
          .then((res) => {
            if (res.completedStationsByIsland) {
              setServerStationsByIsland(res.completedStationsByIsland);
            }
            if (res.user) {
              onUserUpdated(res.user);
            }
            if (res.healthyHeartBonusXp && res.healthyHeartBonusXp > 0) {
              pushBonusToast(
                `Bonus Hati Penuh! +${res.healthyHeartBonusXp} XP Sehat karena menjaga kesehatan karakter.`,
              );
            }
          })
          .catch(() => {});
      } else if (!alreadyLocal) {
        const curUser = userRef.current;
        const curHearts = curUser.hearts ?? 5;
        const maxHearts = curUser.maxHearts ?? 5;
        if (curHearts >= maxHearts) {
          const nextXp = (curUser.xp ?? 0) + 10;
          const nextLevel = Math.min(10, Math.floor(nextXp / 150) + 1);
          onUserUpdated({ ...curUser, xp: nextXp, level: Math.max(curUser.level || 1, nextLevel) });
          pushBonusToast('Bonus Hati Penuh! +10 XP Sehat karena menjaga kesehatan karakter.');
        }
      }
      if (playChime) {
        playSuccessSound(soundEnabled);
      }
    },
    [completedStations, islandSlug, onUserUpdated, serverStationsByIsland, soundEnabled, user.id, user.uid],
  );

  useEffect(() => {
    const timer = setInterval(() => {
      const current = new Date();
      setNow(current);

      const slot = getCurrentHabitScheduleSlot(current);
      const dateKey = current.toISOString().slice(0, 10);
      const key = `${dateKey}_${slot.id}`;
      if (lastNotifiedSlotKeyRef.current !== key) {
        lastNotifiedSlotKeyRef.current = key;
        setActiveScheduleReminder(slot);
        if (soundEnabled) {
          playGentleAlarmChime();
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [soundEnabled]);

  useEffect(() => {
    const updateViewport = () => {
      setIsCompactLandscape(window.innerHeight <= 520 && window.innerWidth > window.innerHeight);
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3600);
  }, []);

  const loadWorldData = useCallback(async () => {
    try {
      const data = await apiFetch<{
        islands: IslandInfo[];
        quests: QuestInfo[];
        progress: QuestProgressInfo[];
        habitCompletions?: HabitCompletionInfo[];
        completedStationsByIsland?: Record<string, string[]>;
        rewards: RewardItem[];
        leaderboard: LeaderboardEntry[];
      }>('/api/world/data');
      setIslands(data.islands);
      setQuests(data.quests);
      setProgress(data.progress);
      setHabitCompletions(data.habitCompletions || []);
      if (data.completedStationsByIsland && typeof data.completedStationsByIsland === 'object') {
        setServerStationsByIsland(data.completedStationsByIsland);
      }
      setRewards(data.rewards);
      setLeaderboard(data.leaderboard);
    } catch (err: unknown) {
      if (userRef.current.id > 0) {
        showToast(
          err instanceof Error
            ? err.message
            : 'Gagal memuat data dunia game. Periksa koneksi Anda.',
        );
      }
    }
  }, [showToast]);

  useEffect(() => {
    loadWorldData();
  }, [loadWorldData]);

  // Keep server / Firestore room player XP & level synced in real time
  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'player:sync_stats', xp: user.xp, level: user.level }),
      );
    } else if (mpModeRef.current === 'firestore') {
      fsTriggerSyncRef.current?.(true);
    }
  }, [user.xp, user.level]);

  // Refresh live capacity counts & per-level player lists (on-demand & fallback when not in live Firestore mode)
  const refreshRoomCounts = useCallback(() => {
    if (mpModeRef.current === 'firestore' || hasFirebaseMpAuth(auth.currentUser)) {
      void fetchMpIslandDirectory().then((dir) => {
        setIslandCounts(dir.counts);
        setIslandPlayers(dir.playersByIsland);
        setMaxPlayers(FIRESTORE_MP_MAX_PLAYERS);
        if (dir.error) {
          setMpPresenceError('Izin daftar pemain belum aktif. Coba muat ulang.');
        }
      });
      return;
    }
    fetch('/api/multiplayer/rooms')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            maxPlayers?: number;
            islandCounts?: Record<string, number>;
            islandPlayers?: Record<string, IslandDirectoryPlayer[]>;
          } | null,
        ) => {
          if (data?.islandCounts) setIslandCounts(data.islandCounts);
          if (data?.islandPlayers) setIslandPlayers(data.islandPlayers);
          if (data?.maxPlayers) setMaxPlayers(data.maxPlayers);
        },
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    // In unified Firestore mode, `subscribeAllIslandsDirectory` updates live with zero polling spam.
    if (mpMode === 'firestore') return;
    refreshRoomCounts();
    const intervalMs = activePanel === 'islands' || activePanel === 'party' ? 4000 : 10000;
    const timer = setInterval(refreshRoomCounts, intervalMs);
    return () => clearInterval(timer);
  }, [refreshRoomCounts, activePanel, fbAuthUid, mpMode]);

  // WebSocket Multiplayer Connection with Reconnection & Automatic HTTP Bridge Fallback
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let httpFallbackTimer: ReturnType<typeof setInterval> | null = null;
    let httpFallbackUsed = false;
    let httpSyncInFlight = false;
    let everConnected = false;
    let failedAttempts = 0;
    let authFailureCount = 0;

    const stopHttpFallback = () => {
      if (httpFallbackTimer) {
        clearInterval(httpFallbackTimer);
        httpFallbackTimer = null;
      }
      httpSyncTriggerRef.current = null;
    };

    const runHttpHeartbeat = async () => {
      if (closedByUnmount || httpSyncInFlight) return;
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        stopHttpFallback();
        return;
      }
      httpSyncInFlight = true;
      try {
        const res = await apiFetch<
          | {
              full: true;
              requestedIsland: string;
              maxPlayers: number;
              suggestions: RoomSuggestion[];
              islandCounts: Record<string, number>;
              islandPlayers?: Record<string, IslandDirectoryPlayer[]>;
            }
          | {
              full: false;
              roomId: string;
              islandSlug: string;
              myUserId: number;
              maxPlayers: number;
              players: RoomPlayer[];
              islandCounts: Record<string, number>;
              islandPlayers?: Record<string, IslandDirectoryPlayer[]>;
            }
        >('/api/multiplayer/heartbeat', {
          method: 'POST',
          body: JSON.stringify({
            islandSlug: islandSlugRef.current,
            ...lastLocalPoseRef.current,
          }),
        });
        if (closedByUnmount) return;
        httpFallbackUsed = true;
        if (res.islandCounts) setIslandCounts(res.islandCounts);
        if (res.islandPlayers) setIslandPlayers(res.islandPlayers);
        if (res.maxPlayers) setMaxPlayers(res.maxPlayers);
        if (res.full) {
          if (prevIslandRef.current && prevIslandRef.current !== islandSlugRef.current) {
            setIslandSlug(prevIslandRef.current);
          }
          setRoomFullModal({
            requestedSlug: res.requestedIsland,
            redirectSlug: null,
            maxPlayers: res.maxPlayers,
            suggestions: res.suggestions || [],
          });
          return;
        }
        setMpMode('http');
        setWsConnected(true);
        setRoomId(res.roomId);
        if (res.myUserId > 0) setWsMyUserId(res.myUserId);
        setRemotePlayers((prev) => {
          const prevIds = new Set(prev.map((item) => item.userId));
          const joined = res.players.find(
            (p) => p.userId !== res.myUserId && !prevIds.has(p.userId),
          );
          if (joined && prev.length > 0) {
            setRecentJoinBanner({ name: joined.characterName, count: res.players.length });
            if (recentJoinTimerRef.current) clearTimeout(recentJoinTimerRef.current);
            recentJoinTimerRef.current = setTimeout(() => setRecentJoinBanner(null), 5500);
            showToast(`${joined.characterName} bergabung di level ini! (${res.players.length}/${res.maxPlayers})`);
          }
          return res.players;
        });
      } catch {
        // Keep silent on transient HTTP poll error
      } finally {
        httpSyncInFlight = false;
      }
    };

    let wsBlockedOnHost = false;

    const startHttpFallback = () => {
      if (closedByUnmount || httpFallbackTimer) return;
      wsBlockedOnHost = true;
      if (hasFirebaseMpAuth(auth.currentUser)) {
        setMpMode('firestore');
        return;
      }
      setMpMode('http');
      httpSyncTriggerRef.current = () => {
        void runHttpHeartbeat();
      };
      void runHttpHeartbeat();
      httpFallbackTimer = setInterval(() => {
        void runHttpHeartbeat();
      }, 750);
    };

    const connect = async (forceTokenRefresh = false) => {
      // ALWAYS prefer unified Firestore Multiplayer (Google OR Anonymous) so AI Studio preview,
      // Vercel production, Google accounts, and classroom accounts all join the EXACT SAME live room!
      try {
        await auth.authStateReady();
      } catch {
        // ignore
      }
      if (closedByUnmount) return;

      if (hasFirebaseMpAuth(auth.currentUser)) {
        stopHttpFallback();
        if (wsRef.current) {
          try {
            wsRef.current.close();
          } catch {
            // ignore
          }
          wsRef.current = null;
        }
        setFbAuthUid(auth.currentUser?.uid || null);
        setMpMode('firestore');
        return;
      }

      const anon = await ensureAnonymousFirebaseSession();
      if (closedByUnmount) return;
      if (anon.user && hasFirebaseMpAuth(anon.user)) {
        stopHttpFallback();
        if (wsRef.current) {
          try {
            wsRef.current.close();
          } catch {
            // ignore
          }
          wsRef.current = null;
        }
        setFbAuthUid(anon.user.uid);
        setMpMode('firestore');
        return;
      }

      // Only fall back to isolated WS/HTTP if Firebase Anonymous Auth is disabled AND no Google session exists
      const token = await getActiveToken(forceTokenRefresh);
      if (closedByUnmount) return;
      if (!token) {
        if (anon.disabled) {
          setMpPresenceError('Aktifkan Login Anonymous di Firebase agar semua pemain terhubung.');
        }
        return;
      }
      try {
        const healthRes = await fetch('/api/health');
        if (healthRes.ok) {
          const healthJson = (await healthRes.json()) as {
            supportsWs?: boolean;
            dbConfigured?: boolean;
            multiplayer?: {
              maxPlayers?: number;
              islandCounts?: Record<string, number>;
              islandPlayers?: Record<string, IslandDirectoryPlayer[]>;
            };
          };
          if (healthJson.multiplayer?.islandCounts) {
            setIslandCounts(healthJson.multiplayer.islandCounts);
          }
          if (healthJson.multiplayer?.islandPlayers) {
            setIslandPlayers(healthJson.multiplayer.islandPlayers);
          }
          if (healthJson.multiplayer?.maxPlayers) {
            setMaxPlayers(healthJson.multiplayer.maxPlayers);
          }
          if (healthJson.supportsWs === false && !closedByUnmount) {
            wsBlockedOnHost = true;
            if (healthJson.dbConfigured) {
              startHttpFallback();
            } else if (anon.disabled) {
              setMpPresenceError('Aktifkan Login Anonymous di Firebase agar semua pemain terhubung.');
            }
            return;
          }
        }
      } catch {
        // Proceed with socket attempt if health probe fails
      }
      if (closedByUnmount) return;
      const handshakeIsland = islandSlugRef.current;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}&island=${encodeURIComponent(handshakeIsland)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        everConnected = true;
        failedAttempts = 0;
        authFailureCount = 0;
        stopHttpFallback();
        setMpMode('ws');
        setWsConnected(true);
        // If player switched island while socket was still connecting, sync room immediately
        if (islandSlugRef.current !== handshakeIsland) {
          ws.send(JSON.stringify({ type: 'room:switch', islandSlug: islandSlugRef.current }));
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as Record<string, unknown>;
          if (msg.type === 'room:state') {
            setRoomId(String(msg.roomId || 'smile-central-1'));
            setMaxPlayers(Number(msg.maxPlayers || 20));
            if (typeof msg.myUserId === 'number' && msg.myUserId > 0) {
              setWsMyUserId(msg.myUserId);
              if (userRef.current.id === 0) {
                void apiFetch<{ user: UserProfile }>('/api/me')
                  .then((me) => {
                    if (me?.user) onUserUpdated(me.user);
                  })
                  .catch(() => {});
              }
            }
            setRemotePlayers((msg.players as RoomPlayer[]) || []);
            if (msg.islandCounts && typeof msg.islandCounts === 'object') {
              setIslandCounts(msg.islandCounts as Record<string, number>);
            }
            if (msg.islandPlayers && typeof msg.islandPlayers === 'object') {
              setIslandPlayers(msg.islandPlayers as Record<string, IslandDirectoryPlayer[]>);
            }
          } else if (msg.type === 'room:counts') {
            if (msg.islandCounts && typeof msg.islandCounts === 'object') {
              setIslandCounts(msg.islandCounts as Record<string, number>);
            }
            if (msg.islandPlayers && typeof msg.islandPlayers === 'object') {
              setIslandPlayers(msg.islandPlayers as Record<string, IslandDirectoryPlayer[]>);
            }
            if (msg.maxPlayers) {
              setMaxPlayers(Number(msg.maxPlayers));
            }
          } else if (msg.type === 'room:full') {
            const requestedSlug = String(msg.requestedIsland || '');
            const redirectSlug = msg.redirectIsland ? String(msg.redirectIsland) : null;
            const cap = Number(msg.maxPlayers || 20);
            const suggestions = Array.isArray(msg.suggestions)
              ? (msg.suggestions as RoomSuggestion[])
              : [];
            if (redirectSlug) {
              prevIslandRef.current = redirectSlug;
              setIslandSlug(redirectSlug);
            } else if (prevIslandRef.current && prevIslandRef.current !== islandSlugRef.current) {
              setIslandSlug(prevIslandRef.current);
            }
            setRoomFullModal({
              requestedSlug,
              redirectSlug,
              maxPlayers: cap,
              suggestions,
            });
          } else if (msg.type === 'player:joined') {
            const p = msg.player as RoomPlayer;
            setRemotePlayers((prev) => {
              if (prev.some((item) => item.userId === p.userId)) return prev;
              const next = [...prev, p];
              if (p.userId !== userRef.current.id) {
                const countNow = next.length;
                setRecentJoinBanner({ name: p.characterName, count: countNow });
                if (recentJoinTimerRef.current) clearTimeout(recentJoinTimerRef.current);
                recentJoinTimerRef.current = setTimeout(() => {
                  setRecentJoinBanner(null);
                }, 5500);
                showToast(
                  `${p.characterName} bergabung di level ini! (${countNow}/${maxPlayersRef.current})`,
                );
              }
              return next;
            });
          } else if (msg.type === 'player:updated') {
            const p = msg.player as RoomPlayer;
            setRemotePlayers((prev) => prev.map((item) => (item.userId === p.userId ? p : item)));
          } else if (msg.type === 'player:moved') {
            const uid = Number(msg.userId);
            setRemotePlayers((prev) =>
              prev.map((item) =>
                item.userId === uid
                  ? {
                      ...item,
                      x: Number(msg.x),
                      y: Number(msg.y),
                      z: Number(msg.z),
                      ry: Number(msg.ry),
                      animState: (msg.animState as RoomPlayer['animState']) || 'idle',
                    }
                  : item,
              ),
            );
          } else if (msg.type === 'player:left') {
            const uid = Number(msg.userId);
            setRemotePlayers((prev) => prev.filter((item) => item.userId !== uid));
          } else if (msg.type === 'player:emote') {
            const emoteId = String(msg.emote || 'hi');
            const found = MODERATED_EMOTES.find((e) => e.id === emoteId);
            emoteSeqRef.current += 1;
            setLatestEmote({
              userId: Number(msg.userId),
              text:
                islandSlugRef.current === 'english-island'
                  ? MODERATED_EMOTES_ENG[emoteId] || found?.label || emoteId
                  : found
                    ? found.label
                    : emoteId,
              seq: emoteSeqRef.current,
            });
          } else if (msg.type === 'error') {
            const errMsg = String(msg.message || 'Terjadi kendala koneksi room.');
            showToast(errMsg);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (ev) => {
        setWsConnected(false);
        if (!closedByUnmount) {
          if (ev.code === 4000) {
            showToast(
              'Akun ini sedang dibuka di tab/perangkat lain. Gunakan akun berbeda untuk bermain multiplayer bersama.',
            );
            return;
          }
          if (ev.code === 4001) {
            authFailureCount += 1;
            if (authFailureCount >= 2) {
              if (hasFirebaseMpAuth(auth.currentUser)) {
                stopHttpFallback();
                setMpMode('firestore');
              }
              return;
            }
            reconnectTimer = setTimeout(() => void connect(true), 1200);
            return;
          }
          failedAttempts += 1;
          if (!everConnected && (failedAttempts >= 2 || hasFirebaseMpAuth(auth.currentUser))) {
            // Fall back seamlessly to Firestore MP (or HTTP bridge) when WebSocket upgrade is blocked
            startHttpFallback();
            return;
          }
          reconnectTimer = setTimeout(() => void connect(false), everConnected ? 2500 : 3000);
        }
      };
    };

    const unsubFbAuth = onAuthStateChanged(auth, (fbU) => {
      if (closedByUnmount) return;
      setFbAuthUid(fbU?.uid || null);
      if (hasFirebaseMpAuth(fbU) && mpModeRef.current !== 'firestore') {
        stopHttpFallback();
        if (wsRef.current) {
          try {
            wsRef.current.close();
          } catch {
            // ignore
          }
          wsRef.current = null;
        }
        setMpMode('firestore');
      } else if (!hasFirebaseMpAuth(fbU) && mpModeRef.current === 'none' && !wsRef.current && wsBlockedOnHost) {
        void connect(false);
      }
    });

    void connect(false);

    return () => {
      closedByUnmount = true;
      unsubFbAuth();
      stopHttpFallback();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (recentJoinTimerRef.current) clearTimeout(recentJoinTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (httpFallbackUsed) {
        void apiFetch('/api/multiplayer/leave', { method: 'POST' }).catch(() => {});
      }
    };
  }, [showToast]); // keep single socket across island switches via room:switch

  // Real-time Firestore Multiplayer engine (for Vercel / serverless Google & non-Google anonymous accounts)
  useEffect(() => {
    if (mpMode !== 'firestore') return;
    let disposed = false;
    let unsubPresence = () => {};
    let syncTimer: ReturnType<typeof setInterval> | null = null;

    const myFbUser = auth.currentUser;
    if (!hasFirebaseMpAuth(myFbUser) || !myFbUser) return;

    const activeUid = myFbUser.uid;
    // Immutable per-UID slot ID so the exact same player never splits IDs across Vercel & AI Studio
    const mySlotId = computeStableSlotId(activeUid);
    setWsMyUserId(mySlotId);
    setRoomId(`${islandSlug}-1`);
    setMaxPlayers(FIRESTORE_MP_MAX_PLAYERS);

    const lastSent = {
      x: Number.NaN,
      y: Number.NaN,
      z: Number.NaN,
      ry: Number.NaN,
      animState: '',
      islandSlug: '',
      emoteAtMs: 0,
      xp: -1,
      level: -1,
      sentAtMs: 0,
    };

    const pushPresence = (force = false) => {
      if (disposed) return;
      const curUser = userRef.current;
      const pose = lastLocalPoseRef.current;
      const curIsland = islandSlugRef.current;
      const curEmote = fsEmoteRef.current;
      const nowMs = Date.now();

      const movedDist = Number.isNaN(lastSent.x)
        ? 999
        : Math.hypot(pose.x - lastSent.x, pose.y - lastSent.y, pose.z - lastSent.z);
      const rotChanged = Number.isNaN(lastSent.ry) || Math.abs(pose.ry - lastSent.ry) > 0.12;
      const metaChanged =
        pose.animState !== lastSent.animState ||
        curIsland !== lastSent.islandSlug ||
        curEmote.atMs !== lastSent.emoteAtMs ||
        curUser.xp !== lastSent.xp ||
        curUser.level !== lastSent.level;
      const keepaliveDue = nowMs - lastSent.sentAtMs >= 20000;

      if (!force && movedDist < 0.15 && !rotChanged && !metaChanged && !keepaliveDue) {
        return;
      }

      lastSent.x = pose.x;
      lastSent.y = pose.y;
      lastSent.z = pose.z;
      lastSent.ry = pose.ry;
      lastSent.animState = pose.animState;
      lastSent.islandSlug = curIsland;
      lastSent.emoteAtMs = curEmote.atMs;
      lastSent.xp = curUser.xp;
      lastSent.level = curUser.level;
      lastSent.sentAtMs = nowMs;

      void writeMpPresence({
        uid: activeUid,
        slotId: mySlotId,
        characterName: curUser.avatarConfig?.characterName || curUser.displayName || 'Petualang',
        gradeLevel: curUser.gradeLevel || 7,
        level: curUser.level || 1,
        xp: curUser.xp || 0,
        avatarConfig: curUser.avatarConfig,
        islandSlug: curIsland,
        x: pose.x,
        y: pose.y,
        z: pose.z,
        ry: pose.ry,
        animState: pose.animState,
        partyCode: null,
        lastEmote: curEmote.id,
        lastEmoteAtMs: curEmote.atMs,
      }).then((ok) => {
        if (!disposed && !ok) {
          setMpPresenceError('Gagal mengirim status online ke server live.');
        }
      });
    };

    fsTriggerSyncRef.current = (force = false) => pushPresence(force);

    seenPeerIdsRef.current = new Set();

    unsubPresence = subscribeIslandPresence(
      islandSlug,
      (snapshot) => {
        if (disposed) return;
        setWsConnected(true);
        setMpPresenceError(null);
        setRoomId(`${islandSlug}-1`);
        const nextPeerIds = new Set<number>();
        let newlyAppeared: RoomPlayer | null = null;
        for (const p of snapshot.players) {
          if (p.userId !== mySlotId) {
            nextPeerIds.add(p.userId);
            if (!seenPeerIdsRef.current.has(p.userId) && !newlyAppeared) {
              newlyAppeared = p;
            }
          }
        }
        seenPeerIdsRef.current = nextPeerIds;
        if (newlyAppeared) {
          setRecentJoinBanner({ name: newlyAppeared.characterName, count: snapshot.players.length });
          if (recentJoinTimerRef.current) clearTimeout(recentJoinTimerRef.current);
          recentJoinTimerRef.current = setTimeout(() => setRecentJoinBanner(null), 5500);
          showToast(
            `${newlyAppeared.characterName} bersama di level ini! (${snapshot.players.length}/${FIRESTORE_MP_MAX_PLAYERS})`,
          );
        }
        setRemotePlayers(snapshot.players);

        for (const em of snapshot.latestEmotes) {
          const prevAt = seenFsEmoteAtRef.current.get(em.userId) ?? 0;
          if (em.atMs > prevAt) {
            seenFsEmoteAtRef.current.set(em.userId, em.atMs);
            const found = MODERATED_EMOTES.find((e) => e.id === em.emoteId);
            emoteSeqRef.current += 1;
            setLatestEmote({
              userId: em.userId,
              text:
                islandSlugRef.current === 'english-island'
                  ? MODERATED_EMOTES_ENG[em.emoteId] || found?.label || em.emoteId
                  : found
                    ? found.label
                    : em.emoteId,
              seq: emoteSeqRef.current,
            });
          }
        }
      },
      (err) => {
        if (!disposed) {
          setWsConnected(false);
          const msg = err instanceof Error ? err.message : '';
          setMpPresenceError(
            msg.toLowerCase().includes('permission')
              ? 'Izin sinkronisasi room belum aktif.'
              : 'Menyambungkan ulang room multiplayer...',
          );
        }
      },
    );

    pushPresence(true);
    syncTimer = setInterval(() => pushPresence(false), 1200);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        pushPresence(true);
      }
    };
    const handleUnload = () => {
      void deleteMpPresence(activeUid);
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    return () => {
      disposed = true;
      fsTriggerSyncRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      if (syncTimer) clearInterval(syncTimer);
      unsubPresence();
    };
  }, [mpMode, islandSlug, fbAuthUid, showToast]);

  // Real-time live directory across ALL 12 islands (no polling, updates instantaneously)
  useEffect(() => {
    if (mpMode !== 'firestore') return;
    if (!hasFirebaseMpAuth(auth.currentUser)) return;
    let disposed = false;

    const unsubDir = subscribeAllIslandsDirectory(
      (dir) => {
        if (disposed) return;
        setIslandCounts(dir.counts);
        setIslandPlayers(dir.playersByIsland);
        setMaxPlayers(FIRESTORE_MP_MAX_PLAYERS);
      },
      () => {
        if (!disposed) {
          // Fallback one-shot fetch (with per-island fallback inside fetchMpIslandDirectory)
          void fetchMpIslandDirectory().then((dir) => {
            if (disposed) return;
            setIslandCounts(dir.counts);
            setIslandPlayers(dir.playersByIsland);
            if (dir.error) {
              setMpPresenceError('Pantauan semua level gagal dimuat. Coba segarkan.');
            }
          });
        }
      },
    );

    return () => {
      disposed = true;
      unsubDir();
    };
  }, [mpMode, fbAuthUid]);

  // Clean up Firestore multiplayer presence when leaving GamePlayView completely
  useEffect(() => {
    return () => {
      if (mpModeRef.current === 'firestore' && auth.currentUser?.uid) {
        void deleteMpPresence(auth.currentUser.uid);
      }
    };
  }, []);

  const getIslandTargetStatus = useCallback(
    (targetSlug: string) => {
      const srvList = Array.isArray(serverStationsByIsland[targetSlug])
        ? serverStationsByIsland[targetSlug]
        : [];
      const stationList =
        targetSlug === islandSlug
          ? Array.from(new Set([...completedStations, ...srvList]))
          : Array.from(new Set([...readLocalStations(targetSlug), ...srvList]));
      const stationSet = new Set(stationList);
      const islandQuests = quests.filter((q) => q.islandSlug === targetSlug);
      const questsDone = islandQuests.filter((q) =>
        progress.some((p) => p.questId === q.id && p.status === 'completed'),
      ).length;
      const questsTotal = islandQuests.length;
      const coreStations = getCoreStationsForIsland(targetSlug);
      const missingStations = coreStations.filter((st) => !stationSet.has(st.kind));
      const stationsTotal = coreStations.length;
      const stationsDone = stationsTotal - missingStations.length;
      const allQuestsDone = questsTotal === 0 || questsDone >= questsTotal;
      const allStationsDone = stationsDone >= stationsTotal;
      return {
        questsDone,
        questsTotal,
        stationsDone,
        stationsTotal,
        missingStations,
        isComplete: allQuestsDone && allStationsDone,
      };
    },
    [completedStations, islandSlug, progress, quests, readLocalStations, serverStationsByIsland],
  );

  const isIslandUnlocked = useCallback(
    (targetSlug: string) => {
      if (targetSlug === 'english-island') return true;
      if (targetSlug === 'smile-central') return true;
      if (user.role === 'admin') return true;
      if (user.premiumUnlocked) return true;
      if (targetSlug === user.currentIsland) return true;

      const tab = ARCHIPELAGO_TABS.find((t) => t.slug === targetSlug);
      if (tab && tab.minLevel >= 4) {
        return false;
      }

      const targetMinLevel = tab?.minLevel ?? 1;
      if (user.level >= targetMinLevel) {
        return true;
      }

      const progIdx = PROGRESSION_TABS.findIndex((t) => t.slug === targetSlug);
      if (progIdx <= 0) return true;

      // Normal progression: completing prior lower-level island challenges unlocks the next level normally (e.g., Level 1 -> Level 2)
      for (let i = 0; i < progIdx; i++) {
        const prevTab = PROGRESSION_TABS[i];
        if (prevTab.minLevel < targetMinLevel && !getIslandTargetStatus(prevTab.slug).isComplete) {
          return false;
        }
      }
      return true;
    },
    [getIslandTargetStatus, user.currentIsland, user.level, user.premiumUnlocked, user.role],
  );

  const openShortcutOrTopUpChoice = useCallback(
    (nextSlug: string) => {
      const targetIsland = islands.find((i) => i.slug === nextSlug);
      const tabFallback = ARCHIPELAGO_TABS.find((t) => t.slug === nextSlug);
      const minLvl = targetIsland?.minLevel ?? tabFallback?.minLevel ?? 2;
      const targetLabel = targetIsland?.name || tabFallback?.label || nextSlug;
      const progIdx = PROGRESSION_TABS.findIndex((t) => t.slug === nextSlug);

      let blockerSlug = PROGRESSION_TABS[0].slug;
      for (let i = 0; i < Math.max(1, progIdx); i++) {
        const candidate = PROGRESSION_TABS[i];
        if (candidate.minLevel < minLvl && !getIslandTargetStatus(candidate.slug).isComplete) {
          blockerSlug = candidate.slug;
          break;
        }
      }
      const blockerName =
        islands.find((i) => i.slug === blockerSlug)?.name ||
        ARCHIPELAGO_TABS.find((t) => t.slug === blockerSlug)?.label ||
        blockerSlug;
      const st = getIslandTargetStatus(blockerSlug);

      setShortcutPrompt({
        slug: nextSlug,
        label: targetLabel,
        minLevel: minLvl,
        blockerSlug,
        blockerName,
        questsDone: st.questsDone,
        questsTotal: st.questsTotal,
        stationsDone: st.stationsDone,
        stationsTotal: st.stationsTotal,
      });
    },
    [getIslandTargetStatus, islands],
  );

  const switchIsland = useCallback(
    (nextSlug: string) => {
      if (!isIslandUnlocked(nextSlug)) {
        openShortcutOrTopUpChoice(nextSlug);
        return;
      }

      if (nextSlug !== islandSlug && (islandCounts[nextSlug] ?? 0) >= maxPlayers) {
        const suggestions: RoomSuggestion[] = ARCHIPELAGO_TABS.filter((t) => t.slug !== nextSlug)
          .map((t) => ({
            islandSlug: t.slug,
            count: islandCounts[t.slug] ?? 0,
            maxPlayers,
          }))
          .filter((item) => item.count < maxPlayers)
          .sort((a, b) => a.count - b.count);
        setRoomFullModal({
          requestedSlug: nextSlug,
          redirectSlug: null,
          maxPlayers,
          suggestions,
        });
        return;
      }

      prevIslandRef.current = islandSlug;
      setIslandSlug(nextSlug);
      try {
        localStorage.setItem(`smile_last_island_${user.uid || user.id}`, nextSlug);
      } catch {
        // ignore storage restrictions
      }
      setNearbyHotspot(null);
      setCarriedTrash([]);
      setTuanGuruFound(false);
      setMazeState(null);
      setMazeShowHint(false);
      if (nextSlug === 'english-island') {
        showToast(
          'Welcome to Kampung Inggris Island! Lingkungan pulau berbahasa Inggris dengan pengantar misi Bahasa Indonesia.',
        );
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'room:switch', islandSlug: nextSlug }));
      } else if (mpModeRef.current === 'firestore') {
        islandSlugRef.current = nextSlug;
        fsTriggerSyncRef.current?.(true);
      } else {
        httpSyncTriggerRef.current?.();
      }
      apiFetch<{ user: UserProfile }>('/api/me/checkpoint', {
        method: 'POST',
        body: JSON.stringify({ currentIsland: nextSlug }),
      })
        .then((res) => onUserUpdated(res.user))
        .catch(() => {});
    },
    [
      isIslandUnlocked,
      openShortcutOrTopUpChoice,
      showToast,
      onUserUpdated,
      user.id,
      user.uid,
      islandSlug,
      islandCounts,
      maxPlayers,
    ],
  );

  const handleSaveAndExit = async () => {
    setSavingExit(true);
    try {
      if (mpModeRef.current === 'firestore' && auth.currentUser?.uid) {
        await deleteMpPresence(auth.currentUser.uid);
      }
      await apiFetch('/api/me/checkpoint', {
        method: 'POST',
        body: JSON.stringify({ currentIsland: islandSlug }),
      });
    } catch {
      // still allow logging out cleanly
    } finally {
      setSavingExit(false);
      onLogout();
    }
  };

  const handleMoveEmit = useCallback(
    (x: number, y: number, z: number, ry: number, animState: 'idle' | 'walk' | 'run' | 'jump') => {
      lastLocalPoseRef.current = { x, y, z, ry, animState };
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'player:move', x, y, z, ry, animState }),
        );
      }
    },
    [],
  );

  const formatHeartsLabel = useCallback((val: number) => {
    return Number.isInteger(val) ? String(val) : val.toFixed(1).replace('.', ',');
  }, []);

  const persistLocalHearts = useCallback(
    (nextVal: number) => {
      setDisplayHearts(nextVal);
      try {
        localStorage.setItem(`smile_hearts_${user.uid || user.id}`, String(nextVal));
      } catch {
        // ignore
      }
    },
    [user.id, user.uid],
  );

  const handleHalfHeartDamage = useCallback(
    async (reason?: string, count = 1) => {
      const steps = Math.max(1, Math.min(5, count));
      const maxH = user.maxHearts ?? 5;
      const prefix = reason ? `${reason}: ` : '';
      if (user.id <= 0) {
        const nextVal = Math.max(0, Math.round((displayHearts - 0.5 * steps) * 2) / 2);
        const droppedToZero = nextVal <= 0;
        const finalVal = droppedToZero ? 0.5 : nextVal;
        persistLocalHearts(finalVal);
        onUserUpdated({ ...user, hearts: Math.ceil(finalVal) });
        if (droppedToZero) {
          setShowHospitalModal(true);
          showToast(
            'Hati hampir habis! Istirahat di UKS atau Rumah Sakit untuk memulihkan Hati penuh.',
          );
        } else if (finalVal <= 1.5) {
          showToast(
            `⚠️ ${prefix}Hati berkurang -${formatHeartsLabel(0.5 * steps)}! Hati tinggal ${formatHeartsLabel(finalVal)}/${maxH}, segera kunjungi UKS atau Rumah Sakit!`,
          );
        } else {
          showToast(
            `${prefix}Jawaban salah, hati berkurang -${formatHeartsLabel(0.5 * steps)}. Sisa ${formatHeartsLabel(finalVal)}/${maxH} Hati.`,
          );
        }
        return;
      }

      try {
        let lastRes: {
          hearts: number;
          maxHearts?: number;
          droppedToZero?: boolean;
          lowHealth?: boolean;
          user: UserProfile;
        } | null = null;
        for (let i = 0; i < steps; i++) {
          lastRes = await apiFetch<{
            hearts: number;
            maxHearts?: number;
            droppedToZero?: boolean;
            lowHealth?: boolean;
            user: UserProfile;
          }>('/api/me/hearts/half-damage', { method: 'POST' });
        }
        if (!lastRes) return;
        const nextH = lastRes.hearts;
        const maxHeartsNow = lastRes.maxHearts ?? lastRes.user.maxHearts ?? maxH;
        persistLocalHearts(nextH);
        onUserUpdated(lastRes.user);
        if (lastRes.droppedToZero) {
          setShowHospitalModal(true);
          showToast(
            'Hati hampir habis! Segera istirahat di UKS atau Rumah Sakit untuk memulihkan Hati penuh.',
          );
        } else if (lastRes.lowHealth || nextH <= 1.5) {
          showToast(
            `⚠️ ${prefix}Hati berkurang -${formatHeartsLabel(0.5 * steps)}! Hati tinggal ${formatHeartsLabel(nextH)}/${maxHeartsNow}, segera ke UKS atau Rumah Sakit!`,
          );
        } else {
          showToast(
            `${prefix}Jawaban belum tepat (-${formatHeartsLabel(0.5 * steps)} Hati). Sisa ${formatHeartsLabel(nextH)}/${maxHeartsNow} Hati.`,
          );
        }
      } catch {
        // ignore transient error
      }
    },
    [displayHearts, formatHeartsLabel, onUserUpdated, persistLocalHearts, showToast, user],
  );

  const handleFullHealFromUks = useCallback(async () => {
    const maxH = user.maxHearts ?? 5;
    if (user.id <= 0) {
      persistLocalHearts(maxH);
      onUserUpdated({ ...user, hearts: maxH });
      showToast(`Berkunjung ke UKS! Hati kembali penuh (${maxH}/${maxH}).`);
      return;
    }
    try {
      const res = await apiFetch<{
        healed: boolean;
        xpBonus: number;
        hearts?: number;
        user: UserProfile;
      }>('/api/me/hearts/heal', {
        method: 'POST',
        body: JSON.stringify({ source: 'uks' }),
      });
      const nextH = typeof res.hearts === 'number' ? res.hearts : (res.user.maxHearts ?? maxH);
      persistLocalHearts(nextH);
      onUserUpdated(res.user);
      showToast(
        res.xpBonus > 0
          ? `Berkunjung ke UKS! Hati kembali penuh (${formatHeartsLabel(nextH)}/${res.user.maxHearts ?? maxH}) +${res.xpBonus} XP Sehat!`
          : `Berkunjung ke UKS! Hatimu sudah penuh prima (${formatHeartsLabel(nextH)}/${res.user.maxHearts ?? maxH}).`,
      );
    } catch {
      persistLocalHearts(maxH);
      showToast(`Berkunjung ke UKS! Hati kembali penuh (${maxH}/${maxH}).`);
    }
  }, [formatHeartsLabel, onUserUpdated, persistLocalHearts, showToast, user]);

  const handleFallDamage = useCallback(
    async (dropHeight: number) => {
      try {
        const res = await apiFetch<{
          hearts: number;
          respawned: boolean;
          lowHealth?: boolean;
          user: UserProfile;
        }>('/api/me/hearts/damage', { method: 'POST' });
        persistLocalHearts(res.hearts);
        onUserUpdated(res.user);
        const maxH = res.user.maxHearts ?? 5;
        if (res.respawned) {
          setRespawnSignal((n) => n + 1);
          setShowHospitalModal(true);
          showToast(
            'Hati sempat habis karena terjatuh! Istirahat sebentar di Rumah Sakit untuk memulihkan diri.',
          );
        } else if (res.lowHealth || res.hearts <= 1.5) {
          showToast(
            `⚠️ Terjatuh (${dropHeight.toFixed(1)}m): -1 Hati! Sisa ${formatHeartsLabel(res.hearts)}/${maxH} Hati, segera kunjungi UKS/RS!`,
          );
        } else {
          showToast(
            `Terjatuh dari ketinggian (${dropHeight.toFixed(1)}m): -1 Hati. Sisa ${formatHeartsLabel(res.hearts)}/${maxH} Hati!`,
          );
        }
      } catch {
        // ignore transient error
      }
    },
    [formatHeartsLabel, onUserUpdated, persistLocalHearts, showToast],
  );

  const handlePickup = useCallback(
    async (
      kind: 'coin' | 'key' | 'trash' | 'maze_coin',
      itemId: string,
      label: string,
      trashCategory?: 'Organik' | 'Anorganik' | 'Kertas',
    ) => {
      const eng = islandSlug === 'english-island';
      if (kind === 'maze_coin') {
        setMazeState((prev) =>
          prev ? { ...prev, coins: Math.min(3, prev.coins + 1) } : prev,
        );
        showToast(
          eng
            ? `${label} collected! Continue to the FINISH Gate.`
            : `${label} ditemukan! Lanjutkan menuju Gerbang AKHIR.`,
        );
        return;
      }

      if (kind === 'trash') {
        const category = trashCategory || 'Anorganik';
        setCarriedTrash((prev) => {
          if (prev.some((t) => t.id === itemId) || prev.length >= 5) return prev;
          const next = [...prev, { id: itemId, label, category }];
          showToast(
            eng
              ? `Trash picked up: ${label} (${next.length}/5)! Take it to the Trash Bin Station.`
              : `Sampah dipungut: ${label} (${next.length}/5)! Bawa ke Stasiun Tong Sampah.`,
          );
          return next;
        });
        return;
      }

      try {
        const res = await apiFetch<{
          alreadyCollected: boolean;
          xpAwarded: number;
          coinsAwarded: number;
          user: UserProfile;
        }>('/api/world/pickup', {
          method: 'POST',
          body: JSON.stringify({ kind, itemId }),
        });
        onUserUpdated(res.user);
        if (!res.alreadyCollected) {
          if (kind === 'coin') {
            showToast(eng ? '+5 Bonus Coins found!' : '+5 Koin bonus ditemukan!');
          } else {
            showToast(
              eng
                ? `${label} found (+${res.xpAwarded} XP, +${res.coinsAwarded} Coins)! Visit the Library!`
                : `${label} ditemukan (+${res.xpAwarded} XP, +${res.coinsAwarded} Koin)! Kunjungi Perpustakaan!`,
            );
          }
        }
      } catch {
        // ignore transient error
      }
    },
    [islandSlug, onUserUpdated, showToast],
  );

  const handleRaceClose = useCallback(() => {
    setShowRaceModal(false);
    loadWorldData();
  }, [loadWorldData]);

  const handleRaceFinished = useCallback(
    (updatedUser: UserProfile, rank: number, xpAwarded: number, coinsAwarded: number) => {
      onUserUpdated(updatedUser);
      showToast(
        islandSlug === 'english-island'
          ? `Finished #${rank}/5! You earned +${xpAwarded} XP & +${coinsAwarded} Coins!`
          : `Finish Posisi #${rank}/5! Kamu memperoleh +${xpAwarded} XP & +${coinsAwarded} Koin!`,
      );
      loadWorldData();
    },
    [islandSlug, onUserUpdated, showToast, loadWorldData],
  );

  const handleHotspotInteract = useCallback(
    (hotspot: InteractiveHotspot) => {
      if (hotspot.kind === 'portal' && hotspot.targetIsland) {
        switchIsland(hotspot.targetIsland);
        return;
      }
      if (hotspot.kind === 'board') {
        setActivePanel('board');
        return;
      }
      if (hotspot.kind === 'habit') {
        setInitialHabitCode(null);
        setHabitsAutoPick(Boolean(hotspot.autoOpenOnEnter));
        setShowHabitsModal(true);
        return;
      }
      if (hotspot.kind === 'math') {
        setShowMathModal(true);
        return;
      }
      if (hotspot.kind === 'clock') {
        setShowAlarmSettings(true);
        return;
      }
      if (hotspot.kind === 'hospital') {
        setShowHospitalModal(true);
        return;
      }
      if (hotspot.kind === 'library') {
        setShowPuzzleHomeworkModal(true);
        return;
      }
      if (hotspot.kind === 'playground') {
        setShowPlaygroundModal(true);
        return;
      }
      if (hotspot.kind === 'reading_corner') {
        setShowReadingCornerModal(true);
        return;
      }
      if (hotspot.kind === 'observatory') {
        setShowObservatoryModal(true);
        return;
      }
      if (hotspot.kind === 'zoo') {
        setShowZooModal(true);
        return;
      }
      if (hotspot.kind === 'sports_hall') {
        setShowSportsHallModal(true);
        return;
      }
      if (hotspot.kind === 'trash_bin') {
        setShowTrashModal(true);
        return;
      }
      if (hotspot.kind === 'tuan_guru') {
        setTuanGuruFound(true);
        setShowTuanGuruModal(true);
        return;
      }
      if (hotspot.kind === 'tall_building') {
        setShowTowerClimbModal(true);
        return;
      }
      if (hotspot.kind === 'education_office') {
        showToast(
          islandSlug === 'english-island'
            ? 'Education Office: Walk inside the open lobby & take the stairs to see staff working on Floors 1–3!'
            : 'Gedung Kantor Pendidikan: Masuk lewat lobi lantai 1 dan naik tangga untuk melihat staf bekerja di lantai 1–3!',
        );
        return;
      }
      if (hotspot.kind === 'study_house') {
        showToast(
          islandSlug === 'english-island'
            ? 'Welcome to your Personal Study House! Opening your active Study Missions...'
            : 'Selamat datang di Rumah Belajar Pribadi! Membuka daftar Misi & Progres belajarmu...',
        );
        setActivePanel('quests');
        return;
      }
      if (hotspot.kind === 'fishing') {
        setShowFishingModal(true);
        return;
      }
      if (hotspot.kind === 'market') {
        setShowMarketModal(true);
        return;
      }
      if (hotspot.kind === 'boat_race') {
        setShowBoatRaceModal(true);
        return;
      }
      if (hotspot.kind === 'english_village') {
        setShowEnglishVillageModal(true);
        return;
      }
      if (hotspot.kind === 'kite') {
        setShowKiteModal(true);
        return;
      }
      if (hotspot.kind === 'marble') {
        setShowMarbleModal(true);
        return;
      }
      if (hotspot.kind === 'maze_start') {
        setMazeState((prev) => {
          if (prev?.active && prev.islandSlug === islandSlug) return prev;
          showToast(
            islandSlug === 'english-island'
              ? 'Maze Challenge Started! Find the exit to the FINISH Gate!'
              : 'Game Taman Labirin Dimulai! Temukan jalur keluar menuju Gerbang AKHIR (FINISH)!',
          );
          return { active: true, islandSlug, startedAtMs: Date.now(), coins: 0 };
        });
        return;
      }
      if (hotspot.kind === 'maze_finish') {
        if (!mazeState?.active) {
          showToast(
            islandSlug === 'english-island'
              ? 'Enter through the START Gate (Green) first to begin the Maze Challenge!'
              : 'Masuk terlebih dahulu lewat Gerbang AWAL (Hijau) untuk memulai tantangan Taman Labirin!',
          );
          return;
        }
        if (mazeSubmittingRef.current) return;
        mazeSubmittingRef.current = true;
        const durationSec = Math.max(2, Math.round((Date.now() - mazeState.startedAtMs) / 1000));
        const coinsCollected = mazeState.coins;
        setMazeState(null);
        setMazeShowHint(false);
        apiFetch<{
          durationSec: number;
          coinsCollected: number;
          xpAwarded: number;
          coinsAwarded: number;
          heartBonus: number;
          user: UserProfile;
        }>('/api/maze/complete', {
          method: 'POST',
          body: JSON.stringify({ islandSlug, durationSec, coinsCollected }),
        })
          .then((res) => {
            onUserUpdated(res.user);
            markStationCompleted('maze_finish');
            setMazeResult({
              durationSec: res.durationSec,
              coinsCollected: res.coinsCollected,
              xpAwarded: res.xpAwarded,
              coinsAwarded: res.coinsAwarded,
              heartBonus: res.heartBonus,
            });
            loadWorldData();
          })
          .catch(() => {
            showToast(
              islandSlug === 'english-island'
                ? 'Escaped the Garden Maze!'
                : 'Berhasil keluar dari Taman Labirin!',
            );
          })
          .finally(() => {
            mazeSubmittingRef.current = false;
          });
        return;
      }
      if (hotspot.kind === 'uks') {
        void handleFullHealFromUks();
        setCivicInfoPanel('uks');
        return;
      }
      if (
        hotspot.kind === 'police' ||
        hotspot.kind === 'fire' ||
        hotspot.kind === 'pmr' ||
        hotspot.kind === 'pramuka' ||
        hotspot.kind === 'lighthouse'
      ) {
        setCivicInfoPanel(hotspot.kind);
        return;
      }
      if (hotspot.kind === 'vehicle') {
        setInteractSignal((n) => n + 1);
        return;
      }
      if (hotspot.kind === 'star') {
        showToast(
          islandSlug === 'english-island'
            ? 'Knowledge Star found! Complete NPC missions for official XP & Coins.'
            : 'Bintang Pengetahuan ditemukan! Selesaikan misi NPC untuk XP & Koin resmi.',
        );
        return;
      }
      if (hotspot.kind === 'npc' && hotspot.questCode) {
        const q = quests.find((item) => item.code === hotspot.questCode);
        if (q) {
          setActiveQuestId(q.id);
        } else {
          setActivePanel('quests');
        }
      }
    },
    [
      quests,
      switchIsland,
      showToast,
      islandSlug,
      mazeState,
      onUserUpdated,
      loadWorldData,
      handleFullHealFromUks,
    ],
  );

  const sendEmote = (emoteId: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'player:emote', emote: emoteId }));
      return;
    }
    const atMs = Date.now();
    fsEmoteRef.current = { id: emoteId, atMs };
    const found = MODERATED_EMOTES.find((e) => e.id === emoteId);
    const label =
      islandSlugRef.current === 'english-island'
        ? MODERATED_EMOTES_ENG[emoteId] || found?.label || emoteId
        : found
          ? found.label
          : emoteId;
    const myId =
      wsMyUserId && wsMyUserId > 0
        ? wsMyUserId
        : computeStableSlotId(auth.currentUser?.uid || user.uid, user.id > 0 ? user.id : undefined);
    seenFsEmoteAtRef.current.set(myId, atMs);
    emoteSeqRef.current += 1;
    setLatestEmote({ userId: myId, text: label, seq: emoteSeqRef.current });
    if (mpModeRef.current === 'firestore') {
      fsTriggerSyncRef.current?.(true);
    }
  };

  const handleConnectGoogleForMp = async () => {
    setMpAuthBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      if (!cred.user?.emailVerified) {
        throw new Error('Akun Google belum terverifikasi.');
      }
      const idToken = await cred.user.getIdToken();
      setAuthToken(idToken, 'firebase');
      setFbAuthUid(cred.user.uid);
      setMpPresenceError(null);
      setMpMode('firestore');
      showToast(`Akun Google (${cred.user.email || 'aktif'}) terhubung ke ruang live otomatis!`);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const msg =
        code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
          ? 'Jendela login Google ditutup sebelum selesai. Coba klik lagi.'
          : code === 'auth/popup-blocked'
            ? 'Pop-up login Google diblokir browser. Izinkan pop-up di browser lalu coba lagi.'
            : err instanceof Error
              ? err.message
              : 'Gagal menghubungkan akun Google.';
      showToast(msg);
    } finally {
      setMpAuthBusy(false);
    }
  };

  const isEnglishIsland = islandSlug === 'english-island';
  const xpIntoLevel = user.level >= 10 ? 150 : user.xp % 150;
  const xpPercent = user.level >= 10 ? 100 : Math.min(100, Math.round((xpIntoLevel / 150) * 100));
  const currentIslandName =
    islands.find((i) => i.slug === islandSlug)?.name ||
    (isEnglishIsland ? 'KAMPUNG INGGRIS ISLAND' : 'SMILE CENTRAL');
  const fallbackSlotId = computeStableSlotId(
    auth.currentUser?.uid || user.uid,
    mpMode === 'firestore' ? undefined : user.id > 0 ? user.id : undefined,
  );
  const effectiveMyUserId = wsMyUserId && wsMyUserId > 0 ? wsMyUserId : fallbackSlotId;
  const allRoomPlayers: IslandDirectoryPlayer[] = (() => {
    const byId = new Map<number, IslandDirectoryPlayer>();
    for (const p of remotePlayers) {
      const isMe = p.userId === effectiveMyUserId;
      byId.set(p.userId, {
        userId: p.userId,
        characterName: isMe ? user.avatarConfig?.characterName || user.displayName : p.characterName,
        xp: isMe ? user.xp : p.xp ?? 0,
        level: isMe ? user.level : p.level,
        islandSlug,
        partyCode: null,
      });
    }
    if (!byId.has(effectiveMyUserId)) {
      byId.set(effectiveMyUserId, {
        userId: effectiveMyUserId,
        characterName: user.avatarConfig?.characterName || user.displayName,
        xp: user.xp,
        level: user.level,
        islandSlug,
        partyCode: null,
      });
    }
    return Array.from(byId.values()).sort(
      (a, b) => b.xp - a.xp || b.level - a.level || a.userId - b.userId,
    );
  })();
  const playerCount = Math.max(1, allRoomPlayers.length);
  const top3RoomPlayers = allRoomPlayers.slice(0, 3);
  const getPlayersForIsland = (slug: string): IslandDirectoryPlayer[] =>
    slug === islandSlug ? allRoomPlayers : (islandPlayers[slug] ?? []);
  const getCountForIsland = (slug: string): number =>
    slug === islandSlug
      ? playerCount
      : Math.max(islandCounts[slug] ?? 0, (islandPlayers[slug] ?? []).length);
  const activeOtherIslands = ARCHIPELAGO_TABS.filter(
    (t) => t.slug !== islandSlug && getCountForIsland(t.slug) > 0,
  ).map((t) => ({
    slug: t.slug,
    label: t.label,
    count: getCountForIsland(t.slug),
    players: getPlayersForIsland(t.slug),
    unlocked: isIslandUnlocked(t.slug),
  }));
  const totalOnlineAllLevels = ARCHIPELAGO_TABS.reduce(
    (acc, t) => acc + getCountForIsland(t.slug),
    0,
  );
  const clockInfo = formatClockNow(now);
  const currentScheduleSlot = getCurrentHabitScheduleSlot(now);
  const heartsCount = displayHearts;
  const maxHeartsCount = user.maxHearts ?? 5;
  const isLowHearts = heartsCount <= 1.5;
  const activeMazeLayout = getMazeLayoutForIsland(islandSlug);
  const keysCount = (user.collectedKeys || []).length;
  const periodDisplay = isEnglishIsland
    ? clockInfo.period === 'Pagi'
      ? 'Morning'
      : clockInfo.period === 'Siang'
        ? 'Noon'
        : clockInfo.period === 'Sore'
          ? 'Afternoon'
          : 'Night'
    : clockInfo.period;
  const anyModalOpen = Boolean(
    activeQuestId ||
      activePanel ||
      showHabitsModal ||
      showMathModal ||
      showAlarmSettings ||
      showHospitalModal ||
      showPuzzleHomeworkModal ||
      showTrashModal ||
      showTuanGuruModal ||
      showRaceModal ||
      showFishingModal ||
      showTowerClimbModal ||
      showMarketModal ||
      showBoatRaceModal ||
      showEnglishVillageModal ||
      showShopModal ||
      showKiteModal ||
      showMarbleModal ||
      showPlaygroundModal ||
      showReadingCornerModal ||
      showObservatoryModal ||
      showZooModal ||
      showSportsHallModal ||
      showQrisModal ||
      shortcutPrompt !== null ||
      roomFullModal !== null ||
      mazeResult !== null ||
      civicInfoPanel !== null,
  );

  const islandMainQuestDone = quests.some(
    (q) =>
      q.islandSlug === islandSlug &&
      progress.some((p) => p.questId === q.id && p.status === 'completed'),
  );
  const effectiveCompletedStations = islandMainQuestDone && !completedStations.includes('npc')
    ? [...completedStations, 'npc']
    : completedStations;

  const isNearbyCompleted = Boolean(
    nearbyHotspot &&
      (effectiveCompletedStations.includes(nearbyHotspot.kind) ||
        (nearbyHotspot.kind === 'maze_start' &&
          effectiveCompletedStations.includes('maze_finish'))),
  );

  return (
    <div className="fixed inset-0 w-full overflow-hidden bg-sky-100">
      {/* 3D World */}
      <BabylonWorldCanvas
        islandSlug={islandSlug}
        myUserId={effectiveMyUserId}
        myAvatar={user.avatarConfig}
        myName={user.avatarConfig?.characterName || user.displayName}
        myLevel={user.level}
        collectedKeys={user.collectedKeys || []}
        remotePlayers={remotePlayers}
        latestEmote={latestEmote}
        onMoveEmit={handleMoveEmit}
        onHotspotChange={setNearbyHotspot}
        onInteract={handleHotspotInteract}
        onFallDamage={handleFallDamage}
        onPickup={handlePickup}
        onVehicleChange={(veh) => {
          setActiveVehicle(veh);
          if (veh && veh.vehicleType !== 'bicycle') {
            showToast(
              isEnglishIsland
                ? `Driving ${veh.label}! Click "5-Player Race!" for the 3D race.`
                : `Naik ${veh.label}! Tekan "Balapan 5 Peserta!" untuk lomba balap 3D.`,
            );
          }
        }}
        onRadarUpdate={setRadarSnapshot}
        completedKinds={effectiveCompletedStations}
        soundEnabled={soundEnabled}
        lowGraphics={lowGraphics}
        hornSignal={hornSignal}
        dismountSignal={dismountSignal}
        respawnSignal={respawnSignal}
        interactSignal={interactSignal}
        resetTrashSignal={resetTrashSignal}
        resetMazeSignal={resetMazeSignal}
        teleportCommand={teleportCommand}
        isModalOpen={anyModalOpen}
      />

      {/* Live Island Minimap Radar (hidden by default; positioned beneath top-right Menu) */}
      {!anyModalOpen && (
        <IslandMinimap
          snapshot={radarSnapshot}
          completedKinds={effectiveCompletedStations}
          isEnglishIsland={isEnglishIsland}
          hidden={hudMenuOpen}
          remotePlayers={remotePlayers}
          myUserId={effectiveMyUserId}
        />
      )}

      {/* Minimal Top HUD Strip (unobstructed 3D walking by default) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-1.5 sm:gap-2 px-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-1 sm:p-3">
        {/* Compact Player Badge */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2.5 rounded-xl border border-white/15 bg-slate-900/80 px-2 sm:px-2.5 py-1 sm:py-1.5 text-white shadow-lg backdrop-blur-md">
          <img
            src={SMILE_LOGO_SRC}
            alt="Logo SMILE"
            referrerPolicy="no-referrer"
            className="hidden sm:block h-6 sm:h-7 w-auto object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-bold leading-tight">
              <span className="max-w-[68px] sm:max-w-[140px] truncate">
                {user.avatarConfig?.characterName || user.displayName}
              </span>
              <span className="text-yellow-300 tabular-nums shrink-0">Lv.{user.level}</span>
            </div>
            {!isCompactLandscape && (
              <div className="mt-0.5 hidden sm:flex items-center gap-1.5">
                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-700">
                  <div
                    className="h-full bg-blue-500 transition-all"
                    style={{ width: `${xpPercent}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-300 font-mono-tabular">{user.xp} XP</span>
              </div>
            )}
          </div>
          <div className="h-5 w-px bg-white/15 shrink-0" />
          <div className="flex items-center gap-2 text-[11px] sm:text-xs font-extrabold tabular-nums">
            <button
              type="button"
              onClick={() => setShowHospitalModal(true)}
              title={
                isEnglishIsland
                  ? 'Hearts (HP) — Full hearts give +10 Healthy XP per new station! Click for Medical Clinic'
                  : 'Hati (HP) — Hati penuh memberi bonus +10 XP Sehat tiap pos baru! Klik untuk Rumah Sakit'
              }
              className={`flex items-center gap-0.5 cursor-pointer ${isLowHearts ? 'animate-pulse' : ''}`}
            >
              <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500 sm:hidden" />
              <span className="sm:hidden text-rose-300">{formatHeartsLabel(heartsCount)}</span>
              <span className="hidden sm:flex items-center gap-0.5">
                {Array.from({ length: maxHeartsCount }).map((_, idx) => {
                  const isFull = heartsCount >= idx + 1;
                  const isHalf = !isFull && heartsCount >= idx + 0.5;
                  return (
                    <span key={idx} className="relative inline-flex h-3.5 w-3.5 items-center justify-center">
                      <Heart
                        className={`h-3.5 w-3.5 ${
                          isFull ? 'fill-rose-500 text-rose-500' : 'text-slate-600'
                        }`}
                      />
                      {isHalf && (
                        <span className="pointer-events-none absolute inset-y-0 left-0 w-1/2 overflow-hidden">
                          <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" />
                        </span>
                      )}
                    </span>
                  );
                })}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowShopModal(true)}
              title={isEnglishIsland ? 'Explorer Shop & Top Up' : 'Toko Penjelajah & Top Up Koin'}
              className="inline-flex items-center gap-0.5 text-yellow-300 hover:text-yellow-200 cursor-pointer"
            >
              <Coins className="h-3.5 w-3.5" />
              {user.coins}
            </button>
            <button
              type="button"
              onClick={() => setShowPuzzleHomeworkModal(true)}
              title={
                isEnglishIsland
                  ? 'Map Keys & Library Homework'
                  : 'Kunci Peta & Tugas PR Perpustakaan'
              }
              className="inline-flex items-center gap-0.5 text-amber-300 hover:text-amber-200 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {keysCount}
            </button>
          </div>
        </div>

        {/* Right Compact Island Badge + Live Verification/Code Alerts + Sound + ⋮ Menu ▾ Toggle */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {user.role === 'admin' && adminPendingVerifications.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenAdminDashboard()}
              title={`Ada ${adminPendingVerifications.length} pelanggan meminta verifikasi`}
              className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-600 px-2.5 sm:px-3 py-1.5 text-xs font-extrabold text-white shadow-lg hover:bg-rose-500 animate-pulse cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <span>Verifikasi ({adminPendingVerifications.length})</span>
            </button>
          )}
          {!user.premiumUnlocked && incomingAdminCode && (
            <button
              type="button"
              onClick={() => {
                setPendingShortcutSlug(null);
                setQrisTargetLabel('Aktivasi Koneksi Game Menyeluruh (Lv. 1–10)');
                setShowQrisModal(true);
              }}
              title="Kode aktivasi dari Admin sudah masuk otomatis!"
              className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-600 px-2.5 sm:px-3 py-1.5 text-xs font-extrabold text-white shadow-lg hover:bg-emerald-500 animate-pulse cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5 shrink-0" />
              <span>Kode Masuk! Aktifkan</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActivePanel('islands')}
            title="Pilih Pulau & Level Petualangan (Lv.1–10 · Maks. 20 Pemain/Level)"
            className="hidden sm:flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-md hover:bg-slate-800 cursor-pointer"
          >
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <MapPin className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
            <span className="max-w-[140px] truncate">{currentIslandName}</span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                playerCount >= maxPlayers
                  ? 'bg-rose-500/30 text-rose-200'
                  : 'bg-emerald-500/20 text-emerald-200'
              }`}
            >
              {playerCount}/{maxPlayers}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-white/15 bg-slate-900/80 text-white shadow-lg backdrop-blur-md hover:bg-slate-800 cursor-pointer"
            title={
              isFullscreen
                ? isEnglishIsland
                  ? 'Exit Fullscreen'
                  : 'Keluar Layar Penuh'
                : isEnglishIsland
                  ? 'Fullscreen Mode'
                  : 'Mode Layar Penuh (Fullscreen)'
            }
            aria-label={isFullscreen ? 'Keluar Layar Penuh' : 'Mode Layar Penuh'}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-yellow-300" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-sky-300" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setHudMenuOpen(false);
              setMusicMenuOpen((v) => !v);
            }}
            aria-expanded={musicMenuOpen}
            className={`relative flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border shadow-lg backdrop-blur-md cursor-pointer transition-colors ${
              musicMenuOpen
                ? 'border-emerald-300 bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                : 'border-white/15 bg-slate-900/80 text-white hover:bg-slate-800'
            }`}
            title={
              isEnglishIsland
                ? 'Background Music (5 tracks, Volume & Mute)'
                : 'Musik Latar (5 lagu, Volume & MUTE)'
            }
            aria-label={isEnglishIsland ? 'Background Music Settings' : 'Pengaturan Musik Latar'}
          >
            <Music
              className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${
                musicMenuOpen
                  ? 'text-slate-950'
                  : bgmMuted
                    ? 'text-rose-300'
                    : bgmPlaying
                      ? 'text-emerald-300'
                      : 'text-slate-300'
              }`}
            />
            {bgmMuted && !musicMenuOpen && (
              <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-slate-900 bg-rose-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-white/15 bg-slate-900/80 text-white shadow-lg backdrop-blur-md hover:bg-slate-800 cursor-pointer"
            title={
              isEnglishIsland
                ? soundEnabled
                  ? 'Mute sound effects'
                  : 'Unmute sound effects'
                : soundEnabled
                  ? 'Matikan efek suara'
                  : 'Nyalakan efek suara'
            }
            aria-label={isEnglishIsland ? 'Toggle Sound Effects' : 'Aktif/Nonaktifkan Efek Suara'}
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-300" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-rose-300" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMusicMenuOpen(false);
              setHudMenuOpen((v) => !v);
            }}
            aria-expanded={hudMenuOpen}
            className={`flex h-8 sm:h-9 items-center gap-1 rounded-xl border px-2 sm:px-3 text-xs font-extrabold shadow-lg backdrop-blur-md cursor-pointer transition-colors ${
              hudMenuOpen
                ? 'border-yellow-300 bg-yellow-400 text-slate-950 hover:bg-yellow-300'
                : 'border-yellow-300/45 bg-slate-900/85 text-white hover:bg-slate-800'
            }`}
            title={
              isEnglishIsland
                ? hudMenuOpen
                  ? 'Hide Menu'
                  : 'Open Menu, Islands & Quests'
                : hudMenuOpen
                  ? 'Sembunyikan Menu'
                  : 'Buka Menu Pulau, Misi & Pengaturan'
            }
          >
            <MoreVertical className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">
              {hudMenuOpen
                ? isEnglishIsland
                  ? 'Close'
                  : 'Tutup'
                : 'Menu'}
            </span>
            {hudMenuOpen ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0 hidden sm:block" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 hidden sm:block" />
            )}
          </button>
        </div>
      </div>

      {/* Background Music Control Popover */}
      {musicMenuOpen && !anyModalOpen && (
        <>
          <button
            type="button"
            aria-label={isEnglishIsland ? 'Close music panel' : 'Tutup panel musik'}
            onClick={() => setMusicMenuOpen(false)}
            className="fixed inset-0 z-25 bg-slate-950/25 cursor-default"
          />
          <div className="pointer-events-auto fixed top-13 sm:top-15 right-2 sm:right-3 w-[min(320px,calc(100vw-1rem))] z-30">
            <BackgroundMusicPanel
              english={isEnglishIsland}
              onClose={() => setMusicMenuOpen(false)}
            />
          </div>
        </>
      )}

      {/* Expandable Floating Menu Drawer (Shown only when ⋮ Menu ▾ is clicked) */}
      {hudMenuOpen && !anyModalOpen && (
        <>
          <button
            type="button"
            aria-label={isEnglishIsland ? 'Close menu backdrop' : 'Tutup menu'}
            onClick={() => setHudMenuOpen(false)}
            className="fixed inset-0 z-25 bg-slate-950/35 backdrop-blur-[1px] cursor-default"
          />
          <div className="pointer-events-auto fixed top-13 sm:top-15 right-2 sm:right-3 left-2 sm:left-auto sm:w-[660px] max-w-[calc(100vw-1rem)] max-h-[calc(100vh-4rem)] overflow-y-auto z-30 rounded-2xl border border-white/20 bg-slate-900/95 p-3 sm:p-4 text-white shadow-2xl backdrop-blur-md space-y-3">
            {/* Row 1: XP Status + Live Clock & 7 Kebiasaan Schedule */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-800/75 px-3 py-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="text-yellow-300">{currentIslandName}</span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-300 tabular-nums">
                    <span
                      className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-amber-400'}`}
                    />
                    {playerCount}/{maxPlayers} {isEnglishIsland ? 'Players' : 'Pemain'} ({roomId})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-700">
                    <div
                      className="h-full bg-blue-500 transition-all"
                      style={{ width: `${xpPercent}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono-tabular text-slate-300">
                    Lv.{user.level} / 10 · {user.xp} XP
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleLowGraphics}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                    lowGraphics
                      ? 'border-amber-300/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                      : 'border-white/20 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                  }`}
                  title={
                    isEnglishIsland
                      ? 'Switch 3D resolution for smoother performance on budget phones'
                      : 'Ubah kualitas grafis 3D agar lebih ringan di HP berspesifikasi rendah'
                  }
                >
                  <span>
                    {isEnglishIsland
                      ? `Graphics: ${lowGraphics ? 'Eco' : 'Normal'}`
                      : `Grafis: ${lowGraphics ? 'Hemat' : 'Normal'}`}
                  </span>
                </button>
                <PWAInstallButton compact english={isEnglishIsland} />
                <button
                  type="button"
                  onClick={() => {
                    setHudMenuOpen(false);
                    setShowAlarmSettings(true);
                  }}
                  className="flex items-center gap-2 rounded-xl border border-amber-300/35 bg-slate-900/90 px-3 py-1.5 text-left hover:bg-slate-800 cursor-pointer"
              >
                <Clock className="h-4 w-4 text-yellow-300 shrink-0" />
                <div>
                  <div className="flex items-center gap-2 text-xs font-extrabold">
                    <span className="font-mono-tabular text-yellow-300">{clockInfo.hhmmss}</span>
                    <span className="text-emerald-300">{periodDisplay}</span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-300">
                    <Bell className="h-3 w-3 text-amber-300" />
                    <span>
                      {currentScheduleSlot.category} ({currentScheduleSlot.startHHMM}–{currentScheduleSlot.endHHMM})
                    </span>
                  </div>
                </div>
                </button>
              </div>
            </div>

            {/* Row 2: Island Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                  {isEnglishIsland ? 'Switch Island' : 'Pilih Pulau Petualangan'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setHudMenuOpen(false);
                    setActivePanel('islands');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-blue-500 cursor-pointer"
                >
                  <Compass className="h-3 w-3" />
                  <span>{isEnglishIsland ? 'All Islands' : 'Daftar Pulau'}</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {ARCHIPELAGO_TABS.map((tab) => {
                  const unlocked = isIslandUnlocked(tab.slug);
                  const tabLabel =
                    isEnglishIsland && tab.slug === 'english-island'
                      ? 'English Village'
                      : tab.label;
                  return (
                    <button
                      key={tab.slug}
                      type="button"
                      onClick={() => {
                        switchIsland(tab.slug);
                        setHudMenuOpen(false);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        islandSlug === tab.slug
                          ? 'bg-blue-600 text-white'
                          : unlocked
                            ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                            : 'bg-slate-800/50 text-slate-400/80 hover:bg-slate-800'
                      }`}
                    >
                      {!unlocked && <Lock className="h-3 w-3 text-amber-300" />}
                      <span>{tabLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 3: Action Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setActivePanel('quests');
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-700 cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
                <span>{isEnglishIsland ? 'Quests' : 'Misi'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setShowMathModal(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300/35 bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
              >
                <Calculator className="h-3.5 w-3.5 shrink-0" />
                <span>{isEnglishIsland ? 'Quick Math 5' : 'Hitung Cepat 5'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setActivePanel('minigames');
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cyan-300/40 bg-cyan-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-cyan-600 cursor-pointer"
              >
                <Gamepad2 className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
                <span>{isEnglishIsland ? 'Mini-Games' : 'Mini-Game'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setShowEnglishVillageModal(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-600 cursor-pointer"
              >
                <GraduationCap className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
                <span>{isEnglishIsland ? 'English Village' : 'Kampung Inggris'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setShowShopModal(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-amber-500 cursor-pointer"
              >
                <Store className="h-3.5 w-3.5 text-yellow-100 shrink-0" />
                <span>{isEnglishIsland ? 'Shop' : 'Toko'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setPendingShortcutSlug(null);
                  setQrisTargetLabel('Pintas Semua Level (Lv. 2–10)');
                  setShowQrisModal(true);
                }}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold cursor-pointer ${
                  user.premiumUnlocked
                    ? 'border-emerald-300/40 bg-emerald-600 text-white hover:bg-emerald-500'
                    : incomingAdminCode
                      ? 'border-emerald-300 bg-emerald-500 text-white hover:bg-emerald-400 animate-pulse'
                      : 'border-amber-300/50 bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 hover:brightness-105'
                }`}
              >
                {user.premiumUnlocked ? (
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <QrCode className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {user.premiumUnlocked
                    ? isEnglishIsland
                      ? 'All Lv.1–10 Active ✓'
                      : 'Akses Lv.1–10 ✓'
                    : incomingAdminCode
                      ? isEnglishIsland
                        ? 'Code Ready! Activate'
                        : 'Kode Masuk! Aktifkan'
                      : isEnglishIsland
                        ? 'Top-Up Shortcut'
                        : 'Top-Up Pintas Lv.2–10'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setInitialHabitCode(null);
                  setHabitsAutoPick(false);
                  setShowHabitsModal(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <ClipboardCheck className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
                <span>{isEnglishIsland ? '7 Habits' : '7 Kebiasaan'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setShowTrashModal(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-lime-400/35 bg-teal-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 text-lime-300 shrink-0" />
                <span className="tabular-nums">
                  {isEnglishIsland ? 'Trash' : 'Sampah'} ({carriedTrash.length}/5)
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setShowTuanGuruModal(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-emerald-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                <Trees className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
                <span>
                  {isEnglishIsland
                    ? tuanGuruFound
                      ? 'Tutor ✓'
                      : 'Find Tutor'
                    : tuanGuruFound
                      ? 'Tuan Guru ✓'
                      : 'Cari Tuan Guru'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setTeleportCommand((prev) => ({ target: 'tall_building', seq: (prev?.seq ?? 0) + 1 }));
                  showToast(
                    isEnglishIsland
                      ? 'Heading to the 5-Story Adventure Tower — enter and climb the stairs!'
                      : 'Menuju gerbang Gedung Petualang 5 Tingkat — silakan masuk dan naik tangga ke atap!',
                  );
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-300/40 bg-sky-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                <span>{isEnglishIsland ? 'Tower' : 'Gedung'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setTeleportCommand((prev) => ({ target: 'maze', seq: (prev?.seq ?? 0) + 1 }));
                  showToast(
                    isEnglishIsland
                      ? 'Heading to the Maze START Gate! Enter the green gate to begin.'
                      : 'Menuju Gerbang AWAL Taman Labirin! Masuk lewat gerbang hijau untuk mulai.',
                  );
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-green-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-green-800 cursor-pointer"
              >
                <Timer className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
                <span>{isEnglishIsland ? 'Maze' : 'Labirin'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setShowPuzzleHomeworkModal(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
                <span>{isEnglishIsland ? 'Homework & Map' : 'PR & Peta'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  setActivePanel('party');
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-700 cursor-pointer"
              >
                <Users className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>{isEnglishIsland ? 'Online Players' : 'Pemain Online'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  loadWorldData();
                  setActivePanel('leaderboard');
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-700 cursor-pointer"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span>{isEnglishIsland ? 'Ranks' : 'Peringkat'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHudMenuOpen(false);
                  onOpenAvatar();
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-700 cursor-pointer"
              >
                <UserCog className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                <span>Avatar</span>
              </button>
              {(user.role === 'teacher' || user.role === 'admin') && (
                <button
                  type="button"
                  onClick={() => {
                    setHudMenuOpen(false);
                    onOpenTeacherDashboard();
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white shadow hover:bg-emerald-700 cursor-pointer"
                >
                  <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                  <span>{isEnglishIsland ? 'Teacher Panel' : 'Dashboard Guru'}</span>
                </button>
              )}
              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    setHudMenuOpen(false);
                    onOpenAdminDashboard();
                  }}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold shadow cursor-pointer ${
                    adminPendingVerifications.length > 0
                      ? 'bg-rose-600 text-white hover:bg-rose-500 animate-pulse'
                      : 'bg-amber-400 text-slate-950 hover:bg-amber-500'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Admin
                    {adminPendingVerifications.length > 0
                      ? ` (${adminPendingVerifications.length})`
                      : ''}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={savingExit}
                onClick={() => {
                  setHudMenuOpen(false);
                  handleSaveAndExit();
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300/35 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-slate-700 hover:text-white cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isEnglishIsland
                    ? savingExit
                      ? 'Saving...'
                      : 'Save & Exit'
                    : savingExit
                      ? 'Menyimpan...'
                      : 'Simpan & Keluar'}
                </span>
              </button>
            </div>

            {/* Row 4: Quick Emotes & Controls Hint */}
            <div className="space-y-1.5 border-t border-white/10 pt-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <Smile className="h-4 w-4 text-yellow-300 shrink-0" />
                {MODERATED_EMOTES.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => {
                      sendEmote(em.id);
                      setHudMenuOpen(false);
                    }}
                    className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isEnglishIsland ? MODERATED_EMOTES_ENG[em.id] || em.label : em.label}
                  </button>
                ))}
              </div>
              <div className="hidden md:block text-[11px] text-slate-300">
                {isEnglishIsland
                  ? 'Controls: WASD Move · Shift Run · Space Jump · E Drive / Interact · F Exit Vehicle'
                  : 'Kontrol Keyboard: WASD Gerak · Shift Lari · Space Lompat · E Naik / Interaksi · F Turun Kendaraan'}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Active 7 Kebiasaan Automatic Schedule Reminder Banner */}
      {activeScheduleReminder && (
        <div className="pointer-events-auto fixed top-13 sm:top-16 left-1/2 z-40 w-[92vw] max-w-lg -translate-x-1/2 rounded-2xl border-2 border-yellow-400 bg-slate-900/95 p-3 sm:p-4 text-white shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400 text-slate-950">
                <Bell className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-yellow-300 font-mono-tabular">
                  JADWAL OTOMATIS 7 KEBIASAAN · {activeScheduleReminder.startHHMM}–{activeScheduleReminder.endHHMM}
                </div>
                <div className="text-sm font-extrabold text-white">
                  {activeScheduleReminder.title}
                </div>
                <p className="mt-1 text-xs text-slate-200 leading-relaxed">
                  {activeScheduleReminder.reminderNote}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveScheduleReminder(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Tutup pengingat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveScheduleReminder(null)}
              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              Nanti Saja
            </button>
            <button
              type="button"
              onClick={() => {
                setInitialHabitCode(activeScheduleReminder.habitCode);
                setActiveScheduleReminder(null);
                setShowHabitsModal(true);
              }}
              className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              Kerjakan Misi Kebiasaan
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification (always above modals) */}
      {toast && !activeScheduleReminder && (
        <div className="pointer-events-none fixed top-13 sm:top-16 left-1/2 z-[70] max-w-[90vw] -translate-x-1/2 rounded-xl border border-yellow-300/40 bg-slate-900/95 px-3.5 py-2 text-center text-xs font-bold text-yellow-200 shadow-xl backdrop-blur-md">
          {toast}
        </div>
      )}

      {/* Compact Open Multiplayer Level Presence & Live Directory HUD Card */}
      {!anyModalOpen && !hudMenuOpen && !mazeState?.active && (
        <div
          className={`pointer-events-auto fixed top-[max(3.15rem,calc(env(safe-area-inset-top)+2.7rem))] sm:top-15 left-[max(0.5rem,env(safe-area-inset-left))] sm:left-3 z-20 rounded-xl border border-white/15 bg-slate-900/80 text-white shadow-lg backdrop-blur-md transition-all ${
            top3Collapsed ? 'px-2 py-1' : 'w-[188px] sm:w-[232px] p-2'
          }`}
        >
          <button
            type="button"
            onClick={() => setTop3Collapsed((v) => !v)}
            className="flex w-full items-center justify-between gap-1.5 text-left cursor-pointer"
            title={top3Collapsed ? 'Lihat Pemain Online & Top Poin Level Ini' : 'Perkecil Panel Pemain'}
          >
            <span className="inline-flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-[11px] font-extrabold">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <Users className="h-3 w-3 text-cyan-300 shrink-0" />
              <span className="tabular-nums whitespace-nowrap">
                {playerCount}/{maxPlayers}
                <span className="hidden sm:inline">
                  {' '}
                  {isEnglishIsland ? 'In Level' : 'Di Level'}
                </span>
              </span>
              {playerCount >= maxPlayers && (
                <span className="rounded bg-rose-500 px-1 py-0.2 text-[9px] font-black text-white">
                  PENUH
                </span>
              )}
            </span>
            {top3Collapsed ? (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            )}
          </button>

          {!top3Collapsed && (
            <div className="mt-1 flex items-center justify-between gap-1 text-[9px] font-bold">
              <span
                className={
                  wsConnected && mpMode === 'firestore'
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }
              >
                {wsConnected
                  ? mpMode === 'firestore'
                    ? isEnglishIsland
                      ? 'Auto Live · Up to 20 Players'
                      : 'Otomatis Live · Maks. 20 Pemain'
                    : 'Mode Lokal (Fallback)'
                  : mpPresenceError || 'Menghubungkan Multiplayer...'}
              </span>
            </div>
          )}

          {recentJoinBanner && (
            <div className="mt-1 rounded-lg bg-emerald-500/20 border border-emerald-400/35 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200 truncate">
              + {recentJoinBanner.name} {isEnglishIsland ? 'joined!' : 'bergabung!'}
            </div>
          )}

          {!top3Collapsed && (
            <div className="mt-1.5 border-t border-white/10 pt-1.5 space-y-1">
              <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-amber-300">
                <span>
                  {isEnglishIsland ? 'Live Players Here' : 'Pemain Aktif di Level Ini'}
                </span>
                <Trophy className="h-2.5 w-2.5 text-amber-300" />
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1 pr-0.5">
                {allRoomPlayers.map((p, idx) => {
                  const isMe = p.userId === effectiveMyUserId;
                  const rankBadge =
                    idx === 0
                      ? 'text-yellow-300'
                      : idx === 1
                        ? 'text-slate-200'
                        : idx === 2
                          ? 'text-amber-500'
                          : 'text-slate-400';
                  return (
                    <div
                      key={p.userId}
                      className={`flex items-center justify-between gap-1 rounded-md px-1.5 py-0.5 text-[10px] ${
                        isMe ? 'bg-blue-600/35 font-bold text-white' : 'bg-white/5 text-slate-200'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span className={`font-black tabular-nums ${rankBadge}`}>{idx + 1}.</span>
                        <span className="truncate">
                          {p.characterName}
                          {isMe ? (isEnglishIsland ? ' (You)' : ' (Kamu)') : ''}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono-tabular text-[10px] font-bold text-cyan-300">
                        {p.xp} XP
                      </span>
                    </div>
                  );
                })}
              </div>
              {activeOtherIslands.length > 0 && (
                <div className="pt-1 space-y-1 border-t border-white/10">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-cyan-300">
                    {isEnglishIsland ? 'Active in Other Levels' : 'Aktif di Level Lain'}
                  </div>
                  {activeOtherIslands.slice(0, 2).map((item) => (
                    <button
                      key={item.slug}
                      type="button"
                      onClick={() => switchIsland(item.slug)}
                      className="flex w-full items-center justify-between gap-1 rounded-md border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-1 text-left text-[9px] font-bold text-cyan-100 hover:bg-cyan-500/25 cursor-pointer"
                      title={`Gabung langsung ke ${item.label}`}
                    >
                      <span className="truncate">
                        {item.label}:{' '}
                        {item.players
                          .slice(0, 2)
                          .map((p) => p.characterName)
                          .join(', ')}
                        {item.players.length > 2 ? ` +${item.players.length - 2}` : ''}
                      </span>
                      <span className="shrink-0 tabular-nums text-cyan-200">
                        {item.count}/{maxPlayers} →
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => setActivePanel('party')}
                className="mt-1 flex w-full items-center justify-between gap-1 rounded-md border border-white/15 bg-white/10 px-1.5 py-1 text-[9px] font-extrabold text-white hover:bg-white/20 cursor-pointer"
              >
                <span>
                  {isEnglishIsland ? 'Monitor All Levels' : 'Pantau Semua Level'}
                </span>
                <span className="tabular-nums text-emerald-300">
                  {totalOnlineAllLevels} Online →
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Active Taman Labirin Game HUD */}
      {mazeState?.active && !anyModalOpen && (
        <div className="pointer-events-auto fixed top-13 left-2.5 lg:top-16 lg:left-4 z-30 w-56 sm:w-64 rounded-2xl border border-emerald-400/40 bg-slate-900/90 p-3 text-white shadow-2xl backdrop-blur-md space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-300">
              <Timer className="h-4 w-4" />
              <span>{isEnglishIsland ? 'Garden Maze Challenge' : 'Tantangan Taman Labirin'}</span>
            </div>
            <span className="font-mono-tabular rounded-lg bg-emerald-500/20 px-2 py-0.5 text-xs font-black text-yellow-300">
              {Math.max(0, Math.floor((now.getTime() - mazeState.startedAtMs) / 1000))}
              {isEnglishIsland ? 's' : 'd'}
            </span>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-200">
            <span>
              {isEnglishIsland
                ? 'START (Green) → FINISH (Gold)'
                : 'AWAL (Hijau) → AKHIR (Emas)'}
            </span>
            <span className="font-bold text-yellow-300 tabular-nums">
              {isEnglishIsland ? 'Coins' : 'Koin'}: {mazeState.coins}/3
            </span>
          </div>

          {mazeShowHint && (() => {
            const m = activeMazeLayout;
            const n = m.size;
            const cell = 84 / n;
            const off = 8;
            const pt = (c: number, r: number) =>
              `${(off + (c + 0.5) * cell).toFixed(1)},${(off + (r + 0.5) * cell).toFixed(1)}`;
            const startPt = pt(m.startCol, n - 1);
            const endPt = pt(m.endCol, 0);
            const pathPts = [
              `${(off + (m.startCol + 0.5) * cell).toFixed(1)},97`,
              ...m.solutionPath.map((p) => pt(p.c, p.r)),
              `${(off + (m.endCol + 0.5) * cell).toFixed(1)},3`,
            ].join(' ');
            const [sx, sy] = startPt.split(',').map(Number);
            const [ex, ey] = endPt.split(',').map(Number);

            return (
              <div className="rounded-xl bg-slate-950/90 p-2 text-center">
                <div className="mb-1 text-[10px] font-bold text-emerald-300">
                  {n}×{n} · {m.difficultyLabel}
                </div>
                <svg viewBox="0 0 100 100" className="mx-auto h-32 w-32">
                  <rect x="0" y="0" width="100" height="100" fill="#064E3B" rx="6" />
                  {/* Outer border walls with start/end openings */}
                  {Array.from({ length: n }).map((_, c) => (
                    <g key={`tb-${c}`}>
                      {c !== m.endCol && (
                        <line
                          x1={off + c * cell}
                          y1={off}
                          x2={off + (c + 1) * cell}
                          y2={off}
                          stroke="#6EE7B7"
                          strokeWidth="1.6"
                        />
                      )}
                      {c !== m.startCol && (
                        <line
                          x1={off + c * cell}
                          y1={off + n * cell}
                          x2={off + (c + 1) * cell}
                          y2={off + n * cell}
                          stroke="#6EE7B7"
                          strokeWidth="1.6"
                        />
                      )}
                    </g>
                  ))}
                  <line x1={off} y1={off} x2={off} y2={off + n * cell} stroke="#6EE7B7" strokeWidth="1.6" />
                  <line
                    x1={off + n * cell}
                    y1={off}
                    x2={off + n * cell}
                    y2={off + n * cell}
                    stroke="#6EE7B7"
                    strokeWidth="1.6"
                  />
                  {/* Interior vertical walls */}
                  {m.vWalls.map((row, r) =>
                    row.map((w, c) =>
                      w === 1 ? (
                        <line
                          key={`vw-${r}-${c}`}
                          x1={off + (c + 1) * cell}
                          y1={off + r * cell}
                          x2={off + (c + 1) * cell}
                          y2={off + (r + 1) * cell}
                          stroke="#6EE7B7"
                          strokeWidth="1.3"
                        />
                      ) : null,
                    ),
                  )}
                  {/* Interior horizontal walls */}
                  {m.hWalls.map((row, r) =>
                    row.map((w, c) =>
                      w === 1 ? (
                        <line
                          key={`hw-${r}-${c}`}
                          x1={off + c * cell}
                          y1={off + (r + 1) * cell}
                          x2={off + (c + 1) * cell}
                          y2={off + (r + 1) * cell}
                          stroke="#6EE7B7"
                          strokeWidth="1.3"
                        />
                      ) : null,
                    ),
                  )}
                  {/* BFS solution path */}
                  <polyline
                    points={pathPts}
                    fill="none"
                    stroke="#FACC15"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx={sx} cy={sy} r="3.4" fill="#22C55E" />
                  <circle cx={ex} cy={ey} r="3.4" fill="#FDE047" />
                </svg>
                <div className="mt-1 text-[10px] text-amber-200">
                  {isEnglishIsland
                    ? 'Follow the yellow path from Green to Gold!'
                    : 'Ikuti jalur kuning dari Hijau ke Emas!'}
                </div>
              </div>
            );
          })()}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMazeShowHint((v) => !v)}
              className="flex-1 rounded-lg bg-slate-800 px-2 py-1.5 text-[11px] font-bold text-sky-300 hover:bg-slate-700 cursor-pointer"
            >
              {isEnglishIsland
                ? mazeShowHint
                  ? 'Hide Map'
                  : 'Map Hint'
                : mazeShowHint
                  ? 'Tutup Peta'
                  : 'Petunjuk Peta'}
            </button>
            <button
              type="button"
              onClick={() => {
                setResetMazeSignal((n) => n + 1);
                setMazeState({
                  active: true,
                  islandSlug,
                  startedAtMs: Date.now(),
                  coins: 0,
                });
              }}
              className="rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              {isEnglishIsland ? 'Restart' : 'Ulangi'}
            </button>
          </div>
        </div>
      )}

      {/* Active Driving Vehicle HUD Banner */}
      {activeVehicle && !anyModalOpen && (
        <div
          className={`pointer-events-auto fixed z-30 flex flex-wrap items-center rounded-2xl border border-sky-300/40 bg-slate-900/90 text-white shadow-xl backdrop-blur-md ${
            isCompactLandscape
              ? 'top-13 right-2.5 gap-1.5 px-2.5 py-1.5'
              : 'bottom-44 sm:bottom-12 right-3 sm:right-4 gap-2 px-3.5 py-2'
          }`}
        >
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
              {isEnglishIsland ? 'Driving' : 'Sedang Berkendara'}
            </div>
            <div className="text-xs font-extrabold">{activeVehicle.label}</div>
          </div>
          <button
            type="button"
            onClick={() => setHornSignal((n) => n + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-slate-800 px-2 py-1 text-[11px] sm:text-xs font-bold text-yellow-300 hover:bg-slate-700 cursor-pointer"
            title={isEnglishIsland ? 'Sound Horn (H)' : 'Bunyikan Klakson (H)'}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>{isEnglishIsland ? 'Horn (H)' : 'Klakson (H)'}</span>
          </button>
          {activeVehicle.vehicleType !== 'bicycle' && (
            <button
              type="button"
              onClick={() => setShowRaceModal(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] sm:text-xs font-extrabold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>{isEnglishIsland ? '5-Player Race!' : 'Balapan 5 Peserta!'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setDismountSignal((n) => n + 1)}
            className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] sm:text-xs font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
          >
            {isEnglishIsland ? 'Exit (F)' : 'Turun (F)'}
          </button>
        </div>
      )}

      {/* Proximity Prompt */}
      {nearbyHotspot && !anyModalOpen && (
        <div
          className={`pointer-events-auto fixed left-1/2 z-30 -translate-x-1/2 flex justify-center ${
            isCompactLandscape
              ? 'bottom-[max(0.9rem,calc(env(safe-area-inset-bottom,0px)+0.65rem))] w-[240px] max-w-[48vw]'
              : 'bottom-40 sm:bottom-10 w-[90vw] max-w-md'
          }`}
        >
          <button
            type="button"
            onClick={() => handleHotspotInteract(nearbyHotspot)}
            className="flex items-center gap-2.5 sm:gap-3 rounded-2xl border border-yellow-300 bg-slate-900/90 px-3.5 py-2 sm:px-5 sm:py-2.5 text-left text-white shadow-xl backdrop-blur-md hover:bg-slate-800 cursor-pointer"
          >
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg bg-yellow-400 text-xs font-extrabold text-slate-950">
              E
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-extrabold text-yellow-300">
                <span className="truncate">{nearbyHotspot.label}</span>
                {isNearbyCompleted && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    {isEnglishIsland ? 'Done' : 'Selesai'}
                  </span>
                )}
              </div>
              <div className="truncate text-[10px] sm:text-[11px] text-slate-200">{nearbyHotspot.sublabel}</div>
            </div>
          </button>
        </div>
      )}

      {/* Low-Heart Warning Banner */}
      {isLowHearts && !anyModalOpen && (
        <div className="pointer-events-auto fixed left-1/2 top-14 sm:top-16 z-30 -translate-x-1/2 flex items-center gap-2 rounded-xl border border-rose-400 bg-rose-950/92 px-3.5 py-2 text-xs text-rose-100 shadow-xl backdrop-blur-md">
          <Heart className="h-4 w-4 fill-rose-500 text-rose-400 shrink-0 animate-pulse" />
          <span className="font-bold">
            Hati hampir habis ({formatHeartsLabel(heartsCount)}/{maxHeartsCount})! Kunjungi{' '}
            <strong className="text-yellow-300">UKS</strong> atau{' '}
            <strong className="text-yellow-300">Rumah Sakit</strong> agar penuh lagi.
          </span>
          <button
            type="button"
            onClick={() => setShowHospitalModal(true)}
            className="rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-rose-400 cursor-pointer whitespace-nowrap"
          >
            Pulihkan
          </button>
        </div>
      )}

      {/* Quiz Modal */}
      {activeQuestId !== null && (
        <QuizModal
          questId={activeQuestId}
          onClose={() => {
            setActiveQuestId(null);
            loadWorldData();
          }}
          onProgressUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('npc');
            loadWorldData();
          }}
          onWrongAnswer={(reason) => {
            void handleHalfHeartDamage(reason);
          }}
          onQuestCompletedHeart={(newHearts, gained) => {
            persistLocalHearts(newHearts);
            showToast(
              `🎉 Misi selesai! +${gained} Hati utuh! Sisa ${formatHeartsLabel(newHearts)}/${maxHeartsCount} Hati.`,
            );
          }}
        />
      )}

      {/* 5-Question Basic Arithmetic Challenge Modal */}
      {showMathModal && (
        <MathChallengeModal
          onClose={() => {
            setShowMathModal(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('math');
            loadWorldData();
          }}
          onWrongAnswer={(wrongCount) => {
            void handleHalfHeartDamage(`Hitung Cepat (${wrongCount} salah)`, wrongCount);
          }}
        />
      )}

      {/* Automatic Daily Schedule & Real-Time Clock Modal */}
      {showAlarmSettings && (
        <AlarmSettingsModal
          now={now}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled((v) => !v)}
          onSelectHabitFromSchedule={(habitCode) => {
            setShowAlarmSettings(false);
            setInitialHabitCode(habitCode);
            setHabitsAutoPick(false);
            setShowHabitsModal(true);
          }}
          onClose={() => setShowAlarmSettings(false)}
        />
      )}

      {/* 7 Kebiasaan Anak Indonesia Hebat Modal */}
      {showHabitsModal && (
        <HabitsModal
          currentLevel={user.level}
          completions={habitCompletions}
          initialHabitCode={initialHabitCode}
          autoPickMode={habitsAutoPick}
          currentHour={now.getHours()}
          onClose={() => {
            setShowHabitsModal(false);
            setInitialHabitCode(null);
            setHabitsAutoPick(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('habit');
            loadWorldData();
          }}
        />
      )}

      {/* Rumah Sakit / Pos Medis Modal */}
      {showHospitalModal && (
        <HospitalModal
          user={user}
          displayHearts={displayHearts}
          onClose={() => {
            setShowHospitalModal(false);
            loadWorldData();
          }}
          onUpdated={(updated, healedHearts) => {
            if (typeof healedHearts === 'number') {
              persistLocalHearts(healedHearts);
            } else if (typeof updated.hearts === 'number') {
              persistLocalHearts(updated.hearts);
            }
            onUserUpdated(updated);
            markStationCompleted('hospital');
            loadWorldData();
          }}
          onOpenQuiz={() => setCivicInfoPanel('hospital')}
        />
      )}

      {/* Perpustakaan PR & Teka-Teki Kunci Peta Modal */}
      {showPuzzleHomeworkModal && (
        <PuzzleHomeworkModal
          user={user}
          islandSlug={islandSlug}
          onClose={() => {
            setShowPuzzleHomeworkModal(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('library');
            loadWorldData();
          }}
        />
      )}

      {showPlaygroundModal && (
        <PlaygroundModal
          soundEnabled={soundEnabled}
          onClose={() => setShowPlaygroundModal(false)}
        />
      )}
      {showReadingCornerModal && (
        <ReadingCornerModal
          soundEnabled={soundEnabled}
          onClose={() => setShowReadingCornerModal(false)}
        />
      )}
      {showObservatoryModal && (
        <ObservatoryModal
          soundEnabled={soundEnabled}
          onClose={() => setShowObservatoryModal(false)}
        />
      )}
      {showZooModal && (
        <ZooModal
          soundEnabled={soundEnabled}
          onClose={() => setShowZooModal(false)}
        />
      )}
      {showSportsHallModal && (
        <SportsHallModal
          soundEnabled={soundEnabled}
          onClose={() => setShowSportsHallModal(false)}
        />
      )}

      {/* Eco Cleanup & Sorted Trash Bin Modal */}
      {showTrashModal && (
        <TrashCleanupModal
          carriedTrash={carriedTrash}
          onClose={() => setShowTrashModal(false)}
          onCleanupSuccess={(updatedUser, cleanedCount) => {
            onUserUpdated(updatedUser);
            markStationCompleted('trash_bin');
            setCarriedTrash([]);
            setResetTrashSignal((n) => n + 1);
            showToast(`${cleanedCount} sampah berhasil dipilah & dibuang! Pulau bersih kembali.`);
            loadWorldData();
          }}
        />
      )}

      {/* 3D 5-Participant Vehicle Race Modal (Mobil, Sepeda Motor, Skuter) */}
      {showRaceModal && activeVehicle && activeVehicle.vehicleType !== 'bicycle' && (
        <VehicleRaceModal
          vehicleType={activeVehicle.vehicleType as RaceVehicleType}
          playerName={user.avatarConfig?.characterName || user.displayName}
          playerAvatar={user.avatarConfig}
          soundEnabled={soundEnabled}
          onClose={handleRaceClose}
          onRaceFinished={handleRaceFinished}
        />
      )}

      {/* Memancing Ikan Nusantara Modal */}
      {showFishingModal && (
        <FishingGameModal
          islandName={currentIslandName}
          playerName={user.avatarConfig?.characterName || user.displayName}
          playerAvatar={user.avatarConfig}
          onClose={() => {
            setShowFishingModal(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('fishing');
            loadWorldData();
          }}
        />
      )}

      {/* Tantangan Puncak Menara 5 Lantai Modal */}
      {showTowerClimbModal && (
        <TowerClimbModal
          islandName={currentIslandName}
          onClose={() => {
            setShowTowerClimbModal(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('tall_building');
            loadWorldData();
          }}
        />
      )}

      {/* Pasar Pulau & Belanja Cerdas Modal */}
      {showMarketModal && (
        <SmartMarketModal
          islandName={currentIslandName}
          onClose={() => {
            setShowMarketModal(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('market');
            loadWorldData();
          }}
        />
      )}

      {/* 3D Balap Perahu & Dayung Antar Pulau Modal */}
      {showBoatRaceModal && (
        <BoatRaceModal
          islandName={currentIslandName}
          playerName={user.avatarConfig?.characterName || user.displayName}
          playerAvatar={user.avatarConfig}
          soundEnabled={soundEnabled}
          onClose={() => {
            setShowBoatRaceModal(false);
            loadWorldData();
          }}
          onRaceFinished={(updatedUser, rank, xpAwarded, coinsAwarded) => {
            onUserUpdated(updatedUser);
            markStationCompleted('boat_race');
            showToast(`Lomba Perahu Finish #${rank}/5! +${xpAwarded} XP & +${coinsAwarded} Koin!`);
            loadWorldData();
          }}
        />
      )}

      {/* Kampung Inggris (Kelas 7, 8 & 9 + Benda 3D + Kosakata Bergambar + Level Bonus) Modal */}
      {showEnglishVillageModal && (
        <EnglishVillageModal
          islandName={currentIslandName}
          userGrade={user.gradeLevel}
          premiumUnlocked={Boolean(user.premiumUnlocked)}
          isAdmin={user.role === 'admin'}
          onOpenTopUp={() => {
            setQrisTargetLabel('Top Up & Level Bonus Bahasa Inggris (Kelas 7, 8 & 9)');
            setShowQrisModal(true);
          }}
          onWrongAnswer={(reason) => {
            void handleHalfHeartDamage(reason);
          }}
          onClose={() => {
            setShowEnglishVillageModal(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('english_village');
            loadWorldData();
          }}
        />
      )}

      {/* Mini-Game Hub Launcher Modal */}
      {activePanel === 'minigames' && (
        <ModalShell
          title={isEnglishIsland ? 'Island Mini-Games Hub' : 'Mini-Game Pulau Petualangan'}
          onClose={() => setActivePanel(null)}
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Pilih mini-game yang ingin kamu mainkan langsung atau temukan lokasinya di sekitar pulau untuk menambah XP, Koin, dan memulihkan Hati:
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setActivePanel(null);
                  setShowFishingModal(true);
                }}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-sky-500 hover:bg-sky-50/60 cursor-pointer"
              >
                <Fish className="h-6 w-6 text-sky-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 text-sm font-extrabold text-slate-900">
                    <span>Memancing di Dermaga</span>
                    {effectiveCompletedStations.includes('fishing') && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Tarik-ulur kail di tepi laut dan tangkap 3 Ikan Nusantara bergizi.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActivePanel(null);
                  setShowTowerClimbModal(true);
                }}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-amber-500 hover:bg-amber-50/60 cursor-pointer"
              >
                <Building2 className="h-6 w-6 text-amber-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 text-sm font-extrabold text-slate-900">
                    <span>Puncak Menara 5 Lantai</span>
                    {effectiveCompletedStations.includes('tall_building') && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Uji keseimbangan dan jawab teka-teki tiap lantai sebelum waktu habis.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActivePanel(null);
                  setShowMarketModal(true);
                }}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-orange-500 hover:bg-orange-50/60 cursor-pointer"
              >
                <ShoppingBag className="h-6 w-6 text-orange-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 text-sm font-extrabold text-slate-900">
                    <span>Pasar &amp; Belanja Cerdas</span>
                    {effectiveCompletedStations.includes('market') && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Bedakan kebutuhan vs keinginan, atur tabungan, dan hitung kembalian.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActivePanel(null);
                  setShowBoatRaceModal(true);
                }}
                className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-cyan-500 hover:bg-cyan-50/60 cursor-pointer"
              >
                <Waves className="h-6 w-6 text-cyan-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 text-sm font-extrabold text-slate-900">
                    <span>Balap Perahu Antar Pulau</span>
                    {effectiveCompletedStations.includes('boat_race') && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Lomba dayung 5 perahu cadik 3D melewati arus dorong dan karang laut.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActivePanel(null);
                  setShowKiteModal(true);
                }}
                className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/40 p-4 text-left hover:border-rose-500 hover:bg-rose-50 cursor-pointer"
              >
                <Wind className="h-6 w-6 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 text-sm font-extrabold text-slate-900">
                    <span>Layang-Layang &amp; Hitung Geometri</span>
                    {effectiveCompletedStations.includes('kite') && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Atur panjang benang, stabilkan layang-layang di angin, dan hitung tinggi/luasnya.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActivePanel(null);
                  setShowMarbleModal(true);
                }}
                className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4 text-left hover:border-blue-500 hover:bg-blue-50 cursor-pointer"
              >
                <CircleDot className="h-6 w-6 text-blue-700 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 text-sm font-extrabold text-slate-900">
                    <span>Bermain Kelereng &amp; Berhitung</span>
                    {effectiveCompletedStations.includes('marble') && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Sentil kelereng keluar kalang sambil menaklukkan soal rasio dan peluang.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActivePanel(null);
                  setShowEnglishVillageModal(true);
                }}
                className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-left hover:border-emerald-500 hover:bg-emerald-50 cursor-pointer sm:col-span-2"
              >
                <GraduationCap className="h-6 w-6 text-emerald-700 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2 text-sm font-extrabold text-slate-900">
                    <span>Kampung Inggris (Kelas 7, 8 &amp; 9)</span>
                    {effectiveCompletedStations.includes('english_village') && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Kenali benda nyata dengan suara pelafalan bahasa Inggris dan taklukkan 5 tantangan dasar sesuai jenjang SMP.
                  </p>
                </div>
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Toko Penjelajah: Perlengkapan, Materi Ilmu, Tips Sukses/Belajar/Pergaulan */}
      {showShopModal && (
        <ExplorerShopModal
          user={user}
          onClose={() => {
            setShowShopModal(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            loadWorldData();
          }}
        />
      )}

      {/* Mini-Game Layang-Layang & Perhitungan */}
      {showKiteModal && (
        <KiteGameModal
          onClose={() => {
            setShowKiteModal(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('kite');
            loadWorldData();
          }}
        />
      )}

      {/* Mini-Game Bermain Kelereng & Belajar */}
      {showMarbleModal && (
        <MarbleGameModal
          onClose={() => {
            setShowMarbleModal(false);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            markStationCompleted('marble');
            loadWorldData();
          }}
        />
      )}

      {/* Selesai Game Taman Labirin Modal */}
      {mazeResult && (
        <ModalShell title="Taman Labirin Berhasil Ditaklukkan!" onClose={() => setMazeResult(null)}>
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <Trophy className="h-8 w-8 text-amber-500 shrink-0" />
              <div>
                <div className="text-sm font-extrabold text-emerald-950">
                  Selamat Keluar dari Gerbang Akhir Labirin!
                </div>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Waktu tempuh: <strong className="tabular-nums">{mazeResult.durationSec} detik</strong> · Koin Labirin: <strong>{mazeResult.coinsCollected}/3</strong>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                <div className="text-[11px] font-bold text-blue-700">Bonus XP</div>
                <div className="mt-1 text-lg font-extrabold text-blue-900 tabular-nums">
                  +{mazeResult.xpAwarded}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <div className="text-[11px] font-bold text-amber-700">Total Koin</div>
                <div className="mt-1 text-lg font-extrabold text-amber-900 tabular-nums">
                  +{mazeResult.coinsAwarded}
                </div>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                <div className="text-[11px] font-bold text-rose-700">Pemulihan Hati</div>
                <div className="mt-1 text-lg font-extrabold text-rose-900 tabular-nums">
                  +{mazeResult.heartBonus} Hati
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setMazeResult(null);
                  setResetMazeSignal((n) => n + 1);
                  setMazeState({
                    active: true,
                    islandSlug,
                    startedAtMs: Date.now(),
                    coins: 0,
                  });
                }}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Main Lagi
              </button>
              <button
                type="button"
                onClick={() => setMazeResult(null)}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Lanjut Jelajah
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Misi Khusus Mencari Tuan Guru Modal */}
      {showTuanGuruModal && (
        <TuanGuruModal
          islandSlug={islandSlug}
          foundMode={tuanGuruFound}
          hasBadge={(user.badges || []).includes('tuan_guru_scholar')}
          carriedTrash={carriedTrash}
          onClose={() => setShowTuanGuruModal(false)}
          onMissionSuccess={(updatedUser, badgeUnlocked) => {
            onUserUpdated(updatedUser);
            markStationCompleted('tuan_guru');
            showToast(
              badgeUnlocked
                ? 'Misi Tuan Guru selesai! Lencana Murid Teladan Tuan Guru terbuka!'
                : 'Misi Tuan Guru selesai! +60 XP & Koin ditambahkan.',
            );
            loadWorldData();
          }}
        />
      )}

      {/* Pos Polisi, Pos Pemadam Kebakaran, UKS, PMR, Pramuka & Kuis P3K Rumah Sakit */}
      {civicInfoPanel && (
        <CivicBuildingQuizModal
          station={civicInfoPanel}
          soundEnabled={soundEnabled}
          onStationSolved={(st) => markStationCompleted(st, false)}
          onWrongAnswer={(reason) => {
            void handleHalfHeartDamage(reason);
          }}
          onClose={() => {
            setCivicInfoPanel(null);
            loadWorldData();
          }}
          onUpdated={(updated) => {
            onUserUpdated(updated);
            loadWorldData();
          }}
        />
      )}

      {/* Choice Box when Selecting Locked Island (Normal Challenge vs Shortcut Top-Up QRIS) */}
      {shortcutPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-amber-300/60 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
                  <Lock className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Pilihan Akses · Level {shortcutPrompt.minLevel}
                  </div>
                  <h3 className="text-sm font-extrabold">{shortcutPrompt.label}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShortcutPrompt(null)}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {shortcutPrompt.minLevel <= 3 ? (
                <p className="text-xs leading-relaxed text-slate-700">
                  Untuk melaju normal ke <strong>{shortcutPrompt.label}</strong> tanpa Top-Up,
                  selesaikan dulu semua tantangan di <strong>{shortcutPrompt.blockerName}</strong>{' '}
                  (Misi: <strong>{shortcutPrompt.questsDone}/{shortcutPrompt.questsTotal}</strong> ·
                  Pos Tantangan:{' '}
                  <strong>
                    {shortcutPrompt.stationsDone}/{shortcutPrompt.stationsTotal}
                  </strong>
                  ). Atau pilih <strong>Jalur Pintas Top-Up QRIS</strong> untuk langsung menuju ke
                  level mana saja sekarang!
                </p>
              ) : (
                <p className="text-xs leading-relaxed text-slate-700">
                  <strong>{shortcutPrompt.label}</strong> (Level {shortcutPrompt.minLevel}) dan jalur
                  pintas langsung ke seluruh level 2–10 membutuhkan aktivasi{' '}
                  <strong>Top-Up QRIS</strong>. Lakukan Top-Up sekarang untuk membuka akses penuh
                  permanen!
                </p>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const target = shortcutPrompt;
                    setShortcutPrompt(null);
                    setActivePanel(null);
                    setPendingShortcutSlug(target.slug);
                    setQrisTargetLabel(`${target.label} (Level ${target.minLevel})`);
                    setShowQrisModal(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-xs font-extrabold text-slate-950 shadow-sm hover:bg-amber-300 cursor-pointer"
                >
                  <QrCode className="h-4 w-4 shrink-0" />
                  <span>Pintas Sekarang via Top-Up QRIS</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const blocker = shortcutPrompt.blockerSlug;
                    setShortcutPrompt(null);
                    setActivePanel(null);
                    if (blocker !== islandSlug && isIslandUnlocked(blocker)) {
                      switchIsland(blocker);
                    }
                    showToast(
                      `Selesaikan semua Misi & Pos Tantangan di ${shortcutPrompt.blockerName} untuk lanjut normal ke Level berikutnya!`,
                    );
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <Compass className="h-4 w-4 text-blue-700 shrink-0" />
                  <span>
                    {shortcutPrompt.minLevel <= 3
                      ? `Hadapi Tantangan ${shortcutPrompt.blockerName} (Jalur Normal)`
                      : `Kembali ke ${shortcutPrompt.blockerName}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal QRIS Top-Up & Aktivasi Kode Akses Penuh / Pintas Level */}
      {showQrisModal && (
        <QrisUnlockModal
          user={user}
          targetIslandLabel={qrisTargetLabel}
          prefillCode={incomingAdminCode || undefined}
          onClose={() => {
            setShowQrisModal(false);
            setPendingShortcutSlug(null);
          }}
          onUnlocked={(updated) => {
            onUserUpdated(updated);
            const jumpSlug = pendingShortcutSlug;
            setPendingShortcutSlug(null);
            if (jumpSlug) {
              setIslandSlug(jumpSlug);
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify({ type: 'room:switch', islandSlug: jumpSlug }));
              }
              apiFetch<{ user: UserProfile }>('/api/me/checkpoint', {
                method: 'POST',
                body: JSON.stringify({ currentIsland: jumpSlug }),
              })
                .then((res) => onUserUpdated(res.user))
                .catch(() => {});
              showToast('Top-Up QRIS berhasil! Langsung meluncur ke pulau pilihanmu!');
            } else {
              showToast('Akses Permanen Level 2–10 aktif! Selamat berpetualang!');
            }
            loadWorldData();
          }}
        />
      )}

      {/* Quests Panel */}
      {activePanel === 'quests' && (
        <ModalShell
          title={isEnglishIsland ? 'Archipelago Quests' : 'Daftar Misi Kepulauan'}
          onClose={() => setActivePanel(null)}
        >
          <div className="space-y-3">
            {quests.map((q) => {
              const prog = progress.find((p) => p.questId === q.id);
              const done = prog?.status === 'completed';
              const targetIsland = islands.find((i) => i.slug === q.islandSlug);
              const reqLevel = targetIsland?.minLevel ?? 1;
              const locked = !isIslandUnlocked(q.islandSlug);
              return (
                <div
                  key={q.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                      <span className="text-blue-700 font-bold">
                        {targetIsland?.name || q.islandSlug.toUpperCase()}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{q.questType === 'main' ? 'Misi Utama' : 'Misi Tambahan'}</span>
                      <span aria-hidden="true">·</span>
                      <span>Level {reqLevel}</span>
                    </div>
                    <div className="font-bold text-slate-900">{q.title}</div>
                    <p className="text-xs text-slate-600">{q.description}</p>
                    <div className="flex items-center gap-3 text-xs font-bold text-slate-700 pt-1 tabular-nums">
                      <span className="text-blue-700">+{q.xpReward} XP</span>
                      <span className="text-amber-600">+{q.coinReward} Koin</span>
                      <span>NPC: {q.npcName}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {q.islandSlug !== islandSlug && (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePanel(null);
                          switchIsland(q.islandSlug);
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Ke Pulau
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (locked) {
                          setActivePanel(null);
                          openShortcutOrTopUpChoice(q.islandSlug);
                          return;
                        }
                        setActivePanel(null);
                        setActiveQuestId(q.id);
                      }}
                      className={`rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                        locked
                          ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          : done
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-blue-700 text-white hover:bg-blue-800'
                      }`}
                    >
                      {locked ? `Buka / Pintas (Lv.${reqLevel})` : done ? 'Selesai (Ulangi)' : 'Kerjakan Misi'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </ModalShell>
      )}

      {/* Automatic 20-Player Multiplayer & Live Level Monitor Modal */}
      {activePanel === 'party' && (
        <ModalShell
          title="Pemain Online & Pantauan Level (Otomatis)"
          onClose={() => setActivePanel(null)}
        >
          <div className="space-y-5">
            <div
              className={`rounded-xl border p-3.5 space-y-2 ${
                mpMode === 'firestore'
                  ? 'border-emerald-200 bg-emerald-50'
                  : 'border-amber-200 bg-amber-50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-xs font-extrabold ${
                    mpMode === 'firestore' ? 'text-emerald-900' : 'text-amber-900'
                  }`}
                >
                  {mpMode === 'firestore'
                    ? 'Multiplayer Otomatis Aktif · Maks. 20 Pemain/Level'
                    : 'Akun Ini Belum Terhubung ke Ruang Global'}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold text-white tabular-nums ${
                    mpMode === 'firestore' ? 'bg-emerald-600' : 'bg-amber-600'
                  }`}
                >
                  {totalOnlineAllLevels} Pemain Online
                </span>
              </div>
              <p
                className={`text-xs leading-relaxed ${
                  mpMode === 'firestore' ? 'text-emerald-900/90' : 'text-amber-900'
                }`}
              >
                {mpMode === 'firestore'
                  ? 'Baik masuk dengan akun Google maupun tanpa Google, hingga 20 pemain di level yang sama otomatis langsung bermain bersama dalam 1 ruangan live.'
                  : 'Agar pemain tanpa akun Google otomatis bergabung ke ruang 20 pemain yang sama dengan pemain Google, aktifkan "Anonymous" di Firebase Authentication > Sign-in method (cukup sekali saja).'}
              </p>
              {mpMode !== 'firestore' && !hasFirebaseMpAuth(auth.currentUser) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
                  >
                    Buka Pengaturan Firebase
                  </a>
                  <button
                    type="button"
                    disabled={mpAuthBusy}
                    onClick={() => void handleConnectGoogleForMp()}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    {mpAuthBusy ? 'Menghubungkan...' : 'Masuk Google (Opsional)'}
                  </button>
                </div>
              )}
              {mpPresenceError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
                  {mpPresenceError}
                </div>
              )}
            </div>

            {/* Live Players in Current Level */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                <span>
                  Pemain Aktif di Level Sekarang ({getIslandLabel(islandSlug)})
                </span>
                <span className="tabular-nums text-emerald-700 font-extrabold">
                  {playerCount}/{maxPlayers} Pemain
                </span>
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {allRoomPlayers.map((p, idx) => (
                  <div
                    key={p.userId}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                      p.userId === effectiveMyUserId
                        ? 'border-blue-300 bg-blue-50 font-bold'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-semibold text-slate-800 truncate">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                      <span className="font-black text-amber-600 tabular-nums">#{idx + 1}</span>
                      <span className="truncate">
                        {p.characterName}
                        {p.userId === effectiveMyUserId ? ' (Kamu)' : ''}
                      </span>
                    </span>
                    <span className="text-blue-700 font-mono-tabular font-bold shrink-0">
                      {p.xp} XP · Lv.{p.level}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Per-Level Active Player Directory (All 12 Islands) */}
            <div className="border-t border-slate-100 pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-extrabold text-slate-800">
                  Pantauan Pemain Aktif per Level (Semua Pulau)
                </div>
                <button
                  type="button"
                  onClick={() => refreshRoomCounts()}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Segarkan
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-80 overflow-y-auto pr-1">
                {ARCHIPELAGO_TABS.slice()
                  .sort((a, b) => {
                    const ca = getCountForIsland(a.slug);
                    const cb = getCountForIsland(b.slug);
                    if ((cb > 0) !== (ca > 0)) return cb > 0 ? 1 : -1;
                    return 0;
                  })
                  .map((tab) => {
                    const isHere = tab.slug === islandSlug;
                    const list = getPlayersForIsland(tab.slug);
                    const count = getCountForIsland(tab.slug);
                    const unlocked = isIslandUnlocked(tab.slug);
                    const isFull = count >= maxPlayers;
                    return (
                      <div
                        key={tab.slug}
                        className={`rounded-xl border p-3 space-y-2 ${
                          isHere
                            ? 'border-blue-400 bg-blue-50/70'
                            : count > 0
                              ? 'border-cyan-300 bg-cyan-50/60'
                              : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 truncate">
                              {tab.label}
                            </div>
                            <div
                              className={`text-[11px] font-bold tabular-nums ${
                                count > 0 ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {count}/{maxPlayers} Pemain Aktif
                            </div>
                          </div>
                          {isHere ? (
                            <span className="shrink-0 rounded-md bg-blue-600 px-2 py-1 text-[10px] font-bold text-white">
                              Di Sini
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setActivePanel(null);
                                switchIsland(tab.slug);
                              }}
                              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                                !unlocked
                                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                                  : isFull
                                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                                    : count > 0
                                      ? 'bg-cyan-700 text-white hover:bg-cyan-800'
                                      : 'bg-slate-800 text-white hover:bg-slate-700'
                              }`}
                            >
                              {unlocked ? (count > 0 ? 'Gabung Main' : 'Masuk Level') : 'Buka Level'}
                            </button>
                          )}
                        </div>
                        {list.length > 0 ? (
                          <div className="space-y-1 border-t border-slate-200/70 pt-1.5">
                            {list.map((p) => {
                              const isMe = p.userId === effectiveMyUserId;
                              return (
                                <div
                                  key={`${tab.slug}-${p.userId}`}
                                  className="flex items-center justify-between gap-2 text-[11px] text-slate-800"
                                >
                                  <span className="inline-flex items-center gap-1.5 min-w-0 font-semibold">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                                    <span className="truncate">
                                      {p.characterName}
                                      {isMe ? ' (Kamu)' : ''}
                                    </span>
                                  </span>
                                  <span className="shrink-0 font-mono-tabular text-[10px] text-slate-600">
                                    Lv.{p.level} · {p.xp} XP
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400">
                            Belum ada pemain aktif
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Leaderboard & Badges Modal */}
      {activePanel === 'leaderboard' && (
        <ModalShell title="Peringkat Sekolah & Lencana" onClose={() => setActivePanel(null)}>
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-2">
                Lencana Terbuka ({user.badges.length})
              </h3>
              {user.badges.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Selesaikan misi dari NPC di pulau untuk membuka lencana pertamamu.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {rewards
                    .filter((r) => user.badges.includes(r.code))
                    .map((b) => (
                      <div
                        key={b.code}
                        className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3"
                      >
                        <Award className="h-5 w-5 text-amber-600 shrink-0" />
                        <div>
                          <div className="text-xs font-bold text-slate-900">{b.name}</div>
                          <div className="text-[11px] text-slate-600">{b.description}</div>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-2">
                Papan Peringkat {school?.name || 'Sekolah'}
              </h3>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Penjelajah</th>
                      <th className="px-3 py-2 text-right">Lencana</th>
                      <th className="px-3 py-2 text-right">Level</th>
                      <th className="px-3 py-2 text-right">XP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {leaderboard.map((row, idx) => (
                      <tr
                        key={row.id}
                        className={row.id === user.id ? 'bg-blue-50 font-bold' : 'bg-white'}
                      >
                        <td className="px-3 py-2 tabular-nums">{idx + 1}</td>
                        <td className="px-3 py-2 text-slate-900">{row.characterName}</td>
                        <td className="px-3 py-2 text-right text-slate-600 tabular-nums">
                          {row.badgeCount}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">Lv.{row.level}</td>
                        <td className="px-3 py-2 text-right font-mono-tabular text-blue-700">
                          {row.xp}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Info Board Modal */}
      {activePanel === 'board' && (
        <ModalShell title="Papan Informasi Kepulauan SMILE LEARNING QUEST" onClose={() => setActivePanel(null)}>
          <div className="space-y-4 text-sm text-slate-700">
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-2">
              <div className="font-bold text-blue-900 flex items-center gap-2">
                <Compass className="h-4 w-4" />
                <span>Peta Kepulauan Level 1 sampai Level 10 (Termasuk 2 Level Bonus)</span>
              </div>
              <p className="text-xs leading-relaxed">
                Jelajahi 12 pulau edukasi mulai dari{' '}
                <strong>Pulau Kampung Inggris (100% dunia berbahasa Inggris dengan pengantar misi Bahasa Indonesia Kelas 7–9)</strong>,{' '}
                <strong>Level 1 (SMILE CENTRAL)</strong>,{' '}
                <strong>Level 2 (Literacy &amp; Numeracy)</strong>,{' '}
                <strong>Level 3–5 (HOTS, Life Skill Anti-Bullying/Narkoba/Hoaks, &amp; Harmony)</strong>,{' '}
                <strong>Level 6–8 (Master, Innovation, &amp; Champion Summit)</strong>, hingga{' '}
                <strong>Level Bonus 9–10 (Sky Circuit Arena &amp; Starlight Festival Island)</strong>!
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
              <div className="font-bold text-emerald-900 flex items-center gap-2">
                <Sparkles className="h-4 w-4" />
                <span>Balapan Kendaraan 5 Peserta, Tuan Guru &amp; Gedung 5 Lantai</span>
              </div>
              <ul className="list-disc pl-5 text-xs space-y-1">
                <li>
                  Naiki <strong>Mobil, Sepeda Motor, atau Skuter</strong> lalu klik{' '}
                  <strong>Balapan 5 Peserta!</strong> untuk lomba di lintasan tanjakan &amp; turunan sambil mengumpulkan koin dan menghindari tong kayu serta tumpukan pasir.
                </li>
                <li>
                  Temukan <strong>Tuan Guru</strong> di rimbunan pohon pinus dan bambu untuk
                  mengerjakan misi khusus kebersihan pulau atau tugas kelompok.
                </li>
                <li>
                  Lompati <strong>Gedung 5 Lantai</strong> serta atap Perpustakaan, Rumah Sakit, dan Pos Damkar untuk mengambil koin bonus &amp; kunci peta.
                </li>
                <li>
                  Buka pulau berikutnya dengan mencapai syarat <strong>Level</strong> atau menyelesaikan <strong>Misi Utama</strong> pulau sebelumnya!
                </li>
              </ul>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setActivePanel('islands')}
                className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
              >
                Buka Pilihan Pulau (Lv.1–10)
              </button>
              <button
                type="button"
                onClick={() => setActivePanel('quests')}
                className="w-full rounded-xl bg-blue-700 py-2.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
              >
                Lihat Daftar Misi Sekarang
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Archipelago Island Selector & Level Progression Modal */}
      {activePanel === 'islands' && (
        <ModalShell title="Pilih Pulau & Progres Level (Lv.1–10)" onClose={() => setActivePanel(null)}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950">
              <span>
                <strong>Multiplayer Otomatis Aktif:</strong> Hingga 20 pemain di level yang sama
                langsung bermain bersama (tanpa kode tim).
              </span>
              <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-extrabold text-white tabular-nums shrink-0">
                {totalOnlineAllLevels} Online Total
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Selesaikan tantangan inti tiap level (<strong>Misi Utama + 5–8 Pos Inti</strong>,
              bertambah bertahap di level tinggi) agar level berikutnya terbuka secara{' '}
              <strong>normal</strong>. Pos lainnya tetap bebas dimainkan sebagai{' '}
              <strong>aktivitas bonus</strong>! Kamu juga bisa memilih jalur pintas Top-Up QRIS.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ARCHIPELAGO_TABS.map((tab) => {
                const islandObj = islands.find((i) => i.slug === tab.slug);
                const minLvl = islandObj?.minLevel ?? tab.minLevel;
                const unlocked = isIslandUnlocked(tab.slug);
                const isHere = islandSlug === tab.slug;
                const st = getIslandTargetStatus(tab.slug);
                const liveList = getPlayersForIsland(tab.slug);
                const liveCount = getCountForIsland(tab.slug);
                const isFull = liveCount >= maxPlayers;

                return (
                  <div
                    key={tab.slug}
                    className={`flex flex-col justify-between rounded-xl border p-4 ${
                      isHere
                        ? 'border-blue-600 bg-blue-50/70'
                        : unlocked
                          ? 'border-slate-200 bg-white'
                          : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 text-yellow-300 tabular-nums">
                            {tab.slug === 'english-island' ? 'Gratis · Latihan' : `Level ${minLvl}`}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                              isFull
                                ? 'bg-rose-100 text-rose-700'
                                : liveCount > 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {liveCount}/{maxPlayers} {isFull ? 'Penuh' : 'Online'}
                          </span>
                        </div>
                        <span
                          className={`tabular-nums ${
                            st.isComplete ? 'text-emerald-700 font-extrabold' : 'text-slate-600'
                          }`}
                        >
                          Misi {st.questsDone}/{Math.max(1, st.questsTotal)} · Pos {st.stationsDone}/
                          {st.stationsTotal}
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {islandObj?.name || tab.label}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {islandObj?.description ||
                          'Jelajahi gedung bertingkat, tantangan hitung cepat, dan misi karakter.'}
                      </p>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          Taman Bermain
                        </span>
                        <span className="rounded bg-teal-50 border border-teal-200 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                          Pojok Baca &amp; Mading
                        </span>
                        {getIslandSpecialFacilityBadges(tab.slug).map((badge) => (
                          <span
                            key={badge}
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                              badge === 'Observatorium'
                                ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                                : badge === 'Kebun Binatang'
                                  ? 'bg-green-50 border-green-200 text-green-800'
                                  : 'bg-orange-50 border-orange-200 text-orange-800'
                            }`}
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                      {liveList.length > 0 && (
                        <div className="rounded-lg border border-cyan-200 bg-cyan-50/70 p-2 space-y-1">
                          <div className="text-[10px] font-extrabold text-cyan-900">
                            Pemain Aktif Sekarang ({liveList.length}):
                          </div>
                          <div className="space-y-0.5 max-h-20 overflow-y-auto">
                            {liveList.map((p) => {
                              const isMe = p.userId === effectiveMyUserId;
                              return (
                                <div
                                  key={`${tab.slug}-isl-${p.userId}`}
                                  className="flex items-center justify-between text-[10px] font-semibold text-slate-800"
                                >
                                  <span className="inline-flex items-center gap-1 min-w-0 truncate">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                                    <span className="truncate">
                                      {p.characterName}
                                      {isMe ? ' (Kamu)' : ''}
                                    </span>
                                  </span>
                                  <span className="shrink-0 font-mono-tabular text-cyan-800">
                                    Lv.{p.level} · {p.xp} XP
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {isHere && st.missingStations.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[10px] font-semibold text-amber-950">
                          Target inti tersisa ({st.missingStations.length}):{' '}
                          {st.missingStations.map((m) => m.label).join(', ')}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100 space-y-2">
                      {isHere ? (
                        <div
                          className={`text-center rounded-lg py-1.5 text-xs font-extrabold ${
                            st.isComplete
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {st.isComplete
                            ? 'Semua Target Selesai ✓ (Level Berikutnya Terbuka)'
                            : 'Sedang Berada Di Sini'}
                        </div>
                      ) : unlocked ? (
                        <button
                          type="button"
                          onClick={() => {
                            switchIsland(tab.slug);
                            setActivePanel(null);
                          }}
                          className={`w-full rounded-lg py-2 text-xs font-bold cursor-pointer ${
                            isFull
                              ? 'bg-rose-600 text-white hover:bg-rose-700'
                              : liveCount > 0
                                ? 'bg-cyan-700 text-white hover:bg-cyan-800'
                                : 'bg-blue-700 text-white hover:bg-blue-800'
                          }`}
                        >
                          {isFull
                            ? 'Level Penuh (20/20) · Cek Alternatif'
                            : liveCount > 0
                              ? `Gabung Main Bersama (${liveCount} Online) →`
                              : 'Kunjungi Pulau Ini'}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setActivePanel(null);
                              setPendingShortcutSlug(tab.slug);
                              setQrisTargetLabel(`${islandObj?.name || tab.label} (Level ${minLvl})`);
                              setShowQrisModal(true);
                            }}
                            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
                          >
                            <QrCode className="h-3.5 w-3.5 shrink-0" />
                            <span>Pintas Langsung · Top-Up QRIS</span>
                          </button>
                          {minLvl <= 3 && (
                            <button
                              type="button"
                              onClick={() => {
                                setActivePanel(null);
                                openShortcutOrTopUpChoice(tab.slug);
                              }}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              Atau Lanjut Jalur Tantangan Normal
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </ModalShell>
      )}

      {/* Pemberitahuan Level Penuh (Maks. 20 Pemain) + Saran Level Lain */}
      {roomFullModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-rose-300/60 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-rose-700 px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-100">
                    Kapasitas Maksimal Tercapai
                  </div>
                  <h3 className="text-sm font-extrabold">
                    Level Penuh ({roomFullModal.maxPlayers}/{roomFullModal.maxPlayers} Pemain)
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRoomFullModal(null)}
                className="rounded-lg p-1 text-rose-100 hover:bg-white/15 hover:text-white cursor-pointer"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs leading-relaxed text-slate-700">
                Pulau/Level{' '}
                <strong>
                  {islands.find((i) => i.slug === roomFullModal.requestedSlug)?.name ||
                    ARCHIPELAGO_TABS.find((t) => t.slug === roomFullModal.requestedSlug)?.label ||
                    roomFullModal.requestedSlug}
                </strong>{' '}
                saat ini sudah penuh (<strong>{roomFullModal.maxPlayers} pemain</strong>).{' '}
                {roomFullModal.redirectSlug
                  ? `Kamu dialihkan sementara ke ${
                      islands.find((i) => i.slug === roomFullModal.redirectSlug)?.name ||
                      ARCHIPELAGO_TABS.find((t) => t.slug === roomFullModal.redirectSlug)?.label ||
                      roomFullModal.redirectSlug
                    }. `
                  : ''}
                Disarankan memilih level lain di bawah ini yang jumlah pemainnya masih kurang:
              </p>

              <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                {roomFullModal.suggestions.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center text-xs text-slate-600">
                    Semua level saat ini sedang penuh (20/20). Silakan coba beberapa saat lagi.
                  </div>
                ) : (
                  roomFullModal.suggestions.slice(0, 6).map((s) => {
                    const label =
                      islands.find((i) => i.slug === s.islandSlug)?.name ||
                      ARCHIPELAGO_TABS.find((t) => t.slug === s.islandSlug)?.label ||
                      s.islandSlug;
                    const unlocked = isIslandUnlocked(s.islandSlug);
                    return (
                      <div
                        key={s.islandSlug}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 truncate">
                            {label}
                          </div>
                          <div className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                            {s.count}/{s.maxPlayers} Pemain · Tersisa {s.maxPlayers - s.count} slot
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRoomFullModal(null);
                            switchIsland(s.islandSlug);
                          }}
                          className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                            unlocked
                              ? 'bg-blue-700 text-white hover:bg-blue-800'
                              : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          }`}
                        >
                          {unlocked ? 'Masuk Level' : 'Buka Level'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={() => setRoomFullModal(null)}
                className="w-full rounded-xl border border-slate-300 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-extrabold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}
