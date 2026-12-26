# AniversarioKO · Backend

API privada de AniversarioKO: cuentas con invitación, cofre con clave, contenido, visitas y bitácora de accesos.
No contiene ni entrega páginas: el frontend vive en su propio repositorio y solo consume `/api`.
Node 22.9 o superior, Express 5 y PostgreSQL 17.

## Estructura

```
backend/
├─ src/
│  ├─ config/        variables de entorno y conexión a la base
│  ├─ routes/        qué dirección llama a qué función
│  ├─ controllers/   qué hace cada función
│  ├─ schemas/       reglas de los datos que llegan
│  ├─ middleware/    sesión, roles, cabeceras y errores
│  ├─ services/      freno de intentos y almacén de archivos
│  ├─ utils/         cifrado y ayudas
│  ├─ app.js         arma la aplicación
│  └─ servidor.js    la enciende y la apaga
├─ db/migraciones/   tablas y permisos
├─ scripts/          comandos de administración
├─ pruebas/          pruebas automáticas y api.http
├─ almacen/          fotos, pdf, audios y textos (fuera de git)
├─ docker-compose.yml   solo PostgreSQL
└─ ecosystem.config.cjs PM2
```

## Primera instalación

```bash
npm ci
npm run configurar      # crea .env y .env.admin
npm run bd:iniciar      # PostgreSQL en 127.0.0.1:5433
npm run bd:migrar
```

En tu computadora: `npm run dev`. En el servidor:

```bash
pm2 start ecosystem.config.cjs
pm2 save
curl http://127.0.0.1:3100/api/salud
```

## Actualizar el servidor

```bash
git pull --ff-only
npm ci
npm run bd:migrar
pm2 restart aniversario-api
```

## Comandos

| Comando | Para qué |
|---|---|
| `npm run usuarios:invitar -- correo@ejemplo.com` | Invitar a alguien (un uso, 7 días) |
| `npm run usuarios:invitar -- correo@ejemplo.com --admin` | Invitar a un administrador |
| `npm run usuarios:clave -- correo@ejemplo.com` | Contraseña nueva y cierre de sus sesiones |
| `npm run google:id -- ID` | Encender el botón de Google |
| `npm run bd:respaldar` | Copia de la base en `respaldos/` |
| `npm test` | Pruebas (necesitan una base vacía y desechable) |

## Entrar con Google

Usa el botón oficial, que solo necesita el **ID de cliente web** (es público; no hay secreto).

1. En https://console.cloud.google.com/auth/clients abre tu cliente de tipo *Aplicación web*.
2. En **Orígenes autorizados de JavaScript** agrega la dirección de la página, sin nada después del puerto: `https://equipo.red.ts.net:10000`
3. En el servidor: `npm run google:id -- EL_ID` y `pm2 restart aniversario-api`. El botón aparece solo.

## Almacén

`almacen/` no va en git porque es personal. Se copia una vez al servidor y solo se entrega a quien inició sesión y abrió el cofre.
Una imagen nueva en `almacen/fotos/` aparece sola; su título y descripción van en `almacen/fotos/fotos.json`.
Los poemas y la carta están en `almacen/textos/`; al guardar un cambio se ve al recargar la página.

## API

| Método y ruta | Quién |
|---|---|
| `GET /api/salud` | todos |
| `POST /api/auth/registro` · `nombre, correo, clave, codigo` | con invitación |
| `POST /api/auth/entrar` · `correo, clave` | todos |
| `GET /api/auth/google`, `POST /api/auth/google` · `credencial` | todos |
| `GET /api/auth/yo`, `POST /api/auth/salir` | con sesión |
| `POST /api/cofre/abrir` · `clave`, `POST /api/cofre/cerrar` | con sesión |
| `GET /api/archivos/audios/:nombre` | con sesión |
| `GET /api/contenido`, `GET /api/archivos/:tipo/:nombre` | cofre abierto |
| `GET /api/admin/accesos`, `GET /api/admin/resumen` | administrador |

Errores: `{ "error": { "codigo": "...", "mensaje": "..." } }`

## Seguridad

- Contraseñas con Argon2id; sesiones y códigos guardados como huella HMAC.
- Cookie `HttpOnly`, `Secure` y `SameSite=Strict` de 7 días.
- Google confirma el correo, pero no abre la puerta: solo entra quien ya tiene cuenta o una invitación vigente.
- Consultas con parámetros y validación previa de cada dato.
- Por 15 minutos: 5 intentos por cuenta y red, 30 por red, 60 por cuenta y 10 para el cofre.
- La bitácora se lee con un usuario de PostgreSQL que solo puede consultar. La API agrega accesos, pero no los edita.
- `.env.admin` guarda la clave del dueño de la base; la API nunca la carga.
- La red se guarda incompleta (`189.203.10.x`) y los accesos se borran a los 180 días.

## Relación con el frontend

Son dos procesos separados. Tailscale recibe la visita y la reparte según la dirección:

```
https://equipo.red.ts.net:10000/api/*  →  backend   127.0.0.1:3100
https://equipo.red.ts.net:10000/*      →  frontend  127.0.0.1:3200
```

Al compartir dirección, la cookie de sesión puede ser `SameSite=Strict` y no hace falta abrir CORS.
