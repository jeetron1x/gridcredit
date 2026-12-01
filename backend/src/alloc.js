// Deterministic earliest-deadline-first allocation.
// Peak/off-peak gating and the emergency stop both plug in here, so the cap,
// reserve and phase ceilings hold on every interval of the day.

import { N, Q, head, must, regAt } from './tod.js';
import { wins } from './emerg.js';
import { bad, int, num, r6, uid } from './site.js';

// The dataset contract. Rohan's aggregate figures are not inputs: only the
// raw 96 loads and the session windows are, so nothing here can bend to a
// headline number.
export function day(o) {
  if (!o || typeof o !== 'object') throw bad('DAY_OBJ');
  if (!Array.isArray(o.load) || o.load.length !== N) throw bad('LOAD_LEN');
  if (!Array.isArray(o.ses) || o.ses.length > 200) throw bad('SES_LEN');
  const load = o.load.map((v) => num(v, 0, 1e6, 'load'));
  const ids = new Set();
  const ses = o.ses.map((s) => {
    if (!s || typeof s !== 'object') throw bad('SES_OBJ');
    const id = uid(s.id);
    if (ids.has(id)) throw bad('SES_DUP');
    ids.add(id);
    const st = int(s.st, 0, N - 1, 'st');
    const dl = int(s.dl, 1, N, 'dl');
    if (st >= dl) throw bad('SES_WIN');
    return {
      id,
      st,
      dl,
      kw: num(s.kw, 0.1, 1e3, 'kw'),
      kwh: num(s.kwh, 0, 1e5, 'kwh')
    };
  });
  return { load, ses };
}

export function run(d, c, l) {
  const s = d.ses.map((x) => ({ ...x, rem: x.kwh }));
  const w = wins(l);
  const iv = [];

  for (let ix = 0; ix < N; ix++) {
    const dead = w.some((v) => ix >= v[0] && ix < v[1]);
    const reg = regAt(c, ix);
    const top = dead ? 0 : head(c, d.load[ix]);
    let room = top;

    if (room > 0) {
      // Arrived, not done, not past deadline. Peak only takes what cannot wait.
      const q = s.filter(
        (x) => x.rem > 0 && x.st <= ix && ix < x.dl && (reg === 'op' || must(x, ix))
      );
      // Deterministic order: deadline, then id. No insertion-order luck.
      q.sort((a, b) => a.dl - b.dl || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

      for (const x of q) {
        if (room <= 0) break;
        const p = Math.min(x.kw, x.rem / Q, room);
        x.rem = Math.max(0, x.rem - p * Q);
        room -= p;
      }
    }

    iv.push({ ix, reg, load: d.load[ix], ev: r6(top - room), off: dead });
  }

  const ses = d.ses.map((x, i) => {
    const got = r6(x.kwh - s[i].rem);
    return { id: x.id, st: x.st, dl: x.dl, kw: x.kw, kwh: x.kwh, got, miss: r6(x.kwh - got) };
  });

  let peak = 0;
  for (const o of iv) peak = Math.max(peak, o.load + o.ev);

  return { iv, ses, peak: r6(peak), emg: l.ev };
}
