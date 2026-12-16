package app.zenpa.android;

import android.content.Intent;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MonthWidget")
public class MonthWidgetPlugin extends Plugin {
    private static boolean firstLaunch = true;
    private boolean awaitingLaunch = true;
    private String widgetAction;

    @Override
    public synchronized void load() {
        if (getActivity() != null) {
            String target = extractAction(getActivity().getIntent());
            if (target != null) widgetAction = target;
        }
    }

    @PluginMethod
    public synchronized void launch(PluginCall call) {
        if (widgetAction == null && getActivity() != null) {
            widgetAction = extractAction(getActivity().getIntent());
        }
        JSObject result = new JSObject();
        result.put("mode", widgetAction != null ? widgetAction : firstLaunch ? "cold" : "resume");
        firstLaunch = false;
        awaitingLaunch = false;
        widgetAction = null;
        call.resolve(result);
    }

    @PluginMethod
    public void sync(PluginCall call) {
        SharedPreferences.Editor editor = MonthWidgetProvider.preferences(getContext()).edit().clear();
        for (String key : new String[] { "current", "next" }) {
            JSObject summary = call.getObject(key);
            if (summary == null) {
                call.reject("缺少月度汇总");
                return;
            }
            String month = summary.getString("month");
            editor.putString(month + ".expense", summary.getString("expense"));
            editor.putString(month + ".income", summary.getString("income"));
        }
        editor.putBoolean("hidden", Boolean.TRUE.equals(call.getBoolean("hidden", false)));
        editor.apply();
        MonthWidgetProvider.refresh(getContext());
        call.resolve();
    }

    private String extractAction(Intent intent) {
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return null;
        String action = intent.getAction();
        if (!MonthWidgetProvider.RECORD.equals(action) && !MonthWidgetProvider.LEDGER.equals(action)) return null;
        intent.setAction(null);
        return MonthWidgetProvider.RECORD.equals(action) ? "record" : "ledger";
    }

    @Override
    protected synchronized void handleOnNewIntent(Intent intent) {
        String target = extractAction(intent);
        if (target == null) return;
        if (awaitingLaunch) {
            widgetAction = target;
            return;
        }
        JSObject event = new JSObject();
        event.put("action", target);
        notifyListeners("open", event, true);
    }
}
