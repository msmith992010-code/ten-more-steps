// Core rules for "10 More Steps". Pure functions, no React Native imports,
// so they can be unit-tested with plain Node.

export const BONUS_THRESHOLD = 500;

/** Local calendar date as "YYYY-MM-DD". */
export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() + n);
  return r;
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Monday-start week (UK convention). */
export function startOfWeek(d: Date): Date {
  const s = startOfDay(d);
  const offset = (s.getDay() + 6) % 7; // Mon=0 … Sun=6
  return addDays(s, -offset);
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Daily totals keyed by dateKey. Missing days count as 0. */
export type DailyTotals = Record<string, number>;

export interface ClassifiedDay {
  date: string;
  steps: number;
  bonus: boolean;
}

/**
 * A day is a "bonus day" if it beat the calendar day before it by more than
 * 500 steps. Bonus days are ignored when working out the target.
 * `days` must be consecutive, complete days in ascending order.
 */
export function classifyDays(days: { date: string; steps: number }[]): ClassifiedDay[] {
  return days.map((d, i) => ({
    ...d,
    bonus: i > 0 && d.steps > days[i - 1].steps + BONUS_THRESHOLD,
  }));
}

export interface Target {
  /** Steps of the most recent average (non-bonus) day — you must beat this. */
  baselineSteps: number;
  baselineDate: string;
  /** Bonus days skipped between the baseline and today. */
  skippedBonusDays: string[];
}

/** Target for `today`, based on the complete days before it. */
export function targetFor(totals: DailyTotals, today: Date, lookbackDays = 30): Target | null {
  const days: { date: string; steps: number }[] = [];
  for (let i = lookbackDays; i >= 1; i--) {
    const k = dateKey(addDays(today, -i));
    days.push({ date: k, steps: totals[k] ?? 0 });
  }
  // Drop leading days before the user had any data at all.
  const first = days.findIndex((d) => d.steps > 0);
  if (first === -1) return null;
  const classified = classifyDays(days.slice(first));

  const skipped: string[] = [];
  for (let i = classified.length - 1; i >= 0; i--) {
    const d = classified[i];
    if (!d.bonus) {
      return { baselineSteps: d.steps, baselineDate: d.date, skippedBonusDays: skipped.reverse() };
    }
    skipped.push(d.date);
  }
  return null; // unreachable: the first day is never a bonus day
}

/** Steps still needed today to beat the target (beat = at least target + 1). */
export function stepsNeeded(target: Target, todaySteps: number): number {
  return Math.max(0, target.baselineSteps + 1 - todaySteps);
}

export function notificationText(target: Target | null, todaySteps: number): { title: string; body: string } {
  if (!target) {
    return { title: '10 More Steps', body: `You're on ${todaySteps.toLocaleString('en-GB')} steps today. Your challenge starts tomorrow!` };
  }
  const need = stepsNeeded(target, todaySteps);
  const goal = (target.baselineSteps + 1).toLocaleString('en-GB');
  if (need === 0) {
    return { title: 'Target beaten 🎉', body: `${todaySteps.toLocaleString('en-GB')} steps — you've already beaten ${goal}.` };
  }
  const bonusNote = target.skippedBonusDays.length ? ' (bonus day excluded)' : '';
  return {
    title: `${need.toLocaleString('en-GB')} steps to go`,
    body: `You're on ${todaySteps.toLocaleString('en-GB')}. Reach ${goal} to beat your last average day${bonusNote}.`,
  };
}

// ---------- Stats ----------

function sumRange(totals: DailyTotals, start: Date, endExclusive: Date): number {
  let total = 0;
  for (let d = startOfDay(start); d < endExclusive; d = addDays(d, 1)) total += totals[dateKey(d)] ?? 0;
  return total;
}

export interface PeriodComparison {
  /** This period so far, including today. */
  current: number;
  /** Same number of days at the start of the previous period (like-for-like). */
  previousSamePoint: number;
  /** The whole previous period. */
  previousFull: number;
  daysElapsed: number;
}

export function weekComparison(totals: DailyTotals, today: Date): PeriodComparison {
  const thisStart = startOfWeek(today);
  const lastStart = addDays(thisStart, -7);
  const daysElapsed = Math.round((startOfDay(today).getTime() - thisStart.getTime()) / 86400000) + 1;
  return {
    current: sumRange(totals, thisStart, addDays(today, 1)),
    previousSamePoint: sumRange(totals, lastStart, addDays(lastStart, daysElapsed)),
    previousFull: sumRange(totals, lastStart, thisStart),
    daysElapsed,
  };
}

export function monthComparison(totals: DailyTotals, today: Date): PeriodComparison {
  const thisStart = startOfMonth(today);
  const lastStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const daysElapsed = today.getDate();
  const lastMonthLength = Math.round((thisStart.getTime() - lastStart.getTime()) / 86400000);
  return {
    current: sumRange(totals, thisStart, addDays(today, 1)),
    previousSamePoint: sumRange(totals, lastStart, addDays(lastStart, Math.min(daysElapsed, lastMonthLength))),
    previousFull: sumRange(totals, lastStart, thisStart),
    daysElapsed,
  };
}

/** Percentage change, or null when there's nothing to compare against. */
export function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export interface WeekDistance {
  weekStart: string;
  metres: number;
}

/** Total distance per week for the last `weeks` weeks, newest first. */
export function weeklyDistance(distance: DailyTotals, today: Date, weeks = 8): WeekDistance[] {
  const out: WeekDistance[] = [];
  let start = startOfWeek(today);
  for (let i = 0; i < weeks; i++) {
    const end = i === 0 ? addDays(today, 1) : addDays(start, 7);
    out.push({ weekStart: dateKey(start), metres: sumRange(distance, start, end) });
    start = addDays(start, -7);
  }
  return out;
}
