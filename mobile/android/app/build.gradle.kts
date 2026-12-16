plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "ma.emsi.grandtaxi"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // Complété par le flavor : ma.emsi.grandtaxi.client ou ma.emsi.grandtaxi.chauffeur.
        applicationId = "ma.emsi.grandtaxi"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    // D2 : une base de code, deux apps installables côte à côte sur le même téléphone.
    // flutter run --flavor client -t lib/main_client.dart
    // flutter run --flavor chauffeur -t lib/main_chauffeur.dart
    flavorDimensions += "app"
    productFlavors {
        create("client") {
            dimension = "app"
            applicationIdSuffix = ".client"
            manifestPlaceholders["nomApp"] = "Grand Taxi"
        }
        create("chauffeur") {
            dimension = "app"
            applicationIdSuffix = ".chauffeur"
            manifestPlaceholders["nomApp"] = "Grand Taxi Chauffeur"
        }
    }

    buildTypes {
        release {
            // TODO: Add your own signing config for the release build.
            // Signing with the debug keys for now, so `flutter run --release` works.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

// 5E : Firebase facultatif. Le plugin google-services n'est appliqué que si une saveur a son
// google-services.json (src/client/, src/chauffeur/, fichiers hors Git). Un clone sans ces
// fichiers construit les deux APK, sans notifications push. Si une seule saveur a le sien,
// l'autre se construit quand même (WARN) et tourne sans notifications.
val saveursFirebase = listOf("client", "chauffeur").filter {
    file("src/$it/google-services.json").exists()
}
if (saveursFirebase.isNotEmpty()) {
    apply(plugin = "com.google.gms.google-services")
    extensions.configure<com.google.gms.googleservices.GoogleServicesPlugin.GoogleServicesPluginConfig> {
        missingGoogleServicesStrategy =
            com.google.gms.googleservices.GoogleServicesPlugin.MissingGoogleServicesStrategy.WARN
    }
    logger.lifecycle("Firebase (notifications push) : ${saveursFirebase.joinToString()}")
} else {
    logger.lifecycle("Firebase absent : APK sans notifications push (voir mobile/README.md)")
}
