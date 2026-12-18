package kr.teumsae;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.util.*;
import static kr.teumsae.Api.*;

@RestController @RequestMapping("/api/v1/privacy/me/requests")
class PrivacyExport {
    final Api a;final ObjectMapper json;final Limits limits;
    PrivacyExport(Api a,ObjectMapper json,Limits limits){this.a=a;this.json=json;this.limits=limits;}
    @GetMapping("/{requestId}/export") @Transactional ResponseEntity<byte[]> export(@PathVariable String requestId)throws Exception{
        var u=a.user();a.lock(u);var r=a.one("select id,resolved_at from privacy_requests where id=? and member_id=? and kind='ACCESS' and status='COMPLETED'",requestId,u.id());
        if(r==null)throw missing();limits.take("privacy-export:"+u.id(),6,3600);
        var account=a.one("select email,name,role,guardian from members where id=?",u.id());
        var records=a.db.queryForList("select day,kind,body,version from journal where member_id=? and not deleted order by day,kind",u.id()).stream().map(e->{
            String date=s(e,"day");return m("date",date,"kind",e.get("kind"),"text",e.get("body"),"drawingDownloadPath",same(e,"kind","DRAWING")?"/api/v1/journal/days/"+date+"/drawing":null);
        }).toList();
        String column=u.role().equals("TEACHER")?"teacher_id":"student_id";
        var requests=a.db.queryForList("select id,message,status,created_at,updated_at from support_requests where "+column+"=? order by created_at",u.id());
        var report=m("exportedAt",a.now(),"approvedAt",Community.stamp(r.get("resolved_at")),"account",account,"records",records,
            "moods",a.db.queryForList("select day,mood from moods where member_id=? order by day",u.id()),
            "analysisConsents",a.db.queryForList("select purpose,notice,granted,changed_at from consents where member_id=? order by purpose",u.id()),
            "ownPosts",a.db.queryForList("select id,title,body,created_at from posts where author_id=? and not deleted order by created_at",u.id()),
            "ownComments",a.db.queryForList("select c.id,c.body,c.created_at from comments c join posts p on p.id=c.post_id where c.author_id=? and not c.deleted and not p.deleted order by c.created_at",u.id()),
            "ownConversationInputs",a.db.queryForList("select c.body,c.created_at from chat_messages c join chat_sessions s on s.id=c.session_id where s.member_id=? order by c.created_at",u.id()),"supportRequests",requests);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.APPLICATION_JSON).header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=teumsae-my-data.json").body(json.writerWithDefaultPrettyPrinter().writeValueAsBytes(report));
    }
}
