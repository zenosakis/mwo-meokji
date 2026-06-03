import express from 'express';
import http from 'node:http';
import { Server } from 'socket.io';
import { RoomStore } from './roomStore.js';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: true,
  },
});
const store = new RoomStore();

app.use(express.static('public'));

app.get('/health', (_req, res) => {
  res.json({ ok: true, app: '뭐먹지?', participants: store.snapshot().participants.length });
});

function emitState() {
  io.emit('stateChanged', store.snapshot());
}

io.on('connection', (socket) => {
  socket.emit('stateChanged', store.snapshot());

  socket.on('join', ({ clientId, name } = {}, reply) => {
    const result = store.join({ clientId, connectionId: socket.id, name });
    if (!result.ok) {
      reply?.(result);
      socket.emit('notice', { type: 'error', message: result.reason });
      return;
    }

    socket.data.clientId = result.participant.clientId;
    reply?.({ ok: true, clientId: result.participant.clientId, name: result.participant.name });
    io.emit('notice', { type: 'join', message: `${result.participant.name}님이 들어왔어요.` });
    emitState();
  });

  socket.on('renameParticipant', ({ name } = {}, reply) => {
    const result = store.renameParticipant({ clientId: socket.data.clientId, name });
    if (!result.ok) {
      reply?.(result);
      socket.emit('notice', { type: 'error', message: result.reason });
      return;
    }

    reply?.({ ok: true, participant: { clientId: result.participant.clientId, name: result.participant.name } });
    socket.emit('notice', { type: 'rename', message: `이름을 “${result.participant.name}”로 변경했어요.` });
    emitState();
  });

  socket.on('addCandidate', ({ name } = {}, reply) => {
    const result = store.addCandidate({ clientId: socket.data.clientId, name });
    if (!result.ok) {
      reply?.(result);
      socket.emit('notice', { type: 'error', message: result.reason });
      return;
    }

    reply?.({ ok: true });
    io.emit('notice', { type: 'candidate', message: `${result.candidate.createdByName}님이 “${result.candidate.name}”을 추가했어요.` });
    emitState();
  });

  socket.on('spinRoulette', (_payload, reply) => {
    const result = store.spin({ clientId: socket.data.clientId });
    if (!result.ok) {
      reply?.(result);
      socket.emit('notice', { type: 'error', message: result.reason });
      return;
    }

    reply?.({ ok: true });
    io.emit('rouletteStarted', result.roulette);
    emitState();

    setTimeout(() => {
      const state = store.completeSpin();
      io.emit('rouletteCompleted', state.roulette);
      emitState();
    }, result.roulette.durationMs);
  });

  socket.on('clearMyCandidates', (_payload, reply) => {
    const result = store.clearMyCandidates({ clientId: socket.data.clientId });
    if (!result.ok) {
      reply?.(result);
      socket.emit('notice', { type: 'error', message: result.reason });
      return;
    }

    reply?.({ ok: true, removedCount: result.removedCount });
    const participantName = socket.data.clientId
      ? store.snapshot().participants.find((participant) => participant.clientId === socket.data.clientId)?.name
      : null;

    if (result.removedCount === 0) {
      socket.emit('notice', { type: 'candidateReset', message: '삭제할 내 후보가 없어요.' });
      return;
    }

    io.emit('notice', {
      type: 'candidateReset',
      message: `${participantName || '참여자'}님이 본인이 등록한 후보 ${result.removedCount}개를 지웠어요.`,
    });
    emitState();
  });

  socket.on('clearAllCandidates', (_payload, reply) => {
    const requesterName = socket.data.clientId
      ? store.snapshot().participants.find((participant) => participant.clientId === socket.data.clientId)?.name
      : null;
    const result = store.clearAllCandidates({ clientId: socket.data.clientId });
    if (!result.ok) {
      reply?.(result);
      socket.emit('notice', { type: 'error', message: result.reason });
      return;
    }

    reply?.({ ok: true, removedCount: result.removedCount });
    io.emit('notice', {
      type: 'candidateReset',
      message: `${requesterName || '참여자'}님이 전체 후보 ${result.removedCount}개를 초기화했어요.`,
    });
    emitState();
  });

  socket.on('requestState', () => {
    socket.emit('stateChanged', store.snapshot());
  });

  socket.on('disconnect', () => {
    const previousState = store.snapshot();
    const state = store.disconnect(socket.id);
    if (previousState.participants.length !== state.participants.length) {
      emitState();
    }
  });
});

const port = Number(process.env.PORT || 3030);
server.listen(port, '0.0.0.0', () => {
  console.log(`뭐먹지? server listening on http://0.0.0.0:${port}`);
});
