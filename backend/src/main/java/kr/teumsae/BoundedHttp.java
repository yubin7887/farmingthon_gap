package kr.teumsae;

import java.net.http.*;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.*;
import java.util.concurrent.Flow;

/** Bound both response body size and full exchange duration, not just the arrival of headers. */
final class BoundedHttp {
    private BoundedHttp() {}
    static HttpResponse<byte[]> send(HttpClient http,HttpRequest request,int max,Duration budget)throws Exception {
        var pending=http.sendAsync(request, info->new Limited(max));
        try{return pending.get(budget.toMillis(),TimeUnit.MILLISECONDS);}
        catch(TimeoutException|InterruptedException e){pending.cancel(true);throw e;}
    }
    static final class Limited implements HttpResponse.BodySubscriber<byte[]> {
        final HttpResponse.BodySubscriber<byte[]> inner=HttpResponse.BodySubscribers.ofByteArray();
        final int max; long size; Flow.Subscription sub; boolean stopped;
        Limited(int max){this.max=max;}
        public CompletionStage<byte[]> getBody(){return inner.getBody();}
        public void onSubscribe(Flow.Subscription s){sub=s;inner.onSubscribe(s);}
        public void onNext(List<ByteBuffer> chunk){
            if(stopped)return;
            for(var b:chunk)size+=b.remaining();
            if(size>max){sub.cancel();onError(new IllegalStateException("Response exceeded limit"));return;}
            inner.onNext(chunk);
        }
        public void onError(Throwable err){if(!stopped){stopped=true;inner.onError(err);}}
        public void onComplete(){if(!stopped){stopped=true;inner.onComplete();}}
    }
}
