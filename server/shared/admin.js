'use strict';
// Un administrador, en un servicio de deporte (las fotos de SofaScore): el gateway pasa el usuario con su firma (shared/internal.js);
// sin sesión ya da 401 allí. Devuelve su id
const internal = require('./internal');
const { fail } = require('./service');

function adminOf(req) {
  const id = req.headers['x-user-id'];
  const admin = req.headers['x-user-admin'] === '1' ? '1' : '0';
  if (!id || !internal.verify(id, admin, req.headers['x-user-sig'])) throw fail('Inicia sesión', 401);
  if (admin !== '1') throw fail('Sólo para administradores', 403);
  return id;
}

module.exports = { adminOf };
