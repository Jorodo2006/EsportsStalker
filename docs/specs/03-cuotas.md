# 03 · Cuotas

**Regla:** no se usa ninguna API de cuotas. Las cuotas se leen de las páginas de **Winamax y Betway** y llegan al
backend por el gateway (`127.0.0.1:47365`). Se pueden leer a mano (botón *Actualizar cuotas*) o solas (lecturas
programadas, de LoL, baloncesto y tenis). Todo lo leído se guarda en PostgreSQL.

> **Desde la 0.4** las lee el contenedor `lector` (`server/lector/runner.js`): un Chromium sin cabeza dentro de Docker
> que hace lo mismo que la extensión (buscar el partido, abrir sus pestañas, pasar `marcador.js` y mandar el resultado),
> sin abrir el Chrome del usuario. No usa trucos anti-bot. Bet365 se quitó porque no se deja leer así. El marcador y la
> extensión de más abajo siguen funcionando como reserva. Cada trabajo lleva `match.sport` (`basket` o, sin él, LoL) y
> `match.league`, que eligen dónde se busca el partido; el normalizador usa `winamaxBasketInto` para el baloncesto.
> MMA (UFC, PFL y WOW): ver [12-mma.md](12-mma.md) (`winamaxMmaInto` y `betwayMmaInto`, claves de mercado y emparejado de luchadores; sin lector de reserva).

## Piezas

| Pieza | Fichero | Papel |
|---|---|---|
| Servidor puente | `server/services/odds/bridge.js` (detrás del gateway en `127.0.0.1:47365`) | Guarda las importaciones durante 6 h en `odds.imports` y el histórico en `odds.price_history`, lleva los trabajos y las direcciones aprendidas |
| Programador | `server/services/odds/scheduler.js` | Crea trabajos para los partidos próximos, más seguidos cuanto más cerca están |
| Lector (marcador) | `chrome/bookmarklet/marcador.js` | Lee la página de la casa abierta. Funciona como bookmarklet o inyectado por la extensión |
| Extensión Chrome MV3 | `chrome/extension/` (`manifest.json`, `background.js`, `pagina.js`) | Hace los trabajos: abre las casas en pestañas de fondo, busca el partido, lo lee y cierra |
| Normalizador | `server/services/odds/odds.js` (+ `equipos.js`) | Convierte lo recibido en filas comparables entre casas, cuota de ganador e histórico |
| Generador | `scripts/extension.js` (`npm run extension`), `src/lib/api.ts` | Copia la extensión a `extension-chrome/`; el enlace del marcador se genera en la web |
| Interfaz | `src/views/MatchDetail.tsx`, `src/components/BookIcon.tsx` | Comparador por columnas |

## Servidor puente (`bridge.js`, servicio `odds`)

| Ruta | Uso |
|---|---|
| `POST /odds` | Cuotas leídas (marcador o extensión). Se asignan a un partido por los equipos de la página; si no, al último partido abierto en la app |
| `POST /snapshot` | Foto de la página, que se guarda como `capturas/captura-<casa>-<nombre>.json` para ajustar lectores |
| `POST /auto/progress` | Progreso de la extensión por casa (`{ id, book, estado, msg }`) |
| `GET /ping` | Comprobación |
| `GET /auto?job=ID` | Página que abre la app en Chrome; la extensión la detecta (`pagina.js`) y empieza el trabajo |
| `GET /auto/job?id=` | La extensión recoge el trabajo (lo marca como cogido) y las URLs conocidas |
| `GET /auto/status?id=` | Estado del trabajo para la página `/auto` |
| `GET /jobs/next` | La extensión pregunta si hay trabajo (cada 30 s); coge el más antiguo, primero los manuales. `204` si no hay |

- **Trabajos** (`odds.jobs`). `source` es `manual` (botón) o `auto` (programado). Si en 15 s ninguna extensión coge un
  manual, se marca `sin extensión` y la app avisa de que hay que instalarla. Los programados esperan 10 min en cola;
  uno cogido que no termina en 15 min se cierra con error.
- **Importaciones.** Cada una se reemplaza por casa + partido + página (`payload.page`; si no viene, por mapa). Las
  importaciones de varias páginas de una misma casa se suman.
- **Direcciones aprendidas.** La dirección de cada partido en cada casa se guarda en `odds.book_urls`, así la
  próxima vez se va directo.
- **Tras cada importación** (`afterImport` en `odds.js`): se guarda la cuota de ganador en `odds.imports.ml` (para las
  tarjetas del calendario) y se actualiza `odds.price_history`.
- **Histórico** (`odds.price_history`, se guarda 365 días). Cada fila es un tramo: la cuota valió `price` desde `ts`
  hasta `last_seen`. Si una lectura ve la misma cuota, alarga `last_seen`; si cambia, abre otra fila. Así el `last_seen`
  más nuevo antes de `match_start` da la cuota de cierre, y una cuota cuyo `last_seen` se queda atrás es que la casa la
  ha quitado. `match_start` separa las revanchas (misma pareja con el inicio a más de 12 h). `POST /api/odds/history`
  con `{ match }` devuelve los tramos de un partido, del más antiguo al más nuevo (lo usa el motor de los Challenger); con
  `recent: true`, sólo el precio de antes y el de ahora de lo que ha cambiado en 24 h (`lastMoves` de `moves.js`), que es lo que
  pide la web: entero, un partido de la NBA pesaba 1,9 MB. Eso último se deja calculado en memoria
  tras cada lectura que cambia cuotas y al arrancar (`recent-cache.js`): leerlo del disco al abrir el partido tardaba hasta 2,6 s.
- **Generación de la extensión.** `npm run extension` (`scripts/extension.js`) copia la extensión a `extension-chrome/`,
  pone el puerto y genera `lector.js` a partir de `marcador.js`.

## Lecturas programadas (`scheduler.js`)

- Cada minuto: limpia lo caducado y, si `oddsAutoEnabled`, pide el calendario de los tres deportes y se queda con los
  partidos **sin empezar**, con los dos equipos conocidos (sin TBD). No se leen partidos en directo.
- Frecuencia según lo que falte para el partido:

  | Falta | Se lee cada |
  |---|---|
  | Hasta `oddsAutoHours` (tenis, fútbol y MMA: hasta 3 h como mucho) | `oddsRefreshMinutes` min |
  | Hasta 24 h | 60 min (tenis, fútbol y MMA: 180 min) |
  | Hasta 48 h | 180 min (tenis, fútbol y MMA: 480 min) |

  Hasta noviembre de 2026 el tenis, el fútbol y la MMA no se leían a más de 24 h, y no se veían las cuotas de los partidos de
  mañana. A más de un día van cada 8 h: unas tres lecturas al día por partido, porque son decenas y una lectura tarda casi un
  minuto (el lector hace unas 60 por hora).

  Los dos tramos lejanos se apagan con `oddsFarEnabled`. Si `oddsRefreshMinutes` es mayor, manda ese valor.
- **Challenger** (cuadro final y, desde el 2-12-2026, previa, con `challengerOddsEnabled`): no siguen la tabla. Una lectura cuando faltan 12 h o
  menos (una al día) y la de cierre a 20 min de la hora prevista; si sigue sin empezar, cada 40 min hasta 5 h después.
  Van en su propio turno: el cierre con los cercanos y la de la mañana con los lejanos. Lo leído lo usa el motor de
  los Challenger (`/api/challenger/comparar`) para medirse con la casa.
- Crea un trabajo `auto` para cada uno que no tenga un trabajo abierto ni uno (manual o programado) de hace menos de
  lo que le toque, sin pasar de **10 en cola**. Entran primero los cercanos y luego los lejanos, y en cada grupo por
  turnos entre deportes, para que el tenis no deje sin sitio al baloncesto, que suele jugarse de noche.
- **Sitios reservados** (`cola.js`, 29-12-2026): 3 de los 10 son para volver a leer los lejanos, del más atrasado al menos. Antes iban siempre los
  últimos y, con `oddsAutoHours` en 24 y 35 partidos de baloncesto cada 5 min, no entraban nunca: la Premier del día siguiente pasó más de 20 h
  sin leerse. No son lecturas de más: salen de las repeticiones de los cercanos. En la simulación de un día así (`cola.test.js`, una lectura por
  minuto), 10 partidos de fútbol pasan de 0 a 70 lecturas, nunca con más de 4 h entre dos, y el baloncesto, de 1.436 a 1.366 (un 5 % menos).
- El lector hace **uno cada vez** (unos 35 s de media, unas 100 lecturas por hora): primero los manuales y luego el que
  empieza antes. Si no da abasto, lo que se retrasa son los partidos lejanos.
- `GET /api/odds/auto/status` da el estado para *Ajustes → Cuotas automáticas*: partidos cercanos, cuántos hay más
  adelante (`far`), cola, última pasada y última vez que el lector preguntó (`lastPoll`).

## Extensión (`background.js`)

1. Los trabajos llegan de dos formas:
   - **manual**: `pagina.js` corre en `http://127.0.0.1/*`, lee el id del trabajo de la página `/auto` y avisa al service worker;
   - **programado**: una alarma (`chrome.alarms`, cada 30 s) llama a `poll()`, que pide `GET /jobs/next` si no hay otro
     trabajo en marcha. Al acabar uno, vuelve a preguntar.
2. `runJob` pide el trabajo y lanza las tres casas en paralelo. Cada una se abre en una pestaña de fondo (`openTab`).
3. Cuando encuentra el partido, inyecta `lector.js` en el mundo `MAIN` con `window.__lolet_job`. El lector deja
   el resultado en `window.__lolet_fin = { ok, txt, payload }` y la foto en `window.__lolet_snap`; el service worker
   los manda a `/odds` y `/snapshot`.
4. Informa del progreso por casa y cierra las pestañas.

### Por casa

- **Winamax**:
  - lee los torneos de LoL del `PRELOADED_STATE` de la página;
  - busca el partido en su socket (`winamaxFind`) y abre `/match/ID`;
  - allí el lector pide el partido al socket y manda todos los mercados.
- **Betway**:
  - parte de `cat/esports`; la fila del partido tiene `data-eventid`;
  - si no está en esa portada, prueba las competiciones de esports, primero las de LoL;
  - en el evento recorre cada grupo (`data-navitemid`: `main-markets`, `map-1`, `map-1---player-specials`…) con `?marketGroup=`;
  - el lector despliega las secciones cerradas y lee cada tabla.
- **Bet365**:
  - entra por `#/AS/B151/` (eSports), pulsa la competición de LoL y luego el partido;
  - recorre todas las pestañas (`nav button[aria-selected]`) y guarda una foto de cada una (`pestana-N`);
  - si sale *"No se puede mostrar este contenido"*, recarga la página entera (la dirección ya lleva la pestaña, `/I11/`,
    `/I2/`…) hasta 2 veces; la última pone la pestaña delante un momento (sólo en las lecturas manuales: en las programadas
    no se le quita la pestaña al usuario).

## Lector (`marcador.js`)

- **Red que bloquea las casas** (`server/lector/red.js`): antes de abrir una casa, el lector de Docker mira a qué dirección la
  manda el DNS. Si es una página de bloqueo (Cisco Umbrella, `146.112.61.x`, como en la red del instituto; o `0.0.0.0`/la propia
  máquina), la lectura de esa casa termina al momento con «La red de este equipo bloquea Winamax…», en vez de abrir la página de
  bloqueo, no ver partidos y decir «No encuentro el partido», que no era verdad. Se guarda 5 min. No se intenta saltar el bloqueo.
  Pruebas en `server/test/red.test.js`.
- Funciona en dos modos:
  - **Manual (bookmarklet)**: enseña una capa con el resultado. Si Chrome no deja enviar, copia las cuotas al
    portapapeles para usar *Pegar del marcador* en la app.
  - **AUTO**: con `window.__lolet_job` puesto, no envía nada y deja el resultado en `window.__lolet_fin`.
- **Líneas de jugador** (`sections`):
  - títulos tipo "Kills de X en el mapa 1", con Más/Menos y línea;
  - se excluyen los títulos con nombres de equipo (sacados de `[data-testid=event-name]`), para que "Total de kills - Gen G"
    no cuente como jugador;
  - alias de nombres de jugador, por ejemplo Gobernante → Ruler.
- **Resto de mercados de Betway y Bet365** (`markets`):
  - formato `{ title, map, line, outcomes: [{ name, hcap, price }] }`;
  - Betway: el mapa sale de `marketGroup=map-N`.
  - Bet365 (todas las pestañas menos *Jugador*): busca bloques cuyo título es su primera línea y que tienen cuotas.
    Si el bloque es una rejilla (cabecera con los dos equipos y filas "Ganará", "Hándicap de víctimas",
    "Total de víctimas") cada fila es un mercado y la selección es el equipo de la columna; si no, lee selecciones
    sueltas "Nombre  cuota". El mapa sale del título o de la pestaña activa ("1º mapa"); sin mapa es del partido.
  - En las líneas de jugador de Bet365 se saltan los títulos de equipo ("Hándicap…", "Total de víctimas" a secas).

## Normalización (`odds.js`)

- **`orient` / `teamScore`**: emparejan los equipos de la casa con los de lolesports (quitando "Esports", "Gaming",
  "Team"…) y dan la vuelta a las cuotas si la casa los pone al revés.
- **Clase `Book`**: acumula mercados por clave canónica `tipo|periodo|lado|línea`, para que la misma línea de casas
  distintas caiga en la misma fila.
  - `addStd` sirve para ganador, hándicap y totales (incluidos los totales por equipo).
  - Los mercados propios de una casa usan la clave `casa|título|línea`.
- **Entradas por casa**:
  - `winamaxInto`: estado del partido de Winamax;
  - `sectionsInto`: líneas de jugador de Bet365 y Betway;
  - `marketsInto`: mercados genéricos de Betway y Bet365. "Ganará" cuenta como ganador y "Total de víctimas" como
    total de kills, así caen en las mismas filas que Winamax y Betway.
- **Salidas**:
  - `getMatchOdds(match)` devuelve `{ books, markets, sources }`;
  - `getBoardFor(events)` da la mejor cuota de ganador para las tarjetas del calendario.

## Comparador (interfaz)

- **Barra de casas**: icono, estado de cada casa y progreso de *Actualizar cuotas* («En cola…», «Leyendo…» y, en cada casa, lo que
  está leyendo). La lectura se sigue por su número con `waitJob` (`src/lib/odds-read.ts`): el aviso en vivo `odds:auto` y, por si se
  pierde, preguntando cada 6 s; al acabar se vuelven a pedir las cuotas. Hasta noviembre de 2026 la ficha del partido (`SportOdds`
  y la de LoL) sólo se fiaba del aviso y reconocía la lectura por los equipos: sin el aviso se quedaba en «Leyendo…» para siempre, y
  una lectura automática del mismo partido se confundía con la propia.
- **Lector colgado**: cada lectura tiene 4 min como mucho (`JOB_MAX` en `server/lector/runner.js`); si se pasa, se cierra el
  navegador, las casas que faltan se dan por fallidas («no ha terminado en 4 min») y el lector sigue con la siguiente. Antes una
  lectura colgada (pasó al cambiar de red a mitad) lo dejaba parado hasta reiniciar el contenedor.
- **En juego**: las cuotas guardadas son de antes de empezar. Se ven con «Cuotas de antes del partido, ya no valen» y no son botones; las leídas en directo
  con *Actualizar cuotas* se pueden añadir durante 60 s (`src/lib/in-play.ts`, `InPlayNote` y `useUsable` de `BasketOdds.tsx`).
  En baloncesto manda `sources[casa].live`: la lectura se pidió con el partido en juego (`inPlay` del trabajo, `liveSince` de `bridge.js`). El aviso da una sola hora.
- **Pestañas de sección** fijas arriba: Todo, Partido, Mapa N, Jugadores y Otros.
- **Mercados plegables**: el estado se guarda en `localStorage` con la clave `oddsClosed`, y hay *Plegar/Desplegar todo*.
- **Columnas**: una fija por casa destacada (`featuredBooks`), con su icono. Para usar iconos reales, deja
  `bet365.png`, `winamax.png` y `betway.png` en `src/assets/books/`; si no están, se pinta una insignia con los colores de la marca.
- **Mejor cuota**: va en verde sólo si hay al menos 2 casas con precio. Se enseña también la probabilidad sin margen.
  Sólo si están todas las opciones del mercado con cuota (`src/lib/fair-probs.ts`); si falta una (Bet365 sin el empate, 29-12-2026), un
  guion. De los mercados de tres opciones de Bet365 a los que les falta alguna se guarda cuál y por qué en la lectura (`gaps`: `desactivada`
  o `no viene`, `oddspapi-map.js`), y sale en el registro del servicio `odds`.
- **Líneas de jugador** (`PlayerLines`): tabla jugador × línea × casa (Más/Menos), con pestañas por estadística y buscador.
- **Valor de las líneas de jugador** (`src/lib/edge.ts`): columnas *Estimado* (probabilidad de Más / Menos) y *Valor*
  (valor esperado de la mejor cuota, `p × cuota − 1`). La cuota con valor de al menos un 3 % se marca en ámbar y hay un
  filtro *Sólo con valor*. Al pasar el ratón se ve la media, cuántas veces superó la línea, la probabilidad implícita de
  cada casa y la de ganar el mapa.
  - Datos: `GET /api/stats/team-form` (una consulta a Leaguepedia por equipo, últimas 20 partidas de cada jugador con
    ese equipo). El jugador de la casa se busca por nombre normalizado (sin acentos ni lo que va entre paréntesis).
  - Modelo: binomial negativa con la media ponderada (las partidas recientes pesan más) y la dispersión de sus partidas.
    Se mezcla la forma en victorias y en derrotas según la probabilidad sin margen de que su equipo gane el mapa (cuota
    de ganador del mapa o, si no hay, la de la serie convertida a un mapa). Líneas enteras: la nula devuelve la apuesta.
  - Sólo se estiman líneas de un mapa y jugadores con al menos 5 partidas. No tiene en cuenta rival, campeones ni parche:
    es una referencia, no una garantía.
  - Columna *Fiabilidad* (0-100) y veredicto con las funciones comunes con la NBA (`src/lib/value.ts`, ver
    [08-baloncesto.md](08-baloncesto.md)): partidas con su equipo (25), regularidad (20), margen sobre la línea (15), modelo frente a
    histórico (10), ajuste por ganador (15, sólo si hay cuota de ganador) y forma reciente (15, días desde su última
    partida). *Sólo con valor* deja las líneas con veredicto *Apostar* o *Valor ligero*.
  - Al pulsar una fila se despliega el panel de valor (`ValuePanel`): veredicto, probabilidad y cuota justa de cada
    lado, EV y ventaja de la mejor casa, margen, stake con ¼ de Kelly y desglose de la fiabilidad, con *Registrar* y
    *Combinada*.
- **Flechas de subida y bajada** (`movesOf` en `BasketOdds.tsx`): con el histórico (`POST /api/odds/history`, `odds.price_history`),
  cada cuota lleva ▲ verde si ha subido o ▼ roja si ha bajado respecto a la anterior distinta de esa casa, sólo si el cambio es
  de las últimas 24 h y la cuota que se ve es la última del histórico. Al pasar el ratón: la de antes y hace cuánto. El histórico
  se vuelve a pedir cuando llegan cuotas nuevas.
- **Sin cuotas todavía**: la tarjeta del partido dice desde cuándo se leerán y la pestaña explica qué contestó cada casa en la
  última lectura (`src/lib/odds-window.ts`, `bridge.lastJob`).
- **Clic en una cuota**: abre la apuesta ya rellena.
- **Clic derecho o Mayús+clic**: añade la cuota al boleto de combinada (ver [05-apuestas.md](05-apuestas.md)).

## Surebets (`server/services/odds/surebets.js`, `src/components/plan/Surebets.tsx`)

En *Surebets* (menú; `src/views/SurebetsView.tsx`, dirección `/surebets`). Mercados en los que, apostando a cada selección en la casa que mejor la paga, se cobra más de lo apostado
salga lo que salga: la suma de 1/cuota de las mejores es menor que 1.

- `GET /api/odds/surebets` (pide cuenta, `gateway/public.js`): los partidos de las próximas 48 h con cuotas vigentes de las dos
  casas, cada uno con lo mismo que da el comparador (`getMatchOdds`), así que valen sus filtros (copias de periodo de Betway, totales
  imposibles). Caché de 2 min; `?fresh=1` la salta (tras «Volver a leer»). No lanza lecturas: sólo la del partido que se pida.
- Sólo mercados que se pueden cubrir (`COVERABLE`: todas sus selecciones juntas son todo lo que puede pasar y sólo gana una). Ni la
  doble oportunidad, ni el método de MMA (A por KO y B por KO pierden los dos si va a decisión), ni los mercados propios de una casa
  (`wmx|`, `winamax|`, `betway|`). En baloncesto, tenis y fútbol entran el ganador, los hándicaps y los totales (y en fútbol, ambos
  marcan, empate no válido, córneres y tarjetas), que son los que las dos casas guardan con la misma clave. Todas las selecciones con cuota y de las dos
  casas. Más de un 8 % se descarta (casi siempre es una línea o un periodo mal leídos); desde un 3 % se pide comprobarla.
- El reparto (`src/lib/surebets.ts`, con pruebas): a cada selección en proporción a 1/cuota, redondeado a euros si no se come el
  beneficio (si no, a 0,50, 0,10 o céntimos). Enseña lo peor y lo mejor que se cobra tras redondear, y cuánto hace que se leyó la casa
  más antigua (más de 30 min: «puede haber cambiado»).
- **Vigilancia y avisos:** `watch` repasa todos los partidos cada 15 minutos y `check` mira el partido recién leído tras cada
  lectura de una casa (`afterImport`; espera 8 s a que llegue el resto de páginas de esa lectura). Las que encuentra van a
  `bets` (`/internal/alerts/surebets`, `fromSurebets` y `sureItems` de `alerts.js`), que avisa a todos los que tienen activado
  *Surebets* en *Tu cuenta* (tipo `sure`, migración 023 de `bets`): campana, aviso en vivo y notificación con la app cerrada, que
  abre `/surebets`. El mismo mercado del mismo partido no se repite en 6 h y como mucho van 5 por tanda. Tampoco lee nada: usa
  las lecturas del programador (`scheduler.js`), que no se hacen más seguidas por esto. La pantalla se recarga sola cada 5 min y
  con cada aviso, y filtra por deporte (`filterSurebets`).
- Avisos en la pantalla: comprobar las cuotas antes de apostar, que las casas limitan estas cuentas y que las reglas de anulación
  (partido suspendido, tenista retirado) no son iguales en las dos.
- **Caras** (`useMatchFaces` y `MatchDuo` de `src/components/MatchFaces.tsx`, también en *Bet365 paga más*): los partidos de `odds.matches`
  no llevan el id de la app, así que se buscan por los nombres (los del programador: baloncesto a = visitante, fútbol a = local) en la
  lista de su día de cada deporte. Cabecera con las dos caras (escudos, o tenistas y luchadores con su bandera; sin escudo, iniciales);
  en una línea de jugador de baloncesto, su foto de la plantilla (`basket.roster`); en un ganador, hándicap o puntos de un equipo, la
  cara de ese lado. Si el nombre no coincide, sale sin caras.

## Betway en tenis

Desde noviembre de 2026 la portada de tenis de Betway (`cat/tennis`) sólo enseña tres «Eventos populares»; el resto de partidos
están en la página de cada torneo («Ligas principales»: `grp/tennis/wta/wta-finals`, `grp/tennis/challenger/sydney---australia`…).
Si el partido no está en la portada, el lector prueba esos torneos (`rankTennisGroups` en `server/lector/runner.js`): primero los
que comparten palabras con el torneo del partido, sin los de dobles y como mucho 4. Antes del cambio encontraba 1 de cada 35.
Cuando lo encuentra, la casa guarda el enlace del partido y las lecturas siguientes van directas.

Las peticiones manuales (*Actualizar cuotas*) esperan en cola hasta 3 minutos (`MANUAL_WAIT`): van las primeras, pero si el lector
está a mitad de otra lectura (casi un minuto) con 30 s se perdían. Las capturas (`capturas/`) las puede escribir el servicio de
cuotas gracias al paso `capturas` de `docker-compose.yml`, que abre la carpeta antes de arrancarlo.

## Pendiente conocido

- Bet365 a veces dice *"No se puede mostrar este contenido"* en las pestañas *Jugador* y *1º mapa*. Ahora se recarga
  la página; si sigue bloqueada, revisar `capturas/captura-bet365-pestana-N.json`.
- El lector de mercados generales de bet365 se ha escrito sin captura delante: si algún mercado no sale o sale mal,
  ajustarlo con `capturas/captura-bet365-pestana-1.json`.


## Líneas raras y comprobaciones (`server/services/odds/odd-lines.js`, `checks.js`)

- **Líneas raras** (`GET /api/odds/odd-lines`, pide cuenta; *Surebets → Líneas raras*, dirección `/lineas-raras`, `OddLines.tsx`): con las
  cuotas ya leídas, donde una casa se separa mucho de las otras en baloncesto, fútbol y tenis. `line`: otra línea principal (la de «más» y
  «menos» más parejos; 2 y un 15 % en jugadores, `MIN_GAP` en el resto). `price`: la misma línea con 15 puntos o más de diferencia de
  probabilidad. Sólo lecturas de menos de 3 h y a menos de 90 min entre ellas. Una escalera con sólo el «más» no cuenta como línea
  principal: la de Bet365 salta de 5 en 5 y daba falsos en casi todos los jugadores. Pueden ser fallos nuestros de lectura: nunca se
  enseñan como recomendación. Con `odd` se dice cuál se sale, sólo si hay tres casas.
- **Aviso**: tras cada lectura (`check` de `surebets.js` → `tell`), las de otra línea o 25 puntos, a los administradores (tipo `lines`,
  `fromOddLines`), sin repetir en 6 h.
- **Comprobaciones**: «Estaba» / «Ya no estaba» en las tarjetas de surebets y líneas raras (`CheckButtons`, sólo administradores,
  `POST /api/odds/checks`), guardado sin el usuario en `odds.checks`. Resumen por casas, mercado y antigüedad de la lectura en
  *Administración → Comprobaciones* (`GET /api/admin/checks`).

## Vigía: enterarse de que han salido líneas (`server/services/odds/vigia.js`, `server/lector/vigia.js`)

Las casas se equivocan más justo al publicar. El vigía mira las listas, no los partidos uno a uno, y pide leer sólo los que cambian.

- **Winamax**: la página de cada deporte (`/sports/2` baloncesto, `5` tenis, `1` fútbol) trae todos los partidos con su número de
  mercados (`moreBets`). Con las líneas de jugador, uno de la NBA pasa de ~135 a ~1000. Salto = 40 mercados y un 30 % más (`jumped`).
- **Betway**: las pestañas de jugador de la ficha del partido. Sólo NBA, WNBA y Euroliga (en la NBL y la EuroCup no las saca), las
  próximas 24 h, los que aún no las tienen y ya tienen dirección en `odds.book_urls`; 8 por ronda, primero los que llevan más sin mirarse.
- **Frecuencia** (`every`): baloncesto cada 5 min de 5 a 14 h y 10 el resto; tenis, 10; fútbol, 20; Betway, 15 min de 4:30 a 10 h y 60
  el resto. No la subas: las casas pueden bloquear. Con `oddsAutoEnabled` apagado no mira nada.
- El lector pregunta cada minuto (`GET /auto/vigia`) y manda lo visto (`POST /auto/vigia`), en paralelo a las lecturas y con su ventana.
- **Al detectarlas**: una lectura urgente (`odds.jobs.urgent`, detrás de las pedidas a mano; 15 por hora como mucho) y un aviso
  `lines` (`fromLines` de `bets/alerts.js`, migración 025), de momento sólo a administradores. Un partido nuevo en la lista (`new`)
  se lee, pero no avisa.
- **Horas de publicación**: cada detección queda en `odds.line_events`. Medido con el historial de OddsPapi (14 partidos de la NBA y 10 de
  fútbol): en la NBA el ganador sale antes en Winamax (1-7 h), Betway ~2 h después y Bet365 ~3,5 h; las de jugador, antes en Betway
  (11 de 14, casi siempre de 5 a 8:30), Bet365 ~2 h después y Winamax ~5 h. En fútbol, el ganador sale antes en Winamax (~11 días) y los
  jugadores en Bet365 (7 de 10, ~5 días). El tenis no está medido: lo dirá `line_events`.
- **Bet365** no se vigila (gastaría cupo): se lee a sus horas y antes de los partidos (`planReads` de `oddspapi-sync.js`).

## Bet365 por OddsPapi (diciembre de 2026)

Bet365 bloquea al lector de Docker (Cloudflare responde 403 a la primera visita, también a `curl`), y saltárselo es justo lo que
prohíbe la regla 1. Por eso sus cuotas de **bet365.es** llegan de la API de OddsPapi (https://oddspapi.io/docs, v4), la única
API de cuotas del proyecto, por decisión del equipo.

- **Claves** (`server/services/odds/oddspapi.js`): `ODDSPAPI_KEY` y una por deporte si la hay (`ODDSPAPI_KEY_TENNIS`…). Dos cuentas
  para el mismo proyecto, sólo con el permiso por escrito de OddsPapi: sus condiciones prohíben compartir claves. La clave va en la
  dirección (`?apiKey=`) y nunca sale en un mensaje (`redact`).
- **Cupo**: 250 peticiones al mes por clave en el plan gratis (`/v4/account` lo dice y no gasta). Cada día se puede gastar lo que
  queda ÷ los días del mes que faltan, con 20 de reserva (`allowance`); con cuánto empezó el día se guarda en `odds.api_cache`
  para que un reinicio no dé otra vez el cupo entero. Una petición de `/v4/odds-by-tournaments` trae hasta 5 competiciones
  enteras de una casa, con todos sus mercados y las líneas de jugador (con `verbosity=3`: sin él no vienen las cuotas).
- **Cuándo se lee** (`planReads` de `oddspapi-sync.js`). Baloncesto y fútbol van juntos si comparten clave: una petición admite 5
  competiciones aunque sean de deportes distintos (comprobado el 3-12-2026) y deja una fila por deporte en `odds.api_reads`.
  - A las 10:15 y a las 16:00 (`DAY_SLOTS`), lo que se juega en 24 h, la NBA primero; una petición (dos por la mañana si sobra cupo).
  - 20-60 min antes de cada tanda (`PRE_MIN`), si su competición no se leyó en los 90 min (NBA) o 3 h (resto) anteriores al inicio
    (`PRE_FRESH`). Los huecos se llenan con lo que antes juega y no se ha leído en 1 h (`fill`).
  - Con «Actualizar cuotas», si no se ha leído en 2 h.
  - El cupo del día acaba a medianoche UTC (la 1 o las 2 en España): `reserved` guarda lo de las franjas que faltan y lo de la NBA de esa noche,
    y ni el fútbol ni «Actualizar cuotas» lo tocan. Una lectura fallida no se repite hasta media hora después.
  - Medido: en 14 partidos de la NBA, las surebets con Bet365 vivas eran 11 a 120 min del inicio y 28-38 a 30-60 min (en sólo 4
    partidos). Simulado con el calendario del 4 al 15 de diciembre frente al reparto anterior: 74 peticiones en vez de 82, 4,4
    competiciones por petición en vez de 1,7, NBA leída en la hora anterior al inicio en el 80 % de los partidos (antes 24 %) y fútbol
    leído en las 3 h anteriores en el 74 % (antes 24 %). No afines las horas fijas con esos 14 partidos: las mejores horas buscadas
    con unos días no acertaban en los otros.

  El tenis, con su clave, cuatro veces al día (`TENNIS_SLOTS`: 9, 13, 17 y 21 de España, motivos
  `morning`, `midday`, `afternoon` y `night` en `odds.api_reads`) y sin lecturas antes de los partidos:
  - en cada franja, el ATP (cuadro final) y todos los Challenger, con su previa; el WTA, sólo en la primera franja del día
    (`tennisTournaments` y `tennisCircuit` de `oddspapi-map.js`: ni dobles, ni ITF, ni la previa del ATP y el WTA);
  - la lista de torneos, 1 petición al día; cada lectura, 1 por cada 5 torneos. Una semana normal (2-3 ATP y 5-8 Challenger) pide más
    de lo que da el cupo, así que cada franja gasta como mucho lo que queda de hoy repartido entre las franjas que faltan
    (`tennisGroups`) y, si no llega para todos, coge primero los que llevan más sin leerse: el ATP siempre va delante;
  - para emparejar, el tenis de la app entero (`upcomingTennisAll` del programador: cuadro final, previa y Challenger), aunque el
    lector siga sin leer solo la previa del ATP y el WTA;
  - una franja que se pasa con el servicio parado no se recupera.
  Competiciones: `LEAGUES` de `oddspapi-map.js`. `ODDSPAPI_SYNC=off` en el `.env` de los ordenadores, para no gastar el cupo dos veces.
- **Conversión** (`oddspapi-map.js`, pruebas en `server/test/oddspapi-map.test.js`): a las claves de siempre (`tipo|periodo|lado|línea`
  y `player|estadística|jugador|línea`), con el diccionario de `/v4/markets` (se guarda un mes). Fútbol: 1X2, doble oportunidad,
  empate no válido, ambos marcan, total, goles de equipo y córners, del partido y de cada mitad. Baloncesto: ganador, hándicap,
  total y puntos de equipo, del partido y de la 1.ª mitad, y líneas de jugador (puntos, rebotes, asistencias, triples, robos).
  Bet365 sólo ofrece el «más» en las de jugador; sus escaleras («20+») son «más de 19,5». Los «Over Under» de jugador que manda
  OddsPapi no se usan: en bet365.es no se pueden apostar (salía un 16,5 a 1,89 / 1,89 que no existía). No se convierten las de jugador de un
  cuarto (la clave de jugador no lleva periodo) ni las de jugador de fútbol (sólo se resuelven solas las de Winamax).
- **Emparejar** (`matchFor`): misma competición, hora a menos de 12 h y los equipos con `orient`; en OddsPapi el primero es el
  local. Se guarda como una importación de la casa `bet365` (`bridge.addApi`, página `oddspapi`) que dura 20 h, y pasa por
  `afterImport` como las demás. En las surebets, Bet365 sólo cuenta con una lectura de menos de una hora (`API_MAX_AGE`).
- **Administración → Bet365**: el cupo de cada clave, cuánto se habrá gastado a fin de mes a este ritmo (`projectMonth` de
  `src/lib/bet365-quota.ts`, desde el día 3), las últimas lecturas (`odds.api_reads`) con cuántos partidos emparejó, los partidos que
  no se emparejaron (`missed`) y los mercados de jugador que no se convirtieron (`unknown`), migración 004. Los de baloncesto
  empiezan por «Baloncesto · » y llevan el formato en que llegaron («Over/Under», «N+») y el motivo (más/menos, estadística sin reconocer, no es una
  escalera, cerrado…), salvo los de un cuarto o una mitad: sirve para saber si las sumas (Pts + Reb…) no llegan o las descartamos nosotros.

### Lo que se saca de cada lectura (diciembre de 2026)

- **Antigüedad** (`src/lib/book-age.ts`): Bet365 se lee pocas veces al día. En el comparador lleva «hace 2 h» junto a su nombre y, con
  más de 3 h, sus cuotas salen apagadas y no cuentan como la mejor. Para recomendar no se usan: `getMatchOdds(m, { fresh: true })`
  (`freshImports`), que piden `football`, `tennis` y `mma` en sus `picks.js`; en baloncesto, que se calcula en el navegador,
  `withoutStale` en `useBasketPicks` (salvo con el filtro *Casa: Bet365*, que las enseña igual).
- **Jugadores de fútbol** (`convert` → `wmx`): remates, remates a puerta, faltas hechas y recibidas («Over» con línea o escalera «2+»),
  goleador y tarjeta, con los títulos y sufijos de Winamax (`count=N`, `type=prematch`). Caen en la misma fila del comparador
  (`Book.add` junta por el nombre y se queda el id de Winamax; los de sólo Bet365 llevan `b365-…`), salen en «Remates y faltas» con su
  cuota y se resuelven como los de Winamax. **Los nombres de estos mercados en OddsPapi no se han visto con una lectura real**: se
  reconocen por patrones (`FOOTBALL_COUNT`), y los que no, salen en Administración para añadirlos.
- **Bet365 paga más** (`bet365-edges.js`, `GET /api/odds/bet365`, pide cuenta; *Surebets → Bet365 paga más*, dirección `/bet365-paga-mas`):
  selecciones en las que Bet365 (leída hace menos de 3 h) paga un 8 % o más que la mejor de Winamax y Betway, hasta un 50 % (más
  suele ser una línea mal emparejada). El valor se mide con la probabilidad sin margen de las otras casas en ese mercado, no con el
  modelo. Sólo mercados completos (los de `surebets.js`). No lee nada ni gasta cupo.
- **Cuota de cierre**: la lectura de antes del partido (20-60 min) queda en el histórico como cualquier otra, y `bets/closing.js`
  (`bookOf`) mide con ella el CLV de las apuestas hechas en Bet365, en vez de con la mejor de las otras casas.
- **Avisos de caídas y subidas**: van solos, porque cada lectura pasa por `afterImport` (`movesOf` compara con la anterior de Bet365).
