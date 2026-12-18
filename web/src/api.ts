import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState} from 'react';
export const moods=[['JOY','기뻐요','😊','#feeab7'],['CALM','편안해요','😌','#d7f1df'],['WORRIED','걱정돼요','😟','#ffead9'],['SAD','슬퍼요','😢','#dfe8ff'],['EXCITED','신나요','😄','#f9ddf1']] as const;
export type Mood=typeof moods[number][0];
export type Role='STUDENT'|'TEACHER'|'SCHOOL_ADMIN'|'PLATFORM_ADMIN';
export const regions:Record<string,string>={'11':'서울','26':'부산','27':'대구','28':'인천','29':'광주','30':'대전','31':'울산','36':'세종','41':'경기','42':'강원','43':'충북','44':'충남','45':'전북','46':'전남','47':'경북','48':'경남','50':'제주'};
export type Me={id:string;name:string;role:Role;schoolName:string;className:string|null;syntheticClassroom?:boolean;presentationMode?:boolean};
export type List<T>={items:T[],nextCursor:string|null};
export type Safety={kind:'IMMEDIATE_GUIDANCE'|'CHECK_IN';message:string;expiresAt:string;guidanceVersion:string};
export type Entry={id:string;title:string;text:string;createdAt:string;version:number;own:boolean;reactionCount:number;commentCount:number;viewCount:number;reacted:boolean;analysisState?:'DISABLED'|'PENDING'|'READY'|'UNAVAILABLE'|null};
export type Comment=Pick<Entry,'id'|'text'|'createdAt'|'version'|'own'|'analysisState'>;
export type SupportItem={id:string;teacherName?:string;studentName?:string;message:string;urgency:'STANDARD'|'QUICK_CHECK';status:string;version:number;createdAt:string;updatedAt:string;history:{status:string;at:string}[]};
export const stateNames:Record<string,string>={SENT:'전송 완료',ACKNOWLEDGED:'교사 확인',SCHEDULING:'일정 협의',COMPLETED:'처리 완료',DISABLED:'분석 꺼짐',PENDING:'분석 대기 중',READY:'분석 완료',UNAVAILABLE:'분석할 수 없음'};
export class ApiError extends Error{constructor(public status:number,public code:string,message:string){super(message)}}
const base='/api/v1';let csrf:Promise<string>|undefined;let privateRequests=new AbortController();
export function clearSession(){csrf=undefined;privateRequests.abort();privateRequests=new AbortController();}
function headers(){if(!csrf)csrf=fetch(base+'/auth/csrf',{cache:'no-store',credentials:'same-origin',signal:privateRequests.signal}).then(async r=>{if(!r.ok)throw new Error('요청 보안 토큰을 가져오지 못했어요.');return (await r.json()).token as string}).catch(e=>{csrf=undefined;throw e});return csrf;}
export async function api<T=unknown>(path:string,method='GET',data?:object,signal?:AbortSignal,refresh=true):Promise<T>{
 const requests=privateRequests.signal;const h=new Headers();const form=data instanceof FormData;if(data&&!form)h.set('Content-Type','application/json');if(method!=='GET')h.set('X-CSRF-TOKEN',await headers());
 const res=await fetch(base+path,{method,headers:h,body:data?form?data:JSON.stringify(data):undefined,credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,requests]):requests});
 if(!res.ok){const err=await res.json().catch(()=>({}));if(refresh&&method!=='GET'&&err.code==='CSRF_INVALID'&&!requests.aborted){csrf=undefined;return api<T>(path,method,data,signal,false);}
 if(res.status===401&&!path.startsWith('/auth/')&&!requests.aborted)window.dispatchEvent(new Event('teumsae-session-expired'));
 throw new ApiError(res.status,err.code??'HTTP_ERROR',err.message??'연결 상태를 확인하고 다시 시도해 주세요.');}
 if(['/auth/login','/auth/logout'].includes(path))csrf=undefined;
 return res.status===204?null as T:res.json();
}
export const ask=<T,>(path:string|undefined,key?:string[])=>useQuery({queryKey:key??[path],enabled:!!path,queryFn:({signal})=>api<T>(path!,'GET',undefined,signal),retry:0});
export function useAction(){const q=useQueryClient();const [message,setMessage]=useState('');const mutation=useMutation({mutationFn:async (fn:()=>Promise<unknown>)=>fn()});
 async function act<T>(fn:()=>Promise<T>,done?:(r:T)=>void,keys:string[]=[]){setMessage('');try{const result=await mutation.mutateAsync(fn) as T;done?.(result);await Promise.all(keys.map(k=>q.invalidateQueries({queryKey:[k]})));return true;}catch(e){setMessage(e instanceof Error?e.message:'처리하지 못했어요.');return false;}}
 return {act,busy:mutation.isPending,message,setMessage};}
export const id=()=>crypto.randomUUID();
export function kst(d=new Date()){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day}`;}
export function time(d:string){return new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'Asia/Seoul'}).format(new Date(d));}
export function relative(v:string){const minutes=Math.floor((Date.now()-Date.parse(v))/60000);return minutes<1?'방금 전':minutes<60?`${minutes}분 전`:minutes<1440?`${Math.floor(minutes/60)}시간 전`:time(v);}
