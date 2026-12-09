-- Fotos de SofaScore (sofascore.js): las de los jugadores que un administrador trae con el marcador desde su navegador. Se guardan
-- como las subidas (imagen y mime) con su número de SofaScore (sofa) y la huella de la imagen (huella, para reconocer la silueta que
-- SofaScore pone a quien no tiene foto)
ALTER TABLE tennis.fotos DROP CONSTRAINT IF EXISTS fotos_origen_check;
ALTER TABLE tennis.fotos ADD CONSTRAINT fotos_origen_check CHECK (origen IN ('subida', 'sofascore', 'espn', 'wikipedia', 'ninguna'));
ALTER TABLE tennis.fotos ADD COLUMN IF NOT EXISTS sofa text;
ALTER TABLE tennis.fotos ADD COLUMN IF NOT EXISTS huella text;
-- Las huellas de la silueta de «sin foto» de SofaScore (la misma imagen para varios jugadores): no se guardan como foto
CREATE TABLE IF NOT EXISTS tennis.sofascore_siluetas (huella text PRIMARY KEY, vista timestamptz NOT NULL DEFAULT now());
