import { BlockList, isIPv6 } from 'node:net';
import { ErrorHttp } from '../utils/ErrorHttp.js';

const RED = new BlockList();
RED.addSubnet('100.64.0.0', 10, 'ipv4');
RED.addSubnet('fd7a:115c:a1e0::', 48, 'ipv6');

/**
 * Tailscale agrega este encabezado solo a quien entra desde la red privada; a las visitas de internet (Funnel) no,
 * y borra el que intenten mandar. Es confiable porque la API solo escucha en 127.0.0.1.
 */
export function enTailscale(req) {
  const ip = (req.ip ?? '').replace(/^::ffff:/i, '');
  return Boolean(req.headers['tailscale-user-login']) && !req.headers['tailscale-funnel-request'] && Boolean(ip) && RED.check(ip, isIPv6(ip) ? 'ipv6' : 'ipv4');
}

/** Para administrar cuentas hacen falta las dos cosas: ser superusuario y estar conectado a Tailscale. */
export function exigirGestion(req, _res, next) {
  if (req.usuario.rol !== 'superusuario') throw new ErrorHttp(403, 'SOLO_LECTURA', 'Tu rol solo permite consultar.');
  if (!enTailscale(req)) throw new ErrorHttp(403, 'SIN_TAILSCALE', 'Enciende Tailscale en este dispositivo para administrar cuentas.');
  next();
}
