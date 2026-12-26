import { parseArgs } from 'node:util';
import { z } from 'zod';
import { huella, normalizarCodigo, nuevoCodigo } from '../src/utils/cifrado.js';
import { comoDuenio, variable } from './conexion.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { admin: { type: 'boolean', default: false } } });
const correo = z.string().trim().toLowerCase().pipe(z.email()).safeParse(positionals[0]);
if (!correo.success) { console.error('Uso: npm run usuarios:invitar -- correo@ejemplo.com [--admin]'); process.exit(1); }

const rol = values.admin ? 'admin' : 'usuario', codigo = nuevoCodigo();
await comoDuenio(async (c) => {
  if ((await c.query('SELECT 1 FROM usuarios WHERE correo = $1', [correo.data])).rowCount) throw new Error('Ese correo ya tiene cuenta.');
  await c.query('DELETE FROM invitaciones WHERE correo = $1 AND usada_en IS NULL', [correo.data]);
  await c.query("INSERT INTO invitaciones (codigo_hash, correo, rol, expira_en) VALUES ($1, $2, $3, now() + interval '7 days')", [huella(variable('SECRETO_HMAC'), 'invitacion', normalizarCodigo(codigo)), correo.data, rol]);
  console.log(`\nInvitación para ${correo.data} (${rol})\nCódigo: ${codigo}\nSirve una sola vez y vence en 7 días. Con Google no hace falta el código: basta entrar con ese correo.\n`);
});
