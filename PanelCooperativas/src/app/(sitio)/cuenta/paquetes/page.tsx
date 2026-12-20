import type { Metadata } from "next";
import Link from "next/link";
import { Compass } from "@phosphor-icons/react/dist/ssr";
import { ErrorCarga, EstadoVacio, Pestanas } from "@/components/pasajero/cuenta/piezas";
import { ReservaContador } from "@/components/pasajero/cuenta/reserva-contador";
import { ahoraMs } from "@/components/pasajero/cuenta/formato";
import {
  SELECT_RESERVAS_PAQUETES_LISTA,
  estadoUiReservaPaquete,
  reservaPaqueteEsActiva,
  type ReservaPaqueteLista,
} from "@/components/pasajero/cuenta/paquetes-tipos";
import { uno } from "@/components/pasajero/cuenta/tipos";
import { StatusBadge } from "@/components/status-badge";
import estilos from "@/components/pasajero/cuenta/cuenta-ui.module.css";
import { formatUsd } from "@/lib/dinero";
import { formatFechaCalendario, hoyVE } from "@/lib/fechas";
import { RUTAS_PASAJERO, urlReservaPaquete } from "@/lib/pasajero/rutas";
import { exigirPasajero } from "@/lib/pasajero/sesion";
import { createClient } from "@/lib/supabase/server";
import { urlFotoPaquete } from "@/lib/types/paquetes";

export const metadata: Metadata = { title: "Mis paquetes" };

type Vista = "activas" | "anteriores";

export default async function MisPaquetesPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string | string[] }>;
}) {
  const pasajero = await exigirPasajero(RUTAS_PASAJERO.misPaquetes);
  const { vista: crudo } = await searchParams;
  const vista: Vista = (Array.isArray(crudo) ? crudo[0] : crudo) === "anteriores" ? "anteriores" : "activas";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reservas_paquetes")
    .select(SELECT_RESERVAS_PAQUETES_LISTA)
    .eq("comprador_id", pasajero.id)
    .order("created_at", { ascending: false })
    .limit(200)
    .returns<ReservaPaqueteLista[]>();

  const hrefVista = (v: Vista) =>
    v === "activas" ? RUTAS_PASAJERO.misPaquetes : `${RUTAS_PASAJERO.misPaquetes}?vista=${v}`;

  if (error) {
    console.error("[mis-paquetes] No se pudieron leer las reservas:", error.code, error.message);
    return (
      <div className={estilos.pagina}>
        <header className={estilos.cabecera}>
          <h1>Mis paquetes</h1>
        </header>
        <ErrorCarga href={hrefVista(vista)} que="tus paquetes" />
      </div>
    );
  }

  const hoy = hoyVE();
  const ahora = ahoraMs();
  const todas = data ?? [];
  const activas = todas.filter((r) => reservaPaqueteEsActiva(r, hoy));
  const anteriores = todas.filter((r) => !reservaPaqueteEsActiva(r, hoy));
  const lista = vista === "activas" ? activas : anteriores;

  // Activas: salida más próxima primero. Anteriores: más reciente primero.
  const ordenadas = [...lista].sort((a, b) => {
    const fa = uno(a.paquete_salidas)?.fecha_inicio ?? "";
    const fb = uno(b.paquete_salidas)?.fecha_inicio ?? "";
    if (fa && fb && fa !== fb) return vista === "activas" ? fa.localeCompare(fb) : fb.localeCompare(fa);
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });

  return (
    <div className={estilos.pagina}>
      <header className={estilos.cabecera}>
        <div>
          <h1>Mis paquetes</h1>
          <p>Tus reservas y vouchers de paquetes turísticos.</p>
        </div>
        <Link href={RUTAS_PASAJERO.paquetes} className="s-boton s-boton--sol s-boton--sm">
          Explorar paquetes
        </Link>
      </header>

      <Pestanas
        etiqueta="Mis paquetes"
        activa={vista}
        items={[
          { clave: "activas", texto: "Activas", href: hrefVista("activas"), cantidad: activas.length },
          { clave: "anteriores", texto: "Anteriores", href: hrefVista("anteriores") },
        ]}
      />

      {ordenadas.length === 0 ? (
        vista === "activas" ? (
          <EstadoVacio
            icono={<Compass size={28} />}
            titulo="No tienes paquetes activos"
            acciones={
              <Link href={RUTAS_PASAJERO.paquetes} className="s-boton s-boton--sol">
                Explorar paquetes
              </Link>
            }
          >
            Cuando reserves un paquete turístico, aparecerá aquí con su código y voucher QR.
          </EstadoVacio>
        ) : (
          <EstadoVacio icono={<Compass size={28} />} titulo="Aún no tienes reservas anteriores">
            Tus experiencias completadas, canceladas o vencidas aparecerán aquí.
          </EstadoVacio>
        )
      ) : (
        <ul className={estilos.lista}>
          {ordenadas.map((reserva) => (
            <li key={reserva.id}>
              <TarjetaReservaPaquete reserva={reserva} ahora={ahora} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TarjetaReservaPaquete({
  reserva,
  ahora,
}: {
  reserva: ReservaPaqueteLista;
  ahora: number;
}) {
  const paquete = uno(reserva.paquetes);
  const salida = uno(reserva.paquete_salidas);
  const agencia = uno(reserva.cooperativas)?.nombre ?? "Agencia aliada";
  const estadoUi = estadoUiReservaPaquete(reserva);

  const portada = Array.isArray(paquete?.fotos) && paquete.fotos.length > 0 ? urlFotoPaquete(paquete.fotos[0]) : null;
  const titulo = paquete?.titulo ?? "Paquete turístico";
  const fechaInicio = salida?.fecha_inicio ? formatFechaCalendario(salida.fecha_inicio) : "Fecha por confirmar";
  const fechaFin =
    salida?.fecha_fin && salida.fecha_fin !== salida.fecha_inicio
      ? ` – ${formatFechaCalendario(salida.fecha_fin)}`
      : "";
  const totalUsd = Number(reserva.total_usd) || 0;
  const mostrarContador =
    (estadoUi === "RESERVA_SIN_PAGAR" || estadoUi === "PAGO_RECHAZADO") &&
    Boolean(reserva.reserva_expira_at) &&
    Date.parse(reserva.reserva_expira_at as string) > ahora;

  return (
    <article className={estilos.pase} aria-label={`${titulo}, código ${reserva.codigo_reserva}`}>
      <div className={estilos.paseCab}>
        <div className="flex items-start gap-3">
          {portada ? (
            /* Foto pública del bucket fotos-paquetes (puede venir de host Supabase externo). */
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={portada}
              alt=""
              aria-hidden
              className="size-14 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <span
              aria-hidden
              className="inline-flex size-14 shrink-0 items-center justify-center rounded-lg bg-accent-light text-accent-strong"
            >
              <Compass size={26} weight="regular" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className={estilos.paseCoop}>
              <span>{agencia}</span>
              <span>
                {reserva.cantidad_personas} {reserva.cantidad_personas === 1 ? "persona" : "personas"}
              </span>
            </p>
            <h2 className={estilos.paseRuta}>{titulo}</h2>
            <p className={estilos.paseFecha}>
              {fechaInicio}
              {fechaFin}
            </p>
          </div>
        </div>
      </div>

      {mostrarContador && reserva.reserva_expira_at && (
        <ReservaContador expiraAt={reserva.reserva_expira_at} ahoraMs={ahora} variante="mini" />
      )}

      <div className={estilos.perfora} aria-hidden />

      <ul className={estilos.filas}>
        <li>
          <Link href={urlReservaPaquete(reserva.id)} className={estilos.fila}>
            <span className={estilos.filaTexto}>
              <span className={`${estilos.filaTitulo} ${estilos.codigo}`}>{reserva.codigo_reserva}</span>
              <span className={estilos.filaSub}>
                {formatUsd(totalUsd)} · {reserva.titular_nombre}
              </span>
            </span>
            <span className={estilos.filaFin}>
              <StatusBadge status={estadoUi} dominio="reserva_paquete" audiencia="pasajero" />
            </span>
          </Link>
        </li>
      </ul>
    </article>
  );
}
