-- Paramètres, prévision de la demande, appareils FCM et index spatiaux.
BEGIN;

-- EF-29 : seuils modifiables sans redéployer.
CREATE TABLE parametre (
  cle         varchar(60) PRIMARY KEY,
  valeur      varchar(200) NOT NULL,
  modifie_le  timestamptz NOT NULL DEFAULT now()
);

-- Valeurs validées aux étapes 2 et 3, à recalibrer avec le simulateur.
INSERT INTO parametre (cle, valeur) VALUES
  ('expiration_demande_s',      '30'),   -- RM-04
  ('approche_distance_m',       '500'),  -- passage En approche
  ('approche_eta_s',            '120'),  -- ou ETA <= 2 min
  ('depose_distance_m',         '100'),  -- passage Terminée
  ('attente_distance_m',        '100'),  -- début de l'attente au point de prise en charge
  ('attente_absent_s',          '120'),  -- RM-07 : ABSENT possible après 2 min
  ('position_non_a_jour_s',     '20'),   -- taxi grisé (ENF-05)
  ('position_retrait_s',        '60'),   -- taxi retiré des résultats (ENF-05)
  ('avertissement_position_s',  '60'),   -- avertissement au client
  ('annulation_systeme_s',      '180'),  -- Annulée, motif SYSTEME
  ('detour_max_s',              '180'),  -- RM-09 : trajet croisé
  ('position_mouvement_s',      '5'),    -- ENF-04
  ('position_arret_s',          '30');   -- ENF-04

CREATE TABLE prevision_demande (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ligne_id          uuid NOT NULL REFERENCES ligne (id),
  creneau_debut     timestamptz NOT NULL,
  passagers_prevus  numeric NOT NULL,
  version_modele    varchar(40) NOT NULL
);

CREATE TABLE appareil_notification (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur_id  uuid NOT NULL REFERENCES utilisateur (id),
  jeton_fcm       varchar(255) NOT NULL,
  plateforme      varchar(10) NOT NULL
);

CREATE INDEX ville_emprise_gist ON ville USING GIST (emprise);
CREATE INDEX ligne_trace_gist ON ligne USING GIST (trace);
CREATE INDEX arret_position_gist ON arret USING GIST (position);
CREATE INDEX reservation_pec_gist ON reservation USING GIST (point_prise_en_charge);
CREATE INDEX reservation_depose_gist ON reservation USING GIST (point_depose);

COMMIT;
