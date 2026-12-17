package bd.zenclods;

import java.math.BigDecimal;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

record Actor(long id, String role, Long district, Long station) {}

@Component
class Core {
  final JdbcTemplate db;

  Core(JdbcTemplate db) {
    this.db = db;
  }

  Actor me() {
    return (Actor) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
  }

  Actor allow(String... roles) {
    var a = me();
    if (!List.of(roles).contains(a.role())) throw problem(403, "Access denied.");
    return a;
  }

  static ResponseStatusException problem(int status, String message) {
    return new ResponseStatusException(HttpStatus.valueOf(status), message);
  }

  static void check(boolean ok, String error) {
    if (!ok) throw problem(400, error);
  }

  static String field(Map<String, String> m, String key, int max) {
    String s = Objects.toString(m.get(key), "").strip();
    check(!s.isEmpty() && s.length() <= max, "Check " + key + " (1–" + max + " characters).");
    return s;
  }

  static long number(Map<String, String> m, String key) {
    try {
      return Long.parseLong(field(m, key, 18));
    } catch (NumberFormatException e) {
      throw problem(400, "Choose a valid " + key + ".");
    }
  }

  static double coord(Map<String, String> m, String key) {
    try {
      double x = Double.parseDouble(field(m, key, 30));
      check(Math.abs(x) <= (key.equals("lat") ? 90 : 180), "Invalid coordinates.");
      return x;
    } catch (NumberFormatException e) {
      throw problem(400, "Enter valid coordinates.");
    }
  }

  static BigDecimal money(Map<String, String> m, String key) {
    String s = field(m, key, 14);
    check(s.matches("[0-9]{1,10}([.][0-9]{1,2})?"), "Invalid " + key + ".");
    return new BigDecimal(s);
  }

  static String code(String prefix) {
    return prefix
        + "-"
        + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase(Locale.ROOT);
  }

  List<Map<String, Object>> rows(String sql, Object... args) {
    return db.query(
        sql,
        (rs, i) -> {
          Map<String, Object> row = new LinkedHashMap<>();
          for (int c = 1; c <= rs.getMetaData().getColumnCount(); c++)
            row.put(rs.getMetaData().getColumnLabel(c).toLowerCase(Locale.ROOT), rs.getObject(c));
          return row;
        },
        args);
  }

  Map<String, Object> one(String sql, Object... args) {
    var list = rows(sql, args);
    if (list.isEmpty()) throw problem(404, "Record unavailable.");
    return list.get(0);
  }

  long count(String sql, Object... args) {
    return db.queryForObject(sql, Long.class, args);
  }

  void audit(String action, Object ref) {
    log(me().id(), action, ref);
  }

  void log(long id, String action, Object ref) {
    db.update(
        "INSERT INTO activity(actor_id,action_name,reference_id) VALUES(?,?,?)",
        id,
        action,
        String.valueOf(ref));
  }
}

@RestControllerAdvice
class Errors {
  @ExceptionHandler(ResponseStatusException.class)
  ResponseEntity<?> response(ResponseStatusException e) {
    return ResponseEntity.status(e.getStatusCode())
        .body(Map.of("error", Objects.toString(e.getReason(), "Request failed.")));
  }

  @ExceptionHandler(DataIntegrityViolationException.class)
  ResponseEntity<?> conflict() {
    return ResponseEntity.status(409)
        .body(Map.of("error", "Duplicate value or invalid reference. Check the record."));
  }

  @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
  ResponseEntity<?> size() {
    return ResponseEntity.status(413).body(Map.of("error", "Maximum attachment size is 5 MB."));
  }
}
