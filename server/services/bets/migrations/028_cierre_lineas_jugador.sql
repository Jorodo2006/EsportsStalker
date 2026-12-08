-- La cuota de cierre de las líneas de «Remates y faltas» del fútbol (fprop|<estadística>|<N>|<equipo>|<jugador>): en el histórico de
-- cuotas esa línea está con la clave de Winamax (wmx|Realiza 2 o más remates|…) y la selección del jugador, así que no se encontraba
-- nunca. La manda el navegador al registrarla (football-props.ts) y closing.js la busca con ellas; la clave de siempre sigue siendo
-- la del resolvedor.
ALTER TABLE bets.predictions ADD COLUMN IF NOT EXISTS close_key text;
ALTER TABLE bets.predictions ADD COLUMN IF NOT EXISTS close_out text;
