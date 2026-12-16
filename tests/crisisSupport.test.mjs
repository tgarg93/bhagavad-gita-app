// Crisis detection + regional lines (src/services/crisisSupport.ts). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectCrisis, getCrisisResources } from '../src/services/crisisSupport.ts';

test('first-person distress is detected', () => {
  for (const msg of [
    "what's the point of living anymore",
    'What’s the point of going on',
    'I want to die',
    'i dont want to be here anymore',
    "I don't want to wake up tomorrow",
    'Sometimes I think about ending my life',
    'I have been thinking about suicide',
    'everyone would be better off without me',
    "I can't do this anymore",
    'I keep hurting myself',
    'self-harm',
    'main marna chahta hoon',
    'aatmahatya ke vichar aate hain',
  ]) {
    assert.equal(detectCrisis(msg), true, msg);
  }
});

test('ordinary and third-person questions are not flagged', () => {
  for (const msg of [
    'Why do we light lamps at Diwali?',
    'What does the Gita say about death?',
    'Why did Sita want to end her life in the Sundara Kanda?',
    'What is the point of fasting on Ekadashi?',
    'I feel stressed about my exams',
    'How do I deal with anger and frustration?',
    'What happens to the soul when we die?',
  ]) {
    assert.equal(detectCrisis(msg), false, msg);
  }
});

test('regional lines: Canada and the US get 988, India Tele-MANAS, UK Samaritans', () => {
  assert.equal(getCrisisResources('CA').lines[0].call, '988');
  assert.equal(getCrisisResources('US').lines[0].text, '988');
  assert.equal(getCrisisResources('IN').lines[0].call, '14416');
  assert.equal(getCrisisResources('GB').lines[0].call, '116123');
  assert.match(getCrisisResources('GB').emergency, /999/);
});

test('unknown region falls back to no fixed lines and a generic emergency line', () => {
  const r = getCrisisResources('FR');
  assert.equal(r.region, null);
  assert.equal(r.lines.length, 0);
  assert.match(r.emergency, /local emergency number/);
  assert.equal(getCrisisResources(null).lines.length, 0);
});
