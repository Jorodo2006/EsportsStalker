// Tarjetas del canal (PNG 1080 x 1350) sin navegador: satori pasa el árbol de elementos a SVG y resvg lo pasa a PNG.
// El diseño es el de la guía de marca (CODEVIA-BRANDING/sharpex/telegram/plantillas/tarjetas.html), ya maquetado sólo con
// flexbox porque satori no entiende grid ni variables CSS. Las imágenes (foto del jugador, escudos) llegan ya como data: URI:
// las descarga canal.js de los servidores permitidos, nunca satori por su cuenta.
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

// Ancho fijo y alto según lo que lleve cada una (satori lo calcula): con 1350 fijos (4:5), una apuesta sin foto ni barra dejaba
// un hueco vacío abajo
const W = 1080;
const C = {
  fondo: '#121215', panel: '#18181c', borde: '#2a2a30', tinta: '#f4f4f6', tinta2: '#d0d0d6', gris: '#94949d', gris2: '#76767f',
  teal: '#41cab7', ok: '#5cc78a', ko: '#e5776f', nula: '#b3b3bb',
  deporte: { basket: '#dc7d41', tennis: '#67ad53', football: '#5f84cc', mma: '#bf5a5a', lol: '#3aa894', mix: '#41cab7' },
};
const NOMBRE = { basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', lol: 'League of Legends', mix: 'Combinada' };
const MARCA = 'M124.61 459.35C143.87 465.26 163.64 469.92 182.69 476.52C268.29 506.15 351.62 543.4 435.42 577.7C462.02 588.59 488.49 599.85 515.13 610.64C538.21 620 562.24 628.57 583.62 641.19C545.66 655.75 506.3 667.08 467.86 680.43C421.22 696.64 375.22 715.04 329.68 734.11C348.74 759.78 371.32 782.88 393.24 806.21C420.32 835.03 447.37 863.79 475.51 891.59C608.18 1022.7 750.45 1143.28 896.43 1259.24C952.15 1303.5 1008.44 1346.93 1066.25 1388.44C1087.57 1403.74 1107.92 1420.17 1130.34 1433.84C1097.8 1362.78 1063.6 1292.71 1040.13 1217.95C956.48 951.47 1001.17 702.04 1133.58 460.15C1158.96 413.8 1188.34 369.91 1217 325.57C1258.63 261.19 1353.68 112.65 1317.29 34.39C1309.85 18.4 1298.04 7.01 1280.94 2.15C1268.5 -1.39 1255.91 -0.31 1243.69 3.53C1207.22 15.02 1172.82 36.05 1137.55 50.89C1069.99 79.3 999.91 101.13 928.47 117.49C689.73 172.18 433.6 151.09 206.72 58.25C176.18 45.76 91.07 1.27 63.73 3.94C-92.32 19.19 81.86 392.38 124.61 459.35Z';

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

const marca = (alto = 46) => h('div', { alignItems: 'center', gap: 14 },
  svg({ width: alto * 0.925, height: alto, viewBox: '0 0 1325.6 1433.84' }, el('path', { fill: C.teal, d: MARCA })),
  h('span', { fontWeight: 800, fontSize: alto * 0.86, letterSpacing: -1 }, 'Sharpex'));
// Desde el 4-12-2026 todas las tarjetas van iguales: sin el sello «Modelo / Equipo Sharpex», sin la casa y sin la probabilidad
const cabecera = () => h('div', { justifyContent: 'space-between', alignItems: 'center' }, marca());
const pie = () => h('div', { marginTop: 56, justifyContent: 'space-between', fontSize: 24, fontWeight: 500, color: C.gris2 },
  h('span', {}, 'sharpex.codeviaesp.com'), h('span', {}, '+18 · Juega con responsabilidad · juegoseguro.es'));
const banda = (sport, texto) => h('div', { alignItems: 'center', gap: 14, marginTop: 44, fontSize: 30, fontWeight: 700, color: C.deporte[sport] || C.teal },
  h('div', { width: 18, height: 18, borderRadius: 9, background: C.deporte[sport] || C.teal }), texto);
const dato = (valor, etiqueta, color = C.tinta, sub = '') => h('div', {
  flex: 1, flexDirection: 'column', padding: '24px 26px', borderRadius: 22, background: C.panel, border: `2px solid ${C.borde}`,
},
h('span', { fontSize: 24, fontWeight: 600, color: C.gris }, etiqueta),
h('span', { fontSize: 62, fontWeight: 800, letterSpacing: -2, color, lineHeight: 1.1, marginTop: 6 }, valor),
sub ? h('span', { fontSize: 24, fontWeight: 600, color: C.gris2, marginTop: 4 }, sub) : null);
const marco = (...hijos) => h('div', { width: W, flexDirection: 'column', padding: '64px 64px 46px', background: C.fondo, color: C.tinta, fontFamily: 'Inter' }, ...hijos);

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

// La foto del jugador según su forma. Las de ESPN son recortes apaisados (350 x 254, fondo transparente): de pie sobre el
// degradado. Las cuadradas o verticales (SofaScore da 150 x 150, ya en círculo y con un aro gris; las subidas) se ampliaban a
// 420 de ancho y se cortaban por arriba: la cara salía enorme y descuadrada. Esas van enteras en un círculo, un 6 % más grandes
// que él para que no asome el aro de SofaScore
function retrato(src, col) {
  const caja = { width: 380, height: 330, borderRadius: 28, overflow: 'hidden', justifyContent: 'center', border: `2px solid ${C.borde}`, backgroundColor: C.panel };
  const md = medidas(src);
  if (!md || md.w > md.h * 1.15) {
    return h('div', { ...caja, alignItems: 'flex-end', background: `radial-gradient(circle at 50% 70%, ${col}66, ${col}10 70%)` },
      img(src, { width: 420, height: 305, objectFit: 'cover', objectPosition: 'top' }));
  }
  return h('div', { ...caja, alignItems: 'center', background: `radial-gradient(circle at 50% 50%, ${col}55, ${col}0d 70%)` },
    h('div', { width: 280, height: 280, borderRadius: 140, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', border: `3px solid ${col}99` },
      img(src, { width: 298, height: 298, objectFit: 'cover', objectPosition: 'top' })));
}

// Pronóstico. d: { sport, liga, seleccion, cuota, stake, fiab?, jugador, partido, cuando, foto?, escudos?: [a, b], equipos?: [a, b] }
// La cara pequeña de una selección de combinada: la foto en un círculo, los dos escudos o, sin imagen, el punto de su deporte
function caraPequena(p, col) {
  const caja = { width: 150, height: 124, alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
  if (p.foto) {
    return h('div', caja, h('div', { width: 124, height: 124, borderRadius: 62, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', border: `3px solid ${col}99`, background: `radial-gradient(circle at 50% 40%, ${col}55, ${col}10 75%)` },
      img(p.foto, { width: 132, height: 132, objectFit: 'cover', objectPosition: 'top' })));
  }
  if (p.escudos && p.escudos.length === 2) {
    return h('div', { ...caja, gap: 10 }, img(p.escudos[0], { width: 66, height: 66, objectFit: 'contain' }), img(p.escudos[1], { width: 66, height: 66, objectFit: 'contain' }));
  }
  return h('div', caja, h('div', { width: 34, height: 34, borderRadius: 17, background: col }));
}
// Combinada: una fila por selección con su cara, su partido y su cuota, y debajo la cuota total y el stake (desde el 14-12-2026;
// antes salía sin ninguna imagen)
function combinada(d) {
  const filas = d.piernas.map(p => {
    const col = C.deporte[p.sport] || C.teal;
    return h('div', { alignItems: 'center', gap: 24, padding: '22px 30px 22px 16px', borderRadius: 26, border: `2px solid ${C.borde}`, backgroundColor: C.panel, marginTop: 18 },
      caraPequena(p, col),
      h('div', { flex: 1, flexDirection: 'column' },
        p.partido ? h('span', { fontSize: 26, fontWeight: 600, color: C.gris }, p.partido) : null,
        h('span', { fontSize: 40, fontWeight: 800, letterSpacing: -1, lineHeight: 1.1, marginTop: 6 }, p.seleccion)),
      h('span', { fontSize: 44, fontWeight: 800, color: col, flexShrink: 0 }, `@${coma(p.cuota)}`));
  });
  return marco(
    cabecera(),
    banda('mix', ['Pronóstico gratuito', `Combinada de ${d.piernas.length}`, d.liga].filter(Boolean).join(' · ')),
    h('div', { flexDirection: 'column', marginTop: 22 }, ...filas),
    h('div', { gap: 20, marginTop: 30 }, dato(coma(d.cuota), 'Cuota total'), dato(`${stakeTxt(d.stake)} u`, 'Stake')),
    pie());
}

function pronostico(d) {
  if (d.piernas && d.piernas.length > 1) return combinada(d);
  const col = C.deporte[d.sport] || C.teal;
  let heroe;
  if (d.foto) {
    heroe = h('div', { gap: 40, alignItems: 'flex-end', marginTop: 30 },
      retrato(d.foto, col),
      h('div', { flexDirection: 'column', flex: 1, paddingBottom: 10 },
        h('span', { fontSize: 58, fontWeight: 800, letterSpacing: -2, lineHeight: 1.05 }, d.jugador || ''),
        // los dos escudos juntos delante del partido: con uno a cada lado, un nombre largo que se parte deja el segundo suelto
        h('div', { alignItems: 'center', gap: 12, marginTop: 22 },
          d.escudos && d.escudos[0] ? img(d.escudos[0], { width: 52, height: 52 }) : null,
          d.escudos && d.escudos[1] ? img(d.escudos[1], { width: 52, height: 52 }) : null,
          h('span', { flex: 1, fontSize: 30, fontWeight: 600, color: C.tinta2, marginLeft: 6 }, d.partido || '')),
        d.cuando ? h('span', { fontSize: 28, fontWeight: 600, color: C.gris, marginTop: 12 }, d.cuando) : null));
  } else if (d.escudos && d.escudos.length === 2) {
    // Dos columnas iguales y el «vs» estrecho en medio; la fecha va debajo, a lo ancho. Con la fecha en la columna del medio, ésta
    // se ensanchaba y empujaba el segundo escudo fuera del recuadro. Arriba alineados: un nombre en dos líneas no los desnivela
    const lado = (src, nombre) => h('div', { flex: 1, flexDirection: 'column', alignItems: 'center' },
      img(src, { width: 200, height: 200, objectFit: 'contain' }), h('span', { fontSize: 34, fontWeight: 700, marginTop: 18, textAlign: 'center', justifyContent: 'center' }, nombre || ''));
    heroe = h('div', { flexDirection: 'column', marginTop: 40, padding: '40px 36px 34px', borderRadius: 28, border: `2px solid ${C.borde}`, background: `radial-gradient(circle at 50% 40%, ${col}40, ${col}08 75%)`, backgroundColor: C.panel },
      h('div', { alignItems: 'flex-start' },
        lado(d.escudos[0], d.equipos && d.equipos[0]),
        h('div', { width: 110, height: 200, alignItems: 'center', justifyContent: 'center' }, h('span', { fontSize: 38, fontWeight: 800, color: C.gris }, 'vs')),
        lado(d.escudos[1], d.equipos && d.equipos[1])),
      d.cuando ? h('span', { fontSize: 28, fontWeight: 600, color: C.gris, marginTop: 24, justifyContent: 'center' }, d.cuando) : null);
  } else {
    // sin foto ni escudos (una apuesta a mano sin partido enlazado): el partido en grande
    heroe = h('div', { flexDirection: 'column', marginTop: 40, padding: '40px 44px', borderRadius: 28, border: `2px solid ${C.borde}`, background: `radial-gradient(circle at 50% 50%, ${col}40, ${col}08 75%)`, backgroundColor: C.panel },
      h('span', { fontSize: 46, fontWeight: 800, letterSpacing: -1.5 }, d.partido || ''),
      d.cuando ? h('span', { fontSize: 28, fontWeight: 600, color: C.gris, marginTop: 12 }, d.cuando) : null);
  }
  const grande = !d.foto;
  return marco(
    cabecera(),
    banda(d.sport, ['Pronóstico gratuito', NOMBRE[d.sport] || '', d.liga].filter(Boolean).join(' · ')),
    heroe,
    h('span', { fontSize: grande ? 76 : 66, fontWeight: 800, letterSpacing: -2.5, lineHeight: 1.05, marginTop: grande ? 50 : 40 }, d.seleccion),
    h('div', { gap: 20, marginTop: 30 },
      dato(coma(d.cuota), 'Cuota'),
      dato(`${stakeTxt(d.stake)} u`, 'Stake')),
    // La fiabilidad del cálculo de la app, si la apuesta salió de una recomendación (sin la probabilidad ni el porqué)
    d.fiab != null ? h('div', { alignItems: 'center', gap: 24, marginTop: 30, fontSize: 26, fontWeight: 600, color: C.gris },
      h('span', {}, 'Fiabilidad del cálculo'),
      h('div', { flex: 1, height: 14, borderRadius: 7, background: C.borde },
        h('div', { width: `${Math.max(0, Math.min(100, d.fiab))}%`, height: 14, borderRadius: 7, background: C.ok })),
      h('span', { color: C.tinta, fontWeight: 800 }, `${d.fiab}/100`)) : null,
    pie());
}

const ESTADOS = {
  acertada: ['ACERTADA', C.ok, 'M20 6 9 17l-5-5'],
  fallada: ['FALLADA', C.ko, 'M18 6 6 18M6 6l12 12'],
  nula: ['NULA', C.nula, 'M5 12h14'],
};
// Resultado. d: { estado: acertada|fallada|nula, sport, liga, seleccion, partido, cuota, stake, u, mes }
function resultado(d) {
  const R = ESTADOS[d.estado] || ESTADOS.nula;
  return marco(
    cabecera(),
    banda(d.sport, [NOMBRE[d.sport] || '', d.liga].filter(Boolean).join(' · ')),
    h('div', { flexDirection: 'column', alignItems: 'center', marginTop: 90 },
      h('div', { width: 190, height: 190, borderRadius: 95, alignItems: 'center', justifyContent: 'center', border: `6px solid ${R[1]}`, background: `${R[1]}1f` },
        svg({ width: 110, height: 110, viewBox: '0 0 24 24', fill: 'none', stroke: R[1], strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' }, el('path', { d: R[2] }))),
      h('span', { fontSize: 92, fontWeight: 800, letterSpacing: -2.5, color: R[1], marginTop: 40 }, R[0]),
      h('span', { fontSize: 150, fontWeight: 800, letterSpacing: -6, lineHeight: 1, marginTop: 10 }, d.estado === 'nula' && !d.u ? '0 u' : `${signo(d.u)} u`)),
    h('div', { flexDirection: 'column', marginTop: 60, padding: '30px 34px', borderRadius: 24, background: C.panel, border: `2px solid ${C.borde}` },
      h('span', { fontSize: 38, fontWeight: 800, letterSpacing: -0.8 }, d.seleccion),
      h('span', { fontSize: 28, fontWeight: 600, color: C.gris, marginTop: 10 }, [d.partido, `@${coma(d.cuota)}`, `${stakeTxt(d.stake)} u`].filter(Boolean).join(' · '))),
    d.mes ? h('span', { fontSize: 30, fontWeight: 600, color: C.tinta2, marginTop: 34, textAlign: 'center', justifyContent: 'center' }, d.mes) : null,
    pie());
}

// Resumen. d: { periodo, titulo, r (estadisticas.resumen) }
function resumen(d) {
  const r = d.r;
  const colU = r.u >= 0 ? C.ok : C.ko;
  const GW = 952, GH = 340, n = Math.max(1, r.curva.length - 1);
  const lo = Math.min(0, ...r.curva), hi = Math.max(0.5, ...r.curva);
  const px = i => (i / n) * GW, py = v => GH - ((v - lo) / (hi - lo)) * (GH - 20) - 10;
  const puntos = r.curva.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
  return marco(
    cabecera(),
    h('span', { fontSize: 30, fontWeight: 700, color: C.teal, marginTop: 44 }, d.periodo),
    h('span', { fontSize: 76, fontWeight: 800, letterSpacing: -2.5, lineHeight: 1.05, marginTop: 10 }, d.titulo),
    h('span', { fontSize: 170, fontWeight: 800, letterSpacing: -7, lineHeight: 1, marginTop: 26, color: colU }, `${signo(r.u)} u`),
    h('div', { gap: 20, marginTop: 30 },
      dato(`${signo(r.yield, 1)} %`, 'Yield'),
      dato(`${coma(r.acierto, 1)} %`, 'Acierto'),
      dato(String(r.picks), 'Pronósticos', C.tinta, `${r.ganadas} acertada${r.ganadas === 1 ? '' : 's'} · ${r.perdidas} fallada${r.perdidas === 1 ? '' : 's'}${r.nulas ? ` · ${r.nulas} nula${r.nulas > 1 ? 's' : ''}` : ''}`)),
    svg({ width: GW, height: GH, viewBox: `0 0 ${GW} ${GH}`, style: { marginTop: 60 } },
      el('line', { x1: 0, x2: GW, y1: py(0), y2: py(0), stroke: C.borde, strokeWidth: 2, strokeDasharray: '8 8' }),
      el('polygon', { points: `0,${py(0).toFixed(1)} ${puntos} ${GW},${py(0).toFixed(1)}`, fill: colU, fillOpacity: 0.14 }),
      el('polyline', { points: puntos, fill: 'none', stroke: colU, strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' })),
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

module.exports = { render, W };
