// Restore merge (C4): combine a server backup with what's on this device.
//
// Pure functions, no I/O — unit-tested in tests/syncMerge.test.mjs (`npm test`).
//
// The rule for every key: progress never goes backwards. Sets union, counters
// take the max, "passed"/"correct" flags OR, completion keeps the earliest
// timestamp. Where a value is genuinely mutable (profile, reflections) the
// richer/server copy wins, but device-only fields stay local.
//
// Returns `undefined` to mean "leave the local value alone".

type Json = any; // stored shapes are documented per key below

const uniq = <T>(...lists: (T[] | undefined)[]): T[] =>
  Array.from(new Set(lists.flatMap(l => (Array.isArray(l) ? l : []))));

const isObj = (v: unknown): v is Record<string, Json> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const maxStr = (a?: string, b?: string): string | undefined =>
  a === undefined ? b : b === undefined ? a : a > b ? a : b;
const minStr = (a?: string, b?: string): string | undefined =>
  a === undefined ? b : b === undefined ? a : a < b ? a : b;

// ---- per-key merges -------------------------------------------------------

// UserProgress: only chaptersCompleted is live; the other arrays are legacy.
// Local userId/username/email are kept (getUserProgress matches on userId).
function mergeUserProgress(local: Json, server: Json): Json {
  if (!isObj(server)) return undefined;
  if (!isObj(local)) return server;
  return {
    ...local,
    chaptersCompleted: uniq<number>(local.chaptersCompleted, server.chaptersCompleted).sort(
      (a, b) => a - b
    ),
    versesRead: uniq(local.versesRead, server.versesRead),
    bookmarkedVerses: uniq(local.bookmarkedVerses, server.bookmarkedVerses),
    favoriteVerses: uniq(local.favoriteVerses, server.favoriteVerses),
    totalReadingTime: Math.max(local.totalReadingTime ?? 0, server.totalReadingTime ?? 0),
    createdAt: minStr(local.createdAt, server.createdAt),
    lastUpdated: maxStr(local.lastUpdated, server.lastUpdated),
  };
}

// Arrays of {id, ...}: union by id; `pick` decides a conflict.
function unionById(local: Json, server: Json, pick: (l: Json, s: Json) => Json): Json {
  if (!Array.isArray(server)) return undefined;
  if (!Array.isArray(local)) return server;
  const byId = new Map<string, Json>();
  for (const item of local) if (item?.id) byId.set(item.id, item);
  const extras = local.filter((i: Json) => !i?.id);
  for (const item of server) {
    if (!item?.id) continue;
    const mine = byId.get(item.id);
    byId.set(item.id, mine ? pick(mine, item) : item);
  }
  return [...byId.values(), ...extras];
}

// StudyNote[]: newer updatedAt wins.
const mergeStudyNotes = (local: Json, server: Json) =>
  unionById(local, server, (l, s) => ((s.updatedAt ?? '') > (l.updatedAt ?? '') ? s : l));

// ReflectionEntry[]: no updatedAt, so prefer the further-along copy:
// completed beats not, then the longer Krishna thread, then the server copy.
const mergeReflections = (local: Json, server: Json) =>
  unionById(local, server, (l, s) => {
    if (!!l.completed !== !!s.completed) return l.completed ? l : s;
    const lt = Array.isArray(l.thread) ? l.thread.length : 0;
    const st = Array.isArray(s.thread) ? s.thread.length : 0;
    if (lt !== st) return lt > st ? l : s;
    return s;
  });

// SpiritualProfile: restoring an account means "bring my profile back", so the
// server copy wins top-level — except the device-only photo, and per-entry
// structuredProfile facts, where the newer updatedAt wins. A local profile that
// hasn't finished onboarding never beats a server one that has.
function mergeProfile(local: Json, server: Json): Json {
  if (!isObj(server)) return undefined;
  if (!isObj(local)) return server;
  const structured: Record<string, Json> = { ...(local.structuredProfile ?? {}) };
  for (const [k, v] of Object.entries<Json>(server.structuredProfile ?? {})) {
    const mine = structured[k];
    if (!mine || (v?.updatedAt ?? '') >= (mine?.updatedAt ?? '')) structured[k] = v;
  }
  const merged: Json = { ...local, ...server, structuredProfile: structured };
  merged.onboarded = !!(local.onboarded || server.onboarded);
  if (local.profilePhotoUri) merged.profilePhotoUri = local.profilePhotoUri;
  else delete merged.profilePhotoUri;
  return merged;
}

// Verse progress: readVerses unions; the resume position is device-ish — keep
// local unless this device hasn't read anything yet.
function mergeVerseProgress(local: Json, server: Json): Json {
  if (!isObj(server)) return undefined;
  if (!isObj(local)) return server;
  const localRead: string[] = Array.isArray(local.readVerses) ? local.readVerses : [];
  return {
    ...local,
    readVerses: uniq(localRead, server.readVerses),
    lastPageIndex: localRead.length > 0 ? local.lastPageIndex : server.lastPageIndex ?? 0,
    pageLayoutVersion:
      localRead.length > 0 ? local.pageLayoutVersion : server.pageLayoutVersion ?? local.pageLayoutVersion,
  };
}

// content_completion: {itemId: ISO}. Append-only; earliest completion wins.
function mergeCompletion(local: Json, server: Json): Json {
  if (!isObj(server)) return undefined;
  if (!isObj(local)) return server;
  const out: Record<string, string> = { ...local };
  for (const [id, at] of Object.entries<string>(server)) out[id] = minStr(out[id], at)!;
  return out;
}

// Foundations: banked cards union; checks/capstones never un-pass, attempts max.
function normalizeFoundations(p: Json) {
  const capstones: Record<string, Json> = { ...(isObj(p?.capstones) ? p.capstones : {}) };
  if (p?.capstone?.riteId && !capstones[p.capstone.riteId]) capstones[p.capstone.riteId] = p.capstone;
  return {
    cardsBanked: Array.isArray(p?.cardsBanked) ? p.cardsBanked : [],
    checks: isObj(p?.checks) ? p.checks : {},
    capstones,
  };
}
function mergeFoundations(localRaw: Json, serverRaw: Json): Json {
  if (!isObj(serverRaw)) return undefined;
  const local = normalizeFoundations(localRaw);
  const server = normalizeFoundations(serverRaw);
  const checks: Record<string, Json> = { ...local.checks };
  for (const [id, s] of Object.entries<Json>(server.checks)) {
    const l = checks[id];
    checks[id] = !l
      ? s
      : {
          correct: !!(l.correct || s.correct),
          attempts: Math.max(l.attempts ?? 0, s.attempts ?? 0),
          firstTry: !!(l.firstTry || s.firstTry),
          at: maxStr(l.at, s.at),
        };
  }
  const capstones: Record<string, Json> = { ...local.capstones };
  for (const [id, s] of Object.entries<Json>(server.capstones)) {
    const l = capstones[id];
    if (!l) capstones[id] = s;
    else {
      const winner = l.passed && !s.passed ? l : s.passed && !l.passed ? s : (s.at ?? '') > (l.at ?? '') ? s : l;
      capstones[id] = {
        ...winner,
        passed: !!(l.passed || s.passed),
        attempts: Math.max(l.attempts ?? 0, s.attempts ?? 0),
      };
    }
  }
  return { cardsBanked: uniq(local.cardsBanked, server.cardsBanked), checks, capstones };
}

// prayer_recitations: {prayerId: count}. Max per prayer.
function mergeCounters(local: Json, server: Json): Json {
  if (!isObj(server)) return undefined;
  if (!isObj(local)) return server;
  const out: Record<string, number> = { ...local };
  for (const [id, n] of Object.entries<number>(server)) out[id] = Math.max(out[id] ?? 0, n ?? 0);
  return out;
}

// journey_activity: {lastActiveDate, streak}. The more recent day wins whole.
function mergeActivity(local: Json, server: Json): Json {
  if (!isObj(server)) return undefined;
  if (!isObj(local)) return server;
  return (server.lastActiveDate ?? '') > (local.lastActiveDate ?? '') ? server : local;
}

// ---- dispatch ---------------------------------------------------------------

// Keys whose stored form is a raw string, not JSON. Returned values for these
// are strings; everything else is a JSON-serialisable value.
export const RAW_STRING_KEYS = new Set(['daily_chai_last_opened', 'level_last_celebrated']);

// Never restored onto another device.
export const DEVICE_ONLY_KEYS = new Set(['push_registration']);

export function mergeKey(key: string, local: Json, server: Json): Json {
  if (server === undefined || server === null || DEVICE_ONLY_KEYS.has(key)) return undefined;
  switch (key) {
    case 'bhagavad_gita_user_progress':
      return mergeUserProgress(local, server);
    case 'bhagavad_gita_study_notes':
      return mergeStudyNotes(local, server);
    case 'bhagavad_gita_spiritual_profile':
      return mergeProfile(local, server);
    case 'bhagavad_gita_verse_progress':
      return mergeVerseProgress(local, server);
    case 'bhagavad_gita_reflections':
      return mergeReflections(local, server);
    case 'content_completion':
      return mergeCompletion(local, server);
    case 'foundations_progress':
      return mergeFoundations(local, server);
    case 'prayer_recitations':
      return mergeCounters(local, server);
    case 'journey_activity':
      return mergeActivity(local, server);
    case 'daily_chai_last_opened':
      return maxStr(local ?? undefined, String(server));
    case 'level_last_celebrated': {
      // Synced as JSON, so the server holds the number 3, not "3".
      const n = Math.max(parseInt(String(local ?? '1'), 10) || 1, parseInt(String(server), 10) || 1);
      return String(n);
    }
    default:
      return undefined; // unknown key: never guess
  }
}
