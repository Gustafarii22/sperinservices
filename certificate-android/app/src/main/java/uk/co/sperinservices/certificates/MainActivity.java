package uk.co.sperinservices.certificates;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.graphics.Matrix;
import android.media.ExifInterface;
import java.io.ByteArrayInputStream;
import android.net.Uri;
import android.content.ClipData;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.Environment;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONObject;
import org.json.JSONArray;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Locale;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public class MainActivity extends Activity {
    private static final String APP_PATH = "/certificates-app";
    private static final String NATIVE_PDF_PATH = "/sperin-native-pdf/226/";
    private static final String BUNDLED_BASE_URL = "https://sperinservices.co.uk" + APP_PATH + "/";
    private static final String APP_URL = BUNDLED_BASE_URL + "?app=1.9.8";
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int BACKUP_IMPORT_REQUEST = 1002;
    private static final int AUDIO_PERMISSION_REQUEST = 2001;
    private static final int NOTIFICATION_PERMISSION_REQUEST = 2002;
    private static final int BT_CONNECT_PERMISSION_REQUEST = 2003;
    private static final int SHEET_CAMERA_REQUEST = 3001;
    private static final int BOARD_CAMERA_REQUEST = 3002;
    private File boardPhotoFile;
    private String boardPhotoToken = "";
    private static final String DOWNLOAD_CHANNEL = "sperin_downloads";

    private WebView webView;
    private ValueCallback<Uri[]> fileChooserCallback;
    private long lastRollingAutoBackup = 0L;
    private SpeechRecognizer speechRecognizer;
    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private String pendingVoiceToken = "";
    private String pendingVoicePrompt = "";
    private volatile Uri mostRecentPdfUri;
    private Uri pendingNotificationUri;
    private String pendingNotificationName;
    private String pendingNotificationMime;
    private Uri pendingSheetPhotoUri;
    private String pendingSheetScanToken = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        createNotificationChannel();

        webView = new WebView(this);
        webView.clearCache(true);
        webView.setBackgroundColor(Color.WHITE);
        // Explicit insets are required with target SDK 35 edge-to-edge enforcement.
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        android.widget.FrameLayout safeContent = new android.widget.FrameLayout(this);
        safeContent.addView(webView, new android.widget.FrameLayout.LayoutParams(
            android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(safeContent);
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(safeContent, (view, insets) -> {
            androidx.core.graphics.Insets safe = insets.getInsets(
                androidx.core.view.WindowInsetsCompat.Type.systemBars()
                | androidx.core.view.WindowInsetsCompat.Type.displayCutout()
                | androidx.core.view.WindowInsetsCompat.Type.ime());
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return androidx.core.view.WindowInsetsCompat.CONSUMED;
        });
        androidx.core.view.ViewCompat.requestApplyInsets(safeContent);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }
        settings.setUserAgentString(settings.getUserAgentString() + " SperinCertificatesAndroid/1.9.0");

        setupVoice();

        webView.addJavascriptInterface(new AndroidBridge(), "Android");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
                fileChooserCallback = filePathCallback;
                Intent intent = fileChooserParams.createIntent();
                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception ex) {
                    fileChooserCallback = null;
                    Toast.makeText(MainActivity.this, "Could not open file picker", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse bundled = bundledCertificateResponse(request == null ? null : request.getUrl());
                return bundled != null ? bundled : super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                String path = uri.getPath();
                boolean isBundledApp =
                        "sperinservices.co.uk".equalsIgnoreCase(host) &&
                        path != null &&
                        (path.equals(APP_PATH) || path.equals(APP_PATH + "/") || path.startsWith(APP_PATH + "/"));
                if (isBundledApp) return false;

                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
            }
        });

        loadBundledIndex();
    }

    private WebResourceResponse bundledCertificateResponse(Uri uri) {
        if (uri == null) return null;
        String host = uri.getHost();
        String path = uri.getPath();
        if (host == null || !"sperinservices.co.uk".equalsIgnoreCase(host) || path == null) return null;

        final String prefix = APP_PATH;
        String relative;
        if (path.startsWith(NATIVE_PDF_PATH)) {
            relative = path.substring(NATIVE_PDF_PATH.length());
            if (!"iet-forms.js".equals(relative) && !"vendor/minor-pdf-font.js".equals(relative)) return null;
        } else if (path.equals(prefix) || path.equals(prefix + "/")) {
            relative = "index.html";
        } else if (path.startsWith(prefix + "/")) {
            relative = path.substring((prefix + "/").length());
        } else return null;

        if (relative.isEmpty()) relative = "index.html";
        if (relative.contains("..") || relative.startsWith("/")) return null;

        String mime = "application/octet-stream";
        if (relative.endsWith(".html")) mime = "text/html";
        else if (relative.endsWith(".css")) mime = "text/css";
        else if ((relative.endsWith(".js") || relative.endsWith(".mjs"))) mime = "application/javascript";
        else if (relative.endsWith(".svg")) mime = "image/svg+xml";
        else if (relative.endsWith(".webmanifest")) mime = "application/manifest+json";

        try {
            return new WebResourceResponse(
                    mime,
                    "UTF-8",
                    getAssets().open("certificates/" + relative)
            );
        } catch (Exception ex) {
            return null;
        }
    }

    private void loadBundledIndex() {
        try {
            String html = readFile(getAssets().open("certificates/index.html"));
            // These versioned URLs sit outside the old certificate app's
            // service-worker scope. Only the signed assets can answer them.
            // Do not change the page origin or its existing storage.
            html = html.replace("src=\"./vendor/minor-pdf-font.js?", "src=\"" + NATIVE_PDF_PATH + "vendor/minor-pdf-font.js?")
                       .replace("src=\"./iet-forms.js?", "src=\"" + NATIVE_PDF_PATH + "iet-forms.js?");
            webView.loadDataWithBaseURL(
                    BUNDLED_BASE_URL,
                    html,
                    "text/html",
                    "UTF-8",
                    APP_URL
            );
        } catch (Exception ex) {
            runOnUiThread(() -> Toast.makeText(
                    MainActivity.this,
                    "Certificate interface could not be opened",
                    Toast.LENGTH_LONG
            ).show());
        }
    }

    private void createNotificationChannel() {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel channel = new NotificationChannel(
                DOWNLOAD_CHANNEL,
                "Certificate downloads",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        channel.setDescription("PDF and certificate file downloads");
        manager.createNotificationChannel(channel);
    }

    private void setupVoice() {
        textToSpeech = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                textToSpeech.setLanguage(Locale.UK);
                textToSpeech.setSpeechRate(0.95f);
                ttsReady = true;
                textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String utteranceId) {}
                    @Override public void onError(String utteranceId) {
                        if ("VOICE_QUESTION".equals(utteranceId)) runOnUiThread(MainActivity.this::startRecognitionNow);
                    }
                    @Override public void onDone(String utteranceId) {
                        if ("VOICE_QUESTION".equals(utteranceId)) runOnUiThread(MainActivity.this::startRecognitionNow);
                    }
                });
            }
        });

        if (SpeechRecognizer.isRecognitionAvailable(this)) {
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
            speechRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onPartialResults(Bundle partialResults) {}
                @Override public void onEvent(int eventType, Bundle params) {}

                @Override public void onError(int error) { sendVoiceResult("", speechError(error)); }

                @Override
                public void onResults(Bundle results) {
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    String answer = matches != null && !matches.isEmpty() ? matches.get(0) : "";
                    sendVoiceResult(answer, answer.isEmpty() ? "Nothing heard" : "");
                }
            });
        }
    }

    private String speechError(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO: return "Microphone audio error";
            case SpeechRecognizer.ERROR_CLIENT: return "Voice recognition stopped";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "Microphone permission is required";
            case SpeechRecognizer.ERROR_NETWORK: return "Voice network error";
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: return "Voice network timeout";
            case SpeechRecognizer.ERROR_NO_MATCH: return "I did not catch that";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "Voice recognizer is busy";
            case SpeechRecognizer.ERROR_SERVER: return "Voice service error";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "No speech heard";
            default: return "Voice recognition error";
        }
    }

    private void startSpeakAndListen(String token, String prompt) {
        pendingVoiceToken = token == null ? "" : token;
        pendingVoicePrompt = prompt == null ? "" : prompt;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, AUDIO_PERMISSION_REQUEST);
            return;
        }
        if (ttsReady && !pendingVoicePrompt.isEmpty()) {
            textToSpeech.stop();
            textToSpeech.speak(pendingVoicePrompt, TextToSpeech.QUEUE_FLUSH, null, "VOICE_QUESTION");
        } else startRecognitionNow();
    }

    private void startRecognitionNow() {
        if (speechRecognizer == null) {
            sendVoiceResult("", "Speech recognition is not available on this phone");
            return;
        }
        try {
            speechRecognizer.cancel();
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-GB");
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "en-GB");
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, false);
            // Give long-form certificate descriptions more breathing room before
            // Android decides the speaker has finished.
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 7000L);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 4500L);
            speechRecognizer.startListening(intent);
        } catch (Exception ex) {
            sendVoiceResult("", ex.getMessage() == null ? "Could not start voice recognition" : ex.getMessage());
        }
    }

    private void sendVoiceResult(String answer, String error) {
        final String token = pendingVoiceToken;
        pendingVoiceToken = "";
        String js = "window.sperinVoiceResult(" + JSONObject.quote(token) + "," +
                JSONObject.quote(answer == null ? "" : answer) + "," +
                JSONObject.quote(error == null ? "" : error) + ");";
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    private void speakOnly(String text) {
        if (ttsReady && text != null && !text.isEmpty()) {
            textToSpeech.stop();
            textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null, "VOICE_ONLY");
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == BT_CONNECT_PERMISSION_REQUEST) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED)
                sendPairedBluetoothDevices();
            else runOnUiThread(() -> {
                if (webView != null) webView.evaluateJavascript(
                    "window.sperinBluetoothDevices?.('[]')", null
                );
            });
            return;
        }
        if (requestCode == AUDIO_PERMISSION_REQUEST) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startSpeakAndListen(pendingVoiceToken, pendingVoicePrompt);
            } else sendVoiceResult("", "Microphone permission was not granted");
        } else if (requestCode == NOTIFICATION_PERMISSION_REQUEST) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED &&
                    pendingNotificationUri != null) {
                showFileNotification(pendingNotificationUri, pendingNotificationName, pendingNotificationMime);
            }
            pendingNotificationUri = null;
            pendingNotificationName = null;
            pendingNotificationMime = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == BOARD_CAMERA_REQUEST) {
            final File photo = boardPhotoFile;
            final String token = boardPhotoToken;
            boardPhotoFile = null; boardPhotoToken = "";
            if (resultCode != RESULT_OK || photo == null) {
                if (photo != null) photo.delete();
                sendBoardPhoto(token, "", "Photo cancelled");
                return;
            }
            new Thread(() -> {
                Bitmap bitmap = null;
                try {
                    if (photo.length() > 20 * 1024 * 1024) throw new IllegalStateException("Photo exceeds 20 MB");
                    byte[] bytes;
                    try (InputStream in = new FileInputStream(photo); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                        byte[] buffer = new byte[8192]; int n;
                        while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
                        bytes = out.toByteArray();
                    }
                    bitmap = decodeSheetBitmap(bytes);
                    if (bitmap == null) throw new IllegalStateException("Could not decode photo");
                    ExifInterface exif = new ExifInterface(new ByteArrayInputStream(bytes));
                    Matrix matrix = new Matrix();
                    int orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                    switch (orientation) {
                        case 2: matrix.setScale(-1, 1); break;
                        case 3: matrix.setRotate(180); break;
                        case 4: matrix.setScale(1, -1); break;
                        case 5: matrix.setRotate(90); matrix.postScale(-1, 1); break;
                        case 6: matrix.setRotate(90); break;
                        case 7: matrix.setRotate(-90); matrix.postScale(-1, 1); break;
                        case 8: matrix.setRotate(-90); break;
                    }
                    if (!matrix.isIdentity()) {
                        Bitmap rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), matrix, true);
                        if (rotated != bitmap) bitmap.recycle();
                        bitmap = rotated;
                    }
                    ByteArrayOutputStream jpeg = new ByteArrayOutputStream();
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 88, jpeg);
                    sendBoardPhoto(token, "data:image/jpeg;base64," + Base64.encodeToString(jpeg.toByteArray(), Base64.NO_WRAP), "");
                } catch (Exception ex) { sendBoardPhoto(token, "", "Could not read photo. Try again or choose from gallery."); }
                finally { if (bitmap != null && !bitmap.isRecycled()) bitmap.recycle(); photo.delete(); }
            }).start();
            return;
        }
        if (requestCode == SHEET_CAMERA_REQUEST) {
            if (resultCode == RESULT_OK && pendingSheetPhotoUri != null) {
                scanSheetUri(pendingSheetScanToken, pendingSheetPhotoUri);
            } else {
                sendSheetScanResult(pendingSheetScanToken, null, "Photo cancelled");
            }
            pendingSheetPhotoUri = null;
            pendingSheetScanToken = "";
            return;
        }
        if (requestCode == BACKUP_IMPORT_REQUEST) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                try {
                    Uri uri = data.getData();
                    InputStream in = getContentResolver().openInputStream(uri);
                    if (in == null) throw new IllegalStateException("Could not open selected backup file");
                    String json = readFile(in);
                    sendBackupResult(json, "");
                } catch (Exception ex) {
                    sendBackupResult("", ex.getMessage() == null ? "Could not read selected backup" : ex.getMessage());
                }
            }
            return;
        }
        if (requestCode == FILE_CHOOSER_REQUEST) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    result = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) result[i] = clip.getItemAt(i).getUri();
                } else {
                    Uri uri = data.getData();
                    if (uri != null) result = new Uri[]{uri};
                }
            }
            if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(result);
            fileChooserCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(window.sperinHandleBack ? window.sperinHandleBack() : false)",
                value -> {
                    if ("true".equals(value)) return;
                    if (webView.canGoBack()) webView.goBack();
                    else MainActivity.super.onBackPressed();
                }
        );
    }

    private void sendPairedBluetoothDevices() {
        JSONArray paired = new JSONArray();
        try {
            BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
            if (adapter != null && adapter.isEnabled()) {
                for (BluetoothDevice device : adapter.getBondedDevices()) {
                    JSONObject entry = new JSONObject();
                    entry.put("name", device.getName() == null ? "Unnamed Bluetooth device" : device.getName());
                    entry.put("address", device.getAddress());
                    paired.put(entry);
                }
            }
        } catch (SecurityException e) {
            android.util.Log.w("SperinCertificates", "Bluetooth permission missing", e);
        } catch (Exception e) {
            android.util.Log.w("SperinCertificates", "Unable to list paired Bluetooth devices", e);
        }
        final String data = paired.toString();
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(
                "window.sperinBluetoothDevices?.(" + JSONObject.quote(data) + ")", null
            );
        });
    }


    private void sendSerialData(String address, String text, String error) {
        final String js = "window.sperinBluetoothSerialResult?.(" + JSONObject.quote(address) +
          "," + JSONObject.quote(text == null ? "" : text) + "," +
          JSONObject.quote(error == null ? "" : error) + ")";
        runOnUiThread(() -> { if (webView != null) webView.evaluateJavascript(js, null); });
    }

    private void readPairedSerialInstrument(String address) {
        if (address == null || !address.matches("(?i)^[0-9a-f]{2}(:[0-9a-f]{2}){5}$")) {
            sendSerialData("", "", "Select a valid paired instrument."); return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            sendSerialData(address, "", "Grant Nearby Devices permission from Paired Devices first."); return;
        }
        new Thread(() -> {
            BluetoothSocket socket = null;
            try {
                BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
                if (adapter == null || !adapter.isEnabled()) {
                    sendSerialData(address, "", "Bluetooth is switched off."); return;
                }
                BluetoothDevice target = null;
                for (BluetoothDevice paired : adapter.getBondedDevices()) {
                    if (address.equalsIgnoreCase(paired.getAddress())) { target = paired; break; }
                }
                if (target == null) { sendSerialData(address, "", "Tester must be paired in Android Bluetooth settings."); return; }
                socket = target.createRfcommSocketToServiceRecord(
                    UUID.fromString("00001101-0000-1000-8000-00805F9B34FB"));
                final BluetoothSocket timeoutSocket = socket;
                android.os.Handler handler = new android.os.Handler(getMainLooper());
                Runnable timeout = () -> { try { timeoutSocket.close(); } catch (Exception ignored) {} };
                handler.postDelayed(timeout, 14000);
                socket.connect(); // Connection may fail unless the tester supports Classic RFCOMM SPP.
                InputStream stream = socket.getInputStream();
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                long until = System.currentTimeMillis() + 7500L;
                byte[] block = new byte[2048];
                while (System.currentTimeMillis() < until && bytes.size() < 64000) {
                    if (stream.available() > 0) {
                        int n = stream.read(block, 0, Math.min(block.length, 64000-bytes.size()));
                        if (n < 0) break;
                        if (n > 0) { bytes.write(block, 0, n); until = System.currentTimeMillis()+1200L; }
                    } else Thread.sleep(120L);
                }
                handler.removeCallbacks(timeout);
                if (bytes.size() == 0) {
                    sendSerialData(address, "", "Connected, but no result data was transmitted. Start export on tester or use its documented file export."); return;
                }
                String txt = new String(bytes.toByteArray(), StandardCharsets.UTF_8);
                if (txt.indexOf((char)0xFFFD) >= 0 || txt.indexOf((char)0) >= 0 || !txt.matches("(?s).*[,;\\t].*")) {
                    sendSerialData(address, "", "Instrument returned an unknown/binary protocol. No readings were imported."); return;
                }
                sendSerialData(address, txt, "");
            } catch (SecurityException denied) {
                sendSerialData(address, "", "Bluetooth access was not granted.");
            } catch (Exception error) {
                sendSerialData(address, "", "Could not read SPP data. This tester may require proprietary Bluetooth software or a different transfer method.");
            } finally {
                if (socket != null) try { socket.close(); } catch (Exception ignored) {}
            }
        }, "sperin-instrument-spp").start();
    }

    private void openBackupImportPicker() {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/json");
            intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/json", "text/plain", "application/octet-stream"});
            startActivityForResult(intent, BACKUP_IMPORT_REQUEST);
        } catch (Exception ex) {
            sendBackupResult("", ex.getMessage() == null ? "Could not open backup file picker" : ex.getMessage());
        }
    }

    private String safeName(String name, String fallback) {
        String value = name == null ? fallback : name.replaceAll("[\\/:*?\"<>|]+", "-").trim();
        return value.isEmpty() ? fallback : value;
    }


    // Emergency Chamberlain forensic recovery code was intentionally removed in v1.7.9.
    // Normal rolling backups and explicit import/restore now handle recovery safely.

    private Uri saveBytes(byte[] bytes, String requestedName, String mime, boolean notify) {
        final String fileName = safeName(requestedName, "Sperin-Certificate.pdf");
        try {
            Uri uri;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, mime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Sperin Certificates");
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("Could not create Downloads file");
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    if (out == null) throw new IllegalStateException("Could not open Downloads file");
                    out.write(bytes);
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(uri, values, null, null);
            } else {
                File dir = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Sperin Certificates");
                if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("Could not create Downloads folder");
                File file = new File(dir, fileName);
                try (OutputStream out = new FileOutputStream(file)) { out.write(bytes); }
                uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", file);
            }
            Uri finalUri = uri;
            runOnUiThread(() -> Toast.makeText(MainActivity.this, fileName + " saved", Toast.LENGTH_LONG).show());
            if (notify) requestFileNotification(uri, fileName, mime);
            return finalUri;
        } catch (Exception ex) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, "Save failed: " + ex.getMessage(), Toast.LENGTH_LONG).show());
            return null;
        }
    }

    private void requestFileNotification(Uri uri, String fileName, String mime) {
        if (uri == null) return;
        if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            pendingNotificationUri = uri;
            pendingNotificationName = fileName;
            pendingNotificationMime = mime;
            runOnUiThread(() -> requestPermissions(
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    NOTIFICATION_PERMISSION_REQUEST
            ));
            return;
        }
        showFileNotification(uri, fileName, mime);
    }

    private void showFileNotification(Uri uri, String fileName, String mime) {
        try {
            Intent openIntent = new Intent(Intent.ACTION_VIEW);
            openIntent.setDataAndType(uri, mime);
            openIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            PendingIntent openPending = PendingIntent.getActivity(
                    this,
                    (int) (System.currentTimeMillis() & 0xfffffff),
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            Notification notification = new Notification.Builder(this, DOWNLOAD_CHANNEL)
                    .setSmallIcon(R.drawable.ic_launcher)
                    .setContentTitle("PDF ready")
                    .setContentText(fileName + " — tap to open")
                    .setAutoCancel(true)
                    .setContentIntent(openPending)
                    .addAction(new Notification.Action.Builder(null, "Open PDF", openPending).build())
                    .build();
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            manager.notify((int) (System.currentTimeMillis() & 0x7fffffff), notification);
        } catch (Exception ex) {
            runOnUiThread(() -> Toast.makeText(this, "PDF saved to Downloads", Toast.LENGTH_LONG).show());
        }
    }

    private File backupDir() {
        File dir = new File(getFilesDir(), "backups");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private void writeInternalBackup(String content) throws Exception {
        File file = new File(backupDir(), "latest.json");
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(content.getBytes(StandardCharsets.UTF_8));
        }
    }

    private void writeAutoBackup(String content) throws Exception {
        File dir = backupDir();
        File latest = new File(dir, "auto-latest.json");
        try (OutputStream out = new FileOutputStream(latest)) {
            out.write(content.getBytes(StandardCharsets.UTF_8));
        }

        long now = System.currentTimeMillis();
        if (lastRollingAutoBackup == 0L || now - lastRollingAutoBackup >= 5L * 60L * 1000L) {
            File rolling = new File(dir, "autosave-" + now + ".json");
            try (OutputStream out = new FileOutputStream(rolling)) {
                out.write(content.getBytes(StandardCharsets.UTF_8));
            }
            lastRollingAutoBackup = now;
            File[] history = dir.listFiles((d, name) -> name.startsWith("autosave-") && name.endsWith(".json"));
            if (history != null && history.length > 12) {
                Arrays.sort(history, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
                for (int i = 0; i < history.length - 12; i++) history[i].delete();
            }
        }
    }

    private void writeRecoverySnapshot(String content, String requestedName) throws Exception {
        File dir = backupDir();
        File file = new File(dir, safeName(requestedName, "pre-restore-" + System.currentTimeMillis() + ".json"));
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(content.getBytes(StandardCharsets.UTF_8));
        }
        File[] history = dir.listFiles((d, name) -> name.startsWith("pre-restore-") && name.endsWith(".json"));
        if (history != null && history.length > 12) {
            java.util.Arrays.sort(history, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
            for (int i = 0; i < history.length - 12; i++) history[i].delete();
        }
    }

    private String readFile(InputStream input) throws Exception {
        try (InputStream in = input; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }

    private String readLatestBackup() throws Exception {
        File manual = new File(backupDir(), "latest.json");
        File automatic = new File(backupDir(), "auto-latest.json");
        File newest = null;
        if (manual.exists()) newest = manual;
        if (automatic.exists() && (newest == null || automatic.lastModified() > newest.lastModified())) newest = automatic;
        if (newest != null) return readFile(new FileInputStream(newest));

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            String[] projection = {
                    MediaStore.Downloads._ID,
                    MediaStore.Downloads.DISPLAY_NAME,
                    MediaStore.Downloads.DATE_MODIFIED
            };
            String selection = MediaStore.Downloads.DISPLAY_NAME + " LIKE ?";
            String[] args = new String[]{"sperin-certificates-backup-%"};
            try (Cursor cursor = getContentResolver().query(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                    projection,
                    selection,
                    args,
                    MediaStore.Downloads.DATE_MODIFIED + " DESC"
            )) {
                if (cursor != null && cursor.moveToFirst()) {
                    long id = cursor.getLong(cursor.getColumnIndexOrThrow(MediaStore.Downloads._ID));
                    Uri uri = ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, id);
                    InputStream in = getContentResolver().openInputStream(uri);
                    if (in != null) {
                        String json = readFile(in);
                        writeInternalBackup(json);
                        return json;
                    }
                }
            }
        }
        throw new IllegalStateException("No Sperin Certificates backup was found");
    }

    private void sendBackupResult(String json, String error) {
        String js = "window.sperinRestoreBackup(" +
                JSONObject.quote(json == null ? "" : json) + "," +
                JSONObject.quote(error == null ? "" : error) + ");";
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    private void shareBackupFile(String content, String requestedName) {
        try {
            File file = new File(getCacheDir(), safeName(requestedName, "sperin-certificates-backup.json"));
            try (OutputStream out = new FileOutputStream(file)) {
                out.write(content.getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", file);
            Intent share = new Intent(Intent.ACTION_SEND);
            share.setType("application/json");
            share.putExtra(Intent.EXTRA_STREAM, uri);
            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(share, "Share certificate backup"));
        } catch (Exception ex) {
            Toast.makeText(this, "Could not share backup: " + ex.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void printCurrentPage() {
        PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
        PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter("Sperin Certificate");
        printManager.print("Sperin Certificate", adapter, null);
    }

    private Bitmap decodeSheetBitmap(byte[] bytes) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        int max = Math.max(bounds.outWidth, bounds.outHeight);
        int sample = 1;
        while (max / sample > 2600) sample *= 2;
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = Math.max(1, sample);
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
    }

    private void scanSheetUri(String token, Uri uri) {
        try {
            InputStream in = getContentResolver().openInputStream(uri);
            if (in == null) throw new IllegalStateException("Could not open photo");
            byte[] bytes;
            try (InputStream input = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int n;
                while ((n = input.read(buffer)) > 0) out.write(buffer, 0, n);
                bytes = out.toByteArray();
            }
            Bitmap bitmap = decodeSheetBitmap(bytes);
            if (bitmap == null) throw new IllegalStateException("Could not decode photo");
            scanSheetBitmap(token, bitmap);
        } catch (Exception ex) {
            sendSheetScanResult(token, null, ex.getMessage() == null ? "Could not read photo" : ex.getMessage());
        }
    }

    // Consumer units have tiny protective-device markings. Read the full
    // photograph and three overlapping, enlarged strips; map each result back
    // to original photo coordinates before merging device labels.
    private void appendBoardText(
            com.google.mlkit.vision.text.Text result, JSONArray lines,
            StringBuilder words, java.util.HashSet<String> seen,
            int cropX, int cropY, int scale) throws org.json.JSONException {
        for (Text.TextBlock block : result.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                Rect b = line.getBoundingBox();
                if (b == null) continue;
                String value = line.getText();
                int left = cropX + Math.round(b.left / (float) scale);
                int top = cropY + Math.round(b.top / (float) scale);
                int right = cropX + Math.round(b.right / (float) scale);
                int bottom = cropY + Math.round(b.bottom / (float) scale);
                int midx = (left + right) / 2, midy = (top + bottom) / 2;
                String key = value.toLowerCase(java.util.Locale.UK).trim() + ":" +
                        (midx / 22) + ":" + (midy / 28);
                if (!seen.add(key)) continue;
                JSONObject row = new JSONObject();
                row.put("text", value);
                row.put("left", left);
                row.put("top", top);
                row.put("right", right);
                row.put("bottom", bottom);
                lines.put(row);
                words.append(value).append("\n");
            }
        }
    }

    private void readBoardStrip(
            String token, Bitmap full, TextRecognizer recognizer,
            JSONObject payload, JSONArray lines, StringBuilder words,
            java.util.HashSet<String> seen, int pass) {
        if (pass >= 3) {
            try {
                payload.put("lines", lines);
                payload.put("fullText", words.toString());
                sendSheetScanResult(token, payload, "");
            } catch (Exception ex) {
                sendSheetScanResult(token, null, "Could not finish photo reading");
            } finally {
                recognizer.close();
                if (!full.isRecycled()) full.recycle();
            }
            return;
        }
        int width=full.getWidth(), height=full.getHeight();
        int startX = pass==0 ? 0 : pass==1 ? Math.round(width * .30f) : Math.round(width * .60f);
        int endX = pass==0 ? Math.round(width * .45f) : pass==1 ? Math.round(width * .75f) : width;
        int startY=Math.round(height * .27f), endY=Math.round(height * .70f);
        Bitmap crop=null, enlarged=null;
        try {
            crop=Bitmap.createBitmap(full,startX,startY,
                    Math.max(1,endX-startX),Math.max(1,endY-startY));
            enlarged=Bitmap.createScaledBitmap(crop,crop.getWidth()*2,crop.getHeight()*2,true);
            if (enlarged != crop) crop.recycle();
            final Bitmap processed=enlarged;
            final int offsetX=startX,offsetY=startY;
            recognizer.process(InputImage.fromBitmap(processed,0))
                    .addOnSuccessListener(result -> {
                        try { appendBoardText(result,lines,words,seen,offsetX,offsetY,2); }
                        catch(Exception ignored) { /* Preserve full photo OCR if crop failed. */ }
                        if (!processed.isRecycled()) processed.recycle();
                        readBoardStrip(token,full,recognizer,payload,lines,words,seen,pass+1);
                    }).addOnFailureListener(ex -> {
                        if (!processed.isRecycled()) processed.recycle();
                        readBoardStrip(token,full,recognizer,payload,lines,words,seen,pass+1);
                    });
        } catch (Exception ex) {
            if (enlarged!=null && !enlarged.isRecycled()) enlarged.recycle();
            if (crop!=null && !crop.isRecycled()) crop.recycle();
            readBoardStrip(token,full,recognizer,payload,lines,words,seen,pass+1);
        }
    }

    private void scanConsumerBoardBitmap(String token, Bitmap bitmap) {
        final TextRecognizer recognizer=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        try {
            recognizer.process(InputImage.fromBitmap(bitmap,0))
                    .addOnSuccessListener(result -> {
                        try {
                            JSONObject payload=new JSONObject();
                            payload.put("width",bitmap.getWidth());
                            payload.put("height",bitmap.getHeight());
                            JSONArray lines=new JSONArray();
                            StringBuilder fullText=new StringBuilder();
                            java.util.HashSet<String> seen=new java.util.HashSet<>();
                            appendBoardText(result,lines,fullText,seen,0,0,1);
                            readBoardStrip(token,bitmap,recognizer,payload,lines,fullText,seen,0);
                        } catch(Exception ex) {
                            recognizer.close();
                            if (!bitmap.isRecycled()) bitmap.recycle();
                            sendSheetScanResult(token,null,"Could not read device markings");
                        }
                    }).addOnFailureListener(ex -> {
                        recognizer.close();
                        if (!bitmap.isRecycled()) bitmap.recycle();
                        sendSheetScanResult(token,null,"Could not read photograph");
                    });
        } catch (Exception ex) {
            recognizer.close();
            if (!bitmap.isRecycled()) bitmap.recycle();
            sendSheetScanResult(token,null,"Could not read photograph");
        }
    }

    private void scanSheetBitmap(String token, Bitmap bitmap) {
        if(token != null && token.startsWith("board-ocr-")) {
            scanConsumerBoardBitmap(token,bitmap);
            return;
        }
        try {
            InputImage image = InputImage.fromBitmap(bitmap, 0);
            TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            recognizer.process(image)
                    .addOnSuccessListener(result -> {
                        try {
                            JSONObject payload = new JSONObject();
                            payload.put("fullText", result.getText());
                            payload.put("width", bitmap.getWidth());
                            payload.put("height", bitmap.getHeight());
                            JSONArray lines = new JSONArray();
                            for (Text.TextBlock block : result.getTextBlocks()) {
                                for (Text.Line line : block.getLines()) {
                                    JSONObject row = new JSONObject();
                                    row.put("text", line.getText());
                                    Rect box = line.getBoundingBox();
                                    if (box != null) {
                                        row.put("left", box.left);
                                        row.put("top", box.top);
                                        row.put("right", box.right);
                                        row.put("bottom", box.bottom);
                                    }
                                    lines.put(row);
                                }
                            }
                            payload.put("lines", lines);
                            sendSheetScanResult(token, payload, "");
                        } catch (Exception ex) {
                            sendSheetScanResult(token, null, "Could not package recognised text");
                        } finally {
                            recognizer.close();
                            bitmap.recycle();
                        }
                    })
                    .addOnFailureListener(ex -> {
                        recognizer.close();
                        bitmap.recycle();
                        sendSheetScanResult(token, null, ex.getMessage() == null ? "Text recognition failed" : ex.getMessage());
                    });
        } catch (Exception ex) {
            if (!bitmap.isRecycled()) bitmap.recycle();
            sendSheetScanResult(token, null, ex.getMessage() == null ? "Text recognition failed" : ex.getMessage());
        }
    }

    private void sendSheetScanResult(String token, JSONObject payload, String error) {
        String json = payload == null ? "" : payload.toString();
        // Consumer-unit OCR and completed-site-sheet OCR share the ML Kit engine
        // but have different JavaScript receivers. Route by the originating token.
        String callback = token != null && token.startsWith("board-ocr-")
                ? "window.SperinConsumerScan?.ocrResult"
                : "window.sperinSheetScanResult";
        String js = callback + "(" +
                JSONObject.quote(token == null ? "" : token) + "," +
                JSONObject.quote(json) + "," +
                JSONObject.quote(error == null ? "" : error) + ");";
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    private void captureAndScanSheetNative(String token) {
        try {
            File photo = new File(getCacheDir(), "site-sheet-" + System.currentTimeMillis() + ".jpg");
            Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", photo);
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, uri);
            intent.setClipData(ClipData.newRawUri("Sperin Site Sheet", uri));
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            pendingSheetPhotoUri = uri;
            pendingSheetScanToken = token == null ? "" : token;
            startActivityForResult(intent, SHEET_CAMERA_REQUEST);
        } catch (Exception ex) {
            pendingSheetPhotoUri = null;
            pendingSheetScanToken = "";
            sendSheetScanResult(token, null, ex.getMessage() == null ? "Could not open camera" : ex.getMessage());
        }
    }

    @Override
    protected void onDestroy() {
        if (speechRecognizer != null) {
            speechRecognizer.cancel();
            speechRecognizer.destroy();
        }
        if (textToSpeech != null) {
            textToSpeech.stop();
            textToSpeech.shutdown();
        }
        super.onDestroy();
    }

    private void sendBoardPhoto(String token, String data, String error) {
        String js = "window.sperinBoardPhotoResult(" + JSONObject.quote(token) + "," + JSONObject.quote(data) + "," + JSONObject.quote(error) + ");";
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    public class AndroidBridge {
        @JavascriptInterface
        public void captureBoardPhoto(String token) {
            runOnUiThread(() -> {
                try {
                    if (boardPhotoFile != null) { sendBoardPhoto(token, "", "A camera capture is already open"); return; }
                    boardPhotoFile = File.createTempFile("consumer-unit-", ".jpg", getCacheDir());
                    boardPhotoToken = token;
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", boardPhotoFile);
                    Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    intent.putExtra(MediaStore.EXTRA_OUTPUT, uri);
                    intent.setClipData(ClipData.newRawUri("Consumer unit photo", uri));
                    intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(intent, BOARD_CAMERA_REQUEST);
                } catch (Exception ex) {
                    if (boardPhotoFile != null) boardPhotoFile.delete();
                    boardPhotoFile = null; boardPhotoToken = "";
                    sendBoardPhoto(token, "", "Camera unavailable. Choose an existing gallery photo.");
                }
            });
        }

        @JavascriptInterface
        public void openInstrumentBluetoothSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS));
                } catch (Exception ex) {
                    Toast.makeText(MainActivity.this, "Bluetooth settings are unavailable", Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public void listPairedInstruments() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> requestPermissions(
                    new String[]{Manifest.permission.BLUETOOTH_CONNECT}, BT_CONNECT_PERMISSION_REQUEST
                ));
                return;
            }
            sendPairedBluetoothDevices();
        }

        @JavascriptInterface
        public void readInstrumentSerial(String pairedAddress) {
            readPairedSerialInstrument(pairedAddress);
        }

        @JavascriptInterface
        public void setCertificateOrientation(String orientation) {
            final boolean landscape = "landscape".equals(orientation);
            runOnUiThread(() -> {
                try {
                    setRequestedOrientation(landscape
                        ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                        : ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
                } catch (Exception ex) {
                    android.util.Log.w("SperinCertificates", "Could not change orientation", ex);
                }
            });
        }

        @JavascriptInterface
        public boolean savePdfBase64(String dataUri, String fileName) {
            try {
                if(dataUri==null || dataUri.length()>34000000) return false;
                int comma=dataUri.indexOf(',');
                String payload=comma>=0 ? dataUri.substring(comma+1) : dataUri;
                byte[] pdf=Base64.decode(payload,Base64.DEFAULT);
                if(pdf.length<8 || pdf.length>25000000 ||
                    pdf[0]!='%' || pdf[1]!='P' || pdf[2]!='D' || pdf[3]!='F' || pdf[4]!='-')
                    throw new IllegalArgumentException("The generated PDF is invalid");
                // Downloads remains the permanent customer-facing file.
                Uri downloadUri=saveBytes(pdf,fileName,"application/pdf",true);
                if(downloadUri==null)return false;
                // A private cache copy avoids Samsung MediaStore resolver/ownership
                // handoff issues when launching the built-in PDF preview.
                // It is temporary and never replaces the exported Downloads copy.
                try {
                    File preview=new File(getCacheDir(),"sperin-latest-preview.pdf");
                    File staging=new File(getCacheDir(),"sperin-latest-preview.tmp");
                    try(FileOutputStream out=new FileOutputStream(staging)){out.write(pdf);out.getFD().sync();}
                    if(!staging.renameTo(preview))throw new java.io.IOException("Could not refresh preview cache");
                    mostRecentPdfUri=FileProvider.getUriForFile(MainActivity.this,
                        getPackageName()+".fileprovider",preview);
                }catch(Exception cacheError){
                    android.util.Log.w("SperinCertificates","Private PDF preview cache unavailable; using Downloads",cacheError);
                    mostRecentPdfUri=downloadUri;
                }
                return true;
            }catch(Exception ex){
                android.util.Log.e("SperinCertificates","PDF save failed",ex);
                runOnUiThread(() -> Toast.makeText(MainActivity.this,
                    "PDF save failed: "+ex.getMessage(),Toast.LENGTH_LONG).show());
                return false;
            }
        }

        @JavascriptInterface
        public boolean openLatestPdf() {
            final Uri uri=mostRecentPdfUri;
            if(uri==null)return false;
            // Check the actual PDF bytes are accessible before telling the web
            // button that opening succeeded. Fail visibly if the Uri has expired.
            try(ParcelFileDescriptor probe=getContentResolver().openFileDescriptor(uri,"r")){
                if(probe==null || probe.getStatSize()==0)return false;
            }catch(Exception error){
                android.util.Log.w("SperinCertificates","PDF preview URI inaccessible",error);
                return false;
            }
            runOnUiThread(() -> {
                try {
                    Intent intent=new Intent(MainActivity.this,PdfPreviewActivity.class);
                    intent.setDataAndType(uri,"application/pdf");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(intent);
                }catch(Exception ex){
                    android.util.Log.e("SperinCertificates","Could not start PDF viewer",ex);
                    Toast.makeText(MainActivity.this,
                        "Could not open PDF: "+ex.getMessage(),Toast.LENGTH_LONG).show();
                }
            });
            return true;
        }

        @JavascriptInterface
        public boolean saveArchiveBase64(String dataUri, String fileName) {
            try {
                final String prefix = "data:application/zip;base64,";
                if (dataUri == null || !dataUri.startsWith(prefix)) return false;
                String encoded = dataUri.substring(prefix.length());
                if (encoded.length() > 24000000) return false;
                byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
                if (bytes.length < 22 || bytes.length > 18000000 ||
                    bytes[0] != 0x50 || bytes[1] != 0x4b || bytes[2] != 0x03 || bytes[3] != 0x04) return false;
                Uri uri = saveBytes(bytes, fileName, "application/zip", true);
                return uri != null;
            } catch (Exception ex) {
                android.util.Log.w("SperinCertificates", "ZIP handover save failed", ex);
                return false;
            }
        }

        @JavascriptInterface
        public void saveTextFile(String content, String fileName, String mime) {
            saveBytes(content.getBytes(StandardCharsets.UTF_8), fileName, mime == null ? "text/plain" : mime, false);
        }

        @JavascriptInterface
        public boolean saveBackup(String content, String fileName) {
            try {
                writeInternalBackup(content);
                Uri uri = saveBytes(content.getBytes(StandardCharsets.UTF_8), fileName, "application/json", false);
                if (uri == null) return false;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Backup saved", Toast.LENGTH_LONG).show());
                return true;
            } catch (Exception ex) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Backup failed: " + ex.getMessage(), Toast.LENGTH_LONG).show());
                return false;
            }
        }

        @JavascriptInterface
        public void saveAutoBackup(String content) {
            try { writeAutoBackup(content); }
            catch (Exception ex) { android.util.Log.w("SperinCertificates", "Auto backup failed", ex); }
        }

        @JavascriptInterface
        public void importBackupFile() {
            runOnUiThread(MainActivity.this::openBackupImportPicker);
        }

        @JavascriptInterface
        public void restoreLatestBackup() {
            new Thread(() -> {
                try { sendBackupResult(readLatestBackup(), ""); }
                catch (Exception ex) { sendBackupResult("", ex.getMessage()); }
            }).start();
        }

        @JavascriptInterface
        public void saveRecoverySnapshot(String content, String fileName) {
            try { writeRecoverySnapshot(content, fileName); }
            catch (Exception ex) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Recovery snapshot failed: " + ex.getMessage(), Toast.LENGTH_LONG).show());
            }
        }

        @JavascriptInterface
        public void shareBackup(String content, String fileName) {
            runOnUiThread(() -> shareBackupFile(content, fileName));
        }

        @JavascriptInterface
        public boolean printPdfBase64(String dataUri, int pageCount, boolean landscape) {
            try {
                if (dataUri == null || dataUri.length() > 34000000 || pageCount < 1 || pageCount > 500)
                    return false;
                int comma = dataUri.indexOf(',');
                if (comma < 0 || comma > 128 || !dataUri.substring(0, comma).startsWith("data:application/pdf;")
                    || !dataUri.substring(0, comma).endsWith(";base64")) return false;
                byte[] bytes = Base64.decode(dataUri.substring(comma + 1), Base64.DEFAULT);
                if (bytes.length < 8 || bytes.length > 25000000 || bytes[0] != '%' || bytes[1] != 'P'
                    || bytes[2] != 'D' || bytes[3] != 'F' || bytes[4] != '-') return false;
                runOnUiThread(() -> {
                    try {
                        CertificatePdfPrinter.print(MainActivity.this, bytes, pageCount, landscape);
                    } catch (Exception error) {
                        Toast.makeText(MainActivity.this, "Could not print PDF: " + error.getMessage(),
                            Toast.LENGTH_LONG).show();
                    }
                });
                return true;
            } catch (Exception error) {
                android.util.Log.w("SperinCertificates", "Could not prepare certificate PDF for printing", error);
                return false;
            }
        }

        // Legacy fallback for old web code; the new Print button uses the vector PDF.
        @JavascriptInterface
        public void printPage() {
            runOnUiThread(MainActivity.this::printCurrentPage);
        }

        @JavascriptInterface
        public void captureAndScanSheet(String token) {
            runOnUiThread(() -> captureAndScanSheetNative(token));
        }

        @JavascriptInterface
        public void scanSheetImageBase64(String token, String dataUri) {
            try {
                int comma = dataUri == null ? -1 : dataUri.indexOf(',');
                String payload = comma >= 0 ? dataUri.substring(comma + 1) : dataUri;
                byte[] bytes = Base64.decode(payload, Base64.DEFAULT);
                Bitmap bitmap = decodeSheetBitmap(bytes);
                if (bitmap == null) throw new IllegalStateException("Could not decode photo");
                scanSheetBitmap(token, bitmap);
            } catch (Exception ex) {
                sendSheetScanResult(token, null, ex.getMessage() == null ? "Could not read photo" : ex.getMessage());
            }
        }

        @JavascriptInterface
        public void listen(String token) {
            runOnUiThread(() -> {
                pendingVoiceToken = token == null ? "" : token;
                pendingVoicePrompt = "";
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                        checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, AUDIO_PERMISSION_REQUEST);
                } else startRecognitionNow();
            });
        }

        @JavascriptInterface
        public void speakAndListen(String token, String prompt) {
            runOnUiThread(() -> startSpeakAndListen(token, prompt));
        }

        @JavascriptInterface
        public void speak(String text) {
            runOnUiThread(() -> speakOnly(text));
        }

        @JavascriptInterface
        public void stopVoice() {
            runOnUiThread(() -> {
                if (speechRecognizer != null) speechRecognizer.cancel();
                if (textToSpeech != null) textToSpeech.stop();
            });
        }
    }
}
