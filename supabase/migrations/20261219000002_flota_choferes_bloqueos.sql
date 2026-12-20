-- Migración 2 · Flota extensible, choferes normalizados y bloqueos de disponibilidad.
--   1. Enum `tipo_vehiculo`: bus, minibus, van, sedan.
--   2. Columnas nuevas en `buses`: tipo_vehiculo, comodidades, descripcion, chofer_id (compatible con
--      chofer_nombre / chofer_telefono existentes y con todas las RPC de viajes).
--   3. Tabla `choferes` (entidad propia por cooperativa: cédula, teléfono, licencia y vigencia).
--   4. Tabla `vehiculo_bloqueos`: bloqueos por mantenimiento, traslados, alquileres o tours.
--   5. `_validar_bus_para_viaje` y `proteger_viajes_cliente_fn` actualizados para impedir asignar un
--      bus a una salida regular si tiene un bloqueo solapado.
--   6. RPCs `fn_bloquear_vehiculo` y `fn_liberar_bloqueo_vehiculo`.
-- Re-ejecutable.
BEGIN;

-- ─── 1. Enum tipo_vehiculo ───────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'tipo_vehiculo'
  ) THEN
    CREATE TYPE public.tipo_vehiculo AS ENUM ('bus', 'minibus', 'van', 'sedan');
  END IF;
END $$;

-- ─── 2. Tabla choferes ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.choferes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperativa_id  uuid NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  profile_id      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  nombre_completo text NOT NULL,
  cedula          text,
  telefono        text,
  licencia_grado  text,
  licencia_vence  date,
  notas           text,
  activo          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_choferes_nombre CHECK (char_length(btrim(nombre_completo)) BETWEEN 2 AND 80),
  CONSTRAINT chk_choferes_cedula CHECK (cedula IS NULL OR public.normalizar_cedula(cedula) IS NOT NULL),
  CONSTRAINT chk_choferes_telefono CHECK (telefono IS NULL OR public.normalizar_telefono(telefono) IS NOT NULL),
  CONSTRAINT chk_choferes_licencia_grado CHECK (licencia_grado IS NULL OR char_length(btrim(licencia_grado)) BETWEEN 1 AND 20)
);

COMMENT ON TABLE public.choferes IS
  'Directorio de choferes por cooperativa. Se usa en buses, viajes regulares, traslados y alquileres.';

CREATE UNIQUE INDEX IF NOT EXISTS uq_choferes_coop_cedula
  ON public.choferes (cooperativa_id, public.normalizar_cedula(cedula))
  WHERE cedula IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_choferes_coop_activo
  ON public.choferes (cooperativa_id, activo);

DROP TRIGGER IF EXISTS set_choferes_updated_at ON public.choferes;
CREATE TRIGGER set_choferes_updated_at
  BEFORE UPDATE ON public.choferes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.choferes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Choferes visibles para su cooperativa" ON public.choferes;
DROP POLICY IF EXISTS "Admin crea choferes" ON public.choferes;
DROP POLICY IF EXISTS "Admin actualiza choferes" ON public.choferes;
DROP POLICY IF EXISTS "Admin borra choferes" ON public.choferes;

CREATE POLICY "Choferes visibles para su cooperativa" ON public.choferes
  FOR SELECT TO authenticated
  USING (cooperativa_id = (select public.user_cooperativa_id()) OR (select public.is_super_admin()));
CREATE POLICY "Admin crea choferes" ON public.choferes
  FOR INSERT TO authenticated
  WITH CHECK ((select public.is_super_admin())
              OR ((select public.user_role()) = 'admin_cooperativa'
                  AND cooperativa_id = (select public.user_cooperativa_id())));
CREATE POLICY "Admin actualiza choferes" ON public.choferes
  FOR UPDATE TO authenticated
  USING ((select public.is_super_admin())
         OR ((select public.user_role()) = 'admin_cooperativa'
             AND cooperativa_id = (select public.user_cooperativa_id())))
  WITH CHECK ((select public.is_super_admin())
         OR ((select public.user_role()) = 'admin_cooperativa'
             AND cooperativa_id = (select public.user_cooperativa_id())));
CREATE POLICY "Admin borra choferes" ON public.choferes
  FOR DELETE TO authenticated
  USING ((select public.is_super_admin())
         OR ((select public.user_role()) = 'admin_cooperativa'
             AND cooperativa_id = (select public.user_cooperativa_id())));

REVOKE ALL ON public.choferes FROM anon;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.choferes FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.choferes TO authenticated;
GRANT ALL ON public.choferes TO service_role;

-- ─── 3. Ampliación compatible de `buses` y `viajes` ───────────────────────────
ALTER TABLE public.buses
  ADD COLUMN IF NOT EXISTS tipo_vehiculo public.tipo_vehiculo NOT NULL DEFAULT 'bus',
  ADD COLUMN IF NOT EXISTS comodidades   text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS descripcion   text,
  ADD COLUMN IF NOT EXISTS chofer_id     uuid REFERENCES public.choferes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_buses_coop_tipo_activo
  ON public.buses (cooperativa_id, tipo_vehiculo, activo);
CREATE INDEX IF NOT EXISTS idx_buses_chofer_id
  ON public.buses (chofer_id) WHERE chofer_id IS NOT NULL;

ALTER TABLE public.viajes
  ADD COLUMN IF NOT EXISTS chofer_id uuid REFERENCES public.choferes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_viajes_chofer_id
  ON public.viajes (chofer_id) WHERE chofer_id IS NOT NULL;

-- ─── 4. Tabla vehiculo_bloqueos ──────────────────────────────────────────────
-- Bloquea una unidad en un rango de tiempo (mantenimiento, traslado, alquiler o paquete turístico).
-- Evita doble asignación entre salidas regulares de `viajes` y servicios privados.
CREATE TABLE IF NOT EXISTS public.vehiculo_bloqueos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperativa_id  uuid NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  bus_id          uuid NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  inicio          timestamptz NOT NULL,
  fin             timestamptz NOT NULL,
  motivo          text NOT NULL,
  referencia_tipo text NOT NULL DEFAULT 'manual',
  referencia_id   uuid,
  creado_por      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_vehiculo_bloqueos_rango CHECK (fin > inicio),
  CONSTRAINT chk_vehiculo_bloqueos_motivo CHECK (char_length(btrim(motivo)) BETWEEN 2 AND 160),
  CONSTRAINT chk_vehiculo_bloqueos_ref_tipo
    CHECK (referencia_tipo IN ('manual', 'mantenimiento', 'traslado', 'alquiler', 'paquete'))
);

COMMENT ON TABLE public.vehiculo_bloqueos IS
  'Rangos en los que un vehículo no está disponible para viajes regulares ni otros servicios privados.';

CREATE INDEX IF NOT EXISTS idx_vehiculo_bloqueos_bus_rango
  ON public.vehiculo_bloqueos (bus_id, inicio, fin);
CREATE INDEX IF NOT EXISTS idx_vehiculo_bloqueos_ref
  ON public.vehiculo_bloqueos (referencia_tipo, referencia_id) WHERE referencia_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vehiculo_bloqueos_coop
  ON public.vehiculo_bloqueos (cooperativa_id, inicio DESC);

ALTER TABLE public.vehiculo_bloqueos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Bloqueos visibles para su cooperativa" ON public.vehiculo_bloqueos;
CREATE POLICY "Bloqueos visibles para su cooperativa" ON public.vehiculo_bloqueos
  FOR SELECT TO authenticated
  USING (cooperativa_id = (select public.user_cooperativa_id()) OR (select public.is_super_admin()));

-- Escritura exclusivamente vía RPC SECURITY DEFINER (o service_role) para validar solapes bajo lock.
REVOKE ALL ON public.vehiculo_bloqueos FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.vehiculo_bloqueos FROM authenticated;
GRANT SELECT ON public.vehiculo_bloqueos TO authenticated;
GRANT ALL ON public.vehiculo_bloqueos TO service_role;

-- Helper interno: valida que un bus no tenga choque ni en `viajes` ni en `vehiculo_bloqueos`.
CREATE OR REPLACE FUNCTION public._validar_disponibilidad_vehiculo(
  p_coop uuid,
  p_bus_id uuid,
  p_inicio timestamptz,
  p_fin timestamptz,
  p_excluir_viaje_id uuid DEFAULT NULL,
  p_excluir_ref_tipo text DEFAULT NULL,
  p_excluir_ref_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_unidad text;
  v_ch record;
  v_bl record;
BEGIN
  IF p_fin <= p_inicio THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'La fecha final debe ser posterior a la inicial.');
  END IF;

  SELECT b.numero_unidad INTO v_unidad
    FROM public.buses b
   WHERE b.id = p_bus_id AND b.cooperativa_id = p_coop
   FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      'No encontramos esa unidad en tu cooperativa.', '{"campo":"bus"}');
  END IF;

  SELECT v.id, v.fecha_hora_salida, r.ciudad_origen, r.ciudad_destino INTO v_ch
    FROM public.viajes v JOIN public.rutas r ON r.id = v.ruta_id
   WHERE v.bus_id = p_bus_id AND v.estado = 'PROGRAMADO'
     AND v.id IS DISTINCT FROM p_excluir_viaje_id
     AND v.fecha_hora_salida < p_fin AND v.fecha_hora_llegada_est > p_inicio
   ORDER BY v.fecha_hora_salida LIMIT 1;
  IF FOUND THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      format('La unidad %s ya hace la salida %s → %s el %s.', v_unidad,
             initcap(replace(v_ch.ciudad_origen, '_', ' ')),
             initcap(replace(v_ch.ciudad_destino, '_', ' ')),
             public._fecha_hora_ve(v_ch.fecha_hora_salida)),
      jsonb_build_object('campo', 'bus', 'viaje_choque', v_ch.id));
  END IF;

  SELECT vb.id, vb.motivo, vb.inicio, vb.referencia_tipo INTO v_bl
    FROM public.vehiculo_bloqueos vb
   WHERE vb.bus_id = p_bus_id
     AND NOT (p_excluir_ref_tipo IS NOT NULL AND p_excluir_ref_id IS NOT NULL
              AND vb.referencia_tipo = p_excluir_ref_tipo AND vb.referencia_id = p_excluir_ref_id)
     AND vb.inicio < p_fin AND vb.fin > p_inicio
   ORDER BY vb.inicio LIMIT 1;
  IF FOUND THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      format('La unidad %s está bloqueada (%s) desde el %s.', v_unidad, v_bl.motivo,
             public._fecha_hora_ve(v_bl.inicio)),
      jsonb_build_object('campo', 'bus', 'bloqueo_choque', v_bl.id, 'referencia_tipo', v_bl.referencia_tipo));
  END IF;
END $$;

REVOKE ALL ON FUNCTION public._validar_disponibilidad_vehiculo(uuid, uuid, timestamptz, timestamptz, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;

-- ─── 5. Actualizar _validar_bus_para_viaje para considerar bloqueos ───────────
CREATE OR REPLACE FUNCTION public._validar_bus_para_viaje(
  p_coop uuid, p_bus_id uuid, p_viaje_id uuid, p_salida timestamptz, p_llegada timestamptz, p_minimo integer,
  p_exigir_activo boolean DEFAULT true
) RETURNS public.buses LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_bus public.buses;
BEGIN
  SELECT * INTO v_bus FROM public.buses b WHERE b.id = p_bus_id AND b.cooperativa_id = p_coop FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      'No encontramos esa unidad en tu cooperativa. Actualiza la página y vuelve a elegirla.', '{"campo":"bus"}');
  END IF;
  IF p_exigir_activo AND NOT v_bus.activo THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      format('La unidad %s está desactivada. Reactívala en Buses o elige otra.', v_bus.numero_unidad), '{"campo":"bus"}');
  END IF;
  IF v_bus.asientos < coalesce(p_minimo, 0) THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      format('La unidad %s tiene %s puestos y ya hay vendido el puesto %s.', v_bus.numero_unidad, v_bus.asientos, p_minimo),
      jsonb_build_object('campo', 'bus', 'minimo', p_minimo));
  END IF;

  PERFORM public._validar_disponibilidad_vehiculo(p_coop, p_bus_id, p_salida, p_llegada, p_viaje_id, NULL, NULL);
  RETURN v_bus;
END $$;

REVOKE ALL ON FUNCTION public._validar_bus_para_viaje(uuid, uuid, uuid, timestamptz, timestamptz, integer, boolean)
  FROM PUBLIC, anon, authenticated;

-- Actualizar proteger_viajes_cliente_fn (mantiene todas las validaciones de 20261127000001 + bloqueos).
-- Nota: corre con el rol del usuario, por eso verifica `vehiculo_bloqueos` en línea (tiene SELECT por RLS).
CREATE OR REPLACE FUNCTION public.proteger_viajes_cliente_fn()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_coop uuid; v_activa boolean; v_bus record; v_ch record; v_bl record;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR coalesce(public.is_super_admin(), false) THEN
    RETURN NEW;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'EB_OPERACION_NO_PERMITIDA',
      HINT = 'Los viajes se editan, cierran o cancelan desde su pantalla.';
  END IF;
  SELECT r.cooperativa_id, r.activa INTO v_coop, v_activa FROM public.rutas r WHERE r.id = NEW.ruta_id;
  IF v_coop IS NULL OR v_coop IS DISTINCT FROM NEW.cooperativa_id THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EB_SIN_RUTA',
      HINT = 'No encontramos la ruta en tu cooperativa. Actualiza la página y vuelve a elegirla.';
  END IF;
  IF NOT v_activa THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EB_SIN_RUTA',
      HINT = 'Esa ruta está desactivada. Reactívala en Rutas o elige otra.';
  END IF;
  IF NEW.fecha_hora_salida <= now() THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EB_DATOS_INVALIDOS',
      HINT = 'La salida tiene que ser más tarde que ahora.', DETAIL = '{"campo":"salida"}';
  END IF;
  IF NEW.bus_id IS NOT NULL THEN
    SELECT b.cooperativa_id, b.activo, b.numero_unidad, b.asientos, b.chofer_nombre, b.chofer_id INTO v_bus
      FROM public.buses b WHERE b.id = NEW.bus_id;
    IF NOT FOUND OR v_bus.cooperativa_id IS DISTINCT FROM NEW.cooperativa_id THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EB_DATOS_INVALIDOS',
        HINT = 'No encontramos ese bus en tu cooperativa. Actualiza la página y vuelve a elegirlo.',
        DETAIL = '{"campo":"bus"}';
    END IF;
    IF NOT v_bus.activo THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EB_DATOS_INVALIDOS',
        HINT = 'Ese bus está desactivado. Reactívalo en Buses o elige otro.', DETAIL = '{"campo":"bus"}';
    END IF;
    SELECT v.id, v.fecha_hora_salida, r.ciudad_origen, r.ciudad_destino INTO v_ch
      FROM public.viajes v JOIN public.rutas r ON r.id = v.ruta_id
     WHERE v.bus_id = NEW.bus_id AND v.estado = 'PROGRAMADO'
       AND v.fecha_hora_salida < NEW.fecha_hora_llegada_est AND v.fecha_hora_llegada_est > NEW.fecha_hora_salida
     ORDER BY v.fecha_hora_salida LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EB_DATOS_INVALIDOS',
        HINT = format('La unidad %s ya hace la salida %s → %s el %s a las %s.', v_bus.numero_unidad,
                      initcap(replace(v_ch.ciudad_origen, '_', ' ')), initcap(replace(v_ch.ciudad_destino, '_', ' ')),
                      to_char(v_ch.fecha_hora_salida AT TIME ZONE 'America/Caracas', 'DD/MM'),
                      ltrim(to_char(v_ch.fecha_hora_salida AT TIME ZONE 'America/Caracas', 'HH12:MI'), '0')
                      || CASE WHEN extract(hour FROM v_ch.fecha_hora_salida AT TIME ZONE 'America/Caracas') < 12
                              THEN ' a. m.' ELSE ' p. m.' END),
        DETAIL = jsonb_build_object('campo', 'bus', 'viaje_choque', v_ch.id)::text;
    END IF;
    SELECT vb.id, vb.motivo, vb.inicio INTO v_bl
      FROM public.vehiculo_bloqueos vb
     WHERE vb.bus_id = NEW.bus_id
       AND vb.inicio < NEW.fecha_hora_llegada_est AND vb.fin > NEW.fecha_hora_salida
     ORDER BY vb.inicio LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'EB_DATOS_INVALIDOS',
        HINT = format('La unidad %s está bloqueada (%s) desde el %s.', v_bus.numero_unidad, v_bl.motivo,
                      to_char(v_bl.inicio AT TIME ZONE 'America/Caracas', 'DD/MM HH24:MI')),
        DETAIL = jsonb_build_object('campo', 'bus', 'bloqueo_choque', v_bl.id)::text;
    END IF;
    NEW.numero_unidad := v_bus.numero_unidad;
    NEW.asientos_totales := v_bus.asientos;
    NEW.nombre_chofer := coalesce(nullif(left(btrim(coalesce(NEW.nombre_chofer, '')), 80), ''), v_bus.chofer_nombre);
    NEW.chofer_id := coalesce(NEW.chofer_id, v_bus.chofer_id);
  END IF;
  NEW.estado := 'PROGRAMADO';
  NEW.asientos_disponibles := NEW.asientos_totales;
  NEW.horario_id := NULL;
  NEW.recurrente := false;
  NEW.fuera_de_horario := false;
  NEW.fecha_servicio := (NEW.fecha_hora_salida AT TIME ZONE 'America/Caracas')::date;
  RETURN NEW;
END $$;

-- ─── 6. RPCs de bloqueo manual / mantenimiento ───────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_bloquear_vehiculo(
  p_bus_id uuid,
  p_inicio timestamptz,
  p_fin timestamptz,
  p_motivo text,
  p_tipo text DEFAULT 'manual'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record;
  v_row public.vehiculo_bloqueos;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'Solo el administrador puede bloquear unidades.');
  END IF;
  IF p_tipo IS NULL OR p_tipo NOT IN ('manual', 'mantenimiento') THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Tipo de bloqueo inválido.', '{"campo":"tipo"}');
  END IF;
  IF char_length(btrim(coalesce(p_motivo, ''))) < 2 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Indica el motivo del bloqueo.', '{"campo":"motivo"}');
  END IF;

  PERFORM public._validar_disponibilidad_vehiculo(v_ctx.o_cooperativa_id, p_bus_id, p_inicio, p_fin);

  INSERT INTO public.vehiculo_bloqueos (cooperativa_id, bus_id, inicio, fin, motivo, referencia_tipo, creado_por)
  VALUES (v_ctx.o_cooperativa_id, p_bus_id, p_inicio, p_fin, left(btrim(p_motivo), 160), p_tipo, v_ctx.o_uid)
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END $$;

CREATE OR REPLACE FUNCTION public.fn_liberar_bloqueo_vehiculo(p_bloqueo_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record;
  v_bl public.vehiculo_bloqueos;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'Solo el administrador puede liberar bloqueos.');
  END IF;
  SELECT * INTO v_bl FROM public.vehiculo_bloqueos
   WHERE id = p_bloqueo_id AND cooperativa_id = v_ctx.o_cooperativa_id
   FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos ese bloqueo en tu cooperativa.');
  END IF;
  IF v_bl.referencia_tipo NOT IN ('manual', 'mantenimiento') THEN
    PERFORM public._fallar('EB_OPERACION_NO_PERMITIDA',
      'Este bloqueo pertenece a una reserva activa. Cancela o reasigna el servicio.');
  END IF;
  DELETE FROM public.vehiculo_bloqueos WHERE id = v_bl.id;
  RETURN jsonb_build_object('eliminado', true, 'id', v_bl.id);
END $$;

REVOKE ALL ON FUNCTION public.fn_bloquear_vehiculo(uuid, timestamptz, timestamptz, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_bloquear_vehiculo(uuid, timestamptz, timestamptz, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.fn_liberar_bloqueo_vehiculo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_liberar_bloqueo_vehiculo(uuid) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
