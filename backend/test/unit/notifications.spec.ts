import type { Etat, MotifAnnulation } from '../../src/reservations/etats';
import { envoisPour } from '../../src/notifications/notifications.service';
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
      { destinataire: 'chauffeur', titre: 'Nouvelle demande', corps: '2 place(s) demandée(s)' },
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
