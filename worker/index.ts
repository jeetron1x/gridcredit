import { DurableObject } from 'cloudflare:workers';
import { day, run as runDay } from '../backend/src/alloc.js';
import { check as checkDayCert, sign as signDayCert } from '../backend/src/cert.js';
import {
  KINDS as EMERGENCY_KINDS,
  blank as blankEmergency,
  rise as riseEmergency,
  stop as stopEmergency,
  wins as emergencyWins,
} from '../backend/src/emerg.js';
import { rohan } from '../backend/src/rohan.js';
import { DEF, cfg, r6 } from '../backend/src/site.js';
import { bill, demand, rate } from '../backend/src/tod.js';
import {
  allocateTick,
  computeMonthlyDemandSavings,
  tickToIntervalIndex,
  verifyCertificate,
  type BackendEmergencyLog,
} from '../src/engine/allocator';
import { createInitialGarage, detectEvModel, formatTickToTime } from '../src/engine/evDatabase';
import type {
  ArchivedProofSummary,
  CertificatePayload,
  DayAudit,
  DayCertificate,
  EmergencyKind,
  GarageVehicle,
  GridStateResponse,
  LedgerMetrics,
  MeteringSample,
  OperatorRole,
  OperatorSession,
  SiteConfigDto,
  TickHistoryPoint,
} from '../src/engine/types';

const OPERATOR_ROLES = new Set(['operator', 'warden', 'admin']);
const UNCONTROLLED_ROHAN_PEAK_KW = 53;
const STORAGE_KEY = 'gridcredit_store_v1';

interface PersistedStore {
  tickIndex: number;
  certCounter: number;
  garage: GarageVehicle[];
  siteConfig: SiteConfigDto;
  emergLog: {
    st: 'ok' | 'live';
    at: number;
    ev: { k: 'rise' | 'stop'; kind: EmergencyKind; at: number; by: string; why: string }[];
  };
  todGatingEnabled: boolean;
  ledger: LedgerMetrics;
  peakUncontrolledKw: number;
  history: TickHistoryPoint[];
  certificates: [string, CertificatePayload][];
  archivedProofs?: ArchivedProofSummary[];
  lastState: GridStateResponse | null;
  meteringSeen: string[];
  lastMetering: MeteringSample | null;
}

function makeInitialLedger(siteConfig: SiteConfigDto): LedgerMetrics {
  const offPeakRate = rate(siteConfig, 'op');
  const peakRate = rate(siteConfig, 'pk');
  return {
    servedKwh: 0,
    uncontrolledKwh: 0,
    coordinatedInr: 0,
    uncontrolledInr: 0,
    savingsInr: 0,
    peakDemandAvoidedKw: 0,
    demandChargeAvoidedInr: 0,
    demandSavingsMonthlyInr: 0,
    energyRateInr: peakRate,
    offPeakRateInr: offPeakRate,
    peakRateInr: peakRate,
    demandRateInrPerKva: siteConfig.d,
  };
}

function errorStatus(code: string): number {
  if (code === 'CERT_404' || code === 'VEHICLE_404') return 404;
  if (code === 'EMG_DENY') return 403;
  if (code === 'EMG_LIVE' || code === 'EMG_IDLE') return 409;
  return 400;
}

function extractErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  if (err instanceof Error && err.message) return err.message;
  return 'SERVER_ERR';
}

export class GridCreditController extends DurableObject<Env> {
  private store: PersistedStore | null = null;
  private initPromise: Promise<void> | null = null;

  private async ensureLoaded(): Promise<PersistedStore> {
    if (this.store) return this.store;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const saved = await this.ctx.storage.get<PersistedStore>(STORAGE_KEY);
        if (saved && saved.lastState) {
          this.store = saved;
        } else {
          this.store = await this.createSeededStore();
          await this.ctx.storage.put(STORAGE_KEY, this.store);
        }
      })();
    }
    await this.initPromise;
    return this.store!;
  }

  private async persist(store: PersistedStore): Promise<void> {
    this.store = store;
    await this.ctx.storage.put(STORAGE_KEY, store);
  }

  private buildDayAudit(store: PersistedStore): DayAudit {
    const d = day(rohan());
    const out = runDay(d, store.siteConfig, store.emergLog);
    const cert = signDayCert(d, store.siteConfig, out) as DayCertificate;
    const verification = checkDayCert(cert);
    const peakKw = out.peak;
    const energyBill = bill(store.siteConfig, out.iv);
    return {
      cert,
      verification,
      summary: {
        totalDemandKwh: r6(d.ses.reduce((sum: number, s: { kwh: number }) => sum + s.kwh, 0)),
        servedKwh: r6(out.ses.reduce((sum: number, s: { got: number }) => sum + s.got, 0)),
        unmetKwh: r6(out.ses.reduce((sum: number, s: { miss: number }) => sum + s.miss, 0)),
        coordinatedPeakKw: peakKw,
        uncontrolledPeakKw: UNCONTROLLED_ROHAN_PEAK_KW,
        demandSavingsInr: demand(UNCONTROLLED_ROHAN_PEAK_KW, peakKw, store.siteConfig),
        energyBillInr: energyBill.cost,
      },
    };
  }

  private async runSingleTick(store: PersistedStore, advanceTick: boolean): Promise<GridStateResponse> {
    if (advanceTick) {
      store.tickIndex += 1;
      store.certCounter += 1;
    }

    const res = await allocateTick({
      tickIndex: store.tickIndex,
      garage: store.garage,
      certNumber: store.certCounter,
      cumulativeLedger: store.ledger,
      peakUncontrolledKwSoFar: store.peakUncontrolledKw,
      siteConfig: store.siteConfig,
      emergLog: store.emergLog as unknown as BackendEmergencyLog,
      todGatingEnabled: store.todGatingEnabled,
    });

    if (advanceTick || store.history.length === 0) {
      store.garage = res.updatedGarage;
      store.peakUncontrolledKw = Math.max(store.peakUncontrolledKw, res.site.uncontrolledTotalKw);
      const servedKwh = Math.round((store.ledger.servedKwh + res.ledgerDelta.servedKwh) * 100) / 100;
      const uncontrolledKwh = Math.round((store.ledger.uncontrolledKwh + res.ledgerDelta.uncontrolledKwh) * 100) / 100;
      const coordinatedInr = Math.round((store.ledger.coordinatedInr + res.ledgerDelta.coordinatedInr) * 100) / 100;
      const uncontrolledInr = Math.round((store.ledger.uncontrolledInr + res.ledgerDelta.uncontrolledInr) * 100) / 100;
      const savingsInr = Math.round(Math.max(0, uncontrolledInr - coordinatedInr) * 100) / 100;
      const peakAvoided = Math.round(Math.max(0, store.peakUncontrolledKw - store.siteConfig.cap) * 100) / 100;
      const demandAvoidedInr =
        Math.round((peakAvoided / store.siteConfig.pf) * store.siteConfig.d * 100) / 100;
      const demandSavingsMonthlyInr = computeMonthlyDemandSavings(
        store.peakUncontrolledKw,
        res.site.totalLoadKw,
        store.siteConfig,
      );

      store.ledger = {
        servedKwh,
        uncontrolledKwh,
        coordinatedInr,
        uncontrolledInr,
        savingsInr,
        peakDemandAvoidedKw: peakAvoided,
        demandChargeAvoidedInr: demandAvoidedInr,
        demandSavingsMonthlyInr,
        energyRateInr: res.regimeRateInr,
        offPeakRateInr: rate(store.siteConfig, 'op'),
        peakRateInr: rate(store.siteConfig, 'pk'),
        demandRateInrPerKva: store.siteConfig.d,
      };

      const existingIdx = store.history.findIndex((h) => h.tickIndex === res.tickIndex);
      if (existingIdx >= 0) {
        store.history[existingIdx] = res.historyPoint;
      } else {
        store.history.push(res.historyPoint);
        if (store.history.length > 96) store.history.shift();
      }
    } else {
      const existingIdx = store.history.findIndex((h) => h.tickIndex === res.tickIndex);
      if (existingIdx >= 0) {
        store.history[existingIdx] = res.historyPoint;
      }
      store.ledger = {
        ...store.ledger,
        energyRateInr: res.regimeRateInr,
        offPeakRateInr: rate(store.siteConfig, 'op'),
        peakRateInr: rate(store.siteConfig, 'pk'),
        demandRateInrPerKva: store.siteConfig.d,
      };
    }

    const certMap = new Map(store.certificates);
    certMap.set(res.certificate.id, res.certificate);
    // Cap stored certificates to last 96 ticks to stay well within DO storage limits
    const entries = Array.from(certMap.entries()).slice(-96);
    store.certificates = entries;

    const dayAudit = this.buildDayAudit(store);

    const snapshot: GridStateResponse = {
      tickIndex: res.tickIndex,
      timeLabel: res.timeLabel,
      site: res.site,
      phases: res.phases,
      garage: store.garage,
      sessions: res.sessions,
      unmet: res.unmet,
      lastCertId: res.certificate.id,
      lastCert: res.certificate,
      ledger: store.ledger,
      history: store.history,
      lastMetering: store.lastMetering,
      regime: {
        interval: res.intervalIndex,
        code: res.regimeCode,
        rateInr: res.regimeRateInr,
        offPeakRateInr: rate(store.siteConfig, 'op'),
        peakRateInr: rate(store.siteConfig, 'pk'),
        peakWindows: store.siteConfig.pk.map((w) => [...w] as [number, number]),
        deferredCount: res.deferredCount,
        todGatingEnabled: store.todGatingEnabled,
      },
      emergency: {
        status: store.emergLog.st,
        at: store.emergLog.at,
        events: store.emergLog.ev.map((e) => ({ ...e })),
        windows: (emergencyWins(store.emergLog) as [number, number][]).map(
          (w) => [...w] as [number, number],
        ),
        kinds: [...EMERGENCY_KINDS] as EmergencyKind[],
      },
      config: {
        cap: store.siteConfig.cap,
        res: store.siteConfig.res,
        ph: store.siteConfig.ph,
        pf: store.siteConfig.pf,
        e: store.siteConfig.e,
        w: store.siteConfig.w,
        d: store.siteConfig.d,
        pk: store.siteConfig.pk.map((w) => [...w] as [number, number]),
        tod: { op: store.siteConfig.tod.op, pk: store.siteConfig.tod.pk },
      },
      dayAudit: dayAudit.summary,
    };

    store.lastState = snapshot;
    return snapshot;
  }

  private async createSeededStore(): Promise<PersistedStore> {
    const initialConfig = cfg(DEF) as SiteConfigDto;
    const blank = blankEmergency();
    const store: PersistedStore = {
      tickIndex: 0,
      certCounter: 1,
      garage: createInitialGarage(),
      siteConfig: initialConfig,
      emergLog: { st: blank.st, at: blank.at, ev: [] },
      todGatingEnabled: true,
      ledger: makeInitialLedger(initialConfig),
      peakUncontrolledKw: 0,
      history: [],
      certificates: [],
      archivedProofs: [],
      lastState: null,
      meteringSeen: [],
      lastMetering: null,
    };

    await this.runSingleTick(store, false);
    for (let i = 0; i < 6; i++) {
      await this.runSingleTick(store, true);
    }
    return store;
  }

  private async dispatchApiInner(
    method: string,
    pathname: string,
    bodyText: string | null,
    operatorRole: string | null,
  ): Promise<{ status: number; body: unknown }> {
    const store = await this.ensureLoaded();

    let body: Record<string, unknown> = {};
    if (bodyText && bodyText.trim()) {
      try {
        body = JSON.parse(bodyText) as Record<string, unknown>;
      } catch {
        return { status: 400, body: { error: 'INVALID_JSON', message: 'Invalid JSON body' } };
      }
    }

    try {
      if (method === 'GET' && pathname === '/api/health') {
        return {
          status: 200,
          body: {
            ok: true,
            status: 'ok',
            service: 'gridcredit-cloudflare-worker',
            version: '1.0.0',
            tickIndex: store.tickIndex,
            garageCount: store.garage.length,
            lastCertId: store.lastState?.lastCertId ?? null,
            emergencyStatus: store.emergLog.st,
            regimeCode: store.lastState?.regime.code ?? 'pk',
          },
        };
      }

      if (method === 'GET' && pathname === '/api/state') {
        if (!store.lastState) {
          await this.runSingleTick(store, false);
          await this.persist(store);
        }
        return { status: 200, body: store.lastState };
      }

      if (method === 'POST' && pathname === '/api/tick') {
        const nextState = await this.runSingleTick(store, true);
        await this.persist(store);
        return { status: 200, body: nextState };
      }

      if (method === 'POST' && pathname === '/api/reset') {
        const resetStore = await this.createSeededStore();
        await this.persist(resetStore);
        return { status: 200, body: resetStore.lastState };
      }

      if (method === 'GET' && pathname === '/api/certs') {
        const list = store.certificates.map(([, cert]) => cert).reverse();
        return { status: 200, body: { certificates: list } };
      }

      if (method === 'GET' && pathname.startsWith('/api/cert/')) {
        const id = decodeURIComponent(pathname.slice('/api/cert/'.length));
        const found = store.certificates.find(([k]) => k === id)?.[1];
        if (!found) {
          return { status: 404, body: { error: 'CERT_404', message: `Certificate ${id} not found` } };
        }
        return { status: 200, body: found };
      }

      if (method === 'POST' && pathname === '/api/cert/verify') {
        const cert = body as unknown as CertificatePayload;
        if (!cert || typeof cert !== 'object' || !cert.inputsCanonical || !cert.outputsCanonical) {
          return { status: 400, body: { error: 'INVALID_CERT', message: 'Invalid certificate payload' } };
        }
        const result = await verifyCertificate(cert);
        return { status: 200, body: result };
      }

      if (method === 'GET' && pathname === '/api/day') {
        return { status: 200, body: this.buildDayAudit(store) };
      }

      if (method === 'POST' && pathname === '/api/day/verify') {
        return { status: 200, body: checkDayCert(body) };
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const rawName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
        const rawHandle = typeof body.handle === 'string' ? body.handle.trim() : '';
        const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';
        const rawRole = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'operator';
        const role: OperatorRole = OPERATOR_ROLES.has(rawRole) ? (rawRole as OperatorRole) : 'operator';
        const displayName = rawName.slice(0, 64) || 'GridCredit Operator';
        const cleanHandle =
          rawHandle.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) ||
          displayName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) ||
          'operator';
        const session: OperatorSession = {
          id: `op_${crypto.randomUUID().slice(0, 8)}`,
          displayName,
          handle: cleanHandle,
          email: rawEmail.slice(0, 120) || `${cleanHandle}@gridcredit.local`,
          role,
          signedInAt: new Date().toISOString(),
        };
        return { status: 200, body: { session } };
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        return { status: 200, body: { ok: true } };
      }

      if (method === 'GET' && pathname === '/api/proofs') {
        return { status: 200, body: { proofs: store.archivedProofs ?? [] } };
      }

      if (method === 'POST' && pathname === '/api/proofs/save') {
        const cert = body.certificate as CertificatePayload | undefined;
        if (!cert || typeof cert !== 'object' || typeof cert.id !== 'string') {
          return { status: 400, body: { error: 'INVALID_CERT', message: 'Certificate payload required' } };
        }
        const savedBy = typeof body.savedBy === 'string' && body.savedBy.trim() ? body.savedBy.trim().slice(0, 64) : 'Operator';
        const existing = store.archivedProofs ?? [];
        if (existing.some((p) => p.id === cert.id)) {
          return { status: 200, body: { proofs: existing, saved: false } };
        }
        const summary: ArchivedProofSummary = {
          id: cert.id,
          tickIndex: cert.tickIndex,
          timeLabel: cert.timeLabel,
          allocatedEvKw: cert.arithmetic.allocatedEvKw,
          headroomKw: cert.arithmetic.postAllocationHeadroomKw,
          inputDigest: cert.inputDigest,
          outputDigest: cert.outputDigest,
          verified: cert.verified,
          savedBy,
          savedAt: new Date().toISOString(),
        };
        store.archivedProofs = [summary, ...existing].slice(0, 32);
        await this.persist(store);
        return { status: 200, body: { proofs: store.archivedProofs, saved: true } };
      }

      if (method === 'POST' && pathname === '/api/config') {
        const nextTodGating =
          typeof body.todGatingEnabled === 'boolean' ? body.todGatingEnabled : store.todGatingEnabled;
        const mergedInput: Record<string, unknown> = {
          ...store.siteConfig,
          ...body,
          tod:
            body.tod && typeof body.tod === 'object'
              ? { ...store.siteConfig.tod, ...(body.tod as Record<string, unknown>) }
              : store.siteConfig.tod,
        };
        delete mergedInput.todGatingEnabled;

        store.siteConfig = cfg(mergedInput) as SiteConfigDto;
        store.todGatingEnabled = nextTodGating;
        store.certCounter += 1;
        const updated = await this.runSingleTick(store, false);
        await this.persist(store);
        return { status: 200, body: updated };
      }

      if (method === 'POST' && pathname === '/api/emergency/rise') {
        const at =
          body.at !== undefined ? Number(body.at) : tickToIntervalIndex(store.tickIndex);
        const nextLog = riseEmergency(store.emergLog, {
          kind: body.kind,
          at,
          by: body.by,
          why: body.why,
        });
        store.emergLog = {
          st: nextLog.st,
          at: nextLog.at,
          ev: nextLog.ev.map((e: { k: 'rise' | 'stop'; kind: EmergencyKind; at: number; by: string; why: string }) => ({ ...e })),
        };
        store.certCounter += 1;
        const updated = await this.runSingleTick(store, false);
        await this.persist(store);
        return { status: 200, body: updated };
      }

      if (method === 'POST' && pathname === '/api/emergency/stop') {
        const roleHeader = String(operatorRole ?? '').trim().toLowerCase();
        const operatorAuthorized = OPERATOR_ROLES.has(roleHeader);
        const at =
          body.at !== undefined ? Number(body.at) : tickToIntervalIndex(store.tickIndex);
        const nextLog = stopEmergency(store.emergLog, {
          kind: body.kind,
          at,
          by: body.by,
          why: body.why,
          ok: operatorAuthorized,
        });
        store.emergLog = {
          st: nextLog.st,
          at: nextLog.at,
          ev: nextLog.ev.map((e: { k: 'rise' | 'stop'; kind: EmergencyKind; at: number; by: string; why: string }) => ({ ...e })),
        };
        store.certCounter += 1;
        const updated = await this.runSingleTick(store, false);
        await this.persist(store);
        return { status: 200, body: updated };
      }

      if (method === 'POST' && pathname === '/api/metering') {
        const { device_id, seq, samples } = body;
        if (!device_id || typeof seq !== 'number') {
          return {
            status: 400,
            body: { error: 'INVALID_METERING', message: 'device_id and numeric seq are required' },
          };
        }
        const key = `${device_id}:${seq}`;
        if (store.meteringSeen.includes(key)) {
          return { status: 200, body: { idempotent: true, accepted: true, lastMetering: store.lastMetering } };
        }
        store.meteringSeen = [...store.meteringSeen.slice(-199), key];
        const sample = (Array.isArray(samples) && samples.length > 0 ? samples[0] : {}) as Record<string, unknown>;
        const l1 = Number(sample.l1_kw ?? store.lastState?.phases.L1 ?? 0);
        const l2 = Number(sample.l2_kw ?? store.lastState?.phases.L2 ?? 0);
        const l3 = Number(sample.l3_kw ?? store.lastState?.phases.L3 ?? 0);
        store.lastMetering = {
          deviceId: String(device_id),
          seq,
          timestamp: new Date().toISOString(),
          l1Kw: Math.round(l1 * 100) / 100,
          l2Kw: Math.round(l2 * 100) / 100,
          l3Kw: Math.round(l3 * 100) / 100,
          totalKw: Math.round((l1 + l2 + l3) * 100) / 100,
        };
        if (store.lastState) {
          store.lastState = { ...store.lastState, lastMetering: store.lastMetering };
        }
        await this.persist(store);
        return { status: 200, body: { idempotent: false, accepted: true, lastMetering: store.lastMetering } };
      }

      if (method === 'POST' && pathname === '/api/garage/add') {
        const { modelQuery, plate, owner, needKwh, deadlineOffsetTicks, maxAcKwOverride, isUserOwned } = body;
        if (!modelQuery || typeof modelQuery !== 'string' || !modelQuery.trim()) {
          return { status: 400, body: { error: 'INVALID_VEHICLE', message: 'Vehicle model name is required' } };
        }

        const detected = detectEvModel(modelQuery.trim());
        if (typeof maxAcKwOverride === 'number' && maxAcKwOverride > 0 && maxAcKwOverride <= 50) {
          detected.maxAcKw = Math.round(maxAcKwOverride * 10) / 10;
        }

        const id = `veh_${crypto.randomUUID().slice(0, 8)}`;
        const offset =
          typeof deadlineOffsetTicks === 'number' && deadlineOffsetTicks >= 4 ? deadlineOffsetTicks : 24;
        const deadlineTick = store.tickIndex + offset;
        const targetNeed =
          typeof needKwh === 'number' && needKwh > 1
            ? Math.min(detected.batteryKwh, Math.round(needKwh * 10) / 10)
            : Math.round(detected.batteryKwh * 0.45 * 10) / 10;

        const randSuffix = (crypto.getRandomValues(new Uint16Array(1))[0] % 9000) + 1000;
        const newVehicle: GarageVehicle = {
          id,
          plate:
            typeof plate === 'string' && plate.trim()
              ? plate.trim().toUpperCase()
              : `MH12 EV ${randSuffix}`,
          owner: typeof owner === 'string' && owner.trim() ? owner.trim() : 'Jeet (Garage)',
          isUserOwned: isUserOwned !== false,
          spec: detected,
          needKwh: targetNeed,
          deliveredKwh: 0,
          arrivalTick: store.tickIndex,
          deadlineTick,
          deadlineLabel: formatTickToTime(deadlineTick),
          pluggedIn: true,
        };

        store.garage = [newVehicle, ...store.garage];
        store.certCounter += 1;
        const updated = await this.runSingleTick(store, false);
        await this.persist(store);
        return { status: 200, body: { added: newVehicle, state: updated } };
      }

      if (method === 'PATCH' && pathname.startsWith('/api/garage/')) {
        const id = decodeURIComponent(pathname.slice('/api/garage/'.length));
        const idx = store.garage.findIndex((v) => v.id === id);
        if (idx < 0) {
          return { status: 404, body: { error: 'VEHICLE_404', message: `Vehicle ${id} not found` } };
        }
        const existing = store.garage[idx];
        const { pluggedIn, needKwh, deadlineOffsetTicks } = body;
        const nextNeed =
          typeof needKwh === 'number' && needKwh >= 2
            ? Math.min(existing.spec.batteryKwh, Math.round(needKwh * 10) / 10)
            : existing.needKwh;
        const nextDeadlineTick =
          typeof deadlineOffsetTicks === 'number' && deadlineOffsetTicks >= 2
            ? store.tickIndex + deadlineOffsetTicks
            : existing.deadlineTick;

        store.garage[idx] = {
          ...existing,
          pluggedIn: typeof pluggedIn === 'boolean' ? pluggedIn : existing.pluggedIn,
          needKwh: nextNeed,
          deadlineTick: nextDeadlineTick,
          deadlineLabel: formatTickToTime(nextDeadlineTick),
        };
        store.certCounter += 1;
        const updated = await this.runSingleTick(store, false);
        await this.persist(store);
        return { status: 200, body: updated };
      }

      if (method === 'DELETE' && pathname.startsWith('/api/garage/')) {
        const id = decodeURIComponent(pathname.slice('/api/garage/'.length));
        if (!store.garage.some((v) => v.id === id)) {
          return { status: 404, body: { error: 'VEHICLE_404', message: `Vehicle ${id} not found` } };
        }
        store.garage = store.garage.filter((v) => v.id !== id);
        store.certCounter += 1;
        const updated = await this.runSingleTick(store, false);
        await this.persist(store);
        return { status: 200, body: updated };
      }

      if (method === 'POST' && pathname === '/api/garage/replace') {
        const { vehicles } = body;
        if (!Array.isArray(vehicles) || vehicles.length === 0 || vehicles.length > 40) {
          return { status: 400, body: { error: 'INVALID_GARAGE', message: 'Valid non-empty vehicles array required' } };
        }
        const sanitized: GarageVehicle[] = vehicles
          .filter((v): v is GarageVehicle =>
            Boolean(v && typeof v === 'object' && typeof (v as GarageVehicle).id === 'string' && (v as GarageVehicle).spec?.model),
          )
          .map((v) => ({
            ...v,
            needKwh: Math.min(250, Math.max(1, Number(v.needKwh) || 20)),
            deliveredKwh: Math.min(250, Math.max(0, Number(v.deliveredKwh) || 0)),
            deadlineTick: Math.min(1000, Math.max(0, Number(v.deadlineTick) || 24)),
            arrivalTick: Math.min(1000, Math.max(0, Number(v.arrivalTick) || 0)),
            pluggedIn: Boolean(v.pluggedIn),
          }));

        if (sanitized.length === 0) {
          return { status: 400, body: { error: 'INVALID_GARAGE', message: 'No valid vehicles provided' } };
        }

        store.garage = sanitized;
        store.certCounter += 1;
        const updated = await this.runSingleTick(store, false);
        await this.persist(store);
        return { status: 200, body: updated };
      }

      return { status: 404, body: { error: 'NOT_FOUND', message: `${method} ${pathname} not found` } };
    } catch (err) {
      const code = extractErrorCode(err);
      console.error(JSON.stringify({ message: 'do_api_error', method, pathname, code }));
      return { status: errorStatus(code), body: { error: code, message: code } };
    }
  }

  async dispatchApi(
    method: string,
    pathname: string,
    bodyText: string | null,
    operatorRole: string | null,
  ): Promise<{ status: number; bodyJson: string }> {
    const res = await this.dispatchApiInner(method, pathname, bodyText, operatorRole);
    return { status: res.status, bodyJson: JSON.stringify(res.body) };
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, X-Operator-Role',
          },
        });
      }

      const stub = env.GRIDCREDIT_DO.getByName('palava-sector-12');
      const bodyText =
        request.method === 'GET' || request.method === 'HEAD' ? null : await request.text();
      const operatorRole = request.headers.get('X-Operator-Role');
      const result = await stub.dispatchApi(request.method, url.pathname, bodyText, operatorRole);

      console.log(
        JSON.stringify({
          message: 'api_request',
          method: request.method,
          path: url.pathname,
          status: result.status,
        }),
      );

      return new Response(result.bodyJson, {
        status: result.status,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        },
      });
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
