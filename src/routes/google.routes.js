import { Router } from 'express';

export function googleRoutes(google) {
  const r = Router();
  r.get('/', google.preparar);
  r.post('/', google.entrar);
  return r;
}
