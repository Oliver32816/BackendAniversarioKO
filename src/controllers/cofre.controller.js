import { REGLAS } from '../config/entorno.js';
import { validar } from '../middleware/proteccion.js';
import { ClaveCofre } from '../schemas/cofre.schema.js';
import { demasiados } from '../services/frenoIntentos.js';
import { ErrorHttp } from '../utils/ErrorHttp.js';
import { iguales } from '../utils/cifrado.js';
import { describirCliente } from '../utils/cliente.js';

export function crearCofreController({ db, config, freno }) {
  async function abrir(req, res) {
    const { clave } = validar(ClaveCofre, req.body);
    const f = await freno.contar('cofre', req.usuario.id, REGLAS.cofrePorUsuario);
    if (!f.permitido) throw demasiados(f.espera);
    if (!iguales(config.SECRETO_HMAC, clave, config.CLAVE_COFRE)) throw new ErrorHttp(400, 'CLAVE_INCORRECTA', '¡Rayos! Esa no es la fecha.');

    await freno.olvidar('cofre', req.usuario.id);
    await db.transaccion(async (t) => {
      await t.query('UPDATE sesiones SET cofre_abierto_en = now() WHERE id = $1', [req.sesion.id]);
      await t.query('SELECT pg_advisory_xact_lock($1)', [req.usuario.id]);
      // Volver a entrar antes de 30 minutos cuenta como la misma visita
      await t.query(
        `INSERT INTO visitas (usuario_id, dispositivo) SELECT $1::bigint, $2::varchar
         WHERE NOT EXISTS (SELECT 1 FROM visitas WHERE usuario_id = $1::bigint AND creada_en > now() - make_interval(mins => $3))`,
        [req.usuario.id, describirCliente(req.headers['user-agent']).dispositivo, REGLAS.visitaMinutos]);
    });
    res.json({ abierto: true });
  }

  async function cerrar(req, res) {
    await db.app.query('UPDATE sesiones SET cofre_abierto_en = NULL WHERE id = $1', [req.sesion.id]);
    res.status(204).end();
  }

  return { abrir, cerrar };
}
