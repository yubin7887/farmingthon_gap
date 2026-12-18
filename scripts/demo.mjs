import {createServer,request} from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {readFile,stat,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const backendPort=Number(process.env.DEMO_BACKEND_PORT??'18081');
const webPort=Number(process.env.DEMO_WEB_PORT??'4173');
const withAnalysis=process.argv.includes('--with-analysis');
const assets=resolve(root,'web/dist');
let java;
const exists=path=>stat(resolve(root,path)).then(()=>true,()=>false);
function run(label,exe,args=[]){
 console.log(label);
 const cmd=process.platform==='win32'&&exe.endsWith('.cmd');
 const p=spawnSync(cmd?'cmd.exe':exe,cmd?['/d','/c',exe,...args]:args,{cwd:root,stdio:'inherit',windowsHide:true});
 if(p.error||p.status!==0)throw new Error(`${label}: ${p.error?.message??p.status}`);
}
const bundled=await exists('demo/release.properties');
const jar=resolve(root,bundled?'demo/teumsae.jar':'backend/target/teumsae-app.jar');
try {
 if(Number(process.versions.node.split('.')[0])<22)throw new Error('Node.js 22 이상이 필요해요.');
 if(![backendPort,webPort].every(p=>Number.isInteger(p)&&p>=1024&&p<=65535)||backendPort===webPort)throw new Error('DEMO_WEB_PORT와 DEMO_BACKEND_PORT는 서로 다른 1024–65535 포트여야 해요.');
 if(withAnalysis){
  const u=new URL(process.env.AI_URL??'http://127.0.0.1:8001');
  if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.pathname!=='/'||u.search||u.hash||u.username||u.password||(process.env.AI_TOKEN??'').length<32)throw new Error('--with-analysis: loopback AI_URL과 32자 이상의 내부 AI_TOKEN이 필요해요.');
  process.env.AI_URL=u.origin;
 }
 const check=spawnSync('java',['-version'],{encoding:'utf8',windowsHide:true});
 const version=check.stderr?.match(/version "(\d+)/)?.[1];if(!version||Number(version)<21)throw new Error('Java 21 이상을 설치하고 PATH를 확인하세요.');
 if(!bundled){
  const onWindows=process.platform==='win32',lock=await readFile(resolve(root,'web/package-lock.json'));
  const digest=createHash('sha256').update(lock).digest('hex');const marker=resolve(root,'web/node_modules/.teumsae-lock');
  if(digest!==await readFile(marker,'utf8').catch(()=>'')){
   run('프론트 의존성 설치',onWindows?'npm.cmd':'npm',['--prefix','web','ci','--no-audit','--no-fund']);
   await writeFile(marker,digest,'utf8');
  }
  run('프론트 빌드',onWindows?'npm.cmd':'npm',['--prefix','web','run','build']);
  run('백엔드 빌드',onWindows?'mvnw.cmd':'./mvnw',['-B','-ntp','-f','backend/pom.xml','-DskipTests','package']);
 }
 await stat(jar);await stat(resolve(assets,'index.html'));
} catch(e) { console.error(e.message);process.exit(1); }
const type={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
const server=createServer(async (req,res)=>{
 if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)){res.writeHead(403).end();return;}
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/api/v1/')){
  const p=request({hostname:'127.0.0.1',port:backendPort,path:req.url,method:req.method,headers:{...req.headers,host:`127.0.0.1:${backendPort}`}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});
  p.on('error',()=>{if(!res.headersSent)res.writeHead(503,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({code:'STARTING',message:'데모 서버가 시작 중입니다. 몇 초 후 다시 연결해 주세요.'}));else res.destroy();});
  req.pipe(p);res.on('close',()=>p.destroy());return;
 }
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
 try{
  let file=resolve(assets,'.'+decodeURIComponent(url.pathname));if(file!==assets&&!file.startsWith(assets+sep)){res.writeHead(404).end();return;}
  if(!extname(file))file=resolve(assets,'index.html');const data=await readFile(file);
  res.writeHead(200,{'Content-Type':type[extname(file)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'"});res.end(req.method==='GET'?data:undefined);
 }catch{res.writeHead(404).end();}
});
const clean=()=>{java?.kill();server.close();};process.on('SIGINT',clean);process.on('SIGTERM',clean);process.on('exit',()=>java?.kill());
server.on('error',e=>{console.error('데모 주소를 열 수 없습니다:',e.message);clean();process.exitCode=1;});
server.listen(webPort,'127.0.0.1',()=>{
 java=spawn('java',['-jar',jar,'--spring.profiles.active=demo','--server.address=127.0.0.1',`--server.port=${backendPort}`,'--app.ai-url='+(withAnalysis?process.env.AI_URL:''),'--app.ai-provider-notice=','--app.ai-external-analysis=false','--app.drawing-scoring=true','--spring.mail.host=','--DRAWING_S3_BUCKET=','--DEMO_DB=jdbc:h2:mem:teumsae;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;NON_KEYWORDS=DAY,AT;DB_CLOSE_DELAY=-1'],{stdio:'inherit',windowsHide:true});
 java.on('error',()=>{console.error('Java 21이 PATH에 있는지 확인하세요.');clean();process.exitCode=1;});java.on('exit',code=>{server.close();process.exitCode=code??0;});
 console.log(`브라우저에서 http://127.0.0.1:${webPort} 를 여세요. 서버 시작에는 몇 초 걸립니다.`);
 if(withAnalysis)console.log('내부 분석 서버 연결 모드 · 실제 학생 자료는 입력하지 마세요.');
 console.log('전체 운영자: operator@teumsae.test · 별빛중학교: sample-admin / sample-teacher / sample-student @teumsae.test · 공통 비밀번호: Teumsae-demo!');
});
