-- Partie 4D : seuils du temps réel (EF-29 : modifiables sans redéployer).
-- position_non_a_jour_s, position_retrait_s et annulation_systeme_s existent déjà depuis la
-- migration 004 : ON CONFLICT DO NOTHING garde leur valeur actuelle.
BEGIN;
INSERT INTO parametre (cle, valeur) VALUES
  ('station_rayon_m',        '150'),  -- D7d / RM-11 : au-delà, le taxi a quitté la station
  ('arret_vitesse_kmh',      '5'),    -- D10d : abandon refusé au-dessus de cette vitesse
  ('position_non_a_jour_s',  '20'),   -- ENF-05 : taxi grisé
  ('position_retrait_s',     '60'),   -- ENF-05 : taxi retiré des résultats
  ('annulation_systeme_s',   '180')   -- Annulée, motif SYSTEME
ON CONFLICT (cle) DO NOTHING;
COMMIT;
