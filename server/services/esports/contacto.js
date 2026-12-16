// Cómo nos presentamos a Liquipedia: el contacto del .env o, si no, la dirección pública de la web (PUBLIC_URL, la misma de
// Google y las notificaciones). Sus condiciones de uso (liquipedia.net/api-terms-of-use) piden un User-Agent propio con contacto
const contact = () => String(process.env.LIQUIPEDIA_CONTACTO || process.env.PUBLIC_URL || '').trim();
const userAgent = () => `Sharpex/1.0 (${contact()})`;
module.exports = { contact, userAgent };
