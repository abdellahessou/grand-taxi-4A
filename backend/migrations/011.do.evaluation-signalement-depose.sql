-- Partie 5B : app client.
-- A2 / EF-12 : un seul signalement par réservation et par auteur (le client). Un signalement
-- sans réservation (futur écran du support) reste possible, d'où l'index partiel.
-- A5 / RM-17 : « Je descends ici ». Le point de dépose devient la dernière position du taxi
-- projetée sur le tracé ; comme cette position a jusqu'à 5 s (15 s à l'arrêt), la détection de
-- la dépose tolère, pour cette réservation, depose_distance_m plus la distance parcourue en 10 s
-- à la dernière vitesse connue. NULL : tolérance ordinaire (depose_distance_m).
BEGIN;

CREATE UNIQUE INDEX signalement_un_par_reservation
    ON signalement (reservation_id, auteur_id)
 WHERE reservation_id IS NOT NULL;

ALTER TABLE reservation
  ADD COLUMN tolerance_depose_m integer CHECK (tolerance_depose_m > 0);

COMMIT;
