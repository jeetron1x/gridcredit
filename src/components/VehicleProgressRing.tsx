import { motion } from 'motion/react';
import { AlertTriangle, Check, Clock, PlugZap, Zap } from 'lucide-react';

export type VehicleChargingStatus = 'charging' | 'completed' | 'urgent' | 'queued' | 'unplugged';

interface VehicleProgressRingProps {
  socPercent: number;
  status: VehicleChargingStatus;
  size?: number;
  strokeWidth?: number;
  label?: string;
}

const STATUS_CONFIG: Record<
  VehicleChargingStatus,
  {
    stroke: string;
    track: string;
    text: string;
    badgeBg: string;
    statusWord: string;
  }
> = {
  charging: {
    stroke: '#a020ff',
    track: 'rgba(160, 32, 255, 0.18)',
    text: '#f7f7f8',
    badgeBg: '#9312ff',
    statusWord: 'Charging',
  },
  completed: {
    stroke: '#45b558',
    track: 'rgba(69, 181, 88, 0.18)',
    text: '#86efac',
    badgeBg: '#16a34a',
    statusWord: 'Complete',
  },
  urgent: {
    stroke: '#f03b2a',
    track: 'rgba(240, 59, 42, 0.2)',
    text: '#fca5a5',
    badgeBg: '#dc2626',
    statusWord: 'Urgent',
  },
  queued: {
    stroke: '#8b7fa8',
    track: 'rgba(255, 255, 255, 0.1)',
    text: '#d4d4d8',
    badgeBg: '#3f3b4f',
    statusWord: 'Queued',
  },
  unplugged: {
    stroke: '#52525b',
    track: 'rgba(255, 255, 255, 0.07)',
    text: '#8b8988',
    badgeBg: '#27272a',
    statusWord: 'Unplugged',
  },
};

export function VehicleProgressRing({
  socPercent,
  status,
  size = 46,
  strokeWidth = 3.75,
  label,
}: VehicleProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(socPercent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (clamped / 100) * circumference;
  const cfg = STATUS_CONFIG[status];
  const center = size / 2;

  return (
    <div
      data-testid="vehicle-soc-ring"
      data-status={status}
      data-soc={clamped}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label ?? `${clamped}% state of charge, ${cfg.statusWord}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        {/* Background track */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="rgba(10, 8, 16, 0.9)"
          stroke={cfg.track}
          strokeWidth={strokeWidth}
          strokeDasharray={status === 'unplugged' ? '3 3' : undefined}
        />

        {/* Animated progress arc */}
        <motion.circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={cfg.stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>

      {/* Center SoC percentage */}
      <span
        className="pointer-events-none absolute font-mono font-bold tabular-nums"
        style={{
          color: cfg.text,
          fontSize: size >= 52 ? '12px' : '10.5px',
          letterSpacing: '-0.03em',
        }}
      >
        {clamped}%
      </span>

      {/* Corner status micro-indicator icon */}
      <span
        aria-hidden="true"
        className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[#0b0912] text-white shadow-xs"
        style={{ backgroundColor: cfg.badgeBg }}
        title={cfg.statusWord}
      >
        {status === 'charging' && <Zap className="h-2.5 w-2.5" />}
        {status === 'completed' && <Check className="h-2.5 w-2.5" />}
        {status === 'urgent' && <AlertTriangle className="h-2.5 w-2.5" />}
        {status === 'queued' && <Clock className="h-2.5 w-2.5" />}
        {status === 'unplugged' && <PlugZap className="h-2.5 w-2.5" />}
      </span>
    </div>
  );
}
