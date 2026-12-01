-- Detalle de cada lectura de Bet365 por OddsPapi, para Administración → Bet365 (oddspapi-sync.js):
-- missed: los partidos que trajo OddsPapi y no se emparejaron con uno de la app (para arreglar nombres en vez de perder sus cuotas)
-- unknown: los mercados de jugador de fútbol que llegaron y no se supo convertir (oddspapi-map.js): sus nombres no se conocían
--          sin una lectura de verdad, y así se ve cuáles son
ALTER TABLE odds.api_reads ADD COLUMN IF NOT EXISTS missed text[] NOT NULL DEFAULT '{}';
ALTER TABLE odds.api_reads ADD COLUMN IF NOT EXISTS unknown text[] NOT NULL DEFAULT '{}';
