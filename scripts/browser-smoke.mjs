import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright-core');
const base=process.env.TEST_URL??'http://127.0.0.1:4173';
const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE_PATH,headless:true});
const pages={};
const errors=[];
async function login(role,email){
 const page=await browser.newPage({viewport:{width:1280,height:860}});
 pages[role]=page;
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);
 await page.getByLabel('이메일').fill(email+'@teumsae.test');
 await page.getByLabel('비밀번호').fill('Teumsae-demo!');
 await page.getByRole('button',{name:'로그인',exact:true}).click();
 return page;
}
async function waitReady(){
 const deadline=Date.now()+45000;
 while(Date.now()<deadline){
  try{if((await fetch(base+'/api/v1/help/resources',{signal:AbortSignal.timeout(2000)})).ok)return;}catch{}
  await new Promise(r=>setTimeout(r,500));
 }
 throw Error('Demo did not start: '+base);
}
try {
 await waitReady();
 const operator=await login('operator','operator');
 await operator.getByRole('heading',{name:'전체 학교 운영',exact:true}).waitFor();
 await operator.getByLabel('학교',{exact:true}).selectOption({label:'별빛중학교 · 서울'});
 await operator.getByLabel('학급',{exact:true}).selectOption({label:'1학년 3반 · 재적 12명'});
 await operator.getByText(/그림 반영 켜짐/).waitFor();
 const row=operator.getByRole('rowheader',{name:'priority 예시 1',exact:true}).locator('..');
 await row.getByText('7일 상세 보기').click();
 assert.equal(await row.getByRole('table',{name:'priority 예시 1의 7일 점수'}).locator('tbody tr').count(),7);
 const expectsOffer=await row.getByRole('cell',{name:'충족',exact:true}).count()===1;

 const admin=await login('admin','sample-admin');
 await admin.getByRole('heading',{name:'학교 운영',exact:true}).waitFor();
 await admin.getByRole('button',{name:'학생·교사 추가'}).click();
 await admin.getByLabel('역할').selectOption('TEACHER');
 await admin.getByRole('button',{name:/초대 코드 발급/}).click();
 await admin.getByText(/한 번만 표시되는 초대 코드/).waitFor();

 const teacher=await login('teacher','sample-teacher');
 await teacher.getByRole('heading',{name:'학급 대시보드'}).waitFor();
 await teacher.getByLabel('담당 학급').selectOption({label:'1학년 3반 · 재적 12명'});
 await teacher.getByRole('heading',{name:'완료 주 비교'}).waitFor();
 await teacher.getByRole('link',{name:'교사 요청함',exact:true}).first().click();
 await teacher.getByRole('heading',{name:'상담 요청',exact:true}).waitFor();
 await teacher.getByText('합성 요청: 오늘 중에 선생님과 이야기하고 싶어요.',{exact:true}).waitFor();
 await teacher.getByRole('article').filter({hasText:'합성 요청: 오늘 중에 선생님과 이야기하고 싶어요.'}).getByRole('button',{name:/교사 확인/}).click();
 await teacher.getByText('교사 확인',{exact:true}).waitFor();

 const student=await login('student','sample-student');
 await student.getByRole('heading',{name:'익명 커뮤니티',exact:true}).waitFor();
 if(expectsOffer){
  const offer=student.getByRole('dialog',{name:'선생님께 도움을 요청할까요?'});
  await offer.getByRole('button',{name:'도움을 요청하기'}).waitFor();
  await offer.getByRole('button',{name:'나중에'}).click();
 }
 await student.getByRole('button',{name:'내 프로필',exact:true}).click();
 assert.equal(await student.getByRole('navigation',{name:'내 프로필'}).getByRole('link',{name:/상담|도움/}).count(),0);
 assert.equal(await student.getByRole('button',{name:/틈새대화/}).count(),0);
 await student.getByRole('link',{name:'개인 기록장 열기'}).click();
 await student.locator('[aria-current="date"]').click();
 await student.getByText('일지 문장 분석: 분석 완료',{exact:true}).waitFor();
 const pad=student.getByLabel('그림 그리기 영역');const canvas=await pad.boundingBox();
 const savedImage=student.waitForResponse(r=>r.url().endsWith('/drawing')&&r.request().method()==='PUT'&&r.ok());
 await student.mouse.move(canvas.x+45,canvas.y+45);await student.mouse.down();await student.mouse.move(canvas.x+105,canvas.y+85,{steps:5});await student.mouse.up();await savedImage;
 await student.getByText('그림 분석: 분석 꺼짐',{exact:true}).waitFor();
 await student.getByRole('button',{name:'도움 제안에서 제외'}).click();await student.getByRole('button',{name:'도움 제안에 다시 반영'}).waitFor();
 const savedMood=student.waitForResponse(r=>r.url().endsWith('/mood')&&r.request().method()==='PUT'&&r.ok());
 await student.getByRole('radio',{name:'기뻐요'}).check();await savedMood;
 await student.reload();assert(await student.getByRole('radio',{name:'기뻐요'}).isChecked());
 await student.goto(base+'/support');
 await student.getByRole('heading',{name:'익명 커뮤니티',exact:true}).waitFor();
 assert.equal(new URL(student.url()).pathname,'/');
 await student.getByRole('button',{name:'내 프로필',exact:true}).click();
 await student.getByRole('button',{name:'로그아웃',exact:true}).click();
 await student.getByRole('heading',{name:'틈새에 로그인'}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS: four role dashboards, platform student details, school invitation, teacher request status, student-only community/journal and autosave');
} catch(error){
 for(const [role,page] of Object.entries(pages))
  console.error(role,page.url(),(await page.locator('body').innerText()).slice(0,400));
 throw error;
} finally {await browser.close();}
