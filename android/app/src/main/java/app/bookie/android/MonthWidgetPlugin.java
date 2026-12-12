package app.bookie.android;

import android.content.Intent;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MonthWidget")
public class MonthWidgetPlugin extends Plugin {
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
    protected void handleOnNewIntent(Intent intent) {
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String action = intent.getAction();
        if (!MonthWidgetProvider.RECORD.equals(action) && !MonthWidgetProvider.LEDGER.equals(action)) return;
        intent.setAction(null);
        JSObject event = new JSObject();
        event.put("action", MonthWidgetProvider.RECORD.equals(action) ? "record" : "ledger");
        // BridgeActivity also delivers the initial intent here, before React has mounted.
        notifyListeners("open", event, true);
    }
}
