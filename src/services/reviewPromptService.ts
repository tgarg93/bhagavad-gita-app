// App Store rating prompt (1.1). Apple's native "Enjoying Dharma?" sheet via
// expo-store-review (SKStoreReviewController) — Apple itself caps it at 3
// displays per user per 365 days and may silently skip any call.
//
// Asked only at a level-up (status, not streaks: the one moment the app
// celebrates who the reader has become), and only once they're invested:
// - at least MIN_COMPLETIONS journey items finished
// - never twice within MIN_DAYS_BETWEEN, never more than MAX_ASKS in total
// The first level-up (Jigyasu → Shishya) lands at the Foundations capstone, so
// a brand-new user is never asked. Device-local state, never synced.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import LocalStorageService from './localStorageService';
import { capture } from './telemetryService';

const STATE_KEY = 'review_prompt_state'; // append-only key, device-local
const MIN_COMPLETIONS = 3;
const MIN_DAYS_BETWEEN = 120;
const MAX_ASKS = 3;
// Let the level-up ceremony land before the system sheet covers it.
const DELAY_MS = 3500;

interface ReviewPromptState {
  askCount: number;
  lastAskedAt?: string;
}

async function loadState(): Promise<ReviewPromptState> {
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY);
    return raw ? JSON.parse(raw) : { askCount: 0 };
  } catch {
    return { askCount: 0 };
  }
}

export async function shouldAskForReview(now = new Date()): Promise<boolean> {
  const state = await loadState();
  if (state.askCount >= MAX_ASKS) return false;
  if (state.lastAskedAt) {
    const days = (now.getTime() - new Date(state.lastAskedAt).getTime()) / 86_400_000;
    if (days < MIN_DAYS_BETWEEN) return false;
  }
  const completion = await LocalStorageService.getContentCompletion();
  return Object.keys(completion).length >= MIN_COMPLETIONS;
}

// Fire-and-forget from the level-up ceremony. Never throws.
export function maybeAskForReviewAfterLevelUp(level: number): void {
  setTimeout(async () => {
    try {
      if (!(await StoreReview.isAvailableAsync())) return;
      if (!(await StoreReview.hasAction())) return;
      if (!(await shouldAskForReview())) return;
      const state = await loadState();
      await AsyncStorage.setItem(
        STATE_KEY,
        JSON.stringify({ askCount: state.askCount + 1, lastAskedAt: new Date().toISOString() })
      );
      capture('review_prompt_requested', { level });
      await StoreReview.requestReview();
    } catch {
      // a rating prompt must never disturb the reader
    }
  }, DELAY_MS);
}
