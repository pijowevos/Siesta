package app.siesta.tracker

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

class SleepActionReceiver : BroadcastReceiver() {

    companion object {
        const val PREFS_NAME = "siesta_native_prefs"
        const val KEY_LANG = "ui_lang"
        const val KEY_PENDING_STOP_MS = "pending_stop_ms"
        const val KEY_PENDING_START_MS = "pending_start_ms"
        const val ACTION_STOP_SLEEP = "app.siesta.tracker.ACTION_STOP_SLEEP"
        const val ACTION_START_NAP = "app.siesta.tracker.ACTION_START_NAP"
        const val ACTION_SWEETSPOT_ALARM = "app.siesta.tracker.ACTION_SWEETSPOT_ALARM"
        const val EXTRA_STOP_SLEEP_MS = "stop_sleep_ms"
        const val EXTRA_START_NAP_MS = "start_nap_ms"
        const val EXTRA_TITLE = "title"
        const val EXTRA_BODY = "body"
        private const val CHANNEL_EVENTS = "siesta_events"
        private const val NOTIF_LIVE_ID = 1001
        private const val NOTIF_ALARM_ID = 1003
    }

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ACTION_STOP_SLEEP -> handleStopSleep(context)
            ACTION_START_NAP -> handleStartNap(context)
            ACTION_SWEETSPOT_ALARM -> handleSweetSpotAlarm(context, intent)
        }
    }

    private fun handleStopSleep(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancel(NOTIF_LIVE_ID)

        val stopMs = System.currentTimeMillis()
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putLong(KEY_PENDING_STOP_MS, stopMs)
            .putBoolean(SiestaWidgetProvider.KEY_IS_SLEEPING, false)
            .apply()

        SiestaWidgetProvider.refreshAll(context)

        val launchIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_STOP_SLEEP_MS, stopMs)
        }
        context.startActivity(launchIntent)
    }

    private fun handleStartNap(context: Context) {
        val startMs = System.currentTimeMillis()
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putLong(KEY_PENDING_START_MS, startMs)
            .putBoolean(SiestaWidgetProvider.KEY_IS_SLEEPING, true)
            .putString(SiestaWidgetProvider.KEY_SLEEP_TYPE, "nap")
            .putLong(SiestaWidgetProvider.KEY_START_MS, startMs)
            .apply()

        SiestaWidgetProvider.refreshAll(context)

        val launchIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_START_NAP_MS, startMs)
        }
        context.startActivity(launchIntent)
    }

    private fun handleSweetSpotAlarm(context: Context, intent: Intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val isEn = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_LANG, "") == "en"
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_EVENTS,
                if (isEn) "Sleep alerts" else "Avisos de siesta",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = if (isEn) {
                    "Alerts when a nap starts or ends, or SweetSpot approaches"
                } else {
                    "Avisos cuando se inicia o termina una siesta o se acerca el SweetSpot"
                }
            }
            nm.createNotificationChannel(channel)
        }

        val title = intent.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() }
            ?: if (isEn) "✨ SweetSpot soon" else "✨ SweetSpot próximo"
        val body = intent.getStringExtra(EXTRA_BODY)?.takeIf { it.isNotBlank() }
            ?: if (isEn) "Time to start the sleep routine" else "Momento de preparar la rutina de sueño"

        val launchIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            301,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif = NotificationCompat.Builder(context, CHANNEL_EVENTS)
            .setSmallIcon(R.drawable.ic_stat_siesta)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()

        try {
            nm.notify(NOTIF_ALARM_ID, notif)
        } catch (_: SecurityException) {
        }
    }
}
