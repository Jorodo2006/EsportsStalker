-- Cuándo se mandó la notificación de cada aviso (null: sólo en la campana). El tope diario contaba también las no mandadas
ALTER TABLE bets.alerts ADD COLUMN IF NOT EXISTS pushed_at timestamptz;
-- Apuestas resueltas solas (fromSettled)
ALTER TABLE bets.alerts DROP CONSTRAINT IF EXISTS alerts_kind_check;
ALTER TABLE bets.alerts ADD CONSTRAINT alerts_kind_check CHECK (kind IN ('drop', 'rise', 'value', 'news', 'sure', 'lines', 'health', 'settled'));
