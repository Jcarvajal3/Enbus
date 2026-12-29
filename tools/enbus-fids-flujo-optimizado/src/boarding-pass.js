import {
  BARINAS_FALLBACK,
  EXTRA_ROUTES,
  SHARED_BOLETO_BASE,
  getCityArt,
} from "./data.js";
import { escapeAttr, escapeHtml, fmtShortDate } from "./utils.js";

let venezuelaDb = null;
let loadPromise = null;

/**
 * Carga la fuente única de verdad de shared/boleto-viral/venezuela_destinos_db.json
 * y la enriquece con las rutas locales del FIDS / paquetes.
 */
export function loadVenezuelaDb() {
  if (loadPromise) return loadPromise;

  loadPromise = fetch(`${SHARED_BOLETO_BASE}/venezuela_destinos_db.json`)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((db) => {
      const destinos = Array.isArray(db.destinos) ? [...db.destinos] : [];
      if (!destinos.some((d) => d.slug === "barinas")) {
        destinos.push(BARINAS_FALLBACK);
      }
      venezuelaDb = {
        ...db,
        destinos,
        rutas_google_maps: {
          ...(db.rutas_google_maps || {}),
          ...EXTRA_ROUTES,
        },
      };
      return venezuelaDb;
    })
    .catch((err) => {
      console.warn(
        "[EnBus FIDS] No se pudo cargar shared/boleto-viral/venezuela_destinos_db.json. " +
          "Sirve el repositorio desde la raíz (ej: npx serve . -p 3005).",
        err
      );
      venezuelaDb = {
        destinos: [BARINAS_FALLBACK],
        rutas_google_maps: { ...EXTRA_ROUTES },
      };
      return venezuelaDb;
    });

  return loadPromise;
}

export function getLoadedVenezuelaDb() {
  return venezuelaDb;
}

function setImgWithFallback(imgEl, primarySrc, fallbackSrc) {
  if (!imgEl) return;
  imgEl.onerror = () => {
    if (imgEl.dataset.fallbackApplied === "1") return;
    imgEl.dataset.fallbackApplied = "1";
    imgEl.src = fallbackSrc;
  };
  imgEl.dataset.fallbackApplied = "0";
  imgEl.src = primarySrc || fallbackSrc;
}

export function buildSplitIllustrationMarkup(oSlug, oName, dSlug, dName) {
  const safeOriginArt = escapeAttr(getCityArt(oSlug));
  const safeDestArt = escapeAttr(getCityArt(dSlug));
  const safeOriginAlt = escapeAttr(`Ilustración ${oName}`);
  const safeDestAlt = escapeAttr(`Ilustración ${dName}`);

  return `
    <img class="art-split-img art-split-left" src="${safeOriginArt}" alt="${safeOriginAlt}" />
    <img class="art-split-img art-split-right" src="${safeDestArt}" alt="${safeDestAlt}" />
    <div class="art-top-scrim"></div>
    <svg class="art-overlay-svg" viewBox="0 0 360 192" preserveAspectRatio="none" aria-hidden="true">
      <line x1="201.6" y1="0" x2="158.4" y2="192" stroke="#ffffff" stroke-width="2.6" opacity="0.95" />
      <path d="M22,175 Q180,168 338,175" fill="none" stroke="#ffc757" stroke-width="2" stroke-dasharray="5 5" opacity="0.92" />
      <circle cx="22" cy="175" r="4" fill="#ffc757" />
      <circle cx="338" cy="175" r="4" fill="#ff7648" />
      <g transform="translate(138, 144)">
        <ellipse cx="42" cy="28" rx="38" ry="3.5" fill="#000000" opacity="0.38" />
        <rect x="0" y="0" width="84" height="27" rx="7" fill="#ffffff" stroke="#0c1730" stroke-width="1.4" />
        <path d="M4,5 L58,5 L58,14 L4,14 Z" fill="#18315c" />
        <path d="M61,5 L78,5 Q82,5 82,9 L82,14 L61,14 Z" fill="#38bdf8" />
        <path d="M62,6 L74,6 L68,13 L62,13 Z" fill="#bae6fd" opacity="0.55" />
        <rect x="0" y="16" width="84" height="4.5" fill="#ff8c00" />
        <rect x="78" y="21" width="5" height="2.5" rx="1" fill="#fde047" />
        <circle cx="18" cy="27" r="4.8" fill="#0c1730" stroke="#ffffff" stroke-width="1.5" />
        <circle cx="66" cy="27" r="4.8" fill="#0c1730" stroke="#ffffff" stroke-width="1.5" />
      </g>
    </svg>
  `;
}

/**
 * Rellena el Boleto Viral 9:16 con los datos del viaje, pasajero y base geográfica.
 */
export function renderViralBoardingPass({ trip, seat, pax, code }) {
  const db = venezuelaDb;
  const destinos = db?.destinos || [];
  const oObj = destinos.find((d) => d.slug === trip.oSlug) || BARINAS_FALLBACK;
  const dObj = destinos.find((d) => d.slug === trip.dSlug) || destinos[0] || BARINAS_FALLBACK;

  const routeKey = `${trip.oSlug}-${trip.dSlug}`;
  const reverseKey = `${trip.dSlug}-${trip.oSlug}`;
  const routeInfo =
    db?.rutas_google_maps?.[routeKey] ||
    EXTRA_ROUTES[routeKey] ||
    (db?.rutas_google_maps?.[reverseKey]
      ? { km: db.rutas_google_maps[reverseKey].km, mins: db.rutas_google_maps[reverseKey].mins }
      : { km: 240, mins: 240 });

  const hrs = Math.floor(routeInfo.mins / 60);
  const mins = routeInfo.mins % 60;
  const durText = `${hrs}H ${String(mins).padStart(2, "0")}M`;

  const originLabel = trip.origenShort || trip.origen;
  const destLabel = trip.destino;

  document.getElementById("lblOriginName").textContent = originLabel;
  document.getElementById("lblOriginCode").textContent = `(${trip.oCode})`;
  document.getElementById("lblDestName").textContent = destLabel;
  document.getElementById("lblDestCode").textContent = `(${trip.dCode})`;

  document.getElementById("splitIllustration").innerHTML = buildSplitIllustrationMarkup(
    trip.oSlug,
    originLabel,
    trip.dSlug,
    destLabel
  );

  document.getElementById("routeStrip").textContent =
    `${routeInfo.km.toLocaleString("es-VE")} KM · RUTA ${originLabel.toUpperCase()} (${trip.oCode}) → ${destLabel.toUpperCase()} (${trip.dCode})`;

  document.getElementById("outPax").textContent = (pax.nombre || "PASAJERO").toUpperCase();
  document.getElementById("outDate").textContent = fmtShortDate(trip.fecha);
  document.getElementById("outTime").textContent = trip.hora12;
  document.getElementById("outSeat").textContent = seat;
  document.getElementById("outGate").textContent = trip.anden;
  document.getElementById("outCode").textContent = code;

  document.getElementById("statKm").textContent = `${routeInfo.km.toLocaleString("es-VE")} KM`;
  document.getElementById("statAlt").textContent =
    `${(oObj.altitud_m ?? 1630).toLocaleString("es-VE")}m → ${(dObj.altitud_m ?? 479).toLocaleString("es-VE")}m`;
  document.getElementById("statTemp").textContent =
    `${oObj.temp_promedio_c ?? 18}°C → ${dObj.temp_promedio_c ?? 28}°C`;
  document.getElementById("statClimate").textContent = dObj.clima || "Cálido";
  document.getElementById("statDur").textContent = durText;

  const tagline =
    routeInfo.frase ||
    `“${oObj.frases?.como_origen || `Saliendo de ${originLabel}`} ${dObj.frases?.como_destino || `rumbo a ${destLabel}`}. ¡Feliz viaje!”`;
  document.getElementById("outTagline").textContent = tagline;
  document.getElementById("privacyDestText").textContent =
    `¡Nos vemos en ${destLabel}! Compra en Bs a tasa BCV`;

  // Collage fotográfico con respaldo automático a las ilustraciones locales si falla la red
  const oFotos = oObj.fotos_reales_collage || BARINAS_FALLBACK.fotos_reales_collage;
  const dFotos = dObj.fotos_reales_collage || BARINAS_FALLBACK.fotos_reales_collage;
  const oArt = getCityArt(trip.oSlug);
  const dArt = getCityArt(trip.dSlug);

  setImgWithFallback(document.getElementById("imgTopBackdrop"), dFotos.backdrop, dArt);
  setImgWithFallback(document.getElementById("imgRightBackdrop"), dFotos.rightStrip, dArt);
  setImgWithFallback(document.getElementById("imgPolOrigin"), oFotos.pol1, oArt);
  setImgWithFallback(document.getElementById("imgPolDestMid"), dFotos.pol2, dArt);
  setImgWithFallback(document.getElementById("imgPolDestBot"), dFotos.pol3, dArt);

  document.getElementById("capPolOrigin").textContent =
    (oObj.captions && oObj.captions[0]) || originLabel;
  document.getElementById("capPolDestMid").textContent =
    (dObj.captions && dObj.captions[1]) || destLabel;
  document.getElementById("capPolDestBot").textContent =
    (dObj.captions && dObj.captions[2]) || `${destLabel}, llegada`;
  document.getElementById("journalNote").textContent =
    dObj.nota_diario || `A ${destLabel}`;

  // Notas de abordaje seguras (escapadas)
  const docLabel = `${escapeHtml(pax.letra)}-${escapeHtml(pax.cedula)}`;
  document.getElementById("boardingNotes").innerHTML = `
    <strong>Punto de salida:</strong> ${escapeHtml(trip.termO)} (Andén ${escapeHtml(trip.anden)})<br />
    <strong>Operador:</strong> ${escapeHtml(trip.operador)} · Preséntate 30 min antes con tu documento <strong>${docLabel}</strong>.
  `;
}
