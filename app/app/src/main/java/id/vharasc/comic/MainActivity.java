package id.vharasc.comic;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/**
 * VharComic 1.1-prototype: WebView yang memuat UI lokal dari assets
 * (file:///android_asset/app/index.html) dan memanggil API
 * https://api.vharasc.dev/api/apps_v2 (lapisan komik untuk VharComic,
 * cermin apps_v1 untuk VharAnime).
 *
 * Detail penting: fetch dari halaman file:// ke https hanya jalan karena
 * setAllowUniversalAccessFromFileURLs(true) — tanpa ini, permintaan
 * diblokir kebijakan same-origin dan gagal diam-diam.
 */
public class MainActivity extends Activity {

    private static final String HOME_URL = "file:///android_asset/app/index.html";
    private static final String PREFS_NAME = "vharcomic_prefs";

    private WebView webView;
    private FrameLayout fullscreenContainer;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;

    /** Jembatan JS -> native: penyimpanan key/pengaturan di SharedPreferences
     *  (lebih andal daripada localStorage untuk origin file://) + buka link eksternal. */
    public static class JsBridge {
        private final Context context;

        JsBridge(Context context) {
            this.context = context.getApplicationContext();
        }

        @JavascriptInterface
        public String getString(String key, String def) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String v = prefs.getString(key, null);
            return v != null ? v : def;
        }

        @JavascriptInterface
        public void setString(String key, String value) {
            context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit().putString(key, value).apply();
        }

        @JavascriptInterface
        public void removeString(String key) {
            context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit().remove(key).apply();
        }

        @JavascriptInterface
        public void openExternal(String url) {
            if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
                return;
            }
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                context.startActivity(intent);
            } catch (ActivityNotFoundException e) {
                // Tidak ada browser: diam saja, WebView tidak bisa toast dari thread ini.
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        webView = findViewById(R.id.webview);
        fullscreenContainer = findViewById(R.id.fullscreen_container);
        webView.setBackgroundColor(0xFF050505);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        // Izinkan halaman file:// memanggil API https (bypass same-origin)
        // dan mengakses file lokal lainnya.
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            // Thumbnail/embed http diizinkan (beberapa CDN sumber masih http).
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
        // Video embed boleh autoplay setelah dipilih (tanpa gestur tambahan).
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }

        webView.addJavascriptInterface(new JsBridge(this), "VharApp");

        // v1.8: matikan menu long-press bawaan WebView. Tahan kartu memunculkan
        // popup berisi teks link + URL file:///android_asset/... — pencegahan
        // contextmenu di JS + user-select di CSS tidak menjangkau menu native
        // ini, jadi dimatikan di sini (semua long-press ditelan).
        webView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Navigasi frame utama ke http(s) = link eksternal (download, situs API):
                // buka di browser. Iframe embed (bukan main frame) tetap di WebView.
                if (request.isForMainFrame()) {
                    String scheme = request.getUrl().getScheme();
                    if ("http".equals(scheme) || "https".equals(scheme)) {
                        openExternal(request.getUrl().toString());
                        return true;
                    }
                }
                return false;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                // Fullscreen video HTML5 (dari iframe player).
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
                fullscreenContainer.setVisibility(View.VISIBLE);
                webView.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                hideCustomView();
            }
        });

        if (savedInstanceState == null) {
            webView.loadUrl(HOME_URL);
        }
    }

    private void hideCustomView() {
        if (customView == null) {
            return;
        }
        fullscreenContainer.removeView(customView);
        fullscreenContainer.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
        customView = null;
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
    }

    private void openExternal(String url) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Tidak ada browser ditemukan", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onBackPressed() {
        if (customView != null) {
            hideCustomView();
        } else if (webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    protected void onRestoreInstanceState(Bundle savedInstanceState) {
        super.onRestoreInstanceState(savedInstanceState);
        webView.restoreState(savedInstanceState);
    }
}
