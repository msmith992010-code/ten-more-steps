// Schedules the 7pm notification with the live "steps to go" number.
//
// Phones don't let an app run code at an exact time, so instead the app
// re-schedules tonight's notification every time it refreshes (when opened,
// and every ~15+ minutes in the background when the OS allows it). The
// number shown at 7pm is from the most recent refresh.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { addDays, dateKey, notificationText, targetFor } from './logic';
import { getDailyTotals } from './health';

export const REMINDER_HOUR = 19;
const CHANNEL = 'daily-reminder';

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
      name: 'Daily 7pm reminder',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

function at7pm(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), REMINDER_HOUR, 0, 0);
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

/** Fetch latest steps and (re)schedule the next week of 7pm reminders. */
export async function refreshReminder(): Promise<void> {
  const totals = await getDailyTotals('steps', 31);
  const now = new Date();
  const todaySteps = totals[dateKey(now)] ?? 0;
  const target = targetFor(totals, now);

  await Notifications.cancelAllScheduledNotificationsAsync();

  // Tonight gets the live number (if 7pm hasn't passed yet).
  let first = 0;
  if (now < at7pm(now)) {
    const { title, body } = notificationText(target, todaySteps);
    await scheduleAt(at7pm(now), title, body);
    first = 1;
  }
  // Fallbacks for the next few evenings, in case the app can't refresh in
  // the background. These get replaced by live ones on the next refresh.
  for (let i = Math.max(first, 1); i <= 7; i++) {
    await scheduleAt(at7pm(addDays(now, i)), '10 More Steps', 'Tap to see how many steps you need to beat your last day.');
  }
}
