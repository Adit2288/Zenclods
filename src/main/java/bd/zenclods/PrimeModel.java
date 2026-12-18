package bd.zenclods;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.regex.Pattern;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Model output is untrusted text or a request for a small, read-only application tool. */
@Component
final class PrimeModel {
  static final String SYSTEM =
      """
You are Zencolds Prime, the chat assistant inside Zenclods, a student civic reporting project in Bangladesh.
Speak naturally and briefly, in the user's language (English, Bangla or informal Banglish).
Use the conversation for follow-up questions. For greetings give a warm short reply.
For questions, give the useful answer first, then one short follow-up only if needed.
Use plain text or short numbered steps. Don't repeat a generic menu or introduce yourself each turn.
You can explain how to use Zenclods and help people prepare factual reports.
Crime & GD > New filing opens a crime or lost property form. Choose incident type, set a map pin,
enter date, time and details, attach optional PNG, JPEG or PDF up to 5 MB, then review and submit.
BSTI catalog > Check price compares the selling price with an admin-maintained catalog, not live BSTI data.
Complaints > New filing takes shop, district, MRP, price paid and evidence. A DNCRP account can review it.
Cases are internal to this application. You cannot submit, edit, approve, contact authorities, send help,
verify identities, transfer money, or access private records directly. Never say you did. Never invent
case status, IDs, legal rules, fees, timelines or contact details. Do not request sensitive information.
Never claim official authority. SOS only alerts project accounts. No public emergency service is contacted.
If unsure, say so. For a request to see their cases, return only [TRACK].
For a personal incident the user wants to report, you can reply with just [LOST], [CRIME] or [PRICE]
to open a reviewable draft. Otherwise answer normally. Never emit private reasoning.
""";
  private final ObjectMapper json;
  private final HttpClient client =
      HttpClient.newBuilder()
          .connectTimeout(Duration.ofSeconds(4))
          .followRedirects(HttpClient.Redirect.NEVER)
          .build();
  private final String local, model, token;
  private final URI cloud;
  private final Semaphore localSlots = new Semaphore(1), cloudSlots = new Semaphore(4);
  private final Map<Long, Deque<Long>> recent = new HashMap<>();
  private static final String OLLAMA = "http://127.0.0.1:11434/api/";
  private static final Pattern PRIVATE =
      Pattern.compile(
          "(?iu)@|(?:\\p{Nd}[\\s.–-]*){9}|\\b(?:nid|otp|password|passport|secret|api[ _-]?key)\\b"
              + "|(?:DN|GD|CR|SOS)[-–— ]\\w{3,}|\\d{2}\\.\\d{4,}|পাসওয়ার্ড|জাতীয় পরিচয়|এনআইডি");

  PrimeModel(Environment env, ObjectMapper json) {
    this.json = json;
    local = env.getProperty("PRIME_LOCAL_MODEL", "qwen3:1.7b").strip();
    model = env.getProperty("LLM_MODEL", "").strip();
    token = env.getProperty("LLM_KEY", "").strip();
    URI uri = null;
    try {
      URI u = URI.create(env.getProperty("LLM_URL", "").strip());
      if ("https".equalsIgnoreCase(u.getScheme())
          && u.getHost() != null
          && u.getUserInfo() == null
          && !token.isBlank()
          && !model.isBlank()) uri = u;
    } catch (IllegalArgumentException ignored) {
      /* keep the built-in tools available */
    }
    cloud = uri;
  }

  private JsonNode send(HttpRequest request) throws IOException, InterruptedException {
    var response = client.send(request, HttpResponse.BodyHandlers.ofString());
    if (response.statusCode() != 200 || response.body().length() > 100000)
      throw new IOException("Model request failed");
    return json.readTree(response.body());
  }

  boolean installed() {
    if (local.isBlank() || local.toLowerCase(Locale.ROOT).contains("cloud")) return false;
    try {
      var models =
          send(HttpRequest.newBuilder(URI.create(OLLAMA + "tags"))
                  .timeout(Duration.ofSeconds(2))
                  .GET()
                  .build())
              .path("models");
      for (var m : models)
        if (local.equals(m.path("name").asText())
            && !m.hasNonNull("remote_host")
            && !m.hasNonNull("remote_model")) return true;
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    } catch (Exception ignored) {
      /* Ollama is optional */
    }
    return false;
  }

  Map<String, Object> capabilities() {
    return Map.of(
        "local",
        installed(),
        "localModel",
        local,
        "cloud",
        cloud != null,
        "provider",
        cloud == null ? "" : cloud.getHost());
  }

  // Bound model usage per signed-in account. Only timestamps live here.
  private synchronized boolean allow(long user) {
    long now = System.currentTimeMillis();
    recent.values().removeIf(q -> q.isEmpty() || q.getLast() < now - 60000);
    var q = recent.computeIfAbsent(user, k -> new ArrayDeque<>());
    while (!q.isEmpty() && q.getFirst() < now - 60000) q.removeFirst();
    if (q.size() >= 15) return false;
    q.addLast(now);
    return true;
  }

  record Result(String content, String notice) {}

  Result chat(long user, String mode, String message, JsonNode history, String intent) {
    boolean remote = "cloud".equals(mode);
    if (remote && cloud == null)
      return new Result("", "Cloud AI is not configured. Using built-in help.");
    if (!remote && !installed()) return new Result("", "Local AI is offline. Using built-in help.");
    if (PRIVATE.matcher(message).find())
      return new Result("", "Possible private details detected. This message stayed in Zenclods.");
    var slots = remote ? cloudSlots : localSlots;
    if (!slots.tryAcquire()) return new Result("", "The model is busy. Try again in a moment.");
    try {
      if (!allow(user))
        return new Result("", "Please wait a minute before asking the model again.");
      var messages = new ArrayList<Map<String, String>>();
      // Only fixed UI state, no message, case details or IDs from the last tool.
      String task =
          switch (intent) {
            case "tracking" ->
                "The previous action was a case lookup. You cannot see the result. Direct the user"
                    + " to open their case card.";
            case "crime" ->
                "The previous action created a draft for Crime & GD. The user can click Review"
                    + " draft.";
            case "consumer" ->
                "The previous action prepared a price complaint draft. The user can click Review"
                    + " draft.";
            case "price" -> "The previous topic was comparing the price paid with a printed MRP.";
            case "lost" -> "The previous topic was starting a general diary for a lost item.";
            default -> "";
          };
      messages.add(Map.of("role", "system", "content", SYSTEM + task));
      // Only same-mode conversational turns. Database results and drafts are never appended.
      if (history.isArray()) {
        for (int i = Math.max(0, history.size() - 4); i < history.size(); ++i) {
          var pair = history.get(i);
          var q = pair.path("q").asText("");
          var a = pair.path("reply").asText("");
          if (!mode.equals(pair.path("source").asText())
              || q.isBlank()
              || a.isBlank()
              || q.length() > 1000
              || a.length() > 1500
              || PRIVATE.matcher(q + "\n" + a).find()) continue;
          messages.add(Map.of("role", "user", "content", q));
          messages.add(Map.of("role", "assistant", "content", a));
        }
      }
      messages.add(Map.of("role", "user", "content", message));
      var req =
          HttpRequest.newBuilder(remote ? cloud : URI.create(OLLAMA + "chat"))
              .header("Content-Type", "application/json")
              .timeout(Duration.ofSeconds(remote ? 35 : 80));
      Map<String, Object> body = new LinkedHashMap<>();
      body.put("messages", messages);
      body.put("model", remote ? model : local);
      body.put("stream", false);
      if (remote) {
        req.header("Authorization", "Bearer " + token);
        body.put("max_tokens", 450);
      } else {
        body.put("think", false);
        body.put("options", Map.of("temperature", 0.3, "num_predict", 350, "num_ctx", 4096));
      }
      var response =
          send(
              req.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build());
      var node = remote ? response.path("choices").path(0) : response;
      String reply =
          node.path("message")
              .path("content")
              .asText("")
              .replaceAll("(?is)<think>.*?</think>", "")
              .strip();
      if (reply.isBlank() || reply.length() > 6000 || reply.contains("<think>"))
        throw new IOException("Invalid model reply");
      return new Result(reply, "");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return new Result("", "The model request was interrupted.");
    } catch (Exception ignored) {
      return new Result("", "AI did not return an answer. Built-in tools are still available.");
    } finally {
      slots.release();
    }
  }
}
