// Emergency protocol (Ronit's part).
// An emergency latches: EV charging stops at the trigger interval and stays
// off until an operator clears it. There is no auto-expiry, because a clearing
// without a human is exactly how a shed gets re-energised during a fire.
// State is immutable: every call returns a new log.

import { N } from './tod.js';
import { bad, int, txt, uid } from './site.js';

export const KINDS = Object.freeze(['fire', 'grid', 'medical', 'flood', 'other']);

export const blank = () => Object.freeze({ st: 'ok', at: -1, ev: Object.freeze([]) });

function ent(o, k) {
  if (!o || typeof o !== 'object') throw bad('EMG_OBJ');
  if (!KINDS.includes(o.kind)) throw bad('EMG_KIND');
  return Object.freeze({
    k,
    kind: o.kind,
    at: int(o.at, 0, N - 1, 'at'),
    by: uid(o.by, 'by'),
    why: txt(o.why, 120, 'why')
  });
}

export function rise(l, o) {
  if (l.st !== 'ok') throw bad('EMG_LIVE');
  const e = ent(o, 'rise');
  return Object.freeze({ st: 'live', at: e.at, ev: Object.freeze([...l.ev, e]) });
}

// `ok` must come from the server's own role check, never from a request body.
export function stop(l, o) {
  if (l.st !== 'live') throw bad('EMG_IDLE');
  if (!o || o.ok !== true) throw bad('EMG_DENY');
  const e = ent(o, 'stop');
  if (e.at < l.at) throw bad('EMG_ORDER');
  return Object.freeze({ st: 'ok', at: -1, ev: Object.freeze([...l.ev, e]) });
}

// The whole seam: closed [from, to) intervals during which EV charging is dead.
export function wins(l) {
  const out = [];
  let a = -1;
  for (const e of l.ev) {
    if (e.k === 'rise') {
      a = e.at;
    } else if (a >= 0) {
      out.push([a, e.at]);
      a = -1;
    }
  }
  if (a >= 0) out.push([a, N]);
  return out;
}
