package kr.teumsae;

import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static kr.teumsae.Api.*;

@RestController
@RequestMapping("/api/v1/platform/schools")
class PlatformAdministration {
    final Api a;
    final Limits limits;
    final Support support; final boolean demo;

    PlatformAdministration(Api a, Limits limits, Support support, org.springframework.core.env.Environment env) {
        demo=env.matchesProfiles("demo & !production");
        this.a=a;
        this.limits=limits;
        this.support=support;
    }

    @GetMapping
    Object schools() {
        a.user("PLATFORM_ADMIN");
        return items(a.db.queryForList("select id,name,region from schools order by name,id")
            .stream().map(row->m("id",row.get("id"),"name",row.get("name"),"regionCode",row.get("region"),"scorePreview",mayPreview(s(row,"id")))).toList());
    }

    @PostMapping
    Object registerSchool(@RequestBody Map<String,Object> in) {
        a.user("PLATFORM_ADMIN");
        String name=value(in,"name",100);
        String region=value(in,"regionCode",2);
        if(!StatImports.REGIONS.contains(region)||region.equals("KR"))throw bad("학교의 시·도를 선택해 주세요.");
        String id=id();
        a.db.update("insert into schools(id,name,region,opens,alternative) values(?,?,?,?,?)",
            id,name,region,"확인 시간 미등록","");
        return m("id",id,"name",name,"regionCode",region);
    }

    @GetMapping("/{schoolId}/classes")
    Object classes(@PathVariable String schoolId) {
        checkSchool(schoolId);
        return items(a.db.queryForList("select id,name,enrollment from classes where school_id=? order by name,id",schoolId)
            .stream().map(row->m("id",row.get("id"),"name",row.get("name"),"enrollment",row.get("enrollment"))).toList());
    }

    @PostMapping("/{schoolId}/classes")
    Object registerClass(@PathVariable String schoolId, @RequestBody Map<String,Object> in) {
        checkSchool(schoolId);
        String id=id();
        String name=value(in,"name",80);
        int enrollment=Operations.enrollment(in);
        a.db.update("insert into classes(id,school_id,name,enrollment) values(?,?,?,?)",id,schoolId,name,enrollment);
        return m("id",id,"name",name,"enrollment",enrollment);
    }

    @PostMapping("/{schoolId}/administrator-invitations")
    Object inviteAdministrator(@PathVariable String schoolId) {
        var user=checkSchool(schoolId);
        limits.take("school-admin-invite:"+user.id(),40,3600);
        return Operations.issueInvitation(a,schoolId,null,"SCHOOL_ADMIN",false);
    }

    @GetMapping("/{schoolId}/classes/{classId}/scores")
    @Transactional(readOnly=true)
    ResponseEntity<?> scores(@PathVariable String schoolId, @PathVariable String classId,
                             @RequestParam(defaultValue="0") String cursor) {
        checkSchool(schoolId);
        if(!mayPreview(schoolId)||a.one("select id from classes where id=? and school_id=?",classId,schoolId)==null)throw missing();
        int offset=cursor(cursor);
        var roster=scoreRoster(schoolId,classId,offset);
        var date=a.today();
        var students=roster.stream().limit(30).map(row->{
            var days=support.breakdown(s(row,"id"),date);
            int total=days.stream().mapToInt(day->n(day,"points")).sum();
            var score=m("id",row.get("id"),"name",row.get("name"),"total",total,
                "meetsThreshold",total>=Support.OFFER_THRESHOLD,"days",days);
            if(row.containsKey("email"))score.put("email",row.get("email"));
            return score;
        }).toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(m(
            "syntheticOnly",true,"date",date,"threshold",Support.OFFER_THRESHOLD,"drawingScoring",support.usesDrawingPoints(),
            "items",students,"nextCursor",roster.size()>30?String.valueOf(offset+30):null));
    }

    private java.util.List<Map<String,Object>> scoreRoster(String schoolId,String classId,int offset){
        if(a.presentationMode())return a.db.queryForList("""
            select id,name,email from members
            where school_id=? and class_id=? and role='STUDENT' and enabled and approved and guardian<>'PENDING'
            order by name,id limit 31 offset ?
            """,schoolId,classId,offset);

        var scenario=DemoSampleData.SCENARIOS.stream().filter(s->s.cls().equals(classId)).findFirst().orElseThrow(Api::missing);
        return java.util.stream.IntStream.range(0,scenario.students()).mapToObj(scenario::student)
            .map(id->a.one("select id,name from members where id=? and school_id=? and class_id=? and role='STUDENT' and enabled and approved and guardian<>'PENDING'",id,schoolId,classId))
            .filter(java.util.Objects::nonNull).skip(offset).limit(31).toList();
    }

    private boolean mayPreview(String schoolId){return demo&&(a.presentationMode()||DemoSampleData.SCHOOL.equals(schoolId));}

    private Member checkSchool(String schoolId) {
        var user=a.user("PLATFORM_ADMIN");
        if(a.one("select id from schools where id=?",schoolId)==null)throw missing();
        return user;
    }
}
