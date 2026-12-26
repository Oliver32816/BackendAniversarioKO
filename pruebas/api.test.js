// Necesita un PostgreSQL vacío de pruebas. Variables: DB_HOST, DB_PUERTO, DB_NOMBRE, DB_DUENIO_USUARIO, DB_DUENIO_CLAVE
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import pg from 'pg';
import { crearApp } from '../src/app.js';
import { leerConfig } from '../src/config/entorno.js';
import { crearDb } from '../src/config/baseDatos.js';
import { redParaContar } from '../src/utils/cliente.js';

const S = (c) => c.repeat(40), ORIGEN = 'http://localhost:5173';
const carpeta = mkdtempSync(join(tmpdir(), 'ani-'));
for (const t of ['fotos', 'pdf', 'audios', 'textos']) mkdirSync(join(carpeta, t));
writeFileSync(join(carpeta, 'fotos', 'a b.jpg'), 'foto'); writeFileSync(join(carpeta, 'fotos', '.oculta.jpg'), 'x'); writeFileSync(join(carpeta, 'secreto.txt'), 'no');
writeFileSync(join(carpeta, 'audios', 'saludo.mp3'), 'voz'); writeFileSync(join(carpeta, 'textos', 'historia.json'), '{"portada":"hola"}');
symlinkSync('/etc/passwd', join(carpeta, 'fotos', 'enlace.jpg'));
const env = { ...process.env, DB_APP_CLAVE: S('a'), DB_LECTURA_CLAVE: S('b'), SECRETO_HMAC: S('c'), CLAVE_COFRE: '123456', ORIGENES_PERMITIDOS: ORIGEN, COOKIE_SEGURA: 'false', PROXIES_CONFIABLES: '1', CARPETA_ALMACEN: carpeta };
const cli = (archivo, ...args) => execFileSync('node', [`scripts/${archivo}.js`, ...args], { env, encoding: 'utf8' });
const invitar = (...a) => cli('invitar', ...a).match(/Código: (\S+)/)[1];
const config = leerConfig(env);
let db, servidor, url, duenio, n = 0;
const ip = () => `198.51.${Math.floor(++n / 250)}.${(n % 250) + 1}`;

async function pedir(ruta, { cuerpo, cookie, red = ip(), metodo = cuerpo ? 'POST' : 'GET', origen = ORIGEN, ua = 'Mozilla/5.0 (Linux; Android 15) Chrome/130 Mobile' } = {}) {
  const r = await fetch(url + ruta, { method: metodo, headers: { ...(origen && { Origin: origen }), 'X-Forwarded-For': red, 'User-Agent': ua, ...(cuerpo && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) }, body: cuerpo && JSON.stringify(cuerpo) });
  const texto = await r.text(); let json; try { json = JSON.parse(texto); } catch { json = texto; }
  return { estado: r.status, json, cab: r.headers, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const CLAVE = 'barco verde 27 olas';
const crear = async (correo, admin) => (await pedir('/api/auth/registro', { cuerpo: { nombre: 'Ana Prueba', correo, clave: CLAVE, codigo: invitar(correo, ...(admin ? ['--admin'] : [])) } })).cookie;

before(async () => {
  cli('migrar'); cli('migrar'); // repetirla no debe romper nada
  duenio = new pg.Client({ host: env.DB_HOST, port: env.DB_PUERTO, database: env.DB_NOMBRE, user: env.DB_DUENIO_USUARIO, password: env.DB_DUENIO_CLAVE }); await duenio.connect();
  db = crearDb(config); servidor = crearApp({ config, db }).listen(0); await new Promise((ok) => servidor.once('listening', ok)); url = `http://127.0.0.1:${servidor.address().port}`;
});
beforeEach(() => duenio.query('TRUNCATE usuarios, invitaciones, sesiones, accesos, visitas, intentos RESTART IDENTITY CASCADE'));
after(async () => { servidor.closeAllConnections(); servidor.close(); await db.cerrar(); await duenio.end(); });

test('sin sesión no se ve nada privado', async () => {
  for (const r of ['/api/auth/yo', '/api/contenido', '/api/archivos/fotos/a%20b.jpg', '/api/admin/accesos']) assert.equal((await pedir(r)).estado, 401, r);
  assert.equal((await pedir('/api/salud')).estado, 200);
});

test('recorrido completo: registro, cofre, contenido, visitas y salir', async () => {
  const codigo = invitar('ana@prueba.mx');
  const datos = { nombre: 'Ana Núñez', correo: ' ANA@prueba.mx ', clave: CLAVE, codigo: codigo.toLowerCase() };
  const reg = await pedir('/api/auth/registro', { cuerpo: datos });
  assert.equal(reg.estado, 201); assert.deepEqual(reg.json.usuario, { nombre: 'Ana Núñez', correo: 'ana@prueba.mx', rol: 'usuario' });
  assert.match(reg.cab.get('set-cookie'), /HttpOnly.*SameSite=Strict/i);
  assert.equal((await pedir('/api/auth/registro', { cuerpo: { ...datos, correo: 'ana@prueba.mx' } })).estado, 400, 'código usado');
  const { cookie } = reg;
  assert.equal((await pedir('/api/contenido', { cookie })).json.error.codigo, 'COFRE_CERRADO');
  assert.equal((await pedir('/api/archivos/fotos/a%20b.jpg', { cookie })).json.error.codigo, 'COFRE_CERRADO');
  assert.equal((await pedir('/api/archivos/audios/saludo.mp3', { cookie })).estado, 200, 'el capitán habla desde el candado');
  assert.equal((await pedir('/api/archivos/audios/saludo.mp3')).estado, 401);
  assert.equal((await pedir('/api/archivos/textos/historia.json', { cookie })).estado, 403);
  assert.equal((await pedir('/api/cofre/abrir', { cookie, cuerpo: { clave: '000000' } })).json.error.codigo, 'CLAVE_INCORRECTA');
  await Promise.all(Array.from({ length: 5 }, () => pedir('/api/cofre/abrir', { cookie, cuerpo: { clave: '123456' } })));
  const c = await pedir('/api/contenido', { cookie });
  assert.deepEqual(c.json.historia, { portada: 'hola' }); assert.equal(c.json.carta, null, 'un texto que falta no rompe la página');
  assert.equal((await pedir('/api/archivos/textos/historia.json', { cookie })).estado, 404);
  assert.equal(c.json.visitas, 1, 'varias aperturas seguidas son una visita');
  assert.deepEqual(c.json.fotos.map((f) => f.url), ['/api/archivos/fotos/a%20b.jpg'], 'ni ocultas ni enlaces');
  assert.equal((await pedir(c.json.fotos[0].url, { cookie })).json, 'foto');
  for (const malo of ['/api/archivos/fotos/..%2Fsecreto.txt', '/api/archivos/fotos/enlace.jpg', '/api/archivos/..%2F/secreto.txt', '/api/archivos/__proto__/x', '/api/archivos/fotos/.oculta.jpg']) assert.equal((await pedir(malo, { cookie })).estado, 404, malo);
  await pedir('/api/cofre/cerrar', { cookie, cuerpo: {} }); assert.equal((await pedir('/api/contenido', { cookie })).estado, 403);
  await duenio.query("UPDATE visitas SET creada_en = now() - interval '31 minutes'");
  await pedir('/api/cofre/abrir', { cookie, cuerpo: { clave: '123456' } }); assert.equal((await pedir('/api/contenido', { cookie })).json.visitas, 2);
  assert.equal((await pedir('/api/auth/salir', { cookie, cuerpo: {} })).estado, 204);
  assert.equal((await pedir('/api/auth/yo', { cookie })).estado, 401, 'la sesión se borra en el servidor');
});

test('registro: exige invitación del mismo correo y contraseña fuerte', async () => {
  const codigo = invitar('ana@prueba.mx'), base = { nombre: 'Ana', correo: 'ana@prueba.mx', clave: CLAVE, codigo };
  assert.equal((await pedir('/api/auth/registro', { cuerpo: { ...base, correo: 'otra@prueba.mx' } })).json.error.codigo, 'INVITACION_INVALIDA');
  for (const clave of ['corta', 'aaaaaaaaaaaa', 'ana12345678']) assert.ok((await pedir('/api/auth/registro', { cuerpo: { ...base, clave } })).json.error.campos.clave, clave);
  assert.equal((await pedir('/api/auth/registro', { cuerpo: { ...base, rol: 'admin' } })).estado, 400, 'no se puede pedir el rol');
  assert.equal((await pedir('/api/auth/registro', { cuerpo: { ...base, nombre: '<script>' } })).estado, 400);
  const juntos = await Promise.all(Array.from({ length: 4 }, () => pedir('/api/auth/registro', { cuerpo: base })));
  assert.deepEqual(juntos.map((r) => r.estado).sort(), [201, 400, 400, 400], 'un código, una cuenta');
  await duenio.query('DELETE FROM usuarios'); const c2 = invitar('b@prueba.mx'); await duenio.query("UPDATE invitaciones SET expira_en = now() - interval '1 second'");
  assert.equal((await pedir('/api/auth/registro', { cuerpo: { ...base, correo: 'b@prueba.mx', codigo: c2 } })).estado, 400, 'vencida');
});

test('contraseñas, sesiones y códigos nunca se guardan legibles', async () => {
  const cookie = await crear('ana@prueba.mx');
  const { rows: [u] } = await duenio.query('SELECT clave_hash FROM usuarios'); assert.match(u.clave_hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  const { rows: [s] } = await duenio.query('SELECT * FROM sesiones'); assert.ok(!JSON.stringify(s).includes(cookie.split('=')[1]));
  await assert.rejects(duenio.query("UPDATE usuarios SET clave_hash = 'hola'"), /check constraint/);
});

test('inyección SQL: se rechaza o se trata como texto', async () => {
  const cookie = await crear('ana@prueba.mx', true);
  for (const x of ["' OR '1'='1", "ana@prueba.mx' --", "'; DROP TABLE usuarios; --", "x'/**/UNION/**/SELECT/**/1@prueba.mx"]) {
    assert.notEqual((await pedir('/api/auth/entrar', { cuerpo: { correo: x, clave: 'algo' } })).estado, 200);
    assert.equal((await pedir('/api/auth/entrar', { cuerpo: { correo: 'ana@prueba.mx', clave: x } })).estado, 401);
    assert.equal((await pedir(`/api/admin/accesos?resultado=${encodeURIComponent(x)}`, { cookie })).estado, 400);
    assert.equal((await pedir(`/api/admin/accesos?antesDe=${encodeURIComponent(x)}`, { cookie })).estado, 400);
  }
  for (const correo of [{ $ne: null }, ['a@b.mx'], 5, null]) assert.equal((await pedir('/api/auth/entrar', { cuerpo: { correo, clave: 'x' } })).estado, 400);
  assert.equal((await duenio.query('SELECT count(*)::int AS n FROM usuarios')).rows[0].n, 1);
});

test('fuerza bruta: 5 intentos, aunque lleguen todos juntos', async () => {
  await crear('ana@prueba.mx'); const red = ip(), mal = { correo: 'ana@prueba.mx', clave: 'incorrecta' };
  const r = await Promise.all(Array.from({ length: 20 }, () => pedir('/api/auth/entrar', { cuerpo: mal, red })));
  assert.equal(r.filter((x) => x.estado === 401).length, 5); assert.equal(r.filter((x) => x.estado === 429).length, 15);
  const bien = await pedir('/api/auth/entrar', { cuerpo: { ...mal, clave: CLAVE }, red }); assert.equal(bien.estado, 429, 'ni la correcta entra durante el bloqueo'); assert.ok(Number(bien.cab.get('retry-after')) > 0);
  assert.equal((await pedir('/api/auth/entrar', { cuerpo: { ...mal, clave: CLAVE } })).estado, 200, 'la dueña entra desde otra red');
  await duenio.query("UPDATE intentos SET expira_en = now() - interval '1 second'"); assert.equal((await pedir('/api/auth/entrar', { cuerpo: { ...mal, clave: CLAVE }, red })).estado, 200, 'se libera al pasar el tiempo');
});

test('fuerza bruta: inventar la IP o probar muchos correos no ayuda', async () => {
  const real = ip(); let e = [];
  for (let i = 0; i < 7; i++) e.push((await pedir('/api/auth/entrar', { cuerpo: { correo: 'x@prueba.mx', clave: 'mala' }, red: `10.0.0.${i}, ${real}` })).estado);
  assert.deepEqual(e, [401, 401, 401, 401, 401, 429, 429]);
  const red = ip(); e = await Promise.all(Array.from({ length: 34 }, (_, i) => pedir('/api/auth/entrar', { cuerpo: { correo: `u${i}@prueba.mx`, clave: 'mala' }, red }))); assert.equal(e.filter((x) => x.estado === 429).length, 4);
  assert.equal(redParaContar('2001:db8::1'), redParaContar('2001:db8:0:0:ffff::9')); assert.equal(redParaContar('::ffff:1.2.3.4'), '1.2.3.4');
});

test('la respuesta no revela qué correos existen', async () => {
  await crear('ana@prueba.mx');
  const medir = async (correo) => { const t = []; let r; for (let i = 0; i < 5; i++) { const a = performance.now(); r = await pedir('/api/auth/entrar', { cuerpo: { correo, clave: 'incorrecta' } }); t.push(performance.now() - a); } return [r.json, t.sort((a, b) => a - b)[2]]; };
  const [a, ta] = await medir('ana@prueba.mx'), [b, tb] = await medir('nadie@prueba.mx'); assert.deepEqual(a, b); assert.ok(Math.max(ta, tb) / Math.min(ta, tb) < 2.5, `${ta} vs ${tb}`);
});

test('la clave del cofre también tiene freno', async () => {
  const cookie = await crear('ana@prueba.mx'); const r = await Promise.all(Array.from({ length: 15 }, (_, i) => pedir('/api/cofre/abrir', { cookie, cuerpo: { clave: String(200000 + i) } })));
  assert.equal(r.filter((x) => x.estado === 400).length, 10); assert.equal((await pedir('/api/cofre/abrir', { cookie, cuerpo: { clave: '123456' } })).estado, 429);
});

test('bitácora: solo el administrador y solo lectura', async () => {
  const ana = await crear('ana@prueba.mx'), oli = await crear('oli@prueba.mx', true);
  await pedir('/api/auth/entrar', { cuerpo: { correo: 'desconocido@prueba.mx', clave: 'mala' } });
  for (const r of ['/api/admin/accesos', '/api/admin/resumen']) assert.equal((await pedir(r, { cookie: ana })).estado, 403);
  const a = await pedir('/api/admin/accesos?limite=2', { cookie: oli }); assert.equal(a.json.accesos.length, 2);
  assert.equal(a.json.accesos[0].correo, 'd***@prueba.mx'); assert.match(a.json.accesos[0].red, /^198\.51\.\d+\.x$/); assert.equal(a.json.accesos[0].dispositivo, 'teléfono');
  const b = await pedir(`/api/admin/accesos?limite=2&antesDe=${a.json.siguiente}`, { cookie: oli }); assert.equal(b.json.accesos.length, 1); assert.equal(b.json.siguiente, null);
  for (const metodo of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal((await pedir('/api/admin/accesos', { cookie: oli, metodo })).estado, 405);
  const s = await pedir('/api/admin/resumen', { cookie: oli }); assert.equal(s.json.exitos, 2); assert.equal(s.json.fallos, 1);
  await duenio.query("UPDATE usuarios SET rol = 'usuario'"); assert.equal((await pedir('/api/admin/accesos', { cookie: oli })).estado, 403, 'quitar el rol surte efecto al momento');
});

test('los permisos de la base respaldan lo anterior', async () => {
  await crear('ana@prueba.mx');
  for (const q of ['DELETE FROM vista_accesos', 'SELECT * FROM usuarios', 'INSERT INTO visitas (dispositivo) VALUES (1)']) await assert.rejects(db.lectura.query(q));
  for (const q of ['DELETE FROM accesos', "UPDATE accesos SET resultado = 'fallo'", "UPDATE usuarios SET rol = 'admin'", 'DROP TABLE usuarios', "INSERT INTO invitaciones (codigo_hash, correo, rol, expira_en) VALUES ('x', 'a@b.mx', 'admin', now())"]) await assert.rejects(db.app.query(q), /permission denied|must be owner/, q);
  await db.app.query('SELECT limpiar_vencidos()');
});

test('otros sitios, cuerpos raros y errores', async () => {
  const cuerpo = { correo: 'ana@prueba.mx', clave: 'x' };
  assert.equal((await pedir('/api/auth/entrar', { cuerpo, origen: 'https://malo.example' })).estado, 403); assert.equal((await pedir('/api/auth/entrar', { cuerpo, origen: null })).estado, 403);
  assert.equal((await pedir('/api/auth/entrar', { cuerpo: { ...cuerpo, clave: 'x'.repeat(20000) } })).estado, 413);
  const r = await fetch(`${url}/api/auth/entrar`, { method: 'POST', headers: { Origin: ORIGEN, 'Content-Type': 'application/json', 'X-Forwarded-For': ip() }, body: '{malo' }); assert.equal(r.status, 400); assert.ok(!(await r.text()).includes('SyntaxError'));
  const s = await pedir('/api/salud'); assert.equal(s.cab.get('x-powered-by'), null); assert.match(s.cab.get('content-security-policy'), /default-src 'none'/);
  assert.throws(() => leerConfig({ ...env, SECRETO_HMAC: 'corto' }), (e) => /SECRETO_HMAC/.test(e.message) && !e.message.includes('corto\n'));
});

test('cambiar la contraseña cierra las sesiones abiertas', async () => {
  const cookie = await crear('ana@prueba.mx'), nueva = cli('cambiar-clave', 'ana@prueba.mx').match(/: (\S+)\n/)[1];
  assert.equal((await pedir('/api/auth/yo', { cookie })).estado, 401); assert.equal((await pedir('/api/auth/entrar', { cuerpo: { correo: 'ana@prueba.mx', clave: nueva } })).estado, 200);
});

test('la API no entrega páginas', async () => {
  for (const r of ['/', '/entrar', '/index.html', '/almacen/fotos/a%20b.jpg', '/.env']) { const p = await pedir(r); assert.equal(p.estado, 404, r); assert.equal(p.json.error.codigo, 'NO_ENCONTRADO'); }
});
