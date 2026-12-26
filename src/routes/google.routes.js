import { Router } from 'express';

export function googleRoutes(google) {
  const r = Router();
  r.get('/', google.ir);
  r.get('/respuesta', google.volver);
  return r;
}
