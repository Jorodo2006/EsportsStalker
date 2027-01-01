# 11 · Fútbol

Cuarta app, con el acento azul (`data-app="football"`). Como baloncesto y tenis: partidos por día con el directo, la ficha
de cada partido y el registro de apuestas (`sport = 'football'`, migración `bets/007_futbol.sql`).

## Datos: ESPN

El servicio `football` (`server/services/football/index.js`, puerto 4006, esquema `football`) lee la API pública de ESPN,
gratuita y sin clave, la misma que usan la NBA y el tenis.

| Competición | Id de la app | Id de ESPN |
|---|---|---|
| LaLiga | `laliga` | `esp.1` |
| Champions League | `champions` | `uefa.champions` |
| Premier League | `premier` | `eng.1` |
| Serie A | `seriea` | `ita.1` |
| Bundesliga | `bundesliga` | `ger.1` |
| Ligue 1 | `ligue1` | `fra.1` |
| Europa League | `europa` | `uefa.europa` |
| Conference League | `conference` | `uefa.europa.conf` |
| Segunda División | `segunda` | `esp.2` |
| Copa del Rey | `copa` | `esp.copa_del_rey` |
| Supercopa de Italia | `supercopait` | `ita.super_cup` |
| A-League (Australia) | `aleague` | `aus.1` |
| Nations League | `nations` | `uefa.nations` |
| Amistosos internacionales | `amistosos` | `fifa.friendly` |
| Champions League Femenina | `wchampions` | `uefa.wchampions` |
| Liga F | `ligaf` | `esp.w.1` |
| Women's Super League | `wsl` | `eng.w.1` |

El orden de la tabla es el de la lista de partidos. Para añadir una liga basta con una fila en `LEAGUES` (servicio), en
`FootballLeagueId` (`src/lib/types.ts`) y, si tiene tabla, en `src/views/FootballStandings.tsx`.

**Pestaña *Estadísticas* de la ficha** (`src/views/football/Stats.tsx` monta las piezas de `src/views/football/stats/`).
En juego o terminado, arriba el mapa de tiros y las del propio partido (`MatchCard`); siempre, los dos equipos
en la temporada: tabla de puestos, balance de cada uno, goles, tiros, córners y faltas, y tarjetas. Sin backend propio: clasificación,
`/api/football/season-stats` y la forma de la ficha.

- **Escala:** todas las barras empiezan en cero y los dos equipos comparten tope (`topOf` de `src/lib/football-season.ts`). Sin dato, «–» y
  sin barra; nunca un cero.
- **Tabla de puestos** (`ladderOf`): una casilla por equipo real de la tabla, con el descenso y su promoción según las zonas de ESPN (la
  Serie A las manda en inglés). Sin clasificación, sin empezar o en grupos distintos, no sale.
- **Colores** (`src/lib/match-colors.ts`): el del club si se lee sobre el fondo; si no, el alternativo; si no, claro el local y azul el
  visitante. Si se parecen (OKLab), cambia el visitante. `team-colors.ts` es otra cosa: la banda de los marcadores.
- **Entrada animada** (`src/lib/stats-intro.ts`, `.st-*` de `index.css`): una vez por partido y sesión (`sessionStorage`), cada bloque al
  llegar a él, y nunca con «reducir movimiento».

**Estadísticas de la temporada** (*Clasificación → Jugadores / Equipos*; `server/services/football/season.js`,
`GET /api/football/season-stats/:liga`, pública como el resto de estadísticas; `src/views/football/SeasonStats.tsx` y el orden en
`src/lib/football-season.ts`, con pruebas): por jugador, tiros, a puerta, goles, asistencias, faltas hechas y recibidas y tarjetas;
por equipo, córneres a favor y en contra, tiros y tarjetas, todo por partido. ESPN no las da sumadas: se suman las del resumen de
cada partido terminado de la temporada en curso (la de `season` del calendario de ESPN; fuera de temporada, la anterior). Lo de un
partido terminado no cambia y se guarda para siempre en `football.cache` (`pst:<liga>:<partido>`; la limpieza de 7 días no lo toca,
como `hist:`). Una petición trae como mucho 12 partidos que falten, de 4 en 4 y sin empezar más pasados 3 s; el resto los trae
`season.fill` en segundo plano (al minuto de arrancar y cada 30 min, de uno en uno con 1,5 s de pausa, 400 por pasada). La primera
vez son unos 1.500 partidos entre todas las competiciones; luego, los de cada jornada. Los córneres por jugador no existen en ESPN.

Cada tabla tiene dos vistas: **Medias** y **Líneas: más / menos de** (`playerLines`, `teamLines`). En Líneas se elige la
estadística (remates, a puerta, faltas hechas y recibidas, tarjetas; en equipos, córneres del partido, a favor, en contra, tarjetas
del partido y remates), más o menos de y la línea (las típicas de las casas), y sale en cuántos partidos se cumplió, la media y los
últimos 5. Para eso `season.js` guarda además lo de cada partido en orden (`log`). Es lo que pasó, no una probabilidad: la pantalla
lo dice, y que con pocos partidos un 100 % puede ser casualidad.

**Córneres del partido en las recomendaciones** (`server/services/football/totals.js`, comprobado con `backtest-totales.js prev`; desde el 26-12-2026 lo esperado sale de `team-lines.js`, ver más abajo):
lo que cada equipo saca y concede en la temporada, tirado hacia la media de la liga con K = 20 partidos; lo esperado de cada uno es
lo suyo × lo que concede el rival / la media, y el total, una binomial negativa con R = 25. Ajustado con la 2025-26 entera de las
ligas de hombres y la A-League (2.507 partidos) y probado con la 2026-27 (632): log-loss 0,6437 frente a 0,6486 con la media de la
liga, y calibrado (más de 7,5: decía 69,3 %, fue 72,6 %; más de 9,5: 47,5 % y 49,2 %; más de 11,5: 28,1 % y 28,0 %). En `picks.js` se
mezcla con la casa sin margen con un peso de 0,2 (`W_CORNERS`, decisión: las casas saben más que la media) y la fiabilidad cuenta
el mercado como el de jugador. Sólo con 3 partidos o más de cada equipo. **Tarjetas, no:** saber los equipos casi no mejora la
media de la liga (0,5476 frente a 0,5488) y se queda corto en todas las líneas (esta temporada salen más; las decide sobre todo el
árbitro, que no está en los datos). Si se añade el árbitro, repite la comprobación antes de recomendarlas.

**A-League** (Australia, `aus.1`): se juega de octubre a mayo, de madrugada en hora de España. En el modelo va en su propio grupo
(`aus` en `POOLS` de `history.js`), porque sus equipos nunca juegan contra los europeos, con los mismos parámetros que el masculino
hasta medirlos con `backtest.js aus` (al añadirla, 191 partidos de octubre de 2025 a noviembre de 2026). En el lector, Winamax la
busca como «A-League» y Betway en `australia/a-league` (`FOOTBALL_TOURS` y `FOOTBALL_LISTS` de `runner.js`, también hay que añadir
ahí cada liga nueva). Ninguna de las dos se ha podido comprobar con la casa: si no encuentra el partido, mira las capturas.

- **Marcadores**: `scoreboard?dates=AAAAMMDD` da un día; `dates=AAAAMM`, el mes entero de una liga en una sola
  petición. Cerca de hoy (de ayer a mañana) se pide cada día con 30 s de caché, para el directo; lejos, el mes (15 min,
  o 6 h si ya pasó). Así la tira de días cuesta 10 peticiones y no 80. Un rango `AAAAMMDD-AAAAMMDD` devuelve 400.
- **Días en hora de España**: como en baloncesto y tenis, se pide también el día anterior de ESPN y se filtra por el día
  de Madrid.
- **Ficha** (`summary?event=`): `keyEvents` (goles con asistencia, penaltis, en propia, tarjetas y cambios con quién sale),
  `boxscore` (posesión, tiros, córners, faltas, tarjetas, pases…), `rosters` (formación, once, banquillo, cambios),
  `lastFiveGames` y `headToHeadGames`. ESPN da el marcador de los partidos anteriores sin decir de quién es cada número: se
  ordena según el resultado (G, E o P) para que vayan primero los goles del equipo.
- **Clasificaciones** (`/apis/v2/sports/soccer/<liga>/standings`): con las zonas (Champions, descenso…) y su color. Las
  competiciones europeas tienen una sola tabla, la fase de liga; la Copa no tiene.
- **Colores de los equipos**: ESPN los da en cada partido; la interfaz los pasa por `teamTheme` (`src/lib/team-colors.ts`),
  igual que los de baloncesto, para teñir cada mitad del marcador grande y las barras de estadísticas.
- **Cuotas de ESPN**: la ficha trae cuotas de casas americanas. No se usan: las cuotas sólo salen del lector (regla 1).

## Rutas

| Ruta | Qué devuelve |
|---|---|
| `GET /api/football/leagues` | Las competiciones con su escudo |
| `GET /api/football/games?date=` | Partidos de un día de España |
| `GET /api/football/days?from=&n=` | Partidos y en juego por día, para la tira |
| `GET /api/football/live` | Partidos en juego |
| `GET /api/football/match?id=<liga>:<evento>` | Ficha del partido |
| `GET /api/football/picks/match?id=&date=&book=` | Las líneas de un partido para su plan (pide cuenta): `rows` (las leídas y, de los mercados de siempre, las del modelo solo) y `players` |
| `GET /api/football/player-stats?match=<liga>:<evento>&team=&player=` | Estadísticas de un jugador en el partido (API core de ESPN: `sports.core.api.espn.com/…/competitors/<equipo>/roster/<jugador>/statistics/0`), `{ nombre: valor }`. La ficha (`summary`) sólo trae goles, tiros y tarjetas; la core trae entradas, intercepciones, regates, duelos, pases, xG y paradas. 404 si no jugó |
| `GET /api/football/standings/:league` | Clasificación (grupos y filas) |

## Interfaz

- `src/views/FootballMatches.tsx`: lista (un bloque por competición y día, con en juego, próximos y terminados, las cuotas 1, X y 2 de los que no han empezado y el
  interruptor Cuotas) y ficha del partido con el marcador grande, los goleadores y las rojas debajo, y las pestañas Resumen,
  Recomendaciones, Plan y Córners, remates y faltas (antes de empezar), Cuotas (hasta que acaba), Noticias, Estadísticas y
  Alineaciones. Dentro de Estadísticas, un selector: Comparativa, H2H, Forma (últimos cinco y cara a cara) y Clasificación
  (sueltas eran once pestañas). Antes de empezar se abre en Recomendaciones. La ficha se carga por su id, así que también abre los partidos de otro día que llegan desde la
  columna de directo.
- Alineaciones: el campo entero con los dos onces (horizontal desde `lg`, vertical por debajo), colocados por la
  formación y la posición de ESPN (`linesOf`, `spotsOf`), con goles, tarjetas y minuto del cambio sacados del resumen.
  Campo verde con franjas (`PITCH_LINEUP`, `PitchLines bright`) y cada jugador un círculo relleno del color del equipo con
  el dorsal en blanco y borde blanco, sin fotos (se probaron fotos en el campo y no gustaron). Al pulsar un
  jugador (o un suplente que entró) se abre `PlayerStatsDialog`: la cabecera de las fichas de MMA y tenis (`CabeceraFicha`, desde el 31-12-2026), con la franja del
  color del equipo (más apagada que la camiseta, y oscura si la camiseta es clara), su foto o sus iniciales, el escudo y las cifras principales,
  su mapa de tiros (`HalfPitchShots`) y Ataque, Regate y duelos, Defensa, Pase y, si es el portero, Portería (`STAT_GROUPS`).
- Mapas de tiros: los tiros salen del comentario de la ficha de ESPN (`commentary[].play`, con `fieldPositionX/Y` desde
  donde se tiró y `fieldPosition2X/Y` hasta donde llegó; x hacia la portería rival, y de 0 a 100 con lo bajo a la derecha
  del que tira) y van en `shots` del detalle. En Estadísticas, `MatchShotMap`: el campo entero, cada equipo en el lado de
  su nombre. Gol en el acento de la app, parado en blanco, fuera sólo el borde, bloqueado en gris; de cabeza, cuadrado.
  Entran con una animación (`shot-line`, `shot-mark` en `src/index.css`), que se quita con "reducir movimiento".
- Fotos de jugadores (`server/services/football/photos.js`, `GET /api/football/photo?id=&name=`): la de SofaScore y, si no,
  el retrato de ESPN, que casi no tiene de futbolistas, guardado en `football.cache` (60 días; el resto de la caché, 7). Sin
  foto sale el dorsal. Desde el 31-12-2026 no se usan las de Wikipedia (decisión de Hugo): eran fotos de partido o de evento,
  cada una con su fondo; la migración `007_sin_wikipedia.sql` borra las guardadas. Para pedir las de una alineación entera (ahora no se usa), `POST /api/football/photos`: devuelve al momento
  las que ya tiene y `null` en las que faltan, que mira en ESPN por detrás; la interfaz vuelve a preguntar mientras falte
  alguna.
- **Fotos de SofaScore** (desde el 30-12-2026; `server/services/football/sofascore.js`, lo común en `server/shared/sofascore.js`; tabla
  `football.fotos`, migración `005`): mandan sobre las de ESPN (`propia` de `photos.js`, en `photo` y en `photos`) y las
  da nuestro servidor sin su fondo blanco, para que vayan sobre oscuro (`GET /api/football/foto/<id de ESPN>?v=<cuándo se guardó y la forma>`, sin dominio; `paraServir` de `server/shared/recorte.js`). Como en el tenis, sólo las que trae
  un administrador con el marcador «Fotos de SofaScore» (`src/lib/sofascore-marcador.ts`, el mismo para los tres deportes) desde una
  página de SofaScore abierta en su navegador; SofaScore no se pide nunca desde el servidor (regla 1). El panel
  (`src/components/SofascorePanel.tsx`) está en *Clasificaciones* para los administradores (`POST` y `GET /api/football/fotos/sofascore`).
  El marcador se pulsa en la página de un equipo (la pestaña de su plantilla) o de un partido y copia, con los enlaces de los jugadores
  (`/football/player/<nombre>/<número>`), la dirección, el título y el h1 de la página. Con eso, `equiposDePagina` busca de qué
  equipo es entre los de todas nuestras competiciones (`todosLosEquipos` de `index.js`: los nombres de ESPN, su slug, los de
  `CLUBS` y, de las selecciones, en inglés y en español; un día en caché): cuenta el nombre más largo que sale entero, de 5 letras o
  más, y no uno que sólo sale dentro del de otro («Madrid» en «Real Madrid»). El femenino suele llamarse igual que el masculino, así
  que entran los dos y deciden las plantillas de ESPN (`emparejarConPlantillas`): primero sólo cuenta un equipo con dos jugadores
  emparejados con nombre y apellido (o uno, si sólo se pegó uno); luego, con uno o dos equipos, basta un nombre de 4 letras o más
  («rodrygo» y «Rodrygo Goes»), que en una plantilla no hay dos Rodrygo. Si dos jugadores se parecen igual, ninguno. En SofaScore
  un futbolista es `player` (`img.sofascore.com/api/v1/player/<n>/image`); el marcador lo confirma con la imagen que se ve en la página.
  Se descargan una cada 1,5 s, una sola vez; la imagen que sale igual para tres jugadores o más es la silueta de «sin foto»
  (`football.sofascore_siluetas`) y no se guarda. Lo pegado va a una cola (se puede pegar equipo tras equipo sin esperar) y no se baja
  lo que ya tiene esa misma foto ni lo que se quitó. Debajo del panel, las guardadas (`GET /api/football/fotos/lista?q=`, las 60 más
  nuevas o las que se buscan) con la ✕ para quitar la que esté mal (`DELETE /api/football/foto/<id>`): vuelve la de ESPN, si tiene,
  y ese número de SofaScore no se le vuelve a poner a ese jugador (`football.fotos_quitadas`, migración `006`); otro número sí. Pruebas
  en `server/test/sofascore-futbol-mma.test.js`.
- `src/views/FootballStandings.tsx`: la segunda sección de la app ("Clasificación" en vez de "Jugadores").
- `src/components/football.tsx`: el balón del selector, `themeOf`, `esTime` y la tabla de clasificación.

### Las tarjetas de partido (28-12-2026)

Una sola tarjeta, `FootballBoard` de `src/views/football/LeagueCard.tsx`, en dos tamaños: en la lista, 150 px de alto (130 en el móvil) con escudo,
nombre, marcador y caja central; en la ficha (`sheet`), 240 px, con puestos, goleadores, rojas y la ida. Diseño en `docs/referencias/referencia-futbol.html`.

- **Tema por liga** (`league-card.css`): colores de las franjas, filo, caja, etiqueta, línea, dibujo de la cabecera y letra. Los tienen Premier, LaLiga,
  Serie A, Bundesliga, Ligue 1 y Champions; las demás, el azul neutro. Los símbolos de la Premier y la Champions están en `public/ligas/`, sin letras y
  en blanco; la Serie A y la Ligue 1 van sólo con el nombre, porque los logos que da ESPN son antiguos.
- **Colores de los equipos** (`src/lib/football-kits.ts`): los 118 de las cinco grandes ligas y la Segunda, con el de casa y el segundo, contrastados con
  las equipaciones 2026-27 de Wikipedia. Si se parecen (`APART`), cambia el visitante. De los demás, los de ESPN; su «000000» con «c60000» o «000000» de
  segundo quiere decir que no lo sabe, y va en gris azulado.
- **Terminados** (`foldsPost`): en una liga con algo en juego o por jugar van plegados tras «Ver 4 terminados»; si ha acabado todo, o con el filtro
  *Terminados*, salen. Lo desplegado se recuerda al abrir un partido y volver.
- **Escudos**: de nuestro servidor, en WebP (`server/shared/escudos.js`; `docs/specs/07-backend.md`).
- **Goleadores**: ESPN llama «Penalty - Scored» a un penalti marcado y el servidor buscaba «goal»: faltaba un gol en 48 de 218 partidos de diciembre. Ahora
  cuenta `scoringPlay`. Los de propia puerta vienen ya en el equipo que suma, y los de la tanda (`shootout`) no cuentan. Si aun así no cuadran con el
  marcador, no se enseñan. Con más de dos, los dos últimos y «+2».
- **Estados** (`boxOf`): hora, minuto con su parte, descanso, prórroga, «Pen. 4-3», final, aplazado, cancelado y suspendido (con el marcador que llevaba).
- **Ida** (`firstLeg` de `marcador.js`): terminada la vuelta, del global de ESPN menos su marcador; antes, del partido de ida entre los últimos de cada equipo.
  Si no se puede saber, no sale. Sin peticiones nuevas, igual que los puestos (`ranks`, de la clasificación que trae la ficha).
- **El gol** (`useScoreFx` con `strict`): sólo si las dos últimas lecturas se hicieron con la página delante y con red, y nunca al bajar el marcador (VAR) ni
  en el minuto siguiente.

## Noticias

`server/services/football/news.js`, tabla `football.news` (migraciones 002 y 003), pestaña *Noticias* de la ficha
(`src/components/MatchNews.tsx`, ruta pública `GET /api/football/news?teams=<id>,<id>`).

- **Fuentes** (gratuitas; sus `robots.txt` permiten estos RSS): las noticias de cada liga de ESPN, cada 3 min, que ya traen
  el equipo (`teamId`) y los jugadores; y los RSS de fútbol de Mundo Deportivo, BBC Sport y The Guardian, cada 2 min. Las dos con
  peticiones condicionales (ETag / Last-Modified): si no ha cambiado, la fuente responde 304 sin mandarlo. Marca y AS no: sus RSS
  llevan semanas o años sin actualizarse. Antes de añadir otra fuente, mira su `robots.txt`.
- **Quién no juega** (`playerStatuses` de `server/shared/news.js`, columna `outs`: `[{ name, team, status }]`): con la plantilla
  de ESPN de cada equipo (una vez cada 12 h), el jugador que sale en la frase, por su nombre o por su apellido si sólo lo lleva
  él, y lo que dice de él: `out` (no juega), `suspended`, `back` (vuelve a entrenar, a la convocatoria…), `doubt` o `injured`
  (lesionado sin decir si juega). Tiene que estar cerca (6 palabras en no juega y sancionado, 10 en duda y lesionado): en «Herro
  anota 32 y Turner 27… con X fuera» la baja es de X. No cuenta lo del partido ya jugado («out before win over», «se perdió»,
  `PAST`) ni lo que otra frase niega («no es baja», «won't need surgery», «win appeal», «fouled out», `DENIED`). «Baja» sola
  («a la baja») y «vuelve» o «returns» solos («vuelve a ser campeón») no cuentan. Cada titular real que se leía mal está en
  `server/test/noticias.test.js`.
- **Las recomendaciones se basan en ellas**: `picksFor` recibe cómo están los jugadores según las noticias de las últimas 48 h
  (`news.statusOfPlayers`) y quita las líneas de jugador de quien no juega o está sancionado (`samePlayer`: «R. Lewandowski» es
  «Robert Lewandowski»). Devuelve `basis` (quién, cómo, si se quitaron sus líneas y la noticia). La ficha lo enseñaba en «Basadas en estas
  noticias» hasta el 27-11-2026, cuando las noticias pasaron a su propia pantalla; ya no sale en la interfaz.
- **Avisos al momento**: una noticia nueva (de menos de 12 h) que dice cómo está un jugador se manda a `bets`
  (`/internal/alerts/news`, `fromNews` de `alerts.js`), que avisa con la campana y una notificación a quien tiene una apuesta
  pendiente con ese jugador o lo sigue (o sigue a su equipo, si no juega o está sancionado). Preferencia «Noticias de bajas» en
  *Tu cuenta* (`news`); lo mismo no se repite en 12 h.
- **Equipos**: en los RSS se buscan por nombre en el titular, la entradilla y las categorías, sólo entre los equipos de los
  partidos de ayer a dentro de 4 días (`upcomingTeams`). Frases enteras; las palabras que comparten muchos clubes («Real»,
  «Athletic», «Inter») solas no cuentan; los apodos de la prensa van en `NICK` («Barça», «Atleti», «perico»); un nombre dentro
  del de otro equipo no cuenta («Milan» en «Inter de Milán»); y una noticia es del femenino sólo si lo dice. Las que no son de
  ningún equipo con partido no se guardan. Se borran a los 14 días.
- **Etiquetas** (`tagsOf`): baja, duda, vuelve, sanción, rotación, alineación y entrenador, por palabras del titular y la
  entradilla en español e inglés. No entran en el modelo; en las recomendaciones, ver abajo.
- `seen_at` es cuándo la vio Sharpex por primera vez, para medir más adelante cuánto nos adelantamos a la cuota.
- **En las recomendaciones** (`FootballPicks.tsx`): bajo la más fiable de la ficha, la noticia del equipo que puede cambiarla
  (`NewsHint`); en el resto de filas, sólo las que nombran al jugador de esa recomendación; en la pantalla Recomendaciones y en
  el escáner, la de cada partido. Una de baja, duda, sanción o rotación que nombra al jugador le baja 20 puntos la fiabilidad
  (`withNews` de `src/lib/news.ts`, `NEWS_PENALTY`): es una decisión, no una medida, y no toca la probabilidad.
- Lo común con el baloncesto está en `server/shared/news.js`; aquí, las fuentes y los apodos (`NICK`).
- Pruebas sin red en `server/test/noticias.test.js` y `src/lib/news.test.ts`.

## H2H y "cuántas veces se cumple"

*Estadísticas → H2H* en la ficha (`FootballTrends`, tabla común en `src/components/Trends.tsx`, la misma que en baloncesto):
1X2, más de 1,5 / 2,5 / 3,5 goles, ambos marcan y si marca cada uno, con cuántas veces se ha cumplido en los cara a cara
y en los últimos 10 de cada equipo (todas las competiciones) frente a la probabilidad sin margen de las casas. Los partidos
de cada equipo salen de `GET /api/football/team-games/:equipo` (calendario de ESPN de todas las competiciones, esta
temporada y la anterior). Los cara a cara, de la ficha (`headToHeadGames`) y, como a menudo viene vacía, también de esos
partidos (los del local contra el visitante).

## Cuotas (Winamax y Betway)

Como en baloncesto y tenis: las lee el lector de Docker, se comparan en la pestaña Cuotas (`SportOdds`) y van al cupón.

- **El partido** (`targetOfFootball`): local (a) contra visitante (b), con el nombre de ESPN, que es la clave del partido
  (`a|b`) en el esquema `odds`; tiene que ser igual en la interfaz y en el programador. Los otros nombres (`alt`) son los
  `alts` de ESPN sin la abreviatura ("VAL" está dentro de "Valladolid") y, en los filiales, la versión con B: ESPN dice
  "Real Sociedad II" y las dos casas "Real Sociedad B".
- **Lector** (`SPORT_CFG.football` en `server/lector/runner.js`): en Winamax, deporte 1 y el torneo por su nombre
  (`FOOTBALL_TOURS`; ojo, "LaLiga " lleva un espacio al final y hay "Serie A" y "Bundesliga" de otros países); en Betway, la
  lista de cada liga (`FOOTBALL_LISTS`, `grp/soccer/spain/la-liga`…). En Betway se saltan las pestañas "Crea tu apuesta",
  "Tiempo completo" y "1er Tiempo", que repiten mercados de otras.
- **El 1-X-2 de Betway** va arriba sin cabecera: el marcador (`marcador.js`) lo reconoce por tener tres selecciones con
  "Empate" y lo titula "1-X-2".
- **Normalizador** (`winamaxFootballInto` y `betwayFootballInto` en `server/services/odds/odds.js`): a filas comunes van
  1X2 (`moneyline`, con `x` para el empate), doble oportunidad (`double`: `1x`, `12`, `x2`), empate no válido (`dnb`), ambos
  marcan (`btts`), hándicap asiático (`spread`, referido al local), total de goles (`total`), goles de cada equipo
  (`team_total`), córners (`corners`) y tarjetas (`cards`), del partido (periodo 0) o de la 1.ª mitad (1). El periodo sale
  sólo del título ("1ª mitad - …", "1º Mitad - …"), nunca de la pestaña: la "1er Tiempo" de Betway enseña los del partido.
  Lo demás (resultado exacto, hándicap a 3 formas, multigoles…) sale como mercado de cada casa en Otros; goleadores,
  asistentes, remates y faltas, en Jugadores. Los "Trío/Dúo goleadores" de Winamax no se guardan: son decenas.
- **Tarjetas**: la cuota de ganador de cada lectura guarda también el empate (`ml.x` en `odds.imports`), y `MatchCard`
  enseña tres fichas cuando lo hay.
- **Lecturas programadas** (`upcomingFootball` en `scheduler.js`): como el tenis, porque hay decenas de partidos los fines
  de semana: de cerca sólo las últimas 3 horas y de lejos cada 3 horas, hasta 24 horas antes. Sin los aplazados.
- Los partidos pequeños (Copa contra equipos de Segunda RFEF, Segunda días antes) pueden tener sólo uno o dos mercados en
  Winamax, o no estar todavía en Betway: es lo que ofrecen las casas, no un fallo del lector.

## Modelo y recomendaciones

Como en tenis: el modelo está en el servicio y la interfaz sólo enseña lo que devuelve.

- **Resultados** (`server/services/football/history.js`): el marcador de ESPN mes a mes de cada competición, 18 meses. Un
  mes pasado se guarda para siempre en `football.cache` (`hist:<liga>:<AAAAMM>`, la limpieza de 7 días no lo toca); el mes en
  curso se pide cada media hora. Cuatro grupos que no se mezclan: hombres (las diez competiciones de clubes europeas), A-League, mujeres
  (Champions Femenina, Liga F y WSL) y selecciones (Nations League y amistosos, más Mundial y clasificación sólo como
  datos). Con prórroga, el partido cuenta como el empate de los 90 minutos.
- **Modelo** (`model.js`): Poisson con ataque y defensa de cada equipo, el nivel de goles de cada liga y la ventaja de
  jugar en casa (nada en campo neutral), ajustado por máxima verosimilitud con los partidos recientes pesando más (vida
  media `halfLife`) y cada equipo tirado hacia la media (`reg`). Los que sólo salen en la Copa (categorías que no se
  siguen) parten de peor. Corrección de Dixon y Coles para los marcadores cortos. La primera parte es el 45 % de los goles.
  Se reajusta cada 3 horas.
- **Comprobación** (`backtest.js`, dentro del contenedor: `docker compose exec football node services/football/backtest.js men 2026-02-01`):
  cada semana se ajusta sólo con lo anterior. Parámetros elegidos con sep. 2025-ene. 2026 (`rejilla`) y comprobados con
  feb.-nov. 2026:

  | Grupo | Partidos | 1X2 log-loss | Sin mirar equipos | Más/menos 2,5 (azar 0,693) |
  |---|---|---|---|---|
  | Hombres | 1.801 | 0,994 | 1,061 | 0,674 |
  | Mujeres | 511 | 0,866 | 1,054 | 0,684 |
  | Selecciones | 464 | 0,909 | 1,075 | 0,675 |

  En hombres, el 1X2 sale bien calibrado (45 % → 47 %, 64 % → 74 % arriba: algo corto con los favoritos claros) y los goles
  medios cuadran (2,78 esperados, 2,91 reales). En selecciones sobrevalora a las débiles (26 % → 9 %): se avisa y se fía
  menos. Los goles se predicen mucho peor que el ganador, como en cualquier modelo público.
- **Recomendaciones** (`picks.js`, `GET /api/football/picks?date=&id=` y `/api/football/picks/day?date=`): como las de
  tenis. Mercados: 1X2, doble oportunidad, empate no válido, ambos marcan, total de goles, goles de cada equipo y hándicap
  asiático, del partido y de la 1.ª parte; sólo líneas x,5 (las enteras y las de cuarto pueden devolverse). El modelo pesa
  un 25 % frente a las casas sin margen (10 % si un equipo tiene pocos partidos) y menos cuanto más se aleja de ellas en
  el 1X2. Salen la más fiable, tres fáciles (60 % o más), tres equilibradas (45-60 %, cuotas de 1,60 a 2,20 más o menos; desde el
  26-12-2026: antes ese tramo no salía en ninguna lista) y tres complicadas (menos del 45 %; `listsOf`). Se registran en `bets.predictions` (Acierto del modelo).
- **Interfaz** (`src/components/FootballPicks.tsx`): pestaña Recomendaciones en la ficha (se abre en ella antes de empezar),
  pantalla *Recomendaciones* con el selector *Partidos / Recomendaciones* de arriba (`FootballPicksPage`: hoy, mañana o pasado,
  la más fiable de cada partido, la mejor equilibrada y la más complicada; al pulsar una se abre su partido en esa pestaña) y, en pantallas
  anchas, "Recomendaciones del día" debajo de la lista (desde el 29-12-2026; al lado, las tarjetas sólo cabían de una en una). Encima de la lista no: primero los partidos.

### Descanso entre partidos: medido y descartado (noviembre de 2026)

`server/services/football/backtest-contexto.js` compara, con el modelo ajustado semana a semana, lo que marca y encaja cada equipo con lo que
esperaba el modelo según los días que llevaba sin jugar (6.702 partidos de los grupos de hombres, de agosto de 2024 a noviembre de 2026, en dos mitades).
Los cocientes reales/esperados quedan entre 0,95 y 1,06 en todos los tramos (≤3 días, 4-5, 6-7, 8 o más) y no se repiten de una mitad a otra
(con 3 días o menos: 1,02 y 0,99 marcados). Con 3 o más días de diferencia entre los dos equipos (unos 250 partidos por mitad), el que
descansa más no rinde mejor sino algo peor (−0,22 y −0,10 goles de diferencia sobre lo esperado, dentro del ruido: el error ronda 0,11).
**No se añade al modelo.** Si se retoma, hay que medirlo con las lesiones y las rotaciones, que es lo que de verdad cambia en un descanso corto.

### Goleador (`server/services/football/scorers.js`, `backtest-goleador.js`)

Mercado «Goleador» de Winamax (marca en algún momento; «Primer goleador» y «Último goleador» son otros). Sólo en los partidos de hombres y sólo
en la ficha del partido y en el escáner de líneas (`opts.players` de `picksFor`), porque pide hasta 20 fichas de ESPN por equipo la primera vez
(se guardan en `football.cache`).
- **Modelo:** de los últimos 10 partidos del equipo se sacan los goles y los minutos de cada jugador (ficha de ESPN: alineaciones, cambios y goles; sin los
  goles en propia). Ritmo por 90 = (goles + ritmo de su posición × 8) / (minutos/90 + 8): el peso 8 es el que dio mejor log-loss en las dos mitades. Los goles que
  se esperan del equipo (el modelo de goles) se reparten según ritmo × minutos esperados (con la probabilidad de no jugar), y P(marca) = 1 − exp(−goles del jugador).
- **Comprobación** (LaLiga, 328 partidos de enero a noviembre de 2026, 8.672 jugadores-partido en la segunda mitad; los que no juegan cuentan como que no marcan):
  log-loss 0,1623 frente a 0,1641 sin ajustar a los goles esperados del partido; probabilidad media 4,6 % frente a un 4,5 % que marcó. Por encima del 30 % se pasa
  (37 % → 20 %, con pocos casos), así que se limita a 60 % y las cifras altas no hay que tomarlas al pie de la letra.
- **Con las casas:** las cuotas de «Goleador» suman 5-9 al invertirlas (los goleadores que se esperan son 2-3), así que no dan una probabilidad limpia. La de la casa se reparte
  según sus cuotas pero con el total del modelo (sólo cuenta cómo reparte entre jugadores) y el modelo pesa 0,3 (decisión, no medida: no hay cuotas históricas). Casi
  todas salen con EV muy negativo (−50 % o peor en el partido de prueba): el mercado paga poco. No se registran en `bets.predictions` (la resolución de recomendaciones
  no conoce el nombre del jugador).
- **Límites:** validado sólo en LaLiga; los nombres tienen que coincidir con los de ESPN (si no, el jugador no sale); sin alineaciones previas, un jugador que no juega
  pesa como probabilidad; lesionados y sanciones no se conocen.

#### Remates, remates a puerta, paradas y faltas (`backtest-jugador.js`)

Los «Realiza N o más remates (a puerta | paradas)», «Comete N o más faltas» y «Recibe N o más faltas» de Winamax salen de la misma ficha de ESPN, que trae las
estadísticas de cada jugador (`rosters[].stats`): sin peticiones nuevas. El jugador hace algo N veces o más con probabilidad (juega) × cola de una Poisson con su ritmo
por 90 y los minutos que juega cuando juega. El ritmo se tira hacia el de su posición (`COUNT_PRIOR`, medido en LaLiga 2025-26) con un peso `COUNT_K`.
Comprobación en LaLiga (614 equipos-partido, de enero a noviembre de 2026, log-loss de la segunda mitad; entre paréntesis, sólo con el ritmo de la posición):
remates 0,2263 (0,2524), remates a puerta 0,1640 (0,1806), faltas cometidas 0,3473 (0,3508) y recibidas 0,3271 (con K=3). Las paradas no mejoran al ritmo de la posición
(0,5289 con K=8 frente a 0,5332), por eso su peso es 30. Los goles esperados del partido no mejoraron el ritmo de remates (gamma 0 y 0,5 empatan), así que no se usan.
Las probabilidades medias salen cerca de lo real (remates 9,1 % frente a 9,4 %; paradas 45 % frente a 42 %, algo alto).
Como el goleador, sólo en los partidos de hombres y de la A-League (con los ritmos por posición de LaLiga: no se han medido allí), en la ficha y en el escáner, y la casa se reparte con el total del modelo. En la prueba (selecciones, sólo para ver el
circuito) los EV salen en torno a −36 %: es una cota conservadora, porque sin cuotas históricas no hay con qué fijar el margen real de esas listas. No se registran
en `bets.predictions`.

#### Equipos y partido: córners, remates, faltas y tarjetas (`team-lines.js`, `backtest-equipos.js`, 26-12-2026)

La pestaña de la ficha se llama *Córners, remates y faltas* y tiene dos partes: *Equipos y partido* (`FootballTeamLines.tsx`, lógica en
`src/lib/football-teams.ts`, ruta `/api/football/picks/teams`, pide cuenta) y *Jugadores* (lo de abajo). De cada equipo y del partido:

- **Lo esperado** (`expected`): lo que hace uno por lo que concede el otro, corregido por los rivales que ha tenido cada uno, el campo, el nivel
  de los dos (diferencia de goles) y cómo vienen los últimos 60 partidos de la liga. La forma de cada equipo no aportaba y no entra.
- **La comparación** (`profile`): lo que hace y le hacen, en casa o fuera, contra la mitad de sus rivales que más y que menos concede o hace,
  y los partidos en que más y menos le hicieron.
- **Las líneas** (`bookLines`): cada casa las titula a su manera; se juntan en las claves de `settle.js` (`team_shots|0|a|11.5`,
  `fouls|0||24.5`). Nunca las de una mitad ni los «Tiros libres» de Betway. Títulos reales en `server/test/fixtures/futbol-equipos.json`.
- **Los picks** (`picksOf`): una por estadística y equipo, cuota de 1,25 a 4, a 15 puntos como mucho de la casa y con el modelo por encima de
  ella. Primero las que tienen valor (2 % y 55 de fiabilidad); si no hay ninguna, se dice. El modelo pesa 0,2 (`fb_teams` del reajuste).

Log-loss con 511 partidos desde el 7-11-2026 que no se usaron para ajustar, frente a suponer la media de la liga:

| | Equipo | Media | Partido | Media |
|---|---|---|---|---|
| Córners | 0,5746 | 0,6230 | 0,6416 | 0,6486 |
| Remates | 0,4850 | 0,5728 | 0,4876 | 0,5018 |
| A puerta | 0,5661 | 0,6148 | 0,5814 | 0,5967 |
| Faltas | 0,5374 | 0,5749 | 0,5502 | 0,5840 |
| Tarjetas | 0,4963 | 0,5042 | 0,5737 | 0,5813 |

**No está medido contra las casas**: no guardamos las cuotas de partidos pasados. Desde esa fecha el servicio guarda solo, cada 10 min
y sin que nadie abra la app (`record.js`), las líneas de los partidos de las próximas 48 h en las que la casa tiene «más» y «menos»; sólo las que
salen con valor llevan casa y cuentan en el beneficio. Las tarjetas mejoran muy poco a la media (ESPN sólo
da el árbitro en LaLiga y la Champions): su fiabilidad no pasa de 50 y nunca salen con valor. Los córners del partido de las
recomendaciones y los tickets usan este mismo cálculo.

#### «Remates y faltas» de los jugadores (29-11-2026)

`server/services/football/props.js`, `GET /api/football/picks/players?date=&id=` (pide cuenta, va bajo `/picks`), `src/lib/football-props.ts`
(con pruebas) y `src/components/FootballProps.tsx`. Pestaña de la ficha antes de empezar, con o sin cuotas de las casas:

- De cada jugador de campo de los dos equipos: lo que hizo en sus últimos 5, 10, 15 o 20 partidos (de las fichas del histórico, todas las
  competiciones de su equipo; `matchPlayers`, ya en la caché), en remates, remates a puerta, faltas hechas y faltas recibidas, y la
  probabilidad de hacer 1, 2 o 3 o más en este partido con `countModel` (el mismo modelo de arriba, ventana de 10 partidos). Ordenados por
  esa probabilidad.
- El usuario escribe la cuota de su casa y sale el valor con la probabilidad del modelo solo (no hay casa con la que mezclar); si Winamax
  tiene leída la línea («Realiza N o más remates»…), va su cuota. «Apuntar» abre el formulario con el mercado de Winamax y el partido
  (`wmx|<título>|`), que el resolvedor ya sabe resolver.
- **Alineaciones:** con once titulares en la ficha, cada jugador sale como titular o suplente; el titular juega seguro (la probabilidad de
  jugar pasa a 1) y el que no está convocado no sale. El suplente se queda con la del modelo.
- **Minutos del titular (8-12-2026):** el titular confirmado cuenta con los minutos que juega cuando sale de titular (`muStart` de
  `countModel`, `starts` y `sMin` de `teamRecent`; 75 min si no fue titular en la ventana), no con los minutos por aparición, que cuentan
  también los ratos desde el banquillo y lo dejaban corto: un delantero con 8 de 10 salía al 52 %. Medido con `backtest-jugador.js`
  (sólo titulares, log-loss en la 2.ª mitad de 2026, antes → ahora; entre paréntesis, la probabilidad media frente a la real):

  | | LaLiga | Premier |
  |---|---|---|
  | Remates | 0,379 → 0,354 (18,2 → 22,2 % / 22,1 %) | 0,403 → 0,365 (21,0 → 24,7 % / 22,7 %) |
  | A puerta | 0,289 → 0,281 | 0,306 → 0,283 |
  | Faltas hechas | 0,546 → 0,518 | 0,559 → 0,506 |
  | Faltas recibidas | 0,532 → 0,502 | 0,557 → 0,507 |

  Las recomendaciones de jugador (`playerPicks` de `picks.js`) usan lo mismo: con la alineación en la ficha (se pide sólo en las 2 h antes
  del partido, `lineupsOf` de `index.js`), el titular juega seguro con sus minutos de titular, el no convocado no sale y la nota dice
  «titular confirmado» o «empieza en el banquillo». El goleador no cambia.
- **Paradas del portero (1-1-2027):** un filtro más, sólo con los porteros, de 1 a 6 o más (empieza en 3; racha desde 3). La probabilidad
  sale de las paradas que se esperan de su equipo (`teamMu('saves')` de `ticket-stats.js`: lo que el rival suele tirar a puerta y lo que le
  tiran a él), con la misma dispersión que en los tickets, por la de jugar; con la alineación confirmada, el titular juega seguro y el
  suplente no sale. Si la liga aún no tiene datos, el ritmo de los porteros (`countModel`). Comprobado con LaLiga 2026-27, cada partido con
  lo que se sabía antes (284 porterías; los parámetros se ajustaron con parte de esos partidos): esperaba 3,22 y hubo 3,20; «N o más»,
  dicho → pasado: 1, 93 → 93 %; 2, 78 → 79 %; 3, 58 → 60 %; 4, 39 → 39 %; 5, 24 → 26 %; 6, 14 → 13 %. Sin comparar con las casas. Se
  registra como las demás (`fprop|saves|…`). No entra en las combinadas de jugadores ni en el plan del partido.
- **«Posible recomendación»:** la línea más alta que cumplió en sus 5 últimos partidos (2 o más en remates y faltas, 1 o más a puerta:
  con 1 remate estaría en racha cualquier delantero). Arriba, todas las del partido, con la probabilidad de Sharpex al lado.
- **Se mide:** el navegador registra todas las líneas en `bets.predictions` con la clave `fprop|<estadística>|<N>|<equipo>|<jugador>`
  (id de ESPN), y `settle.js` las resuelve con las estadísticas del jugador (`evaluateFootballProp`; si la alineación está y no salió, es
  perdida, porque la probabilidad del modelo cuenta la de no jugar). Sin cuota de Winamax van a la cuota justa y sin casa: en *Acierto del
  modelo* cuentan para el acierto y la calibración, no para el beneficio ni el ROI, y sólo salen en «Todas las líneas».
- **Cuota de cierre (CLV):** con cuota de las casas, la línea se registra también con su clave y selección en las casas
  (`close_key`/`close_out`, migración 028 de `bets`: `wmx|Realiza 2 o más remates|…` y el id del jugador), porque el histórico de cuotas
  no conoce las claves `fprop|…`. Antes ninguna tenía cuota de cierre.

## Femenino

Champions Femenina, Liga F y WSL, con `women: true` en `LEAGUES`. En Winamax llevan "(F)" ("Champions League (F)"); la Liga F
y la WSL no estaban cuando se miró (parón) y sus nombres en `FOOTBALL_TOURS` son los más probables: si no encuentra un
partido, mira el nombre en Winamax. Betway no tiene una lista que se haya podido ver: se busca en la portada de fútbol.

## Selecciones (Nations League y amistosos)

En los parones salen la **Nations League** (`uefa.nations`) y los **amistosos internacionales** (`fifa.friendly`), con
`national: true` en `LEAGUES` (`server/services/football/index.js`). Cuando no hay, sus listas salen vacías.

- **Nombres en español**: las listas y la clasificación se piden a ESPN con `lang=es`. La ficha del partido no, porque con
  `lang=es` también se traducen los tipos de jugada ("Gol", "Tiro de esquina") y dejarían de reconocerse los tiros: se
  pide en inglés y `spanishNames` cambia los nombres de las selecciones por los del marcador en español de ese día.
- **`NATIONAL`**: las selecciones que ESPN deja en inglés aunque se pida en español ("North Macedonia", "Kenya") y otros
  nombres con que las llaman las casas ("República Checa" para Chequia, "Holanda", "Taiwán"…). Van a `alts`, con los que
  se emparejan los partidos en Winamax y Betway. Si una selección no sale en las cuotas, mira cómo la llama la casa y
  añádela aquí.
- **Casas**: Winamax "Nations League" (hay otra "Nations League " con espacio en MultiFútbol, que son combinadas, y no
  la coge el `^…$`) y "Partidos amistosos internacionales"; Betway `uefa-international-competitions/uefa-nations-league` y
  `international/friendlies` (`FOOTBALL_TOURS` y `FOOTBALL_LISTS` en `server/lector/runner.js`). Probado con Chequia-España:
  320 mercados en Winamax y todas las pestañas en Betway.
- **Lecturas programadas**: los amistosos sólo si juega una selección grande (`BIG_NATIONS` en `scheduler.js`): en un
  parón hay decenas y la mayoría no los tienen las casas. Los demás, a mano desde su pestaña de cuotas.

## Combinadas de jugadores

En *Recomendaciones*, el botón *Combinadas de jugadores* (`src/components/FootballPlayerCombos.tsx`, `src/lib/player-combos.ts`) junta
las líneas de jugador de todos los partidos del día por jugar (`GET /api/football/picks/combos?date=&book=`, pide cuenta; `comboLegs`
de `props.js` sobre `propsFor`, el mismo modelo de *Remates y faltas*) en las combinadas más probables que llegan a la cuota elegida
(2, 3, 5 o 10):

- **Entre partidos:** un jugador de cada partido y todo en la misma casa (`bestComboOneBook` del plan). Se juega como una combinada
  normal y la cuota es exacta.
- **De un solo partido:** varios jugadores del mismo partido (uno por jugador, como mucho 4), para el «Crear apuesta» de la casa. La
  casa calcula su propia cuota, normalmente más baja que el producto: la pantalla lo avisa.

Entra cada línea de un jugador con 5 partidos o más, que no sea suplente con la alineación confirmada y con una probabilidad de 33 a
91 %. Con cuota de la casa, la probabilidad se mezcla con la de la casa (el modelo pesa 0,3, como en `picks.js`; la casa, su cuota con
un 7 % de margen supuesto). No se reparte con el total de la lista como en `picks.js`: en las de «1 o más» la lista lleva a todos los
convocados y la probabilidad de la casa se hundía (un jugador con 8 de 10 salía al 52 %). Es una decisión, no una medida.
Con *Cuota justa* se usa la del modelo y la selección va al cupón sin cuota (el cupón pide la total). Cada selección cumple primero
la regla del plan (valor esperado de −10 % o más, cuota de 1,10 a 15); si así no sale ninguna combinada, salen sin ese filtro y con
lo que devuelven de media según el modelo. La probabilidad de la combinada es el producto, como si fueran independientes: es una
estimación. La primera vez del día tarda en torno a un minuto (las fichas de ESPN de cada jugador); luego hay 5 min de caché. Las
entradas no están: ESPN no da las de cada jugador y no hay otra fuente gratuita.

## Medida del 10-12-2026: doble oportunidad y calibración

- **Doble oportunidad**: `marketProb` de `picks.js` repartía la probabilidad de la casa entre 1X, 12 y X2 para que sumaran 1, y
  suman 2 (cada resultado sale en dos). La casa salía con la mitad (1X: 22 % en vez de 45 %, de media 0,33 frente a 0,67 del modelo
  en las 21 resueltas), la mezcla la hundía y en el reajuste diario el modelo parecía mucho mejor que la casa. Arreglado (`sumOf`,
  prueba en `server/test/futbol-margen.test.js`); las líneas guardadas antes no cuentan en el reajuste ni en la vigilancia
  (`SOUND_SQL` de `bets/tuning.js`).
- **Calibración, contando por partido** (datos hasta el 6-12, sin la doble oportunidad): goles «menos» 59,2 % acertado frente a 56,6 %
  dicho (54 partidos, z = 0,6), goles «más» 37,2 % frente a 44,2 % (24 partidos, z = −1,2), resultado y hándicap 46,8 % frente a 46,7 %
  (33 partidos). Nada significativo. Frente a la casa sola, la app pierde 7 milésimas de log-loss en resultado y hándicap y 4 en
  goles «más» (sin significación con tan pocos partidos); el modelo solo, peor que la mezcla. Los remates y faltas sólo tienen 2
  partidos resueltos y las líneas de jugador y córneres de las casas empiezan a guardarse ahora: hay que repetirlo en unas semanas.

## Tarjetas, sólo para valorar un ticket (`ticketCardPicks` de `picks.js`, 22-12-2026)

Las tarjetas siguen sin recomendarse. Sólo se calculan cuando salen en un ticket que se pasa por *Valorar una combinada*: del partido
(`cards|<mitad>||<línea>`) o de un equipo (`team_cards|<mitad>|<a o b>|<línea>`), con la mitad 0 (partido), 1 o 2.

- La media sale de `totals.js`; en una copa, de la liga que comparten los dos equipos.
- Por mitades, el 35 % cae en la 1.ª y el 65 % en la 2.ª (`CARDS_HALF`; 213 partidos de 2026 de las cinco grandes ligas y la Champions).
  Con esa media, más de 1,5 de un equipo en la 2.ª mitad: decía 37,5 % y pasó el 36,4 %; más de 2,5, 14,4 % y 13,8 %.
- Las de los dos equipos van algo ligadas: 0,32 en 2.237 partidos enteros y 0,09 sólo en la 2.ª mitad (`combo-corr.ts`).
- «Ambos equipos con N o más» (`cards_both|0||N`, `bothOver`): ligadas a 0,3. En 469 partidos que no se usaron para elegirlo, 2 o más
  cada uno: decía 41,8 % y pasó el 45,8 % (sin ligar, 37,5 %); 3 o más, 16,7 % y 16,4 %.
- Fiabilidad 35 (`CARD_REL`): dependen del árbitro, así que una combinada con tarjetas nunca sale «Buena».
- Se resuelven con la cronología (`settle.js`), sólo si cuadra con el total de la ficha y sin rojas; si no, a mano.

## Estadísticas sólo para valorar tickets (`ticket-stats.js`, 22-12-2026)

Remates, remates a puerta, faltas, córners y paradas de un equipo o del partido, y tarjeta, gol, asistencia y «marca o asiste» de un jugador. No se
recomiendan: no se han comparado nunca con las cuotas de las casas. Salen de los resúmenes guardados (`season.js`), sin pedir nada más a ESPN. Las
paradas son los tiros a puerta del rival menos sus goles (en 80 porterías, igual que ESPN en 66 y a una como mucho en 78).

`docker compose exec football node services/football/backtest-tickets.js` (7 s): 1.370 partidos, ajuste hasta el 2-11-2026 y prueba después.

| | modelo | media de la liga | decía 70 % |
|---|---|---|---|
| Remates de un equipo | 0,4953 | 0,5712 | 74 % |
| A puerta de un equipo | 0,5704 | 0,6109 | 72 % |
| Faltas de un equipo | 0,5419 | 0,5760 | 70 % |
| Córners de un equipo | 0,5823 | 0,6198 | 72 % |
| Paradas | 0,5862 | 0,6061 | 73 % |
| Remates del partido | 0,4905 | 0,5023 | 77 % |
| A puerta del partido | 0,5800 | 0,5915 | 77 % |
| Faltas del partido | 0,5556 | 0,5859 | 70 % |
| Córners del partido | 0,6761 | 0,6799 | 69 % (decía 65) |

(log-loss: menos es mejor). De jugador, siendo titular: gol 0,2761 frente a 0,3155 (decía 46 %, pasó el 46 %), marca o asiste 0,3889 frente a 0,4367
(decía 47 %, pasó el 40 %: por arriba exagera), asistencia 0,2482 frente a 0,2646, tarjeta 0,4471 frente a 0,4513 (casi nada: la decide el
árbitro). El gol y la asistencia parten de lo que remata el jugador (`role`), no de la media de la liga.

Los totales del partido se quedan algo cortos. La media esperada cuadra (27,8 remates y 28,1 reales en noviembre), pero en diciembre se ha rematado más
(27,9 y 28,8): no se corrige para no ajustarlo a la prueba. Si sigue en enero, mirarlo.
