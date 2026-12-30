package org.siinghim.marx;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;

import javax.net.ssl.HttpsURLConnection;

/** One non-streaming request. Do not relay raw provider errors or reasoning to the page. */
final class DeepSeek {
    private static final String ENDPOINT = "https://api.deepseek.com/chat/completions";
    private volatile HttpsURLConnection active;
    private volatile boolean cancelled;
    String answer;
    String error = "network";

    void cancel() {
        cancelled = true;
        HttpsURLConnection current = active;
        if (current != null) new Thread(current::disconnect).start();
    }

    void complete(String key, String model, JSONArray messages) {
        try {
            if (cancelled || messages.length() < 2 || messages.length() > 10) return;
            JSONObject body = new JSONObject().put("model",model).put("messages",messages)
                    .put("stream",false).put("thinking",new JSONObject().put("type","disabled"))
                    .put("max_tokens",2048);
            byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
            if (bytes.length > 512000) { error = "limit"; return; }
            HttpsURLConnection http = (HttpsURLConnection)new URL(ENDPOINT).openConnection();
            active = http;
            if (cancelled) return;
            http.setInstanceFollowRedirects(false);
            http.setConnectTimeout(15000);
            http.setReadTimeout(120000);
            http.setUseCaches(false);
            http.setRequestMethod("POST");
            http.setDoOutput(true);
            http.setRequestProperty("Content-Type","application/json");
            http.setRequestProperty("Authorization","Bearer "+key);
            http.setFixedLengthStreamingMode(bytes.length);
            if (cancelled) return;
            try (OutputStream out = http.getOutputStream()) {
                if (cancelled) return;
                out.write(bytes);
            }
            if (cancelled) return;
            switch (http.getResponseCode()) {
                case 200: break;
                case 401: case 403: error = "auth"; return;
                case 402: error = "balance"; return;
                case 400: case 404: case 422: error = "model"; return;
                case 429: error = "quota"; return;
                default: return;
            }
            try (InputStream response = http.getInputStream()) {
                JSONObject choice = new JSONObject(MainActivity.read(response,1_000_000))
                        .getJSONArray("choices").getJSONObject(0);
                String reason = choice.optString("finish_reason");
                if ("length".equals(reason)) { error = "limit"; return; }
                if (!"stop".equals(reason)) return;
                Object content = choice.getJSONObject("message").get("content");
                if (!(content instanceof String)) return;
                String visible = ((String)content).trim();
                if (visible.length() > 12000) { error = "limit"; return; }
                if (!visible.isEmpty()) answer = visible;
            }
        } catch (Exception e) {
            // A request failure must not leak a prompt or API token through error text.
            error = "network";
        } finally {
            if (active != null) active.disconnect();
            active = null;
        }
    }
}
