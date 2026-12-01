// GridCredit site config and input guards.
// Limits follow Rohan's note: 45 kW ceiling, 5 kW reserve, 15 kW per phase.
// Tariff is MSEDCL HT VI group housing, FY 2026-27. Confirm every value
// against the society's connection agreement and a real bill before quoting it.

export const DEF = {
  cap: 45,        // kW hard ceiling for the whole connection
  res: 5,         // kW held back for the building's own safety load
  ph: 15,         // kW ceiling on any single phase
  pf: 0.8,        // planning power factor, kW -> kVA
  e: 7.28,        // INR/kVAh energy charge
  w: 0.81,        // INR/kVAh wheeling charge
  d: 445,         // INR/kVA/month demand charge
  pk: [[9, 12], [18, 22]], // peak windows in hours, [from, to)
  tod: { op: 0.9, pk: 1.2 } // ASSUMPTION: time-of-day multipliers, not a published row
};

export function bad(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

export const r6 = (v) => Math.round(v * 1e6) / 1e6;

export function num(v, lo, hi, nm) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw bad(nm + '_NUM');
  if (v < lo || v > hi) throw bad(nm + '_RANGE');
  return v;
}

export function int(v, lo, hi, nm) {
  if (!Number.isInteger(v)) throw bad(nm + '_INT');
  if (v < lo || v > hi) throw bad(nm + '_RANGE');
  return v;
}

// Ids and notes end up in the certificate, so keep them to a safe charset:
// no separators, no markup, no control characters.
export function uid(v, nm = 'id') {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(v)) throw bad(nm + '_BAD');
  return v;
}

export function txt(v, max = 120, nm = 'txt') {
  if (typeof v !== 'string') throw bad(nm + '_STR');
  const s = v.trim();
  if (s.length < 1 || s.length > max) throw bad(nm + '_LEN');
  if (/[\u0000-\u001f\u007f]/.test(s)) throw bad(nm + '_CTL');
  return s;
}

// Peak windows must be ordered and non-overlapping, because regAt() walks them
// once from the top of the day.
function win(v) {
  if (!Array.isArray(v) || v.length > 12) throw bad('PK_ARR');
  let end = 0;
  const out = v.map((p) => {
    if (!Array.isArray(p) || p.length !== 2) throw bad('PK_PAIR');
    const a = int(p[0], 0, 23, 'pk');
    const b = int(p[1], 1, 24, 'pk');
    if (a >= b) throw bad('PK_ORDER');
    if (a < end) throw bad('PK_SORT');
    end = b;
    return [a, b];
  });
  return Object.freeze(out);
}

export function cfg(o = {}) {
  const t = o && o.tod ? o.tod : {};
  const c = {
    cap: num(o?.cap ?? DEF.cap, 1, 1e5, 'cap'),
    res: num(o?.res ?? DEF.res, 0, 1e4, 'res'),
    ph: num(o?.ph ?? DEF.ph, 1, 1e5, 'ph'),
    pf: num(o?.pf ?? DEF.pf, 0.1, 1, 'pf'),
    e: num(o?.e ?? DEF.e, 0, 1e4, 'e'),
    w: num(o?.w ?? DEF.w, 0, 1e4, 'w'),
    d: num(o?.d ?? DEF.d, 0, 1e6, 'd'),
    pk: win(o?.pk ?? DEF.pk),
    tod: Object.freeze({
      op: num(t.op ?? DEF.tod.op, 0.1, 10, 'tod.op'),
      pk: num(t.pk ?? DEF.tod.pk, 0.1, 10, 'tod.pk')
    })
  };
  if (c.res >= c.cap) throw bad('RES_CAP');
  return Object.freeze(c);
}
