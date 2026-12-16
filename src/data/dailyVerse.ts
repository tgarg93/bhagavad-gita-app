// Verse of the day, drawn deterministically from the bundled 700 Gita verses
// (public-domain Sivananda translation). Deterministic by calendar date so the
// Home card and the morning notification agree, cycling the whole Gita ~every
// two years. Never runs dry — unlike the 5-item dailyInsights seed data.
import gitaVersesJson from './gitaVerses.json';

export interface DailyVerse {
  chapter: number;
  verse: number;
  sanskrit: string;
  transliteration: string;
  english: string;
  reference: string; // "Bhagavad Gita 2.47"
}

interface RawChapter {
  number: number;
  verses: { verse: number; sanskrit: string; transliteration?: string; english: string }[];
}

const chapters = (gitaVersesJson as { chapters: RawChapter[] }).chapters;
const TOTAL = chapters.reduce((sum, ch) => sum + ch.verses.length, 0);

const verseAt = (flatIndex: number): DailyVerse => {
  let remaining = ((flatIndex % TOTAL) + TOTAL) % TOTAL;
  for (const ch of chapters) {
    if (remaining < ch.verses.length) {
      const v = ch.verses[remaining];
      return {
        chapter: ch.number,
        verse: v.verse,
        sanskrit: v.sanskrit,
        transliteration: v.transliteration ?? '',
        english: v.english,
        reference: `Bhagavad Gita ${ch.number}.${v.verse}`,
      };
    }
    remaining -= ch.verses.length;
  }
  // Unreachable, but keeps the type honest
  const first = chapters[0].verses[0];
  return {
    chapter: 1,
    verse: first.verse,
    sanskrit: first.sanskrit,
    transliteration: first.transliteration ?? '',
    english: first.english,
    reference: `Bhagavad Gita 1.${first.verse}`,
  };
};

export function getDailyVerse(date: Date = new Date()): DailyVerse {
  const dayNumber = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  );
  return verseAt(dayNumber);
}

export function getRandomVerse(): DailyVerse {
  return verseAt(Math.floor(Math.random() * TOTAL));
}

// Sunday's verse stands alone on Home and in a notification, with no chapter
// around it — so it comes from a curated pool of the Gita's famous,
// self-contained verses, not the in-order walk (which mostly lands mid-argument:
// "Thus, wisdom more secret…" with no "thus" to follow). The full 701 stay one
// tap away in the reader. Deliberately left out: lines that only make sense on
// the battlefield ("fight thou"), and lines whose translation needs a gloss to
// avoid reading as caste doctrine (5.18's "outcaste").
const SUNDAY_VERSES: [number, number][] = [
  [2, 47], [6, 5], [2, 14], [9, 26], [2, 20], [4, 7], [2, 48], [6, 35],
  [12, 13], [2, 22], [3, 21], [6, 19], [2, 62], [2, 63], [9, 27], [4, 11],
  [2, 13], [5, 10], [6, 17], [18, 66], [2, 56], [3, 19], [10, 20], [2, 50],
  [12, 15], [2, 70], [4, 8], [6, 26], [9, 29], [2, 58], [3, 8], [16, 21],
  [2, 23], [6, 32], [13, 28], [17, 15], [2, 11], [4, 38], [6, 40], [3, 27],
  [12, 8], [2, 27], [18, 47], [4, 18], [15, 7], [5, 22], [2, 40], [18, 63],
];

const flatIndexOf = (chapter: number, verse: number): number => {
  let index = 0;
  for (const ch of chapters) {
    if (ch.number === chapter) {
      const i = ch.verses.findIndex(v => v.verse === verse);
      return i >= 0 ? index + i : -1;
    }
    index += ch.verses.length;
  }
  return -1;
};

const SUNDAY_INDICES = SUNDAY_VERSES.map(([c, v]) => flatIndexOf(c, v)).filter(i => i >= 0);

/** Sunday's verse: one curated verse per week, cycling the pool (~11 months). */
export function getSundayVerse(date: Date = new Date()): DailyVerse {
  const dayNumber = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  );
  const week = Math.floor(dayNumber / 7);
  return verseAt(SUNDAY_INDICES[week % SUNDAY_INDICES.length]);
}
