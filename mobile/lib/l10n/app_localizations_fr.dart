// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for French (`fr`).
class AppLocalizationsFr extends AppLocalizations {
  AppLocalizationsFr([String locale = 'fr']) : super(locale);

  @override
  String get titreClient => 'TaxiKbir · Client';

  @override
  String get titreChauffeur => 'TaxiKbir · Chauffeur';

  @override
  String get connexionTitre => 'Connexion';

  @override
  String get connexionSousTitre => 'TaxiKbir';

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
  String get roleAdmin => 'administrateur';

  @override
  String get roleSupport => 'support';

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
  String get rechercheSurTitre => 'TaxiKbir';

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
    return 'Depuis $depart · les trajets les plus pratiques d\'abord';
  }

  @override
  String get votrePosition => 'Votre position';

  @override
  String carteTaxi(String numero, String ligne, int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places libres',
      one: '1 place libre',
    );
    return 'Taxi n° $numero, $ligne, $_temp0';
  }

  @override
  String get boutonCherche => 'Je cherche un taxi';

  @override
  String get chercheTitre => 'Je cherche un taxi';

  @override
  String chercheVers(String lieu) {
    return 'Vers $lieu';
  }

  @override
  String get chercheExplication =>
      'Les chauffeurs qui arrivent vers vous sur la bonne ligne verront où vous prendre sur leur ligne, le nombre de places et l\'arrêt de descente. Ils ne verront ni votre nom, ni votre numéro, ni votre position exacte. Vous n\'êtes visible que tant que cet écran est ouvert, et vous pouvez arrêter quand vous voulez.';

  @override
  String get chercheActiver => 'Devenir visible';

  @override
  String get chercheVisibleTitre => 'Vous êtes visible des chauffeurs';

  @override
  String get chercheVisibleTexte =>
      'Gardez cet écran ouvert. Quand un chauffeur vous propose une place, vous répondez Oui ou Non.';

  @override
  String chercheResume(int n, String lieu) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places',
      one: '1 place',
    );
    return '$_temp0 vers $lieu';
  }

  @override
  String get chercheSansReseauTitre => 'Connexion perdue';

  @override
  String get chercheSansReseauTexte =>
      'Sans réseau, vous n\'êtes plus visible au bout d\'une minute. La recherche reprend dès que la connexion revient.';

  @override
  String get chercheArreter => 'Arrêter de chercher';

  @override
  String propositionTitre(String numero, int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: 'Le taxi n° $numero vous propose $n places',
      one: 'Le taxi n° $numero vous propose une place',
    );
    return '$_temp0';
  }

  @override
  String propositionPrix(String total, String tarif) {
    return '$total DH à payer à bord ($tarif DH par place)';
  }

  @override
  String get propositionTarifNuit => 'Tarif de nuit';

  @override
  String propositionArrivee(int min) {
    return 'Il arrive dans environ $min min';
  }

  @override
  String get propositionSurPlace => 'Le taxi vous prend là où vous êtes';

  @override
  String propositionMarche(int m) {
    return 'Point de montée à $m m de vous';
  }

  @override
  String propositionDescente(String arret) {
    return 'Descente vers $arret';
  }

  @override
  String get propositionOui => 'Oui, je prends ce taxi';

  @override
  String get propositionNon => 'Non merci';

  @override
  String propositionExpiree(String numero) {
    return 'La proposition du taxi n° $numero a expiré.';
  }

  @override
  String propositionRetiree(String numero) {
    return 'La proposition du taxi n° $numero n\'est plus valable.';
  }

  @override
  String get ficheTitre => 'Taxi';

  @override
  String get ficheFermer => 'Fermer la fiche';

  @override
  String fichePlacesLibres(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places libres',
      one: '1 place libre',
    );
    return '$_temp0';
  }

  @override
  String get ficheALaStation => 'encore à la station';

  @override
  String ficheDistance(String distance) {
    return 'À $distance de vous';
  }

  @override
  String ficheDistanceTemps(String distance, int min) {
    return 'À $distance de vous, environ $min min';
  }

  @override
  String get ficheNombrePlaces => 'Nombre de places';

  @override
  String ficheDescente(String arret) {
    return 'Descente : $arret';
  }

  @override
  String get ficheDemander => 'Demander ce taxi';

  @override
  String get ficheTaxiParti =>
      'Ce taxi n\'est plus disponible. Choisissez-en un autre sur la carte.';

  @override
  String get blocageComplet => 'Ce taxi est complet. Choisissez-en un autre sur la carte.';

  @override
  String get blocageSansReseau =>
      'Connexion perdue : les taxis ne sont plus suivis. La carte revient avec le réseau.';

  @override
  String get blocageSansPosition => 'Votre position est nécessaire pour demander un taxi.';

  @override
  String get blocageNonAJour => 'La position de ce taxi n\'est pas à jour.';

  @override
  String get blocageHorsCorridor => 'Vous êtes trop loin de la ligne de ce taxi.';

  @override
  String get blocageStation =>
      'Ce taxi est encore à la station. Il se demande sur place, ou d\'ailleurs une fois parti.';

  @override
  String get blocageDejaPasse => 'Ce taxi vous a déjà dépassé.';

  @override
  String get blocageAucunArret => 'Vous êtes au bout de cette ligne : aucun arrêt après vous.';

  @override
  String blocagePlaces(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: 'Il ne reste que $n places dans ce taxi.',
      one: 'Il ne reste qu\'une place dans ce taxi.',
    );
    return '$_temp0';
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
  String trajetCroise(int metres) {
    return 'Ligne croisée · descente à $metres m de votre destination';
  }

  @override
  String marcheMinutes(int minutes) {
    return '$minutes min à pied en tout';
  }

  @override
  String finMarche(int metres) {
    return 'Il vous reste environ $metres m à pied jusqu\'à votre destination.';
  }

  @override
  String get suiviDeviation =>
      'Votre taxi a quitté sa ligne (travaux ou imprévu). Vous pouvez annuler sans que cela compte contre vous.';

  @override
  String get chDeviation => 'Hors ligne : vous n\'êtes plus proposé aux clients';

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
  String get suiviVerifier => 'Vérifiez l\'immatriculation avant de monter';

  @override
  String get suiviConsigneApproche =>
      'Restez près du point de prise en charge : le chauffeur ne peut pas attendre longtemps.';

  @override
  String get suiviConsigneABord =>
      'Demandez au chauffeur de s\'arrêter quand un point vous convient, puis appuyez sur « Je descends ici ».';

  @override
  String get suiviPositionIndisponible => 'Position du taxi momentanément indisponible.';

  @override
  String get suiviSansNouvelles =>
      'Aucune nouvelle du taxi depuis 1 minute. Sans position, la réservation sera annulée automatiquement.';

  @override
  String get boutonDescendre => 'Je descends ici';

  @override
  String get descenteEnregistree =>
      'Arrêt demandé : la course se termine dès que le taxi s\'arrête.';

  @override
  String get descenteRappelChauffeur => 'Le chauffeur peut aussi confirmer la dépose de son côté.';

  @override
  String prixAPayer(String montant) {
    return 'Prix à payer au chauffeur : $montant DH';
  }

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

  @override
  String get chServiceTitre => 'Démarrer le service';

  @override
  String get chServiceSousTitre => 'À faire à l\'arrêt, avant de quitter la station.';

  @override
  String get chMaLigne => 'MA LIGNE';

  @override
  String get chMonVehicule => 'MON VÉHICULE';

  @override
  String chVehicule(String numero, String immatriculation) {
    return 'Taxi n° $numero · $immatriculation';
  }

  @override
  String get chAucunVehicule =>
      'Aucun véhicule validé n\'est relié à votre compte. Contactez l\'administrateur.';

  @override
  String get chPlacesDepart => 'PLACES LIBRES AU DÉPART';

  @override
  String chDejaABord(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n passagers déjà à bord',
      one: '1 passager déjà à bord',
      zero: 'Aucun passager à bord',
    );
    return '$_temp0';
  }

  @override
  String get chBoutonDemarrer => 'Démarrer';

  @override
  String get chMoins => 'Une place libre de moins';

  @override
  String get chPlus => 'Une place libre de plus';

  @override
  String chEnService(String ligne) {
    return 'En service · $ligne';
  }

  @override
  String get chPlacesLibres => 'PLACES LIBRES';

  @override
  String chResumePlaces(int aBord, int reservees) {
    String _temp0 = intl.Intl.pluralLogic(
      reservees,
      locale: localeName,
      other: '$reservees réservées',
      one: '1 réservée',
      zero: '0 réservée',
    );
    return '$aBord à bord · $_temp0';
  }

  @override
  String chClientCarte(int n, int m) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: 'Client en attente, $n places, à $m m',
      one: 'Client en attente, 1 place, à $m m',
    );
    return '$_temp0';
  }

  @override
  String chClientTitre(int n, String distance) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places',
      one: '1 place',
    );
    return '$_temp0 · à $distance';
  }

  @override
  String chClientTrajet(String montee, String descente) {
    return '$montee → $descente';
  }

  @override
  String get chProposer => 'PROPOSER';

  @override
  String get chSuivant => 'SUIVANT';

  @override
  String get chClientStation => 'Quittez la station pour proposer à ce client';

  @override
  String chPropositionAttente(int n, int s) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places proposées',
      one: '1 place proposée',
    );
    return '$_temp0 · $s s';
  }

  @override
  String get chPropositionRetirer => 'ANNULER';

  @override
  String get chPropositionRefusee => 'Le client a dit non.';

  @override
  String get chPropositionExpiree => 'Le client n\'a pas répondu.';

  @override
  String get chPropositionAnnulee => 'Ce client ne cherche plus de taxi.';

  @override
  String get chMonte => 'MONTÉ';

  @override
  String get chDescendu => 'DESCENDU';

  @override
  String get chAideMonteDescendu =>
      'Un appui par passager qui monte ou descend sans l\'app. Les réservations se comptent seules.';

  @override
  String get chHorsLigneMonte => 'Hors ligne : MONTÉ et DESCENDU reviennent avec le réseau.';

  @override
  String get chFinService => 'Fin de service (appui long)';

  @override
  String get chAppuiLong => 'Appui long pour confirmer';

  @override
  String get chHorsLigne => 'Hors ligne · reconnexion automatique…';

  @override
  String chDeposeTitre(String arret) {
    return 'Dépose · $arret';
  }

  @override
  String chDeposeDetail(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places réservées',
      one: '1 place réservée',
    );
    return '$_temp0 · client à bord';
  }

  @override
  String get chDepose => 'DÉPOSÉ';

  @override
  String get chDeposeAide =>
      'En temps normal, la dépose est détectée seule près de la destination. Sans réseau, confirmez-la ici : elle sera envoyée au retour de la connexion.';

  @override
  String chDeposesEnAttente(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n déposes en attente du réseau',
      one: '1 dépose en attente du réseau',
    );
    return '$_temp0';
  }

  @override
  String get chDeposeEnvoyee => 'Dépose confirmée.';

  @override
  String get chDeposeEnFile => 'Dépose enregistrée : elle sera envoyée au retour du réseau.';

  @override
  String chTerminusTitre(int m) {
    return 'Terminus dans $m m';
  }

  @override
  String get chTerminus => 'TERMINUS · TOUT LE MONDE DESCEND';

  @override
  String get chTerminusAide =>
      'Appui long : les clients à bord sont déposés et toutes les places redeviennent libres.';

  @override
  String get chTerminusFait => 'Terminus : toutes les places sont libres.';

  @override
  String get chInverseTitre => 'Repartir dans l\'autre sens ?';

  @override
  String get chPlusTard => 'Plus tard';

  @override
  String get chNouvelleDemande => 'Nouvelle demande';

  @override
  String chDemandePlaces(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places',
      one: '1 place',
    );
    return '$_temp0';
  }

  @override
  String chDemandeDevant(String arret, int m) {
    return '$arret · $m m devant';
  }

  @override
  String chDemandeVa(String arret) {
    return 'Va à $arret, sur votre ligne';
  }

  @override
  String chDemandeTaxi(int aBord, int libres) {
    String _temp0 = intl.Intl.pluralLogic(
      libres,
      locale: localeName,
      other: '$libres libres',
      one: '1 libre',
      zero: '0 libre',
    );
    return 'Taxi : $aBord à bord · $_temp0';
  }

  @override
  String chExpireDans(int s) {
    return 'Expire dans $s s';
  }

  @override
  String get chAccepter => 'ACCEPTER';

  @override
  String get chRefuser => 'REFUSER';

  @override
  String chAutresDemandes(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '+$n autres demandes',
      one: '+1 autre demande',
    );
    return '$_temp0';
  }

  @override
  String chClientA(int m) {
    return 'Client à $m m';
  }

  @override
  String chPecDetail(String arret, int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n places réservées',
      one: '1 place réservée',
    );
    return '$arret · $_temp0';
  }

  @override
  String chPecCompteurs(int aBord, int reservees, int libres) {
    return '$aBord à bord · $reservees réservées · $libres libres';
  }

  @override
  String get chABord => 'À BORD';

  @override
  String get chAbsent => 'ABSENT';

  @override
  String chAbsentDans(String temps) {
    return 'possible dans $temps';
  }

  @override
  String get chAbsentApresAttente => 'possible après l\'attente au point de prise en charge';

  @override
  String get chAbsentPossible => 'possible maintenant';

  @override
  String get chAbandonner => 'Abandonner la course (appui long)';

  @override
  String get chPositionIndisponible =>
      'Position GPS indisponible : la position n\'est plus envoyée.';

  @override
  String get chPointClient => 'Client';

  @override
  String get chPointTaxi => 'Mon taxi';

  @override
  String get chRecentrer => 'Recentrer la carte sur mon taxi';

  @override
  String get chCarteSansPosition =>
      'Votre position n\'est pas disponible. Vérifiez que la localisation est activée.';

  @override
  String get lienInscription => 'Pas encore de compte ? S\'inscrire';

  @override
  String get connexionChauffeurAide =>
      'Votre compte est créé par l\'administration. Connectez-vous avec le mot de passe temporaire reçu par SMS.';

  @override
  String get inscriptionTitre => 'Créer un compte';

  @override
  String get champPrenom => 'Prénom';

  @override
  String get prenomAide => 'Le chauffeur l\'utilisera pour vous appeler à la prise en charge.';

  @override
  String get prenomRequis => 'Saisissez votre prénom';

  @override
  String get consentementCase =>
      'J\'ai lu la page de confidentialité et j\'accepte le traitement de mes données.';

  @override
  String get consentementRequis => 'Cochez cette case pour créer votre compte.';

  @override
  String get confidentialiteLien => 'Lire la page de confidentialité';

  @override
  String get inscriptionBouton => 'Créer mon compte';

  @override
  String get mdpTitre => 'Changer le mot de passe';

  @override
  String get mdpObligatoireExplication =>
      'Vous êtes connecté avec un mot de passe temporaire. Choisissez votre mot de passe pour continuer.';

  @override
  String get mdpTemporaireChamp => 'Mot de passe temporaire';

  @override
  String get mdpActuelChamp => 'Mot de passe actuel';

  @override
  String get mdpNouveauChamp => 'Nouveau mot de passe';

  @override
  String get mdpConfirmationChamp => 'Confirmez le mot de passe';

  @override
  String mdpRegles(int n) {
    return 'Au moins $n caractères, différent de votre numéro de téléphone.';
  }

  @override
  String mdpTropCourt(int n) {
    return 'Au moins $n caractères.';
  }

  @override
  String mdpTropLong(int n) {
    return 'Au plus $n caractères.';
  }

  @override
  String get mdpEgalTelephone => 'Le mot de passe ne doit pas être votre numéro de téléphone.';

  @override
  String get mdpIdentique => 'Choisissez un mot de passe différent de l\'actuel.';

  @override
  String get mdpDifferents => 'Les deux mots de passe ne sont pas identiques.';

  @override
  String get mdpBouton => 'Enregistrer le mot de passe';

  @override
  String get mdpChange => 'Mot de passe changé. Vos autres appareils devront se reconnecter.';

  @override
  String get profilTitre => 'Mon profil';

  @override
  String get profilNote => 'Note moyenne';

  @override
  String get profilSansNote => 'Pas encore de note';

  @override
  String get profilCourses => 'Courses terminées';

  @override
  String get profilTaxi => 'Taxi';

  @override
  String get profilImmatriculation => 'Immatriculation';

  @override
  String get profilFinAgrement => 'Fin de l\'agrément';

  @override
  String get profilFinPermis => 'Fin du permis de confiance';

  @override
  String get profilCorrectionSupport =>
      'Une information est fausse ? Contactez le support pour la corriger.';

  @override
  String get profilMembreDepuis => 'Membre depuis';

  @override
  String get chHistoriqueTitre => 'Mes services';

  @override
  String get chHistoriqueVide => 'Aucun service terminé pour l\'instant.';

  @override
  String get chHistoriquePlus => 'Services plus anciens';

  @override
  String chHistoriqueCourses(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n courses',
      one: '1 course',
      zero: 'aucune course',
    );
    return '$_temp0';
  }

  @override
  String get chDetailServiceTitre => 'Détail du service';

  @override
  String get chDetailAucuneReservation => 'Aucune réservation par l\'app pendant ce service.';

  @override
  String get chTrajetCroise => 'Trajet croisé';

  @override
  String get confidentialiteTitre => 'Confidentialité';

  @override
  String get confDonneesTitre => 'Données gardées';

  @override
  String get confDonneesTexte =>
      'Votre prénom, votre numéro de téléphone, votre mot de passe (sous forme chiffrée, jamais lisible), vos réservations et les évaluations que vous donnez. Pour les chauffeurs, en plus : nom, numéro de CIN, permis de confiance, véhicule et agrément.';

  @override
  String get confUsageTitre => 'À quoi elles servent';

  @override
  String get confUsageTexte =>
      'À vous identifier, à mettre en relation clients et chauffeurs, à suivre les courses et à produire des statistiques anonymes par ligne. Votre position sert à chercher un taxi, à calculer le temps d\'arrivée du taxi dont vous ouvrez la fiche et à suivre votre réservation. Pendant ce suivi, elle reste sur votre téléphone. Votre point de départ et votre destination sont gardés avec la réservation. Si vous appuyez sur « Je cherche un taxi », votre position, votre destination et votre nombre de places sont envoyés au serveur, qui vous rend visible des chauffeurs de la bonne ligne.';

  @override
  String get confChauffeurTitre => 'Ce que voit le chauffeur';

  @override
  String get confChauffeurTexte =>
      'Votre prénom, de l\'acceptation de la réservation jusqu\'à la dépose, et jamais votre numéro. Il voit aussi où vous prendre et où vous déposer sur sa ligne, mais pas vos points exacts de départ et de destination. Quand vous cherchez un taxi, avant toute réservation, il voit seulement le point de montée sur sa ligne, le nombre de places et l\'arrêt de descente : ni votre prénom, ni votre numéro, ni votre position exacte. Le CIN d\'un chauffeur n\'est visible que de l\'administration ; le support n\'en voit qu\'une partie.';

  @override
  String get confAdministrationTitre => 'Ce que voit l\'administration';

  @override
  String get confAdministrationTexte =>
      'L\'administrateur voit sur une carte la position des taxis en service, avec le numéro du taxi, sa ligne et ses places libres. Cette carte ne montre ni le nom ni le téléphone du chauffeur, ni l\'immatriculation. Le support n\'y a pas accès. La position des clients n\'y apparaît pas.';

  @override
  String get confConservationTitre => 'Ce qui est gardé et combien de temps';

  @override
  String get confConservationTexte =>
      'Compte : tant qu\'il existe. Si vous le supprimez, votre numéro, votre prénom, votre mot de passe et l\'identifiant qui sert aux notifications sont effacés tout de suite. Vos réservations, avec leurs points de départ et de destination, vos notes et vos signalements restent enregistrés sans votre nom ni votre numéro. Aucune suppression automatique n\'est programmée. Recherche d\'un taxi : elle disparaît du serveur quand vous arrêtez, quand vous avez une réservation, ou une minute après la fermeture de l\'écran. Proposition d\'un chauffeur : vos points exacts sont effacés dès votre réponse ou la fin du délai ; la proposition reste enregistrée sans eux. Position des taxis : la dernière seulement, jusqu\'à la fin du service ou 5 minutes après le dernier envoi. CIN : tant que le compte chauffeur existe. Journaux techniques du serveur : ils peuvent contenir votre numéro et le texte des SMS, et ils ne sont pas effacés automatiquement.';

  @override
  String get confDroitsTitre => 'Vos droits (loi 09-08)';

  @override
  String get confDroitsTexte =>
      'Vous avez un droit d\'accès, de rectification et d\'opposition, et vous pouvez supprimer votre compte depuis votre profil. Pour toute demande, contactez le support. Vous pouvez aussi saisir la CNDP (Commission nationale de contrôle de la protection des données à caractère personnel).';

  @override
  String get confVersion => 'Version du 30/12/2026';

  @override
  String get confChDonneesTexte =>
      'Votre nom, votre prénom, votre numéro de téléphone, votre mot de passe (sous forme chiffrée, jamais lisible), votre numéro de CIN, votre permis de confiance, votre véhicule et son agrément. S\'y ajoutent vos services (date, heures, ligne), les réservations faites dans votre taxi, les places que vous proposez à des clients, vos notes et les signalements.';

  @override
  String get confChEnvoiTitre => 'Quand votre position est envoyée';

  @override
  String get confChEnvoiTexte =>
      'Seulement pendant un service. L\'envoi commence quand vous démarrez le service et s\'arrête quand vous le terminez. Entre les deux, votre position part toutes les quelques secondes, même si l\'app est en arrière-plan ; une notification « En service » le rappelle.';

  @override
  String get confChVisibleTitre => 'Qui voit votre position';

  @override
  String get confChVisibleTexte =>
      'Tous les clients qui ouvrent la carte, tant qu\'il vous reste une place libre, ceux qui cherchent un trajet sur votre ligne, puis ceux dont vous avez accepté la réservation, jusqu\'à leur montée. Ils voient aussi le numéro du taxi et votre note, et l\'immatriculation une fois la réservation acceptée, mais ni votre nom ni votre téléphone. L\'administrateur voit sur une carte la position des taxis en service, avec le numéro du taxi, sa ligne et ses places libres, sans votre nom. Le support n\'a pas accès à cette carte.';

  @override
  String get confChConservationTexte =>
      'Votre position : le serveur garde la dernière, jusqu\'à la fin du service ou 5 minutes après le dernier envoi. Vos déplacements ne sont pas enregistrés dans la base de données. Une exception : si un client à bord appuie sur « Je descends ici », la position du taxi à ce moment sert à enregistrer son point de descente. Vos services, vos propositions et les réservations restent enregistrés, avec les points de montée et de descente. Aucune suppression automatique n\'est programmée. Compte, CIN et pièces : tant que votre compte existe. Journaux techniques du serveur : ils peuvent contenir votre numéro et le texte des SMS, dont le mot de passe temporaire, et ils ne sont pas effacés automatiquement.';

  @override
  String get confChDroitsTexte =>
      'Vous avez un droit d\'accès, de rectification et d\'opposition. Vous ne pouvez pas supprimer votre compte vous-même dans l\'app. Pour le demander, ou pour corriger une information, contactez le support. Vous pouvez aussi saisir la CNDP (Commission nationale de contrôle de la protection des données à caractère personnel).';

  @override
  String get suppressionTitre => 'Supprimer mon compte';

  @override
  String get suppressionExplication =>
      'Votre prénom, votre numéro et votre mot de passe seront effacés. Vos anciennes réservations restent, sans votre identité, pour les statistiques. Une réservation en cours doit d\'abord être terminée ou annulée. Saisissez votre mot de passe pour confirmer.';

  @override
  String get suppressionBouton => 'Supprimer';

  @override
  String get annuler => 'Annuler';

  @override
  String chClientPrenom(String prenom) {
    return 'Client : $prenom';
  }
}
