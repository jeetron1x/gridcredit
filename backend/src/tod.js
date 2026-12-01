// Peak vs off-peak usage rules (Saksham's part).
// One day is 96 quarter-hour intervals. Peak windows come from site config.
// During peak hours the site only serves a car that cannot wait any longer;
// every flexible car is deferred to off-peak.

import { r6 } from './site.js';

export const N = 96;   // intervals per day
export const Q = 0.25; // hours per interval

export function regAt(c, ix) {
  const h = ix >> 2; // 4 intervals per clock hour
  for (let i = 0; i < c.pk.length; i++) {
    const p = c.pk[i];
    if (h >= p[0] && h < p[1]) return 'pk';
  }
  return 'op';
}

// kW a site may give to EVs at this interval: ceiling minus the building's
// load minus the safety reserve, and never more than the phase budget.
export function head(c, load) {
  const a = c.cap - c.res - load;
  const b = c.ph * 3;
  const v = a < b ? a : b;
  return v > 0 ? r6(v) : 0;
}

// INR per kWh proxy for one regime: flat kVAh charge over the power factor,
// scaled by the time-of-day multiplier.
export function rate(c, reg) {
  const flat = (c.e + c.w) / c.pf;
  return r6(reg === 'pk' ? flat * c.tod.pk : flat * c.tod.op);
}

// True when skipping this interval leaves less than the car's remaining energy
// fitting in the intervals it has left, i.e. it has to charge right now.
export function must(s, ix) {
  return s.rem > (s.dl - ix - 1) * s.kw * Q;
}

export function bill(c, iv) {
  let kwh = 0;
  let cost = 0;
  for (const o of iv) {
    const k = o.ev * Q;
    kwh += k;
    cost += k * rate(c, o.reg);
  }
  return { kwh: r6(kwh), cost: r6(cost) };
}

// Demand-charge proxy for a drop in billed peak, in INR per month.
export function demand(base, coord, c) {
  return r6(((base - coord) / c.pf) * c.d);
}
