#!/usr/bin/env node
// Genera los iconos, el splash, los favicons y los iconos de PWA de EnBus a partir del
// isotipo de shared/marca.ts (fuente: shared/marca/Logo.svg).
//
//   node shared/marca/generar-iconos.mjs        (Node ≥ 23.6: importa marca.ts directo)
//
// Rasteriza con Playwright: el global o, si no hay, el de PanelCooperativas. Usa su Chromium
// y, si no está descargado, el Edge o el Chrome del sistema. Escribe el .ico a mano.

import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { COLORES_MARCA, piezasMarca, VIEWBOX_ISOTIPO } from "../marca.ts";

const MARCA = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(MARCA, "..", "..");

function fallar(mensaje) {
  console.error(`\n✗ generar-iconos: ${mensaje}\n`);
  process.exit(1);
}

// ─── Playwright ──────────────────────────────────────────────────────────────

function cargarPlaywright() {
  for (const base of [import.meta.url, join(RAIZ, "PanelCooperativas", "package.json")]) {
    try {
      return createRequire(base)("playwright");
    } catch {
      /* siguiente */
    }
  }
  fallar("no encuentro Playwright (ni global ni en PanelCooperativas). Instálalo: npm i -g playwright");
}

const { chromium } = cargarPlaywright();

async function abrirNavegador() {
  for (const opciones of [{}, { channel: "msedge" }, { channel: "chrome" }]) {
    try {
      return await chromium.launch(opciones);
    } catch {
      /* siguiente */
    }
  }
  fallar("Playwright no pudo abrir Chromium, Edge ni Chrome. Ejecuta: npx playwright install chromium");
}

// ─── Qué se genera ───────────────────────────────────────────────────────────
// forma: "icono"       fondo marino a sangre con el isotipo (iOS, Android legado, maskable)
//        "isotipo"     solo el isotipo sobre transparente (favicons, PWA "any", splash)
//        "frente"      isotipo para el primer plano del icono adaptativo de Android
//        "fondo"       solo el marino (fondo del icono adaptativo de Android)
//        "monocromo"   aro, cubo y ventana en blanco, sin el hexágono interior (Android 13+)
// escala: alto del isotipo respecto al lienzo.
//   Android adaptativo: lienzo 108 dp, zona segura 66 dp → 0,5 deja aire en cualquier máscara.
//   Maskable: zona segura = círculo del 80 % → 0,6. iOS: 0,62, como el resto de apps.
// El isotipo va siempre en tono "oscuro" (aro blanco): sobre el marino se ve el aro y
// sobre fondos claros (pestañas, splash) el aro desaparece y queda el hexágono marino.

const APP = "EnBusApp/assets/images";
const PANEL = "PanelCooperativas";
const LANDING = "LandingEnBus";

const PNG = [
  { ruta: `${APP}/icon.png`, lado: 1024, forma: "icono", escala: 0.62 },
  { ruta: `${APP}/android-icon-foreground.png`, lado: 1024, forma: "frente", escala: 0.5 },
  { ruta: `${APP}/android-icon-background.png`, lado: 1024, forma: "fondo" },
  { ruta: `${APP}/android-icon-monochrome.png`, lado: 1024, forma: "monocromo", escala: 0.5 },
  // Android 12+ recorta el icono del splash en un círculo: al 60 % cabe entero.
  { ruta: `${APP}/splash-icon.png`, lado: 1024, forma: "isotipo", escala: 0.6 },
  { ruta: `${APP}/favicon.png`, lado: 48, forma: "isotipo" },

  { ruta: `${PANEL}/public/icon-192.png`, lado: 192, forma: "isotipo" },
  { ruta: `${PANEL}/public/icon-512.png`, lado: 512, forma: "isotipo" },
  { ruta: `${PANEL}/public/icon-maskable-512.png`, lado: 512, forma: "icono", escala: 0.6 },
  { ruta: `${PANEL}/src/app/icon.png`, lado: 192, forma: "isotipo" },
  { ruta: `${PANEL}/src/app/apple-icon.png`, lado: 180, forma: "icono", escala: 0.62 },

  { ruta: `${LANDING}/app/icon.png`, lado: 192, forma: "isotipo" },
  { ruta: `${LANDING}/app/apple-icon.png`, lado: 180, forma: "icono", escala: 0.62 },
];

const ICO = [
  { ruta: `${PANEL}/src/app/favicon.ico`, lados: [16, 32, 48] },
  { ruta: `${LANDING}/app/favicon.ico`, lados: [16, 32, 48] },
];

// ─── SVG de cada forma ───────────────────────────────────────────────────────

const v = VIEWBOX_ISOTIPO;

/** SVG cuadrado de `lado` px con el isotipo centrado a `escala` del alto (1 = toca los bordes). */
function svgForma({ lado, forma, escala = 1 }) {
  const fondo = forma === "icono" || forma === "fondo" ? `<rect width="${lado}" height="${lado}" fill="${COLORES_MARCA.marino}"/>` : "";
  if (forma === "fondo") return envolver(lado, fondo);

  let piezas = piezasMarca("oscuro", false);
  if (forma === "monocromo") {
    // El "aro" del original es un hexágono relleno tapado por el interior marino: aquí se
    // unen los dos en un solo trazo par-impar para que quede el aro de verdad.
    const [anillo, hexagono, ...resto] = piezas;
    piezas = [{ d: anillo.d + hexagono.d, parImpar: true }, ...resto].map((p) => ({ ...p, color: COLORES_MARCA.blanco }));
  }
  const k = (lado * escala) / v.alto;
  const dx = (lado - v.ancho * k) / 2 - v.x * k;
  const dy = (lado - v.alto * k) / 2 - v.y * k;
  const trazos = piezas
    .map((p) => `<path d="${p.d}" fill="${p.color}"${p.parImpar ? ' fill-rule="evenodd"' : ""}/>`)
    .join("");
  return envolver(lado, `${fondo}<g transform="translate(${dx} ${dy}) scale(${k})">${trazos}</g>`);
}

const envolver = (lado, contenido) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}" viewBox="0 0 ${lado} ${lado}">${contenido}</svg>`;

// ─── Rasterizado ─────────────────────────────────────────────────────────────

const navegador = await abrirNavegador();
const pagina = await navegador.newPage({ deviceScaleFactor: 1 });
await pagina.setContent(
  `<!doctype html><html><head><style>html,body{margin:0;background:transparent}#lienzo{display:inline-block;line-height:0}</style></head><body><div id="lienzo"></div></body></html>`
);

async function rasterizar(salida) {
  await pagina.evaluate((svg) => {
    document.getElementById("lienzo").innerHTML = svg;
  }, svgForma(salida));
  return pagina.locator("#lienzo svg").screenshot({ omitBackground: true, type: "png" });
}

/** .ico con PNG embebidos (Vista+, todos los navegadores actuales). */
function escribirIco(imagenes) {
  const cabecera = Buffer.alloc(6);
  cabecera.writeUInt16LE(0, 0); // reservado
  cabecera.writeUInt16LE(1, 2); // tipo: icono
  cabecera.writeUInt16LE(imagenes.length, 4);
  const entradas = [];
  let desplazamiento = 6 + 16 * imagenes.length;
  for (const { lado, png } of imagenes) {
    const e = Buffer.alloc(16);
    e.writeUInt8(lado >= 256 ? 0 : lado, 0); // ancho
    e.writeUInt8(lado >= 256 ? 0 : lado, 1); // alto
    e.writeUInt8(0, 2); // colores de paleta
    e.writeUInt8(0, 3); // reservado
    e.writeUInt16LE(1, 4); // planos
    e.writeUInt16LE(32, 6); // bits por píxel
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(desplazamiento, 12);
    desplazamiento += png.length;
    entradas.push(e);
  }
  return Buffer.concat([cabecera, ...entradas, ...imagenes.map((i) => i.png)]);
}

function guardar(ruta, datos) {
  const destino = join(RAIZ, ruta);
  mkdirSync(dirname(destino), { recursive: true });
  writeFileSync(destino, datos);
  console.log(`  ${ruta}  (${(datos.length / 1024).toFixed(1)} KB)`);
}

try {
  console.log("Isotipo EnBus → iconos");
  for (const salida of PNG) guardar(salida.ruta, await rasterizar(salida));
  for (const { ruta, lados } of ICO) {
    const imagenes = [];
    for (const lado of lados) imagenes.push({ lado, png: await rasterizar({ lado, forma: "isotipo" }) });
    guardar(ruta, escribirIco(imagenes));
  }
} finally {
  await navegador.close();
}
console.log("✓ Iconos generados.");
