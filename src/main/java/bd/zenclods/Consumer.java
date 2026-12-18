package bd.zenclods;

import static bd.zenclods.Core.*;

import java.math.BigDecimal;
import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class Consumer {
  final Core c;
  final Filings files;

  final Dispatch dispatch;

  Consumer(Core c, Filings files, Dispatch dispatch) {
    this.dispatch = dispatch;
    this.c = c;
    this.files = files;
  }

  @GetMapping("/products")
  Object catalog() {
    return c.rows("SELECT * FROM product ORDER BY name");
  }

  @GetMapping("/products/{barcode}")
  Object product(@PathVariable String barcode, @RequestParam(required = false) String paid) {
    var item = c.one("SELECT * FROM product WHERE barcode=?", barcode);
    item.put(
        "history",
        c.rows(
            "SELECT mrp,entered_at FROM price_version WHERE barcode=? ORDER BY id DESC LIMIT 10",
            barcode));
    if (paid != null && !paid.isBlank()) {
      var price = money(Map.of("paid", paid), "paid");
      check(price.signum() > 0, "Enter a positive price.");
      item.put("extra", price.subtract((BigDecimal) item.get("mrp")).max(BigDecimal.ZERO));
    }
    return item;
  }

  @PostMapping("/products")
  @Transactional
  void put(@RequestBody Map<String, String> b) {
    c.allow("ADMIN");
    var barcode = field(b, "barcode", 20);
    check(barcode.matches("[0-9]{8,14}"), "Expected 8 to 14 digits.");
    var name = field(b, "name", 130);
    var price = money(b, "mrp");
    check(price.signum() > 0, "MRP must be positive.");
    var manufacturer = field(b, "manufacturer", 150);
    var license = field(b, "license", 80);
    var source = field(b, "source", 250);
    if (c.rows("SELECT barcode FROM product WHERE barcode=? FOR UPDATE", barcode).isEmpty())
      c.db.update(
          "INSERT INTO product(barcode,name,manufacturer,license_no,source_note,mrp)"
              + " VALUES(?,?,?,?,?,?)",
          barcode,
          name,
          manufacturer,
          license,
          source,
          price);
    else
      c.db.update(
          "UPDATE product SET"
              + " name=?,manufacturer=?,license_no=?,source_note=?,mrp=?,changed_at=CURRENT_TIMESTAMP"
              + " WHERE barcode=?",
          name,
          manufacturer,
          license,
          source,
          price,
          barcode);
    c.db.update(
        "INSERT INTO price_version(barcode,mrp,editor_id) VALUES(?,?,?)",
        barcode,
        price,
        c.me().id());
    c.audit("Catalog update", barcode);
  }

  @PostMapping("/complaints")
  @Transactional
  Object create(@RequestBody Map<String, String> b) {
    c.allow("CITIZEN");
    long district = number(b, "district");
    var ref = code("DN");
    var barcode = b.getOrDefault("barcode", "").strip();
    BigDecimal mrp = money(b, "mrp"), paid = money(b, "paid");
    var name = field(b, "name", 130);
    if (!barcode.isEmpty()) {
      var product = c.one("SELECT mrp,name FROM product WHERE barcode=? FOR UPDATE", barcode);
      check(
          mrp.compareTo((BigDecimal) product.get("mrp")) == 0,
          "Catalog price changed. Check the barcode again.");
      name = product.get("name").toString();
    }
    check(mrp.signum() > 0 && paid.signum() > 0, "Use positive prices.");
    files.start(
        ref,
        "DN",
        district,
        null,
        dispatch.assign(false, district),
        name,
        field(b, "description", 6000));
    c.db.update(
        "INSERT INTO complaint(ref,shop,address,barcode,paid,mrp) VALUES(?,?,?,?,?,?)",
        ref,
        field(b, "shop", 120),
        field(b, "address", 250),
        barcode.isBlank() ? null : barcode,
        paid,
        mrp);
    return Map.of("ref", ref);
  }

  @GetMapping("/complaints/{ref}")
  Object complaint(@PathVariable String ref) {
    files.access(ref, false);
    var row = c.one("SELECT *,GREATEST(paid-mrp,0) AS extra FROM complaint WHERE ref=?", ref);
    row.put("history", c.rows("SELECT * FROM enforcement WHERE ref=? ORDER BY id", ref));
    return row;
  }

  @PatchMapping("/complaints/{ref}")
  @Transactional
  void enforce(@PathVariable String ref, @RequestBody Map<String, String> b) {
    c.allow("DNCRP");
    var f = files.access(ref, true);
    var r = c.one("SELECT * FROM complaint WHERE ref=? FOR UPDATE", ref);
    String phase = field(b, "phase", 24),
        action = field(b, "action", 600),
        status = field(b, "rewardStatus", 20);
    String old = f.get("phase").toString();
    var flow = List.of("SUBMITTED", "REVIEW", "ACTION", "RESOLVED");
    int step = flow.indexOf(phase) - flow.indexOf(old);
    check(
        flow.contains(phase) && step >= 0 && step <= 1 && !old.equals("RESOLVED"),
        "Follow the review sequence.");
    var fine = money(b, "fine");
    var reward = money(b, "reward");
    check(
        List.of("PENDING", "APPROVED", "DECLINED", "DISBURSED").contains(status),
        "Invalid reward status.");
    String prev = r.get("reward_status").toString();
    if (status.equals("DISBURSED"))
      check(
          (prev.equals("APPROVED") || prev.equals("DISBURSED"))
              && reward.compareTo((BigDecimal) r.get("reward")) == 0,
          "Approve this amount before recording payment.");
    if (prev.equals("DISBURSED")) check(status.equals(prev), "Disbursed rewards are final.");
    if (status.equals("APPROVED") || status.equals("DISBURSED"))
      check(
          reward.signum() > 0 && reward.compareTo(fine) <= 0,
          "Reward must be positive and within the fine.");
    else check(reward.signum() == 0, "Pending and declined amounts must be zero.");
    if (phase.equals("RESOLVED"))
      check(List.of("DECLINED", "DISBURSED").contains(status), "Finalize reward status first.");
    c.db.update(
        "UPDATE complaint SET fine=?,reward=?,reward_status=? WHERE ref=?",
        fine,
        reward,
        status,
        ref);
    c.db.update("UPDATE filing SET phase=?,officer_id=? WHERE ref=?", phase, c.me().id(), ref);
    c.db.update(
        "INSERT INTO enforcement(ref,officer_id,action_taken,fine,reward,reward_status,phase)"
            + " VALUES(?,?,?,?,?,?,?)",
        ref,
        c.me().id(),
        action,
        fine,
        reward,
        status,
        phase);
    files.note(ref, phase, action);
    c.audit("Enforcement " + phase, ref);
  }

  @GetMapping("/consumer-stats")
  Object stats() {
    c.allow("ADMIN", "DNCRP");
    return c.rows(
        "SELECT d.name,f.phase,COUNT(*) AS total,SUM(GREATEST(paid-mrp,0)) AS excess,SUM(fine) AS"
            + " fines,SUM(reward) AS rewards FROM complaint p JOIN filing f ON p.ref=f.ref JOIN"
            + " district d ON f.district_id=d.id WHERE "
            + files.scope()
            + " GROUP BY d.id,d.name,f.phase");
  }
}
