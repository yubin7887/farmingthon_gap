package kr.teumsae;

import jakarta.servlet.http.*;
import java.io.Serializable;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.*;
import static kr.teumsae.Api.*;

@RestController @RequestMapping("/api/v1/auth")
class Auth {
    record Identity(String id,int epoch) implements Serializable{}
    private final Api a; private final PasswordEncoder passwords; private final HttpSessionSecurityContextRepository sessions;
    private final Limits limits; private final ObjectProvider<JavaMailSender> mail; private final String from;
    private final String dummy;
    Auth(Api a,PasswordEncoder p,HttpSessionSecurityContextRepository s,Limits l,ObjectProvider<JavaMailSender> mail,@Value("${app.smtp-from:}") String from){this.a=a;passwords=p;sessions=s;limits=l;this.mail=mail;this.from=from;dummy=p.encode(token());}
    @GetMapping("/csrf") Object csrf(CsrfToken t){return m("token",t.getToken(),"headerName",t.getHeaderName());}
    @PostMapping("/signup") @Transactional Object signup(@RequestBody Map<String,Object> in,HttpServletRequest q){
        limits.take("signup:"+q.getRemoteAddr(),12,3600);
        var code=value(in,"inviteCode",100);var email=email(in);var pass=password(in);var name=value(in,"name",80);
        var invitation=a.one("select * from invitations where code_hash=? and expires_at>? and used_at is null and revoked=false for update",hash(code),a.now());
        if(invitation==null||!Set.of("STUDENT","TEACHER","SCHOOL_ADMIN").contains(s(invitation,"role")))throw bad("사용 가능한 학교 초대가 아닙니다.");
        String id=id(),role=s(invitation,"role"),guardian=b(invitation,"guardian_required")?"PENDING":"NOT_REQUIRED";
        String school=s(invitation,"school_id"), cls=s(invitation,"class_id");
        a.db.update("insert into members (id,school_id,class_id,email,password_hash,name,role,approved,guardian) values(?,?,?,?,?,?,?,true,?)",id,school,role.equals("STUDENT")?cls:null,email,passwords.encode(pass),name,role,guardian);
        if(role.equals("TEACHER")&&cls!=null)a.db.update("insert into class_teachers(class_id,teacher_id) values(?,?)",cls,id);
        a.db.update("update invitations set used_at=? where code_hash=?",a.now(),hash(code));
        return m("status",guardian.equals("PENDING")?"GUARDIAN_PENDING":"CREATED");
    }
    @PostMapping("/login") Object login(@RequestBody Map<String,Object> in,HttpServletRequest q,HttpServletResponse r){
        var email=email(in);String pass=rawPassword(in);if(pass.getBytes(StandardCharsets.UTF_8).length>72)throw error(401,"UNAUTHENTICATED","이메일 또는 비밀번호를 확인해 주세요.");limits.take("login-ip:"+q.getRemoteAddr(),45,300);limits.take("login-user:"+hash(email),10,300);
        var u=a.one("select * from members where email=?",email);
        if(!passwords.matches(pass,u==null?dummy:s(u,"password_hash")) || u==null || !b(u,"enabled") || !LIVE_ROLES.contains(s(u,"role")))throw error(401,"UNAUTHENTICATED","이메일 또는 비밀번호를 확인해 주세요.");
        if(!b(u,"approved"))throw error(403,"APPROVAL_PENDING","학교의 계정 승인을 기다리고 있습니다.");
        if(same(u,"guardian","PENDING"))throw error(403,"GUARDIAN_PENDING","학교의 법정대리인 확인을 기다리고 있습니다.");
        signIn(q,r,u);return m("status","SIGNED_IN");
    }
    @GetMapping("/me") Object me(){
        var u=a.user();
        var school=u.school()==null?null:a.one("select name from schools where id=?",u.school());
        var cls=u.cls()==null?null:a.one("select name from classes where id=?",u.cls());
        return m("id",u.id(),"name",u.name(),"role",u.role(),"syntheticClassroom",a.syntheticClassroom(u),"presentationMode",a.presentationMode(),"schoolName",school==null?"전체 학교":school.get("name"),"className",cls==null?null:cls.get("name"));
    }
    @PostMapping("/logout") Object logout(HttpServletRequest q,HttpServletResponse r){if(q.getSession(false)!=null)q.getSession(false).invalidate();SecurityContextHolder.clearContext();r.setHeader("Clear-Site-Data","\"cache\", \"storage\"");return m("status","SIGNED_OUT");}
    private void newSession(HttpServletRequest q){if(q.getSession(false)!=null)q.getSession(false).invalidate();q.getSession(true);SecurityContextHolder.clearContext();}
    private void signIn(HttpServletRequest q,HttpServletResponse r,Map<String,Object> u){newSession(q);var context=SecurityContextHolder.createEmptyContext();context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new Identity(s(u,"id"),n(u,"auth_epoch")),null,List.of()));SecurityContextHolder.setContext(context);sessions.saveContext(context,q,r);}
    @PostMapping("/password-reset/request") @Transactional Object reset(@RequestBody Map<String,Object> in,HttpServletRequest q){
        String email=email(in);limits.take("reset-ip:"+q.getRemoteAddr(),10,3600);limits.take("reset:"+hash(email),3,3600);
        var sender=mail.getIfAvailable();var u=a.one("select id from members where email=? and enabled=true",email);
        if(u!=null && sender!=null && !from.isBlank()){
            var t=token();a.db.update("insert into password_resets (token_hash,member_id,expires_at) values(?,?,?)",hash(t),u.get("id"),a.now().plusMinutes(20));
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization(){public void afterCommit(){try{var msg=new SimpleMailMessage();msg.setFrom(from);msg.setTo(email);msg.setSubject("틈새 계정 복구");msg.setText("20분 이내 틈새 로그인 화면에 이 코드를 입력하세요.\n\n"+t);sender.send(msg);}catch(Exception e){org.slf4j.LoggerFactory.getLogger(Auth.class).warn("Recovery mail unavailable");}}});
        }return m("status","ACCEPTED");
    }
    @PostMapping("/password-reset/confirm") @Transactional Object confirm(@RequestBody Map<String,Object> in,HttpServletRequest q){
        limits.take("reset-confirm:"+q.getRemoteAddr(),15,3600);var t=hash(value(in,"token",80));var password=password(in);
        var lookup=a.one("select member_id from password_resets where token_hash=?",t);if(lookup==null)throw bad("복구 코드가 만료되었거나 잘못되었습니다.");var member=lookup.get("member_id");
        if(a.one("select id from members where id=? and enabled=true for update",member)==null||a.one("select 1 from password_resets where token_hash=? and expires_at>? and used=false",t,a.now())==null)throw bad("복구 코드가 만료되었거나 잘못되었습니다.");
        a.db.update("update password_resets set used=true where member_id=?",member);a.db.update("update members set password_hash=?,auth_epoch=auth_epoch+1 where id=?",passwords.encode(password),member);return m("status","UPDATED");
    }
    static String email(Map<String,?> in){var e=value(in,"email",254).toLowerCase(Locale.ROOT);if(!e.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+"))throw bad("이메일을 확인해 주세요.");return e;}
    static String rawPassword(Map<String,?> in){if(!(in.get("password") instanceof String p)||p.isBlank()||p.length()>100)throw bad("비밀번호를 확인해 주세요.");return p;}
    static String password(Map<String,?> in){var p=rawPassword(in);if(p.length()<10||p.getBytes(StandardCharsets.UTF_8).length>72)throw bad("비밀번호는 10자 이상, UTF-8 72바이트 이하로 설정해 주세요.");return p;}
}
@Component
class Limits {
    record Window(long until,int count){}
    final ConcurrentHashMap<String,Window> windows=new ConcurrentHashMap<>();
    synchronized void take(String key,int max,int seconds){long now=System.currentTimeMillis()/1000;if(windows.size()>4096)windows.entrySet().removeIf(e->e.getValue().until<=now);if(windows.size()>20000&&!windows.containsKey(key))throw error(429,"RATE_LIMITED","잠시 후 다시 시도해 주세요.");var w=windows.get(key);if(w==null||w.until<=now)windows.put(key,new Window(now+seconds,1));else if(w.count>=max)throw error(429,"RATE_LIMITED","잠시 후 다시 시도해 주세요.");else windows.put(key,new Window(w.until,w.count+1));}
}
