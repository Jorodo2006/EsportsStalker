-- Canal de Telegram de Sharpex (canal/): lo que se publica sale de una cuenta oficial de la app y pasa por aquí.
-- canal_posts es a la vez la bandeja (borradores de pronóstico que un administrador publica), lo programado (buenos días,
-- resúmenes) y el registro de todo lo enviado. clave hace que nada salga dos veces: 'resultado:<apuesta>',
-- 'resumen_dia:2026-12-03'... aunque el servicio se reinicie a mitad
CREATE TABLE bets.canal_posts (
  id           bigserial PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('buenos_dias', 'pronostico', 'resultado', 'resumen_dia', 'resumen_semana', 'resumen_mes', 'manual')),
  bet_id       text REFERENCES bets.bets (id) ON DELETE SET NULL,
  state        text NOT NULL DEFAULT 'borrador' CHECK (state IN ('borrador', 'publicado', 'error', 'descartado', 'retirado')),
  clave        text UNIQUE,
  payload      jsonb NOT NULL DEFAULT '{}',
  message_ids  bigint[] NOT NULL DEFAULT '{}',
  pruebas      boolean NOT NULL DEFAULT false,
  error        text,
  user_id      bigint REFERENCES bets.users (id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE INDEX canal_posts_state_idx ON bets.canal_posts (state, created_at DESC);

-- Ajustes del canal: una sola fila. Fuera de bets.settings a propósito: esos ajustes los recibe cualquier usuario en
-- /api/settings, y estos sólo los administradores. El token del bot nunca se guarda aquí: va en el .env
CREATE TABLE bets.canal_ajustes (
  id        int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  usuario   bigint REFERENCES bets.users (id) ON DELETE SET NULL,
  activo    boolean NOT NULL DEFAULT false,
  pruebas   boolean NOT NULL DEFAULT true,
  horarios  jsonb NOT NULL DEFAULT '{"buenosDias": "09:00", "resumenDia": "23:00", "resumenSemana": "10:00", "resumenMes": "10:00"}',
  file_ids  jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO bets.canal_ajustes (id) VALUES (1);
