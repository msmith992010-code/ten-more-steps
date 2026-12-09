// Saves missions, mystery-box cards and banked XP in a small JSON file on the phone.
import { File, Paths } from 'expo-file-system';
import { type SavedState, emptyState } from './motivation';

const file = () => new File(Paths.document, 'ten-more-steps-state.json');

export async function loadState(): Promise<SavedState> {
  try {
    const f = file();
    if (!f.exists) return emptyState();
    const s = JSON.parse(await f.text());
    if (s?.version !== 1) return emptyState();
    return { ...emptyState(), ...s };
  } catch {
    return emptyState(); // a damaged file shouldn't stop the app
  }
}

export async function saveState(s: SavedState): Promise<void> {
  const f = file();
  if (!f.exists) f.create();
  await f.write(JSON.stringify(s));
}
