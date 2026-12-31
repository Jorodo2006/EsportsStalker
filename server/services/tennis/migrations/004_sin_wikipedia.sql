-- Desde el 31-12-2026 no se usan fotos de Wikipedia (decisión de Hugo): eran fotos de partido, cada una con su fondo, y desentonaban
-- con las demás, que van sin fondo sobre oscuro. Sin foto subida, de SofaScore o de ESPN, las iniciales. Se borran las que había, así
-- fotos.js vuelve a mirar si ESPN tiene la suya, y la tabla ya no las admite
DELETE FROM tennis.fotos WHERE origen = 'wikipedia';
ALTER TABLE tennis.fotos DROP CONSTRAINT IF EXISTS fotos_origen_check;
ALTER TABLE tennis.fotos ADD CONSTRAINT fotos_origen_check CHECK (origen IN ('subida', 'sofascore', 'espn', 'ninguna'));
-- La ficha de un jugador (photos.js) guarda aquí lo que encontró por su id de ESPN
DELETE FROM tennis.cache WHERE key LIKE 'photo:%' AND value->>'from' = 'Wikipedia';
