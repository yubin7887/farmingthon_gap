import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {api,ask,useAction,type Me,type Safety} from './api';
import {Feedback} from './ui';
import {SupportConsent} from './support-consent';

export type AnalysisState='DISABLED'|'PENDING'|'READY'|'UNAVAILABLE';
export const checkInPath='/support/check-in';
const stateLabel:Record<AnalysisState,string>={DISABLED:'분석 꺼짐',PENDING:'분석 대기 중',READY:'분석 완료',UNAVAILABLE:'분석할 수 없음'};

export function useAnalysisPoll(pending:boolean,refresh:()=>void){
 useEffect(()=>{if(!pending)return;
  const timer=window.setInterval(()=>{if(document.visibilityState==='visible')refresh();},2500);
  return()=>window.clearInterval(timer);
 },[pending,refresh]);
}
export function AnalysisStatus({state,url,payload,keys,label}:{state:AnalysisState;url:string;payload:object;keys:string[];label:string}){
 const a=useAction(),me=ask<Me>('/auth/me');
 if(me.data?.syntheticClassroom)return null;
 return <div className="actions"><small className="muted" role="status">{label}: {stateLabel[state]}</small>
  {(state==='DISABLED'||state==='UNAVAILABLE')&&<button type="button" className="button small" disabled={a.busy} onClick={()=>a.act(()=>api(url,'POST',payload),undefined,[...keys,checkInPath])}>{state==='DISABLED'?'분석 요청':'분석 다시 시도'}</button>}
  {state==='DISABLED'&&<Link className="inline-link" to="/settings">동의 설정</Link>}<Feedback message={a.message}/>
 </div>;
}
export function CheckInOffer({synthetic}:{synthetic:boolean}){
 const q=ask<{suggested:boolean}>(checkInPath);
 const [dismissed,setDismissed]=useState(false),[sent,setSent]=useState(false);
 useEffect(()=>{
  const refresh=()=>{if(document.visibilityState==='visible')void q.refetch();};
  const timer=window.setInterval(refresh,synthetic?5000:30_000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{document.removeEventListener('visibilitychange',refresh);window.clearInterval(timer);};
 },[q.refetch,synthetic]);
 useEffect(()=>{if(q.data?.suggested===false)setDismissed(false);},[q.data?.suggested]);
 if(sent)return <p className="callout" role="status">선생님께 도움 요청을 보냈어요.</p>;
 if(!q.data?.suggested||dismissed)return null;
 return <SupportConsent checkIn synthetic={synthetic} onClose={()=>setDismissed(true)} onSent={()=>setSent(true)}/>;
}
export function PrivateSafetyNotice({notice}:{notice:Safety|null}){
 if(!notice)return null;
 return <section className="callout" role="alert"><strong>지금 받을 수 있는 도움</strong><p>{notice.message}</p><div className="actions"><a className="button small" href="tel:109">109 자살예방 상담</a><a className="button small" href="tel:1388">1388 청소년상담</a><a className="button small" href="tel:112">112</a><a className="button small" href="tel:119">119</a></div></section>;
}
