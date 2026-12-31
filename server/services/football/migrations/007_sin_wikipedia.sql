-- Desde el 31-12-2026 no se usan fotos de Wikipedia (decisión de Hugo): eran fotos de partido o de evento, cada una con su fondo, y
-- desentonaban con las demás, que van sin fondo sobre oscuro. Sin foto de SofaScore o de ESPN, las iniciales. Se borran las guardadas
-- (photos.js las apuntaba aquí por jugador), así se vuelve a mirar sólo si ESPN tiene la suya
DELETE FROM football.cache WHERE key LIKE 'photo:%' AND value->>'from' = 'Wikipedia';
