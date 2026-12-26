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

  /** Busca la cuenta, la enlaza la primera vez, o la crea. Devuelve null si el correo ya es de otra cuenta. */
  const cuentaDe = (persona) => db.transaccion(async (t) => {
    const campos = 'id, nombre, correo, rol';
    const { rows: [conocida] } = await t.query(`SELECT ${campos} FROM usuarios WHERE google_id = $1`, [persona.id]);
    if (conocida) return conocida;

    const nombre = nombreLimpio(persona.nombre);
    const { rows: [nueva] } = await t.query(
      `INSERT INTO usuarios (nombre, correo, google_id, correo_verificado) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING ${campos}`,
      [nombre, persona.correo, persona.id, persona.confiable]);
    if (nueva) return nueva;
    if (!persona.confiable) return null;

    const { rows: [enlazada] } = await t.query('SELECT id, enlazar_google(id, $2, $3) AS lista FROM usuarios WHERE correo = $1', [persona.correo, persona.id, nombre]);
    if (!enlazada?.lista) return null;
    return (await t.query(`SELECT ${campos} FROM usuarios WHERE id = $1`, [enlazada.id])).rows[0];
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
      throw new ErrorHttp(409, 'CORREO_EN_USO', 'Ese correo ya tiene otra cuenta. Entra con su contraseña.');
    }
    await sesiones.abrir(req, res, cuenta.id);
    poner(res, '', 0);
    await anotar(req, 'exito', cuenta.correo, cuenta.id);
    res.json({ usuario: { nombre: cuenta.nombre, correo: cuenta.correo, rol: cuenta.rol } });
  }

  return { preparar, entrar };
}
