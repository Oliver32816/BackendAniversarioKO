import { REGLAS } from '../config/entorno.js';
import { validar } from '../middleware/proteccion.js';
import { Entrada, Registro } from '../schemas/auth.schema.js';
import { demasiados } from '../services/frenoIntentos.js';
import { ErrorHttp } from '../utils/ErrorHttp.js';
import { cifrarClave, huella, verificarClave } from '../utils/cifrado.js';
import { describirCliente, ocultarCorreo, redAproximada, redParaContar } from '../utils/cliente.js';

const publico = (u) => ({ nombre: u.nombre, correo: u.correo, rol: u.rol });

export function crearAuthController({ db, config, sesiones, freno }) {
  const anotar = (req, resultado, texto, usuarioId = null) => {
    const c = describirCliente(req.headers['user-agent']);
    // Un correo desconocido se guarda oculto: a veces ahí se escribe la contraseña por error
    return db.app.query('INSERT INTO accesos (usuario_id, correo, resultado, red, dispositivo, navegador) VALUES ($1, $2, $3, $4, $5, $6)',
      [usuarioId, usuarioId ? texto : ocultarCorreo(texto), resultado, redAproximada(req.ip), c.dispositivo, c.navegador]);
  };

  async function entrar(req, res) {
    const d = validar(Entrada, req.body), red = redParaContar(req.ip), par = `${d.correo}|${red}`;
    const { rows: [u] } = await db.app.query('SELECT id, nombre, correo, rol, clave_hash FROM usuarios WHERE correo = $1', [d.correo]);

    const frenos = [
      await freno.contar('login-red', red, REGLAS.loginPorRed),
      await freno.contar('login-par', par, REGLAS.loginPorCuentaYRed),
      await freno.contar('login-cuenta', d.correo, REGLAS.loginPorCuenta),
    ];
    const cerrados = frenos.filter((f) => !f.permitido);
    if (cerrados.length) {
      await anotar(req, 'bloqueado', d.correo, u?.id);
      throw demasiados(Math.max(...cerrados.map((f) => f.espera)));
    }
    if (!(await verificarClave(u?.clave_hash, d.clave))) {
      await anotar(req, 'fallo', d.correo, u?.id);
      throw new ErrorHttp(401, 'DATOS_INCORRECTOS', 'Correo o contraseña incorrectos.');
    }
    await freno.olvidar('login-par', par);
    await sesiones.abrir(req, res, u.id);
    await anotar(req, 'exito', d.correo, u.id);
    res.json({ usuario: publico(u) });
  }

  async function registrar(req, res) {
    const d = validar(Registro, req.body);
    const f = await freno.contar('registro-red', redParaContar(req.ip), REGLAS.registroPorRed);
    if (!f.permitido) throw demasiados(f.espera);
    const invalida = () => new ErrorHttp(400, 'INVITACION_INVALIDA', 'El código no es válido para ese correo o ya venció.');

    const claveHash = await cifrarClave(d.clave);
    const usuario = await db.transaccion(async (t) => {
      // Se marca como usada en la misma instrucción: dos registros a la vez no pueden compartir código
      const { rows: [inv] } = await t.query(
        'UPDATE invitaciones SET usada_en = now() WHERE codigo_hash = $1 AND correo = $2 AND usada_en IS NULL AND expira_en > now() RETURNING rol',
        [huella(config.SECRETO_HMAC, 'invitacion', d.codigo), d.correo]);
      if (!inv) throw invalida();
      const { rows: [u] } = await t.query(
        'INSERT INTO usuarios (nombre, correo, clave_hash, rol) VALUES ($1, $2, $3, $4) ON CONFLICT (correo) DO NOTHING RETURNING id, nombre, correo, rol',
        [d.nombre, d.correo, claveHash, inv.rol]);
      if (!u) throw invalida();
      return u;
    });
    await sesiones.abrir(req, res, usuario.id);
    await anotar(req, 'exito', usuario.correo, usuario.id);
    res.status(201).json({ usuario: publico(usuario) });
  }

  const yo = (req, res) => res.json({ usuario: publico(req.usuario), cofreAbierto: req.sesion.cofreAbierto });

  async function salir(req, res) {
    await sesiones.cerrar(req, res);
    res.status(204).end();
  }

  return { entrar, registrar, yo, salir };
}
