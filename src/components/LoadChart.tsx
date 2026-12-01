import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { BarChart3, TrendingUp } from 'lucide-react';
import type { TickHistoryPoint } from '../engine/types';

interface LoadChartProps {
  history: TickHistoryPoint[];
  limitKw: number;
  onSelectCert?: (certId: string) => void;
}

type ChartMode = 'area' | 'bars';

export function LoadChart({ history, limitKw, onSelectCert }: LoadChartProps) {
  const [mode, setMode] = useState<ChartMode>('area');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 760;
  const height = 270;
  const pad = { top: 22, right: 20, bottom: 34, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxKw = useMemo(() => {
    const highest = history.reduce(
      (acc, pt) => Math.max(acc, pt.uncontrolledTotalKw, pt.coordinatedTotalKw, limitKw),
      limitKw + 15,
    );
    return Math.ceil(highest / 10) * 10 + 5;
  }, [history, limitKw]);

  const toX = (idx: number) => {
    if (history.length <= 1) return pad.left + plotW / 2;
    return pad.left + (idx / (history.length - 1)) * plotW;
  };
  const toY = (kw: number) => pad.top + plotH - (Math.max(0, kw) / maxKw) * plotH;

  const buildSmoothPath = (points: { x: number; y: number }[]) => {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  };

  const coordPts = history.map((pt, i) => ({ x: toX(i), y: toY(pt.coordinatedTotalKw) }));
  const nonEvPts = history.map((pt, i) => ({ x: toX(i), y: toY(pt.nonEvKw) }));
  const unctrlPts = history.map((pt, i) => ({ x: toX(i), y: toY(pt.uncontrolledTotalKw) }));

  const coordLine = buildSmoothPath(coordPts);
  const coordArea =
    coordPts.length > 0
      ? `${coordLine} L ${coordPts[coordPts.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${coordPts[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';
  const nonEvLine = buildSmoothPath(nonEvPts);
  const nonEvArea =
    nonEvPts.length > 0
      ? `${nonEvLine} L ${nonEvPts[nonEvPts.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${nonEvPts[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';
  const unctrlLine = buildSmoothPath(unctrlPts);

  const activeIdx = hoverIdx !== null && hoverIdx < history.length ? hoverIdx : history.length - 1;
  const activePoint = history[activeIdx];
  const limitY = toY(limitKw);
  const yTicks = [0, Math.round(maxKw * 0.25), Math.round(maxKw * 0.5), Math.round(maxKw * 0.75), maxKw];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-[#f7f7f8]">
            Site Load vs Sanctioned Limit
          </h2>
          <p className="text-xs text-[#8b8988]">
            Coordinated EDF stays under {limitKw.toFixed(1)} kW while uncontrolled demand breaches peak tariff
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden items-center gap-3 text-xs text-[#a1a0a5] sm:flex">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-xs bg-[#a020ff]" />
              Coordinated
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-xs bg-[#f03b2a]" />
              Uncontrolled
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-xs bg-[#475569]" />
              Non-EV Base
            </span>
          </div>

          <div
            role="group"
            aria-label="Chart display mode"
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1"
          >
            <button
              type="button"
              onClick={() => setMode('area')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                mode === 'area'
                  ? 'bg-[#9312ff] text-white'
                  : 'text-[#8b8988] hover:text-[#f7f7f8]'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Curve
            </button>
            <button
              type="button"
              onClick={() => setMode('bars')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                mode === 'bars'
                  ? 'bg-[#9312ff] text-white'
                  : 'text-[#8b8988] hover:text-[#f7f7f8]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Slots
            </button>
          </div>
        </div>
      </div>

      {/* Live readout strip for hovered/latest slot */}
      {activePoint && (
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5 text-xs sm:grid-cols-5">
          <div>
            <span className="block text-[#8b8988]">Slot Time</span>
            <span className="font-mono font-semibold text-[#f7f7f8] tabular-nums">{activePoint.timeLabel}</span>
          </div>
          <div>
            <span className="block text-[#8b8988]">Coordinated Total</span>
            <span className="font-mono font-semibold text-[#c084fc] tabular-nums">
              {activePoint.coordinatedTotalKw.toFixed(1)} kW
            </span>
          </div>
          <div>
            <span className="block text-[#8b8988]">Uncontrolled Peak</span>
            <span className="font-mono font-semibold text-[#f03b2a] tabular-nums">
              {activePoint.uncontrolledTotalKw.toFixed(1)} kW
            </span>
          </div>
          <div>
            <span className="block text-[#8b8988]">Free Headroom</span>
            <span className="font-mono font-semibold text-[#45b558] tabular-nums">
              {activePoint.headroomKw.toFixed(1)} kW
            </span>
          </div>
          <div className="flex items-center justify-between sm:justify-end">
            <div>
              <span className="block text-[#8b8988]">Certificate</span>
              <button
                type="button"
                onClick={() => onSelectCert?.(activePoint.certId)}
                className="font-mono font-semibold text-[#a020ff] underline-offset-2 hover:underline"
              >
                {activePoint.certId}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="relative w-full overflow-hidden rounded-xl border border-white/[0.07] bg-[#07060b] p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[250px] w-full select-none sm:h-[270px]"
          role="img"
          aria-label="Animated EV load versus site capacity limit chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="gc-violet-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a020ff" stopOpacity="0.48" />
              <stop offset="65%" stopColor="#7a1cf8" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#7a1cf8" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="gc-base-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#475569" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#1e293b" stopOpacity="0.08" />
            </linearGradient>
            <linearGradient id="gc-violet-stroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#7a1cf8" />
              <stop offset="50%" stopColor="#a020ff" />
              <stop offset="100%" stopColor="#d8b4fe" />
            </linearGradient>
          </defs>

          {/* Horizontal Y gridlines */}
          {yTicks.map((val) => {
            const y = toY(val);
            return (
              <g key={val}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 4"
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#8b8988] text-[10px]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {val}
                </text>
              </g>
            );
          })}

          {mode === 'area' ? (
            <>
              {/* Non-EV base area */}
              {nonEvArea && (
                <motion.path
                  d={nonEvArea}
                  fill="url(#gc-base-area)"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.45 }}
                />
              )}

              {/* Coordinated area & line */}
              {coordArea && (
                <motion.path
                  d={coordArea}
                  fill="url(#gc-violet-area)"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.55 }}
                />
              )}
              {coordLine && (
                <motion.path
                  d={coordLine}
                  fill="none"
                  stroke="url(#gc-violet-stroke)"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  initial={{ pathLength: 0.15, opacity: 0.4 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                />
              )}

              {/* Uncontrolled crimson dashed line */}
              {unctrlLine && (
                <motion.path
                  d={unctrlLine}
                  fill="none"
                  stroke="#f03b2a"
                  strokeWidth="2"
                  strokeDasharray="6 5"
                  strokeLinecap="round"
                  initial={{ pathLength: 0.15, opacity: 0.3 }}
                  animate={{ pathLength: 1, opacity: 0.9 }}
                  transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                />
              )}
            </>
          ) : (
            /* Animated Slot Bars mode */
            history.map((pt, i) => {
              const barGroupW = Math.max(8, Math.min(28, plotW / Math.max(history.length, 1) - 6));
              const cx = toX(i);
              const coordH = Math.max(2, pad.top + plotH - toY(pt.coordinatedTotalKw));
              const nonEvH = Math.max(2, pad.top + plotH - toY(pt.nonEvKw));
              const unctrlY = toY(pt.uncontrolledTotalKw);
              return (
                <g key={pt.tickIndex}>
                  {/* Uncontrolled marker */}
                  <line
                    x1={cx - barGroupW * 0.55}
                    x2={cx + barGroupW * 0.55}
                    y1={unctrlY}
                    y2={unctrlY}
                    stroke="#f03b2a"
                    strokeWidth="2"
                    strokeDasharray="3 2"
                  />
                  {/* Coordinated EV + Base stacked bar */}
                  <motion.rect
                    x={cx - barGroupW / 2}
                    width={barGroupW}
                    rx={4}
                    fill="#9312ff"
                    initial={{ height: 0, y: pad.top + plotH }}
                    animate={{ height: coordH, y: toY(pt.coordinatedTotalKw) }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  />
                  {/* Non-EV base slice */}
                  <motion.rect
                    x={cx - barGroupW / 2}
                    width={barGroupW}
                    rx={3}
                    fill="#334155"
                    initial={{ height: 0, y: pad.top + plotH }}
                    animate={{ height: nonEvH, y: toY(pt.nonEvKw) }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  />
                </g>
              );
            })
          )}

          {/* Hard Site Capacity Limit Line (45.0 kW) */}
          <line
            x1={pad.left}
            y1={limitY}
            x2={width - pad.right}
            y2={limitY}
            stroke="#f03b2a"
            strokeWidth="1.6"
            strokeDasharray="4 4"
          />
          <rect
            x={width - pad.right - 114}
            y={limitY - 19}
            width={110}
            height={16}
            rx={4}
            fill="rgba(240, 59, 42, 0.16)"
            stroke="rgba(240, 59, 42, 0.45)"
          />
          <text
            x={width - pad.right - 59}
            y={limitY - 8}
            textAnchor="middle"
            className="fill-[#fca5a5] text-[10px] font-semibold"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            LIMIT {limitKw.toFixed(1)} kW
          </text>

          {/* Active hover vertical guide + interactive hit targets */}
          {activePoint && (
            <g>
              <line
                x1={toX(activeIdx)}
                y1={pad.top}
                x2={toX(activeIdx)}
                y2={pad.top + plotH}
                stroke="rgba(192,132,252,0.35)"
                strokeWidth="1"
              />
              <circle
                cx={toX(activeIdx)}
                cy={toY(activePoint.coordinatedTotalKw)}
                r={4.5}
                fill="#d8b4fe"
                stroke="#9312ff"
                strokeWidth="2"
              />
              <circle
                cx={toX(activeIdx)}
                cy={toY(activePoint.uncontrolledTotalKw)}
                r={3.5}
                fill="#f03b2a"
              />
            </g>
          )}

          {/* X axis labels + hover columns */}
          {history.map((pt, i) => {
            const x = toX(i);
            const showLabel = history.length <= 10 || i % Math.ceil(history.length / 8) === 0 || i === history.length - 1;
            const colW = history.length > 1 ? plotW / (history.length - 1) : plotW;
            return (
              <g key={`hit-${pt.tickIndex}`}>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-[#8b8988] text-[10px]"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {pt.timeLabel}
                  </text>
                )}
                <rect
                  x={x - colW / 2}
                  y={pad.top}
                  width={Math.max(colW, 18)}
                  height={plotH}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoverIdx(i)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
