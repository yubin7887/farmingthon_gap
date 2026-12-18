package kr.teumsae;

import java.time.*;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.*;
import org.springframework.context.annotation.*;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.*;

@SpringBootApplication(exclude=org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration.class) @EnableScheduling
public class Main {
    public static void main(String[] args) { SpringApplication.run(Main.class,args); }
    @Bean Clock clock() { return Clock.system(Api.KST); }
    @Bean PasswordEncoder passwords() { return new BCryptPasswordEncoder(12); }
    @Bean HttpSessionSecurityContextRepository sessionRepository() { return new HttpSessionSecurityContextRepository(); }
    @Bean SecurityFilterChain security(HttpSecurity http, HttpSessionSecurityContextRepository sessions) throws Exception {
        var csrf = new HttpSessionCsrfTokenRepository(); csrf.setHeaderName("X-CSRF-TOKEN");
        return http.securityContext(c->c.securityContextRepository(sessions))
            .csrf(c->c.csrfTokenRepository(csrf).csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
            .headers(h->h.frameOptions(f->f.deny()).contentSecurityPolicy(p->p.policyDirectives("default-src 'none'; frame-ancestors 'none'")))
            .logout(l->l.disable()).requestCache(c->c.disable())
            .authorizeHttpRequests(a->a.requestMatchers("/api/v1/auth/csrf","/api/v1/auth/login","/api/v1/auth/signup","/api/v1/auth/mfa/**","/api/v1/auth/password-reset/**","/api/v1/help/resources").permitAll().anyRequest().authenticated())
            .exceptionHandling(e->e.authenticationEntryPoint((q,r,x)->Api.securityError(q,r,401,"UNAUTHENTICATED","로그인이 필요합니다."))
                .accessDeniedHandler((q,r,x)->{
                    if(x instanceof CsrfException)Api.securityError(q,r,403,"CSRF_INVALID","요청 보안 토큰을 다시 발급받아 주세요.");
                    else Api.securityError(q,r,403,"FORBIDDEN","이 작업을 할 권한이 없습니다.");
                })).build();
    }
}
