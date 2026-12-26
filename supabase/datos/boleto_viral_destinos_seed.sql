-- ============================================================================
-- EnBus — Esquema y Seed PostgreSQL / Supabase para Boleto Viral 9:16 y Explorador
-- Fuente de verdad: shared/boleto-viral/venezuela_destinos_db.json (v3.0.0)
-- Re-ejecutable e idempotente (transaccional, con RLS de solo lectura pública).
-- ============================================================================

BEGIN;

-- ─── 1. Tablas de catálogo geográfico ────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.destinos_geograficos (
  slug TEXT PRIMARY KEY,
  localidad_clave TEXT NOT NULL,
  nombre TEXT NOT NULL,
  codigo VARCHAR(3) NOT NULL UNIQUE,
  estado TEXT NOT NULL,
  region TEXT NOT NULL,
  activo_en_enbusve BOOLEAN NOT NULL DEFAULT false,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  altitud_m INTEGER NOT NULL,
  temp_promedio_c INTEGER NOT NULL,
  clima TEXT NOT NULL,
  terminal_principal TEXT NOT NULL,
  ilustracion_vector_url TEXT NOT NULL,
  foto_backdrop_url TEXT NOT NULL,
  foto_right_strip_url TEXT NOT NULL,
  foto_polaroid_origen_url TEXT NOT NULL,
  foto_polaroid_dest_1_url TEXT NOT NULL,
  foto_polaroid_dest_2_url TEXT NOT NULL,
  caption_origen TEXT NOT NULL,
  caption_dest_1 TEXT NOT NULL,
  caption_dest_2 TEXT NOT NULL,
  nota_diario TEXT NOT NULL,
  frase_como_origen TEXT NOT NULL,
  frase_como_destino TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Compatibilidad si la tabla ya existía sin localidad_clave / activo_en_enbusve
ALTER TABLE public.destinos_geograficos
  ADD COLUMN IF NOT EXISTS localidad_clave TEXT,
  ADD COLUMN IF NOT EXISTS activo_en_enbusve BOOLEAN NOT NULL DEFAULT false;

UPDATE public.destinos_geograficos
   SET localidad_clave = replace(slug, '-', '_')
 WHERE localidad_clave IS NULL;

ALTER TABLE public.destinos_geograficos
  ALTER COLUMN localidad_clave SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_destinos_geograficos_localidad_clave
  ON public.destinos_geograficos (localidad_clave);

CREATE TABLE IF NOT EXISTS public.rutas_referencia (
  origen_slug TEXT NOT NULL REFERENCES public.destinos_geograficos(slug) ON DELETE CASCADE,
  destino_slug TEXT NOT NULL REFERENCES public.destinos_geograficos(slug) ON DELETE CASCADE,
  distancia_km INTEGER NOT NULL CHECK (distancia_km > 0),
  tiempo_estimado_min INTEGER NOT NULL CHECK (tiempo_estimado_min > 0),
  corredor TEXT,
  frase_personalizada TEXT,
  PRIMARY KEY (origen_slug, destino_slug),
  CHECK (origen_slug <> destino_slug)
);

CREATE INDEX IF NOT EXISTS idx_rutas_referencia_destino
  ON public.rutas_referencia (destino_slug);

CREATE TABLE IF NOT EXISTS public.sitios_explorar (
  id SERIAL PRIMARY KEY,
  destino_slug TEXT NOT NULL REFERENCES public.destinos_geograficos(slug) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  categoria TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  tiempo_y_distancia TEXT NOT NULL,
  tip_local TEXT,
  orden INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_sitios_explorar_destino_nombre UNIQUE (destino_slug, nombre)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'uq_sitios_explorar_destino_nombre'
       AND conrelid = 'public.sitios_explorar'::regclass
  ) THEN
    ALTER TABLE public.sitios_explorar
      ADD CONSTRAINT uq_sitios_explorar_destino_nombre UNIQUE (destino_slug, nombre);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sitios_explorar_destino_orden
  ON public.sitios_explorar (destino_slug, orden);

-- ─── 2. Row Level Security y privilegios (catálogo de solo lectura pública) ─

ALTER TABLE public.destinos_geograficos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rutas_referencia     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sitios_explorar      ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.destinos_geograficos FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.rutas_referencia     FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.sitios_explorar      FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.destinos_geograficos TO anon, authenticated;
GRANT SELECT ON TABLE public.rutas_referencia     TO anon, authenticated;
GRANT SELECT ON TABLE public.sitios_explorar      TO anon, authenticated;

GRANT ALL ON TABLE public.destinos_geograficos TO service_role;
GRANT ALL ON TABLE public.rutas_referencia     TO service_role;
GRANT ALL ON TABLE public.sitios_explorar      TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.sitios_explorar_id_seq TO service_role;

DROP POLICY IF EXISTS destinos_geograficos_select_publico ON public.destinos_geograficos;
CREATE POLICY destinos_geograficos_select_publico
  ON public.destinos_geograficos
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS rutas_referencia_select_publico ON public.rutas_referencia;
CREATE POLICY rutas_referencia_select_publico
  ON public.rutas_referencia
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS sitios_explorar_select_publico ON public.sitios_explorar;
CREATE POLICY sitios_explorar_select_publico
  ON public.sitios_explorar
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- ─── 3. Seed de destinos (12 ciudades con ilustraciones flat/vector únicas) ──

INSERT INTO public.destinos_geograficos (
  slug, localidad_clave, nombre, codigo, estado, region, activo_en_enbusve,
  lat, lng, altitud_m, temp_promedio_c, clima, terminal_principal, ilustracion_vector_url,
  foto_backdrop_url, foto_right_strip_url, foto_polaroid_origen_url, foto_polaroid_dest_1_url, foto_polaroid_dest_2_url,
  caption_origen, caption_dest_1, caption_dest_2, nota_diario, frase_como_origen, frase_como_destino
) VALUES
('merida', 'merida', 'Mérida', 'MRD', 'Mérida', 'Andes', true,
 8.5897, -71.1561, 1630, 18, 'Fresco', 'Terminal de Pasajeros José Antonio Paredes', '/assets/illustrations/merida.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Sierra_Nevada_de_M%C3%A9rida_(Venezuela).jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Sierra_Nevada_de_Merida,_Loma_Redonda.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/PicoBolivar.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Teleferico_de_Merida.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/El_Pico_Bol%C3%ADvar.jpg?width=600',
 'Mérida', 'Mukumbarí', 'Mérida, llegando a los Andes', 'A los Andes', 'Dejando los Andes de Mérida', 'rumbo al fresco andino de Mérida'),

('caracas', 'caracas', 'Caracas', 'CCS', 'Distrito Capital', 'Capital', false,
 10.4806, -66.9036, 900, 25, 'Templado', 'Terminal de La Bandera / Terminal de Oriente', '/assets/illustrations/caracas.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cerro_El_Avila.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Avila_peak,_Caracas_10.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cerro_El_Avila.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Telef%C3%A9rico_de_Caracas.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Plaza_Francia,_Altamira.JPG?width=600',
 'Caracas', 'El Ávila', 'Caracas, llegando a la capital', 'Al Ávila', 'Saliendo de Caracas', 'para abrazar el Ávila en Caracas'),

('tucacas', 'tucacas', 'Morrocoy', 'TUC', 'Falcón', 'Centro-Occidental', true,
 10.7905, -68.3256, 5, 30, 'Playa', 'Terminal de Tucacas', '/assets/illustrations/morrocoy.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Parque_Nacional_Morrocoy,_Estado_Falcon,_Venezuela..jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cocotero_en_Cayo_Sombrero.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Morrocoy_Edo_Falcon.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/CAYO_MUERTO_-_PARQUE_NACIONAL_MORROCOY.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Morrocoy_Edo_Falcon.jpg?width=600',
 'Morrocoy', 'Cayo Sombrero', 'Morrocoy, paraíso turquesa', 'Modo playa', 'Dejando los cayos de Morrocoy', 'hacia el azul turquesa de Morrocoy'),

('choroni', 'choroni', 'Choroní', 'CHR', 'Aragua', 'Central', true,
 10.4878, -67.6119, 12, 28, 'Costa', 'Puerto Colombia / Choroní', '/assets/illustrations/choroni.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande-Choroni.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/VISTA_LATERAL_DEL_PUERTO_COLOMBIA_,_CHORONI_EDO._ARAGUA.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande_in_Choroni.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande_-_Choroni.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande_in_Choroni.jpg?width=600',
 'Choroní', 'Playa Grande', 'Choroní, cacao y tambores', 'A Choroní', 'Dejando la costa de Choroní', 'hacia el mar y cacao de Choroní'),

('valencia', 'valencia', 'Valencia', 'VLN', 'Carabobo', 'Central', true,
 10.162, -68.0077, 479, 27, 'Cálido', 'Terminal Big Low Center', '/assets/illustrations/valencia.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Arco_de_Carabobo.JPG?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/ParquePenalver.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Arco_de_Carabobo.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/CatedraldeValencia.JPG?width=600',
 'https://images.unsplash.com/photo-1449824913935-59a10b8d2000?auto=format&fit=crop&w=600&q=80',
 'Valencia', 'Carabobo', 'Valencia, llegando a Carabobo', 'A Valencia', 'Saliendo de Valencia', 'rumbo a la vibrante Valencia'),

('barquisimeto', 'barquisimeto', 'Barquisimeto', 'BRM', 'Lara', 'Centro-Occidental', true,
 10.0678, -69.3474, 566, 26, 'Cálido', 'Terminal de Pasajeros de Barquisimeto', '/assets/illustrations/barquisimeto.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Obelisco_de_Barquisimeto._Estado_Lara._Venezuela..JPG?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/MonumentoMantodeMaria.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Obelisco_de_Barquisimeto._Estado_Lara._Venezuela..JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Flor_de_Venezuela_(Barquisimeto).jpg?width=600',
 'https://images.unsplash.com/photo-1495616811223-4d98c6e9c869?auto=format&fit=crop&w=600&q=80',
 'Lara', 'Obelisco', 'Llegando a la ciudad musical', 'A Lara', 'Dejando Barquisimeto', 'hacia los crepúsculos de Barquisimeto'),

('maracaibo', 'maracaibo', 'Maracaibo', 'MCB', 'Zulia', 'Zuliana', false,
 10.6545, -71.6406, 6, 32, 'Caluroso', 'Terminal de Pasajeros de Maracaibo', '/assets/illustrations/maracaibo.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Puente_General_Rafael_Urdaneta.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Parque_Vereda_del_Lago.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Puente_General_Rafael_Urdaneta.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Bas%C3%ADlica_de_Nuestra_Se%C3%B1ora_de_Chiquinquir%C3%A1_en_Maracaibo.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Calle_Carabobo,_Maracaibo.jpg?width=600',
 'Zulia', 'Puente Lago', 'Maracaibo, Tierra del Sol Amada', 'Al Zulia', 'Saliendo de Maracaibo', 'hacia la Tierra del Sol Amada'),

('coro', 'coro', 'Coro', 'CZE', 'Falcón', 'Centro-Occidental', false,
 11.4045, -69.6734, 17, 30, 'Soleado', 'Terminal Polica Salas de Coro', '/assets/illustrations/coro.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/MedanosdeCoro.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Casco_Colonial_de_Coro_-_panoramio.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/MedanosdeCoro.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Calle_en_Coro_2.JPG?width=600',
 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?auto=format&fit=crop&w=600&q=80',
 'Coro', 'Los Médanos', 'Coro, dunas y patrimonio', 'A los Médanos', 'Dejando las dunas de Coro', 'rumbo a los Médanos de Coro'),

('puerto-ordaz', 'puerto_ordaz', 'Puerto Ordaz', 'PZO', 'Bolívar', 'Guayana', false,
 8.2971, -62.7116, 13, 29, 'Tropical', 'Terminal de Pasajeros de Puerto Ordaz', '/assets/illustrations/puerto_ordaz.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Parque_La_Llovizna.jpg?width=900',
 'https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?auto=format&fit=crop&w=600&q=80',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Parque_La_Llovizna.jpg?width=600',
 'https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=600&q=80',
 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=600&q=80',
 'Guayana', 'La Llovizna', 'Puerto Ordaz, fuerza del Caroní', 'A Guayana', 'Saliendo de Puerto Ordaz', 'hacia los saltos de Guayana'),

('acarigua', 'acarigua', 'Acarigua', 'AGV', 'Portuguesa', 'Llanos', true,
 9.5545, -69.1956, 195, 28, 'Llanero', 'Terminal de Pasajeros Acarigua–Araure', '/assets/illustrations/acarigua.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Monumento_La_Espiga_en_Acarigua.jpg?width=900',
 'https://images.unsplash.com/photo-1470509037663-253afd7f0f51?auto=format&fit=crop&w=600&q=80',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Monumento_La_Espiga_en_Acarigua.jpg?width=600',
 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=600&q=80',
 'https://images.unsplash.com/photo-1465146344425-f00d5f5c8f07?auto=format&fit=crop&w=600&q=80',
 'Acarigua', 'La Espiga', 'Acarigua, granero de Venezuela', 'A Acarigua', 'Saliendo de Acarigua', 'rumbo a los campos dorados de Acarigua'),

('guanare', 'guanare', 'Guanare', 'GUQ', 'Portuguesa', 'Llanos', true,
 9.0418, -69.7421, 183, 28, 'Llanero', 'Terminal de Pasajeros de Guanare', '/assets/illustrations/guanare.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Santuario_Nacional_Nuestra_Se%C3%B1ora_de_Coromoto_-_Guanare,_Edo_Portuguesa.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Catedral_de_Guanare.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Santuario_de_Nuestra_Se%C3%B1ora_de_Coromoto.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Santuario_de_Nuestra_Se%C3%B1ora_de_Coromoto.JPG?width=600',
 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=600&q=80',
 'Guanare', 'Coromoto', 'Guanare, fe y tradición llanera', 'A Guanare', 'Dejando Guanare', 'hacia la capital espiritual en Guanare'),

('maracay', 'maracay', 'Maracay', 'MAR', 'Aragua', 'Central', true,
 10.2469, -67.5958, 436, 27, 'Cálido', 'Terminal Central de Maracay', '/assets/illustrations/maracay.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Teatro_de_la_%C3%93pera_de_Maracay.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Plaza_Bol%C3%ADvar_(Maracay).jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Teatro_de_la_%C3%93pera_de_Maracay.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Plaza_Bolivar_de_Maracay_en_2024.jpg?width=600',
 'https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=600&q=80',
 'Maracay', 'Ciudad Jardín', 'Maracay, encanto aragüeño', 'A Maracay', 'Saliendo de la Ciudad Jardín', 'directo a la Ciudad Jardín en Maracay')
ON CONFLICT (slug) DO UPDATE SET
  localidad_clave          = EXCLUDED.localidad_clave,
  nombre                   = EXCLUDED.nombre,
  codigo                   = EXCLUDED.codigo,
  estado                   = EXCLUDED.estado,
  region                   = EXCLUDED.region,
  activo_en_enbusve        = EXCLUDED.activo_en_enbusve,
  lat                      = EXCLUDED.lat,
  lng                      = EXCLUDED.lng,
  altitud_m                = EXCLUDED.altitud_m,
  temp_promedio_c          = EXCLUDED.temp_promedio_c,
  clima                    = EXCLUDED.clima,
  terminal_principal       = EXCLUDED.terminal_principal,
  ilustracion_vector_url   = EXCLUDED.ilustracion_vector_url,
  foto_backdrop_url        = EXCLUDED.foto_backdrop_url,
  foto_right_strip_url     = EXCLUDED.foto_right_strip_url,
  foto_polaroid_origen_url = EXCLUDED.foto_polaroid_origen_url,
  foto_polaroid_dest_1_url = EXCLUDED.foto_polaroid_dest_1_url,
  foto_polaroid_dest_2_url = EXCLUDED.foto_polaroid_dest_2_url,
  caption_origen           = EXCLUDED.caption_origen,
  caption_dest_1           = EXCLUDED.caption_dest_1,
  caption_dest_2           = EXCLUDED.caption_dest_2,
  nota_diario              = EXCLUDED.nota_diario,
  frase_como_origen        = EXCLUDED.frase_como_origen,
  frase_como_destino       = EXCLUDED.frase_como_destino;

-- ─── 4. Seed de rutas reales (38 rutas de referencia Google Maps) ──────────

INSERT INTO public.rutas_referencia (
  origen_slug, destino_slug, distancia_km, tiempo_estimado_min, corredor, frase_personalizada
) VALUES
('merida', 'caracas', 660, 675, 'Troncal 1 / 5 vía Barinas–Valencia', 'Dejando los Andes para abrazar el Ávila en Caracas. ¡Feliz viaje!'),
('caracas', 'merida', 660, 675, 'ARC–Valencia–Barinas–Mérida', 'Dejando el Ávila rumbo a la neblina de los Andes en Mérida. ¡Feliz viaje!'),
('merida', 'valencia', 512, 510, 'Troncal 5 vía Barinas–Guanare', 'Dejando las montañas de Mérida rumbo a la vibrante Valencia. ¡Feliz viaje!'),
('merida', 'maracay', 562, 555, 'Troncal 5–Valencia–Maracay', 'Dejando los Andes de Mérida directo a la Ciudad Jardín en Maracay. ¡Feliz viaje!'),
('maracay', 'merida', 562, 555, 'Maracay–Valencia–Barinas–Mérida', 'Dejando la Ciudad Jardín rumbo al fresco andino de Mérida. ¡Feliz viaje!'),
('merida', 'acarigua', 335, 345, 'Troncal 5 vía Barinas–Guanare–Acarigua', 'Dejando los Andes rumbo a los campos dorados de Acarigua. ¡Feliz viaje!'),
('merida', 'guanare', 248, 260, 'Troncal 5 vía Barinas–Guanare', 'Bajando de los Andes hacia la capital espiritual en Guanare. ¡Feliz viaje!'),
('caracas', 'maracay', 118, 120, 'Autopista Regional del Centro (ARC)', 'Saliendo de Caracas rumbo a la Ciudad Jardín en Maracay. ¡Feliz viaje!'),
('caracas', 'acarigua', 345, 315, 'ARC–Valencia–San Carlos–Acarigua', 'De la capital rumbo al corazón agrícola de Acarigua. ¡Feliz viaje!'),
('caracas', 'guanare', 430, 390, 'ARC–Valencia–Acarigua–Guanare', 'De Caracas rumbo al Santuario de Coromoto en Guanare. ¡Feliz viaje!'),
('valencia', 'merida', 512, 510, 'Guanare–Barinas–Mérida', 'Saliendo de Carabobo para subir al fresco andino de Mérida. ¡Feliz viaje!'),
('merida', 'barquisimeto', 352, 360, 'Valera–Carora–Barquisimeto', 'Bajando de los Andes hacia los crepúsculos de Barquisimeto. ¡Feliz viaje!'),
('barquisimeto', 'merida', 352, 360, 'Carora–Valera–Mérida', 'Dejando los crepúsculos de Lara rumbo a los Andes de Mérida. ¡Feliz viaje!'),
('merida', 'maracaibo', 410, 405, 'El Vigía–Caja Seca–Puente sobre el Lago', 'De los Andes nevados al sol y el Puente sobre el Lago en Maracaibo. ¡Feliz viaje!'),
('maracaibo', 'merida', 410, 405, 'Puente sobre el Lago–El Vigía–Mérida', 'De la Tierra del Sol Amada al clima fresco de Mérida. ¡Feliz viaje!'),
('merida', 'tucacas', 558, 555, 'Barinas–Valencia–Morón–Tucacas', 'Dejando el frío andino de Mérida rumbo al turquesa de Morrocoy. ¡Feliz viaje!'),
('tucacas', 'merida', 558, 555, 'Morón–Valencia–Barinas–Mérida', 'De las playas de Morrocoy a la frescura de los Andes en Mérida. ¡Feliz viaje!'),
('merida', 'choroni', 620, 630, 'Valencia–Maracay–Henri Pittier', 'De las montañas de Mérida a la costa, tambores y cacao de Choroní. ¡Feliz viaje!'),
('merida', 'coro', 548, 540, 'Barquisimeto–Churuguara–Coro', 'Dejando los Andes rumbo a las dunas doradas de Coro. ¡Feliz viaje!'),
('merida', 'puerto-ordaz', 1160, 1080, 'Llanos–Oriente–Puente Orinoquia', 'De los Andes al encuentro del Orinoco y el Caroní en Guayana. ¡Feliz viaje!'),
('caracas', 'valencia', 165, 150, 'Autopista Regional del Centro (ARC)', 'Saliendo del valle de Caracas rumbo a Valencia. ¡Feliz viaje!'),
('valencia', 'caracas', 165, 150, 'Autopista Regional del Centro (ARC)', 'De Carabobo directo a la capital bajo el Ávila. ¡Feliz viaje!'),
('caracas', 'barquisimeto', 355, 315, 'ARC–Autopista Cimarrón Andresote', 'Dejando el Ávila rumbo a los crepúsculos de Barquisimeto. ¡Feliz viaje!'),
('caracas', 'maracaibo', 695, 645, 'ARC–Lara–Zulia', 'De la capital rumbo a la Tierra del Sol Amada en Maracaibo. ¡Feliz viaje!'),
('caracas', 'tucacas', 245, 230, 'ARC–Puerto Cabello–Morón–Tucacas', 'Saliendo de Caracas directo al paraíso turquesa de Morrocoy. ¡Feliz viaje!'),
('caracas', 'choroni', 172, 210, 'ARC–Maracay–Carretera Choroní', 'De la ciudad al mar, cacao y tambores de Choroní. ¡Feliz viaje!'),
('caracas', 'coro', 448, 405, 'ARC–Morón–Coro', 'Saliendo de Caracas rumbo a los Médanos de Coro. ¡Feliz viaje!'),
('caracas', 'puerto-ordaz', 650, 630, 'Troncal 9–Anaco–El Tigre–PZO', 'De Caracas hacia los ríos y saltos de Puerto Ordaz. ¡Feliz viaje!'),
('valencia', 'barquisimeto', 192, 180, 'Autopista Cimarrón Andresote', NULL),
('valencia', 'maracaibo', 535, 495, 'Barquisimeto–Carora–Zulia', NULL),
('valencia', 'tucacas', 105, 105, 'El Palito–Morón–Tucacas', NULL),
('valencia', 'choroni', 98, 135, 'Maracay–Henri Pittier–Choroní', NULL),
('valencia', 'coro', 290, 270, 'Morón–Tucacas–Coro', NULL),
('valencia', 'puerto-ordaz', 755, 690, 'Llanos–Oriente–PZO', NULL),
('barquisimeto', 'maracaibo', 348, 330, 'Carora–Lara–Zulia', NULL),
('barquisimeto', 'tucacas', 230, 225, 'San Felipe–Morón–Tucacas', NULL),
('barquisimeto', 'coro', 255, 255, 'Churuguara–Coro', NULL),
('maracaibo', 'coro', 256, 240, 'Falcón–Zulia', NULL)
ON CONFLICT (origen_slug, destino_slug) DO UPDATE SET
  distancia_km        = EXCLUDED.distancia_km,
  tiempo_estimado_min = EXCLUDED.tiempo_estimado_min,
  corredor            = EXCLUDED.corredor,
  frase_personalizada = EXCLUDED.frase_personalizada;

-- ─── 5. Seed de sitios para explorar (38 sitios en 12 destinos) ──────────────

INSERT INTO public.sitios_explorar (
  destino_slug, nombre, categoria, descripcion, tiempo_y_distancia, tip_local, orden
) VALUES
('merida', 'Teleférico Mukumbarí', 'Mirador', 'El más alto y largo del mundo hasta Pico Espejo (4.765 msnm).', '4–5h · 15 min del terminal', 'Sube en el primer turno de la mañana para ver las montañas despejadas.', 1),
('merida', 'Laguna de Mucubají', 'Naturaleza', 'Laguna glaciar rodeada de frailejones en la Sierra Nevada.', 'Medio día · Vía Apartaderos', 'Lleva abrigo térmico y prueba chocolate caliente con pastelitos andinos.', 2),
('merida', 'Chorros de Milla', 'Familia', 'Cascadas naturales, senderos de montaña y fauna andina.', '2–3h · 20 min del terminal', 'Ideal para la tarde del primer día sin salir de la ciudad.', 3),
('merida', 'Mercado Principal de Mérida', 'Gastronomía', 'Pizca andina, arepas de trigo, dulces abrillantados y artesanía.', '1–2h · 10 min del terminal', 'Desayuna pizca andina en el nivel superior.', 4),
('caracas', 'Teleférico Warairarepano', 'Mirador', 'Vistas 360° de Caracas y el Mar Caribe a 2.100 msnm + Galipán.', '3–4h · 25 min hasta Maripérez', 'Prueba las fresas con crema y baja hacia Galipán para almorzar.', 1),
('caracas', 'Plaza Francia de Altamira', 'Cultura', 'Obelisco icónico, espejo de agua y cafés en Los Palos Grandes.', '1–2h · Metro Línea 1', 'Punto de partida ideal para caminar por Los Palos Grandes.', 2),
('caracas', 'Parque del Este (Francisco de Miranda)', 'Naturaleza', 'Pulmón verde urbano diseñado por Roberto Burle Marx.', '2h · Metro Línea 1', 'Visita el Planetario Humboldt y los jardines xerófilos.', 3),
('caracas', 'Hacienda La Trinidad', 'Arte / Café', 'Antigua hacienda cafetalera con galerías y gastronomía al aire libre.', '2–3h · 30 min', 'Los fines de semana ofrece ferias y exposiciones culturales.', 4),
('tucacas', 'Cayo Sombrero', 'Playa / Cayo', 'Dos playas de arena blanca, agua turquesa y bosque de palmeras.', 'Día completo · 25 min en lancha', 'Acuerda la hora de regreso con tu lanchero antes de bajar.', 1),
('tucacas', 'Cayo Sal y Cayo Muerto', 'Snorkel', 'Aguas cristalinas ideales para nadar y ver peces de arrecife.', 'Medio día · 15 min en lancha', 'Lleva máscara de snorkel y protector biodegradable.', 2),
('tucacas', 'Playa Punta Brava', 'Accesible', 'Acceso por carretera cruzando el puente, ideal si llegas tarde.', '3–4h · 10 min del terminal', 'Perfecta para el primer día sin tomar embarcación.', 3),
('choroni', 'Playa Grande de Choroní', 'Playa', 'Bahía de cocoteros rodeada por las montañas del Henri Pittier.', 'Día completo · 5 min a pie', 'Prueba el pescado frito con tostones frente al mar.', 1),
('choroni', 'Malecón de Puerto Colombia', 'Cultura', 'Atardeceres en el muelle y tambores tradicionales los fines de semana.', 'Tarde/Noche · 3 min a pie', 'Llega a las 5:30 PM para el atardecer en el muelle.', 2),
('choroni', 'Chuao (en peñero)', 'Cacao', 'Cuna del cacao fino de aroma y sendero al Pozo de Chorrerón.', 'Día completo · 25 min en lancha', 'Visita el patio de secado de cacao frente a la iglesia.', 3),
('valencia', 'Campo y Arco de Carabobo', 'Historia', 'Monumento nacional donde se selló la independencia de Venezuela.', '2h · 35 min por autopista', 'Ve temprano para evitar el sol fuerte del mediodía.', 1),
('valencia', 'Parque Fernando Peñalver', 'Naturaleza', 'Amplio parque urbano junto al río Cabriales ideal para caminar.', '1–2h · 20 min del terminal', 'Perfecto para caminar al atardecer.', 2),
('valencia', 'Zona Gastronómica El Viñedo', 'Gastronomía', 'Cafés de especialidad, restaurantes y vida nocturna moderna.', '2h · 20 min del terminal', 'Ideal para cenar tras llegar a Valencia.', 3),
('barquisimeto', 'Obelisco de Barquisimeto', 'Mirador', 'Ícono de 75 m para contemplar los crepúsculos larenses.', '1h · 15 min del terminal', 'Ve a las 5:45 PM para ver el cielo naranja y violeta.', 1),
('barquisimeto', 'Flor de Venezuela', 'Arquitectura', 'Obra de Fruto Vivas con 16 pétalos móviles, jardines y acuario.', '1–2h · 15 min del terminal', 'Consulta el horario de apertura de los pétalos.', 2),
('barquisimeto', 'Manto de María Divina Pastora', 'Cultura', 'Monumento cinético con mirador 360° sobre la ciudad.', '1–2h · 20 min del terminal', 'Sube a las torres para una vista panorámica.', 3),
('maracaibo', 'Basílica de la Chinita', 'Cultura', 'Corazón espiritual del Zulia frente al Paseo Ciencias.', '1–2h · 10 min del terminal', 'Combínalo con un paseo por la colorida Calle Carabobo.', 1),
('maracaibo', 'Parque Vereda del Lago', 'Mirador', 'Paseo costero con vista al Lago y al Puente Urdaneta.', '2h · 15 min del terminal', 'Ideal al caer la tarde cuando baja el calor.', 2),
('maracaibo', 'Calle Carabobo', 'Tradición', 'Casas coloniales de colores, música y patacones zulianos.', '1–2h · 12 min del terminal', 'Prueba patacones y cepillados tradicionales.', 3),
('coro', 'Parque Nacional Médanos de Coro', 'Naturaleza', 'Dunas doradas moldeadas por los vientos alisios; ideal al atardecer.', '2h · 10 min del terminal', 'Ve después de las 4:00 PM cuando la arena no quema.', 1),
('coro', 'Centro Histórico de Coro', 'UNESCO', 'Calles empedradas y arquitectura de barro colonial.', '2h · 10 min del terminal', 'Prueba dulce de leche de cabra artesanal.', 2),
('coro', 'La Vela de Coro', 'Costa', 'Puerto colorido cuna de la bandera nacional.', '2h · 20 min del terminal', 'Camina por el paseo costero al atardecer.', 3),
('puerto-ordaz', 'Parque La Llovizna', 'Saltos', 'Islas, puentes colgantes y el imponente Salto La Llovizna.', '3h · 20 min del terminal', 'Lleva calzado cómodo para recorrer los senderos.', 1),
('puerto-ordaz', 'Parque Cachamay', 'Naturaleza', 'Rápidos del bajo Caroní en pleno corazón urbano.', '1–2h · 15 min del terminal', 'Impresionante en temporada de lluvias.', 2),
('puerto-ordaz', 'Confluencia Orinoco–Caroní', 'Mirador', 'Encuentro natural de las aguas de los dos grandes ríos.', '1h · 25 min del terminal', 'Mejor visibilidad entre 10:00 AM y 2:00 PM.', 3),
('acarigua', 'Monumento La Espiga', 'Ícono', 'Escultura monumental símbolo agrícola de Portuguesa entre Acarigua y Araure.', '45 min · 10 min del terminal', 'Mejor luz para fotos al final de la tarde.', 1),
('acarigua', 'Parque Musiú Carmelo', 'Naturaleza', 'Espacio verde familiar con laguna y caminerías sombreadas.', '1–2h · 10 min del terminal', 'Ideal para caminar en la mañana.', 2),
('acarigua', 'Campos de Girasoles (temporada)', 'Paisaje', 'Extensos cultivos dorados en las afueras de Turén y Acarigua.', '2h · 25 min por carretera', 'Temporada pico entre diciembre y febrero.', 3),
('guanare', 'Santuario Nacional Virgen de Coromoto', 'Cultura / Fe', 'Majestuosa basílica modernista dedicada a la Patrona de Venezuela.', '2h · 20 min del terminal', 'Sube al mirador del santuario para ver el llano.', 1),
('guanare', 'Basílica Catedral de Guanare', 'Historia', 'Templo colonial del siglo XVIII frente a la Plaza Bolívar.', '1h · 10 min del terminal', 'Recorre las calles históricas del casco central.', 2),
('guanare', 'Parque Los Samanes', 'Naturaleza', 'Árboles centenarios y ambiente fresco para descansar.', '1h · 10 min del terminal', 'Prueba carne en vara en los restaurantes típicos cercanos.', 3),
('maracay', 'Teatro de la Ópera y Plaza Bolívar', 'Arquitectura', 'Conjunto monumental ícono de la Ciudad Jardín con amplios jardines.', '1–2h · 12 min del terminal', 'Recórrelo al atardecer cuando iluminan el teatro.', 1),
('maracay', 'Parque Nacional Henri Pittier', 'Naturaleza', 'Selva nublada y observatorio de aves en el primer parque nacional del país.', 'Medio día · 25 min vía El Limón', 'Puerta de entrada también hacia Ocumare y Choroní.', 2),
('maracay', 'Museo Aeronáutico de Maracay', 'Historia', 'Exhibición histórica de aeronaves clásicas en la cuna de la aviación venezolana.', '1–2h · 15 min del terminal', 'Excelente plan familiar.', 3)
ON CONFLICT (destino_slug, nombre) DO UPDATE SET
  categoria          = EXCLUDED.categoria,
  descripcion        = EXCLUDED.descripcion,
  tiempo_y_distancia = EXCLUDED.tiempo_y_distancia,
  tip_local          = EXCLUDED.tip_local,
  orden              = EXCLUDED.orden;

COMMIT;
