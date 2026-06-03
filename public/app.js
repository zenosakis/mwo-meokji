import {
  calculateWinnerRotation,
  getWheelLabelFontSize,
  isWinnerVisible,
  shouldDelayCompletedReveal,
} from './rouletteMath.js';

const socket = io();
const palette = ['#FFB199', '#FFD166', '#A8DADC', '#CDB4DB', '#B7E4C7', '#FFC8DD', '#6BA4FF', '#FFE1D2'];

const els = {
  joinView: document.querySelector('#joinView'),
  mainView: document.querySelector('#mainView'),
  joinForm: document.querySelector('#joinForm'),
  nameInput: document.querySelector('#nameInput'),
  participantCount: document.querySelector('#participantCount'),
  avatars: document.querySelector('#avatars'),
  myNameText: document.querySelector('#myNameText'),
  editNameButton: document.querySelector('#editNameButton'),
  nameEditForm: document.querySelector('#nameEditForm'),
  editNameInput: document.querySelector('#editNameInput'),
  cancelNameButton: document.querySelector('#cancelNameButton'),
  statusText: document.querySelector('#statusText'),
  wheel: document.querySelector('#wheel'),
  wheelCenter: document.querySelector('#wheelCenter'),
  resultCard: document.querySelector('#resultCard'),
  spinButton: document.querySelector('#spinButton'),
  candidateForm: document.querySelector('#candidateForm'),
  candidateInput: document.querySelector('#candidateInput'),
  candidateCount: document.querySelector('#candidateCount'),
  candidateList: document.querySelector('#candidateList'),
  clearMyButton: document.querySelector('#clearMyButton'),
  clearAllButton: document.querySelector('#clearAllButton'),
  resetHint: document.querySelector('#resetHint'),
  toast: document.querySelector('#toast'),
};

let state = { participants: [], candidates: [], roulette: { status: 'idle' } };
let clientId = localStorage.getItem('mwo-meokji.clientId') || createClientId();
let joined = Boolean(localStorage.getItem('mwo-meokji.name'));
let lastRotation = 0;
let completedRevealTimer = null;
let pendingCompletedState = null;

const COMPLETED_REVEAL_DELAY_MS = 120;

localStorage.setItem('mwo-meokji.clientId', clientId);

function createClientId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  if (globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => els.toast.classList.add('hidden'), 2400);
}

function emitWithAck(eventName, payload) {
  return new Promise((resolve) => socket.emit(eventName, payload, resolve));
}

function setJoined(name) {
  localStorage.setItem('mwo-meokji.name', name);
  joined = true;
  els.joinView.classList.add('hidden');
  els.mainView.classList.remove('hidden');
}

function currentParticipant() {
  return state.participants.find((participant) => participant.clientId === clientId) || null;
}

function closeNameEditor() {
  els.nameEditForm.classList.add('hidden');
}

function openNameEditor() {
  const currentName = currentParticipant()?.name || localStorage.getItem('mwo-meokji.name') || '';
  els.editNameInput.value = currentName;
  els.nameEditForm.classList.remove('hidden');
  els.editNameInput.focus();
  els.editNameInput.select();
}

function renderMyProfile() {
  const participant = currentParticipant();
  const name = participant?.name || localStorage.getItem('mwo-meokji.name') || '-';
  els.myNameText.textContent = name;
  els.editNameButton.disabled = !joined || !participant;

  if (participant) {
    localStorage.setItem('mwo-meokji.name', participant.name);
    els.nameInput.value = participant.name;
  }
}

function renderParticipants() {
  const count = state.participants.length;
  els.participantCount.textContent = `${count}명 접속 중`;
  els.avatars.innerHTML = '';
  const visible = state.participants.slice(0, 5);
  for (const participant of visible) {
    const avatar = document.createElement('span');
    avatar.className = 'avatar';
    avatar.title = participant.name;
    avatar.textContent = participant.name.slice(0, 1).toUpperCase();
    els.avatars.append(avatar);
  }
  if (state.participants.length > visible.length) {
    const avatar = document.createElement('span');
    avatar.className = 'avatar';
    avatar.textContent = `+${state.participants.length - visible.length}`;
    els.avatars.append(avatar);
  }
}

function renderWheel() {
  const candidates = state.candidates;
  els.wheel.querySelectorAll('.wheel-label').forEach((label) => label.remove());

  if (!candidates.length) {
    els.wheel.classList.add('empty');
    els.wheel.style.background = '';
    els.wheel.style.transform = '';
    lastRotation = 0;
    els.wheelCenter.textContent = '후보를 추가해요';
    return;
  }

  els.wheel.classList.remove('empty');
  const step = 360 / candidates.length;
  const gradient = candidates.map((candidate, index) => {
    const color = palette[index % palette.length];
    return `${color} ${index * step}deg ${(index + 1) * step}deg`;
  }).join(', ');
  els.wheel.style.background = `conic-gradient(${gradient})`;

  candidates.forEach((candidate, index) => {
    const angle = index * step + step / 2;
    const label = document.createElement('span');
    label.className = 'wheel-label';
    label.textContent = candidate.name;
    label.style.setProperty('--label-angle', `${angle}deg`);
    label.style.setProperty('--label-upright-angle', `${-angle}deg`);
    label.style.setProperty('--label-font-size', getWheelLabelFontSize(candidates.length));
    label.title = candidate.name;
    els.wheel.append(label);
  });

  if (state.roulette?.status === 'completed' && state.roulette.winnerId && lastRotation === 0) {
    const winnerIndex = candidates.findIndex((candidate) => candidate.id === state.roulette.winnerId);
    const winnerAngle = winnerIndex >= 0 ? winnerIndex * step + step / 2 : 0;
    lastRotation = calculateWinnerRotation({ currentRotation: 0, targetDeg: winnerAngle, extraTurns: 0 });
    els.wheel.style.transitionDuration = '0ms';
    els.wheel.style.transform = `rotate(${lastRotation}deg)`;
  }
}

function renderCandidates() {
  els.candidateCount.textContent = `${state.candidates.length}개`;
  els.candidateList.innerHTML = '';

  if (!state.candidates.length) {
    const empty = document.createElement('li');
    empty.className = 'candidate-item';
    empty.innerHTML = '<span class="candidate-name">아직 후보가 없어요</span><span class="candidate-meta">먹고 싶은 메뉴나 가게를 추가해 주세요</span>';
    els.candidateList.append(empty);
    return;
  }

  for (const candidate of state.candidates) {
    const item = document.createElement('li');
    item.className = `candidate-item ${isWinnerVisible(state.roulette, candidate.id) ? 'winner' : ''}`;

    const name = document.createElement('span');
    name.className = 'candidate-name';
    name.textContent = candidate.name;

    const meta = document.createElement('span');
    meta.className = 'candidate-meta';
    meta.textContent = `${candidate.createdByName}님이 추가`;

    item.append(name, meta);
    els.candidateList.append(item);
  }
}

function renderResetControls() {
  const myCandidateCount = state.candidates.filter((candidate) => candidate.createdByClientId === clientId).length;
  const isSpinning = state.roulette?.status === 'spinning';
  const hasCandidates = state.candidates.length > 0;

  els.clearMyButton.disabled = !joined || isSpinning || myCandidateCount === 0;
  els.clearMyButton.textContent = myCandidateCount > 0 ? `내 후보 ${myCandidateCount}개 지우기` : '내 후보 없음';
  els.clearAllButton.disabled = !joined || isSpinning || !hasCandidates;

  if (isSpinning) {
    els.resetHint.textContent = '룰렛이 도는 중에는 후보를 초기화할 수 없어요.';
  } else if (!hasCandidates) {
    els.resetHint.textContent = '초기화할 후보가 없어요.';
  } else {
    els.resetHint.textContent = '내 후보만 지우거나, 모두의 후보를 전체 초기화할 수 있어요.';
  }
}

function renderRouletteStatus() {
  const { candidates, roulette } = state;
  els.spinButton.disabled = !joined || !candidates.length || roulette.status === 'spinning';

  if (!candidates.length) {
    els.statusText.textContent = '아직 후보가 없어요';
    els.wheelCenter.textContent = '추가해 주세요';
    els.resultCard.classList.add('hidden');
    return;
  }

  if (roulette.status === 'spinning') {
    els.statusText.textContent = `${roulette.startedBy}님이 룰렛을 돌렸어요`;
    els.wheelCenter.textContent = '고르는 중...';
    els.resultCard.classList.add('hidden');
    els.spinButton.textContent = '고르는 중...';
    return;
  }

  if (roulette.status === 'completed' && roulette.winnerName) {
    els.statusText.textContent = '결과가 나왔어요';
    els.wheelCenter.textContent = roulette.winnerName;
    els.resultCard.textContent = `오늘은 “${roulette.winnerName}”!`;
    els.resultCard.classList.remove('hidden');
    els.spinButton.textContent = '다시 돌리기';
    return;
  }

  els.statusText.textContent = '준비됐어요. 룰렛을 돌려볼까요?';
  els.wheelCenter.textContent = '돌려볼까요?';
  els.resultCard.classList.add('hidden');
  els.spinButton.textContent = '룰렛 돌리기';
}

function render() {
  renderParticipants();
  renderMyProfile();
  renderWheel();
  renderCandidates();
  renderResetControls();
  renderRouletteStatus();
}

function clearPendingCompletedReveal() {
  if (completedRevealTimer) {
    clearTimeout(completedRevealTimer);
    completedRevealTimer = null;
  }
  pendingCompletedState = null;
}

function maskCompletedRouletteAsSpinning(nextState) {
  return {
    ...nextState,
    roulette: {
      ...nextState.roulette,
      status: 'spinning',
    },
  };
}

function scheduleCompletedReveal(nextState) {
  pendingCompletedState = nextState;
  if (completedRevealTimer) return;

  completedRevealTimer = setTimeout(() => {
    completedRevealTimer = null;
    if (!pendingCompletedState) return;

    state = pendingCompletedState;
    pendingCompletedState = null;
    render();
  }, COMPLETED_REVEAL_DELAY_MS);
}

function applyState(nextState) {
  if (
    nextState.roulette?.status === 'completed'
    && (completedRevealTimer || shouldDelayCompletedReveal(state.roulette, nextState.roulette))
  ) {
    scheduleCompletedReveal(nextState);
    state = maskCompletedRouletteAsSpinning(nextState);
    render();
    return;
  }

  clearPendingCompletedReveal();
  state = nextState;
  render();
}

function rotateToWinner(roulette) {
  const index = state.candidates.findIndex((candidate) => candidate.id === roulette.winnerId);
  const segmentCount = Math.max(state.candidates.length, 1);
  const segmentDeg = 360 / segmentCount;
  const targetDeg = index >= 0 ? index * segmentDeg + segmentDeg / 2 : 0;
  lastRotation = calculateWinnerRotation({ currentRotation: lastRotation, targetDeg });
  els.wheel.style.transitionDuration = `${roulette.durationMs}ms`;
  els.wheel.classList.add('spinning');
  requestAnimationFrame(() => {
    els.wheel.style.transform = `rotate(${lastRotation}deg)`;
  });
  setTimeout(() => els.wheel.classList.remove('spinning'), roulette.durationMs + 80);
}

els.joinForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = els.nameInput.value.trim();
  const result = await emitWithAck('join', { clientId, name });
  if (!result?.ok) {
    showToast(result?.reason || '참여할 수 없어요.');
    return;
  }
  clientId = result.clientId;
  localStorage.setItem('mwo-meokji.clientId', clientId);
  setJoined(result.name || name);
});

els.candidateForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = els.candidateInput.value.trim();
  const result = await emitWithAck('addCandidate', { name });
  if (!result?.ok) {
    showToast(result?.reason || '후보를 추가할 수 없어요.');
    return;
  }
  els.candidateInput.value = '';
  els.candidateInput.focus();
});

els.spinButton.addEventListener('click', async () => {
  const result = await emitWithAck('spinRoulette', {});
  if (!result?.ok) {
    showToast(result?.reason || '룰렛을 돌릴 수 없어요.');
  }
});

els.clearMyButton.addEventListener('click', async () => {
  const myCandidateCount = state.candidates.filter((candidate) => candidate.createdByClientId === clientId).length;
  if (myCandidateCount === 0) {
    showToast('삭제할 내 후보가 없어요.');
    return;
  }

  const confirmed = globalThis.confirm(`내가 등록한 후보 ${myCandidateCount}개만 지울까요?`);
  if (!confirmed) return;

  const result = await emitWithAck('clearMyCandidates', {});
  if (!result?.ok) {
    showToast(result?.reason || '내 후보를 초기화할 수 없어요.');
    return;
  }
  showToast(result.removedCount > 0 ? `내 후보 ${result.removedCount}개를 지웠어요.` : '삭제할 내 후보가 없어요.');
});

els.clearAllButton.addEventListener('click', async () => {
  const totalCount = state.candidates.length;
  if (totalCount === 0) {
    showToast('초기화할 후보가 없어요.');
    return;
  }

  const confirmed = globalThis.confirm(`모든 사용자가 등록한 후보 ${totalCount}개를 초기화할까요?\n이 작업은 모두에게 바로 반영됩니다.`);
  if (!confirmed) return;

  const result = await emitWithAck('clearAllCandidates', {});
  if (!result?.ok) {
    showToast(result?.reason || '전체 후보를 초기화할 수 없어요.');
    return;
  }
  showToast(`전체 후보 ${result.removedCount}개를 초기화했어요.`);
});

els.editNameButton.addEventListener('click', () => {
  openNameEditor();
});

els.cancelNameButton.addEventListener('click', () => {
  closeNameEditor();
});

els.nameEditForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = els.editNameInput.value.trim();
  const currentName = currentParticipant()?.name || localStorage.getItem('mwo-meokji.name') || '';

  if (!name) {
    showToast('이름을 입력해 주세요.');
    return;
  }

  if (name === currentName) {
    showToast('이미 같은 이름이에요.');
    closeNameEditor();
    return;
  }

  const result = await emitWithAck('renameParticipant', { name });
  if (!result?.ok) {
    showToast(result?.reason || '이름을 변경할 수 없어요.');
    return;
  }

  localStorage.setItem('mwo-meokji.name', result.participant.name);
  closeNameEditor();
});

socket.on('connect', () => {
  const savedName = localStorage.getItem('mwo-meokji.name');
  if (savedName) {
    emitWithAck('join', { clientId, name: savedName }).then((result) => {
      if (result?.ok) {
        clientId = result.clientId;
        localStorage.setItem('mwo-meokji.clientId', clientId);
        setJoined(result.name || savedName);
      }
    });
  } else {
    els.nameInput.focus();
  }
});

socket.on('stateChanged', (nextState) => {
  applyState(nextState);
});

socket.on('rouletteStarted', (roulette) => {
  clearPendingCompletedReveal();
  state.roulette = roulette;
  render();
  rotateToWinner(roulette);
});

socket.on('rouletteCompleted', (roulette) => {
  applyState({ ...state, roulette });
});

socket.on('notice', ({ type, message }) => {
  if (type !== 'error') showToast(message);
});
