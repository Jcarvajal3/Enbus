-- Endurecimiento de permisos RPC de la auditoría de conversión (OLA 5):
--   1. Revocar EXECUTE de `anon` en RPCs internos de analítica/SLA (`fn_metricas_demanda_cobertura`, `fn_sla_operadores`).
--   2. Restringir `fn_registrar_demanda`, `fn_crear_soporte_web` y `fn_solicitar_baja_web` a `service_role`
--      para que toda escritura pública pase obligatoriamente por el rate-limit por IP en Server Actions.
--   3. Permitir `p_usuario_id uuid DEFAULT NULL` en `fn_registrar_demanda` y `fn_crear_soporte_web`
--      so Server Actions pueden adjuntar la identidad verificada del pasajero al ejecutar con `service_role`.
BEGIN;

-- ─── 1. Revocar `anon` en RPCs de analítica y SLA ───────────────────────────
REVOKE ALL ON FUNCTION public.fn_metricas_demanda_cobertura(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_metricas_demanda_cobertura(integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.fn_sla_operadores(integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_sla_operadores(integer, uuid) TO authenticated, service_role;

-- ─── 2. Endurecer `fn_registrar_demanda` (solo `service_role`) ──────────────
DROP FUNCTION IF EXISTS public.fn_registrar_demanda(text, text, text, date, text, text, text, text, text);

CREATE OR REPLACE FUNCTION public.fn_registrar_demanda(
  p_vertical          text,
  p_origen            text DEFAULT NULL,
  p_destino           text DEFAULT NULL,
  p_fecha_deseada     date DEFAULT NULL,
  p_referencia_item   text DEFAULT NULL,
  p_nombre            text DEFAULT NULL,
  p_contacto_whatsapp text DEFAULT NULL,
  p_contacto_email    text DEFAULT NULL,
  p_nota              text DEFAULT NULL,
  p_usuario_id        uuid DEFAULT NULL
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
  v_uid        uuid := coalesce(p_usuario_id, auth.uid());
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

COMMENT ON FUNCTION public.fn_registrar_demanda(text, text, text, date, text, text, text, text, text, uuid) IS
  'Registra una solicitud de demanda / lista de espera (solo service_role tras rate-limit IP en servidor).';

REVOKE ALL ON FUNCTION public.fn_registrar_demanda(text, text, text, date, text, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_registrar_demanda(text, text, text, date, text, text, text, text, text, uuid) TO service_role;

-- ─── 3. Endurecer `fn_crear_soporte_web` (solo `service_role`) ──────────────
DROP FUNCTION IF EXISTS public.fn_crear_soporte_web(text, text, text, text, text, text);

CREATE OR REPLACE FUNCTION public.fn_crear_soporte_web(
  p_categoria         text,
  p_nombre            text,
  p_contacto          text,
  p_mensaje           text,
  p_referencia_codigo text DEFAULT NULL,
  p_ruta_origen       text DEFAULT NULL,
  p_usuario_id        uuid DEFAULT NULL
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
  v_uid        uuid := coalesce(p_usuario_id, auth.uid());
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

COMMENT ON FUNCTION public.fn_crear_soporte_web(text, text, text, text, text, text, uuid) IS
  'Registra un ticket de soporte web con folio único SOP-XXXXXX (solo service_role tras rate-limit IP).';

REVOKE ALL ON FUNCTION public.fn_crear_soporte_web(text, text, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_crear_soporte_web(text, text, text, text, text, text, uuid) TO service_role;

-- ─── 4. Endurecer `fn_solicitar_baja_web` (solo `service_role`) ─────────────
REVOKE ALL ON FUNCTION public.fn_solicitar_baja_web(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_solicitar_baja_web(text, text, text) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
