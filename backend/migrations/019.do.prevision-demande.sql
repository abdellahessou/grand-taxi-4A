-- Partie 6-E : prévision de la demande (EF-45). Décision D4 a du plan 6-E.
BEGIN;

-- Le modèle prévoit un nombre de demandes de réservation, pas un nombre de passagers (une
-- demande porte sur 1 à 6 places) : la colonne prend le nom de ce qu'elle contient.
ALTER TABLE prevision_demande RENAME COLUMN passagers_prevus TO demandes_prevues;

-- Une seule prévision par ligne, créneau et version de modèle : le script de prévision peut
-- être relancé sans créer de doublons. S'il en existe déjà, la dernière écrite est gardée.
DELETE FROM prevision_demande a
 USING prevision_demande b
 WHERE a.ligne_id = b.ligne_id
   AND a.creneau_debut = b.creneau_debut
   AND a.version_modele = b.version_modele
   AND a.id < b.id;

ALTER TABLE prevision_demande
  ADD CONSTRAINT prevision_demande_unique UNIQUE (ligne_id, creneau_debut, version_modele);

COMMENT ON COLUMN prevision_demande.demandes_prevues IS
  'Nombre de demandes prévues sur le créneau d''une heure, quelle que soit leur issue (6-E)';

COMMIT;
