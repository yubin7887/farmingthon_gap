package kr.teumsae;

import jakarta.servlet.http.*;
import java.io.Serializable;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.*;
import javax.crypto.spec.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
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
    private final Limits limits; private final ObjectProvider<JavaMailSender> mail; private final String from; private final Totp totp;
    private final String dummy; private final ObjectProvider<SafetyFixtures> fixtures;
    Auth(Api a,PasswordEncoder p,HttpSessionSecurityContextRepository s,Limits l,ObjectProvider<JavaMailSender> mail,@Value("${app.smtp-from:}") String from,Totp totp,ObjectProvider<SafetyFixtures> fixtures){this.fixtures=fixtures;this.a=a;passwords=p;sessions=s;limits=l;this.mail=mail;this.from=from;this.totp=totp;dummy=p.encode(token());}
    @GetMapping("/csrf") Object csrf(CsrfToken t){return m("token",t.getToken(),"headerName",t.getHeaderName());}
    @PostMapping("/signup") @Transactional Object signup(@RequestBody Map<String,Object> in,HttpServletRequest q){
        limits.take("signup:"+q.getRemoteAddr(),12,3600);
        var code=value(in,"inviteCode",100);var email=email(in);var pass=password(in);var name=value(in,"name",80);
        var invitation=a.one("select * from invitations where code_hash=? and expires_at>? and used_at is null and revoked=false for update",hash(code),a.now());
        if(invitation==null||!Set.of("STUDENT","TEACHER").contains(s(invitation,"role")))throw bad("사용 가능한 학교 초대가 아닙니다.");
        String id=id(),role=s(invitation,"role"),guardian=b(invitation,"guardian_required")?"PENDING":"NOT_REQUIRED";
        a.db.update("insert into members (id,school_id,class_id,email,password_hash,name,role,approved,guardian) values(?,?,?,?,?,?,?,?,?)",id,s(invitation,"school_id"),s(invitation,"class_id"),email,passwords.encode(pass),name,role,!"TEACHER".equals(role),guardian);
        a.db.update("update invitations set used_at=? where code_hash=?",a.now(),hash(code));
        return m("status",guardian.equals("PENDING")?"GUARDIAN_PENDING":role.equals("TEACHER")?"APPROVAL_PENDING":"CREATED");
    }
    @PostMapping("/login") Object login(@RequestBody Map<String,Object> in,HttpServletRequest q,HttpServletResponse r){
        var email=email(in);String pass=rawPassword(in);if(pass.getBytes(StandardCharsets.UTF_8).length>72)throw error(401,"UNAUTHENTICATED","이메일 또는 비밀번호를 확인해 주세요.");limits.take("login-ip:"+q.getRemoteAddr(),45,300);limits.take("login-user:"+hash(email),10,300);
        var u=a.one("select * from members where email=?",email);
        if(!passwords.matches(pass,u==null?dummy:s(u,"password_hash")) || u==null || !b(u,"enabled") || !roleAllowed(u))throw error(401,"UNAUTHENTICATED","이메일 또는 비밀번호를 확인해 주세요.");
        if(!b(u,"approved"))throw error(403,"APPROVAL_PENDING","학교의 계정 승인을 기다리고 있습니다.");
        if(same(u,"guardian","PENDING"))throw error(403,"GUARDIAN_PENDING","학교의 법정대리인 확인을 기다리고 있습니다.");
        if(!same(u,"role","STUDENT")){
            newSession(q);var h=q.getSession();h.setAttribute("pending",s(u,"id"));h.setAttribute("pendingAt",a.clock.instant().getEpochSecond());h.setAttribute("pendingEpoch",n(u,"auth_epoch"));
            return m("status",u.get("totp_secret")==null?"MFA_ENROLL":"MFA_REQUIRED");
        }
        signIn(q,r,u);return m("status","SIGNED_IN");
    }
    @GetMapping("/me") Object me(){var u=a.user("STUDENT","TEACHER","SCHOOL_ADMIN",SafetyFixtures.ROLE);if(!LIVE_ROLES.contains(u.role())&&fixtures.getIfAvailable()==null)throw forbidden();var school=a.one("select name from schools where id=?",u.school());var cls=a.one("select name from classes where id=?",u.cls());return m("id",u.id(),"name",u.name(),"role",u.role(),"schoolName",school.get("name"),"className",cls==null?null:cls.get("name"));}
    @PostMapping("/logout") Object logout(HttpServletRequest q,HttpServletResponse r){if(q.getSession(false)!=null)q.getSession(false).invalidate();SecurityContextHolder.clearContext();r.setHeader("Clear-Site-Data","\"cache\", \"storage\"");return m("status","SIGNED_OUT");}
    @PostMapping("/mfa/enroll") Object enroll(HttpServletRequest q){var u=pending(q);if(u.get("totp_secret")!=null)throw conflict();var h=q.getSession();String seed=(String)h.getAttribute("totpSeed");if(seed==null){seed=totp.generate();h.setAttribute("totpSeed",seed);}return m("secret",seed,"period",30,"digits",6,"issuer","틈새");}
    @PostMapping("/mfa/verify") @Transactional Object verify(@RequestBody Map<String,Object> in,HttpServletRequest q,HttpServletResponse r){
        var u=pending(q);var id=s(u,"id");limits.take("mfa:"+id,8,300);
        u=a.one("select * from members where id=? and enabled=true and approved=true for update",id);if(u==null || !same(u,"auth_epoch",q.getSession().getAttribute("pendingEpoch")))throw forbidden();
        String stored=s(u,"totp_secret"),seed=stored==null?(String)q.getSession().getAttribute("totpSeed"):totp.decrypt(stored);
        long slot=seed==null?-1:totp.verify(seed,value(in,"code",6),a.clock.instant().getEpochSecond());
        if(slot<0 || slot<=((Number)u.get("totp_last")).longValue())throw bad("새 인증 코드를 확인해 주세요.");
        a.db.update("update members set totp_secret=?,totp_last=? where id=?",stored==null?totp.encrypt(seed):stored,slot,id);signIn(q,r,u);return m("status","SIGNED_IN");
    }
    Map<String,Object> pending(HttpServletRequest q){var h=q.getSession(false);if(h==null||!(h.getAttribute("pendingAt") instanceof Long t)||a.clock.instant().getEpochSecond()>t+300)throw error(401,"UNAUTHENTICATED","다시 로그인해 주세요.");var u=a.one("select * from members where id=? and enabled=true and approved=true",h.getAttribute("pending"));if(u==null||!roleAllowed(u)||!same(u,"auth_epoch",h.getAttribute("pendingEpoch")))throw forbidden();return u;}
    boolean roleAllowed(Map<String,Object> u){return LIVE_ROLES.contains(s(u,"role"))||fixtures.getIfAvailable()!=null&&same(u,"role",SafetyFixtures.ROLE)&&same(u,"id",SafetyFixtures.OPERATOR);}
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
@Component
class Totp {
    private static final String B32="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; private final byte[] key;
    Totp(@Value("${TOTP_ENCRYPTION_KEY:}") String secret,org.springframework.core.env.Environment env){if(!secret.isBlank()){key=Base64.getDecoder().decode(secret);if(key.length!=32)throw new IllegalArgumentException("TOTP key must be 32 bytes");}else if(env.matchesProfiles("demo")){key=new byte[32];RANDOM.nextBytes(key);}else key=null;}
    String generate(){byte[] bytes=new byte[20];RANDOM.nextBytes(bytes);StringBuilder out=new StringBuilder();int acc=0,bits=0;for(byte v:bytes){acc=(acc<<8)|(v&255);bits+=8;while(bits>=5){bits-=5;out.append(B32.charAt((acc>>>bits)&31));}}return out.toString();}
    static String code(String seed,long slot){try{var out=new java.io.ByteArrayOutputStream();int acc=0,bits=0;for(char ch:seed.toCharArray()){acc=(acc<<5)|B32.indexOf(ch);bits+=5;if(bits>=8){bits-=8;out.write((acc>>>bits)&255);}}var mac=Mac.getInstance("HmacSHA1");mac.init(new SecretKeySpec(out.toByteArray(),"HmacSHA1"));byte[] b=mac.doFinal(ByteBuffer.allocate(8).putLong(slot).array());int i=b[b.length-1]&15;return String.format(Locale.ROOT,"%06d",(ByteBuffer.wrap(b,i,4).getInt()&0x7fffffff)%1000000);}catch(Exception e){throw new IllegalStateException(e);}}
    long verify(String seed,String code,long seconds){for(long x=seconds/30-1;x<=seconds/30+1;x++)if(MessageDigest.isEqual(code(seed,x).getBytes(StandardCharsets.US_ASCII),code.getBytes(StandardCharsets.US_ASCII)))return x;return -1;}
    String encrypt(String raw){if(key==null)throw error(503,"MFA_UNAVAILABLE","학교에 인증 설정을 확인해 주세요.");try{byte[] iv=new byte[12];RANDOM.nextBytes(iv);var c=cipher(Cipher.ENCRYPT_MODE,iv);byte[] b=c.doFinal(raw.getBytes(StandardCharsets.US_ASCII));return Base64.getEncoder().encodeToString(ByteBuffer.allocate(12+b.length).put(iv).put(b).array());}catch(Exception e){throw new IllegalStateException(e);}}
    String decrypt(String raw){if(key==null)throw error(503,"MFA_UNAVAILABLE","학교에 인증 설정을 확인해 주세요.");try{byte[] b=Base64.getDecoder().decode(raw);return new String(cipher(Cipher.DECRYPT_MODE,Arrays.copyOf(b,12)).doFinal(Arrays.copyOfRange(b,12,b.length)),StandardCharsets.US_ASCII);}catch(Exception e){throw new IllegalStateException(e);}}
    Cipher cipher(int mode,byte[] iv)throws Exception{var c=Cipher.getInstance("AES/GCM/NoPadding");c.init(mode,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,iv));return c;}
}
