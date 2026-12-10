// ENF-02 : temps de réponse de la réservation, p95 < 500 ms avec 10 taxis et 50 clients.
// Lancé par Docker (image grafana/k6), sans dépendance npm : voir README, « Test de charge ».
// Données : npm run charge:preparer (10 taxis en service, 50 clients, jetons d'accès).
//
// Chaque client virtuel boucle : demande 1 place (POST /reservations), le chauffeur du taxi
// accepte (POST /reservations/:id/accepter), puis le client annule pour libérer la place et
// pouvoir redemander (une seule réservation active par client). Pause de 1 s entre deux tours.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import exec from 'k6/execution';

const API = __ENV.API_URL || 'http://host.docker.internal:3000';
const DONNEES = JSON.parse(open('/scripts/donnees.json'));
const DUREE = __ENV.DUREE || '1m';

const refusPlaces = new Counter('refus_plus_de_place');

export const options = {
  scenarios: {
    clients: {
      executor: 'constant-vus',
      vus: DONNEES.clients.length,
      duration: DUREE,
    },
  },
  thresholds: {
    // Critère ENF-02, mesuré séparément sur les deux routes visées.
    'http_req_duration{route:reserver}': ['p(95)<500'],
    'http_req_duration{route:accepter}': ['p(95)<500'],
    // Une erreur 5xx ou une réponse inattendue fait échouer le test.
    checks: ['rate>0.99'],
  },
};

function uuid() {
  // UUID v4 aléatoire : clé d'idempotence d'une demande (D5c).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const entetes = (jeton) => ({
  headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
});

export default function () {
  const n = exec.vu.idInTest - 1;
  const client = DONNEES.clients[n % DONNEES.clients.length];
  const taxi = DONNEES.taxis[n % DONNEES.taxis.length];

  const r = http.post(
    `${API}/reservations`,
    JSON.stringify({
      serviceId: taxi.serviceId,
      nbPlaces: 1,
      priseEnCharge: taxi.pec,
      depose: taxi.depose,
      cleIdempotence: uuid(),
    }),
    { ...entetes(client.jeton), tags: { route: 'reserver' } },
  );
  // 409 attendu quand les 6 places du taxi sont prises par d'autres clients virtuels.
  check(r, { 'reserver : 201 ou 409': (x) => x.status === 201 || x.status === 409 });
  if (r.status === 409) {
    refusPlaces.add(1);
    sleep(1);
    return;
  }
  if (r.status !== 201) {
    sleep(1);
    return;
  }
  const id = r.json('id');

  const a = http.post(`${API}/reservations/${id}/accepter`, null, {
    ...entetes(taxi.jetonChauffeur),
    tags: { route: 'accepter' },
  });
  check(a, { 'accepter : 200': (x) => x.status === 200 });

  const c = http.post(`${API}/reservations/${id}/annuler`, null, {
    ...entetes(client.jeton),
    tags: { route: 'annuler' },
  });
  check(c, { 'annuler : 200': (x) => x.status === 200 });
  sleep(1);
}
