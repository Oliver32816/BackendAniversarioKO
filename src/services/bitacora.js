import { describirCliente, ocultarCorreo, redAproximada } from '../utils/cliente.js';

/** Anota cada intento de entrada. */
export const crearBitacora = (db) => (req, resultado, texto, usuarioId = null) => {
  const c = describirCliente(req.headers['user-agent']);
  // Un correo desconocido se guarda oculto: a veces ahí se escribe la contraseña por error
  return db.app.query('INSERT INTO accesos (usuario_id, correo, resultado, red, dispositivo, navegador) VALUES ($1, $2, $3, $4, $5, $6)',
    [usuarioId, usuarioId ? texto : ocultarCorreo(texto), resultado, redAproximada(req.ip), c.dispositivo, c.navegador]);
};
