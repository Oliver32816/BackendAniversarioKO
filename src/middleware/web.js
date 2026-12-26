import express, { Router } from 'express';
import { join } from 'node:path';

/** Entrega el frontend ya compilado. Web y API comparten dirección, así la cookie de sesión no sale del sitio. */
export function servirWeb(carpeta) {
  const r = Router();
  r.use('/assets', express.static(join(carpeta, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  r.use(express.static(carpeta, { index: false, cacheControl: false }));
  r.get('/{*ruta}', (_req, res, next) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root: carpeta, cacheControl: false }, (e) => { if (e && !res.headersSent) next(e.code === 'ENOENT' ? undefined : e); });
  });
  return r;
}
