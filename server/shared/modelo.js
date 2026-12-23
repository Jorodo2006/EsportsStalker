// Carga los modelos de src/lib (TypeScript) en un servicio, sin compilar: Node quita los tipos al leerlos (desde la 22.18). Así el modelo
// de baloncesto está escrito una sola vez y el servidor y el navegador dan la misma probabilidad. En la imagen de Docker, src/lib se
// copia en /app/modelo (server/Dockerfile, additional_contexts de docker-compose.yml); en el repo y en las pruebas, está en src/lib.
// Sólo vale para ficheros que no usen el alias @/ ni nada de React o del navegador: son los que siguen a basket-day.ts
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { registerHooks } = require('module');

const DIR = [path.join(__dirname, '../modelo'), path.join(__dirname, '../../src/lib')].find(d => fs.existsSync(path.join(d, 'basket-day.ts')));
const ROOT = DIR && pathToFileURL(DIR + path.sep).href;

// Los ficheros se importan entre sí sin extensión ('./basket-model'), como los entiende Vite
if (ROOT) registerHooks({
  resolve(spec, ctx, next) {
    // El formato se dice aquí: sin él, Node lo adivina leyendo el fichero dos veces y avisa por la consola
    if (spec.startsWith(ROOT)) return { url: spec, format: 'module-typescript', shortCircuit: true };
    if (ctx.parentURL?.startsWith(ROOT) && /^\.\/[\w-]+$/.test(spec)) return { url: `${ROOT}${spec.slice(2)}.ts`, format: 'module-typescript', shortCircuit: true };
    return next(spec, ctx);
  }
});

async function modelo(name) {
  if (!DIR) throw new Error('No encuentro los modelos (src/lib): la imagen se tiene que construir con docker compose');
  return import(`${ROOT}${name}.ts`);
}

module.exports = { modelo };
