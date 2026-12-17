package bd.zenclods;

import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication(
    exclude =
        org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration
            .class)
public class Zenclods {
  public static void main(String[] args) {
    SpringApplication.run(Zenclods.class, args);
  }
}
