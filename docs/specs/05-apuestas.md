# 05 · Apuestas

Código: `server/services/bets/store.js` (guardado en `bets.bets` / `bets.bet_legs` y normalización), `src/components/BetForm.tsx` (formulario),
`src/views/BetsView.tsx` (estadísticas e historial), `src/App.tsx` (boleto), `src/lib/format.ts` (`betProfit`, `summarize`).

## Modelo (`src/lib/types.ts`)

```ts
type BetStatus = 'pending' | 'won' | 'lost' | 'void' | 'cashout' | 'halfwon' | 'halflost';
interface Bet {
  id; date /* YYYY-MM-DD */; sport? /* 'lol' | 'basket' | 'mix': cada app (LoL, baloncesto) ve las suyas y las mezcladas */; league; event; market; selection; bookmaker;
  odds; stake; status: BetStatus; cashout; notes;
  legs?: BetLeg[];            // combinada (2 o más selecciones)
}
type LegStatus = 'pending' | 'won' | 'lost' | 'void';
interface BetLeg { event; league; market; selection; odds; status: LegStatus; sport? }
type SlipLeg = BetLeg & { bookmaker? };              // selección en el boleto
type BetDraft = Partial<Bet> & { fromSlip?: boolean };
```

## Beneficio

| Estado | Beneficio |
|---|---|
| `won` | `stake × (cuota − 1)` |
| `lost` | `−stake` |
| `void` | 0 |
| `cashout` | `cashout − stake` |
| `halfwon` | la mitad de lo que daría `won` |
| `halflost` | la mitad de lo que daría `lost` |

La implementación está en `betProfit` (`src/lib/format.ts`). Sobre ese beneficio se calculan:

- beneficio total, ROI/yield y % de acierto;
- cuota media y apuestas pendientes con su retorno;
- banca, igual a la banca inicial del usuario (en *Tu cuenta*) más el beneficio;
- la gráfica de evolución (todo, 30 días o 7 días);
- «Dónde ganas y dónde pierdes» (`src/views/bets/Breakdown.tsx`): un solo panel con pestañas (liga, cuota, mercado, casa, simples
  y combinadas; y deporte con «Todo»). Cada grupo es una fila con una barra del beneficio desde el cero, a la misma escala en todas
  (verde a la derecha, roja a la izquierda), el beneficio y el ROI, y lo que se acierta frente a lo que piden esas cuotas. Con más de
  8 grupos, «Ver todas».

Arriba de la pantalla, el selector «<deporte> / Todo» (`bets-scope` en `localStorage`): con «Todo» las cifras, gráficas, desglose e
historial son de las apuestas de los cinco deportes juntas.

### Rendimiento (`src/lib/bet-stats.ts`, `src/views/bets/Performance.tsx`)

Lo que dice si apostar sale a cuenta, más allá del beneficio. Lógica pura con pruebas en `src/lib/bet-stats.test.ts`.

- **Acierto frente al necesario** (`edgeOf`): el acierto contra la media de `1/cuota`, que es el acierto con el que se queda a
  cero a esas cuotas. Los cash out no cuentan. Sale en las cifras y en cada fila de los desgloses.
- **¿Suerte o ventaja?** (`luckOf`): si no hubiera ventaja (cada apuesta gana con probabilidad `1/cuota`) el beneficio esperado
  es 0 con varianza `Σ importe² × (cuota − 1)`; `p` es lo probable que es ganar al menos lo ganado sólo por suerte (aproximación
  normal). No cuenta el margen de la casa, así que es generosa. Con menos de 20 resueltas no dice nada.
- **Peor caída y rachas** (`runsOf`): la mayor bajada desde el máximo de beneficio, cuánto se está ahora por debajo, y la racha
  actual y las más largas. Las que quedan a cero no cortan ni suman racha.
- **Beneficio por mes** (`byMonth`): barras verdes y rojas; si el beneficio es constante o sale de un mes suelto.
- **Todas las apps juntas** (`combinedSeries`): el beneficio acumulado de la cartera entera y la parte de un deporte elegido,
  con una tabla por deporte. Sólo una línea de deporte a la vez: los acentos de LoL y tenis no se distinguen en la misma gráfica.
- **Tipo de mercado** (`marketKind`): sale de `ref.key`, las claves de `settle.js`; las apuestas sin enlazar a su partido van aparte.
- **CLV, frente a la cuota de cierre** (`clvOf`, `closeOdds`): la cuota apostada frente a la última de la casa antes de empezar
  (`cuota / cierre − 1`, ponderado por importe), y en qué parte de las apuestas se batió. Se sabe en cuanto empieza el partido, sin
  esperar a cientos de resultados, y es la mejor señal de que se gana a la larga. Sale también en cada fila del historial
  («cierre 1,95 (+7,7 %)»). Combinadas: el producto de sus selecciones, sólo si todas tienen cierre.

### Cuota de cierre (`server/services/bets/closing.js`, `server/services/odds/closing.js`; migración `bets/022`)

Al final de cada pasada del resolvedor, `bets` busca la cuota de cierre de las apuestas (de los últimos 10 días) y de las
recomendaciones del modelo cuyo partido empezó hace más de 10 min. Se la pide a `odds` (`/internal/odds/closing`), que:

1. empareja el partido con el del comparador como los avisos de cuotas: mismo deporte, inicio a menos de 6 h y el texto del
   partido nombra a los dos (`mentionsTeam`, ahora en `server/shared/mentions.js`);
2. toma del histórico (`odds.price_history`) el tramo de precio vigente al empezar en cada casa, sólo si se vio en las 3 h
   anteriores (si no, no es de cierre).

Cuenta la de la misma casa de la apuesta; si es de otra o no se leyó, la mejor de las que hay (la más difícil de batir). Sin cierre a
las 6 h, se apunta que no lo hay (`price` null) y no se busca más. Se guarda en `bets.closing` (por apuesta y selección: `pos` −1 es la
simple) y no en el `ref`, que lo manda el navegador: así nadie puede poner la suya, y no viaja en las apuestas que se pasan a los
amigos. Si se edita la apuesta y cambia la selección, el cierre guardado deja de valer y se vuelve a buscar. De las recomendaciones
va en `close_price`, `close_book` y `close_at` de `bets.predictions`, y *Acierto del modelo* enseña el CLV de la primera cuota
recomendada frente al cierre, en total y por grupo. El desglose se puede ordenar por CLV (*Mejor CLV*: las ligas y mercados que las casas
ajustan peor; con menos de 30 casos con cierre, en gris y al final) y tiene el grupo *Antelación* (cuántas horas antes del partido
se recomendó por primera vez): si las de más antelación baten más al cierre, conviene apostar en cuanto salen. Pruebas en `server/test/cierre.test.js`.

## Partido y mercado escritos a mano

- Fuera de LoL, el campo *Partido* del formulario enseña los partidos del día de la apuesta de ese deporte (`GamePicker`), con el
  nombre que lee la resolución (`gameOf` de `server/services/bets/ticket.js`): baloncesto «AWY @ HOM», fútbol «Local - Visitante»,
  tenis «A - B» y MMA «A vs B». La *Selección* sugiere los jugadores del partido: la alineación en fútbol (sale una hora antes),
  las plantillas en baloncesto y los dos rivales en tenis y MMA.
- La resolución enlaza la apuesta por el texto (`guessRef`); en fútbol también los mercados de jugador con el jugador en la
  selección («Realiza 1 remate» + «Joshua Zirkzee» → `wmx|Realiza 1 o más remates|`, `playerMarketOf`). Al guardar se lanza una
  pasada a los 3 s.
- Si la app no entiende el mercado (`POST /api/bets/understand`), `MarketHint` lo avisa bajo la selección y deja elegir qué es.
  Se guarda en el ajuste de usuario `marketAliases` ({ texto sin acentos: mercado de la app }, como mucho 200) y vale para las
  siguientes apuestas de ese usuario.

## Cuotas de un partido que ya ha empezado (`server/services/bets/en-juego.js`)

- Cada cuota que pone la app viaja con `quote` (deporte, partido, hora, casa y con qué volver a mirarla). `POST /api/bets` la rechaza (409) en
  una apuesta nueva si el partido ha empezado, también en cada selección de una combinada y en las que se suben a Telegram. Se mira el
  estado del partido en el servicio de su deporte (15 s en caché); si no contesta, la hora.
- Excepción: la de directo, leída en juego hace menos de 60 s en esa casa y con la misma cuota. Lo comprueba el servidor en `odds`.
- Lo escrito a mano, un ticket y los cambios de una apuesta ya guardada van sin `quote` y no se miran. En el formulario, escribir la cuota o
  la selección la quita. `quote` no se guarda.
- El cupón pregunta cada 20 s qué partidos han empezado (`POST /api/bets/started`), avisa y ofrece «Ya la tenía apostada», que abre el
  formulario sin cuota.

## Combinadas

- **Guardado.** `normalizeBet` lee `legs`, que puede llegar como array o como texto JSON desde el CSV. Si hay 2 o más
  selecciones válidas, se llama a `normalizeCombo`, que recalcula siempre en el backend:
  - **cuota** = producto de las cuotas de las selecciones; las nulas cuentan como 1. Si alguna selección no tiene la suya (0:
    una «Crear apuesta», una cuota mejorada, o apuntada sólo con la total), vale la total que se manda. El formulario pide en
    las combinadas una sola «Cuota total»: si no es el producto de las de las selecciones, las manda sin cuota;
  - **estado**:
    - `lost` si alguna selección está perdida;
    - `pending` si alguna sigue pendiente;
    - `void` si todas son nulas;
    - `won` en cualquier otro caso;
    - `cashout` si el usuario lo marca, y entonces manda sobre el cálculo;
  - **resumen**: `event` (partidos unidos con " + "), `selection` (lo mismo con las selecciones),
    `league` (ligas únicas unidas con " / ") y `market = 'Combinada'`.
- **Cupón** (el "carrito"; `slip` en `app-context`, guardado en `localStorage` con la clave `slip`,
  `src/components/Coupon.tsx`):
  - Cualquier cuota de cualquier app (comparador de LoL, cuotas de baloncesto y tenis, *Añadir al cupón* del panel de
    valor) se añade al cupón con su deporte. Pulsar otra vez la misma selección la quita.
  - Pestaña *Simples*: un stake para cada selección (botones 5 / 10 / 25 / 50 para todas) y lo que gana cada una.
    *Registrar apuestas* guarda una apuesta por cada selección con stake; las que no tienen se quedan en el cupón.
  - Pestaña *Combinada* (2 o más selecciones, y nunca dos del mismo partido y mercado): cuota total, un stake y el
    retorno. *Registrar combinada* la guarda y vacía el cupón; el lápiz la abre en el formulario para afinarla.
  - Enseña el saldo de la cartera y avisa si se apuesta más de lo que queda, o si las cuotas son de casas distintas.
- **Desde cuándo cuenta** (`walletFrom`, `src/lib/wallet-from.ts`, `WalletPeriod`; en *Mis apuestas* y *Tu cuenta*): todas, este año (vuelve a empezar
  cada 1 de enero) o desde un día, por la fecha de la apuesta. Vale para la cartera y para las cifras y gráficas de *Mis apuestas*; las pendientes
  cuentan siempre y el historial no cambia. Todo saldo nuevo sale de `useWallet`, no de sumar las apuestas aparte.
- **Cartera común** (`wallet` en `src/lib/format.ts`, `useWallet` en `app-context`): banca inicial + beneficio de
  todas las apuestas (los cinco deportes) − lo que está en juego. Sale en el menú lateral (saldo, beneficio y en juego,
  cada cifra con su nombre), en la cabecera del móvil y en *Mis apuestas*; las estadísticas de *Mis apuestas* son las de la
  app abierta. Sin banca inicial no se enseña saldo, que saldría en negativo con la primera apuesta: sale «Pon tu banca»,
  que lleva a *Tu cuenta*. Una cuenta nueva la pone en la bienvenida (`src/components/Welcome.tsx`, una vez: ajuste de
  usuario `welcomed`), con el deporte en el que se abrirá la web.
- ***Mis apuestas*** empieza por las que están en juego (`Pending`, la más nueva arriba, con lo apostado y el cobro
  posible); debajo, las cifras, la evolución, el desglose y el historial completo. Sin ninguna apuesta del deporte, en
  lugar de cifras a cero, cómo apuntar la primera.
- **Formulario**:
  - El selector *Simple / Combinada* pasa los campos de una a otra: la simple se convierte en la primera selección.
  - Hay una fila por selección (partido, mercado, selección, cuota y estado), con *Añadir selección* y la cuota
    total calculada en directo.
  - El campo *Partido* (simple y combinada) es `MatchPicker` (`src/components/MatchPicker.tsx`): vacío enseña todos los
    partidos del día de la apuesta (todas las ligas, del calendario de lolesports); al escribir busca por equipo,
    siglas o liga entre los partidos cargados, y *Buscar en más fechas* trae otra página hacia atrás y hacia delante.
    Al elegir uno rellena `"COD1 vs COD2"` y la liga. También sugiere partidos de apuestas anteriores y admite texto libre.
  - El campo *Mercado* es `OptionInput` (no `<datalist>`, que sólo enseñaba lo que coincidía con lo escrito): al abrirlo
    salen todos los mercados agrupados (partido, mapa 1–5, jugadores, torneo), primero los que el comparador ya leyó
    de ese partido y al final los usados en apuestas anteriores.
- **Historial y resumen por casa / liga**: las selecciones de una combinada se marcan (pendiente, ganada, perdida, nula) con los botones de cada fila del formulario al editarla.
  *Apostado* incluye lo pendiente y hay columna *En juego*; beneficio y ROI sólo cuentan las resueltas (sin
  resueltas se ve "—").
  - El estado general es *Auto* (sale de las selecciones) o *Cash out*.
- **Historial** (`src/views/bets/History.tsx`, `BetRow.tsx`; semanas en `src/lib/bet-weeks.ts`):
  - Una semana cada vez, la actual al abrir, con sus días y lo que suma cada uno. La barra (`WeekBar`) pasa de semana con
    las flechas o con el calendario (`WeekPicker`, que marca los días con apuestas) y tiene *Todas las semanas*.
  - Cada apuesta es una fila (`BetRow`): la selección, el partido, la casa y el importe, el estado y el beneficio; pulsarla
    abre la edición. La combinada dice cuántas selecciones tiene resueltas, y se marcan (ganada, perdida, nula o pendiente)
    al editarla.
  - Las simples pendientes se resuelven desde la lista: ✓ ganada (verde) y ✗ perdida (rojo) a la vista, y *Nula* (se
    devuelve lo apostado) en el menú «⋯», con *Pasar a un amigo* y *Editar*. En *En juego* van los tres botones; en el
    móvil, en su propia fila y con su nombre. La etiqueta *Nula* es azul (`STATUS_TONE`), no gris como la de pendiente.
    Las combinadas no tienen estos botones.
  - Filtros: buscar, estado y **periodo** (`src/lib/bet-period.ts`, con pruebas): todas las fechas, últimos 7 o 30 días,
    cada año y cada mes con apuestas (sólo salen los que tienen alguna) o entre dos fechas. Con cualquier filtro puesto se
    ve todo el historial agrupado por semanas y, encima, lo que suman las que quedan (apuestas, apostado, beneficio y ROI)
    con *Quitar filtros*. Elegir una semana en la barra quita los filtros. Las cifras de arriba, la gráfica y el desglose
    no cambian con el filtro.
- **Beneficio en unidades**: cada beneficio de *Mis apuestas* (cifras, historial, desglose, gráfica y resumen del filtro)
  lleva entre paréntesis las unidades («+25,00 € (+2,50 u)»), como lo cuentan los tipsters que no enseñan su dinero. La
  unidad es el ajuste de usuario `unitSize` (*Tu cuenta*, junto a la banca) o, si está vacío, el 1 % de la banca inicial
  (`useUnit` en `app-context`); sin ninguna de las dos no salen unidades. Las de *Acierto del modelo* son otra cosa: 1 unidad
  por recomendación.

## Resolución automática (`server/services/bets/settle.js`)

Las apuestas y selecciones que saben a qué partido y mercado pertenecen (`ref`, ver `10-base-de-datos.md`) se resuelven
solas con el resultado del partido.

- **De dónde sale `ref`**: al pulsar una cuota del comparador (`SportOdds`, cualquier deporte) va la clave de su fila;
  el escáner de líneas, el analizador y las recomendaciones de jugador de baloncesto ponen `player|<estadística>|<jugador>|<línea>`.
  El cupón lo guarda en cada simple y en cada selección de la combinada; al editar la apuesta se conserva.
- **Apuestas sin `ref`** (las de antes o las de recomendaciones de equipo): si son de baloncesto y llevan los textos
  que pone la app ("CHA @ BKN" + "Total de puntos" + "Más de 212.5", "Asistencias · Naji Marshall" + "Más de 2.5",
  "Ganador", "Hándicap", "Puntos de X", con periodo) se reconocen por el texto (`guessBasket`, `ref.guessed`).
  Las de fútbol, tenis y MMA, con las reglas del lector de tickets (`guessRef` de `ticket.js`): los dos equipos de un solo
  partido en el evento y un mercado que se reconoce en mercado + selección; si no, nada. El `ref` se guarda en cuanto se
  reconoce, sin esperar al final, para que la apuesta salga en directo en «Tus apuestas».
- **Cuándo**: cada 5 minutos, o al pulsar *Comprobar resultados* en Mis apuestas (`POST /api/bets/settle`). Cada
  partido se pide una vez por pasada, al servicio de su deporte por su API (regla 6).
- **Qué sabe resolver**: ganador (1X2 en fútbol), hándicap, totales y puntos/goles/juegos de cada uno, del partido y por
  periodo (mitades y cuartos en baloncesto, 1.ª mitad en fútbol, sets en tenis); doble oportunidad, empate no válido,
  ambos marcan, córners y tarjetas en fútbol; líneas de jugador de baloncesto (nula si no jugó).
- **Lo que deja para hacer a mano**: LoL, mercados propios de cada casa (resultado exacto, goleadores…), líneas de cuarto
  (0,25 / 0,75), partidos de tenis con retirada o W.O., partidos de fútbol con prórroga, un ganador de cuarto empatado,
  y un jugador que no encuentra en el boxscore. Mejor no resolver que resolver mal.
- **Al resolver**: la selección (o la simple) pasa a ganada/perdida/nula y guarda en `ref.settled` qué pasó ("CHA 104-114
  BKN: 218 puntos"); la combinada se recalcula con `normalizeCombo`, como al editarla. Sólo toca lo que está pendiente:
  lo marcado a mano no se cambia. Avisa con `bets:settled` (sin datos de nadie) y la app recarga la lista.
- En el historial, cada apuesta con `ref` lleva la marca *se resuelve sola* / *resuelta sola* (al pasar el ratón, el
  resultado). Pruebas en `server/test/resolver.test.js`.

## Subir ticket (`src/components/TicketScan.tsx`, `server/services/bets/scan.js`, `ticket.js`, `ocr.js`)

- En *Mis apuestas*, «Subir ticket»: la captura de una apuesta hecha en la casa (Winamax y bet365, probados con capturas reales)
  se convierte en una apuesta enlazada a su partido (`ref`), como si se hubiera apuntado desde el cupón: sale en «Tus apuestas»
  y se resuelve sola. Se puede elegir, arrastrar o pegar (Ctrl+V).
- La imagen se amplía al doble en el navegador si mide menos de 2000 px de ancho (las de bet365 en el ordenador miden ~1400: sin
  ampliar, «Real Madrid» salía "real vacia") (el OCR lee mucho peor el texto pequeño: sin
  ampliar, «1º cuarto» salía «TP cuarto» y el importe «1552») y se manda a `POST /api/bets/scan`. El servidor la lee con
  Tesseract (`tesseract.js` con el español de `@tesseract.js-data/spa`, dentro del contenedor: ni APIs de pago ni descargas) y
  no la guarda. Un lector a la vez, que se cierra a los 3 min sin uso; 30 lecturas por hora y usuario.
- `ticket.js` es puro (pruebas en `server/test/ticket.test.js`, con el texto del OCR de capturas reales y referencias inventadas):
  - `parseTicket`: casa, tipo (simple, combinada o «Crear apuesta»), importe, cuota, ganancias, fecha (Winamax la pone; si no,
    el día del partido), cierre («Apuesta cerrada») y el texto de cada selección. El importe se comprueba con *importe × cuota =
    ganancias* (el OCR confunde 8 y 6), sólo si la corrección se parece a lo leído (una perdida dice «Ganancias 0,00 €»).
  - `linkTicket`: busca los partidos de baloncesto, fútbol, tenis y MMA del día de la apuesta y los de al lado cuyos dos equipos
    salen en el ticket (nombre, abreviatura, otros nombres y, en baloncesto, el apodo; con los errores típicos: «B05» es «BOS»,
    «SACKings» lleva «Kings»). Si el OCR se come uno, vale un solo equipo con al menos dos nombres suyos («SAC Kings») y se avisa;
    un apodo suelto («Kings»: Sacramento y Sydney) no basta. Cada selección es del partido que tiene encima en el ticket (Winamax)
    o, si no, del de debajo (bet365 lo pone al final).
  - `marketOf`: el texto → la clave de `odds.js`: líneas de jugador («Total del jugador (asistencias + rebotes) - X» + «Más de
    5,5»; «X - 17+ rebotes» es más de 16,5), hándicap (con la línea del lado `a`), totales, totales de equipo, ganador (también
    con el nombre cortado por la casa: «I. Montes de la Torr», `fuzzySide`), empate y ambos marcan («Ambos equipos anotarán»), con
    su periodo («1º cuarto», que el OCR lee «19 cuarto»). En fútbol, lo de jugador de bet365 («Courtois - Más de 2.5» + «Paradas
    del portero», «Iglesias - 1+ faltas cometidas», «X será amonestado») pasa a los títulos de Winamax que resuelve `settle.js`
    (`wmx|Realiza 3 o más paradas|`, con el jugador como selección), y «Más de 5 tarjetas» de una «Crear apuesta» es más de 5,5
    (ahí no hay nulas). «Ambos equipos recibirán 2 tarjetas o más» es `cards_both|0||2` (sí), un mercado que sólo llega por aquí
    y que `settle.js` resuelve con las tarjetas de cada equipo. Un «Más de 4.5» suelto toma la unidad de su subtítulo («Total de
    goles»). Lo que no reconoce se queda sin enlazar, como texto.
  - bet365 pone cada selección en una línea y debajo, más pequeño, de qué es (`sub`); si esa línea repite el título con otras
    palabras, se reconoce porque empieza igual. El importe de bet365 sale dos veces (arriba y en «Imp:»): si coinciden, o hay un
    «aumento de ganancias», no se corrige con las ganancias. Un ticket sin fecha busca su partido desde 4 días antes.
  - El **cupón de bet365 antes de apostar** (la captura de «Selecciones», con «Mostrar opciones», «Doble 2.63» y «Apostar
    0,00€»; `isSlipText`, `fromSlip`) también se lee, y es lo que suele llegar a *Valorar una combinada*. Se limpia antes: la ✕ de quitar
    cada selección (que el OCR lee «Xx», «»x» o «x»), el círculo de las de «Crear apuesta» («x o»), «Cantidad», la @ entre equipos
    (leída «(0)» o «(1») y la estadística que baja a la línea de abajo («Scoot Henderson - 3+ 1.86» + «asistencias»). La cuota total
    sale de «Doble», «Triple»…; el importe, de su casilla o, si no, de las ganancias entre la cuota. Una «Crear apuesta» va en un
    bloque con su partido y su cuota arriba («DEN Nuggets @ POR Trail Blazers 3.50»): sus selecciones van con ese partido y sin cuota
    propia, también dentro de una doble con otra selección (Nuggets + Ajax). Puede haber varios bloques y detrás selecciones sueltas (un
    triple de Pistons - Thunder, Mavericks - Warriors y una de Raptors - Wizards): cada selección lleva la línea de su partido
    (`builderAt`) y, si ese partido no se reconoce, se pregunta; nunca se le da el de otro bloque. Si no se lee «Triple 6.00», la total
    sale de las ganancias entre el importe, que además confirma que no falta ninguna. Se lee de varias
    maneras, por orden (`READS` de `scan.js`), hasta que la lectura cuadra (`slipOk`: las cuotas leídas multiplicadas dan la total de
    «Doble», «Triple»…, ninguna línea de jugador sin su estadística y, en una «Crear apuesta» sola, el importe escrito); si ninguna
    cuadra, la que más saca (`ticketScore`).
  - **La imagen se limpia antes de leerla** (`ticket-image.js`, desde el 23-12-2026, para todas las casas): en gris, el fondo de cada zona en
    blanco y el texto en negro, sin rayas ni recuadros, y reducida para que la letra mida 14 px (`letterOf` la mide en la propia imagen: una
    captura del móvil y la pantalla entera del ordenador no se pueden leer al mismo ancho). La app manda la captura ampliada al doble
    (`prepareTicketImage`) y así Tesseract leía peor. Medido con 17 capturas (7 reales, el resto simuladas) a varios tamaños, comprimidas y
    desenfocadas: de 28 de 34 enteras con 2,9 lecturas y 6 s a 84 de 85 con 1,5 lecturas y 1 s. Un ancho fijo de 800 px bastaba en el móvil y
    leía 1 de 17 con la pantalla entera. El signo de un hándicap («Raptors -4,5»), que Tesseract se come, sale de la tinta que hay
    delante de la cifra (`signIn`: 1.407 de 1.408 bien con ocho letras y cuatro tamaños); si aun así falta, se vuelve a leer y, al final, se
    pregunta. Si se toca algo, probar siempre con la imagen como la manda la app, no con el fichero original.
  - El **cupón de Winamax antes de apostar** (fondo oscuro, «2 selecciones», «Simple | Combinada (2)», «2 € 5 € 10 €», «Apostar 3,00 €»;
    `isWinamaxSlip`, `fromWinamaxSlip`): una tarjeta por selección, con el partido y su ✕ y debajo «Mercado - Selección» en varias
    líneas, con la cuota a la derecha de la primera. Se quitan el dorsal y el balón («(5]», «7)»), se recupera la coma que se come el OCR
    («195» es 19,5 y «117», 1,17) y, si falta una sola cuota, sale de la total. La total es ganancias entre importe (el Combo Booster la
    sube). Se relee hasta que hay tantas tarjetas como dice y cuadran con la total (`wmxOk`). Un partido del que sólo se reconoce un
    equipo no se enlaza si el rival es otro. En un cupón, de Winamax o de bet365, se buscan los partidos de los seis días siguientes.
  - **Por qué**, debajo de cada selección de *Valorar una combinada* (`src/components/plan/ComboWhy.tsx`, lógica pura en `src/lib/pick-reasons.ts` con
    pruebas): los últimos 5 partidos frente a la línea y, a favor o en contra, forma, racha, proyección, minutos, rival, casa o fuera, descanso y bajas.
    En baloncesto sale del mismo cálculo que la probabilidad (`playerContexts`, `analyze`, `projectGame`), no de uno aparte. Lo que sólo es
    información (la racha, la defensa del rival en las de jugador) dice «no cambia la probabilidad» (`counts: false`): no lo quites. En fútbol, los remates
    y faltas del jugador o los resultados de los dos equipos; en MMA, los últimos combates; en tenis, la explicación de su modelo (`story`).
  - La **MyMatch de Winamax** (su «Crear apuesta»; `MYMATCH`, `card.mm`): «MYMATCH 2,05», el partido y las selecciones, cada una con su ✕ y sin
    cuota propia. Va como un bloque de «Crear apuesta» (`builders`), suelta o dentro de un cupón con otras. Se lee también recortada, sin
    «Apostar» ni nada más: por la cabecera, aunque salga mal («Mare 2,05»), o por el «(logros)» de sus títulos; sin la cuota, sólo se pregunta ésa.
  - Los títulos de Winamax («Total del jugador (puntos + rebotes) (logros) - X - Más de N») pasan por `titledMarket` y se comprobaron
    en baloncesto con 21.504 selecciones de 29 partidos leídos de la casa, comparando la clave con la de `odds.js`: ninguna sale con otro mercado.
    Antes las de jugador pasaban por el total del partido, los córneres y las tarjetas por goles, un set por el partido y «gana por KO» por el
    ganador. Lo que no tiene clave (sets, aces, córneres con hándicap, dúos anotadores…) se queda sin enlazar y se pregunta. Los de
    fútbol, tenis y MMA se probaron con los títulos conocidos, no con capturas reales. Pruebas en `server/test/ticket-winamax.test.js`.
- La «Crear apuesta» (varias selecciones del mismo partido con una cuota) se guarda como combinada con la cuota en la primera
  selección y 1,00 en las demás, para que el producto sea la de la casa, y una nota que lo dice.
- No guarda nada: la ventana enseña lo leído, lo enlazado y lo que no, y se guarda tal cual o se abre en el formulario. Avisa si
  ya hay una apuesta igual (mismo día, importe, cuota y partido).

## Seguir las apuestas en juego (`src/components/MyBetsLive.tsx`, `src/lib/bet-track.ts`)

- Arriba de *Partidos* de cada deporte, «Tus apuestas», plegadas desde el 31-12-2026 en una barra de una línea con las apuestas
  favoritas (`BarraApuestas.tsx`: cuántas hay, las que se juegan y las que van bien o cuándo empieza la próxima; al pulsar, la
  lista debajo, una sola abierta a la vez y recordada en `localStorage`, porque abiertas tapaban media pantalla en el móvil): las pendientes con `ref` cuyo partido empieza en las próximas 24 h o
  empezó hace menos de 12 h, sólo del deporte que se ve (primero las que se están jugando). Una combinada sale entera
  en cada deporte con alguna selección suya por jugarse: todas sus selecciones, también las de otros deportes (con el
  deporte delante) y las ya resueltas (acertada, fallada, nula), y arriba cuántas van acertadas y cuántas van bien ahora. Una de
  tenis y fútbol sale en los dos. Las apuntadas a mano sin partido no salen: no se sabe qué seguir.
- Cómo va cada una sale de `trackOf` (`bet-track.ts`, pruebas en `bet-track.test.ts`), que lee la misma clave de mercado que
  `settle.js`: barra con la cifra frente a la línea en las líneas de jugador de baloncesto, los totales y los totales de equipo
  (y los goleadores de Winamax en fútbol); quién va por delante en ganador, hándicap, doble oportunidad, empate no válido y
  ambos marcan. Es sólo para mirar: la resolución sigue siendo la del servidor. Lo que no sabe seguir no enseña nada.
- Los datos son las listas del día de cada deporte con las mismas claves de consulta que sus pantallas, y la ficha de
  baloncesto (`['basket','box',id]`) sólo para las líneas de jugador y los periodos, desde que empieza el partido.
- Pulsar una abre su partido. Si es una línea de jugador de baloncesto, la ficha se abre en *Estadísticas* con el partido de
  ese jugador (`BasketPlayerGameDialog`): el jugador se pasa con `focusPlayer` (`src/lib/focus-player.ts`), no por la dirección,
  y caduca a los 15 s. Se busca en la ficha con `findPlayer`, el mismo criterio que la resolución.
- El seguimiento de los partidos (las listas del día, la ficha de baloncesto y `snapOf`) está en `useRefSnaps`, que usan también
  las apuestas favoritas.

## Apuestas favoritas (`src/components/SavedPicks.tsx`)

- La estrella (`SaveStar`) de las filas de recomendaciones de baloncesto, tenis, fútbol y MMA (las listas, la de arriba y las de la
  ficha del partido) y de cada selección del plan guarda esa línea para tenerla a mano. Se guarda en la cuenta, en el ajuste de
  usuario `savedPicks` (`USER_KEYS`), así que son las mismas en el móvil y en el ordenador; sin cuenta, pide entrar.
- Se guarda la línea en la forma del plan (`PlanPick`, de `basketPlanPick`, `tennisPlanPick`, `footballPlanPick` y `mmaPlanPick` de
  `src/lib/plan-sources.ts`): título, partido, casa, cuota, probabilidad y valor de cuando se guardó, su cara (`face`, la misma de
  `PickAvatar`) y su `ref` para seguirla. Las de puntos de equipo de baloncesto llevan la clave de `bets.predictions` (`basketPrediction`).
- El servidor la limpia (`cleanSavedPicks` de `store.js`, pruebas en `server/test/ajustes.test.js`): sólo esos cuatro deportes, textos
  cortos, cuota de 1 a 1000, imágenes https y un `ref` del mismo deporte; sin repetidas, como mucho 40, y fuera las que empezaron hace
  más de 36 h.
- Salen en «Apuestas favoritas»: en la columna derecha desde 1400 px (`SavedPicksPanel`, bajo el cupón, con una línea que dice
  cómo se guardan si no hay ninguna) y, por debajo, plegadas en la barra de arriba de *Partidos* de cada deporte, al lado de «Tus apuestas»
  (`BarraApuestas.tsx`). Con su partido en
  directo y cómo va (`useRefSnaps` y `trackOf`, como «Tus apuestas»), primero las que se juegan. Se quitan de la vista al acabar su
  partido y, si no se sabe cómo acabó, 12 h después de empezar.
- Pulsar una abre su partido (en baloncesto, la línea de un jugador abre sus estadísticas). No se lleva al cupón desde ahí: la cuota es
  la de cuando se guardó y no lleva `live`, así que se coge la de ahora en el partido.

## Acierto del modelo (`bets.predictions`, `server/services/bets/predictions.js`)

En Administración → **Acierto del modelo** (sólo administradores: `/api/admin/predictions`, `src/views/admin/ModelTab.tsx`) se mide si las recomendaciones aciertan, se apuesten o no. Mientras se ven en la
app (Recomendaciones, la columna de al lado de la lista, la ficha del partido), `src/lib/predictions.ts` manda al servidor todas las líneas
que calcula el modelo de baloncesto y las recomendaciones que enseñan fútbol y MMA (la principal es "la más fiable", que puede no tener valor; las de tenis las guarda solo su servicio desde el 31-12-2026, todas las calculadas, `record.js` en `09-tenis.md`), con su partido
y mercado (la misma clave que el `ref` de una apuesta), la probabilidad que enseña la app (`p`) y sus dos partes (modelo y
casa sin margen), la cuota, el EV y la fiabilidad. Se guarda la última opinión antes de empezar y la cuota de la primera
vez. El resolvedor (`settle.js`) las cierra en la misma pasada que las apuestas; si a los 4 días no ha podido, quedan como
`unknown` y fuera de las cuentas. Sólo se guardan mercados que sabe resolver.

La página enseña, de los deportes que ya tengan alguna resuelta (selector *Todo / Baloncesto / Tenis / Fútbol / MMA / LoL*) y de las
recomendadas o de todas las líneas: acierto real frente al esperado (con el margen que da el azar), beneficio y ROI apostando 1 unidad
a cada una, el **movimiento de la cuota (CLV)** (cuánto bajó de media desde la primera vez que se recomendó hasta la última antes de
empezar, y en qué parte de las veces bajó: si baja, el mercado fue hacia lo que decía el modelo; la última es la última que se vio en la app,
no siempre la de cierre), la curva del **beneficio acumulado** frente al que esperaba el modelo (la suma de sus EV), el desglose **por
deporte**, calibración por tramos de probabilidad, Brier del modelo solo, de la casa y de la mezcla sobre las mismas recomendaciones, y el
desglose por mercado, por EV y por casa.

No son de ningún usuario (la recomendación es la misma para todos), pero las manda el navegador de cualquiera con sesión:
el servidor valida cada campo (`clean`, `server/test/predicciones.test.js`).

## Ranking de apostadores y perfil público (`src/views/RankingView.tsx`, `server/services/bets/ranking.js`)

- **Perfil público**: el ajuste de usuario `publicProfile` (`USER_KEYS`; sólo `true` lo hace público), que se cambia en *Tu cuenta*
  (`PublicProfileCard` de `src/components/PublicProfile.tsx`) y desde el propio ranking. Por defecto, privado.
- **Ranking** (vista `ranking`, dirección `/ranking`; en el menú y en la barra del móvil): `GET /api/ranking?period=30|90|all&sort=units|yield`.
  Abierto sin cuenta en el gateway (`RANKING` de `gateway/public.js`); con sesión, `me` dice cómo va quien mira aunque sea privado o
  no llegue al mínimo. Salen los perfiles públicos (y no suspendidos) con 10 o más apuestas comprobadas en el periodo (`MIN_BETS`),
  por unidades o por yield; a igualdad, más apuestas primero.
- **Perfil** (`/ranking/<usuario>`, `GET /api/ranking/u/:name`): unidades, yield, acierto y cuota media (siempre y 30 días), por deporte
  y las 20 últimas apuestas comprobadas con su resultado en unidades. Uno privado sólo lo ve su dueño (`own`), para ver cómo quedaría.
- **Sin dinero**: cada apuesta cuenta como 1 unidad apostada (stake plano, `unitsOf`): las unidades son lo que se habría ganado
  apostando 1 u a cada una y el yield, unidades ÷ apuestas. No se usa la unidad de cada uno (`unitSize` la pone el usuario: con una
  unidad diminuta subiría al primer puesto) ni sale el importe, el cobro, la banca o las notas.
- **Apuestas comprobadas** (columnas `edited_at`, `kickoff` y `checked` de `bets.bets`, migración `026_ranking.sql`): sólo cuentan las
  apuntadas antes de la hora del partido, resueltas solas por el resolvedor y sin cambios después de empezar.
  - `writeBet` (`store.js`): un cambio del usuario en lo que decide la apuesta (`decisive`: cuota, importe, resultado, selección, partido;
    no las notas, la casa ni la fecha) pone `edited_at = now()` y quita `checked`.
  - `ref.settled` («resuelta por la app») sólo lo pone el resolvedor: lo que mande el navegador se cambia por lo guardado si es la misma
    selección y, si no, se quita (`keepSettled`). `saveBet` devuelve lo que queda guardado.
  - El resolvedor (`settle.js`) guarda con `{ system: true, kickoff }`: la hora real del partido sale del resultado de su deporte (`R.start`)
    y, si la apuesta queda resuelta con todo resuelto por él (`settledByApp`), `checked = edited_at < kickoff`.
  - Las de antes del ranking: comprobadas si las resolvió el resolvedor y se apuntaron antes de la hora del cupón (`ref.start`).
  - En los Challenger, LiveScore da horas aproximadas (a veces la de la primera pista): una apuesta a un partido tardío apuntada
    después de esa hora no cuenta. Pruebas en `server/test/ranking.test.js` y `comprobadas.test.js`.

## Amigos (`src/views/FriendsView.tsx`, `server/services/bets/friends.js`)

En **Amigos** (menú lateral y barra de abajo del móvil, con un número si hay solicitudes, mensajes o apuestas sin ver) se añade a alguien
por su **nombre de usuario**; tiene que aceptar. Desde **Mis apuestas**, el botón ✈ de cada apuesta («Pasar a un amigo») la envía
a uno o varios amigos con un mensaje opcional. Al amigo le llega en *Apuestas que te han pasado* **lo apostado y cómo va ahora,
sin el importe, el cobro ni las notas** de quien la envía. El estado (ganada, perdida, pendiente, nula, cash out…) es el de la
apuesta original en ese momento: si se pasó pendiente y luego se resuelve, el amigo la ve resuelta; en una combinada, cada
selección sale en verde o rojo. **Copiar a mis apuestas** sólo sale mientras está pendiente (una ya jugada no tiene sentido
apostarla): abre *Nueva apuesta* rellena (también las combinadas, con su `ref` para que se resuelva sola) y con el importe vacío,
y apunta en las notas quién se la pasó. Si quien la pasó la borra, o se pasó antes de guardar de cuál salía, se enseña sin estado
y se puede copiar, como antes. Las cuotas son las que tenía el amigo al apostar: el aviso de la lista lo recuerda.

**Chat.** Pulsando en un amigo (o en *Escribir*) se abre su conversación en lugar de *Apuestas que te han pasado* (en el móvil,
arriba): los mensajes y las apuestas que os habéis pasado, por fecha, con *Copiar a mis apuestas* en las suyas. *Pasar una apuesta*
abre tus apuestas (las pendientes primero) para enviarle una con un mensaje opcional. Al aceptar una solicitud se abre el chat.
Los amigos se ordenan por lo último que os dijisteis y llevan el número de mensajes sin leer, que también suma en el menú; al abrir
la conversación queda leída y el otro ve «Leído» bajo su último mensaje. Mensajes de hasta 1000 letras y 20 por minuto. Lo nuevo
llega en vivo con el aviso `chat:new`, que sólo recibe el destinatario y no lleva el texto (lo pide él con su sesión).

Todo sale del usuario de la sesión (la cabecera del gateway): sólo se envían apuestas propias (`getOwnBet`) y sólo a amigos
aceptados; cada uno ve sólo sus solicitudes y lo que le han enviado. Tablas en [10-base-de-datos.md](10-base-de-datos.md);
pruebas de lo que se envía en `server/test/amigos.test.js`.

## Valorar una combinada: selecciones del mismo partido (`src/lib/combo-corr.ts`, 22-12-2026)

Antes se multiplicaban como si no tuvieran que ver. Ahora cada una es un corte sobre una variable del partido (cópula normal, 40.000
sorteos, siempre los mismos): los goles de cada equipo en fútbol (Poisson, con la media que cuadra con las líneas del modelo de ese
partido), los puntos de los dos equipos en baloncesto (correlación 0,22; de ahí salen total, ventaja y ganador) y la estadística de cada
jugador, ligada a las suyas, a las de compañeros y rivales y a lo que hace su equipo. Las cifras se midieron con la NBA 2025-26 (20.003
partidos de jugador) y el fútbol hasta octubre de 2026 (1.214 partidos), y se comprobaron con la NBA 2026-27 y el fútbol desde noviembre
(`scripts/ligadas.ts`, 250 pares al azar de cada clase):

| Pares | Salió | Módulo | Multiplicando | Log-loss módulo / multiplicando |
|---|---|---|---|---|
| Baloncesto, mismo jugador | 34,8 % | 33,2 % | 24,4 % | 0,6328 / 0,6682 |
| Baloncesto, mercados del partido | 29,0 % | 28,3 % | 23,9 % | 0,5725 / 0,5915 |
| Baloncesto, jugador y partido | 25,0 % | 24,7 % | 24,0 % | 0,5584 / 0,5589 |
| Baloncesto, compañeros | 25,1 % | 24,7 % | 24,5 % | 0,5608 / 0,5608 |
| Baloncesto, rivales | 25,9 % | 24,4 % | 24,4 % | 0,5685 / 0,5685 |
| Fútbol, mercados del partido | 37,9 % | 40,3 % | 35,2 % | 0,6175 / 0,6282 |
| Fútbol, mismo jugador | 16,5 % | 16,4 % | 13,5 % | 0,3874 / 0,3946 |
| Fútbol, jugador y partido | 21,0 % | 20,8 % | 20,3 % | 0,4461 / 0,4482 |

Entre jugadores distintos casi no hay relación: ahí multiplicar ya valía. Sin medir: tenis, MMA (salvo lo evidente, como «gana A» y «A
gana por KO»), mitades y cuartos, córneres. En esos se multiplica, se avisa y nunca sale «Buena».

**Margen de duda** (`rangeOf`): 8 de cada 10 veces dentro, si los errores de cada selección no tienen que ver entre sí. Lo que se puede
equivocar el modelo según la fiabilidad sale de cuánto se separan modelo y casa en las líneas de baloncesto guardadas, repartido entre
los dos; en los demás deportes se usa lo mismo, sin medir. Es una idea, no una garantía.

**¿Acierta al valorar?** (`bets.combo_checks`, `server/services/bets/combos.js`): cada valoración entera de partidos por jugar se guarda
sin quién la hizo, sin importe y sin imagen; corregirla sustituye a la anterior. Se resuelve con lo mismo que las recomendaciones. Con
alguna nula o sin resultado en 4 días, fuera de la cuenta. Rutas (sólo administradores): `POST` y `GET /api/admin/combos`, y
`POST /api/admin/combos/link`, que entiende una selección escrita a mano.

## Avisos (`src/lib/notify.ts`, `src/components/Notifier.tsx`)

En Ajustes → Avisos se enciende cada uno (se guarda en el navegador):

- **Apuestas resueltas**: cuando el servidor resuelve sola una apuesta tuya (llega `bets:settled` y una pendiente deja de
  estarlo en los 2 minutos siguientes; si la cambias a mano no avisa).
- **Recomendaciones fuertes**: EV ≥ 8 % y fiabilidad ≥ 65; un solo aviso aunque salgan varias, con la mejor.
- **Bajas en tus apuestas**: jugadores de apuestas pendientes de baloncesto (con `ref`) que el parte de ESPN pone como
  Out, Doubtful o Questionable antes del partido (mirado cada 10 minutos).

Sólo funcionan con la app abierta en alguna pestaña. El navegador sólo deja avisar en un sitio seguro (https, 127.0.0.1 o
localhost); desde el móvil por la IP de casa salen dentro de la app. Lo ya avisado se recuerda 4 días (`avisos-vistos`).

## Importar y exportar

- **JSON**: el array de apuestas tal cual.
- **CSV** (se abre en Excel):
  - columnas `id, date, league, event, market, selection, bookmaker, odds, stake, status, cashout, notes, legs`;
  - `legs` va como JSON dentro de la celda.
- Al importar, cada apuesta pasa por `normalizeBet`.

## Valorar una combinada: «Crear apuesta» de bet365 (22-12-2026)

- **Apuesta ya hecha o cupón**: las dos dicen «selecciones»; la hecha lleva «Reutilizar» o cuándo se hizo junto a «bet365»
  (`isSlipText`, `PLACED`). Tomarla por el cupón perdía la segunda «Crear apuesta».
- **Varias «Crear apuesta» en un ticket** (`blocks`): cada una con el partido de debajo de la suya; la cuota, el producto.
- **El día que pone el ticket** (`days`): un partido de otro día no se enlaza («Inter - Lazio» salía como un Lecce - Inter ya jugado).
- **«Más de 1 tarjetas»**, sin medio punto, es 2 o más (línea 1,5).
- **Sin cuota por selección**: se pide al modelo con una de relleno (`NO_ODDS`) y sólo cuenta lo que dice el modelo solo (`pm`), con
  la fiabilidad en 45 como mucho (`ALONE_REL`): sin una casa con la que comparar, nunca sale «Buena».
- Si todos los partidos han empezado, dice «Ya ha empezado» y no valora nada.

## Plan de un partido (`src/lib/match-plan.ts`, `src/components/MatchPlan.tsx`, 22-12-2026)

Pestaña *Plan* de la ficha, en fútbol y baloncesto, antes de empezar. Pide cuenta.

1. Se elige la cuota (2, 3, 5, 10 u otra), cuántas selecciones y, si se quiere, de qué casa son las líneas.
2. Salen 3 combinadas (hasta 9 con «Ver más») que a esa cuota ya compensarían: la probabilidad cuenta con lo ligadas que van
   (`combo-corr.ts`) y «Compensa desde» es 1,02 / probabilidad, el listón de «Buena» en *Valorar una combinada*, redondeado hacia arriba.
   Con «3,00» salen las que compensan desde 2,40 a 3,00.
3. El usuario la monta en «Crear apuesta» y escribe lo que le dan: *Compensa*, *Compensa, con dudas* (alguna selección con fiabilidad
   menor de 55, o paga un 35 % más de lo que calcula el modelo: suele ser que la casa sabe algo), *Justa* (hasta −5 %) o *No compensa*.
4. «Apuntarla» abre el formulario con las selecciones enlazadas y esa cuota. No se guarda nada por su cuenta.

Qué entra: una selección por jugador y una de cada cosa (quién gana, goles o puntos del partido, los de cada equipo, ambos marcan),
con probabilidad del 40 al 88 %, sin líneas enteras y sin dos que casi siempre salen juntas (93 %). Se prefieren las de más valor con la
cuota leída y las más fiables; las tres primeras procuran no repetir selección. Es una elección, no una medida: que una combinada
salga primera no quiere decir que gane más que las otras.

**Fútbol: el plan sale de los equipos** (29-12-2026; `planOf` de `server/services/football/team-lines.js`, `src/components/MatchPlanTeams.tsx`).
En las competiciones de hombres y la A-League:

- *Cómo llegan los dos equipos*: goles, córners, remates, a puerta, faltas y tarjetas que hace y que le hacen a cada uno, lo que se espera en
  este partido y lo normal de la liga, y en qué se sale de lo normal (un 7 % o más, `readsOf`).
- Los planes llevan también esas líneas, con cuota o sin ella. Van primero las que más se apartan de un partido normal (`lean`), una por
  estadística, y cada plan procura mirar cosas distintas. Se elige qué entra; los jugadores están apagados de entrada porque la primera vez
  tardan (`part=players`).
- *Monta la tuya*: hasta 8 líneas cualesquiera del partido y la probabilidad de que salgan todas (`joinLegs`), su cuota justa y, si se
  escribe la de la casa, si compensa. «Cambiarle algo» lleva ahí un plan.
- Sin cuota, fiabilidad 45 (tarjetas, 40, porque no se sabe el árbitro): nunca pasa de *Compensa, con dudas*.

Medido con 947 partidos de la 2026-27, cada uno calculado sólo con los anteriores (`scripts/plan-partido.ts`; comprobación, los 379 desde el
5-11). Las parejas de estadísticas: decía 39,7 % y pasó el 39,8 % (log-loss 0,6071, y 0,6089 multiplicando). Los planes, en uno de cada dos de
esos partidos: con cuota de 2, decía 55,0 % y pasó el 54,9 %; de 3, 38,0 % y 35,8 % (± 3,9); de 5, 23,3 % y 24,6 %. Es si acierta la
probabilidad, no si se gana dinero: con las cuotas de las casas no está medido, y los goles de la prueba son de un cálculo más sencillo que el
modelo de goles de la app.

**Baloncesto sin cuotas leídas** (`src/lib/basket-stat-lines.ts`). Si lo leído da para menos de seis cosas distintas (o la casa elegida no
tiene nada), se completa con líneas del modelo solo; las leídas mandan y no se repite jugador y estadística:

- Jugadores que proyectan 18 minutos o más y llevan 5 partidos esta temporada, sin bajas ni quien vuelve hoy de una larga, en los
  escalones de bet365: rebotes y asistencias 3, 5, 7, 10, 13…; puntos y sumas 5, 10, 15, 20…; triples de 1 a 5. Sólo «o más».
- Total y puntos de cada equipo, cinco líneas alrededor de lo que se proyecta (con lo que restan las bajas).
- La probabilidad es la del analizador (`scanLine`, `analyzePoints`): últimos partidos, minutos, casa o fuera, rival, descanso, vuelta de baja
  y minutos que gana sin los que faltan. Debajo de cada selección se dice en qué se basa. La racha se enseña, pero no cuenta aparte: medido,
  no mejora (`08-baloncesto.md`).
- Son sin casa (`onlyModel`): fiabilidad 45 como mucho, así que el veredicto no pasa de *Compensa, con dudas*, y la línea puede no estar.

## Valorar una combinada: preguntar y aprender (22-12-2026)

Una captura de «Crear apuesta» (Inter-Lazio a 2,55, con «3+ paradas» y «Más de 11.5 remates» de la Lazio) salía con tres selecciones, sin cuota y sin
nada calculado. Había tres fallos:

1. **El partido se tomaba por una selección.** La línea con los dos equipos (`VERSUS` de `ticket.js`) nunca lo es: es la cabecera del bloque y
   lleva la cuota. Todo lo que lleva la ✕ dentro del bloque sí es una selección, se entienda o no.
2. **A su tamaño real, Tesseract partía «Mostrar opciones»** y no se reconocía el cupón, así que ni se probaban las otras lecturas.
   `readTicket` (`scan.js`) lee cualquier captura de más maneras hasta que está entera (`slipOk` en el cupón, `readOk` en el resto), y que es un
   cupón lo puede decir cualquiera de las lecturas. Probado con cinco capturas reales y seis cupones simulados a seis tamaños y calidades: las
   60 variantes dan la cuota y el número de selecciones correctos.
3. **El modelo no calculaba esos mercados.** Ahora sí, sólo para valorar (`football/ticket-stats.js`; cifras en `11-futbol.md`).

**Lo que falta se pregunta** (`ComboAsk`), de uno en uno: de qué partido es, qué mercado es (de una lista o escrito), la cuota total y, si el
modelo no lo calcula, cuánto paga esa selección sola. Con esa cuota se usa la probabilidad que le da la casa (`OWN_REL` = 30): deja valorar el resto,
no dice si hay valor en ella, nunca sale «Buena» y esa valoración no se guarda para medir. El ganador de baloncesto no se pregunta si alguna casa
lo tiene leído con sus dos lados: cuenta con su probabilidad sin el margen (`houseWinner` de `src/lib/ticket-odds.ts`), con la misma fiabilidad
de 30, y ésa sí se guarda. Al quitar una selección, la cuota total baja con ella o, si iba en «Crear apuesta», se vuelve a preguntar (`dropLeg`).

**Lo que se contesta se aprende** (`bets/learn.js`, `bets.ticket_learned`): la forma del texto sin el jugador, el equipo ni el número, y
lo que significa. También «el modelo no la calcula» (`none`: la próxima vez se pide directamente su cuota) y cómo llama la casa a un equipo.
Lo corregido con el lápiz enseña igual. Un texto que sólo dice «Más de 2.5» no enseña nada (`teachable`). Lo aprendido manda sobre las reglas de
`ticket.js`, vale también para *Subir ticket*, y se ve y se quita en «Lo que ha aprendido a leer».

**Lo ligadas que van** las estadísticas de un partido está medido (`C_OWN`, `C_RIVAL`, `P_OWN`… de `combo-corr.ts`): las paradas de un portero son los
tiros a puerta del rival. En 45 parejas de los últimos 620 partidos se equivoca 1,05 puntos de media; multiplicando, 3,55.
