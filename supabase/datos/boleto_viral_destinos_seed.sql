-- ============================================================================
-- EnBusVE — Esquema PostgreSQL / Supabase para Boleto Viral 9:16 y Explorador
-- ============================================================================

CREATE TABLE IF NOT EXISTS destinos_geograficos (
  slug TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  codigo VARCHAR(3) NOT NULL UNIQUE,
  estado TEXT NOT NULL,
  region TEXT NOT NULL,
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
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rutas_referencia (
  origen_slug TEXT NOT NULL REFERENCES destinos_geograficos(slug) ON DELETE CASCADE,
  destino_slug TEXT NOT NULL REFERENCES destinos_geograficos(slug) ON DELETE CASCADE,
  distancia_km INTEGER NOT NULL,
  tiempo_estimado_min INTEGER NOT NULL,
  corredor TEXT,
  frase_personalizada TEXT,
  PRIMARY KEY (origen_slug, destino_slug)
);

CREATE TABLE IF NOT EXISTS sitios_explorar (
  id SERIAL PRIMARY KEY,
  destino_slug TEXT NOT NULL REFERENCES destinos_geograficos(slug) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  categoria TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  tiempo_y_distancia TEXT NOT NULL,
  tip_local TEXT,
  orden INTEGER DEFAULT 1
);

-- ============================================================================
-- Seed inicial de destinos (9 ciudades con ilustraciones flat/vector únicas)
-- ============================================================================
INSERT INTO destinos_geograficos (
  slug, nombre, codigo, estado, region, lat, lng, altitud_m, temp_promedio_c, clima,
  terminal_principal, ilustracion_vector_url,
  foto_backdrop_url, foto_right_strip_url, foto_polaroid_origen_url, foto_polaroid_dest_1_url, foto_polaroid_dest_2_url,
  caption_origen, caption_dest_1, caption_dest_2, nota_diario, frase_como_origen, frase_como_destino
) VALUES
('merida','Mérida','MRD','Mérida','Andes',8.5897,-71.1561,1630,18,'Fresco','Terminal José Antonio Paredes','/assets/illustrations/merida.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Sierra_Nevada_de_M%C3%A9rida_(Venezuela).jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Sierra_Nevada_de_Merida,_Loma_Redonda.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/PicoBolivar.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Teleferico_de_Merida.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Sierra_Nevada_de_M%C3%A9rida_(Venezuela).jpg?width=600',
 'Mérida','Mukumbarí','Mérida, llegando a los Andes','A los Andes','Dejando los Andes de Mérida','rumbo al fresco andino de Mérida'),

('caracas','Caracas','CCS','Distrito Capital','Capital',10.4806,-66.9036,900,25,'Templado','Terminal de La Bandera / Oriente','/assets/illustrations/caracas.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cerro_El_Avila.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Avila_peak,_Caracas_10.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cerro_El_Avila.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Telef%C3%A9rico_de_Caracas.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Plaza_Francia,_Altamira.JPG?width=600',
 'Caracas','El Ávila','Caracas, llegando a la capital','Al Ávila','Saliendo de Caracas','para abrazar el Ávila en Caracas'),

('tucacas','Morrocoy','TUC','Falcón','Centro-Occidental',10.7905,-68.3256,5,30,'Playa','Terminal de Tucacas','/assets/illustrations/morrocoy.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Parque_Nacional_Morrocoy,_Estado_Falcon,_Venezuela..jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Morrocoy_Edo_Falcon.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Parque_Nacional_Morrocoy,_Estado_Falcon,_Venezuela..jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Morrocoy_Edo_Falcon.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Parque_Nacional_Morrocoy,_Estado_Falcon,_Venezuela..jpg?width=600',
 'Morrocoy','Cayo Sombrero','Morrocoy, paraíso turquesa','Modo playa','Dejando los cayos de Morrocoy','hacia el azul turquesa de Morrocoy'),

('choroni','Choroní','CHR','Aragua','Central',10.4878,-67.6119,12,28,'Costa','Puerto Colombia / Choroní','/assets/illustrations/choroni.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande-Choroni.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande_in_Choroni.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande-Choroni.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande_in_Choroni.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande-Choroni.jpg?width=600',
 'Choroní','Playa Grande','Choroní, cacao y tambores','A Choroní','Dejando la costa de Choroní','hacia el mar y cacao de Choroní'),

('valencia','Valencia','VLN','Carabobo','Central',10.1620,-68.0077,479,27,'Cálido','Terminal Big Low Center','/assets/illustrations/valencia.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Arco_de_Carabobo.JPG?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Arco_de_Carabobo.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Arco_de_Carabobo.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Arco_de_Carabobo.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Arco_de_Carabobo.JPG?width=600',
 'Valencia','Carabobo','Valencia, llegando a Carabobo','A Valencia','Saliendo de Valencia','rumbo a la vibrante Valencia'),

('barquisimeto','Barquisimeto','BRM','Lara','Centro-Occidental',10.0678,-69.3474,566,26,'Cálido','Terminal de Barquisimeto','/assets/illustrations/barquisimeto.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Obelisco_de_Barquisimeto._Estado_Lara._Venezuela..JPG?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Obelisco_de_Barquisimeto._Estado_Lara._Venezuela..JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Obelisco_de_Barquisimeto._Estado_Lara._Venezuela..JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Obelisco_de_Barquisimeto._Estado_Lara._Venezuela..JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Obelisco_de_Barquisimeto._Estado_Lara._Venezuela..JPG?width=600',
 'Lara','Obelisco','Llegando a la ciudad musical','A Lara','Dejando Barquisimeto','hacia los crepúsculos de Barquisimeto'),

('maracaibo','Maracaibo','MCB','Zulia','Zuliana',10.6545,-71.6406,6,32,'Caluroso','Terminal de Maracaibo','/assets/illustrations/maracaibo.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Puente_General_Rafael_Urdaneta.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Puente_General_Rafael_Urdaneta.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Puente_General_Rafael_Urdaneta.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Puente_General_Rafael_Urdaneta.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Puente_General_Rafael_Urdaneta.jpg?width=600',
 'Zulia','Puente Lago','Maracaibo, Tierra del Sol Amada','Al Zulia','Saliendo de Maracaibo','hacia la Tierra del Sol Amada'),

('coro','Coro','CZE','Falcón','Centro-Occidental',11.4045,-69.6734,17,30,'Soleado','Terminal Polica Salas','/assets/illustrations/coro.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/MedanosdeCoro.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/MedanosdeCoro.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/MedanosdeCoro.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/MedanosdeCoro.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/MedanosdeCoro.jpg?width=600',
 'Coro','Los Médanos','Coro, dunas y patrimonio','A los Médanos','Dejando las dunas de Coro','rumbo a los Médanos de Coro'),

('puerto-ordaz','Puerto Ordaz','PZO','Bolívar','Guayana',8.2971,-62.7116,13,29,'Tropical','Terminal de Puerto Ordaz','/assets/illustrations/puerto_ordaz.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Parque_La_Llovizna.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Parque_La_Llovizna.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Parque_La_Llovizna.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Parque_La_Llovizna.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Parque_La_Llovizna.jpg?width=600',
 'Guayana','La Llovizna','Puerto Ordaz, fuerza del Caroní','A Guayana','Saliendo de Puerto Ordaz','hacia los saltos de Guayana'),

('acarigua','Acarigua','AGV','Portuguesa','Llanos',9.5545,-69.1956,195,28,'Llanero','Terminal Acarigua–Araure','/assets/illustrations/acarigua.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Monumento_La_Espiga_en_Acarigua.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Monumento_La_Espiga_en_Acarigua.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Monumento_La_Espiga_en_Acarigua.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Monumento_La_Espiga_en_Acarigua.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Monumento_La_Espiga_en_Acarigua.jpg?width=600',
 'Acarigua','La Espiga','Acarigua, granero de Venezuela','A Acarigua','Saliendo de Acarigua','rumbo a los campos dorados de Acarigua'),

('guanare','Guanare','GUQ','Portuguesa','Llanos',9.0418,-69.7421,183,28,'Llanero','Terminal de Guanare','/assets/illustrations/guanare.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Santuario_de_Nuestra_Se%C3%B1ora_de_Coromoto.JPG?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Santuario_de_Nuestra_Se%C3%B1ora_de_Coromoto.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Santuario_de_Nuestra_Se%C3%B1ora_de_Coromoto.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Santuario_de_Nuestra_Se%C3%B1ora_de_Coromoto.JPG?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Santuario_de_Nuestra_Se%C3%B1ora_de_Coromoto.JPG?width=600',
 'Guanare','Coromoto','Guanare, fe y tradición llanera','A Guanare','Dejando Guanare','hacia la capital espiritual en Guanare'),

('maracay','Maracay','MAR','Aragua','Central',10.2469,-67.5958,436,27,'Cálido','Terminal Central de Maracay','/assets/illustrations/maracay.jpg',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Teatro_de_la_%C3%93pera_de_Maracay.jpg?width=900',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Plaza_Bol%C3%ADvar_(Maracay).jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Plaza_Bol%C3%ADvar_(Maracay).jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Teatro_de_la_%C3%93pera_de_Maracay.jpg?width=600',
 'https://commons.wikimedia.org/wiki/Special:FilePath/Plaza_Bol%C3%ADvar_(Maracay).jpg?width=600',
 'Maracay','Ciudad Jardín','Maracay, encanto aragüeño','A Maracay','Saliendo de la Ciudad Jardín','directo a la Ciudad Jardín en Maracay')
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- Seed de rutas reales (Google Maps)
-- ============================================================================
INSERT INTO rutas_referencia (origen_slug, destino_slug, distancia_km, tiempo_estimado_min, corredor, frase_personalizada) VALUES
('merida','caracas',660,675,'Troncal 1 / 5 vía Barinas–Valencia','Dejando los Andes para abrazar el Ávila en Caracas. ¡Feliz viaje!'),
('caracas','merida',660,675,'ARC–Valencia–Barinas–Mérida','Dejando el Ávila rumbo a la neblina de los Andes en Mérida. ¡Feliz viaje!'),
('merida','valencia',512,510,'Troncal 5 vía Barinas–Guanare','Dejando las montañas de Mérida rumbo a la vibrante Valencia. ¡Feliz viaje!'),
('valencia','merida',512,510,'Guanare–Barinas–Mérida','Saliendo de Carabobo para subir al fresco andino de Mérida. ¡Feliz viaje!'),
('merida','barquisimeto',352,360,'Valera–Carora–Barquisimeto','Bajando de los Andes hacia los crepúsculos de Barquisimeto. ¡Feliz viaje!'),
('merida','maracaibo',410,405,'El Vigía–Caja Seca–Puente sobre el Lago','De los Andes nevados al sol y el Puente sobre el Lago en Maracaibo. ¡Feliz viaje!'),
('merida','tucacas',558,555,'Barinas–Valencia–Morón–Tucacas','Dejando el frío andino de Mérida rumbo al turquesa de Morrocoy. ¡Feliz viaje!'),
('merida','choroni',620,630,'Valencia–Maracay–Henri Pittier','De las montañas de Mérida a la costa, tambores y cacao de Choroní. ¡Feliz viaje!'),
('merida','coro',548,540,'Barquisimeto–Churuguara–Coro','Dejando los Andes rumbo a las dunas doradas de Coro. ¡Feliz viaje!'),
('merida','puerto-ordaz',1160,1080,'Llanos–Oriente–Puente Orinoquia','De los Andes al encuentro del Orinoco y el Caroní en Guayana. ¡Feliz viaje!'),
('caracas','valencia',165,150,'Autopista Regional del Centro (ARC)','Saliendo del valle de Caracas rumbo a Valencia. ¡Feliz viaje!'),
('caracas','barquisimeto',355,315,'ARC–Autopista Cimarrón Andresote','Dejando el Ávila rumbo a los crepúsculos de Barquisimeto. ¡Feliz viaje!'),
('caracas','maracaibo',695,645,'ARC–Lara–Zulia','De la capital rumbo a la Tierra del Sol Amada en Maracaibo. ¡Feliz viaje!'),
('caracas','tucacas',245,230,'ARC–Puerto Cabello–Morón–Tucacas','Saliendo de Caracas directo al paraíso turquesa de Morrocoy. ¡Feliz viaje!'),
('caracas','choroni',172,210,'ARC–Maracay–Carretera Choroní','De la ciudad al mar, cacao y tambores de Choroní. ¡Feliz viaje!'),
('caracas','coro',448,405,'ARC–Morón–Coro','Saliendo de Caracas rumbo a los Médanos de Coro. ¡Feliz viaje!'),
('caracas','puerto-ordaz',650,630,'Troncal 9–Anaco–El Tigre–PZO','De Caracas hacia los ríos y saltos de Puerto Ordaz. ¡Feliz viaje!'),
('valencia','puerto-ordaz',755,690,'Llanos–Oriente–PZO','Saliendo de Valencia hacia los saltos de Guayana. ¡Feliz viaje!'),
('merida','maracay',562,555,'Troncal 5–Valencia–Maracay','Dejando los Andes de Mérida directo a la Ciudad Jardín en Maracay. ¡Feliz viaje!'),
('merida','acarigua',335,345,'Troncal 5 vía Barinas–Guanare–Acarigua','Dejando los Andes rumbo a los campos dorados de Acarigua. ¡Feliz viaje!'),
('merida','guanare',248,260,'Troncal 5 vía Barinas–Guanare','Bajando de los Andes hacia la capital espiritual en Guanare. ¡Feliz viaje!'),
('caracas','maracay',118,120,'Autopista Regional del Centro (ARC)','Saliendo de Caracas rumbo a la Ciudad Jardín en Maracay. ¡Feliz viaje!')
ON CONFLICT (origen_slug, destino_slug) DO NOTHING;

-- ============================================================================
-- Seed de sitios para explorar por destino
-- ============================================================================
INSERT INTO sitios_explorar (destino_slug, nombre, categoria, descripcion, tiempo_y_distancia, tip_local, orden) VALUES
('merida','Teleférico Mukumbarí','Mirador','El más alto y largo del mundo hasta Pico Espejo (4.765 msnm).','4–5h · 15 min del terminal','Sube en el primer turno de la mañana para ver las montañas despejadas.',1),
('merida','Laguna de Mucubají','Naturaleza','Laguna glaciar rodeada de frailejones en la Sierra Nevada.','Medio día · Vía Apartaderos','Lleva abrigo térmico y prueba chocolate caliente con pastelitos.',2),
('merida','Chorros de Milla','Familia','Cascadas naturales, senderos de montaña y fauna andina.','2–3h · 20 min del terminal','Ideal para la tarde del primer día.',3),
('caracas','Teleférico Warairarepano','Mirador','Vistas 360° de Caracas y el Mar Caribe a 2.100 msnm + Galipán.','3–4h · 25 min hasta Maripérez','Prueba fresas con crema y baja a almorzar en Galipán.',1),
('caracas','Plaza Francia de Altamira','Cultura','Obelisco icónico, espejo de agua y cafés en Los Palos Grandes.','1–2h · Metro Línea 1','Buen punto de partida para caminar por Los Palos Grandes.',2),
('caracas','Hacienda La Trinidad','Arte / Café','Antigua hacienda cafetalera con galerías y gastronomía al aire libre.','2–3h · 30 min','Revisa la agenda cultural del fin de semana.',3),
('tucacas','Cayo Sombrero','Playa / Cayo','Dos playas de arena blanca, agua turquesa y bosque de palmeras.','Día completo · 25 min en lancha','Acuerda la hora de regreso con tu lanchero.',1),
('tucacas','Cayo Sal y Cayo Muerto','Snorkel','Aguas cristalinas ideales para nadar y ver peces de arrecife.','Medio día · 15 min en lancha','Lleva máscara de snorkel y protector biodegradable.',2),
('choroni','Playa Grande de Choroní','Playa','Bahía de cocoteros rodeada por las montañas del Henri Pittier.','Día completo · 5 min a pie','Pescado frito con tostones frente al mar.',1),
('choroni','Malecón de Puerto Colombia','Cultura','Atardeceres en el muelle y tambores tradicionales los fines de semana.','Tarde/Noche · 3 min a pie','Llega a las 5:30 PM para la puesta de sol.',2),
('valencia','Campo y Arco de Carabobo','Historia','Monumento nacional donde se selló la independencia de Venezuela.','2h · 35 min por autopista','Ve temprano para evitar el sol fuerte.',1),
('valencia','Zona Gastronómica El Viñedo','Gastronomía','Cafés de especialidad, restaurantes y vida nocturna moderna.','2h · 20 min del terminal','Ideal para cenar al llegar a Valencia.',2),
('barquisimeto','Obelisco de Barquisimeto','Mirador','Ícono de 75 m para contemplar los crepúsculos larenses.','1h · 15 min del terminal','Ve a las 5:45 PM para el cielo naranja y violeta.',1),
('barquisimeto','Flor de Venezuela','Arquitectura','Obra de Fruto Vivas con 16 pétalos móviles, jardines y acuario.','1–2h · 15 min del terminal','Consulta el horario de apertura de los pétalos.',2),
('maracaibo','Basílica de la Chinita','Cultura','Corazón espiritual del Zulia frente al Paseo Ciencias.','1–2h · 10 min del terminal','Combínalo con un paseo por Calle Carabobo.',1),
('maracaibo','Parque Vereda del Lago','Mirador','Paseo costero con vista al Lago y al Puente Urdaneta.','2h · 15 min del terminal','Ideal al caer la tarde.',2),
('coro','Parque Nacional Médanos de Coro','Naturaleza','Dunas doradas moldeadas por los vientos alisios.','2h · 10 min del terminal','Ve después de las 4:00 PM cuando la arena no quema.',1),
('coro','Centro Histórico de Coro','UNESCO','Calles empedradas y arquitectura de barro colonial.','2h · 10 min del terminal','Prueba dulce de leche de cabra artesanal.',2),
('puerto-ordaz','Parque La Llovizna','Saltos','Islas, puentes colgantes y el imponente Salto La Llovizna.','3h · 20 min del terminal','Lleva calzado cómodo para los senderos.',1),
('puerto-ordaz','Parque Cachamay','Naturaleza','Rápidos del bajo Caroní en pleno corazón urbano.','1–2h · 15 min del terminal','Impresionante en temporada de lluvias.',2),
('acarigua','Monumento La Espiga','Ícono','Escultura monumental símbolo agrícola de Portuguesa.','45 min · 10 min del terminal','Mejor luz para fotos al final de la tarde.',1),
('acarigua','Parque Musiú Carmelo','Naturaleza','Espacio verde familiar con laguna y caminerías sombreadas.','1–2h · 10 min del terminal','Ideal para caminar en la mañana.',2),
('guanare','Santuario Nacional Virgen de Coromoto','Cultura / Fe','Majestuosa basílica modernista dedicada a la Patrona de Venezuela.','2h · 20 min del terminal','Sube al mirador del santuario para ver el llano.',1),
('guanare','Basílica Catedral de Guanare','Historia','Templo colonial del siglo XVIII frente a la Plaza Bolívar.','1h · 10 min del terminal','Recorre las calles históricas del casco central.',2),
('maracay','Teatro de la Ópera y Plaza Bolívar','Arquitectura','Conjunto monumental ícono de la Ciudad Jardín.','1–2h · 12 min del terminal','Recórrelo al atardecer cuando iluminan el teatro.',1),
('maracay','Parque Nacional Henri Pittier','Naturaleza','Selva nublada y observatorio de aves en Aragua.','Medio día · 25 min vía El Limón','Puerta de entrada hacia Ocumare y Choroní.',2);
