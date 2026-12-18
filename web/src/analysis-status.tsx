import {useEffect} from 'react';
import {Link} from 'react-router-dom';
import {api,ask,useAction,type Me,type Safety} from './api';
import {Feedback} from './ui';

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
 const synthetic=me.data?.syntheticClassroom;
 return <div className="actions"><small className="muted" role="status">{synthetic?'가상 예시 · ':''}{label}: {stateLabel[state]}</small>
  {(state==='DISABLED'||state==='UNAVAILABLE')&&<button type="button" className="button small" disabled={a.busy} onClick={()=>a.act(()=>api(url,'POST',payload),undefined,[...keys,checkInPath])}>{state==='DISABLED'?'분석 요청':'분석 다시 시도'}</button>}
  {state==='DISABLED'&&!synthetic&&<Link className="inline-link" to="/settings">동의 설정</Link>}<Feedback message={a.message}/>
 </div>;
}
export function CheckInOffer(){
 const q=ask<{suggested:boolean}>(checkInPath);
 useEffect(()=>{const refresh=()=>{if(document.visibilityState==='visible')void q.refetch()};const timer=window.setInterval(refresh,30_000);document.addEventListener('visibilitychange',refresh);return()=>{document.removeEventListener('visibilitychange',refresh);window.clearInterval(timer);};},[q.refetch]);
 if(!q.data?.suggested)return null;
 return <section className="callout" aria-label="나만 보는 도움 제안"><strong>마음이 계속 힘들다면, 믿을 수 있는 어른과 이야기해 보세요.</strong><p>최근 기록을 바탕으로 나에게만 보이는 안내예요. 점수와 기록은 교사에게 자동으로 전달되지 않아요.</p><a className="inline-link" href="tel:1388">청소년상담 1388</a></section>;
}
export function PrivateSafetyNotice({notice}:{notice:Safety|null}){
 if(!notice)return null;
 return <section className="callout" role="alert"><strong>지금 받을 수 있는 도움</strong><p>{notice.message}</p><div className="actions"><a className="button small" href="tel:109">109 자살예방 상담</a><a className="button small" href="tel:1388">1388 청소년상담</a><a className="button small" href="tel:112">112</a><a className="button small" href="tel:119">119</a></div></section>;
}
