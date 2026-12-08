-- Aviso «health»: una fuente de datos ha dejado de funcionar (bets/health.js). Sólo a los administradores, para arreglarlo
ALTER TABLE bets.alerts DROP CONSTRAINT IF EXISTS alerts_kind_check;
ALTER TABLE bets.alerts ADD CONSTRAINT alerts_kind_check CHECK (kind IN ('drop', 'rise', 'value', 'news', 'sure', 'lines', 'health'));
