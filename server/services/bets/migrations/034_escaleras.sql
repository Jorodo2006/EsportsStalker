-- Si la línea de jugador es de escalera (la casa sólo ofrece el «más»): tiene su propio peso del modelo frente a la casa (tuning.js).
-- NULL en lo guardado antes: se deduce de que no haya «menos» de esa misma línea
ALTER TABLE bets.predictions ADD COLUMN IF NOT EXISTS one_sided boolean;
