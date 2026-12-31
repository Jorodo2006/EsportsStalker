-- Fotos de SofaScore quitadas por un administrador (sofascore.js, la ✕ de «Fotos de SofaScore» en Clasificaciones): ese número de
-- SofaScore no vuelve a ponerse a ese jugador aunque se pegue otra vez su equipo (sería otra persona, o una foto que no se quiere).
-- Otro número sí: si el emparejamiento se equivocó, el bueno puede llegar después
CREATE TABLE IF NOT EXISTS football.fotos_quitadas (
  espn text NOT NULL,
  sofa text NOT NULL,
  por text,
  t timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (espn, sofa)
);
