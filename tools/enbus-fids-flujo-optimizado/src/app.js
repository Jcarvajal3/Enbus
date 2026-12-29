import {
  loadVenezuelaDb,
  renderViralBoardingPass,
} from "./boarding-pass.js";
import {
  DEMO_PASSENGERS,
  FAQS,
  SHARED_BOLETO_BASE,
  TAKEN_SEATS,
  TASA_BCV,
  buildPackages,
  buildTrips,
  resolveOriginMeta,
} from "./data.js";
import { calcularPlanCuotas } from "./installments.js";
import {
  copyToClipboard,
  escapeAttr,
  escapeHtml,
  fmtBs,
  fmtUsd,
  generateBoardingCode,
  getVenezuelaIsoDate,
  isValidCedula,
  isValidPagoMovilRef,
  isValidPassengerName,
  isValidVePhone,
  isValidZelleRef,
  norm,
} from "./utils.js";

const TRIPS = buildTrips();
const PKGS = buildPackages();

const state = {
  // FIDS
  fidsDebounceId: null,
  toastTimerId: null,

  // Packages marketplace
  activePkgCat: "all",
  userOriginCity: "",
  selectedPkg: null,
  selectedPkgDateIdx: 0,
  selectedPkgQty: 2,
  selectedPkgPlan: "full", // "full" | "cuotas"
  selectedPkgFreq: "quincenal", // "semanal" | "quincenal"
  selectedPkgInicialUsd: null,

  // Unified booking modal
  bookingMode: "bus", // "bus" | "package"
  activeTrip: null,
  activePkgMaxCupos: 4,
  activeInstallmentPlan: null,
  activeInstallmentRatio: 0.3,
  selectedSeats: [],
  passengersBySeat: {},
  generatedCodes: {},
  currentStep: 1,
  payMethod: "pagomovil", // "pagomovil" | "zelle" | "taquilla"
  activeTicketIndex: 0,
  timerSeconds: 1800,
  timerInterval: null,
};

const $ = (id) => document.getElementById(id);

function fmtBsLocal(usd) {
  return fmtBs(usd, TASA_BCV);
}

function showToast(msg) {
  const el = $("toast");
  clearTimeout(state.toastTimerId);
  el.textContent = msg;
  el.classList.add("show");
  state.toastTimerId = setTimeout(() => el.classList.remove("show"), 3500);
}

function syncBodyScrollLock() {
  const anyOpen = ["pkgDetailBackdrop", "bookingBackdrop", "contractBackdrop"].some((id) =>
    $(id).classList.contains("open")
  );
  document.body.classList.toggle("modal-open", anyOpen);
}

/* ==================== CLOCK & MAIN NAVIGATION ==================== */
function updateClock() {
  const now = new Date();
  $("fidsClock").textContent =
    now.toLocaleTimeString("es-VE", {
      timeZone: "America/Caracas",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) + " VE";
}

function switchMainTab(tabName) {
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  ["pasajes", "encomiendas", "paquetes", "ayuda"].forEach((view) => {
    $(`view-${view}`).classList.toggle("hidden", view !== tabName);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ==================== VIEW 1: FIDS MONITOR ==================== */
function clearFidsField(id) {
  $(id).value = "";
  triggerFidsFilter();
}

function quickSetFids(origin, dest) {
  $("fOrigin").value = origin;
  $("fDest").value = dest;
  $("fDate").value = "";
  triggerFidsFilter();
}

function triggerFidsFilter() {
  const wrap = $("fidsWrap");
  wrap.classList.add("filtering");
  clearTimeout(state.fidsDebounceId);
  state.fidsDebounceId = setTimeout(() => {
    renderFids();
    wrap.classList.remove("filtering");
  }, 160);
}

function renderFids() {
  const oRaw = $("fOrigin").value.trim();
  const dRaw = $("fDest").value.trim();
  const dateRaw = $("fDate").value.trim();

  $("clrOrigin").classList.toggle("visible", Boolean(oRaw));
  $("clrDest").classList.toggle("visible", Boolean(dRaw));
  $("clrDate").classList.toggle("visible", Boolean(dateRaw));

  const oQ = norm(oRaw);
  const dQ = norm(dRaw);

  const list = TRIPS.filter((t) => {
    if (oQ && !norm(t.origen).includes(oQ) && !norm(t.oCode).includes(oQ)) return false;
    if (dQ && !norm(t.destino).includes(dQ) && !norm(t.dCode).includes(dQ)) return false;
    if (dateRaw && t.fecha !== dateRaw) return false;
    return true;
  });

  const activeFilters = [];
  if (oRaw) activeFilters.push(`Origen: ${oRaw}`);
  if (dRaw) activeFilters.push(`Destino: ${dRaw}`);
  if (dateRaw) activeFilters.push(`Fecha: ${dateRaw}`);

  $("fidsFilterLabel").textContent =
    activeFilters.length > 0
      ? `Filtrando en vivo → ${activeFilters.join(" · ")}`
      : "Mostrando todas las próximas salidas disponibles (escribe Origen, Destino o Fecha para filtrar)";

  $("fidsCountBadge").textContent = `${list.length} SALIDA${list.length === 1 ? "" : "S"}`;

  const tbody = $("fidsBody");
  if (list.length === 0) {
    const label = `${oRaw || "Cualquier origen"} → ${dRaw || "Cualquier destino"}`;
    const safeLabel = escapeHtml(label);
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="padding:0;">
          <div class="fids-empty">
            <div>
              <span class="fids-status st-warn">0 SALIDAS DIRECTAS</span>
              <h3 style="margin-top:10px;font-size:18px;font-weight:800;color:#fff;">
                Aún no hay salidas programadas para ${safeLabel}
              </h3>
              <p style="margin-top:6px;font-size:13px;color:#b9c3d6;">
                Explora nuestras salidas activas en el monitor con 1 clic o activa una alerta inmediata:
              </p>
              <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">
                <button class="chip-dark" type="button" data-quick-origin="Mérida" data-quick-dest="">Ver todas desde Mérida</button>
                <button class="chip-dark" type="button" data-quick-origin="Barinas" data-quick-dest="">Ver todas desde Barinas</button>
                <button class="chip-dark" type="button" data-quick-origin="" data-quick-dest="Valencia">Ver llegadas a Valencia</button>
                <button class="chip-dark" type="button" data-quick-origin="" data-quick-dest="">Mostrar todo el tablero</button>
              </div>
            </div>
            <div class="fids-empty-card">
              <strong style="font-size:13px;color:var(--gold);">Avísame cuando abran esta ruta</strong>
              <input id="fidsAlertInput" type="tel" placeholder="Tu WhatsApp (ej: 0414-1234567)" aria-label="WhatsApp para alerta de ruta" />
              <div id="fidsAlertErr" class="fids-empty-err hidden">Ingresa un número de WhatsApp venezolano válido (ej: 0414-1234567).</div>
              <button id="btnFidsAlert" class="btn-fids" type="button" data-alert-route="${escapeAttr(label)}">
                Activar alerta en 1 clic
              </button>
            </div>
          </div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list
    .map(
      (t) => `
      <tr>
        <td>
          <div class="fids-time mono">${escapeHtml(t.hora)}</div>
          <div class="fids-date mono">${escapeHtml(t.fechaTxt)} · ${escapeHtml(t.dur)}</div>
        </td>
        <td>
          <div class="fids-route-main">
            <span>${escapeHtml(t.origen)}</span>
            <span class="fids-code mono">${escapeHtml(t.oCode)}</span>
            <span class="fids-arrow">→</span>
            <span>${escapeHtml(t.destino)}</span>
            <span class="fids-code mono">${escapeHtml(t.dCode)}</span>
          </div>
          <div class="fids-terminals">${escapeHtml(t.termO)} → ${escapeHtml(t.termD)}</div>
        </td>
        <td>
          <div class="fids-operator">${escapeHtml(t.operador)}</div>
          <div class="fids-amenities">${escapeHtml(t.bus)}</div>
        </td>
        <td><span class="fids-status ${escapeAttr(t.stClass)}">${escapeHtml(t.estado)}</span></td>
        <td><div class="fids-seats mono">${t.libres} libres<small>Sin login</small></div></td>
        <td>
          <div class="fids-price-usd mono">${escapeHtml(fmtUsd(t.usd))}</div>
          <div class="fids-price-bs mono">≈ ${escapeHtml(fmtBsLocal(t.usd))}</div>
        </td>
        <td style="text-align:right;">
          <button class="btn-fids" type="button" data-open-trip="${escapeAttr(t.id)}">Elegir asiento →</button>
        </td>
      </tr>
    `
    )
    .join("");
}

/* ==================== VIEW 2: ENCOMIENDAS ==================== */
function renderEncomiendas() {
  const o = $("eOrigin").value === "merida" ? "Mérida" : "Barinas";
  const d = $("eDest").value;
  const sz = $("eSize").value;
  const prices = { sobre: 6, caja_s: 12, caja_m: 22 };
  const out = $("encomiendaOutput");

  if (d === "valencia") {
    const waText = encodeURIComponent(`Hola EnBus, quiero enviar encomienda de ${o} a Valencia`);
    out.innerHTML = `
      <div class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;border:1.5px dashed #e0b354;">
        <div>
          <span class="tag tag-coral">SIN COBERTURA ACTIVA · RECUPERACIÓN 1-CLIC</span>
          <h3 style="margin-top:8px;font-size:18px;font-weight:800;">
            Aún no hay cooperativa de encomiendas para ${escapeHtml(o)} → Valencia
          </h3>
          <p style="font-size:13px;color:var(--muted);margin-top:4px;">
            Coordina tu envío por WhatsApp o únete a la lista de espera operativa.
          </p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <a class="btn-wa" href="https://wa.me/584121234567?text=${waText}" target="_blank" rel="noopener noreferrer">
            Coordinar por WhatsApp
          </a>
          <button class="btn-gold" type="button" data-toast="${escapeAttr(`✓ Anotado en lista de espera ${o} → Valencia.`)}">
            Avisarme al abrir
          </button>
        </div>
      </div>
    `;
    return;
  }

  const usd = prices[sz] || 12;
  const destName = d === "barquisimeto" ? "Barquisimeto" : "Acarigua";
  const preGuia = generateBoardingCode("EN", getVenezuelaIsoDate(0), 372);
  out.innerHTML = `
    <div class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;">
      <div>
        <span class="tag tag-green">✓ COBERTURA ACTIVA · TRANSPORTE BARINAS C.A.</span>
        <h3 style="margin-top:8px;font-size:19px;font-weight:800;">
          Encomienda ${escapeHtml(o)} → ${escapeHtml(destName)} · ${escapeHtml(fmtUsd(usd))} (≈ ${escapeHtml(fmtBsLocal(usd))})
        </h3>
        <p style="font-size:13px;color:var(--muted);margin-top:4px;">
          Retiro seguro con cédula + PIN de 4 dígitos y rastreo en vivo.
        </p>
      </div>
      <button class="btn-gold" type="button" data-toast="${escapeAttr(`✓ Pre-guía generada: ${preGuia}.`)}">
        Generar código en 1 paso →
      </button>
    </div>
  `;
}

/* ==================== VIEW 3: PAQUETES MARKETPLACE ==================== */
function clearPkgOrigin() {
  $("pOriginInput").value = "";
  state.userOriginCity = "";
  renderPackages();
}

function clearPkgSearch() {
  $("pSearch").value = "";
  renderPackages();
}

function resetPkgFilters() {
  $("pOriginInput").value = "";
  state.userOriginCity = "";
  $("pSearch").value = "";
  $("pDur").value = "";
  $("pSort").value = "popular";
  state.activePkgCat = "all";
  document.querySelectorAll(".pkg-cat-chip").forEach((c) => {
    const active = c.dataset.cat === "all";
    c.classList.toggle("active", active);
    c.setAttribute("aria-selected", String(active));
  });
  renderPackages();
}

function renderPackages() {
  const originRaw = $("pOriginInput").value.trim();
  state.userOriginCity = originRaw;
  const qRaw = $("pSearch").value.trim();
  const q = norm(qRaw);
  const dur = $("pDur").value;
  const sort = $("pSort").value;

  $("clrPOrigin").classList.toggle("visible", Boolean(originRaw));
  $("clrPSearch").classList.toggle("visible", Boolean(qRaw));

  const list = PKGS.filter((p) => {
    if (q && !norm(`${p.titulo} ${p.label} ${p.oName} ${p.categoria}`).includes(q)) return false;
    if (dur && p.tipo !== dur) return false;
    if (state.activePkgCat === "fullday" && p.tipo !== "FULL_DAY") return false;
    if (state.activePkgCat !== "all" && state.activePkgCat !== "fullday" && p.categoria !== state.activePkgCat) {
      return false;
    }
    return true;
  });

  if (sort === "price_asc") list.sort((a, b) => a.usd - b.usd);
  else if (sort === "rating_desc") list.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews);
  else list.sort((a, b) => b.reviews - a.reviews);

  if (originRaw) {
    const oq = norm(originRaw);
    list.sort((a, b) => {
      const aMatch = oq.includes(norm(a.oName)) || norm(a.oName).includes(oq) ? 1 : 0;
      const bMatch = oq.includes(norm(b.oName)) || norm(b.oName).includes(oq) ? 1 : 0;
      return bMatch - aMatch;
    });
  }

  $("pkgCountLabel").textContent = originRaw
    ? `Mostrando ${list.length} experiencia${list.length === 1 ? "" : "s"} · Tu origen: ${originRaw}`
    : `Mostrando ${list.length} experiencia${list.length === 1 ? "" : "s"} verificada${list.length === 1 ? "" : "s"}`;

  const grid = $("pkgGrid");
  if (list.length === 0) {
    grid.innerHTML = `
      <div class="card" style="grid-column:1 / -1;text-align:center;padding:34px 20px;">
        <div style="font-size:30px;margin-bottom:8px;">🗺️</div>
        <h3 style="font-size:18px;font-weight:800;">No encontramos paquetes con ese filtro</h3>
        <p style="font-size:13px;color:var(--muted);margin-top:4px;">
          Prueba limpiando los filtros o explora todas nuestras experiencias activas.
        </p>
        <button class="btn-gold" type="button" style="margin-top:14px;" data-reset-pkg-filters="1">
          Mostrar los ${PKGS.length} paquetes activos
        </button>
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map((p) => {
      const minIni = Math.round(p.usd * 30) / 100;
      const originBadge = originRaw
        ? norm(originRaw).includes(norm(p.oName))
          ? `🚌 Salida directa · ${originRaw}`
          : `🚌 Salida ${p.oName} (conexión ${originRaw})`
        : `🚌 Salida desde ${p.oName}`;

      return `
        <article class="pkg-card-elite" tabindex="0" role="button" aria-label="Ver detalles de ${escapeAttr(p.titulo)}" data-open-pkg="${escapeAttr(p.id)}">
          <div class="pkg-media">
            <img src="${escapeAttr(p.imgMain)}" data-fallback="${escapeAttr(p.imgFallback)}" alt="${escapeAttr(p.titulo)}" loading="lazy" />
            <div class="pkg-media-scrim"></div>
            <div class="pkg-media-top">
              <span class="pkg-badge-pill ${escapeAttr(p.badgeClass)}">${escapeHtml(p.badge)}</span>
              <span class="pkg-badge-pill pkg-badge-dark">${escapeHtml(p.tipoTxt)}</span>
            </div>
            <div class="pkg-media-bot">
              <span>📍 ${escapeHtml(p.label)}</span>
              <span>Cuotas semanales / quinc.</span>
            </div>
          </div>
          <div class="pkg-body-elite">
            <div class="pkg-rating-row">
              <span class="pkg-origin-strip">${escapeHtml(originBadge)}</span>
              <span class="pkg-stars">★ ${p.rating.toFixed(1)} <span>(${p.reviews})</span></span>
            </div>
            <h3 class="pkg-title-elite">${escapeHtml(p.titulo)}</h3>
            <div class="pkg-inclusions">
              ${p.inclusionsShort.map((inc) => `<span class="pkg-inc-chip">${escapeHtml(inc)}</span>`).join("")}
            </div>
            <div class="pkg-card-foot">
              <div>
                <div class="pkg-price-label">Desde</div>
                <div class="pkg-price-usd mono">USD ${p.usd}</div>
                <div class="pkg-price-bs mono">≈ ${escapeHtml(fmtBsLocal(p.usd))} BCV</div>
                <div class="pkg-cuota-hint">o inicial desde ${escapeHtml(fmtUsd(minIni))} en cuotas</div>
              </div>
              <button class="btn-gold" type="button" style="padding:10px 14px;font-size:12.5px;" data-open-pkg="${escapeAttr(p.id)}">
                Ver itinerario →
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

/* ==================== PACKAGE DETAIL MODAL ==================== */
function openPkgDetail(pkgId) {
  const pkg = PKGS.find((p) => p.id === pkgId);
  if (!pkg) return;

  state.selectedPkg = pkg;
  state.selectedPkgDateIdx = 0;
  state.selectedPkgQty = Math.min(2, pkg.dates[0].cupos);
  state.selectedPkgPlan = "full";
  state.selectedPkgFreq = "quincenal";
  state.selectedPkgInicialUsd = Math.round(pkg.usd * state.selectedPkgQty * 30) / 100;

  const origInput = $("pdOriginInput");
  origInput.value = state.userOriginCity || pkg.oName;

  $("pdCategoryTag").textContent = `SALIDA DESDE ${pkg.oName.toUpperCase()} · ${pkg.tipoTxt.toUpperCase()}`;
  $("pdRatingTag").textContent = `★ ${pkg.rating.toFixed(1)} (${pkg.reviews} opiniones)`;
  $("pdTitle").textContent = pkg.titulo;
  $("pdSub").textContent = `Origen: ${origInput.value} → Destino: ${pkg.label} · ${pkg.operador}`;

  const setGalImg = (id, src) => {
    const img = $(id);
    img.dataset.fallback = pkg.imgFallback;
    img.dataset.fallbackApplied = "0";
    img.src = src || pkg.imgFallback;
  };
  setGalImg("pdImgMain", pkg.gallery[0]);
  setGalImg("pdImgSub1", pkg.gallery[1] || pkg.gallery[0]);
  setGalImg("pdImgSub2", pkg.gallery[2] || pkg.gallery[0]);

  $("pdQuickFacts").innerHTML = `
    <div class="pkg-fact-box"><span>Origen</span><strong id="pdFactOrigin">${escapeHtml(origInput.value)}</strong></div>
    <div class="pkg-fact-box"><span>Duración</span><strong>${escapeHtml(pkg.tipoTxt)}</strong></div>
    <div class="pkg-fact-box"><span>Cancelación</span><strong style="color:var(--green);">Gratis 24h</strong></div>
    <div class="pkg-fact-box"><span>Cuotas</span><strong>Sem. / Quinc.</strong></div>
  `;

  $("pdItinerary").innerHTML = pkg.itinerary
    .map(
      (it) => `
      <div class="itin-item">
        <span class="itin-dot"></span>
        <div class="itin-time mono">${escapeHtml(it.time)}</div>
        <div class="itin-title">${escapeHtml(it.title)}</div>
        <div class="itin-desc">${escapeHtml(it.desc)}</div>
      </div>
    `
    )
    .join("");

  $("pdIncludes").innerHTML = pkg.includes.map((i) => `<li>✓ ${escapeHtml(i)}</li>`).join("");
  $("pdExcludes").innerHTML = pkg.excludes.map((e) => `<li>✕ ${escapeHtml(e)}</li>`).join("");

  $("pdMeetingPoint").textContent = `${pkg.oName} · ${pkg.meetingPoint}`;
  $("pdMeetingNote").textContent = pkg.meetingNote;
  $("pdPriceUsd").textContent = fmtUsd(pkg.usd);
  $("pdPriceBs").textContent = `≈ ${fmtBsLocal(pkg.usd)} (tasa BCV)`;

  updatePdOriginHint();
  renderPkgDateAndQtyControls();
  updatePkgInstallmentsDisplay({ syncInputValue: true });

  $("pkgDetailBackdrop").classList.add("open");
  syncBodyScrollLock();
}

function closePkgDetail() {
  $("pkgDetailBackdrop").classList.remove("open");
  syncBodyScrollLock();
}

function updatePdOriginHint() {
  const pkg = state.selectedPkg;
  if (!pkg) return;
  const val = $("pdOriginInput").value.trim();
  const displayOrigin = val || pkg.oName;
  const fact = $("pdFactOrigin");
  if (fact) fact.textContent = displayOrigin;
  $("pdSub").textContent = `Origen: ${displayOrigin} → Destino: ${pkg.label} · ${pkg.operador}`;

  $("pdOriginHint").textContent =
    !val || norm(val).includes(norm(pkg.oName))
      ? `✓ Abordaje directo en ${pkg.meetingPoint}`
      : `✓ Origen registrado: ${val} (coordinamos conexión al punto de salida en ${pkg.oName})`;
}

function renderPkgDateAndQtyControls() {
  const pkg = state.selectedPkg;
  if (!pkg) return;

  const dt = pkg.dates[state.selectedPkgDateIdx] || pkg.dates[0];
  const maxQty = Math.min(4, dt.cupos);
  if (state.selectedPkgQty > maxQty) {
    state.selectedPkgQty = maxQty;
  }

  $("pdDateList").innerHTML = pkg.dates
    .map(
      (d, idx) => `
      <button type="button" class="date-chip-btn ${idx === state.selectedPkgDateIdx ? "active" : ""}" data-pkg-date-idx="${idx}" aria-pressed="${idx === state.selectedPkgDateIdx}">
        <div style="text-align:left;">
          <strong style="font-size:13px;color:var(--ink);">${escapeHtml(d.label)}</strong>
          <div style="font-size:11px;color:var(--muted);">Salida ${escapeHtml(d.hora12)}</div>
        </div>
        <span class="tag ${d.cupos <= 6 ? "tag-coral" : "tag-green"}">${d.cupos} cupos</span>
      </button>
    `
    )
    .join("");

  $("pdQtyNum").textContent = String(state.selectedPkgQty);
  $("pdQtySub").textContent = state.selectedPkgQty === 1 ? "viajero" : "viajeros";
  $("btnQtyMinus").disabled = state.selectedPkgQty <= 1;
  $("btnQtyPlus").disabled = state.selectedPkgQty >= maxQty;
}

/**
 * Actualiza el panel de cuotas y totales SIN recrear el <input id="pdInicialUsdInput">,
 * preservando foco y posición del cursor al escribir.
 */
function updatePkgInstallmentsDisplay({ syncInputValue = false } = {}) {
  const pkg = state.selectedPkg;
  if (!pkg) return;

  const dt = pkg.dates[state.selectedPkgDateIdx] || pkg.dates[0];
  const totalUsd = pkg.usd * state.selectedPkgQty;

  const isCuotas = state.selectedPkgPlan === "cuotas";
  $("btnPlanFull").classList.toggle("active", !isCuotas);
  $("btnPlanFull").setAttribute("aria-selected", String(!isCuotas));
  $("btnPlanCuotas").classList.toggle("active", isCuotas);
  $("btnPlanCuotas").setAttribute("aria-selected", String(isCuotas));

  const cuotasBox = $("pdCuotasBox");
  if (!isCuotas) {
    cuotasBox.classList.add("hidden");
    $("pdTotalLabel").textContent = "Total transparente";
    $("pdTotalUsd").textContent = fmtUsd(totalUsd);
    $("pdTotalBs").textContent = `≈ ${fmtBsLocal(totalUsd)} (BCV)`;
    $("btnStartPkgCheckout").textContent =
      `Reservar ${state.selectedPkgQty} cupo${state.selectedPkgQty > 1 ? "s" : ""} ahora →`;
    return;
  }

  cuotasBox.classList.remove("hidden");
  const plan = calcularPlanCuotas(totalUsd, dt.iso, state.selectedPkgInicialUsd, state.selectedPkgFreq);

  if (!plan.eligible) {
    $("pdCuotasIneligible").textContent = `⚠️ ${plan.reason}`;
    $("pdCuotasIneligible").classList.remove("hidden");
    $("pdCuotasEligible").classList.add("hidden");
    $("pdTotalLabel").textContent = "Total transparente";
    $("pdTotalUsd").textContent = fmtUsd(totalUsd);
    $("pdTotalBs").textContent = `≈ ${fmtBsLocal(totalUsd)} (BCV)`;
    $("btnStartPkgCheckout").textContent =
      `Reservar ${state.selectedPkgQty} cupo${state.selectedPkgQty > 1 ? "s" : ""} ahora →`;
    return;
  }

  $("pdCuotasIneligible").classList.add("hidden");
  $("pdCuotasEligible").classList.remove("hidden");

  $("btnFreqSemanal").classList.toggle("active", state.selectedPkgFreq === "semanal");
  $("btnFreqSemanal").setAttribute("aria-selected", String(state.selectedPkgFreq === "semanal"));
  $("btnFreqQuincenal").classList.toggle("active", state.selectedPkgFreq === "quincenal");
  $("btnFreqQuincenal").setAttribute("aria-selected", String(state.selectedPkgFreq === "quincenal"));

  $("pdInicialMinLabel").textContent = `Inicial en USD (Mín. ${fmtUsd(plan.minInicialUsd)})`;
  $("pdInicialPctLabel").textContent = `${plan.inicialPct}% del total`;

  const inp = $("pdInicialUsdInput");
  inp.min = String(plan.minInicialUsd);
  inp.max = String(plan.maxInicialUsd);
  if (syncInputValue) {
    inp.value = String(plan.inicialUsd);
  }

  const fb = $("pdInicialFeedback");
  if (plan.belowMin) {
    fb.textContent = `El mínimo de inicial es ${fmtUsd(plan.minInicialUsd)} (30%). Se calculará desde ese mínimo.`;
    fb.classList.remove("hidden");
  } else if (plan.aboveMax) {
    fb.textContent = `El máximo en cuotas es ${fmtUsd(plan.maxInicialUsd)} (para pagar el 100%, elige «Pago completo»).`;
    fb.classList.remove("hidden");
  } else {
    fb.classList.add("hidden");
  }

  const freqWord =
    plan.freq === "semanal"
      ? plan.numCuotas > 1
        ? "semanales"
        : "semanal"
      : plan.numCuotas > 1
        ? "quincenales"
        : "quincenal";

  $("pdCuotasSummaryText").innerHTML = `
    Te quedan <strong>${plan.numCuotas} cuota${plan.numCuotas > 1 ? "s" : ""} ${freqWord}</strong>
    de <strong class="mono">${escapeHtml(fmtUsd(plan.cuotas[0].usd))}</strong>
    (última: <strong>${escapeHtml(plan.limitFechaTxt)}</strong>, 7 días antes del viaje):
  `;

  $("pdCuotaSchedule").innerHTML = `
    <div class="cuota-row inicial">
      <span><strong>Hoy · Inicial (${plan.inicialPct}%)</strong></span>
      <span class="mono"><strong>${escapeHtml(fmtUsd(plan.inicialUsd))}</strong></span>
    </div>
    ${plan.cuotas
      .map(
        (c, idx) => `
        <div class="cuota-row ${idx === plan.cuotas.length - 1 ? "final-due" : ""}">
          <span>${escapeHtml(c.label)} · <strong>${escapeHtml(c.fechaTxt)}</strong></span>
          <span class="mono"><strong>${escapeHtml(fmtUsd(c.usd))}</strong></span>
        </div>
      `
      )
      .join("")}
  `;

  $("pdTotalLabel").textContent = `Inicial hoy (${plan.inicialPct}%)`;
  $("pdTotalUsd").textContent = fmtUsd(plan.inicialUsd);
  $("pdTotalBs").textContent = `≈ ${fmtBsLocal(plan.inicialUsd)} · Total ${fmtUsd(totalUsd)}`;
  $("btnStartPkgCheckout").textContent = `Reservar hoy con ${fmtUsd(plan.inicialUsd)} de inicial →`;
}

/* ==================== UNIFIED BOOKING ENGINE (BUS & PACKAGES) ==================== */
function getAmountDueUsd() {
  if (!state.activeTrip) return 0;
  const fullUsd = state.selectedSeats.length * state.activeTrip.usd;
  if (state.bookingMode === "package" && state.activeInstallmentPlan?.eligible) {
    return state.activeInstallmentPlan.inicialUsd;
  }
  return fullUsd;
}

function recalcActivePackageInstallmentPlan() {
  if (state.bookingMode !== "package" || !state.activeInstallmentPlan || !state.activeTrip) return;
  const newTotal = state.selectedSeats.length * state.activeTrip.usd;
  const ratio = state.activeInstallmentRatio || 0.3;
  const scaledInicial = Math.round(newTotal * ratio * 100) / 100;
  const updated = calcularPlanCuotas(
    newTotal,
    state.activeTrip.fecha,
    scaledInicial,
    state.activeInstallmentPlan.freq
  );
  state.activeInstallmentPlan = updated.eligible ? updated : null;
}

function resetBookingTransientFields() {
  clearInterval(state.timerInterval);
  $("bmTimer").classList.add("hidden");
  $("payRef").value = "";
  $("payRefErr").classList.add("hidden");
  $("zelleRef").value = "";
  $("zelleRefErr").classList.add("hidden");
  $("buyerPhone").value = "";
  $("buyerPhoneErr").classList.add("hidden");

  // Consentimiento explícito: el contrato no viene pre-marcado por defecto
  $("chkAcceptTerms").checked = false;
  $("termsAcceptBox").classList.remove("has-error");
  $("termsErr").classList.add("hidden");

  // Restaurar vista del boleto 9:16 por defecto
  $("bpPrivacyToggle").checked = false;
  $("ticketCard").classList.remove("privacy-on");
  $("btnModeStory").classList.add("active");
  $("btnModeTicket").classList.remove("active");
  $("storyStage").classList.remove("ticket-only");
  $("storyStageOuter").classList.remove("ticket-only-outer");
}

function openBusBooking(tripId) {
  const trip = TRIPS.find((t) => t.id === tripId);
  if (!trip) return;

  state.bookingMode = "bus";
  state.activeTrip = trip;
  state.activeInstallmentPlan = null;
  state.activePkgMaxCupos = 4;
  state.selectedSeats = [];
  state.passengersBySeat = {};
  state.generatedCodes = {};
  state.currentStep = 1;
  state.payMethod = "pagomovil";
  state.activeTicketIndex = 0;

  resetBookingTransientFields();

  $("busShell").classList.remove("hidden");
  $("step1Grid").classList.remove("single-col");
  $("btnAddPkgTraveler").classList.add("hidden");
  $("st1").innerHTML = `<span class="bm-step-num">1</span> Asiento y Pasajero`;
  $("bmTitle").textContent = `${trip.origen} (${trip.oCode}) → ${trip.destino} (${trip.dCode})`;
  $("bmSub").textContent = `${trip.operador} · ${trip.fechaTxt} ${trip.hora} · ${trip.bus}`;
  $("pmTitular").textContent = trip.operador;
  $("zelleTitular").textContent = trip.operador;
  $("taqTerminal").textContent = trip.termO;

  selectPayMethod("pagomovil");
  renderSeatGrid();
  renderPaxCards(false);
  syncBookingStep();

  $("bookingBackdrop").classList.add("open");
  syncBodyScrollLock();
}

function openPackageBooking() {
  const pkg = state.selectedPkg;
  if (!pkg) return;

  const dt = pkg.dates[state.selectedPkgDateIdx] || pkg.dates[0];
  const totalUsd = pkg.usd * state.selectedPkgQty;
  const plan =
    state.selectedPkgPlan === "cuotas"
      ? calcularPlanCuotas(totalUsd, dt.iso, state.selectedPkgInicialUsd, state.selectedPkgFreq)
      : null;

  const originMeta = resolveOriginMeta(
    $("pdOriginInput").value.trim(),
    pkg.oSlug,
    pkg.oCode,
    pkg.oName
  );

  closePkgDetail();

  state.bookingMode = "package";
  state.activeInstallmentPlan = plan && plan.eligible ? plan : null;
  state.activeInstallmentRatio =
    plan && plan.eligible && totalUsd > 0 ? plan.inicialUsd / totalUsd : 0.3;
  state.activePkgMaxCupos = Math.min(4, dt.cupos);
  state.activeTrip = {
    id: pkg.id,
    origen: originMeta.fullName,
    origenShort: originMeta.shortName,
    oSlug: originMeta.slug,
    oCode: originMeta.code,
    destino: pkg.dName,
    dSlug: pkg.dSlug,
    dCode: pkg.dCode,
    termO: `${originMeta.fullName} · ${pkg.meetingPoint}`,
    termD: pkg.label,
    hora: dt.hora12,
    hora12: dt.hora12,
    fecha: dt.iso,
    fechaTxt: dt.label,
    dur: pkg.tipoTxt,
    operador: pkg.operador,
    bus: pkg.titulo,
    usd: pkg.usd,
    anden: "TOUR",
  };

  state.selectedSeats = Array.from({ length: state.selectedPkgQty }, (_, i) => `C${i + 1}`);
  state.passengersBySeat = {};
  state.selectedSeats.forEach((s) => {
    state.passengersBySeat[s] = { nombre: "", letra: "V", cedula: "" };
  });
  state.generatedCodes = {};
  state.currentStep = 1;
  state.payMethod = "pagomovil";
  state.activeTicketIndex = 0;

  resetBookingTransientFields();

  $("busShell").classList.add("hidden");
  $("step1Grid").classList.add("single-col");
  $("st1").innerHTML = `<span class="bm-step-num">1</span> Viajeros (${state.selectedSeats.length})`;
  $("bmTitle").textContent = pkg.titulo;
  $("bmSub").textContent = `Origen: ${originMeta.fullName} · ${dt.label} · ${dt.hora12}`;
  $("pmTitular").textContent = pkg.operador;
  $("zelleTitular").textContent = pkg.operador;
  $("taqTerminal").textContent = `${originMeta.fullName} (${pkg.meetingPoint})`;

  selectPayMethod("pagomovil");
  renderPaxCards(false);
  syncBookingStep();

  $("bookingBackdrop").classList.add("open");
  syncBodyScrollLock();
}

function closeBookingModal() {
  clearInterval(state.timerInterval);
  $("bookingBackdrop").classList.remove("open");
  syncBodyScrollLock();
}

function startCountdown() {
  clearInterval(state.timerInterval);
  state.timerSeconds = 1799;
  const el = $("bmTimer");
  el.classList.remove("hidden");

  const paint = () => {
    const m = String(Math.floor(state.timerSeconds / 60)).padStart(2, "0");
    const s = String(state.timerSeconds % 60).padStart(2, "0");
    el.textContent = `⏱ ${state.bookingMode === "package" ? "Cupos protegidos" : "Asientos protegidos"}: ${m}:${s}`;
  };
  paint();
  state.timerInterval = setInterval(() => {
    if (state.timerSeconds > 0) state.timerSeconds--;
    paint();
  }, 1000);
}

function renderSeatGrid() {
  let html = "";
  for (let r = 1; r <= 7; r++) {
    for (const c of ["A", "B", "", "C", "D"]) {
      if (!c) {
        html += `<div class="aisle-num mono">${r}</div>`;
      } else {
        const code = `${r}${c}`;
        const taken = TAKEN_SEATS.has(code);
        const sel = state.selectedSeats.includes(code);
        html += `<button type="button" class="seat ${taken ? "taken" : ""} ${sel ? "selected" : ""}" ${
          taken ? "disabled" : ""
        } data-seat-code="${code}" aria-pressed="${sel}" aria-label="Asiento ${code}${
          taken ? " ocupado" : sel ? " seleccionado" : " disponible"
        }">${code}</button>`;
      }
    }
  }
  $("seatGrid").innerHTML = html;
  updateBookingTotals();
}

function toggleSeat(code) {
  if (state.bookingMode === "package") {
    if (state.selectedSeats.length <= 1) {
      showToast("Debe haber al menos 1 viajero en la reserva del paquete.");
      return;
    }
    state.selectedSeats = state.selectedSeats.filter((s) => s !== code);
    delete state.passengersBySeat[code];
    recalcActivePackageInstallmentPlan();
    $("st1").innerHTML = `<span class="bm-step-num">1</span> Viajeros (${state.selectedSeats.length})`;
    renderPaxCards(false);
    updateBookingTotals();
    return;
  }

  if (state.selectedSeats.includes(code)) {
    state.selectedSeats = state.selectedSeats.filter((s) => s !== code);
  } else {
    if (state.selectedSeats.length >= 4) {
      showToast("Puedes reservar hasta 4 asientos en una sola compra.");
      return;
    }
    state.selectedSeats.push(code);
    if (!state.passengersBySeat[code]) {
      state.passengersBySeat[code] = { nombre: "", letra: "V", cedula: "" };
    }
  }
  renderSeatGrid();
  renderPaxCards(false);
}

function addPackageTraveler() {
  if (state.bookingMode !== "package") return;
  if (state.selectedSeats.length >= state.activePkgMaxCupos) {
    showToast(`Máximo ${state.activePkgMaxCupos} cupos disponibles para esta salida.`);
    return;
  }
  let n = 1;
  while (state.selectedSeats.includes(`C${n}`)) n++;
  const code = `C${n}`;
  state.selectedSeats.push(code);
  state.passengersBySeat[code] = { nombre: "", letra: "V", cedula: "" };
  recalcActivePackageInstallmentPlan();
  $("st1").innerHTML = `<span class="bm-step-num">1</span> Viajeros (${state.selectedSeats.length})`;
  renderPaxCards(false);
  updateBookingTotals();
}

function renderPaxCards(showErrors = false) {
  const container = $("paxCardsContainer");
  const contactBox = $("contactBox");
  const isPkg = state.bookingMode === "package";

  $("btnAddPkgTraveler").classList.toggle(
    "hidden",
    !isPkg || state.selectedSeats.length >= state.activePkgMaxCupos
  );

  if (state.selectedSeats.length === 0) {
    contactBox.classList.add("hidden");
    container.innerHTML = `
      <div class="pax-guide-empty">
        <div style="font-size:28px;margin-bottom:8px;">💺</div>
        <h4 style="font-size:15px;font-weight:800;">Paso 1: Toca tu asiento en el mapa</h4>
        <p style="font-size:13px;color:var(--muted);margin-top:4px;">
          Apenas selecciones un puesto libre a la izquierda, aparecerá aquí su ficha para ingresar nombre y cédula en segundos.
        </p>
      </div>
    `;
    return;
  }

  contactBox.classList.remove("hidden");
  container.innerHTML = state.selectedSeats
    .map((seat, idx) => {
      const p = state.passengersBySeat[seat] || { nombre: "", letra: "V", cedula: "" };
      const nameBad = showErrors && !isValidPassengerName(p.nombre);
      const cedBad = showErrors && !isValidCedula(p.letra, p.cedula);
      const badgeLabel = isPkg ? `Cupo ${seat}` : `Asiento ${seat}`;
      const canRemove = !isPkg || state.selectedSeats.length > 1;
      const safeSeat = escapeAttr(seat);

      return `
        <div class="pax-card ${nameBad || cedBad ? "has-error" : ""}">
          <div class="pax-card-head">
            <div class="seat-badge">
              <span class="seat-badge-num mono">${escapeHtml(badgeLabel)}</span>
              <span data-pax-title="${safeSeat}">${escapeHtml(p.nombre.trim() || `Pasajero ${idx + 1}`)}</span>
            </div>
            ${
              canRemove
                ? `<button type="button" class="clear-mini visible" data-remove-seat="${safeSeat}">Quitar</button>`
                : ""
            }
          </div>
          <div class="form-row-2">
            <div class="field">
              <label for="pax-name-${safeSeat}">Nombre y apellido</label>
              <input id="pax-name-${safeSeat}" type="text" value="${escapeAttr(p.nombre)}" placeholder="Ej: Alejandra Mendoza" data-pax-seat="${safeSeat}" data-pax-field="nombre" />
              ${nameBad ? `<div class="field-err">Escribe nombre y apellido (mínimo 3 letras).</div>` : ""}
            </div>
            <div class="field">
              <label for="pax-ced-${safeSeat}">Cédula / Pasaporte</label>
              <div class="cedula-group">
                <select aria-label="Tipo de documento ${safeSeat}" data-pax-seat="${safeSeat}" data-pax-field="letra">
                  <option value="V" ${p.letra === "V" ? "selected" : ""}>V</option>
                  <option value="E" ${p.letra === "E" ? "selected" : ""}>E</option>
                  <option value="P" ${p.letra === "P" ? "selected" : ""}>P</option>
                </select>
                <input id="pax-ced-${safeSeat}" class="mono" type="text" value="${escapeAttr(p.cedula)}" placeholder="${
                  p.letra === "P" ? "AB123456" : "24.123.456"
                }" data-pax-seat="${safeSeat}" data-pax-field="cedula" />
              </div>
              ${
                cedBad
                  ? `<div class="field-err">${
                      p.letra === "P"
                        ? "Ingresa un pasaporte válido (5–14 caracteres)."
                        : "Ingresa una cédula válida (6–9 dígitos)."
                    }</div>`
                  : ""
              }
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

function updateBookingTotals() {
  const count = state.selectedSeats.length;
  const dueUsd = getAmountDueUsd();
  const isCuotas = state.bookingMode === "package" && Boolean(state.activeInstallmentPlan?.eligible);

  let labelPrefix = "Elige al menos 1 asiento en el mapa";
  if (isCuotas) {
    labelPrefix = `Inicial hoy (${state.activeInstallmentPlan.inicialPct}%) · ${count} cupo${count > 1 ? "s" : ""}`;
  } else if (count > 0) {
    labelPrefix =
      state.bookingMode === "package"
        ? `Cupo(s): ${state.selectedSeats.join(", ")} · ${count} viajero${count > 1 ? "s" : ""}`
        : `Asiento(s): ${state.selectedSeats.join(", ")} · ${count} pasajero${count > 1 ? "s" : ""}`;
  }

  $("bmFootLabel").textContent = labelPrefix;
  $("bmFootTotal").textContent = `${fmtUsd(dueUsd)} · ${fmtBsLocal(dueUsd)}`;
  $("pmExactBs").textContent = fmtBsLocal(dueUsd);
  $("zelleExactUsd").textContent = fmtUsd(dueUsd);
  $("btnStepNext").disabled = state.currentStep === 1 && count === 0;
}

function selectPayMethod(method) {
  state.payMethod = method;
  document.querySelectorAll(".pay-method-btn").forEach((b) => {
    const active = b.dataset.pay === method;
    b.classList.toggle("active", active);
    b.setAttribute("aria-checked", String(active));
  });

  $("payPanelPagoMovil").classList.toggle("hidden", method !== "pagomovil");
  $("payPanelZelle").classList.toggle("hidden", method !== "zelle");
  $("payPanelTaquilla").classList.toggle("hidden", method !== "taquilla");

  const isCuotas = state.bookingMode === "package" && Boolean(state.activeInstallmentPlan?.eligible);
  const dueUsd = getAmountDueUsd();

  if (method === "taquilla") {
    $("taqBadge").textContent = isCuotas
      ? `APARTADO DE INICIAL (${fmtUsd(dueUsd)}) · 30 MINUTOS`
      : "APARTADO DIRECTO · 30 MINUTOS";
    $("taqHeading").textContent = isCuotas
      ? `Paga la inicial (${fmtUsd(dueUsd)}) en taquilla`
      : "No necesitas pagar ahora";
  }

  if (state.currentStep === 2) {
    $("btnStepNext").textContent =
      method === "taquilla"
        ? isCuotas
          ? `Apartar cupos (inicial ${fmtUsd(dueUsd)} en taquilla) →`
          : "Apartar por 30 min →"
        : isCuotas
          ? `Confirmar inicial (${fmtUsd(dueUsd)}) y emitir →`
          : "Confirmar pago y emitir boleto →";
  }
}

function syncBookingStep() {
  [1, 2, 3].forEach((n) => {
    $(`modalStep${n}`).classList.toggle("hidden", state.currentStep !== n);
    const pill = $(`st${n}`);
    pill.className = `bm-step ${state.currentStep === n ? "active" : state.currentStep > n ? "done" : ""}`;
    if (state.currentStep === n) {
      pill.setAttribute("aria-current", "step");
    } else {
      pill.removeAttribute("aria-current");
    }
  });

  $("bmFoot").classList.toggle("hidden", state.currentStep === 3);
  $("btnStepBack").classList.toggle("hidden", state.currentStep !== 2);

  if (state.currentStep === 1) {
    $("btnStepNext").textContent = "Continuar al pago →";
  } else if (state.currentStep === 2) {
    selectPayMethod(state.payMethod);

    const trip = state.activeTrip;
    const fullUsd = state.selectedSeats.length * trip.usd;
    const isCuotas = state.bookingMode === "package" && Boolean(state.activeInstallmentPlan?.eligible);
    const dueUsd = getAmountDueUsd();

    $("sumRoute").textContent = `Salida ${trip.origen} → ${trip.destino}`;
    $("sumDate").textContent = `${trip.fechaTxt} · ${trip.hora}`;
    $("sumOp").textContent = trip.operador;
    $("sumSeatsLabel").textContent = state.bookingMode === "package" ? "Cupos" : "Asiento(s)";
    $("sumSeats").textContent = state.selectedSeats.join(", ");
    $("sumPax").textContent = state.selectedSeats
      .map((s) => state.passengersBySeat[s]?.nombre.trim() || "Pasajero")
      .join(", ");

    const planRow = $("sumPlanRow");
    const schedBox = $("sumCuotasSchedule");
    if (isCuotas) {
      const plan = state.activeInstallmentPlan;
      planRow.classList.remove("hidden");
      schedBox.classList.remove("hidden");
      $("sumPlanVal").textContent = `Inicial ${plan.inicialPct}% + ${plan.cuotas.length} cuota${
        plan.cuotas.length > 1 ? "s" : ""
      } (${plan.freqLabel})`;
      schedBox.innerHTML = `
        <div style="font-weight:800;color:var(--ink);margin-bottom:6px;">
          Cronograma de cuotas (Total ${escapeHtml(fmtUsd(fullUsd))})
        </div>
        ${plan.cuotas
          .map(
            (c, i) => `
            <div style="display:flex;justify-content:space-between;padding:3px 0;${
              i === plan.cuotas.length - 1 ? "color:var(--gold-text);font-weight:800;" : "color:var(--muted);"
            }">
              <span>${escapeHtml(c.label)} (${escapeHtml(c.fechaTxt)})</span>
              <span class="mono">${escapeHtml(fmtUsd(c.usd))}</span>
            </div>
          `
          )
          .join("")}
        <div style="margin-top:5px;font-size:10.5px;color:var(--green);font-weight:700;">
          ✓ Última cuota vence 7 días antes del viaje
        </div>
      `;
      $("sumTotalLabel").textContent = `Inicial a pagar hoy (${plan.inicialPct}%)`;
    } else {
      planRow.classList.add("hidden");
      schedBox.classList.add("hidden");
      $("sumTotalLabel").textContent = "Total a pagar";
    }

    $("sumTotalUsd").textContent = fmtUsd(dueUsd);
    $("sumTotalBs").textContent = `≈ ${fmtBsLocal(dueUsd)} (BCV)`;
  }

  updateBookingTotals();
}

function handleStepNext() {
  if (state.currentStep === 1) {
    if (!state.selectedSeats.length) {
      showToast("Selecciona al menos un asiento.");
      return;
    }

    let firstBadId = null;
    for (const seat of state.selectedSeats) {
      const p = state.passengersBySeat[seat] || { nombre: "", letra: "V", cedula: "" };
      if (!isValidPassengerName(p.nombre)) {
        firstBadId = `pax-name-${seat}`;
        break;
      }
      if (!isValidCedula(p.letra, p.cedula)) {
        firstBadId = `pax-ced-${seat}`;
        break;
      }
    }

    const phoneVal = $("buyerPhone").value.trim();
    const phoneBad = phoneVal.length > 0 && !isValidVePhone(phoneVal);
    $("buyerPhoneErr").classList.toggle("hidden", !phoneBad);

    if (firstBadId) {
      renderPaxCards(true);
      $(firstBadId)?.focus();
      showToast("Completa nombre y documento válidos para continuar.");
      return;
    }

    if (phoneBad) {
      $("buyerPhone").focus();
      showToast("Verifica el formato de tu WhatsApp.");
      return;
    }

    state.currentStep = 2;
    startCountdown();
    syncBookingStep();
    return;
  }

  if (state.currentStep === 2) {
    const chk = $("chkAcceptTerms");
    const tBox = $("termsAcceptBox");
    const tErr = $("termsErr");

    if (!chk.checked) {
      tBox.classList.add("has-error");
      tErr.classList.remove("hidden");
      chk.focus();
      showToast("Acepta el Contrato de Términos y Condiciones para continuar.");
      return;
    }
    tBox.classList.remove("has-error");
    tErr.classList.add("hidden");

    if (state.payMethod === "pagomovil") {
      const ref = $("payRef").value.trim();
      const ok = isValidPagoMovilRef(ref);
      $("payRefErr").classList.toggle("hidden", ok);
      if (!ok) {
        $("payRef").focus();
        return;
      }
    } else if (state.payMethod === "zelle") {
      const ref = $("zelleRef").value.trim();
      const ok = isValidZelleRef(ref);
      $("zelleRefErr").classList.toggle("hidden", ok);
      if (!ok) {
        $("zelleRef").focus();
        return;
      }
    }

    const prefix = state.bookingMode === "package" ? "EP" : "EB";
    state.selectedSeats.forEach((seat, idx) => {
      state.generatedCodes[seat] = generateBoardingCode(prefix, state.activeTrip.fecha, idx);
    });
    state.activeTicketIndex = 0;
    state.currentStep = 3;
    clearInterval(state.timerInterval);
    $("bmTimer").classList.add("hidden");

    renderConfirmationAndTicket();
    syncBookingStep();
  }
}

/* ==================== STEP 3: CONFIRMATION & VIRAL TICKET ==================== */
function renderConfirmationAndTicket() {
  const trip = state.activeTrip;
  const isTaquilla = state.payMethod === "taquilla";
  const isCuotas = state.bookingMode === "package" && Boolean(state.activeInstallmentPlan?.eligible);

  if (isTaquilla) {
    $("confirmHeadline").textContent = isCuotas
      ? "¡Cupos apartados! Paga tu inicial en taquilla"
      : "¡Asiento apartado por 30 min!";
    $("confirmSub").textContent = `Presenta este código en ${trip.termO} para completar ${
      isCuotas ? `tu inicial de ${fmtUsd(state.activeInstallmentPlan.inicialUsd)}` : "el pago"
    }.`;
  } else {
    $("confirmHeadline").textContent = isCuotas
      ? "¡Cupos asegurados! Inicial confirmada"
      : "¡Listo! Tu boleto EnBus está emitido";
    $("confirmSub").textContent = isCuotas
      ? `Abonaste ${fmtUsd(state.activeInstallmentPlan.inicialUsd)} hoy. Recuerda liquidar las cuotas pendientes antes del ${state.activeInstallmentPlan.limitFechaTxt}.`
      : "Pago reportado correctamente. Comparte tu tarjeta de embarque en Instagram Stories o guárdala para abordar.";
  }

  const steps = isTaquilla
    ? [
        { done: true, icon: "✓", text: state.bookingMode === "package" ? "Cupos apartados" : "Asiento apartado" },
        { done: false, icon: "2", text: "Paga en taquilla" },
        { done: false, icon: "3", text: "Boleto activo" },
      ]
    : isCuotas
      ? [
          { done: true, icon: "✓", text: "Inicial reportada" },
          { done: false, icon: "2", text: "Completa cuotas" },
          { done: false, icon: "3", text: "Aborda con QR" },
        ]
      : [
          { done: true, icon: "✓", text: "Pago enviado" },
          { done: true, icon: "✓", text: "Boleto emitido" },
          { done: false, icon: "3", text: "Aborda con QR" },
        ];

  $("confirmTimeline").innerHTML = steps
    .map(
      (s) =>
        `<div class="tl-item ${s.done ? "tl-done" : "tl-pend"}"><span class="tl-dot">${s.icon}</span><span class="tl-label">${escapeHtml(s.text)}</span></div>`
    )
    .join("");

  // Resumen de cuotas en paso 3 si aplica
  const instCard = $("confirmInstallmentCard");
  if (isCuotas) {
    const plan = state.activeInstallmentPlan;
    instCard.classList.remove("hidden");
    instCard.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <strong style="color:var(--ink);">📅 Plan de cuotas (${escapeHtml(plan.freqLabel)})</strong>
        <span class="tag tag-gold">Saldo: ${escapeHtml(fmtUsd(plan.saldoUsd))}</span>
      </div>
      ${plan.cuotas
        .map(
          (c) => `
          <div style="display:flex;justify-content:space-between;padding:3px 0;border-top:1px solid var(--line);">
            <span>${escapeHtml(c.label)} · <strong>${escapeHtml(c.fechaTxt)}</strong></span>
            <span class="mono"><strong>${escapeHtml(fmtUsd(c.usd))}</strong></span>
          </div>
        `
        )
        .join("")}
    `;
  } else {
    instCard.classList.add("hidden");
  }

  // Selector de pasajeros cuando hay >1 asiento/cupo
  const swWrap = $("paxSwitcherWrap");
  if (state.selectedSeats.length > 1) {
    swWrap.classList.remove("hidden");
    $("paxSwitcher").innerHTML = state.selectedSeats
      .map((seat, idx) => {
        const firstName = (state.passengersBySeat[seat]?.nombre || "Pasajero").trim().split(/\s+/)[0];
        const prefix = state.bookingMode === "package" ? "Cupo" : "Asiento";
        return `<button type="button" class="pax-pill-btn ${
          idx === state.activeTicketIndex ? "active" : ""
        }" data-ticket-idx="${idx}">${escapeHtml(prefix)} ${escapeHtml(seat)} · ${escapeHtml(firstName)}</button>`;
      })
      .join("");
  } else {
    swWrap.classList.add("hidden");
  }

  $("btnBackToFids").textContent =
    state.bookingMode === "package" ? "← Volver a Paquetes" : "← Volver al Monitor FIDS";

  const seat = state.selectedSeats[state.activeTicketIndex] || state.selectedSeats[0] || "2A";
  const pax = state.passengersBySeat[seat] || { nombre: "Alejandra Mendoza", letra: "V", cedula: "24.123.456" };
  const code = state.generatedCodes[seat] || generateBoardingCode("EB", trip.fecha, 0);

  renderViralBoardingPass({ trip, seat, pax, code });

  const waMsg = encodeURIComponent(
    `¡Listo mi viaje con EnBus! 🚌 ${trip.origen} → ${trip.destino} | ${
      state.bookingMode === "package" ? "Cupo" : "Asiento"
    } ${seat} | Código ${code} | ${trip.fechaTxt} ${trip.hora12}`
  );
  $("btnShareWa").href = `https://wa.me/?text=${waMsg}`;
}

/* ==================== CONTRACT MODAL ==================== */
function openContractModal() {
  $("contractBackdrop").classList.add("open");
  syncBodyScrollLock();
}

function closeContractModal() {
  $("contractBackdrop").classList.remove("open");
  syncBodyScrollLock();
}

function acceptContractFromModal() {
  const chk = $("chkAcceptTerms");
  if (chk) chk.checked = true;
  $("termsAcceptBox")?.classList.remove("has-error");
  $("termsErr")?.classList.add("hidden");
  closeContractModal();
  showToast("✓ Contrato de Términos y Condiciones aceptado.");
}

/* ==================== VIEW 4: /ayuda & FAQ ==================== */
function renderFaqs() {
  $("faqList").innerHTML = FAQS.map(
    (f, i) => `
      <div class="faq-item ${i === 0 ? "open" : ""}">
        <button class="faq-btn" type="button" aria-expanded="${i === 0}" data-faq-toggle="1">
          <span>${escapeHtml(f.q)}</span>
          <span class="faq-chevron" aria-hidden="true">▾</span>
        </button>
        <div class="faq-ans">${escapeHtml(f.a)}</div>
      </div>
    `
  ).join("");
}

/* ==================== EVENT WIRING (ZERO INLINE HANDLERS) ==================== */
function wireEvents() {
  // Captura global de fallos de carga de imágenes con data-fallback
  document.addEventListener(
    "error",
    (e) => {
      const target = e.target;
      if (target instanceof HTMLImageElement && target.dataset.fallback) {
        if (target.dataset.fallbackApplied === "1") return;
        target.dataset.fallbackApplied = "1";
        target.src = target.dataset.fallback;
      }
    },
    true
  );

  // Cerrar el modal superior con tecla Escape
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if ($("contractBackdrop").classList.contains("open")) {
      closeContractModal();
    } else if ($("bookingBackdrop").classList.contains("open")) {
      closeBookingModal();
    } else if ($("pkgDetailBackdrop").classList.contains("open")) {
      closePkgDetail();
    }
  });

  // Cerrar modales al hacer clic en el backdrop
  $("contractBackdrop").addEventListener("click", (e) => {
    if (e.target === $("contractBackdrop")) closeContractModal();
  });
  $("pkgDetailBackdrop").addEventListener("click", (e) => {
    if (e.target === $("pkgDetailBackdrop")) closePkgDetail();
  });
  $("bookingBackdrop").addEventListener("click", (e) => {
    if (e.target === $("bookingBackdrop")) closeBookingModal();
  });

  // Navegación principal y botones globales delegados
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchMainTab(btn.dataset.tab));
  });

  document.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const switchBtn = target.closest("[data-switch-tab]");
    if (switchBtn) {
      switchMainTab(switchBtn.dataset.switchTab);
      return;
    }

    const toastBtn = target.closest("[data-toast]");
    if (toastBtn) {
      showToast(toastBtn.dataset.toast);
      return;
    }

    const contractBtn = target.closest("[data-open-contract]");
    if (contractBtn) {
      openContractModal();
      return;
    }

    const clearBtn = target.closest("[data-clear-field]");
    if (clearBtn) {
      clearFidsField(clearBtn.dataset.clearField);
      return;
    }

    const faqBtn = target.closest("[data-faq-toggle]");
    if (faqBtn) {
      const item = faqBtn.closest(".faq-item");
      const open = item.classList.toggle("open");
      faqBtn.setAttribute("aria-expanded", String(open));
    }
  });

  // FIDS inputs & delegación en tabla
  ["fOrigin", "fDest", "fDate"].forEach((id) => {
    const el = $(id);
    el.addEventListener("input", triggerFidsFilter);
    el.addEventListener("change", triggerFidsFilter);
  });

  $("fidsBody").addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const tripBtn = target.closest("[data-open-trip]");
    if (tripBtn) {
      openBusBooking(tripBtn.dataset.openTrip);
      return;
    }

    const quickBtn = target.closest("[data-quick-origin]");
    if (quickBtn) {
      quickSetFids(quickBtn.dataset.quickOrigin || "", quickBtn.dataset.quickDest || "");
      return;
    }

    const alertBtn = target.closest("#btnFidsAlert");
    if (alertBtn) {
      const phone = $("fidsAlertInput")?.value.trim() || "";
      const errEl = $("fidsAlertErr");
      if (!isValidVePhone(phone)) {
        errEl?.classList.remove("hidden");
        $("fidsAlertInput")?.focus();
        return;
      }
      errEl?.classList.add("hidden");
      showToast(`✓ Alerta WhatsApp activada para ${alertBtn.dataset.alertRoute}.`);
    }
  });

  // Encomiendas
  ["eOrigin", "eDest", "eSize"].forEach((id) => {
    $(id).addEventListener("change", renderEncomiendas);
  });

  // Paquetes: filtros, chips y tarjetas
  $("clrPOrigin").addEventListener("click", clearPkgOrigin);
  $("clrPSearch").addEventListener("click", clearPkgSearch);

  ["pOriginInput", "pSearch", "pDur", "pSort"].forEach((id) => {
    const el = $(id);
    el.addEventListener("input", renderPackages);
    el.addEventListener("change", renderPackages);
  });

  $("pkgCatBar").addEventListener("click", (e) => {
    const chip = e.target instanceof Element ? e.target.closest(".pkg-cat-chip") : null;
    if (!chip) return;
    state.activePkgCat = chip.dataset.cat;
    document.querySelectorAll(".pkg-cat-chip").forEach((c) => {
      const active = c === chip;
      c.classList.toggle("active", active);
      c.setAttribute("aria-selected", String(active));
    });
    renderPackages();
  });

  $("pkgGrid").addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    if (target.closest("[data-reset-pkg-filters]")) {
      resetPkgFilters();
      return;
    }

    const opener = target.closest("[data-open-pkg]");
    if (opener) {
      openPkgDetail(opener.dataset.openPkg);
    }
  });

  $("pkgGrid").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const card = e.target instanceof Element ? e.target.closest(".pkg-card-elite[data-open-pkg]") : null;
    if (!card) return;
    e.preventDefault();
    openPkgDetail(card.dataset.openPkg);
  });

  // Package Detail modal controls
  $("btnClosePkgDetail").addEventListener("click", closePkgDetail);
  $("pdOriginInput").addEventListener("input", updatePdOriginHint);
  $("pdOriginInput").addEventListener("change", updatePdOriginHint);

  $("pdDateList").addEventListener("click", (e) => {
    const btn = e.target instanceof Element ? e.target.closest("[data-pkg-date-idx]") : null;
    if (!btn) return;
    state.selectedPkgDateIdx = Number(btn.dataset.pkgDateIdx);
    renderPkgDateAndQtyControls();
    if (state.selectedPkg) {
      state.selectedPkgInicialUsd =
        Math.round(state.selectedPkg.usd * state.selectedPkgQty * 30) / 100;
    }
    updatePkgInstallmentsDisplay({ syncInputValue: true });
  });

  $("btnQtyMinus").addEventListener("click", () => {
    if (!state.selectedPkg || state.selectedPkgQty <= 1) return;
    state.selectedPkgQty--;
    state.selectedPkgInicialUsd =
      Math.round(state.selectedPkg.usd * state.selectedPkgQty * 30) / 100;
    renderPkgDateAndQtyControls();
    updatePkgInstallmentsDisplay({ syncInputValue: true });
  });

  $("btnQtyPlus").addEventListener("click", () => {
    if (!state.selectedPkg) return;
    const dt = state.selectedPkg.dates[state.selectedPkgDateIdx] || state.selectedPkg.dates[0];
    const maxQty = Math.min(4, dt.cupos);
    if (state.selectedPkgQty >= maxQty) return;
    state.selectedPkgQty++;
    state.selectedPkgInicialUsd =
      Math.round(state.selectedPkg.usd * state.selectedPkgQty * 30) / 100;
    renderPkgDateAndQtyControls();
    updatePkgInstallmentsDisplay({ syncInputValue: true });
  });

  $("btnPlanFull").addEventListener("click", () => {
    state.selectedPkgPlan = "full";
    updatePkgInstallmentsDisplay({ syncInputValue: true });
  });

  $("btnPlanCuotas").addEventListener("click", () => {
    state.selectedPkgPlan = "cuotas";
    updatePkgInstallmentsDisplay({ syncInputValue: true });
  });

  $("btnFreqSemanal").addEventListener("click", () => {
    state.selectedPkgFreq = "semanal";
    updatePkgInstallmentsDisplay({ syncInputValue: false });
  });

  $("btnFreqQuincenal").addEventListener("click", () => {
    state.selectedPkgFreq = "quincenal";
    updatePkgInstallmentsDisplay({ syncInputValue: false });
  });

  $("pdInicialUsdInput").addEventListener("input", (e) => {
    const raw = e.target.value.trim();
    if (raw === "") {
      state.selectedPkgInicialUsd = null;
      updatePkgInstallmentsDisplay({ syncInputValue: false });
      return;
    }
    const num = Number(raw);
    if (!Number.isNaN(num)) {
      state.selectedPkgInicialUsd = num;
      updatePkgInstallmentsDisplay({ syncInputValue: false });
    }
  });

  $("pdInicialUsdInput").addEventListener("blur", () => {
    if (!state.selectedPkg) return;
    const dt = state.selectedPkg.dates[state.selectedPkgDateIdx] || state.selectedPkg.dates[0];
    const plan = calcularPlanCuotas(
      state.selectedPkg.usd * state.selectedPkgQty,
      dt.iso,
      state.selectedPkgInicialUsd,
      state.selectedPkgFreq
    );
    if (plan.eligible) {
      state.selectedPkgInicialUsd = plan.inicialUsd;
      updatePkgInstallmentsDisplay({ syncInputValue: true });
    }
  });

  $("btnInicialMin").addEventListener("click", () => {
    if (!state.selectedPkg) return;
    state.selectedPkgInicialUsd =
      Math.round(state.selectedPkg.usd * state.selectedPkgQty * 30) / 100;
    updatePkgInstallmentsDisplay({ syncInputValue: true });
  });

  $("btnInicialHalf").addEventListener("click", () => {
    if (!state.selectedPkg) return;
    state.selectedPkgInicialUsd =
      Math.round(state.selectedPkg.usd * state.selectedPkgQty * 50) / 100;
    updatePkgInstallmentsDisplay({ syncInputValue: true });
  });

  $("btnPkgToFids").addEventListener("click", () => {
    if (!state.selectedPkg) return;
    const targetDest = state.selectedPkg.dName === "Morrocoy" ? "Valencia" : state.selectedPkg.dName;
    closePkgDetail();
    switchMainTab("pasajes");
    quickSetFids("", targetDest);
  });

  $("btnStartPkgCheckout").addEventListener("click", openPackageBooking);

  // Booking Modal Step 1
  $("seatGrid").addEventListener("click", (e) => {
    const seatBtn = e.target instanceof Element ? e.target.closest("[data-seat-code]") : null;
    if (!seatBtn || seatBtn.disabled) return;
    toggleSeat(seatBtn.dataset.seatCode);
  });

  $("btnAddPkgTraveler").addEventListener("click", addPackageTraveler);

  $("paxCardsContainer").addEventListener("click", (e) => {
    const removeBtn = e.target instanceof Element ? e.target.closest("[data-remove-seat]") : null;
    if (!removeBtn) return;
    toggleSeat(removeBtn.dataset.removeSeat);
  });

  $("paxCardsContainer").addEventListener("input", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return;
    const seat = el.dataset.paxSeat;
    const field = el.dataset.paxField;
    if (!seat || !field) return;
    if (!state.passengersBySeat[seat]) {
      state.passengersBySeat[seat] = { nombre: "", letra: "V", cedula: "" };
    }
    state.passengersBySeat[seat][field] = el.value;
    if (field === "nombre") {
      const titleEl = $("paxCardsContainer").querySelector(
        `[data-pax-title="${CSS.escape(seat)}"]`
      );
      if (titleEl) {
        const idx = state.selectedSeats.indexOf(seat);
        titleEl.textContent = el.value.trim() || `Pasajero ${idx + 1}`;
      }
    }
  });

  $("paxCardsContainer").addEventListener("change", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLSelectElement) || el.dataset.paxField !== "letra") return;
    const seat = el.dataset.paxSeat;
    if (!seat) return;
    if (!state.passengersBySeat[seat]) {
      state.passengersBySeat[seat] = { nombre: "", letra: "V", cedula: "" };
    }
    state.passengersBySeat[seat].letra = el.value;
    const cedInput = $(`pax-ced-${seat}`);
    if (cedInput) {
      cedInput.placeholder = el.value === "P" ? "AB123456" : "24.123.456";
    }
  });

  $("btnAutoFillDemo").addEventListener("click", () => {
    if (state.selectedSeats.length === 0 && state.bookingMode === "bus") {
      state.selectedSeats = ["2A"];
      renderSeatGrid();
    }
    state.selectedSeats.forEach((seat, idx) => {
      state.passengersBySeat[seat] = { ...DEMO_PASSENGERS[idx % DEMO_PASSENGERS.length] };
    });
    $("buyerPhone").value = "0414-1234567";
    $("buyerPhoneErr").classList.add("hidden");
    renderPaxCards(false);
    showToast("✓ Datos de pasajero cargados en 1 clic.");
  });

  // Booking Modal Step 2
  document.querySelectorAll(".pay-method-btn").forEach((btn) => {
    btn.addEventListener("click", () => selectPayMethod(btn.dataset.pay));
  });

  $("chkAcceptTerms").addEventListener("change", (e) => {
    if (e.target.checked) {
      $("termsAcceptBox").classList.remove("has-error");
      $("termsErr").classList.add("hidden");
    }
  });

  $("btnCopyPM").addEventListener("click", async () => {
    const dueUsd = getAmountDueUsd();
    const txt = `Pago Móvil EnBus | Mercantil (0105) | RIF J-30491822-1 | 0414-7428810 | ${fmtBsLocal(dueUsd)}`;
    const ok = await copyToClipboard(txt);
    showToast(
      ok
        ? `✓ Datos de Pago Móvil y monto exacto (${fmtBsLocal(dueUsd)}) copiados.`
        : "No se pudo copiar automáticamente. Copia los datos manualmente."
    );
  });

  $("btnCopyZelle").addEventListener("click", async () => {
    const dueUsd = getAmountDueUsd();
    const ok = await copyToClipboard("pagos@transportebarinas.com");
    showToast(
      ok
        ? `✓ Correo Zelle copiado (monto exacto: ${fmtUsd(dueUsd)}).`
        : "No se pudo copiar automáticamente. Correo: pagos@transportebarinas.com"
    );
  });

  $("btnStepNext").addEventListener("click", handleStepNext);
  $("btnStepBack").addEventListener("click", () => {
    state.currentStep = 1;
    syncBookingStep();
  });
  $("btnCloseModal").addEventListener("click", closeBookingModal);

  // Booking Modal Step 3
  $("paxSwitcher").addEventListener("click", (e) => {
    const btn = e.target instanceof Element ? e.target.closest("[data-ticket-idx]") : null;
    if (!btn) return;
    state.activeTicketIndex = Number(btn.dataset.ticketIdx);
    renderConfirmationAndTicket();
  });

  $("btnModeStory").addEventListener("click", () => {
    $("btnModeStory").classList.add("active");
    $("btnModeTicket").classList.remove("active");
    $("storyStage").classList.remove("ticket-only");
    $("storyStageOuter").classList.remove("ticket-only-outer");
  });

  $("btnModeTicket").addEventListener("click", () => {
    $("btnModeTicket").classList.add("active");
    $("btnModeStory").classList.remove("active");
    $("storyStage").classList.add("ticket-only");
    $("storyStageOuter").classList.add("ticket-only-outer");
  });

  $("bpPrivacyToggle").addEventListener("change", (e) => {
    $("ticketCard").classList.toggle("privacy-on", e.target.checked);
  });

  $("btnPrintTicket").addEventListener("click", () => window.print());
  $("btnBackToFids").addEventListener("click", closeBookingModal);

  // Contract modal buttons
  $("btnCloseContract").addEventListener("click", closeContractModal);
  $("btnCloseContractFoot").addEventListener("click", closeContractModal);
  $("btnAcceptContract").addEventListener("click", acceptContractFromModal);

  // /ayuda delete account form
  $("deleteAccountForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = $("delEmail").value.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      $("delEmailErr").classList.remove("hidden");
      $("delEmail").focus();
      return;
    }
    $("delEmailErr").classList.add("hidden");
    const folio = generateBoardingCode("BAJA", getVenezuelaIsoDate(0), 16);
    const receipt = $("deleteReceipt");
    receipt.classList.remove("hidden");
    receipt.innerHTML = `<strong>✓ Solicitud #${escapeHtml(folio)} recibida</strong> para ${escapeHtml(email)}. Eliminación garantizada en 24–48 h desde la web.`;
  });
}

/* ==================== BOOTSTRAP ==================== */
function init() {
  const formattedTasa = `Bs ${TASA_BCV.toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  $("tasaHeaderVal").textContent = formattedTasa;
  $("pkgTasaVal").textContent = formattedTasa;
  $("navPkgCount").textContent = String(PKGS.length);

  // Activos fotográficos compartidos desde shared/boleto-viral/
  $("imgBaseMockup").src = `${SHARED_BOLETO_BASE}/assets/base_mockup.jpg`;
  $("imgHandForeground").src = `${SHARED_BOLETO_BASE}/assets/hand_foreground.png`;

  updateClock();
  setInterval(updateClock, 15000);

  wireEvents();
  renderFids();
  renderEncomiendas();
  renderPackages();
  renderFaqs();

  // Precargar base geográfica SSOT de Venezuela
  loadVenezuelaDb().then(() => {
    if (state.currentStep === 3 && state.activeTrip) {
      renderConfirmationAndTicket();
    }
  });
}

init();
