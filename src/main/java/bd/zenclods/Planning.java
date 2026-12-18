package bd.zenclods;

import static bd.zenclods.Core.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.springframework.core.env.Environment;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/planning")
class Planning {
  final Core c;
  final ObjectMapper json;
  final Environment env;

  Planning(Core c, ObjectMapper json, Environment env) {
    this.c = c;
    this.json = json;
    this.env = env;
  }

  @GetMapping
  Object overview() {
    c.allow("ADMIN");
    return Map.of(
        "summary",
        c.one(
            "SELECT (SELECT COUNT(*) FROM filing WHERE kind='CR') AS crimes,(SELECT COUNT(*) FROM"
                + " filing WHERE kind='GD') AS diaries,(SELECT COUNT(*) FROM complaint) AS"
                + " complaints,(SELECT COUNT(*) FROM filing WHERE phase<>'RESOLVED') AS"
                + " open_filings,(SELECT COUNT(*) FROM alert WHERE phase NOT IN"
                + " ('CLOSED','CANCELLED')) AS active_sos"),
        "history",
        c.rows(
            "SELECT YEAR(occurred_at) AS yr,MONTH(occurred_at) AS mo,COUNT(*) AS reports FROM"
                + " incident i JOIN filing f ON f.ref=i.ref WHERE f.kind='CR' GROUP BY"
                + " YEAR(occurred_at),MONTH(occurred_at) ORDER BY yr DESC,mo DESC LIMIT 12"),
        "forecasts",
        c.rows(
            "SELECT p.*,s.name AS station,s.lat,s.lng FROM forecast p JOIN station s ON"
                + " p.station_id=s.id WHERE p.id IN (SELECT MAX(id) FROM forecast GROUP BY"
                + " station_id) ORDER BY score DESC"));
  }

  @PostMapping
  Object estimate(@RequestBody Map<String, String> b) throws Exception {
    c.allow("ADMIN");
    long id = number(b, "station");
    String weather = field(b, "weather", 32);
    LocalDateTime t;
    try {
      t = LocalDateTime.parse(field(b, "target", 24));
    } catch (DateTimeException e) {
      throw problem(400, "Check target date.");
    }
    var station = c.one("SELECT district_id FROM station WHERE id=?", id);
    var rows =
        c.rows(
            "SELECT f.station_id,WEEKDAY(i.occurred_at) AS weekday,HOUR(i.occurred_at) AS"
                + " hour_of_day,MONTH(i.occurred_at) AS month_no,i.weather FROM incident i JOIN"
                + " filing f ON i.ref=f.ref WHERE f.kind='CR' AND f.district_id=? AND"
                + " i.occurred_at<? ORDER BY i.occurred_at DESC LIMIT 5000",
            station.get("district_id"),
            t);
    check(rows.size() >= 30, "At least 30 earlier crime reports in this district are required.");
    check(
        rows.stream().map(r -> r.get("station_id")).distinct().count() >= 2,
        "Requires records from at least two stations.");
    Process p;
    try {
      p =
          new ProcessBuilder(env.getProperty("PYTHON_BIN", "python"), "analytics/estimate.py")
              .start();
    } catch (java.io.IOException e) {
      throw problem(503, "Configure PYTHON_BIN to enable analysis.");
    }
    try {
      try (var out = p.getOutputStream()) {
        json.writeValue(
            out, Map.of("rows", rows, "station", id, "target", t.toString(), "weather", weather));
      }
      if (!p.waitFor(12, TimeUnit.SECONDS) || p.exitValue() != 0)
        throw problem(503, "Analysis unavailable.");
      var score = new BigDecimal(new String(p.getInputStream().readAllBytes()).strip());
      c.db.update(
          "INSERT INTO forecast(actor_id,station_id,target_hour,weather,sample_size,score)"
              + " VALUES(?,?,?,?,?,?)",
          c.me().id(),
          id,
          t,
          weather,
          rows.size(),
          score);
      c.audit("Estimated report share", id);
      return Map.of("score", score);
    } finally {
      p.destroyForcibly();
    }
  }
}
