// Fotos del sitio: lugares reales de Venezuela de Wikimedia Commons. Muestran el mundo
// del viaje; ninguna es de una cooperativa de EnBus.
// Las de licencia CC BY / CC BY-SA exigen el crédito y el enlace a la licencia: van en el pie.
// Si añades una foto, añade también su crédito aquí (y, si es de una ciudad, en FOTOS_CIUDAD).

import type { StaticImageData } from "next/image";

import barinas from "./fotos/barinas.jpg";
import barquisimeto from "./fotos/barquisimeto.jpg";
import caracas from "./fotos/caracas.jpg";
import guanare from "./fotos/guanare.jpg";
import llanosApure from "./fotos/llanos-apure.jpg";
import maracaibo from "./fotos/maracaibo.jpg";
import maracay from "./fotos/maracay.jpg";
import merida from "./fotos/merida.jpg";
import sanCristobal from "./fotos/san_cristobal.jpg";
import valencia from "./fotos/valencia.jpg";

export const FOTOS = {
  llanosApure,
};

/** Foto de cada ciudad por su clave (`normalizarCiudad`: "merida", "san_cristobal"). */
const FOTOS_CIUDAD: Record<string, StaticImageData> = {
  barinas,
  barquisimeto,
  caracas,
  guanare,
  maracaibo,
  maracay,
  merida,
  san_cristobal: sanCristobal,
  valencia,
};

/** Foto de una ciudad; sin foto propia, el paisaje de los llanos (la mayoría de las rutas los cruzan). */
export function fotoCiudad(clave: string): StaticImageData {
  return FOTOS_CIUDAD[clave] ?? llanosApure;
}

export interface CreditoFoto {
  titulo: string;
  autor: string;
  licencia: string;
  licenciaUrl: string;
  pagina: string;
}

const CC_BY_SA_3 = "https://creativecommons.org/licenses/by-sa/3.0/";
const CC_BY_SA_4 = "https://creativecommons.org/licenses/by-sa/4.0/";
const CC0 = "https://creativecommons.org/publicdomain/zero/1.0/";
const DOMINIO_PUBLICO = "https://commons.wikimedia.org/wiki/Help:Public_domain/es";
const commons = (archivo: string) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(archivo.replace(/ /g, "_"))}`;

export const CREDITOS_FOTOS: CreditoFoto[] = [
  {
    titulo: "Llanos y cielo de Apure",
    autor: "Arnaldo Noguera Sifontes",
    licencia: "CC BY-SA 4.0",
    licenciaUrl: CC_BY_SA_4,
    pagina: "https://commons.wikimedia.org/wiki/File:Llanos_y_cielo_de_Apure.jpg",
  },
  {
    titulo: "Panoramic View of Caracas from Avila Mont",
    autor: "Wilfredor",
    licencia: "CC BY-SA 3.0",
    licenciaUrl: CC_BY_SA_3,
    pagina: commons("Panoramic View of Caracas from Avila Mont.jpg"),
  },
  {
    titulo: "Sierra Nevada de Mérida vespertina",
    autor: "ALJB",
    licencia: "CC BY-SA 3.0",
    licenciaUrl: CC_BY_SA_3,
    pagina: commons("Sierra Nevada de Mérida vespertina.jpg"),
  },
  {
    titulo: "Santa Iglesia Catedral Metropolitana, Catedral de Barquisimeto",
    autor: "Rube96pinto",
    licencia: "CC BY-SA 4.0",
    licenciaUrl: CC_BY_SA_4,
    pagina: commons("Santa Iglesia Catedral Metropolitana, Catedral de Barquisimeto.jpg"),
  },
  {
    titulo: "Valencia (Venezuela) Skyline",
    autor: "Ccmaracay2",
    licencia: "dominio público",
    licenciaUrl: DOMINIO_PUBLICO,
    pagina: commons("Valencia (Venezuela) Skyline.jpg"),
  },
  {
    titulo: "Maracay desde Las Brisas",
    autor: "Muago",
    licencia: "CC0",
    licenciaUrl: CC0,
    pagina: commons("Maracay desde Las Brisas.jpg"),
  },
  {
    titulo: "Catedral de Guanare",
    autor: "Geliersanta",
    licencia: "dominio público",
    licenciaUrl: DOMINIO_PUBLICO,
    pagina: commons("Catedral de Guanare.jpg"),
  },
  {
    titulo: "General Rafael Urdaneta Bridge view from the lake to Cabimas side",
    autor: "Wilfredor",
    licencia: "CC0",
    licenciaUrl: CC0,
    pagina: commons("General Rafael Urdaneta Bridge view from the lake to Cabimas side.jpg"),
  },
  {
    titulo: "La Plaza Bolivar de Barinas",
    autor: "Geliersanta",
    licencia: "dominio público",
    licenciaUrl: DOMINIO_PUBLICO,
    pagina: commons("La Plaza Bolivar de Barinas.jpg"),
  },
  {
    titulo: "Catedral de San Cristóbal, estado Táchira, Venezuela",
    autor: "Fotofox (Javier Martínez)",
    licencia: "CC BY-SA 3.0",
    licenciaUrl: CC_BY_SA_3,
    pagina: commons("Catedral de San Cristóbal, estado Táchira, Venezuela.jpg"),
  },
];
