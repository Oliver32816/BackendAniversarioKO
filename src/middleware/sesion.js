import { parseCookie, stringifySetCookie } from 'cookie';
import { REGLAS } from '../config/entorno.js';
import { ErrorHttp } from '../utils/ErrorHttp.js';
import { huella, nuevoToken } from '../utils/cifrado.js';

export function crearSesiones(db, config) {
  // "__Host-" obliga al navegador a aceptarla solo con HTTPS y solo de este sitio
  const nombre = config.COOKIE_SEGURA ? '__Host-sesion' : 'sesion';
  const opciones = { httpOnly: true, secure: config.COOKIE_SEGURA, sameSite: 'strict', path: '/' };
  const poner = (res, valor, segundos) => res.append('Set-Cookie', stringifySetCookie({ name: nombre, value: valor, ...opciones, maxAge: segundos }));
  const huellaDe = (token) => huella(config.SECRETO_HMAC, 'sesion', token);
  const tokenDe = (req) => parseCookie(req.headers.cookie ?? '')[nombre];

  return {
    async abrir(req, res, usuarioId) {
      await this.cerrar(req, res); // nunca se reutiliza una sesión anterior
      const token = nuevoToken();
      await db.app.query('INSERT INTO sesiones (token_hash, usuario_id, expira_en) VALUES ($1, $2, now() + make_interval(secs => $3))', [huellaDe(token), usuarioId, REGLAS.sesionMs / 1000]);
      res.removeHeader('Set-Cookie');
      poner(res, token, REGLAS.sesionMs / 1000);
    },
    async cerrar(req, res) {
      const token = tokenDe(req);
      if (token) await db.app.query('DELETE FROM sesiones WHERE token_hash = $1', [huellaDe(token)]);
      poner(res, '', 0);
    },
    exigir: async (req, _res, next) => {
      const token = tokenDe(req);
      const { rows: [s] } = token
        ? await db.app.query(
          `SELECT s.id, s.cofre_abierto_en, u.id AS usuario_id, u.nombre, u.correo, u.rol
           FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
           WHERE s.token_hash = $1 AND s.expira_en > now()`, [huellaDe(token)])
        : { rows: [] };
      if (!s) throw new ErrorHttp(401, 'SIN_SESION', 'Inicia sesión para continuar.');
      req.sesion = { id: s.id, cofreAbierto: s.cofre_abierto_en !== null };
      req.usuario = { id: s.usuario_id, nombre: s.nombre, correo: s.correo, rol: s.rol };
      next();
    },
  };
}

/** El rol se lee de la base en cada petición; cambiarlo en el navegador no sirve de nada. */
export function exigirAdmin(req, _res, next) {
  if (!['admin', 'superusuario'].includes(req.usuario.rol)) throw new ErrorHttp(403, 'SIN_PERMISO', 'Esta sección es solo para quien administra.');
  next();
}

export function exigirCofre(req, _res, next) {
  if (!req.sesion.cofreAbierto) throw new ErrorHttp(403, 'COFRE_CERRADO', 'Primero abre el cofre con la clave.');
  next();
}
