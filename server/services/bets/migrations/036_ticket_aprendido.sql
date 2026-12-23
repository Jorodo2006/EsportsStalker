-- Lo que se le ha enseñado al lector de tickets en «Valorar una combinada» (learn.js): cómo llama una casa a un mercado o a un equipo.
-- Vale para todos los tickets que se lean después. Sin quién lo enseñó y sin nombres de jugador: en pattern van cambiados por una marca
CREATE TABLE IF NOT EXISTS bets.ticket_learned (
  id         bigserial PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('market', 'team')),
  sport      text NOT NULL,
  pattern    text NOT NULL,   -- market: el texto sin nombres ni números («{j} {n} paradas»); team: el nombre que le da la casa
  means      text NOT NULL,   -- market: qué es (MEANINGS de learn.js); team: el nombre del equipo en la app
  example    text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, sport, pattern)
);
