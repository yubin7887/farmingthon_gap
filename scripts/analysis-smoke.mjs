import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
const token='synthetic-analysis-test-token-only-2026';
const signals=[];let pauseNote=null;
// In-process test double. It never connects to a model or reads real content.
const model=createServer(async(req,res)=>{
 if(req.headers.authorization!=='Bearer '+token){res.writeHead(401).end();return;}
 const chunks=[];for await(const c of req)chunks.push(c);const input=Buffer.concat(chunks);
 if(req.method!=='POST'){res.writeHead(404).end();return;}
 if(req.url.endsWith('/drawing-analysis')){
  assert.equal(input[0],137);signals.push('DRAWING');
  res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({classification:'DISTRESS_SCENE',modelVersion:'test-only',policyVersion:'fixture'}));return;
 }
 const body=JSON.parse(input.toString());signals.push(body.source);
 if(body.text.includes('fixture-outage')){res.writeHead(503).end();return;}
 if(body.text.includes('fixture-paused')){await new Promise(r=>{pauseNote=r});}
 const quoted=body.text.includes('fixture-quoted');
 res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({speaker:quoted?'QUOTED':'SELF',time:'NOW',cue:'DISTRESS',modelVersion:'synthetic-test-only'}));
});
model.listen(0,'127.0.0.1');await once(model,'listening');
const jar=process.env.TEST_JAR??fileURLToPath(new URL('../backend/target/teumsae-app.jar',import.meta.url));
const port=Number(process.env.ANALYSIS_TEST_PORT??18391),base=`http://127.0.0.1:${port}/api/v1`;
const child=spawn('java',['-jar',jar,'--spring.profiles.active=demo','--server.address=127.0.0.1',`--server.port=${port}`,`--app.ai-url=http://127.0.0.1:${model.address().port}`,'--app.drawing-scoring=true','--spring.mail.host=','--DRAWING_S3_BUCKET=','--DEMO_DB=jdbc:h2:mem:analysis_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;NON_KEYWORDS=DAY,AT;DB_CLOSE_DELAY=-1'],{env:{...process.env,AI_TOKEN:token},windowsHide:true});
let logs='';child.stdout.on('data',d=>logs=(logs+d).slice(-4500));child.stderr.on('data',d=>logs=(logs+d).slice(-4500));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function eventually(fn){for(let i=0;i<60;i++){try{const it=await fn();if(it)return it}catch{}await wait(500);}throw Error('Timed out polling state');}
class Client{
 cookie='';token='';
 async call(path,status=200,method='GET',data){const headers={};if(this.cookie)headers.Cookie=this.cookie;if(method!=='GET')headers['X-CSRF-TOKEN']=this.token;if(data&&!(data instanceof FormData))headers['Content-Type']='application/json';const r=await fetch(base+path,{method,headers,body:data instanceof FormData?data:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(5500)});if(r.headers.getSetCookie().length)this.cookie=r.headers.getSetCookie().at(-1).split(';')[0];const body=await r.json();assert.equal(r.status,status,`${method} ${path} ${r.status} ${JSON.stringify(body)}`);return body;}
 async login(email){this.token=(await this.call('/auth/csrf')).token;await this.call('/auth/login',200,'POST',{email,password:'Teumsae-demo!'});this.token=(await this.call('/auth/csrf')).token;}
}
try{
 await eventually(()=>fetch(base+'/help/resources',{signal:AbortSignal.timeout(1500)}).then(r=>r.ok));
 const operator=new Client(),s=new Client(),peer=new Client(),teacher=new Client();
 await operator.login('operator@teumsae.test');await s.login('sample-empty-0@teumsae.test');await peer.login('sample-empty-1@teumsae.test');await teacher.login('sample-teacher@teumsae.test');
 const p='/platform/schools/sample-school/classes/sample-empty/scores';const report=()=>operator.call(p);const target=(await s.call('/auth/me')).id;
 const initial=await report();assert.equal(initial.threshold,5);const date=initial.date,d1='/journal/days/'+date;
 const day=async()=>(await report()).items.find(r=>r.id===target).days.at(-1);
 assert.equal(await day().then(d=>d.points),0);await teacher.call(p,403);await teacher.call('/support/check-in',403);await operator.call('/platform/schools/demo-school/classes/demo-class/scores',404);
 const c=(await s.call('/privacy/me/consents')).items[0].noticeVersion;
 const consent=purpose=>s.call('/privacy/me/consents/'+purpose,200,'PUT',{granted:true,noticeVersion:c});
 let note=await s.call(d1+'/note',200,'PUT',{text:'fixture-note',expectedVersion:0});assert.equal(note.analysisState,'DISABLED');
 await s.call(d1+'/analysis-retry',403,'POST',{source:'NOTE',expectedVersion:note.version});
 await consent('PRIVATE_NOTE_ANALYSIS');await consent('DRAWING_IMAGE_ANALYSIS');await consent('COMMUNITY_TEXT_ANALYSIS');
 await s.call(d1+'/analysis-retry',200,'POST',{source:'NOTE',expectedVersion:note.version});
 await eventually(async()=> (await s.call(d1)).noteAnalysisState==='READY');
 assert.equal((await day()).textPoints,0.25);
 const post=await s.call('/posts',200,'POST',{title:'synthetic fixture',text:'fixture-quoted'});
 const full=await s.call('/posts/'+post.id);assert.equal((await peer.call('/posts/'+post.id)).analysisState,undefined);
 await peer.call('/posts/'+post.id+'/analysis-retry',403,'POST',{expectedVersion:full.version});
 const comment=await s.call('/posts/'+post.id+'/comments',200,'POST',{text:'fixture-comment'});
 await s.call(d1+'/mood',200,'PUT',{mood:'SAD'});
 const form=new FormData();form.append('expectedVersion','0');form.append('file',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jc/cAAAAASUVORK5CYII=','base64')]),'fixture.png');
 const drawing=await s.call(d1+'/drawing',200,'PUT',form);assert.equal(drawing.analysisState,'PENDING');
 await eventually(async()=> (await s.call(d1)).drawing.analysisState==='READY'&&(await s.call('/posts/'+post.id+'/comments')).items.some(x=>x.id===comment.id&&x.analysisState==='READY'));
 const {moodPoints,textPoints,drawingPoints,points,notePoints,postPoints,commentPoints}=await day();
 assert.deepEqual({moodPoints,textPoints,drawingPoints,points,notePoints,postPoints,commentPoints},
  {moodPoints:1,textPoints:0.5,drawingPoints:1,points:2,notePoints:0.25,postPoints:0,commentPoints:0.25});
 assert.equal((await s.call('/support/check-in')).suggested,false);
 const daysAgo=days=>new Date(Date.parse(date+'T00:00:00Z')-days*86400000).toISOString().slice(0,10);
 for(const ago of [1,2])await s.call('/journal/days/'+daysAgo(ago)+'/mood',200,'PUT',{mood:'WORRIED'});
 assert.equal((await s.call('/support/check-in')).suggested,false);
 await s.call('/journal/days/'+daysAgo(3)+'/mood',200,'PUT',{mood:'WORRIED'});
 assert.equal((await s.call('/support/check-in')).suggested,true);
 await s.call(d1+'/analysis-corrections',200,'PUT',{source:'DRAWING',sourceVersion:drawing.version});assert.equal((await day()).drawingPoints,0);
 await s.call('/privacy/me/consents/COMMUNITY_TEXT_ANALYSIS',200,'DELETE');assert.equal((await day()).textPoints,0.25);
 const getNote=await s.call(d1);note=await s.call(d1+'/note',200,'PUT',{text:'fixture-outage',expectedVersion:getNote.note.version});
 await eventually(async()=> (await s.call(d1)).noteAnalysisState==='UNAVAILABLE');assert.equal((await day()).textPoints,0);assert.equal((await s.call('/support/check-in')).suggested,false);
 const paused=await s.call(d1+'/note',200,'PUT',{text:'fixture-paused',expectedVersion:note.version});
 await eventually(()=>pauseNote);
 await s.call('/privacy/me/consents/PRIVATE_NOTE_ANALYSIS',200,'DELETE');await consent('PRIVATE_NOTE_ANALYSIS');pauseNote();
 const latest=await s.call(d1);assert.ok(latest.note.version>paused.version);await wait(600);assert.equal((await s.call(d1)).noteAnalysisState,'DISABLED');assert.equal((await day()).textPoints,0);
 assert.ok(signals.includes('POST')&&signals.includes('COMMENT')&&signals.includes('PRIVATE_NOTE')&&signals.includes('DRAWING'));
 console.log('PASS: actual HTTP analysis flow, consent, privacy, retries, daily and 7-day scoring, exclusion, outage, stale response');
}catch(e){console.error(logs);throw e;}
finally{pauseNote?.();child.kill();model.close();}
