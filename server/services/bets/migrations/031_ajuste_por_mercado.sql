-- Reajuste diario también del fútbol y por mercado en baloncesto (tuning.js): además de 'player' y 'team', los tipos de fútbol
-- (fb_match, fb_player, fb_corners) y los de un mercado de baloncesto (player:Puntos, team:total…). Nombres cortos y sin raros
ALTER TABLE bets.model_tuning DROP CONSTRAINT IF EXISTS model_tuning_kind_check;
ALTER TABLE bets.model_tuning ADD CONSTRAINT model_tuning_kind_check CHECK (kind ~ '^[a-z_]{1,20}(:[^|]{1,40})?$');

-- La selección tal como la da la casa (el nombre del jugador en las líneas de jugador de fútbol, wmx|…): out es el id de Winamax y
-- para resolverlas hace falta el nombre (settle.js, evaluateFootballPlayer). Hasta ahora esas líneas no se guardaban
ALTER TABLE bets.predictions ADD COLUMN IF NOT EXISTS selection text;
