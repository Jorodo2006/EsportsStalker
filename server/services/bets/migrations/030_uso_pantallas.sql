-- Uso de las pantallas (bets/usage.js, Administración → Uso): cuántas veces se abrió cada pantalla cada día. Anónimo: sólo
-- contadores, sin usuario, IP ni nada que identifique a nadie. member: si había sesión (para saber qué ve quien no tiene cuenta)
CREATE TABLE IF NOT EXISTS bets.usage (
  day    date NOT NULL,
  screen text NOT NULL,
  sport  text NOT NULL DEFAULT '',
  member boolean NOT NULL,
  n      int NOT NULL DEFAULT 0,
  PRIMARY KEY (day, screen, sport, member)
);
