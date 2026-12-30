package org.siinghim.marx;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** An offline reader. The network client and credential never enter the WebView. */
public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final int IMPORT = 1, EXPORT = 2;
    private final ExecutorService files = Executors.newSingleThreadExecutor();
    private final ExecutorService api = Executors.newSingleThreadExecutor();
    private WebView reader;
    private WebMessagePort port;
    private String key, exportText;
    private String model = "deepseek-flash";
    private boolean english;
    private DeepSeek pending;

    private String text(String zh, String en) {
        return english ? en : zh;
    }

    @Override @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setFitsSystemWindows(true);
        reader = new WebView(this);
        reader.setBackgroundColor(Color.rgb(248,245,237));
        reader.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        reader.setSaveEnabled(false);
        frame.addView(reader);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }

        WebSettings settings = reader.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setTextZoom(getPreferences(MODE_PRIVATE).getInt("zoom",100));
        reader.setWebChromeClient(new WebChromeClient());
        reader.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (req.isForMainFrame() && req.hasGesture() && "https".equals(uri.getScheme())
                        && uri.getHost() != null && uri.getUserInfo() == null) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException | SecurityException e) {
                        Toast.makeText(MainActivity.this, text("无法打开浏览器","No browser available"), Toast.LENGTH_SHORT).show();
                    }
                }
                return true; // Never navigate this WebView to an external document.
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (port != null || !(ORIGIN+"/").equals(url)) return;
                view.evaluateJavascript("window.readerReady === true", result -> {
                    if (isFinishing() || isDestroyed() || port != null) return;
                    if (!"true".equals(result)) {
                        new AlertDialog.Builder(MainActivity.this)
                            .setMessage("请更新 Android System WebView 或 Chrome 后重试。\nUpdate Android System WebView or Chrome and reopen MARX.")
                            .setPositiveButton(android.R.string.ok, null).show();
                        return;
                    }
                    WebMessagePort[] pair = view.createWebMessageChannel();
                    port = pair[0];
                    port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                        @Override public void onMessage(WebMessagePort source, WebMessage msg) {
                            if (source != port || isFinishing() || isDestroyed()) return;
                            try { receive(new JSONObject(msg.getData())); }
                            catch (JSONException e) { send("failure","network"); }
                        }
                    });
                    view.postWebMessage(new WebMessage("MARX",new WebMessagePort[]{pair[1]}),Uri.parse(ORIGIN));
                });
            }
        });
        try (InputStream html = getAssets().open("index.html")) {
            reader.loadDataWithBaseURL(ORIGIN+"/", read(html,2_000_000), "text/html","UTF-8",ORIGIN+"/");
        } catch (IOException e) {
            Toast.makeText(this,"MARX · 无法打开阅读器 / Reader unavailable",Toast.LENGTH_LONG).show();
            finish();
        }
    }

    @Override public void onBackPressed() { handleBack(); }

    private void handleBack() {
        reader.evaluateJavascript("window.readerBack && window.readerBack()", result -> {
            if ("true".equals(result) || isFinishing() || isDestroyed()) return;
            new AlertDialog.Builder(this)
                .setMessage("退出后普通对话和密钥会清除，已保存的圆桌记录和笔记会保留。\nExit and discard regular chats and the API key? Saved roundtables and notes will remain.")
                .setNegativeButton(android.R.string.cancel,null)
                .setPositiveButton("退出 / Exit",(dialog, which) -> finish()).show();
        });
    }

    private void receive(JSONObject data) throws JSONException {
        english = "en".equals(data.optString("lang"));
        String value = data.optString("value");
        switch (data.getString("type")) {
            case "zoom":
                int zoom = reader.getSettings().getTextZoom() + ("+".equals(value) ? 10 : -10);
                zoom = Math.max(80,Math.min(150,zoom));
                reader.getSettings().setTextZoom(zoom);
                getPreferences(MODE_PRIVATE).edit().putInt("zoom",zoom).apply();
                break;
            case "import": choose(IMPORT, null); break;
            case "export": if (value.length() <= 100000) choose(EXPORT, value); break;
            case "configure": if (pending == null) configure(); break;
            case "forget":
                stopCall();
                key = null;
                send("model","");
                break;
            case "call": startCall(data.getJSONArray("value")); break;
            case "stop": stopCall(); break;
        }
    }

    private void send(String type, String value) {
        if (port == null || isFinishing() || isDestroyed()) return;
        try {
            String json = new JSONObject().put("type",type).put("value",value).toString();
            port.postMessage(new WebMessage(json));
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    private void configure() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = (int)(22*getResources().getDisplayMetrics().density);
        box.setPadding(pad,0,pad,0);
        EditText modelInput = new EditText(this);
        modelInput.setSingleLine();
        modelInput.setHint(text("模型 ID","Model ID"));
        modelInput.setText(model);
        EditText secret = new EditText(this);
        secret.setSingleLine();
        secret.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        secret.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        secret.setSaveEnabled(false);
        secret.setHint(key == null ? "DeepSeek API Key" : text("留空沿用当前密钥","Blank keeps current key"));
        box.addView(modelInput);
        box.addView(secret);
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle(text("配置模型","Set up model"))
            .setMessage(text("仅直连 api.deepseek.com。密钥只保留在本次会话内。切到后台不会立即清除，使用后请清除密钥或退出。",
                    "Only api.deepseek.com is used. The key stays in memory, including in the background. Clear the key or exit when done."))
            .setView(box).setNegativeButton(android.R.string.cancel,null)
            .setPositiveButton(text("使用","Use"),null).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.setOnDismissListener(d -> secret.getText().clear());
        dialog.show();
        secret.requestFocus();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(button -> {
            String id = modelInput.getText().toString().trim();
            String token = secret.getText().toString().trim();
            if (token.isEmpty() && key != null) token = key;
            if (!id.matches("[A-Za-z0-9_.-]{1,100}")) {
                modelInput.setError(text("请填写模型 ID","Enter a model ID"));
                return;
            }
            if (!token.matches("[!-~]{8,512}")) {
                secret.setError(text("请填写有效的 API 密钥","Enter a valid API key"));
                return;
            }
            key = token;
            model = id;
            send("model",model);
            dialog.dismiss();
        });
    }

    private void startCall(JSONArray messages) {
        if (key == null || pending != null) { send("failure","auth"); return; }
        DeepSeek call = new DeepSeek();
        pending = call;
        final String token = key, id = model;
        api.execute(() -> {
            call.complete(token, id, messages);
            runOnUiThread(() -> {
                if (call != pending) return;
                pending = null;
                if (call.answer != null) send("answer",call.answer);
                else send("failure",call.error);
            });
        });
    }

    private void stopCall() {
        if (pending != null) {
            pending.cancel();
            pending = null;
        }
    }

    private void choose(int request, String content) {
        exportText = content;
        Intent picker = new Intent(request == IMPORT ? Intent.ACTION_OPEN_DOCUMENT : Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain");
        if (request == EXPORT) picker.putExtra(Intent.EXTRA_TITLE,"MARX-notes.txt");
        try { startActivityForResult(picker,request); }
        catch (ActivityNotFoundException e) {
            exportText = null;
            send("note",text("未找到文件管理器","File picker unavailable"));
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (request != IMPORT && request != EXPORT) return;
        final String content = exportText;
        exportText = null;
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        final Uri uri = data.getData();
        if (!"content".equals(uri.getScheme())) return;
        files.execute(() -> {
            try {
                if (request == IMPORT) {
                    try (InputStream stream = getContentResolver().openInputStream(uri)) {
                        String imported = read(stream,400004).replaceFirst("^\uFEFF","");
                        runOnUiThread(() -> send("import",imported));
                    }
                } else {
                    if (content == null) throw new IOException();
                    try (OutputStream stream = getContentResolver().openOutputStream(uri,"wt")) {
                        if (stream == null) throw new IOException();
                        stream.write(content.getBytes(StandardCharsets.UTF_8));
                    }
                    runOnUiThread(() -> send("note",text("已导出","Exported")));
                }
            } catch (IOException | RuntimeException e) {
                runOnUiThread(() -> send("note",text("操作失败，请检查文件权限、大小与 UTF-8 编码。","Check permissions, size and UTF-8 encoding.")));
            }
        });
    }

    static String read(InputStream stream, int max) throws IOException {
        if (stream == null) throw new IOException();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int n;
        while ((n = stream.read(buffer)) != -1) {
            if (bytes.size()+n > max) throw new IOException();
            bytes.write(buffer,0,n);
        }
        return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes.toByteArray())).toString();
    }

    @Override protected void onDestroy() {
        stopCall();
        key = exportText = null;
        api.shutdownNow();
        files.shutdown();
        if (port != null) { port.close(); port = null; }
        if (reader != null) {
            if (reader.getParent() != null) ((FrameLayout)reader.getParent()).removeView(reader);
            reader.destroy();
        }
        super.onDestroy();
    }
}
