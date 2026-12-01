import test from 'node:test';
import assert from 'node:assert/strict';
import { computeVehicleSocPercent, createInitialGarage, detectEvModel } from './evDatabase';
import { allocateTick, SITE_CONFIG, verifyCertificate } from './allocator';
import { blank as blankEmergency, rise as riseEmergency, stop as stopEmergency } from '../../backend/src/emerg.js';
import { cfg } from '../../backend/src/site.js';
import { day, run as runDay } from '../../backend/src/alloc.js';
import { check as checkDayCert, sign as signDayCert } from '../../backend/src/cert.js';
import { rohan } from '../../backend/src/rohan.js';
import { demand } from '../../backend/src/tod.js';
import type { LedgerMetrics } from './types';

const emptyLedger: LedgerMetrics = {
  servedKwh: 0,
  uncontrolledKwh: 0,
  coordinatedInr: 0,
  uncontrolledInr: 0,
  savingsInr: 0,
  peakDemandAvoidedKw: 0,
  demandChargeAvoidedInr: 0,
  demandSavingsMonthlyInr: 0,
  energyRateInr: SITE_CONFIG.energyRateInr,
  offPeakRateInr: 9.10125,
  peakRateInr: 12.135,
  demandRateInrPerKva: SITE_CONFIG.demandRateInrPerKva,
};

test('EV detector accurately recognizes Tesla Model S Plaid, Tata Curvv EV, Rimac Nevera, and handles typos', () => {
  const tesla = detectEvModel('texla model s plaid');
  assert.equal(tesla.brand, 'Tesla');
  assert.equal(tesla.model, 'Model S Plaid');
  assert.equal(tesla.batteryKwh, 100);

  const curvv = detectEvModel('tata curvv ev');
  assert.equal(curvv.brand, 'Tata');
  assert.equal(curvv.model, 'Curvv.ev 55');
  assert.equal(curvv.maxAcKw, 7.2);

  const nevera = detectEvModel('rimac nevera');
  assert.equal(nevera.brand, 'Rimac');
  assert.equal(nevera.model, 'Nevera');
  assert.equal(nevera.maxAcKw, 22);

  const custom = detectEvModel('Lucid Gravity Touring');
  assert.equal(custom.detectedConfidence, 'custom_inferred');
  assert.ok(custom.batteryKwh > 0);
});

test('computeVehicleSocPercent computes arrival, mid-charge, and 100% completion accurately', () => {
  assert.equal(computeVehicleSocPercent(100, 32, 0), 68);
  assert.equal(computeVehicleSocPercent(100, 32, 16), 84);
  assert.equal(computeVehicleSocPercent(100, 32, 32), 100);
  assert.equal(computeVehicleSocPercent(55, 22, 11), 80);
});

test('Allocator never exceeds site limit or per-phase ceiling across multiple ticks', async () => {
  let garage = createInitialGarage();
  let ledger = { ...emptyLedger };
  let peakUncontrolled = 0;

  for (let tick = 0; tick < 20; tick++) {
    const res = await allocateTick({
      tickIndex: tick,
      garage,
      certNumber: tick + 1,
      cumulativeLedger: ledger,
      peakUncontrolledKwSoFar: peakUncontrolled,
    });
    assert.ok(
      res.site.totalLoadKw <= SITE_CONFIG.limitKw - SITE_CONFIG.reserveKw + 0.01,
      `Tick ${tick} exceeded usable site limit: ${res.site.totalLoadKw}`,
    );
    assert.ok(res.phases.L1 <= SITE_CONFIG.phaseCeilingKw + 0.01);
    assert.ok(res.phases.L2 <= SITE_CONFIG.phaseCeilingKw + 0.01);
    assert.ok(res.phases.L3 <= SITE_CONFIG.phaseCeilingKw + 0.01);
    assert.equal(res.phases.overloaded, false);
    assert.ok(res.site.uncontrolledTotalKw > res.site.limitKw, 'Uncontrolled baseline should punch through limit');

    garage = res.updatedGarage;
    peakUncontrolled = Math.max(peakUncontrolled, res.site.uncontrolledTotalKw);
    ledger = {
      ...ledger,
      servedKwh: ledger.servedKwh + res.ledgerDelta.servedKwh,
      uncontrolledKwh: ledger.uncontrolledKwh + res.ledgerDelta.uncontrolledKwh,
      coordinatedInr: ledger.coordinatedInr + res.ledgerDelta.coordinatedInr,
      uncontrolledInr: ledger.uncontrolledInr + res.ledgerDelta.uncontrolledInr,
    };
  }
});

test('ToD peak gating defers flexible vehicles during peak and releases them off-peak', async () => {
  const garage = createInitialGarage();
  // Tick 6 = 19:30 IST (Peak ToD window 18-22)
  const peakRes = await allocateTick({
    tickIndex: 6,
    garage,
    certNumber: 7,
    cumulativeLedger: emptyLedger,
    peakUncontrolledKwSoFar: 0,
    todGatingEnabled: true,
  });
  assert.equal(peakRes.regimeCode, 'pk');
  assert.ok(peakRes.deferredCount > 0, 'Flexible EVs should defer during Peak ToD');

  // Tick 16 = 22:00 IST (Off-Peak ToD)
  const offPeakRes = await allocateTick({
    tickIndex: 16,
    garage,
    certNumber: 17,
    cumulativeLedger: emptyLedger,
    peakUncontrolledKwSoFar: 0,
    todGatingEnabled: true,
  });
  assert.equal(offPeakRes.regimeCode, 'op');
  assert.equal(offPeakRes.deferredCount, 0);
  assert.ok(offPeakRes.site.evLoadKw > peakRes.site.evLoadKw, 'Off-peak should unleash deferred EV charging');
});

test('Emergency stop latches EV power to 0 kW until authorized operator clears it', async () => {
  const garage = createInitialGarage();
  const latched = riseEmergency(blankEmergency(), {
    kind: 'fire',
    at: 78,
    by: 'ronit',
    why: 'smoke sensor triggered',
  });

  const cutRes = await allocateTick({
    tickIndex: 6,
    garage,
    certNumber: 10,
    cumulativeLedger: emptyLedger,
    peakUncontrolledKwSoFar: 0,
    emergLog: latched as ReturnType<typeof blankEmergency> & { st: 'ok' | 'live'; at: number; ev: never[] },
  });
  assert.equal(cutRes.emergencyDead, true);
  assert.equal(cutRes.site.evLoadKw, 0);
  assert.ok(cutRes.sessions.every((s) => s.powerKw === 0));
  assert.equal(cutRes.certificate.verified, true);

  assert.throws(
    () => stopEmergency(latched, { kind: 'fire', at: 79, by: 'ronit', why: 'clear', ok: false }),
    /EMG_DENY/,
  );

  const cleared = stopEmergency(latched, {
    kind: 'fire',
    at: 79,
    by: 'ronit',
    why: 'all clear',
    ok: true,
  });
  const resumedRes = await allocateTick({
    tickIndex: 16,
    garage,
    certNumber: 11,
    cumulativeLedger: emptyLedger,
    peakUncontrolledKwSoFar: 0,
    emergLog: cleared as ReturnType<typeof blankEmergency> & { st: 'ok' | 'live'; at: number; ev: never[] },
  });
  assert.equal(resumedRes.emergencyDead, false);
  assert.ok(resumedRes.site.evLoadKw > 0);
});

test('Certificate verification passes for valid cert and fails if tampered', async () => {
  const garage = createInitialGarage();
  const res = await allocateTick({
    tickIndex: 6,
    garage,
    certNumber: 42,
    cumulativeLedger: emptyLedger,
    peakUncontrolledKwSoFar: 0,
  });

  const validResult = await verifyCertificate(res.certificate);
  assert.equal(validResult.valid, true);
  assert.equal(validResult.inputDigestMatch, true);
  assert.equal(validResult.outputDigestMatch, true);

  const tampered = {
    ...res.certificate,
    outputsCanonical: res.certificate.outputsCanonical.replace('"allocatedEvKw":', '"allocatedEvKw":999,'),
  };
  const tamperedResult = await verifyCertificate(tampered);
  assert.equal(tamperedResult.valid, false);
  assert.equal(tamperedResult.outputDigestMatch, false);
});

test('24h Day Audit backend integration produces verified Rohan baseline metrics', () => {
  const siteCfg = cfg();
  const d = day(rohan());
  const out = runDay(d, siteCfg, blankEmergency());
  const cert = signDayCert(d, siteCfg, out);
  assert.deepEqual(checkDayCert(cert), { ok: true, err: [] });
  assert.equal(out.peak, 40);
  assert.equal(demand(53, out.peak, siteCfg), 7231.25);
  const ses14 = out.ses.find((s: { id: string }) => s.id === 'ses_14');
  assert.equal(ses14.miss, 20.3);
});
