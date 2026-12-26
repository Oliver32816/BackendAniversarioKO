import { validar } from '../middleware/proteccion.js';
import { enTailscale } from '../middleware/tailscale.js';
import { CambioRol, EdicionUsuario, FiltroAccesos, IdUsuario } from '../schemas/admin.schema.js';
import { ErrorHttp } from '../utils/ErrorHttp.js';

/** Bitácora y cuentas. Las consultas usan una conexión que no puede modificar nada. */
export function crearAdminController({ db }) {
  async function accesos(req, res) {
    const f = validar(FiltroAccesos, req.query);
    const { rows } = await db.lectura.query(
      `SELECT id::text, nombre, correo, resultado, red, dispositivo, navegador, creado_en AS fecha FROM vista_accesos
       WHERE ($1::varchar IS NULL OR resultado = $1) AND ($2::bigint IS NULL OR id < $2) ORDER BY vista_accesos.id DESC LIMIT $3`,
      [f.resultado ?? null, f.antesDe ?? null, f.limite + 1]);
    const filas = rows.slice(0, f.limite);
    res.json({ accesos: filas, siguiente: rows.length > f.limite ? filas.at(-1).id : null });
  }

  async function resumen(_req, res) {
    const { rows: [s] } = await db.lectura.query(
      `SELECT count(*) FILTER (WHERE resultado = 'exito')::int AS exitos, count(*) FILTER (WHERE resultado = 'fallo')::int AS fallos,
              count(*) FILTER (WHERE resultado = 'bloqueado')::int AS bloqueados, max(creado_en) FILTER (WHERE resultado = 'exito') AS ultimo
       FROM vista_accesos WHERE creado_en > now() - interval '30 days'`);
    res.json({ dias: 30, ...s });
  }

  async function usuarios(req, res) {
    const { rows } = await db.lectura.query(
      `SELECT id::text, nombre, correo, rol, con_clave AS "conClave", con_google AS "conGoogle", creado_en AS "creadoEn", ultima_entrada AS "ultimaEntrada"
       FROM vista_usuarios ORDER BY ultima_entrada DESC NULLS LAST, id DESC LIMIT 500`);
    const superusuario = req.usuario.rol === 'superusuario';
    res.json({ usuarios: rows, yo: String(req.usuario.id), superusuario, gestiona: superusuario && enTailscale(req) });
  }

  /** La base vuelve a comprobar el rol; si no devuelve la cuenta, no se cambió nada. */
  async function gestionar(req, res, funcion, ...datos) {
    const { id } = validar(IdUsuario, req.params);
    const marcas = ['$1', '$2', ...datos.map((_, i) => `$${i + 3}`)].join(', ');
    let fila;
    try {
      ({ rows: [fila] } = await db.app.query(`SELECT ${funcion}(${marcas}) AS id`, [req.usuario.id, id, ...datos]));
    } catch (e) {
      if (e.code === '23505') throw new ErrorHttp(409, 'CORREO_EN_USO', 'Ese correo ya lo usa otra cuenta.', { campos: { correo: 'Ya está registrado.' } });
      throw e;
    }
    if (!fila.id) throw new ErrorHttp(409, 'CUENTA_PROTEGIDA', 'Esa cuenta ya no existe o no se puede cambiar.');
    res.status(204).end();
  }

  const editar = (req, res) => { const d = validar(EdicionUsuario, req.body); return gestionar(req, res, 'editar_usuario', d.nombre, d.correo); };
  const cambiarRol = (req, res) => gestionar(req, res, 'cambiar_rol', validar(CambioRol, req.body).rol);
  const eliminar = (req, res) => gestionar(req, res, 'eliminar_usuario');

  return { accesos, resumen, usuarios, editar, cambiarRol, eliminar };
}
