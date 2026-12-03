-- Aviso «han salido líneas» (kind 'lines'): lo manda el vigía de odds (vigia.js) y de momento sólo llega a los administradores
ALTER TABLE bets.alerts DROP CONSTRAINT IF EXISTS alerts_kind_check;
ALTER TABLE bets.alerts ADD CONSTRAINT alerts_kind_check CHECK (kind IN ('drop', 'rise', 'value', 'news', 'sure', 'lines'));
