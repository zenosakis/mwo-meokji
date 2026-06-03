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

test('renameParticipant updates the current participant name and their candidate labels', () => {
  const store = new RoomStore();
  store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '민수' });
  store.join({ clientId: 'client-b', connectionId: 'socket-2', name: '지영' });
  store.addCandidate({ clientId: 'client-a', name: '김밥' });
  store.addCandidate({ clientId: 'client-b', name: '라멘' });

  const renamed = store.renameParticipant({ clientId: 'client-a', name: '  철수  ' });

  assert.equal(renamed.ok, true);
  assert.equal(renamed.participant.name, '철수');
  assert.equal(renamed.state.participants.length, 2);
  assert.equal(renamed.state.participants.find((participant) => participant.clientId === 'client-a').name, '철수');
  assert.deepEqual(renamed.state.candidates.map((candidate) => candidate.createdByName), ['철수', '지영']);

  store.addCandidate({ clientId: 'client-a', name: '돈까스' });
  assert.deepEqual(store.snapshot().candidates.map((candidate) => candidate.createdByName), ['철수', '지영', '철수']);
});

test('renameParticipant rejects unknown participants and empty names without changing state', () => {
  const store = new RoomStore();
  store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '민수' });

  assert.equal(store.renameParticipant({ clientId: 'unknown', name: '철수' }).ok, false);
  const blank = store.renameParticipant({ clientId: 'client-a', name: '   ' });

  assert.equal(blank.ok, false);
  assert.match(blank.reason, /이름/);
  assert.equal(store.snapshot().participants[0].name, '민수');
});

test('renameParticipant allows renaming while roulette is spinning without changing roulette state', () => {
  const store = new RoomStore({ random: () => 0 });
  store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '민수' });
  store.addCandidate({ clientId: 'client-a', name: '김밥' });
  store.spin({ clientId: 'client-a' });
  const beforeRoulette = store.snapshot().roulette;

  const result = store.renameParticipant({ clientId: 'client-a', name: '철수' });

  assert.equal(result.ok, true);
  assert.equal(result.state.participants[0].name, '철수');
  assert.deepEqual(result.state.roulette, beforeRoulette);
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

test('clearAllCandidates removes every candidate while keeping participants and resetting roulette', () => {
  const store = new RoomStore({ random: () => 0.99 });
  store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '민수' });
  store.join({ clientId: 'client-b', connectionId: 'socket-2', name: '지영' });
  store.addCandidate({ clientId: 'client-a', name: '김밥' });
  store.addCandidate({ clientId: 'client-b', name: '라멘' });
  store.spin({ clientId: 'client-a' });
  store.completeSpin();

  const result = store.clearAllCandidates({ clientId: 'client-a' });

  assert.equal(result.ok, true);
  assert.equal(result.removedCount, 2);
  assert.equal(result.state.candidates.length, 0);
  assert.equal(result.state.participants.length, 2);
  assert.deepEqual(result.state.roulette, {
    status: 'idle',
    round: 0,
    startedBy: null,
    startedAt: null,
    durationMs: 3600,
    seed: null,
    winnerId: null,
    winnerName: null,
  });
});

test('clearMyCandidates removes only candidates created by the requester and resets roulette', () => {
  const store = new RoomStore({ random: () => 0 });
  store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '민수' });
  store.join({ clientId: 'client-b', connectionId: 'socket-2', name: '지영' });
  store.addCandidate({ clientId: 'client-a', name: '김밥' });
  store.addCandidate({ clientId: 'client-a', name: '돈까스' });
  store.addCandidate({ clientId: 'client-b', name: '라멘' });
  store.spin({ clientId: 'client-a' });
  store.completeSpin();

  const result = store.clearMyCandidates({ clientId: 'client-a' });

  assert.equal(result.ok, true);
  assert.equal(result.removedCount, 2);
  assert.deepEqual(result.state.candidates.map((candidate) => candidate.name), ['라멘']);
  assert.equal(result.state.roulette.status, 'idle');
  assert.equal(result.state.roulette.winnerId, null);
  assert.equal(store.addCandidate({ clientId: 'client-b', name: '김밥' }).ok, true);
});

test('candidate clearing requires a participant and is blocked while roulette is spinning', () => {
  const store = new RoomStore();
  store.join({ clientId: 'client-a', connectionId: 'socket-1', name: '민수' });
  store.addCandidate({ clientId: 'client-a', name: '김밥' });
  store.spin({ clientId: 'client-a' });

  assert.equal(store.clearAllCandidates({ clientId: 'unknown' }).ok, false);
  assert.equal(store.clearMyCandidates({ clientId: 'unknown' }).ok, false);

  const allResult = store.clearAllCandidates({ clientId: 'client-a' });
  const myResult = store.clearMyCandidates({ clientId: 'client-a' });
  assert.equal(allResult.ok, false);
  assert.match(allResult.reason, /룰렛이 도는 중/);
  assert.equal(myResult.ok, false);
  assert.match(myResult.reason, /룰렛이 도는 중/);
  assert.equal(store.snapshot().candidates.length, 1);
  assert.equal(store.snapshot().roulette.status, 'spinning');
});
