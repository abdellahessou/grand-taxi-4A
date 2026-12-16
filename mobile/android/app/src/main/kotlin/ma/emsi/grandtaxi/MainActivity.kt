package ma.emsi.grandtaxi

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * Canal « grandtaxi/appareil » (partie 5C), sans paquet Flutter de plus :
 * - demanderNotifications : permission POST_NOTIFICATIONS (Android 13+), pour la notification
 *   « En service » du service de premier plan qui envoie la position (D2 a). Avant Android 13,
 *   la permission n'existe pas et la réponse est vraie.
 * - ecranAllume(bool) : FLAG_KEEP_SCREEN_ON pendant le service (D4), pour que le chauffeur
 *   n'ait pas à déverrouiller l'écran avant chaque appui.
 *
 * Partie 5E (D4 a) : deux canaux de notification, créés au démarrage (Android 8+). L'API
 * choisit le canal dans chaque message FCM (android.notification.channelId) :
 * - « demandes » : nouvelle demande pour le chauffeur, importance haute (bandeau, son
 *   res/raw/demande.wav, le même que l'alerte de l'app ouverte) ;
 * - « reservations » : suivi de la réservation côté client, et autres messages.
 * Sur Android 8+, le son appartient au canal : celui du message est ignoré. Une fois créé,
 * un canal ne change plus (sauf réinstallation) : l'utilisateur le règle dans les paramètres.
 */
class MainActivity : FlutterActivity() {
    private var reponseNotifications: MethodChannel.Result? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        creerCanaux()
    }

    private fun creerCanaux() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val gestionnaire = getSystemService(NotificationManager::class.java)
        val demandes = NotificationChannel(
            "demandes",
            "Demandes",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "Nouvelles demandes de réservation (app chauffeur)"
            setSound(
                Uri.parse("android.resource://$packageName/${R.raw.demande}"),
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build(),
            )
            enableVibration(true)
        }
        val reservations = NotificationChannel(
            "reservations",
            "Réservations",
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply { description = "Suivi de vos réservations" }
        gestionnaire.createNotificationChannels(listOf(demandes, reservations))
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "grandtaxi/appareil")
            .setMethodCallHandler { appel, reponse ->
                when (appel.method) {
                    "demanderNotifications" -> demanderNotifications(reponse)
                    "ecranAllume" -> {
                        if (appel.arguments == true) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        }
                        reponse.success(null)
                    }
                    else -> reponse.notImplemented()
                }
            }
    }

    private fun demanderNotifications(reponse: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            reponse.success(true)
            return
        }
        reponseNotifications = reponse
        ActivityCompat.requestPermissions(
            this,
            arrayOf(Manifest.permission.POST_NOTIFICATIONS),
            CODE_NOTIFICATIONS,
        )
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == CODE_NOTIFICATIONS) {
            reponseNotifications?.success(
                grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED,
            )
            reponseNotifications = null
        }
    }

    private companion object {
        const val CODE_NOTIFICATIONS = 5301
    }
}
