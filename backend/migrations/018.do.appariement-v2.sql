-- Partie 6-C : trajet croisé (RM-09), déviation imposée (RM-16), appariement V2 (EF-40).
-- Décisions D1 à D7 du plan 6-C, en recommandation.
BEGIN;

-- RM-09 : distance maximale (à vol d'oiseau, HR-20) entre le point de descente sur le tracé et
-- la destination du client. 500 m validé par l'encadrant.
-- RM-16 : un taxi à plus de corridor_m de son tracé pendant deviation_s secondes est « en
-- déviation » (D5 : le seuil de distance reste corridor_m, comme le dit RM-16).
INSERT INTO parametre (cle, valeur) VALUES ('marche_max_m', '500'), ('deviation_s', '30')
  ON CONFLICT (cle) DO NOTHING;

-- RM-09, D2 : point_prise_en_charge et point_depose sont désormais les points du tracé (montée
-- et descente). Les points demandés par le client sont gardés à côté, avec les deux marches.
-- NULL pour les réservations créées avant 6-C : la position d'origine n'est pas connue.
ALTER TABLE reservation
  ADD COLUMN position_client    geometry(Point, 4326),
  ADD COLUMN destination_client geometry(Point, 4326),
  ADD COLUMN marche_depart_m    integer CHECK (marche_depart_m >= 0),
  ADD COLUMN marche_arrivee_m   integer CHECK (marche_arrivee_m >= 0),
  -- RM-16 : annulation par le client pendant une déviation du taxi ; exclue du compte de RM-08.
  ADD COLUMN pendant_deviation  boolean NOT NULL DEFAULT false;

-- RM-09 : points d'un trajet sur une ligne, pour la recherche et la réservation (une seule
-- définition). Montée : projection du client au premier passage du tracé (5B-bis). Descente :
-- projection de la destination cherchée après la montée, c'est-à-dire le point du tracé le plus
-- proche de la destination dans le sens de la ligne. Distances en mètres (geography), y compris
-- la distance directe client → destination, qui sert à écarter une ligne qui ne fait rien
-- gagner (D4).
CREATE OR REPLACE FUNCTION points_trajet(p_ligne uuid, p_client geometry, p_destination geometry)
RETURNS TABLE (
  abscisse_montee_m   integer,
  marche_depart_m     double precision,
  point_montee        geometry,
  abscisse_descente_m integer,
  marche_arrivee_m    double precision,
  point_descente      geometry,
  distance_directe_m  double precision
)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT round(m.abscisse_m)::int, m.distance_m, m.point,
         round(d.abscisse_m)::int, d.distance_m, d.point,
         ST_Distance(p_client::geography, p_destination::geography)
    FROM projeter_sur_ligne(p_ligne, p_client) m
    CROSS JOIN LATERAL projeter_sur_ligne(p_ligne, p_destination, m.abscisse_m) d
$$;

COMMIT;
