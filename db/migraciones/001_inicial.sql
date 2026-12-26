CREATE TABLE usuarios (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre      varchar(60)  NOT NULL,
  correo      varchar(254) NOT NULL UNIQUE CHECK (correo = lower(correo)),
  clave_hash  text         NOT NULL CHECK (clave_hash LIKE '$argon2id$%'),
  rol         varchar(10)  NOT NULL DEFAULT 'usuario' CHECK (rol IN ('usuario', 'admin')),
  creado_en   timestamptz  NOT NULL DEFAULT now()
);

-- De cada código y cada sesión solo se guarda la huella, nunca el valor real.
CREATE TABLE invitaciones (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo_hash bytea        NOT NULL UNIQUE,
  correo      varchar(254) NOT NULL CHECK (correo = lower(correo)),
  rol         varchar(10)  NOT NULL CHECK (rol IN ('usuario', 'admin')),
  expira_en   timestamptz  NOT NULL,
  usada_en    timestamptz,
  creada_en   timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE sesiones (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash       bytea       NOT NULL UNIQUE,
  usuario_id       bigint      NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  cofre_abierto_en timestamptz,
  creada_en        timestamptz NOT NULL DEFAULT now(),
  expira_en        timestamptz NOT NULL
);
CREATE INDEX sesiones_usuario ON sesiones (usuario_id);
CREATE INDEX sesiones_expira  ON sesiones (expira_en);

-- Bitácora de inicios de sesión. La aplicación puede agregar filas, no editarlas ni borrarlas.
CREATE TABLE accesos (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  bigint REFERENCES usuarios (id) ON DELETE SET NULL,
  correo      varchar(254) NOT NULL,
  resultado   varchar(10)  NOT NULL CHECK (resultado IN ('exito', 'fallo', 'bloqueado')),
  red         varchar(45)  NOT NULL,
  dispositivo varchar(20)  NOT NULL,
  navegador   varchar(20)  NOT NULL,
  creado_en   timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX accesos_fecha ON accesos (id DESC, resultado);

CREATE TABLE visitas (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  bigint REFERENCES usuarios (id) ON DELETE SET NULL,
  dispositivo varchar(20) NOT NULL,
  creada_en   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX visitas_usuario ON visitas (usuario_id, creada_en DESC);

-- Contadores contra fuerza bruta. Viven en la base: reiniciar la API no los borra.
CREATE TABLE intentos (
  clave     text        PRIMARY KEY,
  conteo    integer     NOT NULL,
  expira_en timestamptz NOT NULL
);

-- Lo único que puede leer el panel del administrador
CREATE VIEW vista_accesos AS
  SELECT a.id, u.nombre, a.correo, a.resultado, a.red, a.dispositivo, a.navegador, a.creado_en
  FROM accesos a LEFT JOIN usuarios u ON u.id = a.usuario_id;

-- Limpieza automática sin dar permiso de borrado a la aplicación
CREATE FUNCTION limpiar_vencidos() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM public.sesiones     WHERE expira_en < now();
  DELETE FROM public.intentos     WHERE expira_en < now();
  DELETE FROM public.accesos      WHERE creado_en < now() - interval '180 days';
  DELETE FROM public.invitaciones WHERE expira_en < now() - interval '30 days';
$$;

-- Permisos mínimos por rol de base de datos
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON FUNCTION limpiar_vencidos() FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO aniversario_app, aniversario_lectura;

GRANT SELECT, INSERT                 ON usuarios     TO aniversario_app;
GRANT SELECT, UPDATE (usada_en)      ON invitaciones TO aniversario_app;
GRANT SELECT, INSERT, DELETE         ON sesiones     TO aniversario_app;
GRANT UPDATE (cofre_abierto_en)      ON sesiones     TO aniversario_app;
GRANT INSERT                         ON accesos      TO aniversario_app;
GRANT SELECT, INSERT                 ON visitas      TO aniversario_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON intentos     TO aniversario_app;
GRANT EXECUTE ON FUNCTION limpiar_vencidos()         TO aniversario_app;

GRANT SELECT ON vista_accesos TO aniversario_lectura;
