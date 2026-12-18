import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {ArrowRight,CalendarDays,ChevronLeft,ChevronRight,Eraser,PenTool,Undo2,Trash2} from 'lucide-react';
import {Link,useSearchParams} from 'react-router-dom';
import {useQueryClient} from '@tanstack/react-query';
import {api,ask,kst,moods,type List,type Mood,type Safety} from './api';
import {Empty,Feedback,Heading,Load,MoodPicker,Panel,SafetyBox} from './ui';
import {SaveIndicator,useAutosave} from './autosave';

type TextEntry={version:number;text:string};
type Drawing={version:number};
type Day={date:string;mood:Mood|null;drawing:Drawing|null;note:TextEntry|null;summary:TextEntry|null};
type Month={days:{date:string;mood:Mood|null;entryCount:number;activityCount:number}[];moodCounts:Record<Mood,number>;moodDays:number};

export function Journal(){
 const today=kst(),[params]=useSearchParams();
 const initial=params.get('date')??'';
 const hasDate=/^\d{4}-\d{2}-\d{2}$/.test(initial)&&initial<=today&&Number.isFinite(Date.parse(initial))&&new Date(initial).toISOString().slice(0,10)===initial;
 const [month,setMonth]=useState((hasDate?initial:today).slice(0,7)),[selected,setSelected]=useState(hasDate?initial:today);
 const [expanded,expand]=useState(hasDate),[safe,setSafe]=useState<Safety|null>(null);
 const record=useRef<HTMLDivElement>(null);
 const q=ask<Month>(`/journal/month?month=${month}`),day=ask<Day>(`/journal/days/${selected}`);
 const [y,m]=month.split('-').map(Number),first=new Date(Date.UTC(y,m-1,1)).getUTCDay(),count=new Date(Date.UTC(y,m,0)).getUTCDate();
 function move(amount:number){setMonth(new Date(Date.UTC(y,m-1+amount,1)).toISOString().slice(0,7));}
 function select(date:string){
  setSelected(date);expand(true);setSafe(null);
  if(window.matchMedia('(max-width: 760px)').matches){
   const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
   record.current?.focus({preventScroll:true});
   record.current?.scrollIntoView({block:'start',behavior:reduced?'auto':'smooth'});
  }
 }
 return <>
  <Heading kicker="MY JOURNAL" title="개인 기록장" description="날짜별 기분과 그림, 커뮤니티 활동을 한곳에 모아 봐요."/>
  {safe&&<SafetyBox value={safe}/>}
  <div className={'journal-grid record-layout'+(expanded?' record-expanded':'')}>
   <div className="stack journal-overview">
    <Panel title="마음 달력" icon={<CalendarDays size={19}/>}>
     <div className="cal-head"><button className="icon-button" aria-label="이전 달" onClick={()=>move(-1)}><ChevronLeft/></button><strong>{y}년 {m}월</strong><button className="icon-button" aria-label="다음 달" disabled={month>=today.slice(0,7)} onClick={()=>move(1)}><ChevronRight/></button></div>
     <Load query={q}><div className="calendar">{'일 월 화 수 목 금 토'.split(' ').map(x=><small key={x}>{x}</small>)}{Array.from({length:first},(_,i)=><span key={'blank'+i}/>)}{Array.from({length:count},(_,i)=>{
      const date=`${month}-${String(i+1).padStart(2,'0')}`,item=q.data?.days.find(x=>x.date===date),mood=moods.find(x=>x[0]===item?.mood);
      return <button key={date} aria-label={`${date}${mood?' · '+mood[1]:''} · 활동 ${item?.activityCount??0}건`} aria-pressed={selected===date} aria-current={date===today?'date':undefined} disabled={date>today} className={selected===date?'selected':''} onClick={()=>select(date)}><span>{i+1}</span><span aria-hidden="true" className="calendar-marker">{mood?.[2]??(item?.entryCount?'·':'')}{item?.activityCount?` ${item.activityCount}`:''}</span></button>;
     })}</div></Load>
    </Panel>
    <Panel title="이번 달 마음 분포" caption={`기분을 기록한 ${q.data?.moodDays??0}일 기준`}>
     <div className="bars">{moods.map(([key,label,emoji,color])=>{const n=q.data?.moodCounts[key]??0,p=q.data?.moodDays?Math.round(n/q.data.moodDays*100):0;return <div key={key}><span>{emoji} {label}</span><i><b style={{width:p+'%',background:color}}/></i><strong>{p}%</strong></div>;})}</div>
    </Panel>
   </div>
   <div className="record-detail" ref={record} tabIndex={-1} aria-label="선택한 날짜의 기록">
    <Load query={day}>{day.data&&<DayEditor key={selected} data={day.data} onSafety={setSafe}/>}</Load>
   </div>
  </div>
 </>;
}

function useDayCache(path:string,date:string){
 const client=useQueryClient();
 return (patch:Partial<Day>)=>{
  client.setQueryData<Day>([path],old=>old?{...old,...patch}:undefined);
  void client.invalidateQueries({queryKey:[`/journal/month?month=${date.slice(0,7)}`]});
 };
}

function DayEditor({data,onSafety}:{data:Day;onSafety:(s:Safety)=>void}){
 const path=`/journal/days/${data.date}`,patch=useDayCache(path,data.date);
 const [mood,setMood]=useState(data.mood);
 const moodSave=useAutosave(async(next:Mood|null)=>{
  await (next?api(path+'/mood','PUT',{mood:next}):api(path+'/mood','DELETE'));
  patch({mood:next});
 });
 function updateMood(next:Mood|null){setMood(next);moodSave.queue(next);}
 return <Panel title={`${data.date} 기록`} caption="기분과 그림, 학교에서 나눈 이야기를 모아 봐요." className="record-panel">
  <div className="record-block"><h3>이날의 기분</h3><MoodPicker value={mood} onChange={updateMood}/>
   {mood&&<button className="link-button" onClick={()=>updateMood(null)}>기분 기록 지우기</button>}
   <SaveIndicator {...moodSave}/>
  </div>
  <div className="record-block"><h3>드로잉</h3><DrawingPad path={path} drawing={data.drawing} onSaved={drawing=>patch({drawing})}/></div>
  <div className="record-block"><h3>커뮤니티 활동</h3><Activity date={data.date} path={path}/></div>
  <div className="record-block"><h3>일지</h3><TextEditor path={path+'/note'} entry={data.note} label="이날의 일지" onSaved={note=>patch({note})} onSafety={onSafety}/></div>
  {data.summary&&<div className="record-block"><h3>대화 요약</h3><TextEditor path={path+'/summary'} entry={data.summary} label="대화 요약" onSaved={summary=>patch({summary})} onSafety={onSafety}/></div>}
 </Panel>;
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
  <p className="muted">마우스나 터치로 그려 보세요. 한 획이 끝날 때마다 저장돼요.</p>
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
