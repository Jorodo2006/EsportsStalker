# 10 · Base de datos

Esquema de PostgreSQL 17 (base `lolet`, volumen `pgdata`). Se genera a partir de las migraciones de
`server/services/<servicio>/migrations/`; si hay diferencias, mandan las migraciones. Para más contexto de los
servicios, ver [07-backend.md](07-backend.md).

## Reglas

- **Un esquema por servicio**: `bets`, `esports`, `odds`, `basket`, `tennis`, `football`, `mma`, `challenger`. Un servicio no toca las tablas de otro; si
  necesita datos de otro, llama a su API.
- No hay claves foráneas entre esquemas. La única relación entre servicios es por valor (`odds.matches.key` es el
  `match_key` de `odds.imports`, `odds.price_history`, `odds.jobs` y `odds.book_urls`, sin restricción).
- Cada esquema tiene su tabla `<esquema>.migraciones` (`nombre`, `fecha`) con los ficheros `.sql` ya aplicados. Una
  migración aplicada no se edita nunca: se crea otra `NNN_*.sql`.
- Todo dato de usuario cuelga de `bets.users` y se filtra siempre por `user_id`.
- El tipo `DATE` se lee como texto `AAAA-MM-DD` y `bigint` como número (ver `server/shared/db.js`).
- Los avisos en vivo no usan tablas: los servicios llaman a `pg_notify('lolet', …)` y el gateway los reenvía por SSE.

## Diagrama

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "abre"
    USERS ||--o{ USER_SETTINGS : "tiene"
    USERS ||--o{ BETS : "registra"
    BETS  ||--o{ BET_LEGS : "se compone de"

    USERS {
        bigserial id PK
        text username "único sin distinguir mayúsculas"
        text password_hash "scrypt, salt:hash"
        boolean is_admin
        timestamptz created_at
    }
    SESSIONS {
        text token_hash PK "sha256 del token de la cookie"
        bigint user_id FK
        timestamptz expires_at
    }
    USER_SETTINGS {
        bigint user_id PK,FK
        text key PK
        jsonb value
        timestamptz updated_at
    }
    BETS {
        text id PK
        bigserial seq "orden de alta"
        bigint user_id FK
        date date
        text sport "lol, basket, tennis, football, mma o mix"
        text league
        text event
        text market
        text selection
        text bookmaker
        double odds
        double stake
        text status
        double cashout
        text notes
        timestamptz created_at
        timestamptz updated_at
    }
    BET_LEGS {
        text bet_id PK,FK
        int pos PK
        text sport
        text event
        text league
        text market
        text selection
        double odds
        text status
    }
```

```mermaid
erDiagram
    MATCHES ||..o{ IMPORTS : "match_key"
    MATCHES ||..o{ PRICE_HISTORY : "match_key"
    MATCHES ||..o{ JOBS : "match_key"
    MATCHES ||..o{ BOOK_URLS : "match_key"

    MATCHES {
        text key PK "Equipo A|Equipo B"
        jsonb a
        jsonb b
        timestamptz start
        text sport
        text league
        timestamptz seen_at
    }
    IMPORTS {
        bigserial id PK
        text match_key
        text book
        text page
        int map
        jsonb payload
        jsonb ml
        timestamptz ts
    }
    PRICE_HISTORY {
        bigserial id PK
        text match_key
        timestamptz match_start
        text book
        text market_key
        text market
        text outcome_id
        text outcome
        double line
        double price
        timestamptz ts "desde"
        timestamptz last_seen "hasta"
    }
    JOBS {
        text id PK
        text match_key
        jsonb match
        text source
        text_array books
        jsonb steps
        timestamptz start
        timestamptz created
        timestamptz picked_at
        timestamptz done_at
        text error
    }
    BOOK_URLS {
        text match_key PK
        text book PK
        text url
        timestamptz updated_at
    }
```

Las líneas punteadas son relaciones lógicas (por valor), no claves foráneas.

## Esquema `bets` (servicio bets)

Usuarios, sesiones, apuestas y ajustes. Migraciones `001` a `006`.

### `bets.users`
| Columna | Tipo | Notas |
|---|---|---|
| `id` | bigserial PK | |
| `username` | text | Índice único `users_name_idx` sobre `lower(username)` |
| `password_hash` | text | `salt:hash` en hexadecimal, scrypt de 64 bytes |
| `is_admin` | boolean | `false` por defecto. El primer usuario registrado es administrador |
| `created_at` | timestamptz | |

### `bets.sessions`
| Columna | Tipo | Notas |
|---|---|---|
| `token_hash` | text PK | SHA-256 del token de la cookie `lolet_session`; el token nunca se guarda |
| `user_id` | bigint FK → `users` | `ON DELETE CASCADE` |
| `expires_at` | timestamptz | 30 días desde el login. Índice `sessions_expires_idx`. Las caducadas se borran en cada login |

### `bets.user_settings`
| Columna | Tipo | Notas |
|---|---|---|
| `user_id` | bigint FK → `users` | `ON DELETE CASCADE` |
| `key` | text | Las de `USER_KEYS` (`store.js`): `initialBankroll`, `unitSize`, `favoriteLeagues`, `favorites`, `savedPicks`, `welcomed`, `marketAliases` y `publicProfile` (perfil público: sale en el ranking). Moneda, casas y refresco pasaron a `bets.settings` en la migración 010 |

`bets.users` tiene además `google_sub` (único si no es nulo) y `google_email` para entrar con Google, y `password_hash` puede
ser nulo en las cuentas creadas con Google (migración `011_google.sql`).
| `value` | jsonb | |
| `updated_at` | timestamptz | |

Clave primaria `(user_id, key)`.

### `bets.settings`
Ajustes comunes a todos (sólo los cambia el administrador). Clave/valor:
`key` text PK, `value` jsonb, `updated_at` timestamptz. Ejemplos: `oddsAutoEnabled`, `oddsRefreshMinutes`,
`oddsAutoHours`, `oddsFarEnabled`, `signupOpen`, `leaguepediaUser`, `leaguepediaPassword`, `lolesportsKey`.

### `bets.bets`
| Columna | Tipo | Notas |
|---|---|---|
| `id` | text PK | UUID que genera el servidor (o el cliente al importar); único entre todos los usuarios |
| `seq` | bigserial | Orden de alta |
| `user_id` | bigint FK → `users` | `ON DELETE CASCADE`. Puede ser `NULL` sólo en apuestas anteriores a las cuentas, que reclama el primer usuario. Índice `bets_user_idx (user_id, seq)` |
| `date` | date | Índice `bets_date_idx` |
| `sport` | text | `CHECK` en `lol`, `basket`, `tennis`, `football`, `mma`, `mix` (combinada que mezcla deportes; migración 007) |
| `league`, `event`, `market`, `selection`, `bookmaker`, `notes` | text | `NOT NULL DEFAULT ''` |
| `odds`, `stake`, `cashout` | double precision | `NOT NULL DEFAULT 0`. Ver "Puntos a vigilar" |
| `status` | text | `CHECK` en `pending`, `won`, `lost`, `void`, `cashout`, `halfwon`, `halflost` |
| `created_at`, `updated_at` | timestamptz | |
| `edited_at` | timestamptz | Última vez que el usuario cambió algo que decide la apuesta (cuota, importe, resultado, selección, partido); no las notas, la casa ni la fecha. Lo pone `writeBet`, nunca el resolvedor (migración `026_ranking.sql`) |
| `kickoff` | timestamptz | Hora real del partido (el primero de una combinada), del servicio de su deporte al resolverla (`settle.js`) |
| `checked` | boolean | Comprobada: resuelta sola por el resolvedor y con `edited_at < kickoff`. Cualquier cambio del usuario la quita. Sólo estas cuentan en el ranking (`ranking.js`). Índice `bets_checked_idx (user_id, kickoff) WHERE checked` |

Una combinada es una fila con `market = 'Combinada'` y sus selecciones en `bet_legs`; su cuota y su estado se
recalculan en `normalizeCombo` (`server/services/bets/store.js`).

### `bets.bet_legs`
| Columna | Tipo | Notas |
|---|---|---|
| `bet_id` | text FK → `bets` | `ON DELETE CASCADE` |
| `pos` | int | Posición dentro de la combinada |
| `sport` | text | `CHECK` en `lol`, `basket`, `tennis`, `football`, `mma` |
| `event`, `league`, `market`, `selection` | text | |
| `odds` | double precision | |
| `status` | text | `CHECK` en `pending`, `won`, `lost`, `void` |
| `ref` | jsonb | Partido y mercado para resolverla sola (migración `008`); igual en `bets.bets` para las simples |

Clave primaria `(bet_id, pos)`.

`ref` (en `bets.bets` y `bets.bet_legs`): `{ sport, match, start, key, out, guessed?, settled? }`. `key` es la clave del
comparador de cuotas (`total|0||212.5`, `player|Asistencias|naji marshall|2.5`) y `out` la selección (`over`, `a`, `x`…).
La valida `cleanRef` en `store.js`; lo que no cuadra se descarta y la apuesta se guarda sin resolución automática.

### `bets.predictions`

Recomendaciones del modelo para medir si acierta (migración `009_predicciones.sql`). No tiene `user_id`: la recomendación
es la misma para todos. Una fila por `(match, key, out)`; `p`, `p_model`, `p_market`, `price`, `ev` y `rel` son la última
opinión antes del partido, `first_price` la cuota de la primera vez. `status`: `pending`, `won`, `lost`, `void` o
`unknown` (no se pudo resolver sola en 4 días). La escribe `POST /api/bets/predictions` y la cierra el resolvedor. `tried_at` (migración 019): la última vez que el resolvedor la intentó sin conseguirlo; cada pasada (cada 5 min, 3000 como mucho) coge primero las nunca intentadas y deja 30 min entre intentos, para que las que no tienen resultado no tapen a las demás.

`close_price`, `close_book`, `close_at` y `close_checked` (migración 022): su cuota de cierre, para el CLV (`bets/closing.js`). `close_checked`: ya se buscó, con o sin cierre.

### `bets.closing`

Cuota de cierre de cada apuesta (`pos` −1) o selección de combinada (`pos` 0, 1…), con la selección a la que corresponde (`match`, `key`, `out`), la casa y `price` (null si se buscó y no la hay). Sólo la escribe el servidor (`bets/closing.js`, migración 022); se borra con la apuesta. Detalle en `05-apuestas.md`.
La migración `017_periodos_imposibles.sql` borró las de baloncesto con un total de mitad o cuarto que era en realidad el del
partido entero (Betway, NBL; ver `docs/specs/08-baloncesto.md`).

### `bets.friends`

Amigos (migración `013_amigos.sql`). Una fila por pareja: `user_id` la pide y `friend_id` la recibe; `status` es `pending` hasta
que `friend_id` la acepta (`accepted`, con `accepted_at`). Pedírsela a quien ya te la había pedido es aceptarla. Se borra al
rechazar, cancelar o dejar de ser amigos, y con cualquiera de los dos usuarios (`ON DELETE CASCADE`). Como mucho 200 amigos y
30 solicitudes enviadas sin contestar.

### `bets.shared_bets`

Apuestas que un usuario le ha pasado a un amigo (migración `013_amigos.sql`). `bet` es una copia en JSON de lo apostado
(deporte, fecha, liga, partido, mercado, selección, casa, cuota, `ref` y, si es combinada, sus selecciones sin su estado), **sin
el importe, el estado, el cobro ni las notas** de quien la envía (`shareable` en `friends.js`): si la cambia después, la copia no
cambia. `bet_id` (migración `015_compartidas_estado.sql`) es la apuesta original, de la que se lee su estado de ahora y el de sus
selecciones al pedir la lista o el chat, sólo si es de `from_user` (`stateJoin` en `friends.js`); con una ya resuelta no sale
*Copiar*. Pasa a `NULL` si se borra la original (`ON DELETE SET NULL`); la migración la rellenó en las pasadas antes buscando la
apuesta de quien la envió con el mismo partido, mercado, selección y fecha, sólo si había una. `note` es el mensaje (200
caracteres); `seen_at`, `copied_at` y `hidden_at`, cuándo la vio, la copió o la quitó quien la recibe. Sólo se enseñan las de los
últimos 60 días en la lista de recibidas; en el chat salen todas (quitarla es sólo de la lista).

### `bets.messages`

El chat entre amigos (migración `014_mensajes.sql`): `from_user`, `to_user`, `body` (de 1 a 1000 letras), `created_at` y `read_at`
(cuándo lo leyó quien lo recibe, al abrir la conversación). Sólo se escribe a amigos aceptados (`friends.js`); si dejan de serlo,
los mensajes no se borran, pero no se pueden leer ni escribir hasta que vuelvan a serlo. Se borran con cualquiera de los dos
usuarios (`ON DELETE CASCADE`). Índices por pareja y fecha y por los sin leer de cada uno.

## Esquema `odds` (servicio odds)

Cuotas leídas de Winamax y Betway, su histórico y la cola de lecturas. Migraciones `001` y `002`.

### `odds.matches`
Partidos abiertos en la app o programados; sirven para saber a qué partido van las cuotas recibidas.
| Columna | Tipo | Notas |
|---|---|---|
| `key` | text PK | `"Equipo A|Equipo B"` con los nombres de la fuente de partidos |
| `a`, `b` | jsonb | Los dos equipos, con su nombre y alias (`alt`) |
| `start` | timestamptz | Hora de inicio |
| `sport` | text | `lol` por defecto |
| `league` | text | |
| `seen_at` | timestamptz | Índice `matches_seen_idx` descendente |

### `odds.imports`
Lo que manda el lector, tal cual. Vale 3 horas y luego se borra.
| Columna | Tipo | Notas |
|---|---|---|
| `id` | bigserial PK | |
| `match_key` | text | Índice `imports_match_idx (match_key, ts DESC)` |
| `book` | text | `CHECK` en `bet365`, `winamax`, `betway` (`bet365` es un resto histórico: ya no se lee) |
| `page` | text | |
| `map` | int | Mapa o periodo; 1 por defecto |
| `payload` | jsonb | Lectura completa de la página |
| `ml` | jsonb | Cuota de ganador `{ a, b }` para las tarjetas del calendario |
| `ts` | timestamptz | |

### `odds.price_history`
Histórico de cuotas. Cada fila es un tramo: la cuota valió `price` desde `ts` hasta `last_seen`.
| Columna | Tipo | Notas |
|---|---|---|
| `id` | bigserial PK | |
| `match_key` | text | |
| `match_start` | timestamptz | Separa las revanchas: dos partidos entre los mismos equipos comparten `match_key` |
| `book` | text | |
| `market_key`, `market` | text | |
| `outcome_id`, `outcome` | text | |
| `line` | double precision | Línea del mercado (puntos, juegos…), si la hay |
| `price` | double precision | |
| `ts` | timestamptz | Inicio del tramo. Índice `price_history_ts_idx` |
| `last_seen` | timestamptz | Última lectura que vio esa cuota. `NOT NULL DEFAULT now()` |

Índice principal `price_history_idx (match_key, book, market_key, outcome_id, ts DESC)`.

### `odds.jobs`
Trabajos de lectura: los del botón "Actualizar cuotas" (`manual`) y los programados (`auto`). El lector los pide con
`GET /jobs/next`.
| Columna | Tipo | Notas |
|---|---|---|
| `id` | text PK | |
| `match_key` | text | Índice `jobs_match_idx (match_key, created DESC)` |
| `match` | jsonb | |
| `source` | text | `CHECK` en `manual`, `auto` |
| `books` | text[] | |
| `steps` | jsonb | |
| `start` | timestamptz | Hora del partido: la cola va por cercanía |
| `created`, `picked_at`, `done_at` | timestamptz | Índice parcial `jobs_open_idx (created) WHERE done_at IS NULL` |
| `error` | text | Motivo si la casa bloqueó o falló la lectura |

### `odds.book_urls`
Dirección de cada partido en cada casa, para ir directo la próxima vez. Clave primaria `(match_key, book)`;
columnas `url` text y `updated_at` timestamptz.

## Esquemas de caché: `esports`, `basket`, `tennis`, `football`, `mma`

Los cinco tienen una única tabla con la misma forma (migración `001` de cada uno):

| Tabla | Columnas | Uso |
|---|---|---|
| `esports.cache` | `key` text PK, `value` jsonb, `t` timestamptz | Consultas a Leaguepedia (Fandom limita mucho las peticiones anónimas) |
| `basket.cache` | igual | Respuestas de ESPN y de la API de la Euroliga. Los box scores terminados se guardan mucho tiempo |
| `tennis.cache` | igual | Respuestas de ESPN (tenis), por si no responde, y cómo está cada jugador para el modelo con el historial de todos los niveles (`niveles:atp`, `niveles:wta`, 5 MB y 3,5 MB, que no se borran con la limpieza: `09-tenis.md`) |
| `mma.cache` | igual | Respuestas de ESPN (UFC y PFL), por si no responde, y el historial de combates reducido (claves `hist:…`, que no se borran con la limpieza: lo usa el Elo) |
| `football.cache` | igual | Respuestas de ESPN (fútbol), por si no responde. Un mes de una liga pesa cientos de KB: se guarda como mucho cada 5 minutos |

Cada una tiene un índice `cache_t_idx` sobre `t`. Son datos recuperables: se pueden vaciar sin perder nada del usuario.

`football.escudos` y `basket.escudos` (migración `004` de cada uno, `server/shared/escudos.js`): los escudos de los equipos en WebP. `url` text (la original) y `w`
integer (el ancho; 0, la fuente no lo tiene) son la clave; `data` bytea y `t` timestamptz. También se pueden vaciar: se vuelven a bajar.

Aparte, `tennis.fotos` (migración `tennis/002_fotos.sql`, `server/services/tennis/fotos.js`): la foto de cada tenista del ranking por
`clave` (`atp|nombre normalizado`), con `origen` (`subida`, `sofascore`, `espn` o `ninguna`; `wikipedia` hasta la migración `004_sin_wikipedia.sql`), `url` (la de ESPN),
`imagen` (bytea) y `mime` de la subida o la de SofaScore, `por` (el id del administrador que la subió, la trajo o la quitó), `sofa` (su
número de SofaScore), `huella` (sha1 de la imagen de SofaScore) y `updated_at` (migración `003_fotos_sofascore.sql`). Las subidas no se
pueden recuperar: no la vacíes. No va en `tennis.cache`, que se limpia al arrancar. `tennis.sofascore_siluetas` guarda las huellas de
la silueta de «sin foto» de SofaScore, para no guardarla como foto.

Igual, desde el 30-12-2026, `football.fotos` (migración `football/005_fotos_sofascore.sql`, `server/services/football/sofascore.js`): la
foto de SofaScore de un futbolista por `espn` (su id de ESPN, clave), con `nombre`, `equipo` (id de ESPN), `sofa` (su número de
SofaScore), `imagen` (bytea), `mime`, `huella`, `por` (el administrador que la trajo) y `updated_at`; y `mma.fotos` (migración
`mma/003_fotos_sofascore.sql`, `server/services/mma/sofascore.js`), la de un luchador por `id` (el de ESPN o `wow:<slug>`), con las mismas
columnas salvo `equipo`. Cada una con su `sofascore_siluetas` (`huella`, `vista`) y su `fotos_quitadas` (migraciones `football/006` y
`mma/004`: `espn` o `id`, `sofa`, `por` y `t`, con clave en el jugador y el número): las que quitó un administrador, que no se vuelven a
poner a ese jugador con ese número. Se pueden volver a traer con el marcador, pero no solas: no las vacíes sin motivo.

## Esquema `challenger` (servicio challenger)

### `challenger.historial`

Historial de picks del motor de los Challenger, uno para todos (lo escribe el administrador). **Sólo se añade:** cada
registro lleva el hash del anterior (`server/sharpex-tenis/src/ledger.js`), así que cambiar o borrar uno rompe la cadena
y `GET /api/challenger/historial` lo dice; además, un disparador (`challenger.solo_anadir`) no deja hacer `UPDATE`,
`DELETE` ni `TRUNCATE`. Un error se corrige añadiendo un registro (otro resultado o cierre: vale el último).

| Columna | Tipo | Notas |
|---|---|---|
| `n` | bigserial PK | Orden de alta |
| `hash` | text, único | SHA-256 del registro |
| `prev` | text, único | Hash del registro anterior (`GENESIS` el primero). Único: la cadena no se puede bifurcar |
| `tipo` | text | `pick`, `close` (cuota de cierre) o `settle` (resultado) |
| `pick_id` | text | Pick al que se refiere (índice `historial_pick_idx`) |
| `registro` | text | El registro en JSON, tal cual: es lo que firma el hash (en `jsonb` cambiaría al volver a escribirlo) |

El histórico de partidos y el modelo no van en la base de datos: están en el volumen `challenger` y se vuelven a bajar
solos si se pierde.

## Puntos a vigilar

Detectados al preparar este documento; las tareas relacionadas están en `tareas.md` (local, fuera de git).

- **Dinero en `double precision`**: `stake`, `odds` y `cashout` son coma flotante binaria, lo que puede dar errores de
  redondeo al sumar beneficios. Mejor `numeric(12,2)` para importes y `numeric(8,3)` para cuotas.
- **Restricciones de rango**: la migración `006` añade `CHECK` a `bets.bets` y `bets.bet_legs` (stake y cash out de 0 a
  1.000.000, cuota 0 o de 1 a 1000, longitud de textos) con `NOT VALID`: no se comprueban las filas antiguas, sólo lo nuevo.
  Son los mismos límites que valida `normalizeBet`.
- **`bets.bets.user_id` admite `NULL`** por las apuestas de antes de las cuentas. Cuando ya no quede ninguna se puede
  hacer `NOT NULL`.
- **`bets.bets.id` es global**, no por usuario. Se protege en `writeBet` con `WHERE user_id = EXCLUDED.user_id`, pero la
  base de datos no lo impone; una clave `(user_id, id)` lo haría más robusto.
- **Sin historial de cambios** en las apuestas: `updated_at` guarda cuándo, pero no qué cambió ni quién.
- **Sin claves foráneas dentro de `odds`**: `match_key` no apunta a `odds.matches`, así que pueden quedar filas huérfanas
  en `price_history`, `jobs` y `book_urls`. Hace falta una limpieza periódica (la de `imports` ya existe, a las 3 horas).
- **`odds.price_history` sólo crece**: con lecturas cada pocos minutos de tres deportes, conviene una política de
  retención o particionado por fecha.
- **Un único rol de PostgreSQL** para todos los servicios: la regla de "cada uno su esquema" es una convención, no un
  permiso de la base de datos.
- **Sin tablas todavía para**: movimientos de dinero por casa (depósitos y retiradas), historial de ediciones, registro
  de accesos y recuperación de contraseña. Ver `tareas.md`.


### Bet365 por OddsPapi (migración `odds/003_oddspapi.sql`)

| Tabla | Para qué |
|---|---|
| `odds.api_cache` (`key`, `value` jsonb, `updated_at`) | Lo que cuesta una petición y casi no cambia: el diccionario de mercados (`markets`), los torneos de tenis del día y con cuánto empezó el día cada clave (`day:<huella>:<día>`, nunca la clave). |
| `odds.api_reads` (`sport`, `tournaments` int[], `reason`, `fixtures`, `matched`, `error`, `at`) | Cada lectura de OddsPapi: para no repetirla tras un reinicio y para *Administración → Bet365*. |
| `odds.line_watch` (`match_key`, `book`, `n`, `seen_at`) | Lo último que vio el vigía de cada partido: mercados en Winamax, pestañas de jugador en Betway |
| `odds.line_events` (`match_key`, `sport`, `book`, `kind` `new`/`lines`, `prev`, `n`, `start`, `at`) | Cada vez que el vigía detecta que una casa ha publicado |
| `odds.checks` (`kind` `sure`/`odd`, `match_key`, `start`, `sport`, `market_key`, `books`, `edge`, `age_min`, `ok`, `at`) | Comprobaciones a mano: si la cuota seguía en la casa. Sin el usuario |
| `odds.missing_books` (`match_key`, `book`, `start`, `title`, `sport`, `league`, `kind`, `reason`, `first_at`, `last_at`, `solved_at`) | Partidos a menos de 3 h sin una casa que debería estar, con el motivo (`faltan.js`). 30 días |

Las lecturas de Bet365 se guardan en `odds.imports` como las de las otras casas (`book = 'bet365'`, `page = 'oddspapi'`), con la
`payload` ya convertida a las claves de la app, y duran 20 h en vez de 6/16 (`TTL_API_SQL` de `bridge.js`).

## Migración 034 (22-12-2026)

`bets.predictions.books_gap`, `books_avg` y `books_low` (migración 037): lo que se separan las casas en una línea de baloncesto y su probabilidad media y más baja. `bets.predictions.one_sided`: la línea es de una escalera (sólo «más»), con otro margen y otro peso en el reajuste. `mma.cache` guarda además `bio:<id>`
(fecha de nacimiento de cada luchador), que como `hist:` no se borra con la limpieza.

## Migración 035 (22-12-2026)

`bets.published_picks` (migración 038): las recomendaciones de baloncesto publicadas en la ficha, con su cuota y su hora (`published_at`). Una por partido, línea y lado.
Los disparadores `publicadas_fijas` y `publicadas_sin_vaciar` sólo dejan pasar de pendiente a resuelta. Sin datos de ningún usuario.

`bets.bad_reads` (migración 039): qué líneas de `predictions` y `published_picks` salieron de una lectura equivocada de Betway (`reason`: `equipo`,
los puntos de un equipo como total; `partido`, la página de otro partido) y hasta cuándo (`until`). La llena la propia migración. No se toca la
recomendación: `bad-reads.js` la deja fuera del acierto, la simulación, el reajuste, la vigilancia y la descarga.

`bets.combo_checks`: las valoraciones de *Valorar una combinada*, para medir si acierta. Sin `user_id` a propósito: no son apuestas de
nadie. `digest` (las selecciones y la cuota) evita contar dos veces la misma; `p`, `p_low`, `p_high` y `p_product`, lo que dijo el modelo,
su margen y lo que saldría multiplicando; `legs`, cada selección con su estado; `status`: `pending`, `won`, `lost`, `void` o `unknown`.

`bets.ticket_learned` (migración 036): lo que se ha enseñado al lector de tickets. `kind` es `market` (la forma del texto sin jugador, equipo ni número
y qué es, de `MEANINGS` de `learn.js`, o `none` si el modelo no lo calcula) o `team` (cómo llama la casa a un equipo). Única por tipo, deporte y texto. Sin
quién lo enseñó: vale para todos.
