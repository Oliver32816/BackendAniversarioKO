import { parseCookie, stringifySetCookie } from 'cookie';
import { REGLAS } from '../config/entorno.js';
import { iguales, nuevoToken } from '../utils/cifrado.js';
import { redParaContar } from '../utils/cliente.js';

const nombreLimpio = (t) => t.replace(/[^\p{L}\p{M}\p{N} .'-]/gu, '').trim().slice(0, 60) || 'Navegante';

/** Son visitas del navegador, no llamadas de la página: todo termina en una redirección con un aviso fijo. */
export function crearGoogleController({ config, db, sesiones, freno, google, anotar }) {
  const cookie = config.COOKIE_SEGURA ? '__Host-google' : 'google';
  // "lax" porque el regreso viene desde Google; solo dura lo que tarda en elegir la cuenta
  const poner = (res, value, maxAge) => res.append('Set-Cookie', stringifySetCookie({ name: cookie, value, httpOnly: true, secure: config.COOKIE_SEGURA, sameSite: 'lax', path: '/', maxAge }));
  const avisar = (res, aviso) => res.redirect(303, `/entrar?aviso=${aviso}`);

  function ir(_req, res) {
    if (!google) return avisar(res, 'google-apagado');
    const [estado, nonce, verificador] = [nuevoToken(), nuevoToken(), nuevoToken()];
    poner(res, `${estado}.${nonce}.${verificador}`, 600);
    res.redirect(303, google.direccion({ estado, nonce, verificador }));
  }

  /** Busca la cuenta, la enlaza la primera vez, o la crea si ese correo tiene una invitación vigente. */
  const cuentaDe = (persona) => db.transaccion(async (t) => {
    const { rows: [conocida] } = await t.query('SELECT id, correo FROM usuarios WHERE google_id = $1', [persona.id]);
    if (conocida) return conocida;
    if (!persona.confiable) return null;

    const { rows: [mismaDireccion] } = await t.query('SELECT id FROM usuarios WHERE correo = $1', [persona.correo]);
    if (mismaDireccion) {
      const { rows: [enlazada] } = await t.query('UPDATE usuarios SET google_id = $1 WHERE id = $2 AND google_id IS NULL RETURNING id, correo', [persona.id, mismaDireccion.id]);
      return enlazada ?? null;
    }
    const { rows: [invitacion] } = await t.query('UPDATE invitaciones SET usada_en = now() WHERE correo = $1 AND usada_en IS NULL AND expira_en > now() RETURNING rol', [persona.correo]);
    if (!invitacion) return null;
    const { rows: [nueva] } = await t.query('INSERT INTO usuarios (nombre, correo, google_id, rol) VALUES ($1, $2, $3, $4) RETURNING id, correo', [nombreLimpio(persona.nombre), persona.correo, persona.id, invitacion.rol]);
    return nueva;
  });

  async function volver(req, res) {
    if (!google) return avisar(res, 'google-apagado');
    const [estado, nonce, verificador] = (parseCookie(req.headers.cookie ?? '')[cookie] ?? '').split('.');
    poner(res, '', 0);
    // Solo vale la respuesta que pidió este mismo navegador
    if (!verificador || typeof req.query.state !== 'string' || !iguales(config.SECRETO_HMAC, req.query.state, estado)) return avisar(res, 'google-vencido');
    if (typeof req.query.code !== 'string') return avisar(res, 'google-cancelado');

    const { permitido } = await freno.contar('google-red', redParaContar(req.ip), REGLAS.googlePorRed);
    if (!permitido) return avisar(res, 'google-espera');

    let persona;
    try {
      persona = await google.identificar({ codigo: req.query.code, nonce, verificador });
    } catch (e) {
      console.error('Entrada con Google:', e.message);
      return avisar(res, 'google-fallo');
    }
    const cuenta = await cuentaDe(persona);
    if (!cuenta) {
      await anotar(req, 'fallo', persona.correo);
      return avisar(res, 'google-sin-invitacion');
    }
    await sesiones.abrir(req, res, cuenta.id);
    await anotar(req, 'exito', cuenta.correo, cuenta.id);
    res.redirect(303, '/');
  }

  return { ir, volver };
}
