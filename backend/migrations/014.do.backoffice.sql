-- Partie 5D : back-office (D8 a, D9 a).
-- 1. Signalements (EF-31) : qui a traité quoi, et quand. Statuts OUVERT → TRAITE (suite donnée,
--    par exemple une suspension) ou CLASSE (sans suite).
-- 2. Paramètres (EF-29) : qui a fait le dernier changement (modifie_le existe depuis 004).
-- ON DELETE SET NULL : supprimer un compte du back-office ne bloque pas l'historique.
BEGIN;

ALTER TABLE signalement
  ADD COLUMN cree_le    timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN traite_par uuid REFERENCES utilisateur (id) ON DELETE SET NULL,
  ADD COLUMN traite_le  timestamptz,
  ADD CONSTRAINT signalement_statut_valide CHECK (statut IN ('OUVERT', 'TRAITE', 'CLASSE'));

ALTER TABLE parametre
  ADD COLUMN modifie_par uuid REFERENCES utilisateur (id) ON DELETE SET NULL;

COMMIT;
