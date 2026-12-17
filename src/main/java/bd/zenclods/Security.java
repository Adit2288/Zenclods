package bd.zenclods;

import static bd.zenclods.Core.*;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.*;
import com.nimbusds.jwt.*;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.springframework.context.annotation.*;
import org.springframework.core.env.Environment;
import org.springframework.http.ResponseCookie;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.*;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
class Security {
  final Core c;
  final byte[] key;
  final String origin;

  Security(Core c, Environment env) {
    this.c = c;
    origin = env.getProperty("APP_URL", "http://localhost:5173").replaceAll("/+$", "");
    key = env.getRequiredProperty("JWT_SECRET").getBytes(StandardCharsets.UTF_8);
    if (key.length < 32
        || env.getRequiredProperty("NID_SECRET").length() < 32
        || env.getRequiredProperty("JWT_SECRET").equals(env.getRequiredProperty("NID_SECRET")))
      throw new IllegalStateException("Set independent JWT_SECRET and NID_SECRET of 32+ bytes.");
  }

  void issue(Account a, HttpServletResponse res) {
    try {
      var token =
          new SignedJWT(
              new JWSHeader(JWSAlgorithm.HS256),
              new JWTClaimsSet.Builder()
                  .issuer("zenclods")
                  .subject(a.id.toString())
                  .claim("rev", a.revision)
                  .expirationTime(Date.from(Instant.now().plusSeconds(3600)))
                  .build());
      token.sign(new MACSigner(key));
      cookie(res, token.serialize(), 3600);
    } catch (JOSEException e) {
      throw new IllegalStateException(e);
    }
  }

  void cookie(HttpServletResponse res, String token, int age) {
    res.addHeader(
        "Set-Cookie",
        ResponseCookie.from("zen", token)
            .httpOnly(true)
            .secure(origin.startsWith("https://"))
            .sameSite("Lax")
            .path("/api")
            .maxAge(age)
            .build()
            .toString());
  }

  Actor read(String token) {
    try {
      var jwt = SignedJWT.parse(token);
      if (!JWSAlgorithm.HS256.equals(jwt.getHeader().getAlgorithm())
          || !jwt.verify(new MACVerifier(key))) return null;
      var p = jwt.getJWTClaimsSet();
      if (!"zenclods".equals(p.getIssuer()) || !p.getExpirationTime().after(new Date()))
        return null;
      return c
          .db
          .query(
              "SELECT id,user_role,district_id,station_id FROM account WHERE id=? AND revision=?",
              (rs, i) ->
                  new Actor(
                      rs.getLong(1),
                      rs.getString(2),
                      rs.getObject(3, Long.class),
                      rs.getObject(4, Long.class)),
              Long.parseLong(p.getSubject()),
              p.getIntegerClaim("rev"))
          .stream()
          .findFirst()
          .orElse(null);
    } catch (java.text.ParseException
        | JOSEException
        | IllegalArgumentException
        | NullPointerException e) {
      return null;
    }
  }

  @Bean
  SecurityFilterChain rules(HttpSecurity http) throws Exception {
    // Mutations require a custom header. Never allow cross-origin credentialed CORS.
    return http.csrf(x -> x.disable())
        .requestCache(x -> x.disable())
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .addFilterBefore(
            new OncePerRequestFilter() {
              protected void doFilterInternal(
                  HttpServletRequest req, HttpServletResponse res, FilterChain next)
                  throws java.io.IOException, ServletException {
                if (!req.getMethod().equals("GET")
                    && (!"1".equals(req.getHeader("X-Zenclods"))
                        || (req.getHeader("Origin") != null
                            && !origin.equals(req.getHeader("Origin"))))) {
                  res.sendError(403);
                  return;
                }
                if (req.getCookies() != null)
                  for (var cookie : req.getCookies())
                    if (cookie.getName().equals("zen")) {
                      var actor = read(cookie.getValue());
                      if (actor != null)
                        SecurityContextHolder.getContext()
                            .setAuthentication(
                                new UsernamePasswordAuthenticationToken(actor, null, List.of()));
                    }
                next.doFilter(req, res);
              }
            },
            UsernamePasswordAuthenticationFilter.class)
        .authorizeHttpRequests(
            a ->
                a.requestMatchers("/", "/index.html", "/assets/**", "/zenclods.webp", "/api/auth/**", "/auth/callback/**", "/error")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .exceptionHandling(e -> e.authenticationEntryPoint((req, res, ex) -> res.setStatus(401)))
        .build();
  }
}
