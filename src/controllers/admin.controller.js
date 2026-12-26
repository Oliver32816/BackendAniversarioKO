import { validar } from '../middleware/proteccion.js';
import { FiltroAccesos } from '../schemas/admin.schema.js';

/** Bitácora: consulta con una conexión que no puede modificar nada. */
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

  return { accesos, resumen };
}
