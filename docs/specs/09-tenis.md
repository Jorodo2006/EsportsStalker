# 09 · Tenis

La tercera app (acento verde). Funciona igual que el baloncesto: *Partidos*, *Jugadores* (rankings) y *Apuestas*
(con `sport: 'tennis'`), la cartera común y el cupón.

Código: `server/services/tennis/index.js` (datos), `src/views/TennisMatches.tsx` y `src/views/TennisPlayers.tsx`
(pantallas). Las cuotas usan el lector (`SPORT_CFG.tennis` en `server/lector/runner.js`), el normalizador por periodos
de `server/services/odds/odds.js` y el comparador `SportOdds` (`src/components/BasketOdds.tsx`).

## Datos (servicio `tennis`, puerto 4005, esquema `tennis`)

API pública de ESPN (`sports/tennis/atp` y `wta`). El marcador trae todos los partidos individuales de los torneos en
juego. Se filtran por **día de España**, se traducen ronda y estado ("1.ª ronda", "2.º set") y se cruzan con el ranking.
Cada jugador lleva `alt` con los nombres que usan las casas ("Sinner", "J. Sinner", "Sinner J").

**Cruces de ESPN comprobados con LiveScore** (`checkRivals` en `index.js`, `mainTour` en `livescore.js`). ESPN a veces pone a
la rival equivocada: el 13-11-2026, en las WTA Finals, dio Andreeva - Shnaider (la reserva) cuando LiveScore y las casas seguían
con Andreeva - Muchova. Con eso el partido se quedaba sin cuotas ni recomendaciones, y el lector buscaba un partido que las casas no
tenían. Ahora, si LiveScore tiene el partido a la misma hora (±30 min) con uno de los dos y otro rival, se pone el de LiveScore
con su ficha de ESPN, pero sólo si ESPN lo tiene en ese torneo (sale en otro partido): si no, lo normal es que sea el mismo jugador
escrito de otra forma y no se toca. El partido lleva `fixed` con lo que daba cada uno, y la app lo avisa en la columna del
partido y en su ficha. Los terminados no se tocan.

| Ruta | `window.api` | Qué devuelve |
|---|---|---|
| `GET /api/tennis/games?date=` | `tennis:games` | Partidos de ATP y WTA de ese día (`id` = `atp:123`): sets, tie-breaks, cabeza de serie, ranking, pista |
| `GET /api/tennis/days?from=&n=` | `tennis:days` | Partidos y partidos en juego por día, para la tira de días |
| `GET /api/tennis/live` | `tennis:live` | Partidos en juego (aviso rojo del selector) |
| `GET /api/tennis/rankings/:tour` | `tennis:rankings` | Ranking ATP o WTA hasta el 1000 (puesto, anterior, puntos, `approx`, `profile` y la foto: `ranking.js`) |
| `GET /api/tennis/foto/:clave`, `PUT`/`DELETE /api/tennis/foto` | — | La foto subida de un tenista (tal cual) y subirla o quitarla (sólo administradores: `fotos.js`) |
| `GET /api/tennis/player/:tour/:id` | `tennis:player` | Partidos del jugador en los torneos de los últimos días |
| `GET /api/tennis/profile/:tour/:id` | `tennis:profile` | Ficha: datos personales, balance de temporada y carrera, títulos, premios y últimos resultados |

El historial de la ficha sale de `eventlog` (API core de ESPN), que sólo da referencias: se pide el cuadro de cada torneo
(12 como mucho, con caché) y se buscan ahí sus partidos.

**La previa (qualy) de la ATP y la WTA** (`roundEs` y `withQualifying` en `index.js`, `qualifying` en `livescore.js`). Las rondas
de la previa empiezan por «Previa», que es lo que miran el interruptor *Previa*, las lecturas programadas y las recomendaciones para
dejarla fuera. ESPN llama a la última «Qualifying Final»: hasta noviembre de 2026 se quedaba sin traducir y pasaba por un partido
del cuadro final (salía con la previa oculta y se leían sus cuotas); ahora es «Previa, ronda final». ESPN no trae la previa de
todos los torneos, así que se completa con LiveScore, que la da como una fase aparte ("Paris Masters: Qualification"):
- Sólo se añade lo que ESPN no tiene. Mismo partido = los dos jugadores, con un apellido en común (ESPN «Inaki Montes-De La Torre»,
  LiveScore «Inaki Montes»).
- Va al panel del torneo de ESPN que comparte una palabra del nombre que no sea genérica («Paris Masters» y «Rolex Paris Masters»);
  si ESPN aún no lo tiene, con el nombre de LiveScore e id `lsq:<Sid>`. Los partidos llevan id `lsq:<Eid>` y `source: 'LiveScore'`
  (sus puntos en directo salen de ahí mismo, como los de los Challenger).
- La ronda se cuenta con la fase entera (`/stage/tennis/<categoría>/<fase>/0`, una petición cada 30 min por torneo con previa), que
  también da el país de cada jugador: «Previa, 1.ª ronda», «Previa, 2.ª ronda»… y «Previa, ronda final».

## ATP Challenger (`server/services/tennis/livescore.js`)

ESPN no los trae (de la ATP sólo el torneo principal). Salen de la API de la app de LiveScore (`prod-public-api.livescore.com/v1/api/app/date/tennis/<AAAAMMDD>/0`) y entran en
`GET /api/tennis/games`, `/days` y `/live` con `level: 'challenger'`, `tour: 'atp'` e id `ch:<Eid>`. Se pueden ocultar con el interruptor *Challenger*.

- **Por qué esta fuente:** el `robots.txt` de la web de LiveScore prohíbe `/api/` y sus condiciones no se pudieron leer (la página no se carga sin JavaScript). Su servidor de datos no tiene `robots.txt`. **Se decidió usarla el 5/11/2026, a petición del usuario y para uso personal**, a sabiendas de que
  Tennis Abstract y tennis-data.co.uk se descartaron por su `robots.txt`. Las peticiones van sin disfrazar. **Si la app se fuese a vender o a publicar, hay que volver a mirarlo.** El 31-12-2026 Hugo amplió su uso a la United Cup (ver «United Cup» más abajo), y sólo a eso: no la uses para nada más sin otra decisión.
- **Recomendaciones de su motor:** sus recomendaciones son las del motor propio (abajo), no las del modelo de la ATP y la WTA. En la
  lista no hay ranking ni cabezas de serie.
- **Fichas y estadísticas** (desde el 20-11-2026): ESPN no tiene a sus jugadores, así que salen de TennisMyLife, que publica los
  Challenger con las mismas columnas que la ATP (`AAAA_challenger.csv` y los torneos de la semana en `challenger_ongoing_tourneys.csv`).
  - `tml.js` los carga como un circuito más, `'challenger'`: sus Challenger y también sus partidos de la ATP (los mismos ficheros
    que `'atp'`, ya en memoria). Sólo cuando alguien abre algo de un Challenger.
  - Las rutas de la ficha (`/api/tennis/profile`, `/stats` y `/gamelog`) aceptan `challenger` como circuito con el **nombre** del
    jugador como id (`playerName` en `index.js`). `challengerProfile` arma la ficha con la forma de la de ESPN: país (del código del
    COI, `countryOf` de `flags.js`), mano, altura y edad de su último partido, su ranking de entonces, el balance y los títulos del
    año, y sus resultados con el marcador desde su lado.
  - La media con la que se compara en *Estadísticas* es la de los Challenger, no la mezcla con la ATP.
  - La ficha del partido tiene *Forma de los jugadores* (la comparación, sus últimos partidos y los enfrentamientos, buscando al
    rival por las palabras del nombre: LiveScore «Inaki Montes», TennisMyLife «Inaki Montes De La Torre») y las estadísticas del
    partido de TennisMyLife cuando ya ha acabado (`match-stats` con `tour=challenger`).
  - En su pestaña *Líneas* sólo está su histórico frente a cada línea: el ganador de un Challenger lo calcula su propio motor.
  - TennisMyLife va con días de retraso y sólo da la semana del torneo, no el día.
- **Banderas** (`server/services/tennis/flags.js`, desde el 19-11-2026): las mismas imágenes que las de ESPN, sacadas del país de cada
  jugador. Los días de LiveScore no lo traen; la fase entera sí (`CoNm` «Croatia» y `CoId`, el ISO de tres letras, «HRV»), en la
  misma petición cada 30 min que ya se hacía, y vale también para sus dobles y para la previa de la ATP y la WTA. ESPN usa su propio
  código, casi siempre el del COI (`cro`, `ger`, `sui`) pero no siempre (Rumanía `rom`, Serbia `ser`): la tabla `CODE` traduce, y los
  PDF de ProTennisLive, que ya dan el del COI, pasan casi tal cual. Gran Bretaña llega como `NON`: va por el nombre. Cada código se
  comprobó contra el CDN de ESPN (un código que no existe da 404 y queda el hueco).
- **Motor propio (servicio `challenger`, `server/sharpex-tenis`):** Elo con saque y resto, actividad y factor local, con el histórico de Sackmann y TennisMyLife, en `/api/challenger`. En la app (`src/components/ChallengerPicks.tsx`): pestaña *Recomendaciones* de cada Challenger, el circuito *Challenger* de la pantalla *Recomendaciones*, *Las más fiables del día* y la columna del partido elegido, con `GET /api/challenger/recomendaciones?fecha=`. Salen *Alta probabilidad* (siempre con «sin ventaja sobre la casa») y *Valor*, que está oculto mientras la fase 0 no diga que el modelo gana a la cuota de cierre (`docs/superpowers/specs/2026-11-19-motor-challenger-v2-design.md`). `GET /api/challenger/comparar?fecha=AAAA-MM-DD` da, para cada Challenger del día, la probabilidad del modelo, la superficie (por la ciudad del torneo) y las cuotas de apertura y de cierre de cada casa con la probabilidad del mercado sin margen: con los resultados, dirá si el modelo gana a la casa antes de enseñar picks.
- **Cuotas:** son decenas al día, así que no se leen como el resto del tenis. Los del cuadro final y, desde el 2-12-2026, los de la previa (entra en las recomendaciones desde el 23-11 y Winamax la da entera; antes salía siempre sin cuotas), dos veces (`scheduler.js`, ajuste `challengerOddsEnabled`, *Ajustes → Cuotas automáticas → Leer los Challenger*): una hasta 12 h antes y la de cierre, a 20 min de la hora prevista; si sigue sin empezar, otra cada 40 min hasta 5 h después (las horas de LiveScore son aproximadas). Unas 50-75 lecturas al día. También se pueden pedir con *Actualizar cuotas*, si las casas los tienen.
- **Códigos:** `Eps` es el estado (`NS`, `S1`-`S5`, `FT`, `Ret.`, `W.O.`, `Canc.`, que no se enseña). `ErnInf` es la ronda: `4xxx` dieciseisavos, `5xxx` octavos, `6xxx` cuartos, `7xxx` semifinales y `final`, deducidos contando los partidos de cada código. En la ATP y la WTA la previa va en el nombre de la fase (`: Qualification`).
- **La previa de los Challenger no la tiene LiveScore** (comprobado el 16-11-2026): no sale en los días de previa (sólo las finales de
  la semana anterior), no existe como fase (`/stage/.../<torneo>-qualification` da 410, como un nombre inventado) y la web del
  torneo sólo tiene *Overview*, *Fixtures* y *Results*. Otras fuentes miradas:
  - **ProTennisLive** (la oficial de la ATP, sin `robots.txt`): es de donde sale (abajo).
  - Flashscore: su web carga los datos con una clave de su propia aplicación; usarla sería hacerse pasar por ella (regla 1).
  - TennisLive: su `robots.txt` prohíbe expresamente a los robots de IA. Tennis Temple: 403 de Cloudflare. Tennis Explorer: la red
    del instituto lo bloquea por DNS. Tennis TV: sólo el circuito ATP. atptour.com y Sofascore: 403 (ya descartadas).

## United Cup (`unitedCup` de `livescore.js`, `united-cup.js`; desde el 31-12-2026)

ESPN no la trae (comprobado en sus marcadores de la ATP y la WTA de 2025, 2026 y 2027) y la API de la WTA la tiene en el calendario
(id 2084, del 1 al 10 de enero, en Perth y Sídney) sin un solo partido. Los PDF de ProTennisLive (`/posting/<año>/9900/`) tampoco
sirven: el de 2027 es una plantilla y el de 2026 no se deja leer. **El 31-12-2026 Hugo decidió sacarla de LiveScore**, de la misma API
que los Challenger y con las mismas reservas de arriba. Es una excepción sólo para la United Cup: no la amplíes a otros torneos sin
otra decisión.

- **Peticiones:** las de los días que ya se piden para los Challenger (`dayFeeds`), más la fase de cada grupo para saber los países
  (`stageCountries`, 30 min de caché). Nada más.
- **Qué es cada partido.** LiveScore da en la misma fase (`Ccd` `united-cup`, «United Cup: Group A»…) el individual masculino, el
  femenino y el dobles mixto, sin decir cuál es cuál. Los de dos jugadores por lado son el mixto (`unitedCupDoubles`, ids
  `dbl:uc:<Eid>`, `mixed: true`) y van por la ruta de dobles, sin modelo ni recomendaciones. A cada individual se le busca a los dos
  jugadores en los rankings hasta el 1000 de la ATP y la WTA (`listOf` de `ranking.js`, sin fotos; `playersIndex` y `assignCup` de
  `united-cup.js`, con pruebas en `server/test/united-cup.test.js`): el circuito es aquel en el que están más de los dos. Si no se sabe
  (no está ninguno, o cada uno en uno), el partido no sale y se dice una vez en el registro («no sé si X - Y es de la ATP o de la
  WTA»): con el circuito equivocado, el modelo buscaría al jugador entre los del otro y la placa diría ATP en uno de la WTA.
- **Ids.** El partido es `uc:<Eid>`, con `tour` `atp` o `wta`, `source: 'LiveScore'` y sin `level`: no es un Challenger, así que entra
  en el modelo, las recomendaciones y las lecturas programadas como cualquier torneo de la ATP y la WTA. El jugador que está en el
  ranking de ESPN se queda con su id de ESPN, su puesto y su bandera. Al que no está (del 151 en adelante en la ATP, como Rune en
  2027) se le busca en el buscador de ESPN (`site.web.api.espn.com/apis/search/v2`, `espnFromSearch`: sólo un tenista de ese
  circuito con el mismo nombre), una vez por jugador y guardado 7 días. Si tampoco sale (Shevchenko), se queda con el id de
  LiveScore (`ls<id>`). Su ficha y sus estadísticas salen entonces de TennisMyLife por el nombre (`byName` de `index.js`: en la ATP
  y la WTA, un id que no es un número es un nombre), como las de los Challenger; en la WTA no hay ficha. Su próximo partido y sus
  líneas están en la ficha del partido.
- **País y ronda.** El país es el del ranking: LiveScore pone «England» a quien juega por Gran Bretaña. La ronda se traduce a
  «Grupo A»…, «Cuartos de final», «Semifinales» y «Final» (`cupRound`).
- **Lo que funciona como en cualquier torneo:**
  - la lista, en el panel «United Cup» con la placa de su circuito; en el menú, «United Cup · ATP», «United Cup · WTA» y
    «United Cup · Mixtos» (`isCup` de `TennisList.tsx`, `sectionOf` de `TennisMatches.tsx`);
  - el directo y los puntos del juego, de LiveScore (`withPoints`, por `source`);
  - las lecturas programadas de cuotas: Winamax y Betway la tienen;
  - las recomendaciones del modelo, con la superficie de TennisMyLife;
  - la resolución de apuestas: `settle.js` busca el resultado por id en `/api/tennis/games`, y el de los mixtos en `/doubles`;
  - `checkRivals` no toca los de LiveScore.

## Previa de los Challenger (`server/services/tennis/protennislive.js` y `ptlpdf.js`)

De ProTennisLive, la web oficial de resultados de la ATP (sin `robots.txt`): cada torneo publica en
`www.protennislive.com/posting/<año>/<id ATP>/` el cuadro de la previa (`qs.pdf`), el orden de juego del día (`op.pdf`) y el
cuadro final (`mds.pdf`).

- **Cuadro final** (`parseEntries`): sólo la columna de los jugadores, para saber cómo entró cada uno (PR ranking protegido, WC, Q,
  LL, SE…). Va en `entry` de los jugadores de los Challenger de LiveScore (`entryOf`, por la ciudad y el apellido) y lo usa el motor
  de los Challenger para el aviso de ranking protegido y el riesgo de retirada. Se lee de los torneos con la previa leída o cuya
  ciudad sale en LiveScore esa semana, desde tres días antes del lunes: cada 3 h hasta que sale y luego cada 6 h.

- **Qué torneos:** el id ATP de un Challenger se repite de un año a otro. Se prueban los de la misma semana (con una de margen) de
  los dos años anteriores, sacados del histórico de Sackmann por el servicio `challenger` (`GET /internal/challenger/torneos`, sólo
  por la red de Docker), y los de las ciudades que LiveScore ya tiene esa semana. Vale el que trae las fechas de esta semana o de
  la siguiente (la previa de la siguiente es este fin de semana). Un torneo nuevo, que no se jugaba hace un año como Challenger
  (Metz en 2026), no sale. Antes de publicarse el cuadro hay una hoja de aviso de 2-3 KB: se trata como si no estuviera.
- **Cada cuánto:** los PDF los sirve la caché de Cloudflare 5 min (`max-age=300`), así que preguntar más a menudo no da nada
  nuevo. De viernes a martes de la semana del torneo, cada uno cada 5 min de 7 a 23 h del torneo y cada 30 min de noche; antes,
  cada 3 h hasta que sale el cuadro; con la previa acabada, cada 6 h. Peticiones condicionales (`ETag`): si no ha cambiado
  responde 304 sin el PDF. De una en una, como poco a 8 s; con un 429 se para 5 min y se espacia el doble (vuelve a bajar tras 20
  buenas). Lo leído se guarda en `tennis.cache` (`ptl:<año>-<id>`). Estado: `GET /internal/tennis/previa` del servicio tennis.
- **Los PDF** son páginas impresas con Chrome: fuentes CID con `ToUnicode` y los anchos de cada glifo (`/W`), con lo que se juntan
  los trozos que Chrome parte al ajustar el espacio entre letras ("MORIY" + "A, Hiroki"). El cuadro: posición, siembra, entrada
  (WC, Alt…), "APELLIDO, Nombre" (cortado con "…" si no cabe) y país; los ganadores van en la columna de la ronda siguiente a media
  altura entre los dos de los que salen, y se asignan por la altura y el apellido; el resultado va desde el que gana ("62 67", "6",
  "62" = 6-2 6-7(6) 6-2; "Walkover"). El orden de juego: la pista es la columna, la hora la etiqueta del turno ("Starts At 10:00",
  "Not Before 13:00"; "Followed By" = el anterior + 1 h 30, aproximada), y la hora local se pasa a UTC con la zona de la ciudad
  (`zoneOf`; en países con varias zonas, si la ciudad no está, la más habitual y la hora sale aproximada).
- **Los partidos** van en `GET /api/tennis/games` y `/days` con `level: 'challenger'`, `source: 'ProTennisLive'`, id
  `ptl:<año>-<id>-<ronda>-<n>` y ronda «Previa, 1.ª ronda» … «Previa, ronda final», en el panel del torneo de LiveScore de la misma
  ciudad. Sin orden de juego, el día se cuenta hacia atrás desde el de la ronda final (domingo si no se sabe) y la hora sale "por
  confirmar". Sin directo ni puntos: el resultado llega con el cuadro, a los 5 min como mucho. Como el resto de la previa, no entran
  en las lecturas de cuotas ni en el motor de los Challenger.
- Las pruebas (`server/test/ptl.test.js`) usan trozos con la forma de los PDF de Sídney, Champaign y Montevideo de noviembre de 2026.
  Si cambian el diseño de los PDF, la lectura deja de entenderlos y lo dice en el registro (`no se entiende el cuadro de <id>`).

## Puntos del juego (`server/services/tennis/points.js`)

ESPN sólo da los juegos de cada set. Los puntos (15-30, 40-AD) y quién saca van en `points` de `GET /api/tennis/games` y `/live`:

- **WTA y WTA 125:** API de la web oficial de la WTA (`api.wtatennis.com/tennis/tournaments/<id>/<año>/matches?states=L`), cuyo `robots.txt` no pone límites.
- **ATP:** LiveScore (`Tr1G`, `Tr2G`, `Esrv`), cruzado por nombre con el partido de ESPN. `app.atptour.com` y Sofascore responden 403 y no se intenta saltar.
- **Challenger:** LiveScore, de donde sale el partido entero.
- **0-0 en LiveScore:** no trae los puntos. Se enseña 0-0 sólo si ese partido ya ha dado puntos alguna vez; si no, nada, porque también podría no tener datos.
- **Sólo si cuadra:** si los juegos no coinciden con los de ESPN, `points` es `null`. Una fuente puede ir por detrás: al acabar un tie-break, ESPN daba 6-7 y la WTA seguía en 6-6
  con 5-6. Tampoco se enseña si lleva 5 minutos sin cambiar (lluvia, lesión).
- **Nombres:** se cruzan por palabras, porque ESPN escribe "Li Zongyu" y la WTA, nombre "Zongyu" y apellido "Li".
- **Frescura:** caché de 15 s (la lista de torneos, 6 h) y la interfaz pregunta cada 15 s con partidos en juego. Por eso el marcador de ESPN pasó de 60 a 20 s de caché, con
  la copia en `tennis.cache` limitada a una por minuto. Puede ir por detrás del partido, y no se ha medido cuánto: no hay que fiarse de él para apostar punto a punto.
- Es la API que usa su web, sin documentar: puede cambiar sin aviso. Si falla, el marcador sale igual, sin puntos.

## Estadísticas de juego (`server/services/tennis/tml.js`)

ESPN no da saque, resto ni superficie. Salen de los **CSV gratuitos de TennisMyLife** (`stats.tennismylife.org/data/`: un
fichero por año y por circuito, más los torneos en curso), que se bajan cada 6 h (en curso, cada 30 min) y se guardan en
`tennis.cache`. Se calculan por año, 52 semanas y 3 años, en total y por superficie.

| Ruta | `window.api` | Qué devuelve |
|---|---|---|
| `GET /api/tennis/stats/:tour/:id` | `tennis:stats` | Periodos con resultados, juegos, saque, resto, mejor y peor superficie (mínimo 5 partidos), y balance por rival y categoría |
| `GET /api/tennis/surface/:tour?name=&city=` | `tennis:surface` | Superficie de un torneo, buscándolo por ciudad o nombre |

- **Condiciones de TennisMyLife:** sólo uso personal y no comercial, y no se pueden redistribuir los CSV. Por eso no van al
  repo. **Si la app se fuese a vender o a publicar con anuncios, hace falta su permiso escrito.**
- Cada periodo lleva `tour`: la media de todo el circuito con el mismo filtro, que es la línea central de las barras de saque
  y resto. Los colores de superficie (`SURFACE_COLOR`) están validados para daltonismo sobre el fondo oscuro.
- Los jugadores se cruzan por nombre con ESPN (sin acentos). Si no aparecen, la pantalla lo dice.
- **Fotos** (`server/services/tennis/photos.js`): si en Jugadores no tiene ninguna, el retrato de ESPN. Se mira sólo al abrir una ficha y se guarda el resultado en `tennis.cache`. Sin foto salen las iniciales. Desde el 31-12-2026 no se usan las de Wikipedia (decisión de Hugo): eran fotos de partido, cada una con su fondo, y desentonaban con las demás.
- **Ratio de dominio**: % de puntos ganados al resto entre % de puntos perdidos al saque. Va en la tira de cifras de *Estadísticas* (la última, que en el móvil ocupa el resto de su fila); se calcula en el renderer con los datos de TennisMyLife.
- Se contrastó con la API oficial de la WTA (Swiatek 2026): los porcentajes coinciden con décimas de diferencia, pero faltan
  unos pocos partidos (53 de 58), así que no hay que tomar los totales como cifra oficial. Los W.O. no cuentan.
- Fuentes descartadas: atptour.com y Sofascore (403), Tennis Abstract y tennis-data.co.uk (su `robots.txt` lo prohíbe),
  Sackmann (el repositorio ya no existe), Ultimate Tennis Statistics (se quedó en 2024).

## Estadísticas del partido (`server/services/tennis/matchstats.js`, `src/components/TennisMatchStats.tsx`)

Bajo el marcador, en *Marcador*: aces, dobles faltas, primer saque dentro, puntos ganados con el primero y con el segundo, bolas de
break salvadas y convertidas, juegos al saque y puntos ganados, de los dos jugadores, con selector *Partido / Set N* si hay sets.
`GET /api/tennis/match-stats?tour&date&state&a&b` (nombres como los da ESPN). **ESPN no tiene estadísticas de partido de tenis**
(`statsSource: none`). Fuentes, por este orden:

- **WTA:** la API de su web oficial (`api.wtatennis.com/tennis/tournaments/<torneo>/<año>/matches/<partido>/stats`, la misma de los
  puntos en directo; su robots.txt no pone límites). En directo (se renueva cada minuto) y al acabar, por sets y con lo que duró
  cada uno. El partido se busca por apellidos (`samePlayer` de `points.js`) en los torneos de esos días.
- **TennisMyLife** (ATP y WTA, sólo partidos acabados): las mismas columnas que usa la forma (`w_ace`, `w_1stIn`, `w_bpFaced`…), del
  partido entero. Su fichero del año se actualiza cada semana y el de torneos en curso (`ongoing_tourneys.csv`) a diario, así que en la
  ATP salen al día siguiente o unos días después, según el torneo.

No hay ninguna fuente permitida que dé las de la ATP al acabar: la web de la ATP tiene el muro anti-bots de Cloudflare y LiveScore
las tiene, pero su robots.txt prohíbe `/api/` y se decidió (noviembre de 2026, con la web ya pública) no ampliar su uso para esto.
Sin estadísticas, el panel lo dice y lleva a *Forma de los jugadores*.

## Dobles (`server/services/tennis/doubles.js`, `GET /api/tennis/doubles?date=`)

Desde el 19-11-2026. Salen de lo mismo que ya se pedía: los grupos `mens-doubles` y `womens-doubles` (y los mixtos) del marcador de
ESPN para la ATP y la WTA, y los partidos de dos jugadores por lado de las fases de los Challenger de LiveScore (`challengerDoubles`)
y, desde el 31-12-2026, de la United Cup (los mixtos, `unitedCupDoubles`).
No cuestan ninguna petición nueva.

- **Ruta aparte a propósito.** No entran en `/api/tennis/games` ni `/live`, porque lo que lee esas rutas da por hecho un
  jugador por lado: las lecturas programadas, el modelo y las recomendaciones, el motor de los Challenger, el buscador y los avisos.
  `/days` los cuenta aparte (`doubles` y `doublesLive` de cada día; `total` y `live` siguen siendo los individuales).
- **Forma:** la de un partido individual, con `doubles: true` e id `dbl:<atp|wta|ch>:<id>`. Cada lado es una pareja con la forma de
  un jugador:
  - `name`: «Orlando Luz / Rafael Matos», que es la clave de sus cuotas;
  - `short`: «Luz / Matos», que es lo que sale en las filas;
  - `players`: los dos jugadores.

  Una pareja por saber (sin sus dos jugadores en ESPN) no sale.
- **Súper tie-break:** en los dobles que no son de Grand Slam, el tercer set es un tie-break a 10.
  - ESPN lo da como un set 1-0 con los puntos (`1(10)` / `0(4)`) y LiveScore como un set de 10-7; se deja todo como ESPN (`fixMtb`), con `mtb: true`.
  - En la ficha sale como «Súper tie-break».
  - La resolución (`settle.js`) sólo resuelve sola el ganador y los dos primeros sets: los juegos del partido y el tercer set de esos partidos van a mano, porque cada casa cuenta el tie-break a su manera.
  - Los mercados propios de Winamax (`wmx|`) de un dobles, siempre a mano.
- **Cuotas, sólo a mano** (*Actualizar cuotas*): el programador nunca los ve, y `odds-window.ts` lo dice.
  - El partido del trabajo lleva `doubles`, y el lector busca en los torneos de dobles: en Winamax, «CH75 Sydney, Dobles» o «ATP - Finals, Dobles» (la ciudad y «dobles»); en Betway, sólo los enlaces de dobles (`rankTennisGroups`).
  - Betway no tenía los dobles de los Challenger en noviembre de 2026; Winamax sí.
- **Emparejar parejas:** se parte por la barra el nombre de la casa («Luz O. / Matos R.», «Matos/Luz»), y cada mitad tiene que casar con un jugador distinto de la pareja, en cualquier orden.
  - Está en `teamScore` (`server/services/odds/equipos.js`), `winamaxFind` (`server/lector/winamaxfind.js`) y `pageFind`. Los dos últimos corren dentro de la página y llevan su copia.
  - Sólo cuenta como pareja un nombre con « / » y nombre y apellido a cada lado, para no tocar «Bodø/Glimt».
  - Un individual de tenis no casa con un nombre con barra: antes, Pavic-Luz se habría quedado con el dobles de los dos.
  - Si no se reconocen las dos parejas, la lectura de Winamax no se guarda: con el orden supuesto, las cuotas salían cambiadas de lado.
- **Interfaz:**
  - interruptor *Dobles* (`tennis-doubles`), con un panel por torneo detrás de los individuales de su nivel. Encendido de entrada
    desde el 19-11-2026: apagado, nadie lo encontraba y parecía que no había dobles. La tira de días los suma sólo si está encendido;
  - en las filas, las dos banderas de la pareja;
  - la ficha sólo tiene *Marcador* y *Cuotas*;
  - un enlace a `/tenis/partido/dbl:…` abre la ficha aunque el interruptor esté apagado.

## Cuotas

- Winamax: deporte 5; si el partido no está en la portada, se buscan los torneos por la palabra más larga del nombre del
  torneo. Betway: `sports/cat/tennis`.
- Normalizador: ganador, hándicap de juegos, total de juegos y juegos de cada jugador, del partido y de cada set
  (periodos 21-25). "Ganará un set", el hándicap de sets y "Victoria y total de juegos" no se confunden con ellos: van
  como mercados propios.
- Lecturas programadas: sólo los partidos del cuadro final (no la previa) que empiezan en las próximas 3 horas, porque
  hay decenas al día.

## Interfaz

- *Partidos*: tira de días, filtro por estado, interruptores *Previa* (oculta la previa por defecto) y *Cuotas*,
  partidos agrupados por torneo (los Grand Slam primero). En juego, cada fila enseña sets ganados, juegos del set y puntos del juego. La ficha tiene marcador grande (sets ganados) y las pestañas
  *Marcador* (set a set con tie-breaks, puntos del juego y quién saca), *Cuotas* y *Forma de los jugadores*.
- *Forma de los jugadores* (`src/components/TennisRecent.tsx`, arriba, y la comparación de estadísticas debajo), como en las apps de
  resultados: selector con cada jugador y el cara a cara (H2H) en medio; los partidos, agrupados por torneo (circuito, superficie y
  ciudad en la cabecera) y, en cada fila, la fecha y la ronda, los dos jugadores con su bandera (el ganador en negrita), los juegos de
  cada set, los sets ganados y la G o la P del jugador elegido; cinco por página. Los de cada jugador salen de su perfil
  (`/api/tennis/profile`, ESPN o TennisMyLife), que ahora trae la superficie de cada torneo (`surface`) y, en los de TennisMyLife,
  su nivel (`level`: 'C' es Challenger). El cara a cara junta lo de los dos perfiles con los tres años de TennisMyLife
  (`GET /api/tennis/h2h/:tour?a=&b=`, `headToHead` de `tml.js`, por los nombres), sin repetir el mismo partido (mismo marcador y
  fechas a menos de 16 días: TennisMyLife pone el lunes de la semana del torneo). Antes sólo miraba los últimos torneos de ESPN y
  salía 0-0 entre jugadores que se habían enfrentado muchas veces.
- *Jugadores*: rankings de la ATP y la WTA hasta el 1000 (`server/services/tennis/ranking.js`), de 100 en 100, con buscador por nombre o
  país, la subida o bajada de cada jugador y su foto. Al pulsar uno se abre su ficha (`src/components/TennisPlayerSheet.tsx`), que también
  se abre desde *Forma de los jugadores* (el nombre de cualquier jugador de sus filas). Desde el 31-12-2026 (decisión de Hugo) su cabecera es la
  de la ficha del luchador de MMA, una sola pieza para las dos (`CabeceraFicha` de `src/components/CabeceraFicha.tsx`, clases `bk-hero`): la foto
  en la banda del color del circuito (ATP y Challenger azul, WTA morado), el nombre con la bandera, sus datos y debajo el ranking, la
  temporada y los títulos. La foto ya no va en una columna dentro de *Estadísticas*. En estrecho el nombre se parte en líneas en vez de
  cortarse.
  - **ATP**: del 1 al 150, el oficial de ESPN (no da más, y la web de la ATP responde 403). Del 151 al 1000, aproximado: el puesto de
    cada jugador en su último partido ATP o Challenger del último año (`lastRanks` sobre el dataset `challenger` de TennisMyLife), con
    `approx` (el día del torneo) y su ficha de TennisMyLife (`profile: 'challenger'`). Faltan los que sólo juegan ITF (en diciembre de
    2026 salían 882 de 1000) y puede haber dos con el mismo puesto de semanas distintas.
  - **WTA**: la oficial hasta el 1000 (`api.wtatennis.com`, `movement` = puestos que sube); las del top 150 de ESPN llevan su id para la
    ficha y el retrato; las demás no tienen ficha.
  - **Fotos** (`fotos.js`, tabla `tennis.fotos`): por circuito y nombre (`atp|max wiskandt`; los Challenger van con la ATP). Manda la
    que sube un administrador (la cámara de cada fila: se recorta en cuadrado de 400 px y se guarda en JPEG; JPEG, PNG o WebP de 600 KB
    como mucho, comprobado por sus primeros bytes). Si no, el retrato de ESPN, que se busca solo poco a poco (una pregunta
    por segundo; los que no tienen id de ESPN, los de los Challenger, no preguntan nada). Sin Wikipedia desde el 31-12-2026: la migración
    `004_sin_wikipedia.sql` borra las que había. Las que no aparecen se vuelven a buscar a los 30 días; una quitada por un administrador, nunca.
    Las subidas y las de SofaScore se sirven sin su fondo blanco, para que vayan sobre oscuro como en la tarjeta de Telegram
    (`paraServir` de `server/shared/recorte.js`, en WebP; la última cifra de `?v=` es esa forma, `FORMATO`). Son también las de las tarjetas
    del canal de Telegram (`fotoDe`, `GET /api/tennis/foto-de`).
  - **Fotos de SofaScore** (`sofascore.js`, recuadro *Fotos de SofaScore* de Jugadores y el enlace de cada fila, sólo administradores): van
    detrás de las subidas a mano y delante de ESPN, y nunca pisan una subida ni una quitada. SofaScore responde 403 a los
    programas en su web y su API (también el `robots.txt`): no se piden desde el servidor ni se finge ser un navegador. Lo que llega es lo
    que el administrador ve en su navegador: el marcador (`src/lib/sofascore-marcador.ts`) copia los enlaces de los jugadores de la página
    de SofaScore abierta (`/tennis/player/<nombre>/<número>`) y se pegan en la app (`POST /api/tennis/fotos/sofascore`; uno suelto con
    `PUT /api/tennis/foto/sofascore`). Se emparejan por nombre con los dos rankings (`emparejar`: los mismos nombres en cualquier orden, o
    uno dentro del otro con dos en común; si dos se parecen igual, no se asigna) y las fotos se bajan de `img.sofascore.com`, que sí
    responde, de una en una cada 1,5 s, y se guardan. Desde el 31-12-2026 lo pegado va a la cola común con fútbol y MMA
    (`importador` de `server/shared/sofascore.js`): se puede pegar página tras página, y no se baja la de quien ya la tiene con el mismo
    número ni la de quien tiene una subida o una quitada. La imagen que sale igual para tres jugadores o más es la silueta de «sin foto»
    (`tennis.sofascore_siluetas`) y no se guarda. Su número de SofaScore va en `sofa`. El equipo dice tener permiso de SofaScore de
    palabra (diciembre de 2026). La web de la ATP no se usa: responde 403.

## Perfil del tenista: pestaña *Líneas* (`src/components/TennisLines.tsx`, `src/lib/tennis-lines.ts`)

Desde el 20-11-2026, en la ficha de cada jugador de la ATP y la WTA, junto a *Estadísticas* y *Resultados*. Es el analizador de
jugador del baloncesto adaptado al tenis.

- **Mercados:** sus juegos ganados, los juegos del partido, su hándicap de juegos, sus aces, sus sets ganados y sus dobles faltas.
  Son las líneas de jugador que dan las casas: «Juegos de X» (Winamax en casi todos los partidos, Betway en la mitad), el hándicap,
  el total y «gana un set» casi siempre, y los aces sólo en partidos grandes (cuotas guardadas, noviembre de 2026).
  - Las dobles faltas no las calcula el modelo ni las dan las casas: sólo se enseña su histórico.
  - El ganador se lee como «más de 1,5 sets» (2,5 a cinco sets).
- **Su histórico:** `GET /api/tennis/gamelog/:tour/:id` (pública, como `/stats`) devuelve sus partidos de TennisMyLife uno a uno
  (`gamelogOf` de `tml.js`), con los juegos, sets y tie-breaks desde su lado, sus aces, dobles faltas y breaks, y el ranking del rival.
  - La fecha es el lunes de la semana del torneo: TennisMyLife no da el día.
  - Los W.O. no entran. Las retiradas tampoco cuentan para las líneas (`usable`): con medio partido los juegos no dicen nada, y las
    casas anulan esas apuestas.
  - Con él salen la gráfica de sus últimos 20 frente a la línea (por superficie, de entrada la del próximo torneo) y los tramos:
    últimos 10, 52 semanas, misma superficie, contra el top 20 y contra el resto, cuando gana, cuando pierde y a cinco sets.
- **Su próximo partido:** `GET /api/tennis/picks/player/:tour/:id`, que pide cuenta porque va bajo `/picks`.
  - Lo busca por su id de ESPN en los próximos 7 días (`nextMatchOf`, los mismos marcadores que la lista).
  - De ahí sale `playerLines` (`picks.js`): lo que espera el modelo de cada mercado y la escalera de líneas de medio punto, con la
    probabilidad de superar cada una. Funciona también sin cuotas, con la probabilidad del modelo sola.
  - Con cuotas, añade sus recomendaciones de ese partido: las suyas y los totales del partido.
- **Mismas cifras que las recomendaciones:** el cálculo del partido está en `matchContext` y lo comparten `picksFor` y `playerLines`.
  `server/test/tenis-lineas.test.js` comprueba con un circuito falso que `picksFor` da lo mismo que antes de separarlo, y que las
  líneas del perfil son las del partido. No se tocó ningún parámetro del modelo.
- **Valor:**
  - El panel de valor (`ValuePanel`) sale con las cifras del servicio y el veredicto común de `value.ts`. Sólo en las líneas que dan
    las casas y que son de Más / Menos (sus juegos, el total y sus aces); en el hándicap y los sets, sus cuotas con su botón.
  - «Líneas con valor» enseña las que pasan la regla común (valor ≥ 2 % y fiabilidad ≥ 55). Si no hay ninguna, las tres que más se
    acercan, no las más probables: esas pagan poco y tienen el peor valor.
  - Sin cuenta se ve sólo el histórico.
- **Jugadores de Challenger:** su pestaña tiene sólo el histórico (sin próximo partido, modelo ni valor): los Challenger no entran
  en el modelo de tenis y sus recomendaciones son las de su motor.
- **Fuera por ahora:** un modelo de dobles faltas (habría que medirlo con `backtest.js`).

## Noticias (`server/services/tennis/news.js`, `src/components/TennisNewsDay.tsx`; desde el 31-12-2026)

Tercer botón de la lista (*Partidos / Recomendaciones / Noticias*) y pestaña *Noticias* de la ficha del partido, por decisión de Hugo.
Lo común está en `server/shared/news.js`, como en fútbol, baloncesto y MMA.

- **Cada tenista hace de equipo**, como cada luchador en MMA.
  - Su clave es su id de ESPN o, si no lo tiene (Challenger, previas de LiveScore), `n:` y su nombre sin acentos
    (`n:jesus-martinez-ruiz`). La cuentan igual `newsKeyOf` del servicio y `tennisNewsKey` de `src/lib/tennis-news.ts`.
  - `GET /api/tennis/news?teams=3782,n:…` (40 como mucho) da las de los últimos 5 días, lo más nuevo primero. Es pública, como las
    de los otros deportes.
- **Fuentes**, todas gratuitas y con el robots.txt mirado el 31-12-2026:
  - ESPN: `/sports/tennis/atp/news` y `/wta/news`, que traen a los tenistas en sus categorías `athlete`, con el mismo id que los
    partidos.
  - RSS de tenis de Mundo Deportivo, AS, BBC Sport y The Guardian. El tenista se busca por su nombre entero, nunca por el apellido
    solo: hay muchos repetidos (los Cerúndolo, los Zverev, las Pliskova).
  - Se leen como las demás: cada 2 min los RSS y cada 3 los de ESPN, con peticiones condicionales.
- **A quién se unen:** a los tenistas de los partidos de ayer a dentro de 7 días (`upcomingPlayers` de `index.js`, 10 min en
  memoria).
  - De ayer a mañana, con los Challenger y las previas, que ya están en caché.
  - De pasado mañana en adelante, los marcadores de ESPN, guardados media hora, y la United Cup, que sale de LiveScore, una vez
    cada 6 h (una petición por día): así casi no se pide más a LiveScore.
  - Sin los dobles: una pareja no es una persona y su nombre no casa con nada.
- **Quién no juega:** como en MMA, lo que dice la frase es del que va delante (`subject`). «Alcaraz se borra del torneo y Sinner
  pasa a ser el primer cabeza de serie» es de Alcaraz. Además de lo de siempre («withdraws from», «pulls out of»), son baja «se borra
  del», «renuncia a jugar / disputar» y «no disputará» (pruebas en `server/test/noticias.test.js`).
- **Avisos:** si uno se borra o llega tocado, `bets` avisa a quien tiene una apuesta pendiente del partido, también a la de su rival,
  y a quien lo sigue (`fromNews` y `newsTargets` de `alerts.js`, preferencia `news`).
- **Pantalla:** hay días con más de 100 partidos, así que pide de una vez las noticias de todo el día y sólo enseña los partidos que
  tienen alguna.
  - Cada partido va con la cabecera de baloncesto y MMA (`bk-nh`) sobre la pista de su superficie, gris si no se sabe
    (`TennisNewsHead.tsx`, `tenis-noticias.css`), y sus noticias en tarjeta.
  - Arriba, «Vuelven» con quien las noticias dan por recuperado.
- No cambia el modelo ni las recomendaciones.

## Pendiente

- Dobles: sin modelo ni recomendaciones. No hay histórico de dobles reciente y gratuito: el de Sackmann acaba en 2020 y sólo tiene
  la ATP, y TennisMyLife no tiene dobles (comprobado el 19-11-2026).

## Recomendaciones (`server/services/tennis/model.js` y `picks.js`, `src/lib/tennis-picks.ts`, `src/components/TennisPicks.tsx`)

Igual que en el baloncesto, en la ATP y la WTA (los Challenger tienen su propio motor, arriba). Hay tres sitios:

- La pestaña *Recomendaciones* de cada partido sin empezar.
- La pantalla *Recomendaciones*, que se abre con el selector *Partidos / Recomendaciones* de arriba (se entra siempre en *Partidos*). Junta los partidos con cuotas de las próximas 24 horas o de un día, y se puede quedar en la ATP, en la WTA o en un solo partido. Ocupa todo el ancho: los filtros, la mejor opción en grande y las tres listas en tarjetas.
- La banda *Las mejores del día* de la lista, con la mejor de cada partido (primero las que tienen valor) y el enlace a la pantalla.

Las tres usan el mismo tablero:

- **Filtros:** tipo de apuesta (ganador, hándicap de juegos, total de juegos, sets, saque y primeros juegos, aces u otras), partido entero o un set suelto, cuota mínima (de 1,50 en adelante) y *Sólo con valor*. Se guardan en `localStorage` (`tennis-picks-2`).
- **Orden:** por valor (por defecto) o por probabilidad.
- **Contenido:** la mejor opción y tres listas.
- **Al pulsar:** una recomendación de la pantalla abre su partido, y la cuota la manda al cupón.
- **De qué circuito es** (desde el 19-11-2026; `CircuitBadge` y `CircuitMark` de `src/components/tennis-logos.tsx`): el tablero de
  varios partidos se titula «ATP y WTA» (o sólo el que haya) con sus logos, como el de los Challenger debajo con el suyo. Cada
  recomendación lleva el logo de su circuito delante del partido, también en *Las mejores del día*, y el filtro de circuito
  enseña los logos. Antes las dos secciones se parecían tanto que no se veía de cuál era cada recomendación.
- **Aspecto** (desde el 31-12-2026, decisión de Hugo: el de las recomendaciones de la NBA; `src/components/TennisPickCard.tsx` y
  `tenis-picks.css`): la mejor en grande (`TennisTopPick`, con `pick-hero.css`: la foto, la línea, probabilidad, valor, cuota justa,
  fiabilidad y «Últimos 10») y las listas en tarjetas pequeñas (`TennisPickCard`, con `SMALL_LIST`). El dibujo de la tarjeta es la pista
  vista desde arriba: la red separa la mitad de la apuesta, del color del circuito (ATP azul, WTA morado, Challenger gris azulado), de la
  del jugador, del color de la superficie, con su foto en un círculo oscuro y su bandera. En las apuestas del partido (totales, número de
  sets, tie-break) salen las dos caras. Los Challenger usan la misma tarjeta (`ChallengerPicks.tsx`). Verde, sólo lo que sale a cuenta.

Rutas:

- `GET /api/tennis/picks?date=&id=`: un partido.
- `GET /api/tennis/picks/board?date=`: los partidos sin empezar de un día, sin la previa ni los cruces sin rival. Devuelve también los que aún no tienen cuotas. Se guarda un minuto.
- `GET /api/tennis/picks/day?date=`: de cada partido del tablero, la más fiable y la más complicada según el servicio (la usaba la portada *Hoy*, ya quitada).

Cada partido trae también `top`, `easy` y `hard`: la selección de siempre del servicio (la más fiable, tres fáciles y tres complicadas, de familias distintas). Es un resumen del partido, también desde 1,50; no es lo que enseña la pantalla.

El servicio pide las cuotas a `odds` (`quiet: true`: sólo lee) y devuelve todas las líneas que no descarta. La interfaz las filtra y las reparte (`src/lib/tennis-picks.ts`).

**Modelo.** Sale del historial de todos los niveles (abajo), reproducido en orden y sin mirar nunca al futuro:

- Elo general y por superficie (la retirada no cuenta) y puntos al saque y al resto *por encima de la media de cada condición*, con los partidos recientes pesando más y corregidos por el rival. Pista dura bajo techo es una condición propia: mezclarlas daba 0,7 juegos de menos bajo techo y 1,4 en hierba.
- `logit(p) = wElo·logit(Elo) + wStats·logit(estadísticas)`, más los puntos del ranking (`wPts`), la edad (`wAge`) y, en la ATP, la
  actividad (`wWk`, `wRest`), con pesos por circuito (`LEVELS` de `model.js`) ajustados con 2022-2024 y comprobados con 2025-2026.
- Punto → juego → set → partido se calcula exacto, promediando la forma del día (`formSd`). De esa distribución salen ganador, sets, hándicaps, totales, juegos de cada jugador, sets sueltos, tie-break, resultado exacto, set a cero, par o impar y combinaciones.
- Con el saque de cada uno (`holdProb`, `gameScores`, `afterGames`, `firstBreakA`) salen el primer juego al saque de cada jugador y su marcador exacto, cómo van tras 2, 4 o 6 juegos y quién rompe primero. Quién saca primero no se sabe: mitad y mitad.
- **Aces** (`aceRates`, `acesTail`): aces por punto al saque de cada jugador frente a los esperados ante sus rivales, y los que le hacen al resto, sobre la media de la pista; los partidos recientes pesan más (`aceHalfLife`) y con poca muestra manda la media (`acePrior`). Los puntos al saque salen del largo del partido. Para cada largo, una binomial negativa (`aceSize`), y una corrección de la media por circuito (`aceScale`). Los "Total de aces (logros)" de Winamax no se usan: sus cuotas no son las de un partido (a Sabalenka, que hace 4 o 5 de media, le daban un 58 % de llegar a 10), y parecen del torneo entero.

**Mezcla con la casa.** La probabilidad final mezcla modelo y casa sin margen en logit: 25 % el modelo (10 % con poca muestra y en los Challenger, `W_CHALLENGER`, éste sí medido), y menos cuanto mayor es la discrepancia. El 25 % es una decisión, no una medida: con las cuotas nuestras sólo hay 44 partidos resueltos de la ATP y la casa y el modelo empatan. Los partidos se recalculan con la probabilidad final para que todos los mercados cuadren.

**Lo que dice la casa** (`marketProb` y `fairOf` de `picks.js`, desde el 31-12-2026). Medido con nuestras cuotas de noviembre y diciembre de 2026:

- *Quitar el margen.* Las casas cobran más en las cuotas altas, así que cada probabilidad se eleva a una potencia hasta que suman 1. Acertó más
  que repartir el margen por igual en el ganador (t 2,6), los juegos de un jugador (2,8), el ganador de un set (2,1), el tie-break (2,0) y los
  sets (1,3-1,5). En las escaleras de total y hándicap y en el set a cero, no: ahí se reparte por igual (`evenMargin`).
- *Qué casa manda.* En las 1.360 líneas de 157 partidos que tenían Winamax y Betway, Winamax acertó más (log-loss 0,6451 frente a 0,6483) y
  darle peso a Betway sólo empeoraba: Betway cuenta 0,25 y las demás 1 (`BOOK_WEIGHT`). Así, cuando Betway paga por encima de lo que dice
  Winamax, sale como valor en vez de compensarse con la media. Es poca muestra (t 1,5).

**Cuota mínima: 1,50** (desde el 31-12-2026, decisión de Hugo). Está en tres sitios que tienen que ir igual: `MIN_PICK` de `picks.js` (la
selección del servicio y lo que cuenta para el beneficio), `MIN_PRICE` de `src/lib/tennis-picks.ts` (la interfaz) y `MIN_PRICE` de
`server/services/bets/alerts.js` (los avisos de valor). En los Challenger, `shownChallenger` de `ChallengerPicks.tsx`: los picks del motor por
debajo se siguen guardando para medirlos, pero no se enseñan. Las líneas que pagan menos se siguen calculando para el plan de apuestas y para
valorar una combinada. Lo que pierde apostar a ciegas al ganador en Winamax (507 partidos): por debajo de 1,50, un 0,3 %; de 1,50 a 2,00, un
3-4,6 %; de 2 a 3, un 14,4 %; por encima de 3, un 38 %. O sea, el mínimo deja fuera el tramo en que la casa se queda menos, y por eso las
complicadas necesitan mucho más para salir a cuenta.

**Selección.** El servicio descarta lo que nunca se recomienda:

- discrepa de la casa en más de 20 puntos;
- cuota fuera de 1,15-15 (en las listas, desde 1,50);
- probabilidad < 15 %;
- valor < −12 %;
- fiabilidad < 35.

Del resto, en la interfaz:

- *La mejor opción* (`topOf`), como en el baloncesto: la de más valor entre las que lo tienen, con cuota de 3 como mucho y probabilidad ≥ 35 %. Si ninguna lo tiene, *La más fiable*: probabilidad ≥ 55 %, fiabilidad ≥ 55 y valor ≥ −3 %; un set suelto cuenta algo menos. Puede no haber ninguna. Cambia con el foco de la semana (`src/lib/focus.ts`).
- *Más fáciles*: probabilidad ≥ 55 %. *Equilibradas*: de 42 a 55 %. *Más complicadas*: menos del 42 % y cuota ≥ 2,20; contra el favorito, sólo con valor ≥ 3 %. En las tres, valor ≥ −5 % (−10 % con un tipo de apuesta elegido, para comparar sus líneas) y fiabilidad ≥ 40. Los tramos eran 60 y 45 %: a 1,50 la casa ya dice como mucho un 63-64 %, y *Más fáciles* se quedaba vacía.
- *Con valor*: valor ≥ 2 % y fiabilidad ≥ 55, lo mismo que en el baloncesto.
- Repeticiones: con *Todo* sale una línea por tipo de mercado y partido, y al mejor de tres «Gana X 2-0», «X -1,5 sets» y «Y no gana ningún set» son la misma apuesta y sale una (`ideaOf`). Con un tipo elegido salen todas sus líneas, para compararlas. En la pantalla de varios partidos, como mucho unas pocas de cada partido por lista (`capOf`): 8 con hasta 3 partidos, 4 con hasta 8 y 2 con más. Con dos siempre, un día con pocos partidos (diciembre, fuera de temporada) dejaba cuatro o cinco opciones en total; con 8 partidos o menos, la pantalla lo dice.
- Fiabilidad 0-100: datos de los jugadores, acuerdo modelo-casa sobre el ganador, tipo de mercado y cuotas. Se descarta lo que discrepa más de 20 puntos de la casa: suele ser un mercado mal leído o algo que el modelo no sabe.

**Historial de todos los niveles** (`server/services/tennis/niveles.js`, desde el 31-12-2026). Con sólo el circuito principal, de un jugador que
sube de los Challenger o de los ITF no se sabía casi nada, y de cualquiera faltaba buena parte de sus partidos. Ahora cuentan también los
Challenger, las previas de la ATP y los ITF y, en mujeres, las previas, los WTA 125 y los ITF:

- **Fuentes** (`SOURCES`): TennisMyLife (circuito principal, Challenger y previas de la ATP, al día) y el archivo de Jeff Sackmann, la misma
  copia que usa el motor de los Challenger (CC BY-NC-SA 4.0; acaba en junio de 2026). Un partido que está en dos cuenta una vez
  (`mergeLevels`: los mismos jugadores en el mismo mes). Nada de esto va al repo.
- **La foto.** Son unos 200.000 partidos desde 2019: se recorren una vez, año a año, y en `tennis.cache` (`niveles:atp` y `niveles:wta`, fuera de
  la limpieza de los 7 días) queda cómo estaba cada jugador al acabar un mes, 5 MB y 3,5 MB. Luego sólo se añaden los partidos de después, y
  la foto avanza sola cada mes. La primera vez tarda 55 s la ATP y 26 s la WTA y el servicio llega a usar unos 520 MB; después, unos 180.
  Mientras no está, el modelo usa sólo el circuito principal con los pesos de antes (`MAIN_ONLY`). Si cambias el Elo o lo que guarda
  la foto, sube `VERSION`.
- Los jugadores de la ATP y los Challenger comparten estado, cada circuito con sus pesos.

Sobre partidos de 2025 y 2026, con los pesos ajustados sólo con 2022-2024 (`backtest.js <carpeta CSV> atp|wta 20250101`; con `principal` al
final, el modelo de antes):

| | ATP (5.523) antes → ahora | WTA (4.974) antes → ahora |
|---|---|---|
| Log-loss del ganador | 0,6088 → 0,5943 | 0,6025 → 0,5926 |
| Brier del ganador | 0,2112 → 0,2054 | 0,2085 → 0,2044 |
| Log-loss del total de juegos | 0,6569 → 0,6539 | 0,6503 → 0,6488 |
| Log-loss del hándicap de juegos | 0,6027 → 0,5961 | 0,6329 → 0,6252 |
| Log-loss del 1.er set | 0,6385 → 0,6290 | 0,6345 → 0,6287 |
| Dice 75 % → pasa | 75,7 % | 74,2 % |
| Juegos por partido: real / modelo | 25,91 / 25,83 | 22,01 / 22,01 |

Mejora en los cuatro semestres de la prueba (ATP: t de 2,4 a 3,6). El Elo pesa ahora el doble y los puntos del ranking y la edad, casi nada:
suplían lo que faltaba. En los Challenger de 2026 (7.677): ganador 0,6160, total 0,6610, hándicap 0,6227.

- **Actividad** (`activity` de `model.js`): cuántos torneos ha jugado en las cinco semanas de antes y si lleva más de 45 días sin competir.
  En la ATP baja el log-loss 0,0027 (4,9 veces su margen de error); en la WTA y los Challenger no aporta y no entra. Recoge lo que
  hacía `FORM_BETA` (abajo), que con este historial ya no se suma.
- **Probado y descartado** (no mejoraba, o menos que su margen de error): otra velocidad del Elo, menos peso a los niveles bajos, partidos
  recientes a 300 días en vez de 200, el margen de la victoria, lo bien o mal que le ha ido últimamente frente al modelo (en general y por
  superficie), el cara a cara, la altura, volver de una retirada y las horas jugadas una vez puesta la actividad. Empezar en 2022 en vez
  de en 2019 es peor (t −2,1).

**Frente a las casas** (nuestras cuotas de noviembre y diciembre de 2026). En los Challenger la casa sabe mucho más: en 454 partidos, log-loss
0,5449 su cierre y 0,5709 el modelo, y lo mejor era darle al modelo un 10 %. En la ATP, 44 partidos: 0,5476 y 0,5479, no dice nada. Ninguna
regla probada ganaba dinero de forma clara, y las recomendadas con valor habían perdido entre un 6 y un 10 % frente a la cuota de cierre. La única
pista: apostar en Betway cuando paga por encima de lo que dice Winamax, 95 apuestas en 42 partidos con un +34,9 % ± 23; es muy poca muestra para
fiarse. Sacar los sets, los totales y el hándicap del ganador y el total de la propia casa tampoco encuentra valor (153 apuestas, −1,0 % ± 22).

**Registro automático** (`record.js`, desde el 31-12-2026): cada 10 min el servicio guarda en `bets.predictions` todas las líneas que sabe
calcular y resolver de las próximas 48 h (ATP, WTA y los mercados de los Challenger), sin leer casas. Antes las guardaba el navegador, y sólo
las que se enseñaban en los partidos que alguien abría: unas 750 de 20 partidos en un mes, de lo que no se puede sacar nada. Sólo las que salen
con valor (`isPick`) llevan casa, que son las que cuentan para el beneficio en *Acierto del modelo*; las demás sirven para ver si acierta más
que las casas y decidir cuánto debe pesar. `settle.js` resuelve también desde entonces el hándicap de sets, el número de sets y el tie-break.

**Comprobación de la versión anterior** (sólo el circuito principal, hasta el 31-12-2026). Sobre partidos de 2025 y 2026, no usados para ajustar:

| | ATP (5.391) | WTA (4.899) |
|---|---|---|
| Brier del ranking | 0,2210 | 0,2186 |
| Brier del Elo | 0,2217 | 0,2159 |
| Brier del modelo sin puntos ni edad | 0,2144 | 0,2094 |
| Brier del modelo | 0,2111 | 0,2086 |
| Log-loss del modelo (sin → con puntos y edad) | 0,6164 → 0,6084 | 0,6051 → 0,6029 |
| Dice 75 % → pasa | 74,6 % | 73,6 % |
| Dice 84 % → pasa | 83,5 % | 83,9 % |
| Juegos por partido: real / modelo | 25,99 / 26,09 | 22,03 / 22,04 |

**Puntos del ranking y edad (desde el 2-12-2026, `wL`, `wPts` y `wAge` en `model.js`).** Sobre la probabilidad del Elo y las
estadísticas se añaden el log del cociente de los puntos del ranking y la diferencia de edad, con los datos de la última vez que se vio
a cada jugador en los CSV (la edad, crecida hasta el día del partido), como se sabrían en la app. El Elo va con retraso con los que
suben, que suelen ser jóvenes, y con los que bajan; los puntos resumen las 52 semanas y pesan más los torneos grandes. Ajustado con
2023-2024 y comprobado con 2025-2026 (script de medida fuera del repo, regresión logística): de las variables probadas, sólo los puntos
y la edad bajaban el log-loss de forma clara (ATP: puntos −0,0032, edad −0,0049, juntos −0,0072; WTA: −0,0018, −0,0009, −0,0025). No
aportaban casi nada (menos de 0,001): días sin jugar, volver tras 60 días, experiencia, venir de la previa, invitación y altura. Mejoran
también el hándicap, el primer set y los juegos de cada jugador; «ganar sin perder set» empeora un poco en la ATP (Brier 0,2293 → 0,2302).
Son las cifras de entonces, sin los demás niveles: con ellos pesan mucho menos. Sin puntos ni edad de alguno de los dos (jugadores nuevos), la probabilidad es la de antes.

Aces (2025-2026; los parámetros, con 2024):

| | ATP | WTA |
|---|---|---|
| Aces por partido: real / modelo | 13,65 / 13,87 | 5,82 / 5,98 |
| Un jugador, "k o más": dice 55 % → pasa | 56,5 % | 54,9 % |
| Entre los dos: dice 75 % → pasa | 75,5 % | 71,9 % |

Con todos los niveles la media de aces de la ATP baja (los Challenger tienen menos) y `aceScale` pasó a 1,063, medido con septiembre de 2023 a 2024.
En la WTA se pasa algo de confiado en lo más alto. Set a cero (ATP): dice 13 % → pasa 12 %.

Los pesos y `formSd` se ajustaron sólo con 2024, pero el sesgo bajo techo y en hierba se vio mirando 2025-26, así que esta comprobación no es del todo ciega. Queda algo de sesgo en hierba (ATP: 24,97 juegos reales, 24,34 del modelo).

Dice si las probabilidades son correctas, **no si se gana dinero**: para eso harían falta cuotas de cierre históricas. El margen medido de las casas es de un 3-4 % en el ganador y de un 8-10 % en los mercados secundarios, así que casi nada sale con valor positivo. Sin modelar todavía: dobles faltas, lesiones y cansancio. El primer juego al saque, los primeros juegos y el primer break no se pueden comprobar con el marcador final de los CSV: en la fiabilidad cuentan menos (`trustOf`). Desde el 31-12-2026 cuentan también los de WTA 125, Challenger, previas e ITF (arriba).

### Challenger: sets, total de juegos y hándicap (diciembre de 2026)

El motor de los Challenger sólo calcula el ganador, así que de cada partido salía como mucho una recomendación. Desde el 2-12-2026, este
modelo calcula también sus **sets** (resultado, número de sets, gana un set, hándicap de sets), **total de juegos** y **hándicap de
juegos** del partido entero; ningún otro submercado, por decisión de Hugo. Con el historial de todos los niveles (hasta el 31-12-2026, Challenger
y ATP de los tres últimos años) y la probabilidad mezclada con la casa como en la ATP, en `/api/tennis/picks/board?tour=challenger`
(`challengerBoardOf`), también la previa. Se ven debajo de las del motor, con las mismas listas que la ATP y la WTA.

**Del 2 al 31-12-2026 no salió ninguno:** el filtro de `picksFor` miraba un campo (`scope`) que las recomendaciones del servicio no llevan, y
las quitaba todas. Arreglado, con prueba en `tenis-lineas.test.js`.

Medido con 13.690 Challengers de cuadro final de 2024-2026 (Sackmann), con la distribución anclada a la probabilidad del ganador como en
la app. Con los parámetros de la ATP (y sin los demás niveles) el modelo se queda corto de confianza (dice 65 % y gana el 69 %; 84 % y gana el 88 %) y pone
0,4 juegos de más. `paramsOf('challenger')`: `kWin` 1,131 (más confianza en el favorito, ajustada con los Challengers de 2023) y
`serveShift` −0,005:

| Mercado (log-loss) | Parámetros de la ATP | `paramsOf('challenger')` |
|---|---|---|
| Ganador | 0,6268 | 0,6259 |
| Total de juegos | 0,6695 | 0,6688 |
| Hándicap de juegos | 0,6348 | 0,6340 |
| Resultado en sets (2-0) | 0,6664 | 0,6655 |

Juegos por partido: 22,73 reales, 22,94 del modelo. Con `serveShift` −0,015 cuadran (22,76), pero empeoran el hándicap y los sets. Con todos los niveles ya no hace falta `kWin`: los pesos propios del
circuito (`LEVELS.challenger`) dan la confianza que faltaba, y los juegos cuadran (22,86 reales, 22,83 del modelo).

### Cansancio y horas jugadas (noviembre de 2026; desde el 31-12-2026 lo recoge la actividad)

`server/services/tennis/backtest-contexto.js` (`docker compose exec tennis node services/tennis/backtest-contexto.js atp|wta 20240601`) mira, para cada partido
desde junio de 2024 (unos 7.000 por circuito, en dos mitades), cuántos minutos había jugado cada uno y compara lo que pasó con lo que daba el modelo.
- **Minutos ya jugados en el mismo torneo** (rondas anteriores): no hay efecto. Los residuos van de −2,6 a +3,8 puntos sin patrón, dentro del error (±2-3).
- **Minutos del torneo anterior (menos de 14 días antes):** el efecto sale al revés que el cansancio. El que más ha jugado rinde unos 3 puntos **por encima**
  del modelo (con 3 h o más de diferencia: ATP +3,8 y +2,3, WTA +4,4 y +0,7 en las dos mitades; el que ha jugado menos, −2 a −5). Es de esperar:
  haber jugado mucho es haber llegado lejos, y el Elo va con retraso. No es cansancio, es forma.
- **Si se añadiera** (β·diferencia de horas/3 al logit, β ≈ 0,12-0,15, estable entre mitades y circuitos), ajustado con una mitad y comprobado en la otra baja el log-loss
  sólo 0,0007-0,0016 (de 0,614 a 0,613 en la ATP). Es una mejora real pero casi nula, y exigiría sacar los minutos de cada jugador al predecir.
**Se añadió el 27-11-2026** como forma reciente, no como cansancio: `FORM_BETA` (0,12, el más bajo medido) en `matchContext` de `picks.js`, con las horas de los torneos de las dos últimas semanas que no son el del partido. Desde el 31-12-2026 sólo se suma mientras no está el historial de todos los niveles: con la actividad puesta, las horas ya no aportan nada. Con el mismo contexto (`formContext`: últimos 10, racha, 4 semanas, horas en pista, balance en la superficie este año y cara a cara) se escribe la explicación larga de cada recomendación (`story`) y el cuadro *Cómo llegan* de la pestaña de un partido.

