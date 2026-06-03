# 뭐먹지 내 이름 변경 기능 구현 보고서

## 요구사항

- 사용자가 참여 후 본인의 표시 이름을 변경할 수 있어야 한다.

## 정책 결정

- 이름 변경 대상은 서버의 `socket.data.clientId` 기준으로 판단한다.
- 클라이언트 payload로 타인의 `clientId`를 지정해 변경할 수 없게 한다.
- 이름 변경 후 후보 리스트의 `OO님이 추가` 표시도 최신 이름으로 갱신한다.
- 이름 변경 후 새로 추가하는 후보도 변경된 현재 이름을 `createdByName`으로 저장한다.
- 이름 변경은 룰렛 결과 산정에 영향을 주지 않으므로 `spinning` 중에도 허용한다.
- `spinning` 중 이름 변경 시 `roulette` 상태, seed, winnerId, round는 변경하지 않는다.

## Forge 구현 산출물

### 서버/도메인

- `src/roomStore.js`
  - `renameParticipant({ clientId, name })` 추가
  - 참여자 존재 여부 검증
  - 이름 정규화/trim/최대 24자 처리
  - 빈 이름 거부
  - participant 이름과 `lastSeenAt` 갱신
  - 해당 사용자가 이미 등록한 후보의 `createdByName`을 새 이름으로 갱신
  - 룰렛 상태는 변경하지 않음

- `src/server.js`
  - Socket.IO `renameParticipant` 이벤트 추가
  - 변경 대상은 `socket.data.clientId`만 사용
  - 성공 시 요청자에게 rename notice 전송
  - 성공 시 전체 사용자에게 `stateChanged` 브로드캐스트
  - 실패 시 요청자에게 error notice 전송
  - `join` ack에 서버 정리 후 name 포함

### 클라이언트/UI

- `public/index.html`
  - top-bar presence 영역에 내 이름 칩 추가
  - `이름 변경` 버튼 추가
  - 이름 편집 form 추가

- `public/app.js`
  - 현재 participant 조회 helper 추가
  - 이름 편집 열기/닫기 추가
  - 이름 변경 submit 처리 추가
  - 성공 시 `localStorage` 이름 갱신
  - state 렌더링 시 서버 participant 이름을 localStorage와 동기화

- `public/styles.css`
  - 내 이름 칩, 이름 변경 버튼, 이름 편집 form 스타일 추가
  - 모바일에서는 이름 편집 form을 전체폭 세로 배치

## Muse UI/UX 반영 기준

- 이름 변경은 접속 정보에 가까우므로 top-bar presence 영역에 배치한다.
- `나: {이름}` 칩과 `이름 변경` 버튼으로 현재 내 이름을 명확히 표시한다.
- 이름 변경은 파괴적 작업이 아니므로 confirm 대신 인라인 편집 form을 사용한다.
- 저장 성공 시 toast로 변경 완료를 알린다.
- 모바일에서는 작은 popover 대신 전체폭 패널처럼 표시되도록 구성한다.

## Anvil 검수 기준 및 결과

### 통과한 기준

- 참여자만 이름 변경 가능
- 변경 대상은 `socket.data.clientId` 기준
- 빈 이름 거부
- 성공 시 participants 갱신 및 `stateChanged` 브로드캐스트
- 성공 시 localStorage 이름 갱신
- 기존 후보 `createdByName`은 최신 이름으로 갱신
- 이후 후보도 새 이름 사용
- spinning 중 이름 변경 허용, 룰렛 상태 영향 없음

### 남은 리스크

- `clientId`는 localStorage 기반이므로 공개 서비스 수준의 강한 인증 수단은 아니다.
- Socket.IO 통합 테스트는 아직 없다.
- 같은 브라우저 여러 탭에서 동시에 서로 다른 이름으로 변경할 경우 마지막 서버 처리 요청이 최종 상태가 된다.

## TDD / 테스트 결과

먼저 실패 테스트를 추가해 RED 상태를 확인했다.

실패 원인:

```text
store.renameParticipant is not a function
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
npm test: 16 tests, 16 pass, 0 fail
health: {"ok":true,"app":"뭐먹지?","participants":1}
```

## Correction 2026-06-03 21:17 KST

### 발견된 문제

- 후보 등록 후 이름을 변경하면 후보 리스트의 `OO님이 추가` 문구가 이전 이름으로 남았다.
- 원인: `renameParticipant()`가 participant 이름만 변경하고, 해당 사용자의 기존 candidate `createdByName` 값은 갱신하지 않았다.

### 수정 내용

- `renameParticipant()`에서 `createdByClientId`가 변경 요청자와 같은 후보들의 `createdByName`을 새 이름으로 갱신했다.
- 다른 사용자가 등록한 후보의 작성자명은 변경하지 않는다.

### 회귀 테스트

- `renameParticipant updates the current participant name and their candidate labels` 테스트를 최신 요구사항으로 수정했다.
- RED 확인: 기존 구현에서는 후보 작성자명이 `민수`로 남아 테스트 실패.
- GREEN 확인: 수정 후 해당 테스트와 전체 테스트 통과.

검증 결과:

```text
npm test: 16 tests, 16 pass, 0 fail
node --check: 통과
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

서버는 workspace 경로에서 새 코드로 실행 중이다.

```text
/home/hermes/.hermes/workspace/mwo-meokji
http://127.0.0.1:3030
```
