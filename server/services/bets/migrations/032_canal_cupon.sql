-- Canal de Telegram desde el cupón (canal/canal.js, 10-12-2026): ya no hay cuenta oficial. Un administrador marca en el cupón
-- «Subir a Telegram» y el pronóstico de esa apuesta va a la bandeja; los resúmenes salen de lo publicado. canal_ajustes.usuario
-- se queda sin uso (no se borra: es la cuenta que tenía el canal hasta entonces).
--
-- Las fotos que pone un administrador desde la bandeja cuando el pronóstico de un jugador de baloncesto o un luchador sale sin
-- ella (subida o de SofaScore por su enlace; canal/fotos.js). Las de tenistas van a tennis.fotos, las mismas del ranking.
-- clave: el nombre en minúsculas y sin acentos ('anthony black')
CREATE TABLE IF NOT EXISTS bets.canal_fotos (
  deporte    text NOT NULL CHECK (deporte IN ('basket', 'mma')),
  clave      text NOT NULL,
  nombre     text NOT NULL,
  origen     text NOT NULL CHECK (origen IN ('subida', 'sofascore')),
  imagen     bytea NOT NULL,
  mime       text NOT NULL,
  sofa       text,
  por        bigint REFERENCES bets.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deporte, clave)
);
