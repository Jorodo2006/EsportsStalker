// Marcador «Fotos de SofaScore» (sólo administradores; panel en src/components/SofascorePanel.tsx). Se pulsa en una página de SofaScore
// abierta en el navegador del administrador: el ranking ATP o WTA, la plantilla de un equipo de fútbol, un partido, una cartelera o un
// ranking de MMA. Recoge de esa página los enlaces de los tenistas (/tennis/player/<nombre>/<número>), futbolistas (/football/player/…)
// y luchadores (/mma/fighter/…) y los copia para pegarlos en la app, con la dirección y el título de la página (en fútbol dicen de qué
// equipo es). No pide nada a SofaScore ni a Sharpex: sólo lee lo que ya está en pantalla (lo que no se ha cargado no sale: se baja por
// la página o se pulsa «ver más» antes). Si en el enlace se ve su foto, apunta si es de «player» o de «team», que en SofaScore son
// números distintos: el servidor la pide con ese (server/shared/sofascore.js)
const CODE = `(()=>{
const T={sofascore:/\\/tennis\\/player\\/([a-z0-9-]+)\\/(\\d{1,10})/i,futbol:/\\/football\\/player\\/([a-z0-9-]+)\\/(\\d{1,10})/i,mma:/\\/mma\\/fighter\\/([a-z0-9-]+)\\/(\\d{1,10})/i};
const out={};
const n={};
for(const k in T){out[k]=new Map();}
for(const a of document.querySelectorAll('a[href*="/player/"],a[href*="/fighter/"]')){
const h=a.getAttribute('href')||'';
for(const k in T){
const m=h.match(T[k]);
if(!m)continue;
const t=(a.textContent||'').replace(/\\s+/g,' ').trim();
const name=/^[^\\d]{3,60}$/.test(t)?t:'';
let img='';
for(const i of a.querySelectorAll('img')){const s=(i.getAttribute('src')||'').match(/\\/api\\/v1\\/(player|team)\\/(\\d{1,10})\\/image/);if(s&&s[2]===m[2]){img=s[1];break;}}
const prev=out[k].get(m[2]);
if(!prev)out[k].set(m[2],{id:m[2],slug:m[1].toLowerCase(),name,img});
else{if(!prev.name&&name)prev.name=name;if(!prev.img&&img)prev.img=img;}
break;
}
}
const j={pagina:{url:location.pathname,titulo:document.title,h1:((document.querySelector('h1')||{}).textContent||'').replace(/\\s+/g,' ').trim()}};
const txt=[];
const nombres={sofascore:'tenistas',futbol:'futbolistas',mma:'luchadores'};
for(const k in T){n[k]=out[k].size;if(n[k]){j[k]=[...out[k].values()];txt.push(n[k]+' '+nombres[k]);}}
if(!txt.length){alert('En esta página no hay jugadores de SofaScore. Abre el ranking ATP o WTA, la plantilla de un equipo de fútbol o una cartelera de MMA (y baja para que se carguen) y vuelve a pulsarlo.');return;}
const s=JSON.stringify(j);
const ok=()=>alert(txt.join(', ')+' copiados. Pégalos en Sharpex, en Fotos de SofaScore (Jugadores de tenis, Clasificación de fútbol o Luchadores de MMA).');
const copy=()=>{const e=document.createElement('textarea');e.value=s;document.body.appendChild(e);e.select();document.execCommand('copy');e.remove();ok();};
if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(s).then(ok,copy);else copy();
})()`;

export const SOFASCORE_MARCADOR = `javascript:${encodeURIComponent(CODE.replace(/\n/g, ''))}`;

export type SofaSport = 'tennis' | 'football' | 'mma';

const CLAVES: [string, SofaSport][] = [['sofascore', 'tennis'], ['futbol', 'football'], ['mma', 'mma']];
const ENLACES: [RegExp, SofaSport][] = [
  [/sofascore\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?tennis\/player\/[a-z0-9-]+\/\d{1,10}/i, 'tennis'],
  [/sofascore\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?football\/player\/[a-z0-9-]+\/\d{1,10}/i, 'football'],
  [/sofascore\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?mma\/fighter\/[a-z0-9-]+\/\d{1,10}/i, 'mma']
];

// De qué deportes es lo pegado: las listas del marcador que traen alguno o, si son enlaces sueltos, los de cada enlace. Cada deporte
// se importa en su servicio con lo mismo pegado (cada uno lee sólo lo suyo)
export function deportesDe(texto: string): SofaSport[] {
  const s = texto.trim();
  if (!s) return [];
  try {
    const j = JSON.parse(s) as unknown;
    if (Array.isArray(j)) return j.length ? ['tennis'] : [];
    if (j && typeof j === 'object') {
      const o = j as Record<string, unknown>;
      return CLAVES.filter(([k]) => Array.isArray(o[k]) && (o[k] as unknown[]).length > 0).map(([, d]) => d);
    }
    return [];
  } catch {
    const urls = s.match(/https?:\/\/\S+/g) || [];
    return ENLACES.filter(([re]) => urls.some(u => re.test(u))).map(([, d]) => d);
  }
}
