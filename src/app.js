import express from 'express';
import { crearAdminController } from './controllers/admin.controller.js';
import { crearAuthController } from './controllers/auth.controller.js';
import { crearCofreController } from './controllers/cofre.controller.js';
import { crearContenidoController } from './controllers/contenido.controller.js';
import { crearGoogleController } from './controllers/google.controller.js';
import { cabeceras, limiteGeneral } from './middleware/cabeceras.js';
import { manejarErrores, noEncontrado } from './middleware/errores.js';
import { mismoOrigen } from './middleware/proteccion.js';
import { crearSesiones, exigirAdmin } from './middleware/sesion.js';
import { adminRoutes } from './routes/admin.routes.js';
import { authRoutes } from './routes/auth.routes.js';
import { cofreRoutes } from './routes/cofre.routes.js';
import { contenidoRoutes } from './routes/contenido.routes.js';
import { googleRoutes } from './routes/google.routes.js';
import { crearAlmacen } from './services/almacen.js';
import { crearBitacora } from './services/bitacora.js';
import { crearFreno } from './services/frenoIntentos.js';
import { crearGoogle } from './services/google.js';

export function crearApp({ config, db, google = crearGoogle(config) }) {
  const app = express();
  const sesiones = crearSesiones(db, config);
  const piezas = { config, db, sesiones, google, anotar: crearBitacora(db), freno: crearFreno(db, config.SECRETO_HMAC), almacen: crearAlmacen(config.CARPETA_ALMACEN) };

  app.disable('x-powered-by');
  app.set('trust proxy', config.PROXIES_CONFIABLES);
  app.set('query parser', 'simple');

  app.use(cabeceras(config));
  app.get('/api/salud', async (_req, res) => { await db.app.query('SELECT 1'); res.json({ estado: 'ok' }); });
  app.use('/api', limiteGeneral(), mismoOrigen(config.ORIGENES_PERMITIDOS), express.json({ limit: '10kb', strict: true }));

  app.use('/api/auth', authRoutes(crearAuthController(piezas), sesiones));
  app.use('/api/auth/google', googleRoutes(crearGoogleController(piezas)));
  app.use('/api/admin', sesiones.exigir, exigirAdmin, adminRoutes(crearAdminController(piezas)));
  app.use('/api/cofre', sesiones.exigir, cofreRoutes(crearCofreController(piezas)));
  app.use('/api', sesiones.exigir, contenidoRoutes(crearContenidoController(piezas)));

  app.use(noEncontrado, manejarErrores);
  return app;
}
