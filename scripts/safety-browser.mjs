import assert from 'node:assert/strict';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright-core');
const base=process.env.TEST_URL??'http://127.0.0.1:4173';
const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE_PATH,headless:true});
const test=await browser.newPage({viewport:{width:1280,height:900}}),student=await browser.newPage({viewport:{width:1280,height:900}}),teacher=await browser.newPage({viewport:{width:1280,height:900}});
async function ready(){const limit=Date.now()+45000;while(Date.now()<limit){try{if((await fetch(base+'/api/v1/help/resources',{signal:AbortSignal.timeout(1500)})).ok)return;}catch{}await new Promise(resolve=>setTimeout(resolve,500));}throw new Error('Demo not ready');}
async function login(page,email,staff=false){await page.goto(base);await page.getByLabel('이메일').fill(email);await page.getByLabel('비밀번호').fill('Teumsae-demo!');await page.getByRole('button',{name:'로그인',exact:true}).click();if(staff){
 const otp=execFileSync(process.execPath,[fileURLToPath(new URL('./demo-totp.mjs',import.meta.url))],{encoding:'utf8'}).trim();await page.getByLabel('인증 앱 6자리 코드').fill(otp);await page.getByRole('button',{name:'인증하기'}).click();}}
try{
 await ready();await login(test,'test-operator@teumsae.test',true);await test.getByRole('heading',{name:'합성 데이터 점수 검증'}).waitFor();await test.getByRole('heading',{name:'합성 학생 7일 점수'}).waitFor();
 await test.getByLabel('학급 필터').selectOption({label:'합성 C · 우선 확인'});
 assert.equal(await test.getByRole('table').nth(1).getByRole('row').count(),13);
 await login(student,'fixture-priority-0@teumsae.test');const offer=student.getByRole('region',{name:'나에게만 보이는 상담 제안'});await offer.waitFor();
 const mood=student.getByRole('dialog',{name:'오늘 기분은 어때요?'});await mood.waitFor({timeout:3000}).catch(()=>{});if(await mood.isVisible())await mood.getByRole('button',{name:'건너뛰기'}).click();
 await student.getByRole('button',{name:'틈새와 틈새대화',exact:true}).click();
 await student.getByText('외부 AI 미설정 · 기본 안내 모드',{exact:true}).waitFor();
 await student.getByRole('button',{name:'대화창 접기',exact:true}).click();
 await offer.getByRole('link',{name:'상담 알아보기'}).click();await student.getByRole('button',{name:'직접 상담 요청'}).click();
 await student.getByLabel('받는 선생님').selectOption({label:'합성 담당 교사'});await student.getByLabel('보낼 문장').fill('브라우저 안전 검증 요청');
 await student.getByRole('checkbox',{name:'가능한 시간에 빠르게 확인해 주세요.'}).check();await student.getByRole('button',{name:'다음: 내용 확인'}).click();
 await student.getByRole('checkbox',{name:'안내를 확인했고 이 내용의 전송에 동의해요.'}).check();await student.getByRole('button',{name:'동의하고 보내기'}).click();await student.getByText('브라우저 안전 검증 요청',{exact:true}).waitFor();
 await login(teacher,'test-teacher@teumsae.test',true);await teacher.locator('nav').getByRole('link',{name:'교사 요청함'}).click();await teacher.getByRole('heading',{name:'위험 상황·상담 요청'}).waitFor();
 const request=teacher.locator('article.request').filter({hasText:'브라우저 안전 검증 요청'});await request.getByText('학생이 빠른 확인 요청',{exact:true}).waitFor();await request.getByRole('button',{name:'교사 확인로 변경'}).click();await request.getByText('교사 확인',{exact:true}).waitFor();
 await student.reload();await student.getByText('교사 확인',{exact:true}).waitFor();console.log('PASS: demo dashboard, private offer, explicit priority and consent, teacher confirmation in Chrome');
}finally{await browser.close();}
