// Marcador «Fotos de SofaScore» (Tenis → Jugadores, sólo administradores; server/services/tennis/sofascore.js). Se pulsa en una página
// de SofaScore abierta en el navegador del administrador (el ranking ATP o WTA, un torneo…): recoge de esa página los enlaces de los
// jugadores de tenis (/tennis/player/<nombre>/<número>) y los copia para pegarlos en la app. No pide nada a SofaScore ni a Sharpex:
// sólo lee lo que ya está en pantalla (lo que no se ha cargado no sale: se baja por la página o se pulsa «ver más» antes)
const CODE = `(()=>{
const seen=new Map();
for(const a of document.querySelectorAll('a[href*="/tennis/player/"]')){
const m=(a.getAttribute('href')||'').match(/\\/tennis\\/player\\/([a-z0-9-]+)\\/(\\d{1,10})/i);
if(!m)continue;
const t=(a.textContent||'').replace(/\\s+/g,' ').trim();
const name=/^[^\\d]{3,60}$/.test(t)?t:'';
const prev=seen.get(m[2]);
if(!prev||(!prev.name&&name))seen.set(m[2],{id:m[2],slug:m[1].toLowerCase(),name});
}
if(!seen.size){alert('En esta página no hay jugadores de tenis de SofaScore. Abre el ranking ATP o WTA (y baja para que se carguen) y vuelve a pulsarlo.');return;}
const out=JSON.stringify({sofascore:[...seen.values()]});
const ok=()=>alert(seen.size+' jugadores copiados. Pégalos en Sharpex: Tenis, Jugadores, Fotos de SofaScore.');
const copy=()=>{const t=document.createElement('textarea');t.value=out;document.body.appendChild(t);t.select();document.execCommand('copy');t.remove();ok();};
if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(out).then(ok,copy);else copy();
})()`;

export const SOFASCORE_MARCADOR = `javascript:${encodeURIComponent(CODE.replace(/\n/g, ''))}`;
