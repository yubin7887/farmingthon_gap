import {createServer,request} from 'node:http';
import {spawn} from 'node:child_process';
import {readFile,stat} from 'node:fs/promises';
import {dirname,resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const backendPort=Number(process.env.DEMO_BACKEND_PORT??'18081');
const webPort=Number(process.env.DEMO_WEB_PORT??'4173');
const assets=resolve(root,'web/dist');
let java;
try { await stat(resolve(root,'demo/teumsae.jar')); await stat(resolve(assets,'index.html')); } catch {
 console.error('ZIP 전체를 압축 해제했는지 확인하세요. 소스에서 실행한다면 README의 개발 실행 방법을 사용하세요.');process.exit(1);
}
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
 java=spawn('java',['-jar',resolve(root,'demo/teumsae.jar'),'--spring.profiles.active=demo','--server.address=127.0.0.1',`--server.port=${backendPort}`,'--app.ai-url=','--spring.mail.host=','--DRAWING_S3_BUCKET=','--TOTP_ENCRYPTION_KEY=','--DEMO_DB=jdbc:h2:mem:teumsae;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;NON_KEYWORDS=DAY,AT;DB_CLOSE_DELAY=-1'],{stdio:'inherit',windowsHide:true});
 java.on('error',()=>{console.error('Java 21이 PATH에 있는지 확인하세요.');clean();process.exitCode=1;});java.on('exit',code=>{server.close();process.exitCode=code??0;});
 console.log(`브라우저에서 http://127.0.0.1:${webPort} 를 여세요. 서버 시작에는 몇 초 걸립니다.`);
 console.log('학생: student@teumsae.test / Teumsae-demo!   |   종료: Ctrl+C');
});
