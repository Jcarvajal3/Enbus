"use client";

import { useId, useState, useTransition } from "react";
import {
  BellRinging,
  CheckCircle,
  PaperPlaneTilt,
  WarningCircle,
} from "@phosphor-icons/react";
import {
  registrarDemanda,
  type VerticalDemanda,
} from "@/app/(sitio)/demanda/acciones";
import { mascaraTelefono, TELEFONO_PLACEHOLDER } from "@/lib/ve.generated";
import styles from "./formulario-demanda.module.css";

export interface FormularioDemandaProps {
  vertical: VerticalDemanda;
  origen?: string;
  destino?: string;
  fechaDeseada?: string;
  referenciaItem?: string;
  titulo?: string;
  descripcion?: string;
  compacto?: boolean;
  onExito?: () => void;
}

export function FormularioDemanda({
  vertical,
  origen,
  destino,
  fechaDeseada,
  referenciaItem,
  titulo = "Avísame cuando esté disponible",
  descripcion = "Déjanos tu WhatsApp o tu correo y te escribiremos apenas activemos esta opción.",
  compacto = false,
  onExito,
}: FormularioDemandaProps) {
  const baseId = useId();
  const [nombre, setNombre] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [fecha, setFecha] = useState(fechaDeseada ?? "");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);
  const [pendiente, iniciarTransicion] = useTransition();

  function manejarEnvio(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!whatsapp.trim() && !email.trim()) {
      setError("Déjanos tu WhatsApp o tu correo para poder avisarte.");
      return;
    }

    iniciarTransicion(async () => {
      const rutaPath = typeof window !== "undefined" ? window.location.pathname : null;
      const res = await registrarDemanda({
        vertical,
        origen: origen ?? null,
        destino: destino ?? null,
        fechaDeseada: fecha.trim() || fechaDeseada || null,
        referenciaItem: referenciaItem ?? null,
        nombre: nombre.trim() || null,
        contactoWhatsapp: whatsapp.trim() || null,
        contactoEmail: email.trim() || null,
        nota: nota.trim() || null,
        rutaPath,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setEnviado(true);
      onExito?.();
    });
  }

  if (enviado) {
    return (
      <div
        className={`${styles.tarjeta} ${compacto ? styles.tarjetaCompacta : ""}`}
        role="status"
        aria-live="polite"
      >
        <div className={styles.confirmacion}>
          <CheckCircle size={24} weight="fill" aria-hidden="true" />
          <div className={styles.confirmacionTexto}>
            <p className={styles.confirmacionTitulo}>
              ¡Listo! Te avisaremos apenas abramos esta opción
            </p>
            <p className={styles.confirmacionSub}>
              Guardamos tu solicitud sin compromiso. Te contactaremos por el medio que nos dejaste.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section
      className={`${styles.tarjeta} ${compacto ? styles.tarjetaCompacta : ""}`}
      aria-label={titulo}
    >
      <div className={styles.cabecera}>
        <span className={styles.icono} aria-hidden="true">
          <BellRinging size={20} weight="regular" />
        </span>
        <div className={styles.titulos}>
          <h3 className={styles.titulo}>{titulo}</h3>
          {descripcion ? <p className={styles.descripcion}>{descripcion}</p> : null}
        </div>
      </div>

      <form className={styles.formulario} onSubmit={manejarEnvio} noValidate>
        <div className={styles.fila}>
          <div className={styles.campo}>
            <label className={styles.etiqueta} htmlFor={`${baseId}-wa`}>
              WhatsApp
            </label>
            <input
              id={`${baseId}-wa`}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              className={styles.input}
              placeholder={TELEFONO_PLACEHOLDER}
              value={whatsapp}
              onChange={(e) => setWhatsapp(mascaraTelefono(e.target.value))}
              disabled={pendiente}
            />
          </div>

          <div className={styles.campo}>
            <label className={styles.etiqueta} htmlFor={`${baseId}-email`}>
              Correo electrónico <span className={styles.opcional}>(o WhatsApp)</span>
            </label>
            <input
              id={`${baseId}-email`}
              type="email"
              inputMode="email"
              autoComplete="email"
              className={styles.input}
              placeholder="tu@correo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={pendiente}
            />
          </div>
        </div>

        {!compacto ? (
          <>
            <div className={styles.fila}>
              <div className={styles.campo}>
                <label className={styles.etiqueta} htmlFor={`${baseId}-nombre`}>
                  Tu nombre <span className={styles.opcional}>(opcional)</span>
                </label>
                <input
                  id={`${baseId}-nombre`}
                  type="text"
                  autoComplete="name"
                  maxLength={100}
                  className={styles.input}
                  placeholder="Ej. María González"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  disabled={pendiente}
                />
              </div>

              <div className={styles.campo}>
                <label className={styles.etiqueta} htmlFor={`${baseId}-fecha`}>
                  Fecha aproximada <span className={styles.opcional}>(opcional)</span>
                </label>
                <input
                  id={`${baseId}-fecha`}
                  type="date"
                  className={styles.input}
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  disabled={pendiente}
                />
              </div>
            </div>

            <div className={styles.campo}>
              <label className={styles.etiqueta} htmlFor={`${baseId}-nota`}>
                Detalle adicional <span className={styles.opcional}>(opcional)</span>
              </label>
              <textarea
                id={`${baseId}-nota`}
                maxLength={300}
                className={styles.textarea}
                placeholder="Cantidad de personas, horario preferido o cualquier detalle útil"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                disabled={pendiente}
              />
            </div>
          </>
        ) : null}

        {error ? (
          <div className={styles.alertaError} role="alert">
            <WarningCircle size={18} weight="fill" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className={styles.pie}>
          <span className={styles.ayuda}>Solo te escribiremos sobre esta solicitud.</span>
          <button type="submit" className={styles.boton} disabled={pendiente}>
            <PaperPlaneTilt size={18} weight="bold" aria-hidden="true" />
            {pendiente ? "Guardando..." : "Avisarme"}
          </button>
        </div>
      </form>
    </section>
  );
}
