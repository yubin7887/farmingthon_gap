package kr.teumsae;

import com.fasterxml.jackson.databind.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;
import static kr.teumsae.Api.*;

/** School-wide public schedule only; requests never include student data. */
@RestController @RequestMapping("/api/v1/teacher/school-calendar")
class NeisCalendar {
    static final String SOURCE="https://open.neis.go.kr/portal/mainPage.do";
    private static final DateTimeFormatter COMPACT=DateTimeFormatter.BASIC_ISO_DATE;
    final Api a;final ObjectMapper json;final Limits limits;final String key;
    final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    final Map<List<String>,Cached> cache=new ConcurrentHashMap<>();
    record Cached(Instant until,Map<String,Object> data){}
    NeisCalendar(Api a,ObjectMapper json,Limits limits,@Value("${NEIS_API_KEY:}") String key){this.a=a;this.json=json;this.limits=limits;this.key=key;}
    @GetMapping Object events(@RequestParam(required=false) String month){
        var u=a.user("TEACHER");YearMonth ym;try{ym=month==null?YearMonth.from(a.today()):YearMonth.parse(month);if(ym.isBefore(YearMonth.from(a.today()).minusMonths(12))||ym.isAfter(YearMonth.from(a.today()).plusMonths(12)))throw new IllegalArgumentException();}catch(Exception e){throw bad("조회할 월은 최근 또는 향후 12개월 내의 YYYY-MM 값이어야 합니다.");}
        var school=a.one("select neis_office,neis_school from schools where id=?",u.school());String office=s(school,"neis_office"),code=s(school,"neis_school");
        if(key.isBlank()||office==null||code==null)return result(ym,"NOT_CONFIGURED",List.of());
        var cacheKey=List.of(u.school(),office,code,ym.toString());var previous=cache.get(cacheKey);var now=a.clock.instant();if(previous!=null&&previous.until.isAfter(now))return previous.data;
        limits.take("calendar:"+u.school(),30,3600);
        try{
            var params="KEY="+URLEncoder.encode(key,StandardCharsets.UTF_8)+"&Type=json&pIndex=1&pSize=1000&ATPT_OFCDC_SC_CODE="+office+"&SD_SCHUL_CODE="+code+"&AA_FROM_YMD="+ym.atDay(1).format(COMPACT)+"&AA_TO_YMD="+ym.atEndOfMonth().format(COMPACT);
            var req=HttpRequest.newBuilder(URI.create("https://open.neis.go.kr/hub/SchoolSchedule?"+params)).timeout(Duration.ofSeconds(7)).GET().build();
            var call=BoundedHttp.send(client,req,2_000_000,Duration.ofSeconds(7));if(call.statusCode()!=200)throw new IllegalStateException();
            var data=result(ym,"AVAILABLE",parse(json.readTree(call.body()),office,code,ym));
            if(cache.size()>512)cache.entrySet().removeIf(e->!e.getValue().until.isAfter(now));
            if(cache.size()<1024)cache.put(cacheKey,new Cached(now.plusSeconds(3600),data));return data;
        }catch(InterruptedException e){Thread.currentThread().interrupt();return result(ym,"UNAVAILABLE",List.of());}
        catch(Exception e){return result(ym,"UNAVAILABLE",List.of());}
    }
    static List<Map<String,Object>> parse(JsonNode data,String office,String code,YearMonth month){
        if(data==null)throw new IllegalArgumentException();if(data.path("RESULT").path("CODE").asText().equals("INFO-200"))return List.of();
        var list=data.path("SchoolSchedule");if(!list.isArray())throw new IllegalArgumentException();
        var rows=list.path(1).path("row");var meta=list.path(0).path("head");if(!rows.isArray()||meta.path(0).path("list_total_count").asInt(-1)>rows.size())throw new IllegalArgumentException();
        var events=new ArrayList<Map<String,Object>>();var seen=new HashSet<List<String>>();
        for(var row:rows){if(!office.equals(row.path("ATPT_OFCDC_SC_CODE").asText())||!code.equals(row.path("SD_SCHUL_CODE").asText()))throw new IllegalArgumentException();
            var day=LocalDate.parse(row.path("AA_YMD").asText(),COMPACT);var title=row.path("EVENT_NM").asText().strip();
            if(!YearMonth.from(day).equals(month)||title.isBlank()||title.length()>300)throw new IllegalArgumentException();
            if(seen.add(List.of(day.toString(),title)))events.add(m("date",day,"title",title));
        }
        events.sort(Comparator.comparing((Map<String,Object> e)->s(e,"date")).thenComparing(e->s(e,"title")));return events;
    }
    static Map<String,Object> result(YearMonth month,String status,List<Map<String,Object>> events){return m("month",month.toString(),"status",status,"items",events,"nextCursor",null,"sourceUrl",SOURCE);}
}
