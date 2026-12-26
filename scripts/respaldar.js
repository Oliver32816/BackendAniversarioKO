import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
mkdirSync('respaldos', { recursive: true, mode: 0o700 });
const archivo = `respaldos/aniversario-${new Date().toISOString().replace(/[:.]/g, '-')}.sql.gz`;
const p = spawn('docker', ['compose', '--env-file', '.env.admin', 'exec', '-T', 'db', 'pg_dump', '-U', 'aniversario_duenio', 'aniversario'], { stdio: ['ignore', 'pipe', 'inherit'] });
const fin = once(p, 'close');
try {
  await pipeline(p.stdout, createGzip(), createWriteStream(archivo, { mode: 0o600 }));
  const [codigo] = await fin;
  if (codigo !== 0) throw new Error('pg_dump no terminó bien');
  console.log(`Respaldo guardado en ${archivo}`);
} catch (e) { rmSync(archivo, { force: true }); console.error('No se pudo respaldar:', e.message); process.exitCode = 1; }
