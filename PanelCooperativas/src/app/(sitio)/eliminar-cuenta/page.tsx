import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";

import { EliminarCuenta } from "@/components/pasajero/cuenta/sesion-y-baja";
import { ContactoSoporte, ListaLegal, PaginaLegal, SeccionLegal } from "@/components/sitio/legal";
import { obtenerPasajero, type Pasajero } from "@/lib/pasajero/sesion";
import { RUTAS_LEGALES, RUTAS_SITIO, sitioUrl } from "@/lib/sitio/urls";
import { SolicitudBajaWeb } from "./solicitud-baja-web";
import estilos from "./eliminar-cuenta.module.css";

export const metadata: Metadata = {
  title: "Eliminar tu cuenta",
  description:
    "Elimina tu cuenta de EnBus directamente desde la web o solicita la baja con confirmación y plazo garantizado de 5 días hábiles.",
  ...(sitioUrl() ? { alternates: { canonical: RUTAS_LEGALES.eliminarCuenta } } : {}),
};

export default async function EliminarCuentaPage() {
  let pasajero: Pasajero | null = null;
  try {
    pasajero = await obtenerPasajero();
  } catch {
    pasajero = null;
  }

  return (
    <PaginaLegal
      titulo="Eliminar tu cuenta de EnBus"
      resumen="Puedes eliminar tu cuenta directamente desde la web cuando quieras. Aquí puedes hacerlo al instante o registrar una solicitud con folio y plazo garantizado."
    >
      {pasajero?.esPasajero ? (
        <SeccionLegal id="eliminacion-inmediata" titulo="Eliminación inmediata desde tu cuenta">
          <div className={estilos.zonaAutenticada}>
            <p className={estilos.zonaAutenticadaIntro}>
              Tienes sesión iniciada{pasajero.email ? <> como <strong>{pasajero.email}</strong></> : null}. Al pulsar{" "}
              <strong>Eliminar mi cuenta</strong> y confirmar, la baja se ejecuta de inmediato siempre que no tengas
              viajes por salir, pagos en verificación, encomiendas en camino ni reembolsos pendientes.
            </p>
            <EliminarCuenta correo={pasajero.email} />
          </div>
        </SeccionLegal>
      ) : (
        <div className={estilos.opciones}>
          <section
            aria-labelledby="opcion-inmediata"
            className={`${estilos.opcionCard} ${estilos.opcionCardDestacada}`}
          >
            {pasajero && !pasajero.esPasajero ? (
              <>
                <div className={estilos.opcionCab}>
                  <span className="s-chip s-chip--cielo">Cuenta de cooperativa o panel</span>
                  <h2 id="opcion-inmediata">Tu sesión actual es del panel operativo</h2>
                  <p>
                    Has iniciado sesión con una cuenta operativa
                    {pasajero.email ? <> ({pasajero.email})</> : null}. Las cuentas de cooperativas y taquilleros las
                    desactiva el administrador de tu cooperativa desde el panel, o puedes registrar una solicitud formal
                    en el formulario de abajo.
                  </p>
                </div>
                <div className={estilos.opcionAcciones}>
                  <Link
                    href={`${RUTAS_SITIO.ayuda}?contexto=eliminacion-cuenta`}
                    className="s-boton s-boton--claro"
                  >
                    Ir al Centro de ayuda
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className={estilos.opcionCab}>
                  <span className="s-chip s-chip--sol">Opción 1 · Inmediata</span>
                  <h2 id="opcion-inmediata">Eliminación inmediata iniciando sesión</h2>
                  <p>
                    Inicia sesión con tu cuenta de EnBus y vuelve automáticamente aquí para eliminar tu cuenta al
                    instante, sin esperas.
                  </p>
                </div>
                <div className={estilos.opcionAcciones}>
                  <Link href="/ingresar?next=/eliminar-cuenta" className="s-boton s-boton--sol">
                    Iniciar sesión y eliminar ahora
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </div>
              </>
            )}
          </section>

          <section aria-labelledby="opcion-solicitud-web" className={estilos.opcionCard}>
            <div className={estilos.opcionCab}>
              <span className="s-chip s-chip--cielo">Opción 2 · Plazo garantizado: 5 días hábiles</span>
              <h2 id="opcion-solicitud-web">Solicitud web sin acceso a tu cuenta</h2>
              <p>
                Si no recuerdas tu contraseña o prefieres pedir la baja sin iniciar sesión, envía este formulario. Te
                entregaremos un folio de confirmación de inmediato y procesaremos la eliminación en un máximo de{" "}
                <strong>5 días hábiles</strong>.
              </p>
            </div>
            <SolicitudBajaWeb />
          </section>
        </div>
      )}

      <SeccionLegal id="antes" titulo="Antes de eliminarla">
        <p>Para no dejar nada a medias, primero tienen que terminar:</p>
        <ListaLegal
          items={[
            "Los boletos por usar (de viajes que todavía no han salido).",
            "Los pagos que la cooperativa aún está verificando.",
            "Las encomiendas que enviaste o que esperas recibir y todavía están en camino.",
            "Los reembolsos que la cooperativa todavía no te ha enviado.",
          ]}
        />
        <p>Si tienes alguno, el sistema te indicará cuál y podrás eliminar la cuenta cuando termine.</p>
      </SeccionLegal>

      <SeccionLegal id="que-se-borra" titulo="Qué se borra">
        <ListaLegal
          items={[
            "Tu nombre, cédula y teléfono.",
            "Tus notificaciones y preferencias de aviso.",
            "Tu acceso: el correo y la contraseña de la cuenta (o el acceso con Google) dejan de funcionar.",
          ]}
        />
      </SeccionLegal>

      <SeccionLegal id="que-se-conserva" titulo="Qué se conserva">
        <p>
          Los boletos, envíos y pagos que hiciste se conservan <strong>sin tus datos personales</strong>, porque son
          registros contables de las cooperativas. Nadie podrá relacionarlos contigo en EnBus.
        </p>
        <p className="s-legal__nota">
          Más detalles en la{" "}
          <Link href={RUTAS_LEGALES.privacidad} className="s-enlace">
            Política de privacidad
          </Link>
          .
        </p>
      </SeccionLegal>

      <SeccionLegal id="soporte-baja" titulo="¿Necesitas ayuda?">
        <p>Si tienes dudas sobre el proceso o algún viaje o envío en curso, contáctanos:</p>
        <ContactoSoporte mensaje="Hola, necesito ayuda para eliminar mi cuenta de EnBus." contexto="eliminacion-cuenta" />
      </SeccionLegal>
    </PaginaLegal>
  );
}
