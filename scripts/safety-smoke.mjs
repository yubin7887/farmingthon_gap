import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
const base=(process.env.TEST_URL??'http://127.0.0.1:4173')+'/api/v1';
const simple=process.argv.includes('--ordinary');
const password='Teumsae-demo!';
class Client{
 cookie='';token='';
 async call(path,status=200,method='GET',data){const headers={};if(this.cookie)headers.Cookie=this.cookie;if(method!=='GET')headers['X-CSRF-TOKEN']=this.token;if(data)headers['Content-Type']='application/json';
  const res=await fetch(base+path,{method,headers,body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(8000)});const cookies=res.headers.getSetCookie();if(cookies.length)this.cookie=cookies.at(-1).split(';')[0];
  const out=await res.json();assert.equal(res.status,status,`${method} ${path}: ${JSON.stringify(out)}`);return out;}
 async csrf(){this.token=(await this.call('/auth/csrf')).token;}
 async login(email,staff=false,pass=password){await this.csrf();const result=await this.call('/auth/login',200,'POST',{email,password:pass});assert.equal(result.status,staff?'MFA_REQUIRED':'SIGNED_IN');await this.csrf();if(staff){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',seed='JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';let b=0,n=0;const bytes=[];for(const ch of seed){b=(b<<5)|alphabet.indexOf(ch);n+=5;if(n>=8){n-=8;bytes.push((b>>>n)&255);}}
  const slot=Buffer.alloc(8);slot.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac('sha1',Buffer.from(bytes)).update(slot).digest();const code=String((h.readUInt32BE(h.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0');
  await this.call('/auth/mfa/verify',200,'POST',{code});await this.csrf();}}
}
const guest=new Client();await guest.csrf();
assert.ok((await guest.call('/help/resources')).resources.some(r=>r.url==='tel:109'));
await guest.call('/test/safety-scores',401);
await guest.call('/auth/login',401,'POST',{email:'moderator@teumsae.test',password});
const admin=new Client();await admin.login('admin@teumsae.test',true);
await admin.call('/admin/invitations',400,'POST',{role:'MODERATOR'});
await admin.call('/admin/invitations',400,'POST',{role:'TEST_OPERATOR'});
await admin.call('/moderation/reports',404);
if(simple){await admin.call('/test/safety-scores',404);await guest.call('/auth/login',401,'POST',{email:'test-operator@teumsae.test',password});console.log('PASS: default demo has no test-operator account or score endpoint');process.exit(0);}
await admin.call('/test/safety-scores',403);await admin.call('/admin/reports');
const operator=new Client();await operator.login('test-operator@teumsae.test',true);
assert.equal((await operator.call('/auth/me')).role,'TEST_OPERATOR');
await operator.call('/admin/members',403);await operator.call('/teacher/classes',403);
const scores=await operator.call('/test/safety-scores');
assert.equal(scores.syntheticOnly,true);assert.equal(scores.students.length,60);assert.ok(scores.students.every(r=>r.id.startsWith('safety-')&&r.days.length===7&&r.days.every(d=>d.points<=2)));
const cl=id=>scores.classes.find(c=>c.id===id);assert.equal(cl('safety-stable').report.supportScore.total,0);assert.equal(cl('safety-standard').report.alertPriority,'STANDARD');assert.equal(cl('safety-standard').report.supportScore.total,2);assert.equal(cl('safety-priority').report.alertPriority,'PRIORITY');assert.equal(cl('safety-priority').report.supportScore.total,3);
assert.equal(cl('safety-small').today.status,'SUPPRESSED');assert.equal(cl('safety-small').today.distribution,undefined);assert.equal(cl('safety-empty').today.status,'NO_DATA');assert.equal(cl('safety-empty').report.supportScore.total,null);
const demoStudent=new Client();await demoStudent.login('fixture-priority-0@teumsae.test');
assert.equal((await demoStudent.call('/support/suggestion')).eligible,true);
await demoStudent.call('/test/safety-scores',403);await demoStudent.call('/support/requests').then(r=>assert.equal(r.items.length,0));
const chat=await demoStudent.call('/chat/sessions',200,'POST');const guidance=await demoStudent.call('/chat/sessions/'+chat.id+'/messages',200,'POST',{clientMessageId:randomUUID(),message:'지금 죽고 싶어요'});
assert.equal(guidance.safetyNotice.kind,'IMMEDIATE_GUIDANCE');assert.equal((await demoStudent.call('/support/requests')).items.length,0);
const teacher=new Client();await teacher.login('test-teacher@teumsae.test',true);
await teacher.call('/test/safety-scores',403);await teacher.call('/admin/members',403);await teacher.call('/journal/days/'+scores.date,403);
const before=await teacher.call('/teacher/support-overview');assert.deepEqual(before,{unacknowledged:2,quickChecks:1,inProgress:0});
const list=(await teacher.call('/teacher/requests?view=SENT')).items;assert.equal(list[0].urgency,'QUICK_CHECK');assert.ok(!('score' in list[0]));
const notice=(await demoStudent.call('/support/recipients')).consentNoticeVersion;
const payload={clientRequestId:randomUUID(),teacherId:'safety-fixture-teacher',consentNoticeVersion:notice,message:'합성 학생의 상담 요청입니다.',urgency:'QUICK_CHECK'};
await demoStudent.call('/support/requests',400,'POST',{...payload,consent:false});
const sent=await demoStudent.call('/support/requests',200,'POST',{...payload,consent:true});
assert.equal((await demoStudent.call('/support/requests',200,'POST',{...payload,consent:true})).id,sent.id);
await demoStudent.call('/support/requests',409,'POST',{...payload,urgency:'STANDARD',consent:true});
await teacher.call('/teacher/requests/'+sent.id+'/status',200,'PATCH',{status:'ACKNOWLEDGED',expectedVersion:1});
assert.equal((await demoStudent.call('/support/requests/'+sent.id)).status,'ACKNOWLEDGED');
assert.equal((await teacher.call('/teacher/support-overview')).inProgress,1);
await admin.call('/admin/members/safety-fixture-teacher',404,'DELETE',{confirmName:'합성 담당 교사'});
const fresh=new Client();const invite=await admin.call('/admin/invitations',200,'POST',{role:'STUDENT',classId:'demo-class',guardianRequired:false});
await fresh.csrf();const email='safety-'+randomUUID()+'@example.test',name='삭제 검증용 학생';await fresh.call('/auth/signup',200,'POST',{email,name,inviteCode:invite.inviteCode,password});await fresh.login(email);
const me=await fresh.call('/auth/me');await admin.call('/admin/members/'+me.id,400,'DELETE',{confirmName:'다른 이름'});
await admin.call('/admin/members/'+me.id,200,'DELETE',{confirmName:name});await fresh.call('/auth/me',401);
console.log('PASS: legacy role removed, roster deletion, synthetic-only scores, five classroom scenarios, personal suggestion, immediate guidance without automatic disclosure, consent and prioritized inbox');
