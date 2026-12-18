import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
// Install playwright-core separately and point this variable at its index.mjs, or install it with npm.
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright-core');
const base=process.env.TEST_URL??'http://127.0.0.1:4173';
const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE_PATH,headless:true});
const student=await browser.newPage({viewport:{width:1280,height:860}});
const teacher=await browser.newPage({viewport:{width:1100,height:800}});
const broken=[];for(const tab of [student,teacher])tab.on('pageerror',e=>broken.push(e.message));
const testText='브라우저 검증용 상담 요청입니다.';
async function login(page,name){await page.goto(base);await page.getByLabel('이메일').fill(name);await page.getByLabel('비밀번호').fill('Teumsae-demo!');await page.getByRole('button',{name:'로그인',exact:true}).click();}
async function waitReady(){const deadline=Date.now()+45000;while(Date.now()<deadline){try{if((await fetch(base+'/api/v1/help/resources',{signal:AbortSignal.timeout(2000)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}throw new Error('Demo did not start: '+base);}
try {
 await waitReady();
 await login(student,'student@teumsae.test');const mood=student.getByRole('dialog',{name:'오늘 기분은 어때요?'});
 await mood.getByRole('radio',{name:'기뻐요'}).check();await mood.getByRole('button',{name:'저장',exact:true}).click();await mood.waitFor({state:'hidden'});
 await student.reload();await student.getByRole('heading',{name:'익명 커뮤니티'}).waitFor();
 await student.getByText('기뻐요',{exact:true}).first().waitFor();assert.equal(await mood.count(),0);
 await student.getByRole('link',{name:'AI 대화',exact:true}).click();await student.getByRole('button',{name:'새 대화 시작'}).click();
 await student.getByLabel('메시지').fill('브라우저 검증용 대화입니다.');await student.getByRole('button',{name:'전송',exact:true}).click();const sentBubble=student.locator('.bubble.user').filter({hasText:'브라우저 검증용 대화입니다.'});await sentBubble.waitFor();
 await student.reload();await sentBubble.waitFor();await student.getByRole('button',{name:'요약하기'}).click();
 await student.getByRole('dialog').getByLabel('요약 초안').fill(testText);await student.getByRole('button',{name:'상담 초안으로 사용'}).click();
 await student.getByLabel('받는 선생님').selectOption({label:'서하늘 선생님'});await student.getByRole('button',{name:'다음: 내용 확인'}).click();
 await student.getByRole('checkbox',{name:'안내를 확인했고 이 내용의 전송에 동의해요.'}).check();
 await student.route('**/api/v1/support/requests',async route=>{if(route.request().method()!=='POST')return route.continue();await route.fetch();await route.abort();},{times:1});
 await student.getByRole('button',{name:'동의하고 보내기'}).click();await student.getByRole('button',{name:'같은 요청 재시도'}).click();
 await student.getByRole('dialog').waitFor({state:'hidden'});await student.getByText(testText,{exact:true}).waitFor();assert.equal(await student.getByText(testText,{exact:true}).count(),1);
 await login(teacher,'teacher@teumsae.test');const otp=execFileSync(process.execPath,[fileURLToPath(new URL('./demo-totp.mjs',import.meta.url))],{encoding:'utf8'}).trim();
 await teacher.getByLabel('인증 앱 6자리 코드').fill(otp);await teacher.getByRole('button',{name:'인증하기'}).click();await teacher.getByRole('heading',{name:'학급 대시보드'}).waitFor();
 await teacher.getByRole('link',{name:'교사 요청함',exact:true}).first().click();await teacher.getByText(testText,{exact:true}).waitFor();
 await teacher.getByRole('button',{name:'교사 확인로 변경'}).click();await teacher.getByText('교사 확인',{exact:true}).waitFor();
 await student.reload();await student.getByText('교사 확인',{exact:true}).waitFor();
 await student.getByRole('button',{name:'계정',exact:true}).click();await student.getByRole('button',{name:'로그아웃',exact:true}).click();await student.getByRole('heading',{name:'틈새에 로그인'}).waitFor();
 assert.deepEqual(broken,[]);console.log('PASS: student/teacher browsers, mood save/reload, chat resume, local draft, recovered POST, status update, logout');
}catch(e){console.error('페이지 상태',student.url(),(await student.locator('body').innerText()).slice(0,550));throw e;}finally{await browser.close();}
