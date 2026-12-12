import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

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

export const schools = pgTable('schools', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

export const classes = pgTable('classes', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  gradeLevel: integer('grade_level').notNull().default(7),
  teacherName: text('teacher_name').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  username: text('username').unique(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('student'),
  schoolId: integer('school_id').references(() => schools.id),
  classId: integer('class_id').references(() => classes.id),
  gradeLevel: integer('grade_level').notNull().default(7),
  religion: text('religion').notNull().default('Islam'),
  currentIsland: text('current_island').notNull().default('smile-central'),
  avatarConfig: jsonb('avatar_config').$type<AvatarConfig>(),
  xp: integer('xp').notNull().default(0),
  coins: integer('coins').notNull().default(50),
  level: integer('level').notNull().default(1),
  hearts: integer('hearts').notNull().default(5),
  maxHearts: integer('max_hearts').notNull().default(5),
  collectedKeys: jsonb('collected_keys').$type<string[]>().notNull().default([]),
  badges: jsonb('badges').$type<string[]>().notNull().default([]),
  unlockedAccessories: jsonb('unlocked_accessories')
    .$type<string[]>()
    .notNull()
    .default(['none', 'backpack', 'glasses']),
  lastActiveAt: timestamp('last_active_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const islands = pgTable('islands', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  isUnlockedDefault: boolean('is_unlocked_default').notNull().default(false),
  minLevel: integer('min_level').notNull().default(1),
  orderIndex: integer('order_index').notNull().default(0),
});

export const quests = pgTable('quests', {
  id: serial('id').primaryKey(),
  islandSlug: text('island_slug').notNull(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  questType: text('quest_type').notNull().default('main'),
  npcName: text('npc_name').notNull(),
  gradeLevel: integer('grade_level').notNull().default(7),
  xpReward: integer('xp_reward').notNull().default(100),
  coinReward: integer('coin_reward').notNull().default(30),
  badgeReward: text('badge_reward'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

export const questions = pgTable('questions', {
  id: serial('id').primaryKey(),
  questId: integer('quest_id').references(() => quests.id, { onDelete: 'set null' }),
  islandSlug: text('island_slug').notNull(),
  gradeLevel: integer('grade_level').notNull().default(7),
  competency: text('competency').notNull(),
  indicator: text('indicator').notNull(),
  difficulty: text('difficulty').notNull().default('HOTS'),
  questionFormat: text('question_format').notNull().default('text'),
  promptText: text('prompt_text').notNull(),
  stimulusData: jsonb('stimulus_data').$type<StimulusData>(),
  options: jsonb('options').$type<string[]>().notNull(),
  correctIndex: integer('correct_index').notNull(),
  explanation: text('explanation').notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

export const questProgress = pgTable(
  'quest_progress',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    questId: integer('quest_id')
      .references(() => quests.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('in_progress'),
    score: integer('score').notNull().default(0),
    totalQuestions: integer('total_questions').notNull().default(0),
    xpEarned: integer('xp_earned').notNull().default(0),
    coinsEarned: integer('coins_earned').notNull().default(0),
    completedAt: timestamp('completed_at'),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (table) => [uniqueIndex('quest_progress_user_quest_idx').on(table.userId, table.questId)],
);

export const quizAttempts = pgTable('quiz_attempts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  questionId: integer('question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  questId: integer('quest_id').references(() => quests.id, { onDelete: 'set null' }),
  selectedIndex: integer('selected_index').notNull(),
  isCorrect: boolean('is_correct').notNull(),
  xpAwarded: integer('xp_awarded').notNull().default(0),
  coinsAwarded: integer('coins_awarded').notNull().default(0),
  answeredAt: timestamp('answered_at').defaultNow(),
});

export const habitCompletions = pgTable(
  'habit_completions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    levelNumber: integer('level_number').notNull().default(1),
    habitCode: text('habit_code').notNull(),
    preparedItems: jsonb('prepared_items').$type<string[]>().notNull().default([]),
    reflectionNote: text('reflection_note').notNull().default(''),
    xpAwarded: integer('xp_awarded').notNull().default(30),
    coinsAwarded: integer('coins_awarded').notNull().default(10),
    completedAt: timestamp('completed_at').defaultNow(),
  },
  (table) => [
    uniqueIndex('habit_user_level_code_idx').on(table.userId, table.levelNumber, table.habitCode),
  ],
);

export const worshipLogs = pgTable('worship_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  religion: text('religion').notNull(),
  levelNumber: integer('level_number').notNull().default(1),
  preparedItems: jsonb('prepared_items').$type<string[]>().notNull().default([]),
  xpAwarded: integer('xp_awarded').notNull().default(40),
  coinsAwarded: integer('coins_awarded').notNull().default(15),
  completedAt: timestamp('completed_at').defaultNow(),
});

export const rewardsCatalog = pgTable('rewards_catalog', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  costCoins: integer('cost_coins').notNull().default(0),
  requiredXp: integer('required_xp').notNull().default(0),
});

export const gameConfig = pgTable('game_config', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const schoolsRelations = relations(schools, ({ many }) => ({
  classes: many(classes),
  users: many(users),
}));

export const classesRelations = relations(classes, ({ one, many }) => ({
  school: one(schools, {
    fields: [classes.schoolId],
    references: [schools.id],
  }),
  students: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  school: one(schools, {
    fields: [users.schoolId],
    references: [schools.id],
  }),
  classRoom: one(classes, {
    fields: [users.classId],
    references: [classes.id],
  }),
  questProgress: many(questProgress),
  quizAttempts: many(quizAttempts),
  habitCompletions: many(habitCompletions),
  worshipLogs: many(worshipLogs),
}));

export const questsRelations = relations(quests, ({ many }) => ({
  questions: many(questions),
  progress: many(questProgress),
}));

export const questionsRelations = relations(questions, ({ one }) => ({
  quest: one(quests, {
    fields: [questions.questId],
    references: [quests.id],
  }),
}));
