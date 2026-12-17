# Plan de apuestas por objetivo — diseño

Fecha: 2026-11-18 · Estado: pendiente de aprobación por Jordi

## Intención

El usuario pone **cuánto dinero tiene para apostar** y **qué beneficio aproximado quiere**, y la app le dice **entre qué apuestas repartirlo**
y **cuánto poner en cada una**, con un **índice de riesgo** que dice con honestidad qué probabilidad hay de conseguirlo. Es una pantalla
nueva en el menú lateral que sirve a los cuatro deportes con recomendaciones a la vez (baloncesto, tenis, fútbol y MMA).

Fijar un beneficio fija la cuota que hace falta: +20 € con 100 € cabe en apuestas sencillas; +80 € obliga a combinadas y a una
probabilidad baja. Por eso el plan **se arma siempre** (decisión de Jordi) pero **el aviso de riesgo es parte del resultado**, no un texto
al pie: lo primero que se ve es la probabilidad de llegar al objetivo.

## Objetivos

- Pantalla **Plan** en el menú lateral (escritorio) y en la barra inferior del móvil, común a todos los deportes (no depende del deporte elegido arriba).
- Dos entradas en euros: dinero inicial y beneficio aproximado.
- Salida: lista de apuestas (sencillas y combinadas) con importe, cuota, deporte, partido y lo que se cobraría; totales; **índice de riesgo**.
- Sólo partidos que empiezan en las **próximas 48 horas** (es cuando se leen las cuotas). La pantalla lo dice arriba, bien visible, con cuántos
  partidos y apuestas entran de cada deporte.
- Todo el dinero se reparte: la suma de los importes es exactamente el dinero inicial.
- Es una pantalla de **cálculo**: no apunta apuestas ni toca la cartera.

## No objetivos

- Pasar el plan al cupón o registrarlo como apuestas (queda como mejora posterior).
- LoL: no tiene recomendaciones, así que no entra (la pantalla lo dice).
- Guardar planes o su historial; ajustes por usuario en el servidor. Sólo se recuerdan en el navegador las dos últimas cifras.
- Un servidor nuevo o rutas nuevas: todo sale de lo que ya existe.
- Prometer un resultado. Las probabilidades son las del modelo, que se equivoca.

## Anti-objetivos (aunque funcione, sería un fracaso)

- Que parezca que el beneficio está asegurado o que anime a jugar más de lo previsto: nada de lenguaje de «garantizado», «seguro» ni «gana»; el riesgo
  se enseña antes que el beneficio.
- Que un objetivo disparatado dé un plan que parezca razonable: el aviso crece con el riesgo y nunca se esconde.
- Que el plan use dinero que no es de la cartera sin avisar.
- Que dos selecciones del mismo partido se junten en una combinada, o que una apuesta se repita en el plan.
- Que la pantalla bloquee el navegador por calcular baloncesto.

## Restricciones del proyecto

- La interfaz sólo habla con `window.api` (regla 5); no se añaden rutas: se reutilizan las de recomendaciones de tenis, fútbol y MMA y el modelo de
  baloncesto del navegador (`playerPicks`, `teamPicks`).
- Las recomendaciones piden cuenta (regla 7): la pantalla va dentro de `MemberOnly` y consulta con `enabled: useMember()`.
- Avisos de juego obligatorios (RD 958/2020): `PlayNotice` («+18 · Juega con responsabilidad») junto al plan, además de `FooterJuego` que ya pone `App.tsx`.
- Lógica en funciones puras con Vitest (como `value.ts`, `basket-model.ts`); interfaz y comentarios en español; estilo sobrio de `ui.tsx` y `viz.tsx`;
  cabe en 375 px sin scroll lateral; preferencias en `localStorage` dentro de `try/catch`.
- Las lecturas de cuotas no se aceleran ni se piden más de las que ya hay (las casas pueden bloquear): el plan sólo lee lo que ya hay guardado.
- Sin `git commit` ni `git push` sin que Jordi lo pida (regla 8).

## Cómo se construye (opción elegida por Jordi)

**El plan se arma en el navegador, con un adaptador por deporte y funciones puras para el reparto y el riesgo.** Descartadas: un endpoint nuevo en el
servidor (el modelo de baloncesto está escrito para el navegador y portarlo es grande y arriesgado) y usar sólo la mejor recomendación de cada partido
(poco margen para repartir bien).

### Piezas

**Modelo común** (`src/lib/plan.ts`, puro, con `plan.test.ts`)
- `PlanPick`: `{ id, sport, match, event, league, title, start, book, price, p, ev, rel }` (`rel` de 0 a 100; `p` es la probabilidad de acertar sin
  empate/anulada; `start` en ISO; `match` identifica el partido y es la clave de «no dos patas del mismo partido», `event` sólo es la etiqueta «A vs B»).
- `Ticket`: una apuesta sencilla o una combinada: `{ legs: PlanPick[], price, p, stake, toReturn }` (`price` y `p` de una combinada son el producto de las patas).
- `Plan`: `{ budget, target, tickets, risk, warnings }`.
- `buildPlan(pool: PlanPick[], budget: number, target: number, now?: number): Plan`. **Objetivo:** maximizar la probabilidad de que lo devuelto sea
  al menos `budget + target`. **Reglas:** todas las patas distintas entre tickets (cada apuesta se usa una vez); una combinada no lleva dos patas del mismo
  partido (`event`); los importes suman exactamente `budget` (céntimos; el sobrante del redondeo va al ticket más grande); ningún ticket lleva más del 60 %
  del dinero si hay al menos 3 tickets posibles; sólo se consideran las apuestas con fiabilidad (`rel`) de 45 o más, valor esperado (`ev`) no peor que −10 %,
  cuota entre 1,10 y 15 y que empiecen en las próximas 48 h; salida determinista y en menos de 200 ms con 80 apuestas.
  *(Corregido tras mirar datos reales del 18-11: de 26 recomendaciones de tenis y fútbol, 24 tenían veredicto «No apostar»: son las más fiables, con
  probabilidad 77–82 %, pero cuota 1,15–1,22 y valor esperado cerca de −6 %. Filtrar por veredicto dejaba el plan sin apuestas casi siempre.)*
- `riskOf(tickets, budget, target): Risk` con: `pReach` (probabilidad de devolver al menos `budget + target`), `pProfit` (devolver más de `budget`),
  `pLoseAll` (no gana ningún ticket), `expectedReturn`, `level` (`'bajo' | 'medio' | 'alto' | 'muy alto'`) y `message`. Como los tickets usan patas distintas,
  son independientes: la distribución exacta sale de enumerar los resultados de cada ticket (hasta 12 tickets).
- **Índice** por `pReach`: ≥ 60 % bajo, 35–60 % medio, 15–35 % alto, < 15 % muy alto. Se dice siempre en texto («Es muy improbable: X %») y con un color;
  nunca sólo color.
- Un aviso añadido cuando la cuota necesaria (`1 + target/budget`) es mayor de 3, y otro fijo: las probabilidades son del modelo, se supone independencia
  entre apuestas y las cuotas pueden haber cambiado.
- **Valor esperado del plan:** como las recomendaciones más fiables suelen tener valor esperado ligeramente negativo, si `expectedReturn < budget` el
  panel de riesgo lo dice de forma explícita («De media, este plan devuelve X € por cada 100 € puestos: a la larga se pierde dinero») y se enseña junto a
  la probabilidad de llegar. Un plan nunca se presenta como rentable si no lo es.

**Adaptadores** (`src/lib/plan-sources.ts`, con pruebas sobre ejemplos)
- Tenis, fútbol y MMA: de `window.api.<deporte>.picksDay(fecha)` (`top` y `hard` de cada partido, que comparten forma con `TennisPick`), pidiendo hoy,
  mañana y pasado y filtrando por la hora de inicio. `rel` sale de `pick.rel.score`.
- Baloncesto (segunda entrega): las mismas funciones que ya usa `BasketPicks.tsx` (`playerPicks` y `teamPicks`, filtradas con `saneLine`/`hasValue`) sobre los
  partidos de las próximas 48 h, cargados de uno en uno con progreso visible y sin bloquear la interfaz. Se marca como «estimación» (no hay cuotas históricas
  para comprobar el acierto de baloncesto, `docs/specs/08-baloncesto.md`).
- Cada adaptador devuelve además cuántos partidos miró y cuántos entraron, para el aviso de las 48 h.

**Pantalla** (`src/views/PlanView.tsx` y `src/components/plan/`)
- `View` gana `'plan'`; entrada «Plan» con icono `Target` en el menú lateral y una quinta en la barra inferior móvil (`grid-cols-5`).
- Arriba, un **aviso fijo de las 48 h**: «El plan sólo usa partidos que empiezan en las próximas 48 horas: es cuando se leen las cuotas», con el
  recuento por deporte y cuándo se calcularon las recomendaciones (los endpoints del día no traen la edad de cada cuota; la edad exacta sólo la da el
  detalle de cada partido); si un deporte no tiene nada o aún está cargando, lo dice.
- Formulario: dinero inicial y beneficio aproximado en euros, con validación (positivos, el dinero con 2 decimales como máximo) y un atajo «Usar mi cartera»;
  si el dinero supera lo que hay en la cartera, se avisa.
- Resultado: primero el **panel de riesgo** (probabilidad de llegar, de acabar en beneficio y de perderlo todo, nivel y mensaje), luego los tickets (una
  tarjeta por ticket: patas con deporte, partido y cuota; importe; cobro si sale), luego el recuento y un «Cómo se calcula» desplegable.
- Sin apuestas suficientes: mensaje claro de qué falta (p. ej. «hoy sólo hay N apuestas de tenis con cuotas»), sin plan inventado.
- `PlayNotice` junto al plan. Recuerda las dos últimas cifras en `localStorage` (`try/catch`).

## Cambio del 19-11: cuota objetivo, deportes y tipo (petición de Jordi)

Lo que se pide: «si pido una cuota 2, que el modelo me dé la mejor cuota 2 posible», con uno o varios deportes, en combinada o en simple.

- **Cuota objetivo** en vez de beneficio en euros: 1,50 · 1,75 · 2,00 u «Otra» (más de 1 y como mucho 50; de partida, 2). El beneficio
  es dinero × (cuota − 1) y se enseña bajo el selector (`targetOf`, `parseOdds`). La cuota se pasa tal cual a `buildPlan` (`odds`): el
  beneficio va redondeado a céntimos y una línea de 1,75 justa podía quedarse fuera.
- **Deportes:** baloncesto, tenis, fútbol y MMA, uno o varios (al menos uno). Sólo se piden los elegidos.
- **Todas las líneas, no sólo dos por partido:** tenis del tablero (`picksBoard`), fútbol y MMA del escáner de líneas (`picksLines`),
  baloncesto con `useBasketPicks`, el mismo cálculo que su pantalla de recomendaciones (se calcula en el navegador y es lo que más
  tarda; sólo si se elige). Con la más fiable y la «difícil» de cada partido casi nada llegaba a cuota 2.
- **Combinada** (`bestCombo`): la combinada de 2 a 8 partidos distintos más probable entre las que llegan a la cuota, eligiendo
  cualquier línea de cada partido (una por partido, para que sean independientes). Es una mochila por partidos con tramos de cuota
  del 0,2 % en logaritmos; una prueba la compara con probarlas todas (como mucho un 1 % peor por juntar tramos).
- **Simple** (`bestSingle`): la sencilla más probable de las que pagan la cuota o más.
- Si nada llega a la cuota, no se arma nada y se dice la cuota más alta posible. Con baloncesto en el plan se avisa de que es una estimación.
- «Más probable» es la probabilidad del modelo de cada deporte, que ya mezcla la casa; los filtros de siempre siguen (fiabilidad ≥ 45,
  valor esperado ≥ −10 %, cuota 1,10–15, próximas 48 h). El reparto de la primera versión (`mode: 'mixed'`) sigue en `plan.ts` y sus
  pruebas, pero ya no sale en la pantalla.
- Se recuerdan en el navegador (`plan-inputs`) el dinero, la cuota, el tipo y los deportes.
- **Varias opciones** (`optionsOf`, hasta `MAX_OPTIONS` = 5): la mejor, y luego la mejor con los partidos que quedan, y así; van de más
  a menos probable y no comparten partido (opciones distintas de verdad, y se pueden juntar sin que una dependa de otra). Son
  alternativas, cada una con todo el dinero: la pantalla lo dice («elige una, no las juegues todas»). El riesgo de arriba es el de la 1.
- **Ver más opciones** (diciembre de 2026): cada pulsación pide `MORE_STEP` = 5 más, hasta `MAX_OPTIONS_ALL` = 25; al cambiar algo de lo
  elegido se vuelve a 5. Primero siguen las que no comparten partido (como mucho `MAX_DISJOINT` = 10: cada una es una mochila entera,
  hasta medio segundo con un día lleno y cuota alta). Después, una opción de antes con una selección cambiada por la más probable que, en
  la misma casa, siga llegando a la cuota; de más a menos probable. Buscar otra mochila por cada una tardaba hasta 10 s; cambiar una pata,
  milisegundos. `distinct` dice cuántas no comparten partido; las de detrás llevan la etiqueta «Repite partido con la N» y no entran en
  `join`.
- **Personalizada** (tercer tipo, diciembre de 2026; el paso *Cómo* va ahora el segundo y el siguiente cambia según el tipo): cuántas
  selecciones (de 2 a `MAX_LEGS`), la cuota de cada una (botones `LEG_ODDS` que dan esa cuota ± 4 %, `legRange`, o «Otra» con desde y
  hasta) y la fiabilidad mínima de cada una (45, 60 o 70, `minRel`). Con las patas independientes, la combinada más probable es la mejor
  línea del rango de cada partido y los n partidos con la mejor (`bestOfN`, casa a casa); las opciones siguen como en la combinada
  (las que no comparten partido y luego una pata cambiada). El objetivo del riesgo es lo que paga la primera. Si no sale, dice cuántos
  partidos tiene la casa con más en el rango.
- **Valorar una combinada** (sólo administradores, debajo del resultado; `ComboCheck.tsx`, `src/lib/combo-check.ts`): la captura se lee
  con el OCR de *Subir ticket* (`/api/bets/scan`; no se guarda ni se apunta nada) y cada selección enlazada se busca entre las líneas
  del modelo de esos deportes (`usePlanPool`) por partido, clave de mercado (sin mayúsculas, acentos ni ceros de más, `normKey`) y
  selección; si la tienen varias casas, la de mejor cuota. Con todas: probabilidad de que salga entera (el producto), cuota justa y valor
  esperado con la cuota del ticket; «Buena según el modelo» desde +2 % con fiabilidad de 55 o más en todas, «Ajustada» hasta −5 %, «No
  compensa» por debajo (cifras decididas, no medidas). Sin alguna no hay veredicto. Con varias del mismo partido o «Crear apuesta» avisa
  de que van ligadas y la probabilidad es aproximada. Sólo vale para lo que está por jugar en las próximas 48 h.
- **Muy fiable** (petición de Jordi: avisar si alguna lo es, por si el usuario quiere juntarlas): todas sus selecciones con fiabilidad
  de `VERY_RELIABLE` = 75 o más (la escala del cálculo, en la que «Alta» es 70; la cifra es una decisión). Con dos o más, un recuadro
  dice qué cuota y qué probabilidad tendría juntarlas (`join`), y que fiable no quiere decir que vaya a salir.

## Cambio del 19-11 (tarde): más fácil de usar, cuándo y qué competiciones (petición de Jordi)

- **Pantalla en pasos** (`PlanSetup`): 1 cuánto (con 10, 20, 50 y 100 € de un toque y «Mi cartera»), 2 a qué cuota (1,50, 1,75, 2, 3 u
  otra, y lo que se cobra), 3 cuándo empiezan, 4 deportes y competiciones, 5 combinada o simple. Desde `xl`, los pasos a la izquierda y
  el resultado al lado; en el móvil, un resumen arriba («Tu mejor apuesta ahora») baja al resultado.
- **Resultado** (`OptionCard.tsx`): la más probable destacada (`BestCard`, con su riesgo, la barra de probabilidad, cuándo empieza
  cada partido y lo que se cobra) y las demás opciones debajo. El aviso de valor esperado negativo sigue a la vista; el resto de
  avisos, plegados en «Avisos y cómo se calcula».
- **Cuándo**: 2, 5, 10, 24 o 48 h (`WINDOWS`, `hours` en `buildPlan`, `isEligible`, `poolStats` y `leaguesOf`). Nunca más de 48 h.
- **Competiciones**: las de cada deporte con apuestas en la ventana (`leaguesOf`); se guardan las que se quitan (`skipLeagues`, con
  `leagueKey`), para que una nueva entre sola. Con todas puestas, tocar una deja sólo esa (baloncesto sólo NBA de un toque); «Todas» lo
  deshace.
- **Al cupón**: cada opción se lleva al cupón con su mercado y su selección (`market` y `selection` en `PlanPick`). Las que ya estaban
  no se tocan (pulsar una que está la quitaría). Sigue sin apuntar nada: se apunta desde el cupón, con el importe que ponga el usuario.

## Entregas

1. **Núcleo y tres deportes:** `plan.ts` con pruebas, adaptadores de tenis, fútbol y MMA, pantalla, navegación (escritorio y móvil), avisos.
2. **Baloncesto:** adaptador con carga progresiva y su etiqueta de «estimación».

Cada entrega termina con `npm run typecheck` y `npm test` sin errores y probando la pantalla en `npm run dev` a 375 px y en escritorio.

## Decisiones mías (a revisar)

- El plan reparte **todo** el dinero y maximiza la probabilidad de llegar al objetivo, con un tope del 60 % del dinero por ticket (con ≥ 3 posibles).
- Sólo entran apuestas con fiabilidad ≥ 45, valor esperado ≥ −10 % y cuota 1,10–15, de partidos que empiezan en 48 h (el veredicto «Apostar» dejaba
  el pool casi vacío con datos reales). El plan avisa expresamente cuando su valor esperado es negativo.
- Los umbrales del índice de riesgo (60 / 35 / 15 %) y el aviso por cuota necesaria mayor de 3.
- Quinta pestaña en la barra inferior del móvil; icono `Target`; nombre «Plan».
- Sólo se calcula con lo que ya hay guardado: no se lanzan lecturas de cuotas.
- ~~No se pasa al cupón en esta versión.~~ Desde el 19-11 sí (ver arriba).

## Lo que queda al criterio de quien construya

El algoritmo exacto de búsqueda (siempre que cumpla las reglas y el tiempo de arriba), los nombres de ficheros dentro de `src/components/plan/`, el diseño
visual dentro del estilo del proyecto, y cuántas combinaciones de patas y patrones de reparto se prueban.

## Tu combinada (diciembre de 2026)

Al lado de la cuota de cada selección del plan (la mejor, las otras opciones y la personalizada) hay un botón «Juntar». Las
selecciones marcadas, de la opción que sea, se suman en el panel «Tu combinada», arriba del resultado: probabilidad (el producto),
cuota total y lo que se cobra con el dinero del plan, y «Al cupón» (a partir de dos). Reglas (`mixToggle`, `mixBooks` de
`src/lib/plan.ts`, con pruebas):

- Una por partido, como el resto del plan: marcar otra del mismo partido cambia la que había, y se avisa. Dos del mismo partido van
  ligadas y la probabilidad multiplicada sería falsa.
- Pulsar una que ya está la quita. Como mucho 12.
- Si las selecciones son de casas distintas, se avisa en rojo: una combinada se juega entera en una casa.
- No se guarda: las cuotas cambian, y vive mientras se está en la pantalla.

## Valorar una combinada: todas las líneas (diciembre de 2026)

La valoración pide las líneas con `all=1` (`/api/football/picks/lines`, `/api/mma/picks/lines` y `/api/tennis/picks/board`;
`usePlanPool(deportes, 'all', true)`): todas las que calcula el modelo, también las que el plan y el escáner quitan (cuota menor de
1,15, muy lejos de la casa, fiabilidad baja). Sin eso, una selección normal de un ticket como «Gana Barcelona» a 1,11 salía como
«El modelo no calcula esta línea». El plan, el escáner y los avisos (`alerts.js`) siguen pidiéndolas sin `all`.

## Valorar una combinada sin cuotas leídas (diciembre de 2026)

Si una selección del ticket no está entre las líneas calculadas porque no hemos leído esa línea o ese partido, la valoración la pide
con la cuota del ticket a `POST /api/football/picks/price`, `/api/tennis/picks/price` o `/api/mma/picks/price` (`{ legs: [{ match,
date, key, out, odds, selection }] }`, 12 como mucho, piden cuenta). El servidor calcula esos partidos con el modelo de siempre
añadiendo a lo leído las selecciones del ticket que faltan (`withTicketLines` de `server/shared/ticket-lines.js`, con pruebas):

- El modelo saca su probabilidad sin cuotas (goles, Elo); la cuota del ticket hace de casa para mezclar y para la fiabilidad.
- Con el margen supuesto: la línea creada lleva una selección vacía al lado para que no cuente como mercado completo (si no, la casa
  saldría al 100 %).
- Sólo lo que no está leído: si una casa tiene esa selección, mandan sus cuotas.
- Sale con el aviso «sin cuotas leídas de esta línea: con la del ticket».
- Jugadores de fútbol (`wmx|Realiza 2 o más remates|` con el jugador de selección): `ticketPlayerPicks` de `football/picks.js`
  busca al jugador en los dos equipos (`samePlayer`; si no lo encuentra o hay dos, no sale) y usa el modelo de *Remates y faltas*
  (`propsFor` de `props.js`, con la alineación si ya está), mezclado con la cuota del ticket como las de jugador de `picksFor`.
  Sólo remates, a puerta, faltas hechas y recibidas, de 1 a 3 o más: lo demás de jugador (paradas, tarjetas) no tiene modelo.
- Baloncesto, en el navegador (`useTicketBasket` de `src/components/plan/useTicketBasket.ts`): las selecciones se añaden a las
  cuotas del partido (`withTicketOdds` de `src/lib/ticket-odds.ts`, con pruebas) y se calculan con `playerPicks` (con `all`, que
  no quita las de cuota menor de 1,20 ni el «menos» con compañeros de baja) y `teamPicks`, como las recomendaciones.
- La valoración cruza las de jugador por mercado y jugador (`samePerson` de `combo-check.ts`), no por la clave exacta: en fútbol
  la casa lleva su id en la clave y «sí» de selección, y en baloncesto el nombre del ticket sale del OCR («D. Avdija»). Si una casa
  la tiene leída, va antes que la calculada con la cuota del ticket.

