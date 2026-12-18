package kr.teumsae;

import java.time.*;
import java.util.Map;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ExternalContractTest {
    final ObjectMapper json=new ObjectMapper();
    @Test void kosisStrictScopeAndZero()throws Exception{
        var a=new Api(null,Clock.fixed(Instant.parse("2026-12-01T12:00:00Z"),Api.KST));
        var importer=new StatImports(a,null,null,json);var source=StatImports.SUICIDE;
        var cfg=json.readTree("""
            {"outputItem":"item", "outputUnit":"명", "regionField":"C1", "regions":{"00":"KR","11":"11"},
             "query":{"startPrdDe":"2021","endPrdDe":"2023"},"fixed":{"C2":"TOTAL"}}
            """);
        String row="""
          {"ORG_ID":"101","TBL_ID":"DT_1B34E11","C1":"00","C2":"TOTAL","ITM_ID":"item","UNIT_NM":"명","PRD_SE":"Y","PRD_DE":"2022","DT":"0"}
          """;
        var spec=StatImports.SOURCES.get(source);
        var ok=importer.parseKosis(source,spec,cfg,json.readTree("["+row+"]"));
        assertEquals(0,ok.getFirst().value().intValueExact());
        assertEquals(0,importer.parseKosis(source,spec,cfg,json.readTree("["+row.replace("\"Y\"","\"A\"")+"]")).getFirst().value().intValueExact());
        assertThrows(StatImports.ImportError.class,()->importer.parseKosis(source,spec,cfg,json.readTree("["+row.replace("\"Y\"","\"M\"")+"]")));
        assertEquals("SUPPRESSED",importer.parseKosis(source,spec,cfg,json.readTree("["+row.replace("\"0\"","\"x\"")+"]")).getFirst().status());
        assertThrows(StatImports.ImportError.class,()->importer.parseKosis(source,spec,cfg,json.readTree("["+row.replace("TOTAL","OTHER")+"]")));
        assertThrows(StatImports.ImportError.class,()->importer.parseKosis(source,spec,cfg,json.readTree("["+row.replace("2022","2020")+"]")));
        assertThrows(StatImports.ImportError.class,()->StatImports.validateConfig(cfg,Map.of("itmId","item")));
    }
    @Test void kosisAnnualStaffMayOmitThePerPopulationUnit()throws Exception{
        var a=new Api(null,Clock.fixed(Instant.parse("2026-12-01T12:00:00Z"),Api.KST));
        var importer=new StatImports(a,null,null,json);
        var source=StatImports.STAFF;
        var cfg=json.readTree("""
            {"outputItem":"T001","outputUnit":"명","regionField":"C1","regions":{"A01":"KR"},
             "query":{"startPrdDe":"2023","endPrdDe":"2025"},"fixed":{"C2":"B0401"}}
            """);
        var response="""
            [{"ORG_ID":"117","TBL_ID":"DT_920023_A011","C1":"A01","C2":"B0401",
              "ITM_ID":"T001","PRD_SE":"A","PRD_DE":"2025","DT":"62.9"}]
            """;
        var spec=StatImports.SOURCES.get(source);
        assertEquals("PER_100K",importer.parseKosis(source,spec,cfg,json.readTree(response)).getFirst().unit());
        assertThrows(StatImports.ImportError.class,()->importer.parseKosis(source,spec,cfg,
            json.readTree(response.replace("\"PRD_SE\"","\"UNIT_NM\":\"%\",\"PRD_SE\""))));
    }
    @Test void neisScopeAndEmptyStates()throws Exception{
        var v=json.readTree("""
          {"SchoolSchedule":[{"head":[{"list_total_count":1}]},{"row":[{"ATPT_OFCDC_SC_CODE":"B10","SD_SCHUL_CODE":"1234567","AA_YMD":"20261215","EVENT_NM":"학급 발표회"}]}]}
          """);
        var month=YearMonth.of(2026,12);assertEquals("학급 발표회",NeisCalendar.parse(v,"B10","1234567",month).getFirst().get("title"));
        assertEquals(0,NeisCalendar.parse(json.readTree("{\"RESULT\":{\"CODE\":\"INFO-200\"}}"),"B10","1234567",month).size());
        assertThrows(IllegalArgumentException.class,()->NeisCalendar.parse(v,"B10","1234568",month));
    }
    @Test void quotationAndMixedTime(){
        assertNull(SafetyAi.classify("‘힘들어요. 죽고 싶어요.’는 소설의 대사예요"));
        assertEquals(SafetyAi.IMMEDIATE,SafetyAi.classify("어제 힘들었는데 지금은 죽고 싶어요"));
    }
}
