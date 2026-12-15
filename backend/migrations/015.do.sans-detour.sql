-- Retrait du seuil de détour (RM-09). L'encadrant a tranché : le taxi ne fait aucun détour
-- pour un client. detour_max_s (migration 004) n'était lu par aucun code ; la clé est retirée
-- pour qu'elle ne laisse pas croire à un réglage possible. Une migration à part, car 014 est
-- déjà appliquée (règle de 4A : on ne modifie pas une migration appliquée).
BEGIN;

DELETE FROM parametre WHERE cle = 'detour_max_s';

COMMIT;
