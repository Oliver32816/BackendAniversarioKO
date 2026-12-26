import { Router } from 'express';
import { exigirCofre } from '../middleware/sesion.js';

export function contenidoRoutes(contenido) {
  const r = Router();
  // El capitán habla desde el candado: sus audios solo piden sesión
  r.get('/archivos/:tipo/:nombre', (req, res, next) => (req.params.tipo === 'audios' ? next() : exigirCofre(req, res, next)), contenido.entregar);
  r.get('/contenido', exigirCofre, contenido.listar);
  return r;
}
