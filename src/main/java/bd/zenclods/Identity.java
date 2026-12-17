package bd.zenclods;

import static bd.zenclods.Core.*;

import jakarta.servlet.http.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import org.springframework.mail.*;
import org.springframework.mail.javamail.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class Identity {
  final Core c;
  final Accounts accounts;
  final Security sec;
  final Environment env;
  final JavaMailSender mail;
  final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);

  Identity(Core c, Accounts accounts, Security sec, Environment e, JavaMailSender mail) {
    this.c = c;
    this.accounts = accounts;
    this.sec = sec;
    env = e;
    this.mail = mail;
  }

  String digest(String s) {
    try {
      var m = Mac.getInstance("HmacSHA256");
      m.init(
          new SecretKeySpec(
              env.getRequiredProperty("NID_SECRET").getBytes(StandardCharsets.UTF_8),
              "HmacSHA256"));
      return HexFormat.of().formatHex(m.doFinal(s.getBytes(StandardCharsets.UTF_8)));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  String email(String s) {
    s = s.strip().toLowerCase(Locale.ROOT);
    check(s.length() <= 254 && s.matches("[^@\\s]+@[^@\\s]+[.][^@\\s]+"), "Invalid email.");
    return s;
  }

  String hash(String p) {
    check(
        p != null && p.length() >= 10 && p.getBytes(StandardCharsets.UTF_8).length <= 72,
        "Use at least 10 characters and at most 72 bytes.");
    return encoder.encode(p);
  }

  void nid(Account a, String s) {
    check(s.matches("([0-9]{10}|[0-9]{13}|[0-9]{17})"), "Use a 10, 13 or 17 digit NID.");
    a.nidDigest = digest(s);
    a.nidTail = s.substring(s.length() - 4);
    a.nidStatus = "PENDING";
  }

  @Bean
  ApplicationRunner firstAdmin() {
    return args -> {
      if (accounts.count() == 0) {
        String address = env.getProperty("ADMIN_EMAIL", "");
        String pass = env.getProperty("ADMIN_PASSWORD", "");
        if (address.isBlank() || pass.isBlank())
          throw new IllegalStateException("First start needs ADMIN_EMAIL and ADMIN_PASSWORD.");
        var a = new Account();
        a.name = "Administrator";
        a.email = email(address);
        a.passwordHash = hash(pass);
        a.userRole = "ADMIN";
        accounts.save(a);
        c.log(a.id, "Initialized administrator", a.id);
      }
    };
  }

  @PostMapping("/auth/register")
  @Transactional
  void register(@RequestBody Map<String, String> b, HttpServletResponse res) {
    var a = new Account();
    a.name = field(b, "name", 100);
    a.email = email(field(b, "email", 254));
    nid(a, field(b, "nid", 17));
    a.passwordHash = hash(b.get("password"));
    accounts.saveAndFlush(a);
    c.log(a.id, "Registered", a.id);
    sec.issue(a, res);
  }

  @PostMapping("/auth/login")
  void login(@RequestBody Map<String, String> b, HttpServletResponse res) {
    String id = field(b, "identifier", 254).toLowerCase(Locale.ROOT);
    Account a = id.contains("@") ? accounts.findByEmail(id) : accounts.findByNidDigest(digest(id));
    if (a == null
        || a.passwordHash == null
        || !encoder.matches(b.getOrDefault("password", ""), a.passwordHash)
        || ("true".equals(b.get("admin")) && !"ADMIN".equals(a.userRole)))
      throw problem(401, "Check your sign-in details.");
    c.log(a.id, "Signed in", a.id);
    sec.issue(a, res);
  }

  @PostMapping("/logout")
  @Transactional
  void logout(HttpServletResponse r) {
    c.db.update("UPDATE account SET revision=revision+1 WHERE id=?", c.me().id());
    sec.cookie(r, "", 0);
  }

  @PostMapping("/profile/nid")
  @Transactional
  void submitNid(@RequestBody Map<String, String> b) {
    var a = accounts.findById(c.me().id()).orElseThrow();
    check(!a.nidStatus.equals("REVIEWED"), "Already reviewed.");
    nid(a, field(b, "nid", 17));
    accounts.saveAndFlush(a);
    c.audit("NID submitted", a.id);
  }

  @GetMapping("/me")
  Object me() {
    return c.one(
        "SELECT id,name,email,user_role,nid_status,station_id,district_id FROM account WHERE id=?",
        c.me().id());
  }

  @PostMapping("/auth/forgot")
  @Transactional
  void forgot(@RequestBody Map<String, String> b) {
    if (env.getProperty("SMTP_HOST", "").isBlank() || env.getProperty("MAIL_FROM", "").isBlank())
      throw problem(503, "Password recovery requires SMTP configuration.");
    var a = accounts.findByEmail(email(field(b, "email", 254)));
    if (a == null) return;
    String token = UUID.randomUUID().toString() + UUID.randomUUID();
    c.db.update("DELETE FROM recovery WHERE account_id=?", a.id);
    c.db.update(
        "INSERT INTO recovery VALUES(?,?,?)",
        digest(token),
        a.id,
        java.sql.Timestamp.from(Instant.now().plusSeconds(900)));
    var letter = new SimpleMailMessage();
    letter.setFrom(env.getProperty("MAIL_FROM"));
    letter.setTo(a.email);
    letter.setSubject("Reset your Zenclods password");
    letter.setText("This link expires in 15 minutes. " + sec.origin + "/#reset=" + token);
    mail.send(letter);
  }

  @PostMapping("/auth/reset")
  @Transactional
  void reset(@RequestBody Map<String, String> b) {
    String token = digest(field(b, "token", 100));
    var row =
        c.one(
            "SELECT account_id FROM recovery WHERE digest=? AND valid_until>CURRENT_TIMESTAMP FOR"
                + " UPDATE",
            token);
    c.db.update(
        "UPDATE account SET password_hash=?,revision=revision+1 WHERE id=?",
        hash(b.get("password")),
        row.get("account_id"));
    c.db.update("DELETE FROM recovery WHERE digest=?", token);
    c.log(((Number) row.get("account_id")).longValue(), "Password reset", row.get("account_id"));
  }

  @GetMapping("/areas")
  Object areas() {
    return Map.of(
        "districts",
        c.rows("SELECT * FROM district ORDER BY name"),
        "stations",
        c.rows("SELECT * FROM station ORDER BY name"));
  }

  @PostMapping("/admin/areas")
  @Transactional
  void area(@RequestBody Map<String, String> b) {
    c.allow("ADMIN");
    String name = field(b, "name", 100);
    boolean station = "station".equals(b.get("kind"));
    if (station) {
      Object[] args = {name, number(b, "district"), coord(b, "lat"), coord(b, "lng")};
      if (b.containsKey("id")) {
        long id = number(b, "id");
        check(
            c.count("SELECT COUNT(*) FROM station WHERE id=? AND district_id=?", id, args[1]) == 1,
            "Station district cannot change.");
        c.db.update("UPDATE station SET name=?,lat=?,lng=? WHERE id=?", name, args[2], args[3], id);
      } else c.db.update("INSERT INTO station(name,district_id,lat,lng) VALUES(?,?,?,?)", args);
    } else if (b.containsKey("id"))
      c.db.update("UPDATE district SET name=? WHERE id=?", name, number(b, "id"));
    else c.db.update("INSERT INTO district(name) VALUES(?)", name);
    c.audit(
        station ? "Saved station" : "Saved district",
        name.substring(0, Math.min(80, name.length())));
  }

  @GetMapping("/admin/accounts")
  Object users() {
    c.allow("ADMIN");
    return c.rows(
        "SELECT id,name,email,user_role,nid_tail,nid_status,district_id,station_id FROM account"
            + " ORDER BY id DESC");
  }

  @PatchMapping("/admin/accounts/{id}")
  @Transactional
  void edit(@PathVariable long id, @RequestBody Map<String, String> b) {
    var me = c.allow("ADMIN");
    check(id != me.id(), "Cannot edit your own privileges.");
    var current = c.one("SELECT nid_status FROM account WHERE id=? FOR UPDATE", id);
    if (b.containsKey("review")) {
      check("PENDING".equals(current.get("nid_status")), "No pending NID.");
      c.db.update(
          "UPDATE account SET nid_status=? WHERE id=?",
          "accept".equals(b.get("review")) ? "REVIEWED" : "REJECTED",
          id);
      c.audit("Manual NID review", id);
      return;
    }
    String role = field(b, "role", 12);
    check(List.of("CITIZEN", "POLICE", "DNCRP", "ADMIN").contains(role), "Invalid role.");
    Long station = role.equals("POLICE") ? number(b, "station") : null;
    Long district = role.equals("DNCRP") ? number(b, "district") : null;
    if (station != null)
      district =
          ((Number) c.one("SELECT district_id FROM station WHERE id=?", station).get("district_id"))
              .longValue();
    c.db.update(
        "UPDATE account SET user_role=?,station_id=?,district_id=?,revision=revision+1 WHERE id=?",
        role,
        station,
        district,
        id);
    c.audit("Role assigned " + role, id);
  }

  @GetMapping("/admin/activity")
  Object activity() {
    c.allow("ADMIN");
    return c.rows(
        "SELECT a.id,u.name,a.action_name,a.reference_id,a.happened_at FROM activity a JOIN account"
            + " u ON a.actor_id=u.id ORDER BY a.id DESC LIMIT 500");
  }
}
