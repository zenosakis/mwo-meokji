import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeText, RoomStore } from '../src/roomStore.js';

test('normalizeText trims, compacts whitespace, normalizes unicode, and lowercases', () => {
  assert.equal(normalizeText('  김밥천국\n  '), '김밥천국');
  assert.equal(normalizeText('KIMBAP   HOUSE'), 'kimbap house');
  assert.equal(normalizeText('ＡＢＣ'), 'abc');
});

test('join requires a non-empty name and preserves client identity', () => {
  const store = new RoomStore();
  assert.equal(store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '   ' }).ok, false);

  const joined = store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '민수' });
  assert.equal(joined.ok, true);
  assert.equal(store.snapshot().participants.length, 1);

  store.join({ clientId: 'client-a', connectionId: 'socket-2', name: '민수2' });
  assert.equal(store.snapshot().participants.length, 1);
  assert.equal(store.snapshot().participants[0].name, '민수2');
});

test('addCandidate stores unique normalized candidate names only', () => {
  const store = new RoomStore();
  store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '민수' });

  assert.equal(store.addCandidate({ clientId: 'client-a', name: ' 김밥천국 ' }).ok, true);
  const duplicated = store.addCandidate({ clientId: 'client-a', name: '김밥천국' });

  assert.equal(duplicated.ok, false);
  assert.match(duplicated.reason, /이미 후보/);
  assert.equal(store.snapshot().candidates.length, 1);
});

test('spin selects a server-side winner and blocks concurrent spin', () => {
  const store = new RoomStore({ random: () => 0.99 });
  store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '민수' });
  store.addCandidate({ clientId: 'client-a', name: '김밥' });
  store.addCandidate({ clientId: 'client-a', name: '라멘' });

  const result = store.spin({ clientId: 'client-a' });
  assert.equal(result.ok, true);
  assert.equal(result.roulette.status, 'spinning');
  assert.equal(result.roulette.winnerName, '라멘');
  assert.equal(store.spin({ clientId: 'client-a' }).ok, false);

  const completed = store.completeSpin();
  assert.equal(completed.roulette.status, 'completed');
});
