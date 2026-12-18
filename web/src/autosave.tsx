import {useCallback,useEffect,useRef,useState} from 'react';
import {useBeforeUnload} from 'react-router-dom';
import {Feedback} from './ui';

type SaveStatus={state:'idle'|'saving'|'saved'|'failed';message?:string};

// Only one request per field is in flight; later edits replace any waiting draft.
export function useAutosave<T>(write:(value:T)=>Promise<void>,delay=0){
 const [status,setStatus]=useState<SaveStatus>({state:'idle'});
 const live=useRef(true),writing=useRef(false);
 const pending=useRef<{value:T}|null>(null),latest=useRef<{value:T}|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 function show(next:SaveStatus){if(live.current)setStatus(next);}
 async function flush(){
  if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}
  if(writing.current||!pending.current)return;
  writing.current=true;
  show({state:'saving'});
  try{
   while(pending.current){const draft=pending.current;pending.current=null;await write(draft.value);}
   latest.current=null;
   show({state:'saved'});
  }catch(e){show({state:'failed',message:e instanceof Error?e.message:'기록을 저장하지 못했어요.'});}
  finally{writing.current=false;}
 }
 function queue(value:T){
  pending.current=latest.current={value};
  show({state:'saving'});
  if(timer.current!==null)clearTimeout(timer.current);
  if(delay)timer.current=setTimeout(()=>void flush(),delay);else void flush();
 }
 function retry(){if(latest.current){pending.current=latest.current;void flush();}}
 useEffect(()=>{live.current=true;return()=>{live.current=false;if(timer.current!==null)void flush();};},[]);
 useBeforeUnload(useCallback(e=>{if(latest.current){e.preventDefault();e.returnValue='';}},[]));
 return {status,queue,flush,retry};
}

export function SaveIndicator({status,retry}:{status:SaveStatus;retry:()=>void}){
 if(status.state==='failed')return <div className="autosave-status"><Feedback message={status.message}/><button type="button" className="button small" onClick={retry}>다시 시도</button></div>;
 return <p className="autosave-status" role="status">{status.state==='saving'?'변경사항 저장 중…':status.state==='saved'?'자동으로 저장했어요.':''}</p>;
}
