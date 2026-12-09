// Schedules the daily nudges: late morning (11am), afternoon (2pm) and evening (7pm).
//
// Phones don't let an app run code at an exact time, so instead the app
// re-schedules today's nudges every time it refreshes (when opened, and every
// ~15+ minutes in the background when the OS allows it). Each nudge uses the
// numbers from the most recent refresh, and is skipped if there's nothing
// useful to say (e.g. all goals and the mission are already done).
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { type DailyTotals, addDays, dateKey } from './logic';
import { FALLBACK_NUDGES, SLOT_HOURS, type SavedState, type Slot, nudgeText, streakFor, tiersFor, todaysMission } from './motivation';
import { getDailyTotals } from './health';
import { loadState } from './storage';

export const REMINDER_HOUR = SLOT_HOURS.evening;
const CHANNEL = 'daily-reminder';
const SLOTS: Slot[] = ['late-morning', 'afternoon', 'evening'];

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function setUpNotifications(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Daily nudges',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

function atHour(d: Date, hour: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0, 0);
}

async function scheduleAt(date: Date, title: string, body: string) {
  await Notifications.scheduleNotificationAsync({
    content: { title, body },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date,
      ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
    },
  });
}

/**
 * Re-schedule today's nudges with live numbers, plus fallbacks for the next week.
 * Pass `totals`/`state` if you already have them, to save re-reading.
 */
export async function refreshReminder(totals?: DailyTotals, state?: SavedState): Promise<void> {
  totals ??= await getDailyTotals('steps', 70);
  state ??= await loadState();
  const now = new Date();
  const k = dateKey(now);
  const tiers = tiersFor(totals, now);
  const streak = streakFor(totals, now);
  const status = {
    date: k,
    steps: totals[k] ?? 0,
    tiers,
    mission: todaysMission(state, k),
    missionDone: !!state.days[k]?.done,
    streak: streak.current,
    restDays: streak.restDays,
  };

  await Notifications.cancelAllScheduledNotificationsAsync();

  // Today: live text, only for nudges still ahead and worth sending.
  for (const slot of SLOTS) {
    const when = atHour(now, SLOT_HOURS[slot]);
    if (now >= when) continue;
    const msg = nudgeText(slot, status);
    if (msg) await scheduleAt(when, msg.title, msg.body);
  }
  // Fallbacks for the next week, in case the app can't refresh in the
  // background. These get replaced by live ones on the next refresh.
  for (let i = 1; i <= 7; i++) {
    for (const slot of SLOTS) {
      const { title, body } = FALLBACK_NUDGES[slot];
      await scheduleAt(atHour(addDays(now, i), SLOT_HOURS[slot]), title, body);
    }
  }
}
