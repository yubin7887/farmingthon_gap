import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
const origin=process.env.TEST_URL??'http://127.0.0.1:8080';const base=origin+'/api/v1';
class Client {
 cookie='';token='';
 async req(url,method='GET',data,status=200){
  const h={};if(this.cookie)h.Cookie=this.cookie;
  if(method!=='GET')h['X-CSRF-TOKEN']=this.token;
  if(data&&!(data instanceof FormData))h['Content-Type']='application/json';
  const r=await fetch(base+url,{method,headers:h,body:data instanceof FormData?data:data?JSON.stringify(data):undefined});
  if(r.headers.getSetCookie().length)this.cookie=r.headers.getSetCookie().at(-1).split(';')[0];
  const content=r.headers.get('content-type')??'';const v=content.includes('json')?await r.json():new Uint8Array(await r.arrayBuffer());
  assert.equal(r.status,status,`${method} ${url}: ${JSON.stringify(v)}`);return v;
 }
 async csrf(){this.token=(await this.req('/auth/csrf')).token;}
 async login(email,password='Teumsae-demo!'){await this.csrf();const r=await this.req('/auth/login','POST',{email,password});await this.csrf();return r;}
}
function code(secret,slot=Math.floor(Date.now()/30000)){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let n=0,bits=0;const out=[];
 for(const c of secret){n=(n<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((n>>>bits)&255);}}
 const bytes=Buffer.alloc(8);bytes.writeBigInt64BE(BigInt(slot));const hash=createHmac('sha1',Buffer.from(out)).update(bytes).digest();return String((hash.readUInt32BE(hash.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0');
}
const guest=new Client(),student=new Client(),alt=new Client(),teacher=new Client(),admin=new Client();
assert.ok((await guest.req('/help/resources')).resources.some(r=>r.url==='tel:109'));
await guest.req('/auth/me','GET',undefined,401);
assert.equal((await guest.req('/auth/login','POST',{email:'no@account.test',password:'none'},403)).code,'CSRF_INVALID');
assert.equal((await student.login('student@teumsae.test')).status,'SIGNED_IN');await alt.login('student@teumsae.test');
const claim=async (c,id)=>c.req('/journal/mood-prompt/claim','POST',{clientRequestId:id});
const keys=[randomUUID(),randomUUID()];const [x,y]=await Promise.all([claim(student,keys[0]),claim(alt,keys[1])]);
assert.equal(Number(x.showPrompt)+Number(y.showPrompt),1);assert.deepEqual(await claim(student,keys[0]),x);assert.equal((await claim(alt,randomUUID())).showPrompt,false);
const day=x.recordDate;const journal='/journal/days/'+day;
await student.req(journal+'/mood','PUT',{mood:'SAD'});await student.req(journal+'/mood','PUT',{mood:'WORRIED'});
assert.equal((await alt.req(journal)).mood,'WORRIED');assert.equal((await student.req('/journal/month?month='+day.slice(0,7))).days.find(r=>r.date===day).mood,'WORRIED');
const post=(await student.req('/posts','POST',{title:'테스트 글',text:'학교 안에서만 공개되는 테스트 글입니다.'})).id;
assert.ok((await student.req(`/posts/${post}`)).own);await student.req(`/posts/${post}/views`,'POST');await student.req(`/posts/${post}/reaction`,'PUT');
await student.req(`/posts/${post}/comments`,'POST',{text:'합성 댓글'});assert.ok((await student.req(journal+'/activities')).items.some(a=>a.type==='COMMENTED'));
await student.req(`/posts/${post}`,'PATCH',{title:'변경',text:'갱신',expectedVersion:0},409);
const note=await student.req(journal+'/note','PUT',{text:'개인 공간의 합성 일지',expectedVersion:0});assert.equal(note.version,1);
await student.req(journal+'/note','PUT',{text:'다른 내용',expectedVersion:0},409);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jc/cAAAAASUVORK5CYII=','base64');
const draw=new FormData();draw.append('file',new Blob([png],{type:'image/png'}),'dot.png');draw.append('expectedVersion','0');
const drawing=await student.req(journal+'/drawing','PUT',draw);assert.equal(drawing.analysisState,'DISABLED');assert.equal((await student.req(journal+'/drawing')).at(0),137);
await student.req(journal+'/analysis-corrections','PUT',{source:'DRAWING',sourceVersion:drawing.version});assert.equal((await student.req(journal)).drawing.excludedFromSuggestion,true);
assert.equal((await student.req('/chat/sessions/provider-status')).status,'NOT_CONFIGURED');
const ch=(await student.req('/chat/sessions','POST')).id;assert.equal((await alt.req('/chat/sessions')).session.id,ch);assert.equal((await alt.req('/chat/sessions','POST')).id,ch);const msg=t=>student.req(`/chat/sessions/${ch}/messages`,'POST',{clientMessageId:randomUUID(),message:t});
assert.equal((await msg('안녕하세요')).type,'FALLBACK');const draft=await student.req(`/chat/sessions/${ch}/summary`,'POST');assert.equal(draft.type,'LOCAL_DRAFT');assert.match(draft.text,/안녕하세요/);assert.equal((await msg('지금 죽고 싶어요')).safetyNotice.kind,'IMMEDIATE_GUIDANCE');assert.equal((await student.req(`/chat/sessions/${ch}/summary`,'POST')).type,'SAFETY_GUIDANCE');assert.equal((await msg('자해 생각이 들어요')).safetyNotice.kind,'CHECK_IN');assert.equal((await msg('친구가 죽고 싶다고 했어요')).type,'FALLBACK');
assert.equal((await student.req('/support/requests')).items.length,0);
const recipients=await student.req('/support/recipients');const request={teacherId:recipients.items[0].id,message:'면담을 예약하고 싶어요.',consent:true,consentNoticeVersion:recipients.consentNoticeVersion,clientRequestId:randomUUID()};
await student.req('/support/requests','POST',{...request,consent:false},400);
const [sent,repeat]=await Promise.all([student.req('/support/requests','POST',request),alt.req('/support/requests','POST',request)]);assert.equal(sent.id,repeat.id);assert.equal((await student.req('/support/requests')).items.length,1);
assert.equal((await student.req('/support/requests/by-client-id/'+request.clientRequestId)).id,sent.id);await student.req('/support/requests','POST',{...request,message:'다른 내용'},409);
assert.equal((await teacher.login('teacher@teumsae.test')).status,'MFA_REQUIRED');await teacher.req('/auth/mfa/verify','POST',{code:code('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP')});await teacher.csrf();
await teacher.req(journal,'GET',undefined,403);const inbox=await teacher.req('/teacher/requests');assert.equal(inbox.items.length,1);assert.equal(inbox.items[0].studentName,'하늘');assert.ok(!('note' in inbox.items[0]));
for(const [i,status] of ['ACKNOWLEDGED','SCHEDULING','COMPLETED'].entries())await teacher.req(`/teacher/requests/${sent.id}/status`,'PATCH',{status,expectedVersion:i+1});
assert.equal((await student.req('/support/requests/'+sent.id)).history.length,4);
assert.equal((await teacher.req('/teacher/classes/demo-class/mood-stats')).today.status,'VISIBLE');const report=await teacher.req('/teacher/classes/demo-class/mood-trends');assert.equal(report.supportScore.status,'PARTIAL');assert.equal(report.alertPriority,'STANDARD');
const p='/admin/reference-stat-imports';await admin.login('admin@teumsae.test');await admin.req('/auth/mfa/verify','POST',{code:code('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP')});await admin.csrf();
await student.req('/privacy/me/consents/CONVERSATION_PROVIDER','PUT',{noticeVersion:'2026-01',granted:true},503);
assert.equal((await teacher.req('/teacher/school-calendar')).status,'NOT_CONFIGURED');
await admin.req('/admin/school','PATCH',{neisOfficeCode:'B10'},400);
await admin.req('/admin/school','PATCH',{neisOfficeCode:'B10',neisSchoolCode:'1234567'});
assert.equal((await admin.req('/admin/school')).neisSchoolCode,'1234567');
const access=await student.req('/privacy/me/requests','POST',{kind:'ACCESS'});
const exportUrl='/privacy/me/requests/'+access.id+'/export';await student.req(exportUrl,'GET',undefined,404);
await admin.req('/admin/privacy-requests/'+access.id,'PATCH',{status:'COMPLETED'});
const exported=await student.req(exportUrl);assert.ok(exported.records.some(r=>r.text==='개인 공간의 합성 일지'));assert.ok(!Object.hasOwn(exported.account,'password_hash'));
await admin.req(exportUrl,'GET',undefined,404);
const csv=async (source,v)=>{const f=new FormData();f.append('sourceId',source);f.append('mode','CSV_UPLOAD');f.append('file',new Blob([v],{type:'text/csv'}),'synthetic.csv');return admin.req(p,'POST',f)};
const header='orgId,sourceId,metricId,regionCode,populationGroup,year,value,unit,status\n';
const death=header+[2021,2022,2023].flatMap(y=>['KR','11'].map(z=>`101,DT_1B34E11,SUICIDE_RATE,${z},AGE_15_19,${y},${z==='KR'?8:10},PER_100K,AVAILABLE`)).join('\n');
assert.equal((await csv('DT_1B34E11',death)).status,'SUCCEEDED');const staff=header+'117,DT_920023_A011,MENTAL_HEALTH_STAFF,KR,ALL_INSTITUTIONS,2023,20,PER_100K,AVAILABLE\n117,DT_920023_A011,MENTAL_HEALTH_STAFF,11,ALL_INSTITUTIONS,2023,0,PER_100K,AVAILABLE';assert.equal((await csv('DT_920023_A011',staff)).status,'SUCCEEDED');
assert.equal((await csv('DT_920023_A011',staff+'\n'+staff.split('\n')[1])).status,'FAILED');
const published=(await teacher.req('/teacher/reference-stats')).items;assert.ok(published.find(r=>r.value===0&&r.status==='AVAILABLE'));const full=await teacher.req('/teacher/classes/demo-class/mood-trends');assert.equal(full.supportScore.total,4);assert.equal(full.alertPriority,'PRIORITY');
const invite=await admin.req('/admin/invitations','POST',{role:'STUDENT',classId:'demo-class',guardianRequired:true});
const studentEmail='fresh'+randomUUID()+'@teumsae.test';const newUser=new Client();await newUser.csrf();assert.equal((await newUser.req('/auth/signup','POST',{inviteCode:invite.inviteCode,email:studentEmail,name:'합성 학생',password:'Another-demo!'})).status,'GUARDIAN_PENDING');
assert.equal((await newUser.req('/auth/login','POST',{email:studentEmail,password:'Another-demo!'},403)).code,'GUARDIAN_PENDING');const waiting=(await admin.req('/admin/guardian-verifications')).items.find(r=>r.name==='합성 학생');await admin.req(`/admin/guardian-verifications/${waiting.id}`,'PATCH',{verified:true});await newUser.login(studentEmail,'Another-demo!');assert.equal((await newUser.req(journal)).note,null);await newUser.req('/support/requests/'+sent.id,'GET',undefined,404);
assert.equal((await newUser.req(journal+'/drawing','GET',undefined,404)).code,'NOT_FOUND');
const otherTeacher=new Client(),otherAdmin=new Client(),otherStudent=new Client();
for(const [cl,em] of [[otherTeacher,'teacher-other@teumsae.test'],[otherAdmin,'admin-other@teumsae.test']]){await cl.login(em);await cl.req('/auth/mfa/verify','POST',{code:code('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP')});await cl.csrf();}
assert.equal((await otherTeacher.req('/teacher/reference-stats')).items.length,0);
const otherFile=new FormData();otherFile.append('sourceId','DT_1B34E11');otherFile.append('mode','CSV_UPLOAD');otherFile.append('file',new Blob([death.replaceAll(',10,',',3,')]),'other.csv');
assert.equal((await otherAdmin.req(p,'POST',otherFile)).status,'SUCCEEDED');
assert.equal((await teacher.req('/teacher/classes/demo-class/mood-trends')).supportScore.total,4);
await otherTeacher.req('/teacher/classes/demo-class/mood-stats','GET',undefined,404);
await otherStudent.login('student-other@teumsae.test');await otherStudent.req('/posts/'+post,'GET',undefined,404);await otherStudent.req(exportUrl,'GET',undefined,404);await otherStudent.req(`/chat/sessions/${ch}/messages`,'GET',undefined,404);
await student.req(`/chat/sessions/${ch}`,'DELETE');assert.equal((await student.req('/chat/sessions')).session,null);await student.req(`/chat/sessions/${ch}/messages`,'GET',undefined,410);
await student.req('/auth/logout','POST');await student.req('/auth/me','GET',undefined,401);
console.log('PASS: identity/CSRF/MFA, school isolation, mood concurrency, notes and drawing, forum, resumable chat + local draft + safety, idempotent support + teacher statuses, privacy export, NEIS config, CSV revisions, classroom report, logout');
