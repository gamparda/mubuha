# 무부하 — 브라우저 수직 슬라이스

빈 승강기에서 감지되는 54.2kg을 추적하고, 점검 운전과 무부하 보정을 수행하는 약 10분 분량의 작업형 심리 공포 프로토타입입니다.

## 실행

별도 패키지 설치가 필요 없습니다.

```bash
git clone https://github.com/gamparda/mubuha.git
cd mubuha
npm start
```

브라우저에서 `http://localhost:8080`을 엽니다.

### Windows PowerShell

PowerShell 실행 정책이 `npm.ps1`을 차단하는 환경에서는 실행 정책을 변경하지 않고 다음 명령을 사용하면 됩니다.

```powershell
npm.cmd start
```

서버는 Node.js만 사용하므로 Python이나 별도 패키지가 필요하지 않습니다. 종료할 때는 `Ctrl+C`를 누릅니다.

## 테스트

```bash
npm test
```

## 플레이 흐름

1. 문을 열고 20kg 분동을 올렸다가 내립니다.
2. 8층으로 이동해 문을 열고 하중 변화를 확인합니다.
3. 문을 닫았다가 다시 열어 54.2kg을 태웁니다.
4. 11층으로 이동해 54.2kg을 내립니다.
5. 폐문 후 점검 운전으로 전환해 접속부를 검사합니다.
6. 정상 운전으로 돌아와 11층 문을 열고 54.2kg을 다시 태웁니다.
7. 문을 닫고 현재값을 무부하 기준으로 저장합니다.

## 구성

- `index.html` — 게임 화면과 접근성 구조
- `style.css` — 승강기·진단 패널·반응형 화면
- `game-core.js` — 테스트 가능한 상태 전이와 하중 계산
- `game.js` — UI, 애니메이션, Web Audio 연출
- `server.js` — Windows·Linux·macOS 공용 로컬 정적 서버
- `tests/game-core.test.js` — 핵심 진행 및 불변조건 테스트

## 범위

현재 버전은 전체 게임이 아니라 핵심 장면의 성립 여부를 검증하는 수직 슬라이스입니다. 외부 이미지나 음원 없이 CSS와 Web Audio만 사용합니다. Google Fonts를 불러오지 못하는 환경에서는 시스템 글꼴로 표시됩니다.
