import { randomUUID } from 'node:crypto';

const MAX_NAME_LENGTH = 24;
const MAX_CANDIDATE_LENGTH = 60;

function createInitialRouletteState() {
  return {
    status: 'idle',
    round: 0,
    startedBy: null,
    startedAt: null,
    durationMs: 3600,
    seed: null,
    winnerId: null,
    winnerName: null,
  };
}

export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('ko-KR');
}

export function cleanDisplayText(value, maxLength) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, maxLength);
}

export class RoomStore {
  constructor({ now = () => new Date(), random = Math.random } = {}) {
    this.now = now;
    this.random = random;
    this.participants = new Map();
    this.connections = new Map();
    this.candidates = new Map();
    this.roulette = createInitialRouletteState();
  }

  join({ clientId, connectionId, name }) {
    const safeClientId = normalizeText(clientId) || randomUUID();
    const safeName = cleanDisplayText(name, MAX_NAME_LENGTH);

    if (!safeName) {
      return { ok: false, reason: '이름을 입력해 주세요.' };
    }

    const existing = this.participants.get(safeClientId);
    const participant = {
      clientId: safeClientId,
      connectionId,
      name: safeName,
      joinedAt: existing?.joinedAt ?? this.now().toISOString(),
      lastSeenAt: this.now().toISOString(),
    };

    this.participants.set(safeClientId, participant);
    this.connections.set(connectionId, safeClientId);
    return { ok: true, participant, state: this.snapshot() };
  }

  disconnect(connectionId) {
    const clientId = this.connections.get(connectionId);
    this.connections.delete(connectionId);
    if (!clientId) return this.snapshot();

    const stillConnected = [...this.connections.values()].includes(clientId);
    if (!stillConnected) {
      this.participants.delete(clientId);
    }

    return this.snapshot();
  }

  renameParticipant({ clientId, name }) {
    const participant = this.participants.get(clientId);
    if (!participant) {
      return { ok: false, reason: '먼저 이름을 입력하고 참여해 주세요.' };
    }

    const safeName = cleanDisplayText(name, MAX_NAME_LENGTH);
    if (!safeName) {
      return { ok: false, reason: '이름을 입력해 주세요.' };
    }

    const updated = {
      ...participant,
      name: safeName,
      lastSeenAt: this.now().toISOString(),
    };
    this.participants.set(clientId, updated);
    for (const [normalizedName, candidate] of this.candidates) {
      if (candidate.createdByClientId === clientId) {
        this.candidates.set(normalizedName, { ...candidate, createdByName: safeName });
      }
    }
    return { ok: true, participant: updated, state: this.snapshot() };
  }

  addCandidate({ clientId, name }) {
    const participant = this.participants.get(clientId);
    if (!participant) {
      return { ok: false, reason: '먼저 이름을 입력하고 참여해 주세요.' };
    }

    if (this.roulette.status === 'spinning') {
      return { ok: false, reason: '룰렛이 도는 중에는 후보를 추가할 수 없어요.' };
    }

    const displayName = cleanDisplayText(name, MAX_CANDIDATE_LENGTH);
    const normalizedName = normalizeText(displayName);

    if (!normalizedName) {
      return { ok: false, reason: '메뉴나 가게명을 입력해 주세요.' };
    }

    if (this.candidates.has(normalizedName)) {
      return { ok: false, reason: `“${displayName}”은 이미 후보에 있어요.` };
    }

    const candidate = {
      id: randomUUID(),
      name: displayName,
      normalizedName,
      createdByClientId: participant.clientId,
      createdByName: participant.name,
      createdAt: this.now().toISOString(),
    };

    this.candidates.set(normalizedName, candidate);
    this.roulette = { ...this.roulette, status: 'idle' };
    return { ok: true, candidate, state: this.snapshot() };
  }

  spin({ clientId }) {
    const participant = this.participants.get(clientId);
    if (!participant) {
      return { ok: false, reason: '먼저 이름을 입력하고 참여해 주세요.' };
    }

    const candidates = [...this.candidates.values()];
    if (candidates.length === 0) {
      return { ok: false, reason: '후보를 하나 이상 추가해 주세요.' };
    }

    if (this.roulette.status === 'spinning') {
      return { ok: false, reason: '이미 룰렛이 돌고 있어요.' };
    }

    const winnerIndex = Math.floor(this.random() * candidates.length);
    const winner = candidates[winnerIndex];
    const seed = randomUUID();
    const durationMs = 3600;

    this.roulette = {
      status: 'spinning',
      round: this.roulette.round + 1,
      startedBy: participant.name,
      startedAt: this.now().toISOString(),
      durationMs,
      seed,
      winnerId: winner.id,
      winnerName: winner.name,
    };

    return { ok: true, roulette: this.roulette, state: this.snapshot() };
  }

  completeSpin() {
    if (this.roulette.status !== 'spinning') return this.snapshot();
    this.roulette = { ...this.roulette, status: 'completed' };
    return this.snapshot();
  }

  clearAllCandidates({ clientId }) {
    const participant = this.participants.get(clientId);
    if (!participant) {
      return { ok: false, reason: '먼저 이름을 입력하고 참여해 주세요.' };
    }

    if (this.roulette.status === 'spinning') {
      return { ok: false, reason: '룰렛이 도는 중에는 후보를 초기화할 수 없어요.' };
    }

    const removedCount = this.candidates.size;
    this.candidates.clear();
    this.roulette = createInitialRouletteState();
    return { ok: true, removedCount, state: this.snapshot() };
  }

  clearMyCandidates({ clientId }) {
    const participant = this.participants.get(clientId);
    if (!participant) {
      return { ok: false, reason: '먼저 이름을 입력하고 참여해 주세요.' };
    }

    if (this.roulette.status === 'spinning') {
      return { ok: false, reason: '룰렛이 도는 중에는 후보를 초기화할 수 없어요.' };
    }

    let removedCount = 0;
    for (const [normalizedName, candidate] of this.candidates.entries()) {
      if (candidate.createdByClientId === participant.clientId) {
        this.candidates.delete(normalizedName);
        removedCount += 1;
      }
    }

    if (removedCount > 0) {
      this.roulette = createInitialRouletteState();
    }

    return { ok: true, removedCount, state: this.snapshot() };
  }

  snapshot() {
    return {
      participants: [...this.participants.values()].map(({ clientId, name, joinedAt }) => ({ clientId, name, joinedAt })),
      candidates: [...this.candidates.values()],
      roulette: this.roulette,
    };
  }
}
