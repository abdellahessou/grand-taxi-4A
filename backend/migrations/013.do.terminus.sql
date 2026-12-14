-- Partie 5C : app chauffeur, terminus (D6 a).
-- POST /services/courant/terminus termine d'un coup les réservations À bord et remet les places
-- occupées à 0 (tout le monde descend au terminus). La route est refusée (409) si l'abscisse du
-- taxi est à plus de terminus_distance_m de la fin du tracé ; l'app ne montre le bouton qu'à
-- cette distance, d'où la clé publique (A6).
BEGIN;

INSERT INTO parametre (cle, valeur) VALUES ('terminus_distance_m', '300');

COMMIT;
