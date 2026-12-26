-- Entrar con Google. Quien se registra así no tiene contraseña; siempre debe existir al menos una de las dos formas.
ALTER TABLE usuarios
  ALTER COLUMN clave_hash DROP NOT NULL,
  ADD COLUMN google_id varchar(255) UNIQUE,
  ADD CONSTRAINT usuarios_forma_de_entrar CHECK (clave_hash IS NOT NULL OR google_id IS NOT NULL);

-- La aplicación solo puede enlazar la cuenta de Google; no puede cambiar rol, correo ni contraseña.
GRANT UPDATE (google_id) ON usuarios TO aniversario_app;
