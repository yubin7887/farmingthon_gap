package kr.teumsae;

import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import static kr.teumsae.Api.*;

final class DemoSampleData {
    static final String SCHOOL="sample-school", TEACHER="sample-teacher";
    static final List<Scenario> SCENARIOS=List.of(
        new Scenario("stable","1학년 1반",12,3,12),new Scenario("standard","1학년 2반",12,5,12),
        new Scenario("priority","1학년 3반",12,6,12),new Scenario("small","1학년 4반",12,0,6),
        new Scenario("empty","1학년 5반",12,0,0));
    record Scenario(String key,String title,int students,int recentWorried,int participants){String cls(){return "sample-"+key;} String student(int i){return cls()+"-"+i;}}
    final Api a;
    DemoSampleData(Api a){this.a=a;}
    void seed(String pw){
        a.db.update("insert into schools(id,name,region,opens,alternative,alerts) values(?, '별빛중학교','11','평일 09:00–17:00','',true)",SCHOOL);
        member("sample-admin","sample-admin@teumsae.test","별빛중학교 운영자","SCHOOL_ADMIN",null,pw);
        member(TEACHER,"sample-teacher@teumsae.test","한별 선생님","TEACHER",null,pw);
        var current=weekStart();
        for(var scenario:SCENARIOS){
            a.db.update("insert into classes values(?,?,?,?)",scenario.cls(),SCHOOL,scenario.title(),scenario.students());
            a.db.update("insert into class_teachers values(?,?)",scenario.cls(),TEACHER);
            for(int i=0;i<scenario.students();i++){
                var student=scenario.student(i);member(student,(scenario.key().equals("priority")&&i==0?"sample-student":"sample-"+scenario.key()+"-"+i)+"@teumsae.test",scenario.key()+" 예시 "+(i+1),"STUDENT",scenario.cls(),pw);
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
        var syntheticNote="합성 분석 예시: 요즘 걱정이 많아서 발표 준비가 너무 힘들게 느껴져요.";
        a.db.update("insert into consents values(?,?,?,true,?)",pid,"PRIVATE_NOTE_ANALYSIS",NOTICE,a.now());
        a.db.update("insert into journal(member_id,day,kind,version,body,analysis_state,signal) values(?,?,'NOTE',1,?,'READY',true)",pid,a.today(),syntheticNote);
        var other=priority.student(1);
        a.db.update("insert into consents values(?,?,?,true,?)",other,"DRAWING_IMAGE_ANALYSIS",NOTICE,a.now());
        a.db.update("insert into journal(member_id,day,kind,version,png,analysis_state,signal) values(?,?,'DRAWING',1,?,'READY',true)",other,a.today(),sampleDrawing());
        seedRequest(priority.student(2),"QUICK_CHECK", "합성 요청: 오늘 중에 선생님과 이야기하고 싶어요.",35);
        seedRequest(priority.student(3),"STANDARD", "합성 요청: 이번 주 상담 가능 시간을 알고 싶어요.",12);
        a.db.update("insert into posts(id,school_id,author_id,title,body,created_at) values(?,?,?,?,?,?)",
            "sample-post",SCHOOL,priority.student(2),"쉬는 시간에 읽을 책 추천","도서관에서 빌릴 만한 짧은 소설이 있으면 알려 주세요.",a.now().minusHours(1));
        a.db.update("insert into comments(id,post_id,author_id,body,created_at) values(?,?,?,?,?)",
            "sample-comment","sample-post",priority.student(3),"2층 신간 코너를 한번 둘러보세요!",a.now().minusMinutes(30));
        int y=a.today().getYear()-1;
        publicRows(StatImports.SUICIDE,y-2,y,8,10);publicRows(StatImports.STAFF,y,y,20,20);
    }
    static byte[] sampleDrawing(){
        var img=new java.awt.image.BufferedImage(120,120,java.awt.image.BufferedImage.TYPE_INT_RGB);var g=img.createGraphics();
        try{g.setColor(java.awt.Color.WHITE);g.fillRect(0,0,120,120);g.setColor(java.awt.Color.DARK_GRAY);g.setStroke(new java.awt.BasicStroke(3));g.drawOval(27,24,65,65);g.drawLine(43,49,47,49);g.drawLine(68,49,72,49);g.drawArc(48,67,23,15,10,160);g.setColor(new java.awt.Color(55,135,210));g.drawLine(43,55,42,68);g.drawLine(72,55,73,68);}
        finally{g.dispose();}
        try{var out=new java.io.ByteArrayOutputStream();javax.imageio.ImageIO.write(img,"png",out);return out.toByteArray();}catch(java.io.IOException e){throw new IllegalStateException(e);}
    }
    void member(String id,String email,String name,String role,String cls,String pw){a.db.update("insert into members(id,school_id,class_id,email,password_hash,name,role,approved,guardian) values(?,?,?,?,?,?,?,true,'NOT_REQUIRED')",id,SCHOOL,cls,email,pw,name,role);}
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
}
