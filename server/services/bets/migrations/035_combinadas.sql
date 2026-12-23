-- «Valorar una combinada» (Plan, sólo administradores): cada valoración, sin quién la hizo ni importe ni imagen, para saber si las que el
-- modelo da por buenas lo eran (combos.js). legs: [{ sport, match, key, out, selection, start, event, title, p, rel, odds, status }]
CREATE TABLE IF NOT EXISTS bets.combo_checks (
  id         bigserial PRIMARY KEY,
  digest     text NOT NULL UNIQUE,         -- las mismas selecciones a la misma cuota son la misma valoración
  created_at timestamptz NOT NULL DEFAULT now(),
  book       text NOT NULL DEFAULT '',
  kind       text NOT NULL DEFAULT 'combo',
  level      text NOT NULL,                -- good, fair, bad o unknown (sin cuota)
  p          numeric NOT NULL,             -- lo que dijo el modelo, contando con que van ligadas
  p_low      numeric NOT NULL,
  p_high     numeric NOT NULL,
  p_product  numeric NOT NULL,             -- multiplicándolas sin más, para comparar
  odds       numeric,
  linked     boolean NOT NULL DEFAULT false, -- lleva dos o más del mismo partido
  legs       jsonb NOT NULL,
  starts_at  timestamptz NOT NULL,         -- cuando empieza el último partido
  status     text NOT NULL DEFAULT 'pending', -- won, lost, void (alguna nula) o unknown (no se pudo resolver)
  settled_at timestamptz,
  tried_at   timestamptz
);
CREATE INDEX IF NOT EXISTS combo_checks_pending ON bets.combo_checks (starts_at) WHERE status = 'pending';
