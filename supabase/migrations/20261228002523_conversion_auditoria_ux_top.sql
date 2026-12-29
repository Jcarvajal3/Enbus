-- Auditoría UX Top & Conversión (OLA 0):
--   1. Amenidades, tipo de unidad y política de equipaje en public.buses.
--   2. Tabla public.solicitudes_demanda (waitlist / captura de demanda) + RPC fn_registrar_demanda.
--   3. Tabla public.pasajeros_frecuentes (agenda propia por usuario con RLS owner-only).
--   4. Tabla public.solicitudes_baja_web + RPC fn_solicitar_baja_web (folio BAJA-XXXXXX, SLA 5 días).
--   5. Tabla public.solicitudes_soporte_web + RPC fn_crear_soporte_web (folio SOP-XXXXXX).
--   6. Tabla public.eventos_conversion (telemetría liviana, 404 y experimentos A/B).
--   7. Actualización de public.fn_cotizar_envio_publico (exige módulo 'encomiendas' y duración > 0).
--   8. Trigger Realtime Broadcast zz_rt_usuario en public.reservas_paquetes.
--   9. RPCs B2B / admin: fn_metricas_demanda_cobertura y fn_sla_operadores.
--
-- Re-ejecutable e idempotente.
BEGIN;

-- ─── 1. Amenidades y categoría en public.buses ───────────────────────────────
ALTER TABLE public.buses
  ADD COLUMN IF NOT EXISTS tipo_unidad       text   NOT NULL DEFAULT 'ESTANDAR',
  ADD COLUMN IF NOT EXISTS amenidades        text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS politica_equipaje text;

COMMENT ON COLUMN public.buses.tipo_unidad IS
  'Categoría de la unidad: ESTANDAR, EJECUTIVO, SEMI_CAMA o CAMA.';
COMMENT ON COLUMN public.buses.amenidades IS
  'Amenidades declaradas del bus (aire_acondicionado, wifi, bano, usb, reclinable, tv, equipaje_incluido).';
COMMENT ON COLUMN public.buses.politica_equipaje IS
  'Política breve de equipaje visible para el pasajero (máx. 160 caracteres).';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'chk_buses_tipo_unidad'
       AND conrelid = 'public.buses'::regclass
  ) THEN
    ALTER TABLE public.buses
      ADD CONSTRAINT chk_buses_tipo_unidad
      CHECK (tipo_unidad IN ('ESTANDAR', 'EJECUTIVO', 'SEMI_CAMA', 'CAMA'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'chk_buses_amenidades'
       AND conrelid = 'public.buses'::regclass
  ) THEN
    ALTER TABLE public.buses
      ADD CONSTRAINT chk_buses_amenidades
      CHECK (amenidades <@ ARRAY[
        'aire_acondicionado',
        'wifi',
        'bano',
        'usb',
        'reclinable',
        'tv',
        'equipaje_incluido'
      ]::text[]);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'chk_buses_politica_equipaje'
       AND conrelid = 'public.buses'::regclass
  ) THEN
    ALTER TABLE public.buses
      ADD CONSTRAINT chk_buses_politica_equipaje
      CHECK (politica_equipaje IS NULL OR char_length(btrim(politica_equipaje)) <= 160);
  END IF;
END $$;

-- ─── 2. Lista de espera / demanda: public.solicitudes_demanda ────────────────
CREATE TABLE IF NOT EXISTS public.solicitudes_demanda (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  vertical          text        NOT NULL
                                CHECK (vertical IN ('pasaje', 'encomienda', 'posada', 'traslado', 'paquete')),
  origen            text,
  destino           text,
  fecha_deseada     date,
  referencia_item   text,
  nombre            text,
  contacto_whatsapp text,
  contacto_email    text,
  nota              text,
  usuario_id        uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  cooperativa_id    uuid        REFERENCES public.cooperativas(id) ON DELETE SET NULL,
  estado            text        NOT NULL DEFAULT 'PENDIENTE'
                                CHECK (estado IN ('PENDIENTE', 'NOTIFICADA', 'ATENDIDA', 'DESCARTADA')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_solicitudes_demanda_contacto
    CHECK (coalesce(nullif(btrim(contacto_whatsapp), ''), nullif(btrim(contacto_email), '')) IS NOT NULL)
);

COMMENT ON TABLE public.solicitudes_demanda IS
  'Solicitudes de aviso / lista de espera para rutas, envíos o servicios sin cobertura aún. Se inserta vía fn_registrar_demanda.';

DROP TRIGGER IF EXISTS set_solicitudes_demanda_updated_at ON public.solicitudes_demanda;
CREATE TRIGGER set_solicitudes_demanda_updated_at
  BEFORE UPDATE ON public.solicitudes_demanda
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_solicitudes_demanda_vertical_estado_created
  ON public.solicitudes_demanda (vertical, estado, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_solicitudes_demanda_origen_destino
  ON public.solicitudes_demanda (origen, destino);

ALTER TABLE public.solicitudes_demanda ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.solicitudes_demanda FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.solicitudes_demanda TO authenticated;
GRANT ALL ON public.solicitudes_demanda TO service_role;

DROP POLICY IF EXISTS "Solicitudes demanda: super admin lee" ON public.solicitudes_demanda;
CREATE POLICY "Solicitudes demanda: super admin lee"
  ON public.solicitudes_demanda FOR SELECT TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false));

DROP POLICY IF EXISTS "Solicitudes demanda: super admin actualiza" ON public.solicitudes_demanda;
CREATE POLICY "Solicitudes demanda: super admin actualiza"
  ON public.solicitudes_demanda FOR UPDATE TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false))
  WITH CHECK (coalesce((SELECT public.is_super_admin()), false));

CREATE OR REPLACE FUNCTION public.fn_registrar_demanda(
  p_vertical          text,
  p_origen            text DEFAULT NULL,
  p_destino           text DEFAULT NULL,
  p_fecha_deseada     date DEFAULT NULL,
  p_referencia_item   text DEFAULT NULL,
  p_nombre            text DEFAULT NULL,
  p_contacto_whatsapp text DEFAULT NULL,
  p_contacto_email    text DEFAULT NULL,
  p_nota              text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_vertical   text := lower(btrim(coalesce(p_vertical, '')));
  v_origen     text := nullif(btrim(coalesce(p_origen, '')), '');
  v_destino    text := nullif(btrim(coalesce(p_destino, '')), '');
  v_ref        text := nullif(left(btrim(coalesce(p_referencia_item, '')), 120), '');
  v_nombre     text := nullif(left(btrim(coalesce(p_nombre, '')), 100), '');
  v_whatsapp   text := nullif(left(btrim(coalesce(p_contacto_whatsapp, '')), 30), '');
  v_email      text := nullif(lower(left(btrim(coalesce(p_contacto_email, '')), 160)), '');
  v_nota       text := nullif(left(btrim(coalesce(p_nota, '')), 300), '');
  v_uid        uuid := auth.uid();
  v_usuario_id uuid := NULL;
  v_id         uuid;
BEGIN
  IF v_vertical NOT IN ('pasaje', 'encomienda', 'posada', 'traslado', 'paquete') THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Tipo de solicitud no válido.',
      '{"campo":"vertical"}'::jsonb
    );
  END IF;

  IF v_whatsapp IS NULL AND v_email IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Déjanos tu WhatsApp o tu correo para poder avisarte.',
      '{"campo":"contacto"}'::jsonb
    );
  END IF;

  IF v_origen IS NOT NULL THEN
    v_origen := coalesce(public.normalizar_localidad(replace(v_origen, '-', ' ')), v_origen);
  END IF;
  IF v_destino IS NOT NULL THEN
    v_destino := coalesce(public.normalizar_localidad(replace(v_destino, '-', ' ')), v_destino);
  END IF;

  IF v_uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid) THEN
    v_usuario_id := v_uid;
  END IF;

  INSERT INTO public.solicitudes_demanda (
    vertical,
    origen,
    destino,
    fecha_deseada,
    referencia_item,
    nombre,
    contacto_whatsapp,
    contacto_email,
    nota,
    usuario_id
  )
  VALUES (
    v_vertical,
    v_origen,
    v_destino,
    p_fecha_deseada,
    v_ref,
    v_nombre,
    v_whatsapp,
    v_email,
    v_nota,
    v_usuario_id
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END $$;

COMMENT ON FUNCTION public.fn_registrar_demanda(text, text, text, date, text, text, text, text, text) IS
  'Registra una solicitud de demanda / lista de espera. Normaliza origen/destino y adjunta auth.uid() si tiene perfil.';

REVOKE ALL ON FUNCTION public.fn_registrar_demanda(text, text, text, date, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_registrar_demanda(text, text, text, date, text, text, text, text, text) TO anon, authenticated, service_role;

-- ─── 3. Pasajeros frecuentes: public.pasajeros_frecuentes ───────────────────
CREATE TABLE IF NOT EXISTS public.pasajeros_frecuentes (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  nombre     text        NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 100),
  cedula     text        NOT NULL CHECK (char_length(btrim(cedula)) BETWEEN 5 AND 20),
  telefono   text,
  etiqueta   text        CHECK (etiqueta IS NULL OR char_length(btrim(etiqueta)) <= 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_pasajeros_frecuentes_usuario_cedula UNIQUE (usuario_id, cedula)
);

COMMENT ON TABLE public.pasajeros_frecuentes IS
  'Agenda privada de pasajeros frecuentes de cada usuario para autocompletar compras de boletos.';

DROP TRIGGER IF EXISTS set_pasajeros_frecuentes_updated_at ON public.pasajeros_frecuentes;
CREATE TRIGGER set_pasajeros_frecuentes_updated_at
  BEFORE UPDATE ON public.pasajeros_frecuentes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_pasajeros_frecuentes_usuario_updated
  ON public.pasajeros_frecuentes (usuario_id, updated_at DESC);

ALTER TABLE public.pasajeros_frecuentes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pasajeros_frecuentes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pasajeros_frecuentes TO authenticated;
GRANT ALL ON public.pasajeros_frecuentes TO service_role;

DROP POLICY IF EXISTS "Pasajeros frecuentes: dueño lee" ON public.pasajeros_frecuentes;
CREATE POLICY "Pasajeros frecuentes: dueño lee"
  ON public.pasajeros_frecuentes FOR SELECT TO authenticated
  USING (usuario_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Pasajeros frecuentes: dueño inserta" ON public.pasajeros_frecuentes;
CREATE POLICY "Pasajeros frecuentes: dueño inserta"
  ON public.pasajeros_frecuentes FOR INSERT TO authenticated
  WITH CHECK (usuario_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Pasajeros frecuentes: dueño actualiza" ON public.pasajeros_frecuentes;
CREATE POLICY "Pasajeros frecuentes: dueño actualiza"
  ON public.pasajeros_frecuentes FOR UPDATE TO authenticated
  USING (usuario_id = (SELECT auth.uid()))
  WITH CHECK (usuario_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Pasajeros frecuentes: dueño elimina" ON public.pasajeros_frecuentes;
CREATE POLICY "Pasajeros frecuentes: dueño elimina"
  ON public.pasajeros_frecuentes FOR DELETE TO authenticated
  USING (usuario_id = (SELECT auth.uid()));

-- ─── 4. Solicitudes web de eliminación de cuenta: public.solicitudes_baja_web
CREATE TABLE IF NOT EXISTS public.solicitudes_baja_web (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  folio            text        UNIQUE NOT NULL,
  email            text        NOT NULL CHECK (char_length(btrim(email)) BETWEEN 5 AND 160),
  telefono         text,
  motivo           text        CHECK (motivo IS NULL OR char_length(btrim(motivo)) <= 300),
  estado           text        NOT NULL DEFAULT 'RECIBIDA'
                               CHECK (estado IN ('RECIBIDA', 'EN_REVISION', 'COMPLETADA', 'RECHAZADA')),
  sla_fecha_limite timestamptz NOT NULL DEFAULT (now() + interval '5 days'),
  notas_admin      text,
  atendida_por     uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  atendida_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.solicitudes_baja_web IS
  'Solicitudes web de eliminación de cuenta (sin sesión obligatoria) con folio y SLA de 5 días.';

CREATE INDEX IF NOT EXISTS idx_solicitudes_baja_web_estado_created
  ON public.solicitudes_baja_web (estado, created_at DESC);

ALTER TABLE public.solicitudes_baja_web ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.solicitudes_baja_web FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.solicitudes_baja_web TO authenticated;
GRANT ALL ON public.solicitudes_baja_web TO service_role;

DROP POLICY IF EXISTS "Solicitudes baja web: super admin lee" ON public.solicitudes_baja_web;
CREATE POLICY "Solicitudes baja web: super admin lee"
  ON public.solicitudes_baja_web FOR SELECT TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false));

DROP POLICY IF EXISTS "Solicitudes baja web: super admin actualiza" ON public.solicitudes_baja_web;
CREATE POLICY "Solicitudes baja web: super admin actualiza"
  ON public.solicitudes_baja_web FOR UPDATE TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false))
  WITH CHECK (coalesce((SELECT public.is_super_admin()), false));

CREATE OR REPLACE FUNCTION public.fn_solicitar_baja_web(
  p_email    text,
  p_telefono text DEFAULT NULL,
  p_motivo   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email    text := lower(btrim(coalesce(p_email, '')));
  v_telefono text := nullif(left(btrim(coalesce(p_telefono, '')), 30), '');
  v_motivo   text := nullif(left(btrim(coalesce(p_motivo, '')), 300), '');
  v_id       uuid;
  v_folio    text;
  v_sla      timestamptz;
  v_intento  integer := 0;
BEGIN
  IF char_length(v_email) < 5 OR char_length(v_email) > 160 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Escribe un correo electrónico válido.',
      '{"campo":"email"}'::jsonb
    );
  END IF;

  LOOP
    v_intento := v_intento + 1;
    v_folio := 'BAJA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    BEGIN
      INSERT INTO public.solicitudes_baja_web (folio, email, telefono, motivo)
      VALUES (v_folio, v_email, v_telefono, v_motivo)
      RETURNING id, sla_fecha_limite INTO v_id, v_sla;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_intento >= 5 THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_id,
    'folio', v_folio,
    'sla_fecha_limite', v_sla
  );
END $$;

COMMENT ON FUNCTION public.fn_solicitar_baja_web(text, text, text) IS
  'Crea una solicitud web de eliminación de cuenta con folio único BAJA-XXXXXX y SLA de 5 días.';

REVOKE ALL ON FUNCTION public.fn_solicitar_baja_web(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_solicitar_baja_web(text, text, text) TO anon, authenticated, service_role;

-- ─── 5. Solicitudes web de soporte: public.solicitudes_soporte_web ──────────
CREATE TABLE IF NOT EXISTS public.solicitudes_soporte_web (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  folio             text        UNIQUE NOT NULL,
  usuario_id        uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  categoria         text        NOT NULL
                                CHECK (categoria IN ('PAGO', 'BOLETO', 'ENCOMIENDA', 'PAQUETE', 'CUENTA', 'OTRO')),
  referencia_codigo text        CHECK (referencia_codigo IS NULL OR char_length(btrim(referencia_codigo)) <= 60),
  nombre            text        NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 100),
  contacto          text        NOT NULL CHECK (char_length(btrim(contacto)) BETWEEN 5 AND 160),
  mensaje           text        NOT NULL CHECK (char_length(btrim(mensaje)) BETWEEN 10 AND 1200),
  ruta_origen       text,
  estado            text        NOT NULL DEFAULT 'ABIERTA'
                                CHECK (estado IN ('ABIERTA', 'EN_REVISION', 'RESUELTA')),
  created_at        timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.solicitudes_soporte_web IS
  'Tickets de soporte enviados desde /ayuda o flujos públicos cuando no se usa WhatsApp directo.';

CREATE INDEX IF NOT EXISTS idx_solicitudes_soporte_web_estado_created
  ON public.solicitudes_soporte_web (estado, created_at DESC);

ALTER TABLE public.solicitudes_soporte_web ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.solicitudes_soporte_web FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.solicitudes_soporte_web TO authenticated;
GRANT ALL ON public.solicitudes_soporte_web TO service_role;

DROP POLICY IF EXISTS "Solicitudes soporte web: super admin lee" ON public.solicitudes_soporte_web;
CREATE POLICY "Solicitudes soporte web: super admin lee"
  ON public.solicitudes_soporte_web FOR SELECT TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false));

DROP POLICY IF EXISTS "Solicitudes soporte web: super admin actualiza" ON public.solicitudes_soporte_web;
CREATE POLICY "Solicitudes soporte web: super admin actualiza"
  ON public.solicitudes_soporte_web FOR UPDATE TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false))
  WITH CHECK (coalesce((SELECT public.is_super_admin()), false));

CREATE OR REPLACE FUNCTION public.fn_crear_soporte_web(
  p_categoria         text,
  p_nombre            text,
  p_contacto          text,
  p_mensaje           text,
  p_referencia_codigo text DEFAULT NULL,
  p_ruta_origen       text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_categoria  text := upper(btrim(coalesce(p_categoria, '')));
  v_nombre     text := btrim(coalesce(p_nombre, ''));
  v_contacto   text := btrim(coalesce(p_contacto, ''));
  v_mensaje    text := btrim(coalesce(p_mensaje, ''));
  v_ref        text := nullif(left(btrim(coalesce(p_referencia_codigo, '')), 60), '');
  v_ruta       text := nullif(left(btrim(coalesce(p_ruta_origen, '')), 200), '');
  v_uid        uuid := auth.uid();
  v_usuario_id uuid := NULL;
  v_id         uuid;
  v_folio      text;
  v_intento    integer := 0;
BEGIN
  IF v_categoria NOT IN ('PAGO', 'BOLETO', 'ENCOMIENDA', 'PAQUETE', 'CUENTA', 'OTRO') THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Elige una categoría válida para tu consulta.',
      '{"campo":"categoria"}'::jsonb
    );
  END IF;
  IF char_length(v_nombre) < 2 OR char_length(v_nombre) > 100 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Escribe tu nombre (entre 2 y 100 caracteres).',
      '{"campo":"nombre"}'::jsonb
    );
  END IF;
  IF char_length(v_contacto) < 5 OR char_length(v_contacto) > 160 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Indícanos un WhatsApp o correo donde responderte.',
      '{"campo":"contacto"}'::jsonb
    );
  END IF;
  IF char_length(v_mensaje) < 10 OR char_length(v_mensaje) > 1200 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Cuéntanos brevemente qué ocurrió (entre 10 y 1200 caracteres).',
      '{"campo":"mensaje"}'::jsonb
    );
  END IF;

  IF v_uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid) THEN
    v_usuario_id := v_uid;
  END IF;

  LOOP
    v_intento := v_intento + 1;
    v_folio := 'SOP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    BEGIN
      INSERT INTO public.solicitudes_soporte_web (
        folio,
        usuario_id,
        categoria,
        referencia_codigo,
        nombre,
        contacto,
        mensaje,
        ruta_origen
      )
      VALUES (
        v_folio,
        v_usuario_id,
        v_categoria,
        v_ref,
        v_nombre,
        v_contacto,
        v_mensaje,
        v_ruta
      )
      RETURNING id INTO v_id;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_intento >= 5 THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_id,
    'folio', v_folio
  );
END $$;

COMMENT ON FUNCTION public.fn_crear_soporte_web(text, text, text, text, text, text) IS
  'Registra un ticket de soporte web con folio único SOP-XXXXXX y vincula auth.uid() si existe perfil.';

REVOKE ALL ON FUNCTION public.fn_crear_soporte_web(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_crear_soporte_web(text, text, text, text, text, text) TO anon, authenticated, service_role;

-- ─── 6. Telemetría de conversión y monitoreo 404: public.eventos_conversion ─
CREATE TABLE IF NOT EXISTS public.eventos_conversion (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  evento      text        NOT NULL
                          CHECK (evento IN (
                            '404',
                            'busqueda_vacia',
                            'waitlist_enviada',
                            'clic_ruta_hero',
                            'soporte_clic',
                            'experimento_exposicion',
                            'experimento_conversion'
                          )),
  ruta_path   text,
  origen      text,
  destino     text,
  experimento text,
  variante    text,
  meta        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.eventos_conversion IS
  'Eventos anónimos de conversión, búsquedas vacías, errores 404 y experimentos A/B. El servidor inserta con service_role.';

CREATE INDEX IF NOT EXISTS idx_eventos_conversion_evento_created
  ON public.eventos_conversion (evento, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_eventos_conversion_experimento
  ON public.eventos_conversion (experimento, variante, evento);

ALTER TABLE public.eventos_conversion ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.eventos_conversion FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.eventos_conversion TO service_role;

DROP POLICY IF EXISTS "Eventos conversion: super admin lee" ON public.eventos_conversion;
CREATE POLICY "Eventos conversion: super admin lee"
  ON public.eventos_conversion FOR SELECT TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false));

-- ─── 7. Actualización de public.fn_cotizar_envio_publico ─────────────────────
-- Exige que la cooperativa tenga habilitado el módulo 'encomiendas' y que la ruta
-- tenga una duración estimada positiva (las rutas borrador sin duración no cotizan).
CREATE OR REPLACE FUNCTION public.fn_cotizar_envio_publico(
  p_peso_kg        numeric,
  p_ciudad_origen  text,
  p_ciudad_destino text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_hay_rutas    boolean;
  v_max_ruta     numeric;
  v_tasa         numeric;
  v_fecha        date;
  v_opciones     jsonb;
  v_coop_usuario uuid := public.user_cooperativa_id();
  v_super        boolean := coalesce(public.is_super_admin(), false);
BEGIN
  IF p_peso_kg IS NULL OR p_peso_kg <= 0 THEN
    PERFORM public._fallar('EB_PESO_INVALIDO', 'El peso debe ser mayor que 0.', '{"campo":"peso"}');
  END IF;

  SELECT count(*) > 0, max(t.peso_max_kg)
    INTO v_hay_rutas, v_max_ruta
    FROM (
      SELECT DISTINCT ON (r.cooperativa_id) r.cooperativa_id
        FROM public.rutas r
        JOIN public.cooperativas c
          ON c.id = r.cooperativa_id
         AND c.estado = 'ACTIVA'
         AND 'encomiendas' = ANY(c.modulos)
       WHERE r.activa
         AND r.duracion_estimada_min IS NOT NULL
         AND r.duracion_estimada_min > 0
         AND (NOT c.es_prueba OR v_super OR c.id = v_coop_usuario)
         AND public.normalizar_localidad(r.ciudad_origen) = public.normalizar_localidad(p_ciudad_origen)
         AND public.normalizar_localidad(r.ciudad_destino) = public.normalizar_localidad(p_ciudad_destino)
       ORDER BY r.cooperativa_id, r.duracion_estimada_min
    ) rc
    LEFT JOIN public.tarifas t ON t.cooperativa_id = rc.cooperativa_id AND t.activa = true;

  SELECT t.tasa, t.fecha INTO v_tasa, v_fecha FROM public.fn_tasa_bcv_vigente() t;

  IF NOT v_hay_rutas OR v_max_ruta IS NULL THEN
    RETURN jsonb_build_object(
      'peso_max_kg', NULL,
      'tasa_bcv', v_tasa,
      'tasa_bcv_fecha', v_fecha,
      'opciones', '[]'::jsonb
    );
  END IF;

  IF p_peso_kg > v_max_ruta THEN
    PERFORM public._fallar(
      'EB_PESO_INVALIDO',
      format('El peso debe ser mayor que 0 y de hasta %s kg.', v_max_ruta),
      jsonb_build_object('peso_max_kg', v_max_ruta, 'campo', 'peso')
    );
  END IF;

  SELECT coalesce(jsonb_agg(o ORDER BY (o->>'costo_usd')::numeric, o->>'cooperativa'), '[]'::jsonb)
    INTO v_opciones
    FROM (
      SELECT jsonb_build_object(
               'cooperativa_id', x.cooperativa_id,
               'cooperativa', x.nombre,
               'calificacion', x.calificacion_promedio,
               'duracion_min', x.duracion_estimada_min,
               'peso_max_kg', t.peso_max_kg,
               'dimensiones_max_cm', t.dimensiones_max_cm,
               'costo_usd', round(p_peso_kg * t.tarifa_por_kg * (1 + t.factor_distancia_por_min * x.duracion_estimada_min), 2),
               'costo_bs', CASE WHEN v_tasa IS NOT NULL
                                THEN round(round(p_peso_kg * t.tarifa_por_kg * (1 + t.factor_distancia_por_min * x.duracion_estimada_min), 2) * v_tasa, 2) END
             ) AS o
        FROM (
          SELECT DISTINCT ON (r.cooperativa_id) r.cooperativa_id, c.nombre, c.calificacion_promedio, r.duracion_estimada_min
            FROM public.rutas r
            JOIN public.cooperativas c
              ON c.id = r.cooperativa_id
             AND c.estado = 'ACTIVA'
             AND 'encomiendas' = ANY(c.modulos)
           WHERE r.activa
             AND r.duracion_estimada_min IS NOT NULL
             AND r.duracion_estimada_min > 0
             AND (NOT c.es_prueba OR v_super OR c.id = v_coop_usuario)
             AND public.normalizar_localidad(r.ciudad_origen) = public.normalizar_localidad(p_ciudad_origen)
             AND public.normalizar_localidad(r.ciudad_destino) = public.normalizar_localidad(p_ciudad_destino)
           ORDER BY r.cooperativa_id, r.duracion_estimada_min
        ) x
        JOIN public.tarifas t ON t.cooperativa_id = x.cooperativa_id AND t.activa = true
       WHERE t.peso_max_kg >= p_peso_kg
    ) s;

  RETURN jsonb_build_object(
    'peso_max_kg', v_max_ruta,
    'tasa_bcv', v_tasa,
    'tasa_bcv_fecha', v_fecha,
    'opciones', v_opciones
  );
END $function$;

-- ─── 8. Realtime Broadcast en public.reservas_paquetes ───────────────────────
DROP TRIGGER IF EXISTS zz_rt_usuario ON public.reservas_paquetes;
CREATE TRIGGER zz_rt_usuario
  AFTER INSERT OR UPDATE OR DELETE ON public.reservas_paquetes
  FOR EACH ROW EXECUTE FUNCTION public._rt_difundir_a_usuarios('comprador_id');

-- ─── 9. RPCs de inteligencia de demanda y SLA de operadores ──────────────────
CREATE OR REPLACE FUNCTION public.fn_metricas_demanda_cobertura(p_dias integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_desde                timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_dias, 30), 365)));
  v_totales              jsonb;
  v_rutas_sin_cobertura  jsonb;
  v_demanda_por_vertical jsonb;
  v_top_404              jsonb;
  v_experimentos         jsonb;
BEGIN
  IF NOT coalesce(public.is_super_admin(), false) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'EB_SIN_PERMISO',
      HINT = 'Solo el super administrador puede consultar las métricas de demanda y cobertura.';
  END IF;

  SELECT jsonb_build_object(
    'waitlist_pendientes', (SELECT count(*)::integer FROM public.solicitudes_demanda WHERE estado = 'PENDIENTE'),
    'waitlist_periodo',    (SELECT count(*)::integer FROM public.solicitudes_demanda WHERE created_at >= v_desde),
    'busquedas_vacias',    (SELECT count(*)::integer FROM public.eventos_conversion WHERE evento = 'busqueda_vacia' AND created_at >= v_desde),
    'errores_404',         (SELECT count(*)::integer FROM public.eventos_conversion WHERE evento = '404' AND created_at >= v_desde),
    'soporte_abierto',     (SELECT count(*)::integer FROM public.solicitudes_soporte_web WHERE estado IN ('ABIERTA', 'EN_REVISION')),
    'bajas_pendientes',    (SELECT count(*)::integer FROM public.solicitudes_baja_web WHERE estado IN ('RECIBIDA', 'EN_REVISION'))
  ) INTO v_totales;

  WITH fuentes AS (
    SELECT
      coalesce(nullif(btrim(e.origen), ''), '') AS origen,
      coalesce(nullif(btrim(e.destino), ''), '') AS destino,
      coalesce(nullif(btrim(e.meta->>'vertical'), ''), 'pasaje') AS vertical,
      1 AS es_busqueda_vacia,
      0 AS es_waitlist
    FROM public.eventos_conversion e
    WHERE e.evento = 'busqueda_vacia'
      AND e.created_at >= v_desde
      AND (nullif(btrim(e.origen), '') IS NOT NULL OR nullif(btrim(e.destino), '') IS NOT NULL)
    UNION ALL
    SELECT
      coalesce(nullif(btrim(d.origen), ''), '') AS origen,
      coalesce(nullif(btrim(d.destino), ''), '') AS destino,
      d.vertical,
      0 AS es_busqueda_vacia,
      1 AS es_waitlist
    FROM public.solicitudes_demanda d
    WHERE d.created_at >= v_desde
      AND (nullif(btrim(d.origen), '') IS NOT NULL OR nullif(btrim(d.destino), '') IS NOT NULL)
  ),
  agrupado AS (
    SELECT
      nullif(origen, '') AS origen,
      nullif(destino, '') AS destino,
      vertical,
      sum(es_busqueda_vacia)::integer AS busquedas_vacias,
      sum(es_waitlist)::integer AS waitlist_count,
      count(*)::integer AS total_demanda
    FROM fuentes
    GROUP BY origen, destino, vertical
    ORDER BY total_demanda DESC, waitlist_count DESC, origen, destino
    LIMIT 15
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'origen', a.origen,
        'destino', a.destino,
        'vertical', a.vertical,
        'busquedas_vacias', a.busquedas_vacias,
        'waitlist_count', a.waitlist_count,
        'total_demanda', a.total_demanda
      )
      ORDER BY a.total_demanda DESC, a.waitlist_count DESC
    ),
    '[]'::jsonb
  ) INTO v_rutas_sin_cobertura
  FROM agrupado a;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'vertical', v.vertical,
        'pendientes', v.pendientes,
        'total', v.total
      )
      ORDER BY v.total DESC, v.vertical
    ),
    '[]'::jsonb
  ) INTO v_demanda_por_vertical
  FROM (
    SELECT
      d.vertical,
      count(*) FILTER (WHERE d.estado = 'PENDIENTE')::integer AS pendientes,
      count(*) FILTER (WHERE d.created_at >= v_desde)::integer AS total
    FROM public.solicitudes_demanda d
    WHERE d.created_at >= v_desde OR d.estado = 'PENDIENTE'
    GROUP BY d.vertical
  ) v;

  WITH top404 AS (
    SELECT
      e.ruta_path,
      count(*)::integer AS hits,
      max(e.created_at) AS ultimo_visto,
      (array_agg(nullif(btrim(e.meta->>'referrer'), '') ORDER BY e.created_at DESC)
        FILTER (WHERE nullif(btrim(e.meta->>'referrer'), '') IS NOT NULL))[1] AS referrer
    FROM public.eventos_conversion e
    WHERE e.evento = '404'
      AND e.created_at >= v_desde
      AND nullif(btrim(e.ruta_path), '') IS NOT NULL
    GROUP BY e.ruta_path
    ORDER BY hits DESC, ultimo_visto DESC
    LIMIT 15
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'ruta_path', t.ruta_path,
        'hits', t.hits,
        'ultimo_visto', t.ultimo_visto,
        'referrer', t.referrer
      )
      ORDER BY t.hits DESC, t.ultimo_visto DESC
    ),
    '[]'::jsonb
  ) INTO v_top_404
  FROM top404 t;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'experimento', x.experimento,
        'variante', x.variante,
        'exposiciones', x.exposiciones,
        'conversiones', x.conversiones
      )
      ORDER BY x.experimento, x.variante
    ),
    '[]'::jsonb
  ) INTO v_experimentos
  FROM (
    SELECT
      e.experimento,
      e.variante,
      count(*) FILTER (WHERE e.evento = 'experimento_exposicion')::integer AS exposiciones,
      count(*) FILTER (WHERE e.evento = 'experimento_conversion')::integer AS conversiones
    FROM public.eventos_conversion e
    WHERE e.evento IN ('experimento_exposicion', 'experimento_conversion')
      AND e.created_at >= v_desde
      AND nullif(btrim(e.experimento), '') IS NOT NULL
      AND nullif(btrim(e.variante), '') IS NOT NULL
    GROUP BY e.experimento, e.variante
  ) x;

  RETURN jsonb_build_object(
    'totales', v_totales,
    'rutas_sin_cobertura', v_rutas_sin_cobertura,
    'demanda_por_vertical', v_demanda_por_vertical,
    'top_404', v_top_404,
    'experimentos', v_experimentos
  );
END $$;

COMMENT ON FUNCTION public.fn_metricas_demanda_cobertura(integer) IS
  'Resumen de demanda sin cobertura, lista de espera, errores 404, soporte/bajas abiertas y experimentos A/B (solo super_admin).';

CREATE OR REPLACE FUNCTION public.fn_sla_operadores(
  p_dias           integer DEFAULT 30,
  p_cooperativa_id uuid    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_super     boolean := coalesce(public.is_super_admin(), false);
  v_uid       uuid := auth.uid();
  v_desde     timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_dias, 30), 365)));
  v_resultado jsonb;
BEGIN
  IF p_cooperativa_id IS NULL THEN
    IF NOT v_super THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'EB_SIN_PERMISO',
        HINT = 'Solo el super administrador puede consultar el SLA de todos los operadores.';
    END IF;
  ELSE
    IF NOT v_super AND NOT EXISTS (
      SELECT 1
        FROM public.profiles pr
       WHERE pr.id = v_uid
         AND pr.cooperativa_id = p_cooperativa_id
         AND pr.eliminada_at IS NULL
         AND pr.role IN ('admin_cooperativa', 'taquillero')
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'EB_SIN_PERMISO',
        HINT = 'No tienes permiso para consultar el SLA de este operador.';
    END IF;
  END IF;

  WITH pagos_periodo AS (
    SELECT
      p.cooperativa_id,
      count(*) FILTER (WHERE p.verificado AND p.rechazado_at IS NULL)::integer AS pagos_verificados,
      count(*) FILTER (WHERE NOT p.verificado AND p.rechazado_at IS NULL)::integer AS pagos_pendientes,
      count(*) FILTER (WHERE p.rechazado_at IS NOT NULL)::integer AS pagos_rechazados
    FROM public.pagos p
    WHERE p.created_at >= v_desde
      AND p.tipo_pago = 'DIGITAL'
      AND (p_cooperativa_id IS NULL OR p.cooperativa_id = p_cooperativa_id)
    GROUP BY p.cooperativa_id
  ),
  tiempos_verif AS (
    SELECT
      p.cooperativa_id,
      round((percentile_cont(0.5) WITHIN GROUP (
        ORDER BY greatest(0, EXTRACT(EPOCH FROM (p.verificado_at - p.created_at)) / 60.0)
      ))::numeric, 1) AS minutos_mediana_verificacion,
      round((avg(
        greatest(0, EXTRACT(EPOCH FROM (p.verificado_at - p.created_at)) / 60.0)
      ))::numeric, 1) AS minutos_promedio_verificacion
    FROM public.pagos p
    WHERE p.created_at >= v_desde
      AND p.tipo_pago = 'DIGITAL'
      AND p.verificado
      AND p.rechazado_at IS NULL
      AND p.verificado_at IS NOT NULL
      AND (p_cooperativa_id IS NULL OR p.cooperativa_id = p_cooperativa_id)
    GROUP BY p.cooperativa_id
  ),
  opiniones_periodo AS (
    SELECT
      o.cooperativa_id,
      count(*)::integer AS total_opiniones,
      round(
        100.0 * count(*) FILTER (WHERE o.respuesta IN ('rapido', 'claro', 'recomendaria')) / nullif(count(*), 0),
        1
      ) AS opiniones_positivas_pct
    FROM public.opiniones_compra o
    WHERE o.created_at >= v_desde
      AND o.cooperativa_id IS NOT NULL
      AND (p_cooperativa_id IS NULL OR o.cooperativa_id = p_cooperativa_id)
    GROUP BY o.cooperativa_id
  ),
  filas AS (
    SELECT
      c.id AS cooperativa_id,
      c.nombre,
      c.tipo_aliado::text AS tipo_aliado,
      coalesce(pp.pagos_verificados, 0) AS pagos_verificados,
      coalesce(pp.pagos_pendientes, 0) AS pagos_pendientes,
      coalesce(pp.pagos_rechazados, 0) AS pagos_rechazados,
      tv.minutos_mediana_verificacion,
      tv.minutos_promedio_verificacion,
      CASE
        WHEN coalesce(pp.pagos_verificados, 0) + coalesce(pp.pagos_rechazados, 0) > 0
          THEN round(
            100.0 * coalesce(pp.pagos_verificados, 0)
            / (coalesce(pp.pagos_verificados, 0) + coalesce(pp.pagos_rechazados, 0)),
            1
          )
        ELSE NULL
      END AS tasa_aprobacion,
      c.calificacion_promedio,
      coalesce(c.total_calificaciones, 0)::integer AS total_calificaciones,
      coalesce(op.total_opiniones, 0) AS total_opiniones,
      op.opiniones_positivas_pct,
      CASE
        WHEN coalesce(pp.pagos_verificados, 0) = 0 OR tv.minutos_mediana_verificacion IS NULL THEN 'SIN_DATOS'
        WHEN tv.minutos_mediana_verificacion <= 15 THEN 'OPTIMO'
        WHEN tv.minutos_mediana_verificacion <= 45 THEN 'ATENCION'
        ELSE 'CRITICO'
      END AS nivel_sla
    FROM public.cooperativas c
    LEFT JOIN pagos_periodo pp ON pp.cooperativa_id = c.id
    LEFT JOIN tiempos_verif tv ON tv.cooperativa_id = c.id
    LEFT JOIN opiniones_periodo op ON op.cooperativa_id = c.id
    WHERE c.estado = 'ACTIVA'
      AND NOT c.es_prueba
      AND (p_cooperativa_id IS NULL OR c.id = p_cooperativa_id)
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'cooperativa_id', f.cooperativa_id,
        'nombre', f.nombre,
        'tipo_aliado', f.tipo_aliado,
        'pagos_verificados', f.pagos_verificados,
        'pagos_pendientes', f.pagos_pendientes,
        'pagos_rechazados', f.pagos_rechazados,
        'minutos_mediana_verificacion', f.minutos_mediana_verificacion,
        'minutos_promedio_verificacion', f.minutos_promedio_verificacion,
        'tasa_aprobacion', f.tasa_aprobacion,
        'calificacion_promedio', f.calificacion_promedio,
        'total_calificaciones', f.total_calificaciones,
        'total_opiniones', f.total_opiniones,
        'opiniones_positivas_pct', f.opiniones_positivas_pct,
        'nivel_sla', f.nivel_sla
      )
      ORDER BY
        CASE f.nivel_sla
          WHEN 'CRITICO' THEN 1
          WHEN 'ATENCION' THEN 2
          WHEN 'OPTIMO' THEN 3
          ELSE 4
        END,
        f.pagos_pendientes DESC,
        f.nombre
    ),
    '[]'::jsonb
  ) INTO v_resultado
  FROM filas f;

  RETURN v_resultado;
END $$;

COMMENT ON FUNCTION public.fn_sla_operadores(integer, uuid) IS
  'Métricas de SLA de verificación de pagos digitales y satisfacción por operador activo no-prueba.';

REVOKE ALL ON FUNCTION public.fn_metricas_demanda_cobertura(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_metricas_demanda_cobertura(integer) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_sla_operadores(integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_sla_operadores(integer, uuid) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
