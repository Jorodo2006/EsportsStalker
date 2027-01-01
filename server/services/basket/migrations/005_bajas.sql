-- Bajas y vueltas de la NBA según se ven (bajas.js): cuándo se dijo, cuándo nos enteramos y cuándo llegaron las primeras cuotas leídas
-- después. Con odds.price_history dice si llegamos antes de que la casa mueva sus líneas
CREATE TABLE basket.absence_events (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  game      text NOT NULL,
  start     timestamptz NOT NULL,
  player_id text NOT NULL,
  name      text NOT NULL,
  team_id   text NOT NULL,
  kind      text NOT NULL CHECK (kind IN ('out', 'back')),
  source    text NOT NULL,
  said_at   timestamptz,          -- la hora que pone la fuente (null: no la dice)
  seen_at   timestamptz NOT NULL, -- cuándo lo vimos
  big       boolean NOT NULL,     -- un habitual: se releen las cuotas
  read_at   timestamptz           -- las primeras cuotas leídas después
);
CREATE INDEX absence_events_start_idx ON basket.absence_events (start);
