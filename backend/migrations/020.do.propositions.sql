-- Propositions du chauffeur à un client en attente.
-- Table séparée de reservation : une proposition refusée ou expirée ne compte ni dans les
-- statistiques, ni dans la prévision. Migration additive : aucune table existante n'est modifiée.
BEGIN;

CREATE TYPE etat_proposition AS ENUM ('EN_ATTENTE', 'ACCEPTEE', 'REFUSEE', 'EXPIREE', 'ANNULEE');

CREATE TABLE proposition (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id          uuid NOT NULL REFERENCES service_taxi (id) ON DELETE CASCADE,
  chauffeur_id        uuid NOT NULL REFERENCES chauffeur (id) ON DELETE CASCADE,
  client_id           uuid NOT NULL REFERENCES utilisateur (id) ON DELETE CASCADE,
  nb_places           smallint NOT NULL CHECK (nb_places BETWEEN 1 AND 6),
  etat                etat_proposition NOT NULL DEFAULT 'EN_ATTENTE',
  -- Montée et descente sur le tracé : ce que voit le chauffeur.
  abscisse_montee_m   integer NOT NULL,
  abscisse_descente_m integer NOT NULL,
  -- Points exacts du client, gardés le temps de la réponse seulement (loi 09-08).
  position_client     geometry(Point, 4326),
  destination_client  geometry(Point, 4326),
  -- Prix annoncé au client, recopié dans la réservation s'il accepte.
  tarif_place_dh      numeric(5,2) NOT NULL CHECK (tarif_place_dh > 0),
  tarif_nuit          boolean NOT NULL,
  reservation_id      uuid UNIQUE REFERENCES reservation (id) ON DELETE CASCADE,
  creee_le            timestamptz NOT NULL DEFAULT now(),
  expire_le           timestamptz NOT NULL,
  close_le            timestamptz,
  CONSTRAINT proposition_sens CHECK (abscisse_montee_m < abscisse_descente_m),
  CONSTRAINT proposition_reservation_si_acceptee
    CHECK ((etat = 'ACCEPTEE') = (reservation_id IS NOT NULL)),
  CONSTRAINT proposition_close_si_finie
    CHECK ((etat = 'EN_ATTENTE') = (close_le IS NULL)),
  CONSTRAINT proposition_points_effaces
    CHECK (num_nonnulls(position_client, destination_client)
           = CASE WHEN etat = 'EN_ATTENTE' THEN 2 ELSE 0 END)
);

-- Une seule proposition en attente par client, et une seule par chauffeur.
CREATE UNIQUE INDEX proposition_une_en_attente_par_client
  ON proposition (client_id) WHERE etat = 'EN_ATTENTE';
CREATE UNIQUE INDEX proposition_une_en_attente_par_chauffeur
  ON proposition (chauffeur_id) WHERE etat = 'EN_ATTENTE';
-- Délai de 5 min après un refus.
CREATE INDEX proposition_refus
  ON proposition (chauffeur_id, client_id, close_le DESC) WHERE etat = 'REFUSEE';
CREATE INDEX proposition_service ON proposition (service_id);

INSERT INTO parametre (cle, valeur) VALUES
  ('proposition_delai_refus_s', '300'),  -- attente du même chauffeur après un refus
  ('attente_client_s',          '60')    -- durée dans Redis d'un client en attente
ON CONFLICT (cle) DO NOTHING;

COMMIT;
