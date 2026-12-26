import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Las rutas relativas parten de la carpeta backend, sin importar desde dónde se arranque
const raiz = fileURLToPath(new URL('../../', import.meta.url));
const carpeta = z.string().transform((t) => resolve(raiz, t));

const secreto = z.string().min(32, 'debe tener al menos 32 caracteres');
const esquema = z.object({
  NODE_ENV: z.string().default('development'),
  HOST: z.string().default('127.0.0.1'),
  PUERTO: z.coerce.number().int().default(3100),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PUERTO: z.coerce.number().int().default(5433),
  DB_NOMBRE: z.string().default('aniversario'),
  DB_APP_CLAVE: secreto,
  DB_LECTURA_CLAVE: secreto,
  SECRETO_HMAC: secreto,
  CLAVE_COFRE: z.string().regex(/^\d{6}$/, 'debe tener 6 números'),
  ORIGENES_PERMITIDOS: z.string().transform((t) => t.split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean)).pipe(z.array(z.url()).min(1)),
  COOKIE_SEGURA: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  PROXIES_CONFIABLES: z.coerce.number().int().min(0).max(5).default(1),
  CARPETA_ALMACEN: carpeta.default(resolve(raiz, 'almacen')),
  // Opcionales: sin ellas la página funciona igual, solo que sin el botón de Google
  GOOGLE_CLIENTE_ID: z.string().trim().default(''),
  GOOGLE_CLIENTE_SECRETO: z.string().trim().default(''),
}).refine((c) => Boolean(c.GOOGLE_CLIENTE_ID) === Boolean(c.GOOGLE_CLIENTE_SECRETO), { path: ['GOOGLE_CLIENTE_ID'], message: 'escribe también GOOGLE_CLIENTE_SECRETO, o deja vacías las dos' });

/** Lee y valida las variables de entorno. Si falta algo, la API no arranca. */
export function leerConfig(entorno = process.env) {
  const r = esquema.safeParse(entorno);
  if (!r.success) {
    // Se nombra la variable, nunca su valor
    const faltas = r.error.issues.map((i) => `  - ${i.path[0]}: ${i.message}`).join('\n');
    throw new Error(`Configuración incompleta. Revisa el archivo .env:\n${faltas}`);
  }
  return Object.freeze(r.data);
}

export const REGLAS = Object.freeze({
  sesionMs: 7 * 24 * 60 * 60 * 1000,
  visitaMinutos: 30,
  ventanaSegundos: 15 * 60,
  // Intentos permitidos por ventana
  loginPorCuentaYRed: 5,
  loginPorRed: 30,
  loginPorCuenta: 60,
  registroPorRed: 10,
  googlePorRed: 30,
  cofrePorUsuario: 10,
});
