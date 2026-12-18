import {useEffect,useRef,useState} from 'react';
import {BookOpen,FileText,Minus,Send} from 'lucide-react';
import {useQueryClient} from '@tanstack/react-query';
import {api,ApiError,ask,id,kst,useAction,type List,type Safety} from './api';
import {Feedback,Load,Modal,SafetyBox} from './ui';
import bird from './assets/teumsae-bird.svg';

type Session={id:string;expiresAt:string};
type ChatMessage={clientMessageId:string;message:string;type:string;text:string;safetyNotice:Safety|null};
type Draft={message:string;clientMessageId:string};
const sessionKey=['active-chat-session'];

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
 const [safe,setSafe]=useState<Safety|null>(null),[summary,setSummary]=useState<string|null>(null),[status,setStatus]=useState('');
 const [startup,setStartup]=useState({loading:true,error:''});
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
 const expired=!!session&&(Date.parse(session.expiresAt)<=Date.now()||(q.error instanceof ApiError&&q.error.status===410));
 function clearDraft(){setText('');setRetry(null);setSafe(null);setStatus('');a.setMessage('');}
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
 return <section id="bird-chat-window" className="bird-chat" role="dialog" aria-labelledby="bird-chat-title" hidden={!open} onKeyDown={e=>{if(e.key==='Escape'&&!document.querySelector('dialog:modal')){e.stopPropagation();close();}}}>
  <header className="bird-chat-header"><img src={bird} alt="" width="39" height="39"/><div><h2 id="bird-chat-title">틈새와 틈새대화</h2><small>AI 챗봇</small></div><button type="button" className="icon-button" ref={minimize} onClick={close} aria-label="대화창 접기"><Minus size={21}/></button></header>
  <div className="bird-chat-body">
   {safe&&<SafetyBox value={safe}/>}
   <Feedback message={a.message||startup.error}/>{status&&<p className="callout" role="status">{status}</p>}
   {startup.loading?<p className="empty" role="status">대화를 여는 중…</p>:!path||expired?<div className="actions"><button className="button primary" onClick={start}>{startup.error?'다시 연결':'새 대화 시작'}</button></div>:<>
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
    <div className="actions chat-footer">
     <button className="button" disabled={a.busy||!q.data?.items.length} onClick={()=>a.act(()=>api<{type:string;text?:string;safetyNotice?:Safety}>(path+'/summary','POST'),r=>{if(r.safetyNotice)setSafe(r.safetyNotice);else if(r.type==='SUMMARY')setSummary(r.text??'');else setStatus('지금은 요약을 만들 수 없어요. 잠시 후 다시 시도해 주세요.');})}><FileText size={16}/> 요약하기</button>
     <button className="button" disabled={a.busy} onClick={()=>a.act(()=>api(path,'DELETE'),()=>{client.removeQueries({queryKey:sessionKey});setSession(null);clearDraft();setStatus('대화를 종료했어요.');})}>대화 종료</button>
    </div>
   </>}
  </div>
  {summary!==null&&<SummaryEditor text={summary} close={()=>setSummary(null)}/>}
 </section>;
}

function SummaryEditor({text,close}:{text:string;close:()=>void}){
 const [body,setBody]=useState(text),a=useAction(),day=kst(),path='/journal/days/'+day;
 const q=ask<{summary:{version:number}|null}>(path);
 return <Modal title="요약 초안 확인" onClose={close}>
  <p>요약은 자동으로 저장되지 않아요. 남기고 싶은 내용만 기록장에 넣을 수 있어요.</p>
  <label>요약 초안<textarea rows={7} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)}/></label>
  <Feedback message={a.message||q.error?.message}/>
  <div className="actions end"><button className="button primary" disabled={!body.trim()||a.busy||!q.data} onClick={()=>{if(!q.data?.summary||confirm('오늘 저장한 요약을 새 요약으로 바꿀까요?'))void a.act(()=>api(path+'/summary','PUT',{text:body,expectedVersion:q.data?.summary?.version??0}),close,[path,`/journal/month?month=${day.slice(0,7)}`]);}}><BookOpen size={16}/> 기록장에 저장</button></div>
 </Modal>;
}
