import {useState} from 'react';
import {ask} from './api';
import {Empty,Heading,Load,Panel} from './ui';

type Day={date:string;moodPoints:number;textPoints:number;drawingPoints:number;points:number};
type Student={id:string;name:string;className:string;total:number;eligible:boolean;days:Day[]};
type Class={id:string;name:string;today:{status:string;participantCount?:number};report:{visibility:string;changePp?:number;alertPriority:string|null;supportScore:{status:string;total:number|null;trendPoints:number|null;publicComponents:{metricId:string;points:number|null}[]}}};
type Scores={syntheticOnly:true;date:string;offerThreshold:number;drawingScoring:boolean;classes:Class[];students:Student[]};
const states:Record<string,string>={VISIBLE:'공개 가능',SUPPRESSED:'소수 응답 비공개',NO_DATA:'응답 없음/자료 부족',STANDARD:'일반 확인',PRIORITY:'우선 확인',PARTIAL:'공공 자료 부족'};
const metrics:Record<string,string>={SUICIDE_RATE:'지역 사망률 비교',MENTAL_HEALTH_STAFF:'지역 상담 인력 비교'};
export function TestScores(){
 const q=ask<Scores>('/test/safety-scores');const [filter,sf]=useState('');const data=q.data;
 return <><Heading kicker="TEST ONLY" title="합성 데이터 점수 검증" description="로컬 데모에서만 보이는 검증 화면입니다. 실제 학생 정보와 실제 위험 판정에는 사용하지 않습니다."/>
 <Load query={q}>{data?.syntheticOnly?<><p className="callout">{data.date} 기준 · 상담 제안 {data.offerThreshold}점 이상 · 그림 점수 {data.drawingScoring?'반영':'미반영'} · 개인 점수는 진단이 아닙니다.</p>
 <Panel title="전체 학급 점수"><div className="table-wrap"><table><thead><tr><th>합성 학급</th><th>오늘 분포</th><th>주간 변화</th><th>세부 점수</th><th>합계</th><th>확인 분류</th></tr></thead><tbody>{data.classes.map(c=>{const r=c.report,s=r.supportScore;return <tr key={c.id}><td>{c.name}</td><td>{states[c.today.status]}{c.today.participantCount===undefined?'':` · ${c.today.participantCount}명`}</td><td>{r.changePp===undefined?'—':`${r.changePp.toFixed(2)}%p`}</td><td>학급 변화 {s.trendPoints??'—'}{s.publicComponents.map(p=><div key={p.metricId}>{metrics[p.metricId]??p.metricId} {p.points??'—'}</div>)}</td><td>{s.total===null?'—':s.total+'점'}</td><td>{r.alertPriority?states[r.alertPriority]:states[s.status]??states[r.visibility]??'알림 없음'}</td></tr>})}</tbody></table></div></Panel>
 <Panel className="spaced" title="합성 학생 7일 점수"><label className="short-field">학급 필터<select value={filter} onChange={e=>sf(e.target.value)}><option value="">모든 합성 학급</option>{data.classes.map(c=><option key={c.id}>{c.name}</option>)}</select></label>
 <div className="table-wrap"><table><thead><tr><th>합성 학생</th><th>학급</th><th>합계</th><th>상담 제안 기준</th><th>일별 계산 근거</th></tr></thead><tbody>{data.students.filter(s=>!filter||s.className===filter).map(s=><tr key={s.id}><td>{s.name}</td><td>{s.className}</td><td>{s.total}점</td><td>{s.eligible?'충족':'미충족'}</td><td><details><summary>7일 근거 보기</summary><ul>{s.days.map(d=><li key={d.date}>{d.date}: 기분 {d.moodPoints} / 문장 {d.textPoints} / 그림 {d.drawingPoints} → {d.points}점</li>)}</ul></details></td></tr>)}</tbody></table></div></Panel></>:<Empty>표시할 테스트 결과가 없습니다.</Empty>}</Load></>;
}
