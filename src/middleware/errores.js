import { ErrorHttp } from '../utils/ErrorHttp.js';

export const noEncontrado = (_req, _res, next) => next(new ErrorHttp(404, 'NO_ENCONTRADO', 'No existe esa dirección.'));

// Cualquier fallo interno se anota en el servidor; afuera solo sale un mensaje general
export function manejarErrores(e, req, res, _next) {
  let error = e;
  if (!(e instanceof ErrorHttp)) {
    const estado = e.status ?? e.statusCode;
    if (estado >= 400 && estado < 500) error = new ErrorHttp(estado, 'PETICION_INVALIDA', 'La petición no es válida.');
    else { console.error(`[${req.method} ${req.path}]`, e); error = new ErrorHttp(500, 'ERROR_INTERNO', 'Algo falló de nuestro lado. Intenta de nuevo.'); }
  }
  if (error.extra.espera) res.set('Retry-After', String(error.extra.espera));
  res.status(error.estado).json({ error: { codigo: error.codigo, mensaje: error.message, ...error.extra } });
}
