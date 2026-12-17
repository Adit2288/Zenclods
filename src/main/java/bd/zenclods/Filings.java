package bd.zenclods;

import static bd.zenclods.Core.*;

import java.time.*;
import java.util.*;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api")
class Filings {
  final Core c;
  final Dispatch dispatch;

  Filings(Core c, Dispatch d) {
    this.c = c;
    dispatch = d;
  }

  String scope() {
    Actor a = c.me();
    return switch (a.role()) {
      case "CITIZEN" -> "f.citizen_id=" + a.id();
      case "POLICE" -> "f.station_id=" + a.station() + " AND f.kind IN ('CR','GD')";
      case "DNCRP" -> "f.district_id=" + a.district() + " AND f.kind='DN'";
      case "ADMIN" -> "1=1";
      default -> "1=0";
    };
  }

  Map<String, Object> access(String ref, boolean lock) {
    return c.one(
        "SELECT f.* FROM filing f WHERE f.ref=? AND " + scope() + (lock ? " FOR UPDATE" : ""), ref);
  }

  @GetMapping("/filings")
  Object list(@RequestParam(defaultValue = "false") boolean consumer) {
    return c.rows(
        "SELECT f.*,s.name AS station,d.name AS district,a.name AS officer FROM filing f LEFT JOIN"
            + " station s ON f.station_id=s.id JOIN district d ON f.district_id=d.id LEFT JOIN"
            + " account a ON a.id=f.officer_id WHERE f.kind "
            + (consumer ? "=" : "<>")
            + "'DN' AND "
            + scope()
            + " ORDER BY f.created_at DESC");
  }

  @GetMapping("/filings/{ref}")
  Object detail(@PathVariable String ref) {
    var row = access(ref, false);
    if (!"DN".equals(row.get("kind"))) row.putAll(c.one("SELECT * FROM incident WHERE ref=?", ref));
    if (row.get("station_id") != null)
      row.put(
          "station",
          c.one("SELECT name FROM station WHERE id=?", row.get("station_id")).get("name"));
    if (row.get("officer_id") != null)
      row.put(
          "officer",
          c.one("SELECT name FROM account WHERE id=?", row.get("officer_id")).get("name"));
    row.put(
        "notes",
        c.rows(
            "SELECT n.*,a.name FROM case_note n JOIN account a ON n.author_id=a.id WHERE n.ref=?"
                + " ORDER BY n.id",
            ref));
    row.put("files", c.rows("SELECT id,mime FROM attachment WHERE ref=?", ref));
    return row;
  }

  // A case stays in the station selected by dispatch. Only administrators may change its assignee.
  Map<String, Object> policeCase(String ref, boolean lock) {
    var f = access(ref, lock);
    check(List.of("CR", "GD").contains(f.get("kind")), "This case is not a police filing.");
    return f;
  }

  @GetMapping("/filings/{ref}/officers")
  Object officers(@PathVariable String ref) {
    c.allow("ADMIN");
    var f = policeCase(ref, false);
    return c.rows(
        "SELECT a.id,a.name,COUNT(q.ref) AS workload FROM account a LEFT JOIN filing q"
            + " ON q.officer_id=a.id AND q.phase<>'RESOLVED' AND q.kind IN ('CR','GD')"
            + " WHERE a.user_role='POLICE' AND a.station_id=?"
            + " GROUP BY a.id,a.name ORDER BY workload,a.name,a.id",
        f.get("station_id"));
  }

  @PatchMapping("/filings/{ref}/assignment")
  @Transactional
  void assign(@PathVariable String ref, @RequestBody Map<String, String> b) {
    c.allow("ADMIN");
    var f = policeCase(ref, true);
    check(!"RESOLVED".equals(f.get("phase")), "Case already closed.");
    long id = number(b, "officer");
    var officer =
        c.one("SELECT id,name,user_role,station_id FROM account WHERE id=? FOR UPDATE", id);
    check(
        "POLICE".equals(officer.get("user_role"))
            && Objects.equals(officer.get("station_id"), f.get("station_id")),
        "Choose a police officer from the assigned station.");
    var previous = f.get("officer_id");
    if (previous != null && ((Number) previous).longValue() == id) return;
    c.db.update("UPDATE filing SET officer_id=? WHERE ref=?", id, ref);
    note(
        ref,
        f.get("phase").toString(),
        (previous == null ? "Case assigned to " : "Case reassigned to ")
            + officer.get("name")
            + ".");
    c.audit("Officer assignment " + (previous == null ? "none" : previous) + " -> " + id, ref);
  }

  void start(
      String ref,
      String kind,
      Object district,
      Object station,
      Object officer,
      String title,
      String description) {
    c.db.update(
        "INSERT INTO"
            + " filing(ref,kind,citizen_id,district_id,station_id,officer_id,title,description)"
            + " VALUES(?,?,?,?,?,?,?,?)",
        ref,
        kind,
        c.me().id(),
        district,
        station,
        officer,
        title,
        description);
    note(ref, "SUBMITTED", "Filing received.");
    c.audit("Filed " + kind, ref);
  }

  void note(String ref, String phase, String message) {
    c.db.update(
        "INSERT INTO case_note(ref,author_id,message,phase) VALUES(?,?,?,?)",
        ref,
        c.me().id(),
        message,
        phase);
  }

  @PostMapping("/incidents")
  @Transactional
  Object file(@RequestBody Map<String, String> b) {
    c.allow("CITIZEN");
    String kind = field(b, "kind", 2);
    check(List.of("GD", "CR").contains(kind), "Choose a report type.");
    var ref = code(kind);
    var lat = coord(b, "lat");
    var lng = coord(b, "lng");
    var station = dispatch.nearest(lat, lng);
    Object id = station.get("id");
    LocalDateTime time;
    try {
      time = LocalDateTime.parse(field(b, "occurred", 25));
    } catch (java.time.DateTimeException e) {
      throw problem(400, "Check incident date.");
    }
    check(
        !time.isAfter(LocalDateTime.now(ZoneId.of("Asia/Dhaka"))) && time.getYear() >= 1900,
        "Check incident date.");
    start(
        ref,
        kind,
        station.get("district_id"),
        id,
        dispatch.assign(true, id),
        field(b, "title", 160),
        field(b, "description", 6000));
    c.db.update(
        "INSERT INTO incident VALUES(?,?,?,?,?,?,?)",
        ref,
        field(b, "category", 70),
        field(b, "landmark", 180),
        time,
        lat,
        lng,
        field(b, "weather", 32));
    return Map.of("ref", ref, "station", station.get("name"));
  }

  @PostMapping("/filings/{ref}/notes")
  @Transactional
  void communicate(@PathVariable String ref, @RequestBody Map<String, String> b) {
    var f = access(ref, true);
    String old = f.get("phase").toString();
    String next = b.getOrDefault("phase", old);
    check(!old.equals("RESOLVED"), "Case already closed.");
    if (!old.equals(next)) {
      var actor = c.allow("ADMIN", "POLICE");
      check(List.of("CR", "GD").contains(f.get("kind")), "Use the consumer complaint workflow.");
      Object officer = f.get("officer_id");
      check(officer != null, "Assign an officer before changing the status.");
      if (actor.role().equals("POLICE") && ((Number) officer).longValue() != actor.id())
        throw problem(403, "Only the assigned officer can change the case status.");
      check(
          c.count(
                  "SELECT COUNT(*) FROM account WHERE id=? AND station_id=? AND user_role='POLICE'",
                  officer,
                  f.get("station_id"))
              == 1,
          "Reassign this case to an active station officer first.");
      check(
          (old.equals("SUBMITTED") && next.equals("INVESTIGATING"))
              || (old.equals("INVESTIGATING") && next.equals("RESOLVED")),
          "Invalid transition.");
      c.db.update("UPDATE filing SET phase=? WHERE ref=?", next, ref);
    }
    note(ref, next, field(b, "message", 1500));
    c.audit("Updated " + next, ref);
  }

  @PostMapping("/filings/{ref}/files")
  @Transactional
  void attach(@PathVariable String ref, @RequestParam MultipartFile file)
      throws java.io.IOException {
    access(ref, true);
    var bytes = file.getBytes();
    check(bytes.length >= 8 && bytes.length <= 5242880, "Use a file up to 5 MB.");
    String sig = HexFormat.of().formatHex(bytes, 0, 8);
    String mime =
        sig.startsWith("255044462d")
            ? "application/pdf"
            : sig.startsWith("ffd8ff")
                ? "image/jpeg"
                : sig.equals("89504e470d0a1a0a") ? "image/png" : null;
    check(mime != null && mime.equals(file.getContentType()), "Only PNG, JPEG and PDF accepted.");
    check(
        c.count("SELECT COUNT(*) FROM attachment WHERE ref=?", ref) < 5,
        "Maximum five files per record.");
    c.db.update(
        "INSERT INTO attachment(ref,author_id,mime,content) VALUES(?,?,?,?)",
        ref,
        c.me().id(),
        mime,
        bytes);
    c.audit("Attached evidence", ref);
  }

  @GetMapping("/filings/{ref}/files/{id}")
  ResponseEntity<byte[]> get(@PathVariable String ref, @PathVariable long id) {
    access(ref, false);
    var file = c.one("SELECT mime,content FROM attachment WHERE id=? AND ref=?", id, ref);
    String mime = file.get("mime").toString();
    c.audit("Downloaded evidence", ref);
    return ResponseEntity.ok()
        .header(
            "Content-Disposition",
            "attachment; filename=" + ref + "-" + id + "." + mime.split("/")[1])
        .contentType(MediaType.APPLICATION_OCTET_STREAM)
        .body((byte[]) file.get("content"));
  }

  @GetMapping("/incidents/map")
  Object map(@RequestParam Map<String, String> b) {
    c.allow("ADMIN", "POLICE");
    String sql =
        " FROM incident i JOIN filing f ON f.ref=i.ref JOIN station s ON s.id=f.station_id WHERE "
            + scope();
    var args = new ArrayList<Object>();
    for (String k : List.of("district", "station", "category", "from", "to")) {
      if (b.getOrDefault(k, "").isBlank()) continue;
      sql +=
          " AND "
              + switch (k) {
                case "category" -> "i.category=?";
                case "from" -> "DATE(i.occurred_at)>=?";
                case "to" -> "DATE(i.occurred_at)<=?";
                default -> "f." + k + "_id=?";
              };
      args.add(b.get(k));
    }
    return Map.of(
        "points",
        c.rows(
            "SELECT i.lat,i.lng,i.category,i.occurred_at,s.name AS station,f.kind,f.phase"
                + sql
                + " ORDER BY i.occurred_at DESC",
            args.toArray()),
        "counts",
        c.rows(
            "SELECT i.category,COUNT(*) AS total" + sql + " GROUP BY i.category", args.toArray()));
  }
}
