import { Router } from 'express';
import { exigirGestion } from '../middleware/tailscale.js';

export function adminRoutes(admin) {
  const r = Router();
  r.get('/accesos', admin.accesos);
  r.get('/resumen', admin.resumen);
  r.get('/usuarios', admin.usuarios);
  // Los registros de entrada no se editan ni se borran desde aquí; solo las cuentas
  r.patch('/usuarios/:id', exigirGestion, admin.editar);
  r.put('/usuarios/:id/rol', exigirGestion, admin.cambiarRol);
  r.delete('/usuarios/:id', exigirGestion, admin.eliminar);
  return r;
}
