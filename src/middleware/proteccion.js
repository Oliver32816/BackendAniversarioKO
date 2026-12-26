import { ErrorHttp } from '../utils/ErrorHttp.js';

/** Rechaza cambios pedidos desde otra página web (CSRF). */
export const mismoOrigen = (origenes) => (req, _res, next) => {
  if (['GET', 'HEAD'].includes(req.method)) return next();
  if (!origenes.includes(req.headers.origin)) throw new ErrorHttp(403, 'ORIGEN_NO_PERMITIDO', 'Petición rechazada por seguridad.');
  next();
};

export const validar = (esquema, valor) => {
  const r = esquema.safeParse(valor ?? {});
  if (r.success) return r.data;
  const campos = Object.fromEntries(r.error.issues.map((i) => [i.path.join('.') || 'datos', i.message]));
  throw new ErrorHttp(400, 'DATOS_INVALIDOS', 'Revisa los datos marcados.', { campos });
};

/** El panel del administrador consulta, nunca modifica. */
export function soloLectura(req, _res, next) {
  if (!['GET', 'HEAD'].includes(req.method)) throw new ErrorHttp(405, 'SOLO_LECTURA', 'Este panel es de solo lectura.');
  next();
}
