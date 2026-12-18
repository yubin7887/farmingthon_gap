import React,{useEffect,useState,type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Link,NavLink,Navigate,Route,Routes,useNavigate} from 'react-router-dom';
import {QueryClient,QueryClientProvider,useQueryClient} from '@tanstack/react-query';
import {ArrowRight,Bell,ChevronDown,LayoutDashboard,LogOut,MessageCircle,Settings,ShieldCheck,Menu,X,HelpCircle,LockKeyhole,BookOpen} from 'lucide-react';
import {api,ask,clearSession,ApiError,type Me,type List,time,useAction} from './api';
import {Art,Empty,Feedback,Heading,HelpPage,Load,Logo,Modal,Panel} from './ui';
import {TestScores} from './test-scores';
import {StudentShell} from './student-shell';
import {Teacher,TeacherRequests,Admin} from './staff';
import './style.css';
import './student.css';
const client=new QueryClient({defaultOptions:{queries:{retry:0,staleTime:0,refetchOnWindowFocus:false}}});
const staffNav={TEACHER:[['/','학급 대시보드',LayoutDashboard],['/requests','교사 요청함',MessageCircle]],SCHOOL_ADMIN:[['/','학교 운영',Settings]],TEST_OPERATOR:[['/','합성 점수 검증',ShieldCheck]]} as const;
function Login(){const q=useQueryClient();const n=useNavigate();const a=useAction();const [mode,set]=useState('login');const [seed,ss]=useState('');const [notice,st]=useState('');const [email,se]=useState('');const [pass,sp]=useState('');
 function change(v:string){set(v);a.setMessage('');st('');}
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const payload=Object.fromEntries(new FormData(e.currentTarget));await a.act(async()=>{
  if(mode==='mfa'){await api('/auth/mfa/verify','POST',{code:payload.code});await q.invalidateQueries({queryKey:['/auth/me']});return;}
  if(mode==='signup'){const r=await api<{status:string}>('/auth/signup','POST',payload);change('login');st(r.status==='CREATED'?'가입했어요. 이제 로그인해 주세요.':r.status==='GUARDIAN_PENDING'?'학교의 법정대리인 확인 뒤 로그인할 수 있어요.':'학교 승인 뒤 로그인할 수 있어요.');return;}
  if(mode==='reset'){await api('/auth/password-reset/request','POST',payload);change('confirm');st('해당 계정이 있고 메일 전송이 가능하면 복구 코드를 보내 드려요.');return;}
  if(mode==='confirm'){await api('/auth/password-reset/confirm','POST',payload);change('login');st('비밀번호를 변경했어요.');return;}
  const r=await api<{status:string}>('/auth/login','POST',payload);if(r.status==='MFA_ENROLL'){const t=await api<{secret:string}>('/auth/mfa/enroll','POST');ss(t.secret);change('mfa');}else if(r.status==='MFA_REQUIRED'){ss('');change('mfa');}else{await q.invalidateQueries({queryKey:['/auth/me']});n('/');}
 });}
 return <div className="login-layout"><section className="login-art"><Logo/><div><span className="tag-soft"><BookOpen size={15}/> 학교 익명 커뮤니티</span><h1>우리 학교 이야기,<br/>나만의 기록.</h1><p>이름 없이 이야기를 나누고, 나의 하루를 기록해요.</p><Art/></div><span>틈새 · 학교 익명 커뮤니티</span></section><main className="login-main"><div className="login-form"><div className="mobile-brand"><Logo/></div><Heading kicker="학교 커뮤니티 & 기록장" title={{login:'틈새에 로그인',signup:'학교 초대로 가입',reset:'계정 복구',confirm:'새 비밀번호 설정',mfa:'추가 인증'}[mode]??''} description={mode==='login'?'학교 계정으로 나만의 기록과 커뮤니티를 이용하세요.':undefined}/>
 <form onSubmit={submit} key={mode}>{mode==='signup'&&<><label>학교 초대 코드<input name="inviteCode" required maxLength={100}/></label><label>이름<input name="name" required maxLength={80}/></label></>}{['login','signup','reset'].includes(mode)&&<label>이메일<input type="email" name="email" autoComplete="username" required value={email} onChange={e=>se(e.target.value)} placeholder="학교 계정 이메일"/></label>}{mode==='confirm'&&<label>메일로 받은 복구 코드<input name="token" required/></label>}{['login','signup','confirm'].includes(mode)&&<label>비밀번호<input type="password" name="password" autoComplete={mode==='login'?'current-password':'new-password'} required minLength={mode==='login'?1:10} maxLength={72} value={pass} onChange={e=>sp(e.target.value)} placeholder="비밀번호 입력"/></label>}{mode==='mfa'&&<>{seed&&<div className="callout"><p>인증 앱에서 시간 기반 계정을 추가하고 아래 키를 입력하세요.</p><code>{seed}</code></div>}<label>인증 앱 6자리 코드<input name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6}/></label></>}
 <Feedback message={a.message}/>{notice&&<p role="status" className="callout">{notice}</p>}<button className="button primary wide" disabled={a.busy}>{a.busy?'처리 중…':{login:'로그인',signup:'가입하기',reset:'복구 코드 요청',confirm:'비밀번호 변경',mfa:'인증하기'}[mode]}<ArrowRight size={17}/></button></form>
 <div className="login-actions">{mode==='login'?<><button className="link-button" onClick={()=>change('signup')}>학교 초대로 가입</button><button className="link-button" onClick={()=>change('reset')}>계정 복구</button></>:<button className="link-button" onClick={()=>change('login')}>로그인으로 돌아가기</button>}</div><Link className="inline-link" to="/help"><HelpCircle size={17}/> 긴급 연락처</Link></div></main></div>;
}
function StaffShell({me}:{me:Me & {role:Exclude<Me['role'],'STUDENT'>}}){const q=useQueryClient();const n=useNavigate();const [menu,sm]=useState(false),[notif,sn]=useState(false),[profile,sp]=useState(false);const a=useAction();const nav=staffNav[me.role];
 const alerts=ask<List<{id:string;kind:string;referenceId:string;priority:string|null;readAt:string|null;createdAt:string}>>(notif?'/notifications':undefined);
 async function logout(){await a.act(()=>api('/auth/logout','POST'),()=>{clearSession();q.clear();window.location.replace('/');});}
 return <div className="app"><a href="#main" className="skip">본문으로</a><aside className={'sidebar '+(menu?'sidebar-open':'')}><Logo/><div className="school"><span>{me.schoolName.slice(0,1)}</span><div><strong>{me.schoolName}</strong><small>{me.className??({TEACHER:'교사',SCHOOL_ADMIN:'학교 운영자',TEST_OPERATOR:'테스트 운영자'}[me.role])}</small></div></div><p className="nav-label">메뉴</p><nav aria-label="주 메뉴">{nav.map(([to,label,Icon])=><NavLink end={to==='/'} key={to} to={to} onClick={()=>sm(false)}><Icon size={19}/>{label}</NavLink>)}</nav><div className="sidebar-foot"><Link to="/help" onClick={()=>sm(false)}><HelpCircle size={18}/> 도움 안내</Link><small>마음이 쉬어가는 작은 틈, 틈새</small></div></aside>{menu&&<button aria-label="메뉴 닫기" className="mobile-overlay" onClick={()=>sm(false)}/>}
 <div className="workspace"><header className="topbar"><button className="icon-button mobile-menu" aria-label={menu?'메뉴 닫기':'메뉴 열기'} onClick={()=>sm(!menu)}>{menu?<X/>:<Menu/>}</button><div className="top-context"><span className="status-dot"/>{me.schoolName} <span className="divider">/</span> 학교 지원 공간</div><div className="top-actions"><Link className="top-help" to="/help"><HelpCircle size={17}/> 도움 받기</Link>{me.role!=='TEST_OPERATOR'&&<button className="icon-button" onClick={()=>sn(true)} aria-label="알림"><Bell size={20}/></button>}<button className="profile-button" onClick={()=>sp(true)} aria-label="계정"><span className="avatar">{me.name.slice(0,1)}</span><span className="profile-name">{me.name}</span><ChevronDown size={14}/></button></div></header>
 <main id="main" className="content"><Routes>{me.role==='TEACHER'?<><Route index element={<Teacher/>}/><Route path="requests" element={<TeacherRequests/>}/></>:me.role==='SCHOOL_ADMIN'?<Route index element={<Admin/>}/>:<Route index element={<TestScores/>}/>}<Route path="*" element={<Navigate to="/" replace/>}/></Routes><footer className="footer"><span>© 틈새 · 마음이 쉬어가는 곳</span><Link to="/help">도움 안내</Link></footer></main></div>
 {profile&&<Modal title="내 계정" onClose={()=>sp(false)}><p>{me.name} · {me.schoolName}</p><p className="muted"><LockKeyhole size={14}/> 공용 기기에서는 사용 후 로그아웃해 주세요.</p><Feedback message={a.message}/><button className="button" onClick={logout} disabled={a.busy}><LogOut size={17}/> 로그아웃</button></Modal>}
 {notif&&<Modal title="알림" onClose={()=>sn(false)}><Load query={alerts}>{alerts.data?.items.length?alerts.data.items.map(r=><div className="item-line" key={r.id}><div><strong>{r.kind==='SUPPORT_REQUEST'?'새 상담 요청':'학급 기분 변화 확인'}</strong><p>{time(r.createdAt)} {r.priority==='PRIORITY'?'· 우선 확인':''}</p></div><button className="button small" onClick={()=>a.act(()=>api(`/notifications/${r.id}/read`,'PUT'),()=>{sn(false);n(r.kind==='SUPPORT_REQUEST'?'/requests':'/');},['/notifications'])}>{r.readAt?'보기':'읽고 보기'}</button></div>):<Empty>아직 알림이 없어요.</Empty>}</Load><Feedback message={a.message}/></Modal>}
 </div>;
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
 return <Routes><Route path="/help" element={<HelpPage/>}/><Route path="*" element={me.isPending?<div className="center-status" role="status"><Logo/> 불러오는 중…</div>:me.data?me.data.role==='STUDENT'?<StudentShell me={me.data} key={me.data.id}/>:<StaffShell me={{...me.data,role:me.data.role}} key={me.data.id}/>:me.error instanceof ApiError&&me.error.status===401?<Login/>:<div className="center-status"><Logo/><Feedback message={me.error?.message}/><button className="button" onClick={()=>me.refetch()}>다시 연결</button></div>}/></Routes>}
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={client}><BrowserRouter><App/></BrowserRouter></QueryClientProvider></React.StrictMode>);
