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

  @override
  String get rechercheSurTitre => 'Grand Taxi · Rabat';

  @override
  String get rechercheTitre => 'Où allez-vous ?';

  @override
  String get champDepart => 'Départ (position GPS)';

  @override
  String get champDestination => 'Destination';

  @override
  String get destinationIndice => 'Un arrêt, ou appui long sur la carte';

  @override
  String get departLocalisation => 'Localisation en cours…';

  @override
  String get departPosition => 'Position GPS';

  @override
  String departPres(String arret) {
    return 'Près de $arret';
  }

  @override
  String get positionServiceCoupe =>
      'La localisation est désactivée. Activez-la pour trouver les taxis proches.';

  @override
  String get positionPermissionRefusee => 'L\'app a besoin de votre position pendant la recherche.';

  @override
  String get positionPermissionDefinitive =>
      'Position refusée : autorisez-la dans les réglages du téléphone.';

  @override
  String get positionDelai => 'Position introuvable pour l\'instant. Réessayez à l\'extérieur.';

  @override
  String pointSurLigne(String ligne) {
    return 'Point sur $ligne';
  }

  @override
  String get appuiTropLoin => 'Aucune ligne ne passe près de ce point.';

  @override
  String get boutonVoirTaxis => 'Voir les taxis sur mon trajet';

  @override
  String get boutonHistorique => 'Historique';

  @override
  String taxisTitre(String destination) {
    return 'Taxis vers $destination';
  }

  @override
  String taxisSousTitre(String depart) {
    return 'Depuis $depart · classés par temps d\'attente';
  }

  @override
  String taxiNumero(String numero) {
    return 'Taxi n° $numero';
  }

  @override
  String get minutes => 'min';

  @override
  String noteChauffeur(String note) {
    return 'note $note';
  }

  @override
  String get sansNote => 'pas encore noté';

  @override
  String places(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places',
      one: '1 place',
    );
    return '$_temp0';
  }

  @override
  String get ligneCroisee => 'Ligne croisée';

  @override
  String nonAJour(int s) {
    return 'Position non à jour depuis $s s';
  }

  @override
  String get aucuneLigne => 'Aucune ligne ne relie votre position à cette destination.';

  @override
  String get aucunTaxi => 'Aucun taxi en route sur ce trajet pour l\'instant.';

  @override
  String get actualiser => 'Actualiser';

  @override
  String tarifIndicatif(String tarif) {
    return 'Tarif indicatif : $tarif DH par place, payé en espèces à bord.';
  }

  @override
  String tarifNuit(String tarif) {
    return 'La nuit : $tarif DH par place.';
  }

  @override
  String get taxisStation => 'Les taxis encore à la station ne sont pas affichés.';

  @override
  String placesTitre(String numero) {
    return 'Réserver dans le taxi n° $numero';
  }

  @override
  String placesLigne(String ligne, int min) {
    return 'Ligne $ligne · arrive dans $min min';
  }

  @override
  String placesPriseEnCharge(String lieu) {
    return 'Prise en charge : $lieu';
  }

  @override
  String placesDepose(String lieu) {
    return 'Dépose : $lieu';
  }

  @override
  String placesNombre(int n) {
    return 'Nombre de places ($n libres)';
  }

  @override
  String placesToutOuRien(int n) {
    return 'Les $n places sont réservées ensemble : le chauffeur accepte la demande entière ou la refuse.';
  }

  @override
  String get placesInfo =>
      'Votre demande bloque les places le temps que le chauffeur réponde. Paiement en espèces à bord.';

  @override
  String boutonDemander(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: 'Demander $n places',
      one: 'Demander 1 place',
    );
    return '$_temp0';
  }

  @override
  String get attenteTitre => 'Demande envoyée';

  @override
  String attenteTexte(String numero, int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places',
      one: '1 place',
    );
    return 'Le chauffeur du taxi n° $numero a reçu votre demande de $_temp0. Elles sont bloquées pour vous pendant qu\'il répond.';
  }

  @override
  String get attenteExpiration =>
      'Sans réponse, la demande expire et vous revenez à la liste des taxis.';

  @override
  String attenteSecondes(int s) {
    return '$s s';
  }

  @override
  String get boutonAnnulerDemande => 'Annuler la demande';

  @override
  String get boutonAnnulerReservation => 'Annuler la réservation';

  @override
  String get annulerConfirmer => 'Annuler la réservation ?';

  @override
  String get annulerOui => 'Oui, annuler';

  @override
  String get annulerNon => 'Non';

  @override
  String get etatDemandee => 'Demandée';

  @override
  String get etatAcceptee => 'Acceptée';

  @override
  String get etatEnApproche => 'En approche';

  @override
  String get etatABord => 'À bord';

  @override
  String get etatTerminee => 'Terminée';

  @override
  String get etatRefusee => 'Refusée';

  @override
  String get etatAnnulee => 'Annulée';

  @override
  String get etatExpiree => 'Expirée';

  @override
  String get etatNonPresentee => 'Client absent';

  @override
  String suiviArriveDans(String numero, int min) {
    return 'Le taxi n° $numero arrive dans ~$min min';
  }

  @override
  String suiviArrive(String numero) {
    return 'Le taxi n° $numero arrive';
  }

  @override
  String suiviAuPoint(String numero) {
    return 'Le taxi n° $numero est arrivé';
  }

  @override
  String suiviABord(String numero) {
    return 'À bord du taxi n° $numero';
  }

  @override
  String suiviDetail(String ligne, String places) {
    return '$ligne · $places réservée(s)';
  }

  @override
  String get suiviConsigneApproche =>
      'Restez près du point de prise en charge : le chauffeur ne peut pas attendre longtemps.';

  @override
  String get suiviConsigneABord =>
      'Demandez au chauffeur de s\'arrêter quand un point vous convient, puis appuyez sur « Je descends ici ».';

  @override
  String get suiviPositionIndisponible => 'Position du taxi momentanément indisponible.';

  @override
  String get boutonDescendre => 'Je descends ici';

  @override
  String get descenteEnregistree =>
      'Arrêt demandé : la course se termine dès que le taxi s\'arrête.';

  @override
  String get descenteRappelChauffeur => 'Le chauffeur peut aussi confirmer la dépose de son côté.';

  @override
  String get finTitre => 'Vous êtes arrivé';

  @override
  String finDetail(String places, String ligne) {
    return '$places · $ligne · payé en espèces';
  }

  @override
  String get finNoter => 'Notez le chauffeur';

  @override
  String finEtoile(int n) {
    return '$n étoile(s) sur 5';
  }

  @override
  String get boutonEnvoyerNote => 'Envoyer la note';

  @override
  String finNoteEnvoyee(int n) {
    return 'Votre note : $n/5. Merci.';
  }

  @override
  String get boutonSignaler => 'Signaler un problème avec ce chauffeur';

  @override
  String get signalerTitre => 'Quel est le problème ?';

  @override
  String get signalementEnvoye => 'Signalement envoyé au support.';

  @override
  String get motifConduiteDangereuse => 'Conduite dangereuse';

  @override
  String get motifComportement => 'Comportement';

  @override
  String get motifTarifNonRespecte => 'Tarif non respecté';

  @override
  String get motifAbsentAuRendezVous => 'Absent au rendez-vous';

  @override
  String get motifAutre => 'Autre';

  @override
  String get boutonRetourAccueil => 'Retour à l\'accueil';

  @override
  String get finReservationRefusee => 'Le chauffeur a refusé la demande. Choisissez un autre taxi.';

  @override
  String get finReservationExpiree =>
      'Sans réponse, la demande a expiré. Choisissez un autre taxi.';

  @override
  String get finReservationAnnuleeClient => 'Réservation annulée.';

  @override
  String get finReservationAnnuleeAutre => 'Réservation annulée par le chauffeur ou le système.';

  @override
  String get finReservationNonPresentee =>
      'Le chauffeur vous a marqué absent au point de prise en charge.';

  @override
  String get historiqueTitre => 'Historique';

  @override
  String get historiqueVide => 'Aucun trajet pour l\'instant.';

  @override
  String get historiqueTransitions => 'Étapes';

  @override
  String get boutonNoter => 'Noter le chauffeur';

  @override
  String get acteurClient => 'vous';

  @override
  String get acteurChauffeur => 'chauffeur';

  @override
  String get acteurSysteme => 'système';

  @override
  String placesUnite(int n) {
    String _temp0 = intl.Intl.pluralLogic(n, locale: localeName, other: 'places', one: 'place');
    return '$_temp0';
  }
}
