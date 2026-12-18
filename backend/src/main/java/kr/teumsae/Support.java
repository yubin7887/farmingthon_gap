package kr.teumsae;

import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static kr.teumsae.Api.*;
import static kr.teumsae.Community.stamp;

@RestController @RequestMapping("/api/v1")
class Support {
    static final List<String> STATES=List.of("SENT","ACKNOWLEDGED","SCHEDULING","COMPLETED");
    final Api a; final Limits limits; final boolean drawingScoring;
    Support(Api a,Limits l,@Value("${app.drawing-scoring:false}") boolean ds){this.a=a;limits=l;drawingScoring=ds;}
    @GetMapping("/support/recipients") Object recipients(){var u=a.user("STUDENT");var school=a.one("select opens,alternative from schools where id=?",u.school());return m("requesterName",u.name(),"consentNoticeVersion",NOTICE,"availableHours",school.get("opens"),"alternative",school.get("alternative"),"items",a.db.queryForList("select distinct m.id,m.name from members m join class_teachers t on t.teacher_id=m.id where m.school_id=? and t.class_id=? and m.approved=true and m.enabled=true and m.role='TEACHER' order by m.name",u.school(),u.cls()).stream().filter(r->canSelectRecipient(u,s(r,"id"))).map(r->m("id",r.get("id"),"name",r.get("name"),"availableHours",school.get("opens"))).toList(),"nextCursor",null);}
    private boolean canSelectRecipient(Member student,String teacher){return a.presentationMode()||!a.syntheticClassroom(student)||DemoSampleData.TEACHER.equals(teacher);}
    static final int OFFER_THRESHOLD=5;
    private static final double TEXT_SOURCE_POINTS=0.25;
    @GetMapping("/support/check-in") @Transactional(readOnly=true) Object checkIn(){
        var u=a.user("STUDENT");var days=breakdown(u.id(),a.today());return m("suggested",totalPoints(days)>=OFFER_THRESHOLD);
    }
    static double totalPoints(List<Map<String,Object>> days){
        return days.stream().mapToDouble(day->((Number)day.get("points")).doubleValue()).sum();
    }
    boolean usesDrawingPoints(){return drawingScoring;}
    List<Map<String,Object>> breakdown(String id,LocalDate until){
        var from=until.minusDays(6);
        var moods=new HashMap<LocalDate,String>();var notes=new HashSet<LocalDate>();
        var posts=new HashSet<LocalDate>();var comments=new HashSet<LocalDate>();
        var chats=new HashSet<LocalDate>();var chatActivity=new HashSet<LocalDate>();var drawings=new HashSet<LocalDate>();
        var noteStates=new HashMap<LocalDate,String>();var drawingStates=new HashMap<LocalDate,String>();
        for(var r:a.db.queryForList("select day,mood from moods where member_id=? and day between ? and ?",id,from,until))
            moods.put(LocalDate.parse(s(r,"day")),s(r,"mood"));
        boolean note=a.consent(id,"PRIVATE_NOTE_ANALYSIS"),draw=drawingScoring&&a.consent(id,"DRAWING_IMAGE_ANALYSIS");
        for(var r:a.db.queryForList("""
            select day,kind,analysis_state,signal,excluded from journal
            where member_id=? and day between ? and ? and not deleted and kind in ('NOTE','DRAWING')
            """,id,from,until)){
            var d=LocalDate.parse(s(r,"day"));var state=s(r,"analysis_state");
            boolean signal="READY".equals(state)&&b(r,"signal");
            if(same(r,"kind","NOTE")){
                noteStates.put(d,note?state:"DISABLED");
                if(note&&signal)notes.add(d);
            }else{
                boolean excluded=b(r,"excluded");
                drawingStates.put(d,excluded?"EXCLUDED":draw?state:"DISABLED");
                if(draw&&!excluded&&signal)drawings.add(d);
            }
        }
        var first=from.atStartOfDay(KST).toOffsetDateTime();var last=until.plusDays(1).atStartOfDay(KST).toOffsetDateTime();
        if(a.consent(id,"COMMUNITY_TEXT_ANALYSIS")){
            for(var r:a.db.queryForList("""
                select created_at, 'POST' as source from posts
                where author_id=? and signal and analysis_state='READY' and not deleted and not hidden and created_at>=? and created_at<?
                union all
                select c.created_at, 'COMMENT' as source from comments c join posts p on p.id=c.post_id
                where c.author_id=? and c.signal and c.analysis_state='READY' and not c.deleted and not p.deleted and not p.hidden
                    and c.created_at>=? and c.created_at<?
                """,id,first,last,id,first,last)){
                var date=stamp(r.get("created_at")).toLocalDate();
                (same(r,"source","POST")?posts:comments).add(date);
            }
        }
        for(var r:a.db.queryForList("select c.created_at,c.signal from chat_messages c join chat_sessions s on s.id=c.session_id where s.member_id=? and c.created_at>=? and c.created_at<?",id,first,last)){
            var d=stamp(r.get("created_at")).toLocalDate();chatActivity.add(d);
            if(b(r,"signal"))chats.add(d);
        }
        var days=new ArrayList<Map<String,Object>>();for(var d=from;!d.isAfter(until);d=d.plusDays(1)){
            var savedMood=moods.get(d);
            int mood=("WORRIED".equals(savedMood)||"SAD".equals(savedMood))?1:0, picture=drawings.contains(d)?1:0;
            double notePoints=notes.contains(d)?TEXT_SOURCE_POINTS:0;
            double postPoints=posts.contains(d)?TEXT_SOURCE_POINTS:0;
            double commentPoints=comments.contains(d)?TEXT_SOURCE_POINTS:0;
            double chatPoints=chats.contains(d)?TEXT_SOURCE_POINTS:0;
            double words=notePoints+postPoints+commentPoints+chatPoints;
            days.add(m("date",d,"mood",savedMood,"moodPoints",mood,"textPoints",words,"drawingPoints",picture,"points",Math.min(2,mood+words+picture),
                "notePoints",notePoints,"postPoints",postPoints,"commentPoints",commentPoints,
                "communityPoints",postPoints+commentPoints,"chatPoints",chatPoints,"hasChat",chatActivity.contains(d),
                "noteAnalysisState",noteStates.getOrDefault(d,"NO_RECORD"),"drawingAnalysisState",drawingStates.getOrDefault(d,"NO_RECORD")));}
        return days;
    }
    @PostMapping("/support/requests") @Transactional Object send(@RequestBody Map<String,Object> in){
        var u=a.user("STUDENT");boolean simulation=a.syntheticClassroom(u);String client=client(in,"clientRequestId"),teacher=value(in,"teacherId",36),message=simulation?"가상학급 시연: 상담 요청이 접수됐어요.":value(in,"message",4000),notice=simulation?NOTICE:value(in,"consentNoticeVersion",30);
        if(!canSelectRecipient(u,teacher))throw error(409,"RECIPIENT_UNAVAILABLE","가상 교사에게만 예시 요청을 보낼 수 있어요.");
        if(!simulation&&!Boolean.TRUE.equals(in.get("consent")))throw error(400,"CONSENT_REQUIRED","전송 동의를 확인해 주세요.");
        String urgency=in.containsKey("urgency")?enumValue(in,"urgency",Set.of("STANDARD","QUICK_CHECK")):"STANDARD";
        // Preserve idempotency for pre-migration standard requests.
        String legacyHash=hash(teacher+"\u0000"+notice+"\u0000"+message);
        String payload=urgency.equals("STANDARD")?legacyHash:hash("support-urgency:"+urgency+":"+legacyHash);a.lock(u);var existing=a.one("select * from support_requests where student_id=? and client_id=?",u.id(),client);
        if(existing!=null){if(!same(existing,"payload_hash",payload))throw error(409,"IDEMPOTENCY_CONFLICT","같은 요청 ID에 다른 전송 내용이 있습니다.");return view(existing,false);}
        limits.take("support:"+u.id(),12,3600);
        if(!NOTICE.equals(notice))throw error(400,"CONSENT_REQUIRED","최신 안내를 다시 확인해 주세요.");
        var recipient=a.one("select id from members where id=? and school_id=? and approved=true and enabled=true and role='TEACHER' for update",teacher,u.school());
        if(recipient==null||a.one("select 1 from class_teachers where teacher_id=? and class_id=?",teacher,u.cls())==null)throw error(409,"RECIPIENT_UNAVAILABLE","선택한 교사는 현재 요청을 받을 수 없습니다.");
        var id=id();var now=a.now();a.db.update("insert into support_requests(id,student_id,teacher_id,client_id,payload_hash,message,consent_notice,status,version,created_at,updated_at,urgency) values(?,?,?,?,?,?,?,'SENT',1,?,?,?)",id,u.id(),teacher,client,payload,message,notice,now,now,urgency);
        a.db.update("insert into support_history values(?,'SENT',?)",id,now);
        a.db.update("insert into notifications(id,member_id,kind,ref_id,priority,created_at) values(?,?,'SUPPORT_REQUEST',?,?,?)",id(),teacher,id,urgency.equals("QUICK_CHECK")?"PRIORITY":null,now);
        if(!simulation)a.db.update("insert into mail_outbox(id,request_id,not_before) values(?,?,?)",id(),id,now);
        return view(find(id,u,false),false);
    }
    @GetMapping("/support/requests") Object studentRequests(@RequestParam(defaultValue="0") String cursor){return list(a.user("STUDENT"),false,cursor(cursor));}
    @GetMapping("/support/requests/{requestId}") Object studentRequest(@PathVariable String requestId){return view(find(requestId,a.user("STUDENT"),false),false);}
    @GetMapping("/support/requests/by-client-id/{clientRequestId}") Object byClient(@PathVariable String clientRequestId){var u=a.user("STUDENT");var r=a.one("select * from support_requests where student_id=? and client_id=?",u.id(),clientRequestId);if(r==null)throw missing();return view(r,false);}
    @GetMapping("/teacher/requests") Object teacherRequests(@RequestParam(defaultValue="0") String cursor,@RequestParam(defaultValue="ALL") String view){
        if(!Set.of("ALL","OPEN","SENT").contains(view))throw bad("요청 보기 필터를 확인해 주세요.");
        var u=a.user("TEACHER");int off=cursor(cursor);String where=view.equals("OPEN")?" and status<>'COMPLETED'":view.equals("SENT")?" and status='SENT'":"";
        return page(a.db.queryForList("select * from support_requests where teacher_id=?"+where+" order by case when status='SENT' and urgency='QUICK_CHECK' then 0 when status='SENT' then 1 when status <> 'COMPLETED' then 2 else 3 end, created_at desc,id limit 31 offset ?",u.id(),off).stream().map(r->view(r,true)).toList(),off);
    }
    @GetMapping("/teacher/support-overview") Object overview(){var u=a.user("TEACHER");var r=a.one("select count(case when status='SENT' then 1 end) as unacknowledged, count(case when status='SENT' and urgency='QUICK_CHECK' then 1 end) as quick_checks, count(case when status in ('ACKNOWLEDGED','SCHEDULING') then 1 end) as in_progress from support_requests where teacher_id=?",u.id());return m("unacknowledged",n(r,"unacknowledged"),"quickChecks",n(r,"quick_checks"),"inProgress",n(r,"in_progress"));}
    @GetMapping("/teacher/requests/{requestId}") Object teacherRequest(@PathVariable String requestId){return view(find(requestId,a.user("TEACHER"),true),true);}
    @PatchMapping("/teacher/requests/{requestId}/status") @Transactional Object status(@PathVariable String requestId,@RequestBody Map<String,Object> in){
        var u=a.user("TEACHER");var r=find(requestId,u,true);String state=enumValue(in,"status",Set.copyOf(STATES));int v=version(in);
        if(!same(r,"version",v))throw conflict();if(STATES.indexOf(state)!=STATES.indexOf(s(r,"status"))+1)throw bad("상태는 표시된 순서대로만 변경할 수 있습니다.");var now=a.now();
        if(a.db.update("update support_requests set status=?,updated_at=?,version=version+1 where id=? and teacher_id=? and version=?",state,now,requestId,u.id(),v)==0)throw conflict();
        a.db.update("insert into support_history values(?,?,?)",requestId,state,now);return view(find(requestId,u,true),true);
    }
    Map<String,Object> find(String id,Member u,boolean teacher){var r=a.one("select * from support_requests where id=? and "+(teacher?"teacher_id":"student_id")+"=?",id,u.id());if(r==null)throw missing();return r;}
    Object list(Member u,boolean teacher,int off){return page(a.db.queryForList("select * from support_requests where "+(teacher?"teacher_id":"student_id")+"=? order by created_at desc,id limit 31 offset ?",u.id(),off).stream().map(r->view(r,teacher)).toList(),off);}
    Object view(Map<String,Object> r,boolean teacher){var id=s(r,"id");var other=a.one("select name from members where id=?",r.get(teacher?"student_id":"teacher_id"));return m("id",id,teacher?"studentName":"teacherName",other.get("name"),"message",r.get("message"),"status",r.get("status"),"version",r.get("version"),"urgency",r.get("urgency"),"createdAt",stamp(r.get("created_at")),"updatedAt",stamp(r.get("updated_at")),"history",a.db.queryForList("select * from support_history where request_id=? order by occurred_at",id).stream().map(x->m("status",x.get("status"),"at",stamp(x.get("occurred_at")))).toList());}
    @GetMapping("/notifications") Object notifications(@RequestParam(defaultValue="0") String cursor){var u=a.user();int off=cursor(cursor);return page(a.db.queryForList("select * from notifications where member_id=? order by created_at desc,id limit 31 offset ?",u.id(),off).stream().map(r->m("id",r.get("id"),"kind",r.get("kind"),"referenceId",r.get("ref_id"),"priority",r.get("priority"),"readAt",stamp(r.get("read_at")),"createdAt",stamp(r.get("created_at")))).toList(),off);}
    @PutMapping("/notifications/{notificationId}/read") Object read(@PathVariable String notificationId){var u=a.user();if(a.db.update("update notifications set read_at=coalesce(read_at,?) where id=? and member_id=?",a.now(),notificationId,u.id())==0)throw missing();return m("read",true);}
}
