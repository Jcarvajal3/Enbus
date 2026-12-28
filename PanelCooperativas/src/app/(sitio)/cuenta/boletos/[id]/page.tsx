import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, IdentificationCard, MapPin, Receipt } from "@phosphor-icons/react/dist/ssr";
import { AccionesBoleto } from "@/components/pasajero/cuenta/acciones-boleto";
import { CalificarViaje, type CalificacionInicial } from "@/components/pasajero/cuenta/calificar-viaje";
import { CodigoQr } from "@/components/pasajero/cuenta/codigo-qr";
import { CopiarTexto } from "@/components/pasajero/cuenta/copiar-texto";
import { EstilosImpresion } from "@/components/pasajero/cuenta/estilos-impresion";
import type { DatosPaseOffline } from "@/components/pasajero/cuenta/exportar-pase";
import {
  describirUbicacionAsiento,
  MapaAsientoBoleto,
  resolverTotalAsientos,
} from "@/components/pasajero/cuenta/mapa-asiento-boleto";
import { Aviso, ErrorCarga, EstadoChip } from "@/components/pasajero/cuenta/piezas";
import { RefrescoVerificacionVivo } from "@/components/pasajero/cuenta/refresco-verificacion";
import { ReservaContador } from "@/components/pasajero/cuenta/reserva-contador";
import {
  ahoraMs,
  aMs,
  asientoNumerico,
  describirPunto,
  esUuid,
  ordenarAsientos,
  salidaYaOcurrio,
  sumarUsd,
  textoRuta,
  unirAsientos,
} from "@/components/pasajero/cuenta/formato";
import {
  SELECT_BOLETO,
  SELECT_BOLETO_COMPRA,
  uno,
  type BoletoCompra,
  type BoletoDetalle,
  type SucursalFila,
} from "@/components/pasajero/cuenta/tipos";
import estilos from "@/components/pasajero/cuenta/cuenta-ui.module.css";
import vista from "@/components/pasajero/cuenta/boleto-detalle.module.css";
import { formatCodigoBoleto, qrBoleto } from "@/lib/artefactos.generated";
import { formatMoney } from "@/lib/dinero";
import { formatCiudad } from "@/lib/ciudades";
import { formatDiaHoraVE, formatDuracion } from "@/lib/fechas";
import { boletoEsVigente, estadoBoleto, estadoUiBoleto, reservaPuedeVencer } from "@/lib/pasajero/estados";
import { leerMetodosPago, leerTasaVigente } from "@/lib/pasajero/pagos";
import { RUTAS_PASAJERO, urlBoleto } from "@/lib/pasajero/rutas";
import { exigirPasajero } from "@/lib/pasajero/sesion";
import { createClient } from "@/lib/supabase/server";
import { cedulaValida, formatCedula } from "@/lib/ve";

export const metadata: Metadata = { title: "Boleto" };

const PREFIJO_CANCELADO_COOPERATIVA = "Viaje cancelado por la cooperativa";

export default async function DetalleBoletoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esUuid(id)) notFound();
  const pasajero = await exigirPasajero(urlBoleto(id));

  const supabase = await createClient();
  const { data: fila, error } = await supabase
    .from("boletos")
    .select(SELECT_BOLETO)
    .eq("id", id)
    .eq("comprador_id", pasajero.id)
    .maybeSingle<BoletoDetalle>();

  if (error) {
    console.error("[boleto] No se pudo leer el boleto:", error.code, error.message);
    return (
      <div className={estilos.pagina}>
        <ErrorCarga href={urlBoleto(id)} que="tu boleto" />
      </div>
    );
  }
  if (!fila) notFound();
  const boleto = fila;

  const compra: BoletoCompra[] = boleto.compra_id
    ? ((
        await supabase
          .from("boletos")
          .select(SELECT_BOLETO_COMPRA)
          .eq("compra_id", boleto.compra_id)
          .eq("comprador_id", pasajero.id)
          .returns<BoletoCompra[]>()
      ).data ?? [])
    : [];

  const viaje = uno(boleto.viajes);
  const ruta = uno(viaje?.rutas);
  const cooperativa = uno(boleto.cooperativas)?.nombre ?? "la cooperativa";
  const perfil = uno(boleto.profiles);
  const pago = uno(boleto.pago);
  const salida = viaje?.fecha_hora_salida ?? null;
  const ahora = ahoraMs();

  // ─── Estado ────────────────────────────────────────────────────────────────
  const estado = estadoBoleto(boleto);
  const estadoUi = estadoUiBoleto(boleto);
  const pagado = estadoUi === "PAGADO";
  const rechazado = estadoUi === "PAGO_RECHAZADO";
  const enVerificacion = estadoUi === "PAGO_EN_VERIFICACION";
  const reservaActiva = estadoUi === "RESERVA_SIN_PAGAR" || rechazado;
  const expira = boleto.reserva_expira_at;
  const vencida = reservaPuedeVencer(estadoUi) && !!expira && (aMs(expira) ?? 0) <= ahora;
  const salioYa = salidaYaOcurrio(salida);
  const vigente = (pagado || reservaActiva || enVerificacion) && !salioYa;
  const puedeCancelar = ((reservaActiva && !vencida) || pagado) && !salioYa;

  // ─── Pago de la reserva ────────────────────────────────────────────────────
  const reservados = compra.filter((b) => b.estado === "RESERVADO");
  const sinDatos = reservados.filter((b) => (b.pasajero_nombre ?? "").trim().length < 3 || !cedulaValida(b.pasajero_cedula ?? ""));
  const totalReserva = sumarUsd(reservados.map((b) => b.precio));
  const asientosReservados = ordenarAsientos(reservados.map((b) => b.asiento));
  const puedePagar =
    reservaActiva && !vencida && !salioYa && !!boleto.compra_id && !!boleto.cooperativa_id && reservados.length > 0 && sinDatos.length === 0;

  const [tasa, metodos, calificacionExistente] = await Promise.all([
    leerTasaVigente(),
    puedePagar && boleto.cooperativa_id ? leerMetodosPago(boleto.cooperativa_id) : Promise.resolve([]),
    estadoUi === "USADO"
      ? supabase
          .from("calificaciones")
          .select("estrellas, comentario")
          .eq("boleto_id", boleto.id)
          .eq("usuario_id", pasajero.id)
          .maybeSingle<CalificacionInicial>()
          .then((r) => (r.error ? null : r.data))
      : Promise.resolve(null),
  ]);

  // ─── Punto de salida ───────────────────────────────────────────────────────
  let sucursales: SucursalFila[] | null = null;
  if (vigente && boleto.cooperativa_id && ruta?.ciudad_origen) {
    const { data } = await supabase.rpc("fn_sucursales_en_ciudad", {
      p_cooperativa_id: boleto.cooperativa_id,
      p_ciudad: ruta.ciudad_origen,
    });
    sucursales = (data ?? []) as SucursalFila[];
  }
  const punto = describirPunto(sucursales, {
    cooperativa,
    ciudad: formatCiudad(ruta?.ciudad_origen),
  });

  // ─── Textos y ubicación del asiento ────────────────────────────────────────
  const codigo = formatCodigoBoleto(boleto.codigo_boleto);
  const nombrePasajero = boleto.pasajero_nombre || perfil?.nombre_completo || "—";
  const cedula = formatCedula(boleto.pasajero_cedula || perfil?.cedula_rif);
  const precio = formatMoney({ usd: Number(boleto.precio) || 0, tasa });
  const motivo = boleto.motivo_cancelacion?.trim() ?? "";
  const porCooperativa = motivo.startsWith(PREFIJO_CANCELADO_COOPERATIVA);
  const motivoCooperativa = motivo.slice(PREFIJO_CANCELADO_COOPERATIVA.length).replace(/^[:\s]+/, "");
  const montoReembolso = Number(boleto.monto_reembolso) || 0;
  const etiquetaAsientos =
    asientosReservados.length > 1 ? `Asientos ${unirAsientos(asientosReservados)}` : `Asiento ${asientosReservados[0] ?? boleto.asiento ?? ""}`;

  // Solo mostrar otros asientos vigentes de la misma compra (nunca cancelados ni vencidos).
  const otrosActivos = vigente ? compra.filter((b) => b.id !== boleto.id && boletoEsVigente(b)) : [];

  const asientoLimpio = boleto.asiento ? asientoNumerico(boleto.asiento) : null;
  const totalAsientos = resolverTotalAsientos(viaje?.asientos_totales, boleto.asiento);
  const ubicacion = asientoLimpio ? describirUbicacionAsiento(totalAsientos, asientoLimpio) : null;
  const mostrarMapa = !!asientoLimpio && (vigente || estadoUi === "USADO");

  const unidad = viaje?.numero_unidad?.trim() || null;
  const chofer = viaje?.nombre_chofer?.trim() || null;

  const pagoDigital = pago && pago.tipo_pago === "DIGITAL" && (enVerificacion || rechazado);
  const montoPagado =
    pagoDigital && pago.monto_declarado != null
      ? formatMoney(
          pago.moneda === "USD"
            ? { usd: Number(pago.monto_declarado), moneda: "USD" }
            : { bs: Number(pago.monto_declarado) }
        ).principal
      : null;

  const paseOffline: DatosPaseOffline = {
    tipo: "boleto",
    codigo,
    titulo: textoRuta(ruta),
    subtitulo: ruta?.duracion_estimada_min
      ? `Duración estimada: ${formatDuracion(ruta.duracion_estimada_min)}`
      : "Pase de abordaje EnBus",
    cooperativa,
    fechaHora: salida ? formatDiaHoraVE(salida) : "Salida por confirmar",
    puntoSalida: punto.conocido ? punto.completo : `Sale de ${punto.nombre}`,
    pasajero: cedula && cedula !== "—" ? `${nombrePasajero} · ${cedula}` : nombrePasajero,
    detalleExtra: asientoLimpio
      ? `Asiento ${asientoLimpio}${ubicacion ? ` · ${ubicacion.corto}` : ""}`
      : null,
  };

  const hayAlertas =
    enVerificacion ||
    (reservaActiva && !!expira) ||
    (rechazado && !!pago?.motivo_rechazo) ||
    estadoUi === "EXPIRADO" ||
    (reservaActiva && !vencida && !salioYa && sinDatos.length > 0) ||
    (puedePagar && metodos.length === 0);

  return (
    <div className={vista.pagina}>
      <EstilosImpresion />

      <Link href={RUTAS_PASAJERO.misBoletos} className={vista.volver}>
        <ArrowLeft aria-hidden />
        Mis boletos
      </Link>

      <header className={vista.barraSuperior}>
        <div className={vista.estadoGrupo}>
          <EstadoChip estado={estado} />
          <span className={vista.codigoBoleto}>{codigo}</span>
          <span data-no-imprimir>
            <CopiarTexto texto={codigo} etiqueta="el código del boleto" />
          </span>
        </div>

        <AccionesBoleto
          boletoId={boleto.id}
          codigo={codigo}
          asientosTexto={etiquetaAsientos}
          pagado={pagado}
          puedePagar={puedePagar && metodos.length > 0}
          puedeCancelar={puedeCancelar}
          notaCancelar={
            salioYa && (pagado || reservaActiva || enVerificacion)
              ? "Este viaje ya salió; no se puede cancelar desde la web."
              : null
          }
          precioUsd={Number(boleto.precio) || 0}
          tasa={tasa}
          pago={puedePagar && metodos.length > 0 ? { metodos, totalUsd: totalReserva } : null}
          paseOffline={pagado ? paseOffline : null}
          className={vista.accionesCabecera}
        />
      </header>

      {hayAlertas && (
        <div className={vista.alertas} data-no-imprimir>
          {enVerificacion && (
            <RefrescoVerificacionVivo usuarioId={pasajero.id} codigo={codigo} tipo="boleto" />
          )}
          {reservaActiva && expira && (
            <ReservaContador
              expiraAt={expira}
              ahoraMs={ahora}
              titulo={rechazado ? "Registra tu pago de nuevo" : `${etiquetaAsientos} ${asientosReservados.length > 1 ? "apartados" : "apartado"}`}
              detalle={
                rechazado
                  ? "Antes de que venza la reserva."
                  : `Registra tu pago o paga en la taquilla de ${cooperativa}.`
              }
            />
          )}
          {rechazado && pago?.motivo_rechazo && (
            <Aviso tono="error" titulo="Pago rechazado" vivo>
              {pago.motivo_rechazo}
            </Aviso>
          )}
          {estadoUi === "EXPIRADO" && <Aviso tono="aviso">{estado.descripcion}</Aviso>}
          {reservaActiva && !vencida && !salioYa && sinDatos.length > 0 && (
            <Aviso tono="aviso" titulo="Faltan datos de los pasajeros">
              Falta el nombre o la cédula del pasajero del asiento {unirAsientos(ordenarAsientos(sinDatos.map((b) => b.asiento)))}. Cancela
              la reserva y vuelve a reservar con los datos completos.
            </Aviso>
          )}
          {puedePagar && metodos.length === 0 && (
            <Aviso tono="aviso" titulo="Aún no puedes pagar en línea">
              {cooperativa} no tiene formas de pago activas. Paga en su taquilla antes de que venza la reserva.
            </Aviso>
          )}
        </div>
      )}

      <div className={`${vista.rejilla} ${mostrarMapa ? vista.rejillaConMapa : vista.rejillaUna}`}>
        <div className={vista.columna}>
          <article className={vista.pase} data-imprimible aria-label={`Boleto ${codigo}, ${textoRuta(ruta)}`}>
            <div className={vista.paseCab}>
              <p className={vista.coop}>{cooperativa}</p>
              <h1 className={vista.ruta}>{textoRuta(ruta)}</h1>
              <p className={vista.salidaLinea}>
                <span>{salida ? formatDiaHoraVE(salida) : "Salida por confirmar"}</span>
                {ruta?.duracion_estimada_min ? (
                  <span className={vista.duracion}>· {formatDuracion(ruta.duracion_estimada_min)}</span>
                ) : null}
              </p>
            </div>

            {pagado && (
              <>
                <div className={vista.perfora} aria-hidden />
                <div className={vista.qrCaja}>
                  <div className={vista.qrMarco}>
                    <CodigoQr valor={qrBoleto(boleto)} titulo={`Código QR del boleto ${codigo}`} />
                  </div>
                  <p className={vista.qrCodigo}>{codigo}</p>
                  <p className={vista.qrAyuda}>Muéstralo en taquilla al abordar. Si el lector falla, dicta el código.</p>
                </div>
              </>
            )}

            <div className={vista.perfora} aria-hidden />

            <div className={vista.resumenPase}>
              <div className={vista.asientoCaja}>
                <span className={vista.asientoEtiqueta}>Asiento</span>
                <span className={vista.asientoNumero}>{asientoLimpio ?? "—"}</span>
              </div>
              <div className={vista.pasajeroCaja}>
                <span className={vista.datoEtiqueta}>Pasajero</span>
                <strong className={vista.pasajeroNombre}>{nombrePasajero}</strong>
                <span className={vista.pasajeroSub}>
                  {cedula}
                  {ubicacion ? ` · ${ubicacion.corto}` : ""}
                </span>
              </div>
            </div>

            <dl className={vista.piePase}>
              <div className={vista.filaDato}>
                <dt>Precio</dt>
                <dd>
                  {precio.principal}
                  {precio.secundario && <small>{precio.secundario}</small>}
                </dd>
              </div>
              {unidad && (
                <div className={vista.filaDato}>
                  <dt>Unidad</dt>
                  <dd>{unidad}</dd>
                </div>
              )}
              {chofer && (
                <div className={vista.filaDato}>
                  <dt>Chofer</dt>
                  <dd>{chofer}</dd>
                </div>
              )}
            </dl>

            {(reservaActiva || enVerificacion) && (
              <p className={vista.notaQr}>
                El QR de abordaje aparecerá aquí cuando la cooperativa confirme tu pago.
              </p>
            )}
          </article>

          {estadoUi === "USADO" && (
            <CalificarViaje
              boletoId={boleto.id}
              cooperativa={cooperativa}
              inicial={calificacionExistente}
            />
          )}

          {vigente && (
            <section className={vista.bloque} aria-labelledby="salida-titulo" data-no-imprimir>
              <div className={vista.bloqueCab}>
                <MapPin aria-hidden weight="fill" />
                <h2 id="salida-titulo">Punto de salida</h2>
              </div>
              <div>
                <p className={vista.terminalNombre}>
                  {punto.conocido ? punto.nombre : `Sale de ${punto.nombre}`}
                </p>
                {punto.direccion && punto.direccion !== punto.nombre && (
                  <p className={vista.terminalTexto}>{punto.direccion}</p>
                )}
                {punto.detalle && <p className={vista.terminalMeta}>{punto.detalle}</p>}
              </div>
              <p className={vista.recordatorio}>
                <IdentificationCard aria-hidden weight="regular" />
                Llega 30 minutos antes con tu cédula.
              </p>
            </section>
          )}

          {pagoDigital && pago && (
            <section className={vista.bloque} aria-labelledby="pago-titulo" data-no-imprimir>
              <div className={vista.bloqueCab}>
                <Receipt aria-hidden weight="regular" />
                <h2 id="pago-titulo">{rechazado ? "Último pago registrado" : "Pago registrado"}</h2>
              </div>
              <dl className={vista.listaRecibo}>
                {pago.numero_referencia && (
                  <div>
                    <dt>Referencia</dt>
                    <dd>{pago.numero_referencia}</dd>
                  </div>
                )}
                {pago.banco_emisor && (
                  <div>
                    <dt>Banco</dt>
                    <dd>{pago.banco_emisor}</dd>
                  </div>
                )}
                {montoPagado && (
                  <div>
                    <dt>Monto</dt>
                    <dd>{montoPagado}</dd>
                  </div>
                )}
              </dl>
            </section>
          )}

          {otrosActivos.length > 0 && (
            <section className={vista.bloque} aria-labelledby="otros-asientos" data-no-imprimir>
              <div className={vista.bloqueCab}>
                <h2 id="otros-asientos">Otros asientos de esta compra</h2>
              </div>
              <ul className={vista.hermanos}>
                {otrosActivos.map((b) => (
                  <li key={b.id}>
                    <Link href={urlBoleto(b.id)} className={estilos.fila}>
                      <span className={estilos.filaTexto}>
                        <span className={estilos.filaTitulo}>
                          Asiento {b.asiento}
                          {b.pasajero_nombre ? ` · ${b.pasajero_nombre}` : ""}
                        </span>
                        <span className={`${estilos.filaSub} ${estilos.codigo}`}>{formatCodigoBoleto(b.codigo_boleto)}</span>
                      </span>
                      <span className={estilos.filaFin}>
                        <EstadoChip estado={estadoBoleto({ estado: b.estado })} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {estadoUi === "CANCELADO" && (
            <section className={vista.bloque} aria-labelledby="cancelacion-titulo" data-no-imprimir>
              <div className={vista.bloqueCab}>
                <h2 id="cancelacion-titulo">Cancelación</h2>
              </div>
              {porCooperativa ? (
                <p className={vista.textoCancelacion}>
                  La cooperativa canceló este viaje{motivoCooperativa ? `: ${motivoCooperativa}` : ""}.
                  {montoReembolso > 0 ? " Te devolverá el 100 % de tu pasaje." : ""}
                </p>
              ) : motivo ? (
                <p className={vista.textoCancelacion}>Motivo: {motivo}</p>
              ) : null}
              {boleto.reembolso_procesado ? (
                <p className={vista.textoCancelacion}>
                  Reembolso enviado
                  {boleto.reembolso_procesado_at ? ` el ${formatDiaHoraVE(boleto.reembolso_procesado_at)}` : ""}
                  {boleto.reembolso_metodo ? ` por ${boleto.reembolso_metodo.replace(/_/g, " ").toLowerCase()}` : ""}
                  {boleto.reembolso_referencia ? ` (ref. ${boleto.reembolso_referencia})` : ""}. Si no lo ves en tu cuenta, repórtalo
                  a la cooperativa.
                </p>
              ) : montoReembolso > 0 ? (
                <p className={vista.textoCancelacion}>
                  La cooperativa te devolverá {formatMoney({ usd: montoReembolso, tasa }).principal}
                  {formatMoney({ usd: montoReembolso, tasa }).secundario
                    ? ` (${formatMoney({ usd: montoReembolso, tasa }).secundario})`
                    : ""}{" "}
                  en 1 a 2 días hábiles, por el mismo medio con que pagaste.
                </p>
              ) : (
                <p className={vista.textoCancelacion}>Cancelado sin costo: no habías pagado.</p>
              )}
            </section>
          )}
        </div>

        {mostrarMapa && asientoLimpio && (
          <aside className={vista.mapaTarjeta} aria-labelledby="mapa-asiento-titulo" data-no-imprimir>
            <div className={vista.mapaCab}>
              <h2 id="mapa-asiento-titulo">Tu asiento en el bus</h2>
              <p className={vista.mapaSub}>
                <strong>Asiento {asientoLimpio}</strong>
                {ubicacion ? ` · ${ubicacion.etiqueta}` : ""}
              </p>
            </div>

            <MapaAsientoBoleto
              totalAsientos={totalAsientos}
              asientoActual={asientoLimpio}
              otrosAsientos={otrosActivos
                .filter((b): b is BoletoCompra & { asiento: string } => !!b.asiento)
                .map((b) => ({
                  asiento: b.asiento,
                  href: urlBoleto(b.id),
                  pasajero: b.pasajero_nombre,
                }))}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
