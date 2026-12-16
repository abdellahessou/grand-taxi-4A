import type { Etat, MotifAnnulation } from '../../src/reservations/etats';
import type { Notification, Notificateur } from '../../src/notifications/notificateur';
import { envoisPour, NotificationsService } from '../../src/notifications/notifications.service';
import type {
  EvenementReservation,
  Reservation,
} from '../../src/reservations/reservations.service';

/* D12d : qui reçoit une notification push, pour quelle transition. */

function ev(
  de: Etat | null,
  etat: Etat,
  motif: MotifAnnulation | null = null,
): EvenementReservation {
  return {
    reservation: { id: 'r', etat, motifAnnulation: motif, nbPlaces: 2 } as Reservation,
    de,
    acteur: 'SYSTEME',
    chauffeurUtilisateurId: 'ch',
  };
}

const pour = (e: EvenementReservation) => envoisPour(e).map((x) => `${x.destinataire}:${x.titre}`);

describe('envoisPour', () => {
  it('nouvelle demande : le chauffeur', () => {
    expect(envoisPour(ev(null, 'DEMANDEE'))).toEqual([
      {
        destinataire: 'chauffeur',
        titre: 'Nouvelle demande',
        corps: 'Ouvrez l’app pour accepter ou refuser',
      },
    ]);
  });

  it.each([
    ['DEMANDEE', 'ACCEPTEE', 'client:Demande acceptée'],
    ['DEMANDEE', 'REFUSEE', 'client:Demande refusée'],
    ['DEMANDEE', 'EXPIREE', 'client:Demande expirée'],
    ['ACCEPTEE', 'EN_APPROCHE', 'client:Votre taxi arrive'],
    ['EN_APPROCHE', 'NON_PRESENTE', 'client:Réservation close'],
    ['A_BORD', 'TERMINEE', 'client:Course terminée'],
  ] as [Etat, Etat, string][])('%s → %s : %s', (de, vers, attendu) => {
    expect(pour(ev(de, vers))).toEqual([attendu]);
  });

  it('A_BORD : personne', () => {
    expect(pour(ev('EN_APPROCHE', 'A_BORD'))).toEqual([]);
  });

  it('ANNULEE selon le motif', () => {
    expect(pour(ev('ACCEPTEE', 'ANNULEE', 'CLIENT'))).toEqual(['chauffeur:Réservation annulée']);
    expect(pour(ev('ACCEPTEE', 'ANNULEE', 'CHAUFFEUR'))).toEqual(['client:Course annulée']);
    expect(pour(ev('EN_APPROCHE', 'ANNULEE', 'SYSTEME'))).toEqual([
      'client:Course annulée',
      'chauffeur:Course annulée',
    ]);
  });
});

describe('NotificationsService.surTransition (5E)', () => {
  const reservation = {
    id: 'r-1',
    clientId: 'cl',
    etat: 'DEMANDEE',
    motifAnnulation: null,
    nbPlaces: 2,
    numeroTaxi: '142',
    ligneNom: 'Agdal → Hay Riad',
    expireLe: '2026-12-16T10:00:30.000Z',
    priseEnCharge: { lon: -6.85, lat: 33.99 },
    depose: { lon: -6.87, lat: 33.96 },
  } as unknown as Reservation;

  async function envoyees(e: EvenementReservation) {
    const recues: { uid: string; n: Notification }[] = [];
    const notificateur = {
      envoyer: async (uid: string, n: Notification) => {
        recues.push({ uid, n });
      },
    } as Notificateur;
    await new NotificationsService(notificateur).surTransition(e);
    return recues;
  }

  it('demande : canal « demandes », échéance = expire_le, regroupée par réservation', async () => {
    const [x] = await envoyees({
      reservation,
      de: null,
      acteur: 'CLIENT',
      chauffeurUtilisateurId: 'ch',
    });
    expect(x).toEqual({
      uid: 'ch',
      n: {
        titre: 'Nouvelle demande',
        corps: 'Taxi n° 142 · Ouvrez l’app pour accepter ou refuser',
        donnees: { reservationId: 'r-1', etat: 'DEMANDEE', numeroTaxi: '142' },
        canal: 'demandes',
        regroupement: 'r-1',
        expireLe: '2026-12-16T10:00:30.000Z',
      },
    });
  });

  it('ni téléphone ni position : seulement l’état et le numéro du taxi', async () => {
    const tous = [
      ...(await envoyees({
        reservation,
        de: null,
        acteur: 'CLIENT',
        chauffeurUtilisateurId: 'ch',
      })),
      ...(await envoyees({
        reservation: { ...reservation, etat: 'ACCEPTEE' },
        de: 'DEMANDEE',
        acteur: 'CHAUFFEUR',
        chauffeurUtilisateurId: 'ch',
      })),
      ...(await envoyees({
        reservation: { ...reservation, etat: 'ANNULEE', motifAnnulation: 'SYSTEME' },
        de: 'EN_APPROCHE',
        acteur: 'SYSTEME',
        chauffeurUtilisateurId: 'ch',
      })),
    ];
    expect(tous).toHaveLength(4);
    for (const { n } of tous) {
      expect(Object.keys(n.donnees).sort()).toEqual(['etat', 'numeroTaxi', 'reservationId']);
      const texte = `${n.titre} ${n.corps} ${JSON.stringify(n.donnees)}`;
      expect(texte).not.toMatch(/\d{9,}|\+212/); // aucun numéro de téléphone
      expect(texte).not.toMatch(/-?\d+\.\d{3,}/); // aucune coordonnée
      expect(texte).not.toContain('Agdal'); // ni lieu
      expect(n.corps.startsWith('Taxi n° 142 · ')).toBe(true);
    }
  });

  it('les autres transitions : canal « reservations », sans échéance', async () => {
    const [x] = await envoyees({
      reservation: { ...reservation, etat: 'ACCEPTEE' },
      de: 'DEMANDEE',
      acteur: 'CHAUFFEUR',
      chauffeurUtilisateurId: 'ch',
    });
    expect(x!.uid).toBe('cl');
    expect(x!.n.canal).toBe('reservations');
    expect(x!.n.expireLe).toBeUndefined();
  });
});
