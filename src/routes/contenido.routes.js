import { Router } from 'express';

export function contenidoRoutes(contenido) {
  const r = Router();
  r.get('/contenido', contenido.listar);
  r.get('/archivos/:tipo/:nombre', contenido.entregar);
  return r;
}
