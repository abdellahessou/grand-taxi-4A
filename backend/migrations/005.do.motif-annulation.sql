-- Le motif est obligatoire pour ANNULEE et interdit pour les autres états.
BEGIN;
ALTER TABLE reservation
  ADD CONSTRAINT reservation_motif_si_annulee
  CHECK ((etat = 'ANNULEE') = (motif_annulation IS NOT NULL));
COMMIT;