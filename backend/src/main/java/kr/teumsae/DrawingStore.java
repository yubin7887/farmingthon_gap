package kr.teumsae;

import java.net.URI;
import java.time.Duration;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.*;
import software.amazon.awssdk.auth.credentials.*;
import software.amazon.awssdk.core.client.config.ClientOverrideConfiguration;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import static kr.teumsae.Api.*;

@Component
class DrawingStore {
    final Api a; final String bucket; final S3Client client;
    DrawingStore(Api a,@Value("${DRAWING_S3_BUCKET:}") String bucket,@Value("${DRAWING_S3_ENDPOINT:}") String endpoint,@Value("${AWS_REGION:ap-northeast-2}") String region){
        this.a=a;this.bucket=bucket;
        if(bucket.isBlank()){client=null;return;}
        var builder=S3Client.builder().credentialsProvider(DefaultCredentialsProvider.builder().build()).region(Region.of(region)).httpClientBuilder(UrlConnectionHttpClient.builder().connectionTimeout(Duration.ofSeconds(2)).socketTimeout(Duration.ofSeconds(4))).overrideConfiguration(ClientOverrideConfiguration.builder().apiCallTimeout(Duration.ofSeconds(6)).apiCallAttemptTimeout(Duration.ofSeconds(5)).build());
        if(!endpoint.isBlank())builder.endpointOverride(URI.create(endpoint)).forcePathStyle(true);client=builder.build();
    }
    String put(byte[] png){if(client==null)return null;String key="drawings/"+id()+".png";
        try{client.putObject(b->b.bucket(bucket).key(key).contentType("image/png").cacheControl("no-store"),RequestBody.fromBytes(png));}
        catch(Exception e){removeQuietly(key);throw unavailable();}
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization(){public void afterCompletion(int status){if(status!=STATUS_COMMITTED)removeQuietly(key);}});return key;
    }
    byte[] get(Object key,Object inline){if(key==null)return (byte[])inline;if(client==null)throw unavailable();
        try(var body=client.getObject(b->b.bucket(bucket).key(key.toString()))){byte[] bytes=body.readNBytes(2_000_001);if(bytes.length==0||bytes.length>2_000_000)throw unavailable();return bytes;}catch(Exception e){throw unavailable();}}
    void queue(String sql,Object...params){for(var r:a.db.queryForList(sql,params)){String key=s(r,"object_key");if(key!=null && a.one("select 1 from drawing_delete_queue where object_key=?",key)==null)a.db.update("insert into drawing_delete_queue values(?,?)",key,a.now());}}
    @Scheduled(initialDelayString="PT30S",fixedDelayString="PT30S") void delete(){if(client==null)return;for(var r:a.db.queryForList("select object_key from drawing_delete_queue order by queued_at limit 50")){var key=s(r,"object_key");if(removeQuietly(key))a.db.update("delete from drawing_delete_queue where object_key=?",key);}}
    boolean removeQuietly(String key){try{client.deleteObject(b->b.bucket(bucket).key(key));return true;}catch(Exception e){return false;}}
    static ApiError unavailable(){return error(503,"STORAGE_UNAVAILABLE","그림 저장소에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.");}
}
