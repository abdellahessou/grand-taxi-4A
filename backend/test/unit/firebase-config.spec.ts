import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { lireIdentifiantsFirebase } from '../../src/config/firebase';

describe('FIREBASE_IDENTIFIANTS (5E, D1 a)', () => {
  const dossier = mkdtempSync(path.join(tmpdir(), 'gt-firebase-'));
  const fichier = (nom: string, contenu: string) => {
    const p = path.join(dossier, nom);
    writeFileSync(p, contenu);
    return p;
  };

  it('vide ou absente : pas de FCM (journal)', () => {
    expect(lireIdentifiantsFirebase(undefined)).toBeNull();
    expect(lireIdentifiantsFirebase('  ')).toBeNull();
  });

  it('lit une clé de compte de service complète', () => {
    const p = fichier(
      'ok.json',
      JSON.stringify({ project_id: 'p', client_email: 'c@p.iam', private_key: 'k', autre: 1 }),
    );
    expect(lireIdentifiantsFirebase(p)).toMatchObject({ project_id: 'p' });
  });

  it('refuse de démarrer : fichier absent, pas du JSON, champ manquant, sans citer la clé', () => {
    expect(() => lireIdentifiantsFirebase(path.join(dossier, 'absent.json'))).toThrow(/illisible/);
    expect(() => lireIdentifiantsFirebase(fichier('texte.json', 'secret-123'))).toThrow(
      /pas du JSON/,
    );
    const incomplet = fichier(
      'incomplet.json',
      JSON.stringify({ project_id: 'p', private_key: 'SECRET' }),
    );
    expect(() => lireIdentifiantsFirebase(incomplet)).toThrow(/client_email manquant/);
    try {
      lireIdentifiantsFirebase(incomplet);
    } catch (e) {
      expect((e as Error).message).not.toContain('SECRET');
    }
  });
});
