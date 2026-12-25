import { ChildProcess, execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Redis from 'ioredis';
import { Client, Pool } from 'pg';
import { creerComptesDemo } from '../../scripts/creer-comptes-demo';
import { importerDossier, lireBbox } from '../../scripts/importer-geojson';
import { nomBase } from '../support/base-test';
import { CibleInterdite, verifierBasesOuvertes, verifierCibles, verifierPortLibre } from './garde';
import { Mesures } from './mesures';
import { Pilote } from './pilote';
import { Relais } from './relais';

/*
 * Tests de bout en bout : vraie app sur l'émulateur, vraie API, base et Redis de test.
 *
 *   npm run test:e2e                                   les deux apps
 *   npm run test:e2e -- --app client                   une seule app
 *   npm run test:e2e -- --app client --cas "parcours"  les cas dont le nom contient ce texte
 *   npm run test:e2e -- --mesures oui                  mesures ENF-03 et ENF-06, pas de tests
 *
 * Ordre : la protection (garde.ts) d'abord ; aucune connexion n'est ouverte avant son accord.
 */

const BACKEND = path.join(__dirname, '..', '..');
const MOBILE = path.join(BACKEND, '..', 'mobile');
const SORTIE = path.join(MOBILE, 'build', 'e2e');
const CONTENEUR_REDIS = 'grandtaxi-e2e-redis';
const APPS = ['client', 'chauffeur'] as const;
type App = (typeof APPS)[number];

const journal = (m: string) => console.log(`[e2e] ${m}`);
const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

function lireArguments(argv: string[]): { apps: App[]; cas: string | null; mesures: boolean } {
  let apps: App[] = [...APPS];
  let cas: string | null = null;
  let mesures = false;
  for (let i = 0; i < argv.length; i += 2) {
    const valeur = argv[i + 1];
    if (argv[i] === '--app' && APPS.includes(valeur as App)) apps = [valeur as App];
    else if (argv[i] === '--cas' && valeur && !/["%]/.test(valeur)) cas = valeur;
    else if (argv[i] === '--mesures' && valeur === 'oui') mesures = true;
    else throw new Error(`Argument non reconnu : ${argv[i]} ${valeur ?? ''}`);
  }
  return { apps, cas, mesures };
}

function trouverAdb(): string {
  const adb = process.env.ADB ?? path.join(process.env.ANDROID_HOME ?? '', 'platform-tools', 'adb');
  try {
    execFileSync(adb, ['version'], { stdio: 'ignore' });
  } catch {
    throw new Error('adb introuvable : définir ANDROID_HOME (ou ADB)');
  }
  return adb;
}

async function attendre(essai: () => Promise<boolean>, quoi: string, ms = 60_000): Promise<void> {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (await essai().catch(() => false)) return;
    await pause(300);
  }
  throw new Error(`${quoi} : pas de réponse après ${ms / 1000} s`);
}

/** Base recréée à chaque lancement. Son nom a été validé par la garde. */
async function recreerBase(base: URL): Promise<void> {
  const admin = new URL(base);
  admin.pathname = '/postgres';
  const c = new Client({ connectionString: admin.toString() });
  await c.connect();
  try {
    await c.query(`DROP DATABASE IF EXISTS ${nomBase(base)} WITH (FORCE)`);
    await c.query(`CREATE DATABASE ${nomBase(base)}`);
  } finally {
    await c.end();
  }
}

const noeud = (args: string[], stdio: 'inherit' | 'ignore' = 'ignore') =>
  execFileSync(process.execPath, args, { cwd: BACKEND, stdio });

/** Résultat d'un cas, lu dans le rapport JSON de « flutter test ». */
interface Resultat {
  app: App;
  cas: string;
  resultat: string;
  dureeS: number;
}

function lireRapport(app: App, fichier: string): Resultat[] {
  const debuts = new Map<number, { nom: string; t: number }>();
  const res: Resultat[] = [];
  const lignes = fs.existsSync(fichier) ? fs.readFileSync(fichier, 'utf8').split(/\r?\n/) : [];
  for (const l of lignes.filter(Boolean)) {
    const e = JSON.parse(l);
    if (e.type === 'testStart') debuts.set(e.test.id, { nom: e.test.name, t: e.time });
    if (e.type === 'testDone' && !e.hidden) {
      const d = debuts.get(e.testID);
      if (!d || d.nom.startsWith('loading ')) continue;
      const resultat = e.skipped ? 'ignoré' : e.result === 'success' ? 'réussi' : 'échec';
      res.push({ app, cas: d.nom, resultat, dureeS: Math.round((e.time - d.t) / 1000) });
    }
  }
  return res;
}

function lancerFlutter(
  app: App,
  cas: string | null,
  mesures: boolean,
  ports: { relais: number; pilote: number },
) {
  const nom = mesures ? `mesures_${app}` : app;
  const rapport = path.join(SORTIE, `${nom}.json`);
  fs.rmSync(rapport, { force: true });
  const args = [
    'test',
    `integration_test/${nom}_test.dart`,
    `-d ${process.env.APPAREIL ?? 'emulator-5554'}`,
    `--flavor ${app}`,
    // Le lanceur désinstalle lui-même l'app ….e2e : jamais l'app de démo, même par erreur.
    '--no-uninstall',
    `--dart-define=API_URL=http://10.0.2.2:${ports.relais}`,
    `--dart-define=PILOTE_URL=http://10.0.2.2:${ports.pilote}`,
    `--file-reporter json:build/e2e/${nom}.json`,
    ...(cas ? [`--plain-name "${cas}"`] : []),
  ];
  return new Promise<{ code: number; resultats: Resultat[] }>((ok) => {
    const p = spawn(`${process.env.FLUTTER ?? 'flutter'} ${args.join(' ')}`, {
      cwd: MOBILE,
      shell: true,
      stdio: ['ignore', 'inherit', 'inherit'],
      env: { ...process.env, ORG_GRADLE_PROJECT_BOUT_EN_BOUT: 'true' },
    });
    p.on('close', (code) => ok({ code: code ?? 1, resultats: lireRapport(app, rapport) }));
  });
}

function supprimerRedisDeTest() {
  try {
    execFileSync('docker', ['rm', '-f', CONTENEUR_REDIS], { stdio: 'ignore' });
  } catch {
    /* déjà supprimé */
  }
}

async function principal(): Promise<number> {
  const { apps, cas, mesures } = lireArguments(process.argv.slice(2));

  // 1. Protection : rien n'est ouvert ni écrit avant ces deux contrôles.
  const { base, redis: urlRedis, ports } = verifierCibles(process.env);
  for (const port of Object.values(ports)) await verifierPortLibre(port);
  // Ports libres, donc aucun autre lancement en cours : un Redis de test encore là vient d'un
  // passage interrompu par Ctrl+C.
  supprimerRedisDeTest();
  await verifierPortLibre(Number(urlRedis.port));
  journal(
    `Protection : base ${nomBase(base)}, Redis ${urlRedis.host}, API sur le port ${ports.api}`,
  );

  const adbChemin = trouverAdb();
  const appareil = process.env.APPAREIL ?? 'emulator-5554';
  const adb = (...args: string[]) =>
    execFileSync(adbChemin, ['-s', appareil, ...args], { encoding: 'utf8', stdio: 'pipe' });
  adb('get-state');

  // 2. Tout ce qui suit (scripts, simulateur, API) ne voit que les adresses de test.
  const nomApp = `e2e-${randomBytes(4).toString('hex')}`;
  Object.assign(process.env, {
    DATABASE_URL: base.toString(),
    REDIS_URL: urlRedis.toString(),
    PORT: String(ports.api),
    // Secret propre à ce lancement : un jeton de test ne vaut rien sur l'API de développement.
    JWT_SECRET: randomBytes(32).toString('hex'),
    // Ni notification réelle, ni OSRM : l'ETA suit le tracé, comme dans test:int.
    FIREBASE_IDENTIFIANTS: '',
    OSRM_URL: '',
  });

  let api: ChildProcess | null = null;
  let pool: Pool | null = null;
  let redis: Redis | null = null;
  let pilote: Pilote | null = null;
  let relais: Relais | null = null;
  const resultats: Resultat[] = [];
  let code = 0;
  try {
    execFileSync('docker', [
      ...['run', '-d', '--rm', '--name', CONTENEUR_REDIS],
      ...['-p', `127.0.0.1:${urlRedis.port}:6379`, 'redis:8.8.6-alpine'],
    ]);
    await recreerBase(base);
    noeud([path.join('node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/migrer.ts']);
    pool = new Pool({ connectionString: base.toString() });
    await importerDossier(
      pool,
      path.join(BACKEND, 'data', 'geojson'),
      lireBbox(process.env.RABAT_BBOX),
    );
    const compte = (telephone: string) => ({
      telephone,
      motDePasse: `E2e-${randomBytes(9).toString('hex')}`,
    });
    const comptes = {
      client: compte('+212610000001'),
      client2: compte('+212610000003'),
      chauffeur: compte('+212610000002'),
    };
    await creerComptesDemo(pool, comptes);
    // Compte SUPPORT, sans mot de passe utilisable : le pilote signe son jeton pour lire le
    // compteur d'annulations du back-office.
    const support = '+212610000009';
    await pool.query(
      `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role) VALUES ($1, '-', 'SUPPORT')`,
      [support],
    );
    journal('Base de test recréée, migrée, 4 lignes et comptes de test créés');

    noeud(
      ['node_modules/@nestjs/cli/bin/nest.js', 'build', '-p', 'tsconfig.build.json'],
      'inherit',
    );
    fs.mkdirSync(SORTIE, { recursive: true });
    const log = fs.openSync(path.join(SORTIE, 'api.log'), 'w');
    // Dossier de travail sans ../.env : l'API ne peut pas relire la configuration du poste.
    api = spawn(process.execPath, [path.join(BACKEND, 'dist', 'main.js')], {
      cwd: __dirname,
      env: { ...process.env, PGAPPNAME: nomApp },
      stdio: ['ignore', log, log],
    });
    const urlApi = `http://127.0.0.1:${ports.api}`;
    await attendre(async () => {
      if (api?.exitCode !== null) throw new Error('API arrêtée');
      return (await fetch(`${urlApi}/sante`)).ok;
    }, 'API de test (voir mobile/build/e2e/api.log)');
    const c = new Client({ connectionString: base.toString() });
    await c.connect();
    await verifierBasesOuvertes(c, nomApp, base).finally(() => c.end());
    journal(`API de test démarrée, PostgreSQL confirme : connectée à ${nomBase(base)} seulement`);

    redis = new Redis(urlRedis.toString());
    relais = new Relais(ports.api);
    await relais.ecouter(ports.relais);
    pilote = new Pilote({
      pool,
      redis,
      relais,
      urlApi,
      urlRelais: `http://127.0.0.1:${ports.relais}`,
      mesures: new Mesures(path.join(SORTIE, 'mesures.json')),
      nomBase: nomBase(base),
      comptes,
      support,
      adb,
      journal,
    });
    await pilote.ecouter(ports.pilote);

    for (const app of apps) {
      const r = await lancerFlutter(app, cas, mesures, ports);
      resultats.push(...r.resultats);
      code ||= r.code;
      try {
        adb('uninstall', `ma.emsi.grandtaxi.${app}.e2e`);
      } catch {
        /* pas installée : la compilation a échoué */
      }
    }
  } finally {
    await pilote?.fermer().catch((e: Error) => journal(`Fin du pilote : ${e.message}`));
    relais?.fermer();
    redis?.disconnect();
    await pool?.end();
    api?.kill();
    supprimerRedisDeTest();
  }

  console.log('\n| Cas | App testée | Résultat | Durée |\n|---|---|---|---|');
  for (const r of resultats) {
    console.log(`| ${r.cas} | ${r.app} | ${r.resultat} | ${r.dureeS} s |`);
  }
  if (resultats.length === 0) return code || 1;
  return code;
}

principal()
  .then((code) => process.exit(code))
  .catch((err: Error) => {
    console.error(err instanceof CibleInterdite ? `REFUSÉ : ${err.message}` : err);
    process.exit(1);
  });
