-- Fotos de SofaScore de los futbolistas (sofascore.js): las que un administrador trae con el marcador «Fotos de SofaScore» desde la
-- página de un equipo abierta en su navegador. Una por jugador de ESPN (espn), con su equipo de ESPN, su número de SofaScore (sofa) y la
-- huella de la imagen (para reconocer la silueta que SofaScore pone a quien no tiene foto). Mandan sobre las de ESPN y Wikipedia (photos.js)
CREATE TABLE IF NOT EXISTS football.fotos (
  espn text PRIMARY KEY,
  nombre text NOT NULL,
  equipo text,
  sofa text NOT NULL,
  imagen bytea NOT NULL,
  mime text NOT NULL,
  huella text NOT NULL,
  por text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Las huellas de la silueta de «sin foto» de SofaScore (la misma imagen para varios jugadores): no se guardan como foto
CREATE TABLE IF NOT EXISTS football.sofascore_siluetas (huella text PRIMARY KEY, vista timestamptz NOT NULL DEFAULT now());
