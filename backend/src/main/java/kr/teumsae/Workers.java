package kr.teumsae;

import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import static kr.teumsae.Api.*;

@Component
class Workers {
    final Api a;final SafetyAi ai;final TransactionTemplate tx;final DrawingStore storage;final ObjectProvider<JavaMailSender> smtp;final String from;final int retention;
    Workers(Api a,SafetyAi ai,TransactionTemplate tx,DrawingStore storage,ObjectProvider<JavaMailSender> smtp,@Value("${app.smtp-from:}") String from,@Value("${app.retention-days:90}") int retention){this.a=a;this.ai=ai;this.tx=tx;this.storage=storage;this.smtp=smtp;this.from=from;this.retention=Math.max(7,retention);}
    @Scheduled(fixedDelayString="PT3S",initialDelayString="PT3S") void analyses(){
        for(var r:a.db.queryForList("select member_id,day,kind,version,body,png,object_key from journal where analysis_state='PENDING' and not deleted limit 8")){
            var member=s(r,"member_id");var kind=s(r,"kind");boolean draw=kind.equals("DRAWING");var purpose=draw?"DRAWING_IMAGE_ANALYSIS":"PRIVATE_NOTE_ANALYSIS";
            if(!approved(member,purpose))continue;var result=draw?drawing(r):ai.text("PRIVATE_NOTE",s(r,"body"));
            tx.executeWithoutResult(t->{a.one("select id from members where id=? for update",member);if(approved(member,purpose))a.db.update("update journal set analysis_state=?,signal=? where member_id=? and day=? and kind=? and version=? and analysis_state='PENDING' and not deleted",result.state(),result.signal(),member,r.get("day"),kind,r.get("version"));});}
        for(var table:List.of("posts","comments")){
            String q=table.equals("posts")?"select id,author_id,version,title,body from posts where analysis_state='PENDING' and not deleted and not hidden limit 8":"select c.id,c.author_id,c.version,c.body from comments c join posts p on p.id=c.post_id where c.analysis_state='PENDING' and not c.deleted and not p.deleted and not p.hidden limit 8";
            for(var r:a.db.queryForList(q)){var member=s(r,"author_id");var p="COMMUNITY_TEXT_ANALYSIS";if(!approved(member,p))continue;var result=ai.text(table.equals("posts")?"POST":"COMMENT",table.equals("posts")?s(r,"title")+"\n"+s(r,"body"):s(r,"body"));
                tx.executeWithoutResult(t->{a.one("select id from members where id=? for update",member);if(approved(member,p))a.db.update("update "+table+" set analysis_state=?,signal=? where id=? and version=? and analysis_state='PENDING' and not deleted"+(table.equals("posts")?" and not hidden":" and exists(select 1 from posts p where p.id=comments.post_id and not p.hidden and not p.deleted)"),result.state(),result.signal(),r.get("id"),r.get("version"));});}}
    }
    boolean approved(String member,String purpose){return a.one("select id from members where id=? and role='STUDENT' and enabled and approved and guardian<>'PENDING'",member)!=null&&a.consent(member,purpose);}
    SafetyAi.Analysis drawing(Map<String,Object> r){try{return ai.drawing(storage.get(r.get("object_key"),r.get("png")));}catch(Exception e){return new SafetyAi.Analysis("UNAVAILABLE",false);}}
    @Scheduled(fixedDelayString="PT1M",initialDelayString="PT1M") void mail(){var sender=smtp.getIfAvailable();if(sender==null||from.isBlank())return;
        for(var out:a.db.queryForList("select id from mail_outbox where sent_at is null and not_before<=? and attempts<6 limit 20",a.now()))tx.executeWithoutResult(t->{
            var r=a.one("select o.id,o.attempts,m.email from mail_outbox o join support_requests s on s.id=o.request_id join members m on m.id=s.teacher_id where o.id=? and o.sent_at is null and o.not_before<=? and m.enabled and m.approved for update",out.get("id"),a.now());if(r==null)return;
            try{var mail=new SimpleMailMessage();mail.setFrom(from);mail.setTo(s(r,"email"));mail.setSubject("틈새에 새 알림이 있습니다");mail.setText("틈새에 로그인하여 요청함을 확인해 주세요. 개인정보 보호를 위해 이메일에는 요청 내용을 포함하지 않습니다.");sender.send(mail);a.db.update("update mail_outbox set sent_at=? where id=?",a.now(),r.get("id"));}
            catch(Exception e){a.db.update("update mail_outbox set attempts=attempts+1,not_before=? where id=?",a.now().plusMinutes(5L*(1+n(r,"attempts"))),r.get("id"));}
        });
    }
    @Scheduled(fixedDelayString="PT24H", initialDelayString="PT15M") void retention(){tx.executeWithoutResult(t->{var cutoff=a.now().minusDays(retention);
        a.db.update("delete from chat_messages where created_at<?",cutoff);a.db.update("delete from chat_sessions where expires_at<? and id not in(select session_id from chat_messages)",cutoff);a.db.update("delete from password_resets where expires_at<?",a.now());
        a.db.update("delete from mood_claim_attempts where day<?",cutoff.toLocalDate());a.db.update("delete from mood_claims where day<?",cutoff.toLocalDate());
        storage.queue("select object_key from journal where day<? and not deleted",cutoff.toLocalDate());
        a.db.update("update journal set deleted=true,version=version+1,body=null,png=null,object_key=null,analysis_state='DISABLED',signal=false where day<? and not deleted",cutoff.toLocalDate());
    });}
}
