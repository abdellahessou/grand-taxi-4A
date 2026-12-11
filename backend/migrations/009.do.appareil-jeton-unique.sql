-- 4D-2 : un jeton FCM désigne un téléphone, donc un seul utilisateur à la fois. Quand un autre
-- compte se connecte sur le même téléphone, POST /appareils réattribue la ligne au nouveau
-- compte (ON CONFLICT ... DO UPDATE) : l'ancien compte ne reçoit plus ses notifications.
BEGIN;
-- Doublons laissés par la partie 4D-1 (même jeton pour deux comptes) : on n'en garde qu'un,
-- car la table n'a pas de date d'enregistrement pour choisir le plus récent.
DELETE FROM appareil_notification a
 USING appareil_notification b
 WHERE a.jeton_fcm = b.jeton_fcm AND a.ctid < b.ctid;
ALTER TABLE appareil_notification
  ADD CONSTRAINT appareil_notification_jeton_unique UNIQUE (jeton_fcm);
COMMIT;
