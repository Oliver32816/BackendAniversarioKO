import { z } from 'zod';

export const FiltroAccesos = z.strictObject({
  resultado: z.enum(['exito', 'fallo', 'bloqueado']).optional(),
  antesDe: z.string().regex(/^[1-9]\d{0,17}$/, 'Página no válida.').optional(),
  limite: z.coerce.number().int().min(1).max(100).default(25),
});
