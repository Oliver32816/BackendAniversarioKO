import pg from 'pg';

const falta = (n) => { console.error(`Falta la variable ${n}.`); process.exit(1); };
export const variable = (n) => process.env[n] || falta(n);

/** Conexión del dueño de la base. La API nunca la usa ni conoce su contraseña. */
export async function comoDuenio(tarea) {
  const c = new pg.Client({ host: variable('DB_HOST'), port: Number(process.env.DB_PUERTO ?? 5433), database: variable('DB_NOMBRE'), user: variable('DB_DUENIO_USUARIO'), password: variable('DB_DUENIO_CLAVE') });
  try { await c.connect(); await tarea(c); } catch (e) { console.error('Error:', e.message); process.exitCode = 1; } finally { await c.end().catch(() => {}); }
}
