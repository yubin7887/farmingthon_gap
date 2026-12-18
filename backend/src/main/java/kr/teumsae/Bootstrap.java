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
        var email=env.getProperty("BOOTSTRAP_ADMIN_EMAIL","");if(email.isBlank())return;
        if(env.getProperty("TOTP_ENCRYPTION_KEY","").isBlank())throw new IllegalStateException("Configure persistent TOTP encryption before bootstrap");
        var password=env.getRequiredProperty("BOOTSTRAP_ADMIN_PASSWORD");var name=env.getRequiredProperty("BOOTSTRAP_SCHOOL_NAME");var region=env.getRequiredProperty("BOOTSTRAP_REGION");
        if(!StatImports.REGIONS.contains(region)||region.equals("KR")||name.isBlank()||name.length()>100)throw new IllegalArgumentException("Invalid school bootstrap settings");
        var checkedEmail=Auth.email(Map.of("email",email));var checkedPassword=Auth.password(Map.of("password",password));
        tx.executeWithoutResult(t->{if(a.one("select id from schools limit 1")!=null)return;var school=id();a.db.update("insert into schools(id,name,region,opens,alternative) values(?,?,?,?,?)",school,name,region,"학교 확인 시간이 아직 등록되지 않았습니다.","학교 확인 시간 외에는 청소년상담 1388을 이용할 수 있습니다.");a.db.update("insert into members(id,school_id,email,password_hash,name,role,approved,guardian) values(?,?,?,?,?,'SCHOOL_ADMIN',true,'NOT_REQUIRED')",id(),school,checkedEmail,pw.encode(checkedPassword),"학교 운영자");});
    };}
}
