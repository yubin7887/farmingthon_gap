# API 키 발급·등록 순서

**로컬 데모에는 API 키가 필요 없습니다.** 일반 학생·교사·운영 기능, CSV 등록, 도움 안내, 외부 AI를 쓰지 않는 대화 초안을 확인할 수 있습니다. 외부 연결을 쓸 기능의 자격 증명만 아래 순서로 준비하세요.

| 기능 | 어디서 발급하거나 설정하는가 | 등록 대상 |
|---|---|---|
| KOSIS 공개통계 동기화 | [KOSIS 공유서비스](https://kosis.kr/openapi/index/index.jsp) 회원가입·로그인 → **활용신청 → OPEN API 인증키 신청** → 발급된 키 확인. 필요한 경우 서비스의 어플리케이션 등록도 완료 | Spring: `KOSIS_API_KEY`, 조회표별 `KOSIS_…_SPEC` |
| 나이스 학사일정 | [나이스 교육정보 개방 포털](https://open.neis.go.kr/portal/mainPage.do) 회원가입·로그인 → 인증키 신청/관리(OPEN API)에서 키 발급. 개방 목록의 **학사일정**과 **학교기본정보**에서 API 설명 및 코드를 확인 | Spring: `NEIS_API_KEY`. 운영 화면에서 학교별 `ATPT_OFCDC_SC_CODE`, `SD_SCHUL_CODE` 입력 |
| SMTP 이메일·비밀번호 재설정 | 학교 메일 관리자에게 서비스 발신 계정과 SMTP 접속정보를 받거나, 예로 [AWS SES](https://docs.aws.amazon.com/ses/latest/dg/send-email-smtp.html)에서 발신 주소/도메인 검증 → 해당 리전에서 SMTP 자격 증명 생성. 샌드박스는 수신자 검증 또는 프로덕션 액세스 필요 | Spring: `SPRING_MAIL_HOST`, `SPRING_MAIL_PORT=587`, `SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD`, `SMTP_FROM` |
| 비공개 그림 저장소 | [AWS S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/creating-bucket.html) 또는 S3 호환 스토리지에서 버킷 생성 → 공개 차단·암호화 → 전용 역할/서비스 계정에 `drawings/*`의 `GetObject`,`PutObject`,`DeleteObject`만 허용. 버전 관리 사용 시 이전 버전 삭제/수명 주기 설정 | Spring: `DRAWING_S3_BUCKET`, `AWS_REGION`, 필요 시 `DRAWING_S3_ENDPOINT`; 역할 자격증명 또는 `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` |
| Spring → FastAPI | 발급 사이트 없음. 로컬에서 무작위 공유 비밀 생성 | 두 프로세스: 동일한 `AI_TOKEN`; Spring만 `AI_URL` |
| 그림·문장 분석 및 틈새 대화 | 이용 조건과 데이터 처리 정책을 확인한 멀티모달 Chat Completions 호환 제공자에서 발급 | FastAPI: `AI_PROVIDER_API_KEY`, `AI_PROVIDER_CHAT_COMPLETIONS_URL`, `AI_PROVIDER_MODEL`. Spring: `AI_PROVIDER_NOTICE` |

DataZoom과 Wee 기관 검색은 [DataZoom](https://datazoom.kfsp.or.kr/main.do)·[Wee 기관찾기](https://www.wee.go.kr/center?menuId=MENU002100100000000)를 참고해 학교 담당자가 확인합니다. 현재 프로젝트는 두 사이트에서 자동 수집하지 않으며, 별도 키 등록도 없습니다. 정서·행동특성검사 공개표는 CSV 등록이라 키가 없습니다.

## 그림·문장 분석과 틈새 챗봇에 같은 외부 AI 연결

이 경로는 **학교가 학생 이용과 학생 데이터 처리를 승인한** 멀티모달 Chat Completions 호환 배포에 연결합니다. 제공자는 PNG `image_url` 데이터, JSON 응답 형식과 `max_completion_tokens`를 지원해야 합니다. 학교가 승인한 엔드포인트와 모델을 한 번 설정하면 이후에는 API 키만 교체하면 됩니다.

**FastAPI를 띄울 터미널 또는 배포 Secret에 설정** (아래 `Read-Host -MaskInput`은 PowerShell 7):

```powershell
$env:AI_TOKEN = Read-Host 'Spring과 공유하는 내부 비밀(32자 이상)' -MaskInput
$env:AI_PROVIDER_CHAT_COMPLETIONS_URL = '<학교 승인 HTTPS 전체 Chat Completions URL>'
$env:AI_PROVIDER_MODEL = '<해당 배포의 멀티모달 모델 ID>'
$env:AI_PROVIDER_API_KEY = Read-Host '외부 AI API 키' -MaskInput
python ai/app.py
```

**Spring 프로세스**에는 같은 `AI_TOKEN`과 `AI_URL=http://127.0.0.1:8001`(별도 호스트라면 내부 주소), `AI_PROVIDER_NOTICE`(공급자·모델·전송 항목·목적·보관·철회 방법이 담긴 승인 고지)를 설정하고 이 브랜치 소스로 빌드한 서버를 실행합니다. 외부 API 키는 Spring이나 웹에 넣지 않습니다. 키나 서버 설정이 없으면 분석은 사용 불가 상태가 되고, 대화는 안전 안내를 계속 제공하지만 AI 답변을 생성하지 않습니다. 가상학급 시연에는 위의 서버별 환경 변수 대신 아래의 실행기 설정 파일을 사용하세요.

학생은 **개인정보 설정**에서 그림, 일지, 본인이 작성한 게시글·댓글, 외부 AI 대화 전송에 각각 동의할 수 있습니다. 그림은 **그림 저장** 후, 문장은 기존 저장·게시 절차 후 분석 큐로 들어갑니다. 다른 사람의 글, 조회나 공감 내역은 외부로 보내지 않습니다. 기존 로컬 분석 동의는 외부 전송 동의로 승계되지 않으며, 제공자·모델·처리 조건이 바뀌면 `AI_PROVIDER_NOTICE`도 갱신해 새 동의를 받아야 합니다.

외부 AI는 문장과 그림에 대해 관찰된 단서에만 0/1점을 제안합니다. 그림 점수는 그림 속 장면의 점수이지 학생의 위험 점수가 아니며, 운영 집계 반영용 `DRAWING_SCORING`은 기본값 `false`를 유지하세요. 대화 중 안전 안내는 외부 AI 연결이 없어도 동작합니다. 교사 알림은 학생이 교사와 보낼 문장을 직접 정하고 **동의하고 보내기**를 눌렀을 때만 전송됩니다.

### 가상학급에서 시연하기

`demo/ai.example.json`을 **`demo/ai.local.json`**으로 복사한 뒤 `url`, `model`, `apiKey`를 채우고 `START-DEMO.cmd`를 실행하세요. Python이 PATH에 있으면 실행기가 AI 서버를 함께 띄우고 서버 간 연결 설정도 자동으로 생성합니다. `sample-student@teumsae.test`로 로그인하면 분석·대화·상담 연결에 동의 화면이 나오지 않습니다. `그림 저장`, 일지 저장, 게시글·댓글 게시, 메시지 전송은 기능을 작동시키지만 외부 AI에는 입력 원본 대신 코드에 내장된 예시 그림과 문장만 전송됩니다. 상담 요청은 `sample-teacher@teumsae.test`의 가상 요청함에 고정 문구로만 등록되며 알림과 이메일은 전송되지 않습니다.

## 1. 안전하게 서버에 넣기

`.env.example`은 이름 예시이고 자바·파이썬이 `.env` 파일을 자동으로 읽지 않습니다. PowerShell에서 값을 설정한 뒤 **같은 터미널**에서 프로세스를 시작하거나 배포 서비스의 Secret/환경 변수 기능을 쓰세요. `web/`, `VITE_*`, GitHub 커밋, 채팅에 키를 넣으면 안 됩니다. 같은 예시는 값을 화면에 표시하지 않고 현재 프로세스 환경에만 주입합니다.

```powershell
# PowerShell 7: 실제 발급값은 묻는 곳에 직접 붙여넣고 Enter
$env:KOSIS_API_KEY = Read-Host 'KOSIS 인증키' -MaskInput
$env:NEIS_API_KEY = Read-Host '나이스 인증키' -MaskInput
$env:KOSIS_DT_1B34E11_SPEC = Get-Content .\config\kosis-death.json -Raw -Encoding utf8
# 필요한 나머지 표에 대해 _SPEC을 설정한 뒤 서버 실행
java -jar backend/target/teumsae-app.jar --spring.profiles.active=production
```

내부 공유 비밀은 다음 명령으로 생성하고 서버의 비밀 저장소에 저장하세요.

```powershell
node -p "require('node:crypto').randomBytes(32).toString('base64')"
```

여러 프로세스에 `AI_TOKEN`을 넣을 때 같은 값이 필요합니다. `AI_PROVIDER_NOTICE`에는 제공자, 전송 항목, 목적, 보관 기간과 철회 절차 등 학교가 승인한 고지를 넣으세요. 제공자 또는 고지 내용이 바뀌면 학생에게 다시 동의를 받아야 합니다. 미설정이면 학생 메시지를 외부 생성형 제공자에 보내지 않습니다.

## 2. KOSIS 표 설정

1. [공식 개발 가이드](https://kosis.kr/openapi/devGuide/devGuide_0201List.do)의 **통계표선택(URL 생성)** 방식으로 표를 선택합니다. **자료등록 URL** 방식이 아닙니다. 기관/표 ID는 `docs/DATA-AND-AI.md`의 표를 사용하세요.
2. 연간 자료·대상·항목·지역을 고르고, 조회 기간과 분류 코드(`objL1` 등), 항목 코드 `itmId`를 반드시 직접 대조하세요. 사망률의 경우 15~19세·남녀 계·인구 10만 명당이며, 인력은 동일 기관 범위·인구 10만 명당입니다. 보고서 공통 기준 연도에는 전국 사망률 연속 3개년과 전국 인력 해당 연도가 모두 필요합니다.
3. URL에서 **키를 빼고** 코드만 `query`에 복사합니다. 시험 응답에서 `ITM_ID`, `UNIT_NM`, 지역의 `C1`…`C8` 매핑, 그 외 고정 분류를 확인해 `outputItem`, `outputUnit`, `regionField`, `regions`, `fixed`를 적습니다. 응답에 있는 고정 분류 코드가 하나라도 불일치하면 게시하지 않습니다. 예시는 `docs/DATA-AND-AI.md`를 보세요.
4. 학교 운영 → **통계 등록 → KOSIS 동기화**에서 표를 선택합니다. `SUCCEEDED`와 행 수를 확인하고, 교사 → 공개 통계에서 출처·연도·0/결측 상태를 대조하세요. 실패 시 이전 게시본 유지, 공식 공개 집계 CSV로 대체 가능합니다. 게시 범위는 해당 학교입니다.

## 3. 나이스 학교 설정

1. [학사일정 공공데이터 안내](https://www.data.go.kr/data/15137088/openapi.do)와 [나이스 포털](https://open.neis.go.kr/portal/mainPage.do)에서 **학사일정** 및 **학교기본정보**를 확인합니다.
2. 학교기본정보에서 학교를 검색해 `ATPT_OFCDC_SC_CODE`(예 `B10`)와 `SD_SCHUL_CODE`(7자리)를 확인합니다. 이름만 같은 다른 학교를 선택하지 않도록 지역·학교 주소를 함께 확인하세요.
3. Spring에 `NEIS_API_KEY`를 설정해 재시작한 뒤 **학교 운영 → 학교·지원 설정**에 두 코드를 입력합니다. **교사 대시보드 → 학교 학사일정**에서 월을 조회하고 공개 자료와 대조하세요. `NOT_CONFIGURED`, `UNAVAILABLE`, 공개 일정 0건은 다른 상태입니다.

## 4. 운영 연결 확인

- SMTP: 학교 소유 테스트 주소로 **계정 복구 코드**와 **내용을 포함하지 않은 상담 알림** 두 경로를 확인하세요.
- 그림: 학교가 허가한 시험 계정으로 **저장 → 소유자 조회 → 삭제**를 시험하고, S3 콘솔에서 다른 사용자가 읽을 수 없는지와 삭제 큐가 처리됐는지 확인하세요. AWS IAM 역할을 사용하면 장기 키 대신 공급자 기본 체인을 쓸 수 있습니다.
- AI: 승인된 가짜 입력으로 내부 AI 서비스 응답을 확인하고, 승인된 제공자 연결 전 **동의하지 않음 → 미전송 / 동의 후 테스트 / 철회 → 미전송**을 재검증하세요. 제공자가 장애여도 도움 안내·상담 전송은 별개입니다.
- 인프라: PostgreSQL 접속 비밀번호와 최초 운영자 비밀번호는 프로젝트에서 생성·발급받는 개인 API 키가 아닙니다. DB·운영 환경에서 고유 값으로 설정하세요.
