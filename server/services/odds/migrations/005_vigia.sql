-- Vigía de publicación de líneas (vigia.js): lo último que se vio de cada partido en cada casa y cada vez que han salido líneas.
-- line_watch: n = mercados que dice la lista de Winamax (moreBets); tabs = pestañas de jugador del partido en Betway
CREATE TABLE IF NOT EXISTS odds.line_watch (
  match_key text NOT NULL,
  book      text NOT NULL CHECK (book IN ('winamax', 'betway')),
  n         int NOT NULL DEFAULT 0,
  seen_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_key, book)
);
-- line_events: con ellas se sabrá a qué hora publica cada casa, por deporte
CREATE TABLE IF NOT EXISTS odds.line_events (
  id        bigserial PRIMARY KEY,
  match_key text NOT NULL,
  sport     text NOT NULL,
  book      text NOT NULL,
  kind      text NOT NULL CHECK (kind IN ('new', 'lines')), -- partido nuevo en la lista | salto de mercados (líneas de jugador)
  prev      int,
  n         int NOT NULL,
  start     timestamptz,
  at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS line_events_at_idx ON odds.line_events (at DESC);
-- Las lecturas que pide el vigía van las primeras de la cola (tras las de «Actualizar cuotas»)
ALTER TABLE odds.jobs ADD COLUMN IF NOT EXISTS urgent boolean NOT NULL DEFAULT false;
