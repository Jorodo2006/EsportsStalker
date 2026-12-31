-- Fotos de SofaScore quitadas por un administrador (sofascore.js, la ✕ de «Fotos de SofaScore» en Luchadores): ese número de SofaScore
-- no vuelve a ponerse a ese luchador aunque se pegue otra vez su cartelera. Otro número sí: si el emparejamiento se equivocó, el bueno
-- puede llegar después
CREATE TABLE IF NOT EXISTS mma.fotos_quitadas (
  id text NOT NULL,
  sofa text NOT NULL,
  por text,
  t timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, sofa)
);
