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

    @PluginMethod
    public synchronized void launch(PluginCall call) {
        JSObject result = new JSObject();
        result.put("mode", widgetAction != null ? widgetAction : firstLaunch ? "cold" : "resume");
        firstLaunch = false;
        awaitingLaunch = false;
        widgetAction = null;
        call.resolve(result);
    }

    @PluginMethod
    public void sync(PluginCall call) {
        boolean masked = call.getBoolean("masked", true);
        SharedPreferences.Editor editor = MonthWidgetProvider.preferences(getContext()).edit().clear();
        editor.putBoolean("masked", masked);
        if (!masked) {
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
        }
        editor.apply();
        MonthWidgetProvider.refresh(getContext());
        call.resolve();
    }

    @Override
    protected synchronized void handleOnNewIntent(Intent intent) {
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String action = intent.getAction();
        if (!MonthWidgetProvider.RECORD.equals(action) && !MonthWidgetProvider.LEDGER.equals(action)) return;
        intent.setAction(null);
        String target = MonthWidgetProvider.RECORD.equals(action) ? "record" : "ledger";
        if (awaitingLaunch) {
            widgetAction = target;
            return;
        }
        JSObject event = new JSObject();
        event.put("action", target);
        notifyListeners("open", event, true);
    }
}
