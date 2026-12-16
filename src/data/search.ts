// Learn-tab search (Dec 2026, after the persona review). The old search matched
// the WHOLE query as one substring against title/description/tags, so the
// questions people actually type ("why does ganesha have an elephant head",
// "kite", "Uttarayan", "Tuesday") found nothing — and the app's 129 authored
// Daily Chai answers, its best answers to exactly those questions, weren't
// searchable at all.
//
// Now: the query is split into meaningful words (question words and other
// stopwords dropped, naive plural folding), and an item matches when EVERY
// word appears somewhere in its full text — the whole underlying content
// object (sections, stories, regional names, rituals), not just its card.
// Ranking: title hits first, then how many words hit the title/description.
// Pure functions over static data; the index is built once, lazily.
import { ContentCard } from '../types/contentTypes';
import { getAllFestivals } from './festivals';
import { getAllDeities } from './godsAndDeities';
import { getCoreConceptsData, getEthicalValuesData, getSpiritualPathsData } from './philosophyAndTeachings';
import { getYogaPathsData, getBeginnerPractices } from './yogaAndPractices';
import { PRAYERS } from './prayers';
import { ALL_STORIES } from './stories';
import { expandedScripturesData } from './expandedScriptures';
import { ALL_AUTHORED_ATOMS, DailyAtom } from './dailyAtoms';

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'for', 'from', 'by', 'with',
  'about', 'into', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am',
  'do', 'does', 'did', 'done', 'doing', 'have', 'has', 'had',
  'why', 'what', 'whats', 'when', 'where', 'who', 'whom', 'which', 'how',
  'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'he', 'she', 'it', 'its', 'they', 'them', 'their',
  'this', 'that', 'these', 'those', 'there', 'here',
  'can', 'could', 'should', 'would', 'will', 'shall', 'may', 'might', 'must',
  'not', 'no', 'dont', 'doesnt', 'so', 'if', 'than', 'then', 'too', 'very', 'just',
  'hindu', 'hindus', 'hinduism', // every item is about these — they only ever narrow to nothing
  'tell', 'explain', 'mean', 'meaning', 'means',
]);

// Fold "-s"/"-es" plurals so "idols"/"idol", "kites"/"kite" meet; leave short
// words and "-ss" alone ("puja", "dharma", "moss").
const fold = (w: string): string => {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
};

const normalize = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // ā → a, ṛ → r: "Maya" finds "Māyā"
    .replace(/[‘’']/g, '')
    .replace(/[^a-z0-9ऀ-ॿ]+/g, ' ');

export const queryTerms = (query: string): string[] => {
  const words = normalize(query).split(' ').filter(Boolean);
  const meaningful = words.filter(w => !STOPWORDS.has(w));
  // A query made only of stopwords ("what is it") still searches something
  return (meaningful.length ? meaningful : words).map(fold);
};

// Every string reachable in an object, skipping ids, image/audio paths and
// urls — that's the item's full readable text.
const SKIP_KEYS = new Set(['id', 'heroImage', 'iconImage', 'coverImage', 'images', 'audioUrl', 'imageUrl', 'heroImageUrl', 'occurrences', 'date']);
const deepText = (value: unknown, out: string[] = [], depth = 0): string[] => {
  if (depth > 8 || value == null) return out;
  if (typeof value === 'string') {
    if (!/^(https?:|\/|\.\/)/.test(value)) out.push(value);
  } else if (Array.isArray(value)) {
    for (const v of value) deepText(v, out, depth + 1);
  } else if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!SKIP_KEYS.has(k)) deepText(v, out, depth + 1);
    }
  }
  return out;
};

const blob = (value: unknown): string => ` ${deepText(value).map(normalize).join(' ')} `;

// card.category + card.id → the full text of the underlying object
let contentIndex: Map<string, string> | null = null;
const buildContentIndex = (): Map<string, string> => {
  const index = new Map<string, string>();
  const add = (category: string, items: { id: string }[]) => {
    for (const item of items) index.set(`${category}:${item.id}`, blob(item));
  };
  try {
    add('festivals', getAllFestivals());
    add('deities', getAllDeities());
    add('philosophy', [...getCoreConceptsData(), ...getEthicalValuesData(), ...getSpiritualPathsData()]);
    add('practices', [...getYogaPathsData(), ...getBeginnerPractices()]);
    add('mantras', PRAYERS);
    add('stories', ALL_STORIES);
    add('scriptures', expandedScripturesData);
  } catch (error) {
    console.log('[search] index build failed:', error);
  }
  return index;
};

// Whole-word-prefix match: "kite" hits "kites"/"kite-flying" but "art" does
// not hit "heart". The haystack is space-padded normalized text.
const hits = (haystack: string, term: string): boolean => haystack.includes(` ${term}`);

const cardText = (card: ContentCard): string =>
  ` ${normalize([card.title, card.sanskritName ?? '', card.description, ...card.tags].join(' '))} `;

// Every term must hit; if nothing does and the query has 3+ words, accept
// items missing one ("why don't we eat meat on tuesdays" still lands).
const minHits = (terms: string[], anyFull: (need: number) => boolean): number =>
  anyFull(terms.length) || terms.length < 3 ? terms.length : terms.length - 1;

export const searchCards = (query: string, cards: ContentCard[]): ContentCard[] => {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  if (!contentIndex) contentIndex = buildContentIndex();
  const q = normalize(query).trim();
  const rows = cards.map(card => {
    const head = cardText(card);
    const full = `${head}${contentIndex!.get(`${card.category}:${card.id}`) ?? ''}`;
    return { card, head, matched: terms.filter(t => hits(full, t)).length };
  });
  const need = minHits(terms, n => rows.some(r => r.matched >= n));
  return rows
    .filter(r => r.matched >= need)
    .map(r => {
      const title = normalize(r.card.title).trim();
      const padded = ` ${title} `;
      const score =
        r.matched * 100 +
        (title === q ? 50 : 0) + // "Ganesha" before "Ganesha and the Moon's Laughter"
        terms.filter(t => hits(padded, t)).length * 10 +
        terms.filter(t => hits(r.head, t)).length;
      return { card: r.card, score, len: title.length };
    })
    .sort((a, b) => b.score - a.score || a.len - b.len)
    .map(s => s.card);
};

// ---------------------------------------------------------------------------
// Daily Chai answers

let atomIndex: { atom: DailyAtom; hook: string; full: string }[] | null = null;
const getAtomIndex = () => {
  if (!atomIndex) {
    atomIndex = ALL_AUTHORED_ATOMS.map(atom => ({
      atom,
      hook: ` ${normalize(atom.hook)} `,
      full: ` ${normalize([atom.hook, atom.body, atom.citation, atom.sanskrit?.transliteration ?? '', atom.sanskrit?.meaning ?? ''].join(' '))} `,
    }));
  }
  return atomIndex;
};

export const searchAtoms = (query: string): DailyAtom[] => {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const rows = getAtomIndex().map(e => ({ e, matched: terms.filter(t => hits(e.full, t)).length }));
  const need = minHits(terms, n => rows.some(r => r.matched >= n));
  return rows
    .filter(r => r.matched >= need)
    .map(r => ({ atom: r.e.atom, score: r.matched * 10 + terms.filter(t => hits(r.e.hook, t)).length }))
    .sort((a, b) => b.score - a.score)
    .map(r => r.atom);
};

/**
 * Authored answers that mention a subject (festival pages). `primary` names
 * (the festival itself) outrank `secondary` ones (its central figure), and a
 * mention in the hook outranks one in the body.
 */
export const atomsMentioning = (primary: string[], limit = 6, secondary: string[] = []): DailyAtom[] => {
  // Whole words only: " holi " must not match "holiness"/"holiday"
  const prep = (ns: string[]) => ns.map(n => normalize(n).trim()).filter(n => n.length > 2);
  const p = prep(primary);
  const q = prep(secondary);
  const has = (text: string, ns: string[]) => ns.some(n => text.includes(` ${n} `) || text.includes(` ${n}s `));
  return getAtomIndex()
    .map(e => ({
      atom: e.atom,
      score:
        (has(e.hook, p) ? 8 : 0) + (has(e.full, p) ? 4 : 0) + (has(e.hook, q) ? 2 : 0) + (has(e.full, q) ? 1 : 0),
    }))
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(r => r.atom);
};

// The names a festival goes by — plus its central figure, because the answers
// usually name the god rather than the day ("why immerse the murti?" never
// says Ganesh Chaturthi). Hook mentions rank first.
// Keyed by the festival id without its vestigial "-2025".
const FESTIVAL_ALIASES: Record<string, string[]> = {
  'makar-sankranti': ['Makar Sankranti', 'Sankranti', 'Uttarayan', 'Uttarayana', 'Pongal', 'Lohri', 'Bihu', 'Surya'],
  'basant-panchami': ['Basant Panchami', 'Vasant Panchami', 'Saraswati'],
  'maha-shivratri': ['Shivratri', 'Maha Shivratri', 'Mahashivratri', 'Shiva'],
  holi: ['Holi', 'Holika', 'Prahlada'],
  'ugadi-gudi-padwa': ['Ugadi', 'Gudi Padwa'],
  'ram-navami': ['Ram Navami', 'Rama Navami', 'Rama'],
  'hanuman-jayanti': ['Hanuman Jayanti', 'Hanuman'],
  'ratha-yatra': ['Ratha Yatra', 'Rath Yatra', 'Jagannath'],
  'guru-purnima': ['Guru Purnima', 'Vyasa', 'guru'],
  'raksha-bandhan': ['Raksha Bandhan', 'Rakhi', 'raksha'],
  janmashtami: ['Janmashtami', 'Krishna'],
  'ganesh-chaturthi': ['Ganesh Chaturthi', 'Ganeshotsav', 'Ganesha'],
  onam: ['Onam', 'Vamana', 'Mahabali'],
  navratri: ['Navratri', 'Navaratri', 'Durga'],
  dussehra: ['Dussehra', 'Dasara', 'Vijayadashami', 'Ravana'],
  'karva-chauth': ['Karva Chauth', 'Karwa Chauth'],
  diwali: ['Diwali', 'Deepavali', 'Lakshmi'],
  'chhath-puja': ['Chhath', 'Surya'],
};

// The last alias of each entry above is the festival's central figure (a god,
// or Surya/Prahlada/Ravana…) where one was added; those rank below the
// festival's own names.
const FIGURES = new Set(['Surya', 'Saraswati', 'Shiva', 'Prahlada', 'Rama', 'Hanuman', 'Jagannath', 'guru', 'raksha', 'Krishna', 'Ganesha', 'Mahabali', 'Durga', 'Ravana', 'Lakshmi']);

export const atomsForFestival = (festivalId: string, festivalName: string, limit = 6): DailyAtom[] => {
  const names = FESTIVAL_ALIASES[festivalId.replace(/-\d{4}$/, '')] ?? [festivalName];
  return atomsMentioning(names.filter(n => !FIGURES.has(n)), limit, names.filter(n => FIGURES.has(n)));
};
