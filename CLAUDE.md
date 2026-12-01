# 서울 TreeCare (팀 stump)

서울시 나무돌보미 사업을 토대로 가로수 한 그루와 시민 한 명을 잇는 시민 돌봄 서비스. 시민 모바일 웹(PWA)과 구청 웹으로 나뉜다.
시민은 돌보미로 신청하고 물품을 받아 나무를 돌보며, 날짜별 활동 기록을 월간 보고서로 낸다. 구청은 한 화면에서 검토해 봉사시간을 기록하고 상부에 보고한다. 그 한 달의 돌봄은 나무의 이야기와 디지털 나이테로 쌓인다.
"시민이 신청·대여해 돌보고 월간 보고서를 내면, 구청이 한눈에 검토해 봉사시간을 기록하고 상부에 보고한다" 한 바퀴가 실제로 도는 것이 목표다.
2026-2 OSS 프로젝트이다. 팀 stump(김태형, 김현, 김양우, 오승현)가 개발한다.

- 저장소: https://github.com/CSID-DGU/2026-2-OSSProj-stump-01
- Issue와 PR은 이 저장소에서 관리한다.
- 기획의 기준 문서는 `Doc/2_1_OSSProj_01_stump_중간보고서.pdf`다. 2026-10-29 주제를 바꿨다(원안: 유료 입양·물주기·관리기금의 TreeMate). 이 문서와 중간보고서가 다르면 중간보고서를 따르고 이 문서를 고친다.

## 절대 규칙

- `main`, `develop`에 직접 커밋·push하지 않는다. 모든 변경은 개인 기능 브랜치에서 작업하고 PR로 합친다.
- 서울시 가로수 원본 데이터는 저장소에 커밋하지 않는다(공공누리 제4유형: 출처표시·상업적 이용금지·변경금지). 적재 스크립트와 출처 표기만 올린다.
- 비밀 키(DB 접속 정보, 지도·기상청 API 키)는 `.env`에 두고 커밋하지 않는다. 필요한 변수 이름은 `.env.example`에 적는다.
- 돌보미 활동은 봉사 활동이라 무료다. 입양비·결제·기금 기능을 만들거나 제안하지 않는다(지자체 기부금품 모집 불가, 기부금품법 제5조).
- 시민은 기록·신고까지만 한다. 가지치기·약제 처리처럼 시민이 나무에 직접 조치하도록 안내하는 문구나 기능을 넣지 않는다.
- 이상 신고는 공개 게시판처럼 보여 주지 않는다. 구청 처리 큐로만 가고, 결과는 신고자와 그 나무의 돌보미에게 개별 알림으로 돌아간다.
- 다른 참여자의 신원은 익명 합계로만 표시한다. 단, 같은 단체 회원끼리는 별명과 활동(날짜·나무·한 일·시간)을 서로 본다(실명·연락처·사진·메모는 보이지 않는다). 이야기의 공개 여부와 실명/별명은 글쓴 돌보미가 고른다.
- 신청서·봉사시간은 개인정보다. 필요한 항목만 받고 구청 담당자만 본다. 순위는 본인이 끌 수 있고 하위 순위는 공개하지 않는다.
- 시민 가입은 이메일·비밀번호·활동 이름만 받고, 메일 계정이 설정된 서버에서는 이메일 인증을 거친다(만 14세 이상, 이메일 하나에 계정 하나). 이름·생년월일·휴대폰·주소는 돌보미 신청 때 받는다. 본인인증은 하지 않으며(2026-12-01 결정, 업체 계약 불가) 이 값들은 본인이 적은 값이다. 주민등록번호는 받지 않는다.
- 봉사시간은 구청이 승인한 보고서로만 기록한다. 시스템이 자동으로 확정하지 않는다.

## 시민·구청 경계 규칙

시민 모듈과 구청 모듈이 같은 데이터를 다루는 지점이다(#1에서 확정). 바꾸려면 이 문서부터 고치고, PR의 리뷰 포인트에 영향받는 영역을 적는다. 테이블·컬럼 정의는 `Src/backend/db/ERD.md`를 따른다.

- 신고(Report): 생성은 시민-BE, 상태 변경은 구청-BE. 상태값은 `확인 필요 → 현장 확인 → 조치 완료` 세 가지뿐이다.
  - DB 값은 `reports.status`의 `pending` → `inspecting` → `resolved`이고, 한 단계씩만 넘어간다.
  - 신고 필드(유형 `category` 5가지, 사진·위치, 관리청)는 ERD의 `records`·`reports`를 따른다. 긴급도(`urgency`)는 시민이 고르지 않고 시민-BE가 유형으로 채운다(ERD "신고 유형과 긴급도").
- 돌보미 신청서(Application): 제출은 시민-BE, 심사(승인·반려, 반려 사유)는 구청-BE.
- 월간 보고서(Monthly Report): 작성·제출은 시민-BE, 검토(승인·보완 요청)와 봉사시간 기록은 구청-BE. 승인과 봉사시간 기록은 한 트랜잭션으로 묶는다.
- 물품 지급(Rental): 신청은 시민-BE, 승인·수령 처리와 재고는 구청-BE. 회수(반납)는 없다.
- 알림(Notification): 모듈은 시민-BE가 소유한다. 구청-BE는 신청·보고서·물품 결과, 조치 완료 때 알림 생성 함수를 호출만 한다.
  - 생성 함수: `Src/backend/common/notifications.ts`의 `createNotification(db, { userId, type, title, body, treeId?, reportId? })`. 상태 변경과 같은 트랜잭션의 `db`를 넘겨, 상태 변경이 취소되면 알림도 같이 취소되게 한다.
  - `type`: `application_result`, `monthly_report_result`, `rental_result`, `report_resolved`(`reportId` 필수), `story_reaction`. 종류를 늘리려면 이 문서와 DB CHECK를 같이 고친다.
  - 목록·읽음 처리는 시민-BE(`citizen/notifications.ts`)만 한다.
- 단체(Organization): 단체 회원(관리자 포함)은 같은 단체 회원의 기록을 읽고 묶어 볼 뿐 상태를 바꾸지 않는다. 초대 코드·관심 구간 관리는 단체 관리자만 한다.
- 지도 컴포넌트: 구청-FE가 만든 공용 컴포넌트를 시민 웹과 구청 웹이 함께 쓴다. 한쪽 화면만을 위해 공용 컴포넌트를 고치지 않고, 옵션(props)으로 분기한다.
- 서버는 하나다. 백엔드 안에서 시민·구청 모듈을 폴더로 나눈다.

## 기술 스택

확정:

- DB: PostgreSQL 17 + PostGIS (Docker Compose), 마이그레이션은 dbmate(SQL 파일)
- 공공데이터 수집: Python 3 스크립트, 테스트는 unittest. 외부 데이터는 서울 열린데이터광장 가로수 위치(OA-22904), 기상청 ASOS 일자료(서울 108)
- 오늘의 날씨: 기상청 단기예보·기상특보 API를 백엔드가 호출한다(`GET /weather/today`). ASOS와 같은 `KMA_SERVICE_KEY`를 쓴다
- 백엔드: Node.js(22 이상) + TypeScript, Express 5, REST API(JSON), 서버 하나에 모듈 분리. API 명세는 `Src/backend/openapi.yaml`(Swagger UI `/docs`)
  - DB 접근은 `pg`로 SQL을 직접 쓴다(ORM 없음). 요청 검증 `zod`, 인증 JWT(`jsonwebtoken`), 테스트 Vitest + Supertest(테스트 전용 DB `treecare_test`)
- 프론트: React 19 + TypeScript + Vite, 화면 이동은 React Router. 시민 웹과 구청 웹은 따로 빌드한다
  - 시민 웹(`Src/frontend/citizen`): 모바일 웹(PWA). 네이티브 앱은 만들지 않는다. 나이테: D3.js
  - 구청 웹(`Src/frontend/district`)
  - 두 웹의 Vite·React Router·TypeScript 버전이 다르다. 공용 지도 컴포넌트(#27)를 만들 때 맞춘다
- 지도: 카카오맵 JavaScript API. 키는 `Src/.env`의 `VITE_KAKAO_MAP_KEY`(등록한 도메인에서만 동작하는 공개용 키)

(#52에서 확정)

위 목록에 없는 라이브러리를 추가해야 하면 먼저 이유를 설명하고 확인을 받는다.

## 명령어

- 로컬 DB 실행·마이그레이션, API 서버 실행: `Src/README.md` (`docker compose up -d`, `docker compose run --rm dbmate up`)
- API 서버(`Src/backend`): `npm run dev`(http://localhost:4000, 명세 /docs), `npm test`(DB가 떠 있어야 함), `npm run typecheck`, `npm run build`
- 공공데이터 수집·적재: `Src/backend/data/README.md`
- 시민 웹(`Src/frontend/citizen`): `npm run dev`(http://localhost:5173), `npm run build`, `npm run lint`. 안내는 그 폴더의 `README.md`
- 구청 웹(`Src/frontend/district`): `npm run dev`(http://localhost:5174), `npm run typecheck`, `npm run lint`, `npm run build`. 안내는 그 폴더의 `README.md`
- 두 웹 모두 개발 서버가 API 요청을 API 서버(4000)로 넘기므로(Vite proxy) API 서버를 먼저 띄운다.

커밋 전에 테스트·타입 검사·빌드가 통과하는지 확인한다.

## 폴더 구조와 담당

- `Doc/`: 제출 서류만 둔다(수행계획서, 발표 자료, 회의록, 보고서). 파일 이름은 `번호_OSSProj_01_stump_문서명`. 코드는 두지 않는다.
- `Src/`: 모든 코드. 개발 중에 바뀌는 설계 자료(ERD, API 명세, 용어)도 여기에 두고, 제출용 정리본만 `Doc/`에 둔다.

```
Src/
  용어.md              용어·기능 기준(사용자 역할, 신청·보고서·나이테·순위 규칙, 목표)
  backend/
    common/            DB 연결·트랜잭션, 인증·권한, 에러 응답, 알림 생성 함수
    citizen/           시민 모듈                         김태형(kth751): 시민 백엔드·PM·API 명세·통합·배포
    district/          구청 모듈 (/admin)                 김현(kimhyun09): 구청 백엔드
    data/  db/         공공데이터 적재, 마이그레이션·ERD   김현: 데이터·DB
  frontend/
    citizen/           시민 모바일 웹 PWA                 김양우(yangwookim9): 시민 프론트·UI/UX·Figma
    district/          구청 웹                            오승현(2024110423osh): 구청 프론트
    shared/            공용 지도·디자인 컴포넌트          오승현
  content/             수종 카드·교육 카드·문제은행(데이터 파일)  오승현
```

- 보고서 취합·채점·집계·순위 로직은 화면·API와 분리된 함수로 둔다.
- 기준값(폭염 33℃, 퀴즈 통과 점수, 배지 횟수, 위치 확인 거리, 한 줄 응답 글자 수)은 파일 위쪽에 이름 붙인 상수로 모은다. 구청 확인 전(#59)인 값은 임시값이다.
- 수종 카드, 교육 콘텐츠, 문제은행, 보고서 양식 항목은 코드에 직접 쓰지 않고 데이터 파일이나 설정값으로 관리한다.

## 브랜치

- `main`: 배포본(발표 시연 서버). `develop`에서 오는 PR로만 합치고, 다른 팀원 1명의 승인이 필요하다(GitHub ruleset이 강제).
- `develop`: 기본 브랜치. 기능 브랜치는 여기서 따고 여기로 합친다. 직접 push는 막혀 있다.
- 기능 브랜치: `종류/이름/이슈번호-설명` (예: `feat/hyun/20-report-queue`)
  - 종류: `feat`, `fix`, `refactor`, `docs`, `chore` / 이름: `taehyung`, `hyun`, `yangwoo`, `seunghyun`
  - 설명은 영어 소문자와 하이픈만 쓴다. 하나의 브랜치는 하나의 이슈만 다룬다.
- release 브랜치는 없다. 발표 직전에 `develop` → `main`을 합치고 태그를 단다(`v0.1-midterm`, `v1.0-final`).

## 커밋·이슈·PR

- 커밋 메시지: `종류: 한국어 설명 (#이슈번호)` (예: `feat: 신고 처리 큐 신뢰도순 정렬 추가 (#20)`). 종류는 `feat`, `fix`, `refactor`, `docs`, `test`, `chore`. 한 커밋에는 한 가지 변경만 담는다.
- 이슈 제목은 `[영역] 할 일`(영역: `[시민-BE]`, `[구청-BE]`, `[구청-FE]`, `[시민-FE]`, `[공통]`), 라벨은 우선순위(`must`/`should`/`could`) 하나와 영역 하나. 본문은 `개요` / `완료 조건`(체크박스) / `관련 이슈`.
- 범위가 바뀌면 이슈 체크리스트를 고치고 댓글로 이유를 남긴다. 다른 사람 영역의 API·데이터가 필요하면 그 이슈에 댓글로 요청한다.
- PR의 base는 `develop`, 제목은 커밋 메시지 형식. 본문은 `.github/pull_request_template.md`를 따르고, 이슈를 끝냈으면 `Closes #번호`, 일부만 했으면 `Related #번호`를 쓴다.
- `develop`으로 가는 PR은 리뷰어를 지정하지 않고 본인이 합친다. 경계 규칙에 걸리는 변경은 PR의 리뷰 포인트에 영향받는 영역과 상대 담당자가 할 일을 적는다.
- Merge commit으로 합친다(`develop` → `main`도 Squash 금지). 합친 기능 브랜치는 삭제한다.

## 작업 방식

- 작업 전에 관련 이슈와 완료 조건을 확인하고, 그 범위만 구현한다. 다른 영역 코드를 고쳐야 하면 먼저 알린다.
- API 응답 형식이나 DB 스키마를 바꾸면 `openapi.yaml`과 `ERD.md`를 같이 고친다.
- 용어는 `Src/용어.md`를 따른다. 문서·화면에서 '입양자' 대신 '돌보미'만 쓴다.
- 지도·나이테·모바일 화면처럼 눈으로 봐야 하는 부분은 개발 서버로 직접 확인하는 방법을 안내한다. 주 사용 환경은 모바일 브라우저다.
- 팀원이 코드를 설명할 수 있어야 한다. 새 개념이나 API를 쓰면 무엇을 왜 쓰는지 짧게 설명하고, 코드 주석은 한국어로 쓴다.
- 확실하지 않은 것은 추측해서 구현하지 말고 질문한다.
