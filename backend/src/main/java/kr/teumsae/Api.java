package kr.teumsae;

import jakarta.servlet.http.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;

@Component
class Api {
    static final ZoneId KST=ZoneId.of("Asia/Seoul");
    static final String NOTICE="2026-01", GUIDANCE="2026-01";
    static final Set<String> LIVE_ROLES=Set.of("STUDENT","TEACHER","SCHOOL_ADMIN","PLATFORM_ADMIN");
    static final Set<String> MOODS=Set.of("JOY","CALM","WORRIED","SAD","EXCITED"), PURPOSES=Set.of("DRAWING_IMAGE_ANALYSIS","PRIVATE_NOTE_ANALYSIS","COMMUNITY_TEXT_ANALYSIS",Chat.PURPOSE);
    static final SecureRandom RANDOM=new SecureRandom();
    final JdbcTemplate db; final Clock clock;
    Api(JdbcTemplate db, Clock clock){this.db=db;this.clock=clock;}
    record Member(String id,String school,String cls,String name,String role,int epoch){}
    Member user(String... roles){
        var a=SecurityContextHolder.getContext().getAuthentication();
        if(a==null || !(a.getPrincipal() instanceof Auth.Identity i))throw error(401,"UNAUTHENTICATED","로그인이 필요합니다.");
        var r=one("select * from members where id=? and enabled=true and approved=true",i.id());
        if(r==null || !same(r,"auth_epoch",i.epoch()) || "PENDING".equals(r.get("guardian")))throw error(401,"UNAUTHENTICATED","다시 로그인하거나 학교에 승인 상태를 확인해 주세요.");
        var m=new Member(s(r,"id"),s(r,"school_id"),s(r,"class_id"),s(r,"name"),s(r,"role"),n(r,"auth_epoch"));
        if(roles.length==0 ? !LIVE_ROLES.contains(m.role) : !Arrays.asList(roles).contains(m.role))throw forbidden(); return m;
    }
    void lock(Member m){var r=one("select auth_epoch,enabled,approved,guardian from members where id=? for update",m.id);if(r==null||!same(r,"auth_epoch",m.epoch)||!b(r,"enabled")||!b(r,"approved")||same(r,"guardian","PENDING"))throw error(401,"UNAUTHENTICATED","다시 로그인해 주세요.");}
    @Value("${app.ai-provider-notice:}") String externalNotice="";
    String analysisNoticeVersion(){return "a-"+hash(NOTICE+"\n"+externalNotice.strip()).substring(0,24);}
    @Autowired(required=false) Environment environment;
    boolean demoMode(){return environment!=null&&environment.acceptsProfiles(Profiles.of("demo & !production"));}
    boolean presentationMode(){
        return demoMode()&&Boolean.TRUE.equals(environment.getProperty("app.presentation-demo",Boolean.class))
            &&"127.0.0.1".equals(environment.getProperty("server.address"))
            &&environment.getProperty("spring.datasource.url", "").startsWith("jdbc:h2:mem:");
    }
    boolean syntheticClassroom(Member member){return presentationMode()||demoMode()&&DemoSampleData.SCHOOL.equals(member.school());}
    boolean syntheticStudent(String id){
        if(presentationMode())return one("select 1 from members where id=? and role='STUDENT'",id)!=null;
        return demoMode()&&one("select 1 from members where id=? and school_id=? and role='STUDENT'",id,DemoSampleData.SCHOOL)!=null;
    }
    boolean consent(String id,String purpose){return syntheticStudent(id)||consent(id,purpose,analysisNoticeVersion());}
    boolean consent(String id,String purpose,String notice){return one("select 1 from consents where member_id=? and purpose=? and granted=true and notice=?",id,purpose,notice)!=null;}
    Map<String,Object> one(String q,Object...args){var out=db.queryForList(q,args);return out.isEmpty()?null:out.getFirst();}
    OffsetDateTime now(){return clock.instant().atZone(KST).toOffsetDateTime();} LocalDate today(){return LocalDate.now(clock.withZone(KST));}
    LocalDate date(String v){try{var d=LocalDate.parse(v);if(d.isAfter(today()) || d.isBefore(LocalDate.of(2000,1,1)))throw new IllegalArgumentException();return d;}catch(Exception e){throw bad("기록 날짜를 확인해 주세요.");}}
    static String id(){return UUID.randomUUID().toString();}
    static String token(){byte[] b=new byte[32];RANDOM.nextBytes(b);return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
    static String hash(String v){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(v.getBytes(StandardCharsets.UTF_8)));}catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}}
    static Map<String,Object> m(Object... fields){var r=new LinkedHashMap<String,Object>();for(int i=0;i<fields.length;i+=2)r.put((String)fields[i],fields[i+1]);return r;}
    static String s(Map<String,?> m,String k){var x=m.get(k);return x==null?null:x.toString();}
    static int n(Map<String,?> m,String k){return ((Number)m.get(k)).intValue();}
    static boolean b(Map<String,?> m,String k){return Boolean.TRUE.equals(m.get(k));}
    static boolean same(Map<String,?> m,String k,Object v){return Objects.equals(m.get(k),v);}
    static String value(Map<String,?> m,String k,int max){Object x=m.get(k);if(!(x instanceof String v)||v.isBlank()||v.length()>max)throw bad(k+" 값을 확인해 주세요.");return v.strip();}
    static String opt(Map<String,?> m,String k,int max){return m.get(k)==null?null:value(m,k,max);}
    static String enumValue(Map<String,?> m,String k,Set<String> allowed){var v=value(m,k,64);if(!allowed.contains(v))throw bad(k+" 값을 확인해 주세요.");return v;}
    static int version(Map<String,?> m){Object x=m.get("expectedVersion");if(!(x instanceof Integer i)||i<0)throw bad("expectedVersion을 확인해 주세요.");return i;}
    static Map<String,Object> items(Object list){return m("items",list,"nextCursor",null);}
    static Map<String,Object> page(List<?> list,int offset){return m("items",list.size()>30?list.subList(0,30):list,"nextCursor",list.size()>30?String.valueOf(offset+30):null);}
    static int cursor(String c){try{int i=Integer.parseInt(c);if(i<0||i>100000)throw new IllegalArgumentException();return i;}catch(Exception e){throw bad("목록 위치가 잘못되었습니다.");}}
    static ApiError bad(String msg){return error(400,"INVALID_INPUT",msg);} static ApiError missing(){return error(404,"NOT_FOUND","항목을 찾을 수 없습니다.");}
    static ApiError forbidden(){return error(403,"FORBIDDEN","이 작업을 할 권한이 없습니다.");} static ApiError conflict(){return error(409,"VERSION_CONFLICT","다른 곳에서 먼저 변경했습니다. 새로고침 후 다시 시도해 주세요.");}
    static ApiError error(int status,String code,String msg){return new ApiError(status,code,msg);}
    static class ApiError extends RuntimeException {final int status; final String code; ApiError(int s,String c,String m){super(m);status=s;code=c;}}
    static String client(Map<String,?> m,String k){var v=value(m,k,64);if(!Pattern.matches("[A-Za-z0-9_-]{8,64}",v))throw bad("요청 식별자가 잘못되었습니다.");return v;}
    static void securityError(HttpServletRequest q,HttpServletResponse r,int status,String code,String msg)throws java.io.IOException{
        r.setStatus(status);r.setContentType("application/json;charset=UTF-8");r.setHeader("Cache-Control","no-store");r.getWriter().write("{\"code\":\""+code+"\",\"message\":\""+msg+"\",\"requestId\":\""+id()+"\"}");
    }
}
@RestControllerAdvice
class Errors {
    @ExceptionHandler(Api.ApiError.class) ResponseEntity<?> api(Api.ApiError e){return ResponseEntity.status(e.status).body(Api.m("code",e.code,"message",e.getMessage(),"requestId",Api.id()));}
    @ExceptionHandler({org.springframework.web.bind.ServletRequestBindingException.class,org.springframework.http.converter.HttpMessageNotReadableException.class,org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,org.springframework.web.multipart.MultipartException.class})
    ResponseEntity<?> input(Exception e){return api(Api.bad("요청 형식 또는 파일 크기를 확인해 주세요."));}
    @ExceptionHandler({org.springframework.web.servlet.NoHandlerFoundException.class,org.springframework.web.servlet.resource.NoResourceFoundException.class}) ResponseEntity<?> notFound(Exception e){return api(Api.missing());}
    @ExceptionHandler(org.springframework.dao.DuplicateKeyException.class) ResponseEntity<?> duplicate(Exception e){return api(Api.error(409,"ALREADY_EXISTS","이미 등록된 항목입니다."));}
    @ExceptionHandler(Exception.class) ResponseEntity<?> unexpected(Exception e){org.slf4j.LoggerFactory.getLogger(Errors.class).warn("Request failed: {}",e.getClass().getSimpleName());return api(Api.error(500,"SERVER_ERROR","잠시 후 다시 시도해 주세요."));}
}
