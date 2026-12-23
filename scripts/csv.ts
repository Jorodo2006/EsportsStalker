// Lee el CSV de Administración → Acierto del modelo → «Descargar» (exportCsv de server/services/bets/predictions.js): una fila por
// línea, con los números como números y lo vacío como null
const NUM = new Set(['price', 'first_price', 'close_price', 'p', 'p_model', 'p_market', 'ev', 'rel']);
export function readCsv(text: string): Record<string, any>[] {
  const rows: string[][] = [[]];
  let cur = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else cur += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1)!.push(cur); cur = ''; }
    else if (c === '\n') { rows.at(-1)!.push(cur); cur = ''; rows.push([]); }
    else if (c !== '\r') cur += c;
  }
  if (cur || rows.at(-1)!.length) rows.at(-1)!.push(cur); else rows.pop();
  const head = rows.shift() ?? [];
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] === '' || r[i] == null ? null : NUM.has(h) ? Number(r[i]) : r[i]])));
}
