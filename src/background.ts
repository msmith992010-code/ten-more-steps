// Background refresh so the 7pm notification has an up-to-date number.
// This file must be imported at app start-up (see index.ts) so the task is
// defined before the OS tries to run it.
import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import { refreshReminder } from './reminder';

const TASK = 'refresh-step-reminder';

TaskManager.defineTask(TASK, async () => {
  try {
    await refreshReminder();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerBackgroundRefresh(): Promise<void> {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
  if (!(await TaskManager.isTaskRegisteredAsync(TASK))) {
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 }); // minutes (OS minimum)
  }
}
