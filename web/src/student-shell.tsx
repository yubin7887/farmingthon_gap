import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeftRight,ChevronDown,LogOut,Settings} from 'lucide-react';
import {Link,Navigate,Route,Routes,useLocation} from 'react-router-dom';
import {useQueryClient} from '@tanstack/react-query';
import {api,clearSession,type Me,useAction} from './api';
import {Community,PostDetail} from './community';
import {Journal} from './journal';
import {ChatWidget} from './chat';
import {SettingsPage} from './student';
import {CheckInOffer} from './analysis-status';
import {Feedback,Logo} from './ui';

export function StudentShell({me}:{me:Me}) {
 const query=useQueryClient(),location=useLocation(),a=useAction();
 const [open,setOpen]=useState(false),[chatOpen,setChatOpen]=useState(false);
 const profile=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const inJournal=location.pathname==='/journal';
 useEffect(()=>setOpen(false),[location.key]);
 useEffect(()=>{
  if(!open)return;
  const outside=(e:PointerEvent)=>{if(!profile.current?.contains(e.target as Node))setOpen(false);};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}};
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[open]);
 function logout(){void a.act(()=>api('/auth/logout','POST'),()=>{clearSession();query.clear();window.location.replace('/');});}
 return <div className="student-app">
  <a href="#main" className="skip">본문으로</a>
  <header className="topbar student-topbar">
   <div className="student-header-inner">
    <Logo/>
    <span className="student-school">{me.schoolName}</span>
    <div className="top-actions">
     <Link className="button student-switch" to={inJournal?'/':'/journal'}><ArrowLeftRight size={17} aria-hidden="true"/>{inJournal?'커뮤니티':'기록장'}</Link>
     <div className="student-profile" ref={profile} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}>
      <button className="profile-button" type="button" ref={trigger} onClick={()=>setOpen(v=>!v)} aria-label="내 프로필" aria-expanded={open} aria-controls="student-profile-links"><span className="avatar" aria-hidden="true">{me.name.slice(0,1)}</span><span className="profile-name">{me.name}</span><ChevronDown size={14} aria-hidden="true"/></button>
      <div className="profile-links" id="student-profile-links" hidden={!open}>
       <p className="profile-identity">{me.name}<small>{me.schoolName}</small></p>
       <nav aria-label="내 프로필"><Link to="/settings"><Settings size={17}/> 개인정보 설정</Link></nav>
       <button type="button" onClick={logout} disabled={a.busy}><LogOut size={17}/> 로그아웃</button>
       <Feedback message={a.message}/>
      </div>
     </div>
    </div>
   </div>
  </header>
  <main id="main" className="content student-content">
   <CheckInOffer synthetic={!!me.syntheticClassroom}/>
   <StudentRoutes synthetic={!!me.syntheticClassroom}/>
   <footer className="footer student-footer"><span>© 틈새 · 학교 익명 커뮤니티와 개인 기록장</span></footer>
  </main>
  <ChatWidget synthetic={!!me.syntheticClassroom} open={chatOpen} onOpenChange={setChatOpen}/>
 </div>;
}

function StudentRoutes({synthetic}:{synthetic:boolean}){
 const location=useLocation();
 const [shown,setShown]=useState(location);
 const face=useRef<HTMLDivElement>(null),turn=useRef<number|null>(null);
 const path=location.pathname.replace(/\/$/,'')||'/';
 const from=shown.pathname.replace(/\/$/,'')||'/';
 const direction=from==='/'&&path==='/journal'?1:from==='/journal'&&path==='/'?-1:0;
 const pending=direction!==0;

 useLayoutEffect(()=>{
  if(location===shown)return;
  const node=face.current;
  if(!direction||!node?.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   if(direction)window.scrollTo({top:0,behavior:'instant'});
   setShown(location);return;
  }
  // Keep the current route mounted until it turns edge-on, then reveal the other side.
  const out=node.animate([
   {transform:'rotateY(0deg)',opacity:1},
   {transform:`rotateY(${direction*76}deg)`,opacity:0},
  ],{duration:155,easing:'cubic-bezier(.5,0,.8,.5)',fill:'forwards'});
  let active=true;
  void out.finished.then(()=>{if(active){turn.current=direction;setShown(location);}},()=>{});
  return()=>{active=false;out.cancel();};
 },[direction,location,shown]);

 useLayoutEffect(()=>{
  const next=turn.current,node=face.current;turn.current=null;
  if(next===null||!node)return;
  window.scrollTo({top:0,behavior:'instant'});
  const enter=node.animate([
   {transform:`rotateY(${-next*76}deg)`,opacity:0},
   {transform:'rotateY(0deg)',opacity:1},
  ],{duration:245,easing:'cubic-bezier(.15,.75,.3,1)'});
  return()=>enter.cancel();
 },[shown]);

 return <div className="student-flip-stage"><div className="student-flip-face" ref={face} inert={pending}>
  <Routes location={pending?shown:location}>
   <Route index element={<Community/>}/><Route path="posts/:id" element={<PostDetail/>}/>
   <Route path="journal" element={<Journal saveToAnalyze={synthetic}/>}/>
   <Route path="settings" element={<SettingsPage synthetic={synthetic}/>}/>
   <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes>
 </div></div>;
}
