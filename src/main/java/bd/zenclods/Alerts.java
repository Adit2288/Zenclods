package bd.zenclods;

import static bd.zenclods.Core.*;

import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/alerts")
class Alerts {
  final Core c;
  final Dispatch router;

  Alerts(Core c, Dispatch router) {
    this.c = c;
    this.router = router;
  }

  String scope() {
    var a = c.allow("POLICE", "CITIZEN", "ADMIN");
    return switch (a.role()) {
      case "POLICE" -> "a.station_id=" + a.station();
      case "CITIZEN" -> "a.citizen_id=" + a.id();
      default -> "1=1";
    };
  }

  @GetMapping
  Object list() {
    return c.rows(
        "SELECT a.*,s.name AS station,u.name AS citizen,r.name AS responder FROM alert a JOIN"
            + " station s ON s.id=a.station_id JOIN account u ON a.citizen_id=u.id LEFT JOIN"
            + " account r ON r.id=a.responder_id WHERE "
            + scope()
            + " ORDER BY CASE WHEN a.phase IN ('CLOSED','CANCELLED') THEN 1 ELSE 0 END,a.created_at"
            + " DESC LIMIT 100");
  }

  @GetMapping("/{ref}")
  Object events(@PathVariable String ref) {
    c.one("SELECT ref FROM alert a WHERE a.ref=? AND " + scope(), ref);
    return c.rows("SELECT phase,happened_at FROM alert_event WHERE ref=? ORDER BY id", ref);
  }

  void record(String ref, String status) {
    c.db.update(
        "INSERT INTO alert_event(ref,actor_id,phase) VALUES(?,?,?)", ref, c.me().id(), status);
    c.audit("SOS " + status, ref);
  }

  @PostMapping
  @Transactional
  Object send(@RequestBody Map<String, String> b) {
    long user = c.allow("CITIZEN").id();
    c.one("SELECT id FROM account WHERE id=? FOR UPDATE", user);
    String key = field(b, "key", 36);
    var pending =
        c.rows(
            "SELECT ref,phase FROM alert WHERE citizen_id=? AND (request_key=? OR phase NOT IN"
                + " ('CANCELLED','CLOSED')) ORDER BY created_at DESC",
            user,
            key);
    if (!pending.isEmpty()) return pending.get(0);
    double lat = coord(b, "lat"), lng = coord(b, "lng");
    var s = router.nearest(lat, lng);
    String ref = code("SOS");
    c.db.update(
        "INSERT INTO alert(ref,request_key,citizen_id,station_id,lat,lng,landmark,phase)"
            + " VALUES(?,?,?,?,?,?,?,'OPEN')",
        ref,
        key,
        user,
        s.get("id"),
        lat,
        lng,
        field(b, "landmark", 180));
    record(ref, "OPEN");
    return Map.of("ref", ref, "phase", "OPEN");
  }

  @PatchMapping("/{ref}")
  @Transactional
  void respond(@PathVariable String ref, @RequestBody Map<String, String> b) {
    Actor a = c.allow("CITIZEN", "POLICE");
    String current =
        c.one("SELECT phase FROM alert a WHERE a.ref=? AND " + scope() + " FOR UPDATE", ref)
            .get("phase")
            .toString();
    String next = field(b, "phase", 20);
    if (a.role().equals("CITIZEN")) {
      check(
          next.equals("CANCELLED") && !List.of("CANCELLED", "CLOSED").contains(current),
          "Cannot cancel this alert.");
      c.db.update("UPDATE alert SET phase=? WHERE ref=?", next, ref);
    } else {
      check(
          next.equals(
              Map.of("OPEN", "ACCEPTED", "ACCEPTED", "RESPONDING", "RESPONDING", "CLOSED")
                  .get(current)),
          "The response status changed. Refresh and try again.");
      c.db.update("UPDATE alert SET phase=?,responder_id=? WHERE ref=?", next, a.id(), ref);
    }
    record(ref, next);
  }
}
