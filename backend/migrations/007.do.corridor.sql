-- D4c (partie 4C) : largeur du corridor autour du tracé, seuil cité par EF-29 et RM-09.
-- La prise en charge et la dépose d'une réservation doivent être à moins de corridor_m
-- du tracé de la ligne. 300 m : valeur de départ, à recalibrer avec le simulateur (HR-5).
BEGIN;
INSERT INTO parametre (cle, valeur) VALUES ('corridor_m', '300')
  ON CONFLICT (cle) DO NOTHING;
COMMIT;
