import {
  cibleDe,
  EFFET_CREATION,
  ETATS,
  EVENEMENTS,
  transition,
} from '../../src/reservations/etats';

/*
 * Toutes les paires (état, événement) comparées au diagramme 03 de l'étape 3, recopié ici
 * à la main : une transition ajoutée ou oubliée dans etats.ts fait échouer le test.
 * Format : état de départ, événement, état d'arrivée, acteur, motif, effet (réservées/occupées).
 */
const DIAGRAMME = [
  'DEMANDEE accepter ACCEPTEE CHAUFFEUR - 0/0',
  'DEMANDEE refuser REFUSEE CHAUFFEUR - -1/0',
  'DEMANDEE expirer EXPIREE SYSTEME - -1/0',
  'DEMANDEE annulerClient ANNULEE CLIENT CLIENT -1/0',
  'ACCEPTEE approcher EN_APPROCHE SYSTEME - 0/0',
  'ACCEPTEE annulerClient ANNULEE CLIENT CLIENT -1/0',
  'ACCEPTEE abandonner ANNULEE CHAUFFEUR CHAUFFEUR -1/0',
  'ACCEPTEE annulerSysteme ANNULEE SYSTEME SYSTEME -1/0',
  'EN_APPROCHE prendreEnCharge A_BORD CHAUFFEUR - -1/1',
  'EN_APPROCHE annulerClient ANNULEE CLIENT CLIENT -1/0',
  'EN_APPROCHE abandonner ANNULEE CHAUFFEUR CHAUFFEUR -1/0',
  'EN_APPROCHE annulerSysteme ANNULEE SYSTEME SYSTEME -1/0',
  'EN_APPROCHE marquerAbsent NON_PRESENTE CHAUFFEUR - -1/0',
  'A_BORD deposer TERMINEE CHAUFFEUR - 0/-1',
];

const attendues = new Map(
  DIAGRAMME.map((l) => {
    const [de, ev, vers, acteur, motif, effet] = l.split(' ');
    const [reservees, occupees] = effet.split('/').map(Number);
    return [
      `${de} ${ev}`,
      { vers, acteur, motif: motif === '-' ? undefined : motif, reservees, occupees },
    ];
  }),
);

describe('machine à états de la réservation (diagramme 03)', () => {
  const paires = ETATS.flatMap((e) => EVENEMENTS.map((ev) => [e, ev] as const));

  it.each(paires)('%s + %s', (de, ev) => {
    const t = transition(de, ev);
    const a = attendues.get(`${de} ${ev}`);
    if (!a) {
      expect(t).toBeNull();
      return;
    }
    expect(t).not.toBeNull();
    expect({
      vers: t?.vers,
      acteur: t?.acteur,
      motif: t?.motif,
      reservees: t?.effet.reservees,
      occupees: t?.effet.occupees,
    }).toEqual(a);
  });

  it('couvre exactement les 14 transitions du diagramme', () => {
    const n = ETATS.flatMap((e) => EVENEMENTS.map((ev) => transition(e, ev))).filter(
      Boolean,
    ).length;
    expect(n).toBe(14);
  });

  it('les états terminaux n’ont aucune sortie', () => {
    for (const e of ['TERMINEE', 'REFUSEE', 'ANNULEE', 'EXPIREE', 'NON_PRESENTE'] as const) {
      expect(EVENEMENTS.map((ev) => transition(e, ev)).filter(Boolean)).toEqual([]);
    }
  });

  it('la création bloque les places (RM-03)', () => {
    expect(EFFET_CREATION).toEqual({ reservees: 1, occupees: 0 });
  });

  it('chaque événement a une seule cible, ce qui rend le rejeu reconnaissable (D5c)', () => {
    for (const ev of EVENEMENTS) {
      const cibles = new Set(
        ETATS.map((e) => transition(e, ev))
          .filter((t) => t !== null)
          .map((t) => `${t.vers}/${t.motif ?? ''}`),
      );
      expect(cibles.size).toBe(1);
    }
    expect(cibleDe('abandonner')).toEqual({ vers: 'ANNULEE', motif: 'CHAUFFEUR' });
    expect(cibleDe('accepter')).toEqual({ vers: 'ACCEPTEE', motif: undefined });
  });
});
