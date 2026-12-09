// Motivation rules: three daily goals, a forgiving streak, daily "get out"
// missions, XP and levels, and mystery-box cards.
// Pure functions, no React Native imports, so they can be tested with Node.
import { type DailyTotals, addDays, dateKey, startOfDay, targetFor } from './logic.ts';

const fmt = (n: number) => Math.round(n).toLocaleString('en-GB');
const roundDown100 = (n: number) => Math.floor(n / 100) * 100;
const roundUp100 = (n: number) => Math.ceil(n / 100) * 100;

/** Small, stable hash so the same date always picks the same mission or message. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ---------- Three daily goals ----------

export interface Tiers {
  /** A gentle goal you can hit even on a low day. Keeps the streak alive. */
  easy: number;
  /** Beat your last average day (the original 10 More Steps rule). */
  steady: number;
  /** A proper push. */
  stretch: number;
}

export type TierLevel = 0 | 1 | 2 | 3;
export const TIER_NAMES = ['', 'Easy', 'Steady', 'Stretch'] as const;
export const MIN_EASY = 500;

/** Median steps of the last few complete days that have any steps. */
export function typicalSteps(totals: DailyTotals, today: Date, days = 7, lookback = 14): number | null {
  const vals: number[] = [];
  for (let i = 1; i <= lookback && vals.length < days; i++) {
    const s = totals[dateKey(addDays(today, -i))] ?? 0;
    if (s > 0) vals.push(s);
  }
  if (!vals.length) return null;
  vals.sort((a, b) => a - b);
  const mid = Math.floor(vals.length / 2);
  return vals.length % 2 ? vals[mid] : Math.round((vals[mid - 1] + vals[mid]) / 2);
}

/** The three goals for `today`, from the complete days before it. */
export function tiersFor(totals: DailyTotals, today: Date): Tiers | null {
  const target = targetFor(totals, today);
  const typical = typicalSteps(totals, today);
  if (!target || typical === null) return null;

  const steady = target.baselineSteps + 1;
  // Never harder than Steady (after a 0-step day, Steady can be tiny).
  const easy = Math.min(steady, Math.max(MIN_EASY, roundDown100(Math.min(steady, typical) * 0.6)));
  const stretch = roundUp100(steady + Math.max(1000, steady * 0.2));
  return { easy, steady, stretch };
}

export function tierReached(steps: number, t: Tiers): TierLevel {
  if (steps >= t.stretch) return 3;
  if (steps >= t.steady) return 2;
  if (steps >= t.easy) return 1;
  return 0;
}

/** The next goal not yet reached, or null when all three are done. */
export function nextGoal(steps: number, t: Tiers): { level: 1 | 2 | 3; steps: number; need: number } | null {
  const order: [1 | 2 | 3, number][] = [[1, t.easy], [2, t.steady], [3, t.stretch]];
  for (const [level, goal] of order) if (steps < goal) return { level, steps: goal, need: goal - steps };
  return null;
}

// ---------- Forgiving streak ----------

/** Hitting the Easy goal keeps the streak going. */
export const REST_EVERY = 7; // earn a rest day every 7 winning days
export const MAX_REST = 2;
export const START_REST = 1;

export interface StreakDay {
  date: string;
  tier: TierLevel;
  /** win = hit Easy or better; rest = missed, but a rest day saved the streak. */
  result: 'win' | 'rest' | 'miss';
}

export interface Streak {
  /** Days in the current streak, including today once Easy is reached. */
  current: number;
  best: number;
  restDays: number;
  /** True when today's Easy goal is already done. */
  todayCounts: boolean;
  /** Complete days, oldest first. */
  history: StreakDay[];
}

export function streakFor(totals: DailyTotals, today: Date, lookback = 60): Streak {
  let current = 0, best = 0, rest = START_REST, sinceEarn = 0;
  const history: StreakDay[] = [];
  const start = addDays(today, -lookback);

  for (let d = startOfDay(start); d < startOfDay(today); d = addDays(d, 1)) {
    const tiers = tiersFor(totals, d);
    if (!tiers) continue; // no goals yet on this day
    const k = dateKey(d);
    const tier = tierReached(totals[k] ?? 0, tiers);
    if (tier >= 1) {
      current++;
      sinceEarn++;
      if (sinceEarn >= REST_EVERY) {
        rest = Math.min(MAX_REST, rest + 1);
        sinceEarn = 0;
      }
      history.push({ date: k, tier, result: 'win' });
    } else if (rest > 0) {
      rest--;
      history.push({ date: k, tier, result: 'rest' });
    } else {
      current = 0;
      sinceEarn = 0;
      history.push({ date: k, tier, result: 'miss' });
    }
    best = Math.max(best, current);
  }

  const tiers = tiersFor(totals, today);
  const todayCounts = !!tiers && tierReached(totals[dateKey(today)] ?? 0, tiers) >= 1;
  if (todayCounts) current++;
  best = Math.max(best, current);
  return { current, best, restDays: rest, todayCounts, history };
}

// ---------- Daily "get out" missions ----------

export interface Mission {
  id: string;
  emoji: string;
  text: string;
}

export const MISSIONS: Mission[] = [
  { id: 'postbox', emoji: '📮', text: 'Walk to the nearest post box and back' },
  { id: 'shop', emoji: '🛒', text: 'Walk to a shop and buy one small thing' },
  { id: 'coffee', emoji: '☕', text: 'Walk to a café and get a drink to take away' },
  { id: 'park-sit', emoji: '🌳', text: 'Find a bench outside and sit for 5 minutes' },
  { id: 'new-street', emoji: '🧭', text: "Walk down a street you've never been down" },
  { id: 'sky-photo', emoji: '📸', text: 'Go outside and take a photo of the sky' },
  { id: 'river', emoji: '🌊', text: 'Walk to the River Irwell and listen for a minute' },
  { id: 'peel', emoji: '🗼', text: 'Get somewhere you can see Peel Tower' },
  { id: 'trains', emoji: '🚂', text: 'Walk past Ramsbottom station and see if a train is in' },
  { id: 'park', emoji: '🦆', text: 'Do one lap of Nuttall Park' },
  { id: 'market', emoji: '🏛️', text: 'Walk through Market Place and back' },
  { id: 'red-things', emoji: '🔴', text: 'Go for a walk and spot 5 red things' },
  { id: 'dog', emoji: '🐕', text: 'Walk until you see a dog' },
  { id: 'podcast', emoji: '🎧', text: 'Listen to one song outside, walking' },
  { id: 'suno-walk', emoji: '🎵', text: 'Walk while listening to one of your own tracks' },
  { id: 'loop', emoji: '🔁', text: 'Walk around the block twice' },
  { id: 'ten-mins', emoji: '⏱️', text: 'Walk 5 minutes in one direction, then come back' },
  { id: 'leaves', emoji: '🍂', text: 'Find the most interesting leaf, stone or twig' },
  { id: 'hello', emoji: '👋', text: 'Walk somewhere and say hello to someone' },
  { id: 'hill', emoji: '⛰️', text: 'Walk up any hill or slope, however small' },
  { id: 'sunlight', emoji: '☀️', text: 'Get 10 minutes of daylight on your face' },
  { id: 'bird', emoji: '🐦', text: 'Go out and spot 3 different birds' },
  { id: 'library', emoji: '📚', text: 'Walk to the library or a bookshop and browse' },
  { id: 'errand', emoji: '✉️', text: 'Do one errand on foot instead of by car' },
];
export const MAX_REROLLS = 2;

export function missionFor(date: string, rerolls = 0): Mission {
  return MISSIONS[hash(`${date}#${rerolls}`) % MISSIONS.length];
}

// ---------- Saved state (missions, boxes, banked XP) ----------

export interface DayState {
  rerolls: number;
  /** Mission id, set when the mission is ticked off. */
  done?: string;
  /** Card ids from mystery boxes opened that day. */
  cards?: string[];
}

export interface SavedState {
  version: 1;
  days: Record<string, DayState>;
  /** XP banked per day, so old days keep counting after they drop out of Health Connect's window. */
  xp: Record<string, number>;
  /** Highest level already celebrated, so each level-up is shown once. */
  seenLevel?: number;
}

export const emptyState = (): SavedState => ({ version: 1, days: {}, xp: {} });

export function dayState(s: SavedState, date: string): DayState {
  return s.days[date] ?? { rerolls: 0 };
}

export function todaysMission(s: SavedState, date: string): Mission {
  const d = dayState(s, date);
  if (d.done) return MISSIONS.find((m) => m.id === d.done) ?? missionFor(date, d.rerolls);
  return missionFor(date, d.rerolls);
}

export function rerollMission(s: SavedState, date: string): SavedState {
  const d = dayState(s, date);
  if (d.done || d.rerolls >= MAX_REROLLS) return s;
  return { ...s, days: { ...s.days, [date]: { ...d, rerolls: d.rerolls + 1 } } };
}

export function completeMission(s: SavedState, date: string): SavedState {
  const d = dayState(s, date);
  if (d.done) return s;
  return { ...s, days: { ...s.days, [date]: { ...d, done: missionFor(date, d.rerolls).id } } };
}

// ---------- XP and levels ----------

export const TIER_XP = [0, 10, 25, 50]; // for reaching Easy / Steady / Stretch
export const MISSION_XP = 20;

export function dayXp(tier: TierLevel, missionDone: boolean): number {
  return TIER_XP[tier] + (missionDone ? MISSION_XP : 0);
}

/** Recalculate XP for the days we have data for and bank it. XP never goes down. */
export function bankXp(s: SavedState, totals: DailyTotals, today: Date, lookback = 60): SavedState {
  const xp = { ...s.xp };
  for (let i = lookback; i >= 0; i--) {
    const d = addDays(today, -i);
    const k = dateKey(d);
    const tiers = tiersFor(totals, d);
    const tier = tiers ? tierReached(totals[k] ?? 0, tiers) : 0;
    const v = dayXp(tier, !!s.days[k]?.done);
    if (v > (xp[k] ?? 0)) xp[k] = v;
  }
  return { ...s, xp };
}

export const totalXp = (s: SavedState) => Object.values(s.xp).reduce((a, b) => a + b, 0);

export const LEVEL_TITLES = [
  'Sofa Scout', 'Doorstep Dabbler', 'Street Stroller', 'Corner Explorer', 'Park Wanderer',
  'Riverside Rover', 'Hill Hopper', 'Trail Tramper', 'Moor Rambler', 'Tower Climber',
  'Pennine Pathfinder', 'Peak Bagger', 'Legend of the Irwell',
];

/** Total XP needed to reach `level` (level 1 starts at 0). */
export const xpForLevel = (level: number) => 50 * level * (level - 1);

export interface LevelInfo {
  level: number;
  title: string;
  xp: number;
  /** XP gained within this level, and needed to reach the next. */
  into: number;
  span: number;
}

export function levelFor(xp: number): LevelInfo {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  const base = xpForLevel(level);
  const extra = level - LEVEL_TITLES.length;
  const title = extra > 0 ? `${LEVEL_TITLES[LEVEL_TITLES.length - 1]} ${'★'.repeat(Math.min(extra, 5))}` : LEVEL_TITLES[level - 1];
  return { level, title, xp, into: xp - base, span: xpForLevel(level + 1) - base };
}

// ---------- Mystery boxes and cards ----------

export type Rarity = 'common' | 'rare' | 'legendary';

export interface Card {
  id: string;
  emoji: string;
  name: string;
  rarity: Rarity;
}

export const CARDS: Card[] = [
  { id: 'robin', emoji: '🐦', name: 'Robin', rarity: 'common' },
  { id: 'snail', emoji: '🐌', name: 'Snail', rarity: 'common' },
  { id: 'squirrel', emoji: '🐿️', name: 'Squirrel', rarity: 'common' },
  { id: 'duck', emoji: '🦆', name: 'Duck', rarity: 'common' },
  { id: 'acorn', emoji: '🌰', name: 'Acorn', rarity: 'common' },
  { id: 'mushroom', emoji: '🍄', name: 'Mushroom', rarity: 'common' },
  { id: 'umbrella', emoji: '☂️', name: 'Umbrella', rarity: 'common' },
  { id: 'puddle', emoji: '💧', name: 'Puddle', rarity: 'common' },
  { id: 'sheep', emoji: '🐑', name: 'Sheep', rarity: 'common' },
  { id: 'bee', emoji: '🐝', name: 'Bee', rarity: 'common' },
  { id: 'leaf', emoji: '🍁', name: 'Red Leaf', rarity: 'common' },
  { id: 'boots', emoji: '🥾', name: 'Muddy Boots', rarity: 'common' },
  { id: 'fox', emoji: '🦊', name: 'Fox', rarity: 'rare' },
  { id: 'heron', emoji: '🪶', name: 'Heron', rarity: 'rare' },
  { id: 'owl', emoji: '🦉', name: 'Owl', rarity: 'rare' },
  { id: 'hedgehog', emoji: '🦔', name: 'Hedgehog', rarity: 'rare' },
  { id: 'steam', emoji: '🚂', name: 'Steam Train', rarity: 'rare' },
  { id: 'black-pudding', emoji: '⚫', name: 'Black Pudding', rarity: 'rare' },
  { id: 'rainbow', emoji: '🌈', name: 'Rainbow', rarity: 'legendary' },
  { id: 'peel-tower', emoji: '🗼', name: 'Peel Tower at Sunset', rarity: 'legendary' },
  { id: 'kingfisher', emoji: '💎', name: 'Kingfisher', rarity: 'legendary' },
  { id: 'aurora', emoji: '🌌', name: 'Northern Lights', rarity: 'legendary' },
];

/** Steady opens a box; Stretch opens a second, luckier one. */
export function boxesEarned(tier: TierLevel): number {
  return tier >= 3 ? 2 : tier >= 2 ? 1 : 0;
}

export function boxesWaiting(s: SavedState, date: string, tier: TierLevel): number {
  return Math.max(0, boxesEarned(tier) - (dayState(s, date).cards?.length ?? 0));
}

/** Pick a card. `lucky` (the Stretch box) has better odds. `rand` returns 0–1. */
export function drawCard(rand: () => number, lucky = false): Card {
  const r = rand();
  const rarity: Rarity = r < (lucky ? 0.15 : 0.05) ? 'legendary' : r < (lucky ? 0.5 : 0.3) ? 'rare' : 'common';
  const pool = CARDS.filter((c) => c.rarity === rarity);
  return pool[Math.floor(rand() * pool.length) % pool.length];
}

export function openBox(s: SavedState, date: string, tier: TierLevel, rand: () => number = Math.random): { state: SavedState; card: Card | null } {
  if (boxesWaiting(s, date, tier) === 0) return { state: s, card: null };
  const d = dayState(s, date);
  const opened = d.cards?.length ?? 0;
  const card = drawCard(rand, opened >= 1); // the second box of the day is the Stretch box
  return { state: { ...s, days: { ...s.days, [date]: { ...d, cards: [...(d.cards ?? []), card.id] } } }, card };
}

/** How many of each card you've found. */
export function collection(s: SavedState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of Object.values(s.days)) for (const c of d.cards ?? []) out[c] = (out[c] ?? 0) + 1;
  return out;
}

// ---------- Nudge messages ----------

export type Slot = 'late-morning' | 'afternoon' | 'evening';
export const SLOT_HOURS: Record<Slot, number> = { 'late-morning': 11, afternoon: 14, evening: 19 };

export interface DayStatus {
  date: string;
  steps: number;
  tiers: Tiers | null;
  mission: Mission;
  missionDone: boolean;
  streak: number;
  restDays: number;
}

const pick = <T,>(arr: T[], seed: string) => arr[hash(seed) % arr.length];

/** The text for a nudge, or null when there's nothing worth saying (so we stay quiet). */
export function nudgeText(slot: Slot, st: DayStatus): { title: string; body: string } | null {
  const seed = `${st.date}-${slot}`;
  const goal = st.tiers ? nextGoal(st.steps, st.tiers) : null;
  const allGoalsDone = !!st.tiers && !goal;

  if (allGoalsDone && st.missionDone) return null;

  if (slot === 'late-morning') {
    if (!st.missionDone) {
      return {
        title: `${st.mission.emoji} ${pick(["Today's mission", 'Mission unlocked', 'Your quest for today'], seed)}`,
        body: `${st.mission.text}. ${pick(['Daylight is on your side, go now?', 'Small and doable. Shoes on?', 'Do it before lunch and it’s done.'], seed + 'b')} +${MISSION_XP} XP`,
      };
    }
    if (goal) return { title: '🚶 Nice start', body: `${fmt(goal.need)} steps to your ${TIER_NAMES[goal.level]} goal.` };
    return null;
  }

  if (slot === 'afternoon') {
    if (goal && goal.level === 1) {
      return {
        title: pick(['☀️ Catch the daylight', '🌤️ Quick one before dark?', '🕑 Afternoon check'], seed),
        body: `Just ${fmt(goal.need)} steps to hit Easy${st.streak ? ` and keep your ${st.streak}-day streak` : ''}.`,
      };
    }
    if (!st.missionDone) return { title: `${st.mission.emoji} Mission still open`, body: `${st.mission.text}. It gets dark soon.` };
    if (goal) return { title: '🎁 A mystery box is close', body: `${fmt(goal.need)} steps to ${TIER_NAMES[goal.level]}.` };
    return null;
  }

  // evening
  if (goal && goal.level === 1) {
    const save = st.restDays > 0 ? ` (or a rest day will cover it)` : '';
    return {
      title: `🔥 ${fmt(goal.need)} steps to keep your streak`,
      body: st.streak ? `Your ${st.streak}-day streak is waiting${save}.` : `Hit ${fmt(st.tiers!.easy)} to start a new streak today.`,
    };
  }
  if (goal) {
    return {
      title: `${fmt(goal.need)} steps to ${TIER_NAMES[goal.level]}`,
      body: goal.level === 2 ? 'Beat your last average day and open a mystery box 🎁' : 'Stretch goal = a luckier mystery box 🎁',
    };
  }
  return null;
}

export const FALLBACK_NUDGES: Record<Slot, { title: string; body: string }> = {
  'late-morning': { title: "🗺️ Today's mission is ready", body: 'Tap to see it. One small trip outside.' },
  afternoon: { title: '☀️ Daylight check', body: 'A short walk now beats a long one in the dark.' },
  evening: { title: '🔥 Streak check', body: 'Tap to see how close you are to Easy.' },
};
