package app.zenpa.android;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private Insets safeArea = Insets.NONE;
    private boolean keyboardVisible;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(MonthWidgetPlugin.class);
        registerPlugin(NativeExportPlugin.class);
        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override
            public void onPageCommitVisible(WebView view, String url) {
                syncInsets(view);
            }

            @Override
            public void onPageLoaded(WebView view) {
                syncInsets(view);
            }
        });
        super.onCreate(savedInstanceState);
        if (getBridge() == null) return;

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attributes);
        }
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
        bars.setAppearanceLightStatusBars(true);
        bars.setAppearanceLightNavigationBars(true);

        WebView webView = getBridge().getWebView();
        webView.setBackgroundColor(getColor(R.color.zenpa_yellow));
        webView.setHapticFeedbackEnabled(false);
        webView.setSoundEffectsEnabled(false);
        WebSettings settings = webView.getSettings();
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setTextZoom(100);
        disableForceDark(settings);
        View container = (View) webView.getParent();
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        container.setOverScrollMode(View.OVER_SCROLL_NEVER);
        ViewCompat.setOnApplyWindowInsetsListener(container, (view, insets) -> {
            safeArea = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            int ime = WindowInsetsCompat.Type.ime();
            keyboardVisible = insets.isVisible(ime);
            int keyboardPadding = keyboardVisible ? insets.getInsets(ime).bottom : 0;
            if (view.getPaddingBottom() != keyboardPadding) view.setPadding(0, 0, 0, keyboardPadding);
            syncInsets(webView);

            // The container already resizes the WebView for the IME.
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(ime, Insets.NONE)
                .setVisible(ime, false)
                .build();
        });
        ViewCompat.requestApplyInsets(container);
    }

    @SuppressWarnings("deprecation")
    private void disableForceDark(WebSettings settings) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            settings.setAlgorithmicDarkeningAllowed(false);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        }
    }

    private void syncInsets(WebView webView) {
        float density = webView.getResources().getDisplayMetrics().density;
        webView.evaluateJavascript(String.format(Locale.ROOT, """
            (() => {
                const root = document.documentElement;
                if (!root) return;
                root.style.setProperty('--native-safe-top', '%spx');
                root.style.setProperty('--native-safe-bottom', '%spx');
                root.style.setProperty('--native-safe-left', '%spx');
                root.style.setProperty('--native-safe-right', '%spx');
                root.toggleAttribute('data-native-keyboard', %s);
                window.dispatchEvent(new Event('zenpa:insets'));
            })();
            """, safeArea.top / density, safeArea.bottom / density,
                safeArea.left / density, safeArea.right / density, keyboardVisible), null);
    }
}
