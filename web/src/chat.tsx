import {useEffect,useRef,useState} from 'react';
import {ArrowRight,BookOpen,FileText,Minus,Send} from 'lucide-react';
import {useQueryClient} from '@tanstack/react-query';
import {Link,useNavigate} from 'react-router-dom';
import {api,ApiError,ask,id,kst,useAction,type List,type Safety} from './api';
import {supportDraftKey} from './student';
import {Feedback,Load,Modal,SafetyBox} from './ui';
import bird from './assets/teumsae-bird.svg';

type Session={id:string;expiresAt:string};
type ChatMessage={clientMessageId:string;message:string;type:string;text:string;safetyNotice:Safety|null};
type Draft={message:string;clientMessageId:string};
type Summary={text:string;local:boolean};
const chatPath='/chat/sessions';
const sessionKey=['active-chat-session'];
const providerPath='/chat/sessions/provider-status';
const statusLabels={CONFIGURED:'외부 AI 사용 설정됨',CONSENT_REQUIRED:'외부 AI 사용 동의 필요',NOT_CONFIGURED:'외부 AI 미설정 · 기본 안내 모드',UNAVAILABLE:'대화 서비스 연결 불가 · 기본 안내 모드'};

export function ChatWidget({open,onOpenChange}:{open:boolean;onOpenChange:(value:boolean)=>void}){
 const [visited,setVisited]=useState(false);
 const launcher=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(open)setVisited(true);},[open]);
 function close(){onOpenChange(false);launcher.current?.focus({preventScroll:true});}
 return <>
  <button type="button" className="bird-launcher" aria-label={open?'틈새 대화창 접기':'틈새와 틈새대화'} aria-expanded={open} aria-controls={open||visited?'bird-chat-window':undefined} ref={launcher} onClick={()=>open?close():onOpenChange(true)}><img src={bird} alt="" width="48" height="48"/>{!open&&<span className="bird-tooltip" aria-hidden="true">틈새와 틈새대화</span>}</button>
  {(open||visited)&&<ChatWindow open={open} close={close}/>}
 </>;
}

function ChatWindow({open,close}:{open:boolean;close:()=>void}){
 const client=useQueryClient();
 const [session,setSession]=useState<Session|null>(null),[text,setText]=useState(''),[retry,setRetry]=useState<Draft|null>(null);
 const [safe,setSafe]=useState<Safety|null>(null);
 const [summary,setSummary]=useState<Summary|null>(null);
 const [expiredSession,setExpiredSession]=useState<string|null>(null);
 const [startup,setStartup]=useState({loading:true,error:''});
 const a=useAction(),messages=useRef<HTMLDivElement>(null),minimize=useRef<HTMLButtonElement>(null);
 const path=session?chatPath+'/'+session.id:null;
 const q=ask<List<ChatMessage>>(path?path+'/messages':undefined);
 const provider=ask<{status:keyof typeof statusLabels}>(open?providerPath:undefined);
 function getSession(){
  const cached=client.getQueryData<Session>(sessionKey);
  if(cached&&Date.parse(cached.expiresAt)<=Date.now())client.removeQueries({queryKey:sessionKey});
  return client.fetchQuery({queryKey:sessionKey,staleTime:Infinity,queryFn:async ()=>{
   const current=await api<{session:Session|null}>(chatPath);
   if(current.session&&Date.parse(current.session.expiresAt)>Date.now())return current.session;
   return api<Session>(chatPath,'POST');
  }});
 }
 function failed(error:unknown){setStartup({loading:false,error:error instanceof Error?error.message:'대화를 열지 못했어요.'});}
 useEffect(()=>{
  let active=true;
  getSession().then(value=>{if(active){setSession(value);setStartup({loading:false,error:''});}},error=>{if(active)failed(error);});
  return()=>{active=false;};
 },[]);
 useEffect(()=>{if(open)minimize.current?.focus({preventScroll:true});},[open]);
 useEffect(()=>{
  if(!session)return;
  const timer=window.setTimeout(()=>setExpiredSession(session.id),Math.max(0,Date.parse(session.expiresAt)-Date.now()));
  return ()=>window.clearTimeout(timer);
 },[session]);
 useEffect(()=>{if(open&&messages.current)messages.current.scrollTop=messages.current.scrollHeight;},[open,q.data?.items.length]);
 const expired=!!session&&(expiredSession===session.id||Date.parse(session.expiresAt)<=Date.now()||(q.error instanceof ApiError&&q.error.status===410));
 const recentSafety=expired?null:q.data?.items.slice().reverse().find(row=>row.safetyNotice&&Date.parse(row.safetyNotice.expiresAt)>Date.now())?.safetyNotice;
 const guidance=safe??recentSafety;
 function clearDraft(){setText('');setRetry(null);setSafe(null);setSummary(null);a.setMessage('');}
 function start(){
  if(startup.loading)return;
  if(expired)client.removeQueries({queryKey:sessionKey});
  clearDraft();setStartup({loading:true,error:''});
  getSession().then(value=>{setSession(value);setStartup({loading:false,error:''});},failed);
 }
 function send(body:Draft){
  if(!path||a.busy)return;
  setRetry(body);
  void a.act(()=>api<ChatMessage>(path+'/messages','POST',body),r=>{setRetry(null);setText('');if(r.safetyNotice)setSafe(r.safetyNotice);},[path+'/messages']);
 }
 function summarize(){
  if(!path||a.busy)return;
  void a.act(()=>api<{type:string;text?:string;safetyNotice?:Safety}>(path+'/summary','POST'),r=>{
   if(r.safetyNotice)setSafe(r.safetyNotice);
   else if(r.text&&(r.type==='SUMMARY'||r.type==='LOCAL_DRAFT'))setSummary({text:r.text,local:r.type==='LOCAL_DRAFT'});
  });
 }
 function end(){
  if(!path||a.busy)return;
  void a.act(()=>api(path,'DELETE'),()=>{
   client.removeQueries({queryKey:sessionKey,exact:true});
   client.removeQueries({queryKey:[path+'/messages'],exact:true});
   setSession(null);clearDraft();
  });
 }
 return <section id="bird-chat-window" className="bird-chat" role="dialog" aria-labelledby="bird-chat-title" hidden={!open} onKeyDown={e=>{if(e.key==='Escape'&&!document.querySelector('dialog:modal')){e.stopPropagation();close();}}}>
  <header className="bird-chat-header"><img src={bird} alt="" width="39" height="39"/><div><h2 id="bird-chat-title">틈새와 틈새대화</h2><small>{provider.data?statusLabels[provider.data.status]:provider.isError?'대화 연결 상태를 확인하지 못했어요':'대화 연결 상태 확인 중…'}</small></div><button type="button" className="icon-button" ref={minimize} onClick={close} aria-label="대화창 접기"><Minus size={21}/></button></header>
  <div className="bird-chat-body">
   {guidance&&<SafetyBox value={guidance}/>}
   {provider.data?.status==='CONSENT_REQUIRED'&&<p className="callout">외부 AI를 사용하려면 <Link to="/settings" onClick={close}>내 설정의 제공자 안내를 확인</Link>해 주세요. 동의하지 않아도 도움 안내와 상담 요청을 이용할 수 있어요.</p>}
   <Feedback message={a.message||startup.error}/>
   {startup.loading?<p className="empty" role="status">대화를 여는 중…</p>:!path||expired?<div className="actions"><button className="button primary" onClick={start}>{startup.error?'다시 연결':'새 대화 시작'}</button></div>:<>
    <div className="chat-messages" role="log" aria-label="대화 내용" tabIndex={0} ref={messages}><Load query={q}>
     <div className="chat-pair"><div className="bubble greeting"><span>틈새</span>안녕, 나는 틈새야! 오늘 있었던 일부터 가볍게 이야기해도 좋아.</div></div>
     {q.data?.items.map(row=><div className="chat-pair" key={row.clientMessageId}>
      <div className="bubble user"><span>나</span><div>{row.message}</div></div>
      {row.type==='SAFETY_GUIDANCE'&&row.safetyNotice?<button className="button small" onClick={()=>setSafe(row.safetyNotice)}>안내 다시 보기</button>:<div className="bubble"><span>{row.type==='FALLBACK'?'연결 안내':'틈새'}</span>{row.text}</div>}
     </div>)}
    </Load></div>
    <form onSubmit={e=>{e.preventDefault();if(text.trim())send(retry?.message===text?retry:{message:text,clientMessageId:id()});}}>
     <label>메시지<textarea rows={3} maxLength={3000} required value={text} placeholder="틈새에게 이야기해 보세요." onChange={e=>setText(e.target.value)}/></label>
     <div className="actions end">{retry&&<button type="button" className="button" disabled={a.busy} onClick={()=>send(retry)}>같은 메시지 재시도</button>}<button className="button primary" disabled={a.busy||!text.trim()}><Send size={16}/> 전송</button></div>
    </form>
    <div className="actions chat-footer">
     <button type="button" className="button small" disabled={a.busy||!q.data?.items.length} onClick={summarize}><FileText size={16}/> 요약하기</button>
     <button type="button" className="button small" disabled={a.busy} onClick={end}>대화 종료</button>
    </div>
   </>}
  </div>
  {summary&&<SummaryEditor {...summary} close={()=>setSummary(null)} toSupport={close}/>}
 </section>;
}

function SummaryEditor({text,local,close,toSupport}:Summary&{close:()=>void;toSupport:()=>void}){
 const client=useQueryClient(),navigate=useNavigate(),a=useAction();
 const [body,setBody]=useState(text),[day]=useState(()=>kst());
 const path='/journal/days/'+day;
 const q=ask<{summary:{version:number}|null}>(path);
 function save(){
  if(!q.data||!body.trim()||a.busy)return;
  const previous=q.data.summary;
  if(previous&&!confirm('오늘 저장한 요약을 새 요약으로 바꿀까요?'))return;
  void a.act(()=>api(path+'/summary','PUT',{text:body,expectedVersion:previous?.version??0}),close,[path,'/journal/month?month='+day.slice(0,7)]);
 }
 function useDraft(){
  client.setQueryData(supportDraftKey,body);
  close();toSupport();navigate('/support');
 }
 return <Modal title="요약 초안 확인" onClose={close}>
  <p>{local?'외부 AI 없이 최근 내가 쓴 문장을 모았어요. ':''}필요한 내용을 수정한 뒤 기록장에 저장하거나 상담 초안으로 사용할 수 있어요.</p>
  <label>요약 초안<textarea rows={7} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)}/></label>
  <Feedback message={a.message||q.error?.message}/>
  <div className="actions end">
   <button className="button" disabled={!body.trim()||a.busy||!q.data} onClick={save}><BookOpen size={16}/> 기록장에 저장</button>
   <button className="button primary" disabled={!body.trim()||a.busy} onClick={useDraft}>상담 초안으로 사용 <ArrowRight size={15}/></button>
  </div>
 </Modal>;
}
