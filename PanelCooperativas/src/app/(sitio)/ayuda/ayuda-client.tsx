"use client";

import Link from "next/link";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CaretDown,
  Check,
  CheckCircle,
  Copy,
  CreditCard,
  EnvelopeSimple,
  MagnifyingGlass,
  Package,
  QrCode,
  Receipt,
  ShieldCheck,
  Ticket,
  Trash,
  UserGear,
  WhatsappLogo,
  X,
} from "@phosphor-icons/react";

import { RUTAS_PASAJERO } from "@/lib/pasajero/rutas";
import { RUTAS_LEGALES } from "@/lib/sitio/urls";
import {
  enviarSoporteWeb,
  type CampoSoporte,
  type CategoriaSoporte,
} from "./acciones";
import estilos from "./ayuda.module.css";

interface EnlaceGuia {
  href: string;
  texto: string;
}

interface PreguntaGuia {
  id: string;
  pregunta: string;
  respuesta: string;
}

interface TemaGuia {
  id: string;
  titulo: string;
  tonoIcono: "cielo" | "sol" | "coral" | "ok";
  preguntas: PreguntaGuia[];
  enlaces?: EnlaceGuia[];
}

const TEMAS_GUIA: readonly TemaGuia[] = [
  {
    id: "pasajes-bcv",
    titulo: "Pasajes y tasa BCV",
    tonoIcono: "cielo",
    preguntas: [
      {
        id: "precio-bcv",
        pregunta: "¿Cómo se calcula el precio en bolívares?",
        respuesta:
          "Todos los viajes muestran el monto referencial en dólares y su equivalente en bolívares calculado con la tasa oficial del BCV vigente del día. Antes de pagar ves el monto exacto que debes transferir.",
      },
      {
        id: "retencion-30m",
        pregunta: "¿Cuánto tiempo se reservan mis asientos mientras pago?",
        respuesta:
          "Cuando seleccionas tus asientos quedan retenidos por 30 minutos para que hagas el Pago Móvil y subas la referencia. Si ese tiempo se vence sin reportar el pago, los puestos vuelven a quedar disponibles automáticamente.",
      },
      {
        id: "elegir-puesto",
        pregunta: "¿Puedo escoger el puesto exacto en el bus?",
        respuesta:
          "Sí. Antes de confirmar ves el mapa real de asientos de la unidad, incluidos ambos pisos cuando aplica, y puedes elegir los puestos disponibles para cada pasajero.",
      },
    ],
  },
  {
    id: "pago-movil",
    titulo: "Pago Móvil y verificación",
    tonoIcono: "sol",
    preguntas: [
      {
        id: "pago-directo",
        pregunta: "¿A quién le hago el Pago Móvil?",
        respuesta:
          "El pago va directo a la cuenta Pago Móvil de la cooperativa que opera tu viaje o paquete. EnBus te muestra sus datos verificados (banco, cédula o RIF y teléfono) junto al monto exacto en Bs.",
      },
      {
        id: "reportar-referencia",
        pregunta: "¿Cómo reporto mi pago y cuánto tarda la verificación?",
        respuesta:
          "Después de hacer la transferencia, escribe el número de referencia y adjunta la captura del comprobante en el mismo paso. La taquilla de la cooperativa suele validar el pago en pocos minutos y tu boleto se activa apenas lo aprueban.",
      },
      {
        id: "pago-rechazado",
        pregunta: "¿Qué hago si mi reporte fue rechazado o hubo un error?",
        respuesta:
          "Si el monto o la referencia no coincidieron verás el motivo indicado por la taquilla en tu reserva. Si ya transferiste y necesitas revisión, escríbenos abajo indicando el código de tu reserva y la referencia bancaria.",
      },
    ],
  },
  {
    id: "asientos-qr",
    titulo: "Asientos y boleto QR",
    tonoIcono: "cielo",
    preguntas: [
      {
        id: "qr-sin-senal",
        pregunta: "¿Cómo muestro mi boleto si no hay señal en el terminal?",
        respuesta:
          "Apenas se aprueba el pago puedes abrir tu boleto en Mis boletos y descargarlo o guardar una captura con el código QR visible. Así el taquillero o conductor puede escanearlo sin depender de internet en el andén.",
      },
      {
        id: "documentos-abordaje",
        pregunta: "¿Qué debo llevar para abordar el bus?",
        respuesta:
          "Lleva tu cédula de identidad original (o pasaporte si aplica) y tu boleto QR en el teléfono o impreso. Te recomendamos llegar al terminal al menos 30 minutos antes de la hora de salida.",
      },
    ],
    enlaces: [{ href: RUTAS_PASAJERO.misBoletos, texto: "Ir a Mis boletos" }],
  },
  {
    id: "encomiendas-pin",
    titulo: "Encomiendas y PIN de retiro",
    tonoIcono: "coral",
    preguntas: [
      {
        id: "cotizar-enviar",
        pregunta: "¿Cómo cotizo y registro una encomienda?",
        respuesta:
          "En la sección Encomiendas eliges ciudad de origen, destino y peso estimado para comparar cooperativas y tarifas en USD y Bs. Luego completas los datos de quien envía y recibe antes de entregar el paquete en taquilla.",
      },
      {
        id: "rastrear-codigo",
        pregunta: "¿Cómo rastreo mi envío?",
        respuesta:
          "Cada envío recibe un código de seguimiento (como EB-AAMMDD-NNNNN). Puedes introducirlo en el rastreador de la portada para ver el estado actualizado y el historial de movimientos.",
      },
      {
        id: "pin-retiro",
        pregunta: "¿Para qué sirve el PIN de retiro de 4 dígitos?",
        respuesta:
          "El PIN protege tu paquete al momento de la entrega en destino. Compártelo únicamente con la persona autorizada para retirarlo junto con su cédula de identidad.",
      },
    ],
    enlaces: [
      { href: RUTAS_PASAJERO.enviar, texto: "Enviar encomienda" },
      { href: "/#rastrear", texto: "Rastrear envío" },
    ],
  },
  {
    id: "cancelaciones",
    titulo: "Cancelaciones y reembolsos",
    tonoIcono: "ok",
    preguntas: [
      {
        id: "porcentaje-reembolso",
        pregunta: "¿Cuánto me devuelven si cancelo un boleto?",
        respuesta:
          "Si cancelas antes de la salida del viaje recibes la devolución del 95% del monto pagado (se retiene 5% por gestión operativa). Si la cooperativa cancela la salida, la devolución es del 100%.",
      },
      {
        id: "plazo-reembolso",
        pregunta: "¿En cuánto tiempo llega el reembolso?",
        respuesta:
          "Una vez confirmada la cancelación, el reintegro se procesa hacia los datos de Pago Móvil que nos indiques en un plazo estimado de 1 a 2 días hábiles.",
      },
    ],
  },
  {
    id: "cuenta-privacidad",
    titulo: "Mi cuenta y privacidad",
    tonoIcono: "cielo",
    preguntas: [
      {
        id: "actualizar-datos",
        pregunta: "¿Dónde cambio mi cédula, teléfono o contraseña?",
        respuesta:
          "Puedes actualizar tus datos personales y credenciales en cualquier momento desde la sección Configuración de tu cuenta.",
      },
      {
        id: "eliminar-cuenta-privacidad",
        pregunta: "¿Cómo elimino mi cuenta o consulto los términos?",
        respuesta:
          "Tienes un enlace directo para solicitar la eliminación de tu cuenta (siempre que no tengas viajes o envíos activos) y para revisar nuestros términos y política de privacidad.",
      },
    ],
    enlaces: [
      { href: RUTAS_PASAJERO.configuracion, texto: "Configuración" },
      { href: RUTAS_LEGALES.eliminarCuenta, texto: "Eliminar cuenta" },
      { href: RUTAS_LEGALES.terminos, texto: "Términos" },
      { href: RUTAS_LEGALES.privacidad, texto: "Privacidad" },
    ],
  },
];

const OPCIONES_CATEGORIA: readonly { valor: CategoriaSoporte; etiqueta: string }[] = [
  { valor: "PAGO", etiqueta: "Pago Móvil" },
  { valor: "BOLETO", etiqueta: "Boleto / Viaje" },
  { valor: "ENCOMIENDA", etiqueta: "Encomienda" },
  { valor: "PAQUETE", etiqueta: "Paquete turístico" },
  { valor: "CUENTA", etiqueta: "Mi cuenta" },
  { valor: "OTRO", etiqueta: "Otra consulta" },
];

function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function IconoTema({ id }: { id: string }) {
  switch (id) {
    case "pasajes-bcv":
      return <Ticket weight="regular" aria-hidden />;
    case "pago-movil":
      return <CreditCard weight="regular" aria-hidden />;
    case "asientos-qr":
      return <QrCode weight="regular" aria-hidden />;
    case "encomiendas-pin":
      return <Package weight="regular" aria-hidden />;
    case "cancelaciones":
      return <Receipt weight="regular" aria-hidden />;
    default:
      return <ShieldCheck weight="regular" aria-hidden />;
  }
}

function claseIcono(tono: TemaGuia["tonoIcono"]): string {
  if (tono === "sol") return "s-icono s-icono--sol";
  if (tono === "coral") return "s-icono s-icono--coral";
  if (tono === "ok") return "s-icono s-icono--ok";
  return "s-icono";
}

export interface AyudaClientProps {
  categoriaInicial: CategoriaSoporte;
  codigoInicial: string;
  rutaOrigen: string;
  pasajero: {
    nombre: string;
    contacto: string;
  } | null;
  whatsappHref: string | null;
  correo: string | null;
}

export function AyudaClient({
  categoriaInicial,
  codigoInicial,
  rutaOrigen,
  pasajero,
  whatsappHref,
  correo,
}: AyudaClientProps) {
  const [busqueda, setBusqueda] = useState("");
  const [temaActivo, setTemaActivo] = useState<string>("todos");

  // Estado del formulario de ticket
  const [categoria, setCategoria] = useState<CategoriaSoporte>(categoriaInicial);
  const [referenciaCodigo, setReferenciaCodigo] = useState(codigoInicial);
  const [nombre, setNombre] = useState(pasajero?.nombre ?? "");
  const [contacto, setContacto] = useState(pasajero?.contacto ?? "");
  const [mensaje, setMensaje] = useState("");
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [campoError, setCampoError] = useState<CampoSoporte | null>(null);
  const [folioEnviado, setFolioEnviado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pendiente, iniciarTransicion] = useTransition();

  const temasFiltrados = useMemo(() => {
    const q = normalizarTexto(busqueda.trim());
    return TEMAS_GUIA.filter((tema) => temaActivo === "todos" || tema.id === temaActivo)
      .map((tema) => {
        if (!q) return tema;
        const tituloCoincide = normalizarTexto(tema.titulo).includes(q);
        if (tituloCoincide) return tema;
        const preguntas = tema.preguntas.filter(
          (p) =>
            normalizarTexto(p.pregunta).includes(q) || normalizarTexto(p.respuesta).includes(q)
        );
        return { ...tema, preguntas };
      })
      .filter((tema) => tema.preguntas.length > 0);
  }, [busqueda, temaActivo]);

  const alEnviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorGeneral(null);
    setCampoError(null);

    if (nombre.trim().length < 2) {
      setCampoError("nombre");
      setErrorGeneral("Escribe tu nombre (al menos 2 caracteres).");
      return;
    }
    if (contacto.trim().length < 5) {
      setCampoError("contacto");
      setErrorGeneral("Indícanos un WhatsApp o correo donde responderte.");
      return;
    }
    if (mensaje.trim().length < 10) {
      setCampoError("mensaje");
      setErrorGeneral("Cuéntanos brevemente qué ocurrió (al menos 10 caracteres).");
      return;
    }

    iniciarTransicion(async () => {
      const res = await enviarSoporteWeb({
        categoria,
        referenciaCodigo,
        nombre,
        contacto,
        mensaje,
        rutaOrigen,
      });

      if (!res.ok) {
        setCampoError(res.campo ?? null);
        setErrorGeneral(res.error);
        return;
      }

      setFolioEnviado(res.folio);
      setMensaje("");
      setCopiado(false);
    });
  };

  const copiarFolio = async () => {
    if (!folioEnviado) return;
    try {
      await navigator.clipboard.writeText(folioEnviado);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      // Silencioso si el navegador no concede portapapeles.
    }
  };

  const reiniciarFormulario = () => {
    setFolioEnviado(null);
    setErrorGeneral(null);
    setCampoError(null);
    setCopiado(false);
  };

  return (
    <div className={`s-marco ${estilos.pagina}`}>
      <header className={estilos.cabecera}>
        <span className={estilos.etiqueta}>Centro de ayuda</span>
        <h1>¿En qué te podemos ayudar?</h1>
        <p className={estilos.bajada}>
          Encuentra respuestas rápidas sobre pasajes, tasa BCV, Pago Móvil, boletos QR y encomiendas, o envíanos tu caso directo al equipo de soporte.
        </p>

        <div className={estilos.buscadorFila}>
          <div className={estilos.buscador}>
            <MagnifyingGlass className={estilos.buscadorIcono} weight="regular" aria-hidden />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Busca por tema: BCV, Pago Móvil, QR, PIN, reembolso..."
              aria-label="Buscar en las guías de ayuda"
              className={estilos.buscadorInput}
            />
            {busqueda && (
              <button
                type="button"
                className={estilos.limpiar}
                onClick={() => setBusqueda("")}
                aria-label="Limpiar búsqueda"
              >
                <X size={16} weight="bold" aria-hidden />
              </button>
            )}
          </div>
          <a href="#formulario-soporte" className="s-boton s-boton--tinta">
            Escribir a soporte
          </a>
        </div>

        <div className={estilos.filtros} role="group" aria-label="Filtrar guías por tema">
          <button
            type="button"
            className={estilos.filtroBtn}
            aria-pressed={temaActivo === "todos"}
            onClick={() => setTemaActivo("todos")}
          >
            Todos los temas
          </button>
          {TEMAS_GUIA.map((tema) => (
            <button
              key={tema.id}
              type="button"
              className={estilos.filtroBtn}
              aria-pressed={temaActivo === tema.id}
              onClick={() => setTemaActivo(tema.id)}
            >
              {tema.titulo}
            </button>
          ))}
        </div>
      </header>

      <section aria-label="Guías prácticas" className={estilos.seccionGuias}>
        {temasFiltrados.length === 0 ? (
          <div className={estilos.sinResultados}>
            <h3>No encontramos guías para «{busqueda.trim()}»</h3>
            <p>
              Prueba con otras palabras (como «Pago Móvil», «BCV», «QR» o «reembolso») o cuéntanos tu caso en el formulario de soporte.
            </p>
            <div className={estilos.sinResultadosAcciones}>
              <button
                type="button"
                className="s-boton s-boton--claro"
                onClick={() => {
                  setBusqueda("");
                  setTemaActivo("todos");
                }}
              >
                Ver todas las guías
              </button>
              <a href="#formulario-soporte" className="s-boton s-boton--sol">
                Enviar consulta
              </a>
            </div>
          </div>
        ) : (
          <div className={estilos.rejillaGuias}>
            {temasFiltrados.map((tema) => (
              <article key={tema.id} className={estilos.temaTarjeta}>
                <div className={estilos.temaCabeza}>
                  <span className={claseIcono(tema.tonoIcono)}>
                    <IconoTema id={tema.id} />
                  </span>
                  <h2>{tema.titulo}</h2>
                </div>

                <div className={estilos.listaPreguntas}>
                  {tema.preguntas.map((item, idx) => (
                    <details
                      key={item.id}
                      className={estilos.pregunta}
                      open={Boolean(busqueda.trim()) || (temaActivo !== "todos" && idx === 0)}
                    >
                      <summary>
                        <span>{item.pregunta}</span>
                        <CaretDown className={estilos.preguntaCaret} weight="bold" aria-hidden />
                      </summary>
                      <p className={estilos.respuesta}>{item.respuesta}</p>
                    </details>
                  ))}
                </div>

                {tema.enlaces && tema.enlaces.length > 0 && (
                  <div className={estilos.enlacesTema}>
                    {tema.enlaces.map((enlace) => (
                      <Link key={enlace.href} href={enlace.href} className="s-enlace">
                        {enlace.texto}
                      </Link>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section id="formulario-soporte" aria-labelledby="titulo-soporte" className={estilos.soporteRejilla}>
        <div className={estilos.formularioTarjeta}>
          <div className={estilos.formularioCab}>
            <h2 id="titulo-soporte">Enviar una solicitud de soporte</h2>
            <p>
              Si no encontraste lo que buscabas o necesitas revisar un pago, boleto o encomienda, déjanos los datos y te damos un folio de seguimiento.
            </p>
          </div>

          {folioEnviado ? (
            <div className={estilos.confirmacion} role="status" aria-live="polite">
              <span className="s-icono s-icono--ok">
                <CheckCircle weight="fill" aria-hidden />
              </span>
              <h3>Recibimos tu solicitud</h3>
              <p className={estilos.confirmacionTexto}>
                Nuestro equipo revisará tu caso y te responderá al contacto que indicaste en menos de 24 horas hábiles. Guarda este folio para hacer seguimiento.
              </p>

              <div className={estilos.folioCaja}>
                <div className={estilos.folioDato}>
                  <span className={estilos.folioEtiqueta}>Folio de seguimiento</span>
                  <strong className={estilos.folioValor}>{folioEnviado}</strong>
                </div>
                <button type="button" className="s-boton s-boton--claro s-boton--sm" onClick={copiarFolio}>
                  {copiado ? (
                    <>
                      <Check weight="bold" aria-hidden />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy weight="regular" aria-hidden />
                      Copiar folio
                    </>
                  )}
                </button>
              </div>

              <button type="button" className="s-boton s-boton--claro" onClick={reiniciarFormulario}>
                Enviar otra consulta
              </button>
            </div>
          ) : (
            <form className={estilos.formulario} onSubmit={alEnviar} noValidate>
              <div className={estilos.campo}>
                <span id="etiqueta-categoria" className={estilos.campoEtiqueta}>
                  ¿Sobre qué es tu consulta?
                </span>
                <div
                  className={estilos.categorias}
                  role="radiogroup"
                  aria-labelledby="etiqueta-categoria"
                >
                  {OPCIONES_CATEGORIA.map((op) => (
                    <button
                      key={op.valor}
                      type="button"
                      role="radio"
                      aria-checked={categoria === op.valor}
                      className={estilos.categoriaBtn}
                      onClick={() => setCategoria(op.valor)}
                    >
                      {op.etiqueta}
                    </button>
                  ))}
                </div>
              </div>

              <div className={estilos.campo}>
                <label htmlFor="soporte-codigo" className={estilos.campoEtiqueta}>
                  <span>Código de reserva o seguimiento</span>
                  <span className={estilos.opcional}>Opcional</span>
                </label>
                <input
                  id="soporte-codigo"
                  name="referenciaCodigo"
                  type="text"
                  maxLength={60}
                  value={referenciaCodigo}
                  onChange={(e) => setReferenciaCodigo(e.target.value)}
                  placeholder="Ej. EB-260412-00123 o número de boleto"
                  className={estilos.input}
                />
              </div>

              <div className={estilos.dosColumnas}>
                <div className={estilos.campo}>
                  <label htmlFor="soporte-nombre" className={estilos.campoEtiqueta}>
                    Tu nombre
                  </label>
                  <input
                    id="soporte-nombre"
                    name="nombre"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="name"
                    value={nombre}
                    onChange={(e) => {
                      setNombre(e.target.value);
                      if (campoError === "nombre") setCampoError(null);
                    }}
                    placeholder="Ej. María González"
                    aria-invalid={campoError === "nombre"}
                    className={`${estilos.input} ${campoError === "nombre" ? estilos.campoInvalido : ""}`}
                  />
                </div>

                <div className={estilos.campo}>
                  <label htmlFor="soporte-contacto" className={estilos.campoEtiqueta}>
                    WhatsApp o correo
                  </label>
                  <input
                    id="soporte-contacto"
                    name="contacto"
                    type="text"
                    required
                    minLength={5}
                    maxLength={160}
                    autoComplete="email"
                    value={contacto}
                    onChange={(e) => {
                      setContacto(e.target.value);
                      if (campoError === "contacto") setCampoError(null);
                    }}
                    placeholder="Ej. 0414-1234567 o tu@correo.com"
                    aria-invalid={campoError === "contacto"}
                    className={`${estilos.input} ${campoError === "contacto" ? estilos.campoInvalido : ""}`}
                  />
                </div>
              </div>

              <div className={estilos.campo}>
                <label htmlFor="soporte-mensaje" className={estilos.campoEtiqueta}>
                  <span>Cuéntanos qué pasó</span>
                  <span className={estilos.contador}>{mensaje.length} / 1200</span>
                </label>
                <textarea
                  id="soporte-mensaje"
                  name="mensaje"
                  required
                  minLength={10}
                  maxLength={1200}
                  rows={5}
                  value={mensaje}
                  onChange={(e) => {
                    setMensaje(e.target.value);
                    if (campoError === "mensaje") setCampoError(null);
                  }}
                  placeholder="Incluye fecha del viaje o envío, cooperativa y referencia si se trata de un Pago Móvil."
                  aria-invalid={campoError === "mensaje"}
                  className={`${estilos.textarea} ${campoError === "mensaje" ? estilos.campoInvalido : ""}`}
                />
              </div>

              {errorGeneral && (
                <div className={estilos.alertaError} role="alert">
                  {errorGeneral}
                </div>
              )}

              <div className={estilos.pieFormulario}>
                <button type="submit" className="s-boton s-boton--sol" disabled={pendiente}>
                  {pendiente ? "Enviando solicitud…" : "Enviar solicitud"}
                </button>
                <span className={estilos.notaRespuesta}>
                  Recibirás un folio único al instante.
                </span>
              </div>
            </form>
          )}
        </div>

        <aside className={estilos.lateral} aria-label="Otros canales y accesos directos">
          {(whatsappHref || correo) && (
            <div className={estilos.tarjetaLateral}>
              <h3>Canales directos</h3>
              <p className={estilos.tarjetaLateralSub}>
                Si prefieres escribirnos directamente, también atendemos por estos canales:
              </p>
              <div className={estilos.listaAcciones}>
                {whatsappHref && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={estilos.accionItem}
                  >
                    <span className="s-icono s-icono--ok">
                      <WhatsappLogo weight="fill" aria-hidden />
                    </span>
                    <span className={estilos.accionTexto}>
                      <strong>WhatsApp de soporte</strong>
                      <span>Atención directa para viajeros y envíos</span>
                    </span>
                    <ArrowUpRight className={estilos.accionFlecha} weight="bold" aria-hidden />
                  </a>
                )}
                {correo && (
                  <a href={`mailto:${correo}`} className={estilos.accionItem}>
                    <span className="s-icono">
                      <EnvelopeSimple weight="regular" aria-hidden />
                    </span>
                    <span className={estilos.accionTexto}>
                      <strong>{correo}</strong>
                      <span>Correo oficial de soporte EnBus</span>
                    </span>
                    <ArrowUpRight className={estilos.accionFlecha} weight="bold" aria-hidden />
                  </a>
                )}
              </div>
            </div>
          )}

          <div className={estilos.tarjetaLateral}>
            <h3>Accesos rápidos</h3>
            <div className={estilos.listaAcciones}>
              <Link href="/#rastrear" className={estilos.accionItem}>
                <span className="s-icono s-icono--coral">
                  <Package weight="regular" aria-hidden />
                </span>
                <span className={estilos.accionTexto}>
                  <strong>Rastrear encomienda</strong>
                  <span>Consulta el estado con tu código EB-…</span>
                </span>
                <ArrowRight className={estilos.accionFlecha} weight="bold" aria-hidden />
              </Link>

              <Link href={RUTAS_PASAJERO.misBoletos} className={estilos.accionItem}>
                <span className="s-icono">
                  <Ticket weight="regular" aria-hidden />
                </span>
                <span className={estilos.accionTexto}>
                  <strong>Mis boletos</strong>
                  <span>Descarga tu QR y revisa el estado de tu pago</span>
                </span>
                <ArrowRight className={estilos.accionFlecha} weight="bold" aria-hidden />
              </Link>

              <Link href={RUTAS_PASAJERO.configuracion} className={estilos.accionItem}>
                <span className="s-icono s-icono--sol">
                  <UserGear weight="regular" aria-hidden />
                </span>
                <span className={estilos.accionTexto}>
                  <strong>Configuración de cuenta</strong>
                  <span>Actualiza tu cédula, teléfono o clave</span>
                </span>
                <ArrowRight className={estilos.accionFlecha} weight="bold" aria-hidden />
              </Link>

              <Link href={RUTAS_LEGALES.eliminarCuenta} className={estilos.accionItem}>
                <span className="s-icono">
                  <Trash weight="regular" aria-hidden />
                </span>
                <span className={estilos.accionTexto}>
                  <strong>Eliminar cuenta</strong>
                  <span>Solicita la baja definitiva de tus datos</span>
                </span>
                <ArrowRight className={estilos.accionFlecha} weight="bold" aria-hidden />
              </Link>
            </div>

            <div className={estilos.legalFila}>
              <Link href={RUTAS_LEGALES.terminos} className="s-enlace">
                Términos de uso
              </Link>
              <Link href={RUTAS_LEGALES.privacidad} className="s-enlace">
                Política de privacidad
              </Link>
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
