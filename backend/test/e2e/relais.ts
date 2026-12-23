import net from 'node:net';

/**
 * Relais TCP entre l'app et l'API de test. Le couper ferme les connexions en cours et refuse
 * les nouvelles : l'app voit une vraie perte de réseau, sans toucher aux réglages Android.
 */
export class Relais {
  private coupe = false;
  private readonly connexions = new Set<net.Socket>();
  private readonly serveur: net.Server;

  constructor(portApi: number) {
    this.serveur = net.createServer((entree) => {
      if (this.coupe) {
        entree.destroy();
        return;
      }
      const sortie = net.connect(portApi, '127.0.0.1');
      this.lier(entree, sortie);
      this.lier(sortie, entree);
    });
  }

  private lier(a: net.Socket, b: net.Socket): void {
    this.connexions.add(a);
    a.pipe(b);
    a.on('error', () => b.destroy());
    a.on('close', () => {
      this.connexions.delete(a);
      b.destroy();
    });
  }

  ecouter(port: number): Promise<void> {
    return new Promise((ok, ko) => {
      this.serveur.once('error', ko);
      this.serveur.listen(port, '127.0.0.1', () => ok());
    });
  }

  couper(): void {
    this.coupe = true;
    for (const c of this.connexions) c.destroy();
  }

  retablir(): void {
    this.coupe = false;
  }

  fermer(): void {
    this.couper();
    this.serveur.close();
  }
}
