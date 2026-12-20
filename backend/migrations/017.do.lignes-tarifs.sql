-- Partie 6-B : lignes du back-office (EF-72, EF-28) et prix figé dans la réservation.
-- Décisions du plan 6-B : D1 (nuit de 20 h à 6 h, hypothèse HR-18, heure UTC comme en 4D et 5D),
-- D2 (prix des anciennes réservations reconstitués avec le tarif actuel), D3 (API seulement).
BEGIN;

-- 1. Qui a modifié la ligne en dernier (tarifs, nom, activation). NULL : jamais modifiée depuis
--    le back-office (import initial ou script).
ALTER TABLE ligne
  ADD COLUMN modifie_par uuid REFERENCES utilisateur (id) ON DELETE SET NULL,
  ADD COLUMN modifie_le  timestamptz;

-- 2. EF-72 : historique des tarifs, une ligne par changement réel (anciennes et nouvelles
--    valeurs). Supprimé avec la ligne : une ligne n'est supprimable que si elle n'a jamais servi.
CREATE TABLE tarif_ligne_historique (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ligne_id         uuid NOT NULL REFERENCES ligne (id) ON DELETE CASCADE,
  ancien_jour_dh   numeric(5,2) NOT NULL,
  ancien_nuit_dh   numeric(5,2),
  nouveau_jour_dh  numeric(5,2) NOT NULL,
  nouveau_nuit_dh  numeric(5,2),
  modifie_par      uuid REFERENCES utilisateur (id) ON DELETE SET NULL,
  modifie_le       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tarif_ligne_historique_ligne ON tarif_ligne_historique (ligne_id, modifie_le DESC);

-- Un tarif est strictement positif (numeric(5,2) borne déjà à 999,99).
ALTER TABLE ligne
  ADD CONSTRAINT ligne_tarifs_positifs
    CHECK (tarif_dh > 0 AND (tarif_nuit_dh IS NULL OR tarif_nuit_dh > 0));

-- 3. D1 / HR-18 (hypothèse à valider) : plage du tarif de nuit, en heures entières UTC.
--    Heures entières plutôt que '20:00' : ParametresService lit toutes les valeurs en nombres.
INSERT INTO parametre (cle, valeur) VALUES
  ('nuit_debut_h', '20'),
  ('nuit_fin_h',   '6');

-- Vrai si l'instant tombe dans la plage de nuit [debut, fin[ en heure UTC (règle de 4D et 5D :
-- heure locale = UTC, sans fuseau calculé). La plage peut passer minuit (20 h → 6 h).
-- debut = fin : pas de nuit.
CREATE FUNCTION est_de_nuit(p_instant timestamptz, p_debut_h int, p_fin_h int)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN p_debut_h = p_fin_h THEN false
    WHEN p_debut_h < p_fin_h THEN h >= p_debut_h AND h < p_fin_h
    ELSE h >= p_debut_h OR h < p_fin_h
  END
  FROM (SELECT extract(hour FROM p_instant AT TIME ZONE 'UTC')::int AS h) x
$$;

COMMENT ON FUNCTION est_de_nuit IS
  'Plage du tarif de nuit en heure UTC (6-B, D1, hypothèse HR-18).';

-- 4. Prix figé à la création de la réservation : tarif par place appliqué, et s'il s'agit du
--    tarif de nuit. Total = nb_places × tarif_place_dh (calculé à la lecture).
ALTER TABLE reservation
  ADD COLUMN tarif_place_dh numeric(5,2),
  ADD COLUMN tarif_nuit     boolean;

-- D2 : réservations antérieures à 6-B, prix reconstitués avec le tarif actuel de la ligne du
-- taxi et la plage de nuit ci-dessus. Les tarifs n'étaient modifiables que par un réimport.
UPDATE reservation r
   SET tarif_nuit = est_de_nuit(r.demandee_le, 20, 6) AND l.tarif_nuit_dh IS NOT NULL,
       tarif_place_dh = CASE WHEN est_de_nuit(r.demandee_le, 20, 6) AND l.tarif_nuit_dh IS NOT NULL
                             THEN l.tarif_nuit_dh ELSE l.tarif_dh END
  FROM service_taxi s
  JOIN ligne l ON l.id = s.ligne_id
 WHERE s.id = r.service_id;

-- Toute nouvelle réservation reçoit son prix à l'insertion, quel que soit le chemin (API,
-- historique du simulateur, tests) : le tarif de la ligne du taxi au moment de demandee_le, lu
-- dans la même transaction. Un tarif modifié pendant la création donne l'ancien ou le nouveau
-- prix, les deux étant valables à cet instant.
CREATE FUNCTION figer_tarif_reservation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  debut_h int;
  fin_h   int;
BEGIN
  IF NEW.tarif_place_dh IS NOT NULL THEN
    NEW.tarif_nuit := COALESCE(NEW.tarif_nuit, false);
    RETURN NEW;
  END IF;
  SELECT valeur::int INTO debut_h FROM parametre WHERE cle = 'nuit_debut_h';
  SELECT valeur::int INTO fin_h   FROM parametre WHERE cle = 'nuit_fin_h';
  SELECT est_de_nuit(NEW.demandee_le, debut_h, fin_h) AND l.tarif_nuit_dh IS NOT NULL,
         CASE WHEN est_de_nuit(NEW.demandee_le, debut_h, fin_h) AND l.tarif_nuit_dh IS NOT NULL
              THEN l.tarif_nuit_dh ELSE l.tarif_dh END
    INTO NEW.tarif_nuit, NEW.tarif_place_dh
    FROM service_taxi s JOIN ligne l ON l.id = s.ligne_id
   WHERE s.id = NEW.service_id;
  RETURN NEW;
END $$;

CREATE TRIGGER reservation_figer_tarif
  BEFORE INSERT ON reservation
  FOR EACH ROW EXECUTE FUNCTION figer_tarif_reservation();

ALTER TABLE reservation
  ALTER COLUMN tarif_place_dh SET NOT NULL,
  ALTER COLUMN tarif_nuit SET NOT NULL;

COMMENT ON COLUMN reservation.tarif_place_dh IS
  'Tarif par place figé à la création (6-B). Avant 6-B : reconstitué avec le tarif de 6-B (D2)';

-- 5. Clés de l'import (ville par nom, ligne par ville et nom) : uniques, sans tenir compte de
--    la casse. Échoue si la base contient déjà des doublons, à corriger à la main avant.
CREATE UNIQUE INDEX ville_nom_unique ON ville (lower(nom));
CREATE UNIQUE INDEX ligne_ville_nom_unique ON ligne (ville_id, lower(nom));

COMMIT;
