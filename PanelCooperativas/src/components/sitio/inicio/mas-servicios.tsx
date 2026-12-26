"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarBlank,
  CarProfile,
  CheckCircle,
  Compass,
  MapPin,
  Star,
  X,
} from "@phosphor-icons/react";

import meridaFoto from "@/components/sitio/fotos/merida.jpg";
import choroniFoto from "@/components/sitio/fotos/servicios/choroni.jpg";
import coloniaTovarFoto from "@/components/sitio/fotos/servicios/colonia-tovar.jpg";
import exploraBusesFoto from "@/components/sitio/fotos/servicios/explora-buses.jpg";
import exploraPaquetesFoto from "@/components/sitio/fotos/servicios/explora-paquetes.jpg";
import exploraPosadasFoto from "@/components/sitio/fotos/servicios/explora-posadas.jpg";
import exploraTrasladosFoto from "@/components/sitio/fotos/servicios/explora-traslados.jpg";
import morrocoyFoto from "@/components/sitio/fotos/servicios/morrocoy.jpg";
import posadaBrisasFoto from "@/components/sitio/fotos/servicios/posada-brisas.jpg";
import posadaCasonaFoto from "@/components/sitio/fotos/servicios/posada-casona.jpg";
import posadaFrailesFoto from "@/components/sitio/fotos/servicios/posada-frailes.jpg";
import posadaPlayaAzulFoto from "@/components/sitio/fotos/servicios/posada-playa-azul.jpg";
import { formatDestinoPaquete } from "@/components/paquetes/helpers";
import { formatNumeroVE, usdABs, type TasaRef } from "@/lib/dinero.generated";
import { formatFechaCalendario } from "@/lib/fechas";
import type { PaquetePublicoCard } from "@/lib/pasajero/paquetes";
import { RUTAS_PASAJERO, urlPaquete } from "@/lib/pasajero/rutas";
import { textoDuracionPaquete, urlFotoPaquete } from "@/lib/types/paquetes";
import s from "./mas-servicios.module.css";

interface ServicioPreview {
  categoria: string;
  titulo: string;
  subtitulo: string;
  precioTexto: string;
  precioUsd: number | null;
  foto?: StaticImageData;
  incluye: readonly string[];
  detallePie?: string;
}

const EXPLORA = [
  {
    href: "#traslados",
    titulo: "Traslados Ejecutivos",
    desc: "Aeropuertos y viajes puerta a puerta en vans privadas.",
    badge: "Aeropuerto",
    tono: "ink" as const,
    foto: exploraTrasladosFoto,
  },
  {
    href: RUTAS_PASAJERO.paquetes,
    titulo: "Paquetes Turísticos",
    desc: "Full days y escapadas todo incluido con agencias aliadas.",
    badge: "Todo incluido",
    tono: "coral" as const,
    foto: exploraPaquetesFoto,
  },
  {
    href: "#posadas",
    titulo: "Posadas y Estadías",
    desc: "Alojamientos verificados en los Andes y la costa.",
    badge: "Verificadas",
    tono: "ok" as const,
    foto: exploraPosadasFoto,
  },
  {
    href: "#traslados",
    titulo: "Alquiler de Buses",
    desc: "Unidades privadas para grupos, eventos y corporativos.",
    badge: "Grupos",
    tono: "cielo" as const,
    foto: exploraBusesFoto,
  },
] as const;

const PAQUETES = [
  {
    id: "morrocoy",
    titulo: "Full Day Morrocoy",
    subtitulo: "Bus ejecutivo + lancha + almuerzo",
    precioUsd: 35,
    agencia: "Aventure Travels",
    colorAgencia: "sol" as const,
    foto: morrocoyFoto,
    incluye: [
      "Traslado ida y vuelta en bus ejecutivo con aire acondicionado",
      "Paseo en lancha a Cayo Sombrero y Bajo Los Juanes",
      "Almuerzo playero, hidratación y guía turístico",
    ],
  },
  {
    id: "merida",
    titulo: "Fin de Semana en Mérida",
    subtitulo: "3 días · Bus cama + posada + teleférico",
    precioUsd: 120,
    agencia: "Global Tours",
    colorAgencia: "cielo" as const,
    foto: meridaFoto,
    incluye: [
      "Pasaje ida y vuelta en unidad ejecutiva bus cama",
      "2 noches en posada andina con desayuno incluido",
      "Recorrido por el Páramo y acceso coordinado a Mukumbarí",
    ],
  },
  {
    id: "choroni",
    titulo: "Escapada a Choroní",
    subtitulo: "2 días · Traslado + posada frente al mar",
    precioUsd: 68,
    agencia: "Caribe Express",
    colorAgencia: "coral" as const,
    foto: choroniFoto,
    incluye: [
      "Traslado terrestre ida y vuelta con parada panorámica",
      "1 noche en posada colonial a pasos de Playa Grande",
      "Desayuno criollo y paseo en peñero a Chuao (opcional)",
    ],
  },
  {
    id: "colonia-tovar",
    titulo: "Full Day Colonia Tovar",
    subtitulo: "Bus ejecutivo + recorrido + almuerzo típico",
    precioUsd: 42,
    agencia: "Andes & Costa",
    colorAgencia: "ok" as const,
    foto: coloniaTovarFoto,
    incluye: [
      "Salida desde Caracas y Valencia en unidad ejecutiva",
      "Recorrido guiado por el casco histórico y miradores",
      "Almuerzo tradicional alemán y degustación artesanal",
    ],
  },
] as const;

const POSADAS = [
  {
    id: "los-frailes",
    titulo: "Posada Los Frailes",
    subtitulo: "Chimenea · Desayuno andino incluido",
    ubicacion: "Mucuchíes",
    rating: "4.9",
    precioUsd: 55,
    foto: posadaFrailesFoto,
    incluye: [
      "Cabañas de madera con chimenea y agua caliente 24h",
      "Desayuno andino con arepas de trigo y queso ahumado",
      "Coordinación directa con tu llegada en bus a Mérida",
    ],
  },
  {
    id: "playa-azul",
    titulo: "Posada Playa Azul",
    subtitulo: "Piscina · A 5 min del embarcadero",
    ubicacion: "Tucacas",
    rating: "4.8",
    precioUsd: 48,
    foto: posadaPlayaAzulFoto,
    incluye: [
      "Habitaciones con aire acondicionado y salida a la playa",
      "Piscina, churuata y estacionamiento privado",
      "Alianza con lancheros autorizados hacia los cayos",
    ],
  },
  {
    id: "la-casona",
    titulo: "Posada La Casona",
    subtitulo: "Vista a la sierra · Wi-Fi y traslado",
    ubicacion: "Mérida",
    rating: "4.9",
    precioUsd: 42,
    foto: posadaCasonaFoto,
    incluye: [
      "Arquitectura colonial con patio central y jardín andino",
      "Wi-Fi de alta velocidad y café de bienvenida",
      "Traslado incluido desde el terminal de Mérida",
    ],
  },
  {
    id: "brisas-del-mar",
    titulo: "Posada Brisas del Mar",
    subtitulo: "Jardín tropical · Desayuno criollo",
    ubicacion: "Choroní",
    rating: "4.7",
    precioUsd: 60,
    foto: posadaBrisasFoto,
    incluye: [
      "Piscina rodeada de palmeras y zona de hamacas",
      "Desayuno criollo incluido cada mañana",
      "A 4 minutos caminando de Playa Grande y el malecón",
    ],
  },
] as const;

const TRASLADOS = [
  {
    id: "maiquetia",
    etiqueta: "Aeropuerto",
    titulo: "Maiquetía ↔ Caracas",
    subtitulo: "Sedán o van privada · Seguimiento de vuelo 24/7",
    precioTexto: "Desde $30",
    precioUsd: 30,
    incluye: [
      "Conductor verificado esperándote en llegadas con cartel",
      "Tarifa cerrada en Bs a tasa BCV sin recargos sorpresa",
      "Unidades con aire acondicionado y espacio para equipaje",
    ],
  },
  {
    id: "puerta-a-puerta",
    etiqueta: "Interurbano",
    titulo: "Caracas ↔ Valencia / Maracay",
    subtitulo: "Recogida puerta a puerta · Horario flexible",
    precioTexto: "Desde $45",
    precioUsd: 45,
    incluye: [
      "Recogida en tu dirección y llegada directa a tu destino",
      "Vehículos ejecutivos sedán o camioneta para hasta 4 pasajeros",
      "Viaje sin escalas con seguimiento en vivo",
    ],
  },
  {
    id: "grupos",
    etiqueta: "Viajes privados",
    titulo: "Vans y buses para grupos",
    subtitulo: "Excursiones, bodas y traslados corporativos de 12 a 48 puestos",
    precioTexto: "A medida",
    precioUsd: null,
    incluye: [
      "Flota verificada con permiso turístico y seguro vigente",
      "Choferes profesionales y rutas personalizadas en todo el país",
      "Cotización inmediata según fecha, ruta y número de pasajeros",
    ],
  },
] as const;

function formatBsAprox(usd: number, tasa: TasaRef | null): string | null {
  if (!tasa || !Number.isFinite(tasa.tasa) || tasa.tasa <= 0) return null;
  return `≈ Bs ${formatNumeroVE(usdABs(usd, tasa.tasa), 0)}`;
}

function formatPrecioUsdCorto(usd: number): string {
  const esEntero = Math.abs(usd - Math.round(usd)) < 0.005;
  return `$${formatNumeroVE(usd, esEntero ? 0 : 2)}`;
}

/**
 * Nuevas verticales en la portada: accesos rápidos a servicios, paquetes turísticos en bus
 * (reales cuando hay publicados; vista previa si aún no hay), posadas verificadas y traslados.
 */
export function MasServicios({
  tasa,
  paquetes = [],
}: {
  tasa: TasaRef | null;
  paquetes?: PaquetePublicoCard[];
}) {
  const [seleccionado, setSeleccionado] = useState<ServicioPreview | null>(null);
  const hayPaquetesReales = paquetes.length > 0;

  useEffect(() => {
    if (!seleccionado) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSeleccionado(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [seleccionado]);

  return (
    <div className={s.banda}>
      {/* 1. Explora más servicios */}
      <section id="servicios" className="s-marco" aria-labelledby="titulo-explora-servicios" data-revelar>
        <div className={s.exploraCabecera}>
          <div className={s.cabeceraTexto}>
            <h2 id="titulo-explora-servicios" className={s.exploraEncabezado}>
              Explora más servicios
            </h2>
            <p className={s.exploraBajada}>
              Soluciones adicionales integradas en una sola plataforma.
            </p>
          </div>
          <span className={s.exploraDesliza} aria-hidden>
            Desliza →
          </span>
        </div>
        <ul className={s.exploraLista}>
          {EXPLORA.map(({ href, titulo, desc, badge, tono, foto }) => {
            const contenido = (
              <>
                <span className={s.exploraFotoWrap}>
                  <Image
                    src={foto}
                    alt={titulo}
                    fill
                    placeholder="blur"
                    sizes="(min-width: 760px) 280px, 64vw"
                    className={s.foto}
                  />
                  <span className={s.exploraBadge} data-tono={tono}>
                    {badge}
                  </span>
                </span>
                <span className={s.exploraCuerpo}>
                  <span className={s.exploraTitulo}>{titulo}</span>
                  <span className={s.exploraDesc}>{desc}</span>
                </span>
              </>
            );
            return (
              <li key={titulo} className={s.exploraItem}>
                {href.startsWith("/") ? (
                  <Link href={href} className={s.exploraCard}>
                    {contenido}
                  </Link>
                ) : (
                  <a href={href} className={s.exploraCard}>
                    {contenido}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* 2. Paquetes Turísticos en Bus */}
      <section id="paquetes" className="s-marco" aria-labelledby="titulo-paquetes" data-revelar>
        <div className={s.cabecera}>
          <div className={s.cabeceraTexto}>
            <div className={s.tituloFila}>
              <h2 id="titulo-paquetes" className={s.titulo}>
                Paquetes Turísticos en Bus
              </h2>
              {!hayPaquetesReales && <span className={s.badgeNuevo}>Nuevo</span>}
            </div>
            <p className={s.bajada}>Viajes organizados con agencias autorizadas</p>
          </div>
          <Link href={RUTAS_PASAJERO.paquetes} className={s.accion}>
            Ver todos
            <ArrowRight weight="bold" aria-hidden />
          </Link>
        </div>

        {hayPaquetesReales ? (
          <ul className={s.carrusel}>
            {paquetes.map((p) => {
              const fotoUrl = urlFotoPaquete(p.fotos[0]);
              const bs = formatBsAprox(p.precio_desde_usd, tasa);
              const salida = p.proxima_salida;
              const agotada = !salida || salida.estado === "LLENA" || salida.cupos_disponibles <= 0;
              const destinoTexto = formatDestinoPaquete(p.ciudad_destino, p.estado_destino);
              return (
                <li key={p.id} className={s.carruselItem}>
                  <Link href={urlPaquete(p.slug)} className={s.card}>
                    <span className={s.fotoWrap}>
                      {fotoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={fotoUrl}
                          alt={p.titulo}
                          loading="lazy"
                          className={s.fotoImg}
                        />
                      ) : (
                        <span className={s.fotoFallback} aria-hidden>
                          <Compass weight="regular" />
                        </span>
                      )}
                      <span className={s.pillDuracion}>{textoDuracionPaquete(p)}</span>
                      <span className={`${s.pillPrecio} s-num`}>
                        Desde {formatPrecioUsdCorto(p.precio_desde_usd)}
                      </span>
                    </span>
                    <span className={s.cardCuerpo}>
                      <span className={s.cardTitulo}>{p.titulo}</span>
                      <span className={s.cardMetaLinea}>
                        <MapPin weight="bold" aria-hidden />
                        <span>{destinoTexto}</span>
                      </span>
                      <span className={s.cardMetaLinea}>
                        <CalendarBlank weight="bold" aria-hidden />
                        <span className="s-num">
                          {salida ? (
                            <>
                              Próx. {formatFechaCalendario(salida.fecha_inicio)} ·{" "}
                              {agotada
                                ? "Agotada"
                                : `${salida.cupos_disponibles} ${salida.cupos_disponibles === 1 ? "cupo" : "cupos"}`}
                            </>
                          ) : (
                            "Fechas por confirmar"
                          )}
                        </span>
                      </span>
                      <span className={s.cardPie}>
                        <span className={s.agencia}>
                          <span className={s.punto} data-color="ok" aria-hidden />
                          <span className={s.agenciaNombre}>{p.agencia.nombre}</span>
                        </span>
                        {bs && <span className={`${s.bs} s-num`}>{bs}</span>}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            <ul className={s.carrusel}>
              {PAQUETES.map((p) => {
                const bs = formatBsAprox(p.precioUsd, tasa);
                return (
                  <li key={p.id} className={s.carruselItem}>
                    <button
                      type="button"
                      className={s.card}
                      onClick={() =>
                        setSeleccionado({
                          categoria: "Paquete Turístico",
                          titulo: p.titulo,
                          subtitulo: p.subtitulo,
                          precioTexto: `Desde $${p.precioUsd}`,
                          precioUsd: p.precioUsd,
                          foto: p.foto,
                          incluye: p.incluye,
                          detallePie: `Operado por ${p.agencia}`,
                        })
                      }
                    >
                      <span className={s.fotoWrap}>
                        <Image
                          src={p.foto}
                          alt={p.titulo}
                          fill
                          placeholder="blur"
                          sizes="(min-width: 1060px) 280px, (min-width: 640px) 45vw, 78vw"
                          className={s.foto}
                        />
                        <span className={`${s.pillPrecio} s-num`}>Desde ${p.precioUsd}</span>
                      </span>
                      <span className={s.cardCuerpo}>
                        <span className={s.cardTitulo}>{p.titulo}</span>
                        <span className={s.cardSub}>{p.subtitulo}</span>
                        <span className={s.cardPie}>
                          <span className={s.agencia}>
                            <span className={s.punto} data-color={p.colorAgencia} aria-hidden />
                            {p.agencia}
                          </span>
                          {bs && <span className={`${s.bs} s-num`}>{bs}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className={s.notaAgencia}>
              Explora el{" "}
              <Link href={RUTAS_PASAJERO.paquetes} className="s-enlace">
                catálogo de paquetes
              </Link>
              . ¿Tienes una agencia?{" "}
              <Link href="/cooperativas/registro?tipo=agencia" className="s-enlace">
                Publica tus paquetes
              </Link>
              .
            </p>
          </>
        )}
      </section>

      {/* 3. Posadas y Estadías verificadas */}
      <section id="posadas" className="s-marco" aria-labelledby="titulo-posadas" data-revelar>
        <div className={s.cabecera}>
          <div className={s.cabeceraTexto}>
            <h2 id="titulo-posadas" className={s.titulo}>
              Posadas y Estadías verificadas
            </h2>
            <p className={s.bajada}>Reserva tu alojamiento junto con tu ruta</p>
          </div>
          <button
            type="button"
            className={s.accion}
            onClick={() =>
              setSeleccionado({
                categoria: "Posadas y Estadías",
                titulo: "Alojamientos verificados en tus destinos",
                subtitulo: "Combina tu boleto de bus con posadas aliadas en Mérida, Tucacas, Choroní y más destinos de Venezuela.",
                precioTexto: "Desde $42 / noche",
                precioUsd: 42,
                foto: posadaFrailesFoto,
                incluye: [
                  "Posadas inspeccionadas con reseñas reales de viajeros",
                  "Check-in coordinado con el horario de llegada de tu bus",
                  "Sin comisiones ocultas y pago en bolívares a tasa BCV",
                ],
              })
            }
          >
            Explorar
            <ArrowRight weight="bold" aria-hidden />
          </button>
        </div>

        <ul className={s.carrusel}>
          {POSADAS.map((pos) => {
            const bs = formatBsAprox(pos.precioUsd, tasa);
            return (
              <li key={pos.id} className={s.carruselItem}>
                <button
                  type="button"
                  className={s.card}
                  onClick={() =>
                    setSeleccionado({
                      categoria: `Posada verificada · ${pos.ubicacion}`,
                      titulo: pos.titulo,
                      subtitulo: pos.subtitulo,
                      precioTexto: `Desde $${pos.precioUsd} / noche`,
                      precioUsd: pos.precioUsd,
                      foto: pos.foto,
                      incluye: pos.incluye,
                      detallePie: `Calificación ★ ${pos.rating} · ${pos.ubicacion}`,
                    })
                  }
                >
                  <span className={s.fotoWrap}>
                    <Image
                      src={pos.foto}
                      alt={`${pos.titulo} en ${pos.ubicacion}`}
                      fill
                      placeholder="blur"
                      sizes="(min-width: 1060px) 280px, (min-width: 640px) 45vw, 78vw"
                      className={s.foto}
                    />
                    <span className={s.pillRating}>
                      <Star weight="fill" aria-hidden />
                      <span className="s-num">{pos.rating}</span>
                      <span aria-hidden>·</span>
                      <span>{pos.ubicacion}</span>
                    </span>
                  </span>
                  <span className={s.cardCuerpo}>
                    <span className={s.cardTitulo}>{pos.titulo}</span>
                    <span className={s.cardSub}>{pos.subtitulo}</span>
                    <span className={s.cardPie}>
                      <span className={`${s.nochePrecio} s-num`}>
                        Desde ${pos.precioUsd} <small>/ noche</small>
                      </span>
                      {bs && <span className={`${s.bs} s-num`}>{bs}</span>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* 4. Traslados Ejecutivos y Viajes Privados */}
      <section id="traslados" className="s-marco" aria-labelledby="titulo-traslados" data-revelar>
        <div className={s.cabecera}>
          <div className={s.cabeceraTexto}>
            <h2 id="titulo-traslados" className={s.titulo}>
              Traslados Ejecutivos
            </h2>
            <p className={s.bajada}>Aeropuerto, puerta a puerta y unidades privadas para grupos</p>
          </div>
        </div>

        <ul className={s.trasladosGrid}>
          {TRASLADOS.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className={s.trasladoCard}
                onClick={() =>
                  setSeleccionado({
                    categoria: `Traslados · ${t.etiqueta}`,
                    titulo: t.titulo,
                    subtitulo: t.subtitulo,
                    precioTexto: t.precioTexto,
                    precioUsd: t.precioUsd,
                    incluye: t.incluye,
                  })
                }
              >
                <span className={s.trasladoTop}>
                  <span className={s.trasladoTag}>
                    <CarProfile weight="bold" aria-hidden />
                    {t.etiqueta}
                  </span>
                  <span className={`${s.trasladoPrecio} s-num`}>{t.precioTexto}</span>
                </span>
                <span className={s.trasladoTitulo}>{t.titulo}</span>
                <span className={s.trasladoSub}>{t.subtitulo}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* Modal de vista previa al hacer clic en una tarjeta */}
      {seleccionado && (
        <div
          className={s.overlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-servicio-titulo"
        >
          <button
            type="button"
            className={s.overlayFondo}
            aria-label="Cerrar vista previa"
            tabIndex={-1}
            onClick={() => setSeleccionado(null)}
          />
          <div className={s.modal}>
            <button
              type="button"
              className={s.modalCerrar}
              aria-label="Cerrar vista previa"
              onClick={() => setSeleccionado(null)}
            >
              <X weight="bold" aria-hidden />
            </button>
            {seleccionado.foto && (
              <div className={s.modalFoto}>
                <Image
                  src={seleccionado.foto}
                  alt={seleccionado.titulo}
                  fill
                  placeholder="blur"
                  sizes="440px"
                  className={s.foto}
                />
              </div>
            )}
            <div className={s.modalCuerpo}>
              <div className={s.modalBadges}>
                <span className="s-chip s-chip--cielo">{seleccionado.categoria}</span>
                <span className="s-chip s-chip--sol">Próximamente</span>
              </div>
              <h3 id="modal-servicio-titulo" className={s.modalTitulo}>
                {seleccionado.titulo}
              </h3>
              <p className={s.modalDesc}>{seleccionado.subtitulo}</p>
              <ul className={s.modalLista}>
                {seleccionado.incluye.map((item) => (
                  <li key={item}>
                    <CheckCircle weight="fill" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className={s.modalPie}>
                <div className={s.modalPrecio}>
                  <strong className="s-num">{seleccionado.precioTexto}</strong>
                  <small className="s-num">
                    {seleccionado.precioUsd !== null && formatBsAprox(seleccionado.precioUsd, tasa)
                      ? `${formatBsAprox(seleccionado.precioUsd, tasa)} · BCV`
                      : seleccionado.detallePie ?? "Disponible muy pronto en EnBus"}
                  </small>
                </div>
                <button
                  type="button"
                  className="s-boton s-boton--tinta s-boton--sm"
                  onClick={() => setSeleccionado(null)}
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
