import {useState} from 'react';
import {NavLink,Navigate,Route,Routes,useNavigate} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Bell,ChevronDown,LayoutDashboard,LockKeyhole,LogOut,Menu,MessageCircle,Settings,ShieldCheck,X} from 'lucide-react';
import {api,clearSession,time,useAction,type List,type Me} from './api';
import {Empty,Feedback,Load,Logo,Modal} from './ui';
import {Platform} from './platform';
import {Teacher,TeacherRequests,Admin} from './staff';

const staffNav={TEACHER:[['/','학급 대시보드',LayoutDashboard],['/requests','교사 요청함',MessageCircle]],SCHOOL_ADMIN:[['/','학교 운영',Settings]],PLATFORM_ADMIN:[['/','전체 학교 운영',ShieldCheck]]} as const;
type Notification={id:string;kind:string;referenceId:string;priority:string|null;readAt:string|null;createdAt:string};

export default function StaffShell({me}:{me:Me & {role:Exclude<Me['role'],'STUDENT'>}}){const q=useQueryClient();const n=useNavigate();const [menu,sm]=useState(false),[notif,sn]=useState(false),[profile,sp]=useState(false);const a=useAction();const nav=staffNav[me.role];
 const alerts=useQuery({
  queryKey:['/notifications'],enabled:me.role==='TEACHER',retry:false,refetchInterval:5000,
  queryFn:({signal})=>api<List<Notification>>('/notifications','GET',undefined,signal),
 });
 const unread=alerts.data?.items.some(item=>!item.readAt);
 async function logout(){await a.act(()=>api('/auth/logout','POST'),()=>{clearSession();q.clear();window.location.replace('/');});}
 return <div className="app"><a href="#main" className="skip">본문으로</a><aside className={'sidebar '+(menu?'sidebar-open':'')}><Logo/><div className="school"><span>{me.schoolName.slice(0,1)}</span><div><strong>{me.schoolName}</strong><small>{me.className??({TEACHER:'교사',SCHOOL_ADMIN:'학교 운영자',PLATFORM_ADMIN:'전체 운영자'}[me.role])}</small></div></div><p className="nav-label">메뉴</p><nav aria-label="주 메뉴">{nav.map(([to,label,Icon])=><NavLink end={to==='/'} key={to} to={to} onClick={()=>sm(false)}><Icon size={19}/>{label}</NavLink>)}</nav></aside>{menu&&<button aria-label="메뉴 닫기" className="mobile-overlay" onClick={()=>sm(false)}/>}
 <div className="workspace"><header className="topbar"><button className="icon-button mobile-menu" aria-label={menu?'메뉴 닫기':'메뉴 열기'} onClick={()=>sm(!menu)}>{menu?<X/>:<Menu/>}</button><div className="top-context"><span className="status-dot"/>{me.schoolName} <span className="divider">/</span> 관리 공간</div><div className="top-actions">{me.role==='TEACHER'&&<button className={unread?'button small':'icon-button'} onClick={()=>{sn(true);void alerts.refetch();}} aria-label={unread?'알림 · 새 알림 있음':'알림'}><Bell size={20}/>{unread&&'새 알림'}</button>}<button className="profile-button" onClick={()=>sp(true)} aria-label="계정"><span className="avatar">{me.name.slice(0,1)}</span><span className="profile-name">{me.name}</span><ChevronDown size={14}/></button></div></header>
 <main id="main" className="content"><Routes>{me.role==='TEACHER'?<><Route index element={<Teacher/>}/><Route path="requests" element={<TeacherRequests presentation={me.presentationMode}/>}/></>:me.role==='SCHOOL_ADMIN'?<Route index element={<Admin presentation={me.presentationMode}/>}/>:<Route index element={<Platform/>}/>}<Route path="*" element={<Navigate to="/" replace/>}/></Routes><footer className="footer"><span>© 틈새 · 마음이 쉬어가는 곳</span></footer></main></div>
 {profile&&<Modal title="내 계정" onClose={()=>sp(false)}><p>{me.name} · {me.schoolName}</p><p className="muted"><LockKeyhole size={14}/> 공용 기기에서는 사용 후 로그아웃해 주세요.</p><Feedback message={a.message}/><button className="button" onClick={logout} disabled={a.busy}><LogOut size={17}/> 로그아웃</button></Modal>}
 {notif&&<Modal title="알림" onClose={()=>sn(false)}><Load query={alerts}>{alerts.data?.items.length?alerts.data.items.map(r=><div className="item-line" key={r.id}><div><strong>{r.kind==='SUPPORT_REQUEST'?'새 상담 요청':'학급 기분 변화 확인'}</strong><p>{time(r.createdAt)} {r.priority==='PRIORITY'?'· 우선 확인':''}</p></div><button className="button small" onClick={()=>a.act(()=>api(`/notifications/${r.id}/read`,'PUT'),()=>{sn(false);n(r.kind==='SUPPORT_REQUEST'?'/requests':'/');},['/notifications'])}>{r.readAt?'보기':'읽고 보기'}</button></div>):<Empty>아직 알림이 없어요.</Empty>}</Load><Feedback message={a.message}/></Modal>}
 </div>;
}
