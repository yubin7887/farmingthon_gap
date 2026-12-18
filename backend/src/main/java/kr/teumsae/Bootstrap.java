package kr.teumsae;

import java.util.Map;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.*;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;
import static kr.teumsae.Api.*;

@Configuration @Profile("!demo")
class Bootstrap {
    @Bean ApplicationRunner initialSchool(Api a,Environment env,PasswordEncoder pw,TransactionTemplate tx,Operations operations){return args->{
        var restoreFile=env.getProperty("DELETION_LEDGER_RESTORE_FILE","");
        if(!restoreFile.isBlank())for(String line:java.nio.file.Files.readAllLines(java.nio.file.Path.of(restoreFile),java.nio.charset.StandardCharsets.UTF_8)){
            if(line.isBlank())continue;var member=java.util.UUID.fromString(line.strip()).toString();
            tx.executeWithoutResult(t->{if(a.one("select id from members where id=?",member)!=null)operations.erase(member);});
        }
        var email=env.getProperty("BOOTSTRAP_PLATFORM_EMAIL","");
        if(email.isBlank()||a.one("select id from members where role='PLATFORM_ADMIN' limit 1")!=null)return;
        var checkedEmail=Auth.email(Map.of("email",email));
        var password=Auth.password(Map.of("password",env.getRequiredProperty("BOOTSTRAP_PLATFORM_PASSWORD")));
        tx.executeWithoutResult(t->a.db.update("""
            insert into members(id,email,password_hash,name,role,approved,guardian)
            select ?,?,?,?,'PLATFORM_ADMIN',true,'NOT_REQUIRED'
            where not exists (select 1 from members where role='PLATFORM_ADMIN')
            on conflict do nothing
            """,id(),checkedEmail,pw.encode(password),"전체 운영자"));
        if(a.one("select id from members where role='PLATFORM_ADMIN' limit 1")==null)
            throw new IllegalStateException("BOOTSTRAP_PLATFORM_EMAIL belongs to an existing account");
    };}
}
