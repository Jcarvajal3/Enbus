-- Opinión del pasajero al terminar una compra en la web (boleto o encomienda).
-- El sitio muestra un popup con tres respuestas positivas predefinidas (un toque) y "Dejar un
-- comentario" (texto libre, hasta 500 caracteres, en `comentario`); las claves están en
-- PanelCooperativas/src/lib/opiniones.ts y deben coincidir con el CHECK de `respuesta`.
-- Lo lee solo el super admin (/admin/opiniones).
--
--  · referencia_id: para `boleto` es `boletos.compra_id` (el `compraId` del flujo de compra web,
--    que agrupa los boletos de una compra); para `encomienda` es `encomiendas.id`.
--    Sin FK: una compra no es una fila propia y la retención de datos puede borrar boletos
--    abandonados; la opinión no debe impedirlo.
--  · Se escribe solo con `registrar_opinion_compra` (SECURITY DEFINER), que comprueba que la
--    referencia sea del usuario y toma de ahí la cooperativa. Repetir la opinión de la misma
--    compra cambia la respuesta, no duplica.
--  · Borrado de cuenta: `fn_eliminar_mi_cuenta` anonimiza el perfil (no lo borra), así que las
--    opiniones quedan atadas a "Cuenta eliminada" sin datos personales; si un perfil se borra
--    de verdad, ON DELETE CASCADE se las lleva.

CREATE TABLE IF NOT EXISTS public.opiniones_compra (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id     uuid NOT NULL
                 CONSTRAINT opiniones_compra_usuario_id_fkey REFERENCES public.profiles(id) ON DELETE CASCADE,
  tipo           text NOT NULL CONSTRAINT opiniones_compra_tipo_check CHECK (tipo IN ('boleto', 'encomienda')),
  referencia_id  uuid NOT NULL,
  cooperativa_id uuid
                 CONSTRAINT opiniones_compra_cooperativa_id_fkey REFERENCES public.cooperativas(id) ON DELETE SET NULL,
  respuesta      text NOT NULL
                 CONSTRAINT opiniones_compra_respuesta_check
                 CHECK (respuesta IN ('rapido', 'claro', 'recomendaria', 'comentario')),
  -- Texto libre: solo (y siempre) con la respuesta 'comentario'.
  comentario     text
                 CONSTRAINT opiniones_compra_comentario_largo CHECK (char_length(comentario) BETWEEN 1 AND 500),
  canal          text NOT NULL DEFAULT 'web',
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT opiniones_compra_comentario_si_toca
             CHECK ((respuesta = 'comentario') = (comentario IS NOT NULL)),
  CONSTRAINT opiniones_compra_unica UNIQUE (usuario_id, tipo, referencia_id)
);

CREATE INDEX IF NOT EXISTS idx_opiniones_compra_created_at ON public.opiniones_compra (created_at DESC);

COMMENT ON TABLE public.opiniones_compra IS
  'Opinión (respuesta predefinida o comentario) que deja el pasajero al terminar una compra web. referencia_id = boletos.compra_id (boleto) o encomiendas.id (encomienda). Escribe registrar_opinion_compra; lee el super admin.';

-- ─── RLS: solo el super admin lee; nadie escribe directo ────────────────────
ALTER TABLE public.opiniones_compra ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Super admin ve opiniones de compra" ON public.opiniones_compra;
CREATE POLICY "Super admin ve opiniones de compra" ON public.opiniones_compra
  FOR SELECT TO authenticated USING (public.is_super_admin());

REVOKE ALL ON public.opiniones_compra FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.opiniones_compra FROM authenticated;
GRANT SELECT ON public.opiniones_compra TO authenticated;
GRANT ALL ON public.opiniones_compra TO service_role;

-- ─── RPC: registrar (o cambiar) la opinión de una compra propia ─────────────
CREATE OR REPLACE FUNCTION public.registrar_opinion_compra(
  p_tipo text, p_referencia_id uuid, p_respuesta text, p_comentario text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_coop uuid;
  v_suya boolean;
  v_comentario text := nullif(btrim(p_comentario), '');
BEGIN
  IF v_uid IS NULL THEN
    PERFORM public._fallar('EB_NO_AUTENTICADO', 'Tu sesión expiró. Inicia sesión de nuevo.');
  END IF;
  IF p_tipo IS NULL OR p_tipo NOT IN ('boleto', 'encomienda') OR p_referencia_id IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'No pudimos guardar tu opinión. Actualiza la página e intenta de nuevo.',
                           jsonb_build_object('campo', 'tipo'));
  END IF;
  IF p_respuesta IS NULL OR p_respuesta NOT IN ('rapido', 'claro', 'recomendaria', 'comentario') THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige una de las respuestas.', jsonb_build_object('campo', 'respuesta'));
  END IF;
  -- El texto solo cuenta con la respuesta 'comentario', y ahí es obligatorio.
  IF p_respuesta <> 'comentario' THEN
    v_comentario := NULL;
  ELSIF v_comentario IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Escribe tu comentario.', jsonb_build_object('campo', 'comentario'));
  ELSIF char_length(v_comentario) > 500 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Tu comentario es muy largo (máximo 500 caracteres).',
                           jsonb_build_object('campo', 'comentario'));
  END IF;

  IF p_tipo = 'boleto' THEN
    -- Los boletos de la compra deben ser del usuario; la cooperativa, la de un boleto vigente si lo hay.
    SELECT b.cooperativa_id INTO v_coop
      FROM public.boletos b
     WHERE b.compra_id = p_referencia_id AND b.comprador_id = v_uid
     ORDER BY (b.estado::text IN ('RESERVADO', 'PAGADO', 'USADO')) DESC, b.created_at DESC
     LIMIT 1;
    v_suya := FOUND;
  ELSE
    -- La encomienda debe haberla registrado él como remitente.
    SELECT e.cooperativa_id INTO v_coop
      FROM public.encomiendas e
     WHERE e.id = p_referencia_id AND e.sender_id = v_uid;
    v_suya := FOUND;
  END IF;

  IF NOT v_suya THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta compra en tu cuenta.');
  END IF;

  INSERT INTO public.opiniones_compra (usuario_id, tipo, referencia_id, cooperativa_id, respuesta, comentario, canal)
  VALUES (v_uid, p_tipo, p_referencia_id, v_coop, p_respuesta, v_comentario, 'web')
  ON CONFLICT (usuario_id, tipo, referencia_id)
  DO UPDATE SET respuesta = EXCLUDED.respuesta, comentario = EXCLUDED.comentario,
                cooperativa_id = EXCLUDED.cooperativa_id;
END $$;

COMMENT ON FUNCTION public.registrar_opinion_compra(text, uuid, text, text) IS
  'Guarda la opinión del pasajero sobre una compra web propia (boleto: compra_id; encomienda: id como remitente). Con respuesta comentario exige p_comentario (1–500). Repetirla cambia la respuesta. Errores EB_NO_AUTENTICADO, EB_DATOS_INVALIDOS, EB_NO_ENCONTRADO.';

REVOKE ALL ON FUNCTION public.registrar_opinion_compra(text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_opinion_compra(text, uuid, text, text) TO authenticated;
