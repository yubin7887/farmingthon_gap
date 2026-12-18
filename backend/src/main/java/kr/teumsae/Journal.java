package kr.teumsae;

import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.time.*;
import java.util.*;
import javax.imageio.ImageIO;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import static kr.teumsae.Api.*;

@RestController @RequestMapping("/api/v1/journal")
class Journal {
    final Api a; final SafetyAi ai; final Community community; final DrawingStore storage; final Limits limits;
    Journal(Api a,SafetyAi ai,Community c,DrawingStore storage,Limits limits){this.limits=limits;this.a=a;this.ai=ai;community=c;this.storage=storage;}
    @PostMapping("/mood-prompt/claim") @Transactional Object claim(@RequestBody Map<String,Object> in){
        var u=a.user("STUDENT");String client=client(in,"clientRequestId");a.lock(u);var cached=a.one("select * from mood_claim_attempts where member_id=? and client_id=?",u.id(),client);
        if(cached!=null)return m("showPrompt",cached.get("show_prompt"),"recordDate",cached.get("day").toString());
        var day=a.today();var already=a.one("select 1 from mood_claims where member_id=? and day=?",u.id(),day);
        boolean show=already==null && a.one("select 1 from moods where member_id=? and day=?",u.id(),day)==null;
        if(already==null)a.db.update("insert into mood_claims values (?,?,?)",u.id(),day,show?client:null);
        a.db.update("insert into mood_claim_attempts values(?,?,?,?)",u.id(),client,day,show);return m("showPrompt",show,"recordDate",day);
    }
    @PutMapping("/days/{date}/mood") @Transactional Object mood(@PathVariable String date,@RequestBody Map<String,Object> in){var day=a.date(date);var u=a.user("STUDENT");String mood=enumValue(in,"mood",MOODS);a.lock(u);if(a.db.update("update moods set mood=? where member_id=? and day=?",mood,u.id(),day)==0)a.db.update("insert into moods values(?,?,?)",u.id(),day,mood);if(a.one("select 1 from mood_claims where member_id=? and day=?",u.id(),day)==null)a.db.update("insert into mood_claims values (?,?,null)",u.id(),day);return m("recordDate",day,"mood",mood);}
    @DeleteMapping("/days/{date}/mood") @Transactional Object removeMood(@PathVariable String date){var u=a.user("STUDENT");a.lock(u);a.db.update("delete from moods where member_id=? and day=?",u.id(),a.date(date));return m("deleted",true);}
    @GetMapping("/month") Object month(@RequestParam String month){
        YearMonth ym;try{ym=YearMonth.parse(month);}catch(Exception e){throw bad("월은 YYYY-MM 형식이어야 합니다.");}
        var u=a.user("STUDENT");var start=ym.atDay(1);var end=ym.plusMonths(1).atDay(1);var days=new TreeMap<String,Map<String,Object>>();
        var moods=new TreeMap<String,Integer>();for(String mood:MOODS)moods.put(mood,0);
        for(var r:a.db.queryForList("select day,mood from moods where member_id=? and day>=? and day<?",u.id(),start,end)){
            moods.merge(s(r,"mood"),1,Integer::sum); days.put(s(r,"day"),m("date",s(r,"day"),"mood",r.get("mood"),"entryCount",1,"activityCount",0));
        }
        for(var r:a.db.queryForList("select day,count(*) as cnt from journal where member_id=? and day>=? and day<? and deleted=false group by day",u.id(),start,end)){
            var d=days.computeIfAbsent(s(r,"day"),key->m("date",key,"mood",null,"entryCount",0,"activityCount",0));d.put("entryCount",n(d,"entryCount")+n(r,"cnt"));
        }
        for(var e:community.activityCounts(u,start,end).entrySet())days.computeIfAbsent(e.getKey(),key->m("date",key,"mood",null,"entryCount",0,"activityCount",0)).put("activityCount",e.getValue());
        return m("month",ym.toString(),"days",days.values(),"moodCounts",moods,"moodDays",moods.values().stream().mapToInt(i->i).sum());
    }
    @GetMapping("/days/{date}") Object day(@PathVariable String date){var u=a.user("STUDENT");var d=a.date(date);var mood=a.one("select mood from moods where member_id=? and day=?",u.id(),d);var dr=row(u,d,"DRAWING");var note=row(u,d,"NOTE");var summary=row(u,d,"SUMMARY");return m("date",d,"mood",mood==null?null:mood.get("mood"),"drawing",active(dr)?m("version",dr.get("version"),"analysisState",dr.get("analysis_state"),"excludedFromSuggestion",dr.get("excluded")):null,"note",textView(note),"summary",textView(summary),"noteAnalysisState",active(note)?note.get("analysis_state"):"DISABLED");}
    @GetMapping("/days/{date}/activities") Object activities(@PathVariable String date,@RequestParam(required=false) String type){if(type!=null&&!Set.of("VIEWED","POSTED","COMMENTED","REACTED").contains(type))throw bad("활동 유형을 확인해 주세요.");return items(community.activities(a.user("STUDENT"),a.date(date),type));}
    @PutMapping("/days/{date}/note") @Transactional Object note(@PathVariable String date,@RequestBody Map<String,Object> in){return saveText(date,in,"NOTE");}
    @PutMapping("/days/{date}/summary") @Transactional Object summary(@PathVariable String date,@RequestBody Map<String,Object> in){return saveText(date,in,"SUMMARY");}
    private Object saveText(String date,Map<String,Object> in,String k){
        var u=a.user("STUDENT");var d=a.date(date);var raw=value(in,"text",8000);int expected=version(in);
        boolean note="NOTE".equals(k);
        String notice=note?SafetyAi.classify(raw):null;
        a.lock(u);
        boolean analyze=note&&a.consent(u.id(),"PRIVATE_NOTE_ANALYSIS")&&(notice==null||a.presentationMode());
        String state=analyze?"PENDING":"DISABLED";
        int v=save(u,d,k,expected,raw,null,state);
        return m("text",raw,"version",v,"analysisState",state,"safetyNotice",ai.guidance(notice));
    }
    @GetMapping("/days/{date}/drawing") ResponseEntity<byte[]> image(@PathVariable String date){var r=row(a.user("STUDENT"),a.date(date),"DRAWING");if(!active(r))throw missing();return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_PNG).body(storage.get(r.get("object_key"),r.get("png")));}
    @PutMapping(path="/days/{date}/drawing",consumes=MediaType.MULTIPART_FORM_DATA_VALUE) @Transactional Object drawing(@PathVariable String date,@RequestParam MultipartFile file,@RequestParam int expectedVersion){var u=a.user("STUDENT");var d=a.date(date);var png=canonical(file);a.lock(u);String state=a.consent(u.id(),"DRAWING_IMAGE_ANALYSIS")?"PENDING":"DISABLED";return m("version",save(u,d,"DRAWING",expectedVersion,null,png,state),"analysisState",state,"excludedFromSuggestion",false);}
    @DeleteMapping("/days/{date}/{kind:note|summary|drawing}") @Transactional Object delete(@PathVariable String date,@PathVariable String kind,@RequestBody Map<String,Object> in){var u=a.user("STUDENT");var d=a.date(date);String k=kind.toUpperCase(Locale.ROOT);a.lock(u);var row=row(u,d,k);if(!active(row))throw missing();if(!same(row,"version",version(in)))throw conflict();storage.queue("select object_key from journal where member_id=? and day=? and kind=?",u.id(),d,k);a.db.update("update journal set version=version+1,deleted=true,body=null,png=null,object_key=null,signal=false,analysis_state='DISABLED' where member_id=? and day=? and kind=?",u.id(),d,k);return m("deleted",true);}
    @PostMapping("/days/{date}/analysis-retry") @Transactional Object retry(@PathVariable String date,@RequestBody Map<String,Object> in){
        var u=a.user("STUDENT");var day=a.date(date);String kind=enumValue(in,"source",Set.of("NOTE","DRAWING"));int v=version(in);
        a.lock(u);var record=row(u,day,kind);if(!active(record))throw missing();if(!same(record,"version",v))throw conflict();
        if(!a.presentationMode()&&kind.equals("NOTE")&&SafetyAi.classify(s(record,"body"))!=null)throw bad("이 기록은 분석 점수와 별도로 도움 안내를 제공했습니다.");
        String purpose=kind.equals("DRAWING")?"DRAWING_IMAGE_ANALYSIS":"PRIVATE_NOTE_ANALYSIS";
        if(!a.consent(u.id(),purpose))throw error(403,"CONSENT_REQUIRED","개인정보 설정에서 이 기록의 분석에 동의해 주세요.");
        boolean repeatDrawing=kind.equals("DRAWING")&&a.presentationMode();
        if(same(record,"analysis_state","PENDING")||(!repeatDrawing&&same(record,"analysis_state","READY")))return m("analysisState",record.get("analysis_state"));
        limits.take("analysis-retry:"+u.id(),24,3600);
        if(a.db.update("update journal set analysis_state='PENDING',signal=false where member_id=? and day=? and kind=? and version=? and not deleted",u.id(),day,kind,v)==0)throw conflict();
        return m("analysisState","PENDING");
    }
    @PutMapping("/days/{date}/analysis-corrections") @Transactional Object exclude(@PathVariable String date,@RequestBody Map<String,Object> in){return correction(date,in,true);}
    @DeleteMapping("/days/{date}/analysis-corrections") @Transactional Object unexclude(@PathVariable String date,@RequestBody Map<String,Object> in){return correction(date,in,false);}
    Object correction(String date,Map<String,Object> in,boolean excluded){var u=a.user("STUDENT");var d=a.date(date);enumValue(in,"source",Set.of("DRAWING"));if(!(in.get("sourceVersion") instanceof Integer v))throw bad("그림 버전을 확인해 주세요.");a.lock(u);var row=row(u,d,"DRAWING");if(!active(row)||!same(row,"version",v))throw conflict();a.db.update("update journal set excluded=? where member_id=? and day=? and kind='DRAWING'",excluded,u.id(),d);return m("excludedFromSuggestion",excluded);}
    Map<String,Object> row(Member u,LocalDate d,String kind){return a.one("select * from journal where member_id=? and day=? and kind=?",u.id(),d,kind);}
    static boolean active(Map<String,Object> r){return r!=null&&!b(r,"deleted");}
    static Object textView(Map<String,Object> r){return active(r)?m("text",r.get("body"),"version",r.get("version")):null;}
    int save(Member u,LocalDate day,String k,int expected,String body,byte[] png,String state){var old=row(u,day,k);if(active(old)?!same(old,"version",expected):expected!=0)throw conflict();int v=old==null?1:n(old,"version")+1;String key=png==null?null:storage.put(png);if(key!=null)png=null;if(old==null)a.db.update("insert into journal(member_id,day,kind,version,body,png,analysis_state,object_key) values(?,?,?,?,?,?,?,?)",u.id(),day,k,v,body,png,state,key);else{storage.queue("select object_key from journal where member_id=? and day=? and kind=?",u.id(),day,k);a.db.update("update journal set version=?,body=?,png=?,analysis_state=?,object_key=?,deleted=false,signal=false,excluded=false where member_id=? and day=? and kind=?",v,body,png,state,key,u.id(),day,k);}return v;}
    static byte[] canonical(MultipartFile file){
        if(file.isEmpty()||file.getSize()>2_000_000)throw bad("2MB 이하의 PNG 또는 JPEG가 필요합니다.");
        try(var in=new javax.imageio.stream.MemoryCacheImageInputStream(file.getInputStream())){var readers=ImageIO.getImageReaders(in);if(!readers.hasNext())throw bad("지원하지 않는 그림 형식입니다.");var r=readers.next();try{if(!Set.of("png","jpeg").contains(r.getFormatName().toLowerCase(Locale.ROOT)))throw bad("PNG와 JPEG만 저장할 수 있습니다.");r.setInput(in,true,true);int w=r.getWidth(0),h=r.getHeight(0);if(w<1||h<1||w>2048||h>2048||(long)w*h>2_000_000)throw bad("그림 해상도가 너무 높습니다.");var img=new BufferedImage(w,h,BufferedImage.TYPE_INT_RGB);var g=img.createGraphics();try{g.setColor(Color.WHITE);g.fillRect(0,0,w,h);g.drawImage(r.read(0),0,0,null);}finally{g.dispose();}var out=new ByteArrayOutputStream();ImageIO.write(img,"png",out);if(out.size()>2_000_000)throw bad("그림 크기가 너무 큽니다.");return out.toByteArray();}finally{r.dispose();}}catch(IOException|IllegalArgumentException e){throw bad("그림 파일을 읽을 수 없습니다.");}
    }
}
