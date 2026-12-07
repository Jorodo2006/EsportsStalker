-- Fotos de los tenistas del ranking (fotos.js). Cada jugador por su circuito y su nombre ('atp|max wiskandt'), porque los de los
-- Challenger llegan de LiveScore sin id de ESPN.
-- origen: 'subida' (la sube un administrador en Tenis → Jugadores y manda sobre todo), 'espn' o 'wikipedia' (se buscan solas) o
-- 'ninguna' (se buscó y no hay: se vuelve a mirar a los 30 días; con por, la quitó un administrador y no se vuelve a buscar).
-- No va en tennis.cache: esa tabla se vacía de lo de más de 7 días al arrancar
CREATE TABLE IF NOT EXISTS tennis.fotos (
  clave      text PRIMARY KEY,
  nombre     text NOT NULL,
  origen     text NOT NULL CHECK (origen IN ('subida', 'espn', 'wikipedia', 'ninguna')),
  url        text,
  imagen     bytea,
  mime       text,
  por        text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
