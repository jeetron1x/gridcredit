import assert from 'node:assert/strict';
import { cfg, r6, uid, txt } from '../src/site.js';
import { N, Q, head, rate, regAt, bill, demand } from '../src/tod.js';
import { blank, rise, stop, wins } from '../src/emerg.js';
import { day, run } from '../src/alloc.js';
import { sign, check, canon } from '../src/cert.js';
import { LOAD, SES, rohan } from '../src/rohan.js';

let pass = 0;
let fail = 0;

function t(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (e) {
    fail += 1;
    console.error('FAIL ' + name + ': ' + e.message);
  }
}

const zeros = () => new Array(N).fill(0);
const E = (kind, at, by, why) => ({ kind, at, by, why });
const dead = (l, ix) => wins(l).some((w) => ix >= w[0] && ix < w[1]);
const c = cfg();

// --- config and input guards ---------------------------------------------
t('reserve must stay under the ceiling', () => {
  assert.throws(() => cfg({ res: 45 }), /RES_CAP/);
  assert.throws(() => cfg({ pf: 0 }), /pf_RANGE/);
  assert.throws(() => cfg({ cap: NaN }), /cap_NUM/);
});

t('peak windows must be ordered and non-overlapping', () => {
  assert.throws(() => cfg({ pk: [[12, 9]] }), /PK_ORDER/);
  assert.throws(() => cfg({ pk: [[10, 12], [9, 10]] }), /PK_SORT/);
  assert.throws(() => cfg({ pk: [[9, 25]] }), /pk_RANGE/);
});

t('ids and notes are charset limited', () => {
  assert.equal(uid('ses_14'), 'ses_14');
  assert.throws(() => uid('a b'), /_BAD/);
  assert.throws(() => uid('x'.repeat(33)), /_BAD/);
  assert.throws(() => txt('a\nb'), /_CTL/);
  assert.throws(() => txt('   '), /_LEN/);
});

t('day input is validated', () => {
  assert.throws(() => day({ load: new Array(95).fill(0), ses: [] }), /LOAD_LEN/);
  assert.throws(() => day({ load: [1e9, ...zeros().slice(1)], ses: [] }), /load_RANGE/);
  const dup = [
    { id: 'a', st: 0, dl: 4, kw: 7.4, kwh: 1 },
    { id: 'a', st: 0, dl: 4, kw: 7.4, kwh: 1 }
  ];
  assert.throws(() => day({ load: zeros(), ses: dup }), /SES_DUP/);
  assert.throws(() => day({ load: zeros(), ses: [{ id: 'a', st: 4, dl: 4, kw: 7.4, kwh: 1 }] }), /SES_WIN/);
  assert.throws(() => day({ load: zeros(), ses: [{ id: 'a', st: 0, dl: 4, kw: 0, kwh: 1 }] }), /kw_RANGE/);
  assert.throws(() => day({ load: zeros(), ses: [{ id: 'a', st: 0.5, dl: 4, kw: 7.4, kwh: 1 }] }), /st_INT/);
  assert.equal(day({ load: zeros(), ses: [] }).ses.length, 0);
});

// --- the raw day ----------------------------------------------------------
t('the raw day is 96 intervals and 20 sessions', () => {
  assert.equal(LOAD.length, N);
  assert.equal(SES.length, 20);
  assert.ok(Object.isFrozen(LOAD) && Object.isFrozen(SES));
  const d = day(rohan());
  assert.equal(d.load.length, N);
  assert.equal(d.ses.length, 20);
});

t('the raw day carries 143.5 kWh of demand', () => {
  const sum = day(rohan()).ses.reduce((a, s) => a + s.kwh, 0);
  assert.equal(r6(sum), 143.5);
});

t('ses_14 is short by the 20.3 kWh the note reports', () => {
  const o = run(day(rohan()), c, blank());
  const s = o.ses.find((x) => x.id === 'ses_14');
  assert.equal(s.got, 1.85);   // one interval at 7.4 kW
  assert.equal(s.miss, 20.3);
});

// --- usage regime ---------------------------------------------------------
t('peak windows map to the right intervals', () => {
  assert.equal(regAt(c, 0), 'op');   // 00:00
  assert.equal(regAt(c, 35), 'op');  // 08:45
  assert.equal(regAt(c, 36), 'pk');  // 09:00
  assert.equal(regAt(c, 47), 'pk');  // 11:45
  assert.equal(regAt(c, 48), 'op');  // 12:00
  assert.equal(regAt(c, 71), 'op');  // 17:45
  assert.equal(regAt(c, 72), 'pk');  // 18:00
  assert.equal(regAt(c, 87), 'pk');  // 21:45
  assert.equal(regAt(c, 88), 'op');  // 22:00
});

t('headroom matches the plan arithmetic', () => {
  assert.equal(head(c, 0), 40);      // 45 - 5
  assert.equal(head(c, 21.3), 18.7); // 45 - 5 - 21.3
  assert.equal(head(c, 50), 0);      // building already over the ceiling
  assert.equal(head(cfg({ ph: 4 }), 0), 12); // phase budget binds
});

t('rates and the demand-charge proxy', () => {
  assert.equal(rate(c, 'op'), 9.10125);      // 8.09 / 0.8 * 0.9
  assert.equal(rate(c, 'pk'), 12.135);       // 8.09 / 0.8 * 1.2
  assert.equal(demand(53, 40, c), 7231.25);  // (53-40) / 0.8 * 445
});

// --- allocation -----------------------------------------------------------
t('a single session charges inside its window', () => {
  const d = day({ load: zeros(), ses: [{ id: 'a', st: 0, dl: 4, kw: 7.4, kwh: 1.85 }] });
  const o = run(d, c, blank());
  assert.equal(o.ses[0].got, 1.85);
  assert.equal(o.ses[0].miss, 0);
  assert.equal(o.iv[0].ev, 7.4);
  assert.equal(o.iv[1].ev, 0);
  assert.equal(o.peak, 7.4);
  const b = bill(c, o.iv);
  assert.equal(b.kwh, 1.85);
  assert.ok(Math.abs(b.cost - 16.837313) < 1e-6);
});

t('peak hours defer a flexible car to off-peak', () => {
  const d = day({ load: zeros(), ses: [{ id: 'p', st: 72, dl: 96, kw: 7.4, kwh: 7.4 }] });
  const gated = run(d, c, blank());
  const open = run(d, cfg({ pk: [] }), blank());
  // Measured on the real clock windows, so the ungated run is compared fairly.
  const pk = (o) => o.iv.filter((r) => regAt(c, r.ix) === 'pk').reduce((a, r) => a + r.ev * Q, 0);
  assert.equal(pk(open), 7.4);
  assert.equal(pk(gated), 0);
  assert.equal(gated.ses[0].got, 7.4);
  assert.equal(gated.ses[0].miss, 0);
});

t('no interval ever exceeds the ceiling', () => {
  const o = run(day(rohan()), c, blank());
  for (const r of o.iv) {
    assert.ok(r.ev <= head(c, r.load) + 1e-9, 'interval ' + r.ix);
    assert.ok(r.load + r.ev <= c.cap - c.res + 1e-9, 'interval ' + r.ix);
  }
  assert.ok(o.peak <= c.cap - c.res + 1e-9);
});

t('allocation is deterministic', () => {
  assert.equal(canon(run(day(rohan()), c, blank())), canon(run(day(rohan()), c, blank())));
});

t('energy is conserved across sessions', () => {
  const d = day(rohan());
  const o = run(d, c, blank());
  const req = d.ses.reduce((a, s) => a + s.kwh, 0);
  const got = o.ses.reduce((a, s) => a + s.got, 0);
  const miss = o.ses.reduce((a, s) => a + s.miss, 0);
  const put = o.iv.reduce((a, r) => a + r.ev * Q, 0);
  assert.ok(Math.abs(req - (got + miss)) < 1e-6);
  assert.ok(Math.abs(got - put) < 1e-6);
});

// --- emergency protocol ---------------------------------------------------
t('an emergency latches until an operator clears it', () => {
  const l = rise(blank(), E('fire', 40, 'ronit', 'smoke in basement'));
  assert.equal(l.st, 'live');
  assert.equal(dead(l, 39), false);
  assert.equal(dead(l, 40), true);
  assert.equal(dead(l, 95), true);
  assert.deepEqual(wins(l), [[40, N]]);
  assert.throws(() => rise(l, E('grid', 50, 'ronit', 'again')), /EMG_LIVE/);
  assert.throws(() => stop(l, { ...E('fire', 60, 'ronit', 'clear'), ok: false }), /EMG_DENY/);
  const off = stop(l, { ...E('fire', 60, 'ronit', 'cleared by warden'), ok: true });
  assert.equal(off.st, 'ok');
  assert.deepEqual(wins(off), [[40, 60]]);
  assert.equal(dead(off, 59), true);
  assert.equal(dead(off, 60), false);
  assert.throws(() => stop(off, { ...E('fire', 70, 'ronit', 'again'), ok: true }), /EMG_IDLE/);
});

t('emergency input is validated', () => {
  assert.throws(() => rise(blank(), E('party', 10, 'ronit', 'nope')), /EMG_KIND/);
  assert.throws(() => rise(blank(), E('fire', 96, 'ronit', 'late')), /at_RANGE/);
  assert.throws(() => rise(blank(), E('fire', 10, 'bad id', 'x')), /by_BAD/);
  const l = rise(blank(), E('fire', 40, 'ronit', 'smoke'));
  assert.throws(() => stop(l, { ...E('fire', 30, 'ronit', 'too early'), ok: true }), /EMG_ORDER/);
});

t('charging stops at the trigger and resumes after clearing', () => {
  const d = day(rohan());
  const live = rise(blank(), E('grid', 40, 'ronit', 'feeder fault'));
  const cut = run(d, c, live);
  const none = run(d, c, blank());
  for (let ix = 40; ix < N; ix++) assert.equal(cut.iv[ix].ev, 0, 'interval ' + ix);
  assert.ok(bill(c, cut.iv).kwh < bill(c, none.iv).kwh);
  const back = stop(live, { ...E('grid', 60, 'ronit', 'supply restored'), ok: true });
  const res = run(d, c, back);
  assert.ok(bill(c, res.iv).kwh > bill(c, cut.iv).kwh);
  assert.equal(res.iv[59].ev, 0);
});

// --- certificate ----------------------------------------------------------
t('a clean certificate verifies', () => {
  const d = day(rohan());
  const cert = sign(d, c, run(d, c, blank()), '2026-12-01T00:00:00.000Z');
  assert.deepEqual(check(cert), { ok: true, err: [] });
});

t('a certificate with an emergency still verifies', () => {
  const d = day(rohan());
  const l = rise(blank(), E('flood', 30, 'ronit', 'pump room flooding'));
  const cert = sign(d, c, run(d, c, l), '2026-12-01T00:00:00.000Z');
  assert.deepEqual(check(cert), { ok: true, err: [] });
});

t('tampering is caught', () => {
  const d = day(rohan());
  const cert = sign(d, c, run(d, c, blank()), '2026-12-01T00:00:00.000Z');
  const a = JSON.parse(JSON.stringify(cert));
  a.o.iv[10].ev += 5;
  const ra = check(a);
  assert.equal(ra.ok, false);
  assert.ok(ra.err.includes('H_O'), ra.err.join(','));
  const b = JSON.parse(JSON.stringify(cert));
  b.d.load[5] += 1;
  const rb = check(b);
  assert.equal(rb.ok, false);
  assert.ok(rb.err.includes('H_D'), rb.err.join(','));
});

t('the verifier rejects a broken shape', () => {
  assert.equal(check(null).ok, false);
  assert.equal(check({ v: 2 }).ok, false);
});

console.log(pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
