// Restore-merge rules (src/services/syncMerge.ts). Run: npm test
// Node >= 22.6 strips the TypeScript types on import.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeKey } from '../src/services/syncMerge.ts';

test('fresh install: absent local takes the server value', () => {
  const server = { 'concept:karma': '2026-08-01T00:00:00Z' };
  assert.deepEqual(mergeKey('content_completion', undefined, server), server);
});

test('no server value or device-only key leaves local alone', () => {
  assert.equal(mergeKey('content_completion', { a: '1' }, undefined), undefined);
  assert.equal(mergeKey('push_registration', undefined, { token: 'x' }), undefined);
  assert.equal(mergeKey('some_future_key', undefined, { a: 1 }), undefined);
});

test('content_completion unions and keeps the earliest completion', () => {
  const local = { a: '2026-09-01', b: '2026-09-05' };
  const server = { a: '2026-08-01', c: '2026-07-01' };
  assert.deepEqual(mergeKey('content_completion', local, server), {
    a: '2026-08-01',
    b: '2026-09-05',
    c: '2026-07-01',
  });
});

test('foundations never un-pass; attempts take the max; cards union', () => {
  const local = {
    cardsBanked: ['x', 'y'],
    checks: { q1: { correct: false, attempts: 3, firstTry: false, at: '2026-12-01' } },
    capstones: { foundations: { riteId: 'foundations', passed: false, attempts: 1, at: '2026-12-01' } },
  };
  const server = {
    cardsBanked: ['y', 'z'],
    checks: { q1: { correct: true, attempts: 1, firstTry: true, at: '2026-08-01' } },
    capstones: { foundations: { riteId: 'foundations', passed: true, attempts: 2, at: '2026-08-01', graded: 'ai' } },
  };
  const m = mergeKey('foundations_progress', local, server);
  assert.deepEqual(m.cardsBanked.sort(), ['x', 'y', 'z']);
  assert.equal(m.checks.q1.correct, true);
  assert.equal(m.checks.q1.attempts, 3);
  assert.equal(m.capstones.foundations.passed, true);
  assert.equal(m.capstones.foundations.attempts, 2);
  assert.equal(m.capstones.foundations.graded, 'ai');
});

test('foundations: legacy single-capstone server shape is migrated', () => {
  const server = { cardsBanked: [], checks: {}, capstone: { riteId: 'foundations', passed: true, attempts: 1 } };
  const m = mergeKey('foundations_progress', undefined, server);
  assert.equal(m.capstones.foundations.passed, true);
  assert.equal(m.capstone, undefined);
});

test('prayer counters take the max per prayer', () => {
  assert.deepEqual(mergeKey('prayer_recitations', { gayatri: 5, om: 1 }, { gayatri: 3, hanuman: 2 }), {
    gayatri: 5,
    om: 1,
    hanuman: 2,
  });
});

test('reflections union by id; completed / longer thread wins a conflict', () => {
  const local = [
    { id: 'refl-gita-2-0', answer: 'short', completed: false },
    { id: 'refl-gita-3-0', answer: 'local only' },
  ];
  const server = [
    { id: 'refl-gita-2-0', answer: 'finished', completed: true },
    { id: 'refl-gita-4-0', answer: 'server only' },
  ];
  const m = mergeKey('bhagavad_gita_reflections', local, server);
  const byId = Object.fromEntries(m.map(r => [r.id, r]));
  assert.equal(Object.keys(byId).length, 3);
  assert.equal(byId['refl-gita-2-0'].answer, 'finished');
});

test('profile: server wins, local photo kept, onboarded ORs, newer facts win', () => {
  const local = {
    name: 'New',
    onboarded: true,
    profilePhotoUri: 'file:///photo.jpg',
    structuredProfile: { role: { value: 'student', updatedAt: '2026-12-10' } },
  };
  const server = {
    name: 'Restored',
    onboarded: true,
    profileSummary: 'summary',
    structuredProfile: {
      role: { value: 'teacher', updatedAt: '2026-08-01' },
      city: { value: 'Pune', updatedAt: '2026-08-01' },
    },
  };
  const m = mergeKey('bhagavad_gita_spiritual_profile', local, server);
  assert.equal(m.name, 'Restored');
  assert.equal(m.profileSummary, 'summary');
  assert.equal(m.profilePhotoUri, 'file:///photo.jpg');
  assert.equal(m.structuredProfile.role.value, 'student');
  assert.equal(m.structuredProfile.city.value, 'Pune');
});

test('verse progress unions read verses; keeps local resume point if reading', () => {
  const m = mergeKey(
    'bhagavad_gita_verse_progress',
    { readVerses: ['1.1'], lastPageIndex: 4 },
    { readVerses: ['1.1', '2.47'], lastPageIndex: 90 }
  );
  assert.deepEqual(m.readVerses.sort(), ['1.1', '2.47']);
  assert.equal(m.lastPageIndex, 4);
  const fresh = mergeKey('bhagavad_gita_verse_progress', { readVerses: [], lastPageIndex: 0 }, { readVerses: ['2.47'], lastPageIndex: 90 });
  assert.equal(fresh.lastPageIndex, 90);
});

test('user progress unions chapters and keeps the local userId', () => {
  const m = mergeKey(
    'bhagavad_gita_user_progress',
    { userId: 'guest', chaptersCompleted: [1] },
    { userId: 'guest-old', chaptersCompleted: [2, 1] }
  );
  assert.equal(m.userId, 'guest');
  assert.deepEqual(m.chaptersCompleted, [1, 2]);
});

test('raw string keys: level takes the max and stays a string', () => {
  assert.equal(mergeKey('level_last_celebrated', '2', 4), '4');
  assert.equal(mergeKey('level_last_celebrated', '5', 3), '5');
  assert.equal(mergeKey('daily_chai_last_opened', '2026-12-01', '2026-12-11'), '2026-12-11');
});

test('journey activity: more recent day wins whole', () => {
  const local = { lastActiveDate: '2026-12-12', streak: 1 };
  assert.deepEqual(mergeKey('journey_activity', local, { lastActiveDate: '2026-08-01', streak: 9 }), local);
});
