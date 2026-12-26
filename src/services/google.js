import { createRemoteJWKSet, jwtVerify } from 'jose';
import { retoPkce } from '../utils/cifrado.js';

const DIRECCIONES = {
  permiso: 'https://accounts.google.com/o/oauth2/v2/auth',
  canje: 'https://oauth2.googleapis.com/token',
  llaves: 'https://www.googleapis.com/oauth2/v3/certs',
};

/** Habla con Google (OpenID Connect con PKCE). Devuelve null si no está configurado. */
export function crearGoogle(config, direcciones = DIRECCIONES) {
  if (!config.GOOGLE_CLIENTE_ID) return null;
  const regreso = `${config.ORIGENES_PERMITIDOS[0]}/api/auth/google/respuesta`;
  const llaves = createRemoteJWKSet(new URL(direcciones.llaves));

  return {
    direccion: ({ estado, nonce, verificador }) => `${direcciones.permiso}?${new URLSearchParams({
      client_id: config.GOOGLE_CLIENTE_ID, redirect_uri: regreso, response_type: 'code', scope: 'openid email profile',
      state: estado, nonce, code_challenge: retoPkce(verificador), code_challenge_method: 'S256', prompt: 'select_account',
    })}`,

    /** Cambia el código por los datos de la persona y comprueba que de verdad los firmó Google para esta página. */
    async identificar({ codigo, nonce, verificador }) {
      const r = await fetch(direcciones.canje, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          code: codigo, client_id: config.GOOGLE_CLIENTE_ID, client_secret: config.GOOGLE_CLIENTE_SECRETO,
          redirect_uri: regreso, grant_type: 'authorization_code', code_verifier: verificador,
        }),
      });
      const cuerpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`Google rechazó el canje: ${cuerpo.error ?? r.status}`);
      const { payload: p } = await jwtVerify(cuerpo.id_token, llaves, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: config.GOOGLE_CLIENTE_ID, algorithms: ['RS256'], requiredClaims: ['sub', 'email', 'exp'],
      });
      if (p.nonce !== nonce) throw new Error('El nonce de Google no coincide');
      const correo = p.email.toLowerCase();
      // Google solo responde por los correos que él mismo administra: Gmail y los de escuelas o empresas (hd)
      return { id: p.sub, correo, nombre: p.given_name ?? p.name ?? '', confiable: p.email_verified === true && (correo.endsWith('@gmail.com') || Boolean(p.hd)) };
    },
  };
}
