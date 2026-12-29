import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  CITY_ART_MAP,
  EXTRA_ROUTES,
  SHARED_BOLETO_BASE,
  buildPackages,
  buildTrips,
  resolveOriginMeta,
} from "../src/data.js";
import { calcularPlanCuotas } from "../src/installments.js";
import {
  escapeHtml,
  fmtBs,
  fmtShortDate,
  fmtUsd,
  generateBoardingCode,
  getVenezuelaIsoDate,
  isValidCedula,
  isValidPagoMovilRef,
  isValidPassengerName,
  isValidVePhone,
  isValidZelleRef,
  norm,
} from "../src/utils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOOL_DIR = path.resolve(__dirname, "..");

test("escapeHtml neutraliza vectores XSS y comillas de atributo", () => {
  const payload = `<img src=x onerror="alert('xss')">&`;
  const escaped = escapeHtml(payload);
  assert.equal(
    escaped,
    "&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;"
  );
  assert.ok(!escaped.includes("<") && !escaped.includes(">"));
});

test("getVenezuelaIsoDate calcula la fecha en America/Caracas y evita salto UTC nocturno", () => {
  // 2026-12-28 22:30 VET === 2026-12-29T02:30:00Z (en UTC ya es día 29, en VE sigue siendo día 28)
  const lateNightVe = new Date("2026-12-29T02:30:00Z");
  assert.equal(getVenezuelaIsoDate(0, lateNightVe), "2026-12-28");
  assert.equal(getVenezuelaIsoDate(1, lateNightVe), "2026-12-29");
  assert.equal(getVenezuelaIsoDate(14, lateNightVe), "2027-01-11");
});

test("validadores venezolanos (cédula, pasaporte, teléfono, pago móvil, zelle, nombre)", () => {
  assert.equal(isValidPassengerName("Alejandra Mendoza"), true);
  assert.equal(isValidPassengerName("Al"), false);
  assert.equal(isValidPassengerName("12345"), false);

  assert.equal(isValidCedula("V", "24.123.456"), true);
  assert.equal(isValidCedula("E", "82123456"), true);
  assert.equal(isValidCedula("V", "12345"), false);
  assert.equal(isValidCedula("P", "AB123456"), true);
  assert.equal(isValidCedula("P", "123"), false);

  assert.equal(isValidVePhone("0414-1234567"), true);
  assert.equal(isValidVePhone("+58 412 765 4321"), true);
  assert.equal(isValidVePhone("4241234567"), true);
  assert.equal(isValidVePhone("0212-1234567"), false);
  assert.equal(isValidVePhone("12345"), false);

  assert.equal(isValidPagoMovilRef("849201"), true);
  assert.equal(isValidPagoMovilRef("abcd"), false);
  assert.equal(isValidPagoMovilRef("123"), false);

  assert.equal(isValidZelleRef("alejandra@gmail.com"), true);
  assert.equal(isValidZelleRef("#Z9921"), true);
  assert.equal(isValidZelleRef("ab"), false);
});

test("calcularPlanCuotas rechaza salidas con menos de 14 días de anticipación", () => {
  const plan = calcularPlanCuotas(90, "2027-01-10", null, "semanal", "2026-12-28");
  // 2027-01-10 - 7 días = 2027-01-03 => 6 días desde 2026-12-28 (< 7)
  assert.equal(plan.eligible, false);
});

test("calcularPlanCuotas mantiene suma exacta al centavo en cuotas semanales y quincenales", () => {
  const semanal = calcularPlanCuotas(90, "2027-01-25", 27, "semanal", "2026-12-28");
  assert.equal(semanal.eligible, true);
  assert.equal(semanal.inicialUsd, 27);
  assert.equal(semanal.numCuotas, 3);
  assert.equal(semanal.limitIso, "2027-01-18"); // exactamente 7 días antes de 2027-01-25
  assert.equal(semanal.cuotas.at(-1).iso, "2027-01-18");

  const sumCents =
    Math.round(semanal.inicialUsd * 100) +
    semanal.cuotas.reduce((acc, c) => acc + Math.round(c.usd * 100), 0);
  assert.equal(sumCents, 9000);

  // Caso con resto no divisible por 3 (ej. total 95 USD, inicial 28.50 USD => saldo 66.50 / 3)
  const odd = calcularPlanCuotas(95, "2027-01-25", null, "semanal", "2026-12-28");
  assert.equal(odd.eligible, true);
  const oddSum =
    Math.round(odd.inicialUsd * 100) +
    odd.cuotas.reduce((acc, c) => acc + Math.round(c.usd * 100), 0);
  assert.equal(oddSum, 9500);
});

test("calcularPlanCuotas acota inicial por debajo del 30% y por encima del máximo", () => {
  const low = calcularPlanCuotas(100, "2027-02-01", 10, "quincenal", "2026-12-28");
  assert.equal(low.belowMin, true);
  assert.equal(low.aboveMax, false);
  assert.equal(low.inicialUsd, 30);

  const high = calcularPlanCuotas(100, "2027-02-01", 150, "quincenal", "2026-12-28");
  assert.equal(high.belowMin, false);
  assert.equal(high.aboveMax, true);
  assert.equal(high.inicialUsd, 99);
  assert.equal(high.saldoUsd, 1);
});

test("resolveOriginMeta resuelve municipios a ciudad/código correcto sin desbordar", () => {
  const ejido = resolveOriginMeta("Ejido (Mun. Campo Elías)", "valencia", "VLN", "Valencia");
  assert.equal(ejido.slug, "merida");
  assert.equal(ejido.code, "MRD");
  assert.equal(ejido.shortName, "Ejido");

  const naguanagua = resolveOriginMeta("Naguanagua (Carabobo)", "caracas", "CCS", "Caracas");
  assert.equal(naguanagua.slug, "valencia");
  assert.equal(naguanagua.code, "VLN");
  assert.equal(naguanagua.shortName, "Naguanagua");
});

test("integridad con shared/boleto-viral: SSOT JSON y todos los activos locales existen en disco", () => {
  const sharedDir = path.resolve(TOOL_DIR, SHARED_BOLETO_BASE);
  const dbPath = path.join(sharedDir, "venezuela_destinos_db.json");
  assert.equal(fs.existsSync(dbPath), true, "Debe existir shared/boleto-viral/venezuela_destinos_db.json");

  assert.equal(fs.existsSync(path.join(sharedDir, "assets/base_mockup.jpg")), true);
  assert.equal(fs.existsSync(path.join(sharedDir, "assets/hand_foreground.png")), true);

  for (const [slug, relPath] of Object.entries(CITY_ART_MAP)) {
    const absPath = path.resolve(TOOL_DIR, relPath);
    assert.equal(fs.existsSync(absPath), true, `Falta ilustración local para ${slug}: ${absPath}`);
  }

  const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
  const allRoutes = { ...db.rutas_google_maps, ...EXTRA_ROUTES };

  // Verifica que todos los viajes FIDS y paquetes tienen ruta conocida (sin fallback genérico de 420 km)
  for (const trip of buildTrips()) {
    const key = `${trip.oSlug}-${trip.dSlug}`;
    assert.ok(allRoutes[key], `Falta ruta de referencia para viaje FIDS ${key}`);
  }
  for (const pkg of buildPackages()) {
    const key = `${pkg.oSlug}-${pkg.dSlug}`;
    assert.ok(allRoutes[key], `Falta ruta de referencia para paquete ${pkg.id} (${key})`);
  }
});

test("formatos y generación de códigos de abordaje", () => {
  assert.equal(norm("Mérida / Acarigua"), "merida / acarigua");
  assert.equal(fmtShortDate("2026-12-28"), "28 DIC");
  assert.equal(generateBoardingCode("EB", "2026-12-28", 0), "EB-2812-402");
  assert.equal(generateBoardingCode("EP", "2027-01-15", 2), "EP-1501-404");
  assert.match(fmtUsd(45), /^USD /);
  assert.match(fmtBs(10, 948.97), /^Bs /);
});
