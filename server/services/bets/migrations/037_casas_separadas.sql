-- Baloncesto: lo que se separan las casas en la misma línea (la diferencia entre la probabilidad más alta y la más baja que le dan, sin
-- margen), y su media y la más baja para ese lado. Desde el 26-12-2026, si pasa de 0,15 (BOOKS_APART de src/lib/value.ts) se calcula con
-- la más baja y no se recomienda. Se guarda en todas las líneas con dos casas o más, para medir con resultados si ese límite es bueno.
-- NULL: una sola casa, otro deporte o guardada antes
ALTER TABLE bets.predictions ADD COLUMN IF NOT EXISTS books_gap numeric;
ALTER TABLE bets.predictions ADD COLUMN IF NOT EXISTS books_avg numeric;
ALTER TABLE bets.predictions ADD COLUMN IF NOT EXISTS books_low numeric;
