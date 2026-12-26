import { parseCookie, stringifySetCookie } from 'cookie';
import { REGLAS } from '../config/entorno.js';
import { validar } from '../middleware/proteccion.js';
import { EntradaGoogle } from '../schemas/auth.schema.js';
import { demasiados } from '../services/frenoIntentos.js';
import { ErrorHttp } from '../utils/ErrorHttp.js';
import { huella, nuevoToken } from '../utils/cifrado.js';
import { redParaContar } from '../utils/cliente.js';

const nombreLimpio = (t) => t.replace(/[^\p{L}\p{M}\p{N} .'-]/gu, '').trim().slice(0, 60) || 'Navegante';

export function crearGoogleController({ config, db, sesiones, freno, google, anotar }) {
  const cookie = config.COOKIE_SEGURA ? '__Host-google' : 'google';
  const poner = (res, value, maxAge) => res.append('Set-Cookie', stringifySetCookie({ name: cookie, value, httpOnly: true, secure: config.COOKIE_SEGURA, sameSite: 'strict', path: '/', maxAge }));
  const marcaDe = (req) => parseCookie(req.headers.cookie ?? '')[cookie];
  // Google firma el nonce dentro de la credencial: una credencial robada no sirve en otro navegador
  const nonceDe = (marca) => huella(config.SECRETO_HMAC, 'google', marca).toString('base64url');

  /** Datos públicos para dibujar el botón. `cliente` es null si Google no está configurado. */
  function preparar(req, res) {
    if (!google) return res.json({ cliente: null });
    const marca = marcaDe(req) || nuevoToken(); // la misma en todas las pestañas
    poner(res, marca, 60 * 60);
    res.json({ cliente: google.cliente, nonce: nonceDe(marca) });
  }

  /** Busca la cuenta, la enlaza la primera vez, o la crea si ese correo tiene una invitación vigente. */
  const cuentaDe = (persona) => db.transaccion(async (t) => {
    const { rows: [conocida] } = await t.query('SELECT id, nombre, correo, rol FROM usuarios WHERE google_id = $1', [persona.id]);
    if (conocida) return conocida;
    if (!persona.confiable) return null;

    const { rows: [mismaDireccion] } = await t.query('SELECT id FROM usuarios WHERE correo = $1', [persona.correo]);
    if (mismaDireccion) {
      const { rows: [enlazada] } = await t.query('UPDATE usuarios SET google_id = $1 WHERE id = $2 AND google_id IS NULL RETURNING id, nombre, correo, rol', [persona.id, mismaDireccion.id]);
      return enlazada ?? null;
    }
    const { rows: [invitacion] } = await t.query('UPDATE invitaciones SET usada_en = now() WHERE correo = $1 AND usada_en IS NULL AND expira_en > now() RETURNING rol', [persona.correo]);
    if (!invitacion) return null;
    const { rows: [nueva] } = await t.query('INSERT INTO usuarios (nombre, correo, google_id, rol) VALUES ($1, $2, $3, $4) RETURNING id, nombre, correo, rol', [nombreLimpio(persona.nombre), persona.correo, persona.id, invitacion.rol]);
    return nueva;
  });

  async function entrar(req, res) {
    if (!google) throw new ErrorHttp(404, 'GOOGLE_APAGADO', 'La entrada con Google no está disponible.');
    const { credencial } = validar(EntradaGoogle, req.body);
    const f = await freno.contar('google-red', redParaContar(req.ip), REGLAS.googlePorRed);
    if (!f.permitido) throw demasiados(f.espera);

    const marca = marcaDe(req);
    let persona;
    try {
      if (!marca) throw new Error('Falta la marca del navegador');
      persona = await google.identificar(credencial, nonceDe(marca));
    } catch (e) {
      console.warn('Entrada con Google rechazada:', e.message);
      throw new ErrorHttp(401, 'GOOGLE_NO_VALIDO', 'No pudimos confirmar tu cuenta de Google. Recarga la página e inténtalo de nuevo.');
    }
    const cuenta = await cuentaDe(persona);
    if (!cuenta) {
      await anotar(req, 'fallo', persona.correo);
      throw new ErrorHttp(403, 'SIN_INVITACION', 'Ese correo de Google todavía no tiene invitación. Pídesela al capitán.');
    }
    await sesiones.abrir(req, res, cuenta.id);
    poner(res, '', 0);
    await anotar(req, 'exito', cuenta.correo, cuenta.id);
    res.json({ usuario: { nombre: cuenta.nombre, correo: cuenta.correo, rol: cuenta.rol } });
  }

  return { preparar, entrar };
}
