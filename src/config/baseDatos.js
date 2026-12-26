import pg from 'pg';

/** Dos conexiones con permisos distintos: la de la aplicación y una que solo puede leer la bitácora. */
export function crearDb(config) {
  const base = { host: config.DB_HOST, port: config.DB_PUERTO, database: config.DB_NOMBRE, connectionTimeoutMillis: 5000, statement_timeout: 10000 };
  const app = new pg.Pool({ ...base, user: 'aniversario_app', password: config.DB_APP_CLAVE, max: 10 });
  const lectura = new pg.Pool({ ...base, user: 'aniversario_lectura', password: config.DB_LECTURA_CLAVE, max: 3, options: '-c default_transaction_read_only=on' });
  for (const pool of [app, lectura]) pool.on('error', (e) => console.error('Conexión a la base perdida:', e.message));

  async function transaccion(tarea) {
    const cliente = await app.connect();
    try {
      await cliente.query('BEGIN');
      const resultado = await tarea(cliente);
      await cliente.query('COMMIT');
      return resultado;
    } catch (e) {
      await cliente.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      cliente.release();
    }
  }
  return { app, lectura, transaccion, cerrar: () => Promise.all([app.end(), lectura.end()]) };
}
