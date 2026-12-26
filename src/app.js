import express from 'express';
import { crearAdminController } from './controllers/admin.controller.js';
import { crearAuthController } from './controllers/auth.controller.js';
import { crearCofreController } from './controllers/cofre.controller.js';
import { crearContenidoController } from './controllers/contenido.controller.js';
import { cabeceras, limiteGeneral } from './middleware/cabeceras.js';
import { manejarErrores, noEncontrado } from './middleware/errores.js';
import { mismoOrigen } from './middleware/proteccion.js';
import { crearSesiones, exigirAdmin, exigirCofre } from './middleware/sesion.js';
import { servirWeb } from './middleware/web.js';
import { adminRoutes } from './routes/admin.routes.js';
import { authRoutes } from './routes/auth.routes.js';
import { cofreRoutes } from './routes/cofre.routes.js';
import { contenidoRoutes } from './routes/contenido.routes.js';
import { crearAlmacen } from './services/almacen.js';
import { crearFreno } from './services/frenoIntentos.js';

export function crearApp({ config, db }) {
  const app = express();
  const sesiones = crearSesiones(db, config);
  const piezas = { config, db, sesiones, freno: crearFreno(db, config.SECRETO_HMAC), almacen: crearAlmacen(config.CARPETA_ALMACEN) };

  app.disable('x-powered-by');
  app.set('trust proxy', config.PROXIES_CONFIABLES);
  app.set('query parser', 'simple');

  app.use('/api', cabeceras.api(config));
  app.get('/api/salud', async (_req, res) => { await db.app.query('SELECT 1'); res.json({ estado: 'ok' }); });
  app.use('/api', limiteGeneral(), mismoOrigen(config.ORIGENES_PERMITIDOS), express.json({ limit: '10kb', strict: true }));

  app.use('/api/auth', authRoutes(crearAuthController(piezas), sesiones));
  app.use('/api/admin', sesiones.exigir, exigirAdmin, adminRoutes(crearAdminController(piezas)));
  app.use('/api/cofre', sesiones.exigir, cofreRoutes(crearCofreController(piezas)));
  app.use('/api', sesiones.exigir, exigirCofre, contenidoRoutes(crearContenidoController(piezas)));

  if (config.CARPETA_WEB) app.use(cabeceras.web(config), servirWeb(config.CARPETA_WEB));
  app.use(noEncontrado, manejarErrores);
  return app;
}
