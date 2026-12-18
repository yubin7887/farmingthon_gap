import React,{lazy,Suspense,useEffect,useState,type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Route,Routes,useNavigate} from 'react-router-dom';
import {QueryClient,QueryClientProvider,useQueryClient} from '@tanstack/react-query';
import {ArrowRight,BookOpen} from 'lucide-react';
import {api,ask,clearSession,ApiError,type Me,useAction} from './api';
import {Art,Feedback,Heading,Logo} from './ui';
import {StudentShell} from './student-shell';
import './style.css';
import './student.css';
const client=new QueryClient({defaultOptions:{queries:{retry:0,staleTime:0,refetchOnWindowFocus:false}}});
const StaffShell=lazy(()=>import('./staff-shell'));
function Login(){const q=useQueryClient();const n=useNavigate();const a=useAction();const [mode,set]=useState('login');const [notice,st]=useState('');const [email,se]=useState('');const [pass,sp]=useState('');
 function change(v:string){set(v);a.setMessage('');st('');}
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const payload=Object.fromEntries(new FormData(e.currentTarget));await a.act(async()=>{
  if(mode==='signup'){const r=await api<{status:string}>('/auth/signup','POST',payload);change('login');st(r.status==='CREATED'?'가입했어요. 이제 로그인해 주세요.':r.status==='GUARDIAN_PENDING'?'학교의 법정대리인 확인 뒤 로그인할 수 있어요.':'학교 승인 뒤 로그인할 수 있어요.');return;}
  if(mode==='reset'){await api('/auth/password-reset/request','POST',payload);change('confirm');st('해당 계정이 있고 메일 전송이 가능하면 복구 코드를 보내 드려요.');return;}
  if(mode==='confirm'){await api('/auth/password-reset/confirm','POST',payload);change('login');st('비밀번호를 변경했어요.');return;}
  await api('/auth/login','POST',payload);await q.invalidateQueries({queryKey:['/auth/me']});n('/');
 });}
 return <div className="login-layout"><section className="login-art"><Logo/><div><span className="tag-soft"><BookOpen size={15}/> 학교 익명 커뮤니티</span><h1>우리 학교 이야기,<br/>나만의 기록.</h1><p>이름 없이 이야기를 나누고, 나의 하루를 기록해요.</p><Art/></div><span>틈새 · 학교 익명 커뮤니티</span></section><main className="login-main"><div className="login-form"><div className="mobile-brand"><Logo/></div><Heading kicker="학교 커뮤니티 & 기록장" title={{login:'틈새에 로그인',signup:'학교 초대로 가입',reset:'계정 복구',confirm:'새 비밀번호 설정'}[mode]??''} description={mode==='login'?'학교 계정으로 나만의 기록과 커뮤니티를 이용하세요.':undefined}/>
 <form onSubmit={submit} key={mode}>{mode==='signup'&&<><label>학교 초대 코드<input name="inviteCode" required maxLength={100}/></label><label>이름<input name="name" required maxLength={80}/></label></>}{['login','signup','reset'].includes(mode)&&<label>이메일<input type="email" name="email" autoComplete="username" required value={email} onChange={e=>se(e.target.value)} placeholder="학교 계정 이메일"/></label>}{mode==='confirm'&&<label>메일로 받은 복구 코드<input name="token" required/></label>}{['login','signup','confirm'].includes(mode)&&<label>비밀번호<input type="password" name="password" autoComplete={mode==='login'?'current-password':'new-password'} required minLength={mode==='login'?1:10} maxLength={72} value={pass} onChange={e=>sp(e.target.value)} placeholder="비밀번호 입력"/></label>}
 <Feedback message={a.message}/>{notice&&<p role="status" className="callout">{notice}</p>}<button className="button primary wide" disabled={a.busy}>{a.busy?'처리 중…':{login:'로그인',signup:'가입하기',reset:'복구 코드 요청',confirm:'비밀번호 변경'}[mode]}<ArrowRight size={17}/></button></form>
 <div className="login-actions">{mode==='login'?<><button className="link-button" onClick={()=>change('signup')}>학교 초대로 가입</button><button className="link-button" onClick={()=>change('reset')}>계정 복구</button></>:<button className="link-button" onClick={()=>change('login')}>로그인으로 돌아가기</button>}</div></div></main></div>;
}
function App(){const me=ask<Me>('/auth/me');useEffect(()=>{
  if(!(me.error instanceof ApiError)||me.error.code!=='STARTING'||me.isFetching)return;
  const timer=window.setTimeout(()=>void me.refetch(),2000);
  return ()=>window.clearTimeout(timer);
 },[me.error,me.isFetching,me.refetch]);
 useEffect(()=>{
  const reset=()=>{clearSession();client.clear();window.location.replace('/');};
  window.addEventListener('teumsae-session-expired',reset);
  return ()=>window.removeEventListener('teumsae-session-expired',reset);
 },[]);
 return <Routes><Route path="*" element={me.isPending?<div className="center-status" role="status"><Logo/> 불러오는 중…</div>:me.data?me.data.role==='STUDENT'?<StudentShell me={me.data} key={me.data.id}/>:<Suspense fallback={<div className="center-status" role="status"><Logo/> 불러오는 중…</div>}><StaffShell me={{...me.data,role:me.data.role}} key={me.data.id}/></Suspense>:me.error instanceof ApiError&&me.error.status===401?<Login/>:<div className="center-status"><Logo/><Feedback message={me.error?.message}/><button className="button" onClick={()=>me.refetch()}>다시 연결</button></div>}/></Routes>}
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={client}><BrowserRouter><App/></BrowserRouter></QueryClientProvider></React.StrictMode>);
