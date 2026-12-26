/** Error cuyo mensaje sí se le puede mostrar a la persona. */
export class ErrorHttp extends Error {
  constructor(estado, codigo, mensaje, extra = {}) {
    super(mensaje);
    Object.assign(this, { estado, codigo, extra });
  }
}
