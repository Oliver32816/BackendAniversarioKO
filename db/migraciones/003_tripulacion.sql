-- Registro abierto y tres roles: usuario, admin (consulta la bitácora) y superusuario (además administra cuentas).
ALTER TABLE usuarios DROP CONSTRAINT usuarios_rol_check;
ALTER TABLE usuarios ALTER COLUMN rol TYPE varchar(12);
ALTER TABLE usuarios
  ADD CONSTRAINT usuarios_rol_check CHECK (rol IN ('usuario', 'admin', 'superusuario')),
  ADD COLUMN correo_verificado boolean NOT NULL DEFAULT false;
UPDATE usuarios SET correo_verificado = true; -- hasta hoy todas llegaron por invitación

-- Las invitaciones ya no se usan
DROP TABLE invitaciones;
CREATE OR REPLACE FUNCTION limpiar_vencidos() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM public.sesiones WHERE expira_en < now();
  DELETE FROM public.intentos WHERE expira_en < now();
  DELETE FROM public.accesos  WHERE creado_en < now() - interval '180 days';
$$;

-- La aplicación crea cuentas, pero no puede elegir su rol: siempre nacen como "usuario".
REVOKE INSERT ON usuarios FROM aniversario_app;
REVOKE UPDATE (google_id) ON usuarios FROM aniversario_app;
GRANT INSERT (nombre, correo, clave_hash, google_id, correo_verificado) ON usuarios TO aniversario_app;

-- Google confirmó que el correo es de esta persona. Si la cuenta la había creado alguien sin confirmarlo,
-- se quitan su contraseña y sus sesiones: nadie puede apartar un correo ajeno y quedarse dentro.
CREATE FUNCTION enlazar_google(objetivo bigint, id_google varchar, nombre_google varchar) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE confirmado boolean;
BEGIN
  SELECT correo_verificado INTO confirmado FROM public.usuarios WHERE id = objetivo AND google_id IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF confirmado THEN
    UPDATE public.usuarios SET google_id = id_google WHERE id = objetivo;
  ELSE
    UPDATE public.usuarios SET google_id = id_google, nombre = nombre_google, clave_hash = NULL, correo_verificado = true WHERE id = objetivo;
    DELETE FROM public.sesiones WHERE usuario_id = objetivo;
  END IF;
  RETURN true;
END $$;

-- Administrar cuentas. La propia base comprueba que quien lo pide sea superusuario, y protege a los superusuarios.
CREATE FUNCTION editar_usuario(actor bigint, objetivo bigint, nuevo_nombre varchar, nuevo_correo varchar) RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.usuarios SET nombre = nuevo_nombre, correo = nuevo_correo, correo_verificado = correo_verificado AND correo = nuevo_correo
  WHERE id = objetivo AND (rol <> 'superusuario' OR id = actor) AND EXISTS (SELECT 1 FROM public.usuarios WHERE id = actor AND rol = 'superusuario')
  RETURNING id;
$$;
CREATE FUNCTION cambiar_rol(actor bigint, objetivo bigint, nuevo_rol varchar) RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.usuarios SET rol = nuevo_rol
  WHERE id = objetivo AND rol <> 'superusuario' AND nuevo_rol IN ('usuario', 'admin') AND EXISTS (SELECT 1 FROM public.usuarios WHERE id = actor AND rol = 'superusuario')
  RETURNING id;
$$;
CREATE FUNCTION eliminar_usuario(actor bigint, objetivo bigint) RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM public.usuarios
  WHERE id = objetivo AND rol <> 'superusuario' AND EXISTS (SELECT 1 FROM public.usuarios WHERE id = actor AND rol = 'superusuario')
  RETURNING id;
$$;
REVOKE ALL ON FUNCTION enlazar_google(bigint, varchar, varchar), editar_usuario(bigint, bigint, varchar, varchar), cambiar_rol(bigint, bigint, varchar), eliminar_usuario(bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enlazar_google(bigint, varchar, varchar), editar_usuario(bigint, bigint, varchar, varchar), cambiar_rol(bigint, bigint, varchar), eliminar_usuario(bigint, bigint) TO aniversario_app;

CREATE VIEW vista_usuarios AS
  SELECT u.id, u.nombre, u.correo, u.rol, u.clave_hash IS NOT NULL AS con_clave, u.google_id IS NOT NULL AS con_google, u.creado_en,
         (SELECT max(a.creado_en) FROM accesos a WHERE a.usuario_id = u.id AND a.resultado = 'exito') AS ultima_entrada
  FROM usuarios u;
GRANT SELECT ON vista_usuarios TO aniversario_lectura;
