import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent} from 'react';
import {ArrowRight,CalendarDays,ChevronDown,ChevronLeft,ChevronRight,Eraser,PenTool,Undo2,Trash2} from 'lucide-react';
import {Link,useSearchParams} from 'react-router-dom';
import {useQueryClient} from '@tanstack/react-query';
import {api,ask,kst,moods,type List,type Mood,type Safety} from './api';
import {Empty,Feedback,Heading,Load,MoodPicker,Panel,SafetyBox} from './ui';
import {SaveIndicator,useAutosave} from './autosave';

type TextEntry={version:number;text:string};
type Drawing={version:number};
type Day={date:string;mood:Mood|null;drawing:Drawing|null;note:TextEntry|null;summary:TextEntry|null};
type Month={days:{date:string;mood:Mood|null;entryCount:number;activityCount:number}[]};

export function Journal(){
 const today=kst(),[params,setParams]=useSearchParams(),requested=params.get('date')??'';
 const selected=/^\d{4}-\d{2}-\d{2}$/.test(requested)&&requested<=today&&Number.isFinite(Date.parse(requested))&&new Date(requested).toISOString().slice(0,10)===requested?requested:null;
 const [month,setMonth]=useState((selected??today).slice(0,7)),[safe,setSafe]=useState<Safety|null>(null);
 const calendar=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null);
 const previous=useRef<DOMRect|null>(null),motion=useRef<Animation|null>(null),focusDate=useRef<string|null>(null);
 const q=ask<Month>(selected?undefined:'/journal/month?month='+month);
 const day=ask<Day>(selected?'/journal/days/'+selected:undefined);
 const [y,m]=month.split('-').map(Number),first=new Date(Date.UTC(y,m-1,1)).getUTCDay(),count=new Date(Date.UTC(y,m,0)).getUTCDate();
 function move(amount:number){setMonth(new Date(Date.UTC(y,m-1+amount,1)).toISOString().slice(0,7));}
 function changeDate(date:string|null){
  const surface=calendar.current;
  if(surface&&surface.getBoundingClientRect().top<75)window.scrollTo({top:0,behavior:'instant'});
  previous.current=surface?.getBoundingClientRect()??null;
  focusDate.current=date?null:selected;
  if(!date&&selected)setMonth(selected.slice(0,7));
  setSafe(null);
  const next=new URLSearchParams(params);
  if(date)next.set('date',date);else next.delete('date');
  setParams(next,{replace:true,preventScrollReset:true});
 }
 useLayoutEffect(()=>{
  const first=previous.current,node=calendar.current;previous.current=null;
  if(!first||!node)return;
  motion.current?.cancel();
  const last=node.getBoundingClientRect();
  if(last.width&&last.height&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&typeof node.animate==='function'){
   const sx=first.width/last.width,sy=first.height/last.height;
   const radius=(selected?24:Math.min(first.height/2,28));
   motion.current=node.animate([
    {transform:'translate('+(first.left-last.left)+'px,'+(first.top-last.top)+'px) scale('+sx+','+sy+')',borderRadius:radius/sx+'px / '+radius/sy+'px',backgroundColor:selected?'#fff':'#382b53'},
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
  {safe&&selected&&<SafetyBox value={safe}/>}
  <div className={'journal-workspace'+(selected?' has-day':'')}>
   <div className="journal-calendar" id="journal-calendar" ref={calendar} tabIndex={-1}>
    {selected?<button type="button" className="calendar-island" ref={toggle} onClick={()=>changeDate(null)} aria-label="마음 달력 열기" aria-expanded={false}><CalendarDays size={24}/><ChevronDown size={15}/></button>:<div className="calendar-sheet">
     <h2><CalendarDays size={20}/> 마음 달력</h2>
     <div className="cal-head"><button className="icon-button" aria-label="이전 달" onClick={()=>move(-1)}><ChevronLeft/></button><strong>{y}년 {m}월</strong><button className="icon-button" aria-label="다음 달" disabled={month>=today.slice(0,7)} onClick={()=>move(1)}><ChevronRight/></button></div>
     <Load query={q}><div className="calendar">{'일 월 화 수 목 금 토'.split(' ').map(x=><small key={x}>{x}</small>)}{Array.from({length:first},(_,i)=><span key={'blank'+i}/>)}{Array.from({length:count},(_,i)=>{
      const date=month+'-'+String(i+1).padStart(2,'0'),item=q.data?.days.find(x=>x.date===date),mood=moods.find(x=>x[0]===item?.mood);
      return <button key={date} data-date={date} aria-label={date+(mood?' · '+mood[1]:'')+' · 활동 '+(item?.activityCount??0)+'건'} aria-current={date===today?'date':undefined} disabled={date>today} onClick={()=>changeDate(date)}><span className="calendar-date">{i+1}{mood&&<span className="calendar-emoji" aria-hidden="true">{mood[2]}</span>}</span><span aria-hidden="true" className="calendar-marker">{item?.activityCount||(item?.entryCount&&!mood?'·':'')}</span></button>;
     })}</div></Load>
    </div>}
   </div>
   {selected&&(day.data?<DayEditor key={selected} data={day.data} onSafety={setSafe}/>:<div className="journal-mood journal-load"><Load query={day}>{null}</Load></div>)}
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
   const next={date,mood,entryCount:(day?.entryCount??0)+Number(!!mood)-Number(!!day?.mood),activityCount:day?.activityCount??0};
   return {...old,days:day?old.days.map(row=>row.date===date?next:row):[...old.days,next]};
  });
  void client.invalidateQueries({queryKey:monthKey});
 };
}

function DayEditor({data,onSafety}:{data:Day;onSafety:(s:Safety)=>void}){
 const path=`/journal/days/${data.date}`,patch=useDayCache(path,data.date);
 const [mood,setMood]=useState(data.mood),[folded,setFolded]=useState(false);
 const moodToggle=useRef<HTMLButtonElement>(null),picker=useRef<HTMLDivElement>(null),moveFocus=useRef(false);
 const current=moods.find(([value])=>value===mood);
 const moodSave=useAutosave(async(next:Mood)=>{
  await api(path+'/mood','PUT',{mood:next});
  patch({mood:next});
 });
 function fold(value:boolean){moveFocus.current=true;setFolded(value);}
 function updateMood(next:Mood){setMood(next);moodSave.queue(next);fold(true);}
 useLayoutEffect(()=>{
  if(!moveFocus.current)return;
  moveFocus.current=false;
  const target=folded?moodToggle.current:picker.current?.querySelector<HTMLInputElement>('input:checked');
  target?.focus({preventScroll:true});
 },[folded]);
 return <>
  <section className={'journal-mood mood-row'+(folded?' mood-folded':'')} aria-labelledby="journal-mood-title">
   <div className="mood-island">
    {folded&&current&&<span className="mood-island-emoji" style={{background:current[3]}} aria-hidden="true">{current[2]}</span>}
    <div><h2 id="journal-mood-title">이날의 기분</h2><time dateTime={data.date}><span className="mood-full-date">{data.date}</span><span className="mood-short-date" aria-hidden="true">{data.date.slice(5).replace('-','.')}</span></time></div>
    {folded&&current&&<button type="button" className="mood-island-toggle" ref={moodToggle} aria-label={`${current[1]} · 기분 선택 펼치기`} aria-expanded={false} aria-controls="journal-mood-picker" onClick={()=>fold(false)}/>}
   </div>
   <div className="mood-picker-slot" id="journal-mood-picker" ref={picker} inert={folded} aria-hidden={folded}>
    <MoodPicker value={mood} onChange={updateMood} onReselect={()=>fold(true)}/>
   </div>
  </section>
  <div className="journal-day-content">
   {moodSave.status.state==='failed'&&<SaveIndicator {...moodSave}/>}
   <div className="journal-day-columns">
    <Panel title="커뮤니티 활동" className="journal-activity"><Activity date={data.date} path={path}/></Panel>
    <Panel title="드로잉" className="journal-drawing"><DrawingPad path={path} drawing={data.drawing} onSaved={drawing=>patch({drawing})}/></Panel>
   </div>
   <Panel title="일지" className="journal-note"><TextEditor path={path+'/note'} entry={data.note} label="이날의 일지" onSaved={note=>patch({note})} onSafety={onSafety}/></Panel>
   {data.summary&&<Panel title="대화 요약" className="journal-note"><TextEditor path={path+'/summary'} entry={data.summary} label="대화 요약" onSaved={summary=>patch({summary})} onSafety={onSafety}/></Panel>}
  </div>
 </>;
}

function TextEditor({path,entry,label,onSaved,onSafety}:{path:string;entry:TextEntry|null;label:string;onSaved:(entry:TextEntry|null)=>void;onSafety:(s:Safety)=>void}){
 const [text,setText]=useState(entry?.text??''),version=useRef(entry?.version??0),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const save=useAutosave(async(next:string)=>{
  if(!next.trim()){
   if(!version.current)return;
   await api(path,'DELETE',{expectedVersion:version.current});
   version.current=0;onSaved(null);return;
  }
  const r=await api<TextEntry&{safetyNotice?:Safety}>(path,'PUT',{text:next,expectedVersion:version.current});
  version.current=r.version;onSaved({version:r.version,text:r.text});
  if(r.safetyNotice&&mounted.current)onSafety(r.safetyNotice);
 },650);
 return <><textarea aria-label={label} rows={4} maxLength={8000} value={text} placeholder="이날 있었던 일을 남겨 보세요." onChange={e=>{setText(e.target.value);save.queue(e.target.value);}} onBlur={()=>void save.flush()}/><SaveIndicator {...save}/></>;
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

function DrawingPad({path,drawing,onSaved}:{path:string;drawing:Drawing|null;onSaved:(drawing:Drawing|null)=>void}){
 const ref=useRef<HTMLCanvasElement>(null),history=useRef<ImageData[]>([]),pointer=useRef<number|null>(null),last=useRef([0,0]);
 const original=useRef(drawing?.version??0),version=useRef(original.current);
 const [color,setColor]=useState('#7059cf'),[size,setSize]=useState(7),[eraser,setEraser]=useState(false),[undo,setUndo]=useState(0);
 const [ready,setReady]=useState(!original.current),[loadError,setLoadError]=useState(''),[attempt,setAttempt]=useState(0);
 const save=useAutosave(async(snapshot:Promise<Blob|null>|null)=>{
  if(!snapshot){
   if(version.current)await api(path+'/drawing','DELETE',{expectedVersion:version.current});
   version.current=0;onSaved(null);return;
  }
  const png=await snapshot;if(!png)throw new Error('그림을 저장하지 못했어요. 실행 취소 후 다시 그려 보세요.');
  const form=new FormData();form.append('file',png,'drawing.png');form.append('expectedVersion',String(version.current));
  const result=await api<Drawing>(path+'/drawing','PUT',form);version.current=result.version;onSaved(result);
 });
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
 function commit(){
  // Capture before the next stroke; the upload may wait behind an in-flight save.
  const canvas=ref.current!;
  save.queue(new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png')));
 }
 function remember(){const c=ref.current!;history.current=[...history.current.slice(-7),ctx().getImageData(0,0,c.width,c.height)];setUndo(history.current.length);}
 function point(e:PointerEvent<HTMLCanvasElement>){const c=e.currentTarget,r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height];}
 function stroke(x:number[],y:number[]){const g=ctx();g.strokeStyle=eraser?'#fff':color;g.lineWidth=size;g.lineCap='round';g.lineJoin='round';g.beginPath();g.moveTo(x[0],x[1]);g.lineTo(y[0]+.01,y[1]);g.stroke();}
 function finish(e:PointerEvent<HTMLCanvasElement>){if(pointer.current!==e.pointerId)return;pointer.current=null;commit();}
 return <>
  <div className="canvas-tools">
   <button className={'button small '+(!eraser?'selected':'')} onClick={()=>setEraser(false)} aria-pressed={!eraser}><PenTool size={16}/> 펜</button>
   <label>색 <input type="color" value={color} onChange={e=>{setColor(e.target.value);setEraser(false);}}/></label>
   <label>굵기 <input type="range" min="2" max="30" value={size} onChange={e=>setSize(+e.target.value)}/></label>
   <button className={'button small '+(eraser?'selected':'')} onClick={()=>setEraser(true)} aria-pressed={eraser}><Eraser size={16}/> 지우개</button>
   <button className="button small" disabled={!undo} onClick={()=>{const frame=history.current.pop();if(frame){ctx().putImageData(frame,0,0);commit();}setUndo(history.current.length);}}><Undo2 size={16}/> 실행 취소</button>
   <button className="button small" disabled={!ready} onClick={()=>{remember();clear();save.queue(null);}}><Trash2 size={16}/> 전체 지우기</button>
  </div>
  <canvas ref={ref} width={720} height={420} aria-label="그림 그리기 영역"
   onPointerDown={e=>{if(!ready||e.button!==0||pointer.current!==null)return;e.currentTarget.setPointerCapture(e.pointerId);remember();pointer.current=e.pointerId;last.current=point(e);stroke(last.current,last.current);}}
   onPointerMove={e=>{if(pointer.current!==e.pointerId)return;const p=point(e);stroke(last.current,p);last.current=p;}}
   onLostPointerCapture={finish} onPointerUp={finish} onPointerCancel={finish}/>
  <Feedback message={loadError}/>{loadError&&<button type="button" className="button small" onClick={()=>{setLoadError('');setAttempt(v=>v+1);}}>그림 다시 불러오기</button>}
  <SaveIndicator {...save}/>
 </>;
}
