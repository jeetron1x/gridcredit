import { motion } from 'motion/react';
import type { MeteringSample, PhaseLoad, SiteMetrics } from '../engine/types';

interface PhaseBalancePanelProps {
  site: SiteMetrics;
  phases: PhaseLoad;
  lastMetering: MeteringSample | null;
}

export function PhaseBalancePanel({ site, phases, lastMetering }: PhaseBalancePanelProps) {
  const phaseRows = [
    { name: 'L1', value: phases.L1, color: '#a020ff' },
    { name: 'L2', value: phases.L2, color: '#8b5cf6' },
    { name: 'L3', value: phases.L3, color: '#c084fc' },
  ];

  const utilPct = Math.min(100, Math.round((site.totalLoadKw / site.limitKw) * 100));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold tracking-tight text-[#f7f7f8]">
            3-Phase Load &amp; Headroom
          </h3>
          <p className="text-xs text-[#8b8988]">
            Per-phase ceiling {phases.ceilingKw.toFixed(1)} kW · VUF limit 2.0%
          </p>
        </div>
        <span
          className={`rounded-md px-2.5 py-1 font-mono text-xs font-semibold ${
            phases.overloaded
              ? 'border border-[#f03b2a]/40 bg-[#f03b2a]/15 text-[#fca5a5]'
              : 'border border-[#45b558]/40 bg-[#45b558]/15 text-[#86efac]'
          }`}
        >
          {phases.overloaded ? 'OVERLOADED' : 'BALANCED'}
        </span>
      </div>

      {/* Site Utilization Bar */}
      <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
        <div className="mb-1.5 flex items-baseline justify-between text-xs">
          <span className="text-[#8b8988]">Site Capacity Utilization</span>
          <span className="font-mono font-semibold text-[#f7f7f8] tabular-nums">
            {site.totalLoadKw.toFixed(1)} / {site.limitKw.toFixed(1)} kW ({utilPct}%)
          </span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-[#7a1cf8] via-[#a020ff] to-[#d8b4fe]"
            initial={{ width: 0 }}
            animate={{ width: `${utilPct}%` }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8b8988]">
          <span>
            Non-EV Base: <strong className="font-mono text-[#f7f7f8]">{site.nonEvKw.toFixed(1)} kW</strong>
          </span>
          <span>
            Reserve: <strong className="font-mono text-[#f7f7f8]">{site.reserveKw.toFixed(1)} kW</strong>
          </span>
          <span>
            EV Allocatable: <strong className="font-mono text-[#c084fc]">{site.allocatableKw.toFixed(1)} kW</strong>
          </span>
        </div>
      </div>

      {/* L1 / L2 / L3 Animated Phase Bars */}
      <div className="flex flex-col gap-2.5">
        {phaseRows.map((row) => {
          const pct = Math.min(100, Math.round((row.value / phases.ceilingKw) * 100));
          return (
            <div key={row.name} className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-medium text-[#f7f7f8]">Phase {row.name}</span>
                <span className="font-mono text-[#a1a0a5] tabular-nums">
                  {row.value.toFixed(2)} / {phases.ceilingKw.toFixed(1)} kW
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                <motion.div
                  className="h-full rounded-full"
                  style={{ backgroundColor: row.color }}
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* VUF & Telemetry */}
      <div className="flex items-center justify-between border-t border-white/[0.07] pt-3 text-xs">
        <div>
          <span className="text-[#8b8988]">Voltage Unbalance (VUF)</span>
          <div className="font-mono text-sm font-semibold text-[#f7f7f8] tabular-nums">
            {phases.vufPercent.toFixed(2)}%{' '}
            <span className="text-xs font-normal text-[#45b558]">
              ({phases.vufPercent <= 2.0 ? 'Within 2.0% cap' : 'Above 2.0% cap'})
            </span>
          </div>
        </div>
        {lastMetering && (
          <div className="text-right">
            <span className="text-[#8b8988]">Meter Seq #{lastMetering.seq}</span>
            <div className="font-mono text-xs text-[#c084fc] tabular-nums">{lastMetering.totalKw.toFixed(1)} kW</div>
          </div>
        )}
      </div>
    </div>
  );
}
