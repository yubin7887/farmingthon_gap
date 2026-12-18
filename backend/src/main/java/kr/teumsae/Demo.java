package kr.teumsae;

import java.time.*;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;
import static kr.teumsae.Api.*;

@Configuration @Profile("demo & !production")
class Demo {
    @Bean ApplicationRunner demoData(Api a,PasswordEncoder pe,TransactionTemplate tx){return args->tx.executeWithoutResult(status->{
        var pw=pe.encode("Teumsae-demo!");
        if(a.one("select id from schools where id='demo-school'")==null){
        a.db.update("insert into schools(id,name,region,opens,alternative,alerts) values('demo-school','하늘중학교','11','평일 09:00–17:00','학교 밖에서는 청소년상담 1388을 이용할 수 있어요.',true)");
        a.db.update("insert into classes values('demo-class','demo-school','2학년 3반',25)");
        insert(a,"student","student@teumsae.test",pw,"하늘","STUDENT");insert(a,"teacher","teacher@teumsae.test",pw,"서하늘 선생님","TEACHER");insert(a,"admin","admin@teumsae.test",pw,"학교 운영자","SCHOOL_ADMIN");
        a.db.update("insert into class_teachers values('demo-class','teacher')");
        for(int i=0;i<14;i++)insert(a,"peer-"+i,"peer"+i+"@teumsae.test",pw,"예시 학생 "+i,"STUDENT");
        var week=a.today().with(java.time.temporal.TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        for(int i=0;i<14;i++){for(int d=0;d<5;d++){mood(a,"peer-"+i,week.minusWeeks(2).plusDays(d),i<3?"WORRIED":i<8?"JOY":"CALM");mood(a,"peer-"+i,week.minusWeeks(1).plusDays(d),i<6?"WORRIED":i<10?"JOY":"CALM");}mood(a,"peer-"+i,a.today(),i<4?"WORRIED":i<9?"JOY":"CALM");}
        mood(a,"student",a.today().minusDays(1),"CALM");mood(a,"student",a.today().minusDays(3),"JOY");mood(a,"student",a.today().minusDays(5),"WORRIED");
        post(a,"p1","peer-0","오늘 나를 웃게 한 작은 일","하교하는 길에 노을이 예뻐서 잠깐 멈춰 봤어요. 여러분 오늘도 작은 좋은 일이 있었나요?",50);
        post(a,"p2","peer-1","시험이 끝나면 제일 먼저 하고 싶은 것","저는 이어폰 끼고 산책하면서 좋아하는 노래를 실컷 듣고 싶어요. 다들 어떤 걸 하고 싶어요?",100);
        post(a,"p3","peer-2","나만의 기분 전환 방법 공유해요 🌱","저는 창문 열고 바람을 쐬면 생각이 좀 정리되는 것 같아요. 일이 잘 안 풀릴 때 다들 어떻게 쉬나요?",160);
        post(a,"p4","peer-3","비 오는 날 듣기 좋은 노래 있나요?","오늘 저녁엔 오랜만에 비가 오네요. 조용한 노래 한 곡만 추천해 주세요!",210);
        for(int i=0;i<8;i++)a.db.update("insert into reactions values('p1',?,?)","peer-"+i,a.now());
        for(int i=0;i<4;i++)a.db.update("insert into reactions values('p2',?,?)","peer-"+i,a.now());
        a.db.update("insert into comments(id,post_id,author_id,body,created_at) values('c1','p1','peer-4','오랜만에 친구랑 같이 걸었는데 좋았어요 ☀️',?)",a.now().minusMinutes(15));
        a.db.update("insert into invitations(code_hash,token_hint,school_id,class_id,role,expires_at,guardian_required) values(?,?,'demo-school','demo-class','STUDENT',?,false)",hash("TEUMSAE-STUDENT"),"TEUMSA",a.now().plusDays(7));
        }
        if(a.one("select id from schools where id='demo-second-school'")==null){
            a.db.update("insert into schools(id,name,region,opens,alternative) values('demo-second-school','예시중학교','26','평일 09:00–17:00','청소년상담 1388')");
            a.db.update("insert into classes values('demo-second-class','demo-second-school','1학년 1반',20)");
            var password=pe.encode("Teumsae-demo!");
            for(var role:java.util.List.of("teacher","admin","student")){
                var roleName=switch(role){case "teacher"->"TEACHER";case "admin"->"SCHOOL_ADMIN";default->"STUDENT";};
                a.db.update("insert into members(id,school_id,class_id,email,password_hash,name,role,approved,guardian) values(?,'demo-second-school',?,?,?,?,?,true,'NOT_REQUIRED')","other-"+role,role.equals("student")?"demo-second-class":null,role+"-other@teumsae.test",password,"예시 "+role,roleName);
            }
            a.db.update("insert into class_teachers values('demo-second-class','other-teacher')");
        }
        if(a.one("select id from members where id='demo-platform'")==null)
            a.db.update("insert into members(id,email,password_hash,name,role,approved,guardian) values('demo-platform',?,?,?,'PLATFORM_ADMIN',true,'NOT_REQUIRED')",
                "operator@teumsae.test",pw,"전체 운영자");
        if(a.one("select id from schools where id=?",DemoSampleData.SCHOOL)==null)new DemoSampleData(a).seed(pw);
    });}
    void insert(Api a,String id,String email,String pw,String name,String role){a.db.update("insert into members(id,school_id,class_id,email,password_hash,name,role,approved,guardian) values(?,'demo-school',?,?,?,?,?,true,'NOT_REQUIRED')",id,role.equals("STUDENT")?"demo-class":null,email,pw,name,role);}
    void mood(Api a,String who,LocalDate d,String mood){a.db.update("insert into moods values (?,?,?)",who,d,mood);}
    void post(Api a,String id,String who,String title,String text,long minutes){a.db.update("insert into posts(id,school_id,author_id,title,body,created_at) values(?,'demo-school',?,?,?,?)",id,who,title,text,a.now().minusMinutes(minutes));}
}
