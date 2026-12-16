-- Logos de Liquipedia (escudos de equipos e iconos de torneos). Liquipedia bloquea que otras webs enlacen sus imágenes (403 con
-- Referer ajeno), así que el servicio las baja una vez, despacio, y la interfaz las pide aquí (logos.js)
CREATE TABLE esports.logos (
  url  text PRIMARY KEY,
  type text NOT NULL,
  data bytea NOT NULL,
  t    timestamptz NOT NULL DEFAULT now()
);
