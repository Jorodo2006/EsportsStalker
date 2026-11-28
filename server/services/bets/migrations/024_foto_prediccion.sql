-- La foto del jugador (o el escudo del equipo) de cada línea de baloncesto, para ponerla en la notificación del aviso de valor
-- (alerts.js). La manda el navegador con la línea; predictions.js sólo la acepta de las webs de donde salen las fotos de verdad
ALTER TABLE bets.predictions ADD COLUMN photo text;
