import {useState} from 'react';
import {useInfiniteQuery} from '@tanstack/react-query';
import {api,ask,moods,regions,time,useAction,type List,type Mood} from './api';
import {Empty,Feedback,Heading,Load,Panel} from './ui';

type School={id:string;name:string;regionCode:string;scorePreview?:boolean};
type Class={id:string;name:string;enrollment:number};
type ScoreAnalysisState='NO_RECORD'|'DISABLED'|'PENDING'|'READY'|'UNAVAILABLE'|'EXCLUDED';
type Day={date:string;mood:Mood|null;moodPoints:number;textPoints:number;drawingPoints:number;points:number;notePoints:number;postPoints:number;commentPoints:number;chatPoints:number;hasChat:boolean;noteAnalysisState:ScoreAnalysisState;drawingAnalysisState:ScoreAnalysisState};
type Student={id:string;name:string;email?:string;total:number;meetsThreshold:boolean;days:Day[]};
type ScorePage=List<Student>&{date:string;threshold:number;drawingScoring:boolean};
type Invitation={inviteCode:string;expiresAt:string};
const schoolsPath='/platform/schools';
const analysisLabel:Record<ScoreAnalysisState,string>={NO_RECORD:'기록 없음',DISABLED:'분석 꺼짐',PENDING:'분석 대기 중',READY:'분석 완료',UNAVAILABLE:'분석 실패',EXCLUDED:'반영 제외'};

export function Platform(){
 const schools=ask<List<School>>(schoolsPath);
 const [selectedSchool,setSchool]=useState(''),[selectedClass,setClass]=useState('');
 const [invitation,setInvitation]=useState<Invitation|null>(null);
 const a=useAction();
 const school=selectedSchool?schools.data?.items.find(row=>row.id===selectedSchool):schools.data?.items[0];
 const path=school?`${schoolsPath}/${school.id}/classes`:undefined;
 const classes=ask<List<Class>>(path);
 const cls=selectedClass?classes.data?.items.find(row=>row.id===selectedClass):classes.data?.items[0];

 function pickSchool(id:string){
  setSchool(id);setClass('');setInvitation(null);
 }

 return <><Heading title="전체 학교 운영"/><Feedback message={a.message}/>
  <div className="two-grid">
   <Panel title="학교 등록">
    <form onSubmit={e=>{
     e.preventDefault();
     const form=e.currentTarget,body=Object.fromEntries(new FormData(form));
     void a.act(()=>api<School>(schoolsPath,'POST',body),value=>{form.reset();pickSchool(value.id);},[schoolsPath]);
    }}>
     <label>학교 이름<input name="name" required maxLength={100}/></label>
     <label>시·도<select name="regionCode">{Object.entries(regions).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label>
     <button className="button primary" disabled={a.busy}>학교 등록</button>
    </form>
   </Panel>
   <Panel title="학교 선택">
    <Load query={schools}>
     {school?<><label htmlFor="platform-school">학교</label><select id="platform-school" value={school.id} disabled={a.busy} onChange={e=>pickSchool(e.target.value)}>
      {schools.data?.items.map(row=><option key={row.id} value={row.id}>{row.name} · {regions[row.regionCode]}</option>)}
     </select></>:<Empty>등록된 학교가 없어요.</Empty>}
    </Load>
    {school&&<div className="stack spaced">
     <button className="button" disabled={a.busy} onClick={()=>a.act(
      ()=>api<Invitation>(`${schoolsPath}/${school.id}/administrator-invitations`,'POST'),setInvitation
     )}>학교 운영자 초대 코드 발급</button>
     {invitation&&<p className="callout" role="status">학교 운영자 초대 코드 <code>{invitation.inviteCode}</code> · {time(invitation.expiresAt)} 만료</p>}
    </div>}
   </Panel>
  </div>
  {path&&<div className="two-grid spaced">
   <Panel title="학급 등록">
    <form onSubmit={e=>{
     e.preventDefault();
     const form=e.currentTarget,values=new FormData(form);
     void a.act(()=>api<Class>(path,'POST',{name:values.get('name'),enrollment:Number(values.get('enrollment'))}),
      value=>{form.reset();setClass(value.id);},[path]);
    }}>
     <label>학급 이름<input name="name" required maxLength={80}/></label>
     <label>재적 인원<input name="enrollment" type="number" min={0} max={1000} defaultValue={0} required/></label>
     <button className="button primary" disabled={a.busy}>학급 등록</button>
    </form>
   </Panel>
   <Panel title="학급 선택">
    <Load query={classes}>
     {cls?<><label htmlFor="platform-class">학급</label><select id="platform-class" value={cls.id} disabled={a.busy} onChange={e=>setClass(e.target.value)}>
      {classes.data?.items.map(row=><option key={row.id} value={row.id}>{row.name} · 재적 {row.enrollment}명</option>)}
     </select></>:<Empty>등록된 학급이 없어요.</Empty>}
    </Load>
   </Panel>
  </div>}
  {school?.scorePreview&&path&&cls&&<ClassScores key={path+'/'+cls.id} path={path+'/'+cls.id+'/scores'} name={cls.name}/>}
 </>;
}

function ClassScores({path,name}:{path:string;name:string}){
 const q=useInfiniteQuery({
  queryKey:[path],initialPageParam:'0',gcTime:0,
  queryFn:({pageParam,signal})=>api<ScorePage>(path+'?cursor='+pageParam,'GET',undefined,signal),
  getNextPageParam:last=>last.nextCursor??undefined,
  refetchInterval:5000,
 });
 const data=q.data?.pages[0];
 const students=q.data?.pages.flatMap(page=>page.items)??[];
 return <Panel title={name+' 합성 학생 점수 검증'} className="spaced"><Load query={q}>
  {data&&<div className="item-line"><p className="muted">{data.date} 기준 최근 7일 · 기준 {data.threshold}점 · 그림 반영 {data.drawingScoring?'켜짐':'꺼짐'}</p><button type="button" className="button small" disabled={q.isFetching} onClick={()=>void q.refetch()}>점수 새로고침</button></div>}
  {students.length===0?<Empty>조회할 학생이 없어요.</Empty>:<div className="table-wrap">
   <table><thead><tr><th scope="col">학생</th><th scope="col">합계</th><th scope="col">기준 충족</th><th scope="col">일별 점수</th></tr></thead>
    <tbody>{students.map(student=><tr key={student.id}>
     <th scope="row">{student.name}</th><td><strong>{student.total}점</strong></td><td>{student.meetsThreshold?'충족':'미충족'}</td>
     <td><details><summary aria-label={student.name+'의 7일 상세 보기'}>7일 상세 보기</summary>
      {student.email&&<p className="muted">계정 이메일 {student.email}</p>}
      <table aria-label={student.name+'의 7일 점수'}><thead><tr><th>날짜</th><th>기분</th><th>문장</th><th>그림</th><th>합계</th></tr></thead>
       <tbody>{student.days.map(day=><tr key={day.date}>
        <td><time dateTime={day.date}>{day.date}</time>{day.date===data?.date&&<><br/><small className="muted">오늘</small></>}</td>
        <td><strong>{day.moodPoints}점</strong><br/><small className="muted">{moods.find(([value])=>value===day.mood)?.[1]??'기분 기록 없음'}</small></td>
        <td><strong>{day.textPoints}점</strong><br/><small className="muted">일지 {day.notePoints}점 · {analysisLabel[day.noteAnalysisState]}<br/>게시글 {day.postPoints}점<br/>댓글 {day.commentPoints}점<br/>{day.hasChat?`채팅 ${day.chatPoints}점`:'채팅 없음'}</small></td>
        <td><strong>{day.drawingPoints}점</strong><br/><small className="muted">{analysisLabel[day.drawingAnalysisState]}</small></td><td>{day.points}</td>
       </tr>)}</tbody>
       <tfoot><tr><th scope="row">7일 합계</th><td>{student.days.reduce((total,day)=>total+day.moodPoints,0)}</td><td>{student.days.reduce((total,day)=>total+day.textPoints,0)}</td><td>{student.days.reduce((total,day)=>total+day.drawingPoints,0)}</td><td><strong>{student.total}</strong></td></tr></tfoot>
      </table>
      <p className="muted">기분 점수는 그날 마지막으로 저장한 기분이 걱정돼요·슬퍼요이면 1점이에요. 문장 점수는 일지·게시글·댓글·채팅에서 각각 하루 최대 0.25점, 전체 합계는 하루 최대 2점이에요.</p>
     </details></td>
    </tr>)}</tbody>
   </table>
  </div>}
  {q.hasNextPage&&<button className="button small" disabled={q.isFetchingNextPage} onClick={()=>q.fetchNextPage()}>학생 더 보기</button>}
 </Load></Panel>;
}
