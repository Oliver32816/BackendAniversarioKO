// Guarda en .env el ID de cliente de Google sin tocar lo demás.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const id = process.argv[2]?.trim() ?? '';
if (!/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(id)) { console.error('Uso: npm run google:id -- 123-abc.apps.googleusercontent.com'); process.exit(1); }

const archivo = fileURLToPath(new URL('../.env', import.meta.url));
const lineas = readFileSync(archivo, 'utf8').trimEnd().split('\n').filter((l) => !/^\s*GOOGLE_CLIENTE_(ID|SECRETO)\s*=/.test(l));
writeFileSync(archivo, `${[...lineas, `GOOGLE_CLIENTE_ID=${id}`].join('\n')}\n`, { mode: 0o600 });
console.log('Listo. Ahora: pm2 restart aniversario-api');
