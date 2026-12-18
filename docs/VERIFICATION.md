# 검증 방법

## 로컬 데모

`START-DEMO.cmd`를 실행한 뒤 README의 역할별 데모 계정으로 접속합니다. 별빛중학교의 5개 학급과 60명은 합성 데이터입니다. 실행 스크립트는 메모리 DB를 사용합니다.

- Java: `mvnw.cmd -f backend/pom.xml verify`
- Python: `cd ai; python -m unittest -v`
- 프론트: `npm --prefix web ci; npm --prefix web run build`
- HTTP: 새 데모 주소를 `TEST_URL`로 설정하고 `node scripts/smoke.mjs`를 실행합니다. 일반 기능 회귀, 전체 운영자 학교·학급 등록, 학교 운영자 초대, 교사 학급 배정, 학생 등록·삭제, 역할과 학교 범위에 따른 조회 권한을 점검합니다.
- Chrome: 별도의 새 데모를 시작한 뒤 `node scripts/browser-smoke.mjs`를 실행합니다. `playwright-core`를 설치하고 모듈을 별도 경로에 두었다면 `PLAYWRIGHT_MODULE`에 `index.mjs` 경로를 지정합니다. 브라우저 바이너리는 `CHROME_EXECUTABLE_PATH`로 지정할 수 있습니다.

HTTP 및 브라우저 검증은 데모 계정과 샘플 데이터를 변경합니다.
