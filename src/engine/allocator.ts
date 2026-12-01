import { DEF, cfg, r6 } from '../../backend/src/site.js';
import { N, Q, demand, head, rate, regAt } from '../../backend/src/tod.js';
import { blank as blankEmergency, wins as emergencyWins } from '../../backend/src/emerg.js';
import { formatTickToTime } from './evDatabase';
import type {
  AllocatedSession,
  AllocationReason,
  CertificateConstraint,
  CertificatePayload,
  EmergencyEvent,
  GarageVehicle,
  LedgerMetrics,
  PhaseLoad,
  PhaseName,
  SiteConfigDto,
  SiteMetrics,
  TickHistoryPoint,
  UnmetSession,
} from './types';

export interface BackendEmergencyLog {
  st: 'ok' | 'live';
  at: number;
  ev: readonly EmergencyEvent[];
}

export const DEFAULT_SITE_CONFIG: SiteConfigDto = cfg(DEF) as SiteConfigDto;

export const SITE_CONFIG = {
  name: 'Palava Sector 12 · Solstice EV Garage',
  limitKw: DEFAULT_SITE_CONFIG.cap,
  sanctionedKva: Math.round((DEFAULT_SITE_CONFIG.cap / DEFAULT_SITE_CONFIG.pf) * 10) / 10,
  reserveKw: DEFAULT_SITE_CONFIG.res,
  phaseCeilingKw: DEFAULT_SITE_CONFIG.ph,
  energyRateInr: rate(DEFAULT_SITE_CONFIG, 'pk'),
  demandRateInrPerKva: DEFAULT_SITE_CONFIG.d,
  tickDurationHours: Q,
};

const START_IX = 72; // Tick 0 = 18:00 IST -> interval 72 of 96

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function tickToIntervalIndex(tickIndex: number): number {
  return (((START_IX + tickIndex) % N) + N) % N;
}

/**
 * Deterministic 96-tick (15-min) apartment society evening non-EV base load curve.
 * Tick 0 = 18:00, Tick 12 = 21:00 (evening AC/cooking peak), Tick 36 = 03:00 (night trough).
 */
export function getNonEvLoadKw(tickIndex: number): number {
  const t = ((tickIndex % N) + N) % N;
  const eveningBump = 7.4 * Math.exp(-Math.pow((t - 10) / 8.5, 2));
  const morningBump = 6.2 * Math.exp(-Math.pow((t - 54) / 7.0, 2));
  const base = 11.4 + 3.2 * Math.cos((t / N) * Math.PI * 2);
  return round2(Math.max(9.5, base + eveningBump + morningBump));
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export async function sha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const digestBuffer = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digestBuffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function computeVufPercent(phases: { L1: number; L2: number; L3: number }): number {
  const avg = (phases.L1 + phases.L2 + phases.L3) / 3;
  if (avg <= 0.1) return 0;
  const maxDev = Math.max(
    Math.abs(phases.L1 - avg),
    Math.abs(phases.L2 - avg),
    Math.abs(phases.L3 - avg),
  );
  return round2((maxDev / Math.max(avg, 1)) * 4.5);
}

export interface TickAllocationResult {
  tickIndex: number;
  intervalIndex: number;
  regimeCode: 'pk' | 'op';
  regimeRateInr: number;
  emergencyDead: boolean;
  deferredCount: number;
  timeLabel: string;
  site: SiteMetrics;
  phases: PhaseLoad;
  sessions: AllocatedSession[];
  unmet: UnmetSession[];
  updatedGarage: GarageVehicle[];
  ledgerDelta: {
    servedKwh: number;
    uncontrolledKwh: number;
    coordinatedInr: number;
    uncontrolledInr: number;
  };
  certificate: CertificatePayload;
  historyPoint: TickHistoryPoint;
}

export async function allocateTick(params: {
  tickIndex: number;
  garage: GarageVehicle[];
  certNumber: number;
  cumulativeLedger: LedgerMetrics;
  peakUncontrolledKwSoFar: number;
  siteConfig?: SiteConfigDto;
  emergLog?: BackendEmergencyLog;
  todGatingEnabled?: boolean;
}): Promise<TickAllocationResult> {
  const {
    tickIndex,
    garage,
    certNumber,
    cumulativeLedger,
    siteConfig: rawSiteCfg,
    emergLog: rawEmergLog,
    todGatingEnabled = true,
  } = params;

  const siteCfg = (rawSiteCfg ? cfg(rawSiteCfg) : cfg(DEF)) as SiteConfigDto;
  const emergLog = (rawEmergLog ?? blankEmergency()) as BackendEmergencyLog;

  const intervalIndex = tickToIntervalIndex(tickIndex);
  const regimeCode = regAt(siteCfg, intervalIndex) as 'pk' | 'op';
  const regimeRateInr = rate(siteCfg, regimeCode);
  const peakRateInr = rate(siteCfg, 'pk');
  const timeLabel = formatTickToTime(tickIndex);
  const nonEvKw = getNonEvLoadKw(tickIndex);

  const blackouts = emergencyWins(emergLog) as [number, number][];
  const emergencyDead =
    emergLog.st === 'live' ||
    blackouts.some(([from, to]) => intervalIndex >= from && intervalIndex < to);

  // Enforce backend tod.head(c, nonEvKw) & emergency latch zero-clamp
  const allocatableKw = emergencyDead ? 0 : round2(head(siteCfg, nonEvKw));

  const phaseTotals: Record<PhaseName, number> = { L1: 0, L2: 0, L3: 0 };
  let remainingAllocatable = allocatableKw;
  let deferredCount = 0;

  const activeVehicles = garage.filter((v) => v.pluggedIn && v.deliveredKwh < v.needKwh - 0.01);
  const completedOrUnplugged = garage.filter((v) => !v.pluggedIn || v.deliveredKwh >= v.needKwh - 0.01);

  const scored = activeVehicles
    .map((v) => {
      const remainingKwh = Math.max(0, v.needKwh - v.deliveredKwh);
      const ticksRemaining = Math.max(1, v.deadlineTick - tickIndex);
      const effectiveMaxAcKw = Math.min(v.spec.maxAcKw, siteCfg.ph);
      const minutesAvailable = ticksRemaining * 15;
      const requiredMinutesAtMax = (remainingKwh / Math.max(0.1, effectiveMaxAcKw)) * 60;
      const slackMinutes = Math.round(minutesAvailable - requiredMinutesAtMax);
      // Matches tod.must(s, ix): true when skipping this interval would prevent finishing before deadline
      const urgentMustCharge = remainingKwh > (ticksRemaining - 1) * effectiveMaxAcKw * Q;
      return { vehicle: v, remainingKwh, ticksRemaining, slackMinutes, effectiveMaxAcKw, urgentMustCharge };
    })
    .sort((a, b) => {
      if (a.slackMinutes !== b.slackMinutes) return a.slackMinutes - b.slackMinutes;
      if (a.vehicle.deadlineTick !== b.vehicle.deadlineTick) {
        return a.vehicle.deadlineTick - b.vehicle.deadlineTick;
      }
      return Number(b.vehicle.isUserOwned) - Number(a.vehicle.isUserOwned);
    });

  const sessions: AllocatedSession[] = [];
  const unmet: UnmetSession[] = [];
  const nextDeliveredMap = new Map<string, number>();

  for (const item of scored) {
    const { vehicle, remainingKwh, ticksRemaining, slackMinutes, effectiveMaxAcKw, urgentMustCharge } = item;

    const phaseOrder: PhaseName[] = (['L1', 'L2', 'L3'] as PhaseName[]).sort(
      (p1, p2) => phaseTotals[p1] - phaseTotals[p2],
    );
    const isThreePhase = vehicle.spec.phasesSupported === 3;
    let chosenPhase = phaseOrder[0];
    if (
      !isThreePhase &&
      vehicle.preferredPhase &&
      phaseTotals[vehicle.preferredPhase] <= phaseTotals[chosenPhase] + 1.2 &&
      phaseTotals[vehicle.preferredPhase] + vehicle.spec.minChargeKw <= siteCfg.ph
    ) {
      chosenPhase = vehicle.preferredPhase;
    }

    const phaseHeadroom = isThreePhase
      ? round2(
          Math.max(
            0,
            Math.min(
              siteCfg.ph - phaseTotals.L1,
              siteCfg.ph - phaseTotals.L2,
              siteCfg.ph - phaseTotals.L3,
            ) * 3,
          ),
        )
      : round2(Math.max(0, siteCfg.ph - phaseTotals[chosenPhase]));
    const powerNeededToFinishThisTick = round2(remainingKwh / Q);
    const desiredMax = Math.min(vehicle.spec.maxAcKw, powerNeededToFinishThisTick);

    let allocatedKw = 0;
    let reason: AllocationReason = 'edf_scheduled';

    if (emergencyDead) {
      allocatedKw = 0;
      reason = 'emergency_stop';
      unmet.push({
        id: `ses_${vehicle.id}`,
        vehicleId: vehicle.id,
        modelName: `${vehicle.spec.brand} ${vehicle.spec.model}`,
        plate: vehicle.plate,
        needRemainingKwh: round2(remainingKwh),
        deadline: vehicle.deadlineLabel,
        reason: 'emergency_stop',
      });
    } else if (todGatingEnabled && regimeCode === 'pk' && !urgentMustCharge) {
      // Peak/off-peak ToD gating from backend tod.js: defer flexible cars during peak hours.
      allocatedKw = 0;
      reason = 'deferred_offpeak';
      deferredCount += 1;
    } else {
      const maxPossible = round2(Math.min(remainingAllocatable, phaseHeadroom, desiredMax));
      if (
        maxPossible >= vehicle.spec.minChargeKw ||
        (powerNeededToFinishThisTick < vehicle.spec.minChargeKw && maxPossible >= powerNeededToFinishThisTick)
      ) {
        allocatedKw = maxPossible;
        if (slackMinutes <= 60 || urgentMustCharge) {
          reason = 'deadline_urgent';
        } else if (allocatedKw < desiredMax - 0.15) {
          reason = phaseHeadroom < remainingAllocatable ? 'phase_balanced' : 'headroom_capped';
        } else {
          reason = 'edf_scheduled';
        }
      } else {
        allocatedKw = 0;
        reason = remainingAllocatable < vehicle.spec.minChargeKw ? 'headroom_capped' : 'phase_balanced';
        unmet.push({
          id: `ses_${vehicle.id}`,
          vehicleId: vehicle.id,
          modelName: `${vehicle.spec.brand} ${vehicle.spec.model}`,
          plate: vehicle.plate,
          needRemainingKwh: round2(remainingKwh),
          deadline: vehicle.deadlineLabel,
          reason: remainingAllocatable < vehicle.spec.minChargeKw ? 'headroom_exhausted' : 'phase_ceiling_full',
        });
      }
    }

    const maxDeliverableBeforeDeadline = round2(
      Math.max(allocatedKw * Q, 0) + Math.max(0, ticksRemaining - 1) * Q * effectiveMaxAcKw,
    );
    if (remainingKwh > maxDeliverableBeforeDeadline + 0.25 && !unmet.some((u) => u.vehicleId === vehicle.id)) {
      unmet.push({
        id: `ses_${vehicle.id}`,
        vehicleId: vehicle.id,
        modelName: `${vehicle.spec.brand} ${vehicle.spec.model}`,
        plate: vehicle.plate,
        needRemainingKwh: round2(remainingKwh),
        deadline: vehicle.deadlineLabel,
        reason: 'infeasible_before_deadline',
      });
    }

    if (isThreePhase && allocatedKw > 0) {
      const perPhase = allocatedKw / 3;
      phaseTotals.L1 = round2(phaseTotals.L1 + perPhase);
      phaseTotals.L2 = round2(phaseTotals.L2 + perPhase);
      phaseTotals.L3 = round2(phaseTotals.L3 + perPhase);
    } else {
      phaseTotals[chosenPhase] = round2(phaseTotals[chosenPhase] + allocatedKw);
    }
    remainingAllocatable = round2(Math.max(0, remainingAllocatable - allocatedKw));
    const energyThisTick = round3(allocatedKw * Q);
    const newDelivered = round2(Math.min(vehicle.needKwh, vehicle.deliveredKwh + energyThisTick));
    nextDeliveredMap.set(vehicle.id, newDelivered);

    sessions.push({
      id: `ses_${vehicle.id}`,
      vehicleId: vehicle.id,
      modelName: `${vehicle.spec.brand} ${vehicle.spec.model}`,
      brand: vehicle.spec.brand,
      plate: vehicle.plate,
      owner: vehicle.owner,
      isUserOwned: vehicle.isUserOwned,
      powerKw: allocatedKw,
      maxAllowedKw: vehicle.spec.maxAcKw,
      energyKwh: energyThisTick,
      deliveredKwh: newDelivered,
      needKwh: vehicle.needKwh,
      deadline: vehicle.deadlineLabel,
      phase: chosenPhase,
      reason,
      slackMinutes,
      category: vehicle.spec.category,
      connector: vehicle.spec.connector,
    });
  }

  for (const v of completedOrUnplugged) {
    nextDeliveredMap.set(v.id, v.deliveredKwh);
    sessions.push({
      id: `ses_${v.id}`,
      vehicleId: v.id,
      modelName: `${v.spec.brand} ${v.spec.model}`,
      brand: v.spec.brand,
      plate: v.plate,
      owner: v.owner,
      isUserOwned: v.isUserOwned,
      powerKw: 0,
      maxAllowedKw: v.spec.maxAcKw,
      energyKwh: 0,
      deliveredKwh: v.deliveredKwh,
      needKwh: v.needKwh,
      deadline: v.deadlineLabel,
      phase: v.preferredPhase || 'L1',
      reason: !v.pluggedIn ? 'unplugged' : 'completed',
      slackMinutes: Math.max(0, (v.deadlineTick - tickIndex) * 15),
      category: v.spec.category,
      connector: v.spec.connector,
    });
  }

  const evLoadKw = round2(phaseTotals.L1 + phaseTotals.L2 + phaseTotals.L3);
  const totalLoadKw = round2(nonEvKw + evLoadKw);
  const postHeadroomKw = round2(Math.max(0, siteCfg.cap - totalLoadKw));
  const vufPercent = computeVufPercent(phaseTotals);
  const phaseOverloaded =
    phaseTotals.L1 > siteCfg.ph ||
    phaseTotals.L2 > siteCfg.ph ||
    phaseTotals.L3 > siteCfg.ph;

  // Uncontrolled baseline: every plugged-in EV draws full AC rate immediately (ignoring ToD & limits)
  const uncontrolledEvKw = round2(
    activeVehicles.reduce((sum, v) => sum + Math.min(v.spec.maxAcKw, (v.needKwh - v.deliveredKwh) / Q), 0),
  );
  const uncontrolledTotalKw = round2(nonEvKw + uncontrolledEvKw);

  const servedKwhDelta = round3(evLoadKw * Q);
  const uncontrolledKwhDelta = round3(uncontrolledEvKw * Q);
  const coordinatedEnergyInr = round2(servedKwhDelta * regimeRateInr);
  const uncontrolledEnergyInr = round2(uncontrolledKwhDelta * peakRateInr);

  const newPeakUncontrolled = Math.max(params.peakUncontrolledKwSoFar, uncontrolledTotalKw);
  const prevExceedance = Math.max(0, params.peakUncontrolledKwSoFar - siteCfg.cap);
  const newExceedance = Math.max(0, newPeakUncontrolled - siteCfg.cap);
  const exceedanceDeltaKva = Math.max(0, newExceedance - prevExceedance) / siteCfg.pf;
  const demandPenaltyDeltaInr = round2(exceedanceDeltaKva * siteCfg.d * 0.12);

  const site: SiteMetrics = {
    name: SITE_CONFIG.name,
    limitKw: siteCfg.cap,
    sanctionedKva: round2(siteCfg.cap / siteCfg.pf),
    nonEvKw,
    reserveKw: siteCfg.res,
    allocatableKw,
    evLoadKw,
    totalLoadKw,
    headroomKw: postHeadroomKw,
    uncontrolledTotalKw,
  };

  const phases: PhaseLoad = {
    L1: phaseTotals.L1,
    L2: phaseTotals.L2,
    L3: phaseTotals.L3,
    ceilingKw: siteCfg.ph,
    vufPercent,
    overloaded: phaseOverloaded,
  };

  const certId = `cert_${String(certNumber).padStart(6, '0')}`;
  const arithmetic = {
    siteLimitKw: siteCfg.cap,
    nonEvKw,
    reserveKw: siteCfg.res,
    allocatableKw,
    allocatedEvKw: evLoadKw,
    postAllocationHeadroomKw: postHeadroomKw,
  };

  const singlePhaseOnlyActive =
    sessions.filter((s) => s.powerKw > 0).length === 1 &&
    activeVehicles.some((v) => v.spec.phasesSupported === 1);

  const constraints: CertificateConstraint[] = [
    {
      key: 'site_capacity_cap',
      label: 'Site Capacity Cap (Non-EV + EV ≤ Limit)',
      passed: totalLoadKw <= siteCfg.cap + 0.01,
      measured: `${totalLoadKw.toFixed(2)} kW`,
      limit: `≤ ${siteCfg.cap.toFixed(1)} kW`,
    },
    {
      key: 'per_phase_ceiling',
      label: `Per-Phase Ceiling (L1, L2, L3 ≤ ${siteCfg.ph.toFixed(1)} kW)`,
      passed: !phaseOverloaded,
      measured: `Max ${Math.max(phases.L1, phases.L2, phases.L3).toFixed(2)} kW`,
      limit: `≤ ${siteCfg.ph.toFixed(1)} kW`,
    },
    {
      key: 'vuf_balance',
      label: 'Phase Unbalance VUF ≤ 2.0%',
      passed: vufPercent <= 2.0 || evLoadKw === 0 || singlePhaseOnlyActive,
      measured: `${vufPercent.toFixed(2)}%`,
      limit: singlePhaseOnlyActive ? '1φ single-bay active' : '≤ 2.00%',
    },
    {
      key: 'allocatable_margin',
      label: `Reserve Margin & Emergency Clamp (${emergencyDead ? 'LATCHED' : `≥ ${siteCfg.res.toFixed(1)} kW`})`,
      passed: emergencyDead
        ? evLoadKw === 0
        : siteCfg.cap - totalLoadKw >= siteCfg.res - 0.01,
      measured: emergencyDead ? `${evLoadKw.toFixed(2)} kW EV` : `${(siteCfg.cap - totalLoadKw).toFixed(2)} kW`,
      limit: emergencyDead ? '0.0 kW (Emergency)' : `≥ ${siteCfg.res.toFixed(1)} kW`,
    },
  ];

  const inputObj = {
    tickIndex,
    intervalIndex,
    regimeCode,
    emergencyStatus: emergLog.st,
    timeLabel,
    siteLimitKw: siteCfg.cap,
    nonEvKw,
    reserveKw: siteCfg.res,
    phaseCeilingKw: siteCfg.ph,
    vehicles: activeVehicles.map((v) => ({
      id: v.id,
      needKwh: v.needKwh,
      deliveredKwh: v.deliveredKwh,
      deadlineTick: v.deadlineTick,
      maxAcKw: v.spec.maxAcKw,
    })),
  };

  const outputObj = {
    certId,
    arithmetic,
    phases: { L1: phases.L1, L2: phases.L2, L3: phases.L3, vufPercent: phases.vufPercent },
    allocations: sessions
      .filter((s) => s.powerKw > 0)
      .map((s) => ({ id: s.vehicleId, powerKw: s.powerKw, phase: s.phase, reason: s.reason })),
    deferredCount,
    emergencyDead,
    constraintsPassed: constraints.every((c) => c.passed),
  };

  const inputsCanonical = canonicalJson(inputObj);
  const outputsCanonical = canonicalJson(outputObj);
  const inputDigest = await sha256Hex(inputsCanonical);
  const outputDigest = await sha256Hex(outputsCanonical);

  const certificate: CertificatePayload = {
    id: certId,
    tickIndex,
    timeLabel,
    issuedAt: new Date().toISOString(),
    arithmetic,
    constraints,
    inputsCanonical,
    outputsCanonical,
    inputDigest,
    outputDigest,
    verified: constraints.every((c) => c.passed),
  };

  const updatedGarage = garage.map((v) => ({
    ...v,
    deliveredKwh: nextDeliveredMap.get(v.id) ?? v.deliveredKwh,
  }));

  const nextCoordinatedInr = round2(cumulativeLedger.coordinatedInr + coordinatedEnergyInr);
  const nextUncontrolledInr = round2(
    cumulativeLedger.uncontrolledInr + uncontrolledEnergyInr + demandPenaltyDeltaInr,
  );
  const nextSavingsInr = round2(Math.max(0, nextUncontrolledInr - nextCoordinatedInr));

  const historyPoint: TickHistoryPoint = {
    tickIndex,
    timeLabel,
    nonEvKw,
    coordinatedEvKw: evLoadKw,
    coordinatedTotalKw: totalLoadKw,
    uncontrolledTotalKw,
    limitKw: siteCfg.cap,
    headroomKw: postHeadroomKw,
    certId,
    savingsInr: nextSavingsInr,
    regimeCode,
    emergencyLive: emergencyDead,
  };

  return {
    tickIndex,
    intervalIndex,
    regimeCode,
    regimeRateInr,
    emergencyDead,
    deferredCount,
    timeLabel,
    site,
    phases,
    sessions,
    unmet,
    updatedGarage,
    ledgerDelta: {
      servedKwh: servedKwhDelta,
      uncontrolledKwh: uncontrolledKwhDelta,
      coordinatedInr: coordinatedEnergyInr,
      uncontrolledInr: round2(uncontrolledEnergyInr + demandPenaltyDeltaInr),
    },
    certificate,
    historyPoint,
  };
}

export async function verifyCertificate(cert: CertificatePayload): Promise<{
  valid: boolean;
  inputDigestMatch: boolean;
  outputDigestMatch: boolean;
  arithmeticValid: boolean;
  constraintsPassed: boolean;
}> {
  const recomputedInput = await sha256Hex(cert.inputsCanonical);
  const recomputedOutput = await sha256Hex(cert.outputsCanonical);
  const inputDigestMatch = recomputedInput === cert.inputDigest;
  const outputDigestMatch = recomputedOutput === cert.outputDigest;

  let emergencyDead = false;
  try {
    const parsedOut = JSON.parse(cert.outputsCanonical) as { emergencyDead?: boolean };
    emergencyDead = Boolean(parsedOut.emergencyDead);
  } catch {
    emergencyDead = false;
  }

  const expectedAllocatable = emergencyDead
    ? 0
    : round2(Math.max(0, cert.arithmetic.siteLimitKw - cert.arithmetic.nonEvKw - cert.arithmetic.reserveKw));
  const arithmeticValid =
    (emergencyDead
      ? cert.arithmetic.allocatedEvKw === 0
      : Math.abs(cert.arithmetic.allocatableKw - expectedAllocatable) < 0.05) &&
    cert.arithmetic.nonEvKw + cert.arithmetic.allocatedEvKw <= cert.arithmetic.siteLimitKw + 0.05;

  const constraintsPassed = cert.constraints.every((c) => c.passed);

  return {
    valid: inputDigestMatch && outputDigestMatch && arithmeticValid && constraintsPassed,
    inputDigestMatch,
    outputDigestMatch,
    arithmeticValid,
    constraintsPassed,
  };
}

export function computeMonthlyDemandSavings(
  uncontrolledPeakKw: number,
  coordinatedPeakKw: number,
  siteCfg: SiteConfigDto,
): number {
  if (uncontrolledPeakKw <= coordinatedPeakKw) return 0;
  return r6(demand(uncontrolledPeakKw, coordinatedPeakKw, siteCfg));
}
