import { Injectable, Logger } from '@nestjs/common';
import type { EvenementReservation } from '../reservations/reservations.service';
import { Notification, Notificateur } from './notificateur';

interface Envoi {
  destinataire: 'client' | 'chauffeur';
  titre: string;
  corps: string;
}

/**
 * EF-12 / EF-21 : quelles transitions donnent lieu à une notification push, et pour qui. Le
 * WebSocket prévient déjà l'app ouverte ; la notification sert quand l'app est en arrière-plan.
 * A_BORD n'en donne pas : client et chauffeur sont ensemble dans le taxi.
 */
export function envoisPour(e: EvenementReservation): Envoi[] {
  const r = e.reservation;
  // EF-89 : née d'une proposition acceptée, l'accord revient au chauffeur ; le client vient de
  // répondre, il a l'app sous les yeux.
  if (e.de === null && r.etat === 'ACCEPTEE') {
    return [
      {
        destinataire: 'chauffeur',
        titre: 'Proposition acceptée',
        corps: 'Le client vous attend sur la ligne',
      },
    ];
  }
  if (e.de === null) {
    return [
      {
        destinataire: 'chauffeur',
        titre: 'Nouvelle demande',
        corps: 'Ouvrez l’app pour accepter ou refuser',
      },
    ];
  }
  switch (r.etat) {
    case 'ACCEPTEE':
      return [
        {
          destinataire: 'client',
          titre: 'Demande acceptée',
          corps: 'Le chauffeur vous attend sur la ligne',
        },
      ];
    case 'REFUSEE':
      return [
        { destinataire: 'client', titre: 'Demande refusée', corps: 'Choisissez un autre taxi' },
      ];
    case 'EXPIREE':
      return [
        {
          destinataire: 'client',
          titre: 'Demande expirée',
          corps: "Le chauffeur n'a pas répondu à temps",
        },
      ];
    case 'EN_APPROCHE':
      return [
        {
          destinataire: 'client',
          titre: 'Votre taxi arrive',
          corps: 'Rendez-vous au point de prise en charge',
        },
      ];
    case 'NON_PRESENTE':
      return [
        {
          destinataire: 'client',
          titre: 'Réservation close',
          corps: 'Le chauffeur ne vous a pas trouvé au point prévu',
        },
      ];
    case 'TERMINEE':
      return [
        {
          destinataire: 'client',
          titre: 'Course terminée',
          corps: 'Vous pouvez noter votre chauffeur',
        },
      ];
    case 'ANNULEE':
      if (r.motifAnnulation === 'CLIENT') {
        return [
          { destinataire: 'chauffeur', titre: 'Réservation annulée', corps: 'Le client a annulé' },
        ];
      }
      if (r.motifAnnulation === 'CHAUFFEUR') {
        return [
          {
            destinataire: 'client',
            titre: 'Course annulée',
            corps: 'Le chauffeur a annulé la course',
          },
        ];
      }
      // Séquence 07 : position perdue depuis annulation_systeme_s, les deux sont prévenus.
      return [
        {
          destinataire: 'client',
          titre: 'Course annulée',
          corps: 'Le taxi ne donne plus sa position',
        },
        {
          destinataire: 'chauffeur',
          titre: 'Course annulée',
          corps: 'Position non reçue depuis trop longtemps',
        },
      ];
    default:
      return [];
  }
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly notificateur: Notificateur) {}

  async surTransition(e: EvenementReservation): Promise<void> {
    for (const envoi of envoisPour(e)) {
      const uid =
        envoi.destinataire === 'client' ? e.reservation.clientId : e.chauffeurUtilisateurId;
      const r = e.reservation;
      const demande = e.de === null && r.etat === 'DEMANDEE';
      // 5E : ni téléphone ni position dans une notification (elle s'affiche sur l'écran
      // verrouillé) : seulement l'état et le numéro du taxi.
      await this.envoyer(uid, {
        titre: envoi.titre,
        corps: `Taxi n° ${r.numeroTaxi} · ${envoi.corps}`,
        donnees: { reservationId: r.id, etat: r.etat, numeroTaxi: r.numeroTaxi },
        canal: demande ? 'demandes' : 'reservations',
        regroupement: r.id,
        // Une demande au chauffeur ne vaut que jusqu'à son expiration (RM-04).
        // pg renvoie un Date pour timestamptz : on le remet en ISO 8601 pour FCM et les logs.
        expireLe: demande ? new Date(r.expireLe).toISOString() : undefined,
      });
    }
  }

  /** Une notification perdue ne doit jamais faire échouer la transition qui l'a causée. */
  async envoyer(utilisateurId: string, n: Notification): Promise<void> {
    try {
      await this.notificateur.envoyer(utilisateurId, n);
    } catch (err) {
      this.logger.warn(`Notification non envoyée : ${(err as Error).message}`);
    }
  }
}
