import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';

// Argon2id con los parámetros mínimos que recomienda OWASP
const OPCIONES = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const HUELLA_FALSA = await argon2.hash(randomBytes(16).toString('hex'), OPCIONES);

export const cifrarClave = (clave) => argon2.hash(clave, OPCIONES);

/** Si el usuario no existe se compara contra una huella falsa: ambas respuestas tardan lo mismo. */
export async function verificarClave(huella, clave) {
  const coincide = await argon2.verify(huella ?? HUELLA_FALSA, clave);
  return huella ? coincide : false;
}

/** Resumen SHA-256 que Google compara con el valor original (PKCE). */
export const retoPkce = (valor) => createHash('sha256').update(valor).digest('base64url');

export const nuevoToken = () => randomBytes(32).toString('base64url');

/** Huella con secreto: aunque alguien copie la base, no puede usar sesiones ni códigos. */
export const huella = (secreto, uso, valor) => createHmac('sha256', secreto).update(`${uso}:${valor}`).digest();

export const iguales = (secreto, a, b) => timingSafeEqual(huella(secreto, 'comparar', a), huella(secreto, 'comparar', b));

const LETRAS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // sin 0/O ni 1/I/L
export function nuevoCodigo(largo = 16) {
  let c = '';
  while (c.length < largo) for (const b of randomBytes(largo)) if (b < 240 && c.length < largo) c += LETRAS[b % 30];
  return c.match(/.{4}/g).join('-');
}
export const normalizarCodigo = (c) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
