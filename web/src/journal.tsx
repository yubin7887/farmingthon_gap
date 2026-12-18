import {useEffect,useImperativeHandle,useLayoutEffect,useRef,useState,type PointerEvent,type Ref} from 'react';
import {ArrowRight,CalendarDays,ChevronDown,ChevronLeft,ChevronRight,Eraser,PenTool,Undo2,Trash2} from 'lucide-react';
import {Link,useSearchParams} from 'react-router-dom';
import {useQueryClient} from '@tanstack/react-query';
import {api,ask,kst,moods,type List,type Mood,type Safety,useAction} from './api';
import {Empty,Feedback,Heading,Load,MoodPicker,Panel} from './ui';
import {SaveIndicator,useAutosave} from './autosave';
import {AnalysisStatus,PrivateSafetyNotice,checkInPath,useAnalysisPoll,type AnalysisState} from './analysis-status';
import {MoodFace} from './mood-face';

type TextEntry={version:number;text:string};
type SaveRecord=()=>Promise<void>;
type Drawing={version:number;analysisState:AnalysisState;excludedFromSuggestion:boolean};
type Day={date:string;mood:Mood|null;drawing:Drawing|null;note:TextEntry|null;summary:TextEntry|null;noteAnalysisState:AnalysisState};
type Month={days:{date:string;mood:Mood|null;entryCount:number}[]};

export function Journal({saveToAnalyze=false}:{saveToAnalyze?:boolean}={}){
 const today=kst(),[params,setParams]=useSearchParams(),requested=params.get('date')??'';
 const selected=/^\d{4}-\d{2}-\d{2}$/.test(requested)&&requested<=today&&Number.isFinite(Date.parse(requested))&&new Date(requested).toISOString().slice(0,10)===requested?requested:null;
 const [month,setMonth]=useState((selected??today).slice(0,7));
 const calendar=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null);
 const previous=useRef<{rect:DOMRect;color:string}|null>(null),motion=useRef<Animation|null>(null),focusDate=useRef<string|null>(null);
 const q=ask<Month>(selected?undefined:'/journal/month?month='+month);
 const day=ask<Day>(selected?'/journal/days/'+selected:undefined);
 const client=useQueryClient();
 const pending=day.data?.drawing?.analysisState==='PENDING'||day.data?.noteAnalysisState==='PENDING';
 useAnalysisPoll(pending,()=>{if(!day.isFetching)void day.refetch().then(r=>{if(r.data?.drawing?.analysisState!=='PENDING'&&r.data?.noteAnalysisState!=='PENDING')void client.invalidateQueries({queryKey:[checkInPath]});});});
 const [y,m]=month.split('-').map(Number),first=new Date(Date.UTC(y,m-1,1)).getUTCDay(),count=new Date(Date.UTC(y,m,0)).getUTCDate();
 function move(amount:number){setMonth(new Date(Date.UTC(y,m-1+amount,1)).toISOString().slice(0,7));}
 function changeDate(date:string|null){
  const surface=calendar.current;
  if(surface&&surface.getBoundingClientRect().top<75)window.scrollTo({top:0,behavior:'instant'});
  previous.current=surface?{rect:surface.getBoundingClientRect(),color:getComputedStyle(surface).backgroundColor}:null;
  focusDate.current=date?null:selected;
  if(!date&&selected)setMonth(selected.slice(0,7));
  const next=new URLSearchParams(params);
  if(date)next.set('date',date);else next.delete('date');
  setParams(next,{replace:true,preventScrollReset:true});
 }
 useLayoutEffect(()=>{
  const before=previous.current,node=calendar.current;previous.current=null;
  if(!before||!node)return;
  const first=before.rect;
  motion.current?.cancel();
  const last=node.getBoundingClientRect();
  if(last.width&&last.height&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&typeof node.animate==='function'){
   const sx=first.width/last.width,sy=first.height/last.height;
   const radius=(selected?24:Math.min(first.height/2,28));
   motion.current=node.animate([
    {transform:'translate('+(first.left-last.left)+'px,'+(first.top-last.top)+'px) scale('+sx+','+sy+')',borderRadius:radius/sx+'px / '+radius/sy+'px',backgroundColor:before.color},
    {transform:'none',borderRadius:getComputedStyle(node).borderRadius,backgroundColor:getComputedStyle(node).backgroundColor},
   ],{duration:360,easing:'cubic-bezier(.22,.8,.22,1)'});
  }
  if(selected)toggle.current?.focus({preventScroll:true});
 },[selected]);
 useEffect(()=>()=>motion.current?.cancel(),[]);
 useEffect(()=>{
  if(selected||!focusDate.current||q.isPending)return;
  const target=calendar.current?.querySelector<HTMLButtonElement>('button[data-date="'+focusDate.current+'"]');
  (target??calendar.current)?.focus({preventScroll:true});focusDate.current=null;
 },[selected,q.isPending]);
 return <>
  <Heading kicker="MY JOURNAL" title="개인 기록장" description={selected?undefined:'달력에서 날짜를 골라 하루를 기록해 보세요.'}/>
  <div className={'journal-workspace'+(selected?' has-day':'')}>
   <div className="journal-calendar" id="journal-calendar" ref={calendar} tabIndex={-1}>
    {selected?<button type="button" className="calendar-island" ref={toggle} onClick={()=>changeDate(null)} aria-label="마음 달력 열기" aria-expanded={false}><CalendarDays size={24}/><ChevronDown size={15}/></button>:<div className="calendar-sheet">
     <h2><CalendarDays size={20}/> 마음 달력</h2>
     <div className="cal-head"><button className="icon-button" aria-label="이전 달" onClick={()=>move(-1)}><ChevronLeft/></button><strong>{y}년 {m}월</strong><button className="icon-button" aria-label="다음 달" disabled={month>=today.slice(0,7)} onClick={()=>move(1)}><ChevronRight/></button></div>
     <Load query={q}><div className="mood-calendar">{'일 월 화 수 목 금 토'.split(' ').map(x=><small key={x}>{x}</small>)}{Array.from({length:first},(_,i)=><span key={'blank'+i}/>)}{Array.from({length:count},(_,i)=>{
      const date=month+'-'+String(i+1).padStart(2,'0'),item=q.data?.days.find(x=>x.date===date),mood=moods.find(x=>x[0]===item?.mood);
      return <button key={date} data-date={date} aria-label={date+(mood?' · '+mood[1]:'')} aria-current={date===today?'date':undefined} disabled={date>today} onClick={()=>changeDate(date)}><span className="calendar-date">{i+1}</span><MoodFace className="calendar-face" mood={mood?.[0]??null} recorded={!!item?.entryCount}/></button>;
     })}</div></Load>
    </div>}
   </div>
   {selected&&(day.data?<DayEditor key={selected} data={day.data} saveToAnalyze={saveToAnalyze}/>:<div className="journal-mood journal-load"><Load query={day}>{null}</Load></div>)}
  </div>
 </>;
}

function useDayCache(path:string,date:string){
 const client=useQueryClient();
 return (patch:Partial<Day>)=>{
  client.setQueryData<Day>([path],old=>old?{...old,...patch}:undefined);
  const monthKey=[`/journal/month?month=${date.slice(0,7)}`];
  const mood=patch.mood;
  if(mood!==undefined)client.setQueryData<Month>(monthKey,old=>{
   if(!old)return undefined;
   const day=old.days.find(row=>row.date===date);
   const next={...day,date,mood,entryCount:(day?.entryCount??0)+Number(!!mood)-Number(!!day?.mood)};
   return {...old,days:day?old.days.map(row=>row.date===date?next:row):[...old.days,next]};
  });
  void client.invalidateQueries({queryKey:monthKey});
  void client.invalidateQueries({queryKey:[checkInPath]});
 };
}

function DayEditor({data,saveToAnalyze}:{data:Day;saveToAnalyze:boolean}){
 const path=`/journal/days/${data.date}`,patch=useDayCache(path,data.date);
 const [safety,setSafety]=useState<Safety|null>(null);const action=useAction();
 const noteSave=useRef<SaveRecord>(null),drawingSave=useRef<SaveRecord>(null),daySave=useAction();
 const [mood,setMood]=useState(data.mood),[folded,setFolded]=useState(false);
 const moodToggle=useRef<HTMLButtonElement>(null),picker=useRef<HTMLDivElement>(null),moveFocus=useRef(false);
 const current=moods.find(([value])=>value===mood);
 const moodSave=useAutosave(async(next:Mood)=>{
  await api(path+'/mood','PUT',{mood:next});
  patch({mood:next});
 });
 function fold(value:boolean){moveFocus.current=true;setFolded(value);}
 function updateMood(next:Mood){setMood(next);moodSave.queue(next);fold(true);}
 function saveJournal(){
  void daySave.act(async()=>{
   const outcomes=await Promise.allSettled([noteSave.current?.(),drawingSave.current?.()]);
   const failed=outcomes.find(result=>result.status==='rejected');
   if(failed)throw failed.reason;
  });
 }
 useLayoutEffect(()=>{
  if(!moveFocus.current)return;
  moveFocus.current=false;
  const target=folded?moodToggle.current:picker.current?.querySelector<HTMLInputElement>('input:checked');
  target?.focus({preventScroll:true});
 },[folded]);
 return <>
  <section className={'journal-mood mood-row'+(folded?' mood-folded':'')} aria-labelledby="journal-mood-title">
   <div className="mood-island">
    {folded&&current&&<MoodFace className="mood-island-face" mood={current[0]}/>}
    <div><h2 id="journal-mood-title">이날의 기분</h2><time dateTime={data.date}><span className="mood-full-date">{data.date}</span><span className="mood-short-date" aria-hidden="true">{data.date.slice(5).replace('-','.')}</span></time></div>
    {folded&&current&&<button type="button" className="mood-island-toggle" ref={moodToggle} aria-label={`${current[1]} · 기분 선택 펼치기`} aria-expanded={false} aria-controls="journal-mood-picker" onClick={()=>fold(false)}/>}
   </div>
   <div className="mood-picker-slot" id="journal-mood-picker" ref={picker} inert={folded} aria-hidden={folded}>
    <MoodPicker value={mood} onChange={updateMood} onReselect={()=>fold(true)}/>
   </div>
  </section>
  <div className="journal-day-content"><PrivateSafetyNotice notice={safety}/>
   {moodSave.status.state==='failed'&&<SaveIndicator {...moodSave}/>}
   <div className="journal-day-columns">
    <Panel title="커뮤니티 활동" className="journal-activity"><Activity date={data.date} path={path}/></Panel>
    <Panel title="드로잉" className="journal-drawing"><DrawingPad path={path} drawing={data.drawing} saveRef={saveToAnalyze?drawingSave:undefined} onSaved={drawing=>patch({drawing})}/>{!saveToAnalyze&&data.drawing&&<><AnalysisStatus state={data.drawing.analysisState} url={path+'/analysis-retry'} payload={{source:'DRAWING',expectedVersion:data.drawing.version}} keys={[path]} label="그림 분석"/><button type="button" className="button small" disabled={action.busy} onClick={()=>action.act(()=>api(path+'/analysis-corrections',data.drawing!.excludedFromSuggestion?'DELETE':'PUT',{source:'DRAWING',sourceVersion:data.drawing!.version}),undefined,[path,checkInPath])}>{data.drawing.excludedFromSuggestion?'도움 제안에 다시 반영':'도움 제안에서 제외'}</button><Feedback message={action.message}/></>}</Panel>
   </div>
   <Panel title="일지" className="journal-note">
    <TextEditor path={path+'/note'} entry={data.note} label="이날의 일지" saveRef={saveToAnalyze?noteSave:undefined} analysisState={data.noteAnalysisState} onSaved={(note,noteAnalysisState)=>patch({note,noteAnalysisState:noteAnalysisState??'DISABLED'})} onSafety={setSafety}/>
    {saveToAnalyze&&<><div className="actions end"><button type="button" className="button primary" disabled={daySave.busy} onClick={saveJournal}>{daySave.busy?'저장 중…':'일지 저장'}</button></div><Feedback message={daySave.message}/></>}
    {!saveToAnalyze&&data.note&&<AnalysisStatus state={data.noteAnalysisState} url={path+'/analysis-retry'} payload={{source:'NOTE',expectedVersion:data.note.version}} keys={[path]} label="일지 문장 분석"/>}
   </Panel>
   {data.summary&&<Panel title="저장한 메모" className="journal-note"><TextEditor path={path+'/summary'} entry={data.summary} label="저장한 메모" onSaved={summary=>patch({summary})}/></Panel>}
  </div>
 </>;
}

function TextEditor({path,entry,label,onSaved,onSafety,saveRef,analysisState}:{path:string;entry:TextEntry|null;label:string;onSaved:(entry:TextEntry|null,state?:AnalysisState)=>void;onSafety?:(notice:Safety)=>void;saveRef?:Ref<SaveRecord>;analysisState?:AnalysisState}){
 const [text,setText]=useState(entry?.text??''),version=useRef(entry?.version??0);
 async function write(next:string){
  if(!next.trim()){
   if(!version.current)return;
   await api(path,'DELETE',{expectedVersion:version.current});
   version.current=0;onSaved(null);return;
  }
  const r=await api<TextEntry & {analysisState?:AnalysisState;safetyNotice?:Safety}>(path,'PUT',{text:next,expectedVersion:version.current});
  version.current=r.version;onSaved({version:r.version,text:r.text},r.analysisState);if(r.safetyNotice)onSafety?.(r.safetyNotice);
 }
 const save=useAutosave(write,650);
 useImperativeHandle(saveRef,()=>async()=>{
  const needsAnalysis=analysisState==='DISABLED'||analysisState==='UNAVAILABLE';
  if(text.trim()!==(entry?.text??'').trim()||needsAnalysis&&text.trim())await write(text);
 });
 return <>
  <textarea aria-label={label} rows={4} maxLength={8000} value={text} placeholder="이날 있었던 일을 남겨 보세요." onChange={e=>{const next=e.target.value;setText(next);if(!saveRef)save.queue(next);}} onBlur={saveRef?undefined:()=>void save.flush()}/>
  {!saveRef&&<SaveIndicator {...save}/>}
 </>;
}

type ActivityItem={type:string;postId:string;title:string;createdAt:string};
const activityGroups=[['VIEWED','내가 본 글'],['POSTED','내가 쓴 글'],['COMMENTED','댓글 단 글']] as const;
function Activity({path,date}:{path:string;date:string}){
 return <div className="activity-groups">{activityGroups.map(([type,label])=><ActivityGroup key={type} path={path} date={date} type={type} label={label}/>)}</div>;
}
function ActivityGroup({path,date,type,label}:{path:string;date:string;type:string;label:string}){
 const q=ask<List<ActivityItem>>(`${path}/activities?type=${type}`);
 return <div className="activity-group"><h4>{label}</h4><Load query={q}>{q.data?.items.length?q.data.items.map((row,i)=><Link to={`/posts/${row.postId}`} state={{journalDate:date}} className="activity-link" key={`${row.postId}-${i}`}><span>{row.title}</span><ArrowRight size={15}/></Link>):<Empty>아직 없어요.</Empty>}</Load></div>;
}

function DrawingPad({path,drawing,onSaved,saveRef}:{path:string;drawing:Drawing|null;onSaved:(drawing:Drawing|null)=>void;saveRef?:Ref<SaveRecord>}){
 const ref=useRef<HTMLCanvasElement>(null),history=useRef<ImageData[]>([]),pointer=useRef<number|null>(null),last=useRef([0,0]);
 const original=useRef(drawing?.version??0),version=useRef(original.current);
 const draftVersion=useRef(0),savedDraft=useRef(0);
 const [color,setColor]=useState('#7059cf'),[size,setSize]=useState(7),[eraser,setEraser]=useState(false),[undo,setUndo]=useState(0);
 const [ready,setReady]=useState(!original.current),[loadError,setLoadError]=useState(''),[attempt,setAttempt]=useState(0);
 async function upload(snapshot:Promise<Blob|null>){
  const png=await snapshot;if(!png)throw new Error('그림을 저장하지 못했어요. 실행 취소 후 다시 그려 보세요.');
  const form=new FormData();form.append('file',png,'drawing.png');form.append('expectedVersion',String(version.current));
  const result=await api<Drawing>(path+'/drawing','PUT',form);version.current=result.version;onSaved(result);
 }
 const save=useAutosave(upload);
 function ctx(){return ref.current!.getContext('2d',{willReadFrequently:true})!;}
 function clear(){const c=ref.current!,g=ctx();g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);}
 useEffect(()=>{
  clear();if(!original.current)return;
  const img=new Image();
  img.onload=()=>{const c=ref.current!;ctx().drawImage(img,0,0,c.width,c.height);setReady(true);};
  img.onerror=()=>setLoadError('그림을 불러오지 못했어요.');
  img.src=`/api/v1${path}/drawing?v=${original.current}`;
  return()=>{img.onload=null;img.onerror=null;};
 },[path,attempt]);
 function snapshot(){
  const canvas=ref.current!;
  return new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
 }
 useImperativeHandle(saveRef,()=>async()=>{
  const captured=draftVersion.current;
  if(captured===savedDraft.current){
   if(!drawing||drawing.analysisState==='PENDING')return;
   const result=await api<{analysisState:AnalysisState}>(path+'/analysis-retry','POST',{source:'DRAWING',expectedVersion:version.current});
   onSaved({...drawing,analysisState:result.analysisState});
   return;
  }
  await upload(snapshot());
  savedDraft.current=captured;
 });
 function remember(){const c=ref.current!;history.current=[...history.current.slice(-7),ctx().getImageData(0,0,c.width,c.height)];setUndo(history.current.length);}
 function point(e:PointerEvent<HTMLCanvasElement>){const c=e.currentTarget,r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height];}
 function stroke(x:number[],y:number[]){const g=ctx();g.strokeStyle=eraser?'#fff':color;g.lineWidth=size;g.lineCap='round';g.lineJoin='round';g.beginPath();g.moveTo(x[0],x[1]);g.lineTo(y[0]+.01,y[1]);g.stroke();}
 function finish(e:PointerEvent<HTMLCanvasElement>){if(pointer.current!==e.pointerId)return;pointer.current=null;}
 return <>
  <div className="canvas-tools">
   <button className={'button small '+(!eraser?'selected':'')} onClick={()=>setEraser(false)} aria-pressed={!eraser}><PenTool size={16}/> 펜</button>
   <label>색 <input type="color" value={color} onChange={e=>{setColor(e.target.value);setEraser(false);}}/></label>
   <label>굵기 <input type="range" min="2" max="30" value={size} onChange={e=>setSize(+e.target.value)}/></label>
   <button className={'button small '+(eraser?'selected':'')} onClick={()=>setEraser(true)} aria-pressed={eraser}><Eraser size={16}/> 지우개</button>
   <button className="button small" disabled={!undo} onClick={()=>{const frame=history.current.pop();if(frame){ctx().putImageData(frame,0,0);draftVersion.current++;}setUndo(history.current.length);}}><Undo2 size={16}/> 실행 취소</button>
   <button className="button small" disabled={!ready} onClick={()=>{remember();clear();draftVersion.current++;}}><Trash2 size={16}/> 전체 지우기</button>
  </div>
  <canvas ref={ref} width={720} height={420} aria-label="그림 그리기 영역"
   onPointerDown={e=>{if(!ready||e.button!==0||pointer.current!==null)return;e.currentTarget.setPointerCapture(e.pointerId);remember();draftVersion.current++;pointer.current=e.pointerId;last.current=point(e);stroke(last.current,last.current);}}
   onPointerMove={e=>{if(pointer.current!==e.pointerId)return;const p=point(e);stroke(last.current,p);last.current=p;}}
   onLostPointerCapture={finish} onPointerUp={finish} onPointerCancel={finish}/>
  {!saveRef&&<div className="actions end"><button type="button" className="button primary" disabled={!ready||save.status.state==='saving'} onClick={()=>save.queue(snapshot())}>그림 저장</button></div>}
  <Feedback message={loadError}/>{loadError&&<button type="button" className="button small" onClick={()=>{setLoadError('');setAttempt(v=>v+1);}}>그림 다시 불러오기</button>}
  {!saveRef&&<SaveIndicator {...save}/>}
 </>;
}
