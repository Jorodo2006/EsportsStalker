-- Los escudos de los equipos en WebP, a los anchos que usa la interfaz, para no pedirlos a la fuente en cada visita (shared/escudos.js).
-- url: la original; w: el ancho en píxeles, o 0 (sin data) si la fuente no tiene ese escudo
CREATE TABLE football.escudos (
  url  text NOT NULL,
  w    integer NOT NULL,
  data bytea,
  t    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (url, w)
);
