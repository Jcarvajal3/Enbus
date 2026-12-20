-- Paquetes Turísticos y Salidas Programadas (Vertical Agencias de Viajes).
--
--   1. Enums public.estado_paquete, public.tipo_duracion_paquete y public.estado_salida_paquete.
--   2. Tabla public.paquetes con constraints, trigger updated_at e índices de catálogo.
--   3. Tabla public.paquete_salidas con constraints, trigger updated_at e índices de disponibilidad.
--   4. Bucket público storage.buckets ('fotos-paquetes', 5 MB, jpg/png/webp) y policies RLS en
--      storage.objects por carpeta <cooperativa_id>/.
--   5. Helper público SECURITY DEFINER fn_aliado_publico_paquetes(uuid) para filtrar aliados
--      activos, no de prueba y con módulo 'paquetes_turisticos' sin exponer la columna privada
--      public.cooperativas.es_prueba a anon/authenticated (20261109000009).
--   6. RLS estricta en public.paquetes y public.paquete_salidas (solo SELECT directo; toda
--      escritura ocurre vía RPCs SECURITY DEFINER).
--   7. Helper interno _generar_slug_paquete(text, uuid) y 4 RPCs de gestión para admin_cooperativa:
--      fn_guardar_paquete, fn_cambiar_estado_paquete, fn_guardar_salida_paquete y
--      fn_cancelar_salida_paquete.
--   8. Comprobaciones de privilegios e integridad al cierre de la transacción.
--
-- Re-ejecutable e idempotente.
BEGIN;

-- ─── 1. Enums ────────────────────────────────────────────────────────────────
DO $$
BEGIN
  CREATE TYPE public.estado_paquete AS ENUM ('BORRADOR', 'PUBLICADO', 'PAUSADO', 'ARCHIVADO');
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

COMMENT ON TYPE public.estado_paquete IS
  'Ciclo de vida editorial de un paquete turístico: borrador, publicado en catálogo, pausado o archivado.';

DO $$
BEGIN
  CREATE TYPE public.tipo_duracion_paquete AS ENUM ('FULL_DAY', 'MULTI_DIA');
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

COMMENT ON TYPE public.tipo_duracion_paquete IS
  'Modalidad de duración del paquete turístico: excursión de un día (FULL_DAY) o viaje de varios días (MULTI_DIA).';

DO $$
BEGIN
  CREATE TYPE public.estado_salida_paquete AS ENUM ('DISPONIBLE', 'LLENA', 'COMPLETADA', 'CANCELADA');
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

COMMENT ON TYPE public.estado_salida_paquete IS
  'Estado operativo de una salida programada de un paquete turístico.';

-- ─── 2. Tabla public.paquetes ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.paquetes (
  id                   uuid                        PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperativa_id       uuid                        NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  titulo               text                        NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 3 AND 120),
  slug                 text                        NOT NULL UNIQUE
                                                   CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 3 AND 140),
  descripcion_corta    text                        CHECK (descripcion_corta IS NULL OR char_length(descripcion_corta) <= 240),
  descripcion          text                        CHECK (descripcion IS NULL OR char_length(descripcion) <= 4000),
  estado_destino       text                        NOT NULL,
  ciudad_destino       text                        NOT NULL,
  ciudad_salida        text,
  punto_encuentro      text                        CHECK (punto_encuentro IS NULL OR char_length(punto_encuentro) <= 300),
  tipo_duracion        public.tipo_duracion_paquete NOT NULL DEFAULT 'FULL_DAY',
  duracion_dias        integer                     NOT NULL DEFAULT 1 CHECK (duracion_dias BETWEEN 1 AND 30),
  duracion_noches      integer                     NOT NULL DEFAULT 0 CHECK (duracion_noches BETWEEN 0 AND 29),
  precio_usd           numeric(10,2)               NOT NULL CHECK (precio_usd > 0),
  incluye              text[]                      NOT NULL DEFAULT ARRAY[]::text[] CHECK (cardinality(incluye) <= 20),
  no_incluye           text[]                      NOT NULL DEFAULT ARRAY[]::text[] CHECK (cardinality(no_incluye) <= 20),
  itinerario           jsonb                       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(itinerario) = 'array'),
  recomendaciones      text                        CHECK (recomendaciones IS NULL OR char_length(recomendaciones) <= 2000),
  politica_cancelacion text                        CHECK (politica_cancelacion IS NULL OR char_length(politica_cancelacion) <= 1500),
  fotos                text[]                      NOT NULL DEFAULT ARRAY[]::text[] CHECK (cardinality(fotos) <= 6),
  estado               public.estado_paquete       NOT NULL DEFAULT 'BORRADOR',
  destacado            boolean                     NOT NULL DEFAULT false,
  created_at           timestamptz                 NOT NULL DEFAULT now(),
  updated_at           timestamptz                 NOT NULL DEFAULT now(),
  CONSTRAINT chk_paquetes_noches_dias CHECK (
    duracion_noches <= duracion_dias
    AND (tipo_duracion <> 'FULL_DAY'::public.tipo_duracion_paquete OR (duracion_dias = 1 AND duracion_noches = 0))
  )
);

COMMENT ON TABLE public.paquetes IS
  'Catálogo de paquetes turísticos y full days publicados por aliados con módulo paquetes_turisticos.';
COMMENT ON COLUMN public.paquetes.precio_usd IS
  'Precio base por persona en USD de referencia (puede sobreescribirse por salida en paquete_salidas.precio_override_usd).';
COMMENT ON COLUMN public.paquetes.fotos IS
  'Rutas relativas dentro del bucket público fotos-paquetes (prefijo <cooperativa_id>/). Máximo 6 fotos.';

DROP TRIGGER IF EXISTS set_paquetes_updated_at ON public.paquetes;
CREATE TRIGGER set_paquetes_updated_at
  BEFORE UPDATE ON public.paquetes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_paquetes_cooperativa_estado
  ON public.paquetes (cooperativa_id, estado);

CREATE INDEX IF NOT EXISTS idx_paquetes_publicados_destino
  ON public.paquetes (estado, ciudad_destino)
  WHERE estado = 'PUBLICADO';

CREATE INDEX IF NOT EXISTS idx_paquetes_publicados_destacado
  ON public.paquetes (destacado DESC, created_at DESC)
  WHERE estado = 'PUBLICADO';

-- ─── 3. Tabla public.paquete_salidas ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.paquete_salidas (
  id                  uuid                         PRIMARY KEY DEFAULT gen_random_uuid(),
  paquete_id          uuid                         NOT NULL REFERENCES public.paquetes(id) ON DELETE CASCADE,
  cooperativa_id      uuid                         NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  fecha_inicio        date                         NOT NULL,
  fecha_fin           date                         NOT NULL,
  hora_salida         time,
  cupos_totales       integer                      NOT NULL CHECK (cupos_totales BETWEEN 1 AND 500),
  cupos_disponibles   integer                      NOT NULL CHECK (cupos_disponibles >= 0 AND cupos_disponibles <= cupos_totales),
  precio_override_usd numeric(10,2)                CHECK (precio_override_usd IS NULL OR precio_override_usd > 0),
  estado              public.estado_salida_paquete NOT NULL DEFAULT 'DISPONIBLE',
  notas               text                         CHECK (notas IS NULL OR char_length(notas) <= 500),
  motivo_cancelacion  text                         CHECK (motivo_cancelacion IS NULL OR char_length(motivo_cancelacion) <= 300),
  created_at          timestamptz                  NOT NULL DEFAULT now(),
  updated_at          timestamptz                  NOT NULL DEFAULT now(),
  CONSTRAINT chk_paquete_salidas_fechas CHECK (fecha_fin >= fecha_inicio)
);

COMMENT ON TABLE public.paquete_salidas IS
  'Salidas con fecha y cupos programadas para cada paquete turístico.';
COMMENT ON COLUMN public.paquete_salidas.precio_override_usd IS
  'Precio especial en USD por persona para esta salida; si es NULL aplica public.paquetes.precio_usd.';

DROP TRIGGER IF EXISTS set_paquete_salidas_updated_at ON public.paquete_salidas;
CREATE TRIGGER set_paquete_salidas_updated_at
  BEFORE UPDATE ON public.paquete_salidas
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_paquete_salidas_paquete_fecha
  ON public.paquete_salidas (paquete_id, fecha_inicio);

CREATE INDEX IF NOT EXISTS idx_paquete_salidas_coop_fecha
  ON public.paquete_salidas (cooperativa_id, fecha_inicio);

CREATE INDEX IF NOT EXISTS idx_paquete_salidas_futuras_disponibles
  ON public.paquete_salidas (paquete_id, fecha_inicio)
  WHERE estado IN ('DISPONIBLE', 'LLENA');

-- ─── 4. Bucket Storage fotos-paquetes y policies ─────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'fotos-paquetes',
  'fotos-paquetes',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
  SET public             = EXCLUDED.public,
      file_size_limit    = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Fotos paquetes: lectura publica" ON storage.objects;
CREATE POLICY "Fotos paquetes: lectura publica"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'fotos-paquetes');

DROP POLICY IF EXISTS "Fotos paquetes: subir" ON storage.objects;
CREATE POLICY "Fotos paquetes: subir"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'fotos-paquetes'
    AND (
      coalesce((SELECT public.is_super_admin()), false)
      OR (
        (SELECT public.user_role()) = 'admin_cooperativa'
        AND (storage.foldername(name))[1] = (SELECT public.user_cooperativa_id())::text
        AND EXISTS (
          SELECT 1
            FROM public.cooperativas c
           WHERE c.id = (SELECT public.user_cooperativa_id())
             AND 'paquetes_turisticos' = ANY(c.modulos)
        )
      )
    )
  );

DROP POLICY IF EXISTS "Fotos paquetes: actualizar" ON storage.objects;
CREATE POLICY "Fotos paquetes: actualizar"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'fotos-paquetes'
    AND (
      coalesce((SELECT public.is_super_admin()), false)
      OR (
        (SELECT public.user_role()) = 'admin_cooperativa'
        AND (storage.foldername(name))[1] = (SELECT public.user_cooperativa_id())::text
        AND EXISTS (
          SELECT 1
            FROM public.cooperativas c
           WHERE c.id = (SELECT public.user_cooperativa_id())
             AND 'paquetes_turisticos' = ANY(c.modulos)
        )
      )
    )
  )
  WITH CHECK (
    bucket_id = 'fotos-paquetes'
    AND (
      coalesce((SELECT public.is_super_admin()), false)
      OR (
        (SELECT public.user_role()) = 'admin_cooperativa'
        AND (storage.foldername(name))[1] = (SELECT public.user_cooperativa_id())::text
        AND EXISTS (
          SELECT 1
            FROM public.cooperativas c
           WHERE c.id = (SELECT public.user_cooperativa_id())
             AND 'paquetes_turisticos' = ANY(c.modulos)
        )
      )
    )
  );

DROP POLICY IF EXISTS "Fotos paquetes: eliminar" ON storage.objects;
CREATE POLICY "Fotos paquetes: eliminar"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'fotos-paquetes'
    AND (
      coalesce((SELECT public.is_super_admin()), false)
      OR (
        (SELECT public.user_role()) = 'admin_cooperativa'
        AND (storage.foldername(name))[1] = (SELECT public.user_cooperativa_id())::text
        AND EXISTS (
          SELECT 1
            FROM public.cooperativas c
           WHERE c.id = (SELECT public.user_cooperativa_id())
             AND 'paquetes_turisticos' = ANY(c.modulos)
        )
      )
    )
  );

-- ─── 5. Helper RLS para visibilidad pública (evita exponer es_prueba) ────────
-- public.cooperativas.es_prueba no tiene GRANT SELECT para anon/authenticated
-- (20261109000009 + 20261220000001). Este helper SECURITY DEFINER permite evaluar
-- la visibilidad pública en políticas RLS sin conceder lectura de columnas privadas.
CREATE OR REPLACE FUNCTION public.fn_aliado_publico_paquetes(p_cooperativa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.cooperativas c
     WHERE c.id = p_cooperativa_id
       AND c.estado = 'ACTIVA'
       AND NOT coalesce(c.es_prueba, false)
       AND 'paquetes_turisticos' = ANY(c.modulos)
  );
$$;

COMMENT ON FUNCTION public.fn_aliado_publico_paquetes(uuid) IS
  'Devuelve true si el aliado está ACTIVA, no es de prueba y tiene habilitado paquetes_turisticos. Usado por políticas RLS públicas de paquetes y salidas.';

REVOKE ALL ON FUNCTION public.fn_aliado_publico_paquetes(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_aliado_publico_paquetes(uuid) TO anon, authenticated, service_role;

-- ─── 6. RLS y privilegios en public.paquetes y public.paquete_salidas ────────
ALTER TABLE public.paquetes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paquete_salidas ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.paquetes, public.paquete_salidas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.paquetes, public.paquete_salidas TO anon, authenticated;
GRANT ALL ON public.paquetes, public.paquete_salidas TO service_role;

-- Policies en public.paquetes
DROP POLICY IF EXISTS "Paquetes: lectura publica" ON public.paquetes;
CREATE POLICY "Paquetes: lectura publica"
  ON public.paquetes FOR SELECT
  USING (
    estado = 'PUBLICADO'
    AND public.fn_aliado_publico_paquetes(cooperativa_id)
  );

DROP POLICY IF EXISTS "Paquetes: lectura staff" ON public.paquetes;
CREATE POLICY "Paquetes: lectura staff"
  ON public.paquetes FOR SELECT TO authenticated
  USING (
    (SELECT public.user_role()) IN ('admin_cooperativa', 'taquillero')
    AND cooperativa_id = (SELECT public.user_cooperativa_id())
  );

DROP POLICY IF EXISTS "Paquetes: lectura super admin" ON public.paquetes;
CREATE POLICY "Paquetes: lectura super admin"
  ON public.paquetes FOR SELECT TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false));

-- Policies en public.paquete_salidas
DROP POLICY IF EXISTS "Salidas paquete: lectura publica" ON public.paquete_salidas;
CREATE POLICY "Salidas paquete: lectura publica"
  ON public.paquete_salidas FOR SELECT
  USING (
    estado IN ('DISPONIBLE', 'LLENA')
    AND fecha_inicio >= (now() AT TIME ZONE 'America/Caracas')::date
    AND public.fn_aliado_publico_paquetes(cooperativa_id)
    AND EXISTS (
      SELECT 1
        FROM public.paquetes p
       WHERE p.id = paquete_salidas.paquete_id
         AND p.cooperativa_id = paquete_salidas.cooperativa_id
         AND p.estado = 'PUBLICADO'
    )
  );

DROP POLICY IF EXISTS "Salidas paquete: lectura staff" ON public.paquete_salidas;
CREATE POLICY "Salidas paquete: lectura staff"
  ON public.paquete_salidas FOR SELECT TO authenticated
  USING (
    (SELECT public.user_role()) IN ('admin_cooperativa', 'taquillero')
    AND cooperativa_id = (SELECT public.user_cooperativa_id())
  );

DROP POLICY IF EXISTS "Salidas paquete: lectura super admin" ON public.paquete_salidas;
CREATE POLICY "Salidas paquete: lectura super admin"
  ON public.paquete_salidas FOR SELECT TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false));

-- ─── 7. Helper interno de slug ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._generar_slug_paquete(
  p_titulo     text,
  p_exclude_id uuid DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limpio    text;
  v_base      text;
  v_candidato text;
  v_sufijo    integer := 2;
  v_rand      text;
BEGIN
  v_limpio := translate(
    lower(btrim(coalesce(p_titulo, ''))),
    'áéíóúüñàèìòùâêîôûãõç',
    'aeiouunaeiouaeiouaoc'
  );
  v_limpio := btrim(regexp_replace(v_limpio, '[^a-z0-9]+', '-', 'g'), '-');

  IF v_limpio = '' THEN
    v_base := 'paquete';
  ELSIF char_length(v_limpio) < 3 THEN
    v_base := 'paquete-' || v_limpio;
  ELSE
    v_base := btrim(left(v_limpio, 120), '-');
    IF char_length(v_base) < 3 THEN
      v_base := 'paquete';
    END IF;
  END IF;

  v_candidato := v_base;
  IF NOT EXISTS (
    SELECT 1
      FROM public.paquetes p
     WHERE p.slug = v_candidato
       AND (p_exclude_id IS NULL OR p.id <> p_exclude_id)
  ) THEN
    RETURN v_candidato;
  END IF;

  WHILE v_sufijo <= 50 LOOP
    v_candidato := v_base || '-' || v_sufijo::text;
    IF NOT EXISTS (
      SELECT 1
        FROM public.paquetes p
       WHERE p.slug = v_candidato
         AND (p_exclude_id IS NULL OR p.id <> p_exclude_id)
    ) THEN
      RETURN v_candidato;
    END IF;
    v_sufijo := v_sufijo + 1;
  END LOOP;

  LOOP
    v_rand := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    v_candidato := btrim(left(v_base, 128), '-') || '-' || v_rand;
    IF NOT EXISTS (
      SELECT 1
        FROM public.paquetes p
       WHERE p.slug = v_candidato
         AND (p_exclude_id IS NULL OR p.id <> p_exclude_id)
    ) THEN
      RETURN v_candidato;
    END IF;
  END LOOP;
END $$;

COMMENT ON FUNCTION public._generar_slug_paquete(text, uuid) IS
  'Helper interno SECURITY DEFINER: genera un slug URL-safe único (3..140 chars) para public.paquetes.';

REVOKE ALL ON FUNCTION public._generar_slug_paquete(text, uuid) FROM PUBLIC, anon, authenticated;

-- ─── 8. RPCs de gestión de paquetes y salidas ────────────────────────────────

-- 8.1 Crear o actualizar paquete turístico
CREATE OR REPLACE FUNCTION public.fn_guardar_paquete(
  p_paquete_id           uuid,
  p_titulo               text,
  p_descripcion_corta    text,
  p_descripcion          text,
  p_estado_destino       text,
  p_ciudad_destino       text,
  p_ciudad_salida        text,
  p_punto_encuentro      text,
  p_tipo_duracion        public.tipo_duracion_paquete,
  p_duracion_dias        integer,
  p_duracion_noches      integer,
  p_precio_usd           numeric,
  p_incluye              text[],
  p_no_incluye           text[],
  p_itinerario           jsonb,
  p_recomendaciones      text,
  p_politica_cancelacion text,
  p_fotos                text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx                  record;
  v_titulo               text;
  v_descripcion_corta    text;
  v_descripcion          text;
  v_estado_destino       text;
  v_ciudad_destino       text;
  v_ciudad_salida        text;
  v_punto_encuentro      text;
  v_tipo_duracion        public.tipo_duracion_paquete;
  v_duracion_dias        integer;
  v_duracion_noches      integer;
  v_precio_usd           numeric(10,2);
  v_incluye              text[];
  v_no_incluye           text[];
  v_itinerario           jsonb;
  v_recomendaciones      text;
  v_politica_cancelacion text;
  v_fotos                text[];
  v_prefijo              text;
  v_slug                 text;
  v_actual               public.paquetes%ROWTYPE;
  v_row                  public.paquetes%ROWTYPE;
  v_faltantes            text[] := ARRAY[]::text[];
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar(
      'EB_SIN_PERMISO',
      'Solo el administrador de la agencia puede crear o editar paquetes turísticos.'
    );
  END IF;
  PERFORM public._exigir_modulo(v_ctx.o_cooperativa_id, 'paquetes_turisticos');

  -- Validación de textos
  v_titulo := btrim(coalesce(p_titulo, ''));
  IF char_length(v_titulo) < 3 OR char_length(v_titulo) > 120 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'El título del paquete debe tener entre 3 y 120 caracteres.',
      '{"campo":"titulo"}'::jsonb
    );
  END IF;

  v_descripcion_corta := nullif(btrim(coalesce(p_descripcion_corta, '')), '');
  IF v_descripcion_corta IS NOT NULL AND char_length(v_descripcion_corta) > 240 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'La descripción corta no puede superar los 240 caracteres.',
      '{"campo":"descripcion_corta"}'::jsonb
    );
  END IF;

  v_descripcion := nullif(btrim(coalesce(p_descripcion, '')), '');
  IF v_descripcion IS NOT NULL AND char_length(v_descripcion) > 4000 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'La descripción detallada no puede superar los 4000 caracteres.',
      '{"campo":"descripcion"}'::jsonb
    );
  END IF;

  v_estado_destino := btrim(coalesce(p_estado_destino, ''));
  v_ciudad_destino := btrim(coalesce(p_ciudad_destino, ''));
  IF char_length(v_estado_destino) < 2 OR char_length(v_estado_destino) > 100
     OR char_length(v_ciudad_destino) < 2 OR char_length(v_ciudad_destino) > 100 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Indica el estado y la ciudad de destino del paquete.',
      '{"campo":"destino"}'::jsonb
    );
  END IF;

  v_ciudad_salida := nullif(btrim(coalesce(p_ciudad_salida, '')), '');
  IF v_ciudad_salida IS NOT NULL AND char_length(v_ciudad_salida) > 100 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'La ciudad de salida no puede superar los 100 caracteres.',
      '{"campo":"ciudad_salida"}'::jsonb
    );
  END IF;

  v_punto_encuentro := nullif(btrim(coalesce(p_punto_encuentro, '')), '');
  IF v_punto_encuentro IS NOT NULL AND char_length(v_punto_encuentro) > 300 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'El punto de encuentro no puede superar los 300 caracteres.',
      '{"campo":"punto_encuentro"}'::jsonb
    );
  END IF;

  -- Validación de duración
  v_tipo_duracion := coalesce(p_tipo_duracion, 'FULL_DAY'::public.tipo_duracion_paquete);
  IF v_tipo_duracion = 'FULL_DAY'::public.tipo_duracion_paquete THEN
    v_duracion_dias := 1;
    v_duracion_noches := 0;
  ELSE
    v_duracion_dias := coalesce(p_duracion_dias, 0);
    v_duracion_noches := coalesce(p_duracion_noches, -1);
    IF v_duracion_dias < 1 OR v_duracion_dias > 30
       OR v_duracion_noches < 0 OR v_duracion_noches > 29
       OR v_duracion_noches > v_duracion_dias THEN
      PERFORM public._fallar(
        'EB_DATOS_INVALIDOS',
        'Revisa la duración: entre 1 y 30 días, y las noches no pueden superar los días.',
        '{"campo":"duracion"}'::jsonb
      );
    END IF;
  END IF;

  -- Validación de precio
  IF p_precio_usd IS NULL OR p_precio_usd <= 0 OR p_precio_usd > 99999999.99 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'El precio por persona en USD debe ser mayor que cero.',
      '{"campo":"precio_usd"}'::jsonb
    );
  END IF;
  v_precio_usd := round(p_precio_usd, 2);
  IF v_precio_usd <= 0 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'El precio por persona en USD debe ser mayor que cero.',
      '{"campo":"precio_usd"}'::jsonb
    );
  END IF;

  -- Limpieza de incluye / no_incluye
  SELECT coalesce(
    ARRAY(
      SELECT btrim(x)
        FROM unnest(coalesce(p_incluye, ARRAY[]::text[])) WITH ORDINALITY AS t(x, ord)
       WHERE x IS NOT NULL AND btrim(x) <> ''
       ORDER BY ord
    ),
    ARRAY[]::text[]
  ) INTO v_incluye;

  IF cardinality(v_incluye) > 20 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Puedes agregar hasta 20 ítems en «Qué incluye».',
      '{"campo":"incluye"}'::jsonb
    );
  END IF;

  SELECT coalesce(
    ARRAY(
      SELECT btrim(x)
        FROM unnest(coalesce(p_no_incluye, ARRAY[]::text[])) WITH ORDINALITY AS t(x, ord)
       WHERE x IS NOT NULL AND btrim(x) <> ''
       ORDER BY ord
    ),
    ARRAY[]::text[]
  ) INTO v_no_incluye;

  IF cardinality(v_no_incluye) > 20 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Puedes agregar hasta 20 ítems en «No incluye».',
      '{"campo":"no_incluye"}'::jsonb
    );
  END IF;

  -- Validación de itinerario
  v_itinerario := coalesce(p_itinerario, '[]'::jsonb);
  IF jsonb_typeof(v_itinerario) <> 'array' THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'El itinerario debe enviarse como una lista de días.',
      '{"campo":"itinerario"}'::jsonb
    );
  END IF;
  IF jsonb_array_length(v_itinerario) > 30 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'El itinerario no puede tener más de 30 días.',
      '{"campo":"itinerario"}'::jsonb
    );
  END IF;
  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(v_itinerario) AS el
     WHERE jsonb_typeof(el) <> 'object'
  ) THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Cada día del itinerario debe tener un formato válido.',
      '{"campo":"itinerario"}'::jsonb
    );
  END IF;

  v_recomendaciones := nullif(btrim(coalesce(p_recomendaciones, '')), '');
  IF v_recomendaciones IS NOT NULL AND char_length(v_recomendaciones) > 2000 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Las recomendaciones no pueden superar los 2000 caracteres.',
      '{"campo":"recomendaciones"}'::jsonb
    );
  END IF;

  v_politica_cancelacion := nullif(btrim(coalesce(p_politica_cancelacion, '')), '');
  IF v_politica_cancelacion IS NOT NULL AND char_length(v_politica_cancelacion) > 1500 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'La política de cancelación no puede superar los 1500 caracteres.',
      '{"campo":"politica_cancelacion"}'::jsonb
    );
  END IF;

  -- Limpieza, deduplicación y validación de pertenencia de fotos
  SELECT coalesce(
    ARRAY(
      SELECT elem
        FROM (
          SELECT btrim(f) AS elem, min(ord) AS primer_ord
            FROM unnest(coalesce(p_fotos, ARRAY[]::text[])) WITH ORDINALITY AS t(f, ord)
           WHERE f IS NOT NULL AND btrim(f) <> ''
           GROUP BY btrim(f)
        ) dedup
       ORDER BY primer_ord
    ),
    ARRAY[]::text[]
  ) INTO v_fotos;

  IF cardinality(v_fotos) > 6 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Puedes subir hasta 6 fotos por paquete.',
      '{"campo":"fotos"}'::jsonb
    );
  END IF;

  v_prefijo := v_ctx.o_cooperativa_id::text || '/';
  IF EXISTS (
    SELECT 1
      FROM unnest(v_fotos) AS f
     WHERE left(f, char_length(v_prefijo)) <> v_prefijo
        OR char_length(f) <= char_length(v_prefijo)
        OR strpos(f, '..') > 0
        OR strpos(f, '\') > 0
  ) THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Una o más fotos no pertenecen a tu agencia.',
      '{"campo":"fotos"}'::jsonb
    );
  END IF;

  -- Crear o actualizar
  IF p_paquete_id IS NULL THEN
    v_slug := public._generar_slug_paquete(v_titulo, NULL);

    INSERT INTO public.paquetes (
      cooperativa_id, titulo, slug, descripcion_corta, descripcion,
      estado_destino, ciudad_destino, ciudad_salida, punto_encuentro,
      tipo_duracion, duracion_dias, duracion_noches, precio_usd,
      incluye, no_incluye, itinerario, recomendaciones, politica_cancelacion,
      fotos, estado
    )
    VALUES (
      v_ctx.o_cooperativa_id, v_titulo, v_slug, v_descripcion_corta, v_descripcion,
      v_estado_destino, v_ciudad_destino, v_ciudad_salida, v_punto_encuentro,
      v_tipo_duracion, v_duracion_dias, v_duracion_noches, v_precio_usd,
      v_incluye, v_no_incluye, v_itinerario, v_recomendaciones, v_politica_cancelacion,
      v_fotos, 'BORRADOR'
    )
    RETURNING * INTO v_row;
  ELSE
    SELECT * INTO v_actual
      FROM public.paquetes
     WHERE id = p_paquete_id
       AND cooperativa_id = v_ctx.o_cooperativa_id
     FOR UPDATE;

    IF NOT FOUND THEN
      PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos este paquete en tu agencia.');
    END IF;

    IF v_actual.estado = 'PUBLICADO'::public.estado_paquete THEN
      IF char_length(btrim(coalesce(v_titulo, ''))) < 3 THEN
        v_faltantes := array_append(v_faltantes, 'titulo');
      END IF;
      IF char_length(btrim(coalesce(v_descripcion_corta, ''))) = 0 THEN
        v_faltantes := array_append(v_faltantes, 'descripcion_corta');
      END IF;
      IF char_length(btrim(coalesce(v_estado_destino, ''))) = 0 THEN
        v_faltantes := array_append(v_faltantes, 'estado_destino');
      END IF;
      IF char_length(btrim(coalesce(v_ciudad_destino, ''))) = 0 THEN
        v_faltantes := array_append(v_faltantes, 'ciudad_destino');
      END IF;
      IF char_length(btrim(coalesce(v_ciudad_salida, ''))) = 0 THEN
        v_faltantes := array_append(v_faltantes, 'ciudad_salida');
      END IF;
      IF coalesce(v_precio_usd, 0) <= 0 THEN
        v_faltantes := array_append(v_faltantes, 'precio_usd');
      END IF;
      IF coalesce(cardinality(v_incluye), 0) < 1 THEN
        v_faltantes := array_append(v_faltantes, 'incluye');
      END IF;

      IF cardinality(v_faltantes) > 0 THEN
        PERFORM public._fallar(
          'EB_PAQUETE_INCOMPLETO',
          'Un paquete publicado debe conservar completos: título, descripción corta, destino, ciudad de salida, precio en USD y al menos un ítem en «Qué incluye».',
          jsonb_build_object('faltantes', to_jsonb(v_faltantes))
        );
      END IF;
    END IF;

    UPDATE public.paquetes
       SET titulo               = v_titulo,
           descripcion_corta    = v_descripcion_corta,
           descripcion          = v_descripcion,
           estado_destino       = v_estado_destino,
           ciudad_destino       = v_ciudad_destino,
           ciudad_salida        = v_ciudad_salida,
           punto_encuentro      = v_punto_encuentro,
           tipo_duracion        = v_tipo_duracion,
           duracion_dias        = v_duracion_dias,
           duracion_noches      = v_duracion_noches,
           precio_usd           = v_precio_usd,
           incluye              = v_incluye,
           no_incluye           = v_no_incluye,
           itinerario           = v_itinerario,
           recomendaciones      = v_recomendaciones,
           politica_cancelacion = v_politica_cancelacion,
           fotos                = v_fotos,
           updated_at           = now()
     WHERE id = p_paquete_id
     RETURNING * INTO v_row;
  END IF;

  RETURN to_jsonb(v_row);
END $$;

COMMENT ON FUNCTION public.fn_guardar_paquete(
  uuid, text, text, text, text, text, text, text,
  public.tipo_duracion_paquete, integer, integer, numeric,
  text[], text[], jsonb, text, text, text[]
) IS
  'Crea (en BORRADOR con slug único) o actualiza un paquete turístico. Exclusiva de admin_cooperativa con módulo paquetes_turisticos.';

-- 8.2 Cambiar estado del paquete (BORRADOR / PUBLICADO / PAUSADO / ARCHIVADO)
CREATE OR REPLACE FUNCTION public.fn_cambiar_estado_paquete(
  p_paquete_id uuid,
  p_estado     public.estado_paquete
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx       record;
  v_row       public.paquetes%ROWTYPE;
  v_faltantes text[] := ARRAY[]::text[];
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar(
      'EB_SIN_PERMISO',
      'Solo el administrador de la agencia puede cambiar el estado de un paquete.'
    );
  END IF;
  PERFORM public._exigir_modulo(v_ctx.o_cooperativa_id, 'paquetes_turisticos');

  IF p_paquete_id IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar el paquete que deseas actualizar.',
      '{"campo":"paquete_id"}'::jsonb
    );
  END IF;

  IF p_estado IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar el nuevo estado del paquete.',
      '{"campo":"estado"}'::jsonb
    );
  END IF;

  SELECT * INTO v_row
    FROM public.paquetes
   WHERE id = p_paquete_id
     AND cooperativa_id = v_ctx.o_cooperativa_id
   FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos este paquete en tu agencia.');
  END IF;

  IF p_estado = 'PUBLICADO'::public.estado_paquete THEN
    IF char_length(btrim(coalesce(v_row.titulo, ''))) < 3 THEN
      v_faltantes := array_append(v_faltantes, 'titulo');
    END IF;
    IF char_length(btrim(coalesce(v_row.descripcion_corta, ''))) = 0 THEN
      v_faltantes := array_append(v_faltantes, 'descripcion_corta');
    END IF;
    IF char_length(btrim(coalesce(v_row.estado_destino, ''))) = 0 THEN
      v_faltantes := array_append(v_faltantes, 'estado_destino');
    END IF;
    IF char_length(btrim(coalesce(v_row.ciudad_destino, ''))) = 0 THEN
      v_faltantes := array_append(v_faltantes, 'ciudad_destino');
    END IF;
    IF char_length(btrim(coalesce(v_row.ciudad_salida, ''))) = 0 THEN
      v_faltantes := array_append(v_faltantes, 'ciudad_salida');
    END IF;
    IF coalesce(v_row.precio_usd, 0) <= 0 THEN
      v_faltantes := array_append(v_faltantes, 'precio_usd');
    END IF;
    IF coalesce(cardinality(v_row.incluye), 0) < 1 THEN
      v_faltantes := array_append(v_faltantes, 'incluye');
    END IF;

    IF cardinality(v_faltantes) > 0 THEN
      PERFORM public._fallar(
        'EB_PAQUETE_INCOMPLETO',
        'Antes de publicar, completa los campos obligatorios: título, descripción corta, destino, ciudad de salida, precio en USD y al menos un ítem en «Qué incluye».',
        jsonb_build_object('faltantes', to_jsonb(v_faltantes))
      );
    END IF;
  END IF;

  UPDATE public.paquetes
     SET estado     = p_estado,
         updated_at = now()
   WHERE id = p_paquete_id
   RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END $$;

COMMENT ON FUNCTION public.fn_cambiar_estado_paquete(uuid, public.estado_paquete) IS
  'Cambia el estado editorial de un paquete turístico. Al publicar exige datos mínimos completos (EB_PAQUETE_INCOMPLETO).';

-- 8.3 Crear o editar salida programada de un paquete
CREATE OR REPLACE FUNCTION public.fn_guardar_salida_paquete(
  p_salida_id           uuid,
  p_paquete_id          uuid,
  p_fecha_inicio        date,
  p_fecha_fin           date,
  p_hora_salida         time,
  p_cupos_totales       integer,
  p_precio_override_usd numeric DEFAULT NULL,
  p_notas               text    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx                record;
  v_hoy                date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_paquete            record;
  v_actual             public.paquete_salidas%ROWTYPE;
  v_row                public.paquete_salidas%ROWTYPE;
  v_precio_override    numeric(10,2);
  v_notas              text;
  v_ocupados           integer;
  v_nuevos_disponibles integer;
  v_nuevo_estado       public.estado_salida_paquete;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar(
      'EB_SIN_PERMISO',
      'Solo el administrador de la agencia puede programar o editar salidas.'
    );
  END IF;
  PERFORM public._exigir_modulo(v_ctx.o_cooperativa_id, 'paquetes_turisticos');

  IF p_paquete_id IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar el paquete al que pertenece la salida.',
      '{"campo":"paquete_id"}'::jsonb
    );
  END IF;

  IF p_fecha_inicio IS NULL OR p_fecha_fin IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Indica las fechas de inicio y fin de la salida.',
      '{"campo":"fecha_inicio"}'::jsonb
    );
  END IF;

  IF p_fecha_fin < p_fecha_inicio THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'La fecha de regreso no puede ser anterior a la fecha de inicio.',
      '{"campo":"fecha_fin"}'::jsonb
    );
  END IF;

  IF p_cupos_totales IS NULL OR p_cupos_totales < 1 OR p_cupos_totales > 500 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Los cupos totales deben estar entre 1 y 500.',
      '{"campo":"cupos_totales"}'::jsonb
    );
  END IF;

  IF p_precio_override_usd IS NOT NULL THEN
    IF p_precio_override_usd <= 0 OR p_precio_override_usd > 99999999.99 THEN
      PERFORM public._fallar(
        'EB_DATOS_INVALIDOS',
        'El precio especial en USD debe ser mayor que cero.',
        '{"campo":"precio_override_usd"}'::jsonb
      );
    END IF;
    v_precio_override := round(p_precio_override_usd, 2);
    IF v_precio_override <= 0 THEN
      PERFORM public._fallar(
        'EB_DATOS_INVALIDOS',
        'El precio especial en USD debe ser mayor que cero.',
        '{"campo":"precio_override_usd"}'::jsonb
      );
    END IF;
  ELSE
    v_precio_override := NULL;
  END IF;

  v_notas := nullif(btrim(coalesce(p_notas, '')), '');
  IF v_notas IS NOT NULL AND char_length(v_notas) > 500 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Las notas de la salida no pueden superar los 500 caracteres.',
      '{"campo":"notas"}'::jsonb
    );
  END IF;

  -- Verifica pertenencia y estado del paquete padre
  SELECT p.id, p.estado
    INTO v_paquete
    FROM public.paquetes p
   WHERE p.id = p_paquete_id
     AND p.cooperativa_id = v_ctx.o_cooperativa_id;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos este paquete en tu agencia.');
  END IF;

  IF v_paquete.estado = 'ARCHIVADO'::public.estado_paquete THEN
    PERFORM public._fallar(
      'EB_OPERACION_NO_PERMITIDA',
      'No puedes programar ni editar salidas en un paquete archivado.'
    );
  END IF;

  IF p_salida_id IS NULL THEN
    IF p_fecha_inicio < v_hoy THEN
      PERFORM public._fallar(
        'EB_DATOS_INVALIDOS',
        'La fecha de inicio de la salida no puede estar en el pasado.',
        '{"campo":"fecha_inicio"}'::jsonb
      );
    END IF;

    INSERT INTO public.paquete_salidas (
      paquete_id, cooperativa_id, fecha_inicio, fecha_fin, hora_salida,
      cupos_totales, cupos_disponibles, precio_override_usd, estado, notas
    )
    VALUES (
      p_paquete_id, v_ctx.o_cooperativa_id, p_fecha_inicio, p_fecha_fin, p_hora_salida,
      p_cupos_totales, p_cupos_totales, v_precio_override, 'DISPONIBLE', v_notas
    )
    RETURNING * INTO v_row;
  ELSE
    SELECT * INTO v_actual
      FROM public.paquete_salidas
     WHERE id = p_salida_id
       AND cooperativa_id = v_ctx.o_cooperativa_id
     FOR UPDATE;

    IF NOT FOUND THEN
      PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta salida en tu agencia.');
    END IF;

    IF v_actual.paquete_id <> p_paquete_id THEN
      PERFORM public._fallar(
        'EB_DATOS_INVALIDOS',
        'Esta salida pertenece a otro paquete.',
        '{"campo":"paquete_id"}'::jsonb
      );
    END IF;

    IF v_actual.estado IN ('CANCELADA'::public.estado_salida_paquete, 'COMPLETADA'::public.estado_salida_paquete) THEN
      PERFORM public._fallar(
        'EB_OPERACION_NO_PERMITIDA',
        'No puedes editar una salida que ya fue cancelada o completada.'
      );
    END IF;

    IF p_fecha_inicio IS DISTINCT FROM v_actual.fecha_inicio AND p_fecha_inicio < v_hoy THEN
      PERFORM public._fallar(
        'EB_DATOS_INVALIDOS',
        'La fecha de inicio de la salida no puede estar en el pasado.',
        '{"campo":"fecha_inicio"}'::jsonb
      );
    END IF;

    v_ocupados := v_actual.cupos_totales - v_actual.cupos_disponibles;
    IF p_cupos_totales < v_ocupados THEN
      PERFORM public._fallar(
        'EB_DATOS_INVALIDOS',
        format('No puedes reducir los cupos por debajo de los %s ya ocupados.', v_ocupados),
        jsonb_build_object('campo', 'cupos_totales', 'ocupados', v_ocupados)
      );
    END IF;

    v_nuevos_disponibles := p_cupos_totales - v_ocupados;
    v_nuevo_estado := CASE
      WHEN v_nuevos_disponibles = 0 THEN 'LLENA'::public.estado_salida_paquete
      ELSE 'DISPONIBLE'::public.estado_salida_paquete
    END;

    UPDATE public.paquete_salidas
       SET fecha_inicio        = p_fecha_inicio,
           fecha_fin           = p_fecha_fin,
           hora_salida         = p_hora_salida,
           cupos_totales       = p_cupos_totales,
           cupos_disponibles   = v_nuevos_disponibles,
           precio_override_usd = v_precio_override,
           estado              = v_nuevo_estado,
           notas               = v_notas,
           updated_at          = now()
     WHERE id = p_salida_id
     RETURNING * INTO v_row;
  END IF;

  RETURN to_jsonb(v_row);
END $$;

COMMENT ON FUNCTION public.fn_guardar_salida_paquete(
  uuid, uuid, date, date, time, integer, numeric, text
) IS
  'Crea o edita una salida programada de un paquete turístico respetando cupos ocupados. Exclusiva de admin_cooperativa con módulo paquetes_turisticos.';

-- 8.4 Cancelar salida programada
CREATE OR REPLACE FUNCTION public.fn_cancelar_salida_paquete(
  p_salida_id uuid,
  p_motivo    text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx    record;
  v_actual public.paquete_salidas%ROWTYPE;
  v_motivo text := left(btrim(coalesce(p_motivo, '')), 300);
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar(
      'EB_SIN_PERMISO',
      'Solo el administrador de la agencia puede cancelar salidas.'
    );
  END IF;
  PERFORM public._exigir_modulo(v_ctx.o_cooperativa_id, 'paquetes_turisticos');

  IF p_salida_id IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar la salida que deseas cancelar.',
      '{"campo":"salida_id"}'::jsonb
    );
  END IF;

  SELECT * INTO v_actual
    FROM public.paquete_salidas
   WHERE id = p_salida_id
     AND cooperativa_id = v_ctx.o_cooperativa_id
   FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta salida en tu agencia.');
  END IF;

  IF v_actual.estado = 'CANCELADA'::public.estado_salida_paquete THEN
    RETURN jsonb_build_object(
      'ok', true,
      'salida_id', p_salida_id,
      'paquete_id', v_actual.paquete_id,
      'estado', 'CANCELADA',
      'ya_procesado', true
    );
  END IF;

  IF v_actual.estado = 'COMPLETADA'::public.estado_salida_paquete THEN
    PERFORM public._fallar(
      'EB_ESTADO_CAMBIO',
      'No puedes cancelar una salida que ya fue completada.'
    );
  END IF;

  IF char_length(v_motivo) < 5 THEN
    PERFORM public._fallar(
      'EB_MOTIVO_REQUERIDO',
      'Escribe el motivo de la cancelación (al menos 5 caracteres).',
      '{"campo":"motivo"}'::jsonb
    );
  END IF;

  UPDATE public.paquete_salidas
     SET estado             = 'CANCELADA',
         motivo_cancelacion = v_motivo,
         updated_at         = now()
   WHERE id = p_salida_id;

  RETURN jsonb_build_object(
    'ok', true,
    'salida_id', p_salida_id,
    'paquete_id', v_actual.paquete_id,
    'estado', 'CANCELADA'
  );
END $$;

COMMENT ON FUNCTION public.fn_cancelar_salida_paquete(uuid, text) IS
  'Cancela una salida programada registrando el motivo (en fase 3A se amplía para cancelar reservas activas y generar reembolsos).';

-- Permisos de ejecución de las 4 RPCs
REVOKE ALL ON FUNCTION public.fn_guardar_paquete(
  uuid, text, text, text, text, text, text, text,
  public.tipo_duracion_paquete, integer, integer, numeric,
  text[], text[], jsonb, text, text, text[]
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_guardar_paquete(
  uuid, text, text, text, text, text, text, text,
  public.tipo_duracion_paquete, integer, integer, numeric,
  text[], text[], jsonb, text, text, text[]
) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_cambiar_estado_paquete(uuid, public.estado_paquete) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cambiar_estado_paquete(uuid, public.estado_paquete) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_guardar_salida_paquete(
  uuid, uuid, date, date, time, integer, numeric, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_guardar_salida_paquete(
  uuid, uuid, date, date, time, integer, numeric, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_cancelar_salida_paquete(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cancelar_salida_paquete(uuid, text) TO authenticated;

-- ─── 9. Comprobaciones de privilegios e integridad ───────────────────────────
DO $$
DECLARE
  v_rol   text;
  v_tabla text;
  v_rpc   text;
  v_rpcs  constant text[] := ARRAY[
    'public.fn_guardar_paquete(uuid, text, text, text, text, text, text, text, public.tipo_duracion_paquete, integer, integer, numeric, text[], text[], jsonb, text, text, text[])',
    'public.fn_cambiar_estado_paquete(uuid, public.estado_paquete)',
    'public.fn_guardar_salida_paquete(uuid, uuid, date, date, time, integer, numeric, text)',
    'public.fn_cancelar_salida_paquete(uuid, text)'
  ];
BEGIN
  -- 1) Tablas de solo lectura para anon y authenticated; sin escrituras directas.
  FOREACH v_tabla IN ARRAY ARRAY['public.paquetes', 'public.paquete_salidas'] LOOP
    FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF NOT has_table_privilege(v_rol::name, v_tabla, 'SELECT') THEN
        RAISE EXCEPTION '% no tiene SELECT en %', v_rol, v_tabla;
      END IF;
      IF has_table_privilege(v_rol::name, v_tabla, 'INSERT')
         OR has_table_privilege(v_rol::name, v_tabla, 'UPDATE')
         OR has_table_privilege(v_rol::name, v_tabla, 'DELETE')
         OR has_table_privilege(v_rol::name, v_tabla, 'TRUNCATE') THEN
        RAISE EXCEPTION '% conserva privilegios de escritura directa sobre %', v_rol, v_tabla;
      END IF;
    END LOOP;
  END LOOP;

  -- 2) Helper interno inaccesible desde PostgREST.
  FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF has_function_privilege(v_rol::name, 'public._generar_slug_paquete(text, uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION '% puede ejecutar helper interno _generar_slug_paquete', v_rol;
    END IF;
  END LOOP;

  -- 3) Helper RLS público accesible para anon, authenticated y service_role.
  FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF NOT has_function_privilege(v_rol::name, 'public.fn_aliado_publico_paquetes(uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION '% no puede ejecutar fn_aliado_publico_paquetes', v_rol;
    END IF;
  END LOOP;

  -- 4) RPCs de gestión solo para authenticated (nunca anon).
  FOREACH v_rpc IN ARRAY v_rpcs LOOP
    IF has_function_privilege('anon', v_rpc, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon puede ejecutar %', v_rpc;
    END IF;
    IF NOT has_function_privilege('authenticated', v_rpc, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated no puede ejecutar %', v_rpc;
    END IF;
  END LOOP;

  -- 5) Bucket fotos-paquetes creado y público.
  IF NOT EXISTS (
    SELECT 1
      FROM storage.buckets
     WHERE id = 'fotos-paquetes'
       AND public = true
  ) THEN
    RAISE EXCEPTION 'Falta el bucket público fotos-paquetes en storage.buckets';
  END IF;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
