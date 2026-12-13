-- Partie 5B-bis : une seule fonction de projection d'un point sur le tracé d'une ligne.
--
-- Problème : trois tracés recalés sur OSRM ne sont pas simples (ST_IsSimple faux). Ils
-- empruntent deux fois la même avenue, sur deux chaussées distantes d'environ 40 m
-- (Bab Chellah → Hay Riad vers 1 260–1 660 m, Hay Riad → Agdal vers 6 000–6 380 m), ou se
-- croisent (BC→HR vers 1 400 m, HR→BC vers 8 850–8 935 m). ST_LineLocatePoint(trace, point)
-- renvoie le passage le plus proche : avec 15 m d'erreur GPS, l'abscisse saute jusqu'à 295 m
-- d'une position à l'autre.
--
-- Correction : la projection se fait dans un intervalle d'abscisses [p_abs_min, p_abs_max]
-- (ST_LineSubstring), puis, parmi les segments de cet intervalle qui sont à moins de
-- « distance minimale + 20 m » du point (les passages indiscernables par le GPS ; des
-- segments consécutifs forment un seul passage, représenté par son segment le plus proche) :
-- - point fixe (client, arrêt, destination ; p_abs_attendue NULL) : le premier passage,
--   c'est-à-dire la plus petite abscisse, celui que le taxi rencontre en premier (D2 a) ;
-- - taxi (p_abs_attendue donnée) : le passage le plus proche de l'abscisse attendue, dernière
--   abscisse + dernière vitesse × Δt (correction de Younes au plan 5B-bis).
--
-- Convention d'abscisse inchangée (non-régression) : fraction de ST_LineLocatePoint (longueur
-- en degrés) multipliée par longueur_m (longueur géodésique). Elle déforme un peu les
-- abscisses, puisqu'un degré de longitude vaut 92 km ici contre 111 km pour un degré de
-- latitude ; tout le code (arrêts, taxi, réservation, recherche) utilise la même, donc les
-- comparaisons d'abscisses restent justes. Une borne NULL vaut le début ou
-- la fin du tracé. Si p_abs_min ≥ p_abs_max, l'intervalle se réduit au point p_abs_min.
BEGIN;

CREATE OR REPLACE FUNCTION projeter_sur_ligne(
  p_ligne uuid,
  p_point geometry,
  p_abs_min double precision DEFAULT NULL,
  p_abs_max double precision DEFAULT NULL,
  p_abs_attendue double precision DEFAULT NULL
) RETURNS TABLE (abscisse_m double precision, distance_m double precision, point geometry)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  WITH l AS (
    SELECT trace,
           longueur_m::float8 AS lg,
           LEAST(GREATEST(COALESCE(p_abs_min, 0), 0), longueur_m) / longueur_m AS f0,
           LEAST(GREATEST(COALESCE(p_abs_max, longueur_m), 0), longueur_m) / longueur_m AS f1
      FROM ligne WHERE id = p_ligne
  ), b AS (
    -- Intervalle vide ou inversé : réduit à p_abs_min.
    SELECT trace, lg, f0, GREATEST(f0, f1) AS f1 FROM l
  ), s AS (
    SELECT trace, lg, f0, f1,
           CASE WHEN f1 - f0 > 1e-9 THEN ST_LineSubstring(trace, f0, f1) END AS sous
      FROM b
  ), seg AS (
    -- Segments de l'intervalle, avec la longueur (en degrés) qui les précède dans le sous-tracé.
    SELECT s.lg, s.f0, s.f1, ST_Length(s.sous) AS total, d.path[1] AS n, d.geom,
           COALESCE(sum(ST_Length(d.geom)) OVER avant, 0) AS cumul,
           ST_Distance(d.geom::geography, p_point::geography) AS dist
      FROM s, ST_DumpSegments(s.sous) d
    WINDOW avant AS (ORDER BY d.path[1] ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)
  ), voisins AS (
    -- Un segment est un minimum local de distance s'il n'est pas plus loin que ses deux
    -- voisins : c'est là que le point se projette sur un passage du tracé.
    SELECT seg.*,
           seg.dist <= COALESCE(lag(seg.dist) OVER o, 'infinity')
             AND seg.dist <= COALESCE(lead(seg.dist) OVER o, 'infinity') AS minimum_local
      FROM seg
    WINDOW o AS (ORDER BY seg.n)
  ), proches AS (
    -- Segments indiscernables par le GPS : moins de 20 m de plus que le plus proche.
    SELECT voisins.*, voisins.n - row_number() OVER (ORDER BY voisins.n) AS passage
      FROM voisins
     WHERE voisins.dist <= (SELECT min(dist) FROM seg) + 20
  ), cand AS (
    -- Point fixe : des segments consécutifs forment un même passage, représenté par son
    -- segment le plus proche (la projection locale). Sinon un point sur un tracé simple serait
    -- ramené jusqu'à 20 m en arrière, sur le segment précédent. « Le plus proche » en
    -- distance plane (degrés), comme ST_LineLocatePoint : sur un tracé simple, le résultat
    -- est exactement l'ancien (non-régression).
    (SELECT DISTINCT ON (passage) proches.*, ST_ClosestPoint(geom, p_point) AS cp
       FROM proches
      WHERE p_abs_attendue IS NULL
      ORDER BY passage, ST_Distance(geom, p_point), n)
    UNION ALL
    -- Taxi : chaque minimum local garde sa projection, et l'abscisse attendue choisit. Un
    -- virage serré (boucle de 70 m de diamètre, BC→HR vers 1 300–1 600) formerait sinon un
    -- seul passage ; et prendre tous les segments à moins de 20 m tirerait l'abscisse vers
    -- l'attendue jusqu'à 20 m sur une ligne droite.
    (SELECT proches.*, ST_ClosestPoint(geom, p_point) AS cp
       FROM proches
      WHERE p_abs_attendue IS NOT NULL AND minimum_local)
  ), res AS (
    SELECT (f0 + (f1 - f0) * (cumul + ST_Distance(ST_StartPoint(geom), cp)) / total) * lg AS a,
           dist, cp, n
      FROM cand
  )
  (SELECT a, dist, cp FROM res
    ORDER BY CASE WHEN p_abs_attendue IS NULL THEN a ELSE abs(a - p_abs_attendue) END, n
    LIMIT 1)
  UNION ALL
  (SELECT f0 * lg,
          ST_Distance(ST_LineInterpolatePoint(trace, f0)::geography, p_point::geography),
          ST_LineInterpolatePoint(trace, f0)
     FROM s WHERE sous IS NULL)
$$;

COMMENT ON FUNCTION projeter_sur_ligne IS
  'Projection d''un point sur le tracé d''une ligne dans un intervalle d''abscisses (5B-bis).';

-- Arrêts déjà importés : recalcul dans l'ordre, chaque arrêt à partir du précédent.
DO $$
DECLARE
  a record;
  precedente double precision;
  ligne_courante uuid;
BEGIN
  FOR a IN SELECT id, ligne_id, position FROM arret ORDER BY ligne_id, ordre LOOP
    IF ligne_courante IS DISTINCT FROM a.ligne_id THEN
      ligne_courante := a.ligne_id;
      precedente := 0;
    END IF;
    SELECT p.abscisse_m INTO precedente
      FROM projeter_sur_ligne(a.ligne_id, a.position, precedente, NULL) p;
    UPDATE arret SET abscisse_m = round(precedente) WHERE id = a.id;
  END LOOP;
END $$;

COMMIT;
