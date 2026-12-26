// El rol más alto solo se da desde el servidor; ninguna pantalla puede otorgarlo.
import { comoDuenio } from './conexion.js';

const correo = process.argv[2]?.trim().toLowerCase();
if (!correo) { console.error('Uso: npm run usuarios:super -- correo@ejemplo.com'); process.exit(1); }

await comoDuenio(async (c) => {
  const { rowCount } = await c.query("UPDATE usuarios SET rol = 'superusuario' WHERE correo = $1", [correo]);
  if (!rowCount) throw new Error('No existe una cuenta con ese correo. Entra primero a la página con él.');
  console.log(`Listo: ${correo} es superusuario.`);
});
