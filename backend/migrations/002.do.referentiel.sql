-- Comptes, agréments, véhicules, villes, lignes et arrêts.
BEGIN;

CREATE TABLE utilisateur (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  telephone          varchar(20)  NOT NULL UNIQUE,
  mot_de_passe_hash  varchar(255) NOT NULL,
  role               role         NOT NULL,
  suspendu           boolean      NOT NULL DEFAULT false,
  cree_le            timestamptz  NOT NULL DEFAULT now()
);

-- Utilisateur 1 -- 0..1 Chauffeur : d'où l'unicité de utilisateur_id.
CREATE TABLE chauffeur (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur_id  uuid NOT NULL UNIQUE REFERENCES utilisateur (id),
  numero_permis   varchar(30) NOT NULL,
  statut          statut_validation NOT NULL DEFAULT 'EN_ATTENTE',
  note_moyenne    numeric(2,1)
);

-- RM-14 : le titulaire de l'agrément n'est pas forcément le chauffeur.
CREATE TABLE titulaire_agrement (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom        varchar(120) NOT NULL,
  telephone  varchar(20)
);

CREATE TABLE ville (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom      varchar(80) NOT NULL,
  emprise  geometry(Polygon, 4326) NOT NULL
);

CREATE TABLE agrement (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero        varchar(40) NOT NULL UNIQUE,
  titulaire_id  uuid NOT NULL REFERENCES titulaire_agrement (id),
  ville_id      uuid NOT NULL REFERENCES ville (id),
  statut        statut_validation NOT NULL DEFAULT 'EN_ATTENTE',
  date_fin      date NOT NULL
);

-- Agrement 1 -- 0..1 Vehicule : d'où l'unicité de agrement_id.
CREATE TABLE vehicule (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  immatriculation  varchar(20) NOT NULL UNIQUE,
  numero_taxi      varchar(10) NOT NULL,
  capacite         smallint NOT NULL DEFAULT 6,
  agrement_id      uuid NOT NULL UNIQUE REFERENCES agrement (id),
  statut           statut_validation NOT NULL DEFAULT 'EN_ATTENTE'
);

-- Un tracé par sens (M4 de l'étape 2).
CREATE TABLE ligne (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ville_id       uuid NOT NULL REFERENCES ville (id),
  nom            varchar(120) NOT NULL,
  sens           sens NOT NULL,
  trace          geometry(LineString, 4326) NOT NULL,
  longueur_m     integer NOT NULL,
  tarif_dh       numeric(5,2) NOT NULL,
  tarif_nuit_dh  numeric(5,2),
  active         boolean NOT NULL DEFAULT true
);

-- Ligne 1 *-- * Arret : composition, les arrêts disparaissent avec leur ligne.
CREATE TABLE arret (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ligne_id    uuid NOT NULL REFERENCES ligne (id) ON DELETE CASCADE,
  nom         varchar(120) NOT NULL,
  position    geometry(Point, 4326) NOT NULL,
  ordre       smallint NOT NULL,
  abscisse_m  integer NOT NULL
);

COMMIT;
