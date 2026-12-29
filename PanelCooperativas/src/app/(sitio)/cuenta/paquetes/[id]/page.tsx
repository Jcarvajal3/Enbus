import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarBlank,
  ListChecks,
  MapPin,
  Receipt,
  Users,
} from "@phosphor-icons/react/dist/ssr";
import { hora12 } from "@/components/campos";
import { formatDestinoPaquete } from "@/components/paquetes/helpers";
import { AccionesPaquete } from "@/components/pasajero/cuenta/acciones-paquete";
import { CodigoQr } from "@/components/pasajero/cuenta/codigo-qr";
import { CopiarTexto } from "@/components/pasajero/cuenta/copiar-texto";
import { EstilosImpresion } from "@/components/pasajero/cuenta/estilos-impresion";
import type { DatosPaseOffline } from "@/components/pasajero/cuenta/exportar-pase";
import { aMs, ahoraMs, esUuid } from "@/components/pasajero/cuenta/formato";
import {
  SELECT_RESERVA_PAQUETE_DETALLE,
  estadoUiReservaPaquete,
  leerItinerarioPaquete,
  normalizarAcompanantes,
  type ReservaPaqueteDetalle,
} from "@/components/pasajero/cuenta/paquetes-tipos";
import { Aviso, ErrorCarga } from "@/components/pasajero/cuenta/piezas";
import { RefrescoVerificacionVivo } from "@/components/pasajero/cuenta/refresco-verificacion";
import { ReservaContador } from "@/components/pasajero/cuenta/reserva-contador";
import { uno } from "@/components/pasajero/cuenta/tipos";
import { StatusBadge } from "@/components/status-badge";
import estilos from "@/components/pasajero/cuenta/cuenta-ui.module.css";
import vista from "@/components/pasajero/cuenta/boleto-detalle.module.css";
import { formatMoney } from "@/lib/dinero";
import { formatDiaHoraVE, formatFechaCalendario, hoyVE } from "@/lib/fechas";
import { leerMetodosPago, leerTasaVigente } from "@/lib/pasajero/pagos";
import { RUTAS_PASAJERO, urlPaquete, urlReservaPaquete } from "@/lib/pasajero/rutas";
import { exigirPasajero } from "@/lib/pasajero/sesion";
import { createClient } from "@/lib/supabase/server";
import { formatCedula, formatTelefono } from "@/lib/ve";

export const metadata: Metadata = { title: "Reserva de paquete" };

export default async function DetalleReservaPaquetePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!esUuid(id)) notFound();
  const pasajero = await exigirPasajero(urlReservaPaquete(id));

  const supabase = await createClient();
  const { data: fila, error } = await supabase
    .from("reservas_paquetes")
    .select(SELECT_RESERVA_PAQUETE_DETALLE)
    .eq("id", id)
    .eq("comprador_id", pasajero.id)
    .maybeSingle<ReservaPaqueteDetalle>();

  if (error) {
    console.error("[reserva-paquete] No se pudo leer la reserva:", error.code, error.message);
    return (
      <div className={estilos.pagina}>
        <ErrorCarga href={urlReservaPaquete(id)} que="tu reserva" />
      </div>
    );
  }
  if (!fila) notFound();

  const reserva = fila;
  const paquete = uno(reserva.paquetes);
  const salida = uno(reserva.paquete_salidas);
  const agencia = uno(reserva.cooperativas)?.nombre ?? "Agencia aliada";
  const pago = uno(reserva.pago);

  const hoy = hoyVE();
  const ahora = ahoraMs();
  const estadoUi = estadoUiReservaPaquete(reserva);
  const pagada = estadoUi === "PAGADA";
  const enVerificacion = estadoUi === "PAGO_EN_VERIFICACION";
  const rechazado = estadoUi === "PAGO_RECHAZADO";
  const sinPago = estadoUi === "RESERVA_SIN_PAGAR" || rechazado;

  const expira = reserva.reserva_expira_at;
  const vencida = sinPago && Boolean(expira) && (aMs(expira) ?? 0) <= ahora;
  const fechaInicio = salida?.fecha_inicio ?? null;
  const yaEsDiaSalida = Boolean(fechaInicio && fechaInicio <= hoy);

  const puedePagar = sinPago && !vencida && !yaEsDiaSalida;
  const puedeCancelar = (sinPago && !vencida) || (pagada && !yaEsDiaSalida);

  const [tasa, metodos] = await Promise.all([
    leerTasaVigente(),
    puedePagar && reserva.cooperativa_id ? leerMetodosPago(reserva.cooperativa_id) : Promise.resolve([]),
  ]);

  const totalUsd = Number(reserva.total_usd) || 0;
  const precioUnitarioUsd = Number(reserva.precio_unitario_usd) || 0;
  const precio = formatMoney({ usd: totalUsd, tasa });
  const acompanantes = normalizarAcompanantes(reserva.acompanantes);
  const itinerario = leerItinerarioPaquete(paquete?.itinerario);
  const titulo = paquete?.titulo ?? "Paquete turístico";
  const codigo = reserva.codigo_reserva;
  const qrValor =
    reserva.qr_voucher_data ||
    (codigo.startsWith("PAQ-") ? codigo : `PAQ-${codigo}`);

  const fechaTexto = fechaInicio
    ? salida?.fecha_fin && salida.fecha_fin !== fechaInicio
      ? `${formatFechaCalendario(fechaInicio)} – ${formatFechaCalendario(salida.fecha_fin)}`
      : formatFechaCalendario(fechaInicio)
    : "Fecha por confirmar";
  const horaTexto = salida?.hora_salida ? hora12(salida.hora_salida) : null;

  const pagoDigital = pago && pago.tipo_pago === "DIGITAL" && (enVerificacion || rechazado);
  const montoPagado =
    pagoDigital && pago.monto_declarado != null
      ? formatMoney(
          pago.moneda === "USD"
            ? { usd: Number(pago.monto_declarado), moneda: "USD" }
            : { bs: Number(pago.monto_declarado) }
        ).principal
      : null;

  const montoReembolso = Number(reserva.monto_reembolso) || 0;
  const motivo = reserva.motivo_cancelacion?.trim() ?? "";

  const paseOffline: DatosPaseOffline = {
    tipo: "paquete",
    codigo,
    titulo,
    subtitulo:
      paquete?.ciudad_destino || paquete?.estado_destino
        ? formatDestinoPaquete(paquete.ciudad_destino, paquete.estado_destino)
        : "Voucher de reserva EnBus",
    cooperativa: agencia,
    fechaHora: horaTexto ? `${fechaTexto} · ${horaTexto}` : fechaTexto,
    puntoSalida: paquete?.punto_encuentro || "Según indicaciones de la agencia",
    pasajero: reserva.titular_cedula
      ? `${reserva.titular_nombre} · ${formatCedula(reserva.titular_cedula)}`
      : reserva.titular_nombre,
    detalleExtra: `${reserva.cantidad_personas} ${reserva.cantidad_personas === 1 ? "persona" : "personas"}`,
  };

  const hayAlertas =
    (sinPago && Boolean(expira)) ||
    enVerificacion ||
    (rechazado && Boolean(pago?.motivo_rechazo)) ||
    estadoUi === "EXPIRADA" ||
    (puedePagar && metodos.length === 0);

  return (
    <div className={vista.pagina}>
      <EstilosImpresion />

      <Link href={RUTAS_PASAJERO.misPaquetes} className={vista.volver}>
        <ArrowLeft aria-hidden />
        Mis paquetes
      </Link>

      <header className={vista.barraSuperior}>
        <div className={vista.estadoGrupo}>
          <StatusBadge status={estadoUi} dominio="reserva_paquete" audiencia="pasajero" />
          <span className={vista.codigoBoleto}>{codigo}</span>
          <span data-no-imprimir>
            <CopiarTexto texto={codigo} etiqueta="el código de la reserva" />
          </span>
        </div>

        <AccionesPaquete
          reservaId={reserva.id}
          codigo={codigo}
          tituloPaquete={titulo}
          cantidadPersonas={reserva.cantidad_personas}
          pagada={pagada}
          puedePagar={puedePagar && metodos.length > 0}
          puedeCancelar={puedeCancelar}
          notaCancelar={
            pagada && yaEsDiaSalida
              ? "Solo se puede cancelar antes del día de la salida. Contacta a la agencia."
              : null
          }
          totalUsd={totalUsd}
          tasa={tasa}
          pago={puedePagar && metodos.length > 0 ? { metodos, totalUsd } : null}
          paseOffline={pagada ? paseOffline : null}
          className={vista.accionesCabecera}
        />
      </header>

      {hayAlertas && (
        <div className={vista.alertas} data-no-imprimir>
          {sinPago && expira && (
            <ReservaContador
              expiraAt={expira}
              ahoraMs={ahora}
              titulo={rechazado ? "Reporta tu pago de nuevo" : "Cupos apartados"}
              detalle={
                rechazado
                  ? "Antes de que venza tu reserva."
                  : `Reporta tu pago digital a ${agencia} antes de que venza el tiempo.`
              }
            />
          )}
          {enVerificacion && (
            <RefrescoVerificacionVivo usuarioId={pasajero.id} codigo={codigo} tipo="paquete" />
          )}
          {rechazado && pago?.motivo_rechazo && (
            <Aviso tono="error" titulo="Pago rechazado" vivo>
              {pago.motivo_rechazo}
            </Aviso>
          )}
          {estadoUi === "EXPIRADA" && (
            <Aviso tono="aviso">Tu reserva venció sin pago y los cupos se liberaron.</Aviso>
          )}
          {puedePagar && metodos.length === 0 && (
            <Aviso tono="aviso" titulo="Aún no puedes pagar en línea">
              {agencia} no tiene cuentas digitales activas en este momento. Contacta a la agencia para completar tu pago.
            </Aviso>
          )}
        </div>
      )}

      <div className={`${vista.rejilla} ${vista.rejillaUna}`}>
        <div className={vista.columna}>
          {/* Tarjeta principal / Voucher imprimible */}
          <article className={vista.pase} data-imprimible aria-label={`Reserva ${codigo}, ${titulo}`}>
            <div className={vista.paseCab}>
              <p className={vista.coop}>{agencia}</p>
              <h1 className={vista.ruta}>
                {paquete?.slug ? (
                  <Link href={urlPaquete(paquete.slug)} className="hover:underline">
                    {titulo}
                  </Link>
                ) : (
                  titulo
                )}
              </h1>
              <p className={vista.salidaLinea}>
                <span>{fechaTexto}</span>
                {horaTexto && <span className={vista.duracion}>· {horaTexto}</span>}
              </p>
            </div>

            {pagada && (
              <>
                <div className={vista.perfora} aria-hidden />
                <div className={vista.qrCaja}>
                  <div className={vista.qrMarco}>
                    <CodigoQr valor={qrValor} titulo={`Voucher QR de la reserva ${codigo}`} />
                  </div>
                  <p className={vista.qrCodigo}>{codigo}</p>
                  <p className={vista.qrAyuda}>
                    Muestra este voucher al presentarte en el punto de encuentro. Si el lector falla, dicta el código.
                  </p>
                </div>
              </>
            )}

            <div className={vista.perfora} aria-hidden />

            <div className={vista.resumenPase}>
              <div className={vista.asientoCaja}>
                <span className={vista.asientoEtiqueta}>Cupos</span>
                <span className={vista.asientoNumero}>{reserva.cantidad_personas}</span>
              </div>
              <div className={vista.pasajeroCaja}>
                <span className={vista.datoEtiqueta}>Titular</span>
                <strong className={vista.pasajeroNombre}>{reserva.titular_nombre}</strong>
                <span className={vista.pasajeroSub}>
                  {formatCedula(reserva.titular_cedula)}
                  {reserva.titular_telefono ? ` · ${formatTelefono(reserva.titular_telefono)}` : ""}
                </span>
              </div>
            </div>

            <dl className={vista.piePase}>
              <div className={vista.filaDato}>
                <dt>Total ({reserva.cantidad_personas} {reserva.cantidad_personas === 1 ? "persona" : "personas"})</dt>
                <dd>
                  {precio.principal}
                  {precio.secundario && <small>{precio.secundario}</small>}
                </dd>
              </div>
              <div className={vista.filaDato}>
                <dt>Precio por persona</dt>
                <dd>{formatMoney({ usd: precioUnitarioUsd, moneda: "USD" }).principal}</dd>
              </div>
              {(paquete?.ciudad_destino || paquete?.estado_destino) && (
                <div className={vista.filaDato}>
                  <dt>Destino</dt>
                  <dd>{formatDestinoPaquete(paquete.ciudad_destino, paquete.estado_destino)}</dd>
                </div>
              )}
            </dl>

            {(sinPago || enVerificacion) && (
              <p className={vista.notaQr}>
                El voucher con código QR aparecerá aquí cuando la agencia confirme tu pago.
              </p>
            )}
          </article>

          {/* Punto de encuentro */}
          {paquete?.punto_encuentro && (
            <section className={vista.bloque} aria-labelledby="encuentro-titulo" data-no-imprimir>
              <div className={vista.bloqueCab}>
                <MapPin aria-hidden weight="fill" />
                <h2 id="encuentro-titulo">Punto de encuentro</h2>
              </div>
              <p className={vista.terminalNombre}>{paquete.punto_encuentro}</p>
              <p className={vista.recordatorio}>
                <CalendarBlank aria-hidden weight="regular" />
                Preséntate con anticipación llevando tu cédula de identidad.
              </p>
            </section>
          )}

          {/* Acompañantes y notas */}
          {(acompanantes.length > 0 || reserva.notas) && (
            <section className={vista.bloque} aria-labelledby="viajeros-titulo" data-no-imprimir>
              <div className={vista.bloqueCab}>
                <Users aria-hidden weight="regular" />
                <h2 id="viajeros-titulo">Acompañantes y notas</h2>
              </div>
              {acompanantes.length > 0 && (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {acompanantes.map((a, idx) => (
                    <li
                      key={`${a.nombre}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-[14px]"
                    >
                      <span className="font-medium text-foreground">{a.nombre}</span>
                      {a.cedula && <span className="text-muted-foreground tabular-nums">{formatCedula(a.cedula)}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {reserva.notas && (
                <p className={vista.textoCancelacion}>
                  <strong>Notas:</strong> {reserva.notas}
                </p>
              )}
            </section>
          )}

          {/* Itinerario resumido */}
          {itinerario.length > 0 && (
            <section className={vista.bloque} aria-labelledby="itinerario-titulo" data-no-imprimir>
              <div className={vista.bloqueCab}>
                <ListChecks aria-hidden weight="regular" />
                <h2 id="itinerario-titulo">Itinerario resumido</h2>
              </div>
              <ol className="m-0 flex list-none flex-col gap-3 p-0">
                {itinerario.map((item, idx) => (
                  <li key={`${item.dia}-${idx}`} className="flex flex-col gap-0.5 border-l-2 border-border pl-3">
                    <span className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Día {item.dia}
                    </span>
                    {item.titulo && <strong className="text-[15px] text-foreground">{item.titulo}</strong>}
                    {item.detalle && <p className="m-0 text-[14px] text-muted-foreground">{item.detalle}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Pago registrado */}
          {pagoDigital && pago && (
            <section className={vista.bloque} aria-labelledby="pago-paquete-titulo" data-no-imprimir>
              <div className={vista.bloqueCab}>
                <Receipt aria-hidden weight="regular" />
                <h2 id="pago-paquete-titulo">{rechazado ? "Último pago registrado" : "Pago registrado"}</h2>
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

          {/* Cancelación y reembolso */}
          {estadoUi === "CANCELADA" && (
            <section className={vista.bloque} aria-labelledby="cancelacion-paquete-titulo" data-no-imprimir>
              <div className={vista.bloqueCab}>
                <h2 id="cancelacion-paquete-titulo">Cancelación</h2>
              </div>
              {motivo && <p className={vista.textoCancelacion}>Motivo: {motivo}</p>}
              {reserva.reembolso_procesado ? (
                <p className={vista.textoCancelacion}>
                  Reembolso procesado
                  {reserva.reembolso_procesado_at ? ` el ${formatDiaHoraVE(reserva.reembolso_procesado_at)}` : ""}
                  {reserva.reembolso_metodo ? ` por ${reserva.reembolso_metodo.replace(/_/g, " ").toLowerCase()}` : ""}
                  {reserva.reembolso_referencia ? ` (ref. ${reserva.reembolso_referencia})` : ""}.
                </p>
              ) : montoReembolso > 0 ? (
                <p className={vista.textoCancelacion}>
                  La agencia te devolverá {formatMoney({ usd: montoReembolso, tasa }).principal}
                  {formatMoney({ usd: montoReembolso, tasa }).secundario
                    ? ` (${formatMoney({ usd: montoReembolso, tasa }).secundario})`
                    : ""}{" "}
                  en 1 a 2 días hábiles, por el mismo medio con que pagaste.
                </p>
              ) : (
                <p className={vista.textoCancelacion}>Cancelada sin costo: no había un pago confirmado.</p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
