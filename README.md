# 틈새 — 마음이 쉬어가는 곳

학교 익명 커뮤니티와 개인 기록장을 제공하는 한국어 웹앱입니다. React/TypeScript/Vite, Spring Boot/Flyway, Python/FastAPI로 구성했습니다.

## Windows에서 바로 실행하기

1. GitHub에서 **Code → Download ZIP**을 선택하고 ZIP을 모두 압축 해제합니다. **Java 21**과 **Node.js 22 이상**이 PATH에 있어야 합니다.
2. `START-DEMO.cmd`를 더블클릭합니다. GitHub 소스는 첫 실행에 인터넷으로 npm/Maven 패키지를 받아 프론트·백엔드를 **현재 소스에서** 빌드합니다. 빌드된 배포 ZIP은 별도 설치 단계 없이 바로 시작합니다.
3. 브라우저에서 `http://127.0.0.1:4173`을 엽니다. 처음 Java 서버가 뜨는 데 몇 초 걸립니다. 종료하려면 터미널에서 `Ctrl+C`를 누릅니다.

| 역할 | 이메일 |
|---|---|
| 전체 운영자 | `operator@teumsae.test` |
| 별빛중학교 운영자 | `sample-admin@teumsae.test` |
| 별빛중학교 교사 | `sample-teacher@teumsae.test` |
| 별빛중학교 학생 | `sample-student@teumsae.test` |

공통 비밀번호는 `Teumsae-demo!`입니다. 여러 역할을 동시에 열 때는 브라우저 프로필을 나누세요.

로컬 데모의 별빛중학교에는 학급 5개, 학생 60명, 기분 기록, 일지, 그림, 게시글과 상담 요청 2건이 있습니다. 교사의 학급 대시보드에서는 1~5반에서 각각 0점, 2점, 3점, 소수 응답 비공개, 자료 없음을 확인할 수 있습니다. H2 메모리 DB를 사용하므로 변경한 데이터는 종료하면 사라집니다.

### AI까지 한 번에 켜기

1. `demo/ai.example.json`을 복사해 **`demo/ai.local.json`**으로 저장합니다.
2. `url`에 제공자의 멀티모달 Chat Completions HTTPS 주소, `model`에 모델 ID, **`apiKey`에 발급받은 키**를 넣습니다. 이 파일은 Git에서 제외됩니다.
3. Python이 PATH에 있는 상태에서 **`START-DEMO.cmd`**를 실행합니다. 첫 실행에 AI 의존성이 설치되며 이후에는 웹·백엔드·AI가 같이 실행됩니다. 토큰이나 서버 주소를 각각 설정할 필요가 없습니다.

`sample-student@teumsae.test`로 로그인하면 동의 화면 없이 분석·챗봇·가상 상담을 시연할 수 있습니다. AI에는 내장 예시만 전송되고 가상 상담은 교사 요청함에만 등록됩니다. 파일을 만들지 않아도 AI 답변을 제외한 데모 기능은 이용할 수 있습니다.

### 역할별 확인 흐름

- 학생: 커뮤니티 배너의 **개인 기록장 열기** 또는 상단 **기록장**을 누릅니다. 달력에서 날짜를 고르면 왼쪽 위 달력 아이콘 옆에 기분 선택이 열립니다. 기분·일지는 자동 저장되고, 그림은 **그림 저장**을 누르면 저장됩니다. 같은 화면에서 내가 본 글·쓴 글·댓글 단 글을 확인할 수 있습니다.
- 교사: **학급 대시보드**에서 담당 학급의 집계를 보고 **교사 요청함**에서 배정된 상담 요청을 처리합니다.
- 학교 운영자: **학생·교사 관리**의 **학생·교사 추가**에서 1회용 코드를 발급합니다. 초대받은 사람은 로그인 화면의 **학교 초대로 가입**에서 코드를 사용합니다. 학생·교사의 삭제와 학급 배정도 학교 범위 안에서 관리합니다.
- 전체 운영자: 학교와 학급을 등록하고 학교 운영자 초대 코드를 발급합니다. **별빛중학교 → 1학년 3반**을 선택하면 합성 학생의 7일 기분·문장·그림 점수 내역을 확인할 수 있습니다. 운영 데이터는 이 화면에 표시되지 않습니다.

## 소스에서 개발 실행

```powershell
# 터미널 1 (프로젝트 루트)
.\mvnw.cmd -f backend/pom.xml package
java -jar backend/target/teumsae-app.jar --spring.profiles.active=demo

# 터미널 2 (프로젝트 루트)
cd web
npm ci
npm run dev
```

Vite 기본 주소: `http://127.0.0.1:5173`, Spring 기본 주소: `127.0.0.1:8080`. FastAPI는 별도로 실행할 수 있습니다.

```powershell
cd ai
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
$env:AI_TOKEN = '<두 프로세스에 공통인 32자 이상 무작위 비밀>'
.venv/Scripts/python.exe app.py
```

Spring 프로세스에도 같은 `AI_TOKEN`과 `AI_URL=http://127.0.0.1:8001`을 설정합니다. FastAPI는 브라우저에서 직접 호출하지 않습니다. 그림·문장·대화의 `AI_PROVIDER_API_KEY`, URL과 모델 설정은 [API 설정 문서](docs/API-SETUP.md)를 참고하세요. Vite 빌드 결과는 `web/dist`, Flyway 스키마는 `backend/src/main/resources/db/migration`, 계약은 `docs/openapi-public.json`, `docs/openapi-internal.json`입니다. 공개 계약은 핵심 입출력과 라우트를 정의하며 일부 관리/목록 응답은 범용 객체로 문서화했습니다.

## 외부 API 키 발급과 등록

데모 실행에 외부 키는 필요 없습니다. 운영 환경의 자격 증명은 [발급·등록 가이드](docs/API-SETUP.md)를 참고하세요.

## 운영 구성 점검

- PostgreSQL: 운영에서는 `production` 프로필을 사용합니다. 최초 전체 운영자를 생성할 때 `BOOTSTRAP_PLATFORM_EMAIL`과 `BOOTSTRAP_PLATFORM_PASSWORD`를 서버 환경에 주입하고, 생성 후 초기 비밀번호 설정을 제거합니다. 이미 학교가 등록된 DB에도 고유한 이메일로 최초 전체 운영자를 만들 수 있습니다.
- 웹: `npm run build` 후 `Caddyfile`의 `TEUMSAE_DOMAIN`, `WEB_DIST`를 지정해 같은 HTTPS 출처에서 제공합니다. 로그인에는 이메일과 비밀번호를 사용합니다. 비밀번호 변경과 계정 해지는 기존 세션을 무효화합니다.
- 그림: `DRAWING_S3_BUCKET`을 설정하면 바이트는 비공개 S3 호환 저장소에 저장됩니다. 사용자에게는 오브젝트 URL이 아닌 권한 검사 API만 제공합니다. 버킷의 퍼블릭 액세스 차단, 암호화, IAM, 삭제·이전 버전 수명 주기를 확인하세요. 미설정 시 개발 편의상 DB에 저장합니다. 보관 기간 경과 후 일지·요약·그림과 만료된 채팅 데이터를 정리합니다. 상담 기록과 게시판 등 다른 자료는 학교 보존 정책과 연동해 별도로 결정해야 합니다.
- 개인정보: 학교 담당자가 열람 요청을 등록·처리하는 흐름을 제공합니다. 완료된 열람 요청은 본인만 JSON으로 내려받을 수 있습니다. 그림 파일은 JSON에 삽입하지 않고 로그인한 본인만 열 수 있는 API 경로로 안내합니다. 삭제 요청이 승인되면 DB와 그림 삭제 작업에 반영합니다. 백업 복원 전 최신 `deletion_ledger`의 `member_id`를 UUID 한 줄씩 별도 보관하고, 격리된 복원 환경에서 `DELETION_LEDGER_RESTORE_FILE`을 지정한 상태로 삭제를 재적용한 뒤 외부 접근을 여세요. 실운영 복원 리허설과 오브젝트 버전 삭제 정책을 별도로 검증해야 합니다.
- 상담 알림: 앱 내 알림과 SMTP 발송 작업을 지원합니다. SMTP 메일에는 상담 문장이나 학생 이름을 넣지 않습니다. 외부 메일 계정 복구에는 SMTP 설정이 필요합니다.
- 학급 통계: 하루 참여 10명 미만 또는 한 기분의 응답이 1~2명인 경우 세부 값과 인원은 노출하지 않습니다. 교사는 확인 가능한 학급 집계만 볼 수 있습니다.
- 학교 승인: 규칙의 민감도·오탐, 고지 및 동의 요건, 실제 도움 연락처와 운영 시간, 교사 응답·보호 절차를 학교 담당자가 먼저 확인하세요. 이 앱은 응급 대응이나 진단을 대신하지 않습니다.

## 공공 통계와 모델

학교 운영 화면에서 공식 공개 집계를 등록할 수 있습니다. KOSIS와 CSV 입력 형식, 선택적인 분석 모듈 설정은 [개발 설정 문서](docs/DATA-AND-AI.md)를 참고하세요. 데모의 공개 통계와 점수 예시는 합성 데이터입니다.

## 그림·문장 분석과 채점

[분석 및 채점 안내](docs/ANALYSIS-SCORING.md)에 합성 계정, 동의 및 그림 제외·재시도, 모델 연결 방법과 테스트를 정리했습니다.

## 검증 재현

- `mvn -f backend/pom.xml test` — 시간 경계, 학급 계산 규칙, 외부 데이터 응답 검증.
- `npm run build` (`web` 폴더) — TypeScript와 Vite 프로덕션 빌드.
- `python -m unittest -v` (`ai` 폴더) — 공통 AI 제공자 설정 및 내부 API 계약(외부 호출은 모의 응답).
- **새로운 데모 서버에서** `$env:TEST_URL='http://127.0.0.1:8080'; node scripts/smoke.mjs` — 테스트용 H2 DB를 변경하므로 사용 중인 데모 계정/운영 서비스에서 실행하지 마세요.
- 실제 PostgreSQL, S3, SMTP, KOSIS, 외부 AI 제공자은 키·데이터·인프라가 필요한 별도 운영 검증 대상입니다. `docs/VERIFICATION.md`에 이 패키지의 실제 확인 범위를 기록했습니다.
