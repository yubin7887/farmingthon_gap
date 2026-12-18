# 틈새 — 마음이 쉬어가는 곳

학교 익명 커뮤니티, 개인 기록장, AI 대화와 학생이 직접 동의하는 상담 요청을 제공하는 한국어 웹앱입니다. React/TypeScript/Vite/TanStack Query, Spring Boot/Security/Flyway, Python/FastAPI로 구성했습니다.

## Windows에서 바로 실행하기

1. GitHub에서 **Code → Download ZIP**을 선택하고 ZIP을 모두 압축 해제합니다. **Java 21**과 **Node.js 22 이상**이 PATH에 있어야 합니다.
2. `START-DEMO.cmd`를 더블클릭합니다. GitHub 소스는 첫 실행에 인터넷으로 npm/Maven 패키지를 받아 프론트·백엔드를 **현재 소스에서** 빌드합니다. 빌드된 배포 ZIP은 별도 설치 단계 없이 바로 시작합니다.
3. 브라우저에서 `http://127.0.0.1:4173`을 엽니다. 처음 Java 서버가 뜨는 데 몇 초 걸립니다. 종료하려면 터미널에서 `Ctrl+C`를 누릅니다.

| 역할 | 이메일 |
|---|---|
| 학생 | `student@teumsae.test` |
| 교사 | `teacher@teumsae.test` |
| 학교 운영자 | `admin@teumsae.test` |

공통 비밀번호: `Teumsae-demo!`. 교사·학교 운영자는 **다른 터미널에서 `node scripts/demo-totp.mjs`**를 실행해 표시된 코드를 입력합니다. 같은 30초 구간의 코드는 같은 계정에 재사용할 수 없습니다. 학생 가입용 일회 초대: `TEUMSAE-STUDENT`.

데모는 H2 메모리 DB와 합성 예시를 쓰고, 종료하면 기록이 사라집니다. **실제 학생 정보는 데모에 입력하지 마세요.** 인터넷에 노출하지 마세요. 데모 설정에는 테스트 계정, 공유 TOTP 예시 키, HTTP 로컬 전용 쿠키가 있습니다. AI가 미설정이면 기본 도움 문구와 최근 입력을 모은 로컬 요약 초안을 제공합니다. 상담 요청은 데모 교사 요청함에만 저장됩니다. 외부 메일이나 모델 호출은 하지 않습니다.

### 3분 확인 흐름

- 학생: 커뮤니티 배너의 **개인 기록장 열기** 또는 상단 **기록장**을 누릅니다. 달력에서 날짜를 고르면 왼쪽 위 달력 아이콘 옆에 기분 선택이 열립니다. 기분·그림·일지의 변경은 자동 저장되며, 같은 화면에서 내가 본 글·쓴 글·댓글 단 글을 확인할 수 있습니다.
- 교사: 다른 브라우저 프로필에서 로그인 → 교사 요청함(위험 상황·상담 요청) → 학생이 자발적으로 보낸 요청을 확인하고 보호 절차에 따라 후속 조치합니다. 학교 집계는 별도 화면이며, 개인 일지·그림·AI 해석·개인 점수는 확인할 수 없습니다.
- 대화/개인정보: 학생 화면 오른쪽 아래의 새 캐릭터 버튼을 누르면 페이지를 이동하지 않고 **틈새와 틈새대화** 창이 열립니다. 창을 접거나 새로고침한 뒤 다시 열면 진행 중인 대화를 이어갈 수 있습니다. **요약하기**에서 초안을 수정해 기록장에 저장하거나 상담 요청을 작성할 수 있습니다. 상단 프로필에는 내 설정과 서비스 이용 가이드가 있습니다. 긴급 연락처는 로그인 전에도 열 수 있습니다.

## 학생 안전 흐름과 테스트 운영자

[검증 시나리오와 합성 계정 안내](docs/SAFETY-TEST.md)를 참고하세요. Windows에서 `START-SAFETY-TEST.cmd` 또는 `node scripts/demo.mjs --safety-test`를 실행하면 키 없이 합성 학급과 점수 검증 화면을 확인할 수 있습니다. 일반 데모나 운영에서는 해당 계정과 API가 생성되지 않습니다.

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

Spring 프로세스에도 같은 `AI_TOKEN`과 `AI_URL=http://127.0.0.1:8001`을 설정합니다. FastAPI는 브라우저에서 직접 호출하지 않습니다. Vite 빌드 결과는 `web/dist`, Flyway 스키마는 `backend/src/main/resources/db/migration`, 계약은 `docs/openapi-public.json`, `docs/openapi-internal.json`입니다. 공개 계약은 핵심 입출력과 라우트를 정의하며 일부 관리/목록 응답은 범용 객체로 문서화했습니다.

## 외부 API 키 발급과 등록

데모 실행에 외부 키는 필요 없습니다. 학생용 대화에는 Google AI Studio 키를 연결하지 않습니다. 성인 개발자가 기존 키를 확인하는 명령과 학교가 승인한 학생용 대화 제공자 설정은 [발급·등록 가이드](docs/API-SETUP.md#틈새와-틈새대화--gemini-연결-진단)에서 확인하세요. KOSIS·나이스·SMTP·S3 등록 방법도 같은 문서에 있습니다.

## 운영 구성 점검

- PostgreSQL: `compose.yaml`은 로컬 DB 구성 예시입니다. 운영에서는 TLS, 사설망, 백업, 최소 DB 권한을 별도 구성하고 `demo`가 아닌 `production` 프로필을 사용하세요. `.env.example`은 변수 이름 예시이며 Spring에 자동 적용되지 않습니다. 최초 빈 DB에서 `BOOTSTRAP_*`와 `TOTP_ENCRYPTION_KEY`를 주입해 운영자를 생성하고, 완료 후 초기 비밀번호 설정 값을 제거합니다. 추가 학교 프로비저닝은 별도 운영 절차가 필요합니다.
- 웹: `npm run build` 후 `Caddyfile`의 `TEUMSAE_DOMAIN`, `WEB_DIST`를 지정해 HTTPS 동일 출처로 제공합니다. 교사·학교 운영자는 TOTP가 필요합니다. 비밀번호 변경/해지는 기존 세션의 인증 버전을 무효화합니다. 배포 시 신뢰할 수 있는 프록시 경계와 추가 공유 호출 제한을 별도로 적용하세요.
- 그림: `DRAWING_S3_BUCKET`을 설정하면 바이트는 비공개 S3 호환 저장소에 저장됩니다. 사용자에게는 오브젝트 URL이 아닌 권한 검사 API만 제공합니다. 버킷의 퍼블릭 액세스 차단, 암호화, IAM, 삭제·이전 버전 수명 주기를 확인하세요. 미설정 시 개발 편의상 DB에 저장합니다. 보관 기간 경과 후 일지·요약·그림과 만료된 채팅 데이터를 정리합니다. 상담 기록과 게시판 등 다른 자료는 학교 보존 정책과 연동해 별도로 결정해야 합니다.
- 개인정보: 학교 담당자가 열람 요청을 등록·처리하는 흐름을 제공합니다. 완료된 열람 요청은 본인만 JSON으로 내려받을 수 있습니다. 그림 파일은 JSON에 삽입하지 않고 로그인한 본인만 열 수 있는 API 경로로 안내합니다. 삭제 요청이 승인되면 DB와 그림 삭제 작업에 반영합니다. 백업 복원 전 최신 `deletion_ledger`의 `member_id`를 UUID 한 줄씩 별도 보관하고, 격리된 복원 환경에서 `DELETION_LEDGER_RESTORE_FILE`을 지정한 상태로 삭제를 재적용한 뒤 외부 접근을 여세요. 실운영 복원 리허설과 오브젝트 버전 삭제 정책을 별도로 검증해야 합니다.
- 상담 알림: 앱 내 알림과 SMTP 발송 작업을 지원합니다. SMTP 메일에는 상담 문장이나 학생 이름을 넣지 않습니다. 외부 메일 계정 복구에는 SMTP 설정이 필요합니다.
- 학급 통계: 하루 참여 10명 미만 또는 한 기분의 응답이 1~2명인 경우 세부 값과 인원은 노출하지 않습니다. 교사는 확인 가능한 학급 집계만 볼 수 있습니다.
- 학교 승인: 규칙의 민감도·오탐, 고지 및 동의 요건, 실제 도움 연락처와 운영 시간, 교사 응답·보호 절차를 학교 담당자가 먼저 확인하세요. 이 앱은 응급 대응이나 진단을 대신하지 않습니다.

## 공공 통계와 모델

- 운영 화면의 CSV 업로드는 승인한 출처의 공개 집계만 받습니다. 표별 입력 형식은 `docs/DATA-AND-AI.md`를 참고하세요. 데모에는 공식 통계 실측치가 기본으로 들어 있지 않습니다.
- 학교 운영 화면에 나이스 교육청·학교 코드가 있고 서버 키가 있으면 교사 화면에서 나이스 월별 학사일정을 조회할 수 있습니다. DataZoom과 Wee는 외부 링크/학교 확인 자료를 사용합니다.
- 게시글·댓글 감정 분류 데모는 공개 학습 완료 모델 [jeongyoonhuh/kobert-emotion-6class](https://huggingface.co/jeongyoonhuh/kobert-emotion-6class)를 로컬에 내려받아 사용합니다. KoBERT 그대로이며 추가 학습과 외부 API 키가 필요 없습니다. 합성 입력 전용이며 실제 위기 탐지용 헤드와 분리합니다.
- 위기 문맥 분류는 기존대로 `skt/kobert-base-v1`+공식 토크나이저와 승인된 로컬 헤드(`KOBERT_APPROVED_HEAD`)를 요구합니다. 승인된 학습 데이터 및 평가 없이는 비활성 상태를 유지하세요.
- CLIP RN50 추론 코드와 정책 규칙 테스트가 포함됩니다. 그림 점수는 기본 OFF입니다. 실모델 다운로드·합성 그림 보정은 별도 작업입니다.
- Gemini 평가 스크립트는 성인 전용 별도 환경에서 고정 합성 문장에만 사용합니다. 실제 학생용 서버는 심사 완료한 제공자 설정이 없으면 항상 기본 도움 문구를 반환합니다. Gemini 평가를 실서비스에 연결하지 마세요.

### KoBERT 감정 분류 데모 켜기 (Windows PowerShell)

위의 FastAPI 가상환경 및 공통 `AI_TOKEN`을 준비한 뒤, 프로젝트 루트에서 실행합니다.

```powershell
cd ai
.venv/Scripts/python.exe -m pip install -r requirements-emotion.txt
.venv/Scripts/python.exe kobert_emotion.py
$env:KOBERT_EMOTION_ENABLED = "1"
.venv/Scripts/python.exe app.py
```

`kobert_emotion.py` 실행은 모델(약 369MB)을 최초 다운로드하고 합성 문장으로 로컬 추론을 검증합니다. 재실행 때는 다운로드 캐시를 사용합니다. 실행 중 학생 글을 외부 모델 서비스에 보내지 않습니다. 이 기능에 `KOBERT_APPROVED_HEAD`는 필요하지 않습니다. Spring도 같은 `AI_TOKEN`, `AI_URL=http://127.0.0.1:8001` 및 `demo` 프로필로 시작합니다.

본인 게시글·댓글에 대한 분석 동의 후 `POST /api/v1/posts/{postId}/emotion-analysis` 또는 `POST /api/v1/posts/{postId}/comments/{commentId}/emotion-analysis`로 호출할 수 있습니다(기존 세션·CSRF 헤더 필요). 프론트 UI는 아직 연결하지 않았습니다. 응답은 `READY`(6종 감정 및 모델 점수), `UNCERTAIN`, `UNAVAILABLE` 중 하나입니다. 실제 학생 데이터로 사용하지 마세요. 위험도 스코어링, 교사 알림, 저장에는 사용하지 않습니다.

## 검증 재현

- `mvn -f backend/pom.xml test` — 안전 문맥, 시간 경계, 학급 기준, TOTP 기준 사례.
- `npm run build` (`web` 폴더) — TypeScript와 Vite 프로덕션 빌드.
- `python -m unittest -v` (`ai` 폴더) — CLIP 정책, KoBERT 감정 분류 결과 처리 및 내부 계약(모델 추론은 모의 테스트).
- **새로운 데모 서버에서** `$env:TEST_URL='http://127.0.0.1:8080'; node scripts/smoke.mjs` — 테스트용 H2 DB를 변경하므로 사용 중인 데모 계정/운영 서비스에서 실행하지 마세요.
- 실제 PostgreSQL, S3, SMTP, KOSIS, KoBERT 체크포인트, CLIP 가중치, 외부 생성 모델은 키·데이터·인프라가 필요한 별도 운영 검증 대상입니다. `docs/VERIFICATION.md`에 이 패키지의 실제 확인 범위를 기록했습니다.
