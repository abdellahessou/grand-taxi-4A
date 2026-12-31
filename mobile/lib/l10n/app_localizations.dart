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
  /// **'TaxiKbir · Client'**
  String get titreClient;

  /// No description provided for @titreChauffeur.
  ///
  /// In fr, this message translates to:
  /// **'TaxiKbir · Chauffeur'**
  String get titreChauffeur;

  /// No description provided for @connexionTitre.
  ///
  /// In fr, this message translates to:
  /// **'Connexion'**
  String get connexionTitre;

  /// No description provided for @connexionSousTitre.
  ///
  /// In fr, this message translates to:
  /// **'TaxiKbir'**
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

  /// No description provided for @roleAdmin.
  ///
  /// In fr, this message translates to:
  /// **'administrateur'**
  String get roleAdmin;

  /// No description provided for @roleSupport.
  ///
  /// In fr, this message translates to:
  /// **'support'**
  String get roleSupport;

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
  /// **'TaxiKbir'**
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
  /// **'Depuis {depart} · les trajets les plus pratiques d\'abord'**
  String taxisSousTitre(String depart);

  /// No description provided for @votrePosition.
  ///
  /// In fr, this message translates to:
  /// **'Votre position'**
  String get votrePosition;

  /// No description provided for @carteTaxi.
  ///
  /// In fr, this message translates to:
  /// **'Taxi n° {numero}, {ligne}, {n, plural, =1{1 place libre} other{{n} places libres}}'**
  String carteTaxi(String numero, String ligne, int n);

  /// No description provided for @boutonCherche.
  ///
  /// In fr, this message translates to:
  /// **'Je cherche un taxi'**
  String get boutonCherche;

  /// No description provided for @chercheTitre.
  ///
  /// In fr, this message translates to:
  /// **'Je cherche un taxi'**
  String get chercheTitre;

  /// No description provided for @chercheVers.
  ///
  /// In fr, this message translates to:
  /// **'Vers {lieu}'**
  String chercheVers(String lieu);

  /// No description provided for @chercheExplication.
  ///
  /// In fr, this message translates to:
  /// **'Les chauffeurs qui arrivent vers vous sur la bonne ligne verront où vous prendre sur leur ligne, le nombre de places et l\'arrêt de descente. Ils ne verront ni votre nom, ni votre numéro, ni votre position exacte. Vous n\'êtes visible que tant que cet écran est ouvert, et vous pouvez arrêter quand vous voulez.'**
  String get chercheExplication;

  /// No description provided for @chercheActiver.
  ///
  /// In fr, this message translates to:
  /// **'Devenir visible'**
  String get chercheActiver;

  /// No description provided for @chercheVisibleTitre.
  ///
  /// In fr, this message translates to:
  /// **'Vous êtes visible des chauffeurs'**
  String get chercheVisibleTitre;

  /// No description provided for @chercheVisibleTexte.
  ///
  /// In fr, this message translates to:
  /// **'Gardez cet écran ouvert. Quand un chauffeur vous propose une place, vous répondez Oui ou Non.'**
  String get chercheVisibleTexte;

  /// No description provided for @chercheResume.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{1 place} other{{n} places}} vers {lieu}'**
  String chercheResume(int n, String lieu);

  /// No description provided for @chercheSansReseauTitre.
  ///
  /// In fr, this message translates to:
  /// **'Connexion perdue'**
  String get chercheSansReseauTitre;

  /// No description provided for @chercheSansReseauTexte.
  ///
  /// In fr, this message translates to:
  /// **'Sans réseau, vous n\'êtes plus visible au bout d\'une minute. La recherche reprend dès que la connexion revient.'**
  String get chercheSansReseauTexte;

  /// No description provided for @chercheArreter.
  ///
  /// In fr, this message translates to:
  /// **'Arrêter de chercher'**
  String get chercheArreter;

  /// No description provided for @propositionTitre.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{Le taxi n° {numero} vous propose une place} other{Le taxi n° {numero} vous propose {n} places}}'**
  String propositionTitre(String numero, int n);

  /// No description provided for @propositionPrix.
  ///
  /// In fr, this message translates to:
  /// **'{total} DH à payer à bord ({tarif} DH par place)'**
  String propositionPrix(String total, String tarif);

  /// No description provided for @propositionTarifNuit.
  ///
  /// In fr, this message translates to:
  /// **'Tarif de nuit'**
  String get propositionTarifNuit;

  /// No description provided for @propositionArrivee.
  ///
  /// In fr, this message translates to:
  /// **'Il arrive dans environ {min} min'**
  String propositionArrivee(int min);

  /// No description provided for @propositionSurPlace.
  ///
  /// In fr, this message translates to:
  /// **'Le taxi vous prend là où vous êtes'**
  String get propositionSurPlace;

  /// No description provided for @propositionMarche.
  ///
  /// In fr, this message translates to:
  /// **'Point de montée à {m} m de vous'**
  String propositionMarche(int m);

  /// No description provided for @propositionDescente.
  ///
  /// In fr, this message translates to:
  /// **'Descente vers {arret}'**
  String propositionDescente(String arret);

  /// No description provided for @propositionOui.
  ///
  /// In fr, this message translates to:
  /// **'Oui, je prends ce taxi'**
  String get propositionOui;

  /// No description provided for @propositionNon.
  ///
  /// In fr, this message translates to:
  /// **'Non merci'**
  String get propositionNon;

  /// No description provided for @propositionExpiree.
  ///
  /// In fr, this message translates to:
  /// **'La proposition du taxi n° {numero} a expiré.'**
  String propositionExpiree(String numero);

  /// No description provided for @propositionRetiree.
  ///
  /// In fr, this message translates to:
  /// **'La proposition du taxi n° {numero} n\'est plus valable.'**
  String propositionRetiree(String numero);

  /// No description provided for @ficheTitre.
  ///
  /// In fr, this message translates to:
  /// **'Taxi'**
  String get ficheTitre;

  /// No description provided for @ficheFermer.
  ///
  /// In fr, this message translates to:
  /// **'Fermer la fiche'**
  String get ficheFermer;

  /// No description provided for @fichePlacesLibres.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{1 place libre} other{{n} places libres}}'**
  String fichePlacesLibres(int n);

  /// No description provided for @ficheALaStation.
  ///
  /// In fr, this message translates to:
  /// **'encore à la station'**
  String get ficheALaStation;

  /// No description provided for @ficheDistance.
  ///
  /// In fr, this message translates to:
  /// **'À {distance} de vous'**
  String ficheDistance(String distance);

  /// No description provided for @ficheDistanceTemps.
  ///
  /// In fr, this message translates to:
  /// **'À {distance} de vous, environ {min} min'**
  String ficheDistanceTemps(String distance, int min);

  /// No description provided for @ficheNombrePlaces.
  ///
  /// In fr, this message translates to:
  /// **'Nombre de places'**
  String get ficheNombrePlaces;

  /// No description provided for @ficheDescente.
  ///
  /// In fr, this message translates to:
  /// **'Descente : {arret}'**
  String ficheDescente(String arret);

  /// No description provided for @ficheDemander.
  ///
  /// In fr, this message translates to:
  /// **'Demander ce taxi'**
  String get ficheDemander;

  /// No description provided for @ficheTaxiParti.
  ///
  /// In fr, this message translates to:
  /// **'Ce taxi n\'est plus disponible. Choisissez-en un autre sur la carte.'**
  String get ficheTaxiParti;

  /// No description provided for @blocageComplet.
  ///
  /// In fr, this message translates to:
  /// **'Ce taxi est complet. Choisissez-en un autre sur la carte.'**
  String get blocageComplet;

  /// No description provided for @blocageSansReseau.
  ///
  /// In fr, this message translates to:
  /// **'Connexion perdue : les taxis ne sont plus suivis. La carte revient avec le réseau.'**
  String get blocageSansReseau;

  /// No description provided for @blocageSansPosition.
  ///
  /// In fr, this message translates to:
  /// **'Votre position est nécessaire pour demander un taxi.'**
  String get blocageSansPosition;

  /// No description provided for @blocageNonAJour.
  ///
  /// In fr, this message translates to:
  /// **'La position de ce taxi n\'est pas à jour.'**
  String get blocageNonAJour;

  /// No description provided for @blocageHorsCorridor.
  ///
  /// In fr, this message translates to:
  /// **'Vous êtes trop loin de la ligne de ce taxi.'**
  String get blocageHorsCorridor;

  /// No description provided for @blocageStation.
  ///
  /// In fr, this message translates to:
  /// **'Ce taxi est encore à la station. Il se demande sur place, ou d\'ailleurs une fois parti.'**
  String get blocageStation;

  /// No description provided for @blocageDejaPasse.
  ///
  /// In fr, this message translates to:
  /// **'Ce taxi vous a déjà dépassé.'**
  String get blocageDejaPasse;

  /// No description provided for @blocageAucunArret.
  ///
  /// In fr, this message translates to:
  /// **'Vous êtes au bout de cette ligne : aucun arrêt après vous.'**
  String get blocageAucunArret;

  /// No description provided for @blocagePlaces.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{Il ne reste qu\'une place dans ce taxi.} other{Il ne reste que {n} places dans ce taxi.}}'**
  String blocagePlaces(int n);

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

  /// No description provided for @trajetCroise.
  ///
  /// In fr, this message translates to:
  /// **'Ligne croisée · descente à {metres} m de votre destination'**
  String trajetCroise(int metres);

  /// No description provided for @marcheMinutes.
  ///
  /// In fr, this message translates to:
  /// **'{minutes} min à pied en tout'**
  String marcheMinutes(int minutes);

  /// No description provided for @finMarche.
  ///
  /// In fr, this message translates to:
  /// **'Il vous reste environ {metres} m à pied jusqu\'à votre destination.'**
  String finMarche(int metres);

  /// No description provided for @suiviDeviation.
  ///
  /// In fr, this message translates to:
  /// **'Votre taxi a quitté sa ligne (travaux ou imprévu). Vous pouvez annuler sans que cela compte contre vous.'**
  String get suiviDeviation;

  /// No description provided for @chDeviation.
  ///
  /// In fr, this message translates to:
  /// **'Hors ligne : vous n\'êtes plus proposé aux clients'**
  String get chDeviation;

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

  /// No description provided for @suiviVerifier.
  ///
  /// In fr, this message translates to:
  /// **'Vérifiez l\'immatriculation avant de monter'**
  String get suiviVerifier;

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

  /// No description provided for @suiviSansNouvelles.
  ///
  /// In fr, this message translates to:
  /// **'Aucune nouvelle du taxi depuis 1 minute. Sans position, la réservation sera annulée automatiquement.'**
  String get suiviSansNouvelles;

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

  /// No description provided for @prixAPayer.
  ///
  /// In fr, this message translates to:
  /// **'Prix à payer au chauffeur : {montant} DH'**
  String prixAPayer(String montant);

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

  /// No description provided for @chServiceTitre.
  ///
  /// In fr, this message translates to:
  /// **'Démarrer le service'**
  String get chServiceTitre;

  /// No description provided for @chServiceSousTitre.
  ///
  /// In fr, this message translates to:
  /// **'À faire à l\'arrêt, avant de quitter la station.'**
  String get chServiceSousTitre;

  /// No description provided for @chMaLigne.
  ///
  /// In fr, this message translates to:
  /// **'MA LIGNE'**
  String get chMaLigne;

  /// No description provided for @chMonVehicule.
  ///
  /// In fr, this message translates to:
  /// **'MON VÉHICULE'**
  String get chMonVehicule;

  /// No description provided for @chVehicule.
  ///
  /// In fr, this message translates to:
  /// **'Taxi n° {numero} · {immatriculation}'**
  String chVehicule(String numero, String immatriculation);

  /// No description provided for @chAucunVehicule.
  ///
  /// In fr, this message translates to:
  /// **'Aucun véhicule validé n\'est relié à votre compte. Contactez l\'administrateur.'**
  String get chAucunVehicule;

  /// No description provided for @chPlacesDepart.
  ///
  /// In fr, this message translates to:
  /// **'PLACES LIBRES AU DÉPART'**
  String get chPlacesDepart;

  /// No description provided for @chDejaABord.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =0{Aucun passager à bord} =1{1 passager déjà à bord} other{{n} passagers déjà à bord}}'**
  String chDejaABord(int n);

  /// No description provided for @chBoutonDemarrer.
  ///
  /// In fr, this message translates to:
  /// **'Démarrer'**
  String get chBoutonDemarrer;

  /// No description provided for @chMoins.
  ///
  /// In fr, this message translates to:
  /// **'Une place libre de moins'**
  String get chMoins;

  /// No description provided for @chPlus.
  ///
  /// In fr, this message translates to:
  /// **'Une place libre de plus'**
  String get chPlus;

  /// No description provided for @chEnService.
  ///
  /// In fr, this message translates to:
  /// **'En service · {ligne}'**
  String chEnService(String ligne);

  /// No description provided for @chPlacesLibres.
  ///
  /// In fr, this message translates to:
  /// **'PLACES LIBRES'**
  String get chPlacesLibres;

  /// No description provided for @chResumePlaces.
  ///
  /// In fr, this message translates to:
  /// **'{aBord} à bord · {reservees, plural, =0{0 réservée} =1{1 réservée} other{{reservees} réservées}}'**
  String chResumePlaces(int aBord, int reservees);

  /// No description provided for @chClientCarte.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{Client en attente, 1 place, à {m} m} other{Client en attente, {n} places, à {m} m}}'**
  String chClientCarte(int n, int m);

  /// No description provided for @chClientTitre.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{1 place} other{{n} places}} · à {distance}'**
  String chClientTitre(int n, String distance);

  /// No description provided for @chClientTrajet.
  ///
  /// In fr, this message translates to:
  /// **'{montee} → {descente}'**
  String chClientTrajet(String montee, String descente);

  /// No description provided for @chProposer.
  ///
  /// In fr, this message translates to:
  /// **'PROPOSER'**
  String get chProposer;

  /// No description provided for @chSuivant.
  ///
  /// In fr, this message translates to:
  /// **'SUIVANT'**
  String get chSuivant;

  /// No description provided for @chClientStation.
  ///
  /// In fr, this message translates to:
  /// **'Quittez la station pour proposer à ce client'**
  String get chClientStation;

  /// No description provided for @chPropositionAttente.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{1 place proposée} other{{n} places proposées}} · {s} s'**
  String chPropositionAttente(int n, int s);

  /// No description provided for @chPropositionRetirer.
  ///
  /// In fr, this message translates to:
  /// **'ANNULER'**
  String get chPropositionRetirer;

  /// No description provided for @chPropositionRefusee.
  ///
  /// In fr, this message translates to:
  /// **'Le client a dit non.'**
  String get chPropositionRefusee;

  /// No description provided for @chPropositionExpiree.
  ///
  /// In fr, this message translates to:
  /// **'Le client n\'a pas répondu.'**
  String get chPropositionExpiree;

  /// No description provided for @chPropositionAnnulee.
  ///
  /// In fr, this message translates to:
  /// **'Ce client ne cherche plus de taxi.'**
  String get chPropositionAnnulee;

  /// No description provided for @chMonte.
  ///
  /// In fr, this message translates to:
  /// **'MONTÉ'**
  String get chMonte;

  /// No description provided for @chDescendu.
  ///
  /// In fr, this message translates to:
  /// **'DESCENDU'**
  String get chDescendu;

  /// No description provided for @chAideMonteDescendu.
  ///
  /// In fr, this message translates to:
  /// **'Un appui par passager qui monte ou descend sans l\'app. Les réservations se comptent seules.'**
  String get chAideMonteDescendu;

  /// No description provided for @chHorsLigneMonte.
  ///
  /// In fr, this message translates to:
  /// **'Hors ligne : MONTÉ et DESCENDU reviennent avec le réseau.'**
  String get chHorsLigneMonte;

  /// No description provided for @chFinService.
  ///
  /// In fr, this message translates to:
  /// **'Fin de service (appui long)'**
  String get chFinService;

  /// No description provided for @chAppuiLong.
  ///
  /// In fr, this message translates to:
  /// **'Appui long pour confirmer'**
  String get chAppuiLong;

  /// No description provided for @chHorsLigne.
  ///
  /// In fr, this message translates to:
  /// **'Hors ligne · reconnexion automatique…'**
  String get chHorsLigne;

  /// No description provided for @chDeposeTitre.
  ///
  /// In fr, this message translates to:
  /// **'Dépose · {arret}'**
  String chDeposeTitre(String arret);

  /// No description provided for @chDeposeDetail.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{1 place réservée} other{{n} places réservées}} · client à bord'**
  String chDeposeDetail(int n);

  /// No description provided for @chDepose.
  ///
  /// In fr, this message translates to:
  /// **'DÉPOSÉ'**
  String get chDepose;

  /// No description provided for @chDeposeAide.
  ///
  /// In fr, this message translates to:
  /// **'En temps normal, la dépose est détectée seule près de la destination. Sans réseau, confirmez-la ici : elle sera envoyée au retour de la connexion.'**
  String get chDeposeAide;

  /// No description provided for @chDeposesEnAttente.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{1 dépose en attente du réseau} other{{n} déposes en attente du réseau}}'**
  String chDeposesEnAttente(int n);

  /// No description provided for @chDeposeEnvoyee.
  ///
  /// In fr, this message translates to:
  /// **'Dépose confirmée.'**
  String get chDeposeEnvoyee;

  /// No description provided for @chDeposeEnFile.
  ///
  /// In fr, this message translates to:
  /// **'Dépose enregistrée : elle sera envoyée au retour du réseau.'**
  String get chDeposeEnFile;

  /// No description provided for @chTerminusTitre.
  ///
  /// In fr, this message translates to:
  /// **'Terminus dans {m} m'**
  String chTerminusTitre(int m);

  /// No description provided for @chTerminus.
  ///
  /// In fr, this message translates to:
  /// **'TERMINUS · TOUT LE MONDE DESCEND'**
  String get chTerminus;

  /// No description provided for @chTerminusAide.
  ///
  /// In fr, this message translates to:
  /// **'Appui long : les clients à bord sont déposés et toutes les places redeviennent libres.'**
  String get chTerminusAide;

  /// No description provided for @chTerminusFait.
  ///
  /// In fr, this message translates to:
  /// **'Terminus : toutes les places sont libres.'**
  String get chTerminusFait;

  /// No description provided for @chInverseTitre.
  ///
  /// In fr, this message translates to:
  /// **'Repartir dans l\'autre sens ?'**
  String get chInverseTitre;

  /// No description provided for @chPlusTard.
  ///
  /// In fr, this message translates to:
  /// **'Plus tard'**
  String get chPlusTard;

  /// No description provided for @chNouvelleDemande.
  ///
  /// In fr, this message translates to:
  /// **'Nouvelle demande'**
  String get chNouvelleDemande;

  /// No description provided for @chDemandePlaces.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{1 place} other{{n} places}}'**
  String chDemandePlaces(int n);

  /// No description provided for @chDemandeDevant.
  ///
  /// In fr, this message translates to:
  /// **'{arret} · {m} m devant'**
  String chDemandeDevant(String arret, int m);

  /// No description provided for @chDemandeVa.
  ///
  /// In fr, this message translates to:
  /// **'Va à {arret}, sur votre ligne'**
  String chDemandeVa(String arret);

  /// No description provided for @chDemandeTaxi.
  ///
  /// In fr, this message translates to:
  /// **'Taxi : {aBord} à bord · {libres, plural, =0{0 libre} =1{1 libre} other{{libres} libres}}'**
  String chDemandeTaxi(int aBord, int libres);

  /// No description provided for @chExpireDans.
  ///
  /// In fr, this message translates to:
  /// **'Expire dans {s} s'**
  String chExpireDans(int s);

  /// No description provided for @chAccepter.
  ///
  /// In fr, this message translates to:
  /// **'ACCEPTER'**
  String get chAccepter;

  /// No description provided for @chRefuser.
  ///
  /// In fr, this message translates to:
  /// **'REFUSER'**
  String get chRefuser;

  /// No description provided for @chAutresDemandes.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =1{+1 autre demande} other{+{n} autres demandes}}'**
  String chAutresDemandes(int n);

  /// No description provided for @chClientA.
  ///
  /// In fr, this message translates to:
  /// **'Client à {m} m'**
  String chClientA(int m);

  /// No description provided for @chPecDetail.
  ///
  /// In fr, this message translates to:
  /// **'{arret} · {n, plural, =1{1 place réservée} other{{n} places réservées}}'**
  String chPecDetail(String arret, int n);

  /// No description provided for @chPecCompteurs.
  ///
  /// In fr, this message translates to:
  /// **'{aBord} à bord · {reservees} réservées · {libres} libres'**
  String chPecCompteurs(int aBord, int reservees, int libres);

  /// No description provided for @chABord.
  ///
  /// In fr, this message translates to:
  /// **'À BORD'**
  String get chABord;

  /// No description provided for @chAbsent.
  ///
  /// In fr, this message translates to:
  /// **'ABSENT'**
  String get chAbsent;

  /// No description provided for @chAbsentDans.
  ///
  /// In fr, this message translates to:
  /// **'possible dans {temps}'**
  String chAbsentDans(String temps);

  /// No description provided for @chAbsentApresAttente.
  ///
  /// In fr, this message translates to:
  /// **'possible après l\'attente au point de prise en charge'**
  String get chAbsentApresAttente;

  /// No description provided for @chAbsentPossible.
  ///
  /// In fr, this message translates to:
  /// **'possible maintenant'**
  String get chAbsentPossible;

  /// No description provided for @chAbandonner.
  ///
  /// In fr, this message translates to:
  /// **'Abandonner la course (appui long)'**
  String get chAbandonner;

  /// No description provided for @chPositionIndisponible.
  ///
  /// In fr, this message translates to:
  /// **'Position GPS indisponible : la position n\'est plus envoyée.'**
  String get chPositionIndisponible;

  /// No description provided for @chPointClient.
  ///
  /// In fr, this message translates to:
  /// **'Client'**
  String get chPointClient;

  /// No description provided for @chPointTaxi.
  ///
  /// In fr, this message translates to:
  /// **'Mon taxi'**
  String get chPointTaxi;

  /// No description provided for @chRecentrer.
  ///
  /// In fr, this message translates to:
  /// **'Recentrer la carte sur mon taxi'**
  String get chRecentrer;

  /// No description provided for @chCarteSansPosition.
  ///
  /// In fr, this message translates to:
  /// **'Votre position n\'est pas disponible. Vérifiez que la localisation est activée.'**
  String get chCarteSansPosition;

  /// No description provided for @lienInscription.
  ///
  /// In fr, this message translates to:
  /// **'Pas encore de compte ? S\'inscrire'**
  String get lienInscription;

  /// No description provided for @connexionChauffeurAide.
  ///
  /// In fr, this message translates to:
  /// **'Votre compte est créé par l\'administration. Connectez-vous avec le mot de passe temporaire reçu par SMS.'**
  String get connexionChauffeurAide;

  /// No description provided for @inscriptionTitre.
  ///
  /// In fr, this message translates to:
  /// **'Créer un compte'**
  String get inscriptionTitre;

  /// No description provided for @champPrenom.
  ///
  /// In fr, this message translates to:
  /// **'Prénom'**
  String get champPrenom;

  /// No description provided for @prenomAide.
  ///
  /// In fr, this message translates to:
  /// **'Le chauffeur l\'utilisera pour vous appeler à la prise en charge.'**
  String get prenomAide;

  /// No description provided for @prenomRequis.
  ///
  /// In fr, this message translates to:
  /// **'Saisissez votre prénom'**
  String get prenomRequis;

  /// No description provided for @consentementCase.
  ///
  /// In fr, this message translates to:
  /// **'J\'ai lu la page de confidentialité et j\'accepte le traitement de mes données.'**
  String get consentementCase;

  /// No description provided for @consentementRequis.
  ///
  /// In fr, this message translates to:
  /// **'Cochez cette case pour créer votre compte.'**
  String get consentementRequis;

  /// No description provided for @confidentialiteLien.
  ///
  /// In fr, this message translates to:
  /// **'Lire la page de confidentialité'**
  String get confidentialiteLien;

  /// No description provided for @inscriptionBouton.
  ///
  /// In fr, this message translates to:
  /// **'Créer mon compte'**
  String get inscriptionBouton;

  /// No description provided for @mdpTitre.
  ///
  /// In fr, this message translates to:
  /// **'Changer le mot de passe'**
  String get mdpTitre;

  /// No description provided for @mdpObligatoireExplication.
  ///
  /// In fr, this message translates to:
  /// **'Vous êtes connecté avec un mot de passe temporaire. Choisissez votre mot de passe pour continuer.'**
  String get mdpObligatoireExplication;

  /// No description provided for @mdpTemporaireChamp.
  ///
  /// In fr, this message translates to:
  /// **'Mot de passe temporaire'**
  String get mdpTemporaireChamp;

  /// No description provided for @mdpActuelChamp.
  ///
  /// In fr, this message translates to:
  /// **'Mot de passe actuel'**
  String get mdpActuelChamp;

  /// No description provided for @mdpNouveauChamp.
  ///
  /// In fr, this message translates to:
  /// **'Nouveau mot de passe'**
  String get mdpNouveauChamp;

  /// No description provided for @mdpConfirmationChamp.
  ///
  /// In fr, this message translates to:
  /// **'Confirmez le mot de passe'**
  String get mdpConfirmationChamp;

  /// No description provided for @mdpRegles.
  ///
  /// In fr, this message translates to:
  /// **'Au moins {n} caractères, différent de votre numéro de téléphone.'**
  String mdpRegles(int n);

  /// No description provided for @mdpTropCourt.
  ///
  /// In fr, this message translates to:
  /// **'Au moins {n} caractères.'**
  String mdpTropCourt(int n);

  /// No description provided for @mdpTropLong.
  ///
  /// In fr, this message translates to:
  /// **'Au plus {n} caractères.'**
  String mdpTropLong(int n);

  /// No description provided for @mdpEgalTelephone.
  ///
  /// In fr, this message translates to:
  /// **'Le mot de passe ne doit pas être votre numéro de téléphone.'**
  String get mdpEgalTelephone;

  /// No description provided for @mdpIdentique.
  ///
  /// In fr, this message translates to:
  /// **'Choisissez un mot de passe différent de l\'actuel.'**
  String get mdpIdentique;

  /// No description provided for @mdpDifferents.
  ///
  /// In fr, this message translates to:
  /// **'Les deux mots de passe ne sont pas identiques.'**
  String get mdpDifferents;

  /// No description provided for @mdpBouton.
  ///
  /// In fr, this message translates to:
  /// **'Enregistrer le mot de passe'**
  String get mdpBouton;

  /// No description provided for @mdpChange.
  ///
  /// In fr, this message translates to:
  /// **'Mot de passe changé. Vos autres appareils devront se reconnecter.'**
  String get mdpChange;

  /// No description provided for @profilTitre.
  ///
  /// In fr, this message translates to:
  /// **'Mon profil'**
  String get profilTitre;

  /// No description provided for @profilNote.
  ///
  /// In fr, this message translates to:
  /// **'Note moyenne'**
  String get profilNote;

  /// No description provided for @profilSansNote.
  ///
  /// In fr, this message translates to:
  /// **'Pas encore de note'**
  String get profilSansNote;

  /// No description provided for @profilCourses.
  ///
  /// In fr, this message translates to:
  /// **'Courses terminées'**
  String get profilCourses;

  /// No description provided for @profilTaxi.
  ///
  /// In fr, this message translates to:
  /// **'Taxi'**
  String get profilTaxi;

  /// No description provided for @profilImmatriculation.
  ///
  /// In fr, this message translates to:
  /// **'Immatriculation'**
  String get profilImmatriculation;

  /// No description provided for @profilFinAgrement.
  ///
  /// In fr, this message translates to:
  /// **'Fin de l\'agrément'**
  String get profilFinAgrement;

  /// No description provided for @profilFinPermis.
  ///
  /// In fr, this message translates to:
  /// **'Fin du permis de confiance'**
  String get profilFinPermis;

  /// No description provided for @profilCorrectionSupport.
  ///
  /// In fr, this message translates to:
  /// **'Une information est fausse ? Contactez le support pour la corriger.'**
  String get profilCorrectionSupport;

  /// No description provided for @profilMembreDepuis.
  ///
  /// In fr, this message translates to:
  /// **'Membre depuis'**
  String get profilMembreDepuis;

  /// No description provided for @chHistoriqueTitre.
  ///
  /// In fr, this message translates to:
  /// **'Mes services'**
  String get chHistoriqueTitre;

  /// No description provided for @chHistoriqueVide.
  ///
  /// In fr, this message translates to:
  /// **'Aucun service terminé pour l\'instant.'**
  String get chHistoriqueVide;

  /// No description provided for @chHistoriquePlus.
  ///
  /// In fr, this message translates to:
  /// **'Services plus anciens'**
  String get chHistoriquePlus;

  /// No description provided for @chHistoriqueCourses.
  ///
  /// In fr, this message translates to:
  /// **'{n, plural, =0{aucune course} =1{1 course} other{{n} courses}}'**
  String chHistoriqueCourses(int n);

  /// No description provided for @chDetailServiceTitre.
  ///
  /// In fr, this message translates to:
  /// **'Détail du service'**
  String get chDetailServiceTitre;

  /// No description provided for @chDetailAucuneReservation.
  ///
  /// In fr, this message translates to:
  /// **'Aucune réservation par l\'app pendant ce service.'**
  String get chDetailAucuneReservation;

  /// No description provided for @chTrajetCroise.
  ///
  /// In fr, this message translates to:
  /// **'Trajet croisé'**
  String get chTrajetCroise;

  /// No description provided for @confidentialiteTitre.
  ///
  /// In fr, this message translates to:
  /// **'Confidentialité'**
  String get confidentialiteTitre;

  /// No description provided for @confDonneesTitre.
  ///
  /// In fr, this message translates to:
  /// **'Données gardées'**
  String get confDonneesTitre;

  /// No description provided for @confDonneesTexte.
  ///
  /// In fr, this message translates to:
  /// **'Votre prénom, votre numéro de téléphone, votre mot de passe (sous forme chiffrée, jamais lisible), vos réservations et les évaluations que vous donnez. Pour les chauffeurs, en plus : nom, numéro de CIN, permis de confiance, véhicule et agrément.'**
  String get confDonneesTexte;

  /// No description provided for @confUsageTitre.
  ///
  /// In fr, this message translates to:
  /// **'À quoi elles servent'**
  String get confUsageTitre;

  /// No description provided for @confUsageTexte.
  ///
  /// In fr, this message translates to:
  /// **'À vous identifier, à mettre en relation clients et chauffeurs, à suivre les courses et à produire des statistiques anonymes par ligne. Votre position sert à chercher un taxi, à calculer le temps d\'arrivée du taxi dont vous ouvrez la fiche et à suivre votre réservation. Pendant ce suivi, elle reste sur votre téléphone. Votre point de départ et votre destination sont gardés avec la réservation. Si vous appuyez sur « Je cherche un taxi », votre position, votre destination et votre nombre de places sont envoyés au serveur, qui vous rend visible des chauffeurs de la bonne ligne.'**
  String get confUsageTexte;

  /// No description provided for @confChauffeurTitre.
  ///
  /// In fr, this message translates to:
  /// **'Ce que voit le chauffeur'**
  String get confChauffeurTitre;

  /// No description provided for @confChauffeurTexte.
  ///
  /// In fr, this message translates to:
  /// **'Votre prénom, de l\'acceptation de la réservation jusqu\'à la dépose, et jamais votre numéro. Il voit aussi où vous prendre et où vous déposer sur sa ligne, mais pas vos points exacts de départ et de destination. Quand vous cherchez un taxi, avant toute réservation, il voit seulement le point de montée sur sa ligne, le nombre de places et l\'arrêt de descente : ni votre prénom, ni votre numéro, ni votre position exacte. Le CIN d\'un chauffeur n\'est visible que de l\'administration ; le support n\'en voit qu\'une partie.'**
  String get confChauffeurTexte;

  /// No description provided for @confAdministrationTitre.
  ///
  /// In fr, this message translates to:
  /// **'Ce que voit l\'administration'**
  String get confAdministrationTitre;

  /// No description provided for @confAdministrationTexte.
  ///
  /// In fr, this message translates to:
  /// **'L\'administrateur voit sur une carte la position des taxis en service, avec le numéro du taxi, sa ligne et ses places libres. Cette carte ne montre ni le nom ni le téléphone du chauffeur, ni l\'immatriculation. Le support n\'y a pas accès. La position des clients n\'y apparaît pas.'**
  String get confAdministrationTexte;

  /// No description provided for @confConservationTitre.
  ///
  /// In fr, this message translates to:
  /// **'Ce qui est gardé et combien de temps'**
  String get confConservationTitre;

  /// No description provided for @confConservationTexte.
  ///
  /// In fr, this message translates to:
  /// **'Compte : tant qu\'il existe. Si vous le supprimez, votre numéro, votre prénom, votre mot de passe et l\'identifiant qui sert aux notifications sont effacés tout de suite. Vos réservations, avec leurs points de départ et de destination, vos notes et vos signalements restent enregistrés sans votre nom ni votre numéro. Aucune suppression automatique n\'est programmée. Recherche d\'un taxi : elle disparaît du serveur quand vous arrêtez, quand vous avez une réservation, ou une minute après la fermeture de l\'écran. Proposition d\'un chauffeur : vos points exacts sont effacés dès votre réponse ou la fin du délai ; la proposition reste enregistrée sans eux. Position des taxis : la dernière seulement, jusqu\'à la fin du service ou 5 minutes après le dernier envoi. CIN : tant que le compte chauffeur existe. Journaux techniques du serveur : ils peuvent contenir votre numéro et le texte des SMS, et ils ne sont pas effacés automatiquement.'**
  String get confConservationTexte;

  /// No description provided for @confDroitsTitre.
  ///
  /// In fr, this message translates to:
  /// **'Vos droits (loi 09-08)'**
  String get confDroitsTitre;

  /// No description provided for @confDroitsTexte.
  ///
  /// In fr, this message translates to:
  /// **'Vous avez un droit d\'accès, de rectification et d\'opposition, et vous pouvez supprimer votre compte depuis votre profil. Pour toute demande, contactez le support. Vous pouvez aussi saisir la CNDP (Commission nationale de contrôle de la protection des données à caractère personnel).'**
  String get confDroitsTexte;

  /// No description provided for @confVersion.
  ///
  /// In fr, this message translates to:
  /// **'Version du 30/12/2026'**
  String get confVersion;

  /// No description provided for @confChDonneesTexte.
  ///
  /// In fr, this message translates to:
  /// **'Votre nom, votre prénom, votre numéro de téléphone, votre mot de passe (sous forme chiffrée, jamais lisible), votre numéro de CIN, votre permis de confiance, votre véhicule et son agrément. S\'y ajoutent vos services (date, heures, ligne), les réservations faites dans votre taxi, les places que vous proposez à des clients, vos notes et les signalements.'**
  String get confChDonneesTexte;

  /// No description provided for @confChEnvoiTitre.
  ///
  /// In fr, this message translates to:
  /// **'Quand votre position est envoyée'**
  String get confChEnvoiTitre;

  /// No description provided for @confChEnvoiTexte.
  ///
  /// In fr, this message translates to:
  /// **'Seulement pendant un service. L\'envoi commence quand vous démarrez le service et s\'arrête quand vous le terminez. Entre les deux, votre position part toutes les quelques secondes, même si l\'app est en arrière-plan ; une notification « En service » le rappelle.'**
  String get confChEnvoiTexte;

  /// No description provided for @confChVisibleTitre.
  ///
  /// In fr, this message translates to:
  /// **'Qui voit votre position'**
  String get confChVisibleTitre;

  /// No description provided for @confChVisibleTexte.
  ///
  /// In fr, this message translates to:
  /// **'Tous les clients qui ouvrent la carte, tant qu\'il vous reste une place libre, ceux qui cherchent un trajet sur votre ligne, puis ceux dont vous avez accepté la réservation, jusqu\'à leur montée. Ils voient aussi le numéro du taxi et votre note, et l\'immatriculation une fois la réservation acceptée, mais ni votre nom ni votre téléphone. L\'administrateur voit sur une carte la position des taxis en service, avec le numéro du taxi, sa ligne et ses places libres, sans votre nom. Le support n\'a pas accès à cette carte.'**
  String get confChVisibleTexte;

  /// No description provided for @confChConservationTexte.
  ///
  /// In fr, this message translates to:
  /// **'Votre position : le serveur garde la dernière, jusqu\'à la fin du service ou 5 minutes après le dernier envoi. Vos déplacements ne sont pas enregistrés dans la base de données. Une exception : si un client à bord appuie sur « Je descends ici », la position du taxi à ce moment sert à enregistrer son point de descente. Vos services, vos propositions et les réservations restent enregistrés, avec les points de montée et de descente. Aucune suppression automatique n\'est programmée. Compte, CIN et pièces : tant que votre compte existe. Journaux techniques du serveur : ils peuvent contenir votre numéro et le texte des SMS, dont le mot de passe temporaire, et ils ne sont pas effacés automatiquement.'**
  String get confChConservationTexte;

  /// No description provided for @confChDroitsTexte.
  ///
  /// In fr, this message translates to:
  /// **'Vous avez un droit d\'accès, de rectification et d\'opposition. Vous ne pouvez pas supprimer votre compte vous-même dans l\'app. Pour le demander, ou pour corriger une information, contactez le support. Vous pouvez aussi saisir la CNDP (Commission nationale de contrôle de la protection des données à caractère personnel).'**
  String get confChDroitsTexte;

  /// No description provided for @suppressionTitre.
  ///
  /// In fr, this message translates to:
  /// **'Supprimer mon compte'**
  String get suppressionTitre;

  /// No description provided for @suppressionExplication.
  ///
  /// In fr, this message translates to:
  /// **'Votre prénom, votre numéro et votre mot de passe seront effacés. Vos anciennes réservations restent, sans votre identité, pour les statistiques. Une réservation en cours doit d\'abord être terminée ou annulée. Saisissez votre mot de passe pour confirmer.'**
  String get suppressionExplication;

  /// No description provided for @suppressionBouton.
  ///
  /// In fr, this message translates to:
  /// **'Supprimer'**
  String get suppressionBouton;

  /// No description provided for @annuler.
  ///
  /// In fr, this message translates to:
  /// **'Annuler'**
  String get annuler;

  /// No description provided for @chClientPrenom.
  ///
  /// In fr, this message translates to:
  /// **'Client : {prenom}'**
  String chClientPrenom(String prenom);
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
