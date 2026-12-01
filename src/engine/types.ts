export type PhaseName = 'L1' | 'L2' | 'L3';

export type AllocationReason =
  | 'deadline_urgent'
  | 'edf_scheduled'
  | 'headroom_capped'
  | 'phase_balanced'
  | 'deferred_offpeak'
  | 'emergency_stop'
  | 'completed'
  | 'unplugged'
  | 'infeasible_before_deadline';

export interface EvModelSpec {
  id: string;
  brand: string;
  model: string;
  category: 'Hypercar' | 'Performance Sedan' | 'SUV' | 'Compact SUV' | 'Hatchback' | 'Sedan' | 'Pickup';
  batteryKwh: number;
  maxAcKw: number;
  maxDcKw: number;
  minChargeKw: number;
  phasesSupported: 1 | 3;
  connector: 'Type 2 / CCS2' | 'NACS / CCS' | 'CCS2';
  efficiencyKmPerKwh: number;
  accentHex: string;
  detectedConfidence: 'exact' | 'fuzzy' | 'custom_inferred';
}

export interface GarageVehicle {
  id: string;
  plate: string;
  owner: string;
  isUserOwned: boolean;
  spec: EvModelSpec;
  needKwh: number;
  deliveredKwh: number;
  deadlineTick: number; // 0..95 index in 15-min evening window (e.g. 18:00 = 0, 07:30 = 54)
  deadlineLabel: string;
  arrivalTick: number;
  pluggedIn: boolean;
  preferredPhase?: PhaseName;
}

export interface AllocatedSession {
  id: string;
  vehicleId: string;
  modelName: string;
  brand: string;
  plate: string;
  owner: string;
  isUserOwned: boolean;
  powerKw: number;
  maxAllowedKw: number;
  energyKwh: number;
  deliveredKwh: number;
  needKwh: number;
  deadline: string;
  phase: PhaseName;
  reason: AllocationReason;
  slackMinutes: number;
  category: string;
  connector: string;
}

export interface UnmetSession {
  id: string;
  vehicleId: string;
  modelName: string;
  plate: string;
  needRemainingKwh: number;
  deadline: string;
  reason: 'infeasible_before_deadline' | 'headroom_exhausted' | 'phase_ceiling_full' | 'emergency_stop';
}

export interface PhaseLoad {
  L1: number;
  L2: number;
  L3: number;
  ceilingKw: number;
  vufPercent: number;
  overloaded: boolean;
}

export interface SiteMetrics {
  name: string;
  limitKw: number;
  sanctionedKva: number;
  nonEvKw: number;
  reserveKw: number;
  allocatableKw: number;
  evLoadKw: number;
  totalLoadKw: number;
  headroomKw: number;
  uncontrolledTotalKw: number;
}

export interface LedgerMetrics {
  servedKwh: number;
  uncontrolledKwh: number;
  coordinatedInr: number;
  uncontrolledInr: number;
  savingsInr: number;
  peakDemandAvoidedKw: number;
  demandChargeAvoidedInr: number;
  demandSavingsMonthlyInr: number;
  energyRateInr: number;
  offPeakRateInr: number;
  peakRateInr: number;
  demandRateInrPerKva: number;
}

export interface CertificateConstraint {
  key: string;
  label: string;
  passed: boolean;
  measured: string;
  limit: string;
}

export interface CertificatePayload {
  id: string;
  tickIndex: number;
  timeLabel: string;
  issuedAt: string;
  arithmetic: {
    siteLimitKw: number;
    nonEvKw: number;
    reserveKw: number;
    allocatableKw: number;
    allocatedEvKw: number;
    postAllocationHeadroomKw: number;
  };
  constraints: CertificateConstraint[];
  inputsCanonical: string;
  outputsCanonical: string;
  inputDigest: string;
  outputDigest: string;
  verified: boolean;
}

export interface TickHistoryPoint {
  tickIndex: number;
  timeLabel: string;
  nonEvKw: number;
  coordinatedEvKw: number;
  coordinatedTotalKw: number;
  uncontrolledTotalKw: number;
  limitKw: number;
  headroomKw: number;
  certId: string;
  savingsInr: number;
  regimeCode?: 'pk' | 'op';
  emergencyLive?: boolean;
}

export interface MeteringSample {
  deviceId: string;
  seq: number;
  timestamp: string;
  l1Kw: number;
  l2Kw: number;
  l3Kw: number;
  totalKw: number;
}

export type OperatorRole = 'operator' | 'warden' | 'admin';

export interface OperatorSession {
  id: string;
  displayName: string;
  handle: string;
  email: string;
  role: OperatorRole;
  signedInAt: string;
}

export interface ArchivedProofSummary {
  id: string;
  tickIndex: number;
  timeLabel: string;
  allocatedEvKw: number;
  headroomKw: number;
  inputDigest: string;
  outputDigest: string;
  verified: boolean;
  savedBy: string;
  savedAt: string;
}

export interface SiteConfigDto {
  cap: number;
  res: number;
  ph: number;
  pf: number;
  e: number;
  w: number;
  d: number;
  pk: [number, number][];
  tod: { op: number; pk: number };
}

export interface RegimeState {
  interval: number;
  code: 'pk' | 'op';
  rateInr: number;
  offPeakRateInr: number;
  peakRateInr: number;
  peakWindows: [number, number][];
  deferredCount: number;
  todGatingEnabled: boolean;
}

export type EmergencyKind = 'fire' | 'grid' | 'medical' | 'flood' | 'other';

export interface EmergencyEvent {
  k: 'rise' | 'stop';
  kind: EmergencyKind;
  at: number;
  by: string;
  why: string;
}

export interface EmergencyState {
  status: 'ok' | 'live';
  at: number;
  events: EmergencyEvent[];
  windows: [number, number][];
  kinds: EmergencyKind[];
}

export interface DayInterval {
  ix: number;
  reg: 'pk' | 'op';
  load: number;
  ev: number;
  off: boolean;
}

export interface DaySessionResult {
  id: string;
  st: number;
  dl: number;
  kw: number;
  kwh: number;
  got: number;
  miss: number;
}

export interface DayCertificate {
  v: 1;
  at: string;
  site: SiteConfigDto;
  d: {
    load: number[];
    ses: { id: string; st: number; dl: number; kw: number; kwh: number }[];
  };
  o: {
    iv: DayInterval[];
    ses: DaySessionResult[];
    peak: number;
    emg: EmergencyEvent[];
  };
  h: { d: string; o: string };
}

export interface DayAuditSummary {
  totalDemandKwh: number;
  servedKwh: number;
  unmetKwh: number;
  coordinatedPeakKw: number;
  uncontrolledPeakKw: number;
  demandSavingsInr: number;
  energyBillInr: number;
}

export interface DayAudit {
  cert: DayCertificate;
  verification: { ok: boolean; err: string[] };
  summary: DayAuditSummary;
}

export interface GridStateResponse {
  tickIndex: number;
  timeLabel: string;
  site: SiteMetrics;
  phases: PhaseLoad;
  garage: GarageVehicle[];
  sessions: AllocatedSession[];
  unmet: UnmetSession[];
  lastCertId: string;
  lastCert: CertificatePayload;
  ledger: LedgerMetrics;
  history: TickHistoryPoint[];
  lastMetering: MeteringSample | null;
  regime: RegimeState;
  emergency: EmergencyState;
  config: SiteConfigDto;
  dayAudit: DayAuditSummary;
}
