package kr.teumsae;

import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static kr.teumsae.Api.*;

// This public research/demo API is absent from the production profile.
// Only the student's own accessible post/comment can be analysed, with
// existing analysis consent. Never persist the inference or send it to teachers.
@RestController
@Profile("demo & !production")
@RequestMapping("/api/v1")
class DemoEmotion {
    private final Api a;
    private final Community community;
    private final SafetyAi ai;
    private final Limits limits;

    DemoEmotion(Api a, Community community, SafetyAi ai, Limits limits){
        this.a=a; this.community=community; this.ai=ai; this.limits=limits;
    }

    @PostMapping("/posts/{postId}/emotion-analysis")
    @Transactional Object postEmotion(@PathVariable String postId){
        var u=a.user("STUDENT");
        limits.take("emotion:"+u.id(),20,3600);
        a.lock(u);
        var row=community.post(u,postId);
        community.own(u,row);
        if(!a.consent(u.id(),"COMMUNITY_TEXT_ANALYSIS"))throw forbidden();
        return emotion("POST",s(row,"title")+"\n"+s(row,"body"));
    }

    @PostMapping("/posts/{postId}/comments/{commentId}/emotion-analysis")
    @Transactional Object commentEmotion(@PathVariable String postId,@PathVariable String commentId){
        var u=a.user("STUDENT");
        limits.take("emotion:"+u.id(),20,3600);
        a.lock(u);
        community.post(u,postId);
        var row=community.commentRow(u,postId,commentId);
        community.own(u,row);
        if(!a.consent(u.id(),"COMMUNITY_TEXT_ANALYSIS"))throw forbidden();
        return emotion("COMMENT",s(row,"body"));
    }

    private Map<String,Object> emotion(String source,String text){
        if(SafetyAi.classify(text)!=null)return m("state","UNAVAILABLE");
        return ai.emotion(source,text);
    }
}
