// Cuánto se espera para volver a conectar los avisos en vivo: 3 s la primera vez y el doble cada vez, hasta un minuto. Con un rechazo por demasiadas
// conexiones (429) o el servidor caído, insistir cada 3 s sólo lo empeora. Un pico al azar (hasta un 20 % más) evita que vuelvan todos a la vez
export const reconnectWait = (fails: number, rnd = Math.random()) => Math.round(Math.min(60_000, 3000 * 2 ** Math.max(0, fails)) * (1 + rnd * .2));
