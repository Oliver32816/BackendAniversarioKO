import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { ErrorHttp } from '../utils/ErrorHttp.js';
import { redParaContar } from '../utils/cliente.js';

/** Esta API solo entrega datos y archivos; nunca páginas ni código. */
export const cabeceras = (config) => [
  helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"], frameAncestors: ["'self'"] } },
    strictTransportSecurity: config.COOKIE_SEGURA,
  }),
  (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); },
];

export const limiteGeneral = () => rateLimit({
  windowMs: 60_000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (req) => redParaContar(req.ip),
  handler: (_req, _res, next) => next(new ErrorHttp(429, 'DEMASIADAS_PETICIONES', 'Vas muy rápido. Espera un minuto.', { espera: 60 })),
});
