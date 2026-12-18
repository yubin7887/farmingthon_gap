package kr.teumsae;

import java.time.*;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class RulesTest {
    @Test void safetyIsIndependentAndContextSensitive(){
        assertEquals(SafetyAi.IMMEDIATE,SafetyAi.classify("저는 지금 죽고 싶어요"));
        assertEquals(SafetyAi.CHECK,SafetyAi.classify("자해가 계속 생각나요"));
        assertNull(SafetyAi.classify("친구가 죽고 싶다고 했어요"));
        assertNull(SafetyAi.classify("예전에 죽고 싶었어요"));
        assertNull(SafetyAi.classify("\"죽고 싶어요\"라는 인용문"));
        assertNull(SafetyAi.classify("죽고 싶지 않아요"));
        assertTrue(SafetyAi.distress("오늘은 너무 힘들어요"));
    }
    @Test void trendBoundaries(){
        var d=new BigDecimal("10");assertEquals(0,ClassStats.trend(new BigDecimal("9.999"),d));assertEquals(1,ClassStats.trend(d,d));assertEquals(1,ClassStats.trend(new BigDecimal("19.999"),d));assertEquals(2,ClassStats.trend(new BigDecimal("20"),d));
    }
    @Test void kstMidnightAndOtp(){
        var first=new Api(null,Clock.fixed(Instant.parse("2026-01-01T14:59:59Z"),Api.KST));
        var next=new Api(null,Clock.fixed(Instant.parse("2026-01-01T15:00:00Z"),Api.KST));
        assertEquals(LocalDate.of(2026,1,1),first.today());assertEquals(first.today().plusDays(1),next.today());
        assertEquals("287082",Totp.code("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",1));
    }
}
