-- Clôture de l'étape 4 : ENF-04 révisé en 4D-2. À l'arrêt, l'app chauffeur envoie sa position
-- toutes les 15 s au lieu de 30 s, pour rester sous le seuil « non à jour » de 20 s
-- (ENF-05, position_non_a_jour_s). Avec 30 s, un taxi arrêté était grisé entre deux envois.
-- L'API ne lit pas encore cette clé : l'app chauffeur la lira (S8 à S10).
BEGIN;
UPDATE parametre
   SET valeur = '15', modifie_le = now()
 WHERE cle = 'position_arret_s';
COMMIT;
