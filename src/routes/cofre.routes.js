import { Router } from 'express';

export function cofreRoutes(cofre) {
  const r = Router();
  r.post('/abrir', cofre.abrir);
  r.post('/cerrar', cofre.cerrar);
  return r;
}
