package app.siesta.tracker

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class SiestaFirebaseMessagingService : FirebaseMessagingService() {

    companion object {
        const val KEY_FCM_TOKEN = "fcm_token"
        private const val CHANNEL_EVENTS = "siesta_events"
        private const val NOTIF_FCM_ID = 1004
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_FCM_TOKEN, token)
            .apply()
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val prefs = getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val isEn = prefs.getString(SleepActionReceiver.KEY_LANG, "") == "en"

        val title = message.data["title"]?.takeIf { it.isNotBlank() }
            ?: message.notification?.title?.takeIf { it.isNotBlank() }
            ?: "Siesta"
        val body = message.data["body"]?.takeIf { it.isNotBlank() }
            ?: message.notification?.body?.takeIf { it.isNotBlank() }
            ?: ""

        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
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

        val tapIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val tapPending = PendingIntent.getActivity(
            this,
            302,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(this, CHANNEL_EVENTS)
            .setSmallIcon(R.drawable.ic_stat_siesta)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(tapPending)

        try {
            nm.notify(NOTIF_FCM_ID, builder.build())
        } catch (_: SecurityException) {
        }
    }
}
