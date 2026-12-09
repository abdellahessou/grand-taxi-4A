-- Extensions et énumérations du modèle de données (étape 3, diagramme 09).
-- gen_random_uuid() fait partie de PostgreSQL depuis la version 13 : pgcrypto n'est pas nécessaire.
BEGIN;

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TYPE role AS ENUM ('CLIENT', 'CHAUFFEUR', 'ADMIN', 'SUPPORT');

CREATE TYPE etat_reservation AS ENUM (
  'DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD', 'TERMINEE',
  'REFUSEE', 'ANNULEE', 'EXPIREE', 'NON_PRESENTE'
);

CREATE TYPE motif_annulation AS ENUM ('CLIENT', 'CHAUFFEUR', 'SYSTEME');

CREATE TYPE sens AS ENUM ('ALLER', 'RETOUR');

CREATE TYPE statut_validation AS ENUM ('EN_ATTENTE', 'VALIDE', 'REFUSE');

COMMIT;
