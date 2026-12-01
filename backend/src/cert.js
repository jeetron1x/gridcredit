// Certificate: canonical JSON, SHA-256 digests, and a verifier that recomputes
// the digests and re-checks every stated limit.
// A digest proves the payload was not edited. It does not prove a meter told
// the truth, and this file never claims otherwise.

import { createHash } from 'node:crypto';
import { N, Q, head, regAt } from './tod.js';
import { wins } from './emerg.js';
import { bad, cfg, r6 } from './site.js';

// Same value, same bytes: sorted keys, rounded numbers, no undefined.
function norm(v) {
  const t = typeof v;
  if (v === null || t === 'string' || t === 'boolean') return v;
  if (t === 'number') {
    if (!Number.isFinite(v)) throw bad('CAN_NUM');
    return r6(v);
  }
  if (Array.isArray(v)) return v.map(norm);
  if (t === 'object') {
    const o = Object.create(null);
    for (const k of Object.keys(v).sort()) o[k] = norm(v[k]);
    return o;
  }
  throw bad('CAN_TYPE');
}

export const canon = (v) => JSON.stringify(norm(v));
export const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

const cp = (v) => JSON.parse(JSON.stringify(v));

export function sign(d, c, out, at) {
  const dd = { load: d.load.slice(), ses: d.ses.map((s) => ({ ...s })) };
  const oo = {
    iv: out.iv.map((o) => ({ ...o })),
    ses: out.ses.map((s) => ({ ...s })),
    peak: out.peak,
    emg: out.emg.map((e) => ({ ...e }))
  };
  return {
    v: 1,
    at: at || new Date().toISOString(),
    site: cp(c),
    d: dd,
    o: oo,
    h: { d: sha(canon(dd)), o: sha(canon(oo)) }
  };
}

const no = (code) => ({ ok: false, err: [code] });

export function check(x) {
  try {
    if (!x || x.v !== 1 || !x.h || !x.d || !x.o) return no('VER');
    const c = cfg(x.site);
    const d = x.d;
    const o = x.o;
    if (!Array.isArray(d.load) || d.load.length !== N) return no('D_LOAD');
    if (!Array.isArray(o.iv) || o.iv.length !== N || !Array.isArray(o.ses) || !Array.isArray(o.emg)) {
      return no('SHAPE');
    }

    const err = [];
    // Digests are public values, so plain equality is enough here.
    if (sha(canon(d)) !== x.h.d) err.push('H_D');
    if (sha(canon(o)) !== x.h.o) err.push('H_O');

    const w = wins({ ev: o.emg });
    let total = 0;
    let peak = 0;

    for (let ix = 0; ix < N; ix++) {
      const row = o.iv[ix];
      if (!row || row.ix !== ix) {
        err.push('IV');
        continue;
      }
      if (!Number.isFinite(d.load[ix])) {
        err.push('D_NUM');
        continue;
      }
      if (!Number.isFinite(row.ev) || row.ev < 0) {
        err.push('EV');
        continue;
      }
      // head() already carries the per-phase budget, so this one check covers it.
      if (row.ev > head(c, d.load[ix]) + 1e-6) err.push('EV_CAP');
      if (row.reg !== regAt(c, ix)) err.push('REG');
      if (row.ev > 1e-6 && w.some((v) => ix >= v[0] && ix < v[1])) err.push('EV_EMG');
      total += row.ev * Q;
      peak = Math.max(peak, d.load[ix] + row.ev);
    }

    if (Math.abs(o.peak - peak) > 1e-6) err.push('PEAK');

    let got = 0;
    for (const s of o.ses) {
      if (!s || !Number.isFinite(s.got) || !Number.isFinite(s.miss)) {
        err.push('S_ROW');
        continue;
      }
      if (s.got < 0 || Math.abs(s.got + s.miss - s.kwh) > 1e-6) err.push('S_SUM');
      got += s.got;
    }
    if (Math.abs(got - total) > 1e-6) err.push('BAL');

    return err.length ? { ok: false, err: [...new Set(err)] } : { ok: true, err: [] };
  } catch (e) {
    return no('THROW:' + (e && e.code ? e.code : 'X'));
  }
}
