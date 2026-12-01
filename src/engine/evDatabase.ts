import type { EvModelSpec, GarageVehicle } from './types';

export interface EvCatalogEntry extends Omit<EvModelSpec, 'detectedConfidence'> {
  aliases: string[];
}

export const EV_CATALOG: EvCatalogEntry[] = [
  {
    id: 'tesla-model-s-plaid',
    brand: 'Tesla',
    model: 'Model S Plaid',
    aliases: ['tesla model s plaid', 'model s plaid', 'tesla plaid', 'texla model s plaid', 'texla plaid', 'model s'],
    category: 'Performance Sedan',
    batteryKwh: 100.0,
    maxAcKw: 11.5,
    maxDcKw: 250,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'NACS / CCS',
    efficiencyKmPerKwh: 5.9,
    accentHex: '#a020ff',
  },
  {
    id: 'tata-curvv-ev',
    brand: 'Tata',
    model: 'Curvv.ev 55',
    aliases: ['tata curvv ev', 'tata curvv', 'curvv ev', 'curvv.ev', 'tata curvv.ev'],
    category: 'Compact SUV',
    batteryKwh: 55.0,
    maxAcKw: 7.2,
    maxDcKw: 70,
    minChargeKw: 1.4,
    phasesSupported: 1,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 7.6,
    accentHex: '#7a1cf8',
  },
  {
    id: 'rimac-nevera',
    brand: 'Rimac',
    model: 'Nevera',
    aliases: ['rimac nevera', 'nevera', 'rimac nevera r'],
    category: 'Hypercar',
    batteryKwh: 120.0,
    maxAcKw: 22.0,
    maxDcKw: 500,
    minChargeKw: 3.6,
    phasesSupported: 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 4.1,
    accentHex: '#c084fc',
  },
  {
    id: 'tata-nexon-ev',
    brand: 'Tata',
    model: 'Nexon.ev LR',
    aliases: ['tata nexon ev', 'nexon ev', 'tata nexon', 'nexon.ev'],
    category: 'Compact SUV',
    batteryKwh: 45.0,
    maxAcKw: 7.2,
    maxDcKw: 60,
    minChargeKw: 1.4,
    phasesSupported: 1,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 7.8,
    accentHex: '#8b5cf6',
  },
  {
    id: 'mahindra-be6',
    brand: 'Mahindra',
    model: 'BE 6 Pack Three',
    aliases: ['mahindra be 6', 'be 6', 'be6', 'mahindra be6'],
    category: 'SUV',
    batteryKwh: 79.0,
    maxAcKw: 11.0,
    maxDcKw: 175,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 6.9,
    accentHex: '#9312ff',
  },
  {
    id: 'mahindra-xev9e',
    brand: 'Mahindra',
    model: 'XEV 9e',
    aliases: ['mahindra xev 9e', 'xev 9e', 'xev9e'],
    category: 'SUV',
    batteryKwh: 79.0,
    maxAcKw: 11.0,
    maxDcKw: 175,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 6.6,
    accentHex: '#a855f7',
  },
  {
    id: 'byd-seal',
    brand: 'BYD',
    model: 'Seal Performance',
    aliases: ['byd seal', 'seal', 'byd seal awd'],
    category: 'Performance Sedan',
    batteryKwh: 82.5,
    maxAcKw: 11.0,
    maxDcKw: 150,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 6.8,
    accentHex: '#a020ff',
  },
  {
    id: 'porsche-taycan',
    brand: 'Porsche',
    model: 'Taycan Turbo S',
    aliases: ['porsche taycan', 'taycan', 'taycan turbo s', 'porsche taycan turbo'],
    category: 'Performance Sedan',
    batteryKwh: 105.0,
    maxAcKw: 22.0,
    maxDcKw: 320,
    minChargeKw: 2.3,
    phasesSupported: 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 5.5,
    accentHex: '#c084fc',
  },
  {
    id: 'hyundai-ioniq-5',
    brand: 'Hyundai',
    model: 'Ioniq 5',
    aliases: ['hyundai ioniq 5', 'ioniq 5', 'ioniq5'],
    category: 'SUV',
    batteryKwh: 77.4,
    maxAcKw: 11.0,
    maxDcKw: 235,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 6.7,
    accentHex: '#8b5cf6',
  },
  {
    id: 'kia-ev6',
    brand: 'Kia',
    model: 'EV6 GT-Line',
    aliases: ['kia ev6', 'ev6', 'kia ev 6'],
    category: 'SUV',
    batteryKwh: 77.4,
    maxAcKw: 11.0,
    maxDcKw: 240,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 6.8,
    accentHex: '#9312ff',
  },
  {
    id: 'mg-zs-ev',
    brand: 'MG',
    model: 'ZS EV Exclusive',
    aliases: ['mg zs ev', 'zs ev', 'mg zs'],
    category: 'Compact SUV',
    batteryKwh: 50.3,
    maxAcKw: 7.4,
    maxDcKw: 76,
    minChargeKw: 1.4,
    phasesSupported: 1,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 7.4,
    accentHex: '#7a1cf8',
  },
  {
    id: 'tesla-model-3',
    brand: 'Tesla',
    model: 'Model 3 Long Range',
    aliases: ['tesla model 3', 'model 3', 'texla model 3'],
    category: 'Sedan',
    batteryKwh: 75.0,
    maxAcKw: 11.0,
    maxDcKw: 250,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'NACS / CCS',
    efficiencyKmPerKwh: 7.2,
    accentHex: '#a020ff',
  },
  {
    id: 'tesla-model-y',
    brand: 'Tesla',
    model: 'Model Y Performance',
    aliases: ['tesla model y', 'model y', 'texla model y'],
    category: 'SUV',
    batteryKwh: 75.0,
    maxAcKw: 11.0,
    maxDcKw: 250,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'NACS / CCS',
    efficiencyKmPerKwh: 6.5,
    accentHex: '#a020ff',
  },
  {
    id: 'lucid-air',
    brand: 'Lucid',
    model: 'Air Sapphire',
    aliases: ['lucid air', 'lucid air sapphire', 'air sapphire'],
    category: 'Performance Sedan',
    batteryKwh: 118.0,
    maxAcKw: 19.2,
    maxDcKw: 300,
    minChargeKw: 2.3,
    phasesSupported: 3,
    connector: 'NACS / CCS',
    efficiencyKmPerKwh: 6.2,
    accentHex: '#c084fc',
  },
  {
    id: 'rivian-r1s',
    brand: 'Rivian',
    model: 'R1S Quad',
    aliases: ['rivian r1s', 'r1s', 'r1s quad'],
    category: 'SUV',
    batteryKwh: 135.0,
    maxAcKw: 11.5,
    maxDcKw: 220,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'NACS / CCS',
    efficiencyKmPerKwh: 4.3,
    accentHex: '#8b5cf6',
  },
  {
    id: 'bmw-i4-m50',
    brand: 'BMW',
    model: 'i4 M50',
    aliases: ['bmw i4', 'bmw i4 m50', 'i4 m50'],
    category: 'Performance Sedan',
    batteryKwh: 83.9,
    maxAcKw: 11.0,
    maxDcKw: 205,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 5.9,
    accentHex: '#9312ff',
  },
  {
    id: 'volvo-ex30',
    brand: 'Volvo',
    model: 'EX30 Twin Motor',
    aliases: ['volvo ex30', 'ex30'],
    category: 'Compact SUV',
    batteryKwh: 69.0,
    maxAcKw: 11.0,
    maxDcKw: 153,
    minChargeKw: 1.8,
    phasesSupported: 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: 6.7,
    accentHex: '#7a1cf8',
  },
];

function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlapScore(queryTokens: string[], target: string): number {
  const targetTokens = normalize(target).split(' ').filter(Boolean);
  let hits = 0;
  for (const qt of queryTokens) {
    if (targetTokens.some((tt) => tt === qt || tt.startsWith(qt) || qt.startsWith(tt))) {
      hits += 1;
    }
  }
  return hits / Math.max(targetTokens.length, queryTokens.length, 1);
}

/**
 * Automatically detects an EV make/model from free-form text (including common typos like "Texla")
 * and returns calibrated battery, AC/DC rate, phase, and connector specifications.
 */
export function detectEvModel(rawInput: string): EvModelSpec {
  const clean = normalize(rawInput);
  if (!clean) {
    return {
      ...EV_CATALOG[1],
      detectedConfidence: 'custom_inferred',
    };
  }

  // Handle common typo corrections before matching
  const corrected = clean
    .replace(/\btexla\b/g, 'tesla')
    .replace(/\bcurv+\b/g, 'curvv')
    .replace(/\brimak\b/g, 'rimac')
    .replace(/\bporche\b/g, 'porsche')
    .replace(/\bhyundia\b/g, 'hyundai');

  // 1. Exact alias or brand+model match
  for (const entry of EV_CATALOG) {
    const fullName = normalize(`${entry.brand} ${entry.model}`);
    if (
      corrected === fullName ||
      entry.aliases.some((alias) => normalize(alias) === corrected)
    ) {
      const { aliases: _a, ...spec } = entry;
      return { ...spec, detectedConfidence: 'exact' };
    }
  }

  // 2. Substring or high-confidence token match
  const queryTokens = corrected.split(' ').filter(Boolean);
  let bestEntry: EvCatalogEntry | null = null;
  let bestScore = 0;

  for (const entry of EV_CATALOG) {
    const candidates = [`${entry.brand} ${entry.model}`, ...entry.aliases];
    for (const candidate of candidates) {
      const normCand = normalize(candidate);
      if (corrected.includes(normCand) || normCand.includes(corrected)) {
        const lenScore = Math.min(corrected.length, normCand.length) / Math.max(corrected.length, normCand.length);
        const boosted = 0.65 + lenScore * 0.35;
        if (boosted > bestScore) {
          bestScore = boosted;
          bestEntry = entry;
        }
      }
      const overlap = tokenOverlapScore(queryTokens, candidate);
      if (overlap > bestScore) {
        bestScore = overlap;
        bestEntry = entry;
      }
    }
  }

  if (bestEntry && bestScore >= 0.45) {
    const { aliases: _a, ...spec } = bestEntry;
    return { ...spec, detectedConfidence: bestScore >= 0.8 ? 'exact' : 'fuzzy' };
  }

  // 3. Smart custom vehicle inference
  const parts = rawInput.trim().split(/\s+/);
  const brand = parts.length > 1 ? parts[0] : 'Custom EV';
  const model = parts.length > 1 ? parts.slice(1).join(' ') : rawInput.trim();
  const isPerformance = /gt|plaid|turbo|rs|amg|hyper|sport|awd|nevera|ev6|taycan/i.test(rawInput);
  const isCompact = /mini|tiago|comet|c3|hatch|compact|nano/i.test(rawInput);

  return {
    id: `custom-${clean.replace(/\s+/g, '-')}`,
    brand: brand.charAt(0).toUpperCase() + brand.slice(1),
    model,
    category: isPerformance ? 'Performance Sedan' : isCompact ? 'Hatchback' : 'SUV',
    batteryKwh: isPerformance ? 98.0 : isCompact ? 38.0 : 68.0,
    maxAcKw: isPerformance ? 11.5 : isCompact ? 7.2 : 11.0,
    maxDcKw: isPerformance ? 240 : isCompact ? 55 : 130,
    minChargeKw: 1.6,
    phasesSupported: isCompact ? 1 : 3,
    connector: 'Type 2 / CCS2',
    efficiencyKmPerKwh: isPerformance ? 5.8 : isCompact ? 8.1 : 6.7,
    accentHex: '#9312ff',
    detectedConfidence: 'custom_inferred',
  };
}

export function formatTickToTime(tickIndex: number): string {
  // Tick 0 = 18:00 (society evening start), 15 min per tick
  const totalMinutes = (18 * 60 + tickIndex * 15) % (24 * 60);
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Computes current battery State-of-Charge (0..100%) assuming target full charge at needKwh completion.
 */
export function computeVehicleSocPercent(
  batteryKwh: number,
  needKwh: number,
  deliveredKwh: number,
): number {
  const safePack = Math.max(1, batteryKwh);
  const safeNeed = Math.min(safePack, Math.max(0, needKwh));
  const safeDelivered = Math.min(safeNeed, Math.max(0, deliveredKwh));
  const currentKwh = safePack - safeNeed + safeDelivered;
  return Math.max(0, Math.min(100, Math.round((currentKwh / safePack) * 100)));
}

export function createInitialGarage(): GarageVehicle[] {
  const teslaSpec = detectEvModel('Tesla Model S Plaid');
  const curvvSpec = detectEvModel('Tata Curvv EV');
  const neveraSpec = detectEvModel('Rimac Nevera');
  const nexonSpec = detectEvModel('Tata Nexon EV');
  const be6Spec = detectEvModel('Mahindra BE 6');
  const sealSpec = detectEvModel('BYD Seal');
  const mgSpec = detectEvModel('MG ZS EV');
  const ioniqSpec = detectEvModel('Hyundai Ioniq 5');

  return [
    {
      id: 'veh_01',
      plate: 'MH12 EV 0001',
      owner: 'Jeet (Bay A1)',
      isUserOwned: true,
      spec: teslaSpec,
      needKwh: 32.0,
      deliveredKwh: 4.5,
      arrivalTick: 0,
      deadlineTick: 28, // 01:00
      deadlineLabel: formatTickToTime(28),
      pluggedIn: true,
      preferredPhase: 'L1',
    },
    {
      id: 'veh_02',
      plate: 'MH12 EV 2026',
      owner: 'Jeet (Bay A2)',
      isUserOwned: true,
      spec: curvvSpec,
      needKwh: 22.0,
      deliveredKwh: 3.2,
      arrivalTick: 0,
      deadlineTick: 24, // 00:00
      deadlineLabel: formatTickToTime(24),
      pluggedIn: true,
      preferredPhase: 'L2',
    },
    {
      id: 'veh_03',
      plate: 'MH12 EV 9999',
      owner: 'Jeet (Bay A3)',
      isUserOwned: true,
      spec: neveraSpec,
      needKwh: 46.0,
      deliveredKwh: 5.5,
      arrivalTick: 0,
      deadlineTick: 36, // 03:00
      deadlineLabel: formatTickToTime(36),
      pluggedIn: true,
      preferredPhase: 'L3',
    },
    {
      id: 'veh_04',
      plate: 'MH12 XY 0412',
      owner: 'Aarav (Bay B2)',
      isUserOwned: false,
      spec: nexonSpec,
      needKwh: 18.0,
      deliveredKwh: 2.1,
      arrivalTick: 0,
      deadlineTick: 20, // 23:00
      deadlineLabel: formatTickToTime(20),
      pluggedIn: true,
    },
    {
      id: 'veh_05',
      plate: 'MH12 XY 0781',
      owner: 'Meera (Bay B4)',
      isUserOwned: false,
      spec: be6Spec,
      needKwh: 28.0,
      deliveredKwh: 1.8,
      arrivalTick: 0,
      deadlineTick: 48, // 06:00
      deadlineLabel: formatTickToTime(48),
      pluggedIn: true,
    },
    {
      id: 'veh_06',
      plate: 'MH12 XY 1104',
      owner: 'Kabir (Bay C1)',
      isUserOwned: false,
      spec: sealSpec,
      needKwh: 26.0,
      deliveredKwh: 0.0,
      arrivalTick: 0,
      deadlineTick: 52, // 07:00
      deadlineLabel: formatTickToTime(52),
      pluggedIn: true,
    },
    {
      id: 'veh_07',
      plate: 'MH12 XY 1450',
      owner: 'Neha (Bay C3)',
      isUserOwned: false,
      spec: mgSpec,
      needKwh: 19.0,
      deliveredKwh: 0.0,
      arrivalTick: 0,
      deadlineTick: 16, // 22:00 - tight deadline to demonstrate EDF / infeasibility clarity
      deadlineLabel: formatTickToTime(16),
      pluggedIn: true,
    },
    {
      id: 'veh_08',
      plate: 'MH12 XY 2208',
      owner: 'Rohan (Bay D1)',
      isUserOwned: false,
      spec: ioniqSpec,
      needKwh: 24.0,
      deliveredKwh: 0.0,
      arrivalTick: 0,
      deadlineTick: 54, // 07:30
      deadlineLabel: formatTickToTime(54),
      pluggedIn: true,
    },
  ];
}
