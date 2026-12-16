import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.ProxySelector;
import java.net.http.*;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import java.util.regex.Pattern;
import static java.nio.charset.StandardCharsets.UTF_8;

// Java 17+. Responses are JSON strings for the caller's preferred JSON library.
public final class Idp {
    private final HttpClient http = HttpClient.newBuilder().proxy(ProxySelector.of(null))
        .followRedirects(HttpClient.Redirect.NEVER).build();
    private final String token;
    private final String base;

    public Idp(String token, int port) {
        if (token.isBlank() || port < 1 || port > 65535) throw new IllegalArgumentException("Check token and port");
        this.token = token;
        this.base = "http://127.0.0.1:" + port + "/v1/";
    }
    private static String job(String id) { return "jobs/" + UUID.fromString(id); }
    private String call(String route, String method, byte[] body, Map<String,String> headers)
            throws IOException, InterruptedException {
        var builder = HttpRequest.newBuilder(URI.create(base + route)).timeout(Duration.ofSeconds(60))
            .header("Authorization","Bearer " + token);
        headers.forEach(builder::header);
        var request = builder.method(method,body == null ? HttpRequest.BodyPublishers.noBody()
            : HttpRequest.BodyPublishers.ofByteArray(body)).build();
        var result = http.send(request, HttpResponse.BodyHandlers.ofString(UTF_8));
        if (result.statusCode()/100 != 2) throw new IOException("IDP HTTP " + result.statusCode());
        return result.body();
    }
    private String read(String path) throws IOException, InterruptedException {
        return call(path,"GET",null,Map.of());
    }
    private String upload(String route, Path file, String key, Map<String,String> options)
            throws IOException, InterruptedException {
        String name=file.getFileName().toString();
        if (name.matches("(?s).*[\"\\\\\r\n].*") || key.isBlank()) throw new IllegalArgumentException("Check file and key");
        String boundary=UUID.randomUUID().toString();
        var headers=new HashMap<String,String>();
        headers.put("Content-Type","multipart/form-data; boundary=" + boundary);
        headers.put("Idempotency-Key",key);
        var body=new ByteArrayOutputStream();
        String prefix="--" + boundary + "\r\nContent-Disposition: form-data; name=\"";
        for (var pair: options.entrySet()) {
            switch(pair.getKey()) {
                case "provider" -> headers.put("X-Provider",pair.getValue());
                case "model" -> headers.put("X-Model",pair.getValue());
                case "mode","profile","layout","retries","budget_usd" ->
                    body.writeBytes((prefix + pair.getKey() + "\"\r\n\r\n" + pair.getValue() + "\r\n").getBytes(UTF_8));
                default -> throw new IllegalArgumentException("Unknown option");
            }
        }
        String mime=switch(name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT)) {
            case "pdf" -> "application/pdf";
            case "png" -> "image/png";
            case "jpg","jpeg" -> "image/jpeg";
            case "webp" -> "image/webp";
            default -> throw new IllegalArgumentException("Unknown file type");
        };
        body.writeBytes((prefix + "file\"; filename=\"" + name + "\"\r\nContent-Type: " + mime + "\r\n\r\n").getBytes(UTF_8));
        Files.copy(file,body);
        body.writeBytes(("\r\n--" + boundary + "--\r\n").getBytes(UTF_8));
        return call(route,"POST",body.toByteArray(),headers);
    }
    public String submit(Path file, String key, Map<String,String> options) throws IOException, InterruptedException {
        var fields=new HashMap<>(options);
        fields.putIfAbsent("mode",fields.containsKey("profile")?"targeted":"auto");
        return upload("extract",file,key,fields);
    }
    public String health() throws IOException, InterruptedException { return read("health"); }
    public String capabilities() throws IOException, InterruptedException { return read("capabilities"); }
    public String jobs(int offset) throws IOException, InterruptedException { return read("jobs?offset="+offset); }
    public String get(String id) throws IOException, InterruptedException { return read(job(id)); }
    public String cancel(String id) throws IOException, InterruptedException { return call(job(id),"DELETE",null,Map.of()); }
    public String retry(String id, Path file, String key) throws IOException, InterruptedException {
        return upload(job(id)+"/retry",file,key,Map.of());
    }
    public String redeliver(String id) throws IOException, InterruptedException {
        return call(job(id)+"/webhook","POST",null,Map.of());
    }
    public String previewErp(String id) throws IOException, InterruptedException { return read(job(id)+"/erp"); }
    public String sendErp(String id,String preview) throws IOException, InterruptedException {
        if (!preview.matches("[0-9a-f]{64}")) throw new IllegalArgumentException("Expected reviewed preview ID");
        return call(job(id)+"/erp","POST",null,Map.of("If-Match","\""+preview+"\""));
    }
    // The local service emits job_id and status before any nested result data.
    public String await(String id, Duration timeout) throws IOException, InterruptedException {
        var status=Pattern.compile("\"status\"\\s*:\\s*\"(queued|running|failed|cancelled|done)\"");
        long start=System.nanoTime();
        while (System.nanoTime()-start < timeout.toNanos()) {
            String json=get(id);
            var match=status.matcher(json);
            if (!match.find()) throw new IOException("Missing job status");
            if (!Set.of("queued","running").contains(match.group(1))) return json;
            Thread.sleep(1000);
        }
        throw new IOException("IDP job still pending");
    }
}
