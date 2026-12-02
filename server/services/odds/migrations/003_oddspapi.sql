-- Cuotas de bet365.es por OddsPapi (oddspapi.js, oddspapi-sync.js).
-- api_cache: lo que casi no cambia y cuesta una petición del cupo (el diccionario de mercados, la lista de torneos de tenis)
CREATE TABLE IF NOT EXISTS odds.api_cache (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- api_reads: cada lectura de OddsPapi (para no repetirla tras un reinicio y para verlas en Administración)
CREATE TABLE IF NOT EXISTS odds.api_reads (
  id          bigserial PRIMARY KEY,
  sport       text NOT NULL,
  tournaments int[] NOT NULL,
  reason      text NOT NULL,              -- morning | prematch | manual
  fixtures    int NOT NULL DEFAULT 0,     -- partidos que ha traído
  matched     int NOT NULL DEFAULT 0,     -- los que se han emparejado con un partido de la app
  error       text,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS api_reads_at_idx ON odds.api_reads (at DESC);
