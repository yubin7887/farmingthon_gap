import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeftRight,BookOpen,ChevronDown,Compass,LogOut,MessageCircle,Settings,ShieldCheck} from 'lucide-react';
import {Link,Navigate,Route,Routes,useLocation,useNavigate} from 'react-router-dom';
import {useQueryClient} from '@tanstack/react-query';
import {api,ask,clearSession,type Me,useAction} from './api';
import {Community,PostDetail} from './community';
import {Journal} from './journal';
import {ChatWidget} from './chat';
import {SettingsPage,SupportPage} from './student';
import {Feedback,Heading,Logo,Panel} from './ui';

export function StudentShell({me}:{me:Me}) {
 const query=useQueryClient(),location=useLocation(),navigate=useNavigate(),a=useAction();
 const [open,setOpen]=useState(false),[chatOpen,setChatOpen]=useState(false);
 const profile=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const inJournal=location.pathname==='/journal';
 useEffect(()=>setOpen(false),[location.key]);
 useEffect(()=>{
  if(/^\/chat\/?$/.test(location.pathname)){setChatOpen(true);navigate('/',{replace:true});}
 },[location.pathname,navigate]);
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
       <nav aria-label="내 프로필"><Link to="/support">학교 상담 요청</Link><Link to="/help">지금 도움 받기</Link><Link to="/settings"><Settings size={17}/> 내 설정</Link><Link to="/guide"><Compass size={17}/> 서비스 이용 가이드</Link></nav>
       <button type="button" onClick={logout} disabled={a.busy}><LogOut size={17}/> 로그아웃</button>
       <Feedback message={a.message}/>
      </div>
     </div>
    </div>
   </div>
  </header>
  <main id="main" className="content student-content">
   {location.pathname!=='/support'&&<PersonalSupportOffer/>}
   <StudentRoutes/>
   <footer className="footer student-footer"><span>© 틈새 · 학교 익명 커뮤니티와 개인 기록장</span></footer>
  </main>
  <ChatWidget open={chatOpen} onOpenChange={setChatOpen}/>
 </div>;
}

function PersonalSupportOffer(){
 const a=useAction();const q=ask<{eligible:boolean;suggestionId:string|null}>('/support/suggestion');
 useEffect(()=>{const refresh=()=>{if(document.visibilityState==='visible')void q.refetch()};const timer=setInterval(refresh,60_000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};},[q.refetch]);
 if(!q.data?.eligible)return null;
 return <section className="suggestion" aria-label="나에게만 보이는 상담 제안"><div><strong>요즘 마음을 함께 나눠 볼까요?</strong><p>최근 기록을 바탕으로 나에게만 보이는 제안이에요. 선생님에게 자동으로 보내지 않아요.</p></div><Link className="button primary small" to="/support">상담 알아보기</Link><Link className="button small" to="/help">지금 도움 받기</Link><button className="button small" disabled={a.busy} onClick={()=>a.act(()=>api('/support/suggestion/dismissals','POST',{suggestionId:q.data!.suggestionId}),undefined,['/support/suggestion'])}>오늘은 괜찮아요</button><Feedback message={a.message}/></section>;
}

function StudentRoutes(){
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
   <Route path="journal" element={<Journal/>}/><Route path="chat" element={<Community/>}/>
   <Route path="settings" element={<SettingsPage/>}/><Route path="guide" element={<StudentGuide/>}/>
   <Route path="support" element={<SupportPage/>}/><Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes>
 </div></div>;
}

function StudentGuide(){return <>
 <Heading kicker="TEUMSAE GUIDE" title="서비스 이용 가이드" description="우리 학교 이야기와 나의 기록, 이렇게 이용해요."/>
 <div className="stack">
  <Panel title="익명 커뮤니티" icon={<MessageCircle size={19}/>}><p>글과 댓글에 이름은 표시되지 않지만, 같은 학교 구성원에게 공개돼요. 글에 실명이나 연락처를 쓰지 마세요. 내 글과 댓글을 수정·삭제하거나, 다른 글을 신고하고 작성자를 차단할 수 있어요.</p></Panel>
  <Panel title="개인 기록장" icon={<BookOpen size={19}/>}><p>날짜를 고르면 기분과 그림, 커뮤니티 활동을 한곳에서 확인할 수 있어요. 기록장 내용은 다른 학생이나 교사 화면에 공개되지 않아요. 기분 응답은 개인을 알아볼 수 없도록 학급 단위 통계로 사용될 수 있어요.</p></Panel>
  <Panel title="데이터 이용 및 개인정보" icon={<ShieldCheck size={19}/>}><p>게시글·댓글, 개인 일지, 그림의 선택적 분석은 항목별 동의를 받아요. 동의한 내용의 분석 결과는 도움 안내 등에 쓰일 수 있어요. 글, 일지, 대화 내용에 따라 즉시 이용할 수 있는 안전 안내가 표시될 수 있어요.</p><p>틈새와 틈새대화는 AI로 답변해요. 대화는 진단이나 긴급 대응을 대신하지 않아요.</p><Link className="inline-link" to="/settings">동의 및 개인정보 관리</Link></Panel>
 </div>
 </>;}
