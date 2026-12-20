-- Migración 6 · Módulo `paquetes` (Paquetes turísticos, full days y escapadas).
-- Producto compuesto independiente de `rutas`: incluye itinerario por día, variantes/planes,
-- galería, inclusiones, salidas con cupo y vínculo opcional `viaje_id` si opera sobre un bus propio.
-- Re-ejecutable.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                 WHERE n.nspname = 'public' AND t.typname = 'estado_paquete_salida') THEN
    CREATE TYPE public.estado_paquete_salida AS ENUM ('ABIERTA', 'AGOTADA', 'CERRADA', 'CANCELADA');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                 WHERE n.nspname = 'public' AND t.typname = 'estado_paquete_reserva') THEN
    CREATE TYPE public.estado_paquete_reserva AS ENUM ('RESERVADA', 'CONFIRMADA', 'COMPLETADA', 'CANCELADA');
  END IF;
END $$;

-- ─── 1. Catálogo de paquetes ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.paquetes (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperativa_id         uuid NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  slug                   text NOT NULL,
  titulo                 text NOT NULL,
  resumen                text,
  descripcion            text,
  destino                text NOT NULL,
  punto_encuentro        text,
  duracion_dias          integer NOT NULL DEFAULT 1 CHECK (duracion_dias BETWEEN 1 AND 60),
  duracion_noches        integer NOT NULL DEFAULT 0 CHECK (duracion_noches BETWEEN 0 AND 60),
  incluye                text[] NOT NULL DEFAULT ARRAY[]::text[],
  no_incluye             text[] NOT NULL DEFAULT ARRAY[]::text[],
  politica_cancelacion   text,
  fotos                  text[] NOT NULL DEFAULT ARRAY[]::text[],
  publicado              boolean NOT NULL DEFAULT false,
  activo                 boolean NOT NULL DEFAULT true,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_paquetes_coop_slug UNIQUE (cooperativa_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_paquetes_coop ON public.paquetes (cooperativa_id, activo, publicado);
CREATE INDEX IF NOT EXISTS idx_paquetes_destino ON public.paquetes (destino) WHERE activo AND publicado;

DROP TRIGGER IF EXISTS set_paquetes_updated_at ON public.paquetes;
CREATE TRIGGER set_paquetes_updated_at
  BEFORE UPDATE ON public.paquetes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.paquetes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anon ve paquetes publicados" ON public.paquetes;
DROP POLICY IF EXISTS "Auth ve paquetes publicados o propios" ON public.paquetes;
DROP POLICY IF EXISTS "Admin gestiona paquetes" ON public.paquetes;

CREATE POLICY "Anon ve paquetes publicados" ON public.paquetes
  FOR SELECT TO anon
  USING (activo = true AND publicado = true AND public.cooperativa_tiene_modulo(cooperativa_id, 'paquetes'));
CREATE POLICY "Auth ve paquetes publicados o propios" ON public.paquetes
  FOR SELECT TO authenticated
  USING (
    (activo = true AND publicado = true AND public.cooperativa_tiene_modulo(cooperativa_id, 'paquetes'))
    OR cooperativa_id = (select public.user_cooperativa_id())
    OR (select public.is_super_admin())
  );
CREATE POLICY "Admin gestiona paquetes" ON public.paquetes
  FOR ALL TO authenticated
  USING (
    (select public.is_super_admin())
    OR ((select public.user_role()) = 'admin_cooperativa'
        AND cooperativa_id = (select public.user_cooperativa_id())
        AND public.cooperativa_tiene_modulo(cooperativa_id, 'paquetes'))
  )
  WITH CHECK (
    (select public.is_super_admin())
    OR ((select public.user_role()) = 'admin_cooperativa'
        AND cooperativa_id = (select public.user_cooperativa_id())
        AND public.cooperativa_tiene_modulo(cooperativa_id, 'paquetes'))
  );

REVOKE ALL ON public.paquetes FROM anon;
GRANT SELECT ON public.paquetes TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.paquetes TO authenticated;
GRANT ALL ON public.paquetes TO service_role;

-- ─── 2. Itinerario por día ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.paquete_itinerario (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paquete_id  uuid NOT NULL REFERENCES public.paquetes(id) ON DELETE CASCADE,
  dia         integer NOT NULL DEFAULT 1 CHECK (dia BETWEEN 1 AND 60),
  orden       integer NOT NULL DEFAULT 1,
  hora_ref    text,
  titulo      text NOT NULL,
  descripcion text
);

CREATE INDEX IF NOT EXISTS idx_paquete_itinerario_paquete ON public.paquete_itinerario (paquete_id, dia, orden);
ALTER TABLE public.paquete_itinerario ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura itinerario paquete" ON public.paquete_itinerario;
DROP POLICY IF EXISTS "Admin gestiona itinerario paquete" ON public.paquete_itinerario;
CREATE POLICY "Lectura itinerario paquete" ON public.paquete_itinerario
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.paquetes p WHERE p.id = paquete_itinerario.paquete_id));
CREATE POLICY "Admin gestiona itinerario paquete" ON public.paquete_itinerario
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.paquetes p
     WHERE p.id = paquete_itinerario.paquete_id
       AND ((select public.is_super_admin())
            OR ((select public.user_role()) = 'admin_cooperativa' AND p.cooperativa_id = (select public.user_cooperativa_id())))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.paquetes p
     WHERE p.id = paquete_itinerario.paquete_id
       AND ((select public.is_super_admin())
            OR ((select public.user_role()) = 'admin_cooperativa' AND p.cooperativa_id = (select public.user_cooperativa_id())))
  ));
REVOKE ALL ON public.paquete_itinerario FROM anon;
GRANT SELECT ON public.paquete_itinerario TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.paquete_itinerario TO authenticated;
GRANT ALL ON public.paquete_itinerario TO service_role;

-- ─── 3. Variantes / planes de precio ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.paquete_variantes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paquete_id      uuid NOT NULL REFERENCES public.paquetes(id) ON DELETE CASCADE,
  nombre          text NOT NULL,
  descripcion     text,
  precio_usd      numeric(10,2) NOT NULL CHECK (precio_usd > 0),
  anticipo_usd    numeric(10,2) CHECK (anticipo_usd IS NULL OR (anticipo_usd >= 0 AND anticipo_usd <= precio_usd)),
  personas_por_u  integer NOT NULL DEFAULT 1 CHECK (personas_por_u BETWEEN 1 AND 20),
  activo          boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_paquete_variantes_paquete ON public.paquete_variantes (paquete_id, activo);
ALTER TABLE public.paquete_variantes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura variantes paquete" ON public.paquete_variantes;
DROP POLICY IF EXISTS "Admin gestiona variantes paquete" ON public.paquete_variantes;
CREATE POLICY "Lectura variantes paquete" ON public.paquete_variantes
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.paquetes p WHERE p.id = paquete_variantes.paquete_id));
CREATE POLICY "Admin gestiona variantes paquete" ON public.paquete_variantes
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.paquetes p
     WHERE p.id = paquete_variantes.paquete_id
       AND ((select public.is_super_admin())
            OR ((select public.user_role()) = 'admin_cooperativa' AND p.cooperativa_id = (select public.user_cooperativa_id())))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.paquetes p
     WHERE p.id = paquete_variantes.paquete_id
       AND ((select public.is_super_admin())
            OR ((select public.user_role()) = 'admin_cooperativa' AND p.cooperativa_id = (select public.user_cooperativa_id())))
  ));
REVOKE ALL ON public.paquete_variantes FROM anon;
GRANT SELECT ON public.paquete_variantes TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.paquete_variantes TO authenticated;
GRANT ALL ON public.paquete_variantes TO service_role;

-- ─── 4. Salidas con cupos (y viaje_id opcional) ──────────────────────────────
CREATE TABLE IF NOT EXISTS public.paquete_salidas (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paquete_id       uuid NOT NULL REFERENCES public.paquetes(id) ON DELETE CASCADE,
  cooperativa_id   uuid NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  fecha_inicio     timestamptz NOT NULL,
  fecha_fin        timestamptz NOT NULL,
  cupos_totales    integer NOT NULL CHECK (cupos_totales BETWEEN 1 AND 500),
  cupos_reservados integer NOT NULL DEFAULT 0 CHECK (cupos_reservados >= 0 AND cupos_reservados <= cupos_totales),
  viaje_id         uuid REFERENCES public.viajes(id) ON DELETE SET NULL,
  bus_id           uuid REFERENCES public.buses(id) ON DELETE SET NULL,
  estado           public.estado_paquete_salida NOT NULL DEFAULT 'ABIERTA',
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_paquete_salidas_rango CHECK (fecha_fin >= fecha_inicio)
);

CREATE INDEX IF NOT EXISTS idx_paquete_salidas_paquete ON public.paquete_salidas (paquete_id, fecha_inicio);
CREATE INDEX IF NOT EXISTS idx_paquete_salidas_coop ON public.paquete_salidas (cooperativa_id, fecha_inicio);

ALTER TABLE public.paquete_salidas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Lectura salidas paquete" ON public.paquete_salidas;
DROP POLICY IF EXISTS "Admin gestiona salidas paquete" ON public.paquete_salidas;

CREATE POLICY "Lectura salidas paquete" ON public.paquete_salidas
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.paquetes p WHERE p.id = paquete_salidas.paquete_id));
CREATE POLICY "Admin gestiona salidas paquete" ON public.paquete_salidas
  FOR ALL TO authenticated
  USING (
    (select public.is_super_admin())
    OR ((select public.user_role()) = 'admin_cooperativa' AND cooperativa_id = (select public.user_cooperativa_id()))
  )
  WITH CHECK (
    (select public.is_super_admin())
    OR ((select public.user_role()) = 'admin_cooperativa' AND cooperativa_id = (select public.user_cooperativa_id()))
  );
REVOKE ALL ON public.paquete_salidas FROM anon;
GRANT SELECT ON public.paquete_salidas TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.paquete_salidas TO authenticated;
GRANT ALL ON public.paquete_salidas TO service_role;

-- ─── 5. Reservas y pasajeros ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.paquete_reservas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo          text UNIQUE NOT NULL,
  cooperativa_id  uuid NOT NULL REFERENCES public.cooperativas(id),
  paquete_id      uuid NOT NULL REFERENCES public.paquetes(id),
  salida_id       uuid NOT NULL REFERENCES public.paquete_salidas(id),
  variante_id     uuid NOT NULL REFERENCES public.paquete_variantes(id),
  cliente_id      uuid NOT NULL REFERENCES public.profiles(id),
  orden_id        uuid REFERENCES public.ordenes(id) ON DELETE SET NULL,
  cantidad        integer NOT NULL CHECK (cantidad >= 1),
  cupos_ocupados  integer NOT NULL CHECK (cupos_ocupados >= 1),
  monto_total_usd numeric(12,2) NOT NULL CHECK (monto_total_usd > 0),
  estado          public.estado_paquete_reserva NOT NULL DEFAULT 'RESERVADA',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_paquete_reservas_coop ON public.paquete_reservas (cooperativa_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_paquete_reservas_cliente ON public.paquete_reservas (cliente_id, created_at DESC);

DROP TRIGGER IF EXISTS set_paquete_reservas_updated_at ON public.paquete_reservas;
CREATE TRIGGER set_paquete_reservas_updated_at
  BEFORE UPDATE ON public.paquete_reservas
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.paquete_reservas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Cliente o cooperativa ven reservas paquete" ON public.paquete_reservas;
CREATE POLICY "Cliente o cooperativa ven reservas paquete" ON public.paquete_reservas
  FOR SELECT TO authenticated
  USING (
    cliente_id = auth.uid()
    OR cooperativa_id = (select public.user_cooperativa_id())
    OR (select public.is_super_admin())
  );
REVOKE ALL ON public.paquete_reservas FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.paquete_reservas FROM authenticated;
GRANT SELECT ON public.paquete_reservas TO authenticated;
GRANT ALL ON public.paquete_reservas TO service_role;

CREATE TABLE IF NOT EXISTS public.paquete_reserva_pasajeros (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reserva_id      uuid NOT NULL REFERENCES public.paquete_reservas(id) ON DELETE CASCADE,
  nombre_completo text NOT NULL,
  cedula          text,
  telefono        text,
  notas           text
);

CREATE INDEX IF NOT EXISTS idx_paquete_res_pasajeros_res ON public.paquete_reserva_pasajeros (reserva_id);
ALTER TABLE public.paquete_reserva_pasajeros ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Lectura pasajeros reserva paquete" ON public.paquete_reserva_pasajeros;
CREATE POLICY "Lectura pasajeros reserva paquete" ON public.paquete_reserva_pasajeros
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.paquete_reservas r
     WHERE r.id = paquete_reserva_pasajeros.reserva_id
       AND (r.cliente_id = auth.uid()
            OR r.cooperativa_id = (select public.user_cooperativa_id())
            OR (select public.is_super_admin()))
  ));
REVOKE ALL ON public.paquete_reserva_pasajeros FROM anon;
GRANT SELECT ON public.paquete_reserva_pasajeros TO authenticated;
GRANT ALL ON public.paquete_reserva_pasajeros TO service_role;

-- ─── 6. RPC atómica para reservar paquete (bloqueo de cupos + orden) ────────
CREATE OR REPLACE FUNCTION public.fn_reservar_paquete(
  p_salida_id uuid,
  p_variante_id uuid,
  p_cantidad integer,
  p_pasajeros jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sal public.paquete_salidas;
  v_var public.paquete_variantes;
  v_paq public.paquetes;
  v_cupos integer;
  v_total numeric;
  v_anticipo numeric;
  v_res public.paquete_reservas;
  v_ord public.ordenes;
  v_p jsonb;
BEGIN
  IF v_uid IS NULL THEN
    PERFORM public._fallar('EB_NO_AUTENTICADO', 'Inicia sesión para reservar este paquete.');
  END IF;
  IF p_cantidad IS NULL OR p_cantidad < 1 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Indica una cantidad válida.', '{"campo":"cantidad"}');
  END IF;

  SELECT * INTO v_sal FROM public.paquete_salidas WHERE id = p_salida_id FOR UPDATE;
  IF NOT FOUND OR v_sal.estado <> 'ABIERTA' THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'Esta salida no está disponible.');
  END IF;
  SELECT * INTO v_paq FROM public.paquetes WHERE id = v_sal.paquete_id AND activo = true AND publicado = true;
  IF NOT FOUND OR NOT public.cooperativa_tiene_modulo(v_paq.cooperativa_id, 'paquetes') THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'Este paquete no está disponible.');
  END IF;
  SELECT * INTO v_var FROM public.paquete_variantes
   WHERE id = p_variante_id AND paquete_id = v_paq.id AND activo = true;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'El plan seleccionado no es válido.');
  END IF;

  v_cupos := p_cantidad * v_var.personas_por_u;
  IF v_sal.cupos_reservados + v_cupos > v_sal.cupos_totales THEN
    PERFORM public._fallar('EB_SIN_CUPOS',
      format('Solo quedan %s cupos disponibles en esta salida.', v_sal.cupos_totales - v_sal.cupos_reservados));
  END IF;

  v_total := round(v_var.precio_usd * p_cantidad, 2);
  v_anticipo := CASE WHEN v_var.anticipo_usd IS NOT NULL AND v_var.anticipo_usd > 0
                     THEN round(v_var.anticipo_usd * p_cantidad, 2) ELSE NULL END;

  UPDATE public.paquete_salidas
     SET cupos_reservados = cupos_reservados + v_cupos,
         estado = CASE WHEN cupos_reservados + v_cupos >= cupos_totales
                       THEN 'AGOTADA'::public.estado_paquete_salida ELSE estado END
   WHERE id = v_sal.id;

  INSERT INTO public.paquete_reservas (
    codigo, cooperativa_id, paquete_id, salida_id, variante_id, cliente_id,
    cantidad, cupos_ocupados, monto_total_usd, estado
  ) VALUES (
    public._generar_codigo_prefijo('PQ'), v_paq.cooperativa_id, v_paq.id, v_sal.id, v_var.id, v_uid,
    p_cantidad, v_cupos, v_total, 'RESERVADA'
  ) RETURNING * INTO v_res;

  IF p_pasajeros IS NOT NULL AND jsonb_typeof(p_pasajeros) = 'array' THEN
    FOR v_p IN SELECT * FROM jsonb_array_elements(p_pasajeros) LOOP
      IF btrim(coalesce(v_p->>'nombre_completo', '')) <> '' THEN
        INSERT INTO public.paquete_reserva_pasajeros (reserva_id, nombre_completo, cedula, telefono, notas)
        VALUES (
          v_res.id, btrim(v_p->>'nombre_completo'),
          nullif(btrim(coalesce(v_p->>'cedula', '')), ''),
          nullif(btrim(coalesce(v_p->>'telefono', '')), ''),
          nullif(btrim(coalesce(v_p->>'notas', '')), '')
        );
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.ordenes (
    codigo_orden, cooperativa_id, comprador_id, tipo, referencia_id,
    monto_total_usd, permite_abono, anticipo_minimo_usd, estado
  ) VALUES (
    public._generar_codigo_prefijo('ORD'), v_paq.cooperativa_id, v_uid, 'paquete', v_res.id,
    v_total, (v_anticipo IS NOT NULL AND v_anticipo < v_total), v_anticipo, 'PENDIENTE'
  ) RETURNING * INTO v_ord;

  UPDATE public.paquete_reservas SET orden_id = v_ord.id WHERE id = v_res.id RETURNING * INTO v_res;

  RETURN jsonb_build_object('reserva', to_jsonb(v_res), 'orden', to_jsonb(v_ord));
END $$;

REVOKE ALL ON FUNCTION public.fn_reservar_paquete(uuid, uuid, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_reservar_paquete(uuid, uuid, integer, jsonb) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
