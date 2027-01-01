# 08 · Baloncesto

La segunda app: se elige arriba con el selector **League of Legends | Baloncesto** (acento naranja). Tiene sus
propias secciones *Partidos*, *Jugadores* y *Apuestas* (las apuestas con `sport: 'basket'`). Empezó como una
adaptación de *courtside-edge* (app de un amigo de Jordi, sólo NBA) y ahora cubre varias ligas.

Código: `server/services/basket/` (datos), `server/lector/runner.js` (`BASKET_BOOKS`, cuotas),
`server/services/odds/odds.js` (`winamaxBasketInto`, normalizador), `src/views/BasketMatches.tsx` y
`src/views/BasketPlayers.tsx` (pantallas), `src/components/BasketAnalyzer.tsx` y `src/components/BasketOdds.tsx`,
`src/lib/basket-model.ts` (modelo), `src/lib/value.ts` y `src/components/ValuePanel.tsx` (valor, fiabilidad y
veredicto, comunes con LoL).

## Datos (servicio `basket`, puerto 4004, esquema `basket`)

| Liga | Fuente | Qué hay |
|---|---|---|
| NBA, WNBA | API pública de ESPN | Partidos, plantillas, bajas (NBA), buscador, partidos de cada jugador |
| NBL (Australia) | API pública de ESPN (`basketball/nbl`) | Lo mismo que la WNBA salvo dos huecos que se rellenan en `espn.js`: el registro de cada jugador (ESPN lo da vacío) se monta con los box scores de su equipo (`boxLogs`), y a la clasificación le faltan casa, fuera y últimos 10, que se calculan con los resultados (`tableFromGames`, que también la da entera si ESPN no responde con nada). Los líderes y medias de la ficha de equipo salen de esos registros. La plantilla de ESPN no es de fiar (faltan fichajes, sobran los que se fueron y decenas que nunca han jugado): la plantilla es quien ha jugado con el equipo esta temporada según los box scores, con dorsal y posición de ESPN si los tiene (`squadFix`) |
| Euroliga (`E`), EuroCup (`U`) | API pública de la Euroliga (`api-live.euroleague.net`) | Calendario de la temporada, plantillas y box score de cada partido; los partidos de un jugador se montan con los box scores de su equipo (esta temporada y la anterior) |

**NBL**: ESPN sólo tiene jugadores en los box scores desde febrero de 2026 (el final de la 25-26 y su playoff); antes vienen
vacíos. El modelo ve por eso menos partidos que en la NBA, y la fiabilidad lo refleja. La numeración de la temporada es la de la
NBA (2027 = 26-27), los cuartos son de 10 minutos (`flow`, `gameMinutes` en `src/lib/basket-leagues.ts`) y tiene jugada a jugada
con coordenadas, como la NBA. El lector la busca en Winamax por el torneo
"NBL" y en Betway en `australia/nbl` (si esa lista no existe, en la de baloncesto).

La ACB no tiene fuente gratis conocida. La NCAA está en ESPN, pero tiene cientos de partidos al día y no se ha metido.
Sofascore bloquea las peticiones automáticas y no se usa.

Los días van en **hora de España**: un partido de la NBA a la 01:30 cuenta en el día siguiente (se piden a ESPN los
días de EE. UU. que tocan y se filtra por hora). Caché en memoria y en `basket.cache`; los box scores terminados no se
vuelven a pedir.

| Ruta | `window.api` | Qué devuelve |
|---|---|---|
| `GET /api/basket/leagues` | `basket:leagues` | Ligas con nombre, país y logo |
| `GET /api/basket/games?date=` | `basket:games` | Partidos de todas las ligas de un día de España (`id` = `liga:id`) |
| `GET /api/basket/days?from=&n=` | `basket:days` | Partidos y partidos en juego por día, para la tira de días |
| `GET /api/basket/live` | `basket:live` | Partidos en juego (aviso rojo del selector) |
| `GET /api/basket/roster/:league/:team` | `basket:roster` | Plantilla |
| `GET /api/basket/injuries` | `basket:injuries` | Bajas de la NBA |
| `GET /api/basket/boxscore/:id` | `basket:boxscore` | Estadísticas del partido: puntos por cuarto, jugadores, totales y enfrentamientos de la temporada |
| `GET /api/basket/players/search?q=` | `basket:search` | Jugadores de NBA, Euroliga, EuroCup y NBL (`/api/basket/search` es la del buscador de la cabecera) |
| `GET /api/basket/gamelog/:league/:id?team=` | `basket:gamelog` | Partidos del jugador (en la Euroliga hace falta su equipo) |
| `GET /api/basket/absences/:league/:id?team=` | `basket:absences` | Partidos recientes de su equipo que no jugó, con el motivo (sólo las ligas de ESPN: NBA, WNBA y NBL). El registro de ESPN se los salta; salen del boxscore de cada partido (`didNotPlay`), guardados para siempre en `keep:dnp:<liga>:<partido>`. En la gráfica del analizador van en gris, y un 0 jugando como barra roja corta. El boxscore del partido trae también `out` (los que no jugaron) |
| `GET /api/basket/schedule/:league/:team` | `basket:schedule` | Calendario del equipo esta temporada (para saber si un jugador vuelve de una baja). Sólo las ligas de ESPN (NBA, WNBA y NBL) |
| `GET /api/basket/rest/:id?home=&away=` | `basket:rest` | Descanso de los dos equipos antes del partido (`rest` en `espn.js`, del calendario del equipo en hora de Nueva York): noches libres (0 = B2B), partidos en las 4 últimas noches, partido anterior y si mañana vuelve a jugar. Sale bajo el marcador del partido y en el contexto del jugador |

### Hora del salto inicial de la NBA (1-1-2027, `server/shared/tip.js`)

La hora que se anuncia es la de la retransmisión. Con la hora de la primera jugada de ESPN en 96 partidos de noviembre y diciembre de 2026, el
balón sube 10,8 min después de mediana (del 5 % al 90 %, entre 10,2 y 12,9); en los 17 de televisión nacional, 13,1. En la WNBA son 3 (13 partidos), así
que sólo se corrige la NBA, con 10 min. Si la hora de ESPN no cae en múltiplo de 5 ya es la de verdad (la corrige al empezar) y no se suma nada.

Cada partido de la NBA lleva `tip` además de `date`. `tipOf(g)` (`shared/tip.js` y `src/lib/basket-names.ts`) es la que se enseña y la que decide si
ha empezado, hasta cuándo se leen y valen las cuotas, la cuota de cierre, el inicio de apuestas y recomendaciones, y la vigilancia de bajas.
`date` es la oficial: sólo para el día y para el modelo, que la compara con la de los historiales (ESPN da la oficial); con la corregida, un partido ya
jugado contaba como anterior a sí mismo. Que haya empezado lo sigue diciendo primero el estado de ESPN. La ficha enseña también la anunciada.

## Cuotas

- El partido se guarda como **visitante (a) contra local (b)** con los nombres de la fuente y `alt` con los demás
  (la Euroliga da "Real" y las casas dicen "Real Madrid" o "R. Madrid"). Ver `matchOfGame` en `BasketOdds.tsx`. Los nombres de las
  casas que no se parecen al de la Euroliga van en `ALIAS` de `euroleague.js`, por el código del club: Winamax llama "Tortona Basket"
  al Derthona. "Riga Zelli" / "Rigas Zelli" (una letra) lo resuelven `teamScore` (`odds/equipos.js`) y, para encontrarlo en las
  listas de las casas, una palabra distintiva en común ("Zelli") en el lector. Comprobado el 18-11-2026 con 23 partidos con cuotas
  de las dos casas (NBA, Euroliga, EuroCup y NBL): totales iguales o a un punto entre casas, mitades y cuartos en proporción y las
  mismas líneas de jugador.
- El lector busca en Winamax en el estado de la portada de baloncesto (deporte 2) y, si no está, en los torneos de la
  liga por su socket; en Betway, en la lista de la liga (`grp/basketball/usa/nba`, `international-club/euroleague`…).
  En Betway se leen todas las pestañas del partido (principales, mitades, cuartos, jugadores).
- Normalizador: ganador, hándicap, total y puntos de cada equipo, del partido (periodo 0), de cada mitad (1-2) y de cada
  cuarto (11-14). Las líneas de jugador van con la clave `player|<estadística>|<jugador>|<línea>`, con los nombres de
  `BASKET_MARKETS` (Puntos, Rebotes, Asistencias, Triples anotados, Pts + Reb + Ast…). El resto va como mercado propio.
- **Líneas del partido como de un periodo.** Cuando un partido no tiene una pestaña de periodo (la NBL no tiene `1st-half` ni
  `1st-quarter`), Betway devuelve la página del partido entero, y como el periodo sale de la pestaña salían cosas como «1.er
  cuarto: menos de 188,5 puntos», que la resolución daba por ganada con 56 puntos. Dos defensas en `odds.js`: `isPeriodCopy`
  descarta la página si se parece a cualquier página principal de Betway del partido (el 80 % de sus líneas están en ella y
  cubren la mitad de la principal; da igual de qué lectura sea), y `dropImpossiblePeriods` quita los totales de periodo que se
  acercan al del partido: una mitad por encima del 75 % del total del partido, un cuarto del 45 %; por equipo, el 42 % y el 30 %
  (en lo guardado, lo más alto de verdad fue el 54 % y el 26 %, y las copias, del 94 % para arriba). En el hándicap y el ganador
  no se puede saber por la línea: ahí sólo vale la primera. La migración `bets/017_periodos_imposibles.sql` borró las
  predicciones de ese tipo que ya se habían guardado (286 en local, todas de la NBL y de Betway).
- **De quién es un total de Betway** (`marketsInto`; `server/test/betway-equipos.test.js`): lo que va delante de «Puntos totales» es el equipo, y se
  reconoce con `teamScore`. Betway escribe «Los Angeles Clippers» y ESPN «LA Clippers»: hasta el 27-12-2026 los puntos de los Clippers en el
  1.er cuarto (27,5) pasaban por el total de los dos, y los del partido, por los de un jugador. Un nombre que no se reconoce no se guarda, y
  `dropImpossiblePeriods` quita también los totales demasiado bajos.
- **Página de otro partido en Betway** (`otherTeams` de `otro-partido.js`): el lector cogió Grizzlies–Clippers para Grizzlies–Lakers por la
  palabra «Angeles». Las ciudades con dos equipos ya no cuentan como palabra distintiva y, si el título de la página es de otros equipos, la
  lectura se rechaza, se olvida la dirección y se busca de nuevo.
- Lecturas programadas: el programador de `odds` también crea trabajos para los partidos de baloncesto que empiezan en
  las próximas N horas.

## Modelo (`src/lib/basket-model.ts`)

- Mercados: PTS, REB, AST, 3PM, PRA, P+R, P+A, R+A, STL, BLK, S+B, TOV.
- Proyección: media ponderada (vida media de 10 partidos; esta temporada ×1,6, playoffs ×0,85, pretemporada fuera
  salvo que no haya otra cosa). Mitad media directa, mitad ritmo por minuto × minutos previstos (60 % últimos 5, 40 %
  media). Ajuste en casa / fuera (±6 %) y contra el rival (±10 %), encogidos hacia 1 según la muestra.
- Ajustes medidos (`PROJ`, ver *Calibración de noviembre de 2026*): los partidos de la temporada pasada cuentan ×0,88 en la
  estadística y ×0,92 en los minutos; los minutos previstos por encima de 30 se acercan un 15 % a 30; la varianza ×1,2.
- Probabilidad: binomial negativa (o Poisson) si la media es menor de 12; normal con corrección de continuidad si no.
  Se mezcla con la frecuencia ponderada de superar la línea (el modelo cuenta como 10 partidos).
- Fiabilidad: muestra de esta temporada (25), historial (15), regularidad (20), minutos estables (15), margen sobre la
  línea (15), modelo frente a histórico (10). Resta 20 si está lesionado o en duda, 8 si cambió de rol (minutos ±18 %)
  y 15 si la muestra tiene pretemporada.
- ESPN numera la temporada por el año en que acaba (2027 = 26-27) y la Euroliga por el año en que empieza (2026 = 26-27).

## Valor común con LoL (`src/lib/value.ts`)

- `devig`: con las dos cuotas quita el margen exacto; con una, lo estima (7 %).
- **Escaleras de jugador** (sólo el «más», como «20+» o las líneas de Winamax sin «menos»; 9-12-2026): la probabilidad sin margen es la de
  la cuota elevada a 1,24 (`LADDER_POWER`, `devig(…, ladder)`), no dividida entre 1,035. Con 21.619 líneas de un solo lado ya
  resueltas, la casa sin margen decía 35,2 % y acertaban el 30,2 %: las casas
  cargan más margen cuanto más larga es la cuota. Ajustado hasta el 25-11-2026 y comprobado del 26-11 al 2-12 (el exponente sale igual
  cortando el 21-11): log-loss de la casa 0,4949 → 0,4865, de la mezcla con el modelo 0,4889 → 0,4847, y calibrada por tramos. Las
  1.894 de un solo lado que salían con valor esperado positivo perdían 0,21 unidades por apuesta; con la potencia salen 74 (+0,17).
  Contando por partido (las líneas de un partido no son independientes): son 76 partidos, y la mejora de la mezcla tiene t = −2,8
  (−1,7 en la comprobación sola, que son 17 partidos): va en el mismo sentido, pero conviene volver a medirla con más partidos.
  Las de «más» y «menos» no lo necesitan (acertaban el 49,3 % frente al 50,5 % que decían). Si lo tocas, repítelo con las líneas de
  `bets.predictions` sin pareja.
- `devigBooks`: con varias casas, quita a cada una su propio margen y las promedia (las que sólo dan un lado, con la mitad de peso).
  Lo usan jugadores (analizador, escáner, recomendaciones) y puntos de equipo, con las cuotas de todas las casas de esa línea; lo que se
  paga es la cuota elegida. Hasta el 12 de noviembre de 2026 se quitaba el margen a la mejor cuota de cada lado aunque fueran de casas
  distintas: salían márgenes casi nulos (0,3 %) y la probabilidad de la casa inflada del lado elegido, y la misma apuesta daba +7 % desde
  la recomendación y +0,8 % al pulsar la cuota de una casa. Las `p_market` de `bets.predictions` anteriores a esa fecha están hechas así.
- **Las casas no coinciden** (`BOOKS_APART`, 0,15; 26-12-2026): si en una línea la probabilidad sin margen de una casa se separa más de 15
  puntos de la de otra, no se promedia: cada lado lleva la más baja que le da alguna, sale el aviso «Las casas no coinciden» y nunca se
  recomienda (`isApart`: ni en las listas, ni en «Vuelven hoy», el plan o los avisos; en *Valorar una combinada* no puede salir «Buena»).
  El caso: Cissoko, más de 2,5 asistencias, a 3,70 en Winamax (19,7 %) y a 1,28 en Bet365 (73,6 %); la media, 46,7 %, daba +47 % de valor y
  con la más baja da −23 %. El 15 **es una decisión, no una medida**: ese día eran 12 líneas de unas 2.300 con dos casas. Para medirlo se
  guardan `books_gap`, `books_avg` y `books_low` en `bets.predictions` (migración 037) y salen en *Acierto del modelo* («Cuando las casas
  no coinciden»). Las separadas no cuentan para el reajuste de pesos ni para la vigilancia. El límite está también en `predictions.js`.
- `sideValue`: EV = p × cuota + nula − 1; ventaja = probabilidad estimada − probabilidad de la casa sin margen;
  stake = ¼ de Kelly con un tope del 3 % del bank.
- `blendWithMarket` (sólo baloncesto; LoL usa el modelo a secas): la `p` del EV mezcla en logit el modelo y la casa sin margen, con peso
  0,3 en jugadores (0,15 con menos de 10 partidos; era 0,4 y 0,2 hasta noviembre de 2026) y 0,25 en equipos. El peso se multiplica por 4·q·(1−q), con q la probabilidad de la casa:
  hacia los extremos el modelo sale optimista y una diferencia pequeña da un EV enorme con cuotas altas. **Los pesos son una decisión, no una
  medida:** no hay cuotas históricas de baloncesto. Al lado del valor se enseñan siempre la probabilidad
  con la que se calcula (la mezcla) y su cuota justa (`fairOdds`): así, valor positivo es siempre cuota mayor que la justa. El análisis pone las
  dos, *Modelo* y *Modelo + casas*. Hasta el 26-12-2026 el escáner enseñaba las del modelo solo y salía «justa 3,93, cuota 3,70, +47 %».
- `tooFar`: 0,85 de diferencia en logit entre modelo y casa (50 % frente a 70 %, o 10 % frente a 21 %). En jugadores resta 10 de fiabilidad
  (25 hasta diciembre de 2026). Si el modelo está muy **por encima** de la casa en el lado que se apostaría (`farAbove` de
  `basket-picks.ts`, `farOver` de `value.ts`), la línea no se recomienda desde el 27-12-2026: sale aparte con el aviso de mirar cómo viene
  el jugador, su equipo y el rival (`farNote`, `FAR_WARN` de `basket-model.ts`); muy **por debajo**, se descarta. Ver «El modelo muy por encima de la casa» más abajo.
- `reliability`: suma los factores de cada deporte, reescala a 100 y resta las penalizaciones.
- `verdict` / `verdictOf`: *Apostar* (EV ≥ 2 %, fiabilidad ≥ 55), *Valor ligero* (EV ≥ 1 %, fiabilidad ≥ 45) o *No apostar*. En baloncesto,
  desde el 26-12-2026, *Valor ligero* también pide un 2 % (`MIN_PICK_EV`): por debajo cuenta como que ninguna sale a cuenta.
  **Es el único criterio de toda la app** (`BET_EV`, `BET_REL`, `LEAN_EV`, `LEAN_REL`): la etiqueta *Con valor* de las
  recomendaciones es *Apostar*, la banda de las mejores y la principal de cada perfil sólo cogen *Apostar* o *Valor ligero*, y lo usan
  también tenis, LoL y Acierto del modelo. Hasta noviembre de 2026 cada pantalla tenía el suyo (la banda cogía cualquier EV positivo y
  el análisis pedía un 4 %), y la misma apuesta salía como de las mejores en una y como *No apostar* en otra.
  Si el modelo se aleja demasiado de la casa (`tooFar`), en LoL y en tenis el veredicto es *No apostar* aunque el valor salga alto. En
  baloncesto (`verdict` con `farWarn`) también, y además lleva el aviso en `Verdict.far` si el modelo está muy por encima.
- Las cuotas cambian: al abrir el análisis desde una recomendación, si la cuota de ese lado ya no es la que se vio en la lista, se
  avisa arriba (la de antes y su valor, la de ahora y el suyo). El veredicto es siempre con la cuota de ahora.

## Interfaz

- *Partidos* (`BasketMatches`; la lista, en `src/views/basket/`). Arriba se elige *Partidos* o [*Recomendaciones*](#recomendaciones). Tira de días con el
  número de partidos, filtro En juego / Próximos / Terminados, interruptor de cuotas de ganador y la lista (`GameList`,
  reparto en `heroOf`, `runsOf` y `groupGames`). Se elige cómo se agrupa y se recuerda (`basket-group`): *Competición* (de entrada; un bloque por liga
  que se puede plegar, primero la del destacado, luego las que tienen algo en juego y al final las que ya han terminado), *Jornada* (`roundDay`: el día en el país de la liga, así que la noche de la
  NBA sale entera con su madrugada, que en España ya es el día siguiente; pide los dos días y la tira no lleva número de partidos, porque
  los cuenta por día de España) y *Horario* (todas las ligas juntas). Hay un partido destacado (el primero en juego o, si no hay, el próximo; dentro
  de su bloque) y todos llevan la misma tarjeta (`GameCard`, que es `LiveBoard` en compacto): antes de empezar, escudo y nombre grandes y la hora en la cápsula, con la probabilidad y las cuotas debajo; terminado, «Final» y el que pierde en gris claro; aplazado, sin puntos.
  Dentro de cada bloque van por tandas (en juego, próximos y terminados), cada una en sus filas, con su título una vez; en *Horario* manda la hora y sólo se parte donde cambia el estado. Nada se anima al cargar ni lleva desenfoque, y los escudos se piden al acercarse. La barra de
  probabilidad sale de las cuotas sin margen (`devig`) y sólo con las dos, de la misma casa, y antes de empezar: Winamax y, si no las tiene, Betway o Bet365 (`FIRST` de `src/lib/basket-match.ts` en la ficha; `first: 'winamax'` de `/api/odds/board`, `oneBook`, en la lista). Las demás casas salen al lado, para comparar, con la que más paga en blanco. Los colores (`gameColors` de
  `src/lib/basket-colors.ts`) son los de la tabla de la NBA (`src/lib/nba-colors.ts`) o salen de los dos de su equipo; si los dos se parecen (menos de 0,09 en OKLab) el visitante pasa a su alternativo y el local conserva el suyo; si ninguno de los dos llega, el visitante lleva el que más se separa. La barra (gráficos, cuartos, probabilidad) es ese mismo fondo aclarado, y si las dos salen casi iguales, la del visitante más clara, y son grises si faltan; sin escudo, las siglas. Los nombres se enseñan con `teamName` (el largo) y `teamLabel` (el de las tarjetas): la Euroliga manda «Real» o «Hapoel», y ahí salen con su ciudad; `name` no se cambia, que es la clave de las cuotas.  En pantallas anchas, debajo de los próximos, las mejores de las próximas 24 h. Se entra
  siempre en *Partidos*. Al pulsar un partido se abre su ficha a página completa
  (`GameDetail`, piezas en `views/basket/match/`): cabecera (`LiveBoard`, `board.css`) y cinco pestañas con sus vistas dentro (`src/lib/basket-tabs.ts`):
  *Resumen* (*Claves*: comparación, puntos esperados frente a las casas, temporada y bajas; *Recomendaciones* y *Plan*, antes de empezar),
  *Cuotas* (*Cuotas*: quién gana, total con la línea que se mueve, hándicaps y todos los mercados; *Puntos*; *Líneas*, antes de empezar),
  *Estadísticas* (*En directo* o *El partido*, *Equipos* y *H2H*), *Jugadores* (*Plantillas* y *Valor de jugador*) y *Noticias*.
  Terminado, la segunda se llama *Puntos*, porque ya no hay cuotas. Se abre en *Claves* o, en juego y terminado, en las estadísticas del
  partido; desde un aviso, una recomendación o «Tus apuestas», donde toca (`startView`).
- En la lista, un partido en juego no lleva cuotas ni probabilidad: el lector deja de leerlo al empezar y las guardadas son de antes (en producción salía Portland a 1,34 perdiendo de 12 a falta de 2:26).
- *Estadísticas* (`GET /api/basket/boxscore/:id`, se refresca cada 10 s en juego, en todas las pestañas de la ficha y al volver a la pestaña del navegador; trae también las jugadas, `flow`, y la hora de la
  lectura, `at`): *En directo* o *El partido*, *Equipos* y *H2H*. La primera son, en este orden, cómo va (`LiveFlow`), los que tiran
  del partido, cómo están tirando, los cinco duelos y de dónde salen los puntos (`LiveBlocks`), la tabla de cada equipo y los
  enfrentamientos de
  la temporada. La foto de quien ya no está en la plantilla (un partido de antes de un traspaso) sale de su id de ESPN, y sin foto van las iniciales del
  nombre y el primer apellido (`src/lib/initials.ts`: Trey Murphy III, TM). Las columnas de la tabla se ordenan al pulsarlas (de más a menos, de menos a más, orden normal).
  Pulsar un jugador abre su partido (`BasketPlayerGameDialog`, como en fútbol): foto de ESPN, filtro Todos / Q1… / Pr,
  media pista con sus tiros (dentro y fallados) y sus estadísticas, y un botón *Sus líneas* que lleva al analizador.
  "Todos" sale del boxscore (oficial); cada cuarto y los tiros, de las jugadas de ESPN
  (`GET /api/basket/player-game/:id/:jugador`, `playerGame` en `espn.js`: el primer participante de cada jugada es quien la
  hace y el segundo quien asiste, roba o tapona; coordenadas en pies desde el aro). Sólo NBA, WNBA y NBL: la Euroliga no da
  jugada a jugada y su ficha sale sin pista ni cuartos.
- **El marcador del directo** (`src/lib/basket-live.ts`, `use-live-game.ts`): el marcador llega de la lista (`list`) y, en la misma
  respuesta del boxscore, de la cabecera de ESPN (`head`), de los totales (`box`) y de las jugadas (`plays`), que no siempre van a la vez.
  - **La cabecera** es una sola pieza en todos los estados. Antes: la hora en la cápsula y el puesto en el sitio de los puntos. En juego:
    reloj, cuarto y luz roja, sin barra de progreso. Pausas: «DESCANSO, Vuelve el 3.º» o «Fin del 1.º», sin luz. Final: «FINAL», con el que pierde en gris.
    La mezcla de los dos colores se corre medio punto por punto de ventaja, 6 % como mucho (`leanOf`). El tamaño depende del ancho de su
    caja (`@container`, 760 px), no de la pantalla: a 1000 px, cifras de 124 px en el 33,5 % y el 66,5 % (con tres, 106 px en el 32 % y el 68 %) y
    escudos de 78 px en el 8 % y el 92 %. «Parcial 8-0» va debajo de la cápsula, fuera de ella: no la mueve. La liga y la fecha, en una etiqueta
    arriba a la derecha (en estrecho, arriba en el centro), y la estrella del local, abajo a la derecha para que no choquen.
    El escudo de fondo va entero, sin máscara: 43 % del ancho centrado en el 9 % a la izquierda y 46 % en el 93 % a la derecha, con opacidad de 0,17 a
    0,32 (`crest-box.ts`: el dibujo de cada escudo sin el margen de su imagen, medido; si una liga cambia un escudo, hay que volver a medirlo). Un
    equipo de fondo negro o gris no lleva luces, que eran una mancha en el borde. El logo de la liga está en `public/ligas/` (NBA, WNBA
    y NBL); sin él, su nombre. La fase es la ronda o `phase` (el tipo de temporada de ESPN, en la misma respuesta). El cristal (desenfoque)
    sólo va en la cabecera: en Chrome con la CPU frenada 4 y 6 veces siguió a 60 fotogramas; si en un móvil baja de 50, quita `mk-cristal`.
    Seis parejas no se separan del todo ni con el alternativo y se distinguen por la franja, las barras y, si las llevan, las luces: Celtics (de verde) en San Antonio, y Hawks, Bulls,
    Rockets, Heat y Raptors en Portland (`basket-colors.test.ts`). La placa clara de un escudo es redonda (`Crest`); la de los 76ers va con sus dos fondos, azul y rojo: el 6 no se lee en ninguno.
  - Manda la fuente con la suma más alta, con los puntos de los dos equipos: mezclar uno de cada una daría un marcador que no existió. A
    igualdad, la que ha cambiado la última. El reloj, el más adelantado de las que dan ese marcador.
  - Una corrección baja el marcador en cuanto la da una fuente (`fixes` de `step`): las que aún llevan esos puntos de más no cuentan hasta
    que traen una canasta nueva o se ponen al día. Antes ganaba la suma más alta y el marcador iba 47, 48 y 47 (Pelicans–Nets, 27-12-2026).
    Una respuesta con el reloj hacia atrás es vieja, no una corrección. Una fuente que lleva más de 60 s sin responder, o sin cambiar mientras las demás
    avanzan (`STALL`), deja de contar hasta que se pone al día: sin eso, una parada en un marcador malo lo dejaba para siempre.
  - Si los cuartos no suman el marcador, la diferencia va al cuarto en juego sólo si las dos fuentes van por el mismo; si no, se quedan
    como están.
  - Lo que va por detrás más de una actualización (`LATE`, 25 s desde el primer marcador al que no ha llegado, aunque se vaya moviendo) dice «Datos de las 20:14».
  - El resumen de ESPN de un partido en juego no se sirve caducado (`live` de `remember`, `cache.js`): con una caché algo más corta que lo que tarda la ficha en volver a preguntar (hoy 8 s y 10 s), cada respuesta era la de la vuelta anterior. Aun así, la tabla de jugadores de ESPN va a ratos unos segundos por detrás de su propio marcador: eso no se puede evitar, y por eso está el aviso. No lo bajes de 10 s: ESPN guarda su respuesta 6 s (`max-age=6`).
  - En juego, quien no ha salido va en «Aún no han jugado» (`benchOf` de `basket-live.ts`): ESPN lo da como «decisión técnica» desde el primer minuto. «No juegan», sólo con otro motivo.
  - «De dónde salen los puntos» enseña los puntos y aparte las canastas («15 pts», «5 triples»; `madeOf`): «15 triples» se leía como 15 metidos.
  - Los puntos de dos son (TC − T3) × 2; si con triples y libres no suman los puntos del boxscore, ese bloque no sale. En pérdidas gana el
    que tiene menos; con empate, los dos en blanco, y con 0-0 la barra va gris.
  - Los bloques del boxscore (`LiveBlocks.tsx`, `blocks.css`): cuatro tarjetas (los dos que más anotan de cada equipo, sus dos mejores datos y su parte
    de los puntos del equipo; al pulsarlas se abre su partido), los tiros en una línea por equipo, cinco tarjetas con la barra repartida entre
    los dos y de dónde salen los puntos. Las barras crecen una vez al abrir y luego van de un valor a otro (`transition`), sin empezar de cero.
- *Cómo va el partido* (`LiveFlow`): la ventaja en cada momento (visitante arriba, local abajo), con todos los cuartos y prórrogas igual de
  anchos y sus puntos debajo; mayor ventaja, mayor parcial de cada uno, cambios de líder y empates. *Repetir el partido* y la barra usan
  los puntos ya guardados y mueven también el marcador de arriba; el directo sigue por detrás, y al llegar al final o salir de la vista se
  vuelve a él. La Euroliga y la EuroCup no dan jugadas ni reloj: sólo quién gana y los cuartos.
- *H2H* (`BasketTrends` en `BasketMatches.tsx`, tabla común en `src/components/Trends.tsx`): para cada mercado con la
  línea más igualada de las casas (ganador, total, hándicap, puntos de cada uno, total de la 1.ª mitad), cuántas veces se
  ha cumplido en los cara a cara y en los últimos 10 de cada equipo, frente a la probabilidad sin margen. Usa los partidos
  de la liga de esta temporada y la anterior (`league-games`, los mismos de los puntos). En los últimos de un equipo, el
  otro lado del mercado es su rival de cada día. Sin cuotas, las líneas salen de lo habitual de los dos (mediana, a x,5).
- *Cuotas* (`BasketOdds`): estado de cada casa, botón *Actualizar cuotas* y mercados por Partido / Jugadores /
  Mitades / Cuartos / Otros. En hándicaps y totales salen primero las tres líneas más igualadas. Clic: apuesta; clic
  derecho: combinada.
- *Valor de jugador* (`BasketAnalyzer`): si las casas tienen líneas de ese jugador y mercado, se rellenan solas (la más
  igualada) y salen como botones. Si no, se propone la proyección redondeada a x,5 y las cuotas se ponen a mano.
- *Jugadores* (`BasketPlayers`): buscador de las tres ligas y el mismo analizador.
- *Líneas* (`BasketLines`, `BasketLineScanner`): ver [Escáner de líneas](#escáner-de-líneas). También como pestaña en la ficha de un
  partido que no ha empezado, sólo con sus jugadores.
- *Puntos* (`GamePoints`): pestaña de la ficha del partido. Ver [Puntos de los equipos](#puntos-de-los-equipos).

## Escáner de líneas

*Jugadores → Líneas*. Se elige un mercado de `BASKET_MARKETS`, Más o Menos y la línea, y salen los jugadores, primero los más rentables (sin
cuotas, de más a menos probabilidad). La línea admite `4,5`, `4.5`, `+4.5` (Más) y `-4.5` (Menos). Se puede ordenar también por probabilidad,
fiabilidad o proyección.

- **Partidos:** los que no han empezado de las próximas 24 horas, o de hoy, mañana o pasado. Por defecto no es el día natural porque en
  hora de España los partidos de la NBA de esta noche ya cuentan como de mañana. Una proyección de antes del partido no vale para uno en
  juego, así que esos no salen.
- **Cálculo:** `scanLine` llama al mismo `analyze` que el analizador, y pulsar una fila abre el análisis con ese mercado y esa línea.
  Las dos pantallas deben dar siempre la misma probabilidad.
- **Datos:** `GET /api/basket/team-logs/:league/:team` trae la plantilla con los partidos de cada jugador. El log de un jugador en ESPN
  pesa unos 700 KB: por eso `remember` (`cache.js`) guarda sólo el resumen y `bulk` limita a 8 las peticiones a la vez. Con 8 partidos
  tardó unos 25 s la primera vez y 4 s con la caché.
- **Cuotas:** las de las casas si tienen esa línea exacta para ese jugador, con el EV y un clic para el cupón. Si tienen otra línea, sale
  «línea X». Las consultas van con `quiet`: mirar muchos partidos no es abrirlos, y el marcador usa «el último abierto» para repartir
  sus capturas.
- **Filtros:** minutos previstos (15 por defecto), al menos 3 partidos, y fuera las bajas (`Out`, sanción o no haber jugado los últimos
  3 partidos de su equipo; es el único aviso en Euroliga y EuroCup, cuya API no da bajas). Cuota mínima (1,50 por defecto): mira la cuota de
  la casa y, si no tiene esa línea, la justa, porque si la justa ya es baja lo que paguen será menos todavía.

### Cuánto fiarse (backtest)

Sólo con lo anterior a cada partido, NBA 25-26 (desde 15 partidos jugados, n = 683 571) y 26-27 hasta el 5/11/2026 (n = 89 612).

| Dicho por el modelo | 25-26 real | 26-27 real |
|---|---|---|
| 40-50 % | 44,9 % | 40,5 % |
| 60-70 % | 63,7 % | 59,4 % |
| 70-80 % | 72,6 % | 70,0 % |
| 80-90 % | 82,0 % | 80,1 % |
| 90-100 % | 92,8 % | 91,5 % |

Ordenar selecciona los extremos, y ahí sale optimista. Misma línea en cada jornada:

| | 25-26: dicho → real | 26-27: dicho → real |
|---|---|---|
| El 1.º | 76,6 % → 71,0 % | 78,6 % → 73,5 % |
| Los 5 primeros | 67,8 % → 63,4 % | 69,0 % → 62,7 % |
| Los 10 primeros | 62,0 % → 58,3 % | 63,0 % → 57,8 % |

- Más de 4,5 asistencias en 25-26: los 5 primeros decían 83,9 % y se cumplió un 81,2 %.
- Robos y tapones son lo menos fiable: con p ≥ 80 % dicen un 85 % y se cumple un 75 % (25-26).
- La fiabilidad sí separa (25-26, p ≥ 70 %): de 70 para arriba dice 86,1 % y se cumple 83,7 %; entre 50 y 70, 78,3 % y 74,7 %; por debajo de
  50, 74,9 % y 67,6 %.
- Se probó una corrección logística (ajustada con 25-26, evaluada con 26-27). Mejoraba muy poco (Brier 0,1120 → 0,1117) y apenas tocaba
  el 1.º del ranking, así que no se aplicó: el sesgo viene sobre todo de seleccionar, no de una mala calibración. Se avisa en la pantalla.
- **Límites:** sólo cuenta partidos que el jugador jugó y plantillas actuales. No hay líneas históricas de las casas, así que **no se ha
  podido medir si el EV gana dinero**: el backtest dice si la probabilidad es correcta, no si se le gana a la casa. Euroliga, EuroCup,
  WNBA y NBL no se han evaluado.

## Recomendaciones

*Partidos → Recomendaciones* (las próximas 24 h o el día que se elija) y pestaña *Recomendaciones* de cada partido sin empezar. Es lo mismo que
en tenis, con otra idea de orden: una cuota de 1,11 muy probable no da dinero, así que dentro de cada perfil manda el valor.

Lógica en `src/lib/basket-picks.ts` (funciones puras) y datos y pantalla en `src/components/BasketPicks.tsx`. Se calcula en el navegador, como el
escáner, con el mismo `analyze`: el modelo de jugadores está en TypeScript y el servicio es CommonJS.

- **Por casa (`onlyBook`, filtro *Casa*: Las dos · Winamax · Betway, se recuerda en el navegador):** con las dos, cada línea coge la mejor
  cuota de cualquiera y la probabilidad de la casa sin margen mezcla las dos, así que una recomendación no se puede comprobar tal cual en
  ninguna web. Con una casa elegida se calcula sólo con sus cuotas: la cuota, la probabilidad de la casa y el valor son de ella, y lo que no
  tiene no sale (se avisa de los partidos sin cuotas suyas). La banda *Las mejores de las próximas 24 h* usa la misma. Como las cuotas se
  leen de las webs y una lectura puede fallar, el pie pide comprobar la cuota en la casa antes de apostar. Las predicciones del *Acierto
  del modelo* se guardan con lo que se haya calculado (con una casa, sus cuotas).
- **Qué entra:** cada línea real de las casas de jugadores (`playerPicks`) y de totales y puntos de equipo, del partido, las mitades y los cuartos
  (`teamPicks`). Ganador y hándicap no, porque el modelo no los calcula. Sin cuotas no se recomienda nada ni se piden los partidos de los
  jugadores: los logs sólo se piden de los partidos con líneas.
- **Qué se descarta (`saneLine`):** cuota por debajo de 1,20 o por encima de 15, fiabilidad menor de 40, EV menor de −12 %, el modelo muy por
  debajo de la casa (`tooFar` con el modelo por debajo), bajas, menos de 3 partidos o de 15 minutos previstos.

### El modelo muy por encima de la casa (diciembre de 2026)

Hasta el 2-12-2026 esas líneas salían *No apostar* y no entraban en las recomendaciones, por si era un error del modelo. Se midió en
producción (`bets.predictions`, líneas de baloncesto resueltas del 12-11 al 2-12-2026, 151.800 en total; lectura con permiso de Hugo),
con las que tenían valor (EV ≥ 2 %) y `tooFar` con el modelo por encima. Beneficio por cada 100 € a cada línea:

| | Hasta el 28-11 | Desde el 29-11 (cuenta las bajas de compañeros) |
|---|---|---|
| Modelo muy por encima de la casa | 1.657 líneas, aciertan 48 %, −8,2 € | 208 líneas, aciertan 58 %, +22,6 € |
| *Apostar* (EV ≥ 2 %, fiabilidad ≥ 55, cerca de la casa) | 1.664 líneas, aciertan 30 %, −4,1 € | 730 líneas, aciertan 28 %, −11,8 € |

Las líneas del mismo jugador van juntas (si juega menos minutos, todos sus «menos» ganan a la vez). Con una por jugador y partido (la de
más valor): 577 casos hasta el 28-11 (−3,9 €) y 83 desde el 29-11 (+2,3 €, ±15 €); en total 660, aciertan 49 % cuando la casa decía 45 %
y la mezcla 52 %, −3,1 € (±5 €). No ganan seguro, pero tampoco salieron peores que las de *Apostar*, así que esconderlas era más duro con
ellas que con lo que sí se recomendaba. Por eso salieron en las listas con un aviso hasta el 27-12-2026.

**Regla única desde el 27-12-2026 (decisión de Roberto).** Cada pantalla la aplicaba a su manera y el mismo partido decía «5 salen a cuenta» en una y
otra cifra en otra. Ahora una línea que pasa el límite no cuenta como recomendada en ninguna:

- `pickVerdict` da *No apostar*, y de ahí salen `isGood` y `hasValue`: títulos, «Con valor», «Sólo con valor», el verde de la barra, el botón
  relleno, la banda de las próximas 24 h, las bajas y los avisos. El análisis (`verdict` con `farWarn`), el escáner y «Pon tú la cuota» dicen lo mismo;
- salen aparte, bajo «El modelo y la casa no coinciden» (`FAR_LABEL`), con su aviso, el botón sólo con borde y sin verde: todas en «Ver todas» y en la
  pantalla general (`far` de `arrangePicks`), y en «Las mejores» sólo las que tendrían valor (`doubt` de `bestOf`). Con «Sólo con valor» no salen;
- no se publican, así que no entran en el acierto ni en las 100; las ya publicadas no se tocan y siguen contando. Se siguen guardando en
  `bets.predictions` como todas, y que son dudosas se deduce de `p_model` y `p_market` (`FAR_SQL` de `predictions.js`, con una prueba que la compara
  con `farOver`): no hizo falta migración. Se miden en *Administración* (panel y filtro *Dudosas*; en *Resumen semanal* dejan de contar como
  recomendadas desde los partidos de ese día, `FAR_SINCE`);
- no van en el plan (`fromBasket`), no dan avisos de valor y una combinada que lleve una nunca sale «Buena»;
- la fiabilidad resta 10 en vez de 25 (con 25 casi ninguna llegaba a la mínima);
- *Acierto del modelo* las mide aparte (desglose *Frente a la casa*). Si con más semanas y el modelo con bajas de compañeros ganan, se
  puede volver a hablar de recomendarlas.

Por mercado (todo el periodo, por líneas y con pocos casos en cada uno): los puntos de equipo salieron mejor (más: +13 %, 159; menos: +49 %,
50) y los «menos» de combinados de jugador, peor (Pts + Ast: −18 %, 232). Con los datos locales del 13 al 21-11 (242 líneas) salían −25 €:
eran pocos.
- **La mejor opción:** EV positivo, fiabilidad ≥ 50 y probabilidad ≥ 30 %. Se ordena por EV + 0,1 × fiabilidad + 0,1 × probabilidad. Robos y tapones
  no salen aquí salvo que se filtre por *Defensa*, porque es lo que peor calibra el modelo. Si ninguna sale rentable se dice.
- **Perfiles:** *Más fáciles* (probabilidad ≥ 58 %), *Equilibradas* (42-58 %) y *Más complicadas* (15-42 %), de más a menos valor, sin repetir mercado
  de un jugador y con dos filas por jugador como mucho (`diversify`).
- **Con valor:** EV ≥ 2 % y fiabilidad ≥ 55, lo mismo que en tenis.
- **Filtros:** mercado, Más o Menos, línea exacta (`+2,5`), cuota mínima (1,50 por defecto, se recuerda) y *Sólo con valor*.
- **Rendimiento:** cada equipo se calcula una vez (`once`) y sólo se recalcula si cambian los mercados de verdad: la lista de mercados se compara por
  referencia porque las cuotas se vuelven a pedir cada minuto y casi nunca cambian. 2 partidos con 738 líneas tardan unos 220 ms.

Comprobado con los partidos reales de los jugadores y **cuotas de prueba generadas**, porque el 5/11/2026 no había ninguna cuota de baloncesto guardada
(la red desde la que se hizo bloquea las casas). Con un margen del 8 %, el EV máximo pasó de +65 % a +11 % al medir en logit y bajar el peso en los extremos, y
la mediana quedó en −4 %, lo esperable. **No se ha podido medir si se gana dinero ni si los pesos son buenos:** cuando `odds.price_history` tenga líneas de
baloncesto se podrá comparar el EV con lo que pasó.

### Pon tú la cuota (22-12-2026)

Debajo de las recomendaciones, `src/components/BasketAskOdds.tsx` con la lógica pura en `src/lib/basket-ask.ts` (pruebas en
`basket-ask.test.ts`): las recomendaciones con «Apostar» en la última lectura (sin las de `farAbove`), con la cuota que ve el usuario
ahora. Las cuotas se mueven: con la de ahora (`repricePick`) dice si sigue teniendo valor, más, menos o ya no (`changeOf`), y si no,
desde qué cuota lo tendría (`minPrice`). Si con esa cuota el modelo pasa a alejarse demasiado de la casa, lo dice y no la recomienda. Es el mismo cálculo que las recomendaciones (`sideValue` con el peso del modelo frente a la
casa); la probabilidad de la casa se mueve con la cuota y con el mismo margen que tenía, así que con la misma cuota sale lo mismo.

**Por qué no pregunta escaleras sin cuota leída.** Se probó (20+ puntos, 7+ rebotes… con los escalones de Bet365: puntos y combinadas
de 5 en 5; rebotes, asistencias y R+A en 3, 5, 7, 10, 13, 15, 17) y se quitó el mismo día, por tres medidas:

1. Sin casa, el modelo acierta lo que dice en las escaleras (180.085 de la NBA, ajuste 25-26, comprobación 26-27,
   `scripts/calib-escaleras.ts`: dice 55,0 % y pasa 54,9 %; 85,0 % y 85,5 %). Encogerlo no mejora. Lo de «se pasa de seguro» de la prueba
   del B2B era de antes de los ajustes de la proyección.
2. Pero frente a la casa no aporta en las que pagan algo: con 18.912 escaleras resueltas (sólo «más», una casa, 10-11 a 3-12-2026,
   `scripts/racha-casa.ts`, con el margen de `LADDER_POWER`), el peso óptimo del modelo es 0 de 1,40 a 3 y 0,05 por encima; donde el
   modelo veía 10 puntos más que la casa (cuota ≥ 1,40), pasaron el 26,8 %: la casa decía 25,8 % y el modelo 40,4 %. Desde el 22-11
   (17 partidos) sale 0,30, sin muestra para concluir.
3. Con la cuota del usuario como casa y el modelo a 0,3, ninguna cuota de 1,40 a 5 tiene valor en las de probabilidad media (con el
   modelo al 55 %, lo mejor es −5,5 %): el margen de las escaleras crece con la cuota más deprisa de lo que suma el modelo. La app diría
   siempre «Sin valor», y en las muy probables pediría cuotas que Bet365 no da (Jokic 6+ rebotes al 77 %: pedía 1,68; no llega a 1,19).

**La racha, frente a la casa.** Con 34.722 líneas de jugador de la NBA resueltas (copia local, 10-11 a 3-12-2026, 65 partidos), cruzadas
con la racha de 10 antes de cada partido:

| «Más», según la racha | n | Modelo | Casa | Pasó | Peso óptimo del modelo |
|---|---|---|---|---|---|
| Viene en racha (modelo − racha < −0,10) | 3.697 | 48,1 % | 50,7 % | 48,3 % | 0,05 |
| Sin racha | 22.362 | 27,8 % | 33,8 % | 30,0 % | 0,30 |
| Mala racha (≥ +0,10) | 1.547 | 36,2 % | 44,7 % | 42,1 % | 0 |
| Mala racha y modelo por encima de la casa | 292 | 44,7 % | 39,1 % | 26,4 % | 0 |

Cuando la racha contradice al modelo, la casa ya lo sabe (algo real: menos minutos, otro papel). Las «Apostar» con la racha en contra
(|modelo − racha| ≥ 0,10) perdieron un 20,9 % ± 6,7 % a 1 unidad, frente al 12,6 % ± 4,8 % del resto. Sin casa (los 180.085 de antes) pasa
lo contrario, y por poco: los que vienen en racha salen algo menos de lo que dice el modelo (46,0 frente a 43,0) y los de mala racha algo
más (36,6 frente a 40,8). Casi todo es de antes de los ajustes del 22-11; **las recomendaciones no cambian** hasta repetirlo con los datos
de diciembre (`scripts/racha-casa.ts` en el servidor, con la consulta de su cabecera). Las `p_market` de antes del 10-12 llevan el margen
viejo de las escaleras (÷1,035): por eso la casa sale algo alta en «sin racha».

Para repetir las medidas (cómo sacar los datos, en la cabecera de cada script):

```bash
npx esbuild scripts/calib-escaleras.ts --bundle --platform=node --outfile=<temporal>/esc.cjs && node <temporal>/esc.cjs logs.json
npx esbuild scripts/racha-casa.ts --bundle --platform=node --outfile=<temporal>/rc.cjs && node <temporal>/rc.cjs <carpeta>
```

## Las mejores del partido (26-12-2026)

`Resumen → Recomendaciones` de la ficha (`src/views/basket/match/TopPicks.tsx`) enseña como mucho 5, elegidas por `bestOf` (`src/lib/basket-best.ts`) en el
servidor (`best` de `/api/basket/picks`): una por jugador, una por equipo y una del total, de más a menos valor.

- Llegan las de valor del 2 % o más. Si no llega ninguna, el título es «En este partido, ninguna sale a cuenta» y salen las que más se acercan.
- No entran quien es baja, las líneas en las que las casas no coinciden ni las escaleras baratas. Quien está en duda lleva su etiqueta.
- En grande va la de más valor de las que pueden (`canBeBig`): cuota entre 1,50 y 3 (`BIG_ODDS`), sin alejarse mucho de la casa y con la proyección a favor. Si
  ninguna cumple no hay grande, sólo tarjetas. Las otras llevan su aviso: cuota alta, proyección en contra o lejos de la casa.
- Total, equipo y cuarto hacia el mismo lado son la misma idea: sólo sale una, la de más valor de las que pueden ir en grande con un 2 % o más y, si no hay, la de más valor, con sus avisos. Si quedan ligadas los puntos de un equipo (o el total) y lo que anota
  o reparte un jugador suyo, se avisa (`linkedPairs`, con las correlaciones de 0,1 o más de `combo-corr.ts`).
- El botón de las que no salen a cuenta va sin relleno.
- Si es de un cuarto o una mitad se dice al lado de la línea («26,5 puntos en el 1.er cuarto»), en grande, en tarjeta, en «Ver todas» y en el cupón
  (`src/lib/period-text.ts`). Sólo al pintarlo: la apuesta se guarda como «1.er cuarto · Puntos de CHA», que es lo que lee el resolvedor.
- Estas reglas y sus constantes no se tocan mirando la simulación hasta tener 100 recomendaciones publicadas y resueltas (decisión de Roberto, 26-12-2026): con
  tan pocos partidos sería ajustar al azar.
- Sin cuenta, el aviso de crear cuenta con el mismo aspecto, y la ficha se abre en *Claves*.

**Todas las recomendaciones** («Ver todas», `match/AllPicks.tsx`; lógica en `src/lib/basket-all.ts`, con pruebas):

- El título cuenta las que salen a cuenta en la casa elegida (`headline`): valor del 2 % o más y fiabilidad de 45 o más (`isGood`), lo mismo que «Sólo con valor»
  aquí y en la pantalla general. Debajo, el mejor valor y el mínimo.
- Los tipos están a la vista; sentido, línea, casa, cuota mínima y «Sólo con valor», en un botón que dice lo que hay puesto (`filterText`). Se guardan con los de la
  pantalla general. Tres listas (58 % o más, 42 a 58 %, menos del 42 %), 6 tarjetas y «Ver las N».
  Se abre la que tiene la de más valor de las que salen a cuenta (`bestTier`) y, sin ninguna, la última elegida; cada botón dice cuántas salen a cuenta.
- Puede contar más que «Las mejores»: allí sólo sale una por jugador y una de puntos hacia el mismo lado, y sin filtros. La página lo dice.
- La tarjeta es la de «Las mejores» (`match/PickCard.tsx`). La barra de valor empieza en torno al −11 % y es verde desde la marca del +2 %, al 80 % del ancho (`valueAt`).
  Entre 45 y 54 dice «Fiabilidad justa: 48», y por debajo «Fiabilidad baja (41)»; si además pasa del 2 %, «por eso no la recomendamos», en naranja y con la barra sin verde
  (`canGreen`). Los minutos y el efecto de cada baja («Sin Johnson +9 %») están en Análisis.
- Bajas (`match/Absences.tsx`): un botón por jugador que falta y 4 tarjetas de compañeros, con «Ver más». Con él, sin él y lo que espera Sharpex en la misma escala
  (`scaleOf`), con la línea de la casa cruzándolas, y siempre cuántos partidos hay sin él. Sin cálculo no salen ni probabilidad ni valor.

**Escaleras baratas** (`SKIP_LADDER`, `cheapLadder` de `src/lib/value.ts`): una línea que sólo tiene «más» y paga entre 1,20 y 1,50 no se recomienda en ningún
sitio. Con `null` se quita la regla (también en `server/services/bets/predictions.js`).

**Acierto publicado** (`bets.published_picks`, `server/services/bets/published.js`): el servicio `basket` publica las que llegan al 2 % cada 5 min y al pedirlas,
con la primera cuota y la hora de la base de datos. Un disparador rechaza cualquier cambio que no sea apuntar el resultado, y no admite partidos ya empezados. Cuenta toda línea
publicada, aunque luego cambie la cuota o la sustituya otra. Con 100 resueltas o más se enseñan (sólo a los administradores, desde el 1-1-2027; `/api/bets/published` responde 403 a los demás) las acertadas, el total, el acierto esperado y el resultado por unidad,
también si es negativo. Las de una lectura errónea de la casa (`bets.bad_reads`) se conservan y no cuentan. En *Administración → Acierto del modelo* salen además por tipo, cuota y valor, y al lado la simulación con las líneas de antes, marcada como tal.

## Puntos de los equipos

`GET /api/basket/league-games/:league` da los partidos terminados de toda la liga, esta temporada y la anterior, con los puntos de cada
cuarto (`src/lib/basket-teams.ts` hace las cuentas). En ESPN sale de un marcador por día (no acepta rangos): el calendario de la temporada
dice qué días hay partidos, y los días con más de dos de antigüedad se guardan resumidos en `basket.cache` con clave `keep:` y no se vuelven
a pedir. La primera carga de la NBA son unos 8 s. La Euroliga y la EuroCup ya traen los parciales en su calendario. Fuera la pretemporada y
el All-Star (`competitions[0].type.abbreviation === 'ALLSTAR'`).

- *Equipos → Puntos* (`LeaguePoints`): anotados, encajados, total, diferencia, máximo y mínimo de toda la liga, ordenable. Por partidos
  (temporada, casa, fuera, últimos 10 o 5) y tramo (partido, mitades, cuartos). Con una línea, el % de partidos que la superan.
- *Ficha de equipo* (`TeamPoints`): los mismos datos por tramos, media de cada cuarto y mitad, últimos partidos frente a una línea y
  estadísticas por partido (`TeamStats`). Las avanzadas son estimaciones: posesiones = tiros + 0,44 × tiros libres − rebotes de ataque
  + pérdidas; ratings por 100 posesiones.
- *Ficha del partido → Puntos* (`GamePoints`): proyección del total y de cada equipo, por tramo. Con la línea de las casas si la hay, el
  panel de valor común, los últimos partidos frente a la línea, las frecuencias y los enfrentamientos.
- En las gráficas, las barras salen de la línea: desde 0 no se verían 5 puntos sobre 225, y recortar el eje engañaría. Arriba es Más y abajo
  Menos, así que no depende sólo del verde y el rojo, que se confunden con daltonismo.
- La prórroga cuenta en el partido y en la 2.ª mitad, no en el 4.º cuarto. **No se ha comprobado** que Winamax y Betway liquiden igual.

### Modelo

`proyección = media de la liga + 0,8 × (lo que anota por encima de la media) + 0,8 × (lo que encaja el rival por encima de la media) ± la
mitad del factor campo`. Pesos con vida media de 15 partidos y esta temporada ×1,6. La media de la liga no cuenta los playoffs: se anota menos
y al principio de temporada inflaba las proyecciones (+3 puntos de sesgo). La dispersión sale de la de los dos equipos, y la probabilidad
mezcla el modelo con la frecuencia histórica, que pesa menos que en los jugadores porque no sabe contra quién se juega.

Si el modelo se aleja de la casa 12 puntos de probabilidad o más, resta 25 de fiabilidad, porque lo normal es que la casa sepa algo que el
modelo no. Ese umbral **no está validado** (no hay líneas históricas), sólo hace más prudente el veredicto. Si el modelo está muy por encima
de la casa (`tooFar`), la línea no se recomienda y lleva el aviso de mirar las bajas y cómo vienen los dos equipos (ver «El modelo muy por encima de la casa»).

Ajustado con la NBA 24-25 (1 086 partidos). Las líneas de la comparación son las mismas para todas las variantes.

| Evaluación | Error medio del total | Sesgo | Se pasa en proyecciones extremas |
|---|---|---|---|
| 25-26 (1 322 partidos) | 15,09 | −0,54 | +0,9 |
| 26-27 hasta el 5/11/2026 (121 partidos) | 15,14 | −0,52 | +7,5 |

Calibración en 25-26: dice 25,0 % y se cumple 24,9 %; 45,1 % y 44,6 %; 64,8 % y 64,5 %; 85,1 % y 85,1 %. Sumar los totales medios de los dos
equipos, sin más, falla por 15,6 en 25-26. El peso de esta temporada no se pudo ajustar, porque 24-25 no tenía temporada anterior en la
muestra. Tampoco aquí se ha podido medir si se le gana a la casa, y Euroliga, EuroCup, WNBA y NBL usan los parámetros de la NBA sin evaluar.

### Bajas en los puntos de equipo (`src/lib/basket-absences.ts`, `scripts/backtest-puntos.ts`)

La proyección sale de los marcadores y no sabe quién juega: con GS sin Curry proyectaba como si estuviera. Ahora, para cada
jugador de la plantilla, se mira cuánto anota (sus 10 últimos partidos) y en qué parte de la muestra de la proyección estaba
(`share`, con los mismos pesos): `delta = Σ puntos × (juega hoy − share)`. Una baja de semanas ya está en la muestra y no cambia nada.
Cuentan las **bajas de habituales**: jugadores con 5 de los 10 últimos partidos del equipo esta temporada que el parte da como baja o
en duda (`playChance`: baja 0, dudoso 0,25, duda 0,5, day-to-day 0,7; en la NBA el parte de ESPN, en las demás el de la plantilla).

Medido con la NBA (unos 850 partidos con registros completos; ajuste hasta el 1-2-2026, comprobación después y en 26-27):
- **Se nota mucho menos de lo que parece:** los compañeros absorben casi todos los tiros. Con bajas de ~31 puntos de la muestra el
  equipo anotó 2,7 menos de lo proyectado (± 1,2); con bajas de 6 a 20, nada medible.
- **Restar en proporción a cualquier baja empeoraba la proyección** con los partidos que no se usaron para ajustar (error² 138,4 →
  141,6), y ajustar sólo las grandes con lo del primer periodo (k ≈ 0,15) también: en el segundo el efecto fue menos de la mitad.
- **Lo que mejora en los dos periodos:** restar el 5 % de lo que falta, sólo con bajas de 20 o más (`ABSENCE`): error² de los equipos
  con baja grande 170,9 → 158,1 (ajuste) y 132,0 → 129,7 (comprobación). En el total del partido no mejora (log-loss 0,6932 → 0,6969 en
  comprobación, del tamaño del ruido). Por ejemplo, GS sin Curry, Williams y con Green en duda (−20,5): se resta 1 punto.
- Además, con una baja grande y el modelo inclinado al «más» del equipo afectado o del total, la fiabilidad baja 15 y se avisa
  (la proyección sale de partidos en los que jugaban y la casa ya lo sabe). Eso es una decisión, no una medida, como la de los
  «menos» de los jugadores cuando falta un compañero. Con GS - DAL, el «más de 220,5» pasó de «Apostar» (fiabilidad 65) a «Valor ligero».
- Se ve en la pestaña *Puntos* («Bajas: GS sin Stephen Curry (27,8)…») y en las recomendaciones de equipo, en amarillo.

Si se toca, repetir la prueba:

```bash
docker compose exec -T db psql -U lolet -d lolet -At -c "SELECT json_object_agg(key, value) FROM basket.cache WHERE key LIKE 'log:nba:%'" > logs.json
docker compose exec -T basket node -e 'fetch("http://localhost:4004/api/basket/league-games/nba").then(r=>r.json()).then(j=>console.log(JSON.stringify(j.data)))' > liga.json
npx esbuild scripts/backtest-puntos.ts --bundle --platform=node --outfile=<temporal>/bp.cjs && node <temporal>/bp.cjs logs.json liga.json
```

## Calibración de noviembre de 2026 (`scripts/calib-basket.ts`)

Con las primeras recomendaciones reales resueltas (10 y 11 de noviembre) los "más" salían mal: decía 44 %, la casa 34 % y se
cumplía un 27,5 %. Se buscó la causa con los registros de la caché (32 000 partidos de 1 046 jugadores) y con las líneas reales:

- **La proyección se pasaba a principio de temporada.** En 25-26 el sesgo era cero, pero en 26-27 daba 1,5 minutos y 1,8 de
  P+R+A de más (3 minutos y 3 de P+R+A en los 3 primeros partidos). Los que siguen de una temporada a otra juegan menos: les
  quitan minutos novatos y fichajes y son un año mayores. Ajustado con octubre y comprobado con noviembre: los partidos de la
  temporada pasada valen ×0,88 (estadística) y ×0,92 (minutos). Sesgo de P+R+A en 26-27: −1,57 → +0,03, sin tocar 25-26.
- **Los minutos muy altos vuelven hacia la media**: 0,7 minutos de menos con 33 o más previstos, incluso en 25-26. Por encima de
  30 se acercan un 15 % (ajustado hasta enero, comprobado después). Quita el sesgo de minutos; la probabilidad no cambia.
- **Colas más gruesas que la curva**: a ±1,5 desviaciones pasan más partidos muy malos y muy buenos de los que dice. Varianza ×1,2.
- **Quitar el margen de otra forma no cambia nada**: con un margen del 4,8 %, proporcional, aditivo, potencia y Shin dan lo mismo. Eso vale con las dos cuotas; con sólo el «más» sí cambia (ver *Escaleras de jugador*).

La prueba pone las líneas a −1,5…+1,5 desviaciones de la media de los últimos 20 partidos (las mismas para todas las variantes,
como las escaleras de las casas), y no sólo en la proyección. Log-loss en 26-27: 0,469 → 0,463; en 25-26 no cambia (0,494 → 0,493).
Con las 633 recomendaciones reales de la NBA recalculadas, el modelo nuevo acierta más que el viejo (log-loss 0,641 → 0,624; mezclado
con la casa 0,603 → 0,599) y habría recomendado 333 en vez de 632 (+2 % frente a −10 %; son unos 15 partidos, es poco).

**La casa sola acertó más que cualquier mezcla** en esas recomendaciones: son justo las líneas en las que el modelo no estaba de
acuerdo con ella, y en los "más" ganó siempre. Por eso el peso del modelo baja a 0,3. Para medirlo sin ese sesgo, desde ahora se
guardan en `bets.predictions` **todas las líneas** que calcula el modelo, no sólo las de valor; en Acierto del modelo se ven las
recomendadas (EV ≥ 2 % y fiabilidad ≥ 55) o «Todas las líneas». Con unos miles resueltas hay que repetir la medida del peso por
mercado y por lado.

Para repetir la prueba (unos 5 minutos con un partido de cada 4; el tercer argumento prueba variantes de `PROJ`):

```bash
docker compose exec -T db psql -U lolet -d lolet -At -c "SELECT json_object_agg(key, value) FROM basket.cache WHERE key LIKE 'log:nba:%'" > logs.json
npx esbuild scripts/calib-basket.ts --bundle --platform=node --outfile=<temporal>/cal.cjs
node <temporal>/cal.cjs logs.json 4 '{"carry":1,"carryMin":1}'
```

## Bajas de los compañeros

El modelo **no** cambia la proyección cuando faltan compañeros: no está medido cuánto suben los demás, y la casa ya pone la línea
sabiéndolo. Lo que sí hace (`src/lib/basket-mates.ts`, con los registros de la plantilla, `GET /api/basket/team-logs`):

- **Quién falta y desde cuándo.** Un compañero con "Out" en el parte (ESPN en la NBA; el de la plantilla en la WNBA) cuenta como
  importante si sus últimos 10 partidos con el equipo pasan del 42 % de los minutos (unos 20 en la NBA, 17 en la WNBA). La baja es
  **nueva** si lleva 3 partidos o menos fuera esta temporada: entonces los últimos partidos del jugador, que son los que más pesan en la
  proyección, se jugaron con él. Si lleva más, ya están dentro de su media.
- **Fiabilidad de los "menos".** Con bajas nuevas e importantes, el lado "menos" pierde 10 + 5 por baja puntos de fiabilidad (25 como
  mucho) y lleva un aviso; el "más" no se toca. Es una decisión, no una medida: la proyección puede quedarse corta justo hacia ese lado.
  Se aplica igual en el analizador, el escáner y las recomendaciones (`matesOut` en el contexto del modelo).
- **Con él y sin él.** En *Contexto*, por cada importante que falta: la media del jugador en el mercado elegido, sus minutos y cuántas
  veces pasó la línea en los partidos sin él y con él, esta temporada y la anterior, sólo en este equipo y en temporadas en que coincidieron.
  Con menos de 5 partidos sin él es una pista, no una prueba.

Para meterlo en la proyección habría que medir con `scripts/backtest-basket.ts` cuánto cambia de verdad (como el B2B, que parecía obvio y
salió al revés).

## Noticias

`server/services/basket/news.js` (lo común en `server/shared/news.js`, como el fútbol: `docs/specs/11-futbol.md`), tabla
`basket.news` (migración 002), pestaña *Noticias* de la ficha y ruta pública `GET /api/basket/news?teams=nba:19,nba:27`.

- **Fuentes**: las noticias de la NBA y la WNBA de ESPN (traen el equipo y los jugadores) y los RSS de baloncesto y NBA de Mundo
  Deportivo, la NBA de The Guardian y Gigantes del Basket. La web de la Euroliga responde 429 a quien no es un navegador: no se usa.
- **Equipos**: con la liga delante (`nba:19`, `euroleague:RMB`), porque los ids de ESPN de la NBA y la WNBA se repiten. En
  los RSS se buscan por el nombre, el apodo (`alt`: «Lakers») y `NICK`; un nombre que llevan dos equipos con partido
  («Kings»: Sacramento y Sydney) no cuenta.
- **Quién no juega**: como en el fútbol (`playerStatuses`, ver `docs/specs/11-futbol.md`), con la plantilla de cada equipo
  (`roster` de `espn.js` o `euroleague.js`).
- **Bajas para el modelo** (`injuriesWithNews` en `server/services/basket/index.js`, `GET /api/basket/injuries`): a las de ESPN se
  añaden, como `Out` y con la noticia en `news`, los jugadores de la NBA que una noticia de las últimas 36 h da por baja o
  sancionados y ESPN aún no. Así las recomendaciones, los puntos de equipo, el analizador y el plan los tratan como cualquier baja
  (sus líneas no salen; las de sus compañeros y los puntos, como con una baja de ESPN) antes de que salgan en el parte. La lista
  «Basadas en estas noticias» de las recomendaciones dice cuáles. Sólo la NBA: el resto de ligas no usa el parte de ESPN.
- **En las recomendaciones** (`BasketPicks.tsx`): la noticia del equipo bajo la mejor opción y, en las filas, la que nombra a su
  jugador. La que dice que su jugador está en duda o lesionado le baja 20 puntos la fiabilidad antes de ordenar y filtrar
  (`withNews` de `src/lib/news.ts`); si vuelve, sólo se enseña. Las noticias no cambian la proyección.
- **Avisos al momento**: como en el fútbol, a quien tiene una apuesta pendiente con ese jugador o lo sigue.

## Sin X (bajas: quién gana minutos)

`src/lib/basket-without.ts` (con pruebas) y la tarjeta `BasketWithout.tsx` en las recomendaciones de baloncesto, sobre las tres listas.

- Cuándo: un jugador de baja (el parte de ESPN con las de las noticias en la NBA; el estado de la plantilla en el resto) que es
  habitual (`keyAbsentee`: ha jugado la mitad de los partidos del equipo esta temporada con 20 minutos o más de media).
- Qué: las medias de esta temporada (liga regular, antes del partido) de sus compañeros en los partidos en que jugó y en los que
  no (`withoutSplits`), en puntos, rebotes, asistencias y triples. Sólo de la rotación (18 minutos o más con él o sin él), con 3
  partidos sin él y 3 con él como mínimo, sin los que tampoco juegan hoy, y si el cambio es de un 20 % y de una cantidad que se nota.
  Ordenados por cuánto cambian (no en proporción) y primero los que tienen línea en las casas; se enseñan 4.
- Junto a cada uno: la línea principal de la casa y, si Sharpex tiene esa línea en el sentido del cambio (sube: el «más»; baja: el
  «menos»), su probabilidad, su valor y el botón al cupón. Con una baja reciente el «menos» no se recomienda (`noFreshUnder`):
  entonces sale sólo la línea de la casa.
- Cada fila enseña también los minutos con él → sin él: es lo que usa la proyección (abajo). La media de la estadística, con 3-6
  partidos, sale alta o baja muchas veces por suerte; por eso no se usa tal cual y cada fila dice cuántos partidos son.

### En la proyección (28-11-2026)

`src/lib/basket-mate-shift.ts` (con pruebas), medido con `scripts/backtest-sinx.ts`. Hasta ahora la proyección no contaba las bajas
de compañeros. La prueba: para cada partido en el que faltaba un compañero importante (`keyAbsentee`, el mismo criterio que la
tarjeta), lo que hizo el jugador frente a lo que proyectaba el modelo.

- **El modelo se quedaba corto con todos** cuando falta un compañero importante: +4 % de media en el ajuste (25-26 hasta enero,
  26.363 líneas) y +5-9 % en la comprobación (febrero en adelante y 26-27, 32.762 líneas), también en los que «Sin X» dice que bajan.
- Corregir la proyección con los **minutos** que juega cada uno sin él frente a con él (esta temporada, con este equipo), con un
  cuarto de la diferencia y encogido según los partidos sin él (`1 + 0,25 × (min sin / min con − 1) × n / (n + 2)`, entre 0,7 y 1,4;
  varios de baja se multiplican), mejora la log-loss de «Más» en los dos periodos:

| | Ajuste | Comprobación |
|---|---|---|
| Modelo sin esto | 0,69775 | 0,69735 |
| Lo mismo para todos (+1 % por baja) | 0,69777 | 0,69661 |
| **Minutos de cada uno sin él** | **0,69566** | **0,69270** |
| Con la estadística en vez de los minutos | 0,69607 | 0,69370 |

- Por mercado (comprobación): puntos 0,70745 → 0,69820, rebotes 0,69642 → 0,69574, asistencias 0,69603 → 0,69466, PRA 0,70841 →
  0,69741; triples, igual (0,67515 → 0,67494). Se aplica a puntos, rebotes, asistencias, triples, PRA y sus sumas; robos, tapones
  y pérdidas no se probaron y no se tocan.
- Con bajas recientes mejora más (0,70308 → 0,69733) que con las largas (0,68133 → 0,67978), que ya están en sus últimos partidos.
- Va en el contexto del modelo (`BasketCtx.mateShift`, `project` multiplica la proyección y los minutos) en el analizador, el
  escáner y las recomendaciones, con quién falta según el parte (`matesOut`). Sale entre los factores del analizador («Sin Black») y
  en el motivo de cada recomendación («Sin Black −2 % · Proyecta…»). El «menos» con una baja reciente sigue sin recomendarse
  (`noFreshUnder`): no se ha medido si con esto ya se puede.
- La calibración con un compañero de baja sigue algo corta en lo bajo (dice 34 % y sale 42 %): queda parte del efecto sin explicar.

## Reajuste diario con los resultados

`server/services/bets/tuning.js` (pruebas en `server/test/ajuste.test.js`), tabla `bets.model_tuning` (migración 021 de bets),
`GET /api/bets/model-weights`, `useBasketWeights` (`src/lib/basket-weights.ts`) y el panel «Reajuste diario» de *Acierto del
modelo*.

- Qué ajusta: cuánto pesa el modelo frente a la casa sin margen (la mezcla de `blendWithMarket`), por separado en las líneas de
  jugador (`MODEL_WEIGHT` de `basket-model.ts`; con poca muestra, la mitad) y en los totales y puntos de equipo (`MODEL_WEIGHT` de
  `basket-teams.ts`). Con todas las líneas calculadas y resueltas de `bets.predictions` (`p_model`, `p_market`).
- Cómo: una vez al día. Ajuste con lo resuelto de los 45 días anteriores salvo la última semana (el peso con menos pérdida
  logarítmica, de 0 a 1 de 0,05 en 0,05); prueba con la última semana. Sólo cambia si en la prueba la pérdida baja 0,0002 o más,
  con 3.000 de ajuste y 500 de prueba como mínimo, un paso de 0,05 como mucho hacia el del ajuste y entre 0 y 0,5. Cada intento se
  guarda, aplicado o no, con su motivo.
- Primer intento (26-11-2026, datos locales: 23.033 de ajuste y 3.723 de prueba en jugadores; 7.053 y 2.280 en equipos): en
  jugadores el ajuste pedía 0,10 y en la prueba apenas cambiaba (0,5648 → 0,5647): se queda en 0,30, que acierta más que la casa
  sola (0,5665). En equipos el ajuste pedía 0,75 y en la prueba empeoraba (0,6615 → 0,6625; la casa sola, 0,6577): se queda en 0,25.
- No cambia la proyección (`PROJ`, el contexto): eso se sigue midiendo con `scripts/calib-basket.ts` y los backtests.

### Totales de equipo: sin sesgo (9-12-2026)

En noviembre parecía que los «más» de los totales y puntos de equipo acertaban el 46 % y los «menos» el 54 %, con todos (modelo, casa
y app) diciendo 50 %, sobre 12.565 líneas. Pero eran unos 120 partidos con su escalera de ~35 líneas, que sale entera arriba o abajo.
Medido por partido (dónde quedó el total frente a la mediana de la casa): total del partido +0,1 ± 0,5 puntos (60 partidos), puntos de
un equipo −0,1 ± 0,1; en la NBA, +0,1 ± 0,8. Las diferencias por liga (Euroliga +2,4 ± 1,2 con 8 partidos, NBA Cup −2,0 ± 1,0 con 5)
no tienen muestra. No se corrige nada; la vigilancia del modelo cuenta desde entonces por partido.

## Pendiente

- Flechas de subida y bajada de las cuotas (el histórico se guarda en `odds.price_history` y lo da `POST /api/odds/history`; falta la interfaz).
- Clasificaciones por liga.
- No ajusta la proyección por bajas de compañeros (sólo la fiabilidad de los "menos", ver arriba), ritmo del rival ni defensa por posición.

## Colores de los equipos

La ficha del equipo, *Frente a frente* y el marcador grande del partido van con los colores de cada equipo, y no con el naranja de la app. Si no se conocen, se quedan con el naranja.

- `GET /api/basket/colors/:league` da `{ idEquipo: { color, alt } }`. NBA y WNBA: ESPN (`/teams`, color y `alternateColor`).
- **Euroliga y EuroCup:** su API no los da y salen del escudo (`server/services/basket/colors.js`): el tono que más ocupa y el segundo, y cuanto más vivo más cuenta (los dorados metálicos daban marrón). El blanco, el negro y el gris sólo mandan si no hay otro, porque la mayoría de los escudos llevan borde. `KNOWN` fija los clubes en los que el escudo engaña (Partizán y Besiktas salían rojos). Se hace en el backend porque sus servidores no permiten leer los píxeles desde el navegador (CORS), y sin dependencias: son PNG con zlib, muchos entrelazados, alguno con paleta o de 16 bits. Se guarda en `basket.cache` por dirección del escudo. Es una aproximación: comprueba el resultado si cambia un escudo.
- **`teamTheme`** (`src/lib/team-colors.ts`) no usa los colores tal cual, porque sobre ellos van letras blancas y cifras sobre fondo oscuro: oscurece la banda hasta un contraste de 5 con el blanco y aclara la línea hasta 8 con el negro. Si el principal es muy claro y el otro oscuro, los cambia de sitio. Se aplica con las variables `--tv-*` en el contenedor: las piezas de `viz.tsx` las leen solas.

## Equipos

*Jugadores → Equipos*: clasificación de cada liga, y al pulsar un equipo su ficha (`src/components/BasketTeamSheet.tsx`).
La ficha de un partido tiene además la pestaña *Equipos*, con los dos frente a frente.

| Ruta | `window.api` | Qué devuelve |
|---|---|---|
| `GET /api/basket/standings/:league` | `basket:standings` | Grupos con cada equipo: puesto, balance, casa, fuera, últimos 10, racha y puntos por partido |
| `GET /api/basket/team/:league/:team` | `basket:team` | Clasificación, estadísticas por grupos, líderes, resultados, próximos partidos y plantilla con bajas |
| `GET /api/basket/league-games/:league` | `basket:leagueGames` | Partidos terminados de la liga con los puntos por cuarto, esta temporada y la anterior |
| `GET /api/basket/team-logs/:league/:team` | `basket:teamLogs` | Plantilla con los partidos de cada jugador |
| `GET /api/basket/colors/:league` | `basket:colors` | Color principal y secundario de cada equipo |

- **NBA y WNBA** (ESPN): los promedios de la plantilla salen de los líderes del equipo; la NBA añade salarios y bajas.
  La **NBL** no tiene líderes ni estadísticas de equipo en ESPN: medias y líderes salen de los registros montados con los box scores.
  Las estadísticas se piden con `seasontype=2`, porque fuera de temporada ESPN daría sólo las del playoff.
- **Euroliga y EuroCup** (API de la Euroliga): la clasificación se pide por jornada y la jornada en curso puede dar 404, así
  que se usa la última que responda. Añaden aforo, ciudad, país y presidente; la API no da bajas.

## Contexto del jugador

En el analizador, la tarjeta **Contexto** (`src/components/BasketContext.tsx`) junta lo que puede cambiar el partido de
un jugador: el parte médico de ESPN, si lleva partidos sin jugar o vuelve de una lesión (con sus minutos desde la vuelta
frente a los de antes), el descanso de su equipo y del rival, cómo rinde él en B2B frente a con descanso (esta temporada y
la anterior, con el % de veces que supera la línea), si le están dando más o menos minutos (los 5 últimos frente a la media)
y las bajas de su equipo. Es información; de ella, el modelo sólo usa lo que se ha medido que importa (abajo).

## B2B y vuelta de baja en el modelo (`src/lib/basket-context.ts`, `CTX_FACTORS` en `basket-model.ts`)

`gameCtx` saca del registro del jugador, del calendario de su equipo y de la fecha del partido si juega en B2B (su partido
anterior fue el día antes, en hora de Nueva York) y si es su 1.º, 2.º o 3.º partido tras perderse 3 o más seguidos de su
equipo. Lo usan igual el analizador (calendario de `/api/basket/schedule`), el escáner y las recomendaciones (calendario
sacado de la plantilla, `teamGamesOf`): las tres pantallas siguen dando la misma probabilidad.

Medido con `scripts/backtest-basket.ts` sobre los registros de la caché (unos 420 jugadores de la NBA, temporadas 25-26
y 26-27): para cada partido se proyecta con los anteriores y se compara con lo que hizo. Ajuste: 25-26 hasta enero;
comprobación: de febrero en adelante y 26-27.

| Situación | Ajuste | Comprobación | En el modelo |
|---|---|---|---|
| B2B | PRA +2,7 % ±2,4, minutos +2,2 % | PRA +5,9 % ±2,4, minutos +5,0 % | ×1,02 en puntos, rebotes y sus sumas |
| 1.er partido tras baja | PRA −11,6 % ±6,6, minutos −13 % | PRA −12,3 % ±6,5, minutos −16 % | ×0,90-0,93 según el mercado |
| 2.º partido tras baja | PRA −10 % | PRA −6 % | ×0,93-0,97 |
| 3.er partido | ≈ 0 | ≈ 0 | nada |

**En B2B no rinden menos, sino algo más**: quien juega el segundo de un B2B está sano y tiene minutos; los que se toman
descanso no salen. Por eso en la tarjeta de contexto el B2B ya no va en rojo. Lo medido se encoge un 20 % hacia 1. Con
el periodo de comprobación, la probabilidad de "Más" mejora en los partidos de vuelta (Brier 0,2375 → 0,2359) y un poco
en los B2B, sin empeorar el resto.

La misma prueba enseña que **el modelo solo se pasa de seguro**: cuando dice 63 %, sale un 54-56 %; cuando dice 27 %, un
34-37 %. En la app lo suaviza la mezcla con la casa (`MODEL_WEIGHT`), y el acierto real de lo que enseña se mide en
Administración → Acierto del modelo. Si ahí también sale descalibrado, el siguiente paso es encoger la probabilidad del
modelo hacia el 50 % o bajar su peso.

Para repetir la prueba:

```bash
docker compose exec -T db psql -U lolet -d lolet -At -c "SELECT json_object_agg(key, value) FROM basket.cache WHERE key LIKE 'log:nba:%'" > <temporal>/logs.json
npx esbuild scripts/backtest-basket.ts --bundle --platform=node --outfile=<temporal>/bt.cjs && node <temporal>/bt.cjs <temporal>/logs.json [notas.json]
```

### Vuelta de una baja que viene de la temporada pasada (28-11-2026)

Nurkic volvió con Utah tras perderse los 19 primeros partidos de la temporada y Sharpex no enseñó sus líneas (la casa daba
«más de 2,5 asistencias» a 4,00; él dio 4,6 de media la temporada pasada). Había tres fallos:

1. **Lo daba por baja.** `playerOut` cuenta como baja perderse los 3 últimos partidos del equipo. En la NBA manda el parte de
   ESPN (y las noticias): `playerPicks` ya no usa esa regla en la NBA, porque si las casas tienen sus líneas es que vuelve. En las
   demás ligas no hay parte y sigue siendo la única señal.
2. **No salía como vuelta.** `gameCtx` sólo miraba dentro de la temporada; su partido anterior era de la temporada pasada (el
   de octubre era de pretemporada). Ahora, si su último partido es de la temporada pasada con el mismo equipo y su equipo ya ha
   jugado 3 o más, es su 1.º partido tras la baja (`debut`).
3. **El filtro de «se aleja mucho de la casa»** (`tooFar`, 75 % frente a 24 %) la habría escondido igual.

Prueba con partidos pasados (comprobación; en el ajuste no hay casos porque hace falta la temporada anterior):

| Grupo | Minutos frente a lo proyectado | Asistencias | PRA | n |
|---|---|---|---|---|
| 1.º partido tras baja, dentro de la temporada | −15,7 % | −10,1 % | −12,7 % | 396 |
| 1.º partido de la temporada tras una baja (debut) | **−37,9 %** ±20,8 | −32,3 % ±36,1 | −30,7 % ±24,1 | 21 |

Aplicar a esos debuts el factor de «1.er partido tras baja» que ya había (medido en otro periodo) mejora la probabilidad:
log-loss 0,67775 → 0,67382 (n 503). Eso entra. Un factor propio para el debut (−30 %) no: con 21 casos no se puede ajustar en un
periodo y comprobar en otro. Lo que sí se hace es bajar 15 puntos la fiabilidad (`analyze`) y enseñar estas líneas aparte:

- **«Vuelven hoy»** (`returningPicks` de `basket-picks.ts`, `Returning` en `BasketPicks.tsx`), arriba de las recomendaciones:
  cada jugador en su 1.er partido tras una baja, con su línea de más valor aunque el modelo se aleje mucho de la casa, el modelo
  frente a la casa y el aviso de los minutos. No es una recomendación: es donde la casa puede ir tarde y donde más se equivoca el
  modelo. Esas líneas se guardan en `bets.predictions` como todas: cuando haya bastantes resueltas, se puede medir si en las vueltas
  la casa o el modelo acertaba más y decidir si el filtro debe ser distinto ahí.

### NBA Cup y pista neutral (noviembre de 2026)

ESPN marca los partidos de la NBA Cup en la nota del partido (`eventNote` del registro del jugador, `notes[].headline` del
calendario): «NBA Cup - Group Play», «NBA Cup - Quarterfinals», «NBA Cup - Semifinals», «NBA Cup Championship». El servicio lo
guarda como `cup` (`group` / `ko`, `cupOf` en `espn.js`; en la interfaz, `cupKind`) y la ficha enseña la ronda («NBA Cup ·
Cuartos»). Los partidos en pista neutral (`neutralSite`: semifinales y final en Las Vegas, partidos en México, Europa…) llevan
`neutral`.

¿Se juega distinto? Con la misma prueba (los registros guardados antes no llevan `cup`; se le pasó un segundo JSON con las
notas de ESPN de un jugador por equipo y temporada: 88 partidos de grupos y 7 de eliminatoria):

| Partidos | Ajuste (25-26 hasta enero) | Comprobación (26-27) | Brier de «Más» frente a la liga de las mismas semanas |
|---|---|---|---|
| Fase de grupos | PRA +1,0 % ±3,7, minutos +0,4 % (liga: +0,5 %) | PRA +2,3 % ±4,4, minutos +1,2 % (liga: +1,0 %) | 0,2499 frente a 0,2481; 0,2463 frente a 0,2449 |
| Eliminatoria | PRA −4,7 % ±6,7, minutos −2,0 % (122 partidos de jugador) | todavía no se ha jugado | 0,2472 |

**En la fase de grupos se rinde igual que en la liga** (cuentan para la clasificación y las estadísticas): ni la proyección ni
la fiabilidad cambian. El modelo acierta un poco menos en los dos periodos, pero dentro del ruido (±0,0024). **En la
eliminatoria** sale algo menos, sin significación y sin otro periodo para comprobarlo: no se toca la proyección, sólo se
bajan 10 puntos de fiabilidad con su aviso (`cup` en `BasketCtx`). **En pista neutral no hay ventaja de campo**: `gameExtras`
pone `home` a null en los props y `projectGame(…, neutral)` quita la ventaja de casa en los puntos de equipo. Eso no es una
medida, es lo que significa una pista neutral. Tras los cuartos y las semifinales de diciembre de 2026 hay que repetir la
prueba: si la eliminatoria vuelve a salir por debajo, pasará a ser un factor de `CTX_FACTORS`.

**Por papel (26-11-2026).** La media no cambiaba, pero el reparto sí. Con `scripts/backtest-basket.ts` (papel = minutos de media en
sus 15 últimos partidos de la temporada: estrella 32+, titular 26-32, rotación 18-26, banquillo menos de 18), en la fase de grupos
frente a la liga de las mismas semanas:

| Papel | Minutos 25-26 | Minutos 26-27 | Producción (PRA) |
|---|---|---|---|
| Estrella | +3,6 % (liga +0,9 %) | +3,6 % (liga +1,1 %) | −1,0 % (liga +0,7 %) / +7,0 % (liga +2,9 %): no sube de forma clara |
| Banquillo | +1,1 % (liga +7,8 %) | −3,1 % (liga +0,8 %) | +0,2 % (liga +13,6 %) / −13,3 % (liga −2,3 %): unos 11-13 puntos menos que en la liga |

Las estrellas juegan más pero no producen más, y el banquillo produce menos. Un factor de 0,94 para el banquillo (ajustado con 25-26
y encogido a la mitad) baja la log-loss de sus líneas en 26-27 (0,6778 → 0,6730), pero la sube en 25-26 (0,6900 → 0,6906): en
25-26 el modelo ya se quedaba corto con el banquillo en la liga. Sin mejora en los dos periodos, **no entra en la probabilidad**. En
la eliminatoria (9 partidos de 25-26) la rotación y el banquillo pierden un 17 % de minutos: se queda en la fiabilidad. El backtest
ya pasa `cup` al modelo como la app (`gameExtras`); antes no lo hacía.

Lo que sí se enseña: en las recomendaciones de un partido de la Cup, «NBA Cup: cómo rota cada equipo» (`BasketCupRotation.tsx`,
`cupRotation` de `src/lib/basket-cup.ts`, con pruebas), con los minutos de media de cada jugador en la liga y en la Cup esta temporada
en los partidos que jugó (los que se perdió son lesiones, no decisiones del entrenador), lo que cambian sus 2 de más minutos y su
banquillo, y cuántos juegan 10 minutos o más. Sólo con los partidos de ese equipo (los registros traen también los de cada jugador
con su equipo anterior). La temporada pasada no se enseña: los registros del equipo sólo traen a la plantilla de hoy. Tras los
cuartos y las semifinales de diciembre, repetir la prueba por papel.

Debajo de "En las casas", la tabla del analizador enseña la cuota de cada casa por línea (Más y Menos), con la que paga
más resaltada cuando las dos la tienen (`playerLines` guarda `books` con las cuotas de cada casa).

## Recomendaciones en el servidor (22-12-2026)

`server/services/basket/picks.js` ejecuta el mismo modelo que la interfaz (`src/lib/basket-day.ts`, cargado por `server/shared/modelo.js`).
Antes cada navegador se bajaba los partidos de todos los equipos y calculaba miles de líneas, y sólo se guardaban si alguien abría la
pantalla. Medido en Docker con 46 partidos: 1,2 s la primera vez y 34-48 ms después (sólo se recalcula lo que cambia), 51 KB comprimidos,
99 MB de memoria.

## Pesos frente a la casa, contados por partido (22-12-2026)

Datos locales del 10-11 al 3-12-2026. Diferencia de log-loss entre dar al modelo un peso de 0,3 y no darle ninguno (negativa: el modelo
aporta), con la t contada por partido:

| Líneas | Periodo | Diferencia | t |
|---|---|---|---|
| Jugador, a dos lados | todo (69 partidos) | +0,00147 | 0,94 |
| Jugador, a dos lados | hasta el 21-11 | +0,00384 | 1,91 |
| Jugador, a dos lados | desde el 22-11 (21 partidos, 4.425 líneas) | −0,00421 | −2,30 |
| Escaleras | todo (25.056 líneas) | +0,00065 | 0,78 |
| Escaleras | desde el 22-11 | – | 0,10 |

El modelo de ahora aporta en las líneas a dos lados y no en las escaleras. Con todo junto, el reajuste habría llevado el peso de las dos a 0 y
quitado casi todas las recomendaciones de jugador: por eso las escaleras van aparte y sólo cuenta lo del modelo actual. Son pocos partidos:
hay que repetirlo con los datos de producción (la descarga de *Acierto del modelo*).

## Bajas al momento (`server/services/basket/bajas.js`, desde el 1-1-2027)

El objetivo es llegar a las líneas de los compañeros antes de que la casa las mueva. Antes el parte de ESPN se leía cada 10 minutos y una
baja no pedía cuotas nuevas.

- **Fuentes.** RotoWire NBA en Bluesky (`public.api.bsky.app`, sin clave; su `robots.txt` admite programas) y el parte de ESPN, cuyos
  textos son los de RotoWire. En las 3 h de antes del primer partido, cada 20 s y cada minuto; con partido en 24 h, cada minuto y cada 5; si no, nada.
- **Por qué no X.** Underdog NBA es la más rápida: en 66 avisos emparejados de febrero y marzo de 2026 fue siempre la primera, y RotoWire llegó
  con una mediana de 4,9 min después en las bajas (de 2 a 11,7 min del percentil 10 al 90) y de 3 min en los que sí juegan. Leer X es de pago (regla 1). Su cuenta
  de Bluesky no publica desde marzo de 2026.
- **Titulares** (`readPost`): sólo los seguros. Dudas, retiradas a mitad del partido, entrenamientos o dos días a la vez no dicen nada. El día
  tiene que ser el del partido en EE. UU.; sin día, tiene que ser de ese mismo día. Entre RotoWire y ESPN manda lo más nuevo (`mergeInjuries`).
- **Qué pasa con una baja o una vuelta nueva.** Se apunta en `basket.absence_events` (cuándo se dijo, cuándo se vio) y se avisa a quien tiene una
  apuesta con él o lo sigue. Si es un habitual (`keyAbsentee`; al volver, 20 min de media), las cuotas leídas antes dejan de contar en las recomendaciones
  y el plan de ese partido, se pide una lectura urgente y, con cada casa que llega en la media hora siguiente, se recalcula y salen los avisos de valor sin
  esperar a la pasada de cada 10 min. Mientras, la pantalla dice «X no juega: volviendo a leer las cuotas». Bet365 no se relee (cupo de
  OddsPapi): no cuenta hasta su siguiente lectura.
- **Tope.** 27 lecturas urgentes por hora en total, 15 de ellas como mucho del vigía de publicación; una por partido aunque salgan varias bajas seguidas.
- **Lo que está por medir.** Si llegamos antes de que se mueva la cuota: `seen_at` y `read_at` de la tabla frente a `odds.price_history`.
