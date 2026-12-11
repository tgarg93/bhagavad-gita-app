// Explicit permission before any personal data goes to a third-party AI
// (App Store guideline 5.1.2(i), Nov 2025). Every Gemini request — Ask Krishna
// chat, Krishna's replies to reflections, free-recall grading, profile
// summaries — sends user text and/or profile context to Google through our
// proxy, so geminiService refuses to send anything until this is granted.
//
// Device-local on purpose (not in syncService SYNC_KEYS): a new device asks
// again, and "Delete account & all data" clears it with everything else.
// Key `ai_consent_v1` is append-only like every AsyncStorage key.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'ai_consent_v1';

interface StoredConsent {
  granted: boolean;
  at: string;
}

type Listener = (granted: boolean) => void;

class AiConsentService {
  private granted = false;
  private loadPromise: Promise<boolean> | null = null;
  private listeners = new Set<Listener>();

  /** Reads the stored decision once; safe to call repeatedly. */
  load(): Promise<boolean> {
    if (!this.loadPromise) {
      this.loadPromise = AsyncStorage.getItem(KEY)
        .then(raw => {
          const parsed: StoredConsent | null = raw ? JSON.parse(raw) : null;
          this.granted = parsed?.granted === true;
          return this.granted;
        })
        .catch(() => {
          this.granted = false;
          return false;
        });
    }
    return this.loadPromise;
  }

  /** Synchronous snapshot — only meaningful after load() resolved. */
  isGranted(): boolean {
    return this.granted;
  }

  async grant(): Promise<void> {
    await this.set(true);
  }

  async revoke(): Promise<void> {
    await this.set(false);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private async set(granted: boolean): Promise<void> {
    this.granted = granted;
    this.loadPromise = Promise.resolve(granted);
    this.listeners.forEach(l => l(granted));
    const value: StoredConsent = { granted, at: new Date().toISOString() };
    await AsyncStorage.setItem(KEY, JSON.stringify(value)).catch(() => {});
  }
}

export class AiConsentRequiredError extends Error {
  constructor() {
    super('AI consent not granted');
    this.name = 'AiConsentRequiredError';
  }
}

export const isAiConsentError = (error: unknown): boolean =>
  error instanceof AiConsentRequiredError ||
  (error instanceof Error && error.name === 'AiConsentRequiredError');

// Shown in Krishna's place when a reflection is saved but AI is off.
export const AI_CONSENT_NEEDED_REPLY =
  'Your words are saved. To hear Krishna reflect on them, allow Ask Krishna: open the Ask Krishna tab, or Settings → Account & data.';

export const aiConsentService = new AiConsentService();
export default aiConsentService;
