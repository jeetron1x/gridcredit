import { useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  BatteryCharging01Icon,
  Car01Icon,
  ElectricPlugsIcon,
  FlashIcon,
} from '@hugeicons/core-free-icons';
import { AlertTriangle, Plus, Sparkles, Trash2, Zap } from 'lucide-react';
import AnimatedList, { type AnimatedListItemObject } from './reactbits/AnimatedList';
import { VehicleProgressRing, type VehicleChargingStatus } from './VehicleProgressRing';
import { computeVehicleSocPercent, detectEvModel } from '../engine/evDatabase';
import type { AllocatedSession, GarageVehicle, UnmetSession } from '../engine/types';

interface GarageManagerProps {
  garage: GarageVehicle[];
  sessions: AllocatedSession[];
  unmet: UnmetSession[];
  siteLimitKw: number;
  phaseCeilingKw: number;
  onAddVehicle: (payload: {
    modelQuery: string;
    plate?: string;
    needKwh?: number;
    deadlineOffsetTicks?: number;
    maxAcKwOverride?: number;
  }) => Promise<string | null>;
  onRemoveVehicle: (vehicleId: string) => Promise<void>;
  onUpdateVehicle: (
    vehicleId: string,
    payload: { pluggedIn?: boolean; needKwh?: number; deadlineOffsetTicks?: number },
  ) => Promise<void>;
  busy?: boolean;
}

type QueueFilter = 'all' | 'mine' | 'charging' | 'urgent';

interface EnrichedListItem extends AnimatedListItemObject {
  vehicleId: string;
  session: AllocatedSession;
  vehicle: GarageVehicle;
}

const REASON_LABELS: Record<AllocatedSession['reason'], { label: string; tone: string }> = {
  deadline_urgent: { label: 'Deadline Urgent', tone: 'text-[#fbbf24]' },
  edf_scheduled: { label: 'EDF Scheduled', tone: 'text-[#c084fc]' },
  headroom_capped: { label: 'Headroom Capped', tone: 'text-[#f87171]' },
  phase_balanced: { label: 'Phase Balanced', tone: 'text-[#a78bfa]' },
  deferred_offpeak: { label: 'Deferred · Off-Peak', tone: 'text-[#38bdf8]' },
  emergency_stop: { label: 'Emergency Stop · 0 kW', tone: 'text-[#f03b2a]' },
  completed: { label: 'Target Reached', tone: 'text-[#45b558]' },
  unplugged: { label: 'Unplugged', tone: 'text-[#8b8988]' },
  infeasible_before_deadline: { label: 'Infeasible Before Deadline', tone: 'text-[#f03b2a]' },
};

const QUICK_EV_PRESETS = [
  'Porsche Taycan Turbo S',
  'Mahindra BE 6',
  'BYD Seal',
  'Hyundai Ioniq 5',
  'Lucid Air Sapphire',
];

export function GarageManager({
  garage,
  sessions,
  unmet,
  siteLimitKw,
  phaseCeilingKw,
  onAddVehicle,
  onRemoveVehicle,
  onUpdateVehicle,
  busy = false,
}: GarageManagerProps) {
  const [modelQuery, setModelQuery] = useState('');
  const [customNeedKwh, setCustomNeedKwh] = useState('');
  const [deadlineHours, setDeadlineHours] = useState(6);
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const detectedPreview = useMemo(() => {
    if (!modelQuery.trim()) return null;
    return detectEvModel(modelQuery);
  }, [modelQuery]);

  const unmetMap = useMemo(() => {
    const map = new Map<string, UnmetSession>();
    for (const u of unmet) map.set(u.vehicleId, u);
    return map;
  }, [unmet]);

  const filteredItems: EnrichedListItem[] = useMemo(() => {
    const list: EnrichedListItem[] = [];
    for (const ses of sessions) {
      const veh = garage.find((v) => v.id === ses.vehicleId);
      if (!veh) continue;

      const isUnmet = unmetMap.has(veh.id);
      if (filter === 'mine' && !veh.isUserOwned) continue;
      if (filter === 'charging' && ses.powerKw <= 0) continue;
      if (filter === 'urgent' && ses.reason !== 'deadline_urgent' && !isUnmet) continue;

      const reasonInfo = REASON_LABELS[ses.reason];
      const iconGlyph =
        ses.powerKw > 0 ? (
          <HugeiconsIcon icon={BatteryCharging01Icon} size={18} strokeWidth={1.8} className="text-[#c084fc]" />
        ) : ses.reason === 'completed' ? (
          <HugeiconsIcon icon={FlashIcon} size={18} strokeWidth={1.8} className="text-[#45b558]" />
        ) : veh.pluggedIn ? (
          <HugeiconsIcon icon={ElectricPlugsIcon} size={18} strokeWidth={1.8} className="text-[#8b8988]" />
        ) : (
          <HugeiconsIcon icon={Car01Icon} size={18} strokeWidth={1.8} className="text-[#8b8988]" />
        );

      list.push({
        id: veh.id,
        vehicleId: veh.id,
        session: ses,
        vehicle: veh,
        icon: iconGlyph,
        title: `${veh.spec.brand} ${veh.spec.model}`,
        description: `${veh.plate} · ${ses.deliveredKwh.toFixed(1)}/${ses.needKwh.toFixed(0)} kWh · Due ${ses.deadline} · ${
          isUnmet ? 'Unmet Risk' : reasonInfo.label
        }`,
        meta: ses.powerKw > 0 ? `${ses.powerKw.toFixed(1)} kW · ${ses.phase}` : ses.reason === 'completed' ? 'Done' : '0.0 kW',
      });
    }
    return list;
  }, [sessions, garage, filter, unmetMap]);

  const activeVehicleId =
    selectedVehicleId && filteredItems.some((item) => item.vehicleId === selectedVehicleId)
      ? selectedVehicleId
      : filteredItems[0]?.vehicleId ?? null;

  const activeEntry = filteredItems.find((item) => item.vehicleId === activeVehicleId) ?? null;
  const activeSelectedIndex = activeEntry
    ? filteredItems.findIndex((item) => item.vehicleId === activeEntry.vehicleId)
    : -1;

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modelQuery.trim() || adding) return;
    setAdding(true);
    try {
      const parsedNeed = Number(customNeedKwh);
      const addedId = await onAddVehicle({
        modelQuery: modelQuery.trim(),
        needKwh: Number.isFinite(parsedNeed) && parsedNeed >= 2 ? parsedNeed : undefined,
        deadlineOffsetTicks: deadlineHours * 4,
      });
      setFilter('all');
      if (addedId) setSelectedVehicleId(addedId);
      setModelQuery('');
      setCustomNeedKwh('');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Auto-Detect EV Garage Adder */}
      <form
        onSubmit={handleAddSubmit}
        className="rounded-2xl border border-[#9312ff]/30 bg-[#0b0912]/90 p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold tracking-tight text-[#f7f7f8]">
              Smart EV Garage &amp; Auto-Detector
            </h2>
            <p className="text-xs text-[#8b8988]">
              Type any EV model (e.g. Tesla Model S Plaid, Tata Curvv EV, Rimac Nevera) — specs auto-detect &amp; rebalance EDF phases
            </p>
          </div>
          <span className="font-mono text-xs text-[#c084fc] tabular-nums">
            {garage.length} EVs in Garage
          </span>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="ev-model-input" className="mb-1 block text-xs font-medium text-[#a1a0a5]">
              Vehicle Make &amp; Model
            </label>
            <input
              id="ev-model-input"
              type="text"
              value={modelQuery}
              onChange={(e) => setModelQuery(e.target.value)}
              placeholder="e.g. Porsche Taycan, Tesla Model S Plaid, Tata Curvv EV..."
              className="w-full rounded-xl border border-white/15 bg-black/70 px-3.5 py-2.5 text-sm text-[#f7f7f8] placeholder-[#6b6970] outline-none transition-colors focus:border-[#a020ff]"
            />
          </div>

          <div className="w-full sm:w-28">
            <label htmlFor="ev-need-input" className="mb-1 block text-xs font-medium text-[#a1a0a5]">
              Need (kWh)
            </label>
            <input
              id="ev-need-input"
              type="number"
              min={2}
              max={140}
              step={1}
              value={customNeedKwh}
              onChange={(e) => setCustomNeedKwh(e.target.value)}
              placeholder={detectedPreview ? String(Math.round(detectedPreview.batteryKwh * 0.45)) : 'Auto'}
              className="w-full rounded-xl border border-white/15 bg-black/70 px-3 py-2.5 font-mono text-sm text-[#f7f7f8] placeholder-[#6b6970] outline-none focus:border-[#a020ff]"
            />
          </div>

          <div className="w-full sm:w-32">
            <label htmlFor="ev-deadline-select" className="mb-1 block text-xs font-medium text-[#a1a0a5]">
              Departure Window
            </label>
            <select
              id="ev-deadline-select"
              value={deadlineHours}
              onChange={(e) => setDeadlineHours(Number(e.target.value))}
              className="w-full rounded-xl border border-white/15 bg-black/70 px-3 py-2.5 text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
            >
              <option value={2}>In 2 hours</option>
              <option value={4}>In 4 hours</option>
              <option value={6}>In 6 hours</option>
              <option value={8}>In 8 hours</option>
              <option value={12}>In 12 hours</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={!modelQuery.trim() || adding || busy}
            className="flex h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#a020ff] to-[#7a1cf8] px-4 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-4 w-4" />
            {adding ? 'Adding...' : 'Add EV'}
          </button>
        </div>

        {/* Live Auto-Detection Preview */}
        {detectedPreview && (
          <div
            data-testid="ev-detection-preview"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#a020ff]/35 bg-[#9312ff]/10 px-3.5 py-2 text-xs"
          >
            <div className="flex items-center gap-2 text-[#f7f7f8]">
              <Sparkles className="h-3.5 w-3.5 text-[#d8b4fe]" />
              <span>
                Detected: <strong>{detectedPreview.brand} {detectedPreview.model}</strong>
              </span>
              <span className="text-[#8b8988]">·</span>
              <span className="text-[#c084fc]">{detectedPreview.category}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[#d8b4fe] tabular-nums">
              <span>{detectedPreview.batteryKwh} kWh Pack</span>
              <span>·</span>
              <span>{detectedPreview.maxAcKw} kW AC</span>
              <span>·</span>
              <span>{detectedPreview.phasesSupported}-Phase {detectedPreview.connector}</span>
            </div>
          </div>
        )}

        {/* Quick Preset Chips */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-[#8b8988]">Quick detect:</span>
          {QUICK_EV_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setModelQuery(preset)}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-[#c4c2cc] transition-colors hover:border-[#a020ff]/50 hover:text-white"
            >
              {preset}
            </button>
          ))}
        </div>
      </form>

      {/* Unmet Sessions Warning (Explicit, Never Hidden) */}
      {unmet.length > 0 && (
        <div
          role="status"
          className="flex flex-col gap-1.5 rounded-xl border border-[#f03b2a]/35 bg-[#f03b2a]/10 px-3.5 py-2.5 text-xs"
        >
          <div className="flex items-center gap-2 font-semibold text-[#fca5a5]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#f03b2a]" />
            <span>
              {unmet.length} {unmet.length === 1 ? 'session' : 'sessions'} flagged for deadline or capacity constraint
            </span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#fecaca]/90">
            {unmet.map((u) => (
              <span key={u.id} className="font-mono">
                {u.modelName} ({u.plate}): {u.needRemainingKwh.toFixed(1)} kWh left before {u.deadline} [{u.reason}]
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filter garage vehicles" className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {(
            [
              { id: 'all', label: `All EVs (${garage.length})` },
              { id: 'mine', label: `My Garage (${garage.filter((v) => v.isUserOwned).length})` },
              { id: 'charging', label: `Charging (${sessions.filter((s) => s.powerKw > 0).length})` },
              { id: 'urgent', label: `Urgent / Unmet` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                filter === tab.id
                  ? 'bg-[#9312ff] text-white'
                  : 'text-[#8b8988] hover:text-[#f7f7f8]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* AnimatedList Queue + Selected Vehicle Inspector */}
      {filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-10 text-center">
          <Car01IconPlaceholder />
          <div>
            <p className="font-display text-base font-semibold text-[#f7f7f8]">No vehicles match this view</p>
            <p className="mt-1 text-xs text-[#8b8988]">
              Add a Tesla Model S Plaid, Tata Curvv EV, or Rimac Nevera above, or switch back to All EVs.
            </p>
          </div>
          {filter !== 'all' && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="rounded-lg bg-[#9312ff] px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              Show All EVs
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: React Bits <AnimatedList /> */}
          <div className="lg:col-span-7" data-testid="garage-animated-list">
            <AnimatedList
              items={filteredItems}
              selectedIndex={activeSelectedIndex}
              onItemSelect={(item) => setSelectedVehicleId(item.vehicleId)}
              animation="pop"
              theme="dark"
              accentColor="#a020ff"
              maxHeight={420}
              width="100%"
              frame={true}
              selectOnHover={false}
              renderItem={(item) => {
                const { vehicle, session } = item;
                const socPct = computeVehicleSocPercent(
                  vehicle.spec.batteryKwh,
                  session.needKwh,
                  session.deliveredKwh,
                );
                const reasonStyle = REASON_LABELS[session.reason];
                const isUnmet = unmetMap.has(vehicle.id);

                const chargingStatus: VehicleChargingStatus = !vehicle.pluggedIn
                  ? 'unplugged'
                  : session.reason === 'completed' || socPct >= 100
                    ? 'completed'
                    : session.powerKw > 0
                      ? 'charging'
                      : isUnmet || session.reason === 'deadline_urgent'
                        ? 'urgent'
                        : 'queued';

                const statusText =
                  chargingStatus === 'charging'
                    ? `Charging · ${session.phase}`
                    : chargingStatus === 'completed'
                      ? 'Complete'
                      : chargingStatus === 'urgent'
                        ? 'Urgent / Unmet'
                        : chargingStatus === 'unplugged'
                          ? 'Unplugged'
                          : 'Queued';

                return (
                  <div className="flex w-full items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <VehicleProgressRing
                        socPercent={socPct}
                        status={chargingStatus}
                        size={46}
                        label={`${vehicle.spec.brand} ${vehicle.spec.model}: ${socPct}% SoC, ${statusText}`}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-display text-sm font-bold text-[#f7f7f8]">
                            {vehicle.spec.brand} {vehicle.spec.model}
                          </span>
                          {vehicle.isUserOwned && (
                            <span className="shrink-0 font-mono text-[10px] font-semibold text-[#c084fc]">
                              MY GARAGE
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#8b8988]">
                          <span className="font-mono">{vehicle.plate}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {session.deliveredKwh.toFixed(1)}/{session.needKwh.toFixed(0)} kWh
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Due {session.deadline}</span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-mono text-sm font-bold text-[#f7f7f8] tabular-nums">
                        {session.powerKw > 0 ? `${session.powerKw.toFixed(1)} kW` : '0.0 kW'}
                      </div>
                      <div className={`text-[11px] font-medium ${isUnmet ? 'text-[#f03b2a]' : reasonStyle.tone}`}>
                        {statusText} · {reasonStyle.label}
                      </div>
                    </div>
                  </div>
                );
              }}
            />
          </div>

          {/* Right: Selected Car EDF Inspector & Controls */}
          <div className="lg:col-span-5">
            {activeEntry && (() => {
              const inspectorSoc = computeVehicleSocPercent(
                activeEntry.vehicle.spec.batteryKwh,
                activeEntry.session.needKwh,
                activeEntry.session.deliveredKwh,
              );
              const inspectorUnmet = unmetMap.has(activeEntry.vehicleId);
              const inspectorStatus: VehicleChargingStatus = !activeEntry.vehicle.pluggedIn
                ? 'unplugged'
                : activeEntry.session.reason === 'completed' || inspectorSoc >= 100
                  ? 'completed'
                  : activeEntry.session.powerKw > 0
                    ? 'charging'
                    : inspectorUnmet || activeEntry.session.reason === 'deadline_urgent'
                      ? 'urgent'
                      : 'queued';

              return (
              <div
                data-testid="selected-vehicle-inspector"
                className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#0d0b14]/95 p-4"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <VehicleProgressRing
                        socPercent={inspectorSoc}
                        status={inspectorStatus}
                        size={54}
                      />
                      <div>
                        <span className="font-mono text-[11px] text-[#c084fc]">
                          {activeEntry.vehicle.owner} · {activeEntry.vehicle.spec.category}
                        </span>
                        <h3 className="font-display text-lg font-bold text-[#f7f7f8]">
                          {activeEntry.vehicle.spec.brand} {activeEntry.vehicle.spec.model}
                        </h3>
                        <p className="font-mono text-xs text-[#8b8988]">
                          {activeEntry.vehicle.plate} · {activeEntry.vehicle.spec.batteryKwh} kWh Pack · Max{' '}
                          {activeEntry.vehicle.spec.maxAcKw} kW AC
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveVehicle(activeEntry.vehicleId)}
                      aria-label={`Remove ${activeEntry.vehicle.spec.brand} ${activeEntry.vehicle.spec.model}`}
                      className="flex items-center gap-1 rounded-lg border border-[#f03b2a]/35 bg-[#f03b2a]/10 px-2.5 py-1.5 text-xs font-medium text-[#fca5a5] transition-colors hover:bg-[#f03b2a]/25"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>

                  {/* Energy Progress */}
                  <div className="rounded-xl border border-white/[0.07] bg-black/40 p-3">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-[#8b8988]">Charge Progress</span>
                      <span className="font-mono font-semibold text-[#f7f7f8] tabular-nums">
                        {activeEntry.session.deliveredKwh.toFixed(2)} / {activeEntry.session.needKwh.toFixed(1)} kWh
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#7a1cf8] to-[#c084fc] transition-all duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            (activeEntry.session.deliveredKwh / Math.max(activeEntry.session.needKwh, 0.1)) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* EDF Explanation & Telemetry */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                      <span className="block text-[#8b8988]">Allocated Rate</span>
                      <span className="font-mono text-sm font-bold text-[#c084fc] tabular-nums">
                        {activeEntry.session.powerKw.toFixed(2)} kW
                      </span>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                      <span className="block text-[#8b8988]">Assigned Phase</span>
                      <span className="font-mono text-sm font-bold text-[#f7f7f8]">
                        {activeEntry.session.phase} ({activeEntry.vehicle.spec.phasesSupported}φ)
                      </span>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                      <span className="block text-[#8b8988]">EDF Slack</span>
                      <span className="font-mono text-sm font-bold text-[#f7f7f8] tabular-nums">
                        {activeEntry.session.slackMinutes} min
                      </span>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                      <span className="block text-[#8b8988]">EDF Reason</span>
                      <span className={`font-semibold ${REASON_LABELS[activeEntry.session.reason].tone}`}>
                        {REASON_LABELS[activeEntry.session.reason].label}
                      </span>
                    </div>
                  </div>

                  {/* Why this rate? (GridCredit pitch point) */}
                  <p className="text-xs leading-relaxed text-[#a1a0a5]">
                    <Zap className="mr-1 inline h-3.5 w-3.5 text-[#a020ff]" />
                    {activeEntry.session.reason === 'deadline_urgent' &&
                      `Prioritized at ${activeEntry.session.powerKw.toFixed(1)} kW because slack is ${activeEntry.session.slackMinutes}m before its ${activeEntry.session.deadline} deadline.`}
                    {activeEntry.session.reason === 'edf_scheduled' &&
                      `Scheduled deterministically on ${activeEntry.session.phase} within the ${activeEntry.vehicle.spec.maxAcKw} kW onboard charger cap.`}
                    {activeEntry.session.reason === 'headroom_capped' &&
                      `Throttled to ${activeEntry.session.powerKw.toFixed(1)} kW to protect the ${siteLimitKw.toFixed(1)} kW site ceiling while urgent EVs finish first.`}
                    {activeEntry.session.reason === 'phase_balanced' &&
                      `Capped on ${activeEntry.session.phase} to keep per-phase load ≤ ${phaseCeilingKw.toFixed(1)} kW and VUF ≤ 2.0%.`}
                    {activeEntry.session.reason === 'deferred_offpeak' &&
                      `Deferred during Peak ToD hours by tod.must() because ${activeEntry.session.slackMinutes}m slack comfortably fits off-peak charging before ${activeEntry.session.deadline}.`}
                    {activeEntry.session.reason === 'emergency_stop' &&
                      `Clamped to 0.0 kW because the emergency stop latch is active; resumes only after authorized operator clearance.`}
                    {activeEntry.session.reason === 'completed' &&
                      `Target ${activeEntry.session.needKwh.toFixed(1)} kWh delivered; slot released to remaining vehicles.`}
                    {activeEntry.session.reason === 'unplugged' &&
                      `Vehicle is currently unplugged; zero power allocated.`}
                  </p>
                </div>

                {/* Quick Controls on Selected EV */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVehicleId(activeEntry.vehicleId);
                      onUpdateVehicle(activeEntry.vehicleId, { pluggedIn: !activeEntry.vehicle.pluggedIn });
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activeEntry.vehicle.pluggedIn
                        ? 'border border-white/15 bg-white/[0.05] text-[#f7f7f8] hover:bg-white/10'
                        : 'bg-[#45b558] text-black hover:brightness-110'
                    }`}
                  >
                    {activeEntry.vehicle.pluggedIn ? 'Unplug Charger' : 'Plug In Charger'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVehicleId(activeEntry.vehicleId);
                        onUpdateVehicle(activeEntry.vehicleId, {
                          needKwh: Math.min(activeEntry.vehicle.spec.batteryKwh, activeEntry.vehicle.needKwh + 8),
                        });
                      }}
                      className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 font-mono text-xs text-[#d8b4fe] hover:border-[#a020ff]/60"
                    >
                      +8 kWh Need
                    </button>
                  </div>
                </div>
              </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

function Car01IconPlaceholder() {
  return (
    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#9312ff]/15 text-[#c084fc]">
      <HugeiconsIcon icon={Car01Icon} size={20} strokeWidth={1.8} />
    </div>
  );
}
