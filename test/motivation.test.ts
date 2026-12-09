import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dateKey, type DailyTotals } from '../src/logic.ts';
import {
  tiersFor, tierReached, nextGoal, streakFor, missionFor, MISSIONS, emptyState, rerollMission, completeMission,
  todaysMission, MAX_REROLLS, bankXp, totalXp, levelFor, xpForLevel, openBox, boxesWaiting, collection, drawCard,
  nudgeText, typicalSteps, START_REST, MAX_REST,
} from '../src/motivation.ts';

const TODAY = new Date(2026, 11, 9); // Wed 9 Dec 2026

/** totals for the N days before TODAY, oldest first. */
function history(steps: number[], todaySteps = 0): DailyTotals {
  const t: DailyTotals = {};
  steps.forEach((s, i) => (t[dateKey(addDays(TODAY, i - steps.length))] = s));
  t[dateKey(TODAY)] = todaySteps;
  return t;
}

test('three goals: Easy < Steady < Stretch, Steady = beat last average day', () => {
  const t = history([5000, 5200, 4800, 5100, 5000]);
  const tiers = tiersFor(t, TODAY)!;
  assert.equal(tiers.steady, 5001);
  assert.ok(tiers.easy < tiers.steady && tiers.steady < tiers.stretch);
  assert.equal(tiers.easy, 3000); // 60% of the typical day, rounded down to 100
  assert.equal(tiers.stretch, 6100); // Steady + at least 1,000, rounded up
});

test('no goals until there is history', () => {
  assert.equal(tiersFor(history([], 300), TODAY), null);
});

test('Easy is never below 500 and never above Steady', () => {
  const low = tiersFor(history([600, 700]), TODAY)!;
  assert.equal(low.easy, 500);
  const zeroDay = tiersFor(history([4000, 0]), TODAY)!; // forgot the phone yesterday
  assert.equal(zeroDay.steady, 1);
  assert.ok(zeroDay.easy <= zeroDay.steady);
});

test('typical day is the median, ignoring zero days', () => {
  assert.equal(typicalSteps(history([1000, 0, 3000, 2000]), TODAY), 2000);
});

test('tierReached and nextGoal', () => {
  const tiers = { easy: 3000, steady: 5001, stretch: 6100 };
  assert.equal(tierReached(2999, tiers), 0);
  assert.equal(tierReached(3000, tiers), 1);
  assert.equal(tierReached(6100, tiers), 3);
  assert.deepEqual(nextGoal(4000, tiers), { level: 2, steps: 5001, need: 1001 });
  assert.equal(nextGoal(7000, tiers), null);
});

test('streak: a missed day uses a rest day instead of resetting', () => {
  // Steady days, one terrible day, then steady again
  const t = history([5000, 5000, 5000, 100, 5000, 5000], 0);
  const s = streakFor(t, TODAY);
  assert.equal(s.history.find((d) => d.date === dateKey(addDays(TODAY, -3)))!.result, 'rest');
  assert.equal(s.restDays, START_REST - 1);
  assert.equal(s.current, 4); // the rest day doesn't add, but doesn't reset either
  assert.equal(s.todayCounts, false);
});

test('streak resets when there are no rest days left', () => {
  const t = history([5000, 5000, 5000, 100, 100, 5000], 0);
  const s = streakFor(t, TODAY);
  assert.equal(s.current, 1);
  assert.equal(s.best, 2);
});

test('streak earns rest days every 7 wins, capped', () => {
  const t = history(Array(30).fill(5000), 0);
  const s = streakFor(t, TODAY);
  assert.equal(s.restDays, MAX_REST);
  assert.equal(s.current, 29); // first day has no goal yet
});

test('today counts once Easy is reached', () => {
  const t = history([5000, 5000, 5000], 3500);
  const s = streakFor(t, TODAY);
  assert.equal(s.todayCounts, true);
  assert.equal(s.current, 3);
});

test('missions: same day gives same mission; rerolls are limited; done locks it', () => {
  const k = dateKey(TODAY);
  assert.equal(missionFor(k).id, missionFor(k).id);
  assert.ok(MISSIONS.length >= 20);
  let s = emptyState();
  for (let i = 0; i < 5; i++) s = rerollMission(s, k);
  assert.equal(s.days[k].rerolls, MAX_REROLLS);
  const m = todaysMission(s, k);
  s = completeMission(s, k);
  assert.equal(s.days[k].done, m.id);
  assert.equal(rerollMission(s, k), s);
  assert.equal(todaysMission(s, k).id, m.id);
});

test('XP banks per day and never goes down', () => {
  const t = history([5000, 5000, 5000, 7000], 0);
  let s = completeMission(emptyState(), dateKey(TODAY));
  s = bankXp(s, t, TODAY);
  const xp1 = totalXp(s);
  assert.ok(xp1 > 0);
  // Later, the old days have dropped out of the data
  const s2 = bankXp(s, {}, TODAY);
  assert.equal(totalXp(s2), xp1);
});

test('levels', () => {
  assert.equal(levelFor(0).level, 1);
  assert.equal(levelFor(99).level, 1);
  assert.equal(levelFor(100).level, 2);
  assert.equal(levelFor(xpForLevel(5)).title, 'Park Wanderer');
  assert.match(levelFor(xpForLevel(20)).title, /Legend of the Irwell ★/);
});

test('mystery boxes: Steady earns one, Stretch a second; opening records the card', () => {
  const k = dateKey(TODAY);
  let s = emptyState();
  assert.equal(boxesWaiting(s, k, 1), 0);
  assert.equal(boxesWaiting(s, k, 3), 2);
  const r1 = openBox(s, k, 3, () => 0.99);
  s = r1.state;
  assert.equal(r1.card!.rarity, 'common');
  assert.equal(boxesWaiting(s, k, 3), 1);
  s = openBox(s, k, 3, () => 0.01).state;
  assert.equal(openBox(s, k, 3).card, null);
  assert.equal(Object.values(collection(s)).reduce((a, b) => a + b, 0), 2);
});

test('lucky boxes find legendaries more often', () => {
  assert.equal(drawCard(() => 0.1, false).rarity, 'rare');
  assert.equal(drawCard(() => 0.1, true).rarity, 'legendary');
});

test('nudges: quiet when everything is done; mission first in the morning', () => {
  const base = {
    date: dateKey(TODAY), steps: 0, tiers: { easy: 3000, steady: 5001, stretch: 6100 },
    mission: MISSIONS[0], missionDone: false, streak: 4, restDays: 1,
  };
  assert.match(nudgeText('late-morning', base)!.body, /post box/);
  assert.match(nudgeText('afternoon', base)!.body, /3,000 steps to hit Easy and keep your 4-day streak/);
  assert.match(nudgeText('evening', base)!.title, /keep your streak/);
  assert.equal(nudgeText('evening', { ...base, steps: 9000, missionDone: true }), null);
});
