// Local daily notifications — no backend. Strategy: idempotent reschedule-all
// on every app open (and after journey completions), so every notification's
// content is baked fresh and the pending count stays small (~42 « iOS's 64).
//
// "Only if the app wasn't opened today" is achieved with one-shot triggers
// scheduled for FUTURE days and cancelled/rescheduled on every open: they can
// only ever fire after a day (or more) of absence.
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Alert, Linking, Platform } from 'react-native';
import LocalStorageService, { NotificationSettings, DEFAULT_CHAI_HOUR } from './localStorageService';
import journeyService from './journeyService';
import { getProgression } from './progressionService';
import { buildDailyAtom } from '../data/dailyAtoms';
import { dailyPickService } from './dailyPickService';
import { getUpcomingFestivals, getNextOccurrence } from '../data/festivals';

const at = (date: Date, hour: number, minute = 0): Date => {
  const d = new Date(date);
  d.setHours(hour, minute, 0, 0);
  return d;
};

const daysFromNow = (days: number): Date =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000);

class NotificationService {
  private static instance: NotificationService;
  private rescheduling = false;

  static getInstance(): NotificationService {
    if (!NotificationService.instance) {
      NotificationService.instance = new NotificationService();
    }
    return NotificationService.instance;
  }

  // Call once at startup: foreground presentation + Android channel
  init() {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      Notifications.setNotificationChannelAsync('default', {
        name: 'Daily wisdom & reminders',
        importance: Notifications.AndroidImportance.DEFAULT,
      }).catch(() => {});
    }
    // If permission is already granted (returning user), (re)capture the push
    // token on cold start so a rotated token stays fresh. Self-guards + silent.
    this.registerPushTokenAsync();
  }

  // Register this device's Expo push token so the server can reach it once the
  // local one-shot window has drained — the win-back path for the fully-dormant
  // user (product-spec §4.1). iOS-only: Android remote push needs FCM, which the
  // app doesn't ship, so it no-ops there. Fail-soft — a missing token just means
  // no remote push, never a broken launch. Cheap + idempotent: skips the write
  // when the token is unchanged, so it can run on every grant / cold start.
  async registerPushTokenAsync(): Promise<void> {
    try {
      if (Platform.OS !== 'ios' || !Device.isDevice) return; // simulators have no token
      if (!(await this.hasPermission())) return;
      const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId;
      if (!projectId) return;
      const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
      if (!token) return;
      const existing = await LocalStorageService.getPushRegistration();
      if (existing?.token === token) return; // unchanged — don't churn the sync
      await LocalStorageService.savePushRegistration({
        token,
        platform: 'ios',
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.log('[notifications] push token registration failed:', error);
    }
  }

  async getSettings(): Promise<NotificationSettings> {
    return LocalStorageService.getNotificationSettings();
  }

  async updateSettings(patch: Partial<NotificationSettings>): Promise<NotificationSettings> {
    const settings = { ...(await this.getSettings()), ...patch };
    await LocalStorageService.saveNotificationSettings(settings);
    await this.rescheduleAll();
    return settings;
  }

  // 'granted' | 'askable' (iOS will still show its prompt) | 'blocked' (only
  // the system Settings app can turn them on).
  async permissionState(): Promise<'granted' | 'askable' | 'blocked'> {
    try {
      const p = await Notifications.getPermissionsAsync();
      if (p.status === 'granted') return 'granted';
      return p.canAskAgain ? 'askable' : 'blocked';
    } catch {
      return 'blocked';
    }
  }

  // The one "turn notifications on" action every surface uses: show iOS's
  // prompt if it can still appear, otherwise send them to the system Settings
  // app (the only place a past "Don't Allow" can be undone). iOS shows its
  // prompt once per install, so after a no there is no one-tap path. And
  // iOS 18 tends to land on the Settings "Apps" list rather than Dharma's
  // page, so say exactly what to tap before leaving.
  // Resolves true only when permission is granted right now.
  async turnOn(): Promise<boolean> {
    if ((await this.permissionState()) === 'blocked') {
      Alert.alert(
        'Turn on notifications',
        Platform.OS === 'ios'
          ? 'Your iPhone only asks once, so this switch lives in Settings.\n\nTap Dharma (if you see a list of apps), then Notifications, then turn on Allow Notifications.'
          : 'Notifications for Dharma are turned off in your phone\'s settings.\n\nOpen Settings, tap Notifications, then turn on Show notifications.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => { Linking.openSettings().catch(() => {}); } },
        ]
      );
      return false;
    }
    return this.ensurePermissions();
  }

  async hasPermission(): Promise<boolean> {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      return status === 'granted';
    } catch {
      return false;
    }
  }

  // Ask once, at a warm moment (onboarding finish / first celebration)
  async ensurePermissions(): Promise<boolean> {
    try {
      const settings = await this.getSettings();
      const current = await Notifications.getPermissionsAsync();
      if (current.status === 'granted') {
        if (!settings.permissionAsked) {
          await LocalStorageService.saveNotificationSettings({ ...settings, permissionAsked: true });
        }
        this.registerPushTokenAsync();
        await this.rescheduleAll();
        return true;
      }
      // Ask whenever iOS still can. Gate on iOS's own canAskAgain, not our
      // permissionAsked flag: the flag could block the prompt forever while the
      // system state was still undetermined, leaving the user with no reminders
      // and no way to opt in. iOS shows its prompt once per install, so this
      // never nags; once answered, canAskAgain is false.
      if (!current.canAskAgain) return false;
      const { status } = await Notifications.requestPermissionsAsync();
      await LocalStorageService.saveNotificationSettings({ ...settings, permissionAsked: true });
      if (status === 'granted') {
        this.registerPushTokenAsync();
        await this.rescheduleAll();
        return true;
      }
      return false;
    } catch (error) {
      console.log('[notifications] permission flow failed:', error);
      return false;
    }
  }

  async rescheduleAll(): Promise<void> {
    if (this.rescheduling) return;
    this.rescheduling = true;
    try {
      if (!(await this.hasPermission())) return;
      const settings = await this.getSettings();

      // Build the full request list FIRST, then cancel + re-add. If anything in
      // the content build throws, we return with the existing schedule intact
      // rather than having already wiped it — a mid-build failure must never
      // leave the user with zero notifications.
      const requests: Notifications.NotificationRequestInput[] = [];

      // 1) Morning Daily Chai — 28 one-shots, each with that day's atom hook,
      //    tapping deep-links straight into the content it names. Four weeks (not
      //    one) so a lapsed reader keeps hearing from the app longer — there is no
      //    server push to fall back on (product-spec §4.1 interim; push is wave 2).
      //    One snapshot is read here and shared across all 28 days so the picks
      //    are personalized yet the loop stays synchronous (buildDailyAtom is
      //    pure given a snapshot), and each day agrees with the Home card.
      if (settings.dailyWisdom) {
        const snapshot = await dailyPickService.buildSnapshot();
        const hour = settings.chaiHour ?? DEFAULT_CHAI_HOUR; // user-chosen in Settings
        for (let day = 0; day < 28; day++) {
          const fireDate = at(daysFromNow(day), hour, 0);
          if (fireDate.getTime() <= Date.now()) continue; // today's slot already past
          const atom = buildDailyAtom(fireDate, snapshot);
          requests.push({
            content: {
              title: '☕ Your chai is ready',
              body: atom.hook,
              // Deep-link into the specific content the pick names; fall back to
              // the Home tab for atoms with no reader (e.g. a Sanskrit word).
              data: atom.sourceRef
                ? { url: 'contentref', ref: atom.sourceRef }
                : { url: 'dailychai' },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: fireDate,
            },
          });
        }
      }

      // 2) Evening journey nudge — only fires after ≥1 day of absence.
      // Status, not pressure: it says where the reader is (mid-item → "pick up
      // where you left off") and who they are becoming (the next level's name),
      // never a streak count. The old 21:00 "🔥 N-day streak on the line" push
      // was cut (Dec 2026): it contradicted "status over streaks" and stacked a
      // third notification onto day 2 for a one-session user.
      if (settings.journeyNudge) {
        const next = await journeyService.getNextUnfinished();
        if (next) {
          const midItem = (await LocalStorageService.getReaderPosition(next.id)) > 0;
          let toward = '';
          try {
            const { nextLevel } = await getProgression();
            if (nextLevel) toward = ` Every step brings you closer to ${nextLevel.sanskrit}, ${nextLevel.english}.`;
          } catch {
            // progression unavailable — the nudge still stands on its own
          }
          const body = midItem
            ? `Pick up where you left off in ${next.title}.${toward}`
            : `Next step: ${next.title}. A few quiet minutes is all it takes.${toward}`;
          for (const day of [1, 3, 7, 14, 21, 28]) {
            requests.push({
              content: {
                title: 'Your path awaits 🛕',
                body,
                data: { url: 'journey' },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: at(daysFromNow(day), 19, 0),
              },
            });
          }
        }
      }

      // 3) Festival reminders — next four festivals, 3 days before + morning-of
      if (settings.festivals) {
        for (const festival of getUpcomingFestivals(4)) {
          const start = getNextOccurrence(festival)?.start;
          if (!start) continue;
          const threeBefore = at(new Date(start.getTime() - 3 * 24 * 60 * 60 * 1000), 9, 0);
          if (threeBefore.getTime() > Date.now()) {
            requests.push({
              content: {
                title: `${festival.emoji} ${festival.name} is in 3 days`,
                body: 'Read the story and get ready to celebrate.',
                data: { url: 'festival', festivalId: festival.id },
              },
              trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: threeBefore },
            });
          }
          const morningOf = at(start, 8, 30);
          if (morningOf.getTime() > Date.now()) {
            requests.push({
              content: {
                title: `${festival.emoji} Today is ${festival.name}!`,
                body: festival.significance,
                data: { url: 'festival', festivalId: festival.id },
              },
              trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: morningOf },
            });
          }
        }
      }

      // Requests built without throwing — now it's safe to swap the schedule.
      await Notifications.cancelAllScheduledNotificationsAsync();
      for (const request of requests) {
        await Notifications.scheduleNotificationAsync(request);
      }

      console.log('[notifications] scheduled', requests.length, 'local notifications');
    } catch (error) {
      console.log('[notifications] reschedule failed:', error);
    } finally {
      this.rescheduling = false;
    }
  }
}

export const notificationService = NotificationService.getInstance();
export default notificationService;
