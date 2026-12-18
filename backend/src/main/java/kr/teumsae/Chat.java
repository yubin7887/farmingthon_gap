package kr.teumsae;

import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static kr.teumsae.Api.*;
import static kr.teumsae.Community.stamp;

@RestController @RequestMapping("/api/v1/chat/sessions")
class Chat {
    final Api a; final SafetyAi ai; final Limits limits;
    Chat(Api a,SafetyAi ai,Limits l){this.a=a;this.ai=ai;limits=l;}
    @PostMapping Object start(){var u=a.user("STUDENT");limits.take("chat-start:"+u.id(),30,3600);var id=id();var expiry=a.now().plusHours(2);a.db.update("insert into chat_sessions(id,member_id,expires_at) values(?,?,?)",id,u.id(),expiry);return m("id",id,"expiresAt",expiry);}
    @GetMapping("/{sessionId}/messages") Object messages(@PathVariable String sessionId){session(a.user("STUDENT"),sessionId,false);return items(rows(sessionId).stream().map(r->view(r)).toList());}
    @PostMapping("/{sessionId}/messages") @Transactional Object say(@PathVariable String sessionId,@RequestBody Map<String,Object> in){
        var u=a.user("STUDENT");String text=value(in,"message",3000),client=client(in,"clientMessageId");session(u,sessionId,true);
        var was=a.one("select * from chat_messages where session_id=? and client_id=?",sessionId,client);
        if(was!=null){if(!same(was,"body",text))throw error(409,"IDEMPOTENCY_CONFLICT","같은 전송 ID에 다른 내용이 있습니다.");return view(was);}
        String safety=SafetyAi.classify(text);if(safety!=null)return store(sessionId,client,text,"SAFETY_GUIDANCE",s(ai.guidance(safety),"message"),safety,SafetyAi.IMMEDIATE.equals(safety));
        limits.take("chat:"+u.id(),40,3600);var rows=rows(sessionId);if(rows.size()>=40)throw error(409,"SESSION_LIMIT","새 대화를 시작해 주세요.");
        var messages=context(rows);messages.add(m("role","user","text",text));var output=ai.conversation("CHAT",messages);
        if("SAFETY_HANDOFF".equals(output.type()))return store(sessionId,client,text,"SAFETY_GUIDANCE",s(ai.guidance(SafetyAi.CHECK),"message"),SafetyAi.CHECK,SafetyAi.distress(text));
        return store(sessionId,client,text,output.type(),output.text(),null,SafetyAi.distress(text));
    }
    @PostMapping("/{sessionId}/summary") Object summary(@PathVariable String sessionId){var u=a.user("STUDENT");session(u,sessionId,false);limits.take("summary:"+u.id(),15,3600);var rows=rows(sessionId);if(rows.isEmpty())throw bad("요약할 대화가 아직 없습니다.");if(rows.stream().anyMatch(x->SafetyAi.IMMEDIATE.equals(x.get("safety_kind"))))return m("type","SAFETY_GUIDANCE","safetyNotice",ai.guidance(SafetyAi.IMMEDIATE));var out=ai.conversation("SUMMARY",context(rows));if(out.type().equals("SAFETY_HANDOFF"))return m("type","SAFETY_GUIDANCE","safetyNotice",ai.guidance(SafetyAi.CHECK));return m("type",out.type(),"text",out.text());}
    @DeleteMapping("/{sessionId}") @Transactional Object end(@PathVariable String sessionId){session(a.user("STUDENT"),sessionId,true);a.db.update("update chat_sessions set ended=true where id=?",sessionId);return m("ended",true);}
    void session(Member u,String id,boolean lock){var r=a.one("select * from chat_sessions where id=? and member_id=?"+(lock?" for update":""),id,u.id());if(r==null)throw missing();if(b(r,"ended")||stamp(r.get("expires_at")).isBefore(a.now()))throw error(410,"SESSION_EXPIRED","대화가 종료되었어요. 새 대화를 시작해 주세요.");}
    List<Map<String,Object>> rows(String id){return a.db.queryForList("select * from chat_messages where session_id=? order by created_at,client_id",id);}
    List<Map<String,Object>> context(List<Map<String,Object>> rows){var r=new ArrayList<Map<String,Object>>();for(var row:rows.subList(Math.max(0,rows.size()-8),rows.size())){if(row.get("safety_kind")!=null)continue;r.add(m("role","user","text",row.get("body")));if(same(row,"kind","REPLY"))r.add(m("role","assistant","text",row.get("response")));}return r;}
    Object store(String id,String client,String body,String kind,String response,String safe,boolean signal){a.db.update("insert into chat_messages values(?,?,?,?,?,?,?,?)",id,client,body,response,kind,safe,signal,a.now());return view(a.one("select * from chat_messages where session_id=? and client_id=?",id,client));}
    Object view(Map<String,Object> r){var safe=s(r,"safety_kind");var g=ai.guidance(safe);if(g!=null)g.put("expiresAt",stamp(r.get("created_at")).plusMinutes(30));return m("clientMessageId",r.get("client_id"),"message",r.get("body"),"type",r.get("kind"),"text",r.get("response"),"safetyNotice",g,"createdAt",stamp(r.get("created_at")));}
}
