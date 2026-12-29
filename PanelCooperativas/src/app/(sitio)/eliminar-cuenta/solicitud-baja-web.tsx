"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Check, CheckCircle, Copy, PaperPlaneTilt, WarningCircle } from "@phosphor-icons/react";
import { capitalizarInicio, formatDiaVE } from "@/lib/fechas";
import { RUTAS_SITIO } from "@/lib/sitio/urls";
import { editarTelefono, TELEFONO_PLACEHOLDER } from "@/lib/ve";
import { solicitarBajaWeb } from "./acciones";
import estilos from "./eliminar-cuenta.module.css";

const MOTIVOS = [
  "Ya no uso EnBus",
  "Tengo otra cuenta",
  "No puedo iniciar sesión",
  "Privacidad de datos",
  "Otro",
] as const;

type MotivoSeleccion = (typeof MOTIVOS)[number] | "";

interface ReciboConfirmacion {
  email: string;
  folio: string;
  slaFechaLimite: string;
}

export function SolicitudBajaWeb({ correoInicial }: { correoInicial?: string | null }) {
  const [email, setEmail] = useState(correoInicial ?? "");
  const [telefono, setTelefono] = useState("");
  const [motivo, setMotivo] = useState<MotivoSeleccion>("");
  const [motivoDetalle, setMotivoDetalle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [recibo, setRecibo] = useState<ReciboConfirmacion | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [enviando, empezar] = useTransition();

  const reciboRef = useRef<HTMLDivElement>(null);
  const timerCopiaRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (recibo) {
      reciboRef.current?.focus();
    }
  }, [recibo]);

  useEffect(() => {
    return () => {
      if (timerCopiaRef.current) clearTimeout(timerCopiaRef.current);
    };
  }, []);

  const copiarFolio = async (folio: string) => {
    try {
      await navigator.clipboard.writeText(folio);
      setCopiado(true);
      if (timerCopiaRef.current) clearTimeout(timerCopiaRef.current);
      timerCopiaRef.current = setTimeout(() => setCopiado(false), 2500);
    } catch {
      // Fallback silencioso si el navegador bloquea el portapapeles.
    }
  };

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    setError(null);

    const correoLimpio = email.trim();
    if (!correoLimpio) {
      setError("Escribe el correo electrónico asociado a tu cuenta.");
      return;
    }

    const motivoFinal =
      motivo === "Otro"
        ? motivoDetalle.trim() || "Otro"
        : motivo || null;

    empezar(async () => {
      try {
        const res = await solicitarBajaWeb({
          email: correoLimpio,
          telefono: telefono.trim() || null,
          motivo: motivoFinal,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setRecibo({
          email: correoLimpio.toLowerCase(),
          folio: res.folio,
          slaFechaLimite: res.slaFechaLimite,
        });
      } catch {
        setError("No pudimos enviar tu solicitud. Revisa tu conexión e intenta de nuevo.");
      }
    });
  };

  if (recibo) {
    const fechaFormateada = capitalizarInicio(formatDiaVE(recibo.slaFechaLimite));
    const hrefAyuda = `${RUTAS_SITIO.ayuda}?contexto=eliminacion-cuenta&codigo=${encodeURIComponent(recibo.folio)}`;

    return (
      <div
        ref={reciboRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className={estilos.recibo}
      >
        <div className={estilos.reciboCab}>
          <span className={estilos.reciboIcono} aria-hidden="true">
            <CheckCircle weight="fill" />
          </span>
          <div className={estilos.reciboTitulos}>
            <h3>Solicitud recibida</h3>
            <p>
              Registramos tu solicitud de eliminación para <strong>{recibo.email}</strong>.
            </p>
          </div>
        </div>

        <div className={estilos.reciboDatos}>
          <div className={estilos.reciboBloque}>
            <span className={estilos.reciboEtiqueta}>Folio de confirmación</span>
            <div className={estilos.folioFila}>
              <span className={estilos.folioValor}>{recibo.folio}</span>
              <button
                type="button"
                onClick={() => copiarFolio(recibo.folio)}
                className={`${estilos.botonCopiar} ${copiado ? estilos.botonCopiarOk : ""}`}
                aria-label={copiado ? "Folio copiado" : `Copiar folio ${recibo.folio}`}
              >
                {copiado ? <Check weight="bold" aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copiado ? "Copiado" : "Copiar folio"}
              </button>
            </div>
          </div>

          <div className={estilos.reciboBloque}>
            <span className={estilos.reciboEtiqueta}>Plazo garantizado (SLA)</span>
            <span className={estilos.slaFecha}>{fechaFormateada || "En un máximo de 5 días hábiles"}</span>
            <span className={estilos.slaSub}>Máximo 5 días hábiles</span>
          </div>
        </div>

        <div className={estilos.reciboPasos}>
          <p className={estilos.reciboPasosTitulo}>Qué sigue ahora</p>
          <ol className={estilos.reciboLista}>
            <li>Verificaremos que la cuenta te pertenece y que no tengas viajes, pagos, envíos ni reembolsos pendientes.</li>
            <li>Borraremos de forma permanente tu nombre, cédula, teléfono, acceso y preferencias de notificación.</li>
            <li>Te enviaremos un correo confirmando cuando la eliminación se haya completado.</li>
          </ol>
        </div>

        <p className={estilos.reciboPie}>
          Guarda este folio. Si necesitas consultar el estado de tu solicitud, escríbenos desde el{" "}
          <Link href={hrefAyuda} className="s-enlace">
            Centro de ayuda
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <form className={estilos.formulario} onSubmit={enviar} noValidate>
      <div className={estilos.campo}>
        <label htmlFor="baja-web-email" className={estilos.etiqueta}>
          Correo electrónico de tu cuenta
          <span className={estilos.requerido} aria-hidden="true">*</span>
        </label>
        <input
          id="baja-web-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          maxLength={160}
          placeholder="tu@correo.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={enviando}
          className={estilos.input}
        />
      </div>

      <div className={estilos.campo}>
        <label htmlFor="baja-web-telefono" className={estilos.etiqueta}>
          Teléfono asociado <span className={estilos.opcional}>(opcional)</span>
        </label>
        <input
          id="baja-web-telefono"
          name="telefono"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          maxLength={20}
          placeholder={TELEFONO_PLACEHOLDER}
          value={telefono}
          onChange={(e) => setTelefono(editarTelefono(telefono, e.target.value))}
          disabled={enviando}
          className={estilos.input}
          aria-describedby="baja-web-telefono-ayuda"
        />
        <span id="baja-web-telefono-ayuda" className={estilos.ayudaCampo}>
          Nos ayuda a confirmar que la cuenta es tuya más rápido.
        </span>
      </div>

      <fieldset className={estilos.grupoMotivo} disabled={enviando}>
        <legend className={estilos.leyendaMotivo}>
          Motivo <span className={estilos.opcional}>(opcional)</span>
        </legend>
        <div className={estilos.pills}>
          {MOTIVOS.map((opcion) => {
            const activa = motivo === opcion;
            return (
              <label key={opcion} className={`${estilos.pill} ${activa ? estilos.pillActiva : ""}`}>
                <input
                  type="radio"
                  name="motivo-baja-web"
                  value={opcion}
                  checked={activa}
                  onChange={() => setMotivo(opcion)}
                  className={estilos.pillInput}
                />
                {opcion}
              </label>
            );
          })}
        </div>

        {motivo === "Otro" && (
          <div className={estilos.campo}>
            <label htmlFor="baja-web-motivo-detalle" className={estilos.etiqueta}>
              Cuéntanos brevemente <span className={estilos.opcional}>(opcional)</span>
            </label>
            <textarea
              id="baja-web-motivo-detalle"
              name="motivoDetalle"
              rows={3}
              maxLength={300}
              placeholder="Ej. ya no viajo con frecuencia..."
              value={motivoDetalle}
              onChange={(e) => setMotivoDetalle(e.target.value)}
              disabled={enviando}
              className={estilos.textarea}
            />
            <span className={estilos.contadorChars}>{motivoDetalle.length}/300</span>
          </div>
        )}
      </fieldset>

      {error && (
        <div role="alert" className={estilos.error}>
          <WarningCircle weight="fill" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className={estilos.pieFormulario}>
        <button
          type="submit"
          disabled={enviando}
          aria-busy={enviando || undefined}
          className="s-boton s-boton--tinta"
        >
          <PaperPlaneTilt aria-hidden="true" />
          {enviando ? "Enviando solicitud…" : "Solicitar eliminación de cuenta"}
        </button>
        <span className={estilos.notaSla}>Recibirás un folio de confirmación y respuesta en máximo 5 días hábiles.</span>
      </div>
    </form>
  );
}
