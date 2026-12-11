import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { ConfigService } from '@nestjs/config';
import { DELAI_OSRM_MS, lireDurees, OsrmService, urlTable } from '../../src/osrm/osrm.service';

/* Précision 2 du plan 4D : une seule requête /table pour tous les candidats, avec repli. */

const A = { lon: -6.85, lat: 33.99 };
const B = { lon: -6.84, lat: 33.98 };
const CLIENT = { lon: -6.83, lat: 33.97 };

describe('urlTable', () => {
  it('met les taxis en sources et le client en unique destination', () => {
    expect(urlTable('http://osrm:5000', [A, B], CLIENT)).toBe(
      'http://osrm:5000/table/v1/driving/-6.85,33.99;-6.84,33.98;-6.83,33.97' +
        '?sources=0;1&destinations=2&annotations=duration',
    );
  });
});

describe('lireDurees', () => {
  it('lit la première colonne, null pour une source sans route', () => {
    expect(lireDurees({ code: 'Ok', durations: [[42.5], [null]] }, 2)).toEqual([42.5, null]);
  });

  it.each([[{ code: 'InvalidQuery' }], [{ code: 'Ok', durations: [[1]] }], [null]])(
    'rejette une réponse inattendue %j',
    (corps) => {
      expect(() => lireDurees(corps, 2)).toThrow('Réponse OSRM inattendue');
    },
  );
});

describe('OsrmService.durees', () => {
  let serveur: Server;
  let base: string;
  let reponse: (url: string) => { statut: number; corps: unknown; delaiMs?: number };

  beforeAll(async () => {
    serveur = createServer((req, res) => {
      const r = reponse(req.url ?? '');
      setTimeout(() => {
        res.writeHead(r.statut, { 'content-type': 'application/json' });
        res.end(JSON.stringify(r.corps));
      }, r.delaiMs ?? 0);
    });
    await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    serveur.closeAllConnections();
    await new Promise((ok) => serveur.close(ok));
  });

  const service = (url: string | null) =>
    new OsrmService({ get: () => url } as unknown as ConfigService);

  it('renvoie les durées d’OSRM', async () => {
    let demandee = '';
    reponse = (url) => {
      demandee = url;
      return { statut: 200, corps: { code: 'Ok', durations: [[60], [90]] } };
    };
    await expect(service(base).durees([A, B], CLIENT)).resolves.toEqual([60, 90]);
    expect(demandee).toContain('/table/v1/driving/');
  });

  it('renvoie null sans OSRM configuré, sans appel réseau', async () => {
    await expect(service(null).durees([A], CLIENT)).resolves.toBeNull();
  });

  it('renvoie null sur une erreur OSRM', async () => {
    reponse = () => ({ statut: 400, corps: { code: 'InvalidQuery' } });
    await expect(service(base).durees([A], CLIENT)).resolves.toBeNull();
  });

  it(`renvoie null au-delà de ${DELAI_OSRM_MS} ms`, async () => {
    reponse = () => ({
      statut: 200,
      corps: { code: 'Ok', durations: [[1]] },
      delaiMs: DELAI_OSRM_MS + 500,
    });
    await expect(service(base).durees([A], CLIENT)).resolves.toBeNull();
  });
});
