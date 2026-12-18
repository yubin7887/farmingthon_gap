package kr.teumsae;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ConversationConnectionTest {
    @Test void onlyConfiguredInternalServiceIsProbedAndNoTextIsSent()throws Exception{
        var payload=new AtomicReference<String>();
        var mapper=new ObjectMapper();
        var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        String token="fictional-internal-credential-0123456";
        server.createContext("/internal/v1/conversation/status",e->{try(e){
            boolean valid=e.getRequestMethod().equals("GET")&&("Bearer "+token).equals(e.getRequestHeaders().getFirst("Authorization"))&&e.getRequestBody().read()==-1;
            byte[] bytes=(valid?"{\"configured\":true}":"{}").getBytes(StandardCharsets.UTF_8);
            e.sendResponseHeaders(valid?200:401,bytes.length);e.getResponseBody().write(bytes);
        }});
        server.createContext("/internal/v1/conversation",e->{try(e){
            payload.set(new String(e.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
            byte[] bytes="{\"type\":\"REPLY\",\"text\":\"synthetic reply\"}".getBytes(StandardCharsets.UTF_8);
            e.sendResponseHeaders(200,bytes.length);e.getResponseBody().write(bytes);
        }});
        server.start();
        try{
            String url="http://127.0.0.1:"+server.getAddress().getPort();
            var api=new Api(null,Clock.systemUTC());
            assertEquals("NOT_CONFIGURED",new SafetyAi(api,mapper,url,token,"").conversationConfiguration());
            assertEquals("UNAVAILABLE",new SafetyAi(api,mapper,url,token+"wrong","test notice").conversationConfiguration());
            var ai=new SafetyAi(api,mapper,url,token,"test notice");
            assertEquals("CONFIGURED",ai.conversationConfiguration());assertNull(payload.get());
            assertEquals("REPLY",ai.conversation("CHAT",List.of(Map.of("role","user","text","synthetic only"))).type());
            assertEquals("synthetic only",mapper.readTree(payload.get()).path("messages").path(0).path("text").asText());
            assertEquals("FALLBACK",ai.conversation("SUMMARY",List.of()).type());
        }finally{server.stop(0);}
    }
}
