import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { day, run as runDay } from './backend/src/alloc.js';
import { check as checkDayCert, sign as signDayCert } from './backend/src/cert.js';
import {
  KINDS as EMERGENCY_KINDS,
  blank as blankEmergency,
  rise as riseEmergency,
  stop as stopEmergency,
  wins as emergencyWins,
} from './backend/src/emerg.js';
import { rohan } from './backend/src/rohan.js';
import { DEF, cfg, r6 } from './backend/src/site.js';
import { bill, demand, rate } from './backend/src/tod.js';
import {
  allocateTick,
  computeMonthlyDemandSavings,
  tickToIntervalIndex,
  verifyCertificate,
  type BackendEmergencyLog,
} from './src/engine/allocator';
import { createInitialGarage, detectEvModel, formatTickToTime } from './src/engine/evDatabase';
import crypto from 'node:crypto';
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
} from './src/engine/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OPERATOR_ROLES = new Set(['operator', 'warden', 'admin']);
const UNCONTROLLED_ROHAN_PEAK_KW = 53;

interface StoreState {
  tickIndex: number;
  certCounter: number;
  garage: GarageVehicle[];
  siteConfig: SiteConfigDto;
  emergLog: BackendEmergencyLog;
  todGatingEnabled: boolean;
  ledger: LedgerMetrics;
  peakUncontrolledKw: number;
  history: TickHistoryPoint[];
  certificates: Map<string, CertificatePayload>;
  archivedProofs: ArchivedProofSummary[];
  lastState: GridStateResponse | null;
  meteringSeen: Set<string>;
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

const initialConfig = cfg(DEF) as SiteConfigDto;

const store: StoreState = {
  tickIndex: 0,
  certCounter: 1,
  garage: [],
  siteConfig: initialConfig,
  emergLog: blankEmergency() as BackendEmergencyLog,
  todGatingEnabled: true,
  ledger: makeInitialLedger(initialConfig),
  peakUncontrolledKw: 0,
  history: [],
  certificates: new Map(),
  archivedProofs: [],
  lastState: null,
  meteringSeen: new Set(),
  lastMetering: null,
};

function buildDayAudit(): DayAudit {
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

function errorStatus(code: string): number {
  if (code === 'CERT_404') return 404;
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

async function runSingleTick(advanceTick: boolean): Promise<GridStateResponse> {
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
    emergLog: store.emergLog,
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

  store.certificates.set(res.certificate.id, res.certificate);

  const dayAudit = buildDayAudit();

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

async function seedInitialState() {
  store.siteConfig = cfg(DEF) as SiteConfigDto;
  store.emergLog = blankEmergency() as BackendEmergencyLog;
  store.todGatingEnabled = true;
  store.tickIndex = 0;
  store.certCounter = 1;
  store.garage = createInitialGarage();
  store.ledger = makeInitialLedger(store.siteConfig);
  store.peakUncontrolledKw = 0;
  store.history = [];
  store.certificates.clear();
  store.meteringSeen.clear();
  store.lastMetering = null;

  await runSingleTick(false);
  // Pre-advance 6 ticks (18:00 -> 19:30 IST, interval 78 of 96) so evening curve & ToD deferral start populated
  for (let i = 0; i < 6; i++) {
    await runSingleTick(true);
  }
}

function resolveDistDir(): string {
  const sameDir = path.resolve(__dirname, 'dist');
  if (fs.existsSync(sameDir)) return sameDir;
  return path.resolve(__dirname, '..', 'dist');
}

async function startServer() {
  await seedInitialState();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'ok',
      service: 'gridcredit-merged',
      version: '1.0.0',
      tickIndex: store.tickIndex,
      garageCount: store.garage.length,
      lastCertId: store.lastState?.lastCertId ?? null,
      emergencyStatus: store.emergLog.st,
      regimeCode: store.lastState?.regime.code ?? 'pk',
    });
  });

  app.get('/api/state', async (_req, res) => {
    if (!store.lastState) {
      await runSingleTick(false);
    }
    res.json(store.lastState);
  });

  app.post('/api/tick', async (_req, res) => {
    const nextState = await runSingleTick(true);
    res.json(nextState);
  });

  app.post('/api/reset', async (_req, res) => {
    await seedInitialState();
    res.json(store.lastState);
  });

  app.get('/api/certs', (_req, res) => {
    res.json({ certificates: Array.from(store.certificates.values()).reverse() });
  });

  app.get('/api/cert/:id', (req, res) => {
    const cert = store.certificates.get(req.params.id);
    if (!cert) {
      res.status(404).json({ error: 'CERT_404', message: `Certificate ${req.params.id} not found` });
      return;
    }
    res.json(cert);
  });

  app.post('/api/cert/verify', async (req, res) => {
    const cert = req.body;
    if (!cert || typeof cert !== 'object' || !cert.inputsCanonical || !cert.outputsCanonical) {
      res.status(400).json({ error: 'INVALID_CERT', message: 'Invalid certificate payload' });
      return;
    }
    const result = await verifyCertificate(cert);
    res.json(result);
  });

  app.get('/api/day', (_req, res) => {
    res.json(buildDayAudit());
  });

  app.post('/api/day/verify', (req, res) => {
    res.json(checkDayCert(req.body));
  });

  app.post('/api/auth/login', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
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
    res.json({ session });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/proofs', (_req, res) => {
    res.json({ proofs: store.archivedProofs });
  });

  app.post('/api/proofs/save', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const cert = body.certificate as CertificatePayload | undefined;
    if (!cert || typeof cert !== 'object' || typeof cert.id !== 'string') {
      res.status(400).json({ error: 'INVALID_CERT', message: 'Certificate payload required' });
      return;
    }
    if (store.archivedProofs.some((p) => p.id === cert.id)) {
      res.json({ proofs: store.archivedProofs, saved: false });
      return;
    }
    const savedBy = typeof body.savedBy === 'string' && body.savedBy.trim() ? body.savedBy.trim().slice(0, 64) : 'Operator';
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
    store.archivedProofs = [summary, ...store.archivedProofs].slice(0, 32);
    res.json({ proofs: store.archivedProofs, saved: true });
  });

  app.post('/api/config', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const nextTodGating =
        typeof body.todGatingEnabled === 'boolean' ? body.todGatingEnabled : store.todGatingEnabled;
      const mergedInput = {
        ...store.siteConfig,
        ...body,
        tod:
          body.tod && typeof body.tod === 'object'
            ? { ...store.siteConfig.tod, ...(body.tod as Record<string, unknown>) }
            : store.siteConfig.tod,
      };
      delete (mergedInput as Record<string, unknown>).todGatingEnabled;

      store.siteConfig = cfg(mergedInput) as SiteConfigDto;
      store.todGatingEnabled = nextTodGating;
      store.certCounter += 1;
      const updated = await runSingleTick(false);
      res.json(updated);
    } catch (err) {
      const code = extractErrorCode(err);
      res.status(errorStatus(code)).json({ error: code, message: code });
    }
  });

  app.post('/api/emergency/rise', async (req, res) => {
    try {
      const payload = req.body || {};
      const at =
        payload.at !== undefined ? Number(payload.at) : tickToIntervalIndex(store.tickIndex);
      store.emergLog = riseEmergency(store.emergLog, {
        kind: payload.kind,
        at,
        by: payload.by,
        why: payload.why,
      }) as BackendEmergencyLog;
      store.certCounter += 1;
      const updated = await runSingleTick(false);
      res.json(updated);
    } catch (err) {
      const code = extractErrorCode(err);
      res.status(errorStatus(code)).json({ error: code, message: code });
    }
  });

  app.post('/api/emergency/stop', async (req, res) => {
    try {
      const payload = req.body || {};
      const roleHeader = String(req.headers['x-operator-role'] ?? '').trim().toLowerCase();
      const operatorAuthorized = OPERATOR_ROLES.has(roleHeader);
      const at =
        payload.at !== undefined ? Number(payload.at) : tickToIntervalIndex(store.tickIndex);
      store.emergLog = stopEmergency(store.emergLog, {
        kind: payload.kind,
        at,
        by: payload.by,
        why: payload.why,
        ok: operatorAuthorized,
      }) as BackendEmergencyLog;
      store.certCounter += 1;
      const updated = await runSingleTick(false);
      res.json(updated);
    } catch (err) {
      const code = extractErrorCode(err);
      res.status(errorStatus(code)).json({ error: code, message: code });
    }
  });

  app.post('/api/metering', (req, res) => {
    const { device_id, seq, samples } = req.body || {};
    if (!device_id || typeof seq !== 'number') {
      res.status(400).json({ error: 'INVALID_METERING', message: 'device_id and numeric seq are required' });
      return;
    }
    const key = `${device_id}:${seq}`;
    if (store.meteringSeen.has(key)) {
      res.json({ idempotent: true, accepted: true, lastMetering: store.lastMetering });
      return;
    }
    store.meteringSeen.add(key);
    const sample = Array.isArray(samples) && samples.length > 0 ? samples[0] : {};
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
    res.json({ idempotent: false, accepted: true, lastMetering: store.lastMetering });
  });

  app.post('/api/garage/add', async (req, res) => {
    const { modelQuery, plate, owner, needKwh, deadlineOffsetTicks, maxAcKwOverride, isUserOwned } = req.body || {};
    if (!modelQuery || typeof modelQuery !== 'string' || !modelQuery.trim()) {
      res.status(400).json({ error: 'INVALID_VEHICLE', message: 'Vehicle model name is required' });
      return;
    }

    const detected = detectEvModel(modelQuery.trim());
    if (typeof maxAcKwOverride === 'number' && maxAcKwOverride > 0 && maxAcKwOverride <= 50) {
      detected.maxAcKw = Math.round(maxAcKwOverride * 10) / 10;
    }

    const id = `veh_${Date.now().toString(36).slice(-5)}`;
    const offset = typeof deadlineOffsetTicks === 'number' && deadlineOffsetTicks >= 4 ? deadlineOffsetTicks : 24;
    const deadlineTick = store.tickIndex + offset;
    const targetNeed =
      typeof needKwh === 'number' && needKwh > 1
        ? Math.min(detected.batteryKwh, Math.round(needKwh * 10) / 10)
        : Math.round(detected.batteryKwh * 0.45 * 10) / 10;

    const newVehicle: GarageVehicle = {
      id,
      plate:
        typeof plate === 'string' && plate.trim()
          ? plate.trim().toUpperCase()
          : `MH12 EV ${Math.floor(1000 + Math.random() * 8999)}`,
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
    const updated = await runSingleTick(false);
    res.json({ added: newVehicle, state: updated });
  });

  app.patch('/api/garage/:id', async (req, res) => {
    const { id } = req.params;
    const idx = store.garage.findIndex((v) => v.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'VEHICLE_404', message: `Vehicle ${id} not found` });
      return;
    }
    const existing = store.garage[idx];
    const { pluggedIn, needKwh, deadlineOffsetTicks } = req.body || {};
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
    const updated = await runSingleTick(false);
    res.json(updated);
  });

  app.delete('/api/garage/:id', async (req, res) => {
    const { id } = req.params;
    const exists = store.garage.some((v) => v.id === id);
    if (!exists) {
      res.status(404).json({ error: 'VEHICLE_404', message: `Vehicle ${id} not found` });
      return;
    }
    store.garage = store.garage.filter((v) => v.id !== id);
    store.certCounter += 1;
    const updated = await runSingleTick(false);
    res.json(updated);
  });

  app.post('/api/garage/replace', async (req, res) => {
    const { vehicles } = req.body || {};
    if (!Array.isArray(vehicles) || vehicles.length === 0 || vehicles.length > 40) {
      res.status(400).json({ error: 'INVALID_GARAGE', message: 'Valid non-empty vehicles array required' });
      return;
    }
    const sanitized: GarageVehicle[] = vehicles
      .filter((v): v is GarageVehicle => Boolean(v && typeof v.id === 'string' && v.spec && typeof v.spec.model === 'string'))
      .map((v) => ({
        ...v,
        needKwh: Math.min(250, Math.max(1, Number(v.needKwh) || 20)),
        deliveredKwh: Math.min(250, Math.max(0, Number(v.deliveredKwh) || 0)),
        deadlineTick: Math.min(1000, Math.max(0, Number(v.deadlineTick) || 24)),
        arrivalTick: Math.min(1000, Math.max(0, Number(v.arrivalTick) || 0)),
        pluggedIn: Boolean(v.pluggedIn),
      }));

    if (sanitized.length === 0) {
      res.status(400).json({ error: 'INVALID_GARAGE', message: 'No valid vehicles provided' });
      return;
    }

    store.garage = sanitized;
    store.certCounter += 1;
    const updated = await runSingleTick(false);
    res.json(updated);
  });

  const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = resolveDistDir();
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  app.listen(port, host, () => {
    console.log(`GridCredit server listening on http://${host}:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GridCredit server:', err);
  process.exit(1);
});
