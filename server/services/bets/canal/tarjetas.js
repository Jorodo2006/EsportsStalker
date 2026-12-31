// Tarjetas del canal (PNG de 1080 de ancho) sin navegador: satori pasa el árbol de elementos a SVG y resvg lo pasa a PNG.
// Desde el 30-12-2026 llevan el aspecto de la app (decisión de Hugo, src/aspecto.css): fondo azul marino con luces suaves, cajas
// de cristal y el turquesa del logo de acento; el verde sólo para lo que sale bien y la barra de la fiabilidad, y el color de cada
// deporte sólo en su icono. Maquetado sólo con flexbox porque satori no entiende grid ni variables CSS. Las imágenes (foto del
// jugador, escudos) llegan ya como data: URI: las descarga canal.js de los servidores permitidos, nunca satori por su cuenta.
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

// Ancho fijo y alto según lo que lleve cada una (satori lo calcula): con 1350 fijos (4:5), una apuesta sin foto ni barra dejaba
// un hueco vacío abajo
const W = 1080;
// Los de src/index.css y src/aspecto.css, escritos a mano porque satori no lee variables CSS: si cambian allí, cámbialos aquí
const C = {
  fondo: '#0a0d12', tinta: '#f4f6f9', tinta2: '#cfd4dd', gris: '#8f97a5', gris2: '#6f7786',
  vidrio: 'rgba(255,255,255,0.045)', filo: 'rgba(255,255,255,0.09)', linea: 'rgba(255,255,255,0.08)',
  logo: '#41cab7', acc: '#4ecfc5', acc3: '#8de2d8', accFondo: 'rgba(51,184,174,0.14)', accBorde: 'rgba(78,207,197,0.38)',
  ok: '#5cc78a', ko: '#e5776f', nula: '#7dd3fc',
  deporte: { basket: '#dc7d41', tennis: '#67ad53', football: '#5f84cc', mma: '#bf5a5a', lol: '#3aa894' },
};
const NOMBRE = { basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', lol: 'League of Legends', mix: 'Combinada' };
const MARCA = 'M124.61 459.35C143.87 465.26 163.64 469.92 182.69 476.52C268.29 506.15 351.62 543.4 435.42 577.7C462.02 588.59 488.49 599.85 515.13 610.64C538.21 620 562.24 628.57 583.62 641.19C545.66 655.75 506.3 667.08 467.86 680.43C421.22 696.64 375.22 715.04 329.68 734.11C348.74 759.78 371.32 782.88 393.24 806.21C420.32 835.03 447.37 863.79 475.51 891.59C608.18 1022.7 750.45 1143.28 896.43 1259.24C952.15 1303.5 1008.44 1346.93 1066.25 1388.44C1087.57 1403.74 1107.92 1420.17 1130.34 1433.84C1097.8 1362.78 1063.6 1292.71 1040.13 1217.95C956.48 951.47 1001.17 702.04 1133.58 460.15C1158.96 413.8 1188.34 369.91 1217 325.57C1258.63 261.19 1353.68 112.65 1317.29 34.39C1309.85 18.4 1298.04 7.01 1280.94 2.15C1268.5 -1.39 1255.91 -0.31 1243.69 3.53C1207.22 15.02 1172.82 36.05 1137.55 50.89C1069.99 79.3 999.91 101.13 928.47 117.49C689.73 172.18 433.6 151.09 206.72 58.25C176.18 45.76 91.07 1.27 63.73 3.94C-92.32 19.19 81.86 392.38 124.61 459.35Z';
// Los iconos de cada deporte del selector de la app (APPS de src/App.tsx: lucide, la pelota de tenis y el balón propios), en 24 x 24
const ICONOS = {
  basket: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M19.13 5.09C15.22 9.14 10 10.44 2.25 10.94' }], ['path', { d: 'M21.75 12.84c-6.62-1.41-12.14 1-16.38 6.32' }], ['path', { d: 'M8.56 2.75c4.37 6 6 9.42 8 17.72' }]],
  tennis: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M5.2 4.7a10 10 0 0 1 0 14.6' }], ['path', { d: 'M18.8 4.7a10 10 0 0 0 0 14.6' }]],
  football: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm12 7.5 4.3 3.1-1.6 5h-5.4l-1.6-5z' }], ['path', { d: 'M12 2v5.5M16.3 10.6l5.2-1.7M14.7 15.6l3.2 4.4M9.3 15.6l-3.2 4.4M7.7 10.6 2.5 8.9' }]],
  mma: [['path', { d: 'M2.586 16.726A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2h6.624a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586z' }]],
  lol: [['path', { d: 'M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2' }]],
  mix: [['path', { d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z' }], ['path', { d: 'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12' }], ['path', { d: 'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17' }]],
};

let fuentes = null;
function cargarFuentes() {
  if (!fuentes) {
    fuentes = [500, 600, 700, 800].map(weight => ({
      name: 'Inter', weight, style: 'normal', data: fs.readFileSync(path.join(__dirname, 'fuentes', `inter-${weight}.woff`)),
    }));
  }
  return fuentes;
}

// h(tipo, estilo, ...hijos): el árbol que entiende satori. Todo <div> es flex (satori lo exige con más de un hijo)
function h(type, style, ...children) {
  const props = { style: type === 'div' ? { display: 'flex', ...style } : style };
  const kids = children.flat().filter(c => c != null && c !== false && c !== '');
  if (kids.length) props.children = kids.length === 1 ? kids[0] : kids;
  return { type, props };
}
const img = (src, style) => ({ type: 'img', props: { src, width: style.width, height: style.height, style } });
const svg = (props, ...children) => ({ type: 'svg', props: { ...props, children } });
const el = (type, props) => ({ type, props });

const coma = (v, d = 2) => Number(v).toFixed(d).replace('.', ',');
const signo = (v, d = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + coma(Math.abs(v), d);
// Con los decimales que lleve, hasta dos: el stake se escribe a mano (2,25 no puede salir 2,3)
const stakeTxt = v => { const c = Math.round(Number(v) * 100); return coma(v, c % 100 === 0 ? 0 : c % 10 === 0 ? 1 : 2); };

const icono = (sport, tam) => svg({ width: tam, height: tam, viewBox: '0 0 24 24', fill: 'none', stroke: C.deporte[sport] || C.acc, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' },
  ...(ICONOS[sport] || ICONOS.mix).map(([t, p]) => el(t, p)));
// La caja de cristal de la app (.vidrio): translúcida, con un brillo suave arriba y un filo claro
const vidrio = (extra = {}) => ({
  backgroundColor: C.vidrio, backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.035), rgba(255,255,255,0) 60%)',
  border: `2px solid ${C.filo}`, borderRadius: 28, ...extra,
});
// Un tinte turquesa suave detrás de la foto o los escudos, sobre el cristal
const tinte = (donde, fuerza) => `radial-gradient(circle at ${donde}, rgba(78,207,197,${fuerza}), rgba(78,207,197,0.03) 72%)`;
// Las luces del fondo de la app: turquesa arriba a la izquierda, azul arriba a la derecha y una muy suave abajo
const luz = (sitio, color) => h('div', { position: 'absolute', ...sitio, backgroundImage: `radial-gradient(${color}, rgba(10,13,18,0) 70%)` });

const marca = (alto = 46) => h('div', { alignItems: 'center', gap: 14 },
  svg({ width: alto * 0.925, height: alto, viewBox: '0 0 1325.6 1433.84' }, el('path', { fill: C.logo, d: MARCA })),
  h('span', { fontWeight: 800, fontSize: alto * 0.86, letterSpacing: -1 }, 'Sharpex'));
// Desde el 4-12-2026 todas las tarjetas van iguales: sin el sello «Modelo / Equipo Sharpex», sin la casa y sin la probabilidad.
// A la derecha del logo, qué es (teñido del acento, como lo elegido en la app)
const cabecera = etiqueta => h('div', { justifyContent: 'space-between', alignItems: 'center' }, marca(),
  etiqueta ? h('div', { padding: '10px 24px', borderRadius: 999, fontSize: 25, fontWeight: 700, color: C.acc3, backgroundColor: C.accFondo, border: `2px solid ${C.accBorde}` }, etiqueta) : null);
const pie = () => h('div', { marginTop: 48, paddingTop: 28, borderTop: `2px solid ${C.linea}`, justifyContent: 'space-between', fontSize: 24, fontWeight: 500, color: C.gris2 },
  h('span', {}, 'sharpex.codeviaesp.com'), h('span', {}, '+18 · Juega con responsabilidad · juegoseguro.es'));
// derecha: la hora del partido, en gris
const banda = (sport, texto, derecha = '') => h('div', { justifyContent: 'space-between', alignItems: 'center', marginTop: 44 },
  h('div', { alignItems: 'center', gap: 16, fontSize: 30, fontWeight: 700, color: C.tinta2 }, icono(sport, 38), texto),
  derecha ? h('span', { fontSize: 28, fontWeight: 600, color: C.gris }, derecha) : null);
// sub: trozos que no se parten por dentro («5 acertadas», «2 falladas»…); tam: el de la cifra, más pequeña con tres en fila
const dato = (valor, etiqueta, color = C.tinta, sub = [], tam = 62) => h('div', { flex: 1, flexDirection: 'column', padding: '24px 28px', ...vidrio({ borderRadius: 24 }) },
  h('span', { fontSize: 24, fontWeight: 600, color: C.gris }, etiqueta),
  h('span', { fontSize: tam, fontWeight: 800, letterSpacing: -2, color, lineHeight: 1.1, marginTop: 6, whiteSpace: 'nowrap' }, valor),
  sub.length ? h('div', { flexWrap: 'wrap', fontSize: 24, fontWeight: 600, color: C.gris2, marginTop: 4 },
    ...sub.map((t, i) => h('span', { whiteSpace: 'nowrap', marginRight: 9 }, i < sub.length - 1 ? `${t} ·` : t))) : null);
const marco = (...hijos) => h('div', { position: 'relative', width: W, flexDirection: 'column', padding: '64px 64px 46px', backgroundColor: C.fondo, color: C.tinta, fontFamily: 'Inter', overflow: 'hidden' },
  luz({ width: 1500, height: 1000, left: -640, top: -600 }, 'rgba(64,200,190,0.22)'),
  luz({ width: 1200, height: 900, right: -560, top: -520 }, 'rgba(70,130,235,0.17)'),
  luz({ width: 1700, height: 900, left: -310, bottom: -620 }, 'rgba(64,200,190,0.08)'),
  ...hijos);

// Ancho y alto de una imagen en data: URI, leídos de su cabecera (PNG, JPEG o WebP); null si no se entiende
function medidas(uri) {
  const m = /^data:image\/[a-z]+;base64,(.+)$/.exec(String(uri || ''));
  if (!m) return null;
  const b = Buffer.from(m[1].slice(0, 90000), 'base64');
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const t = b.toString('latin1', 12, 16);
    if (t === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (t === 'VP8L') { const v = b.readUInt32LE(21); return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) }; }
    if (t === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return null;
      const t = b[i + 1];
      if (t >= 0xc0 && t <= 0xcf && t !== 0xc4 && t !== 0xc8 && t !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

// Pronóstico. d: { sport, liga, seleccion, cuota, stake, fiab?, jugador, partido, cuando, foto?, escudos?: [a, b], equipos?: [a, b],
// y, al pintarla (bloque.js), color?, color2?, barra?, fantasma?, ultimos?: { n, won, lado, linea } }
// La cara pequeña de una selección de combinada: la foto en un círculo, los dos escudos o, sin imagen, el icono de su deporte
function caraPequena(p) {
  const caja = { width: 150, height: 124, alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
  if (p.foto) {
    return h('div', caja, h('div', { width: 124, height: 124, borderRadius: 62, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', border: `3px solid ${C.accBorde}`, backgroundImage: tinte('50% 40%', 0.32) },
      img(p.foto, { width: 132, height: 132, objectFit: 'cover', objectPosition: 'top' })));
  }
  if (p.escudos && p.escudos.length === 2) {
    return h('div', { ...caja, gap: 10 }, img(p.escudos[0], { width: 66, height: 66, objectFit: 'contain' }), img(p.escudos[1], { width: 66, height: 66, objectFit: 'contain' }));
  }
  return h('div', caja, h('div', { width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)', border: `2px solid ${C.filo}` }, icono(p.sport, 50)));
}
// Combinada: una fila por selección con su cara, su partido y su cuota, y debajo la cuota total y el stake (desde el 14-12-2026;
// antes salía sin ninguna imagen)
function combinada(d) {
  const filas = d.piernas.map(p => h('div', { alignItems: 'center', gap: 24, padding: '22px 30px 22px 16px', marginTop: 18, ...vidrio({ borderRadius: 26 }) },
    caraPequena(p),
    h('div', { flex: 1, flexDirection: 'column' },
      p.partido ? h('span', { fontSize: 26, fontWeight: 600, color: C.gris }, p.partido) : null,
      h('span', { fontSize: 40, fontWeight: 800, letterSpacing: -1, lineHeight: 1.1, marginTop: 6 }, p.seleccion)),
    h('span', { fontSize: 44, fontWeight: 800, color: C.acc3, flexShrink: 0 }, `@${coma(p.cuota)}`)));
  return marco(
    cabecera('Pronóstico gratuito'),
    banda('mix', [`Combinada de ${d.piernas.length}`, d.liga].filter(Boolean).join(' · ')),
    h('div', { flexDirection: 'column', marginTop: 22 }, ...filas),
    h('div', { gap: 20, marginTop: 30 }, dato(coma(d.cuota), 'Cuota total', C.acc3), dato(`${stakeTxt(d.stake)} u`, 'Stake')),
    pie());
}

// La línea de la selección partida como en la tarjeta de una recomendación de la app (PickCard.tsx): «Más de 24,5» en grande y debajo
// lo que cuenta («puntos», «pts + reb»). Sale de «LeBron: más de 24,5 puntos» (la de una recomendación) o de «Puntos · LeBron James:
// Más de 24,5» (apuntada a mano). La que no es de más o menos («Gana Topuria por KO») va entera en grande
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function partesDe(sel, jugador) {
  const t = String(sel || '');
  const m = /(m[aá]s|menos)\s+de\s+(\d+(?:[.,]\d+)?)/i.exec(t);
  if (!m) return { grande: t };
  let que = t.slice(m.index + m[0].length).replace(/^[\s:·,-]+/, '').trim();
  if (!que) {
    que = t.slice(0, m.index).split(/[:·]/)[0].trim();
    if (jugador && norm(que) === norm(jugador)) que = '';
  }
  return { linea: `${/^menos/i.test(m[1]) ? 'Menos' : 'Más'} de ${m[2].replace('.', ',')}`, que: que.charAt(0).toLowerCase() + que.slice(1) };
}

// Lo de la derecha del bloque, según la forma de la foto. Las de ESPN son recortes apaisados (350 x 254, fondo transparente): grandes y
// apoyadas abajo. Las cuadradas o verticales (SofaScore da 150 x 150, ya en círculo y con un aro gris; las subidas), recortadas así salían
// con la cara enorme y descuadrada: van enteras en un círculo negro (canal.js les quita antes el fondo blanco con shared/recorte.js), un 6 % más
// grandes que él para que no asome el aro de SofaScore. Sin foto, los dos escudos
function figura(d) {
  if (d.foto) {
    const md = medidas(d.foto);
    if (!md || md.w > md.h * 1.15) {
      const alto = 318, ancho = Math.round(alto * (md ? md.w / md.h : 1.38));
      return h('div', { position: 'absolute', bottom: 0, right: 0, width: ancho, height: alto }, img(d.foto, { width: ancho, height: alto, objectFit: 'contain', objectPosition: 'bottom' }));
    }
    return h('div', { position: 'absolute', bottom: 34, right: 44, width: 250, height: 250, borderRadius: 125, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0d1117', border: '4px solid rgba(255,255,255,0.3)' },
      img(d.foto, { width: 266, height: 266, objectFit: 'cover', objectPosition: 'top' }));
  }
  if (d.escudos && d.escudos.length === 2) return h('div', { position: 'absolute', bottom: 40, right: 40, gap: 18 }, ...d.escudos.map(e => img(e, { width: 150, height: 150, objectFit: 'contain' })));
  return null;
}
// El bloque de la tarjeta de la app: el color del equipo de fondo, su escudo gigante y apagado detrás (fantasma), el nombre arriba, la
// línea en grande abajo y la cuota y el stake en su caja oscura. color: el fondo del equipo del jugador o, en una del partido, el del
// primero, y color2 el del segundo, cada uno en su mitad (como el total en la app); sin colores, un turquesa oscuro. Los pone bloque.js
const FONDO = '#173c3e';
const celda = (valor, etiqueta, tam = 54) => h('div', { flexDirection: 'column', alignItems: 'center', padding: `0 ${Math.round(tam / 2.2)}px` },
  h('span', { fontSize: tam, fontWeight: 700, lineHeight: 1 }, valor),
  h('span', { fontSize: 22, fontWeight: 500, color: C.tinta2, marginTop: 6 }, etiqueta));
function bloque(d, partes) {
  const nombre = d.foto && d.jugador ? d.jugador : d.partido;
  const sub = d.foto && d.jugador ? d.partido : '';
  // sin foto ni escudos a la derecha, la línea tiene casi todo el ancho («Gana Topuria por KO» se partía)
  const fig = figura(d);
  return h('div', { position: 'relative', marginTop: 26, height: 460, borderRadius: 28, overflow: 'hidden', backgroundColor: d.color || FONDO, border: '2px solid rgba(255,255,255,0.1)' },
    d.color2 ? h('div', { position: 'absolute', top: 0, bottom: 0, right: 0, width: '50%', backgroundColor: d.color2 }) : null,
    d.fantasma ? h('div', { position: 'absolute', top: -180, right: -240, width: 780, height: 780, opacity: 0.16 }, img(d.fantasma, { width: 780, height: 780, objectFit: 'contain' })) : null,
    fig,
    h('div', { position: 'relative', flexDirection: 'column', justifyContent: 'space-between', width: fig ? '62%' : '90%', height: '100%', padding: '34px 0 36px 40px' },
      // arriba, sin llegar a la caja de la cuota y el stake
      h('div', { flexDirection: 'column', maxWidth: 480 },
        h('span', { fontSize: 44, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1 }, nombre || ''),
        sub ? h('span', { fontSize: 28, fontWeight: 500, color: 'rgba(255,255,255,0.85)', marginTop: 6 }, sub) : null),
      partes.linea
        ? h('div', { flexDirection: 'column' },
          h('span', { fontSize: 78, fontWeight: 800, letterSpacing: -2.5, lineHeight: 1 }, partes.linea),
          partes.que ? h('span', { fontSize: 40, fontWeight: 600, lineHeight: 1.1, marginTop: 10 }, partes.que) : null)
        : h('span', { fontSize: 58, fontWeight: 800, letterSpacing: -2, lineHeight: 1.05 }, partes.grande)),
    h('div', { position: 'absolute', top: 26, right: 26, alignItems: 'center', padding: '18px 4px 16px', borderRadius: 22, backgroundColor: '#0c1016' },
      celda(coma(d.cuota), 'Cuota'),
      h('div', { width: 2, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.12)' }),
      celda(`${stakeTxt(d.stake)} u`, 'Stake')));
}
// Debajo, como en la app: «Últimos 10» (en cuántos de sus últimos partidos pasó la línea por el lado de la apuesta, sólo en las de
// jugador de baloncesto; bloque.js), del color claro de su equipo (barra), y la fiabilidad del cálculo en verde, en el sitio del valor.
// Sin la probabilidad ni el valor (decisión del 4-12-2026). null si no hay ninguna de las dos
function cifras(d) {
  const col = (titulo, valor, cuerpo, nota) => h('div', { flex: 1, flexDirection: 'column' },
    h('div', { justifyContent: 'space-between', alignItems: 'flex-end' },
      h('span', { fontSize: 28, fontWeight: 600, color: C.tinta }, titulo),
      h('span', { fontSize: 48, fontWeight: 800, letterSpacing: -1.5, lineHeight: 1 }, valor)),
    h('div', { marginTop: 20 }, cuerpo),
    h('span', { fontSize: 24, fontWeight: 500, color: C.gris, marginTop: 12 }, nota));
  const u = d.ultimos && d.ultimos.n ? d.ultimos : null;
  const fiab = d.fiab == null ? null : Math.max(0, Math.min(100, Number(d.fiab)));
  if (!u && fiab == null) return null;
  const barra = d.barra || C.acc3;
  return h('div', { gap: 56, marginTop: 20, padding: '30px 34px', ...vidrio() },
    u ? col(`Últimos ${u.n}`, `${u.won}/${u.n}`,
      h('div', { flex: 1, gap: 6 }, ...Array.from({ length: u.n }, (_, i) => h('div', { flex: 1, height: 44, borderRadius: 7, ...(i < u.won ? { backgroundColor: barra } : { border: '3px solid #535a68' }) }))),
      u.lado === 'gana' ? `${u.won} de ${u.n} ganados` : `${u.won} de ${u.n} por ${u.lado === 'over' ? 'encima' : 'debajo'} de ${coma(u.linea, u.linea % 1 ? 1 : 0)}`) : null,
    fiab == null ? null : col('Fiabilidad del cálculo', String(d.fiab),
      h('div', { flex: 1, height: 44, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.08)' }, h('div', { width: `${fiab}%`, height: 44, borderRadius: 9, backgroundColor: C.ok })), 'sobre 100'));
}

// Tenis: el cartel de la app (TennisPoster.tsx y tenis.css), la pista vista desde arriba del color de su superficie, con la red en medio y
// un jugador en cada campo, con su foto, bandera y puesto; el de la apuesta, encendido, y el otro, apagado (en una de los dos, los dos
// encendidos). En la red, la cuota y el stake. pista: { a, b: { nombre, foto?, bandera?, rank? }, elegido: 'a' | 'b' | null, ronda? }
// color: el de fuera de la pista; suelo: el de dentro (sin superficie conocida, gris azulado como en la app)
const iniciales = n => String(n || '').split(/\s+/).filter(Boolean).map(x => x[0]).filter((_, i, l) => i === 0 || i === l.length - 1).join('').toUpperCase();
function caraPista(p, apagada) {
  const md = p.foto ? medidas(p.foto) : null;
  // las de ESPN, apaisadas y sin fondo: más anchas que el círculo, con la cara arriba; las cuadradas, un 6 % más grandes (el aro de SofaScore)
  const ancho = md && md.w > md.h * 1.15 ? 260 : 192, alto = md && md.w > md.h * 1.15 ? Math.round(260 * md.h / md.w) : 192;
  return h('div', { width: 180, height: 180, borderRadius: 90, overflow: 'hidden', alignItems: md && md.w > md.h * 1.15 ? 'flex-start' : 'center', justifyContent: 'center',
    backgroundColor: '#0d1117', border: `6px solid ${apagada ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.9)'}`, opacity: apagada ? 0.55 : 1 },
  p.foto ? img(p.foto, { width: ancho, height: alto, objectFit: 'cover', objectPosition: 'top' })
    : h('span', { fontSize: 60, fontWeight: 800, color: 'rgba(255,255,255,0.7)' }, iniciales(p.nombre)));
}
function ladoPista(p, derecha, apagado) {
  const nombre = String((p.nombre || '').length > 20 && p.corto ? p.corto : p.nombre || '');
  const tam = nombre.length <= 16 ? 34 : nombre.length <= 20 ? 30 : 26;
  return h('div', { flex: 1, alignItems: 'center', gap: 16, padding: '0 30px', flexDirection: derecha ? 'row-reverse' : 'row', opacity: apagado ? 0.6 : 1 },
    p.bandera ? img(p.bandera, { width: 48, height: 32, borderRadius: 4, objectFit: 'cover' }) : null,
    h('div', { flex: 1, flexDirection: 'column', alignItems: derecha ? 'flex-end' : 'flex-start' },
      h('span', { fontSize: tam, fontWeight: 800, lineHeight: 1.1, letterSpacing: -0.5, whiteSpace: 'nowrap' }, nombre),
      p.rank ? h('span', { fontSize: 24, fontWeight: 500, color: 'rgba(255,255,255,0.75)', marginTop: 4 }, `Nº ${p.rank} del ranking`) : null));
}
function pista(d) {
  const P = d.pista, W2 = 952, H2 = 380, x0 = 40, x1 = W2 - 40, y0 = 64, y1 = H2 - 18, alto = y1 - y0;
  const ya = y0 + alto * 0.125, yb = y1 - alto * 0.125, xs = x0 + (x1 - x0) * 0.231, xt = x1 - (x1 - x0) * 0.231, ym = (y0 + y1) / 2, xm = W2 / 2;
  const linea = (a, b, c, e) => el('line', { x1: a, y1: b, x2: c, y2: e, stroke: 'rgba(255,255,255,0.42)', strokeWidth: 3 });
  const apagado = k => P.elegido && P.elegido !== k;
  return h('div', { position: 'relative', flexDirection: 'column', marginTop: 26, borderRadius: 28, overflow: 'hidden', backgroundColor: d.color || '#1f2632', border: '2px solid rgba(255,255,255,0.1)' },
    h('div', { position: 'relative', height: H2 },
      svg({ width: W2, height: H2, viewBox: `0 0 ${W2} ${H2}`, style: { position: 'absolute', top: 0, left: 0 } },
        el('rect', { x: x0, y: y0, width: x1 - x0, height: alto, fill: d.suelo || '#29313e' }),
        el('rect', { x: x0, y: y0, width: x1 - x0, height: alto, fill: 'none', stroke: 'rgba(255,255,255,0.42)', strokeWidth: 3 }),
        linea(x0, ya, x1, ya), linea(x0, yb, x1, yb), linea(xs, ya, xs, yb), linea(xt, ya, xt, yb), linea(xs, ym, xt, ym),
        linea(x0, ym, x0 + 14, ym), linea(x1 - 14, ym, x1, ym),
        el('line', { x1: xm + 5, y1: y0 - 18, x2: xm + 5, y2: y1 + 12, stroke: 'rgba(0,0,0,0.25)', strokeWidth: 9 }),
        el('line', { x1: xm, y1: y0 - 18, x2: xm, y2: y1 + 12, stroke: '#f2f2f5', strokeWidth: 6 })),
      P.ronda ? h('span', { position: 'absolute', top: 18, left: 32, fontSize: 26, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }, P.ronda) : null,
      h('div', { position: 'absolute', top: 123, left: 96 }, caraPista(P.a, apagado('a'))),
      h('div', { position: 'absolute', top: 123, right: 96 }, caraPista(P.b, apagado('b'))),
      h('div', { position: 'absolute', top: 161, left: 0, right: 0, justifyContent: 'center' },
        h('div', { alignItems: 'center', padding: '16px 4px 14px', borderRadius: 999, backgroundColor: 'rgba(16,16,21,0.92)', border: '2px solid rgba(255,255,255,0.25)' },
          celda(coma(d.cuota), 'Cuota', 46),
          h('div', { width: 2, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.14)' }),
          celda(`${stakeTxt(d.stake)} u`, 'Stake', 46)))),
    h('div', { height: 104, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.43)', borderTop: '2px solid rgba(255,255,255,0.12)' },
      ladoPista(P.a, false, apagado('a')), h('div', { width: 2, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.09)' }), ladoPista(P.b, true, apagado('b'))));
}

function pronostico(d) {
  if (d.piernas && d.piernas.length > 1) return combinada(d);
  return marco(
    cabecera('Pronóstico gratuito'),
    banda(d.sport, [NOMBRE[d.sport] || '', d.liga].filter(Boolean).join(' · '), d.cuando),
    // en tenis, con los dos jugadores, la pista y debajo la apuesta en grande
    ...(d.pista && d.pista.a && d.pista.b
      ? [pista(d), h('span', { fontSize: 66, fontWeight: 800, letterSpacing: -2.5, lineHeight: 1.05, marginTop: 34 }, d.seleccion)]
      : [bloque(d, partesDe(d.seleccion, d.jugador))]),
    cifras(d),
    pie());
}

// En minúsculas normales, como las etiquetas de la app (nada de mayúsculas)
const ESTADOS = {
  acertada: ['Acertada', C.ok, 'M20 6 9 17l-5-5'],
  fallada: ['Fallada', C.ko, 'M18 6 6 18M6 6l12 12'],
  nula: ['Nula', C.nula, 'M5 12h14'],
};
// Resultado. d: { estado: acertada|fallada|nula, sport, liga, seleccion, partido, cuota, stake, u, mes }
function resultado(d) {
  const R = ESTADOS[d.estado] || ESTADOS.nula;
  return marco(
    cabecera('Resultado'),
    banda(d.sport, [NOMBRE[d.sport] || '', d.liga].filter(Boolean).join(' · ')),
    h('div', { flexDirection: 'column', alignItems: 'center', marginTop: 80 },
      h('div', { width: 190, height: 190, borderRadius: 95, alignItems: 'center', justifyContent: 'center', border: `6px solid ${R[1]}`, backgroundColor: `${R[1]}1f` },
        svg({ width: 110, height: 110, viewBox: '0 0 24 24', fill: 'none', stroke: R[1], strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' }, el('path', { d: R[2] }))),
      h('span', { fontSize: 88, fontWeight: 800, letterSpacing: -2.5, color: R[1], marginTop: 36 }, R[0]),
      h('span', { fontSize: 150, fontWeight: 800, letterSpacing: -6, lineHeight: 1, marginTop: 6 }, d.estado === 'nula' && !d.u ? '0 u' : `${signo(d.u)} u`)),
    h('div', { flexDirection: 'column', marginTop: 60, padding: '30px 34px', ...vidrio({ borderRadius: 24 }) },
      h('span', { fontSize: 38, fontWeight: 800, letterSpacing: -0.8 }, d.seleccion),
      h('span', { fontSize: 28, fontWeight: 600, color: C.gris, marginTop: 10 }, [d.partido, `@${coma(d.cuota)}`, `${stakeTxt(d.stake)} u`].filter(Boolean).join(' · '))),
    d.mes ? h('span', { fontSize: 30, fontWeight: 600, color: C.tinta2, marginTop: 34, textAlign: 'center', justifyContent: 'center' }, d.mes) : null,
    pie());
}

// Resumen. d: { periodo, titulo, r (estadisticas.resumen) }
function resumen(d) {
  const r = d.r;
  const colU = r.u >= 0 ? C.ok : C.ko;
  // la gráfica va dentro de una caja de cristal: 952 de ancho menos su relleno y su filo
  const GW = 880, GH = 300, n = Math.max(1, r.curva.length - 1);
  const lo = Math.min(0, ...r.curva), hi = Math.max(0.5, ...r.curva);
  const px = i => (i / n) * GW, py = v => GH - ((v - lo) / (hi - lo)) * (GH - 20) - 10;
  const puntos = r.curva.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
  return marco(
    cabecera(null),
    h('span', { fontSize: 30, fontWeight: 700, color: C.acc3, marginTop: 44 }, d.periodo),
    h('span', { fontSize: 76, fontWeight: 800, letterSpacing: -2.5, lineHeight: 1.05, marginTop: 10 }, d.titulo),
    h('span', { fontSize: 170, fontWeight: 800, letterSpacing: -7, lineHeight: 1, marginTop: 26, color: colU }, `${signo(r.u)} u`),
    // la cifra y el % con un espacio que no se parte: «−35,0» y «%» salían en dos líneas
    h('div', { gap: 20, marginTop: 30 },
      dato(`${signo(r.yield, 1)}\u00a0%`, 'Yield', C.tinta, [], 52),
      dato(`${coma(r.acierto, 1)}\u00a0%`, 'Acierto', C.tinta, [], 52),
      dato(String(r.picks), 'Pronósticos', C.tinta, [
        `${r.ganadas} acertada${r.ganadas === 1 ? '' : 's'}`, `${r.perdidas} fallada${r.perdidas === 1 ? '' : 's'}`,
        r.nulas ? `${r.nulas} nula${r.nulas > 1 ? 's' : ''}` : null,
      ].filter(Boolean), 52)),
    h('div', { flexDirection: 'column', marginTop: 20, padding: '28px 34px 30px', ...vidrio() },
      h('span', { fontSize: 24, fontWeight: 600, color: C.gris }, 'Unidades, pronóstico a pronóstico'),
      svg({ width: GW, height: GH, viewBox: `0 0 ${GW} ${GH}`, style: { marginTop: 24 } },
        el('defs', { children: el('linearGradient', { id: 'relleno', x1: 0, y1: 0, x2: 0, y2: 1, children: [el('stop', { offset: 0, stopColor: colU, stopOpacity: 0.28 }), el('stop', { offset: 1, stopColor: colU, stopOpacity: 0.02 })] }) }),
        el('line', { x1: 0, x2: GW, y1: py(0), y2: py(0), stroke: 'rgba(255,255,255,0.16)', strokeWidth: 2, strokeDasharray: '8 8' }),
        el('polygon', { points: `0,${py(0).toFixed(1)} ${puntos} ${GW},${py(0).toFixed(1)}`, fill: 'url(#relleno)' }),
        el('polyline', { points: puntos, fill: 'none', stroke: colU, strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' }))),
    pie());
}

const TIPOS = { pronostico, resultado, resumen };

// satori es un módulo ESM: se carga una vez con import() desde este CommonJS
let satoriP = null;
async function render(tipo, datos) {
  const f = TIPOS[tipo];
  if (!f) throw new Error(`Tarjeta desconocida: ${tipo}`);
  satoriP = satoriP || import('satori').then(m => m.default);
  const satori = await satoriP;
  const svgTxt = await satori(f(datos), { width: W, fonts: cargarFuentes() });
  return new Resvg(svgTxt, { fitTo: { mode: 'width', value: W } }).render().asPng();
}

module.exports = { render, W, partesDe };
