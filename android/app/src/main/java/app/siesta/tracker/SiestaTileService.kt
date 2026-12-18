package app.siesta.tracker

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class SiestaTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        refreshTile()
    }

    override fun onClick() {
        super.onClick()
        val prefs = getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val isSleeping = prefs.getBoolean(SiestaWidgetProvider.KEY_IS_SLEEPING, false)
        val now = System.currentTimeMillis()

        val editor = prefs.edit()
        if (isSleeping) {
            editor.putBoolean(SiestaWidgetProvider.KEY_IS_SLEEPING, false)
                .putLong(SleepActionReceiver.KEY_PENDING_STOP_MS, now)
        } else {
            editor.putBoolean(SiestaWidgetProvider.KEY_IS_SLEEPING, true)
                .putString(SiestaWidgetProvider.KEY_SLEEP_TYPE, "nap")
                .putLong(SiestaWidgetProvider.KEY_START_MS, now)
                .putLong(SleepActionReceiver.KEY_PENDING_START_MS, now)
        }
        editor.apply()

        SiestaWidgetProvider.refreshAll(this)
        refreshTile()

        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(
                if (isSleeping) SleepActionReceiver.EXTRA_STOP_SLEEP_MS else SleepActionReceiver.EXTRA_START_NAP_MS,
                now
            )
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val pi = PendingIntent.getActivity(
                this,
                401,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            startActivityAndCollapse(pi)
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(launchIntent)
        }
    }

    private fun refreshTile() {
        val tile = qsTile ?: return
        val prefs = getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val isSleeping = prefs.getBoolean(SiestaWidgetProvider.KEY_IS_SLEEPING, false)
        val sleepType = prefs.getString(SiestaWidgetProvider.KEY_SLEEP_TYPE, "nap") ?: "nap"
        val startMs = prefs.getLong(SiestaWidgetProvider.KEY_START_MS, 0L)
        val nextLabel = prefs.getString(SiestaWidgetProvider.KEY_NEXT_LABEL, "") ?: ""
        val nextTime = prefs.getString(SiestaWidgetProvider.KEY_NEXT_TIME, "") ?: ""

        tile.icon = Icon.createWithResource(this, R.drawable.ic_stat_siesta)
        if (isSleeping && startMs > 0L) {
            val timeStr = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(startMs))
            tile.state = Tile.STATE_ACTIVE
            tile.label = if (sleepType == "night") "Noche en curso" else "Siesta en curso"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                tile.subtitle = "Desde $timeStr · Parar"
            }
        } else {
            tile.state = Tile.STATE_INACTIVE
            tile.label = "Iniciar siesta"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                tile.subtitle = if (nextLabel.isNotBlank() && nextTime.isNotBlank()) {
                    "$nextLabel $nextTime"
                } else {
                    "Toca para iniciar"
                }
            }
        }
        tile.updateTile()
    }
}
