package app.zenpa.android;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.RelativeSizeSpan;
import android.util.TypedValue;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.Locale;

public class MonthWidgetProvider extends AppWidgetProvider {
    static final String RECORD = "app.zenpa.android.widget.RECORD";
    static final String LEDGER = "app.zenpa.android.widget.LEDGER";
    private static final String ROLLOVER = "app.zenpa.android.widget.ROLLOVER";
    private static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("month_widget", Context.MODE_PRIVATE);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (ROLLOVER.equals(action) || Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            if (ROLLOVER.equals(action)) {
                String currentMonth = currentMonthKey();
                SharedPreferences prefs = preferences(context);
                if (currentMonth.equals(prefs.getString("rollover_month", ""))) return;
                prefs.edit().putString("rollover_month", currentMonth).apply();
            }
            if (refresh(context)) scheduleRollover(context);
        } else {
            super.onReceive(context, intent);
        }
    }

    static boolean refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, MonthWidgetProvider.class));
        if (ids.length == 0) return false;
        render(context, manager, ids);
        return true;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        render(context, manager, ids);
        scheduleRollover(context);
    }

    private static String currentMonthKey() {
        Calendar now = Calendar.getInstance(Locale.ROOT);
        return String.format(Locale.ROOT, "%04d-%02d", now.get(Calendar.YEAR), now.get(Calendar.MONTH) + 1);
    }

    private static void render(Context context, AppWidgetManager manager, int[] ids) {
        Calendar now = Calendar.getInstance(Locale.ROOT);
        int month = now.get(Calendar.MONTH) + 1;
        String key = String.format(Locale.ROOT, "%04d-%02d", now.get(Calendar.YEAR), month);
        SharedPreferences prefs = preferences(context);
        boolean hidden = prefs.getBoolean("hidden", false);
        String expense = hidden ? "••••" : prefs.contains(key + ".expense") ? prefs.getString(key + ".expense", "—") : "—";
        String income = hidden ? "••••" : prefs.contains(key + ".income") ? prefs.getString(key + ".income", "—") : "—";

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.month_widget);
        views.setTextViewText(R.id.widget_month, context.getString(R.string.widget_month, month));
        views.setTextViewText(R.id.widget_expense, amount(expense));
        views.setTextViewText(R.id.widget_income, amount(income));
        views.setOnClickPendingIntent(R.id.widget_body, launch(context, LEDGER));
        views.setOnClickPendingIntent(R.id.widget_record, launch(context, RECORD));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.updateAppWidget(ids, views);
            return;
        }
        // TextView auto-sizing is only available from API 26.
        for (int id : ids) {
            Bundle size = manager.getAppWidgetOptions(id);
            int width = size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 110);
            int height = size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110);
            RemoteViews sized = views.clone();
            fitLegacy(sized, R.id.widget_expense, expense, width, height * .19f);
            fitLegacy(sized, R.id.widget_income, income, width, height * .13f);
            manager.updateAppWidget(id, sized);
        }
    }

    private static CharSequence amount(String value) {
        int point = value.indexOf('.');
        if (point < 0) return value;
        SpannableString text = new SpannableString(value);
        text.setSpan(new RelativeSizeSpan(.68f), 0, 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        text.setSpan(new RelativeSizeSpan(.72f), point, value.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return text;
    }

    private static void fitLegacy(RemoteViews views, int id, String text, int width, float maxSize) {
        float size = Math.min(maxSize, (width - 24) / (.6f * text.length()));
        views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, Math.max(8, size));
    }

    private static PendingIntent launch(Context context, String action) {
        Intent intent = new Intent(context, MainActivity.class).setAction(action)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, 0, intent, FLAGS);
    }

    private static PendingIntent rollover(Context context, boolean exact) {
        Intent intent = new Intent(context, MonthWidgetProvider.class).setAction(ROLLOVER);
        return PendingIntent.getBroadcast(context, exact ? 1 : 0, intent, FLAGS);
    }

    private static void scheduleRollover(Context context) {
        Calendar now = Calendar.getInstance(Locale.ROOT);
        now.set(Calendar.DAY_OF_MONTH, 1);
        now.add(Calendar.MONTH, 1);
        now.set(Calendar.HOUR_OF_DAY, 0);
        now.set(Calendar.MINUTE, 0);
        now.set(Calendar.SECOND, 0);
        now.set(Calendar.MILLISECOND, 0);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        long midnight = now.getTimeInMillis();
        // Revoking exact-alarm access removes pending exact alarms. The first delivery
        // reschedules both for next month, so the backup normally never fires.
        alarms.setAndAllowWhileIdle(AlarmManager.RTC, midnight, rollover(context, false));
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC, midnight, rollover(context, true));
        }
    }

    @Override
    public void onDisabled(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        alarms.cancel(rollover(context, false));
        alarms.cancel(rollover(context, true));
    }
}
