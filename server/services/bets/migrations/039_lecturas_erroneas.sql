-- Líneas de baloncesto que salieron de una lectura equivocada de Betway (arreglada el 27-12-2026; server/services/odds/odds.js y
-- otro-partido.js). No se borran ni se cambian las recomendaciones: aquí se apunta cuáles son, y no cuentan en el acierto ni en el
-- reajuste. until: hasta cuándo; si después se guarda la misma línea bien leída, vuelve a contar. Sin datos de ningún usuario
CREATE TABLE bets.bad_reads (
  match text NOT NULL, key text NOT NULL, out text NOT NULL, book text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('equipo', 'partido')),
  until timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match, key, out, book)
);

WITH lines AS (
  SELECT match, key, out, book, event FROM bets.predictions WHERE sport = 'basket' AND book = 'Betway' AND match LIKE 'nba:%'
  UNION
  SELECT match, key, out, book, event FROM bets.published_picks WHERE sport = 'basket' AND book = 'Betway' AND match LIKE 'nba:%'),
-- Los puntos de los Clippers como total de los dos: en la NBA, un cuarto no baja de 40, una mitad de 85 ni un partido de 160
low AS (
  SELECT * FROM lines WHERE key ~ '^total\|\d+\|\|\d+(\.\d+)?$'
    AND split_part(key, '|', 4)::numeric < CASE WHEN split_part(key, '|', 2) = '0' THEN 160 WHEN split_part(key, '|', 2) IN ('1', '2') THEN 85 ELSE 40 END),
-- Un partido sin los Clippers con una de esas líneas: la página de Betway era la de otro (Grizzlies–Lakers). Y Magic–Celtics del 16 de
-- noviembre, que llevaba la de Pacers–76ers
other AS (SELECT DISTINCT match FROM low WHERE event !~ '\mLAC\M' UNION SELECT 'nba:401909994')
INSERT INTO bets.bad_reads (match, key, out, book, reason)
SELECT match, key, out, book, CASE WHEN match IN (SELECT match FROM other) THEN 'partido' ELSE 'equipo' END FROM lines
WHERE match IN (SELECT match FROM other) OR (match, key, out) IN (SELECT match, key, out FROM low);
