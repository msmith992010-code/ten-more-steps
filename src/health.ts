// Reads daily step and distance totals from Health Connect (Android).
import { DailyTotals, addDays, dateKey, startOfDay } from './logic';

export type Metric = 'steps' | 'distance';

// ---------- Android: Health Connect ----------
async function androidInit(): Promise<void> {
  const hc = require('react-native-health-connect');
  const ok = await hc.initialize();
  if (!ok) throw new Error('Health Connect is not available on this phone. Install it from the Play Store.');
  await hc.requestPermission([
    { accessType: 'read', recordType: 'Steps' },
    { accessType: 'read', recordType: 'Distance' },
    // Needed on Android 15+ so the 7pm number can refresh in the background.
    { accessType: 'read', recordType: 'BackgroundAccessPermission' },
  ]);
}

async function androidDaily(metric: Metric, from: Date, to: Date): Promise<DailyTotals> {
  const hc = require('react-native-health-connect');
  await hc.initialize();
  const days: Date[] = [];
  for (let d = startOfDay(from); d < to; d = addDays(d, 1)) days.push(d);
  const out: DailyTotals = {};
  await Promise.all(
    days.map(async (d) => {
      const end = addDays(d, 1) < to ? addDays(d, 1) : to;
      const r = await hc.aggregateRecord({
        recordType: metric === 'steps' ? 'Steps' : 'Distance',
        timeRangeFilter: { operator: 'between', startTime: d.toISOString(), endTime: end.toISOString() },
      });
      out[dateKey(d)] = metric === 'steps' ? r.COUNT_TOTAL ?? 0 : r.DISTANCE?.inMeters ?? 0;
    }),
  );
  return out;
}

// ---------- Public API ----------
export async function requestHealthAccess(): Promise<void> {
  return androidInit();
}

/** Daily totals from `days` days ago up to now (today included, so far). */
export async function getDailyTotals(metric: Metric, days: number): Promise<DailyTotals> {
  const now = new Date();
  const from = addDays(now, -days);
  return androidDaily(metric, from, now);
}
