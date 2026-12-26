import { crearApp } from './app.js';
import { leerConfig } from './config/entorno.js';
import { crearDb } from './config/baseDatos.js';

let config;
try { config = leerConfig(); } catch (e) { console.error(e.message); process.exit(1); }

const db = crearDb(config);
const limpiar = () => db.app.query('SELECT limpiar_vencidos()').catch((e) => console.error('No se pudo limpiar:', e.message));
const servidor = crearApp({ config, db }).listen(config.PUERTO, config.HOST, (e) => {
  if (e) { console.error('No se pudo iniciar:', e.message); process.exit(1); }
  console.log(`API lista en http://${config.HOST}:${config.PUERTO}`);
  limpiar();
});
servidor.requestTimeout = 30_000;
const reloj = setInterval(limpiar, 60 * 60 * 1000);

for (const senal of ['SIGTERM', 'SIGINT']) process.once(senal, () => {
  clearInterval(reloj);
  servidor.close(async () => { await db.cerrar(); process.exit(0); });
  setTimeout(() => process.exit(1), 10_000).unref();
});
