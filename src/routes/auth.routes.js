import { Router } from 'express';

export function authRoutes(auth, sesiones) {
  const r = Router();
  r.post('/entrar', auth.entrar);
  r.post('/registro', auth.registrar);
  r.get('/opciones', auth.opciones);
  r.post('/salir', auth.salir);
  r.get('/yo', sesiones.exigir, auth.yo);
  return r;
}
