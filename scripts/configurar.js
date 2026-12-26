// Crea .env (lo que usa la API) y .env.admin (dueño de la base; solo para los comandos).
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
if (existsSync('.env') || existsSync('.env.admin')) { console.error('Ya existe .env o .env.admin; no se cambió nada.'); process.exit(1); }

const rl = createInterface({ input: process.stdin, output: process.stdout });
const lineas = rl[Symbol.asyncIterator]();
const preguntar = async (t) => { process.stdout.write(t); return ((await lineas.next()).value ?? '').trim(); };
const terminar = (m) => { console.error(m); process.exit(1); };

const cofre = await preguntar('Clave del cofre (6 números): ');
if (!/^\d{6}$/.test(cofre)) terminar('La clave debe tener 6 números.');
const direccion = (await preguntar('Dirección pública (Enter si es tu computadora): ')).replace(/\/$/, '');
if (direccion && !/^https:\/\/[^/\s]+$/.test(direccion)) terminar('Debe ser como https://equipo.red.ts.net:10000');
rl.close();

const azar = () => randomBytes(32).toString('hex');
const guardar = (archivo, datos) => writeFileSync(archivo, `${Object.entries(datos).map(([k, v]) => `${k}=${v}`).join('\n')}\n`, { mode: 0o600, flag: 'wx' });
guardar('.env', {
  NODE_ENV: direccion ? 'production' : 'development', HOST: '127.0.0.1', PUERTO: 3100,
  DB_HOST: '127.0.0.1', DB_PUERTO: 5433, DB_NOMBRE: 'aniversario', DB_APP_CLAVE: azar(), DB_LECTURA_CLAVE: azar(),
  SECRETO_HMAC: azar(), CLAVE_COFRE: cofre,
  ORIGENES_PERMITIDOS: direccion || 'http://localhost:5173', COOKIE_SEGURA: Boolean(direccion), PROXIES_CONFIABLES: direccion ? 1 : 0,
  CARPETA_ALMACEN: './almacen', CARPETA_WEB: direccion ? '../frontend/dist' : '',
});
guardar('.env.admin', { DB_DUENIO_USUARIO: 'aniversario_duenio', DB_DUENIO_CLAVE: azar() });
console.log('Listo: .env y .env.admin creados.');
