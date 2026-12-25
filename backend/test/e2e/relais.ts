import net from 'node:net';
import { Transform } from 'node:stream';

/**
 * Relais TCP entre l'app et l'API de test. Le couper ferme les connexions en cours et refuse
 * les nouvelles : l'app voit une vraie perte de réseau, sans toucher aux réglages Android.
 */
export class Relais {
  private coupe = false;
  private reponseAPerdre: string | null = null;
  private delaiMs = 0;
  private variationMs = 0;
  /** Demandes de réservation arrivées jusqu'à l'API de test. */
  demandesRecues = 0;
  private readonly connexions = new Set<net.Socket>();
  private readonly serveur: net.Server;

  constructor(portApi: number) {
    this.serveur = net.createServer((entree) => {
      if (this.coupe) {
        entree.destroy();
        return;
      }
      const sortie = net.connect(portApi, '127.0.0.1');
      entree.on('data', (d) => this.lireRequete(d, entree, sortie));
      this.lier(entree, sortie);
      this.lier(sortie, entree);
    });
  }

  /** Dio écrit la ligne de requête en tête d'un paquet, une requête à la fois par connexion. */
  private lireRequete(donnees: Buffer, entree: net.Socket, sortie: net.Socket): void {
    const ligne = donnees.toString('latin1', 0, 80);
    if (ligne.startsWith('POST /reservations HTTP')) this.demandesRecues++;
    if (this.reponseAPerdre === null || !ligne.startsWith(`${this.reponseAPerdre} HTTP`)) return;
    this.reponseAPerdre = null;
    // Le réseau tombe dès que la requête est partie : le WebSocket ne peut pas annoncer la
    // réservation à l'app. Quand l'API répond, elle a fini son travail, mais tout est coupé.
    this.couper([entree, sortie]);
    sortie.prependOnceListener('data', () => this.couper());
  }

  /** La prochaine requête (ex. « POST /reservations ») arrive à l'API, sa réponse se perd. */
  perdreReponse(requete: string): void {
    this.reponseAPerdre = requete;
  }

  private lier(a: net.Socket, b: net.Socket): void {
    this.connexions.add(a);
    a.pipe(this.ralentisseur()).pipe(b);
    a.on('error', () => b.destroy());
    a.on('close', () => {
      this.connexions.delete(a);
      b.destroy();
    });
  }

  /**
   * Réseau lent (mesure ENF-03) : chaque paquet, dans chaque sens, arrive après
   * delaiMs ± variationMs. L'ordre est gardé, comme avec TCP. À 0, rien ne change.
   */
  ralentir(delaiMs: number, variationMs: number): void {
    this.delaiMs = delaiMs;
    this.variationMs = variationMs;
  }

  private ralentisseur(): Transform {
    const file: Buffer[] = [];
    let arrivee = 0;
    const flux = new Transform({
      transform: (paquet: Buffer, _encodage, suite) => {
        if (this.delaiMs === 0 && file.length === 0) return suite(null, paquet);
        const delai = this.delaiMs + (2 * Math.random() - 1) * this.variationMs;
        arrivee = Math.max(arrivee, Date.now() + delai);
        file.push(paquet);
        setTimeout(() => {
          const premier = file.shift();
          if (premier && !flux.destroyed) flux.push(premier);
        }, arrivee - Date.now());
        suite();
      },
    });
    return flux;
  }

  ecouter(port: number): Promise<void> {
    return new Promise((ok, ko) => {
      this.serveur.once('error', ko);
      this.serveur.listen(port, '127.0.0.1', () => ok());
    });
  }

  couper(sauf: net.Socket[] = []): void {
    this.coupe = true;
    for (const c of this.connexions) if (!sauf.includes(c)) c.destroy();
  }

  retablir(): void {
    this.coupe = false;
    this.reponseAPerdre = null;
  }

  fermer(): void {
    this.couper();
    this.serveur.close();
  }
}
