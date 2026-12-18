package app.siesta.tracker

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class SiestaWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (id in appWidgetIds) {
            updateOne(context, appWidgetManager, id)
        }
    }

    companion object {
        const val KEY_IS_SLEEPING = "widget_is_sleeping"
        const val KEY_SLEEP_TYPE = "widget_sleep_type"
        const val KEY_START_MS = "widget_start_ms"
        const val KEY_BABY_NAME = "widget_baby_name"
        const val KEY_NEXT_LABEL = "widget_next_label"
        const val KEY_NEXT_TIME = "widget_next_time"

        fun refreshAll(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, SiestaWidgetProvider::class.java))
            for (id in ids) {
                updateOne(context, mgr, id)
            }
        }

        private fun updateOne(context: Context, mgr: AppWidgetManager, widgetId: Int) {
            val prefs = context.getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            val isSleeping = prefs.getBoolean(KEY_IS_SLEEPING, false)
            val sleepType = prefs.getString(KEY_SLEEP_TYPE, "nap") ?: "nap"
            val startMs = prefs.getLong(KEY_START_MS, 0L)
            val babyName = prefs.getString(KEY_BABY_NAME, "Tu bebé")?.takeIf { it.isNotBlank() } ?: "Tu bebé"
            val nextLabel = prefs.getString(KEY_NEXT_LABEL, "") ?: ""
            val nextTime = prefs.getString(KEY_NEXT_TIME, "") ?: ""

            val title: String
            val subtitle: String
            val btnText: String
            val actionName: String
            val reqCode: Int

            if (isSleeping && startMs > 0L) {
                val timeStr = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(startMs))
                title = if (sleepType == "night") "🌙 Noche de $babyName" else "💤 Siesta de $babyName"
                subtitle = "Durmiendo desde las $timeStr"
                btnText = "☀️ Despertó"
                actionName = SleepActionReceiver.ACTION_STOP_SLEEP
                reqCode = 101
            } else {
                title = "🌙 $babyName"
                subtitle = if (nextLabel.isNotBlank() && nextTime.isNotBlank()) {
                    "$nextLabel: $nextTime"
                } else {
                    "Toca para iniciar siesta"
                }
                btnText = "💤 Siesta"
                actionName = SleepActionReceiver.ACTION_START_NAP
                reqCode = 102
            }

            val views = RemoteViews(context.packageName, R.layout.widget_siesta)
            views.setTextViewText(R.id.widget_title, title)
            views.setTextViewText(R.id.widget_subtitle, subtitle)
            views.setTextViewText(R.id.widget_action_btn, btnText)

            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val openPi = PendingIntent.getActivity(
                context,
                501,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_info_box, openPi)

            val actionIntent = Intent(context, SleepActionReceiver::class.java).apply {
                action = actionName
            }
            val actionPi = PendingIntent.getBroadcast(
                context,
                reqCode,
                actionIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_action_btn, actionPi)

            mgr.updateAppWidget(widgetId, views)
        }
    }
}
