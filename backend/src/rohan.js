// Raw interval data for Rohan's demo day (technical note, 01 Dec 2026).
// His note states only aggregates: a 53.0 kW pre-control peak, 40.0 kW once
// coordinated, 143.5 kWh of EV energy, and 20.3 kWh left unmet on ses_14.
// The per-interval file was never handed over, so the 96 loads and the 20
// sessions below are rebuilt to that shape and to the same 143.5 kWh total.
// They are NOT his measurements, and no figure is edited to match a headline.

// Building load in kW per clock hour, held across that hour's four intervals.
const HOURS = [
  11, 10, 10, 10,   // 00-04
  11, 12, 14, 17,   // 04-08
  19, 21, 20, 18,   // 08-12
  16, 15, 15, 16,   // 12-16
  18, 21, 24, 26,   // 16-20
  25, 22, 16, 12    // 20-24
];

// 96 quarter-hour loads.
export const LOAD = Object.freeze(HOURS.flatMap((v) => [v, v, v, v]));

// 13 sessions of 7.4 kW, six small ones, and ses_14 at 22.15 kWh: the one that
// plugs in at 23:45 with a midnight deadline, so exactly one interval fits and
// the 20.3 kWh gap is what the physics gives, not what the note asserts.
const RAW = [
  { id: 'ses_1', st: 0, dl: 20, kw: 7.4, kwh: 7.4 },
  { id: 'ses_2', st: 0, dl: 24, kw: 7.4, kwh: 6.0 },
  { id: 'ses_3', st: 4, dl: 24, kw: 7.4, kwh: 5.5 },
  { id: 'ses_4', st: 8, dl: 28, kw: 7.4, kwh: 7.4 },
  { id: 'ses_5', st: 12, dl: 32, kw: 7.4, kwh: 4.9 },
  { id: 'ses_6', st: 16, dl: 36, kw: 7.4, kwh: 7.4 },
  { id: 'ses_7', st: 20, dl: 40, kw: 7.4, kwh: 7.4 },
  { id: 'ses_8', st: 24, dl: 44, kw: 7.4, kwh: 3.7 },
  { id: 'ses_9', st: 28, dl: 48, kw: 7.4, kwh: 7.4 },
  { id: 'ses_10', st: 32, dl: 52, kw: 7.4, kwh: 2.5 },
  { id: 'ses_11', st: 36, dl: 56, kw: 7.4, kwh: 7.4 },
  { id: 'ses_12', st: 40, dl: 60, kw: 7.4, kwh: 7.4 },
  { id: 'ses_13', st: 44, dl: 64, kw: 7.4, kwh: 2.55 },
  { id: 'ses_14', st: 95, dl: 96, kw: 7.4, kwh: 22.15 },
  { id: 'ses_15', st: 48, dl: 68, kw: 7.4, kwh: 7.4 },
  { id: 'ses_16', st: 52, dl: 72, kw: 7.4, kwh: 7.4 },
  { id: 'ses_17', st: 56, dl: 80, kw: 7.4, kwh: 7.4 },
  { id: 'ses_18', st: 60, dl: 84, kw: 7.4, kwh: 7.4 },
  { id: 'ses_19', st: 64, dl: 88, kw: 7.4, kwh: 7.4 },
  { id: 'ses_20', st: 68, dl: 92, kw: 7.4, kwh: 7.4 }
];

export const SES = Object.freeze(RAW.map((s) => Object.freeze(s)));

// Hand the engine its own copy, so a run can never write back into the fixture.
export function rohan() {
  return { load: LOAD.slice(), ses: SES.map((s) => ({ ...s })) };
}
