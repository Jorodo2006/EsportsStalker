-- Fotos de SofaScore de los luchadores (sofascore.js): las que un administrador trae con el marcador «Fotos de SofaScore» desde una
-- página de MMA de SofaScore abierta en su navegador. Una por luchador (id: el de ESPN o «wow:…»), con su número de SofaScore (sofa) y la
-- huella de la imagen (para reconocer la silueta que SofaScore pone a quien no tiene foto). Mandan sobre las de ESPN y WOW (index.js)
CREATE TABLE IF NOT EXISTS mma.fotos (
  id text PRIMARY KEY,
  nombre text NOT NULL,
  sofa text NOT NULL,
  imagen bytea NOT NULL,
  mime text NOT NULL,
  huella text NOT NULL,
  por text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Las huellas de la silueta de «sin foto» de SofaScore (la misma imagen para varios luchadores): no se guardan como foto
CREATE TABLE IF NOT EXISTS mma.sofascore_siluetas (huella text PRIMARY KEY, vista timestamptz NOT NULL DEFAULT now());
