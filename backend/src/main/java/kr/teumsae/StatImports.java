package kr.teumsae;

import java.io.*;
import java.math.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.stream.Collectors;
import org.apache.commons.csv.*;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import com.fasterxml.jackson.databind.*;
import static kr.teumsae.Api.*;
import static kr.teumsae.Community.stamp;

@RestController @RequestMapping("/api/v1/admin/reference-stat-imports")
class StatAdmin {
    final Api a; final StatImports imports; final Limits limits;
    StatAdmin(Api a,StatImports imports,Limits limits){this.a=a;this.imports=imports;this.limits=limits;}
    @GetMapping Object jobs(@RequestParam(defaultValue="0") String cursor){var u=a.user("SCHOOL_ADMIN");int off=cursor(cursor);return page(a.db.queryForList("select * from import_jobs where school_id=? order by created_at desc,id limit 31 offset ?",u.school(),off).stream().map(StatImports::job).toList(),off);}
    @PostMapping Object upload(@RequestParam String sourceId,@RequestParam String mode,@RequestParam(required=false) MultipartFile file){var u=a.user("SCHOOL_ADMIN");limits.take("imports:"+u.id(),10,3600);return imports.importData(u,sourceId,mode,file);}
}
@Component
class StatImports {
    static final String SUICIDE="DT_1B34E11", STAFF="DT_920023_A011", USE="DT_920023_B025", SCREEN="NARS_SCREENING";
    static final Map<String,Spec> SOURCES=Map.of(
        SUICIDE,new Spec("101","SUICIDE_RATE","AGE_15_19","PER_100K","https://kosis.kr/statHtml/statHtml.do?orgId=101&tblId="+SUICIDE),
        STAFF,new Spec("117","MENTAL_HEALTH_STAFF","ALL_INSTITUTIONS","PER_100K","https://kosis.kr/statHtml/statHtml.do?orgId=117&tblId="+STAFF),
        USE,new Spec("117","SERVICE_REGISTRANTS","ALL_SEXES","PERSONS","https://kosis.kr/statHtml/statHtml.do?orgId=117&tblId="+USE),
        SCREEN,new Spec("","SCREENING_CONCERN_RATE","","PERCENT","https://www.nanet.go.kr/attachfiles/siga-bodo/2024/06/26/16212_0233421097_3.pdf#page=11"));
    static final Set<String> REGIONS=Set.of("KR","11","26","27","28","29","30","31","36","41","42","43","44","45","46","47","48","50");
    record Spec(String org,String metric,String population,String unit,String url){}
    record Row(String metric,String region,String population,int year,BigDecimal value,String unit,String status){}
    final Api a; final TransactionTemplate tx; final Environment env; final ObjectMapper json;
    StatImports(Api a,TransactionTemplate tx,Environment e,ObjectMapper j){this.a=a;this.tx=tx;env=e;json=j;}
    Object importData(Member u,String source,String mode,MultipartFile csv){
        var spec=SOURCES.get(source);if(spec==null||!Set.of("CSV_UPLOAD","KOSIS_SYNC").contains(mode))throw bad("지원하는 출처와 등록 모드를 확인해 주세요.");
        var job=id();a.db.update("insert into import_jobs(id,school_id,source_id,mode,status,created_at) values(?,?,?,?,'RUNNING',?)",job,u.school(),source,mode,a.now());
        try{
            var rows=mode.equals("KOSIS_SYNC")?kosis(source,spec):csv(source,spec,csv);
            if(rows.isEmpty()||rows.size()>12000)throw new IllegalArgumentException("행 개수를 확인해 주세요.");
            var keys=new HashSet<List<Object>>();for(var r:rows)if(!keys.add(List.of(r.metric,r.region,r.population,r.year)))throw new IllegalArgumentException("논리 키가 중복됩니다.");
            tx.executeWithoutResult(t->{a.one("select id from schools where id=? for update",u.school());var rev=id();a.db.batchUpdate("insert into public_stats values(?,?,?,?,?,?,?,?,?,?)",rows.stream().map(r->new Object[]{source,r.metric,r.region,r.population,r.year,r.unit,r.value,r.status,spec.url,rev}).toList());
                if(a.db.update("update school_stat_publications set revision=? where school_id=? and source_id=?",rev,u.school(),source)==0)a.db.update("insert into school_stat_publications values(?,?,?)",u.school(),source,rev);
                a.db.update("update import_jobs set status='SUCCEEDED',row_count=?,revision=? where id=?",rows.size(),rev,job);});
        }catch(Exception e){a.db.update("update import_jobs set status='FAILED',error_count=1,detail=? where id=?",e instanceof ImportError?e.getMessage():"자료 형식, 출처 설정 또는 연결 상태를 확인해 주세요. 마지막 게시본은 유지됩니다.",job);}
        return job(a.one("select * from import_jobs where id=?",job));
    }
    static class ImportError extends RuntimeException{ImportError(String msg){super(msg);}}
    List<Row> csv(String source,Spec spec,MultipartFile file)throws IOException{
        if(file==null||file.isEmpty())throw new ImportError("UTF-8 CSV 파일을 선택해 주세요.");var rows=new ArrayList<Row>();
        try(var parser=CSVFormat.RFC4180.builder().setHeader().setSkipHeaderRecord(true).setIgnoreEmptyLines(true).setTrim(true).get().parse(new StringReader(new String(file.getBytes(),StandardCharsets.UTF_8).replaceFirst("^\ufeff","")))){
            boolean screen=SCREEN.equals(source);var headers=screen?List.of("year","grade_band","screened_count","concern_count"):List.of("orgId","sourceId","metricId","regionCode","populationGroup","year","value","unit","status");
            if(!parser.getHeaderNames().equals(headers))throw new ImportError("CSV 헤더가 자료 형식과 일치하지 않습니다.");
            for(var r:parser){if(!r.isConsistent()||rows.size()>=12000)throw new ImportError("CSV 행 형식 또는 개수를 확인해 주세요.");
                if(screen){int year=Integer.parseInt(r.get("year"));var grade=r.get("grade_band");long screened=Long.parseLong(r.get("screened_count")),concern=Long.parseLong(r.get("concern_count"));
                    if(year<2018||year>2023||!Set.of("ELEMENTARY","MIDDLE","HIGH","ALL","ELEMENTARY_1","ELEMENTARY_4","MIDDLE_1","HIGH_1").contains(grade)||screened<0||concern<0||screened>20_000_000||concern>screened)throw new ImportError("검사 공개표의 학년·연도·인원을 확인해 주세요.");
                    rows.add(new Row(spec.metric,"KR",grade,year,screened==0?null:BigDecimal.valueOf(concern).multiply(BigDecimal.valueOf(100)).divide(BigDecimal.valueOf(screened),8,RoundingMode.HALF_EVEN),spec.unit,screened==0?"MISSING":"AVAILABLE"));
                }else{if(!spec.org.equals(r.get("orgId"))||!source.equals(r.get("sourceId"))||!spec.metric.equals(r.get("metricId")))throw new ImportError("출처·기관·지표가 등록 대상과 다릅니다.");rows.add(validate(spec,r.get("regionCode"),r.get("populationGroup"),r.get("year"),r.get("value"),r.get("unit"),r.get("status")));}}
        }return rows;
    }
    Row validate(Spec spec,String region,String pop,String year,String raw,String unit,String status){
        int y=Integer.parseInt(year);if(y<1990||y>a.today().getYear()||!REGIONS.contains(region)||!spec.unit.equals(unit)||!(spec.population.equals(pop)||(spec.metric.equals("SERVICE_REGISTRANTS")&&pop.matches("ALL_SEXES:[A-Z0-9_-]{1,24}")))||!Set.of("AVAILABLE","MISSING","SUPPRESSED").contains(status))throw new ImportError("지역·연도·대상·단위·상태를 확인해 주세요.");
        BigDecimal val=null;if(status.equals("AVAILABLE")){val=new BigDecimal(raw.replace(",",""));if(val.signum()<0||val.precision()>16||val.scale()>8||val.compareTo(new BigDecimal("100000000"))>0||("PERSONS".equals(unit)&&val.stripTrailingZeros().scale()>0))throw new ImportError("수치의 범위 또는 정밀도가 맞지 않습니다.");}
        else if(!raw.isBlank())throw new ImportError("결측·비공개 셀은 비워 두세요."); return new Row(spec.metric,region,pop,y,val,unit,status);
    }
    List<Row> kosis(String source,Spec spec)throws Exception{
        String key=env.getProperty("KOSIS_API_KEY","");String mapping=env.getProperty("KOSIS_"+source+"_SPEC","");
        if(spec.org.isEmpty()||key.isBlank()||mapping.isBlank())throw new ImportError("검증된 KOSIS 코드나 API 키가 없습니다. 공식 공개 집계 CSV를 등록할 수 있습니다.");
        var cfg=json.readTree(mapping);var params=new LinkedHashMap<String,String>();params.put("method","getList");params.put("prdSe","Y");params.put("format","json");params.put("jsonVD","Y");params.put("smblChk","Y");params.put("apiKey",key);params.put("orgId",spec.org);params.put("tblId",source);
        for(var k:List.of("itmId","objL1","objL2","objL3","objL4","objL5","objL6","objL7","objL8","startPrdDe","endPrdDe"))if(cfg.path("query").hasNonNull(k))params.put(k,cfg.path("query").path(k).asText());
        validateConfig(cfg,params);
        if(params.get("startPrdDe").compareTo(params.get("endPrdDe"))>0)throw new ImportError("KOSIS 시작·종료 연도를 확인해 주세요.");
        String qs=params.entrySet().stream().map(x->x.getKey()+"="+URLEncoder.encode(x.getValue(),StandardCharsets.UTF_8)).collect(Collectors.joining("&"));
        var req=HttpRequest.newBuilder(URI.create("https://kosis.kr/openapi/Param/statisticsParameterData.do?"+qs)).timeout(Duration.ofSeconds(15)).GET().build();
        var res=BoundedHttp.send(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build(),req,4_000_000,Duration.ofSeconds(15));
        if(res.statusCode()!=200)throw new ImportError("KOSIS 응답을 받아오지 못했습니다.");return parseKosis(source,spec,cfg,json.readTree(res.body()));
    }
    static void validateConfig(JsonNode cfg,Map<String,String> params){
        if(cfg==null||!params.keySet().containsAll(Set.of("itmId","objL1","startPrdDe","endPrdDe"))||!params.get("startPrdDe").matches("\\d{4}")||!params.get("endPrdDe").matches("\\d{4}")||params.get("itmId").isBlank()||params.get("objL1").isBlank()||cfg.path("outputItem").asText().isBlank()||cfg.path("outputUnit").asText().isBlank()||!cfg.path("regionField").asText().matches("C[1-8]")||!cfg.path("regions").isObject()||cfg.path("regions").isEmpty()||!cfg.path("fixed").isObject())throw new ImportError("공식 생성기의 항목·단위·연도·지역 매핑과 고정 대상 설정이 필요합니다.");
    }
    List<Row> parseKosis(String source,Spec spec,JsonNode cfg,JsonNode data){
        if(data==null||!data.isArray()||data.isEmpty()||data.size()>12000)throw new ImportError("KOSIS에서 유효한 자료를 반환하지 않았습니다. 키, 호출한도, 연도 또는 조회조건을 확인해 주세요.");
        List<Row> rows=new ArrayList<>();String regionField=cfg.path("regionField").asText();String from=cfg.path("query").path("startPrdDe").asText(),to=cfg.path("query").path("endPrdDe").asText();
        for(var row:data){
            String period=row.path("PRD_SE").asText();
            String expectedUnit=cfg.path("outputUnit").asText(), reportedUnit=row.path("UNIT_NM").asText("");
            // The annual staffing rows omit the unit on the two per-100,000 child categories.
            boolean staffingUnitOmitted=source.equals(STAFF)&&reportedUnit.isEmpty()&&expectedUnit.equals("명")
                && Set.of("B0401","B0402").contains(row.path("C2").asText());
            if(!source.equals(row.path("TBL_ID").asText())||!spec.org.equals(row.path("ORG_ID").asText())
                ||!cfg.path("outputItem").asText().equals(row.path("ITM_ID").asText())
                ||!(expectedUnit.equals(reportedUnit)||staffingUnitOmitted)||!(period.equals("A")||period.equals("Y")))
                throw new ImportError("KOSIS 항목·표·단위·주기가 설정과 다릅니다.");
            String year=row.path("PRD_DE").asText();if(!year.matches("\\d{4}")||year.compareTo(from)<0||year.compareTo(to)>0)throw new ImportError("KOSIS 응답 연도가 설정과 다릅니다.");
            String population=spec.population;String institutionField=cfg.path("institutionField").asText();
            if(source.equals(USE)&&!institutionField.isBlank()){
                if(!institutionField.matches("C[1-8]")||institutionField.equals(regionField))throw new ImportError("기관 분류 필드를 확인해 주세요.");
                String v=cfg.path("institutions").path(row.path(institutionField).asText()).asText();if(!v.matches("TOTAL|[A-Z0-9_-]{1,24}"))throw new ImportError("KOSIS 기관 매핑을 확인해 주세요.");if(!v.equals("TOTAL"))population+=":"+v;
            }
            for(int i=1;i<=8;i++){String field="C"+i;if(field.equals(regionField)||(source.equals(USE)&&field.equals(institutionField)))continue;
                if(!Objects.equals(row.path(field).asText(""),cfg.path("fixed").path(field).asText("")))throw new ImportError("KOSIS 응답의 고정 대상 코드가 설정과 다릅니다.");}
            String raw=row.path("DT").asText("").strip();String status=raw.isEmpty()||Set.of("-","…","...",".").contains(raw)?"MISSING":Set.of("*","x","X").contains(raw)?"SUPPRESSED":"AVAILABLE";
            rows.add(validate(spec,cfg.path("regions").path(row.path(regionField).asText()).asText(),population,year,status.equals("AVAILABLE")?raw:"",spec.unit,status));
        }return rows;
    }
    List<Map<String,Object>> components(String school,String region){int year=0;var nation=values(school,SUICIDE,"KR");var staff=values(school,STAFF,"KR");for(int y:staff.keySet())if(nation.containsKey(y)&&nation.containsKey(y-1)&&nation.containsKey(y-2))year=Math.max(year,y);
        var rDeath=mean(values(school,SUICIDE,region),year);var nDeath=mean(nation,year);var rStaff=values(school,STAFF,region).get(year);var nStaff=staff.get(year);
        return List.of(component(SUICIDE,rDeath,nDeath,year,3,true),component(STAFF,rStaff,nStaff,year,1,false));}
    Map<Integer,BigDecimal> values(String school,String source,String region){var r=new HashMap<Integer,BigDecimal>();for(var row:a.db.queryForList("select s.stat_year,s.stat_value from public_stats s join school_stat_publications p on p.source_id=s.source_id and p.revision=s.revision where p.school_id=? and s.source_id=? and s.region=? and s.status='AVAILABLE' and s.population=?",school,source,region,SOURCES.get(source).population))r.put(n(row,"stat_year"),(BigDecimal)row.get("stat_value"));return r;}
    static BigDecimal mean(Map<Integer,BigDecimal> vals,int year){if(!vals.keySet().containsAll(Set.of(year,year-1,year-2)))return null;return vals.get(year).add(vals.get(year-1)).add(vals.get(year-2)).divide(BigDecimal.valueOf(3),20,RoundingMode.HALF_EVEN);}
    Map<String,Object> component(String source,BigDecimal region,BigDecimal national,int year,int years,boolean higher){var spec=SOURCES.get(source);return m("sourceId",source,"metricId",spec.metric,"status",region==null||national==null?"UNAVAILABLE":"AVAILABLE","points",region==null||national==null?null:(higher?region.compareTo(national)>0:region.compareTo(national)<0)?1:0,"regionValue",region,"nationalValue",national,"unit",spec.unit,"populationGroup",spec.population,"fromYear",year==0?null:year-years+1,"toYear",year==0?null:year,"sourceUrl",spec.url);}
    Object published(String school,int off){return page(a.db.queryForList("select s.* from public_stats s join school_stat_publications p on p.source_id=s.source_id and p.revision=s.revision where p.school_id=? order by s.source_id,s.stat_year desc,s.region,s.population limit 31 offset ?",school,off).stream().map(r->m("sourceId",r.get("source_id"),"metricId",r.get("metric_id"),"regionCode",r.get("region"),"populationGroup",r.get("population"),"year",r.get("stat_year"),"value",r.get("stat_value"),"unit",r.get("unit"),"status",same(r,"status","AVAILABLE")?"AVAILABLE":"UNAVAILABLE","availabilityReason",r.get("status"),"sourceUrl",r.get("source_url"),"revision",r.get("revision"))).toList(),off);}
    static Map<String,Object> job(Map<String,Object> r){return m("id",r.get("id"),"sourceId",r.get("source_id"),"mode",r.get("mode"),"status",r.get("status"),"rowCount",r.get("row_count"),"errorCount",r.get("error_count"),"revision",r.get("revision"),"detail",r.get("detail"),"createdAt",stamp(r.get("created_at")));}
}
