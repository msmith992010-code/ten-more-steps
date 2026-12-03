import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDays, targetFor, stepsNeeded, weekComparison, monthComparison, weeklyDistance, dateKey, addDays,
} from '../src/logic.ts';

function totalsFrom(today: Date, stepsOldestFirst: number[]) {
  const t: Record<string, number> = {};
  stepsOldestFirst.forEach((s, i) => {
    t[dateKey(addDays(today, -(stepsOldestFirst.length - i)))] = s;
  });
  return t;
}

const today = new Date(2026, 10, 27); // Fri 27 Nov 2026

test('bonus day = more than 500 over the day before', () => {
  const c = classifyDays([
    { date: 'a', steps: 5000 },
    { date: 'b', steps: 5500 }, // exactly +500: average
    { date: 'c', steps: 6001 }, // +501: bonus
  ]);
  assert.deepEqual(c.map((d) => d.bonus), [false, false, true]);
});

test('target is yesterday when yesterday was average', () => {
  const t = targetFor(totalsFrom(today, [5000, 5200]), today)!;
  assert.equal(t.baselineSteps, 5200);
  assert.equal(stepsNeeded(t, 3000), 2201);
});

test('bonus yesterday is skipped: beat the last average day', () => {
  const t = targetFor(totalsFrom(today, [5000, 5200, 8000]), today)!;
  assert.equal(t.baselineSteps, 5200);
  assert.equal(t.skippedBonusDays.length, 1);
});

test('consecutive bonus days are all skipped', () => {
  const t = targetFor(totalsFrom(today, [5000, 6000, 7000]), today)!;
  assert.equal(t.baselineSteps, 5000);
  assert.equal(t.skippedBonusDays.length, 2);
});

test('already beaten = 0 needed', () => {
  const t = targetFor(totalsFrom(today, [5000]), today)!;
  assert.equal(stepsNeeded(t, 5001), 0);
  assert.equal(stepsNeeded(t, 5000), 1);
});

test('no history = no target', () => {
  assert.equal(targetFor({}, today), null);
});

test('week comparison is Monday-start and like-for-like', () => {
  // Mon 16 Nov .. Fri 27 Nov, 1000 steps every day
  const t: Record<string, number> = {};
  for (let i = 0; i < 12; i++) t[dateKey(addDays(new Date(2026, 10, 16), i))] = 1000;
  const w = weekComparison(t, today);
  assert.equal(w.daysElapsed, 5);
  assert.equal(w.current, 5000);
  assert.equal(w.previousSamePoint, 5000);
  assert.equal(w.previousFull, 7000);
});

test('month comparison', () => {
  const t: Record<string, number> = {};
  for (let i = 0; i < 57; i++) t[dateKey(addDays(new Date(2026, 9, 1), i))] = 100; // 1 Oct .. 26 Nov
  const m = monthComparison(t, today);
  assert.equal(m.previousFull, 3100);
  assert.equal(m.previousSamePoint, 2700);
  assert.equal(m.current, 2600); // today has no data yet
});

test('weekly distance newest first', () => {
  const d: Record<string, number> = { [dateKey(today)]: 2000, [dateKey(addDays(today, -7))]: 3000 };
  const w = weeklyDistance(d, today, 2);
  assert.deepEqual(w.map((x) => x.metres), [2000, 3000]);
  assert.equal(w[0].weekStart, '2026-11-23');
});
