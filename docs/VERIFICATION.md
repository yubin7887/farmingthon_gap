# 기능 수정 검증 결과

| 항목 | 결과 |
|---|---|
| 프론트 빌드 / 디자인 | TypeScript + Vite 빌드 통과. `web/src/style.css`, 공용 UI(`web/src/ui.tsx`), `web/index.html` 변경 없음. 기존 컴포넌트에 기능 탭·폼·상태만 연결 |
| Spring Boot | Maven 패키징, JUnit 6개 통과: 시간/안전·TOTP·학급 기준, KOSIS/나이스 입력 계약과 인용문 검증 |
| FastAPI | Python 4개 통과: CLIP 수치 기준, 내부 계약, 키 미설정 시 외부 미연결, 잘못된 입력 값 비노출 |
| H2와 실제 PostgreSQL 17.12 | Flyway V1~V4 및 두 DB 모두 HTTP 회귀 테스트 통과. 로그인·CSRF·MFA·보호자 승인, 동시 기분 판정·기록·그림·게시판, 대화 재개/로컬 초안/도움, 상담 동일 ID 재시도·상태 이력, 타교/타계정 데이터 차단, 학교별 CSV 게시와 실패 후 유지, 실제 0, 개인정보 승인 후 내보내기, 나이스 설정, 로그아웃 |
| 로컬 Chrome | 학생·교사 분리 브라우저에서 기분 저장 후 새로고침, 대화 재개, 요약을 상담 초안으로 전달, 서버 저장 후 응답 유실을 흉내 낸 상황에서 동일 요청 재시도, 교사 확인, 로그아웃 통과 |
| 외부 데이터 | 나이스 공개 샘플 응답의 학교·행사·날짜 필드를 확인. 발급 키로 학교 일정 전체 조회 또는 KOSIS 실데이터 동기화는 미검증 |
| 모델·운영 서비스 | S3 실제 버킷, SMTP 실제 발송, 승인된 외부 AI, KoBERT 헤드 학습/가중치, CLIP 실추론/보정은 자격 증명과 정식 모델 데이터가 필요하며 미검증. DataZoom·Wee는 담당자 확인 방식 |

## 재현

- Windows: `START-DEMO.cmd` (기본 4173). 소스 ZIP은 첫 빌드에 인터넷 필요; 검증용 바이너리 ZIP은 Java 21·Node 22 이상이면 빌드 없이 실행.
- Java: `mvnw.cmd -f backend/pom.xml verify` / Python: `cd ai; python -m unittest -v` / 프론트: `npm --prefix web ci; npm --prefix web run build`.
- HTTP: **새로 시작한 데모 인스턴스**를 대상으로 `TEST_URL`을 주소로 설정하고 `node scripts/smoke.mjs`. 해당 계정과 샘플 데이터를 변경합니다. 운영 데이터에 실행하지 마세요.
- PostgreSQL: 격리된 테스트 DB를 만들고 `DEMO_DB`(JDBC URL), `DEMO_DB_USER`, `DEMO_DB_PASSWORD`로 데모 서버를 시작해 같은 HTTP 검증을 실행합니다. `demo` 프로필은 운영과 절대 공유하지 마세요.
- Chrome: Node용 `playwright-core`를 테스트 환경에 설치하고, 필요한 경우 `PLAYWRIGHT_MODULE`에 설치된 모듈의 `index.mjs` 경로, `CHROME_EXECUTABLE_PATH`에 테스트 브라우저 경로를 지정해서 `node scripts/browser-smoke.mjs`를 다른 새 데모에 실행합니다.

실학생 운영 전에는 학교 승인과 실제 비밀 관리, 장애·복구, 보존 정책, 오탐·누락을 검증하세요. 도움 안내는 응급 대응이나 진단을 대신하지 않습니다.
