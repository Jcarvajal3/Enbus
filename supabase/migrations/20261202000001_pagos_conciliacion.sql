-- Conciliación de pagos por día (exportación desde las taquillas).
--   fn_pagos_conciliacion(p_fecha, p_tipo): pagos YA VERIFICADOS de la cooperativa de quien llama, de
--   UN día (fecha de la transacción; sin ella, el día de registro en hora de Venezuela) y de un tipo
--   ('boleto' o 'encomienda'). Incluye todos los métodos (efectivo, punto de venta y digitales).
--   Devuelve las mismas columnas, tipos y orden que fn_pagos_por_verificar (20261109000008).
-- Re-ejecutable.
BEGIN;

-- Apoya el filtro por cooperativa y día de la conciliación.
CREATE INDEX IF NOT EXISTS idx_pagos_conciliacion
  ON public.pagos (cooperativa_id, fecha_transaccion)
  WHERE verificado AND rechazado_at IS NULL;

CREATE OR REPLACE FUNCTION public.fn_pagos_conciliacion(p_fecha date, p_tipo text)
RETURNS TABLE (
  pago_id uuid, creado_at timestamptz, tipo_recurso text,
  compra_id uuid, boleto_ids uuid[], codigos_boletos text, asientos text,
  encomienda_id uuid, tracking_id text, encomienda_estado text, modalidad_pago text,
  viaje_salida timestamptz, ruta text, recurso_vencido boolean,
  cliente_nombre text, cliente_cedula text, cliente_telefono text, pagador_rol text,
  metodo_tipo text, cuenta_banco text, cuenta_titular text, cuenta_final text, cuenta_email_zelle text,
  banco_emisor text, numero_referencia text, fecha_transaccion date,
  moneda text, esperado numeric, declarado numeric, diferencia numeric,
  monto_usd numeric, monto_bs numeric, tasa_bcv numeric, tasa_bcv_fecha date,
  estado_verificacion text, motivo_rechazo text, referencia_repetida boolean,
  comprobante_path text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE v_ctx record;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF p_fecha IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige el día de los pagos.', '{"campo":"fecha"}');
  END IF;
  IF p_tipo IS NULL OR p_tipo NOT IN ('boleto', 'encomienda') THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige si son pagos de boletos o de encomiendas.', '{"campo":"tipo"}');
  END IF;
  RETURN QUERY
  SELECT p.id, p.created_at,
         CASE WHEN p.encomienda_id IS NOT NULL THEN 'encomienda' ELSE 'boleto' END,
         bol.compra_id, bol.ids, bol.codigos, bol.asientos,
         p.encomienda_id, e.tracking_id, e.estado::text, e.modalidad_pago::text,
         bol.salida, coalesce(bol.ruta, e.ciudad_origen || ' → ' || e.ciudad_destino),
         coalesce(bol.vencidos, false) OR coalesce(e.estado IN ('CANCELADA', 'DEVUELTA'), false),
         coalesce(bol.pasajero, pr.nombre_completo), coalesce(bol.cedula, pr.cedula_rif), pr.telefono,
         CASE WHEN e.id IS NULL THEN 'PASAJERO'
              WHEN p.pagador_id = e.sender_id THEN 'REMITENTE'
              WHEN p.pagador_id = e.receiver_user_id THEN 'DESTINATARIO'
              ELSE 'OTRO' END,
         coalesce(p.metodo_tipo, m.tipo)::text, m.banco, m.titular,
         right(regexp_replace(coalesce(m.numero_cuenta, ''), '[^0-9]', '', 'g'), 4), m.email_zelle,
         p.banco_emisor, p.numero_referencia, p.fecha_transaccion,
         p.moneda,
         CASE WHEN p.moneda = 'USD' THEN p.monto::numeric ELSE p.monto_bs END,
         p.monto_declarado,
         p.monto_declarado - CASE WHEN p.moneda = 'USD' THEN p.monto::numeric ELSE p.monto_bs END,
         p.monto::numeric, p.monto_bs, p.tasa_bcv, p.tasa_bcv_fecha,
         p.estado_verificacion, p.motivo_rechazo,
         EXISTS (SELECT 1 FROM public.pagos o
                  WHERE o.id <> p.id AND o.cooperativa_id = p.cooperativa_id AND p.numero_referencia IS NOT NULL
                    AND o.numero_referencia = p.numero_referencia AND o.rechazado_at IS NULL
                    -- La referencia de un punto de venta es del terminal: solo se compara con otras iguales.
                    AND (o.metodo_tipo IS NOT DISTINCT FROM 'PUNTO_DE_VENTA') = (p.metodo_tipo IS NOT DISTINCT FROM 'PUNTO_DE_VENTA')),
         p.comprobante_path
    FROM public.pagos p
    LEFT JOIN public.profiles pr ON pr.id = p.pagador_id
    LEFT JOIN public.metodos_pago_cooperativa m ON m.id = p.metodo_pago_id
    LEFT JOIN public.encomiendas e ON e.id = p.encomienda_id
    LEFT JOIN LATERAL (
      SELECT (array_agg(b.compra_id))[1] AS compra_id,
             array_agg(b.id ORDER BY length(b.asiento), b.asiento) AS ids,
             string_agg(b.codigo_boleto, ', ' ORDER BY length(b.asiento), b.asiento) AS codigos,
             string_agg(b.asiento, ', ' ORDER BY length(b.asiento), b.asiento) AS asientos,
             min(v.fecha_hora_salida) AS salida,
             min(r.ciudad_origen || ' → ' || r.ciudad_destino) AS ruta,
             bool_and(b.estado IN ('EXPIRADO', 'CANCELADO')) AS vencidos,
             min(b.pasajero_nombre) AS pasajero, min(b.pasajero_cedula) AS cedula
        FROM public.boletos b
        JOIN public.viajes v ON v.id = b.viaje_id
        JOIN public.rutas r ON r.id = v.ruta_id
       WHERE b.pago_id = p.id OR (b.id = p.boleto_id AND b.pago_id IS NULL)
    ) bol ON p.encomienda_id IS NULL
   WHERE p.cooperativa_id = v_ctx.o_cooperativa_id
     AND p.verificado AND p.rechazado_at IS NULL
     AND coalesce(p.fecha_transaccion, (p.created_at AT TIME ZONE 'America/Caracas')::date) = p_fecha
     AND ((p_tipo = 'boleto' AND p.encomienda_id IS NULL)
       OR (p_tipo = 'encomienda' AND p.encomienda_id IS NOT NULL))
   ORDER BY coalesce(p.fecha_transaccion, (p.created_at AT TIME ZONE 'America/Caracas')::date), p.created_at;
END $$;

REVOKE ALL ON FUNCTION public.fn_pagos_conciliacion(date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagos_conciliacion(date, text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
