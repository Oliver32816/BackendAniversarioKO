// Necesita un PostgreSQL vacío de pruebas. Variables: DB_HOST, DB_PUERTO, DB_NOMBRE, DB_DUENIO_USUARIO, DB_DUENIO_CLAVE
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { crearApp } from '../src/app.js';
import { leerConfig } from '../src/config/entorno.js';
import { crearDb } from '../src/config/baseDatos.js';
import { crearGoogle } from '../src/services/google.js';
import { redParaContar } from '../src/utils/cliente.js';

const S = (c) => c.repeat(40), ORIGEN = 'http://localhost:5173';
const carpeta = mkdtempSync(join(tmpdir(), 'ani-'));
for (const t of ['fotos', 'pdf', 'audios', 'textos', 'musica']) mkdirSync(join(carpeta, t));
writeFileSync(join(carpeta, 'fotos', 'a b.jpg'), 'foto'); writeFileSync(join(carpeta, 'fotos', '.oculta.jpg'), 'x'); writeFileSync(join(carpeta, 'secreto.txt'), 'no');
writeFileSync(join(carpeta, 'audios', 'saludo.mp3'), 'voz'); writeFileSync(join(carpeta, 'textos', 'historia.json'), '{"portada":"hola"}');
writeFileSync(join(carpeta, 'musica', 'fondo.mp3'), 'cancion');
symlinkSync('/etc/passwd', join(carpeta, 'fotos', 'enlace.jpg'));
const env = { ...process.env, DB_APP_CLAVE: S('a'), DB_LECTURA_CLAVE: S('b'), SECRETO_HMAC: S('c'), CLAVE_COFRE: '123456', ORIGENES_PERMITIDOS: ORIGEN, COOKIE_SEGURA: 'false', PROXIES_CONFIABLES: '1', CARPETA_ALMACEN: carpeta };
const cli = (archivo, ...args) => execFileSync('node', [`scripts/${archivo}.js`, ...args], { env, encoding: 'utf8' });
const config = leerConfig(env);
let db, servidor, url, duenio, n = 0;
const ip = () => `198.51.${Math.floor(++n / 250)}.${(n % 250) + 1}`;

async function pedir(ruta, { cuerpo, cookie, red = ip(), metodo = cuerpo ? 'POST' : 'GET', origen = ORIGEN, extra, ua = 'Mozilla/5.0 (Linux; Android 15) Chrome/130 Mobile' } = {}) {
  const r = await fetch(url + ruta, { method: metodo, headers: { ...(origen && { Origin: origen }), 'X-Forwarded-For': red, 'User-Agent': ua, ...extra, ...(cuerpo && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) }, body: cuerpo && JSON.stringify(cuerpo) });
  const texto = await r.text(); let json; try { json = JSON.parse(texto); } catch { json = texto; }
  return { estado: r.status, json, cab: r.headers, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const CLAVE = 'barco verde 27 olas';
const crear = async (correo, rol) => {
  const { cookie } = await pedir('/api/auth/registro', { cuerpo: { nombre: 'Ana Prueba', correo, clave: CLAVE } });
  if (rol) await duenio.query('UPDATE usuarios SET rol = $1 WHERE correo = $2', [rol, correo]);
  return cookie;
};

before(async () => {
  cli('migrar'); cli('migrar'); // repetirla no debe romper nada
  duenio = new pg.Client({ host: env.DB_HOST, port: env.DB_PUERTO, database: env.DB_NOMBRE, user: env.DB_DUENIO_USUARIO, password: env.DB_DUENIO_CLAVE }); await duenio.connect();
  db = crearDb(config); servidor = crearApp({ config, db }).listen(0); await new Promise((ok) => servidor.once('listening', ok)); url = `http://127.0.0.1:${servidor.address().port}`;
});
beforeEach(() => duenio.query('TRUNCATE usuarios, sesiones, accesos, visitas, intentos RESTART IDENTITY CASCADE'));
after(async () => { servidor.closeAllConnections(); servidor.close(); await db.cerrar(); await duenio.end(); });

test('sin sesión no se ve nada privado', async () => {
  for (const r of ['/api/auth/yo', '/api/contenido', '/api/archivos/fotos/a%20b.jpg', '/api/admin/accesos']) assert.equal((await pedir(r)).estado, 401, r);
  assert.equal((await pedir('/api/salud')).estado, 200);
});

test('recorrido completo: registro, cofre, contenido, visitas y salir', async () => {
  const datos = { nombre: 'Ana Núñez', correo: ' ANA@prueba.mx ', clave: CLAVE };
  const reg = await pedir('/api/auth/registro', { cuerpo: datos });
  assert.equal(reg.estado, 201); assert.deepEqual(reg.json.usuario, { nombre: 'Ana Núñez', correo: 'ana@prueba.mx', rol: 'usuario' });
  assert.match(reg.cab.get('set-cookie'), /HttpOnly.*SameSite=Strict/i);
  assert.equal((await pedir('/api/auth/registro', { cuerpo: { ...datos, correo: 'ana@prueba.mx' } })).json.error.codigo, 'CORREO_EN_USO');
  const { cookie } = reg;
  assert.equal((await pedir('/api/contenido', { cookie })).json.error.codigo, 'COFRE_CERRADO');
  assert.equal((await pedir('/api/archivos/fotos/a%20b.jpg', { cookie })).json.error.codigo, 'COFRE_CERRADO');
  assert.equal((await pedir('/api/archivos/audios/saludo.mp3', { cookie })).estado, 200, 'el capitán habla desde el candado');
  assert.equal((await pedir('/api/archivos/audios/saludo.mp3')).estado, 401);
  for (const x of ['textos/historia.json', 'musica/fondo.mp3']) assert.equal((await pedir(`/api/archivos/${x}`, { cookie })).estado, 403);
  assert.equal((await pedir('/api/cofre/abrir', { cookie, cuerpo: { clave: '000000' } })).json.error.codigo, 'CLAVE_INCORRECTA');
  await Promise.all(Array.from({ length: 5 }, () => pedir('/api/cofre/abrir', { cookie, cuerpo: { clave: '123456' } })));
  const c = await pedir('/api/contenido', { cookie });
  assert.equal(c.json.musica, '/api/archivos/musica/fondo.mp3'); assert.equal((await pedir(c.json.musica, { cookie })).estado, 200);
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

test('registro: abierto, con contraseña fuerte y siempre como usuario', async () => {
  const base = { nombre: 'Ana', correo: 'ana@prueba.mx', clave: CLAVE };
  for (const clave of ['corta', 'aaaaaaaaaaaa', 'ana12345678']) assert.ok((await pedir('/api/auth/registro', { cuerpo: { ...base, clave } })).json.error.campos.clave, clave);
  assert.equal((await pedir('/api/auth/registro', { cuerpo: { ...base, rol: 'admin' } })).estado, 400, 'no se puede pedir el rol');
  assert.equal((await pedir('/api/auth/registro', { cuerpo: { ...base, nombre: '<script>' } })).estado, 400);
  const juntos = await Promise.all(Array.from({ length: 4 }, () => pedir('/api/auth/registro', { cuerpo: base })));
  assert.deepEqual(juntos.map((r) => r.estado).sort(), [201, 409, 409, 409], 'un correo, una cuenta');
  await assert.rejects(db.app.query("INSERT INTO usuarios (nombre, correo, clave_hash, rol) VALUES ('X', 'x@x.mx', '$argon2id$x', 'admin')"), /permission denied/, 'ni la aplicación puede elegir el rol');
  const red = ip(), muchos = []; for (let i = 0; i < 12; i++) muchos.push((await pedir('/api/auth/registro', { red, cuerpo: { ...base, correo: `n${i}@prueba.mx` } })).estado); assert.equal(muchos.filter((x) => x === 429).length, 2);
});

test('contraseñas, sesiones y códigos nunca se guardan legibles', async () => {
  const cookie = await crear('ana@prueba.mx');
  const { rows: [u] } = await duenio.query('SELECT clave_hash FROM usuarios'); assert.match(u.clave_hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  const { rows: [s] } = await duenio.query('SELECT * FROM sesiones'); assert.ok(!JSON.stringify(s).includes(cookie.split('=')[1]));
  await assert.rejects(duenio.query("UPDATE usuarios SET clave_hash = 'hola'"), /check constraint/);
});

test('inyección SQL: se rechaza o se trata como texto', async () => {
  const cookie = await crear('ana@prueba.mx', 'admin');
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
  const ana = await crear('ana@prueba.mx'), oli = await crear('oli@prueba.mx', 'admin');
  await pedir('/api/auth/entrar', { cuerpo: { correo: 'desconocido@prueba.mx', clave: 'mala' } });
  for (const r of ['/api/admin/accesos', '/api/admin/resumen']) assert.equal((await pedir(r, { cookie: ana })).estado, 403);
  const a = await pedir('/api/admin/accesos?limite=2', { cookie: oli }); assert.equal(a.json.accesos.length, 2);
  assert.equal(a.json.accesos[0].correo, 'd***@prueba.mx'); assert.match(a.json.accesos[0].red, /^198\.51\.\d+\.x$/); assert.equal(a.json.accesos[0].dispositivo, 'teléfono');
  const b = await pedir(`/api/admin/accesos?limite=2&antesDe=${a.json.siguiente}`, { cookie: oli }); assert.equal(b.json.accesos.length, 1); assert.equal(b.json.siguiente, null);
  for (const metodo of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal((await pedir('/api/admin/accesos', { cookie: oli, metodo })).estado, 404);
  const s = await pedir('/api/admin/resumen', { cookie: oli }); assert.equal(s.json.exitos, 2); assert.equal(s.json.fallos, 1);
  await duenio.query("UPDATE usuarios SET rol = 'usuario'"); assert.equal((await pedir('/api/admin/accesos', { cookie: oli })).estado, 403, 'quitar el rol surte efecto al momento');
});

test('los permisos de la base respaldan lo anterior', async () => {
  await crear('ana@prueba.mx');
  for (const q of ['DELETE FROM vista_accesos', 'SELECT * FROM usuarios', 'INSERT INTO visitas (dispositivo) VALUES (1)']) await assert.rejects(db.lectura.query(q));
  for (const q of ['DELETE FROM accesos', "UPDATE accesos SET resultado = 'fallo'", "UPDATE usuarios SET rol = 'admin'", 'DROP TABLE usuarios', ]) await assert.rejects(db.app.query(q), /permission denied|must be owner/, q);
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

/** Google de mentira: firma igual que el verdadero, para probar también la comprobación. */
const CLIENTE = '123-abc.apps.googleusercontent.com';
async function conGoogle(tarea) {
  const buena = await generateKeyPair('RS256'), mala = await generateKeyPair('RS256');
  const llaves = createServer(async (_q, s) => { s.setHeader('Content-Type', 'application/json'); s.end(JSON.stringify({ keys: [{ ...(await exportJWK(buena.publicKey)), kid: 'k1', alg: 'RS256' }] })); }).listen(0);
  await new Promise((ok) => llaves.once('listening', ok));
  const conf = leerConfig({ ...env, GOOGLE_CLIENTE_ID: CLIENTE });
  const s = crearApp({ config: conf, db, google: crearGoogle(conf, `http://127.0.0.1:${llaves.address().port}`) }).listen(0); await new Promise((ok) => s.once('listening', ok));
  const antes = url; url = `http://127.0.0.1:${s.address().port}`; const avisos = console.warn; console.warn = () => {};
  const preparar = async () => { const r = await pedir('/api/auth/google'); assert.equal(r.json.cliente, CLIENTE); return { nonce: r.json.nonce, cookie: r.cookie, cab: r.cab }; };
  const entrar = async (persona, { conMala, cookie, origen } = {}) => {
    const p = await preparar(), { nonce = p.nonce, aud = CLIENTE, iss = 'https://accounts.google.com', exp = '5m', ...datos } = persona;
    const credencial = await new SignJWT({ nonce, ...datos }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign((conMala ? mala : buena).privateKey);
    const r = await pedir('/api/auth/google', { cuerpo: { credencial }, cookie: cookie === undefined ? p.cookie : cookie, origen });
    return { ...r, codigo: r.json.error?.codigo };
  };
  try { await tarea(entrar, preparar); } finally { url = antes; console.warn = avisos; for (const x of [s, llaves]) { x.closeAllConnections(); x.close(); } }
}
const gmail = (n) => ({ sub: `g-${n}`, email: `${n}@gmail.com`, email_verified: true, given_name: 'Karlita' });
const cuantos = async () => (await duenio.query('SELECT count(*)::int AS n FROM usuarios')).rows[0].n;

test('Google: cualquiera entra, y nadie se queda con un correo ajeno', () => conGoogle(async (entrar, preparar) => {
  assert.match((await preparar()).cab.get('set-cookie'), /HttpOnly.*SameSite=Strict/i);
  const r = await entrar(gmail('kar')); assert.deepEqual(r.json.usuario, { nombre: 'Karlita', correo: 'kar@gmail.com', rol: 'usuario' });
  assert.deepEqual((await pedir('/api/auth/yo', { cookie: r.cookie })).json.usuario, r.json.usuario);
  assert.equal((await entrar(gmail('kar'))).estado, 200, 'vuelve a entrar'); assert.equal(await cuantos(), 1);
  assert.equal((await pedir('/api/auth/entrar', { cuerpo: { correo: 'kar@gmail.com', clave: 'cualquiera1' } })).estado, 401, 'sin contraseña no se entra por contraseña');
  assert.equal((await entrar({ ...gmail('kar'), sub: 'otro-id' })).codigo, 'CORREO_EN_USO');
  // Alguien aparta el correo antes que su dueña: al entrar ella con Google, el otro queda fuera
  const intruso = await crear('ana@gmail.com'); assert.equal((await entrar(gmail('ana'))).estado, 200);
  assert.equal((await pedir('/api/auth/yo', { cookie: intruso })).estado, 401); assert.equal((await pedir('/api/auth/entrar', { cuerpo: { correo: 'ana@gmail.com', clave: CLAVE } })).estado, 401);
  // Una cuenta ya confirmada conserva contraseña y rol
  await crear('oli@gmail.com', 'superusuario'); await duenio.query("UPDATE usuarios SET correo_verificado = true WHERE correo = 'oli@gmail.com'");
  assert.equal((await entrar(gmail('oli'))).json.usuario.rol, 'superusuario'); assert.equal((await pedir('/api/auth/entrar', { cuerpo: { correo: 'oli@gmail.com', clave: CLAVE } })).estado, 200);
}));

test('Google: rechaza credenciales falsas o robadas', () => conGoogle(async (entrar, preparar) => {
  await crear('kar@otro.mx'); await crear('kar@gmail.com'); const k = gmail('kar'), ajena = (await preparar()).cookie;
  for (const [d, o] of [[k, { conMala: true }], [{ ...k, aud: 'otra-pagina' }], [{ ...k, iss: 'https://malo.mx' }], [{ ...k, nonce: 'viejo' }], [{ ...k, exp: '-1h' }], [k, { cookie: '' }], [k, { cookie: ajena }]]) assert.equal((await entrar(d, o)).codigo, 'GOOGLE_NO_VALIDO');
  assert.equal((await entrar(k, { origen: 'https://malo.mx' })).estado, 403);
  for (const d of [{ ...k, email_verified: false }, { ...k, email: 'kar@otro.mx' }]) assert.equal((await entrar(d)).codigo, 'CORREO_EN_USO', 'correo que Google no administra');
  assert.equal((await entrar({ ...k, email: 'kar@otro.mx', hd: 'otro.mx' })).estado, 200, 'correo de escuela o empresa'); assert.equal(await cuantos(), 2);
  const red = ip(), muchos = await Promise.all(Array.from({ length: 33 }, () => pedir('/api/auth/google', { cuerpo: { credencial: 'x'.repeat(40) }, red }))); assert.equal(muchos.filter((x) => x.estado === 429).length, 3);
  await assert.rejects(db.app.query("UPDATE usuarios SET rol = 'admin'"), /permission denied/);
}));

test('Google apagado: la API arranca igual', async () => {
  assert.deepEqual((await pedir('/api/auth/google')).json, { cliente: null }); assert.equal((await pedir('/api/auth/google', { cuerpo: { credencial: 'x'.repeat(40) } })).estado, 404);
  assert.throws(() => leerConfig({ ...env, GOOGLE_CLIENTE_ID: 'cualquier-cosa' }), /googleusercontent/);
});

test('cuentas: el superusuario administra solo desde Tailscale; el admin consulta', async () => {
  const ana = await crear('ana@prueba.mx'), adm = await crear('adm@prueba.mx', 'admin'), sup = await crear('sup@prueba.mx', 'superusuario'); await crear('sup2@prueba.mx', 'superusuario');
  const ids = Object.fromEntries((await duenio.query('SELECT split_part(correo, $1, 1) AS n, id::text FROM usuarios', ['@'])).rows.map((x) => [x.n, x.id]));
  const TS = { red: '100.101.2.3', extra: { 'Tailscale-User-Login': 'oli@github' } }, u = (n, r = '') => `/api/admin/usuarios/${ids[n]}${r}`;
  const rol = (cookie, n, valor, o = TS) => pedir(u(n, '/rol'), { cookie, metodo: 'PUT', cuerpo: { rol: valor }, ...o });
  assert.equal((await pedir('/api/admin/usuarios', { cookie: ana })).estado, 403);
  const vista = await pedir('/api/admin/usuarios', { cookie: adm, ...TS }); assert.equal(vista.json.usuarios.length, 4); assert.equal(vista.json.gestiona, false); assert.ok(!JSON.stringify(vista.json).includes('argon2'));
  assert.equal((await pedir('/api/admin/usuarios', { cookie: sup })).json.gestiona, false); assert.equal((await pedir('/api/admin/usuarios', { cookie: sup, ...TS })).json.gestiona, true);
  assert.equal((await rol(adm, 'ana', 'admin')).json.error.codigo, 'SOLO_LECTURA'); assert.equal((await rol(ana, 'ana', 'admin')).json.error.codigo, 'SIN_PERMISO');
  for (const o of [{}, { extra: TS.extra }, { red: TS.red }, { ...TS, extra: { ...TS.extra, 'Tailscale-Funnel-Request': '?1' } }, { red: `${TS.red}, 189.1.2.3`, extra: TS.extra }]) assert.equal((await rol(sup, 'ana', 'admin', o)).json.error.codigo, 'SIN_TAILSCALE');
  assert.equal((await rol(sup, 'ana', 'admin', { ...TS, origen: 'https://malo.mx' })).json.error.codigo, 'ORIGEN_NO_PERMITIDO');
  assert.equal((await rol(sup, 'ana', 'superusuario')).estado, 400); assert.equal((await rol(sup, 'ana', 'admin')).estado, 204);
  assert.equal((await pedir('/api/admin/accesos', { cookie: ana })).estado, 200, 'el permiso vale al instante'); await rol(sup, 'ana', 'usuario'); assert.equal((await pedir('/api/admin/accesos', { cookie: ana })).estado, 403);
  const editar = (n, cuerpo) => pedir(u(n), { cookie: sup, metodo: 'PATCH', cuerpo, ...TS });
  assert.equal((await editar('ana', { nombre: 'Ana Luz', correo: 'LUZ@prueba.mx' })).estado, 204); assert.equal((await pedir('/api/auth/yo', { cookie: ana })).json.usuario.correo, 'luz@prueba.mx');
  assert.equal((await editar('ana', { nombre: 'Ana', correo: 'adm@prueba.mx' })).json.error.codigo, 'CORREO_EN_USO'); assert.equal((await editar('ana', { nombre: '<b>', correo: 'luz@prueba.mx' })).estado, 400);
  assert.equal((await editar('sup', { nombre: 'Oli', correo: 'sup@prueba.mx' })).estado, 204, 'puede editar sus datos');
  const borrar = (n) => pedir(u(n), { cookie: sup, metodo: 'DELETE', ...TS });
  for (const n of ['sup', 'sup2']) { assert.equal((await borrar(n)).json.error.codigo, 'CUENTA_PROTEGIDA'); assert.equal((await rol(sup, n, 'usuario')).estado, 409); } assert.equal((await editar('sup2', { nombre: 'Xx', correo: 'x@x.mx' })).estado, 409);
  assert.equal((await borrar('ana')).estado, 204); assert.equal((await pedir('/api/auth/yo', { cookie: ana })).estado, 401, 'se cierran sus sesiones'); assert.equal((await borrar('ana')).estado, 409);
  assert.equal((await db.app.query("SELECT cambiar_rol($1, $1, 'admin') AS id", [ids.adm])).rows[0].id, null, 'la base también lo comprueba');
  assert.equal((await pedir('/api/admin/accesos/1', { cookie: sup, metodo: 'DELETE', ...TS })).estado, 404, 'los registros no se borran'); assert.throws(() => cli('superusuario', 'nadie@prueba.mx'));
  assert.match(cli('superusuario', 'ADM@prueba.mx'), /superusuario/);
});
