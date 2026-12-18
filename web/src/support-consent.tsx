import {useRef,useState} from 'react';
import {ArrowRight,Send,ShieldCheck} from 'lucide-react';
import {api,ApiError,ask,id,useAction} from './api';
import {Empty,Feedback,Load,Modal} from './ui';
type Recipients={requesterName:string;consentNoticeVersion:string;availableHours:string;alternative:string;items:{id:string;name:string;availableHours:string}[]};
export function SupportConsent({onClose,onSent,synthetic=false,checkIn=false}:{onClose:()=>void;onSent:()=>void;synthetic?:boolean;checkIn?:boolean}){const q=ask<Recipients>('/support/recipients');const [teacher,st]=useState(''),[text,sm]=useState(''),[quick,sq]=useState(false),[confirming,sf]=useState(false),[yes,sy]=useState(false),[sealed,sl]=useState(false);const key=useRef(id());const a=useAction();const r=q.data;
 if(synthetic){
  const recipient=r?.items.find(item=>item.id===teacher)??r?.items[0];
  return <Modal title={checkIn?'선생님께 도움을 요청할까요?':'가상 상담 요청'} onClose={()=>{if(!a.busy)onClose();}}><Load query={q}>
  {recipient&&r?<>
   <p>{checkIn?`${recipient.name}에게 이름과 도움 요청을 보내요.`:'가상 교사 요청함에 예시 요청을 등록해요.'}</p>
   {r.items.length>1&&<label>받는 선생님<select value={recipient.id} disabled={a.busy} onChange={e=>{st(e.target.value);key.current=id();}}>{r.items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
   <div className="actions end">
    {checkIn&&<button type="button" className="button" disabled={a.busy} onClick={onClose}>나중에</button>}
    <button type="button" className="button primary" disabled={a.busy} onClick={()=>a.act(()=>api('/support/requests','POST',{teacherId:recipient.id,clientRequestId:key.current}),onSent,['/support/requests'])}>{checkIn?'도움을 요청하기':'가상 요청 등록'}</button>
   </div>
  </>:<Empty>요청을 받을 수 있는 선생님이 없어요.</Empty>}
  </Load><Feedback message={a.message}/></Modal>;
 }
 async function send(){if(!r||!teacher||!text.trim()||!yes||a.busy)return;const request=key.current;sl(true);
  await a.act(async()=>{try{
   if(sealed){try{return await api('/support/requests/by-client-id/'+request);}catch(e){if(!(e instanceof ApiError)||e.status!==404)throw e;}}
   return await api('/support/requests','POST',{teacherId:teacher,message:text,consent:true,consentNoticeVersion:r.consentNoticeVersion,clientRequestId:request,urgency:quick?'QUICK_CHECK':'STANDARD'});
  }catch(e){if(e instanceof ApiError&&e.status<500&&e.code!=='IDEMPOTENCY_CONFLICT'){
   sl(false);sy(false);sf(false);key.current=id();if(e.code==='RECIPIENT_UNAVAILABLE'){st('');void q.refetch();}if(e.code==='CONSENT_REQUIRED')void q.refetch();
  }throw e;}},onSent,['/support/requests']);
 }
 return <Modal title={confirming?'보낼 내용 확인':'직접 상담 요청'} onClose={()=>{if(!a.busy)onClose()}}><Load query={q}>{r&&(!r.items.length&&!confirming?<><Empty>현재 요청을 받을 수 있는 선생님이 없어요.</Empty><p>{r.alternative}</p><a className="inline-link" href="tel:1388">청소년상담 1388</a></>:confirming?<><dl className="details"><dt>받는 선생님</dt><dd>{r.items.find(x=>x.id===teacher)?.name}</dd><dt>확인 가능 시간</dt><dd>{r.availableHours}</dd><dt>보내는 이름</dt><dd>{r.requesterName}</dd><dt>확인 요청</dt><dd>{quick?'빠른 확인 요청':'일반 상담 요청'}</dd><dt>최종 문장</dt><dd className="body-text">{text}</dd></dl><p className="callout"><ShieldCheck size={17}/> 이름과 확정한 문장, 선택한 확인 요청만 지정 선생님에게 전달돼요.</p><label className="check"><input type="checkbox" checked={yes} disabled={sealed} onChange={e=>sy(e.target.checked)}/> 안내를 확인했고 이 내용의 전송에 동의해요.</label><div className="actions end"><button className="button" disabled={a.busy||sealed} onClick={()=>{sf(false);sy(false)}}>내용 수정</button><button className="button primary" disabled={!yes||a.busy} onClick={send}><Send size={16}/> {sealed?'같은 요청 재시도':'동의하고 보내기'}</button></div></>:<form onSubmit={e=>{e.preventDefault();sf(true)}}><label>받는 선생님<select value={teacher} onChange={e=>st(e.target.value)} required><option value="">선생님을 선택해 주세요</option>{r.items.map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></label><label>보낼 문장<textarea value={text} onChange={e=>sm(e.target.value)} maxLength={4000} required rows={6}/></label><label className="check"><input type="checkbox" checked={quick} onChange={e=>sq(e.target.checked)}/> 가능한 시간에 빠르게 확인해 주세요.</label><p className="muted">{r.availableHours} · {r.alternative} · 빠른 확인 요청도 실시간으로 확인되지 않아요.</p><div className="actions end"><button type="button" className="button" onClick={onClose}>취소</button><button className="button primary" disabled={!teacher||!text.trim()}>다음: 내용 확인 <ArrowRight size={16}/></button></div></form>)}</Load><Feedback message={a.message}/></Modal>;
}
