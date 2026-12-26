import { join } from 'node:path';
import { ErrorHttp } from '../utils/ErrorHttp.js';

export function crearContenidoController({ db, almacen }) {
  async function listar(_req, res) {
    const enlaces = async (tipo) => (await almacen.listar(tipo)).map((n) => ({ nombre: n.replace(/\.[^.]+$/, ''), url: `/api/archivos/${tipo}/${encodeURIComponent(n)}` }));
    const [fotos, pdf, musica, textos, visitas] = await Promise.all([almacen.fotos(), enlaces('pdf'), enlaces('musica'), almacen.textos(), db.app.query('SELECT count(*)::int AS total FROM visitas')]);
    res.json({ desde: '2024-12-30T14:08:00-06:00', fotos, pdf, musica: musica[0]?.url ?? null, ...textos, visitas: visitas.rows[0].total });
  }

  async function entregar(req, res, next) {
    const { tipo, nombre } = req.params;
    // Solo se entrega lo que está en la lista: "../" o rutas raras nunca coinciden
    const lista = await almacen.listar(tipo);
    if (!lista?.includes(nombre)) throw new ErrorHttp(404, 'NO_ENCONTRADO', 'No se encontró el archivo.');
    res.set('Cache-Control', 'private, no-cache');
    res.sendFile(nombre, { root: join(almacen.carpeta, tipo), cacheControl: false }, (e) => { if (e && !res.headersSent) next(e); });
  }

  return { listar, entregar };
}
