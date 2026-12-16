-- Canal de Telegram con cuenta oficial otra vez (canal/canal.js, 17-12-2026). Lo que un administrador marca «Subir a Telegram» en el
-- cupón se apunta en la cuenta oficial (canal_ajustes.usuario, que se elige en Telegram → Ajustes) con el stake del canal en sus
-- unidades, y no en la suya salvo que marque «Contar en mis estadísticas». Sin cuenta oficial, en la suya, como hasta ahora.
-- autor: el administrador que lo subió (la apuesta ya no es suya, así que su dueño no lo dice).
-- copia: la apuesta la apuntó el canal en la cuenta oficial. Se borra si su pronóstico no llega a publicarse (descartado, resuelto
-- antes de salir) o se retira: la cuenta oficial lleva justo lo publicado. Las que apunta alguien con la sesión de la cuenta
-- oficial no son copia y no se borran nunca.
ALTER TABLE bets.canal_posts ADD COLUMN IF NOT EXISTS autor bigint REFERENCES bets.users (id) ON DELETE SET NULL;
ALTER TABLE bets.canal_posts ADD COLUMN IF NOT EXISTS copia boolean NOT NULL DEFAULT false;
