import fs from 'node:fs';
import { centile } from '../../simulateur/modele';

/** Une position envoyée par le taxi. [t] : heure d'envoi, horloge du PC. */
export interface Emission {
  t: number;
  lat: number;
  lon: number;
}

interface SeriePositions {
  nom: string;
  debut: number;
  nb: number;
  /** Position → délai entre l'envoi et l'affichage dans l'app client, en ms. */
  vues: Map<string, number>;
}

export interface Coupure {
  nom: string;
  dureeS: number;
  /** Retour du réseau, horloge du PC. */
  retour: number;
  /** Délais depuis le retour du réseau, en ms ; null si rien n'est arrivé. */
  reconnexionMs: number | null;
  positionVueMs: number | null;
  /** Envoi de la position vue, après le retour du réseau, en ms. */
  emiseMs: number | null;
}

const cle = (p: { lat: number; lon: number }) => `${p.lat.toFixed(7)},${p.lon.toFixed(7)}`;
const s = (ms: number | null) => (ms === null ? '—' : (ms / 1000).toFixed(2).replace('.', ','));

/** Médiane, p95 (rang le plus proche), maximum et dépassements d'une série de délais. */
export function resumer(delais: (number | null)[], limiteMs: number) {
  const recus = delais.filter((d): d is number => d !== null);
  return {
    nb: delais.length,
    manquants: delais.length - recus.length,
    medianeMs: centile(recus, 50),
    p95Ms: centile(recus, 95),
    maxMs: recus.length ? Math.max(...recus) : null,
    // Une position jamais vue compte comme un dépassement.
    depassements: delais.filter((d) => d === null || d > limiteMs).length,
  };
}

/**
 * Mesures ENF-03 et ENF-06 jusqu'à l'app. Toutes les heures sont prises sur l'horloge du PC :
 * l'app prévient le pilote dès que la position est affichée. L'aller de ce message est compris
 * dans le délai, qui est donc légèrement surestimé.
 */
export class Mesures {
  private serie: SeriePositions | null = null;
  private readonly series: { nom: string; delais: (number | null)[] }[] = [];
  private coupure: Coupure | null = null;
  private readonly coupures: Coupure[] = [];
  private readonly allersRetours: number[] = [];

  constructor(private readonly fichier: string) {}

  /** ENF-03 : les [nb] prochaines positions envoyées sont suivies. */
  ouvrirSerie(nom: string, nb: number): void {
    this.serie = { nom, nb, debut: Date.now(), vues: new Map() };
  }

  /** L'app client affiche le taxi à cet endroit. Renvoie si la mesure en cours est finie. */
  vue(p: { lat: number; lon: number }, emissions: Emission[], t = Date.now()) {
    const e = emissions.find((x) => cle(x) === cle(p));
    if (this.coupure && e && e.t > this.coupure.retour) this.positionVue(e.t, t);
    const serie = this.serie;
    if (!serie) return { finie: !this.attend };
    if (e && e.t >= serie.debut && !serie.vues.has(cle(e))) serie.vues.set(cle(e), t - e.t);
    const suivies = emissions.filter((x) => x.t >= serie.debut).slice(0, serie.nb);
    // Finie quand la dernière position suivie, ou une plus récente, est à l'écran.
    const finie = suivies.length === serie.nb && !!e && e.t >= suivies[serie.nb - 1].t;
    if (finie) {
      const delais = suivies.map((x) => serie.vues.get(cle(x)) ?? null);
      this.series.push({ nom: serie.nom, delais });
      this.serie = null;
      this.enregistrer();
    }
    return { finie };
  }

  /** ENF-06 : le réseau vient de revenir, le chronomètre part. */
  retour(nom: string, dureeS: number): void {
    this.coupure = {
      ...{ nom, dureeS, retour: Date.now() },
      ...{ reconnexionMs: null, positionVueMs: null, emiseMs: null },
    };
  }

  reconnectee(t = Date.now()): void {
    if (this.coupure) this.coupure.reconnexionMs ??= t - this.coupure.retour;
  }

  get retourLe(): number | null {
    return this.coupure?.retour ?? null;
  }

  positionVue(emise: number, t = Date.now()): void {
    if (!this.coupure || this.coupure.positionVueMs !== null) return;
    this.coupure.positionVueMs = t - this.coupure.retour;
    this.coupure.emiseMs = emise - this.coupure.retour;
  }

  get attend(): boolean {
    return this.coupure !== null && this.coupure.positionVueMs === null;
  }

  /** Coupure terminée, avec ou sans position vue. */
  clore(): Coupure | null {
    const c = this.coupure;
    if (c) this.coupures.push(c);
    this.coupure = null;
    this.enregistrer();
    return c;
  }

  allerRetour(ms: number[]): void {
    this.allersRetours.push(...ms);
  }

  private enregistrer(): void {
    const brut = {
      series: this.series,
      coupures: this.coupures,
      allersRetours: this.allersRetours,
    };
    fs.writeFileSync(this.fichier, JSON.stringify(brut, null, 1));
  }

  /** Tableaux du rapport, et valeurs brutes. */
  tableaux(): string {
    const l: string[] = [];
    const ligne = (nom: string, delais: (number | null)[], limiteMs: number) => {
      const r = resumer(delais, limiteMs);
      l.push(
        `| ${nom} | ${r.nb} | ${s(r.medianeMs)} | ${s(r.p95Ms)} | ${s(r.maxMs)} | ` +
          `${r.depassements} | ${r.manquants} |`,
      );
    };
    const entete = (limite: string) =>
      l.push(
        `\n| Série | Essais | Médiane (s) | p95 (s) | Maximum (s) | ${limite} | Jamais vues |`,
        '|---|---|---|---|---|---|---|',
      );
    if (this.series.length) {
      entete('Plus de 3 s');
      for (const x of this.series) ligne(x.nom, x.delais, 3000);
      for (const x of this.series) l.push(`\n${x.nom} (s) : ${x.delais.map(s).join(' ; ')}`);
    }
    if (this.coupures.length) {
      entete('Plus de 10 s');
      for (const nom of new Set(this.coupures.map((c) => c.nom))) {
        const c = this.coupures.filter((x) => x.nom === nom);
        ligne(
          nom,
          c.map((x) => x.positionVueMs),
          10_000,
        );
      }
      l.push(
        '\n| Série | Coupure (s) | Reconnexion (s) | Position envoyée (s) | Position vue (s) |',
        '|---|---|---|---|---|',
      );
      for (const c of this.coupures) {
        l.push(
          `| ${c.nom} | ${c.dureeS} | ${s(c.reconnexionMs)} | ${s(c.emiseMs)} | ${s(c.positionVueMs)} |`,
        );
      }
    }
    if (this.allersRetours.length) {
      l.push(
        `\nAller-retour app ↔ pilote : médiane ${centile(this.allersRetours, 50)} ms, ` +
          `maximum ${Math.max(...this.allersRetours)} ms`,
      );
    }
    return l.join('\n');
  }
}
