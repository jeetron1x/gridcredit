<div align="center">

# ⚡ GridCredit

**Shared EV Garage Load Allocator · MSEDCL HT VI ToD Gating · Emergency Latch · SHA-256 Proof Studio**

[![Live on Cloudflare Workers](https://img.shields.io/badge/Live-Cloudflare%20Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://gridcredit.jeetron1x.workers.dev)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tests](https://img.shields.io/badge/Tests-29%20Passing-45B558?style=for-the-badge)](#testing--verification)

**[Launch Live App → `gridcredit.jeetron1x.workers.dev`](https://gridcredit.jeetron1x.workers.dev)**

</div>

---

## Overview

**GridCredit** coordinates EV charging inside a shared residential/commercial garage (default **45.0 kW** sanctioned ceiling, **5.0 kW** safety reserve, **15.0 kW** per-phase ceiling) so total site draw never breaches transformer or phase limits while maximizing vehicles served before their departure deadlines.

Every 15-minute allocation tick and every 24-hour 96-interval audit is sealed with **canonical JSON SHA-256 input/output digests** so operators, societies, and auditors can independently verify every watt allocated — and immediately detect tampering.

---

## Key Features

### 1. Deterministic EDF + 3-Phase Load Balancer (`src/engine/allocator.ts` · `backend/src/alloc.js`)
- **Earliest-Deadline-First (EDF)** scheduling sorted deterministically by slack, deadline, and priority.
- **3-Phase Balancing**: Splits 3-phase onboard chargers evenly across `L1 / L2 / L3` and places single-phase EVs onto the least-loaded phase while enforcing per-phase ceilings (`≤ 15.0 kW` default) and tracking Voltage Unbalance Factor (`VUF ≤ 2.0%`).
- **Smart EV Auto-Detector (`src/engine/evDatabase.ts`)**: Recognizes popular EVs (e.g., *Tesla Model S Plaid*, *Tata Curvv.ev 55*, *Rimac Nevera*, *Mahindra BE 6*, *BYD Seal*, *Porsche Taycan Turbo S*, *Tata Nexon.ev*) with fuzzy typo matching and custom EV spec inference.

### 2. Time-of-Day (ToD) Peak Gating & MSEDCL HT VI Tariff (`backend/src/tod.js`)
- **Peak vs. Off-Peak Deferral**: During peak tariff windows (`09:00–12:00`, `18:00–22:00`), `tod.must()` defers flexible EVs (`deferred_offpeak`) while immediately serving urgent vehicles that cannot wait without missing their departure deadline.
- **Tariff Economics**: Computes real-time energy rates (`₹12.14/kWh` peak vs. `₹9.10/kWh` off-peak) and monthly demand-charge savings (`₹7,231.25/mo` on the 24h Rohan baseline: `40.0 kW` coordinated peak vs. `53.0 kW` uncontrolled).

### 3. Non-Expiring Emergency Stop Latch (`backend/src/emerg.js`)
- Supports `fire`, `grid`, `medical`, `flood`, and `other` hazards via `EmergencyProtocolModal`.
- **Zero-Watt Clamp**: Latching an emergency immediately cuts EV allocation to `0.0 kW` with no auto-expiry.
- **Role-Gated Clearance**: Clearing an active latch via `POST /api/emergency/stop` requires the server-verified `X-Operator-Role` header (`operator`, `warden`, or `admin`), returning `403 EMG_DENY` otherwise.

### 4. Site Ceilings & Dynamic Configuration (`backend/src/site.js`)
- Interactive **Site & ToD Config** modal (`POST /api/config`) validated by `site.cfg()` for ceiling (`cap`), reserve (`res`), phase max (`ph`), power factor (`pf`), energy/wheeling/demand rates (`e`, `w`, `d`), ToD multipliers (`tod.op`, `tod.pk`), peak hour windows (`pk`), and ToD peak deferral toggle.

### 5. Cryptographic Proof Studio & 24h Day Audit (`backend/src/cert.js` · `backend/src/rohan.js`)
- **15-Minute Tick Certificates**: Displays capacity arithmetic, 4 hard constraint checks, canonical JSON input/output payloads, SHA-256 digests, interactive tamper testing, and optional Firebase cloud archiving.
- **24h Day Audit (96 Intervals)**: Full-day simulation over the 96-interval Rohan reference dataset (`143.5 kWh` demand, `40.0 kW` coordinated peak, `20.30 kWh` physics gap on `ses_14`), complete with 96-interval chart, 20-session table, and live `POST /api/day/verify` tamper detection (`H_D`, `H_O`, `EV_CAP`, `PEAK`, `BAL`).

### 6. Edge Persistence & Cloud Sync
- **Cloudflare Workers + SQLite Durable Objects (`worker/index.ts`)**: `GridCreditController` Durable Object persists simulation state, certificates, emergency event logs, and garage mutations across requests at the edge, paired with Cloudflare Static Assets (`dist/`).
- **Optional Firebase Auth & Firestore (`src/lib/firestoreGarage.ts`)**: Google Sign-In to sync personal garage vehicles and archive verified tick certificates under strict `firestore.rules`.

---

## Architecture

```mermaid
flowchart LR
  UI["React 19 + Vite SPA<br/>(ThreeUI · ReactBits · SVG Charts)"] -->|/api/*| DO["Cloudflare Worker<br/>+ GridCreditController Durable Object"]
  UI -->|Static Assets| ASSETS["Cloudflare Static Assets (dist/)"]
  DO --> ENG["Allocation Engine<br/>src/engine/allocator.ts"]
  ENG --> CORE["Core Deterministic Rules<br/>backend/src/{site,tod,emerg,alloc,cert,rohan}.js"]
  DO -.->|Local / Node Mode| EXPRESS["Express Server<br/>server.ts"]
  UI -.->|Optional Auth & Archive| FB["Firebase Auth + Firestore"]
```

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health, current tick, emergency status, and ToD regime |
| `GET` | `/api/state` | Full live site metrics, phases, garage, sessions, ledger, ToD, and emergency state |
| `POST` | `/api/tick` | Advance simulation by 15 minutes and issue a new SHA-256 tick certificate |
| `POST` | `/api/reset` | Reset site config, emergency log, garage, and simulation to defaults |
| `GET` | `/api/certs` | List issued tick certificates |
| `GET` | `/api/cert/:id` | Fetch a specific tick certificate |
| `POST` | `/api/cert/verify` | Verify SHA-256 digests and arithmetic constraints for a tick certificate |
| `GET` | `/api/day` | Run and return the 96-interval 24h Day Audit (`alloc.js` + `rohan.js` + `cert.js`) |
| `POST` | `/api/day/verify` | Independently verify a 24h Day Audit certificate (`cert.check()`) |
| `POST` | `/api/config` | Validate and apply site ceilings, tariff rates, peak windows, and ToD gating |
| `POST` | `/api/emergency/rise` | Latch an emergency stop (`fire`, `grid`, `medical`, `flood`, `other`) |
| `POST` | `/api/emergency/stop` | Clear emergency latch (requires `X-Operator-Role: operator \| warden \| admin`) |
| `POST` | `/api/metering` | Idempotent smart-meter telemetry ingestion (`device_id` + `seq`) |
| `POST` | `/api/garage/add` | Add an EV with auto-detected specs and rebalance EDF phases |
| `PATCH` | `/api/garage/:id` | Toggle plug state, update `needKwh`, or adjust departure deadline |
| `DELETE` | `/api/garage/:id` | Remove an EV from the garage |
| `POST` | `/api/garage/replace` | Replace active garage roster (used for Firestore cloud sync) |

---

## Project Structure

```text
├── backend/
│   ├── src/
│   │   ├── alloc.js          # 96-interval deterministic EDF allocator
│   │   ├── cert.js           # Canonical JSON + SHA-256 signer & verifier
│   │   ├── emerg.js          # Non-expiring emergency stop latch protocol
│   │   ├── rohan.js          # 96-interval / 20-session reference dataset
│   │   ├── site.js           # Site ceilings, MSEDCL tariff defaults & cfg() guards
│   │   └── tod.js            # Peak/off-peak gating, urgency must(), and bill/demand math
│   └── test/run.js           # Core backend unit test suite (22 tests)
├── worker/
│   └── index.ts              # Cloudflare Worker + GridCreditController Durable Object
├── src/
│   ├── engine/               # Shared TS allocator, EV catalog, types, and engine tests
│   ├── components/           # Dashboard, LoadChart, GarageManager, Proof, Modals
│   └── lib/                  # Firebase Auth & Firestore persistence helpers
├── server.ts                 # Express server for local dev & standalone Node hosting
├── wrangler.jsonc            # Cloudflare Workers + Assets + Durable Objects config
├── vite.config.ts            # Vite 8 + Tailwind CSS v4 + chunk splitting config
└── firestore.rules           # Strict per-user Firestore security rules
```

---

## Getting Started

### Prerequisites
- **Node.js 22+** (`npm`)

### Install Dependencies
```bash
npm install
```

### Run Locally (Development with Vite HMR + Express API)
```bash
npm run dev
```

### Run Standalone Production Server (Node.js)
```bash
npm run build
npm start
```

### Deploy to Cloudflare Workers
```bash
npx wrangler login
npm run deploy
```

---

## Testing & Verification

```bash
# TypeScript strict check (client, Express server, and Cloudflare Worker + DO types)
npm run lint

# Run all 22 core backend tests + 7 allocator/engine integration tests
npm test

# Dry-run Cloudflare Worker packaging & static asset manifest
npx wrangler deploy --dry-run
```
