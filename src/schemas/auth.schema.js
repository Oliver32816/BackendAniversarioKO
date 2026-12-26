import { z } from 'zod';
import { normalizarCodigo } from '../utils/cifrado.js';

const correo = z.string({ error: 'Escribe tu correo.' }).trim().toLowerCase().max(254, 'Correo demasiado largo.').pipe(z.email('Escribe un correo válido.'));

export const Entrada = z.strictObject({ correo, clave: z.string({ error: 'Escribe tu contraseña.' }).min(1, 'Escribe tu contraseña.').max(128, 'Contraseña demasiado larga.') });

export const EntradaGoogle = z.strictObject({ credencial: z.string().min(20).max(6000) });

export const Registro = z.strictObject({
  nombre: z.string({ error: 'Escribe tu nombre.' }).trim().min(2, 'Escribe tu nombre.').max(60, 'Nombre demasiado largo.').regex(/^[\p{L}\p{M}\p{N} .'-]+$/u, 'Usa solo letras, números y espacios.'),
  correo,
  clave: z.string({ error: 'Escribe una contraseña.' }).min(10, 'Usa al menos 10 caracteres.').max(128, 'Usa máximo 128 caracteres.'),
  codigo: z.string({ error: 'Escribe tu código de invitación.' }).max(40, 'Código no válido.').transform(normalizarCodigo).pipe(z.string().length(16, 'El código tiene 16 letras y números.')),
}).refine((d) => { const c = d.clave.toLowerCase(); return new Set(c).size >= 5 && !c.includes(d.correo.split('@')[0]); }, { path: ['clave'], message: 'Elige una contraseña más difícil de adivinar.' });
