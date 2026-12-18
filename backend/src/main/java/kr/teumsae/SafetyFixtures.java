package kr.teumsae;

import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static kr.teumsae.Api.*;

/** Does not exist in production. The fixed roster never includes self-registered accounts. */
@RestController
@Profile("demo & !production")
@ConditionalOnProperty(name="app.safety-fixtures",havingValue="true")
class SafetyFixtures implements ApplicationRunner {
    static final String ROLE="TEST_OPERATOR", OPERATOR="safety-test-operator", SCHOOL="safety-fixture-school", TEACHER="safety-fixture-teacher";
    static final List<Scenario> SCENARIOS=List.of(new Scenario("stable","합성 A · 변화 없음",12,3,12),new Scenario("standard","합성 B · 일반 확인",12,5,12),new Scenario("priority","합성 C · 우선 확인",12,6,12),new Scenario("small","합성 D · 소수 응답 비공개",12,0,6),new Scenario("empty","합성 E · 응답 없음",12,0,0));
    record Scenario(String key,String title,int students,int recentWorried,int participants){String cls(){return "safety-"+key;} String student(int i){return cls()+"-"+i;}}
    final Api a;final PasswordEncoder passwords;final Totp totp;final Support support;final ClassStats stats;final String address;
    SafetyFixtures(Api a,PasswordEncoder p,Totp t,Support support,ClassStats stats,@Value("${server.address:}") String address){this.a=a;passwords=p;totp=t;this.support=support;this.stats=stats;this.address=address;}
    @Override public void run(ApplicationArguments args){
        if(!Set.of("127.0.0.1","::1").contains(address)||!Boolean.TRUE.equals(a.db.execute((org.springframework.jdbc.core.ConnectionCallback<Boolean>)c->c.getMetaData().getURL().startsWith("jdbc:h2:mem:"))))throw new IllegalStateException("Safety fixtures require loopback and an in-memory H2 database");
        var pw=passwords.encode("Teumsae-demo!");var enc=totp.encrypt(Demo.SECRET);
        a.db.update("insert into schools(id,name,region,opens,alternative,alerts) values(?, '검증 전용 합성중학교','11','평일 09:00–17:00','청소년상담 1388 · 위급 시 112 또는 119',true)",SCHOOL);
        member(OPERATOR,"test-operator@teumsae.test","합성 테스트 운영자",ROLE,null,pw,enc);
        member(TEACHER,"test-teacher@teumsae.test","합성 담당 교사","TEACHER",null,pw,enc);
        var current=weekStart();
        for(var scenario:SCENARIOS){
            a.db.update("insert into classes values(?,?,?,?)",scenario.cls(),SCHOOL,scenario.title(),scenario.students());
            a.db.update("insert into class_teachers values(?,?)",scenario.cls(),TEACHER);
            for(int i=0;i<scenario.students();i++){
                var student=scenario.student(i);member(student,"fixture-"+scenario.key()+"-"+i+"@teumsae.test",scenario.key()+" 예시 "+(i+1),"STUDENT",scenario.cls(),pw,null);
                if(i>=scenario.participants())continue;
                var count=scenario.participants();
                for(int n=0;n<5;n++){
                    mood(student,current.minusWeeks(1).plusDays(n),emotion(i,count,3));mood(student,current.plusDays(n),emotion(i,count,scenario.recentWorried()));
                }
                mood(student,a.today(),emotion(i,count,scenario.recentWorried()));
            }
        }
        var priority=SCENARIOS.get(2);var pid=priority.student(0);
        for(int i=1;i<=3;i++){
            var day=a.today().minusDays(i);
            a.db.update("delete from moods where member_id=? and day=?",pid,day);mood(pid,day,"WORRIED");
        }
        var syntheticNote="합성 검증 문장: 요즘 많이 힘들어서 이야기를 나누고 싶어요.";
        a.db.update("insert into consents values(?,?,?,true,?)",pid,"PRIVATE_NOTE_ANALYSIS",NOTICE,a.now());
        a.db.update("insert into journal(member_id,day,kind,version,body,analysis_state,signal) values(?,?,'NOTE',1,?,'READY',true)",pid,a.today(),syntheticNote);
        var other=priority.student(1);
        a.db.update("insert into consents values(?,?,?,true,?)",other,"DRAWING_IMAGE_ANALYSIS",NOTICE,a.now());
        a.db.update("insert into journal(member_id,day,kind,version,png,analysis_state,signal) values(?,?,'DRAWING',1,?,'READY',true)",other,a.today(),Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jc/cAAAAASUVORK5CYII="));
        var session="safety-synthetic-chat";
        a.db.update("insert into chat_sessions(id,member_id,expires_at,ended) values(?,?,?,true)",session,pid,a.now().minusHours(1));
        a.db.update("insert into chat_messages values(?,?,?,?,'FALLBACK',null,true,?)",session,"synthetic-message-1",syntheticNote,"합성 데이터 안내",a.now().minusHours(2));
        seedRequest(priority.student(2),"QUICK_CHECK", "합성 요청: 오늘 중에 선생님과 이야기하고 싶어요.",35);
        seedRequest(priority.student(3),"STANDARD", "합성 요청: 이번 주 상담 가능 시간을 알고 싶어요.",12);
        int y=a.today().getYear()-1;
        publicRows(StatImports.SUICIDE,y-2,y,8,10);publicRows(StatImports.STAFF,y,y,20,20);
    }
    void member(String id,String email,String name,String role,String cls,String pw,String secret){a.db.update("insert into members(id,school_id,class_id,email,password_hash,name,role,approved,guardian,totp_secret) values(?,?,?,?,?,?,?,true,'NOT_REQUIRED',?)",id,SCHOOL,cls,email,pw,name,role,secret);}
    void mood(String id,LocalDate date,String mood){a.db.update("insert into moods values(?,?,?)",id,date,mood);}
    static String emotion(int i,int size,int worried){return i<worried?"WORRIED":size-i<=Math.max(3,(size-worried)/2)?"CALM":"JOY";}
    LocalDate weekStart(){return a.today().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1);}
    void publicRows(String source,int from,int to,int nationwide,int area){var spec=StatImports.SOURCES.get(source);var version=id();
        for(int y=from;y<=to;y++)for(var region:List.of("KR","11"))a.db.update("insert into public_stats values(?,?,?,?,?,?,?,?,?,?)",source,spec.metric(),region,spec.population(),y,spec.unit(),region.equals("KR")?nationwide:area,"AVAILABLE",spec.url(),version);
        a.db.update("insert into school_stat_publications values(?,?,?)",SCHOOL,source,version);
    }
    void seedRequest(String student,String urgency,String body,int minutes){var id=id();var date=a.now().minusMinutes(minutes);
        a.db.update("insert into support_requests(id,student_id,teacher_id,client_id,payload_hash,message,consent_notice,status,version,created_at,updated_at,urgency) values(?,?,?,?,?,?,?,'SENT',1,?,?,?)",id,student,TEACHER,id,hash(body),body,NOTICE,date,date,urgency);
        a.db.update("insert into support_history values(?,'SENT',?)",id,date);
    }
    @GetMapping("/api/v1/test/safety-scores") @Transactional(readOnly=true) ResponseEntity<?> scores(){
        var user=a.user(ROLE);if(!OPERATOR.equals(user.id())||!SCHOOL.equals(user.school()))throw forbidden();
        var classes=new ArrayList<Map<String,Object>>();var students=new ArrayList<Map<String,Object>>();
        for(var scenario:SCENARIOS){
            classes.add(m("id",scenario.cls(),"name",scenario.title(),"today",stats.daily(scenario.cls(),a.today()),"report",stats.report(SCHOOL,scenario.cls(),weekStart())));
            for(int i=0;i<scenario.students();i++){
                // Read only fixture IDs, not other users in the database or real accounts added to any class.
                var days=support.breakdown(scenario.student(i),a.today());int total=days.stream().mapToInt(r->n(r,"points")).sum();
                students.add(m("id",scenario.student(i),"name",scenario.key()+" 예시 "+(i+1),"className",scenario.title(),"total",total,"eligible",total>=Support.OFFER_THRESHOLD,"days",days));
            }
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(m("syntheticOnly",true,"date",a.today(),"offerThreshold",Support.OFFER_THRESHOLD,"drawingScoring",support.drawingScoring,"classes",classes,"students",students));
    }
}
