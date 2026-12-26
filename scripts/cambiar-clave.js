import { cifrarClave, nuevoCodigo } from '../src/utils/cifrado.js';
import { comoDuenio } from './conexion.js';

const correo = process.argv[2]?.trim().toLowerCase();
if (!correo) { console.error('Uso: npm run usuarios:clave -- correo@ejemplo.com'); process.exit(1); }

const nueva = nuevoCodigo(20);
await comoDuenio(async (c) => {
  const { rows: [u] } = await c.query('UPDATE usuarios SET clave_hash = $1 WHERE correo = $2 RETURNING id', [await cifrarClave(nueva), correo]);
  if (!u) throw new Error('No existe una cuenta con ese correo.');
  await c.query('DELETE FROM sesiones WHERE usuario_id = $1', [u.id]);
  console.log(`\nNueva contraseña para ${correo}: ${nueva}\nTodas sus sesiones se cerraron.\n`);
});
