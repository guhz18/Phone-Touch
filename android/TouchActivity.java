package com.ghzspark.phonetouch;

import android.app.Activity;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.os.Build;
import android.webkit.*;
import java.io.IOException;

public final class TouchActivity extends Activity {
    private static final String HOME = "https://appassets.androidplatform.net/PhoneTouch.html";
    private static final int PICK = 42;
    private WebView view;
    private Motor motor;
    private ValueCallback<Uri[]> pending;

    /** Only the packaged page can talk to this bounded, foreground-only API. */
    public static final class Motor {
        private final Vibrator vibrator;
        private final boolean present, direct;
        private final AudioAttributes touch = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        private boolean foreground;

        Motor(Vibrator device) {
            vibrator = device;
            present = device != null && device.hasVibrator();
            direct = present && device.hasAmplitudeControl();
        }
        @JavascriptInterface public String mode() {
            return !present ? "preview" : direct ? "direct" : "fallback";
        }
        @JavascriptInterface public synchronized boolean pulse(int ms, int amplitude) {
            if (!present || !foreground || ms <= 0 || amplitude <= 0) return false;
            int value = direct ? Math.min(255, amplitude) : VibrationEffect.DEFAULT_AMPLITUDE;
            try {
                vibrator.vibrate(VibrationEffect.createOneShot(Math.min(120, ms), value), touch);
                return true;
            } catch (RuntimeException unavailable) {
                return false;
            }
        }
        @JavascriptInterface public synchronized boolean wave(String samples, int step) {
            if (!present || !foreground || samples == null || samples.length() > 120
                    || (step != 5 && step != 10)) return false;
            String[] parts = samples.split(",");
            if (parts.length == 0 || parts.length * step > 150) return false;
            long[] durations = new long[parts.length];
            int[] amplitudes = new int[parts.length];
            boolean any = false;
            try {
                for (int i = 0; i < parts.length; i++) {
                    int value = Integer.parseInt(parts[i]);
                    if (value < 0 || value > 255) return false;
                    any |= value != 0;
                    durations[i] = step;
                    amplitudes[i] = direct || value == 0 ? value : VibrationEffect.DEFAULT_AMPLITUDE;
                }
                if (any) {
                    vibrator.vibrate(VibrationEffect.createWaveform(durations, amplitudes, -1), touch);
                } else {
                    stop();
                }
                return true;
            } catch (RuntimeException unavailable) {
                return false;
            }
        }
        @JavascriptInterface public synchronized void stop() {
            if (present) vibrator.cancel();
        }
        synchronized void setForeground(boolean value) {
            foreground = value;
            if (!value) stop();
        }
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setStatusBarColor(0xff101112);
        getWindow().setNavigationBarColor(0xff101112);
        Vibrator v = Build.VERSION.SDK_INT >= 31
            ? getSystemService(VibratorManager.class).getDefaultVibrator()
            : (Vibrator)getSystemService(VIBRATOR_SERVICE);
        motor = new Motor(v);
        view = new WebView(this);
        view.setBackgroundColor(0xff101112);
        view.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView web, WebResourceRequest request) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest request) {
                if (request.isForMainFrame() && HOME.equals(request.getUrl().toString())) {
                    try {
                        return new WebResourceResponse("text/html", "UTF-8",
                            getAssets().open("PhoneTouch.html"));
                    } catch (IOException missing) { /* Return an empty response below. */ }
                }
                return new WebResourceResponse("text/plain", "UTF-8", null);
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView web, ValueCallback<Uri[]> reply,
                                                       FileChooserParams params) {
                if (pending != null) pending.onReceiveValue(null);
                pending = reply;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/png","image/webp","image/jpeg"});
                try {
                    startActivityForResult(pick, PICK);
                } catch (android.content.ActivityNotFoundException ex) {
                    pending.onReceiveValue(null);
                    pending = null;
                }
                return true;
            }
        });
        view.addJavascriptInterface(motor, "PhoneTouchMotor");
        setContentView(view);
        view.loadUrl(HOME);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != PICK || pending == null) return;
        Uri file = result == RESULT_OK && data != null ? data.getData() : null;
        pending.onReceiveValue(file != null && "content".equals(file.getScheme()) ? new Uri[]{file} : null);
        pending = null;
    }
    @Override protected void onResume() {
        super.onResume();
        motor.setForeground(true);
        view.onResume();
    }
    @Override protected void onPause() {
        motor.setForeground(false);
        view.onPause();
        super.onPause();
    }
    @Override public void onBackPressed() {
        view.evaluateJavascript("typeof window.exitPanel === 'function' && window.exitPanel()",
            value -> { if (!"true".equals(value)) finish(); });
    }
    @Override protected void onDestroy() {
        motor.setForeground(false);
        if (pending != null) pending.onReceiveValue(null);
        view.removeJavascriptInterface("PhoneTouchMotor");
        view.destroy();
        super.onDestroy();
    }
}
