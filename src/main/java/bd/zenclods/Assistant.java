package bd.zenclods;

import static bd.zenclods.Core.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.util.*;
import java.util.regex.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/assistant")
class Assistant {
  private final Core c;
  private final PrimeModel model;

  Assistant(Core c, PrimeModel model) {
    this.c = c;
    this.model = model;
  }

  private static final Pattern ID =
      Pattern.compile("(?i)(?<![a-z0-9])(DN|GD|CR|SOS)\\s*[-–—]\\s*([A-F0-9]{12})(?![a-z0-9])");
  private static final Pattern INCOMPLETE =
      Pattern.compile("(?i)\\b(?:dn|gd|cr|sos)\\s*[-–—]\\s*\\w+");
  private static final Pattern STATUS =
      Pattern.compile(
          "\\b(track(?:ing)?|status|any updates?|(?:case|complaint|report) (?:update|progress)|my"
              + " (?:latest |recent |last )?(?:cases?|reports?|complaints?|filings?|gd|sos)(?:"
              + " please)?[?!.]*$|any news|what happened to my|kothay"
              + " amar|obostha)\\b|স্ট্যাটাস|অবস্থা|ট্র্যাক|আপডেট");
  private static final Pattern SOS =
      Pattern.compile("\\b(sos|emergency|immediate danger|in danger|help me now)\\b|জরুরি|বিপদে");
  private static final Pattern LOST =
      Pattern.compile(
          "\\b(lost|misplaced|general diary|gd|hariye|haraisi|harie|missing"
              + " (?:wallet|id|keys|bag|phone|document|item|passport)|(?:wallet|id|keys|bag|phone|document|item|passport)"
              + " (?:is |went )?missing)\\b|হারিয়ে|হারিয়ে|হারিয়েছি|জিডি");
  private static final Pattern CRIME =
      Pattern.compile(
          "\\b(theft|stolen|stole|mugged|robbed|robbery|pickpocketed|assault|fraud|crime|scam|scammed|harassment|cybercrime|churi)\\b|চুরি|ছিনতাই|প্রতারণা|অপরাধ");
  private static final Pattern COMPLAINT =
      Pattern.compile(
          "\\b(overcharged?|overcharging|paid|charged|mrp|consumer complaint|beshi dam|besh[iy]"
              + " niyeche)\\b|বেশি দাম|এমআরপি|বেশি নিয়েছে");
  private static final Pattern QUESTION =
      Pattern.compile(
          "^(?:how |why |can |could |what |where |which |explain |do i |is |should |when |ki"
              + " bhabe|কীভাবে|কিভাবে|কি )");
  private static final Pattern PAID =
      amount("paid|charged(?: me)?|selling price|i spent|cost me|দিয়েছি|দিয়েছি|নিয়েছে|নিয়েছে");
  private static final Pattern MRP =
      amount("mrp|listed price|printed price|marked price|label says|এমআরপি");
  private static final Pattern NUMERIC =
      Pattern.compile("^(?:৳\\s*)?(\\d{1,10}(?:\\.\\d{1,2})?)\\s*(?:bdt|taka|টাকা)?[.!]?$");
  private static final Pattern BARCODE =
      Pattern.compile("(?:barcode|বারকোড)\\s*[:#-]?\\s*([0-9]{8,14})(?!\\d)");
  private static final Pattern GREETING =
      Pattern.compile(
          "(hi|hey|hello|hey there|hello there|salaam|assalamu alaikum|হাই|হ্যালো|সালাম)(?:[,"
              + " ]+(?:zencolds )?prime)?[!.? ]*");

  private static Pattern amount(String names) {
    return Pattern.compile(
        "(?:"
            + names
            + ")\\s*(?:was|is|of|[:=])?\\s*(?:৳|tk\\.?|bdt)?\\s*"
            + "(\\d{1,10}(?:\\.\\d{1,2})?)(?!\\d|[.,]\\d)");
  }

  private static String numberIn(Pattern pattern, String text) {
    var m = pattern.matcher(text);
    String n = "";
    while (m.find()) n = m.group(1);
    return n;
  }

  private static String digits(String text) {
    for (int i = 0; i < 10; i++) text = text.replace((char) ('০' + i), (char) ('0' + i));
    return text;
  }

  record Reply(
      String intent,
      String reply,
      Map<String, String> draft,
      List<Map<String, Object>> records,
      String source,
      String notice) {
    Reply(String intent, String reply) {
      this(intent, reply, Map.of(), List.of(), "tools", "");
    }

    Reply(String intent, String reply, Map<String, String> draft) {
      this(intent, reply, draft, List.of(), "tools", "");
    }

    Reply notice(String note) {
      return new Reply(intent, reply, draft, records, source, note);
    }
  }

  @GetMapping("/capabilities")
  Map<String, Object> capabilities() {
    c.allow("CITIZEN");
    return model.capabilities();
  }

  // References and ownership are checked on every request, including follow-ups.
  private Reply track(long user, String ref, boolean bn) {
    String fields = "SELECT ref,kind,title,phase,created_at FROM filing WHERE citizen_id=?";
    String alerts =
        "SELECT ref,'SOS' AS kind,'SOS' AS title,phase,created_at FROM alert WHERE citizen_id=?";
    List<Map<String, Object>> items;
    if (ref.isEmpty()) {
      items =
          c.rows(
              fields + " UNION ALL " + alerts + " ORDER BY created_at DESC,ref DESC LIMIT 4",
              user,
              user);
    } else {
      items = c.rows((ref.startsWith("SOS-") ? alerts : fields) + " AND ref=?", user, ref);
    }
    if (items.isEmpty())
      return new Reply(
          "tracking",
          bn
              ? "এই অ্যাকাউন্টে কোনো মিল পাওয়া যায়নি। সঠিক ট্র্যাকিং আইডি ও অ্যাকাউন্ট যাচাই"
                    + " করুন।"
              : ref.isEmpty()
                  ? "You haven’t filed a report with this account yet. If you used another account,"
                        + " sign in there."
                  : "I couldn’t find that ID in your account. Check the full ID and the account you"
                        + " filed from.");
    String answer =
        items.size() == 1
            ? items.get(0).get("ref") + " · " + items.get(0).get("phase")
            : bn
                ? "আপনার সাম্প্রতিক রিপোর্টগুলো নিচে দেখুন। নির্দিষ্ট রিপোর্টের জন্য আইডি দিন।"
                : "Here are your most recent reports. For an older one, paste its tracking ID.";
    return new Reply("tracking", answer, Map.of(), items, "tools", "");
  }

  private Reply price(String raw, String text, JsonNode previous, boolean continuing, boolean bn) {
    var d = new LinkedHashMap<String, String>();
    for (var k : List.of("paid", "mrp")) {
      String n = numberIn(k.equals("paid") ? PAID : MRP, text);
      if (n.isEmpty() && continuing) n = previous.path(k).asText("");
      if (n.matches("[0-9]{1,10}(?:[.][0-9]{1,2})?")) d.put(k, n);
    }
    var lone = NUMERIC.matcher(text);
    if (continuing && lone.matches()) {
      if (d.containsKey("paid") && d.containsKey("mrp")) {
        return new Reply(
            "price",
            bn
                ? "কোন দামটি বদলাতে চান? Paid অথবা MRP লিখে দাম দিন।"
                : "Which price should I change? Type “Paid "
                    + lone.group(1)
                    + "” or “MRP "
                    + lone.group(1)
                    + "”.",
            d);
      }
      d.put(d.containsKey("paid") ? "mrp" : "paid", lone.group(1));
    }
    String barcode = numberIn(BARCODE, text);
    if (barcode.isBlank() && continuing) barcode = previous.path("barcode").asText("");
    String prefix = "";
    if (barcode.matches("[0-9]{8,14}")) {
      var product = c.rows("SELECT name,mrp FROM product WHERE barcode=?", barcode);
      if (product.isEmpty())
        return new Reply(
            "catalog",
            bn
                ? "এই বারকোডটি স্থানীয় ক্যাটালগে নেই। দাম দুটি নিজে লিখুন।"
                : "That barcode isn’t in the local catalog. You can still enter the printed MRP and"
                      + " price paid.");
      var p = product.get(0);
      d.put("barcode", barcode);
      d.put("name", p.get("name").toString());
      d.put("mrp", p.get("mrp").toString());
      prefix =
          d.get("name")
              + " · "
              + (bn ? "ক্যাটালগে মূল্য ৳" : "Catalog MRP ৳")
              + d.get("mrp")
              + ". ";
    }
    if (d.values().isEmpty() && !continuing)
      return new Reply(
          "price",
          bn
              ? "আপনি কত টাকা দিয়েছেন?"
              : "How much did you pay? I’ll compare it with the printed MRP.");
    for (String k : List.of("paid", "mrp"))
      if (d.containsKey(k) && new BigDecimal(d.get(k)).signum() <= 0)
        return new Reply(
            "price",
            bn
                ? "দাম শূন্যের বেশি হতে হবে।"
                : "Both prices must be above zero. Please enter the prices again.");
    if (!d.containsKey("paid"))
      return new Reply(
          "price", prefix + (bn ? "আপনি কত টাকা দিয়েছেন?" : "How much did you pay?"), d);
    if (!d.containsKey("mrp"))
      return new Reply(
          "price", bn ? "প্যাকেটে কত দাম লেখা আছে?" : "What MRP is printed on the product?", d);
    var paid = new BigDecimal(d.get("paid"));
    var mrp = new BigDecimal(d.get("mrp"));
    var difference = paid.subtract(mrp);
    if (difference.signum() <= 0)
      return new Reply(
          "price",
          prefix
              + (bn
                  ? "আপনার দেওয়া দাম এমআরপির বেশি নয়।"
                  : "You paid ৳"
                      + paid
                      + ", at or below the MRP of ৳"
                      + mrp
                      + ". There’s no excess charge at these prices."),
          d);
    d.put(
        "description",
        continuing ? "I paid ৳" + paid + " for a product with an MRP of ৳" + mrp + "." : raw);
    return new Reply(
        "consumer",
        prefix
            + (bn
                ? "আপনি এমআরপির চেয়ে ৳"
                    + difference
                    + " বেশি দিয়েছেন। খসড়াটি দেখে দোকানের তথ্য যোগ করুন।"
                : "You paid ৳"
                    + difference
                    + " above the MRP. I’ve started a draft with both prices. Add the shop details"
                    + " and a receipt if you have one."),
        d);
  }

  private Reply report(String raw, String text, boolean lost, boolean bn) {
    String category =
        lost
            ? "Lost property"
            : text.matches("(?s).*(stolen|theft|robbed|stole|churi|চুরি).*")
                ? "Theft"
                : text.matches("(?s).*(fraud|scam|প্রতারণা).*")
                    ? "Fraud"
                    : text.contains("harassment")
                        ? "Harassment"
                        : text.contains("assault")
                            ? "Assault"
                            : text.contains("cybercrime") ? "Cybercrime" : "Other";
    var d = new LinkedHashMap<String, String>();
    d.put("kind", lost ? "GD" : "CR");
    d.put("description", raw);
    if (!category.isEmpty()) d.put("category", category);
    return new Reply(
        "crime",
        bn
            ? "আপনার কথাগুলো খসড়ায় রেখেছি। সময় ও জায়গা যোগ করে দেখে নিন। এখনও জমা হয়নি।"
            : lost
                ? "I’ve put your description in a general diary draft. Add when and where you last"
                      + " saw the item, then review it before submitting."
                : "I’ve started a crime report using your own words. Check the category, time and"
                      + " location before you submit it.",
        d);
  }

  private Reply respond(long user, String raw, JsonNode b) {
    boolean bn = raw.chars().anyMatch(ch -> ch >= 0x980 && ch <= 0x9ff);
    String text = digits(raw.toLowerCase(Locale.ROOT)).replaceAll("\\s+", " ").strip();
    // Normalize grouped monetary amounts without joining unrelated numbers.
    text = text.replaceAll("(?<=\\d),(?=\\d{3}(?:\\D|$))", "");
    var id = ID.matcher(text);
    if (id.find())
      return track(user, (id.group(1) + "-" + id.group(2)).toUpperCase(Locale.ROOT), bn);
    if (INCOMPLETE.matcher(text).find())
      return new Reply(
          "tracking",
          bn
              ? "পুরো ট্র্যাকিং আইডিটি পেস্ট করুন।"
              : "That ID looks incomplete. Copy the full ID from the report, including all 12"
                    + " characters after the dash.");
    if (STATUS.matcher(text).find() || text.equals("my filings")) return track(user, "", bn);
    if (SOS.matcher(text).find())
      return new Reply(
          "safety",
          bn
              ? "এখানে SOS শুধু এই প্রকল্পের অ্যাকাউন্টে যায়। এই চ্যাট কোনো সতর্কতা পাঠায়নি।"
              : "SOS here alerts project accounts only. This chat hasn’t sent an alert or contacted"
                    + " public emergency services.");
    boolean asked = QUESTION.matcher(text).find() || text.endsWith("?");
    var previous = b.path("context");
    String intent = previous.path("intent").asText("");
    boolean numeric = NUMERIC.matcher(text).matches();
    boolean priceFollow =
        (intent.equals("price") || intent.equals("consumer"))
            && (numeric || PAID.matcher(text).find() || MRP.matcher(text).find());
    if (BARCODE.matcher(text).find()
        || priceFollow
        || (PAID.matcher(text).find() && MRP.matcher(text).find())
        || (!asked && COMPLAINT.matcher(text).find()))
      return price(raw, text, previous.path("draft"), priceFollow, bn);
    if (text.matches("(?i)(report a lost item|lost item|missing item|i lost something)"))
      return new Reply("lost", "What did you lose? Include where and when if you know.");
    boolean lost = LOST.matcher(text).find(), crime = CRIME.matcher(text).find();
    if (!asked
        && (lost || crime)
        && !text.matches(
            ".*\\b(lost (?:my |the )?(?:way|thread|password|connection|access)|lost in|lost track|i"
                + " am lost|i.m lost)\\b.*"))
      return report(raw, text, lost && !crime, bn);
    if ("crime".equals(intent)
        && !asked
        && text.matches(
            "^(?:at |near |it was |on |yesterday|today|around |i last saw |this morning|গতকাল|আজ"
                + " ).*")) {
      var d = previous.path("draft");
      String original = d.path("description").asText("");
      if (!original.isBlank() && original.length() + raw.length() < 6000)
        return report(
            original + "\n" + raw,
            original.toLowerCase(Locale.ROOT),
            d.path("kind").asText("").equals("GD"),
            bn);
    }
    if (intent.equals("lost") && !asked && !GREETING.matcher(text).matches())
      return report(raw, text, true, bn);
    String mode = b.path("mode").asText("tools");
    String note = "";
    if (mode.equals("local") || (mode.equals("cloud") && b.path("external").asBoolean(false))) {
      var result = model.chat(user, mode, raw, b.path("history"), intent);
      note = result.notice();
      String reply = result.content();
      if (!reply.isBlank()) {
        switch (reply) {
          case "[TRACK]":
            return track(user, "", bn);
          case "[LOST]":
            return report(raw, text, true, bn);
          case "[CRIME]":
            return report(raw, text, false, bn);
          case "[PRICE]":
            return price(raw, text, previous.path("draft"), false, bn);
          default:
            return new Reply("chat", reply, Map.of(), List.of(), mode, "");
        }
      }
    }
    Reply fallback;
    if (GREETING.matcher(text).matches())
      fallback =
          new Reply(
              "greeting",
              bn ? "হ্যালো! আজ কী নিয়ে সাহায্য দরকার?" : "Hi! What can I help you with today?");
    else if (text.matches("(thanks|thank you|thanks a lot|ধন্যবাদ)[.! ]*"))
      fallback =
          new Reply(
              "greeting", bn ? "স্বাগতম!" : "You’re welcome. I’m here if you need another hand.");
    else if (text.contains("evidence")
        || text.contains("receipt")
        || text.contains("attach")
        || text.contains("প্রমাণ"))
      fallback =
          new Reply(
              "guide",
              bn
                  ? "প্রমাণ হিসেবে ৫ এমবি পর্যন্ত PNG, JPEG বা PDF যোগ করতে পারেন।"
                  : "Use the Evidence step or open your report and choose Attach file. PNG, JPEG"
                        + " and PDF files up to 5 MB are supported.");
    else if (lost || crime || "crime".equals(intent))
      fallback =
          new Reply(
              "guide",
              "Open Crime & GD → New filing. Choose General diary for a lost item, or Crime report"
                  + " to report a crime. Add the location, time and description, then review.");
    else if (text.matches(".*(complaint|shop|price|barcode|mrp|consumer|অভিযোগ|দাম).*")
        || "consumer".equals(intent))
      fallback =
          new Reply(
              "guide",
              "I can compare prices here. Type “Paid 240, MRP 190” or “Barcode” followed by the"
                  + " product code. To file a complaint, open Complaints → New filing.");
    else
      fallback =
          new Reply(
              "guide",
              bn
                  ? "কেসের অবস্থা, হারানো জিনিস বা অতিরিক্ত দাম নিয়ে সাহায্য করতে পারি।"
                  : "I can look up your reports, draft a lost-item report or compare two prices."
                        + " For a wider conversation, connect an AI model in the chat menu.");
    return fallback.notice(note);
  }

  @PostMapping
  Reply ask(@RequestBody JsonNode b) {
    long citizen = c.allow("CITIZEN").id();
    String message = b.path("message").asText("").strip();
    check(
        !message.isEmpty() && message.length() <= 1000,
        "Enter a message of up to 1,000 characters.");
    Reply answer = respond(citizen, message, b);
    c.db.update(
        "INSERT INTO assistant_activity(citizen_id,intent) VALUES(?,?)", citizen, answer.intent());
    return answer;
  }
}
