package bd.zenclods;

import static bd.zenclods.Core.*;

import java.util.*;
import org.springframework.stereotype.Service;

@Service
class Dispatch {
  final Core c;

  Dispatch(Core c) {
    this.c = c;
  }

  // Haversine distance, in km. Choose the nearest configured station.
  static double distance(double lat, double lon, double a, double b) {
    double r = Math.PI / 180;
    double h =
        Math.pow(Math.sin((lat - a) * r / 2), 2)
            + Math.cos(lat * r) * Math.cos(a * r) * Math.pow(Math.sin((lon - b) * r / 2), 2);
    return 12742 * Math.asin(Math.sqrt(Math.min(h, 1)));
  }

  Map<String, Object> nearest(double lat, double lng) {
    var stations = c.rows("SELECT * FROM station ORDER BY id");
    return stations.stream()
        .min(
            Comparator.comparingDouble(
                s ->
                    distance(
                        lat,
                        lng,
                        ((Number) s.get("lat")).doubleValue(),
                        ((Number) s.get("lng")).doubleValue())))
        .orElseThrow(() -> problem(409, "No stations configured. Contact the administrator."));
  }

  // Serialize assignment decisions for the same jurisdiction.
  Object assign(boolean police, Object area) {
    String table = police ? "station" : "district";
    c.one("SELECT id FROM " + table + " WHERE id=? FOR UPDATE", area);
    var list =
        c.rows(
            "SELECT a.id,COUNT(f.ref) AS workload FROM account a LEFT JOIN filing f ON"
                + " a.id=f.officer_id AND f.phase<>'RESOLVED' WHERE a.user_role=? AND a."
                + table
                + "_id=? GROUP BY a.id ORDER BY workload,a.id LIMIT 1",
            police ? "POLICE" : "DNCRP",
            area);
    return list.isEmpty() ? null : list.get(0).get("id");
  }
}
