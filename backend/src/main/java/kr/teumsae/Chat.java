package kr.teumsae;

import java.time.OffsetDateTime;
import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static kr.teumsae.Api.*;
import static kr.teumsae.Community.stamp;

@RestController @RequestMapping("/api/v1/chat/sessions")
class Chat {
    static final String PURPOSE="CONVERSATION_PROVIDER";
    final Api a; final SafetyAi ai; final Limits limits;
    Chat(Api a,SafetyAi ai,Limits l){this.a=a;this.ai=ai;limits=l;}
    @GetMapping("/provider-status") Object providerStatus(){
        var u=a.user("STUDENT");limits.take("chat-status:"+u.id(),60,3600);
        String status=ai.conversationConfiguration();
        if(status.equals("CONFIGURED")&&!a.syntheticClassroom(u)&&!a.consent(u.id(),PURPOSE,ai.providerNoticeVersion()))status="CONSENT_REQUIRED";
        return m("status",status);
    }
    @GetMapping Object current(){return m("session",findActive(a.user("STUDENT")));}
    @PostMapping @Transactional Object start(){
        var u=a.user("STUDENT");a.lock(u);var existing=findActive(u);if(existing!=null)return existing;
        limits.take("chat-start:"+u.id(),30,3600);var id=id();var expiry=a.now().plusHours(2);
        a.db.update("insert into chat_sessions(id,member_id,expires_at) values(?,?,?)",id,u.id(),expiry);return m("id",id,"expiresAt",expiry);
    }
    Map<String,Object> findActive(Member u){var r=a.one("select id,expires_at from chat_sessions where member_id=? and not ended and expires_at>? order by expires_at desc,id limit 1",u.id(),a.now());return r==null?null:m("id",r.get("id"),"expiresAt",stamp(r.get("expires_at")));}
    @GetMapping("/{sessionId}/messages") Object messages(@PathVariable String sessionId){session(a.user("STUDENT"),sessionId,false);return items(rows(sessionId).stream().map(this::view).toList());}
    @PostMapping("/{sessionId}/messages") @Transactional Object say(@PathVariable String sessionId,@RequestBody Map<String,Object> in){
        var u=a.user("STUDENT");String text=value(in,"message",3000),client=client(in,"clientMessageId");a.lock(u);session(u,sessionId,true);
        var was=a.one("select * from chat_messages where session_id=? and client_id=?",sessionId,client);
        if(was!=null){if(!same(was,"body",text))throw error(409,"IDEMPOTENCY_CONFLICT","같은 전송 ID에 다른 내용이 있습니다.");return view(was);}
        String safety=SafetyAi.classify(text);
        if(safety!=null){
            // Always show safety guidance, even after the ordinary transcript limit is reached.
            if(size(sessionId)<40)return store(sessionId,client,text,"SAFETY_GUIDANCE",s(ai.guidance(safety),"message"),safety,SafetyAi.IMMEDIATE.equals(safety));
            return m("clientMessageId",client,"message",text,"type","SAFETY_GUIDANCE","text",s(ai.guidance(safety),"message"),"safetyNotice",ai.guidance(safety),"createdAt",a.now());
        }
        limits.take("chat:"+u.id(),40,3600);if(size(sessionId)>=40)throw error(409,"SESSION_LIMIT","새 대화를 시작해 주세요.");
        var since=providerSince(u);
        var messages=since==null?new ArrayList<Map<String,Object>>():context(rows(sessionId),since);
        messages.add(m("role","user","text",text));
        var output=(since!=null||a.syntheticClassroom(u))?ai.conversation("CHAT",messages):new SafetyAi.Output("FALLBACK",SafetyAi.FALLBACK);
        if("SAFETY_HANDOFF".equals(output.type()))return store(sessionId,client,text,"SAFETY_GUIDANCE",s(ai.guidance(SafetyAi.CHECK),"message"),SafetyAi.CHECK,false);
        return store(sessionId,client,text,output.type(),output.text(),null,output.scoreSignal()||SafetyAi.distress(text));
    }
    @PostMapping("/{sessionId}/summary") @Transactional Object summary(@PathVariable String sessionId){
        var u=a.user("STUDENT");a.lock(u);session(u,sessionId,true);limits.take("summary:"+u.id(),15,3600);var rows=rows(sessionId);
        if(rows.isEmpty())throw bad("정리할 대화가 아직 없습니다.");
        for(String k:List.of(SafetyAi.IMMEDIATE,SafetyAi.CHECK))if(rows.stream().anyMatch(x->k.equals(x.get("safety_kind"))))return m("type","SAFETY_GUIDANCE","safetyNotice",ai.guidance(k));
        var since=providerSince(u);
        if(since!=null){
            var history=context(rows,since);
            var out=!history.isEmpty()?ai.conversation("SUMMARY",history):new SafetyAi.Output("FALLBACK",SafetyAi.FALLBACK);
            if(out.type().equals("SAFETY_HANDOFF"))return m("type","SAFETY_GUIDANCE","safetyNotice",ai.guidance(SafetyAi.CHECK));
            if(out.type().equals("SUMMARY"))return m("type","SUMMARY","text",out.text());
        }
        return m("type","LOCAL_DRAFT","text",localDraft(rows));
    }
    static String localDraft(List<Map<String,Object>> rows){var out=new StringBuilder();int from=Math.max(0,rows.size()-3);for(var row:rows.subList(from,rows.size())){
        var text=s(row,"body").strip();int length=Math.min(540,text.codePointCount(0,text.length()));int end=text.offsetByCodePoints(0,length);
        if(!out.isEmpty())out.append('\n');out.append("• ").append(text,0,end);if(end<text.length())out.append('…');}
        return out.toString();}
    @DeleteMapping("/{sessionId}") @Transactional Object end(@PathVariable String sessionId){var u=a.user("STUDENT");a.lock(u);if(a.db.update("update chat_sessions set ended=true where id=? and member_id=?",sessionId,u.id())==0)throw missing();return m("ended",true);}
    void session(Member u,String id,boolean lock){var r=a.one("select * from chat_sessions where id=? and member_id=?"+(lock?" for update":""),id,u.id());if(r==null)throw missing();if(b(r,"ended")||!stamp(r.get("expires_at")).isAfter(a.now()))throw error(410,"SESSION_EXPIRED","대화가 종료되었어요. 새 대화를 시작해 주세요.");}
    int size(String id){return a.db.queryForObject("select count(*) from chat_messages where session_id=?",Integer.class,id);}
    List<Map<String,Object>> rows(String id){return a.db.queryForList("select * from chat_messages where session_id=? order by created_at,client_id limit 40",id);}
    private OffsetDateTime providerSince(Member u){
        if(a.presentationMode())return OffsetDateTime.MIN;
        var grant=a.one("select changed_at from consents where member_id=? and purpose=? and granted and notice=?",u.id(),PURPOSE,ai.providerNoticeVersion());
        return grant==null?null:stamp(grant.get("changed_at"));
    }
    List<Map<String,Object>> context(List<Map<String,Object>> rows,OffsetDateTime since){var r=new ArrayList<Map<String,Object>>();for(var row:rows.subList(Math.max(0,rows.size()-8),rows.size())){if(row.get("safety_kind")!=null||!same(row,"kind","REPLY")||stamp(row.get("created_at")).isBefore(since))continue;r.add(m("role","user","text",row.get("body")));r.add(m("role","assistant","text",row.get("response")));}return r;}
    Object store(String id,String client,String body,String kind,String response,String safe,boolean signal){a.db.update("insert into chat_messages values(?,?,?,?,?,?,?,?)",id,client,body,response,kind,safe,signal,a.now());return view(a.one("select * from chat_messages where session_id=? and client_id=?",id,client));}
    Object view(Map<String,Object> r){var safe=s(r,"safety_kind");var g=ai.guidance(safe);if(g!=null)g.put("expiresAt",stamp(r.get("created_at")).plusMinutes(30));return m("clientMessageId",r.get("client_id"),"message",r.get("body"),"type",r.get("kind"),"text",r.get("response"),"safetyNotice",g,"createdAt",stamp(r.get("created_at")));}
}
