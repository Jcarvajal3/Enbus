-- Cooperativas de prueba / desarrollo.
-- `es_prueba` = true deja a la cooperativa operar normalmente en su panel (taquilla, viajes,
-- encomiendas), pero la saca de todo lo público: búsqueda y compra en la web, rutas populares,
-- estadísticas de la portada y cotizador de envíos. El cotizador la sigue mostrando a su propio
-- personal y al super admin (la taquilla lo usa para el precio "desde").
-- El filtro de la web (service role) está en PanelCooperativas/src/lib/pasajero/viajes.ts y
-- src/app/(sitio)/enviar/cotizacion.ts.

ALTER TABLE public.cooperativas
  ADD COLUMN IF NOT EXISTS es_prueba boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.cooperativas.es_prueba IS
  'Cooperativa de prueba/desarrollo: opera en el panel pero no aparece en la web pública ni en las RPC públicas.';

-- Expresos Los Andes queda como cooperativa de pruebas.
UPDATE public.cooperativas SET es_prueba = true WHERE id = '74c9bfb8-4848-4f52-b66b-07337e62c1db';

-- ─── fn_rutas_populares ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_rutas_populares(p_limite integer DEFAULT 6)
 RETURNS TABLE(ciudad_origen text, estado_origen text, ciudad_destino text, estado_destino text, desde_usd numeric, duracion_min integer, cooperativas integer, salidas_proximas integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT r.ciudad_origen, min(r.estado_origen), r.ciudad_destino, min(r.estado_destino),
         min(r.precio_pasaje)::numeric, min(r.duracion_estimada_min), count(DISTINCT r.cooperativa_id)::integer,
         (SELECT count(*)::integer FROM public.viajes v
            JOIN public.rutas r2 ON r2.id = v.ruta_id
            JOIN public.cooperativas c2 ON c2.id = r2.cooperativa_id AND c2.estado = 'ACTIVA' AND NOT c2.es_prueba
           WHERE r2.ciudad_origen = r.ciudad_origen AND r2.ciudad_destino = r.ciudad_destino AND r2.activa
             AND v.estado = 'PROGRAMADO' AND v.fecha_hora_salida > now())
    FROM public.rutas r JOIN public.cooperativas c ON c.id = r.cooperativa_id AND c.estado = 'ACTIVA' AND NOT c.es_prueba
   WHERE r.activa AND coalesce(r.precio_pasaje, 0) > 0
   GROUP BY r.ciudad_origen, r.ciudad_destino
   ORDER BY 8 DESC, 7 DESC, 5
   LIMIT greatest(1, least(coalesce(p_limite, 6), 12));
$function$;

-- ─── fn_estadisticas_publicas ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_estadisticas_publicas()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'cooperativas', (SELECT count(*) FROM public.cooperativas WHERE estado = 'ACTIVA' AND NOT es_prueba),
    'ciudades', (SELECT count(DISTINCT x) FROM (
                   SELECT public.normalizar_localidad(r.ciudad_origen) AS x
                     FROM public.rutas r JOIN public.cooperativas c
                       ON c.id = r.cooperativa_id AND c.estado = 'ACTIVA' AND NOT c.es_prueba
                    WHERE r.activa
                   UNION
                   SELECT public.normalizar_localidad(r.ciudad_destino)
                     FROM public.rutas r JOIN public.cooperativas c
                       ON c.id = r.cooperativa_id AND c.estado = 'ACTIVA' AND NOT c.es_prueba
                    WHERE r.activa) t),
    'rutas', (SELECT count(*) FROM (SELECT DISTINCT r.ciudad_origen, r.ciudad_destino
                                      FROM public.rutas r JOIN public.cooperativas c
                                        ON c.id = r.cooperativa_id AND c.estado = 'ACTIVA' AND NOT c.es_prueba
                                     WHERE r.activa) t));
$function$;

-- ─── fn_cotizar_envio_publico ────────────────────────────────────────────────
-- Una cooperativa de prueba solo la ven su personal y el super admin (desde el service role de la
-- web, sin usuario, nunca aparece).
CREATE OR REPLACE FUNCTION public.fn_cotizar_envio_publico(p_peso_kg numeric, p_ciudad_origen text, p_ciudad_destino text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_hay_rutas boolean;
  v_max_ruta numeric;
  v_tasa numeric;
  v_fecha date;
  v_opciones jsonb;
  v_coop_usuario uuid := public.user_cooperativa_id();
  v_super boolean := coalesce(public.is_super_admin(), false);
BEGIN
  IF p_peso_kg IS NULL OR p_peso_kg <= 0 THEN
    PERFORM public._fallar('EB_PESO_INVALIDO', 'El peso debe ser mayor que 0.', '{"campo":"peso"}');
  END IF;

  SELECT count(*) > 0, max(t.peso_max_kg)
    INTO v_hay_rutas, v_max_ruta
    FROM (
      SELECT DISTINCT ON (r.cooperativa_id) r.cooperativa_id
        FROM public.rutas r
        JOIN public.cooperativas c ON c.id = r.cooperativa_id AND c.estado = 'ACTIVA'
       WHERE r.activa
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
            JOIN public.cooperativas c ON c.id = r.cooperativa_id AND c.estado = 'ACTIVA'
           WHERE r.activa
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
