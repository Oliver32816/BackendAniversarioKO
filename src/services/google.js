import { createRemoteJWKSet, jwtVerify } from 'jose';

/** Comprueba las credenciales del botón de Google. Devuelve null si no está configurado. */
export function crearGoogle(config, direccionLlaves = 'https://www.googleapis.com/oauth2/v3/certs') {
  const cliente = config.GOOGLE_CLIENTE_ID;
  if (!cliente) return null;
  const llaves = createRemoteJWKSet(new URL(direccionLlaves));

  return {
    cliente,
    /** Confirma que Google firmó la credencial para esta página y para este navegador (nonce). */
    async identificar(credencial, nonce) {
      const { payload: p } = await jwtVerify(credencial, llaves, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: cliente, algorithms: ['RS256'], requiredClaims: ['sub', 'email', 'exp'],
      });
      if (p.nonce !== nonce) throw new Error('La credencial no se pidió desde este navegador');
      const correo = p.email.toLowerCase();
      // Google solo responde por los correos que él mismo administra: Gmail y los de escuelas o empresas (hd)
      return { id: p.sub, correo, nombre: p.given_name ?? p.name ?? '', confiable: p.email_verified === true && (correo.endsWith('@gmail.com') || Boolean(p.hd)) };
    },
  };
}
