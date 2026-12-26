import { Router } from 'express';
import { soloLectura } from '../middleware/proteccion.js';

export function adminRoutes(admin) {
  const r = Router();
  r.use(soloLectura);
  r.get('/accesos', admin.accesos);
  r.get('/resumen', admin.resumen);
  return r;
}
