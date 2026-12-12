// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for French (`fr`).
class AppLocalizationsFr extends AppLocalizations {
  AppLocalizationsFr([String locale = 'fr']) : super(locale);

  @override
  String get titreClient => 'Grand Taxi · Client';

  @override
  String get titreChauffeur => 'Grand Taxi · Chauffeur';

  @override
  String get connexionTitre => 'Connexion';

  @override
  String get connexionSousTitre => 'Grand Taxi · Rabat';

  @override
  String get champTelephone => 'Téléphone';

  @override
  String get champMotDePasse => 'Mot de passe';

  @override
  String get boutonConnexion => 'Se connecter';

  @override
  String get boutonDeconnexion => 'Se déconnecter';

  @override
  String get telephoneRequis => 'Saisissez votre numéro de téléphone';

  @override
  String get motDePasseRequis => 'Saisissez votre mot de passe';

  @override
  String mauvaiseApp(String role, String app) {
    return 'Ce compte est un compte $role. Utilisez l\'app $app.';
  }

  @override
  String get appClient => 'client';

  @override
  String get appChauffeur => 'chauffeur';

  @override
  String get tempsReelConnecte => 'Temps réel connecté';

  @override
  String get tempsReelConnexion => 'Connexion au temps réel…';

  @override
  String get tempsReelReconnexion => 'Reconnexion…';

  @override
  String get tempsReelHorsLigne => 'Temps réel hors ligne';

  @override
  String get lignesChargement => 'Chargement des lignes…';

  @override
  String lignesErreur(String detail) {
    return 'Impossible de charger les lignes : $detail';
  }

  @override
  String get reessayer => 'Réessayer';

  @override
  String get legendeLignes => 'Lignes';

  @override
  String get attributionOsm => 'OpenStreetMap contributors';

  @override
  String get sessionExpiree => 'Votre session a expiré. Reconnectez-vous.';
}
