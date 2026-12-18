package kr.teumsae;

import java.time.*;
import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static kr.teumsae.Api.*;

@RestController @RequestMapping("/api/v1")
class Community {
    static final String ACCESS="p.school_id=? and not p.hidden and not p.deleted and not exists(select 1 from blocks b where (b.member_id=? and b.target_id=p.author_id) or (b.target_id=? and b.member_id=p.author_id))";
    static final String COMMENT_ACCESS="not c.deleted and not exists(select 1 from blocks b where (b.member_id=? and b.target_id=c.author_id) or (b.target_id=? and b.member_id=c.author_id))";
    final Api a; final SafetyAi ai; final Limits limits;
    Community(Api a,SafetyAi ai,Limits limits){this.a=a;this.ai=ai;this.limits=limits;}
    @GetMapping("/posts") Object list(@RequestParam(defaultValue="0") String cursor){var u=a.user("STUDENT");int off=cursor(cursor);return page(a.db.queryForList("select p.* from posts p where "+ACCESS+" order by p.created_at desc,p.id limit 31 offset ?",u.school(),u.id(),u.id(),off).stream().map(p->postView(u,p)).toList(),off);}
    @GetMapping("/posts/{postId}") Object get(@PathVariable String postId){var u=a.user("STUDENT");var row=post(u,postId);var result=postView(u,row);if(same(row,"author_id",u.id()))result.put("analysisState",row.get("analysis_state"));return result;}
    Map<String,Object> post(Member u,String id){var p=a.one("select p.* from posts p where p.id=? and "+ACCESS,id,u.school(),u.id(),u.id());if(p==null)throw missing();return p;}
    Map<String,Object> postView(Member u,Map<String,Object> p){var id=s(p,"id");return m("id",id,"title",p.get("title"),"text",p.get("body"),"createdAt",stamp(p.get("created_at")),"version",p.get("version"),"own",same(p,"author_id",u.id()),"reactionCount",count("select count(*) from reactions where post_id=?",id),"commentCount",count("select count(*) from comments c where c.post_id=? and "+COMMENT_ACCESS,id,u.id(),u.id()),"viewCount",count("select count(*) from views where post_id=?",id),"reacted",a.one("select 1 from reactions where post_id=? and member_id=?",id,u.id())!=null);}
    int count(String q,Object...args){return a.db.queryForObject(q,Integer.class,args);}
    @PostMapping("/posts") @Transactional Object create(@RequestBody Map<String,Object> in){var u=a.user("STUDENT");limits.take("post:"+u.id(),20,3600);a.lock(u);return writePost(u,id(),null,in);}
    @PatchMapping("/posts/{postId}") @Transactional Object edit(@PathVariable String postId,@RequestBody Map<String,Object> in){var u=a.user("STUDENT");a.lock(u);var p=post(u,postId);own(u,p);return writePost(u,postId,p,in);}
    Object writePost(Member u,String id,Map<String,Object> old,Map<String,Object> in){String title=value(in,"title",120),text=value(in,"text",5000),safe=SafetyAi.classify(title+"\n"+text),state=analysis(u,safe);if(old==null)a.db.update("insert into posts(id,school_id,author_id,title,body,created_at,analysis_state) values(?,?,?,?,?,?,?)",id,u.school(),u.id(),title,text,a.now(),state);else if(a.db.update("update posts set title=?,body=?,version=version+1,analysis_state=?,signal=false where id=? and version=? and not deleted and not hidden",title,text,state,id,version(in))==0)throw conflict();return m("id",id,"safetyNotice",ai.guidance(safe));}
    @DeleteMapping("/posts/{postId}") @Transactional Object remove(@PathVariable String postId,@RequestBody Map<String,Object> in){var u=a.user("STUDENT");a.lock(u);own(u,post(u,postId));if(a.db.update("update posts set deleted=true,title='',body='',signal=false,analysis_state='DISABLED',version=version+1 where id=? and version=? and not deleted",postId,version(in))==0)throw conflict();a.db.update("update comments set deleted=true,body='',signal=false,analysis_state='DISABLED',version=version+1 where post_id=? and not deleted",postId);return m("deleted",true);}
    @GetMapping("/posts/{postId}/comments") Object comments(@PathVariable String postId,@RequestParam(defaultValue="0") String cursor){var u=a.user("STUDENT");post(u,postId);var off=cursor(cursor);return page(a.db.queryForList("select c.* from comments c where c.post_id=? and "+COMMENT_ACCESS+" order by c.created_at,c.id limit 31 offset ?",postId,u.id(),u.id(),off).stream().map(c->m("id",c.get("id"),"text",c.get("body"),"createdAt",stamp(c.get("created_at")),"version",c.get("version"),"own",same(c,"author_id",u.id()),"analysisState",same(c,"author_id",u.id())?c.get("analysis_state"):null)).toList(),off);}
    @PostMapping("/posts/{postId}/comments") @Transactional Object comment(@PathVariable String postId,@RequestBody Map<String,Object> in){var u=a.user("STUDENT");limits.take("comment:"+u.id(),50,3600);a.lock(u);post(u,postId);String body=value(in,"text",2000),safe=SafetyAi.classify(body),id=id();a.db.update("insert into comments(id,post_id,author_id,body,created_at,analysis_state) values(?,?,?,?,?,?)",id,postId,u.id(),body,a.now(),analysis(u,safe));return m("id",id,"safetyNotice",ai.guidance(safe));}
    @PatchMapping("/posts/{postId}/comments/{commentId}") @Transactional Object editComment(@PathVariable String postId,@PathVariable String commentId,@RequestBody Map<String,Object> in){var u=a.user("STUDENT");a.lock(u);post(u,postId);own(u,commentRow(u,postId,commentId));String body=value(in,"text",2000),safe=SafetyAi.classify(body);if(a.db.update("update comments set body=?,version=version+1,analysis_state=?,signal=false where id=? and version=? and not deleted",body,analysis(u,safe),commentId,version(in))==0)throw conflict();return m("id",commentId,"safetyNotice",ai.guidance(safe));}
    @DeleteMapping("/posts/{postId}/comments/{commentId}") @Transactional Object deleteComment(@PathVariable String postId,@PathVariable String commentId,@RequestBody Map<String,Object> in){var u=a.user("STUDENT");a.lock(u);post(u,postId);own(u,commentRow(u,postId,commentId));if(a.db.update("update comments set deleted=true,body='',signal=false,analysis_state='DISABLED',version=version+1 where id=? and version=? and not deleted",commentId,version(in))==0)throw conflict();return m("deleted",true);}
    Map<String,Object> commentRow(Member u,String post,String comment){var row=a.one("select c.* from comments c where c.id=? and c.post_id=? and "+COMMENT_ACCESS,comment,post,u.id(),u.id());if(row==null)throw missing();return row;}
    void own(Member u,Map<String,Object> row){if(!same(row,"author_id",u.id()))throw forbidden();}
    @PostMapping("/posts/{postId}/analysis-retry") @Transactional Object retryPost(@PathVariable String postId,@RequestBody Map<String,Object> in){return retry(postId,null,version(in));}
    @PostMapping("/posts/{postId}/comments/{commentId}/analysis-retry") @Transactional Object retryComment(@PathVariable String postId,@PathVariable String commentId,@RequestBody Map<String,Object> in){return retry(postId,commentId,version(in));}
    private Object retry(String postId,String commentId,int version){
        var u=a.user("STUDENT");a.lock(u);var p=post(u,postId);var row=commentId==null?p:commentRow(u,postId,commentId);own(u,row);
        if(!same(row,"version",version))throw conflict();
        var body=commentId==null?s(row,"title")+"\n"+s(row,"body"):s(row,"body");
        if(SafetyAi.classify(body)!=null)throw bad("이 기록은 분석 점수와 별도로 도움 안내를 제공했습니다.");
        if(!a.consent(u.id(),"COMMUNITY_TEXT_ANALYSIS"))throw error(403,"CONSENT_REQUIRED","개인정보 설정에서 게시글·댓글 분석에 동의해 주세요.");
        if(same(row,"analysis_state","PENDING")||same(row,"analysis_state","READY"))return m("analysisState",row.get("analysis_state"));
        limits.take("analysis-retry:"+u.id(),24,3600);
        String table=commentId==null?"posts":"comments";
        if(a.db.update("update "+table+" set analysis_state='PENDING',signal=false where id=? and version=? and not deleted",row.get("id"),version)==0)throw conflict();
        return m("analysisState","PENDING");
    }
    String analysis(Member u,String safe){return safe==null&&a.consent(u.id(),"COMMUNITY_TEXT_ANALYSIS")?"PENDING":"DISABLED";}
    @PostMapping("/posts/{postId}/views") @Transactional Object view(@PathVariable String postId){return interact(postId,"views",true);}
    @PutMapping("/posts/{postId}/reaction") @Transactional Object react(@PathVariable String postId){return interact(postId,"reactions",true);}
    @DeleteMapping("/posts/{postId}/reaction") @Transactional Object unreact(@PathVariable String postId){return interact(postId,"reactions",false);}
    Object interact(String postId,String table,boolean add){var u=a.user("STUDENT");a.lock(u);post(u,postId);if(add&&a.one("select 1 from "+table+" where post_id=? and member_id=?",postId,u.id())==null)a.db.update("insert into "+table+" values(?,?,?)",postId,u.id(),a.now());if(!add)a.db.update("delete from "+table+" where post_id=? and member_id=?",postId,u.id());return m("ok",true);}
    @PostMapping("/reports") @Transactional Object report(@RequestBody Map<String,Object> in){var u=a.user("STUDENT");limits.take("report:"+u.id(),20,3600);a.lock(u);var pid=value(in,"postId",36);post(u,pid);var existing=a.one("select id from reports where post_id=? and reporter_id=?",pid,u.id());if(existing!=null)return m("id",existing.get("id"));var id=id();a.db.update("insert into reports(id,post_id,reporter_id,reason,status,created_at) values(?,?,?,?,'OPEN',?)",id,pid,u.id(),value(in,"reason",240),a.now());return m("id",id);}
    @GetMapping("/me/blocks") Object blocks(){var u=a.user("STUDENT");return items(a.db.queryForList("select id from blocks where member_id=? order by id",u.id()).stream().map(b->m("id",b.get("id"),"label","차단한 익명 구성원")).toList());}
    @PostMapping("/me/blocks") @Transactional Object block(@RequestBody Map<String,Object> in){var u=a.user("STUDENT");a.lock(u);var p=value(in,"postId",36);var post=post(u,p);var c=opt(in,"commentId",36);var target=s(c==null?post:commentRow(u,p,c),"author_id");if(u.id().equals(target))throw bad("자신을 차단할 수 없습니다.");var id=id();a.db.update("insert into blocks values(?,?,?)",id,u.id(),target);return m("id",id);}
    @DeleteMapping("/me/blocks/{blockId}") Object unblock(@PathVariable String blockId){var u=a.user("STUDENT");if(a.db.update("delete from blocks where id=? and member_id=?",blockId,u.id())==0)throw missing();return m("deleted",true);}
    List<Map<String,Object>> activities(Member u,LocalDate day,String filter){return activityRows(u,day,day.plusDays(1),filter).stream().map(r->m("type",r.get("kind"),"postId",r.get("pid"),"title",r.get("title"),"createdAt",stamp(r.get("at")))).toList();}
    Map<String,Integer> activityCounts(Member u,LocalDate begin,LocalDate end){var counts=new TreeMap<String,Integer>();for(var r:activityRows(u,begin,end,null))counts.merge(stamp(r.get("at")).toLocalDate().toString(),1,Integer::sum);return counts;}
    List<Map<String,Object>> activityRows(Member u,LocalDate begin,LocalDate end,String filter){
        String start="select %s.id as xid,p.id as pid,p.title,%s.created_at as at from ";var all=new ArrayList<Map<String,Object>>();
        for(var k:List.of("POSTED","COMMENTED","REACTED","VIEWED")){if(filter!=null&&!filter.equals(k))continue;
            String source=switch(k){case "POSTED"->"posts p";case "COMMENTED"->"comments x join posts p on p.id=x.post_id";case "REACTED"->"reactions x join posts p on p.id=x.post_id";default->"views x join posts p on p.id=x.post_id";};
            String who=switch(k){case "POSTED"->"p.author_id";case "COMMENTED"->"x.author_id";default->"x.member_id";};String alias=k.equals("POSTED")?"p":"x";
            var q="select p.id as pid,p.title,"+alias+".created_at as at from "+source+" where "+ACCESS+" and "+who+"=? and "+alias+".created_at>=? and "+alias+".created_at<?"+(k.equals("COMMENTED")?" and not x.deleted":"");
            for(var r:a.db.queryForList(q,u.school(),u.id(),u.id(),u.id(),begin.atStartOfDay(KST).toOffsetDateTime(),end.atStartOfDay(KST).toOffsetDateTime())){r.put("kind",k);all.add(r);}}
        all.sort(Comparator.comparing((Map<String,Object> r)->stamp(r.get("at"))).reversed()); return all;
    }
    static OffsetDateTime stamp(Object t){if(t==null)return null;if(t instanceof OffsetDateTime dt)return dt.atZoneSameInstant(KST).toOffsetDateTime();if(t instanceof java.sql.Timestamp ts)return ts.toInstant().atZone(KST).toOffsetDateTime();return OffsetDateTime.parse(t.toString()).atZoneSameInstant(KST).toOffsetDateTime();}
}
