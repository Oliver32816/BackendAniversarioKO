import { REGLAS } from '../config/entorno.js';
import { validar } from '../middleware/proteccion.js';
import { Entrada, Registro } from '../schemas/auth.schema.js';
import { demasiados } from '../services/frenoIntentos.js';
import { ErrorHttp } from '../utils/ErrorHttp.js';
import { cifrarClave, huella, verificarClave } from '../utils/cifrado.js';
import { redParaContar } from '../utils/cliente.js';

const publico = (u) => ({ nombre: u.nombre, correo: u.correo, rol: u.rol });

export function crearAuthController({ db, config, sesiones, freno, anotar }) {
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
    const { rows: [usuario] } = await db.app.query(
      'INSERT INTO usuarios (nombre, correo, clave_hash) VALUES ($1, $2, $3) ON CONFLICT (correo) DO NOTHING RETURNING id, nombre, correo, rol',
      [d.nombre, d.correo, await cifrarClave(d.clave)]);
    if (!usuario) throw new ErrorHttp(409, 'CORREO_EN_USO', 'Ese correo ya tiene cuenta. Entra con ella.', { campos: { correo: 'Ya está registrado.' } });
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
