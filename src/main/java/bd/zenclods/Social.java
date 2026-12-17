package bd.zenclods;

import static bd.zenclods.Core.*;

import jakarta.servlet.http.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

@RestController
class Social {
  record Provider(
      String id, String secret, String start, String exchange, String profile, String scope) {}

  private final Map<String, Provider> providers;
  private final Security sec;
  private final SocialAccounts accounts;

  Social(Environment e, Security sec, SocialAccounts accounts) {
    this.sec = sec;
    this.accounts = accounts;
    providers =
        Map.of(
            "google",
                new Provider(
                    e.getProperty("GOOGLE_CLIENT_ID", ""),
                    e.getProperty("GOOGLE_CLIENT_SECRET", ""),
                    "https://accounts.google.com/o/oauth2/v2/auth",
                    "https://oauth2.googleapis.com/token",
                    "https://openidconnect.googleapis.com/v1/userinfo",
                    "openid profile"),
            "facebook",
                new Provider(
                    e.getProperty("FACEBOOK_APP_ID", ""),
                    e.getProperty("FACEBOOK_APP_SECRET", ""),
                    "https://www.facebook.com/v27.0/dialog/oauth",
                    "https://graph.facebook.com/v27.0/oauth/access_token",
                    "https://graph.facebook.com/v27.0/me?fields=id,name",
                    "public_profile"),
            "x",
                new Provider(
                    e.getProperty("X_CLIENT_ID", ""),
                    e.getProperty("X_CLIENT_SECRET", ""),
                    "https://x.com/i/oauth2/authorize",
                    "https://api.x.com/2/oauth2/token",
                    "https://api.x.com/2/users/me",
                    "users.read tweet.read"));
  }

  Provider provider(String key) {
    var p = providers.get(key);
    if (p == null || p.id.isBlank() || p.secret.isBlank())
      throw problem(503, "This sign-in provider is not configured.");
    return p;
  }

  String callback(String key) {
    return sec.origin + "/auth/callback/" + key;
  }

  @GetMapping("/api/auth/social/{key}")
  Object start(@PathVariable String key, HttpSession session) throws Exception {
    Provider p = provider(key);
    String state = UUID.randomUUID().toString(),
        verifier = UUID.randomUUID().toString() + UUID.randomUUID();
    session.setAttribute("flow", key + ":" + state);
    session.setAttribute("verifier", verifier);
    var u =
        UriComponentsBuilder.fromUriString(p.start)
            .queryParam("client_id", p.id)
            .queryParam("response_type", "code")
            .queryParam("redirect_uri", callback(key))
            .queryParam("scope", p.scope)
            .queryParam("state", state);
    if (!key.equals("facebook"))
      u.queryParam("code_challenge_method", "S256")
          .queryParam(
              "code_challenge",
              Base64.getUrlEncoder()
                  .withoutPadding()
                  .encodeToString(
                      MessageDigest.getInstance("SHA-256")
                          .digest(verifier.getBytes(StandardCharsets.US_ASCII))));
    return Map.of("url", u.build().encode().toUriString());
  }

  @GetMapping("/auth/callback/{key}")
  void finish(
      @PathVariable String key,
      @RequestParam(defaultValue = "") String state,
      @RequestParam(defaultValue = "") String code,
      HttpSession session,
      HttpServletResponse res)
      throws Exception {
    var p = provider(key);
    String verifier = (String) session.getAttribute("verifier");
    boolean valid = (key + ":" + state).equals(session.getAttribute("flow"));
    session.invalidate();
    if (!valid || code.isBlank()) {
      res.sendRedirect(sec.origin + "/?auth=failed");
      return;
    }
    try {
      var http = RestClient.create();
      var body = new LinkedMultiValueMap<String, String>();
      body.add("grant_type", "authorization_code");
      body.add("code", code);
      body.add("redirect_uri", callback(key));
      body.add("client_id", p.id);
      if (!key.equals("facebook")) body.add("code_verifier", verifier);
      if (!key.equals("x")) body.add("client_secret", p.secret);
      var result =
          http.post()
              .uri(p.exchange)
              .headers(
                  h -> {
                    if (key.equals("x")) h.setBasicAuth(p.id, p.secret);
                  })
              .contentType(MediaType.APPLICATION_FORM_URLENCODED)
              .body(body)
              .retrieve()
              .body(Map.class);
      String token = (String) Objects.requireNonNull(result.get("access_token"));
      var profile =
          http.get().uri(p.profile).headers(h -> h.setBearerAuth(token)).retrieve().body(Map.class);
      if (key.equals("x")) profile = (Map) profile.get("data");
      String subject =
          Objects.requireNonNull(profile.get(key.equals("google") ? "sub" : "id")).toString();
      sec.issue(
          accounts.resolve(key, subject, Objects.toString(profile.get("name"), "Citizen")), res);
    } catch (RuntimeException failure) {
      res.sendRedirect(sec.origin + "/?auth=failed");
      return;
    }
    res.sendRedirect(sec.origin + "/");
  }
}

@Service
class SocialAccounts {
  final Accounts repo;
  final Core c;

  SocialAccounts(Accounts r, Core c) {
    repo = r;
    this.c = c;
  }

  @Transactional
  public Account resolve(String provider, String subject, String name) {
    var rows =
        c.rows(
            "SELECT account_id FROM external_identity WHERE provider=? AND subject_id=?",
            provider,
            subject);
    Account a;
    if (rows.isEmpty()) {
      a = new Account();
      a.name = name.substring(0, Math.min(100, name.length()));
      repo.saveAndFlush(a);
      c.db.update("INSERT INTO external_identity VALUES(?,?,?)", provider, subject, a.id);
    } else a = repo.findById(((Number) rows.get(0).get("account_id")).longValue()).orElseThrow();
    c.log(a.id, "Signed in via " + provider, a.id);
    return a;
  }
}
