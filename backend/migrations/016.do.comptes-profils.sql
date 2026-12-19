-- Partie 6-A : comptes et profils (RM-19 à RM-22, EF-49 à EF-62).
-- Décisions du plan 6-A : B (prénom seul pour le client), D3, D6, D7, D12 et D13.
-- Les nouvelles colonnes d'identité sont nullables (D12) : les comptes de démo, du simulateur et
-- des tests existent déjà. L'API les exige à la création (prénom du client, identité du chauffeur).
BEGIN;

-- 1. Identité, mot de passe temporaire, consentement et suppression (utilisateur).
ALTER TABLE utilisateur
  -- Client : prénom seul, obligatoire à l'inscription (option B). Chauffeur : prénom et nom.
  ADD COLUMN prenom                   varchar(50),
  ADD COLUMN nom                      varchar(80),
  -- RM-20 / EF-51 : tant que ce drapeau est vrai, seul le changement de mot de passe est permis.
  ADD COLUMN mot_de_passe_temporaire  boolean NOT NULL DEFAULT false,
  -- D6 : un mot de passe temporaire n'est valable que mdp_temporaire_duree_h heures.
  ADD COLUMN mdp_temporaire_expire_le timestamptz,
  -- EF-60 : preuve du consentement (date et version de la page de confidentialité acceptée).
  ADD COLUMN consentement_le          timestamptz,
  ADD COLUMN consentement_version     varchar(20),
  -- D7 : compte supprimé = anonymisé. Les réservations restent, sans lien avec la personne.
  ADD COLUMN supprime_le              timestamptz,
  ADD CONSTRAINT utilisateur_mdp_temporaire_expiration
    CHECK (NOT mot_de_passe_temporaire OR mdp_temporaire_expire_le IS NOT NULL);

-- D7 : un compte anonymisé n'a plus de téléphone. UNIQUE accepte plusieurs NULL, donc le numéro
-- libéré peut servir à une nouvelle inscription.
ALTER TABLE utilisateur ALTER COLUMN telephone DROP NOT NULL;
ALTER TABLE utilisateur
  ADD CONSTRAINT utilisateur_telephone_ou_supprime
    CHECK (telephone IS NOT NULL OR supprime_le IS NOT NULL);

-- 2. Pièces du chauffeur (RM-19, RM-21, RM-22).
ALTER TABLE chauffeur
  -- RM-21 : donnée sensible (loi 09-08). 1 ou 2 lettres puis 1 à 6 chiffres, en majuscules.
  ADD COLUMN cin         varchar(8),
  ADD COLUMN permis_fin  date,
  ADD CONSTRAINT chauffeur_cin_format CHECK (cin ~ '^[A-Z]{1,2}[0-9]{1,6}$');

CREATE UNIQUE INDEX chauffeur_cin_unique ON chauffeur (cin) WHERE cin IS NOT NULL;

-- D3 : la colonne existante garde son nom, mais son sens est fixé.
COMMENT ON COLUMN chauffeur.numero_permis IS
  'Numéro du permis de confiance (décision D3 du 19/12/2026), pas celui du permis de conduire';
COMMENT ON COLUMN chauffeur.permis_fin IS 'Date de fin du permis de confiance (RM-22)';
COMMENT ON COLUMN chauffeur.cin IS
  'CIN (RM-21) : en entier pour ADMIN, masqué pour SUPPORT, jamais renvoyé aux apps';

-- 3. Seuils lus par l'API, sans écran de modification (hors liste blanche de 5D).
INSERT INTO parametre (cle, valeur) VALUES
  ('alerte_echeance_j',     '30'),  -- RM-22 : alerte 30 jours avant la fin d'une pièce
  ('mdp_temporaire_duree_h', '72'); -- D6 : validité d'un mot de passe temporaire

COMMIT;
