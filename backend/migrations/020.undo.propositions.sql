-- Retour en arrière de 020, API arrêtée. Les réservations nées d'une proposition acceptée restent.
BEGIN;

-- Les places bloquées par une proposition encore en attente sont rendues.
UPDATE service_taxi s
   SET places_reservees = s.places_reservees - p.places
  FROM (SELECT service_id, sum(nb_places)::int AS places
          FROM proposition WHERE etat = 'EN_ATTENTE' GROUP BY service_id) p
 WHERE s.id = p.service_id;

DROP TABLE proposition;
DROP TYPE etat_proposition;
DELETE FROM parametre WHERE cle IN ('proposition_delai_refus_s', 'attente_client_s');

COMMIT;
