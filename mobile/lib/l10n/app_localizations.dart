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

  /// No description provided for @rechercheSurTitre.
  ///
  /// In fr, this message translates to:
  /// **'Grand Taxi · Rabat'**
  String get rechercheSurTitre;

  /// No description provided for @rechercheTitre.
  ///
  /// In fr, this message translates to:
  /// **'Où allez-vous ?'**
  String get rechercheTitre;

  /// No description provided for @champDepart.
  ///
  /// In fr, this message translates to:
  /// **'Départ (position GPS)'**
  String get champDepart;

  /// No description provided for @champDestination.
  ///
  /// In fr, this message translates to:
  /// **'Destination'**
  String get champDestination;

  /// No description provided for @destinationIndice.
  ///
  /// In fr, this message translates to:
  /// **'Un arrêt, ou appui long sur la carte'**
  String get destinationIndice;

  /// No description provided for @departLocalisation.
  ///
  /// In fr, this message translates to:
  /// **'Localisation en cours…'**
  String get departLocalisation;

  /// No description provided for @departPosition.
  ///
  /// In fr, this message translates to:
  /// **'Position GPS'**
  String get departPosition;

  /// No description provided for @departPres.
  ///
  /// In fr, this message translates to:
  /// **'Près de {arret}'**
  String departPres(String arret);

  /// No description provided for @positionServiceCoupe.
  ///
  /// In fr, this message translates to:
  /// **'La localisation est désactivée. Activez-la pour trouver les taxis proches.'**
  String get positionServiceCoupe;

  /// No description provided for @positionPermissionRefusee.
  ///
  /// In fr, this message translates to:
  /// **'L\'app a besoin de votre position pendant la recherche.'**
  String get positionPermissionRefusee;

  /// No description provided for @positionPermissionDefinitive.
  ///
  /// In fr, this message translates to:
  /// **'Position refusée : autorisez-la dans les réglages du téléphone.'**
  String get positionPermissionDefinitive;

  /// No description provided for @positionDelai.
  ///
  /// In fr, this message translates to:
  /// **'Position introuvable pour l\'instant. Réessayez à l\'extérieur.'**
  String get positionDelai;

  /// No description provided for @pointSurLigne.
  ///
  /// In fr, this message translates to:
  /// **'Point sur {ligne}'**
  String pointSurLigne(String ligne);

  /// No description provided for @appuiTropLoin.
  ///
  /// In fr, this message translates to:
  /// **'Aucune ligne ne passe près de ce point.'**
  String get appuiTropLoin;

  /// No description provided for @boutonVoirTaxis.
  ///
  /// In fr, this message translates to:
  /// **'Voir les taxis sur mon trajet'**
  String get boutonVoirTaxis;

  /// No description provided for @boutonHistorique.
  ///
  /// In fr, this message translates to:
  /// **'Historique'**
  String get boutonHistorique;

  /// No description provided for @taxisTitre.
  ///
  /// In fr, this message translates to:
  /// **'Taxis vers {destination}'**
  String taxisTitre(String destination);

  /// No description provided for @taxisSousTitre.
  ///
  /// In fr, this message translates to:
  /// **'Depuis {depart} · classés par temps d\'attente'**
  String taxisSousTitre(String depart);

  /// No description provided for @taxiNumero.
  ///
  /// In fr, this message translates to:
  /// **'Taxi n° {numero}'**
  String taxiNumero(String numero);

  /// No description provided for @minutes.
  ///
  /// In fr, this message translates to:
  /// **'min'**
  String get minutes;

  /// No description provided for @noteChauffeur.
  ///
  /// In fr, this message translates to:
  /// **'note {note}'**
  String noteChauffeur(String note);

  /// No description provided for @sansNote.
  ///
  /// In fr, this message translates to:
  /// **'pas encore noté'**
  String get sansNote;

  /// No description provided for @places.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{1 place} other{{n} places}}'**
  String places(int n);

  /// No description provided for @ligneCroisee.
  ///
  /// In fr, this message translates to:
  /// **'Ligne croisée'**
  String get ligneCroisee;

  /// No description provided for @nonAJour.
  ///
  /// In fr, this message translates to:
  /// **'Position non à jour depuis {s} s'**
  String nonAJour(int s);

  /// No description provided for @aucuneLigne.
  ///
  /// In fr, this message translates to:
  /// **'Aucune ligne ne relie votre position à cette destination.'**
  String get aucuneLigne;

  /// No description provided for @aucunTaxi.
  ///
  /// In fr, this message translates to:
  /// **'Aucun taxi en route sur ce trajet pour l\'instant.'**
  String get aucunTaxi;

  /// No description provided for @actualiser.
  ///
  /// In fr, this message translates to:
  /// **'Actualiser'**
  String get actualiser;

  /// No description provided for @tarifIndicatif.
  ///
  /// In fr, this message translates to:
  /// **'Tarif indicatif : {tarif} DH par place, payé en espèces à bord.'**
  String tarifIndicatif(String tarif);

  /// No description provided for @tarifNuit.
  ///
  /// In fr, this message translates to:
  /// **'La nuit : {tarif} DH par place.'**
  String tarifNuit(String tarif);

  /// No description provided for @taxisStation.
  ///
  /// In fr, this message translates to:
  /// **'Les taxis encore à la station ne sont pas affichés.'**
  String get taxisStation;

  /// No description provided for @placesTitre.
  ///
  /// In fr, this message translates to:
  /// **'Réserver dans le taxi n° {numero}'**
  String placesTitre(String numero);

  /// No description provided for @placesLigne.
  ///
  /// In fr, this message translates to:
  /// **'Ligne {ligne} · arrive dans {min} min'**
  String placesLigne(String ligne, int min);

  /// No description provided for @placesPriseEnCharge.
  ///
  /// In fr, this message translates to:
  /// **'Prise en charge : {lieu}'**
  String placesPriseEnCharge(String lieu);

  /// No description provided for @placesDepose.
  ///
  /// In fr, this message translates to:
  /// **'Dépose : {lieu}'**
  String placesDepose(String lieu);

  /// No description provided for @placesNombre.
  ///
  /// In fr, this message translates to:
  /// **'Nombre de places ({n} libres)'**
  String placesNombre(int n);

  /// No description provided for @placesToutOuRien.
  ///
  /// In fr, this message translates to:
  /// **'Les {n} places sont réservées ensemble : le chauffeur accepte la demande entière ou la refuse.'**
  String placesToutOuRien(int n);

  /// No description provided for @placesInfo.
  ///
  /// In fr, this message translates to:
  /// **'Votre demande bloque les places le temps que le chauffeur réponde. Paiement en espèces à bord.'**
  String get placesInfo;

  /// No description provided for @boutonDemander.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{Demander 1 place} other{Demander {n} places}}'**
  String boutonDemander(int n);

  /// No description provided for @attenteTitre.
  ///
  /// In fr, this message translates to:
  /// **'Demande envoyée'**
  String get attenteTitre;

  /// No description provided for @attenteTexte.
  ///
  /// In fr, this message translates to:
  /// **'Le chauffeur du taxi n° {numero} a reçu votre demande de {n, plural, =1{1 place} other{{n} places}}. Elles sont bloquées pour vous pendant qu\'il répond.'**
  String attenteTexte(String numero, int n);

  /// No description provided for @attenteExpiration.
  ///
  /// In fr, this message translates to:
  /// **'Sans réponse, la demande expire et vous revenez à la liste des taxis.'**
  String get attenteExpiration;

  /// No description provided for @attenteSecondes.
  ///
  /// In fr, this message translates to:
  /// **'{s} s'**
  String attenteSecondes(int s);

  /// No description provided for @boutonAnnulerDemande.
  ///
  /// In fr, this message translates to:
  /// **'Annuler la demande'**
  String get boutonAnnulerDemande;

  /// No description provided for @boutonAnnulerReservation.
  ///
  /// In fr, this message translates to:
  /// **'Annuler la réservation'**
  String get boutonAnnulerReservation;

  /// No description provided for @annulerConfirmer.
  ///
  /// In fr, this message translates to:
  /// **'Annuler la réservation ?'**
  String get annulerConfirmer;

  /// No description provided for @annulerOui.
  ///
  /// In fr, this message translates to:
  /// **'Oui, annuler'**
  String get annulerOui;

  /// No description provided for @annulerNon.
  ///
  /// In fr, this message translates to:
  /// **'Non'**
  String get annulerNon;

  /// No description provided for @etatDemandee.
  ///
  /// In fr, this message translates to:
  /// **'Demandée'**
  String get etatDemandee;

  /// No description provided for @etatAcceptee.
  ///
  /// In fr, this message translates to:
  /// **'Acceptée'**
  String get etatAcceptee;

  /// No description provided for @etatEnApproche.
  ///
  /// In fr, this message translates to:
  /// **'En approche'**
  String get etatEnApproche;

  /// No description provided for @etatABord.
  ///
  /// In fr, this message translates to:
  /// **'À bord'**
  String get etatABord;

  /// No description provided for @etatTerminee.
  ///
  /// In fr, this message translates to:
  /// **'Terminée'**
  String get etatTerminee;

  /// No description provided for @etatRefusee.
  ///
  /// In fr, this message translates to:
  /// **'Refusée'**
  String get etatRefusee;

  /// No description provided for @etatAnnulee.
  ///
  /// In fr, this message translates to:
  /// **'Annulée'**
  String get etatAnnulee;

  /// No description provided for @etatExpiree.
  ///
  /// In fr, this message translates to:
  /// **'Expirée'**
  String get etatExpiree;

  /// No description provided for @etatNonPresentee.
  ///
  /// In fr, this message translates to:
  /// **'Client absent'**
  String get etatNonPresentee;

  /// No description provided for @suiviArriveDans.
  ///
  /// In fr, this message translates to:
  /// **'Le taxi n° {numero} arrive dans ~{min} min'**
  String suiviArriveDans(String numero, int min);

  /// No description provided for @suiviArrive.
  ///
  /// In fr, this message translates to:
  /// **'Le taxi n° {numero} arrive'**
  String suiviArrive(String numero);

  /// No description provided for @suiviAuPoint.
  ///
  /// In fr, this message translates to:
  /// **'Le taxi n° {numero} est arrivé'**
  String suiviAuPoint(String numero);

  /// No description provided for @suiviABord.
  ///
  /// In fr, this message translates to:
  /// **'À bord du taxi n° {numero}'**
  String suiviABord(String numero);

  /// No description provided for @suiviDetail.
  ///
  /// In fr, this message translates to:
  /// **'{ligne} · {places} réservée(s)'**
  String suiviDetail(String ligne, String places);

  /// No description provided for @suiviConsigneApproche.
  ///
  /// In fr, this message translates to:
  /// **'Restez près du point de prise en charge : le chauffeur ne peut pas attendre longtemps.'**
  String get suiviConsigneApproche;

  /// No description provided for @suiviConsigneABord.
  ///
  /// In fr, this message translates to:
  /// **'Demandez au chauffeur de s\'arrêter quand un point vous convient, puis appuyez sur « Je descends ici ».'**
  String get suiviConsigneABord;

  /// No description provided for @suiviPositionIndisponible.
  ///
  /// In fr, this message translates to:
  /// **'Position du taxi momentanément indisponible.'**
  String get suiviPositionIndisponible;

  /// No description provided for @boutonDescendre.
  ///
  /// In fr, this message translates to:
  /// **'Je descends ici'**
  String get boutonDescendre;

  /// No description provided for @descenteEnregistree.
  ///
  /// In fr, this message translates to:
  /// **'Arrêt demandé : la course se termine dès que le taxi s\'arrête.'**
  String get descenteEnregistree;

  /// No description provided for @descenteRappelChauffeur.
  ///
  /// In fr, this message translates to:
  /// **'Le chauffeur peut aussi confirmer la dépose de son côté.'**
  String get descenteRappelChauffeur;

  /// No description provided for @finTitre.
  ///
  /// In fr, this message translates to:
  /// **'Vous êtes arrivé'**
  String get finTitre;

  /// No description provided for @finDetail.
  ///
  /// In fr, this message translates to:
  /// **'{places} · {ligne} · payé en espèces'**
  String finDetail(String places, String ligne);

  /// No description provided for @finNoter.
  ///
  /// In fr, this message translates to:
  /// **'Notez le chauffeur'**
  String get finNoter;

  /// No description provided for @finEtoile.
  ///
  /// In fr, this message translates to:
  /// **'{n} étoile(s) sur 5'**
  String finEtoile(int n);

  /// No description provided for @boutonEnvoyerNote.
  ///
  /// In fr, this message translates to:
  /// **'Envoyer la note'**
  String get boutonEnvoyerNote;

  /// No description provided for @finNoteEnvoyee.
  ///
  /// In fr, this message translates to:
  /// **'Votre note : {n}/5. Merci.'**
  String finNoteEnvoyee(int n);

  /// No description provided for @boutonSignaler.
  ///
  /// In fr, this message translates to:
  /// **'Signaler un problème avec ce chauffeur'**
  String get boutonSignaler;

  /// No description provided for @signalerTitre.
  ///
  /// In fr, this message translates to:
  /// **'Quel est le problème ?'**
  String get signalerTitre;

  /// No description provided for @signalementEnvoye.
  ///
  /// In fr, this message translates to:
  /// **'Signalement envoyé au support.'**
  String get signalementEnvoye;

  /// No description provided for @motifConduiteDangereuse.
  ///
  /// In fr, this message translates to:
  /// **'Conduite dangereuse'**
  String get motifConduiteDangereuse;

  /// No description provided for @motifComportement.
  ///
  /// In fr, this message translates to:
  /// **'Comportement'**
  String get motifComportement;

  /// No description provided for @motifTarifNonRespecte.
  ///
  /// In fr, this message translates to:
  /// **'Tarif non respecté'**
  String get motifTarifNonRespecte;

  /// No description provided for @motifAbsentAuRendezVous.
  ///
  /// In fr, this message translates to:
  /// **'Absent au rendez-vous'**
  String get motifAbsentAuRendezVous;

  /// No description provided for @motifAutre.
  ///
  /// In fr, this message translates to:
  /// **'Autre'**
  String get motifAutre;

  /// No description provided for @boutonRetourAccueil.
  ///
  /// In fr, this message translates to:
  /// **'Retour à l\'accueil'**
  String get boutonRetourAccueil;

  /// No description provided for @finReservationRefusee.
  ///
  /// In fr, this message translates to:
  /// **'Le chauffeur a refusé la demande. Choisissez un autre taxi.'**
  String get finReservationRefusee;

  /// No description provided for @finReservationExpiree.
  ///
  /// In fr, this message translates to:
  /// **'Sans réponse, la demande a expiré. Choisissez un autre taxi.'**
  String get finReservationExpiree;

  /// No description provided for @finReservationAnnuleeClient.
  ///
  /// In fr, this message translates to:
  /// **'Réservation annulée.'**
  String get finReservationAnnuleeClient;

  /// No description provided for @finReservationAnnuleeAutre.
  ///
  /// In fr, this message translates to:
  /// **'Réservation annulée par le chauffeur ou le système.'**
  String get finReservationAnnuleeAutre;

  /// No description provided for @finReservationNonPresentee.
  ///
  /// In fr, this message translates to:
  /// **'Le chauffeur vous a marqué absent au point de prise en charge.'**
  String get finReservationNonPresentee;

  /// No description provided for @historiqueTitre.
  ///
  /// In fr, this message translates to:
  /// **'Historique'**
  String get historiqueTitre;

  /// No description provided for @historiqueVide.
  ///
  /// In fr, this message translates to:
  /// **'Aucun trajet pour l\'instant.'**
  String get historiqueVide;

  /// No description provided for @historiqueTransitions.
  ///
  /// In fr, this message translates to:
  /// **'Étapes'**
  String get historiqueTransitions;

  /// No description provided for @boutonNoter.
  ///
  /// In fr, this message translates to:
  /// **'Noter le chauffeur'**
  String get boutonNoter;

  /// No description provided for @acteurClient.
  ///
  /// In fr, this message translates to:
  /// **'vous'**
  String get acteurClient;

  /// No description provided for @acteurChauffeur.
  ///
  /// In fr, this message translates to:
  /// **'chauffeur'**
  String get acteurChauffeur;

  /// No description provided for @acteurSysteme.
  ///
  /// In fr, this message translates to:
  /// **'système'**
  String get acteurSysteme;

  /// No description provided for @placesUnite.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{place} other{places}}'**
  String placesUnite(int n);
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
