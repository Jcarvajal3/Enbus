"use client";

// ─── Paso 3 (invitados): crea tu cuenta o ingresa antes de pagar ─────────────
// Aparece justo antes del pago cuando quien compra aún no tiene sesión, tras haber elegido sus
// asientos y llenado los datos de quienes viajan. Prellena nombre y cédula con el primer pasajero
// (plegado en una línea con "Cambiar", igual que fecha y monto en `PagoPasajero`) para pedir solo
// correo, teléfono y contraseña, o continuar en un toque con Google. El botón principal siempre
// vive en la `BarraFlujo` de la página (`onBarra`) para mantener un único botón amarillo por vista.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { BuildingsIcon, EnvelopeSimpleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Campo, CedulaField, TelefonoField } from "@/components/campos";
import { IconTile } from "@/components/icon-tile";
import { SegmentedControl } from "@/components/segmented-control";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { BotonGoogle } from "@/components/pasajero/auth/boton-google";
import { correoValido, CORREO_ERROR, urlCallback } from "@/components/pasajero/auth/utils";
import authEstilos from "@/components/pasajero/auth/auth.module.css";
import { PerfilCompleto } from "@/components/pasajero/perfil-completo";
import type { DatosPasajero } from "@/components/boletos/venta/tipos";
import { humanizeError, MSG } from "@/lib/errores";
import { RUTAS_PASAJERO, urlComprarBoleto } from "@/lib/pasajero/rutas";
import { RUTAS_LEGALES } from "@/lib/sitio/urls";
import { createClient } from "@/lib/supabase/client";
import {
  CEDULA_ERROR,
  cedulaParaGuardar,
  cedulaValida,
  CLAVE_AYUDA,
  CLAVE_ERROR,
  CLAVE_MINIMO,
  formatCedula,
  LETRAS_PASAJERO,
  telefonoParaGuardar,
  telefonoValido,
  TELEFONO_ERROR,
} from "@/lib/ve";

export const ID_FORM_CREAR_CUENTA = "compra-cuenta-crear";
export const ID_FORM_INGRESAR_CUENTA = "compra-cuenta-ingresar";
export const ID_FORM_PERFIL_CUENTA = "compra-cuenta-perfil";

export type ModoCuenta = "crear" | "ingresar";

/** Qué botón debe dibujar la `BarraFlujo` en el paso de cuenta. */
export interface EstadoBarraCuenta {
  modo: "submit" | "accion";
  idForm?: string;
  etiqueta: string;
  etiquetaCargando?: string;
  flecha?: boolean;
  cargando: boolean;
  deshabilitado: boolean;
  onClick?: () => void;
}

export interface CompradorParcial {
  nombre: string;
  cedula: string | null;
  telefono: string | null;
  perfilCompleto: boolean;
}

type CamposCrear = "nombre" | "correo" | "cedula" | "telefono" | "clave" | "confirmacion" | "terminos";
type ErroresCrear = Partial<Record<CamposCrear, string>>;
type ErrorAuth = { titulo: string; detalle: string; ofrecerIngresar?: boolean };

const NOMBRE_ERROR = "Escribe tu nombre y apellido.";
const limpiar = (v: string) => v.trim().replace(/\s+/g, " ");

const OPCIONES_MODO: { valor: ModoCuenta; etiqueta: string }[] = [
  { valor: "crear", etiqueta: "Crear cuenta" },
  { valor: "ingresar", etiqueta: "Ya tengo cuenta" },
];

export function PasoCuenta({
  viajeId,
  asientos,
  primerPasajero,
  comprador,
  cuentaPanel,
  modo,
  onModoChange,
  bloqueado,
  errorExterno,
  onAutenticado,
  onPerfilListo,
  onSalirCuentaPanel,
  onAntesGoogle,
  onPermitirSalida,
  onBarra,
}: {
  viajeId: string;
  asientos: string[];
  primerPasajero: DatosPasajero | null;
  /** Non-null cuando la persona ya inició sesión (p. ej. con Google) y solo le falta completar perfil. */
  comprador: CompradorParcial | null;
  /** Non-null cuando la persona entró con una cuenta del panel de cooperativas/admin. */
  cuentaPanel: { correo: string | null } | null;
  modo: ModoCuenta;
  onModoChange: (modo: ModoCuenta) => void;
  /** El padre está reservando los asientos o cargando métodos tras autenticar. */
  bloqueado: boolean;
  /** Error de reserva o carga tras autenticar. */
  errorExterno: string | null;
  /** Llamado justo tras `signUp` (con sesión) o `signInWithPassword` exitoso. */
  onAutenticado: () => Promise<void>;
  /** Llamado cuando `PerfilCompleto` guarda cédula y teléfono con éxito. */
  onPerfilListo: () => void;
  /** Cierra la sesión de staff en este navegador sin perder la selección de asientos y pasajeros. */
  onSalirCuentaPanel: () => Promise<void>;
  /** Guarda el borrador y permite navegar fuera antes de salir hacia Google OAuth. */
  onAntesGoogle: () => void;
  /** Permite navegar fuera sin diálogo (p. ej. al pulsar "Ir a mi panel"). */
  onPermitirSalida: () => void;
  /** Informa a la página qué acción dibujar en su `BarraFlujo`. */
  onBarra: (estado: EstadoBarraCuenta) => void;
}) {
  const nombrePrefill = limpiar(primerPasajero?.nombre ?? "");
  const cedulaPrefill = (primerPasajero?.cedula ?? "").trim();
  const titularPrefillValido = nombrePrefill.length >= 3 && nombrePrefill.includes(" ") && cedulaValida(cedulaPrefill);

  const [nombre, setNombre] = useState(nombrePrefill);
  const [cedula, setCedula] = useState(cedulaPrefill);
  const [editarTitular, setEditarTitular] = useState(!titularPrefillValido);
  const [correo, setCorreo] = useState("");
  const [telefono, setTelefono] = useState("");
  const [clave, setClave] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [terminos, setTerminos] = useState(false);

  const [erroresCrear, setErroresCrear] = useState<ErroresCrear>({});
  const [errorCorreoIngresar, setErrorCorreoIngresar] = useState<string | null>(null);
  const [errorClaveIngresar, setErrorClaveIngresar] = useState<string | null>(null);
  const [errorAuth, setErrorAuth] = useState<ErrorAuth | null>(null);
  const [cargandoAuth, setCargandoAuth] = useState(false);
  const [guardandoPerfil, setGuardandoPerfil] = useState(false);
  const [enviadoA, setEnviadoA] = useState<string | null>(null);
  const [saliendoPanel, setSaliendoPanel] = useState(false);

  const ocupado = cargandoAuth || bloqueado || guardandoPerfil || saliendoPanel;
  const nextUrl = urlComprarBoleto(viajeId, "cuenta", { asientos });

  const cambiarModo = useCallback(
    (siguiente: ModoCuenta) => {
      if (ocupado) return;
      setErrorAuth(null);
      setErrorCorreoIngresar(null);
      setErrorClaveIngresar(null);
      setErroresCrear({});
      setEnviadoA(null);
      onModoChange(siguiente);
    },
    [ocupado, onModoChange]
  );

  const confirmarCorreoEIngresar = useCallback(() => {
    setEnviadoA(null);
    setErrorAuth(null);
    setClave("");
    onModoChange("ingresar");
  }, [onModoChange]);

  const salirPanel = useCallback(async () => {
    if (saliendoPanel) return;
    setSaliendoPanel(true);
    try {
      await onSalirCuentaPanel();
      setErrorAuth(null);
      setClave("");
    } finally {
      setSaliendoPanel(false);
    }
  }, [saliendoPanel, onSalirCuentaPanel]);

  // ── Sincroniza la acción principal con `BarraFlujo` ───────────────────────
  const onBarraRef = useRef(onBarra);
  const accionConfirmadoRef = useRef(confirmarCorreoEIngresar);
  const accionSalirPanelRef = useRef(salirPanel);
  useEffect(() => {
    onBarraRef.current = onBarra;
    accionConfirmadoRef.current = confirmarCorreoEIngresar;
    accionSalirPanelRef.current = salirPanel;
  });

  const estadoVista = cuentaPanel
    ? "panel"
    : comprador && !comprador.perfilCompleto
      ? "perfil"
      : enviadoA
        ? "confirmar_correo"
        : modo;

  useEffect(() => {
    if (estadoVista === "panel") {
      onBarraRef.current({
        modo: "accion",
        etiqueta: "Cambiar a cuenta de pasajero",
        etiquetaCargando: "Cerrando sesión…",
        cargando: saliendoPanel,
        deshabilitado: saliendoPanel,
        onClick: () => void accionSalirPanelRef.current(),
      });
      return;
    }
    if (estadoVista === "perfil") {
      onBarraRef.current({
        modo: "submit",
        idForm: ID_FORM_PERFIL_CUENTA,
        etiqueta: "Guardar y continuar",
        etiquetaCargando: bloqueado ? "Apartando asientos…" : "Guardando…",
        flecha: true,
        cargando: guardandoPerfil || bloqueado,
        deshabilitado: guardandoPerfil || bloqueado,
      });
      return;
    }
    if (estadoVista === "confirmar_correo") {
      onBarraRef.current({
        modo: "accion",
        etiqueta: "Ya confirmé, ingresar",
        cargando: false,
        deshabilitado: false,
        onClick: () => accionConfirmadoRef.current(),
      });
      return;
    }
    if (estadoVista === "ingresar") {
      onBarraRef.current({
        modo: "submit",
        idForm: ID_FORM_INGRESAR_CUENTA,
        etiqueta: "Entrar y continuar",
        etiquetaCargando: cargandoAuth ? "Entrando…" : "Apartando asientos…",
        flecha: true,
        cargando: cargandoAuth || bloqueado,
        deshabilitado: cargandoAuth || bloqueado,
      });
      return;
    }
    onBarraRef.current({
      modo: "submit",
      idForm: ID_FORM_CREAR_CUENTA,
      etiqueta: "Crear cuenta y continuar",
      etiquetaCargando: cargandoAuth ? "Creando tu cuenta…" : "Apartando asientos…",
      flecha: true,
      cargando: cargandoAuth || bloqueado,
      deshabilitado: cargandoAuth || bloqueado,
    });
  }, [estadoVista, cargandoAuth, bloqueado, guardandoPerfil, saliendoPanel]);

  // ── Acciones de registro e ingreso ────────────────────────────────────────
  const quitarError = (campo: CamposCrear) => setErroresCrear((p) => ({ ...p, [campo]: undefined }));

  const validarCrear = (): ErroresCrear => {
    const faltas: ErroresCrear = {};
    const n = limpiar(nombre);
    if (n.length < 3 || !n.includes(" ")) faltas.nombre = NOMBRE_ERROR;
    if (!correoValido(correo)) faltas.correo = CORREO_ERROR;
    if (!cedulaValida(cedula)) faltas.cedula = CEDULA_ERROR;
    if (!telefonoValido(telefono)) faltas.telefono = TELEFONO_ERROR;
    if (clave.length < CLAVE_MINIMO) faltas.clave = CLAVE_ERROR;
    else if (clave !== confirmacion) faltas.confirmacion = "Las contraseñas no coinciden.";
    if (!terminos) faltas.terminos = "Acepta los términos y la política de privacidad para continuar.";
    return faltas;
  };

  const enviarCrear = async (e: FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    setErrorAuth(null);
    const faltas = validarCrear();
    setErroresCrear(faltas);
    if (Object.keys(faltas).length > 0) {
      if (faltas.nombre || faltas.cedula) setEditarTitular(true);
      const orden: { campo: CamposCrear; id: string }[] = [
        { campo: "nombre", id: "compra-crear-nombre" },
        { campo: "cedula", id: "compra-crear-cedula" },
        { campo: "correo", id: "compra-crear-correo" },
        { campo: "telefono", id: "compra-crear-telefono" },
        { campo: "clave", id: "compra-crear-clave" },
        { campo: "confirmacion", id: "compra-crear-confirmacion" },
        { campo: "terminos", id: "compra-crear-terminos" },
      ];
      const primero = orden.find((x) => faltas[x.campo]);
      if (primero) {
        window.requestAnimationFrame(() => document.getElementById(primero.id)?.focus());
      }
      return;
    }

    const email = correo.trim();
    setCargandoAuth(true);
    try {
      const { data, error: authError } = await createClient().auth.signUp({
        email,
        password: clave,
        options: {
          emailRedirectTo: urlCallback(nextUrl),
          data: {
            nombre_completo: limpiar(nombre),
            telefono: telefonoParaGuardar(telefono),
            cedula_rif: cedulaParaGuardar(cedula),
          },
        },
      });
      if (authError) throw authError;

      // Supabase no delata los correos ya registrados: devuelve un usuario sin identidades.
      if (data.user && data.user.identities?.length === 0) {
        setErrorAuth({
          titulo: "Ya hay una cuenta con este correo",
          detalle: "Ingresa con tu contraseña para continuar con tu compra.",
          ofrecerIngresar: true,
        });
        setCargandoAuth(false);
        return;
      }

      if (data.session) {
        setCargandoAuth(false);
        await onAutenticado();
        return;
      }

      // Confirmación de correo activa: guardamos borrador antes de mostrar el aviso.
      onAntesGoogle();
      setEnviadoA(email);
      setCargandoAuth(false);
    } catch (err) {
      setErrorAuth({
        titulo: "No pudimos crear tu cuenta",
        detalle: humanizeError(err, { accion: "crear tu cuenta", email }),
      });
      setCargandoAuth(false);
    }
  };

  const enviarIngresar = async (e: FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    setErrorAuth(null);
    const email = correo.trim();
    if (!correoValido(email)) {
      setErrorCorreoIngresar(CORREO_ERROR);
      document.getElementById("compra-ingresar-correo")?.focus();
      return;
    }
    if (!clave) {
      setErrorClaveIngresar("Escribe tu contraseña para entrar.");
      document.getElementById("compra-ingresar-clave")?.focus();
      return;
    }
    setErrorCorreoIngresar(null);
    setErrorClaveIngresar(null);
    setCargandoAuth(true);
    try {
      const { error: authError } = await createClient().auth.signInWithPassword({ email, password: clave });
      if (authError) {
        const texto = humanizeError(authError, { accion: "iniciar sesión", email });
        setErrorAuth(
          texto === MSG.credenciales
            ? { titulo: "Correo o contraseña incorrectos", detalle: "Revisa los datos o recupera tu contraseña." }
            : { titulo: "No pudiste entrar", detalle: texto }
        );
        setCargandoAuth(false);
        return;
      }
      setCargandoAuth(false);
      await onAutenticado();
    } catch (err) {
      setErrorAuth({ titulo: "No pudiste entrar", detalle: humanizeError(err, "iniciar sesión") });
      setCargandoAuth(false);
    }
  };

  // ── Vistas especiales ─────────────────────────────────────────────────────
  if (cuentaPanel) {
    return (
      <Card className="items-center gap-4 p-6 text-center">
        <IconTile icon={BuildingsIcon} tone="warning" size="lg" />
        <div className="flex flex-col gap-1.5">
          <h2 className="text-[20px] font-semibold tracking-tight text-foreground">Esta cuenta no es de pasajero</h2>
          <p className="max-w-md text-[15px] text-muted-foreground">
            {cuentaPanel.correo ? (
              <>
                Entraste con <strong className="font-semibold text-foreground">{cuentaPanel.correo}</strong>, una cuenta
                del panel. Cambia a una cuenta de pasajero para seguir con tus asientos.
              </>
            ) : (
              "Entraste con una cuenta del panel. Cambia a una cuenta de pasajero para seguir con tus asientos."
            )}
          </p>
        </div>
        <Link
          href={RUTAS_PASAJERO.ingresar}
          onClick={onPermitirSalida}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          Ir a mi panel
        </Link>
      </Card>
    );
  }

  if (comprador && !comprador.perfilCompleto) {
    const cedulaSugerida = comprador.cedula ?? (cedulaValida(cedulaPrefill) ? cedulaPrefill : null);
    return (
      <div className="flex flex-col gap-4">
        {errorExterno && (
          <Alert variant="destructive" aria-live="polite">
            <WarningCircleIcon weight="fill" aria-hidden />
            <AlertTitle>No pudimos continuar</AlertTitle>
            <AlertDescription>{errorExterno}</AlertDescription>
          </Alert>
        )}
        <Card className="p-5 py-5" role="region" aria-label="Completa tus datos para apartar los asientos">
          <PerfilCompleto
            idForm={ID_FORM_PERFIL_CUENTA}
            ocultarBoton
            onPendienteChange={setGuardandoPerfil}
            bloqueado={bloqueado}
            cedulaInicial={cedulaSugerida}
            telefonoInicial={comprador.telefono}
            onListo={onPerfilListo}
          />
        </Card>
      </div>
    );
  }

  if (enviadoA) {
    return (
      <Card className="items-center gap-4 p-6 text-center" role="status">
        <IconTile icon={EnvelopeSimpleIcon} tone="brand" size="lg" />
        <div className="flex flex-col gap-1.5">
          <h2 className="text-[20px] font-semibold tracking-tight text-foreground">Revisa tu correo</h2>
          <p className="max-w-md text-[15px] text-muted-foreground">
            Te enviamos un enlace a <strong className="break-all font-semibold text-foreground">{enviadoA}</strong>.
            Ábrelo para confirmar tu cuenta y seguir al pago.
          </p>
          <p className="text-[13px] text-muted-foreground">
            Si no lo ves, revisa correo no deseado. Tus asientos se apartan al confirmar.
          </p>
        </div>
      </Card>
    );
  }

  // ── Vista principal: Crear cuenta / Ya tengo cuenta ───────────────────────
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[15px] text-muted-foreground">
        Guardamos tus boletos y el código QR para abordar en tu cuenta.
      </p>

      <SegmentedControl
        value={modo}
        onChange={cambiarModo}
        opciones={OPCIONES_MODO}
        etiqueta="Acceso a tu cuenta"
        bloque
      />

      <Card className="gap-5 p-5 py-5">
        <div aria-live="polite">
          {(errorAuth || errorExterno) && (
            <Alert variant="destructive">
              <WarningCircleIcon weight="fill" aria-hidden />
              <AlertTitle>{errorAuth?.titulo ?? "No pudimos continuar"}</AlertTitle>
              <AlertDescription className="flex flex-col items-start gap-2">
                <span>{errorAuth?.detalle ?? errorExterno}</span>
                {errorAuth?.ofrecerIngresar && (
                  <Button type="button" variant="outline" size="sm" onClick={() => cambiarModo("ingresar")}>
                    Ingresar con este correo
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
        </div>

        <BotonGoogle
          next={nextUrl}
          disabled={ocupado}
          separador="abajo"
          textoSeparador="o con tu correo"
          texto={modo === "crear" ? "Registrarme con Google" : "Continuar con Google"}
          onAntes={onAntesGoogle}
          onError={() =>
            setErrorAuth({
              titulo: "No pudiste entrar con Google",
              detalle:
                modo === "crear"
                  ? "Intenta de nuevo o crea tu cuenta con tu correo."
                  : "Intenta de nuevo o entra con tu correo y contraseña.",
            })
          }
        />

        {modo === "crear" ? (
          <form id={ID_FORM_CREAR_CUENTA} onSubmit={enviarCrear} noValidate className="flex flex-col gap-5">
            <FieldGroup className="gap-5">
              {!editarTitular ? (
                <div className="flex items-center justify-between gap-3 rounded-md bg-surface py-2.5 pr-2 pl-4">
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-muted-foreground">Titular de la cuenta</p>
                    <p className="text-[14px] font-semibold text-foreground">
                      <span className="break-words">{limpiar(nombre)}</span>
                      <span className="text-muted-foreground"> · </span>
                      <span className="whitespace-nowrap tabular-nums">{formatCedula(cedula)}</span>
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={ocupado}
                    onClick={() => setEditarTitular(true)}
                  >
                    Cambiar
                  </Button>
                </div>
              ) : (
                <>
                  <Campo
                    id="compra-crear-nombre"
                    label="Nombre y apellido"
                    placeholder="Ej. María Pérez"
                    value={nombre}
                    onChange={(v) => {
                      setNombre(v);
                      quitarError("nombre");
                    }}
                    error={erroresCrear.nombre}
                    autoComplete="name"
                    autoCapitalize="words"
                    enterKeyHint="next"
                    disabled={ocupado}
                    required
                  />
                  <CedulaField
                    id="compra-crear-cedula"
                    value={cedula}
                    onChange={(v) => {
                      setCedula(v);
                      quitarError("cedula");
                    }}
                    letras={LETRAS_PASAJERO}
                    error={erroresCrear.cedula}
                    enterKeyHint="next"
                    disabled={ocupado}
                    required
                  />
                </>
              )}

              <Campo
                id="compra-crear-correo"
                label="Correo"
                type="email"
                inputMode="email"
                placeholder="Ej. tu@correo.com"
                value={correo}
                onChange={(v) => {
                  setCorreo(v);
                  quitarError("correo");
                }}
                error={erroresCrear.correo}
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                disabled={ocupado}
                required
              />

              <TelefonoField
                id="compra-crear-telefono"
                value={telefono}
                onChange={(v) => {
                  setTelefono(v);
                  quitarError("telefono");
                }}
                error={erroresCrear.telefono}
                autoComplete="tel"
                enterKeyHint="next"
                disabled={ocupado}
                required
              />

              <Field data-invalid={erroresCrear.clave ? true : undefined}>
                <FieldLabel htmlFor="compra-crear-clave">Contraseña</FieldLabel>
                <PasswordInput
                  id="compra-crear-clave"
                  placeholder="Mínimo 8 caracteres"
                  autoComplete="new-password"
                  enterKeyHint="next"
                  required
                  aria-invalid={erroresCrear.clave ? true : undefined}
                  aria-describedby="compra-crear-clave-ayuda"
                  value={clave}
                  onChange={(e) => {
                    setClave(e.target.value);
                    quitarError("clave");
                  }}
                  disabled={ocupado}
                />
                {erroresCrear.clave ? (
                  <FieldError id="compra-crear-clave-ayuda">{erroresCrear.clave}</FieldError>
                ) : (
                  <FieldDescription id="compra-crear-clave-ayuda">{CLAVE_AYUDA}</FieldDescription>
                )}
              </Field>

              <Field data-invalid={erroresCrear.confirmacion ? true : undefined}>
                <FieldLabel htmlFor="compra-crear-confirmacion">Repite la contraseña</FieldLabel>
                <PasswordInput
                  id="compra-crear-confirmacion"
                  placeholder="Repite tu contraseña"
                  autoComplete="new-password"
                  enterKeyHint="done"
                  required
                  aria-invalid={erroresCrear.confirmacion ? true : undefined}
                  aria-describedby={erroresCrear.confirmacion ? "compra-crear-confirmacion-error" : undefined}
                  value={confirmacion}
                  onChange={(e) => {
                    setConfirmacion(e.target.value);
                    quitarError("confirmacion");
                  }}
                  disabled={ocupado}
                />
                {erroresCrear.confirmacion && (
                  <FieldError id="compra-crear-confirmacion-error">{erroresCrear.confirmacion}</FieldError>
                )}
              </Field>

              <div className="flex flex-col gap-2">
                <div className={authEstilos.terminos}>
                  <Checkbox
                    id="compra-crear-terminos"
                    checked={terminos}
                    onCheckedChange={(c) => {
                      setTerminos(c === true);
                      quitarError("terminos");
                    }}
                    aria-invalid={erroresCrear.terminos ? true : undefined}
                    aria-describedby={erroresCrear.terminos ? "compra-crear-terminos-error" : undefined}
                    disabled={ocupado}
                  />
                  <label htmlFor="compra-crear-terminos">
                    Acepto los{" "}
                    <Link href={RUTAS_LEGALES.terminos} target="_blank" className="s-enlace">
                      términos y condiciones
                    </Link>{" "}
                    y la{" "}
                    <Link href={RUTAS_LEGALES.privacidad} target="_blank" className="s-enlace">
                      política de privacidad
                    </Link>
                    .
                  </label>
                </div>
                {erroresCrear.terminos && <FieldError id="compra-crear-terminos-error">{erroresCrear.terminos}</FieldError>}
              </div>
            </FieldGroup>
          </form>
        ) : (
          <form id={ID_FORM_INGRESAR_CUENTA} onSubmit={enviarIngresar} noValidate className="flex flex-col gap-5">
            <FieldGroup className="gap-5">
              <Campo
                id="compra-ingresar-correo"
                label="Correo"
                type="email"
                inputMode="email"
                placeholder="Ej. tu@correo.com"
                value={correo}
                onChange={(v) => {
                  setCorreo(v);
                  setErrorCorreoIngresar(null);
                }}
                error={errorCorreoIngresar}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                disabled={ocupado}
                required
              />
              <Field data-invalid={errorClaveIngresar ? true : undefined}>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="compra-ingresar-clave">Contraseña</FieldLabel>
                  <Link
                    href={RUTAS_PASAJERO.recuperarClave}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="s-enlace text-sm"
                  >
                    ¿La olvidaste?
                  </Link>
                </div>
                <PasswordInput
                  id="compra-ingresar-clave"
                  placeholder="Tu contraseña"
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  aria-invalid={errorClaveIngresar ? true : undefined}
                  aria-describedby={errorClaveIngresar ? "compra-ingresar-clave-error" : undefined}
                  value={clave}
                  onChange={(e) => {
                    setClave(e.target.value);
                    setErrorClaveIngresar(null);
                  }}
                  disabled={ocupado}
                />
                {errorClaveIngresar && <FieldError id="compra-ingresar-clave-error">{errorClaveIngresar}</FieldError>}
              </Field>
            </FieldGroup>
          </form>
        )}
      </Card>
    </div>
  );
}
