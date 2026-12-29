import { fmtDayMonthEs, getVenezuelaIsoDate } from "./utils.js";

const DAY_MS = 86_400_000;

function parseIsoMiddayUtc(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return NaN;
  return Date.UTC(y, m - 1, d, 12, 0, 0);
}

/**
 * Calcula un plan de pago en cuotas con aritmética exacta en centavos.
 *
 * Reglas de negocio:
 * - Solo disponible cuando la salida está a >= 14 días calendario
 *   (deja al menos 7 días entre hoy y la fecha límite de la última cuota).
 * - La última cuota vence estrictamente 7 días antes de la fecha de salida.
 * - Inicial libre en USD con mínimo 30% del total y máximo (total - 1 USD).
 * - Frecuencia "semanal" (cada 7 días) o "quincenal" (cada 15 días).
 */
export function calcularPlanCuotas(
  totalUsd,
  departureIso,
  customInicialUsd = null,
  freq = "quincenal",
  todayIso = getVenezuelaIsoDate(0)
) {
  const totalCents = Math.round(Number(totalUsd || 0) * 100);
  const todayMs = parseIsoMiddayUtc(todayIso);
  const depMs = parseIsoMiddayUtc(departureIso);

  if (!Number.isFinite(todayMs) || !Number.isFinite(depMs) || totalCents < 200) {
    return {
      eligible: false,
      availDays: 0,
      reason: "Fecha o monto no elegible para financiamiento en cuotas.",
    };
  }

  const limitMs = depMs - 7 * DAY_MS;
  const availDays = Math.floor((limitMs - todayMs) / DAY_MS);

  if (availDays < 7) {
    return {
      eligible: false,
      availDays,
      reason:
        "Para pagar en cuotas elige una salida con al menos 14 días de anticipación (la última cuota vence 7 días antes del viaje).",
    };
  }

  const normalizedFreq = freq === "semanal" ? "semanal" : "quincenal";
  const stepDays = normalizedFreq === "semanal" ? 7 : 15;
  const numCuotas = Math.max(1, Math.floor(availDays / stepDays));

  const minInicialCents = Math.round(totalCents * 0.3);
  const maxInicialCents = Math.max(minInicialCents, totalCents - 100);

  const parsedCustom =
    customInicialUsd === null || customInicialUsd === "" || Number.isNaN(Number(customInicialUsd))
      ? null
      : Math.round(Number(customInicialUsd) * 100);

  let inicialCents = parsedCustom === null ? minInicialCents : parsedCustom;
  const belowMin = inicialCents < minInicialCents;
  const aboveMax = inicialCents > maxInicialCents;

  if (belowMin) inicialCents = minInicialCents;
  if (aboveMax) inicialCents = maxInicialCents;

  const saldoCents = totalCents - inicialCents;
  const baseCuotaCents = Math.floor(saldoCents / numCuotas);
  const freqLabel = normalizedFreq === "semanal" ? "Semanal" : "Quincenal";

  const cuotas = [];
  let acumuladoCents = 0;

  for (let i = 1; i <= numCuotas; i++) {
    const isLast = i === numCuotas;
    const montoCents = isLast ? saldoCents - acumuladoCents : baseCuotaCents;
    acumuladoCents += montoCents;

    const dueMs = isLast ? limitMs : Math.min(todayMs + stepDays * i * DAY_MS, limitMs);
    const dueIso = new Date(dueMs).toISOString().slice(0, 10);

    cuotas.push({
      num: i,
      label: isLast ? `Cuota ${i} (Última · 7 días antes)` : `Cuota ${i} (${freqLabel})`,
      iso: dueIso,
      fechaTxt: fmtDayMonthEs(dueIso),
      usd: montoCents / 100,
    });
  }

  const limitIso = new Date(limitMs).toISOString().slice(0, 10);

  return {
    eligible: true,
    freq: normalizedFreq,
    freqLabel,
    availDays,
    totalUsd: totalCents / 100,
    minInicialUsd: minInicialCents / 100,
    maxInicialUsd: maxInicialCents / 100,
    inicialPct: Math.round((inicialCents / totalCents) * 100),
    inicialUsd: inicialCents / 100,
    belowMin,
    aboveMax,
    saldoUsd: saldoCents / 100,
    numCuotas,
    cuotas,
    limitIso,
    limitFechaTxt: fmtDayMonthEs(limitIso),
  };
}
