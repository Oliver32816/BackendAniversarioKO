import { z } from 'zod';
import { correo, nombre } from './auth.schema.js';

export const FiltroAccesos = z.strictObject({
  resultado: z.enum(['exito', 'fallo', 'bloqueado']).optional(),
  antesDe: z.string().regex(/^[1-9]\d{0,17}$/, 'Página no válida.').optional(),
  limite: z.coerce.number().int().min(1).max(100).default(25),
});

export const IdUsuario = z.strictObject({ id: z.string().regex(/^[1-9]\d{0,17}$/, 'Cuenta no válida.') });
export const EdicionUsuario = z.strictObject({ nombre, correo });
// "superusuario" no aparece a propósito: solo se otorga desde el servidor
export const CambioRol = z.strictObject({ rol: z.enum(['usuario', 'admin'], { error: 'Elige un rol válido.' }) });
