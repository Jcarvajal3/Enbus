-- Módulos de servicio por cooperativa (aliado / operador).
-- Mantiene un único rol de proveedor en `rol_usuario` ('admin_cooperativa' / 'taquillero') y separa
-- quién entra al panel de QUÉ líneas de negocio tiene habilitadas cada empresa.
--   1. Enum `modulo_servicio`: pasajes, encomiendas, traslados, alquiler, paquetes, posadas.
--   2. Tabla `cooperativa_modulos`: qué módulos ofrece cada cooperativa (PK compuesta).
--   3. RLS: lectura pública de módulos activos (para landing/app); el personal de la cooperativa y
--      super_admin ven también los inactivos. Solo super_admin escribe (o vía RPC).
--   4. Backfill: todas las cooperativas actuales quedan con 'pasajes' y 'encomiendas' activos.
--   5. Trigger AFTER INSERT en `cooperativas`: asigna 'pasajes' y 'encomiendas' por defecto para
--      mantener compatibilidad mientras /cooperativas/registro no permita elegir módulos al nacer.
--   6. Helpers: `cooperativa_tiene_modulo` (para futuras RLS/RPC) y `fn_configurar_modulo_cooperativa`
--      (para activar/desactivar módulos desde /admin).
-- Re-ejecutable.
BEGIN;

-- ─── 1. Enum de módulos de servicio ──────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'modulo_servicio'
  ) THEN
    CREATE TYPE public.modulo_servicio AS ENUM (
      'pasajes',
      'encomiendas',
      'traslados',
      'alquiler',
      'paquetes',
      'posadas'
    );
  END IF;
END $$;

-- ─── 2. Tabla cooperativa_modulos ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cooperativa_modulos (
  cooperativa_id uuid NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  modulo         public.modulo_servicio NOT NULL,
  activo         boolean NOT NULL DEFAULT true,
  activado_at    timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cooperativa_id, modulo)
);

COMMENT ON TABLE public.cooperativa_modulos IS
  'Líneas de negocio habilitadas para cada cooperativa/aliado. Separa el rol de acceso de las verticales activas.';

CREATE INDEX IF NOT EXISTS idx_cooperativa_modulos_modulo_activo
  ON public.cooperativa_modulos (modulo)
  WHERE activo = true;

DROP TRIGGER IF EXISTS set_cooperativa_modulos_updated_at ON public.cooperativa_modulos;
CREATE TRIGGER set_cooperativa_modulos_updated_at
  BEFORE UPDATE ON public.cooperativa_modulos
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ─── 3. RLS y privilegios ────────────────────────────────────────────────────
ALTER TABLE public.cooperativa_modulos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Modulos activos visibles publicamente" ON public.cooperativa_modulos;
DROP POLICY IF EXISTS "Anon ve modulos activos" ON public.cooperativa_modulos;
DROP POLICY IF EXISTS "Authenticated ve modulos activos o propios" ON public.cooperativa_modulos;
DROP POLICY IF EXISTS "Super admin gestiona modulos" ON public.cooperativa_modulos;
DROP POLICY IF EXISTS "Super admin inserta modulos" ON public.cooperativa_modulos;
DROP POLICY IF EXISTS "Super admin actualiza modulos" ON public.cooperativa_modulos;
DROP POLICY IF EXISTS "Super admin borra modulos" ON public.cooperativa_modulos;

-- `anon` no tiene EXECUTE sobre is_super_admin()/user_cooperativa_id() (20261103000002):
-- por eso su política solo evalúa `activo = true`.
CREATE POLICY "Anon ve modulos activos"
  ON public.cooperativa_modulos
  FOR SELECT
  TO anon
  USING (activo = true);

-- Usuarios autenticados ven los módulos activos públicamente;
-- el personal de la cooperativa y super_admin ven también los inactivos.
CREATE POLICY "Authenticated ve modulos activos o propios"
  ON public.cooperativa_modulos
  FOR SELECT
  TO authenticated
  USING (
    activo = true
    OR (select public.is_super_admin())
    OR cooperativa_id = (select public.user_cooperativa_id())
  );

-- Solo super_admin activa o desactiva módulos (control de verificación comercial).
CREATE POLICY "Super admin inserta modulos"
  ON public.cooperativa_modulos
  FOR INSERT
  TO authenticated
  WITH CHECK ((select public.is_super_admin()));

CREATE POLICY "Super admin actualiza modulos"
  ON public.cooperativa_modulos
  FOR UPDATE
  TO authenticated
  USING ((select public.is_super_admin()))
  WITH CHECK ((select public.is_super_admin()));

CREATE POLICY "Super admin borra modulos"
  ON public.cooperativa_modulos
  FOR DELETE
  TO authenticated
  USING ((select public.is_super_admin()));

REVOKE ALL ON public.cooperativa_modulos FROM anon, authenticated;
GRANT SELECT ON public.cooperativa_modulos TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.cooperativa_modulos TO authenticated;
GRANT ALL ON public.cooperativa_modulos TO service_role;

-- ─── 4. Backfill para cooperativas existentes ────────────────────────────────
INSERT INTO public.cooperativa_modulos (cooperativa_id, modulo, activo)
SELECT c.id, m.modulo, true
  FROM public.cooperativas c
  CROSS JOIN (VALUES ('pasajes'::public.modulo_servicio), ('encomiendas'::public.modulo_servicio)) AS m(modulo)
ON CONFLICT (cooperativa_id, modulo) DO NOTHING;

-- ─── 5. Módulos por defecto al registrar una cooperativa nueva ───────────────
-- Compatibilidad temporal: mientras /cooperativas/registro no envíe los módulos elegidos,
-- toda cooperativa nueva nace con 'pasajes' y 'encomiendas'.
CREATE OR REPLACE FUNCTION public.cooperativas_modulos_default_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.cooperativa_modulos (cooperativa_id, modulo, activo)
  VALUES
    (NEW.id, 'pasajes', true),
    (NEW.id, 'encomiendas', true)
  ON CONFLICT (cooperativa_id, modulo) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_cooperativas_modulos_default ON public.cooperativas;
CREATE TRIGGER trg_cooperativas_modulos_default
  AFTER INSERT ON public.cooperativas
  FOR EACH ROW EXECUTE FUNCTION public.cooperativas_modulos_default_fn();

REVOKE ALL ON FUNCTION public.cooperativas_modulos_default_fn() FROM PUBLIC, anon, authenticated;

-- ─── 6. Helpers / RPCs ───────────────────────────────────────────────────────
-- Uso en futuras políticas RLS y RPCs de traslados, alquiler, paquetes y posadas.
CREATE OR REPLACE FUNCTION public.cooperativa_tiene_modulo(
  p_cooperativa_id uuid,
  p_modulo public.modulo_servicio
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.cooperativa_modulos cm
     WHERE cm.cooperativa_id = p_cooperativa_id
       AND cm.modulo = p_modulo
       AND cm.activo = true
  );
$$;

REVOKE ALL ON FUNCTION public.cooperativa_tiene_modulo(uuid, public.modulo_servicio) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cooperativa_tiene_modulo(uuid, public.modulo_servicio) TO anon, authenticated, service_role;

-- Activar o desactivar un módulo desde el panel de super admin.
CREATE OR REPLACE FUNCTION public.fn_configurar_modulo_cooperativa(
  p_cooperativa_id uuid,
  p_modulo public.modulo_servicio,
  p_activo boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.cooperativa_modulos;
BEGIN
  IF NOT coalesce(public.is_super_admin(), false) THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'Solo el super administrador puede cambiar los módulos de una empresa.');
  END IF;
  IF p_cooperativa_id IS NULL OR p_modulo IS NULL OR p_activo IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Indica la empresa, el módulo y si queda activo.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cooperativas c WHERE c.id = p_cooperativa_id) THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esa empresa.');
  END IF;

  INSERT INTO public.cooperativa_modulos AS cm (cooperativa_id, modulo, activo, activado_at)
  VALUES (p_cooperativa_id, p_modulo, p_activo, now())
  ON CONFLICT (cooperativa_id, modulo) DO UPDATE
     SET activo = EXCLUDED.activo,
         activado_at = CASE
           WHEN EXCLUDED.activo AND NOT cm.activo THEN now()
           ELSE cm.activado_at
         END
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END $$;

REVOKE ALL ON FUNCTION public.fn_configurar_modulo_cooperativa(uuid, public.modulo_servicio, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_configurar_modulo_cooperativa(uuid, public.modulo_servicio, boolean) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
