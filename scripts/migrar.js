import { readdir, readFile } from 'node:fs/promises';
import { comoDuenio, variable } from './conexion.js';

const carpeta = new URL('../db/migraciones/', import.meta.url);

await comoDuenio(async (c) => {
  await c.query('SELECT pg_advisory_lock(20241230)');
  for (const [rol, clave] of [['aniversario_app', variable('DB_APP_CLAVE')], ['aniversario_lectura', variable('DB_LECTURA_CLAVE')]]) {
    const { rowCount } = await c.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [rol]);
    await c.query(`${rowCount ? 'ALTER' : 'CREATE'} ROLE ${c.escapeIdentifier(rol)} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${c.escapeLiteral(clave)}`);
  }
  await c.query('CREATE TABLE IF NOT EXISTS migraciones (archivo text PRIMARY KEY, aplicada_en timestamptz NOT NULL DEFAULT now())');
  const hechas = new Set((await c.query('SELECT archivo FROM migraciones')).rows.map((f) => f.archivo));
  for (const archivo of (await readdir(carpeta)).filter((a) => a.endsWith('.sql')).sort()) {
    if (hechas.has(archivo)) continue;
    await c.query('BEGIN');
    try {
      await c.query(await readFile(new URL(archivo, carpeta), 'utf8'));
      await c.query('INSERT INTO migraciones (archivo) VALUES ($1)', [archivo]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK'); throw new Error(`${archivo}: ${e.message}`); }
    console.log(`Migración aplicada: ${archivo}`);
  }
  console.log('Base de datos al día.');
});
