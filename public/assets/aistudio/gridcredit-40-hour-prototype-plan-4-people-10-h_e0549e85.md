# GridCredit — 40-hour prototype plan (4 people × 10 h)

**What you are submitting is not a system. It is a demonstration of one claim:** every kilowatt of a shared site capacity can be allocated, priced, and *proved* — and the proof survives a judge poking at it.

That claim needs five endpoints, one dataset, one allocator, one certificate format, two screens, and a three-minute demo. It does not need an optimiser, a database, or three archetypes. With 10 hours each, **scope is the deliverable**: what you refuse to build is what makes the rest ship.

---

## 1. The scope cut

| IN — must work on demo day | OUT — designed, described, not built |
|---|---|
| 5 endpoints, one process, no DB | CP-SAT optimiser (greedy + feasibility check carries the claim) |
| One dataset: a society evening, ~20 sessions, one non-EV load curve | Three archetypes, seasonal variants |
| Greedy EDF allocator with hard capacity + per-phase ceiling | Thermal aging term, ToD optimisation, cost-optimal scheduling |
| Certificate per 15-min tick: arithmetic, constraints checked, SHA-256 digests | Formal mechanism design, strategy-proofness proof |
| 2 screens: Live (load vs limit, queue, ledger) and Proof (certificate) | 5 screens, auth, settings, mobile layout |
| Ledger with **uncontrolled vs coordinated** comparison | B0–B3 evaluation harness |
| `mock_device.py` posting real-shaped meter readings every 2 s | ESP32 + PZEM (stretch goal only, never promised) |
| 3-minute recorded demo + 6 slides + 1-page technical note | Long prior-art dossier (one slide instead) |
| 3 smoke tests | Test suite, CI, Docker, branches, PRs |

Two lines to internalise: **hardware is a stretch goal, not a dependency**, and **greedy is not a compromise you have to apologise for** — a verified, auditable allocation is the novelty. Say "the optimiser is the next sprint"; judges accept a roadmap, they do not accept a crash.

---

## 2. First 20 minutes: the whole contract

Shorter than before because there are five endpoints instead of nine. Agree this on a call, paste it into the repo README, and start.

```text
GET  /api/state            -> everything the Live screen needs, one call
POST /api/tick             -> advance 15 min, run allocator, return cert id
GET  /api/cert/{id}        -> the certificate object
POST /api/metering         -> device readings, idempotent on (device, seq)
GET  /api/health
```

```json
{ "site": { "limit_kw": 45.0, "non_ev_kw": 21.3, "headroom_kw": 18.7 },
  "phases": { "L1": 0.0, "L2": 13.5, "L3": 0.0, "overloaded": false },
  "sessions": [ { "id": "ses_07", "vehicle": "MH12XY0001", "power_kw": 7.4,
                  "energy_kwh": 1.85, "need_kwh": 24.0, "deadline": "07:30",
                  "reason": "deadline_urgent" } ],
  "unmet": [ { "id": "ses_14", "reason": "infeasible_before_deadline" } ],
  "last_cert": "cert_000042",
  "ledger": { "served_kwh": 14.8, "coordinated_inr": 284.5,
              "uncontrolled_inr": 402.0, "savings_inr": 117.5 } }
```

Four rules that save more hours than any tool:

1. **No branches, no PRs.** Push to `main`, commit every 30 minutes. Files are disjoint; merging is wasted hours at this size.
2. **Disjoint files, always.** `core.py` (Ronit) · `app.py`, `state.py` (Sakshyam) · `data/`, `mock_device.py`, `docs/` (Rohan) · `web/` (Jeet). Nobody edits another's file, ever.
3. **Session A may hardcode.** A certificate with fake numbers rendered on screen by hour 3 is worth more than a perfect allocator with no UI on day 2.
4. **SQLite is banned.** In-memory dict + `state.json` on write. Persistence is not part of the claim.

Run it with `python app.py` (port 8000) and `npm run dev` (5173), CORS `allow_origins=["http://localhost:5173"]`.

---

## 3. The 40 hours, by person

### 3.1 Ronit — 10 h · `core.py` (allocator + certificate)

| Block | Work | h |
|---|---|---|
| R1 | `core.py`: dataclasses, load the dataset, site/phase/session parsing | 1.5 |
| R2 | `feasible()` — demand-bound check per interval + per-phase ceiling (hard reject, no rebalancing maths) | 2.5 |
| R3 | `allocate()` — greedy EDF: sort by slack, fill up to headroom, respect min/max power and connector rating, assign phases to keep VUF ≤ 2% | 2.5 |
| R4 | `certificate()` + `verify()` — canonical JSON, sha256 of inputs and outputs, `checked[]` list | 1.5 |
| R5 | 3 tests: never exceeds limit, never exceeds phase ceiling, tampered cert fails verify | 1.0 |
| R6 | Integration fixes with Sakshyam | 1.0 |

**If you only have 5 h:** R1–R3. A greedy allocator that never violates the cap is the whole claim; certificates can be a printed dict.
**Done when:** `python -c "import core; core.demo()"` prints an allocation and `verify()` returns True for it, False after you change one number.
**Do not:** install OR-Tools. Do not touch `app.py` or `web/`.

### 3.2 Sakshyam — 10 h · `app.py` + `state.py`

| Block | Work | h |
|---|---|---|
| S1 | FastAPI skeleton, 5 endpoints, in-memory store, `state.json` dump, `/health` | 2.5 |
| S2 | `POST /api/tick` — read state, call `core.allocate`, verify, store cert, append ledger row | 2.0 |
| S3 | `POST /api/metering` — idempotent on `(device_id, seq)`, 1 s of validation only | 1.0 |
| S4 | Ledger: energy cost + demand share, and the **uncontrolled baseline** by re-running the same code with everyone at max power | 2.0 |
| S5 | `seed.py` (loads Rohan's dataset) + `run.sh` | 1.0 |
| S6 | CORS, error shape, integration fixes, one smoke test with `TestClient` | 1.5 |

**If you only have 5 h:** S1–S3, with the ledger returning zeros. A moving system beats a complete one.
**Done when:** you can `POST /api/tick` five times and `GET /api/state` shows a new certificate id and a falling headroom number.
**Do not:** build a DB, hand-write `openapi.yaml` (FastAPI generates it), add auth, add Docker.

### 3.3 Rohan — 10 h · data, numbers, device simulator, deck

| Block | Work | h |
|---|---|---|
| D1 | `data/apartment_evening.json` — 20 sessions, arrival/deadline spread, 96×15-min non-EV load curve, tariff fields | 2.0 |
| D2 | `docs/numbers.md` — 6 quoted figures (sanctioned kVA, limit kW, ₹/kVA demand charge, ₹/kWh, peak, monthly saving) each with a source or an `assumption:` tag | 1.5 |
| D3 | `mock_device.py` — posts `{"device_id","seq","samples":[...]}` every 2 s | 1.0 |
| D4 | 6-slide deck: problem, why capping is a commodity, the certificate, the demo numbers, architecture, roadmap | 3.0 |
| D5 | 1-page technical note: claim, method, guarantees, limits (say plainly that capping exists; the certificate is new) | 1.0 |
| D6 | Rehearsal ×2 + Q&A prep | 1.5 |

**If you only have 5 h:** D1, D2, D4. The dataset unblocks two people; the deck is what gets shortlisted.
**Done when:** every number in the deck has a file and a source behind it, and `mock_device.py` makes `/api/state` change on screen.
**Do not:** buy or flash the ESP32 until D1–D4 are done. If it happens, it is a bonus in slide 6, not a dependency.

### 3.4 Jeet — 10 h · `web/` (two screens, one page with tabs)

| Block | Work | h |
|---|---|---|
| J1 | Vite + React + Tailwind, tokens, layout, tab shell | 1.0 |
| J2 | **Live**: load-vs-limit bar or area chart, headroom number, per-phase L1/L2/L3, polling 2 s | 3.0 |
| J3 | **Live**: session queue table with kW, need, deadline, *reason* column; unmet rows shown, not hidden | (in J2) |
| J4 | **Proof**: certificate card — arithmetic (limit − non-EV − reserve), constraints checked, both digests, verify ✓ | 2.0 |
| J5 | Ledger strip: coordinated vs uncontrolled ₹, savings | 1.5 |
| J6 | Loading/empty/error states, projector legibility (16 px floor), screenshots | 1.5 |
| J7 | Integration fixes | 1.0 |

**If you only have 5 h:** J1, J2 (with the queue table), J4 in plain text. The chart plus the certificate is the pitch.
**Done when:** the page survives a backend restart without a blank screen, and every number on it came from `/api/state`.
**Do not:** hand-write a generated client, build a mobile layout, add a dark-mode toggle, add animations over 300 ms.

**Totals: 40 h. 10 h each. Two hours of that per person is integration, not features — that is deliberate.**

---

## 4. Three sessions, three milestones

| Session | ~3.5 h each | Milestone — visible, not verbal |
|---|---|---|
| **A** | 20-min contract call, then everyone builds their first block | **Ugly skeleton:** browser shows a chart fed by `/api/state`, numbers may be hardcoded, one fake certificate renders |
| **B** | Real allocator, real tick, real ledger, real certificate, device simulator | **It moves:** click *tick* five times, load approaches the limit and stops, queue reorders, savings appear |
| **C** | Polish, deck, rehearse twice, **record a 3-min video** | **Submittable:** video + deck + repo, demo works cold from `run.sh` |

The rule for session A: **if the browser is blank at hour 3, stop what you are doing and make it not blank.** A blank screen on a good allocator scores zero; a crude screen on a rough allocator scores.

---

## 5. The three-minute demo

1. **Problem (20 s):** one number on screen — sanctioned capacity vs what 20 cars would draw at once. "The building cannot do this, and today's products just say no."
2. **Uncontrolled vs coordinated (40 s):** replay the evening. Uncontrolled peak punches through the red limit line and the bill jumps. Coordinated stays under it, serves only 36% less energy in the worst hour, and everyone still gets a slot before their deadline.
3. **The queue (40 s):** click a session → *why* it has 7.4 kW and the one next to it has 2.1 kW. This is the fairness claim, made checkable.
4. **The certificate (60 s):** open the last tick. Read the arithmetic aloud: limit − non-EV load − reserve = allocatable. Show the four checked constraints, then the digest. "Change any number here and verification fails — the judge can check that."
5. **Money (20 s):** ₹ saved this month, and demand charge avoided.
6. **Honesty (20 s):** "Static capping is a commodity in India. What is new is that each allocation is certified and settled. Next sprint is the cost-optimal solver."

---

## 6. What you claim vs what backs it

| Claim on the slide | What backs it in the prototype | Say this, not more |
|---|---|---|
| Never exceeds site capacity | `feasible()` hard gate, R2/R5 tests | "Verified in code and in the certificate" |
| Phase unbalance respected | Per-phase ceiling in R3 | "Hard ceiling, not an optimisation" |
| Allocation is auditable | Certificate with input/output digests, verify endpoint | "Anyone can re-run verification" |
| Savings are real | Ledger recomputed against uncontrolled baseline | "Modelled on a real Maharashtra tariff; not a pilot measurement" |
| Fair | EDF with visible reasons | "Deterministic and explainable; strategy-proofness is future work" |
| Works with real hardware | `mock_device.py` posting real payload shape | "Device payload is final; the ESP32 node is next sprint" |

---

## 7. If you finish early, in this order

1. Second dataset (IT park, 1,000 kVA, demand charge) — doubles the story for ~2 h.
2. CP-SAT behind the same `allocate()` signature, greedy as fallback — 3 h, only if Ronit is idle.
3. ESP32 + PZEM posting real amps — impressive, but only after the deck is done.
4. A "replay" button that re-runs the evening at 10× speed — turns a static demo into a narrative, ~1 h.
5. A printed certificate on paper. Cheap, memorable, and it proves the digest is portable.
