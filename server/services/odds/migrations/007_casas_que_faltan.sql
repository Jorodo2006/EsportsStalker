-- Partidos a menos de 3 h a los que les falta una casa que debería estar, con el motivo (faltan.js). El 29-12-2026 se descubrió
-- mirando la web que Tottenham - Brighton y Hull - Leeds llevaban horas sin Winamax ni Betway
CREATE TABLE IF NOT EXISTS odds.missing_books (
  match_key text NOT NULL,
  book      text NOT NULL CHECK (book IN ('winamax', 'betway', 'bet365')),
  start     timestamptz NOT NULL,
  title     text NOT NULL,
  sport     text NOT NULL,
  league    text,
  kind      text NOT NULL, -- no_intentado | caducada | no_encontrado | fallo | sin_datos
  reason    text NOT NULL,
  first_at  timestamptz NOT NULL DEFAULT now(),
  last_at   timestamptz NOT NULL DEFAULT now(),
  solved_at timestamptz, -- cuándo llegaron por fin sus cuotas (null: nunca, o todavía no)
  PRIMARY KEY (match_key, book, start)
);
CREATE INDEX IF NOT EXISTS missing_books_first_idx ON odds.missing_books (first_at DESC);
