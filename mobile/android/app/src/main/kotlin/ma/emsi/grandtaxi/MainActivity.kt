package ma.emsi.grandtaxi

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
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
 */
class MainActivity : FlutterActivity() {
    private var reponseNotifications: MethodChannel.Result? = null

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
