-- Lo que un administrador ha visto en la casa al comprobar una surebet o una línea rara: ¿seguía ahí la cuota? Sirve para saber si lo
-- que se enseña es de verdad o retraso de las lecturas (checks.js). Sin el usuario: no hace falta
CREATE TABLE IF NOT EXISTS odds.checks (
  id          bigserial PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('sure', 'odd')),
  match_key   text NOT NULL,
  start       timestamptz NOT NULL,
  sport       text NOT NULL,
  market_key  text NOT NULL,
  books       text NOT NULL,          -- 'Bet365 + Betway', en orden alfabético
  edge        numeric,                -- beneficio de la surebet o diferencia de la línea rara
  age_min     int,                    -- minutos desde la lectura más vieja al contestar
  ok          boolean NOT NULL,
  at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, match_key, start, market_key)
);
