package kr.teumsae;

import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PresentationModeTest {
    @Test
    void requiresExplicitOptInAndAnIsolatedDemo() {
        var api = new Api(null, Clock.systemUTC());
        var env = new MockEnvironment()
            .withProperty("server.address", "127.0.0.1")
            .withProperty("spring.datasource.url", "jdbc:h2:mem:showcase");
        env.setActiveProfiles("demo");
        api.environment = env;

        assertFalse(api.presentationMode());
        env.setProperty("app.presentation-demo", "true");
        assertTrue(api.presentationMode());

        env.setActiveProfiles("demo", "production");
        assertFalse(api.presentationMode());
        env.setActiveProfiles("demo");
        env.setProperty("server.address", "0.0.0.0");
        assertFalse(api.presentationMode());

        env.setProperty("server.address", "127.0.0.1");
        env.setProperty("spring.datasource.url", "jdbc:h2:file:./demo");
        assertFalse(api.presentationMode());
    }
}
