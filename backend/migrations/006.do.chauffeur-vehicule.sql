-- D4a (étape 4B) : un chauffeur ne peut démarrer un service qu'avec un véhicule auquel il est relié.
-- Table n–n : plusieurs chauffeurs par véhicule reste possible (point ouvert de RM-14, HR-6).
BEGIN;

CREATE TABLE chauffeur_vehicule (
  chauffeur_id  uuid NOT NULL REFERENCES chauffeur (id),
  vehicule_id   uuid NOT NULL REFERENCES vehicule (id),
  lie_le        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chauffeur_id, vehicule_id)
);

CREATE INDEX chauffeur_vehicule_vehicule ON chauffeur_vehicule (vehicule_id);

COMMIT;
