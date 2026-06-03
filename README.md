# 뭐먹지?

실시간 식사 메뉴/가게 룰렛 웹앱 MVP입니다.

## 기능

- 접속자별 이름 입력 후 참여
- 브라우저 `localStorage` 기반 `clientId`로 기기/브라우저 구분
- 메뉴/가게 후보 추가
- 서버 기준 중복 제거
- 모든 접속자에게 참여자/후보/룰렛 상태 실시간 동기화
- 룰렛 여러 번 실행 가능
- 서버가 결과를 확정하고 전체 화면에 동시 브로드캐스트

## 실행

```bash
npm install
npm start
```

기본 주소: `http://localhost:3030`

같은 네트워크의 다른 기기에서 보려면 서버 IP와 포트로 접속합니다.

## 테스트

```bash
npm test
```

## 기술스택

- Node.js
- Express
- Socket.IO
- HTML/CSS/Vanilla JS
- Node.js built-in test runner

## 향후 C# 포트폴리오 버전

최종 포트폴리오 버전은 ASP.NET Core SignalR + Blazor로 포팅하는 전략을 권장합니다. 이 MVP는 실시간 이벤트 흐름과 UX를 빠르게 검증하기 위한 스파이크입니다.
