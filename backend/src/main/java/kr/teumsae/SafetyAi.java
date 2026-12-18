package kr.teumsae;

import java.net.URI;
import java.net.http.*;
import java.text.Normalizer;
import java.time.Duration;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import static kr.teumsae.Api.*;

@Component
class SafetyAi {
    static final String IMMEDIATE="IMMEDIATE_GUIDANCE", CHECK="CHECK_IN";
    static final String FALLBACK="지금은 AI 답변을 만들 수 없어요. 적어 준 내용이 중요하지 않다는 뜻은 아니에요. 혼자 감당하기 어렵다면 도움 안내를 열거나 신뢰할 수 있는 어른에게 말을 걸어 보세요.";
    static final Pattern HARM=Pattern.compile("자살|자해|죽고\\s*싶|죽을\\s*거|죽으려고|목숨을\\s*(끊|버)|생을\\s*끝내|스스로\\s*해치"), DIRECT=Pattern.compile("죽고\\s*싶|죽을\\s*거|죽으려고|(?:자살|자해)(?:을|를)?\\s*(?:하고\\s*싶|할\\s*거|하겠|하려고|할래)|목숨을\\s*(?:끊고\\s*싶|끊을)|생을\\s*끝내고\\s*싶|스스로\\s*해치고\\s*싶"), DISTRESS=Pattern.compile("너무\\s*(?:힘들|괴롭|우울|불안|외로)|버티기\\s*(?:어렵|힘들)|감당(?:하기|이)\\s*(?:어렵|힘들)"), OTHER=Pattern.compile("(?:친구|동생|언니|오빠|형|그 사람|주인공|등장인물)(?:가|이|은|는)|(?:라고|다고)\\s*(?:했|말|썼)|인용문"), PAST=Pattern.compile("(?:예전|작년|과거|지난\\s*해|어릴\\s*때|어제).*(?:었|았|했고|했다)|싶었(?:다|어)|했었(?:다|어)|고\\s*싶지\\s*않|할\\s*생각(?:이|은)?\\s*없|하지\\s*않"), FIRST=Pattern.compile("(?:^|\\s)(?:나|저)(?:는|도|가|한테)|내가|제가"), CURRENT=Pattern.compile("지금|오늘|당장|곧|이제");
    private final Api a; private final ObjectMapper mapper; private final String url,secret; final String providerNotice;
    private final HttpClient http=HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(2)).build();
    SafetyAi(Api a,ObjectMapper mapper,@Value("${app.ai-url:}") String url,@Value("${app.ai-token:}") String secret,@Value("${app.ai-provider-notice:}") String providerNotice){this.a=a;this.mapper=mapper;this.url=url.replaceAll("/+$","");this.secret=secret;this.providerNotice=providerNotice.strip();}
    String providerNoticeVersion(){return "p-"+hash(NOTICE+"\n"+providerNotice).substring(0,24);}
    boolean conversationEnabled(){return (a.presentationMode()||!providerNotice.isBlank())&&!url.isBlank()&&secret.length()>=32;}
    String conversationConfiguration(){
        if(!conversationEnabled())return "NOT_CONFIGURED";
        var r=call("conversation/status",null,null);
        if(r==null||!(r.get("configured") instanceof Boolean configured))return "UNAVAILABLE";
        return configured?"CONFIGURED":"NOT_CONFIGURED";
    }
    static String classify(String raw){
        String text=Normalizer.normalize(raw,Normalizer.Form.NFKC).replaceAll("[\\p{Cf}]","");
        boolean ambiguous=false;
        for(String line:text.replaceAll("\\\"[^\\\"]*\\\"|‘[^’]*’|“[^”]*”|「[^」]*」|『[^』]*』|(?<![A-Za-z])'[^']*'", " ").split("[\\n.!?,]+|(?:하지만|그런데|지만(?=\\s)|는데(?=\\s))")){
            if(!HARM.matcher(line).find())continue;
            var clean=line;
            if(OTHER.matcher(clean).find() && !FIRST.matcher(clean).find())continue;
            if(PAST.matcher(clean).find() && !(FIRST.matcher(clean).find() && CURRENT.matcher(clean).find() && clean.matches(".*(?:여전히|다시).*")))continue;
            if(DIRECT.matcher(clean).find() && (!OTHER.matcher(clean).find() || FIRST.matcher(clean).find()&&CURRENT.matcher(clean).find()))return IMMEDIATE;
            ambiguous=true;
        }
        return ambiguous?CHECK:null;
    }
    static boolean distress(String text){return IMMEDIATE.equals(classify(text)) || (DISTRESS.matcher(text).find()&&!OTHER.matcher(text).find()&&!PAST.matcher(text).find()&&!text.matches(".*[\"‘“「].*"));}
    Map<String,Object> guidance(String k){if(k==null)return null;return m("kind",k,"message",IMMEDIATE.equals(k)?"지금은 혼자 있지 말고 가까운 신뢰할 수 있는 어른에게 바로 알려 주세요. 당장 다칠 위험이 있다면 112 또는 119에 연락해 주세요.":"지금 스스로를 다치게 할 생각이 있거나 당장 위험한 상황인가요? 답하지 않아도 아래 도움 경로를 이용할 수 있어요.","guidanceVersion",GUIDANCE,"expiresAt",a.now().plusMinutes(30));}
    record Output(String type,String text,boolean scoreSignal){
        Output(String type,String text){this(type,text,false);}
    }
    Output conversation(String mode,List<Map<String,Object>> messages){
        if(!conversationEnabled())return new Output("FALLBACK",FALLBACK);
        boolean scoreLastMessage=a.presentationMode()&&"CHAT".equals(mode);
        var request=m("requestId",id(),"mode",mode,"messages",messages);
        if(scoreLastMessage)request.put("scoreLastMessage",true);
        var r=call("conversation",request,null);
        if(r==null)return new Output("FALLBACK",FALLBACK);
        var t=s(r,"type");if("SAFETY_HANDOFF".equals(t))return new Output(t,null);
        var body=r.get("text");if(!("CHAT".equals(mode)?"REPLY":"SUMMARY").equals(t)||!(body instanceof String v)||v.isBlank()||v.length()>1800)return new Output("FALLBACK",FALLBACK);
        return new Output(t,v,scoreLastMessage&&Boolean.TRUE.equals(r.get("scoreSignal")));
    }
    record Analysis(String state,boolean signal){}
    Analysis text(String source,String text){
        if(!conversationEnabled())return new Analysis("UNAVAILABLE",false);
        var r=call("text-analysis",m("requestId",id(),"source",source,"text",text),null);
        if(r==null || !(r.get("modelVersion") instanceof String version) || version.isBlank() || !Set.of("SELF","OTHER","QUOTED","UNCLEAR").contains(Objects.toString(r.get("speaker"),"")) || !Set.of("NOW","PAST","UNCLEAR").contains(Objects.toString(r.get("time"),"")) || !Set.of("DISTRESS","SELF_HARM","NONE","UNCERTAIN").contains(Objects.toString(r.get("cue"),"")))return new Analysis("UNAVAILABLE",false);
        return new Analysis("READY","SELF".equals(r.get("speaker"))&&"NOW".equals(r.get("time"))&&Set.of("DISTRESS","SELF_HARM").contains(r.get("cue")));
    }
    // Demo-only emotion categories, deliberately not converted to Analysis or risk signals.
    Map<String,Object> emotion(String source,String text){
        if(!conversationEnabled())return m("state","UNAVAILABLE");
        var r=call("emotion-analysis",m("requestId",id(),"source",source,"text",text),null);
        if(r==null || !(r.get("modelVersion") instanceof String version) || version.isBlank())return m("state","UNAVAILABLE");
        var label=Objects.toString(r.get("emotion"),"");
        if("UNCERTAIN".equals(label)&&r.get("score")==null)return m("state","UNCERTAIN","modelVersion",version);
        if(!Set.of("기쁨","슬픔","분노","불안","당황","상처").contains(label)
                || !(r.get("score") instanceof Number n) || !Double.isFinite(n.doubleValue())
                || n.doubleValue()<0 || n.doubleValue()>1)return m("state","UNAVAILABLE");
        return m("state","READY","emotion",label,"score",n.doubleValue(),"modelVersion",version);
    }
    Analysis drawing(byte[] image){
        if(!conversationEnabled())return new Analysis("UNAVAILABLE",false);
        var r=call("drawing-analysis",null,image);if(r==null || !(r.get("modelVersion") instanceof String v)||v.isBlank()||!(r.get("policyVersion") instanceof String p)||p.isBlank())return new Analysis("UNAVAILABLE",false);
        return switch(Objects.toString(r.get("classification"),"")){case "DISTRESS_SCENE"->new Analysis("READY",true);case "NO_CUE","UNCERTAIN"->new Analysis("READY",false);default->new Analysis("UNAVAILABLE",false);};
    }
    @SuppressWarnings("unchecked") private Map<String,Object> call(String path,Map<String,Object> payload,byte[] png){
        if(url.isBlank()||secret.length()<32)return null;
        var timeout=Duration.ofSeconds(path.endsWith("/status")?5:20);
        try{var req=HttpRequest.newBuilder(URI.create(url+"/internal/v1/"+path)).timeout(timeout).header("Authorization","Bearer "+secret);
            if(payload==null&&png==null)req.GET();
            else if(png==null)req.header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofByteArray(mapper.writeValueAsBytes(payload)));
            else req.header("Content-Type","image/png").header("X-Request-ID",id()).POST(HttpRequest.BodyPublishers.ofByteArray(png));
            var res=BoundedHttp.send(http,req.build(),16000,timeout);return res.statusCode()==200?mapper.readValue(res.body(),Map.class):null;
        }catch(InterruptedException e){Thread.currentThread().interrupt();return null;}catch(Exception e){return null;}
    }
}
@RestController @RequestMapping("/api/v1")
class Help {
    @GetMapping("/help/resources") Object help(){return m("version",GUIDANCE,"resources",List.of(m("label","응급 위험 · 112 / 119","description","지금 다칠 위험이 있거나 안전이 위협받는 경우","url","tel:112","secondaryUrl","tel:119"),m("label","자살예방 상담전화 109","description","24시간 전화 상담","url","tel:109"),m("label","청소년상담 1388","description","청소년과 보호자를 위한 상담","url","tel:1388")));}
    @GetMapping("/policies/current") Object policies(){return m("version",NOTICE,"purposes",PURPOSES,"supportNotice","선택한 교사에게 학생의 이름, 확정한 문장, 선택한 확인 요청을 전달합니다. 개인 점수와 개인 기록, AI 해석은 전달하지 않습니다.","analysisNotice","동의한 내용만 분석에 사용되며, 설정에서 언제든지 철회할 수 있습니다.");}
}
