import { z } from 'zod';

export const ClaveCofre = z.strictObject({
  clave: z.string({ error: 'Escribe los 6 números.' }).regex(/^\d{6}$/, 'Escribe los 6 números.'),
});
