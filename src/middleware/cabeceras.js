import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { ErrorHttp } from '../utils/ErrorHttp.js';
import { redParaContar } from '../utils/cliente.js';

const conPolitica = (config, directives) => helmet({
  contentSecurityPolicy: { useDefaults: false, directives: { baseUri: ["'none'"], objectSrc: ["'none'"], frameAncestors: ["'self'"], ...directives } },
  strictTransportSecurity: config.COOKIE_SEGURA,
});

export const cabeceras = {
  api: (config) => [
    conPolitica(config, { defaultSrc: ["'none'"], formAction: ["'none'"] }),
    (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); },
  ],
  // La página solo carga código propio; el único sitio externo permitido son los videos
  web: (config) => conPolitica(config, {
    defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], frameSrc: ["'self'", 'https://www.youtube-nocookie.com'], formAction: ["'self'"],
  }),
};

export const limiteGeneral = () => rateLimit({
  windowMs: 60_000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (req) => redParaContar(req.ip),
  handler: (_req, _res, next) => next(new ErrorHttp(429, 'DEMASIADAS_PETICIONES', 'Vas muy rápido. Espera un minuto.', { espera: 60 })),
});
