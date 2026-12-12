import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:material_ui/material_ui.dart' show GlobalMaterialLocalizations;
import 'package:intl/intl.dart' as intl;

import 'app_localizations_fr.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale) : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate = _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegates.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[delegate, ...GlobalMaterialLocalizations.delegates];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[Locale('fr')];

  /// No description provided for @titreClient.
  ///
  /// In fr, this message translates to:
  /// **'Grand Taxi · Client'**
  String get titreClient;

  /// No description provided for @titreChauffeur.
  ///
  /// In fr, this message translates to:
  /// **'Grand Taxi · Chauffeur'**
  String get titreChauffeur;

  /// No description provided for @connexionTitre.
  ///
  /// In fr, this message translates to:
  /// **'Connexion'**
  String get connexionTitre;

  /// No description provided for @connexionSousTitre.
  ///
  /// In fr, this message translates to:
  /// **'Grand Taxi · Rabat'**
  String get connexionSousTitre;

  /// No description provided for @champTelephone.
  ///
  /// In fr, this message translates to:
  /// **'Téléphone'**
  String get champTelephone;

  /// No description provided for @champMotDePasse.
  ///
  /// In fr, this message translates to:
  /// **'Mot de passe'**
  String get champMotDePasse;

  /// No description provided for @boutonConnexion.
  ///
  /// In fr, this message translates to:
  /// **'Se connecter'**
  String get boutonConnexion;

  /// No description provided for @boutonDeconnexion.
  ///
  /// In fr, this message translates to:
  /// **'Se déconnecter'**
  String get boutonDeconnexion;

  /// No description provided for @telephoneRequis.
  ///
  /// In fr, this message translates to:
  /// **'Saisissez votre numéro de téléphone'**
  String get telephoneRequis;

  /// No description provided for @motDePasseRequis.
  ///
  /// In fr, this message translates to:
  /// **'Saisissez votre mot de passe'**
  String get motDePasseRequis;

  /// No description provided for @mauvaiseApp.
  ///
  /// In fr, this message translates to:
  /// **'Ce compte est un compte {role}. Utilisez l\'app {app}.'**
  String mauvaiseApp(String role, String app);

  /// No description provided for @appClient.
  ///
  /// In fr, this message translates to:
  /// **'client'**
  String get appClient;

  /// No description provided for @appChauffeur.
  ///
  /// In fr, this message translates to:
  /// **'chauffeur'**
  String get appChauffeur;

  /// No description provided for @tempsReelConnecte.
  ///
  /// In fr, this message translates to:
  /// **'Temps réel connecté'**
  String get tempsReelConnecte;

  /// No description provided for @tempsReelConnexion.
  ///
  /// In fr, this message translates to:
  /// **'Connexion au temps réel…'**
  String get tempsReelConnexion;

  /// No description provided for @tempsReelReconnexion.
  ///
  /// In fr, this message translates to:
  /// **'Reconnexion…'**
  String get tempsReelReconnexion;

  /// No description provided for @tempsReelHorsLigne.
  ///
  /// In fr, this message translates to:
  /// **'Temps réel hors ligne'**
  String get tempsReelHorsLigne;

  /// No description provided for @lignesChargement.
  ///
  /// In fr, this message translates to:
  /// **'Chargement des lignes…'**
  String get lignesChargement;

  /// No description provided for @lignesErreur.
  ///
  /// In fr, this message translates to:
  /// **'Impossible de charger les lignes : {detail}'**
  String lignesErreur(String detail);

  /// No description provided for @reessayer.
  ///
  /// In fr, this message translates to:
  /// **'Réessayer'**
  String get reessayer;

  /// No description provided for @legendeLignes.
  ///
  /// In fr, this message translates to:
  /// **'Lignes'**
  String get legendeLignes;

  /// No description provided for @attributionOsm.
  ///
  /// In fr, this message translates to:
  /// **'OpenStreetMap contributors'**
  String get attributionOsm;

  /// No description provided for @sessionExpiree.
  ///
  /// In fr, this message translates to:
  /// **'Votre session a expiré. Reconnectez-vous.'**
  String get sessionExpiree;
}

class _AppLocalizationsDelegate extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) => <String>['fr'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'fr':
      return AppLocalizationsFr();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
