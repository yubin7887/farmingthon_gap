import {useEffect,useRef,useState} from 'react';
import {Minus,Send} from 'lucide-react';
import {useQueryClient} from '@tanstack/react-query';
import {api,ApiError,ask,id,useAction,type List,type Safety} from './api';
import {Link} from 'react-router-dom';
import {Feedback,Load} from './ui';
import {PrivateSafetyNotice,checkInPath} from './analysis-status';
import {SupportConsent} from './support-consent';
import bird from './assets/teumsae-bird.svg';

type Session={id:string;expiresAt:string};
type ChatMessage={clientMessageId:string;message:string;type:string;text:string;safetyNotice:Safety|null};
type Draft={message:string;clientMessageId:string};
const sessionKey=['active-chat-session'];
const statusPath='/chat/sessions/provider-status';
const labels={CONFIGURED:'외부 AI 대화',CONSENT_REQUIRED:'외부 AI 대화에 동의가 필요해요',NOT_CONFIGURED:'기본 안내 모드',UNAVAILABLE:'외부 AI 연결 불가'};

export function ChatWidget({open,onOpenChange,synthetic}:{open:boolean;synthetic:boolean;onOpenChange:(value:boolean)=>void}){
 const [visited,setVisited]=useState(false);
 const launcher=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(open)setVisited(true);},[open]);
 function close(){onOpenChange(false);launcher.current?.focus({preventScroll:true});}
 return <>
  <button type="button" className="bird-launcher" aria-label={open?'틈새 대화창 접기':'틈새와 틈새대화'} aria-expanded={open} aria-controls={open||visited?'bird-chat-window':undefined} ref={launcher} onClick={()=>open?close():onOpenChange(true)}><img src={bird} alt="" width="48" height="48"/>{!open&&<span className="bird-tooltip" aria-hidden="true">틈새와 틈새대화</span>}</button>
  {(open||visited)&&<ChatWindow synthetic={synthetic} open={open} close={close}/>}
 </>;
}

function ChatWindow({open,close,synthetic}:{open:boolean;synthetic:boolean;close:()=>void}){
 const client=useQueryClient();
 const [session,setSession]=useState<Session|null>(null),[text,setText]=useState(''),[retry,setRetry]=useState<Draft|null>(null);
 const [safe,setSafe]=useState<Safety|null>(null),[support,setSupport]=useState(false),[sent,setSent]=useState(false);
 const provider=ask<{status:keyof typeof labels}>(open?statusPath:undefined);
 useEffect(()=>{if(open)void provider.refetch();},[open,provider.refetch]);
 const [startup,setStartup]=useState({loading:true,error:''}),[limited,setLimited]=useState(false);
 const a=useAction(),messages=useRef<HTMLDivElement>(null),minimize=useRef<HTMLButtonElement>(null);
 const path=session?'/chat/sessions/'+session.id:null;
 const q=ask<List<ChatMessage>>(path?path+'/messages':undefined);
 function getSession(){
  const cached=client.getQueryData<Session>(sessionKey);
  if(cached&&Date.parse(cached.expiresAt)<=Date.now())client.removeQueries({queryKey:sessionKey});
  return client.fetchQuery({queryKey:sessionKey,staleTime:Infinity,queryFn:()=>api<Session>('/chat/sessions','POST')});
 }
 function failed(error:unknown){setStartup({loading:false,error:error instanceof Error?error.message:'대화를 열지 못했어요.'});}
 useEffect(()=>{
  let active=true;
  getSession().then(value=>{if(active){setSession(value);setStartup({loading:false,error:''});}},error=>{if(active)failed(error);});
  return()=>{active=false;};
 },[]);
 useEffect(()=>{if(open)minimize.current?.focus({preventScroll:true});},[open]);
 useEffect(()=>{if(open&&messages.current)messages.current.scrollTop=messages.current.scrollHeight;},[open,q.data?.items.length]);
 const guidance=safe??q.data?.items.slice().reverse().find(row=>row.safetyNotice&&Date.parse(row.safetyNotice.expiresAt)>Date.now())?.safetyNotice;
 const expired=!!session&&(Date.parse(session.expiresAt)<=Date.now()||(q.error instanceof ApiError&&q.error.status===410));
 function clearDraft(){setText('');setRetry(null);setSafe(null);a.setMessage('');}
 function start(){
  if(startup.loading)return;
  if(expired)client.removeQueries({queryKey:sessionKey});
  clearDraft();setStartup({loading:true,error:''});
  async function openSession(){
   if(limited&&path){await api(path,'DELETE');client.removeQueries({queryKey:sessionKey});setLimited(false);}
   return getSession();
  }
  openSession().then(value=>{setSession(value);setStartup({loading:false,error:''});},failed);
 }
 function send(body:Draft){
  if(!path||a.busy)return;
  setRetry(body);
  void a.act(async()=>{
   try{return await api<ChatMessage>(path+'/messages','POST',body);}
   catch(e){if(e instanceof ApiError&&e.code==='SESSION_LIMIT')setLimited(true);throw e;}
  },r=>{setRetry(null);setText('');if(r.safetyNotice)setSafe(r.safetyNotice);},[path+'/messages',checkInPath]);
 }
 return <section id="bird-chat-window" className="bird-chat" role="dialog" aria-labelledby="bird-chat-title" hidden={!open} onKeyDown={e=>{if(e.key==='Escape'&&!document.querySelector('dialog:modal')){e.stopPropagation();close();}}}>
  <header className="bird-chat-header"><img src={bird} alt="" width="39" height="39"/><div><h2 id="bird-chat-title">틈새와 틈새대화</h2><small>{synthetic?'가상학급 · 예시 입력으로 답변':provider.data?labels[provider.data.status]:'AI 챗봇'}</small></div><button type="button" className="icon-button" ref={minimize} onClick={close} aria-label="대화창 접기"><Minus size={21}/></button></header>
  <div className="bird-chat-body">
   {provider.data?.status==='CONSENT_REQUIRED'&&<Link className="inline-link" to="/settings" onClick={close}>개인정보 설정에서 외부 AI 대화 동의 확인</Link>}
   {(guidance||synthetic)&&<><PrivateSafetyNotice notice={guidance??null}/><div className="actions"><button type="button" className="button small" onClick={()=>setSupport(true)}>{synthetic?'가상 상담 요청':'상담 연결 확인'}</button></div>{!synthetic&&<p className="muted">동의하기 전에는 선생님에게 알림이나 대화 내용이 전송되지 않아요.</p>}</>}
   {sent&&<p className="callout" role="status">{synthetic?'가상 교사 요청함에 등록했어요.':'선택한 선생님에게 상담 요청을 보냈어요.'}</p>}
   <Feedback message={a.message||startup.error}/>
   {startup.loading?<p className="empty" role="status">대화를 여는 중…</p>:!path||expired||limited?<div className="actions"><button className="button primary" onClick={start}>{startup.error?'다시 연결':'새 대화 시작'}</button></div>:<>
    <div className="chat-messages" role="log" aria-label="대화 내용" tabIndex={0} ref={messages}><Load query={q}>
     <div className="chat-pair"><div className="bubble greeting"><span>틈새</span>안녕, 나는 틈새야! 오늘 있었던 일부터 가볍게 이야기해도 좋아.</div></div>
     {q.data?.items.map(row=><div className="chat-pair" key={row.clientMessageId}>
      <div className="bubble user"><span>나</span><div>{row.message}</div></div>
      {row.type==='SAFETY_GUIDANCE'&&row.safetyNotice?<button className="button small" onClick={()=>setSafe(row.safetyNotice)}>안내 다시 보기</button>:<div className="bubble"><span>{row.type==='FALLBACK'?'연결 안내':'틈새'}</span>{row.type==='FALLBACK'?'지금은 답변을 만들 수 없어요. 잠시 후 다시 이야기해 주세요.':row.text}</div>}
     </div>)}
    </Load></div>
    <form onSubmit={e=>{e.preventDefault();if(text.trim())send(retry?.message===text?retry:{message:text,clientMessageId:id()});}}>
     <label>메시지<textarea rows={3} maxLength={3000} required value={text} placeholder="틈새에게 이야기해 보세요." onChange={e=>setText(e.target.value)}/></label>
     <div className="actions end">{retry&&<button type="button" className="button" disabled={a.busy} onClick={()=>send(retry)}>같은 메시지 재시도</button>}<button className="button primary" disabled={a.busy||!text.trim()}><Send size={16}/> 전송</button></div>
    </form>
   </>}
  </div>
  {support&&<SupportConsent synthetic={synthetic} onClose={()=>setSupport(false)} onSent={()=>{setSupport(false);setSent(true);}}/>}
 </section>;
}
