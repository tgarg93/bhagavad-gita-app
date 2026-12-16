import AsyncStorage from '@react-native-async-storage/async-storage';
import syncService from './syncService';

export interface UserProgress {
  userId: string;
  username: string;
  email: string;
  chaptersCompleted: number[];
  versesRead: string[];
  bookmarkedVerses: string[];
  favoriteVerses: string[];
  dailyStreak: number;
  lastReadDate: string;
  totalReadingTime: number; // in minutes
  createdAt: string;
  lastUpdated: string;
}

export interface StudyNote {
  id: string;
  userId: string;
  verseId: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  isPrivate: boolean;
}

export interface UserPreferences {
  language: 'en' | 'hi' | 'sa';
  fontSize: 'small' | 'medium' | 'large';
  theme: 'light' | 'dark' | 'auto';
  dailyReminderEnabled: boolean;
  reminderTime: string;
  soundEnabled: boolean;
}

// Where a structured profile value came from. User edits outrank extraction:
// an 'extracted' write must never replace a 'user' value.
export type KnowledgeSource = 'onboarding' | 'extracted' | 'user';

// One structured user-knowledge value, keyed in SpiritualProfile.structuredProfile
// by a UserKnowledgeKey from src/data/userKnowledgeSchema.ts (kept as string here
// to avoid coupling storage to the schema module).
export interface StructuredField {
  value: string;
  source: KnowledgeSource;
  updatedAt: string;
}

// Who this person is spiritually — collected at onboarding, enriched over time.
// The rolling profileSummary is compacted by Gemini from reflections + progress.
export interface SpiritualProfile {
  name?: string;
  familiarity: 'new' | 'some' | 'deep';
  intentions: string[];
  interests: string[];
  // The family's ishta-devata / devotional stream from onboarding ('' = unanswered)
  familyStream?: string;
  dailyGoalMinutes: 5 | 10 | 15 | 20;
  profileSummary?: string;
  summaryUpdatedAt?: string;
  reflectionCountAtSummary?: number;
  // Structured facts learned over time (userKnowledgeService owns all writes —
  // updateSpiritualProfile merges shallowly, so patching this map directly
  // from elsewhere would clobber sibling entries).
  structuredProfile?: Record<string, StructuredField>;
  // file:// URI of the user's profile photo in the app documents directory
  profilePhotoUri?: string;
  onboarded: boolean;
}

export const DEFAULT_SPIRITUAL_PROFILE: SpiritualProfile = {
  familiarity: 'some',
  intentions: [],
  interests: [],
  familyStream: '',
  dailyGoalMinutes: 10,
  onboarded: false,
};

// Verse-by-verse reading progress and resume position for the Gita book player
export interface VerseProgress {
  readVerses: string[]; // "chapter.verse" keys, e.g. "1.1"
  lastPageIndex: number; // page index in the continuous book to resume at
  // Version of the page layout lastPageIndex refers to; bumped when pages are
  // inserted into the book (e.g. per-chapter celebration pages) so the stored
  // index can be migrated once
  pageLayoutVersion?: number;
}

// Journey activity for the reading streak (UserProgress.dailyStreak is legacy
// and never written; this record is the live source)
export interface JourneyActivity {
  lastActiveDate: string; // YYYY-MM-DD
  streak: number;
}

// Local notification preferences (all types default ON)
export interface NotificationSettings {
  dailyWisdom: boolean;
  journeyNudge: boolean;
  festivals: boolean;
  streak: boolean; // vestigial: the streak push was cut (Dec 2026); kept so stored settings parse
  permissionAsked?: boolean;
  /** Daily Chai delivery hour, 0–23 local (default 8). Morning puja people want 6; night readers 20. */
  chaiHour?: number;
}

export const DEFAULT_CHAI_HOUR = 8;

/** "6 am", "8 pm", "noon" — for every surface that promises the chai time. */
export const formatChaiHour = (h: number = DEFAULT_CHAI_HOUR): string =>
  h === 12 ? 'noon' : h === 0 ? 'midnight' : `${h % 12} ${h < 12 ? 'am' : 'pm'}`;

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  dailyWisdom: true,
  journeyNudge: true,
  festivals: true,
  streak: true,
};

// Expo push token, mirrored to the server (SYNC_KEYS) so the win-back push
// function can reach a dormant device. iOS-only today (Android push needs FCM).
export interface PushRegistration {
  token: string; // ExponentPushToken[...]
  platform: 'ios' | 'android';
  updatedAt: string; // ISO
}

// Device-calendar sync bookkeeping (deviceCalendarService). Distinct from
// syncService — that's the push-only Supabase mirror; this is local-only
// state about what's been written into the OS calendar.
export interface CalendarSyncState {
  permissionAsked?: boolean;
  // Cached id of the "Dharma Festivals" calendar this app created on-device.
  calendarId?: string;
  // `${festivalId}:${occurrenceDate}` -> the device event id created for it.
  syncedEvents: Record<string, string>;
}

export const DEFAULT_CALENDAR_SYNC_STATE: CalendarSyncState = {
  syncedEvents: {},
};

// Daily Krishna-chat allowance (chatQuotaService). Local-only by design — a
// device-level free-tier counter, deliberately NOT in SYNC_KEYS.
export interface KrishnaChatQuota {
  date: string; // local YYYY-MM-DD (journeyService's todayKey convention)
  count: number;
}

// One turn in an ongoing reflection conversation (beyond the first exchange)
export interface ReflectionTurn {
  role: 'user' | 'krishna';
  text: string;
  at: string;
}

// What kind of content a reflection belongs to. Entries with no contentType
// (everything stored before Phase D) are legacy Gita chapter reflections.
export type ReflectionContentType =
  | 'gita'
  | 'festival'
  | 'deity'
  | 'concept'
  | 'story'
  | 'scripture'
  | 'foundations'
  | 'capstone';

// A single reflection: the reader's answer to a chapter question, Krishna's
// response, and any follow-up conversation. `completed` marks the user having
// explicitly closed the conversation for this question.
export interface ReflectionEntry {
  id: string;
  userId: string;
  chapterNumber?: number; // present ⇒ Gita chapter entry (incl. all legacy entries)
  questionIndex: number;
  question: string;
  answer: string;
  contentType?: ReflectionContentType; // absent ⇒ 'gita'
  contentId?: string; // e.g. 'ganesha', 'karma', 'diwali-2025'
  contentTitle?: string; // human label for context summaries
  krishnaResponse?: string;
  thread?: ReflectionTurn[];
  completed?: boolean;
  createdAt: string;
}

export interface AppData {
  userProgress: UserProgress | null;
  studyNotes: StudyNote[];
  reflections: ReflectionEntry[];
  preferences: UserPreferences;
  analytics: {
    appOpens: number;
    lastOpened: string;
    featuresUsed: Record<string, number>;
  };
}

// The Foundations track's own store. Card ids and check ids are permanent.
export interface FoundationsCheckResult {
  correct: boolean;
  attempts: number;
  firstTry: boolean;
  at: string; // ISO
}

export interface FoundationsCapstoneResult {
  riteId: string;
  passed: boolean;
  graded: 'ai' | 'self'; // 'self' when the grader was unreachable and the reader self-marked
  attempts: number;
  answer: string;
  at: string; // ISO
}

export interface FoundationsProgress {
  cardsBanked: string[]; // NarrativeSection ids
  checks: Record<string, FoundationsCheckResult>; // keyed on check id
  // Every capstone the user has attempted, keyed on riteId. There are six — one
  // per stage of the journey.
  //
  // This was a single `capstone?: FoundationsCapstoneResult` when Foundations was
  // the only capstone in the app. The key is append-only, so devices in the wild
  // still hold the old shape: getFoundationsProgress() migrates it on read rather
  // than renaming or dropping the key.
  capstones: Record<string, FoundationsCapstoneResult>;
}

class LocalStorageService {
  private static readonly KEYS = {
    USER_PROGRESS: 'bhagavad_gita_user_progress',
    STUDY_NOTES: 'bhagavad_gita_study_notes',
    REFLECTIONS: 'bhagavad_gita_reflections',
    VERSE_PROGRESS: 'bhagavad_gita_verse_progress',
    SPIRITUAL_PROFILE: 'bhagavad_gita_spiritual_profile',
    PREFERENCES: 'bhagavad_gita_preferences',
    ANALYTICS: 'bhagavad_gita_analytics',
    CURRENT_USER: 'bhagavad_gita_current_user',
    READER_POSITIONS: 'content_reader_positions',
    CONTENT_COMPLETION: 'content_completion',
    JOURNEY_ACTIVITY: 'journey_activity',
    NOTIFICATION_SETTINGS: 'notification_settings',
    CALENDAR_SYNC_STATE: 'calendar_sync_state',
    KRISHNA_CHAT_QUOTA: 'krishna_chat_quota',
    CHAI_LAST_OPENED: 'daily_chai_last_opened',
    LEVEL_LAST_CELEBRATED: 'level_last_celebrated',
    PRAYER_RECITATIONS: 'prayer_recitations',
    FOUNDATIONS_PROGRESS: 'foundations_progress',
    PUSH_REGISTRATION: 'push_registration',
    // Device-local (not synced): which script the prayer player leads with.
    PRAYER_SCRIPT: 'prayer_script_emphasis',
  };

  private static readonly TOTAL_GITA_VERSES = 700;

  // Write-through for synced keys: AsyncStorage stays the source of truth,
  // syncService mirrors the key to the server later (fire-and-forget).
  private static async setAndSync(key: string, value: string): Promise<void> {
    await AsyncStorage.setItem(key, value);
    syncService.markDirty(key);
  }

  // User Authentication (Local)
  static async saveCurrentUser(user: { id: string; username: string; email: string; createdAt: string }) {
    try {
      await AsyncStorage.setItem(this.KEYS.CURRENT_USER, JSON.stringify(user));
    } catch (error) {
      console.error('Error saving current user:', error);
    }
  }

  static async getCurrentUser(): Promise<{ id: string; username: string; email: string; createdAt: string } | null> {
    try {
      const userJson = await AsyncStorage.getItem(this.KEYS.CURRENT_USER);
      return userJson ? JSON.parse(userJson) : null;
    } catch (error) {
      console.error('Error getting current user:', error);
      return null;
    }
  }

  static async clearCurrentUser() {
    try {
      await AsyncStorage.removeItem(this.KEYS.CURRENT_USER);
    } catch (error) {
      console.error('Error clearing current user:', error);
    }
  }

  // User Progress
  static async saveUserProgress(progress: UserProgress) {
    try {
      progress.lastUpdated = new Date().toISOString();
      await this.setAndSync(this.KEYS.USER_PROGRESS, JSON.stringify(progress));
    } catch (error) {
      console.error('Error saving user progress:', error);
    }
  }

  static async getUserProgress(userId: string): Promise<UserProgress | null> {
    try {
      const progressJson = await AsyncStorage.getItem(this.KEYS.USER_PROGRESS);
      if (progressJson) {
        const progress = JSON.parse(progressJson);
        return progress.userId === userId ? progress : null;
      }
      return null;
    } catch (error) {
      console.error('Error getting user progress:', error);
      return null;
    }
  }

  static async createDefaultUserProgress(userId: string, username: string, email: string): Promise<UserProgress> {
    const defaultProgress: UserProgress = {
      userId,
      username,
      email,
      chaptersCompleted: [],
      versesRead: [],
      bookmarkedVerses: [],
      favoriteVerses: [],
      dailyStreak: 0,
      lastReadDate: new Date().toISOString(),
      totalReadingTime: 0,
      createdAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
    };

    await this.saveUserProgress(defaultProgress);
    return defaultProgress;
  }

  // Study Notes
  static async saveStudyNote(note: StudyNote) {
    try {
      const notes = await this.getAllStudyNotes();
      const existingIndex = notes.findIndex(n => n.id === note.id);
      
      if (existingIndex >= 0) {
        notes[existingIndex] = { ...note, updatedAt: new Date().toISOString() };
      } else {
        notes.push(note);
      }
      
      await this.setAndSync(this.KEYS.STUDY_NOTES, JSON.stringify(notes));
    } catch (error) {
      console.error('Error saving study note:', error);
    }
  }

  static async getAllStudyNotes(): Promise<StudyNote[]> {
    try {
      const notesJson = await AsyncStorage.getItem(this.KEYS.STUDY_NOTES);
      return notesJson ? JSON.parse(notesJson) : [];
    } catch (error) {
      console.error('Error getting study notes:', error);
      return [];
    }
  }

  static async getUserStudyNotes(userId: string): Promise<StudyNote[]> {
    try {
      const allNotes = await this.getAllStudyNotes();
      return allNotes.filter(note => note.userId === userId);
    } catch (error) {
      console.error('Error getting user study notes:', error);
      return [];
    }
  }

  static async deleteStudyNote(noteId: string) {
    try {
      const notes = await this.getAllStudyNotes();
      const filteredNotes = notes.filter(note => note.id !== noteId);
      await this.setAndSync(this.KEYS.STUDY_NOTES, JSON.stringify(filteredNotes));
    } catch (error) {
      console.error('Error deleting study note:', error);
    }
  }

  // Spiritual profile (onboarding answers + rolling summary)
  static async getSpiritualProfile(): Promise<SpiritualProfile> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.SPIRITUAL_PROFILE);
      if (json) return { ...DEFAULT_SPIRITUAL_PROFILE, ...JSON.parse(json) };
    } catch (error) {
      console.error('Error getting spiritual profile:', error);
    }
    return { ...DEFAULT_SPIRITUAL_PROFILE };
  }

  static async saveSpiritualProfile(profile: SpiritualProfile) {
    try {
      await this.setAndSync(this.KEYS.SPIRITUAL_PROFILE, JSON.stringify(profile));
    } catch (error) {
      console.error('Error saving spiritual profile:', error);
    }
  }

  static async updateSpiritualProfile(patch: Partial<SpiritualProfile>): Promise<SpiritualProfile> {
    const profile = { ...(await this.getSpiritualProfile()), ...patch };
    await this.saveSpiritualProfile(profile);
    return profile;
  }

  // Verse reading progress + resume position (auth-independent)
  static async getVerseProgress(): Promise<VerseProgress> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.VERSE_PROGRESS);
      if (json) return JSON.parse(json);
    } catch (error) {
      console.error('Error getting verse progress:', error);
    }
    return { readVerses: [], lastPageIndex: 0 };
  }

  private static async saveVerseProgress(progress: VerseProgress) {
    try {
      await this.setAndSync(this.KEYS.VERSE_PROGRESS, JSON.stringify(progress));
    } catch (error) {
      console.error('Error saving verse progress:', error);
    }
  }

  static async markVerseRead(chapter: number, verse: number) {
    const key = `${chapter}.${verse}`;
    const progress = await this.getVerseProgress();
    if (!progress.readVerses.includes(key)) {
      progress.readVerses.push(key);
      await this.saveVerseProgress(progress);
    }
  }

  static async saveLastPage(index: number) {
    const progress = await this.getVerseProgress();
    if (progress.lastPageIndex !== index) {
      progress.lastPageIndex = index;
      await this.saveVerseProgress(progress);
    }
  }

  static async getLastPage(): Promise<number> {
    return (await this.getVerseProgress()).lastPageIndex;
  }

  // One-time remap of the stored book position when page kinds are inserted
  // into the Gita layout (stamps the layout version so it runs only once)
  static async migrateLastPageIndex(newIndex: number, layoutVersion: number) {
    const progress = await this.getVerseProgress();
    progress.lastPageIndex = newIndex;
    progress.pageLayoutVersion = layoutVersion;
    await this.saveVerseProgress(progress);
  }

  // Resume positions for the generic content reader, keyed `${contentType}:${contentId}`
  static async getReaderPosition(key: string): Promise<number> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.READER_POSITIONS);
      const positions: Record<string, number> = json ? JSON.parse(json) : {};
      return positions[key] ?? 0;
    } catch (error) {
      console.error('Error getting reader position:', error);
      return 0;
    }
  }

  static async saveReaderPosition(key: string, index: number) {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.READER_POSITIONS);
      const positions: Record<string, number> = json ? JSON.parse(json) : {};
      if (positions[key] !== index) {
        positions[key] = index;
        await AsyncStorage.setItem(this.KEYS.READER_POSITIONS, JSON.stringify(positions));
      }
    } catch (error) {
      console.error('Error saving reader position:', error);
    }
  }

  // ——— Daily Chai (the date the brief was last opened, YYYY-MM-DD) ———
  static async getChaiLastOpened(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(this.KEYS.CHAI_LAST_OPENED);
    } catch {
      return null;
    }
  }

  static async saveChaiLastOpened(dateKey: string) {
    try {
      await this.setAndSync(this.KEYS.CHAI_LAST_OPENED, dateKey);
    } catch (error) {
      console.error('Error saving chai opened date:', error);
    }
  }

  // ——— Level-up ceremony bookkeeping: the highest level already celebrated ———
  static async getLastCelebratedLevel(): Promise<number> {
    try {
      const raw = await AsyncStorage.getItem(this.KEYS.LEVEL_LAST_CELEBRATED);
      const n = raw ? parseInt(raw, 10) : NaN;
      return Number.isFinite(n) && n >= 1 ? n : 1; // everyone starts celebrated as Jigyasu
    } catch {
      return 1;
    }
  }

  static async saveLastCelebratedLevel(level: number) {
    try {
      await this.setAndSync(this.KEYS.LEVEL_LAST_CELEBRATED, String(level));
    } catch (error) {
      console.error('Error saving last celebrated level:', error);
    }
  }

  // ——— Journey completion (one flag per journey item, first-completion wins) ———

  static async getContentCompletion(): Promise<Record<string, string>> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.CONTENT_COMPLETION);
      return json ? JSON.parse(json) : {};
    } catch (error) {
      console.error('Error getting content completion:', error);
      return {};
    }
  }

  static async markContentCompleted(journeyItemId: string): Promise<boolean> {
    try {
      const map = await this.getContentCompletion();
      if (map[journeyItemId]) return false; // keep the first completion timestamp
      map[journeyItemId] = new Date().toISOString();
      await this.setAndSync(this.KEYS.CONTENT_COMPLETION, JSON.stringify(map));
      return true;
    } catch (error) {
      console.error('Error marking content completed:', error);
      return false;
    }
  }

  // ——— Foundations (the Jigyasu track): banked cards, check results, capstone ———
  // Owned by foundationsService. Counters are always DERIVED from this blob on
  // read (never incremented), so progression can't drift — same property the
  // rest of progressionService relies on.

  static async getFoundationsProgress(): Promise<FoundationsProgress> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.FOUNDATIONS_PROGRESS);
      const parsed = json ? JSON.parse(json) : null;

      // Migrate the single-capstone shape written before there were six. A device
      // holding `{capstone: {...}}` is re-read as `{capstones: {[riteId]: {...}}}`.
      // Never dropped, never renamed — the key is append-only.
      const capstones: Record<string, FoundationsCapstoneResult> = parsed?.capstones ?? {};
      if (parsed?.capstone?.riteId && !capstones[parsed.capstone.riteId]) {
        capstones[parsed.capstone.riteId] = parsed.capstone;
      }

      return {
        cardsBanked: parsed?.cardsBanked ?? [],
        checks: parsed?.checks ?? {},
        capstones,
      };
    } catch (error) {
      console.error('Error getting foundations progress:', error);
      return { cardsBanked: [], checks: {}, capstones: {} };
    }
  }

  static async saveFoundationsProgress(progress: FoundationsProgress): Promise<void> {
    try {
      await this.setAndSync(this.KEYS.FOUNDATIONS_PROGRESS, JSON.stringify(progress));
    } catch (error) {
      console.error('Error saving foundations progress:', error);
    }
  }

  // ——— Prayer recitations (times each prayer was recited end-to-end) ———

  static async getPrayerRecitations(): Promise<Record<string, number>> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.PRAYER_RECITATIONS);
      return json ? JSON.parse(json) : {};
    } catch (error) {
      console.error('Error getting prayer recitations:', error);
      return {};
    }
  }

  static async incrementPrayerRecitation(prayerId: string): Promise<number> {
    try {
      const map = await this.getPrayerRecitations();
      map[prayerId] = (map[prayerId] ?? 0) + 1;
      await this.setAndSync(this.KEYS.PRAYER_RECITATIONS, JSON.stringify(map));
      return map[prayerId];
    } catch (error) {
      console.error('Error incrementing prayer recitation:', error);
      return 0;
    }
  }

  // ——— Journey activity / streak ———

  static async getJourneyActivity(): Promise<JourneyActivity> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.JOURNEY_ACTIVITY);
      if (json) return JSON.parse(json);
    } catch (error) {
      console.error('Error getting journey activity:', error);
    }
    return { lastActiveDate: '', streak: 0 };
  }

  static async saveJourneyActivity(activity: JourneyActivity) {
    try {
      await this.setAndSync(this.KEYS.JOURNEY_ACTIVITY, JSON.stringify(activity));
    } catch (error) {
      console.error('Error saving journey activity:', error);
    }
  }

  // ——— Notification settings ———

  static async getNotificationSettings(): Promise<NotificationSettings> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.NOTIFICATION_SETTINGS);
      if (json) return { ...DEFAULT_NOTIFICATION_SETTINGS, ...JSON.parse(json) };
    } catch (error) {
      console.error('Error getting notification settings:', error);
    }
    return { ...DEFAULT_NOTIFICATION_SETTINGS };
  }

  static async saveNotificationSettings(settings: NotificationSettings) {
    try {
      await AsyncStorage.setItem(this.KEYS.NOTIFICATION_SETTINGS, JSON.stringify(settings));
    } catch (error) {
      console.error('Error saving notification settings:', error);
    }
  }

  // ——— Prayer player script (Aa / अ), remembered across sessions ———

  static async getPrayerScript(): Promise<'roman' | 'devanagari' | null> {
    try {
      const v = await AsyncStorage.getItem(this.KEYS.PRAYER_SCRIPT);
      return v === 'roman' || v === 'devanagari' ? v : null;
    } catch {
      return null;
    }
  }

  static async setPrayerScript(script: 'roman' | 'devanagari') {
    try {
      await AsyncStorage.setItem(this.KEYS.PRAYER_SCRIPT, script);
    } catch {}
  }

  // ——— Push registration (Expo token, synced to the server) ———

  static async getPushRegistration(): Promise<PushRegistration | null> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.PUSH_REGISTRATION);
      if (json) return JSON.parse(json);
    } catch (error) {
      console.error('Error getting push registration:', error);
    }
    return null;
  }

  static async savePushRegistration(reg: PushRegistration) {
    // setAndSync → mirrored to user_data so the win-back function can read it.
    try {
      await this.setAndSync(this.KEYS.PUSH_REGISTRATION, JSON.stringify(reg));
    } catch (error) {
      console.error('Error saving push registration:', error);
    }
  }

  // ——— Device calendar sync state ———

  static async getCalendarSyncState(): Promise<CalendarSyncState> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.CALENDAR_SYNC_STATE);
      if (json) return { ...DEFAULT_CALENDAR_SYNC_STATE, ...JSON.parse(json) };
    } catch (error) {
      console.error('Error getting calendar sync state:', error);
    }
    return { ...DEFAULT_CALENDAR_SYNC_STATE };
  }

  static async saveCalendarSyncState(state: CalendarSyncState) {
    try {
      await AsyncStorage.setItem(this.KEYS.CALENDAR_SYNC_STATE, JSON.stringify(state));
    } catch (error) {
      console.error('Error saving calendar sync state:', error);
    }
  }

  // ——— Krishna chat daily quota (local-only, never synced) ———

  static async getKrishnaChatQuota(): Promise<KrishnaChatQuota | null> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.KRISHNA_CHAT_QUOTA);
      if (json) {
        const parsed = JSON.parse(json);
        if (typeof parsed?.date === 'string' && typeof parsed?.count === 'number') return parsed;
      }
    } catch (error) {
      console.error('Error getting Krishna chat quota:', error);
    }
    return null;
  }

  static async saveKrishnaChatQuota(quota: KrishnaChatQuota) {
    try {
      await AsyncStorage.setItem(this.KEYS.KRISHNA_CHAT_QUOTA, JSON.stringify(quota));
    } catch (error) {
      console.error('Error saving Krishna chat quota:', error);
    }
  }

  // Fraction 0-1 of a chapter's verses that have been read
  static async getChapterProgress(chapter: number, verseCount: number): Promise<number> {
    if (verseCount <= 0) return 0;
    const { readVerses } = await this.getVerseProgress();
    const prefix = `${chapter}.`;
    const read = readVerses.filter(k => k.startsWith(prefix)).length;
    return Math.min(1, read / verseCount);
  }

  // Fraction 0-1 of the whole Gita that has been read
  static async getTotalProgress(): Promise<number> {
    const { readVerses } = await this.getVerseProgress();
    return Math.min(1, readVerses.length / this.TOTAL_GITA_VERSES);
  }

  // Reflections
  static async saveReflection(entry: ReflectionEntry) {
    try {
      const all = await this.getAllReflections();
      const existingIndex = all.findIndex(r => r.id === entry.id);
      if (existingIndex >= 0) {
        all[existingIndex] = entry;
      } else {
        all.push(entry);
      }
      await this.setAndSync(this.KEYS.REFLECTIONS, JSON.stringify(all));
    } catch (error) {
      console.error('Error saving reflection:', error);
    }
  }

  static async getAllReflections(): Promise<ReflectionEntry[]> {
    try {
      const json = await AsyncStorage.getItem(this.KEYS.REFLECTIONS);
      return json ? JSON.parse(json) : [];
    } catch (error) {
      console.error('Error getting reflections:', error);
      return [];
    }
  }

  // Reflections for a chapter (or all chapters), newest first
  static async getReflections(chapterNumber?: number): Promise<ReflectionEntry[]> {
    const all = await this.getAllReflections();
    const filtered = chapterNumber === undefined
      ? all
      : all.filter(r => r.chapterNumber === chapterNumber);
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  // Reflections for a non-Gita content item (festival/deity/concept), newest first
  static async getReflectionsByContent(
    contentType: ReflectionContentType,
    contentId: string
  ): Promise<ReflectionEntry[]> {
    const all = await this.getAllReflections();
    return all
      .filter(r => r.contentType === contentType && r.contentId === contentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  static async deleteReflection(id: string) {
    try {
      const all = await this.getAllReflections();
      await this.setAndSync(this.KEYS.REFLECTIONS, JSON.stringify(all.filter(r => r.id !== id)));
    } catch (error) {
      console.error('Error deleting reflection:', error);
    }
  }

  // Preferences
  static async savePreferences(preferences: UserPreferences) {
    try {
      await AsyncStorage.setItem(this.KEYS.PREFERENCES, JSON.stringify(preferences));
    } catch (error) {
      console.error('Error saving preferences:', error);
    }
  }

  static async getPreferences(): Promise<UserPreferences> {
    try {
      const preferencesJson = await AsyncStorage.getItem(this.KEYS.PREFERENCES);
      if (preferencesJson) {
        return JSON.parse(preferencesJson);
      }
      
      // Default preferences
      const defaultPreferences: UserPreferences = {
        language: 'en',
        fontSize: 'medium',
        theme: 'auto',
        dailyReminderEnabled: true,
        reminderTime: '08:00',
        soundEnabled: true,
      };
      
      await this.savePreferences(defaultPreferences);
      return defaultPreferences;
    } catch (error) {
      console.error('Error getting preferences:', error);
      return {
        language: 'en',
        fontSize: 'medium',
        theme: 'auto',
        dailyReminderEnabled: true,
        reminderTime: '08:00',
        soundEnabled: true,
      };
    }
  }

  // Analytics
  static async trackAppOpen() {
    try {
      const analyticsJson = await AsyncStorage.getItem(this.KEYS.ANALYTICS);
      const analytics = analyticsJson ? JSON.parse(analyticsJson) : {
        appOpens: 0,
        lastOpened: new Date().toISOString(),
        featuresUsed: {},
      };

      analytics.appOpens += 1;
      analytics.lastOpened = new Date().toISOString();

      await AsyncStorage.setItem(this.KEYS.ANALYTICS, JSON.stringify(analytics));
    } catch (error) {
      console.error('Error tracking app open:', error);
    }
  }

  static async trackFeatureUsage(featureName: string) {
    try {
      const analyticsJson = await AsyncStorage.getItem(this.KEYS.ANALYTICS);
      const analytics = analyticsJson ? JSON.parse(analyticsJson) : {
        appOpens: 0,
        lastOpened: new Date().toISOString(),
        featuresUsed: {},
      };

      analytics.featuresUsed[featureName] = (analytics.featuresUsed[featureName] || 0) + 1;

      await AsyncStorage.setItem(this.KEYS.ANALYTICS, JSON.stringify(analytics));
    } catch (error) {
      console.error('Error tracking feature usage:', error);
    }
  }

  // Export/Import
  static async exportAllData(): Promise<AppData> {
    try {
      const [userProgress, studyNotes, reflections, preferences, analyticsJson] = await Promise.all([
        AsyncStorage.getItem(this.KEYS.USER_PROGRESS),
        AsyncStorage.getItem(this.KEYS.STUDY_NOTES),
        AsyncStorage.getItem(this.KEYS.REFLECTIONS),
        AsyncStorage.getItem(this.KEYS.PREFERENCES),
        AsyncStorage.getItem(this.KEYS.ANALYTICS),
      ]);

      return {
        userProgress: userProgress ? JSON.parse(userProgress) : null,
        studyNotes: studyNotes ? JSON.parse(studyNotes) : [],
        reflections: reflections ? JSON.parse(reflections) : [],
        preferences: preferences ? JSON.parse(preferences) : await this.getPreferences(),
        analytics: analyticsJson ? JSON.parse(analyticsJson) : {
          appOpens: 0,
          lastOpened: new Date().toISOString(),
          featuresUsed: {},
        },
      };
    } catch (error) {
      console.error('Error exporting data:', error);
      throw error;
    }
  }

  static async importAllData(data: AppData) {
    try {
      const promises = [];
      
      if (data.userProgress) {
        promises.push(this.setAndSync(this.KEYS.USER_PROGRESS, JSON.stringify(data.userProgress)));
      }
      
      if (data.studyNotes) {
        promises.push(this.setAndSync(this.KEYS.STUDY_NOTES, JSON.stringify(data.studyNotes)));
      }

      if (data.reflections) {
        promises.push(this.setAndSync(this.KEYS.REFLECTIONS, JSON.stringify(data.reflections)));
      }

      if (data.preferences) {
        promises.push(AsyncStorage.setItem(this.KEYS.PREFERENCES, JSON.stringify(data.preferences)));
      }
      
      if (data.analytics) {
        promises.push(AsyncStorage.setItem(this.KEYS.ANALYTICS, JSON.stringify(data.analytics)));
      }

      await Promise.all(promises);
    } catch (error) {
      console.error('Error importing data:', error);
      throw error;
    }
  }

  // Clear all data
  static async clearAllData() {
    try {
      await AsyncStorage.multiRemove([
        this.KEYS.USER_PROGRESS,
        this.KEYS.STUDY_NOTES,
        this.KEYS.REFLECTIONS,
        this.KEYS.VERSE_PROGRESS,
        this.KEYS.SPIRITUAL_PROFILE,
        this.KEYS.PREFERENCES,
        this.KEYS.ANALYTICS,
        this.KEYS.CURRENT_USER,
        this.KEYS.READER_POSITIONS,
        this.KEYS.CONTENT_COMPLETION,
        this.KEYS.JOURNEY_ACTIVITY,
        this.KEYS.NOTIFICATION_SETTINGS,
      ]);
    } catch (error) {
      console.error('Error clearing all data:', error);
    }
  }
}

export default LocalStorageService;