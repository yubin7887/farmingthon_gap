package kr.teumsae;

import java.math.*;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import static kr.teumsae.Api.*;

@RestController @RequestMapping("/api/v1/teacher")
class ClassStats {
    static final String RULE="KST-2026-01"; static final BigDecimal HUNDRED=BigDecimal.valueOf(100);
    final Api a; final StatImports refs;
    ClassStats(Api a,StatImports refs){this.a=a;this.refs=refs;}
    @GetMapping("/classes") Object classes(){var u=a.user("TEACHER");return items(a.db.queryForList("select c.* from classes c join class_teachers t on t.class_id=c.id where c.school_id=? and t.teacher_id=? order by c.name",u.school(),u.id()).stream().map(r->m("id",r.get("id"),"name",r.get("name"),"enrollment",r.get("enrollment"))).toList());}
    @GetMapping("/classes/{classId}/mood-stats") Object stats(@PathVariable String classId){check(classId);var today=a.today();var days=new ArrayList<Map<String,Object>>();for(int i=6;i>=0;i--)days.add(daily(classId,today.minusDays(i)));return m("today",days.getLast(),"days",days);}
    @GetMapping("/classes/{classId}/mood-trends") Object trends(@PathVariable String classId){var u=check(classId);return report(u.school(),classId,a.today().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1));}
    @GetMapping("/reference-stats") Object reference(@RequestParam(defaultValue="0") String cursor){var u=a.user("TEACHER");return refs.published(u.school(),cursor(cursor));}
    Member check(String id){var u=a.user("TEACHER");if(a.one("select 1 from classes c join class_teachers t on t.class_id=c.id where c.id=? and c.school_id=? and t.teacher_id=?",id,u.school(),u.id())==null)throw missing();return u;}
    Map<String,Object> daily(String cls,LocalDate day){
        var count=new TreeMap<String,Integer>();for(var k:MOODS)count.put(k,0);
        for(var r:a.db.queryForList("select md.mood,count(*) as cnt from moods md join members m on m.id=md.member_id where md.day=? and m.class_id=? and m.role='STUDENT' and m.enabled=true and m.approved=true and m.guardian<>'PENDING' group by md.mood",day,cls))count.put(s(r,"mood"),n(r,"cnt"));
        int total=count.values().stream().mapToInt(i->i).sum();
        if(total==0)return m("date",day,"status","NO_DATA");
        if(total<10||count.values().stream().anyMatch(i->i==1||i==2))return m("date",day,"status","SUPPRESSED");
        return m("date",day,"status","VISIBLE","participantCount",total,"distribution",count);
    }
    Map<String,Object> week(String cls,LocalDate start){var vals=new ArrayList<BigDecimal>();boolean suppressed=false;
        for(int i=0;i<7;i++){var d=daily(cls,start.plusDays(i));if(same(d,"status","SUPPRESSED"))suppressed=true;if(!same(d,"status","VISIBLE"))continue;
            @SuppressWarnings("unchecked") var dist=(Map<String,Integer>)d.get("distribution");vals.add(BigDecimal.valueOf(dist.get("WORRIED")+dist.get("SAD")).multiply(HUNDRED).divide(BigDecimal.valueOf(n(d,"participantCount")),20,RoundingMode.HALF_EVEN));}
        if(vals.size()<3)return m("status",suppressed?"SUPPRESSED":"NO_DATA");
        return m("status","VISIBLE","weekStart",start,"weekEnd",start.plusDays(6),"visibleDays",vals.size(),"averagePp",vals.stream().reduce(BigDecimal.ZERO,BigDecimal::add).divide(BigDecimal.valueOf(vals.size()),20,RoundingMode.HALF_EVEN));
    }
    Map<String,Object> report(String school,String cls,LocalDate start){var settings=a.one("select * from schools where id=?",school);var current=week(cls,start);var previous=week(cls,start.minusWeeks(1));var out=m("visibility","VISIBLE","alertPriority",null,"supportScore",m("status","NOT_SCORED","total",null,"trendPoints",null,"publicComponents",List.of(),"ruleVersion",RULE));
        if(!same(current,"status","VISIBLE")||!same(previous,"status","VISIBLE")){out.put("visibility",same(current,"status","SUPPRESSED")||same(previous,"status","SUPPRESSED")?"SUPPRESSED":"NO_DATA");return out;}
        var threshold=(BigDecimal)settings.get("threshold");var diff=((BigDecimal)current.get("averagePp")).subtract((BigDecimal)previous.get("averagePp"));
        int points=trend(diff,threshold);var components=points==0?List.<Map<String,Object>>of():refs.components(school,s(settings,"region"));
        boolean complete=points==0||components.stream().allMatch(c->c.get("points")!=null);
        Integer total=complete?points+components.stream().mapToInt(c->n(c,"points")).sum():null;
        out.put("currentWeek",current);out.put("previousWeek",previous);out.put("changePp",diff);out.put("supportScore",m("status",complete?"COMPLETE":"PARTIAL","total",total,"trendPoints",points,"publicComponents",components,"ruleVersion",RULE));
        if(b(settings,"alerts")&&points>0)out.put("alertPriority",total!=null&&total>=3?"PRIORITY":"STANDARD");return out;
    }
    static int trend(BigDecimal diff,BigDecimal d){return diff.compareTo(d)<0?0:diff.compareTo(d.multiply(BigDecimal.valueOf(2)))>=0?2:1;}
}
@Component
class ClassNotificationJob {
    final Api a; final ClassStats stats; final ObjectMapper json; final TransactionTemplate tx;
    ClassNotificationJob(Api a,ClassStats stats,ObjectMapper j,TransactionTemplate tx){this.a=a;this.stats=stats;json=j;this.tx=tx;}
    @Scheduled(fixedDelayString="PT6H",initialDelayString="PT2M") void run(){var week=a.today().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1);
        for(var r:a.db.queryForList("select id,school_id from classes"))tx.executeWithoutResult(tr->{var id=s(r,"id");a.one("select id from classes where id=? for update",id);var result=stats.report(s(r,"school_id"),id,week);var key=id+":"+week;
            try{String body=json.writeValueAsString(result);if(a.db.update("update class_report_audit set basis=?,rules=?,updated_at=? where class_id=? and week_start=?",body,ClassStats.RULE,a.now(),id,week)==0)a.db.update("insert into class_report_audit values(?,?,?,?,?)",id,week,ClassStats.RULE,body,a.now());}catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new IllegalStateException(e);}
            String priority=s(result,"alertPriority");
            if(priority==null){a.db.update("delete from notifications where kind='CLASS_MOOD_TREND' and ref_id=?",key);return;}
            for(var t:a.db.queryForList("select m.id from members m join class_teachers ct on ct.teacher_id=m.id where ct.class_id=? and enabled and approved and m.role='TEACHER'",id)){
                if(a.db.update("update notifications set priority=? where member_id=? and kind='CLASS_MOOD_TREND' and ref_id=?",priority,t.get("id"),key)==0)a.db.update("insert into notifications(id,member_id,kind,ref_id,priority,created_at) values(?,?,'CLASS_MOOD_TREND',?,?,?)",Api.id(),t.get("id"),key,priority,a.now());}
        });}
}
