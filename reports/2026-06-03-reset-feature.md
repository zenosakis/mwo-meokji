# 뭐먹지 초기화 기능 구현 보고서

## 요구사항

- 모든 후보 리스트를 초기화하는 기능
- 내가 등록한 후보만 초기화하는 기능

## Forge 구현 산출물

### 서버/도메인

- `src/roomStore.js`
  - `createInitialRouletteState()` 추가
  - `clearAllCandidates({ clientId })` 추가
  - `clearMyCandidates({ clientId })` 추가
  - 참여자 검증 후 초기화 허용
  - 룰렛 `spinning` 중 초기화 차단
  - 후보 삭제 시 룰렛 결과를 `idle` 초기 상태로 리셋

- `src/server.js`
  - Socket.IO 이벤트 `clearAllCandidates` 추가
  - Socket.IO 이벤트 `clearMyCandidates` 추가
  - 성공 시 `stateChanged` 브로드캐스트
  - 실패 시 요청자에게 error notice 전달
  - 내 후보가 없는 no-op 초기화는 요청자에게만 notice 전달

### 클라이언트/UI

- `public/index.html`
  - 후보 리스트 하단 초기화 버튼 영역 추가
  - `내 후보 지우기`, `전체 후보 초기화` 버튼 추가

- `public/app.js`
  - 내 후보 개수 계산
  - 룰렛 진행 중 초기화 버튼 비활성화
  - 초기화 confirm UX 추가
  - 초기화 socket 이벤트 호출 및 toast 처리

- `public/styles.css`
  - 보조 초기화 버튼 스타일 추가
  - 위험 초기화 버튼 스타일 추가
  - 모바일 세로 배치 적용

## Muse UI/UX 반영 기준

- 초기화 버튼은 후보 리스트 하단에 배치
- `내 후보 지우기`는 보조 버튼으로 처리
- `전체 후보 초기화`는 빨간 danger 버튼으로 처리
- 전체 초기화는 모든 사용자에게 영향을 주므로 확인창 적용
- 내 후보 초기화도 실수 방지를 위해 확인창 적용
- 룰렛 진행 중에는 두 초기화 버튼 모두 비활성화
- 모바일에서는 초기화 버튼을 세로 배치

## Anvil 검수 기준 및 결과

### 통과한 기준

- 전체 후보 초기화 시 모든 후보 삭제
- 전체 후보 초기화 후 참여자 유지
- 전체 후보 초기화 후 룰렛 상태 초기화
- 내 후보 초기화 시 `createdByClientId` 기준으로 본인 후보만 삭제
- 다른 사람 후보 유지
- spinning 중 초기화 차단
- 클라이언트 payload의 `clientId`를 신뢰하지 않고 서버 socket의 `socket.data.clientId` 사용

### 남은 보안/운영 리스크

- 현재 MVP는 참여자라면 누구나 전체 후보 초기화 가능
- `clientId`가 브라우저 localStorage 기반이라 공개 서비스 수준의 강한 신원 검증은 아님
- 장기적으로 방장/권한/방 단위 세션 모델이 필요
- Socket.IO 통합 테스트는 아직 없음

## TDD / 테스트 결과

먼저 실패 테스트를 추가해 RED 상태를 확인했습니다.

실패 원인:

```text
store.clearAllCandidates is not a function
store.clearMyCandidates is not a function
```

구현 후 검증:

```bash
npm test
node --check src/server.js
node --check src/roomStore.js
node --check public/app.js
node --check public/rouletteMath.js
curl -sS http://127.0.0.1:3030/health
```

결과:

```text
npm test: 13 tests, 13 pass, 0 fail
health: {"ok":true,"app":"뭐먹지?","participants":1}
```

## 변경 파일

- `public/app.js`
- `public/index.html`
- `public/styles.css`
- `src/roomStore.js`
- `src/server.js`
- `test/roomStore.test.js`

## 서버 상태

서버는 workspace 경로에서 재기동되었습니다.

```text
/home/hermes/.hermes/workspace/mwo-meokji
http://127.0.0.1:3030
```
