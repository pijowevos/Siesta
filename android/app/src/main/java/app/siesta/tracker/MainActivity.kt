package app.siesta.tracker

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.service.quicksettings.TileService
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : AppCompatActivity() {

    companion object {
        private const val CHANNEL_LIVE = "siesta_live"
        private const val CHANNEL_EVENTS = "siesta_events"
        private const val NOTIF_LIVE_ID = 1001
        private const val NOTIF_EVENT_ID = 1002
    }

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted && ::webView.isInitialized) {
            webView.post {
                webView.evaluateJavascript("window.SiestaApp && window.SiestaApp.render()", null)
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return@registerForActivityResult

        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val data = result.data!!
            val uris = when {
                data.clipData != null -> {
                    val count = data.clipData!!.itemCount
                    Array(count) { i -> data.clipData!!.getItemAt(i).uri }
                }
                data.data != null -> arrayOf(data.data!!)
                else -> emptyArray()
            }
            callback.onReceiveValue(if (uris.isNotEmpty()) uris else null)
        } else {
            callback.onReceiveValue(null)
        }
    }

    private fun isEnglish(): Boolean {
        val saved = getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            .getString(SleepActionReceiver.KEY_LANG, "")
        return when (saved) {
            "en" -> true
            "es" -> false
            else -> Locale.getDefault().language == "en"
        }
    }

    private fun refreshFcmToken() {
        try {
            if (FirebaseApp.getApps(this).isEmpty()) return
            FirebaseMessaging.getInstance().token.addOnSuccessListener { tok ->
                if (!tok.isNullOrBlank()) {
                    getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putString(SiestaFirebaseMessagingService.KEY_FCM_TOKEN, tok)
                        .apply()
                    if (::webView.isInitialized) {
                        val quoted = JSONObject.quote(tok)
                        webView.post {
                            webView.evaluateJavascript(
                                "window.SiestaApp && window.SiestaApp.onNativeFcmToken && window.SiestaApp.onNativeFcmToken($quoted)",
                                null
                            )
                        }
                    }
                }
            }
        } catch (_: Throwable) {
        }
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val isEn = isEnglish()
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val liveChannel = NotificationChannel(
                CHANNEL_LIVE,
                if (isEn) "Sleep in progress" else "Siesta en curso",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = if (isEn) "Shows the live timer while your baby sleeps" else "Muestra el cronómetro en vivo mientras el bebé duerme"
                setShowBadge(false)
            }
            val eventChannel = NotificationChannel(
                CHANNEL_EVENTS,
                if (isEn) "Sleep alerts" else "Avisos de siesta",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = if (isEn) "Alerts when a nap starts or ends, or SweetSpot approaches" else "Avisos cuando se inicia o termina una siesta o se acerca el SweetSpot"
            }
            nm.createNotificationChannel(liveChannel)
            nm.createNotificationChannel(eventChannel)
        }
    }

    private fun hasPostNotificationPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    private fun ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasPostNotificationPermission()) {
            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    private fun buildContentIntent(): PendingIntent {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            this,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun buildStopSleepPendingIntent(): PendingIntent {
        val intent = Intent(this, SleepActionReceiver::class.java).apply {
            action = SleepActionReceiver.ACTION_STOP_SLEEP
        }
        return PendingIntent.getBroadcast(
            this,
            101,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun buildReminderPendingIntent(title: String, body: String): PendingIntent {
        val intent = Intent(this, SleepActionReceiver::class.java).apply {
            action = SleepActionReceiver.ACTION_SWEETSPOT_ALARM
            putExtra(SleepActionReceiver.EXTRA_TITLE, title)
            putExtra(SleepActionReceiver.EXTRA_BODY, body)
        }
        return PendingIntent.getBroadcast(
            this,
            201,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    inner class SiestaBridge {
        @JavascriptInterface
        fun hasNotificationPermission(): Boolean {
            return this@MainActivity.hasPostNotificationPermission()
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            runOnUiThread {
                ensureNotificationPermission()
            }
        }

        @JavascriptInterface
        fun setLanguage(lang: String) {
            val clean = if (lang == "en") "en" else "es"
            getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(SleepActionReceiver.KEY_LANG, clean)
                .apply()
            createNotificationChannels()
        }

        @JavascriptInterface
        fun isFcmConfigured(): Boolean {
            return try {
                FirebaseApp.getApps(this@MainActivity).isNotEmpty()
            } catch (_: Throwable) {
                false
            }
        }

        @JavascriptInterface
        fun getFcmToken(): String {
            val cached = getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .getString(SiestaFirebaseMessagingService.KEY_FCM_TOKEN, "") ?: ""
            if (cached.isBlank() && isFcmConfigured()) {
                runOnUiThread { refreshFcmToken() }
            }
            return cached
        }

        @JavascriptInterface
        fun setActiveSleep(type: String, startMs: Long, babyName: String) {
            if (!hasPostNotificationPermission()) return
            val isEn = isEnglish()
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val who = babyName.trim()
            val title = if (type == "night") {
                if (isEn) {
                    if (who.isNotEmpty()) "🌙 $who's night sleep" else "🌙 Night sleep in progress"
                } else {
                    if (who.isNotEmpty()) "🌙 Noche de $who en curso" else "🌙 Sueño nocturno en curso"
                }
            } else {
                if (isEn) {
                    if (who.isNotEmpty()) "💤 $who's nap in progress" else "💤 Nap in progress"
                } else {
                    if (who.isNotEmpty()) "💤 Siesta de $who en curso" else "💤 Siesta en curso"
                }
            }
            val timeStr = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(startMs))
            val startedText = if (isEn) "Started at $timeStr" else "Inicio a las $timeStr"
            val wakeActionText = if (isEn) "☀️ Woke up" else "☀️ Despertó"
            val builder = NotificationCompat.Builder(this@MainActivity, CHANNEL_LIVE)
                .setSmallIcon(R.drawable.ic_stat_siesta)
                .setContentTitle(title)
                .setContentText(startedText)
                .setWhen(startMs)
                .setShowWhen(true)
                .setUsesChronometer(true)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setCategory(NotificationCompat.CATEGORY_PROGRESS)
                .setContentIntent(buildContentIntent())
                .addAction(0, wakeActionText, buildStopSleepPendingIntent())

            try {
                nm.notify(NOTIF_LIVE_ID, builder.build())
            } catch (_: SecurityException) {
            }
        }

        @JavascriptInterface
        fun clearActiveSleep() {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(NOTIF_LIVE_ID)
        }

        @JavascriptInterface
        fun notifyEvent(title: String, body: String) {
            if (!hasPostNotificationPermission()) return
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val builder = NotificationCompat.Builder(this@MainActivity, CHANNEL_EVENTS)
                .setSmallIcon(R.drawable.ic_stat_siesta)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setContentIntent(buildContentIntent())

            try {
                nm.notify(NOTIF_EVENT_ID, builder.build())
            } catch (_: SecurityException) {
            }
        }

        @JavascriptInterface
        fun scheduleReminder(triggerAtMs: Long, title: String, body: String) {
            if (triggerAtMs <= System.currentTimeMillis() + 5000L) return
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pi = buildReminderPendingIntent(title, body)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pi)
            }
        }

        @JavascriptInterface
        fun cancelReminder() {
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            am.cancel(buildReminderPendingIntent("", ""))
        }

        @JavascriptInterface
        fun consumePendingStopMs(): Long {
            val prefs = getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            val stopMs = prefs.getLong(SleepActionReceiver.KEY_PENDING_STOP_MS, 0L)
            if (stopMs > 0L) {
                prefs.edit().remove(SleepActionReceiver.KEY_PENDING_STOP_MS).apply()
            }
            return stopMs
        }

        @JavascriptInterface
        fun consumePendingStartMs(): Long {
            val prefs = getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            val startMs = prefs.getLong(SleepActionReceiver.KEY_PENDING_START_MS, 0L)
            if (startMs > 0L) {
                prefs.edit().remove(SleepActionReceiver.KEY_PENDING_START_MS).apply()
            }
            return startMs
        }

        @JavascriptInterface
        fun updateWidgetState(
            isSleeping: Boolean,
            sleepType: String,
            startMs: Long,
            babyName: String,
            nextLabel: String,
            nextTime: String
        ) {
            getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(SiestaWidgetProvider.KEY_IS_SLEEPING, isSleeping)
                .putString(SiestaWidgetProvider.KEY_SLEEP_TYPE, sleepType)
                .putLong(SiestaWidgetProvider.KEY_START_MS, startMs)
                .putString(SiestaWidgetProvider.KEY_BABY_NAME, babyName)
                .putString(SiestaWidgetProvider.KEY_NEXT_LABEL, nextLabel)
                .putString(SiestaWidgetProvider.KEY_NEXT_TIME, nextTime)
                .apply()

            SiestaWidgetProvider.refreshAll(this@MainActivity)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                try {
                    TileService.requestListeningState(
                        this@MainActivity,
                        ComponentName(this@MainActivity, SiestaTileService::class.java)
                    )
                } catch (_: Exception) {
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        createNotificationChannels()
        ensureNotificationPermission()
        refreshFcmToken()

        webView = WebView(this).apply {
            setBackgroundColor(0xFF0D1221.toInt())
        }
        setContentView(webView)

        ViewCompat.setOnApplyWindowInsetsListener(webView) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = true
            }
        }

        webView.addJavascriptInterface(SiestaBridge(), "SiestaNative")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val uri = request.url
                val scheme = uri.scheme?.lowercase(Locale.ROOT)
                val host = uri.host?.lowercase(Locale.ROOT)
                if (scheme == "https" && host == "appassets.androidplatform.net") {
                    return false
                }
                if (scheme == "https") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {
                    }
                    return true
                }
                return true
            }

            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                return try {
                    fileChooserLauncher.launch(intent)
                    true
                } catch (e: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val stopMs = intent.getLongExtra(SleepActionReceiver.EXTRA_STOP_SLEEP_MS, 0L)
        if (stopMs > 0L && ::webView.isInitialized) {
            getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .remove(SleepActionReceiver.KEY_PENDING_STOP_MS)
                .apply()
            webView.post {
                webView.evaluateJavascript("window.SiestaApp && window.SiestaApp.stopActiveFromNative($stopMs)", null)
            }
            return
        }
        val startMs = intent.getLongExtra(SleepActionReceiver.EXTRA_START_NAP_MS, 0L)
        if (startMs > 0L && ::webView.isInitialized) {
            getSharedPreferences(SleepActionReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .remove(SleepActionReceiver.KEY_PENDING_START_MS)
                .apply()
            webView.post {
                webView.evaluateJavascript("window.SiestaApp && window.SiestaApp.startNapFromNative($startMs)", null)
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        filePathCallback?.onReceiveValue(null)
        filePathCallback = null
        webView.destroy()
        super.onDestroy()
    }
}
