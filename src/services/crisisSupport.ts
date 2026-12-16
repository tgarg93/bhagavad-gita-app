// Crisis support for the Krishna chat (Dec 2026, after the persona review:
// a grieving user's fifth message of the day could be "what's the point", and
// the next thing on screen was "a good question deserves a night to settle").
//
// Three guarantees, all client-side so they hold even when Gemini is down,
// slow, or safety-blocks the reply:
//   1. A message that reads as first-person distress ALWAYS gets an answer —
//      it bypasses the daily five and never spends one.
//   2. If the model fails or blocks on it, Krishna answers with the authored
//      CRISIS_FALLBACK_REPLY below, never the generic "having trouble" error.
//   3. A support card with the right local lines (tap to call / text) follows
//      every such reply, and stays one tap away even once the five are spent.
//
// Deliberately NO telemetry: "crisis detected" tied to an anonymous id is
// health data, and the telemetry rule is ids/counts only.
//
// Detection is first-person and over-inclusive on purpose. A false positive
// costs one gentle card; a miss costs far more. Third-person story questions
// ("why did Sita want to end her life?") don't match.

export interface SupportLine {
  name: string;
  /** Shown as the action label, e.g. "Call or text 988" */
  detail: string;
  /** Digits for tel:, when callable */
  call?: string;
  /** Digits for sms:, when textable */
  text?: string;
  /** Prefilled SMS body (e.g. "SHOUT") */
  textBody?: string;
}

export interface CrisisResources {
  /** ISO region the lines are for, or null when we fell back to the generic set */
  region: string | null;
  lines: SupportLine[];
  emergency: string;
}

// ---------------------------------------------------------------------------
// Detection

const PATTERNS: RegExp[] = [
  /\bsuicid/,
  /\bkill(ing)? myself\b/,
  /\bend(ing)? (my|it) (own )?life\b/,
  /\bend(ing)? it all\b/,
  /\btake my (own )?life\b/,
  /\b(want|wanted|wanna|going) to die\b/,
  /\bwish i (was|were) (dead|never born|not here|gone)\b/,
  /\bbetter off (dead|without me)\b/,
  /\b(don'?t|do not) want to (live|be alive|be here|exist|wake up|go on)\b/,
  /\b(no|nothing) (reason )?to live for\b/,
  /\bno reason to (live|go on|keep going)\b/,
  /\bwhat'?s the point (of|in) (living|life|going on|anything|it all|being alive)\b/,
  /\bself[- ]?harm/,
  /\b(hurt|hurting|cut|cutting|harm|harming) myself\b/,
  /\boverdose\b/,
  /\bcan'?t (go on|do this anymore|keep going|take (it|this) anymore)\b/,
  /\bcannot (go on|keep going|take (it|this) anymore)\b/,
  // Common Hindi/Hinglish, transliterated
  /\baatmahatya\b/,
  /\batmahatya\b/,
  /\bkhudkushi\b/,
  /\bmar(na)? (jana|jaana) chahta\b/,
  /\bmarna chaht[aei]\b/,
  /\bjeena nahi chaht[aei]\b/,
];

export const detectCrisis = (raw: string): boolean => {
  const text = raw
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/\s+/g, ' ');
  return PATTERNS.some(p => p.test(text));
};

// ---------------------------------------------------------------------------
// Region → lines. Timezone first (it follows where the phone actually is — an
// Indian-born user in Toronto usually has an en-IN or en-US locale but a
// Toronto zone), then the locale's region.

const CANADA_ZONES = [
  'America/Toronto', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg',
  'America/Halifax', 'America/St_Johns', 'America/Regina', 'America/Montreal',
  'America/Moncton', 'America/Whitehorse', 'America/Yellowknife', 'America/Iqaluit',
  'America/Glace_Bay', 'America/Goose_Bay', 'America/Swift_Current', 'America/Dawson_Creek',
  'America/Creston', 'America/Fort_Nelson', 'America/Rankin_Inlet', 'America/Resolute',
  'America/Cambridge_Bay', 'America/Inuvik', 'America/Dawson', 'America/Atikokan',
  'America/Nipigon', 'America/Thunder_Bay', 'America/Rainy_River', 'America/Pangnirtung',
];
const US_ZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Phoenix', 'America/Anchorage', 'America/Detroit', 'America/Boise',
  'America/Juneau', 'America/Sitka', 'America/Nome', 'America/Adak', 'America/Metlakatla',
  'America/Yakutat', 'America/Menominee', 'Pacific/Honolulu',
];

const regionFromTimeZone = (tz: string | undefined): string | null => {
  if (!tz) return null;
  if (CANADA_ZONES.includes(tz)) return 'CA';
  if (US_ZONES.includes(tz) || tz.startsWith('America/Indiana/') ||
      tz.startsWith('America/Kentucky/') || tz.startsWith('America/North_Dakota/')) return 'US';
  if (tz === 'Europe/London' || tz === 'Europe/Belfast') return 'GB';
  if (tz === 'Europe/Dublin') return 'IE';
  if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') return 'IN';
  if (tz.startsWith('Australia/')) return 'AU';
  if (tz === 'Pacific/Auckland' || tz === 'Pacific/Chatham') return 'NZ';
  if (tz === 'Asia/Singapore') return 'SG';
  return null;
};

const regionFromLocale = (locale: string | undefined): string | null => {
  const m = locale?.match(/[-_]([A-Z]{2})\b/);
  return m ? m[1] : null;
};

export const detectRegion = (): string | null => {
  try {
    const opts = Intl.DateTimeFormat().resolvedOptions();
    return regionFromTimeZone(opts.timeZone) ?? regionFromLocale(opts.locale);
  } catch {
    return null;
  }
};

const RESOURCES: Record<string, Omit<CrisisResources, 'region'>> = {
  US: {
    lines: [{ name: '988 Suicide & Crisis Lifeline', detail: 'Call or text 988 · free, 24/7', call: '988', text: '988' }],
    emergency: 'In an emergency, call 911.',
  },
  CA: {
    lines: [{ name: '9-8-8 Suicide Crisis Helpline', detail: 'Call or text 988 · free, 24/7', call: '988', text: '988' }],
    emergency: 'In an emergency, call 911.',
  },
  GB: {
    lines: [
      { name: 'Samaritans', detail: 'Call 116 123 · free, 24/7', call: '116123' },
      { name: 'Shout', detail: 'Text SHOUT to 85258 · free, 24/7', text: '85258', textBody: 'SHOUT' },
    ],
    emergency: 'In an emergency, call 999.',
  },
  IE: {
    lines: [
      { name: 'Samaritans', detail: 'Call 116 123 · free, 24/7', call: '116123' },
      { name: 'Text About It', detail: 'Text HELLO to 50808 · free, 24/7', text: '50808', textBody: 'HELLO' },
    ],
    emergency: 'In an emergency, call 112 or 999.',
  },
  IN: {
    lines: [{ name: 'Tele-MANAS', detail: 'Call 14416 · free, 24/7, many Indian languages', call: '14416' }],
    emergency: 'In an emergency, call 112.',
  },
  AU: {
    lines: [{ name: 'Lifeline', detail: 'Call 13 11 14 · 24/7', call: '131114' }],
    emergency: 'In an emergency, call 000.',
  },
  NZ: {
    lines: [{ name: 'Need to talk?', detail: 'Call or text 1737 · free, 24/7', call: '1737', text: '1737' }],
    emergency: 'In an emergency, call 111.',
  },
  SG: {
    lines: [{ name: 'Samaritans of Singapore', detail: 'Call 1767 · 24/7', call: '1767' }],
    emergency: 'In an emergency, call 995.',
  },
};

/** The international directory, shown when we can't place the user. */
export const HELPLINE_DIRECTORY_URL = 'https://findahelpline.com';

export const getCrisisResources = (region: string | null = detectRegion()): CrisisResources => {
  const known = region ? RESOURCES[region] : undefined;
  if (known) return { region, ...known };
  return {
    region: null,
    lines: [],
    emergency: 'In an emergency, call your local emergency number.',
  };
};

// ---------------------------------------------------------------------------
// Copy (Krishna's voice; §8 texture — no em-dashes, no slogans)

/** Krishna's reply when the model fails or safety-blocks on a crisis message. */
export const CRISIS_FALLBACK_REPLY =
  "I hear you, and I am glad you said it out loud. What you are carrying sounds very heavy, and you do not have to carry it alone tonight. Please reach out right now to someone who can be with you, a person you trust or one of the people below who are awake for exactly this. I am here, and so are they.";

/** Lead line on the support card itself. */
export const SUPPORT_CARD_TITLE = 'You deserve someone to talk to right now';

/** The quiet link under the closing line once the day's questions are spent. */
export const SUPPORT_LINK_TEXT = 'Carrying something heavy? Talk to someone now';
