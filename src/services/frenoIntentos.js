import { ErrorHttp } from '../utils/ErrorHttp.js';
import { REGLAS } from '../config/entorno.js';
import { huella } from '../utils/cifrado.js';

/**
 * Suma un intento ANTES de revisar la contraseña. Es una sola instrucción atómica:
 * mandar muchas peticiones al mismo tiempo no permite pasarse del límite.
 */
export function crearFreno(db, secreto) {
  const nombre = (tipo, valor) => `${tipo}:${huella(secreto, 'intento', valor).toString('hex')}`;
  return {
    async contar(tipo, valor, maximo) {
      const { rows: [f] } = await db.app.query(
        `INSERT INTO intentos AS i (clave, conteo, expira_en)
         VALUES ($1, 1, now() + make_interval(secs => $2))
         ON CONFLICT (clave) DO UPDATE SET
           conteo    = CASE WHEN i.expira_en < now() THEN 1 ELSE LEAST(i.conteo + 1, 1000000) END,
           expira_en = CASE WHEN i.expira_en < now() THEN excluded.expira_en ELSE i.expira_en END
         RETURNING conteo, ceil(extract(epoch FROM expira_en - now()))::int AS espera`,
        [nombre(tipo, valor), REGLAS.ventanaSegundos],
      );
      return { permitido: f.conteo <= maximo, espera: Math.max(1, f.espera) };
    },
    olvidar: (tipo, valor) => db.app.query('DELETE FROM intentos WHERE clave = $1', [nombre(tipo, valor)]),
  };
}

export const demasiados = (espera) =>
  new ErrorHttp(429, 'DEMASIADOS_INTENTOS', `Demasiados intentos. Espera ${Math.ceil(espera / 60)} min y vuelve a probar.`, { espera });
