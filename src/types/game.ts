export interface AvatarConfig {
  gender: 'male' | 'female';
  hairStyle: 'short' | 'spiky' | 'bob' | 'ponytail' | 'long' | 'bald';
  hairColor: string;
  shirtColor: string;
  pantsColor: string;
  shoeColor?: string;
  skinColor: string;
  accessory: 'none' | 'backpack' | 'glasses' | 'explorer_hat' | 'headphones';
  characterName: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  username: string | null;
  displayName: string;
  role: 'student' | 'teacher' | 'admin';
  schoolId: number | null;
  schoolName?: string | null;
  classId: number | null;
  gradeLevel: number;
  religion: string;
  currentIsland: string;
  avatarConfig: AvatarConfig | null;
  xp: number;
  coins: number;
  level: number;
  hearts: number;
  maxHearts: number;
  collectedKeys: string[];
  badges: string[];
  unlockedAccessories: string[];
  premiumUnlocked?: boolean;
}

export interface SchoolInfo {
  id: number;
  code: string;
  name: string;
  city: string;
}

export interface ClassInfo {
  id: number;
  schoolId: number;
  name: string;
  gradeLevel: number;
  teacherName?: string;
}

export interface IslandInfo {
  id: number;
  slug: string;
  name: string;
  description: string;
  category: string;
  isUnlockedDefault: boolean;
  minLevel: number;
  orderIndex: number;
}

export interface QuestInfo {
  id: number;
  islandSlug: string;
  code: string;
  title: string;
  description: string;
  questType: 'main' | 'side';
  npcName: string;
  gradeLevel: number;
  xpReward: number;
  coinReward: number;
  badgeReward: string | null;
}

export interface QuestProgressInfo {
  id: number;
  userId: number;
  questId: number;
  status: 'in_progress' | 'completed';
  score: number;
  totalQuestions: number;
  xpEarned: number;
  coinsEarned: number;
}

export interface HabitCompletionInfo {
  id: number;
  userId: number;
  levelNumber: number;
  habitCode: string;
  preparedItems: string[];
  xpAwarded: number;
  coinsAwarded: number;
}

export interface WorshipLogInfo {
  id: number;
  userId: number;
  religion: string;
  levelNumber: number;
  preparedItems: string[];
}

export interface StimulusData {
  passageTitle?: string;
  passageBody?: string;
  passageSource?: string;
  tableHeaders?: string[];
  tableRows?: string[][];
  chartType?: 'bar' | 'line';
  chartTitle?: string;
  chartUnit?: string;
  chartLabels?: string[];
  chartValues?: number[];
}

export interface QuestionItem {
  id: number;
  questId: number | null;
  islandSlug: string;
  gradeLevel: number;
  competency: string;
  indicator: string;
  difficulty: string;
  questionFormat: 'text' | 'passage' | 'table' | 'chart' | 'case_study';
  promptText: string;
  stimulusData: StimulusData | null;
  options: string[];
}

export interface RewardItem {
  id: number;
  code: string;
  name: string;
  category: 'badge' | 'accessory';
  description: string;
  costCoins: number;
  requiredXp: number;
}

export interface LeaderboardEntry {
  id: number;
  characterName: string;
  gradeLevel: number;
  xp: number;
  coins: number;
  level: number;
  badgeCount: number;
}

export interface RoomPlayer {
  userId: number;
  characterName: string;
  gradeLevel: number;
  level: number;
  xp: number;
  avatarConfig: AvatarConfig | null;
  islandSlug: string;
  roomId: string;
  x: number;
  y: number;
  z: number;
  ry: number;
  animState: 'idle' | 'walk' | 'run' | 'jump';
  partyCode: string | null;
}

export interface RoomSuggestion {
  islandSlug: string;
  count: number;
  maxPlayers: number;
}

export interface PartyState {
  code: string;
  islandSlug: string;
  memberIds: number[];
  members?: Array<{
    userId: number;
    characterName: string;
    level: number;
    islandSlug?: string;
    isOnline?: boolean;
  }>;
}
