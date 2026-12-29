// ─── Exportación offline (PNG, PDF) y compartir de pases/vouchers ────────────
// Solo para el navegador (Canvas, XMLSerializer, jsPDF bajo demanda).

export type DatosPaseOffline = {
  tipo: "boleto" | "paquete";
  codigo: string;
  titulo: string;
  subtitulo: string;
  cooperativa: string;
  fechaHora: string;
  puntoSalida: string;
  pasajero: string;
  detalleExtra?: string | null;
  qrContenedorSelector?: string;
};

const SELECTOR_QR_DEFECTO = "[data-imprimible] svg";
const PIE_OFFLINE = "Válido sin conexión · Muestra este QR al abordar";

function nombreArchivoSeguro(codigo: string): string {
  const limpio = codigo
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return limpio || "pase";
}

/**
 * Las fuentes estándar de jsPDF (WinAnsi / Latin-1) no incluyen "→" ni espacios finos
 * de Intl ("p. m."). Los convertimos a caracteres seguros conservando acentos en español.
 */
function textoPdf(valor: string): string {
  return valor
    .replace(/\s*→\s*/g, " - ")
    .replace(/[\u00A0\u2009\u202F]/g, " ")
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E¡-ÿ\n·]/g, "")
    .trim();
}

function cargarImagen(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No pudimos procesar la imagen del código QR."));
    img.src = src;
  });
}

function descargarBlob(blob: Blob, nombreArchivo: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombreArchivo;
    enlace.rel = "noopener";
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/**
 * Busca el `<svg>` del QR renderizado en el pase/voucher, lo serializa y lo
 * convierte en una imagen PNG de alta resolución con margen blanco limpio.
 */
export async function svgADataUrl(selector = SELECTOR_QR_DEFECTO): Promise<string> {
  if (typeof document === "undefined") {
    throw new Error("La exportación del código QR solo funciona en el navegador.");
  }

  const nodo = document.querySelector(selector);
  const svg = nodo instanceof SVGSVGElement ? nodo : nodo?.querySelector("svg");
  if (!(svg instanceof SVGSVGElement)) {
    throw new Error("No encontramos el código QR en pantalla.");
  }

  const clon = svg.cloneNode(true) as SVGSVGElement;
  if (!clon.getAttribute("xmlns")) {
    clon.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }
  clon.setAttribute("width", "600");
  clon.setAttribute("height", "600");

  const xml = new XMLSerializer().serializeToString(clon);
  const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const blobUrl = URL.createObjectURL(blob);

  try {
    const img = await cargarImagen(blobUrl);
    const tamano = 640;
    const margen = 28;
    const canvas = document.createElement("canvas");
    canvas.width = tamano;
    canvas.height = tamano;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Tu navegador no permite generar imágenes en este momento.");

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, tamano, tamano);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, margen, margen, tamano - margen * 2, tamano - margen * 2);

    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

// ─── Utilidades de dibujo en Canvas ──────────────────────────────────────────

function rectanguloRedondeado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radios: number | [number, number, number, number]
): void {
  const [tl, tr, br, bl] = Array.isArray(radios) ? radios : [radios, radios, radios, radios];
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

function envolverTexto(
  ctx: CanvasRenderingContext2D,
  texto: string,
  anchoMax: number,
  maxLineas: number
): string[] {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (!limpio) return [];
  const palabras = limpio.split(" ");
  const lineas: string[] = [];
  let actual = "";

  for (const palabra of palabras) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (ctx.measureText(prueba).width <= anchoMax) {
      actual = prueba;
    } else {
      if (actual) {
        lineas.push(actual);
        if (lineas.length >= maxLineas) break;
      }
      actual = palabra;
    }
  }
  if (actual && lineas.length < maxLineas) {
    lineas.push(actual);
  }

  // Si sobró texto o la última línea excede anchoMax, recortar con elipsis.
  const consumido = lineas.join(" ");
  const huboCorte = consumido.length < limpio.length;
  if (lineas.length > 0) {
    let ultima = lineas[lineas.length - 1];
    if (huboCorte || ctx.measureText(ultima).width > anchoMax) {
      while (ultima.length > 1 && ctx.measureText(`${ultima}…`).width > anchoMax) {
        ultima = ultima.slice(0, -1).trimEnd();
      }
      lineas[lineas.length - 1] = `${ultima}…`;
    }
  }
  return lineas;
}

/**
 * Genera y descarga una tarjeta de pase/voucher offline en PNG (1080×1600)
 * con cabecera Amanecer, metadatos claros y QR de alto contraste.
 */
export async function descargarPasePng(datos: DatosPaseOffline): Promise<void> {
  const qrDataUrl = await svgADataUrl(datos.qrContenedorSelector);
  const qrImg = await cargarImagen(qrDataUrl);

  const W = 1080;
  const H = 1600;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tu navegador no permite generar el archivo PNG.");

  const sans = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const mono = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

  // Fondo papel cálido Amanecer
  ctx.fillStyle = "#F6F4EF";
  ctx.fillRect(0, 0, W, H);

  // Tarjeta blanca principal
  const cardX = 44;
  const cardY = 44;
  const cardW = W - cardX * 2;
  const cardH = H - cardY * 2;
  rectanguloRedondeado(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#E8E4DA";
  ctx.stroke();

  // Cabecera azul noche (#0C1730)
  const cabH = 204;
  rectanguloRedondeado(ctx, cardX, cardY, cardW, cabH, [36, 36, 0, 0]);
  ctx.fillStyle = "#0C1730";
  ctx.fill();

  // Pastilla dorada EnBus (#FFC757)
  rectanguloRedondeado(ctx, 92, 86, 174, 54, 27);
  ctx.fillStyle = "#FFC757";
  ctx.fill();
  ctx.fillStyle = "#0C1730";
  ctx.font = `800 28px ${sans}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("EnBus", 92 + 87, 86 + 28);

  // Etiqueta de tipo a la derecha
  ctx.fillStyle = "#FFC757";
  ctx.font = `700 20px ${sans}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(datos.tipo === "boleto" ? "PASE DE ABORDAJE" : "VOUCHER DE RESERVA", W - 92, 86 + 27);

  // Cooperativa / Agencia
  ctx.fillStyle = "#B9C3D6";
  ctx.font = `600 26px ${sans}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const lineaCoop = envolverTexto(ctx, datos.cooperativa, cardW - 96, 1)[0] ?? datos.cooperativa;
  ctx.fillText(lineaCoop, 92, 206);

  // Cuerpo superior: título y subtítulo
  let y = 312;
  const margenX = 92;
  const anchoContenido = W - margenX * 2;

  ctx.fillStyle = "#0C1730";
  ctx.font = `800 44px ${sans}`;
  const lineasTitulo = envolverTexto(ctx, datos.titulo, anchoContenido, 2);
  for (const linea of lineasTitulo) {
    ctx.fillText(linea, margenX, y);
    y += 54;
  }

  if (datos.subtitulo.trim()) {
    ctx.fillStyle = "#566278";
    ctx.font = `500 24px ${sans}`;
    const sub = envolverTexto(ctx, datos.subtitulo, anchoContenido, 1)[0] ?? "";
    ctx.fillText(sub, margenX, y + 6);
    y += 42;
  } else {
    y += 12;
  }

  // Franja destacada: fecha/hora + asiento/cupos
  const cajaY = y + 10;
  const cajaH = 116;
  rectanguloRedondeado(ctx, margenX, cajaY, anchoContenido, cajaH, 20);
  ctx.fillStyle = "#FFF4D6";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#E8C97A";
  ctx.stroke();

  const tieneExtra = Boolean(datos.detalleExtra?.trim());
  const anchoFecha = tieneExtra ? Math.floor(anchoContenido * 0.58) : anchoContenido - 56;

  ctx.fillStyle = "#8A5A00";
  ctx.font = `700 17px ${sans}`;
  ctx.textAlign = "left";
  ctx.fillText("FECHA Y HORA", margenX + 28, cajaY + 38);

  ctx.fillStyle = "#0C1730";
  ctx.font = `700 26px ${sans}`;
  const fechaLinea = envolverTexto(ctx, datos.fechaHora, anchoFecha, 1)[0] ?? datos.fechaHora;
  ctx.fillText(fechaLinea, margenX + 28, cajaY + 82);

  if (tieneExtra && datos.detalleExtra) {
    ctx.fillStyle = "#8A5A00";
    ctx.font = `700 17px ${sans}`;
    ctx.textAlign = "right";
    ctx.fillText(datos.tipo === "boleto" ? "ASIENTO" : "CUPOS", W - margenX - 28, cajaY + 38);

    ctx.fillStyle = "#0C1730";
    ctx.font = `800 26px ${sans}`;
    const extraLinea =
      envolverTexto(ctx, datos.detalleExtra, Math.floor(anchoContenido * 0.36), 1)[0] ?? datos.detalleExtra;
    ctx.fillText(extraLinea, W - margenX - 28, cajaY + 82);
  }

  // Metadatos estructurados: Pasajero y Punto de salida
  ctx.textAlign = "left";
  let metaY = cajaY + cajaH + 54;

  ctx.fillStyle = "#566278";
  ctx.font = `700 18px ${sans}`;
  ctx.fillText(datos.tipo === "boleto" ? "PASAJERO" : "TITULAR", margenX, metaY);
  metaY += 36;
  ctx.fillStyle = "#0C1730";
  ctx.font = `700 28px ${sans}`;
  const lineasPasajero = envolverTexto(ctx, datos.pasajero, anchoContenido, 2);
  for (const linea of lineasPasajero) {
    ctx.fillText(linea, margenX, metaY);
    metaY += 36;
  }

  metaY += 22;
  ctx.fillStyle = "#566278";
  ctx.font = `700 18px ${sans}`;
  ctx.fillText(datos.tipo === "boleto" ? "PUNTO DE SALIDA" : "PUNTO DE ENCUENTRO", margenX, metaY);
  metaY += 34;
  ctx.fillStyle = "#0C1730";
  ctx.font = `600 25px ${sans}`;
  const lineasPunto = envolverTexto(ctx, datos.puntoSalida, anchoContenido, 2);
  for (const linea of lineasPunto) {
    ctx.fillText(linea, margenX, metaY);
    metaY += 34;
  }

  // Perforación con muescas laterales
  const perfY = Math.max(metaY + 28, 908);
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = "#D6D0C3";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cardX + 36, perfY);
  ctx.lineTo(cardX + cardW - 36, perfY);
  ctx.stroke();
  ctx.restore();

  // Muescas laterales
  for (const cx of [cardX, cardX + cardW]) {
    ctx.beginPath();
    ctx.arc(cx, perfY, 22, 0, Math.PI * 2);
    ctx.fillStyle = "#F6F4EF";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#E8E4DA";
    ctx.stroke();
  }

  // Código QR centrado
  const qrMarcoTam = 412;
  const qrMarcoX = Math.round((W - qrMarcoTam) / 2);
  const qrMarcoY = perfY + 46;
  rectanguloRedondeado(ctx, qrMarcoX, qrMarcoY, qrMarcoTam, qrMarcoTam, 24);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#E8E4DA";
  ctx.stroke();

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, qrMarcoX + 14, qrMarcoY + 14, qrMarcoTam - 28, qrMarcoTam - 28);

  // Código de reserva / boleto en monoespaciado
  ctx.fillStyle = "#0C1730";
  ctx.font = `800 38px ${mono}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(datos.codigo, W / 2, qrMarcoY + qrMarcoTam + 62);

  // Pie de validez sin conexión
  ctx.fillStyle = "#566278";
  ctx.font = `500 22px ${sans}`;
  ctx.fillText(PIE_OFFLINE, W / 2, cardY + cardH - 42);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((resultado) => {
      if (resultado) resolve(resultado);
      else reject(new Error("No pudimos generar la imagen del pase."));
    }, "image/png");
  });

  descargarBlob(blob, `enbus-${nombreArchivoSeguro(datos.codigo)}.png`);
}

/**
 * Genera y descarga un pase/voucher A5 en PDF usando jsPDF cargado bajo demanda.
 */
export async function descargarPasePdf(datos: DatosPaseOffline): Promise<void> {
  const [qrDataUrl, { jsPDF }] = await Promise.all([
    svgADataUrl(datos.qrContenedorSelector),
    import("jspdf"),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a5" });
  const ancho = doc.internal.pageSize.getWidth(); // 148mm
  const alto = doc.internal.pageSize.getHeight(); // 210mm
  const margen = 12;
  const anchoUtil = ancho - margen * 2;

  const NOCHE: [number, number, number] = [12, 23, 48];
  const SOL: [number, number, number] = [255, 199, 87];
  const SOL_SUAVE: [number, number, number] = [255, 244, 214];
  const SOL_PROFUNDO: [number, number, number] = [138, 90, 0];
  const GRIS: [number, number, number] = [86, 98, 120];
  const LINEA: [number, number, number] = [214, 208, 195];

  // Cabecera Amanecer
  doc.setFillColor(...NOCHE);
  doc.rect(0, 0, ancho, 29, "F");

  // Pastilla EnBus
  doc.setFillColor(...SOL);
  doc.roundedRect(margen, 6, 25, 8, 4, 4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...NOCHE);
  doc.text("EnBus", margen + 12.5, 11.4, { align: "center" });

  // Etiqueta derecha
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...SOL);
  doc.text(
    datos.tipo === "boleto" ? "PASE DE ABORDAJE" : "VOUCHER DE RESERVA",
    ancho - margen,
    11.2,
    { align: "right" }
  );

  // Cooperativa / Agencia
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(185, 195, 214);
  doc.text(textoPdf(datos.cooperativa).slice(0, 56), margen, 22.5);

  // Ruta / título del paquete
  let y = 39;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...NOCHE);
  const tituloLineas = doc.splitTextToSize(textoPdf(datos.titulo), anchoUtil).slice(0, 2);
  doc.text(tituloLineas, margen, y);
  y += tituloLineas.length * 6.8;

  if (datos.subtitulo.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...GRIS);
    doc.text(textoPdf(datos.subtitulo).slice(0, 68), margen, y + 1);
    y += 7;
  } else {
    y += 2;
  }

  // Caja destacada de fecha/hora y asiento/cupos
  const cajaY = y + 2;
  doc.setFillColor(...SOL_SUAVE);
  doc.setDrawColor(232, 201, 122);
  doc.setLineWidth(0.35);
  doc.roundedRect(margen, cajaY, anchoUtil, 18, 3, 3, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...SOL_PROFUNDO);
  doc.text("FECHA Y HORA", margen + 4, cajaY + 5.8);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...NOCHE);
  doc.text(textoPdf(datos.fechaHora).slice(0, 38), margen + 4, cajaY + 13);

  if (datos.detalleExtra?.trim()) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...SOL_PROFUNDO);
    doc.text(datos.tipo === "boleto" ? "ASIENTO" : "CUPOS", ancho - margen - 4, cajaY + 5.8, {
      align: "right",
    });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...NOCHE);
    doc.text(textoPdf(datos.detalleExtra).slice(0, 26), ancho - margen - 4, cajaY + 13, {
      align: "right",
    });
  }

  // Metadatos estructurados
  let metaY = cajaY + 26;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...GRIS);
  doc.text(datos.tipo === "boleto" ? "PASAJERO" : "TITULAR", margen, metaY);
  metaY += 4.8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...NOCHE);
  const pasajeroLineas = doc.splitTextToSize(textoPdf(datos.pasajero), anchoUtil).slice(0, 2);
  doc.text(pasajeroLineas, margen, metaY);
  metaY += pasajeroLineas.length * 4.8 + 4;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...GRIS);
  doc.text(datos.tipo === "boleto" ? "PUNTO DE SALIDA" : "PUNTO DE ENCUENTRO", margen, metaY);
  metaY += 4.8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(...NOCHE);
  const puntoLineas = doc.splitTextToSize(textoPdf(datos.puntoSalida), anchoUtil).slice(0, 2);
  doc.text(puntoLineas, margen, metaY);
  metaY += puntoLineas.length * 4.4 + 4;

  // Separador perforado
  const perfY = Math.max(metaY + 2, 114);
  doc.setDrawColor(...LINEA);
  doc.setLineWidth(0.4);
  doc.setLineDashPattern([2, 1.8], 0);
  doc.line(margen, perfY, ancho - margen, perfY);
  doc.setLineDashPattern([], 0);

  // Marco y QR centrado
  const qrTam = 56;
  const qrX = (ancho - qrTam) / 2;
  const qrY = perfY + 7;
  doc.setDrawColor(...LINEA);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(qrX - 2, qrY - 2, qrTam + 4, qrTam + 4, 3, 3, "FD");
  doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrTam, qrTam);

  // Código monoespaciado
  doc.setFont("courier", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...NOCHE);
  doc.text(textoPdf(datos.codigo), ancho / 2, qrY + qrTam + 11, { align: "center" });

  // Pie de página offline
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...GRIS);
  doc.text(textoPdf(PIE_OFFLINE), ancho / 2, alto - 9, { align: "center" });

  doc.save(`enbus-${nombreArchivoSeguro(datos.codigo)}.pdf`);
}

/**
 * Comparte los detalles del viaje o paquete (ruta, fecha/hora, cooperativa y
 * terminal/punto de encuentro) mediante `navigator.share` o WhatsApp.
 * Nunca incluye PINes ni datos sensibles de encomiendas.
 */
export async function compartirPaseWhatsApp(datos: DatosPaseOffline): Promise<"shared" | "whatsapp" | "cancelled"> {
  const encabezado =
    datos.tipo === "boleto"
      ? `Mi viaje en EnBus (${datos.codigo})`
      : `Mi reserva de paquete en EnBus (${datos.codigo})`;

  const lineas = [
    encabezado,
    `• ${datos.tipo === "boleto" ? "Ruta" : "Paquete"}: ${datos.titulo}`,
    `• ${datos.tipo === "boleto" ? "Cooperativa" : "Agencia"}: ${datos.cooperativa}`,
    `• Fecha y hora: ${datos.fechaHora}`,
    datos.detalleExtra ? `• ${datos.tipo === "boleto" ? "Asiento" : "Cupos"}: ${datos.detalleExtra}` : null,
    `• ${datos.tipo === "boleto" ? "Punto de salida" : "Punto de encuentro"}: ${datos.puntoSalida}`,
  ].filter(Boolean);

  const texto = lineas.join("\n");

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: encabezado,
        text: texto,
      });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Continúa al respaldo de WhatsApp si el navegador rechazó navigator.share.
    }
  }

  const url = `https://wa.me/?text=${encodeURIComponent(texto)}`;
  window.open(url, "_blank", "noopener,noreferrer");
  return "whatsapp";
}
