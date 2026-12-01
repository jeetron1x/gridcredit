import { useState } from 'react';
import { AlertTriangle, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { EmergencyKind, EmergencyState } from '../engine/types';

const KINDS: { value: EmergencyKind; label: string }[] = [
  { value: 'grid', label: 'Grid Fault' },
  { value: 'fire', label: 'Fire Alarm' },
  { value: 'medical', label: 'Medical Emergency' },
  { value: 'flood', label: 'Flood / Water' },
  { value: 'other', label: 'Other Hazard' },
];

function intervalClock(ix: number): string {
  const mins = ix * 15;
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface EmergencyProtocolModalProps {
  emergency: EmergencyState;
  currentInterval: number;
  defaultOperatorId?: string;
  onRise: (payload: { kind: EmergencyKind; by: string; why: string }) => Promise<void>;
  onStop: (payload: {
    kind: EmergencyKind;
    by: string;
    why: string;
    operatorAuthorized: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

export function EmergencyProtocolModal({
  emergency,
  currentInterval,
  defaultOperatorId = 'ronit',
  onRise,
  onStop,
  onClose,
}: EmergencyProtocolModalProps) {
  const live = emergency.status === 'live';
  const lastRise = [...emergency.events].reverse().find((e) => e.k === 'rise');
  const [kind, setKind] = useState<EmergencyKind>(lastRise?.kind ?? 'grid');
  const [by, setBy] = useState(defaultOperatorId);
  const [why, setWhy] = useState(
    live ? 'fault cleared by warden' : 'feeder trip in B-wing',
  );
  const [operatorAuthorized, setOperatorAuthorized] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (live) {
        await onStop({ kind, by, why, operatorAuthorized });
      } else {
        await onRise({ kind, by, why });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Emergency command failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Emergency stop protocol"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#f03b2a]/40 bg-[#0c0a13] shadow-[0_24px_80px_-20px_rgba(240,59,42,0.45)]">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            {live ? (
              <AlertTriangle className="h-5 w-5 text-[#f03b2a]" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-[#c084fc]" />
            )}
            <div>
              <h2 className="font-display text-base font-bold text-[#f7f7f8]">
                {live
                  ? `Emergency Latched @ ${intervalClock(emergency.at)} (ix ${emergency.at})`
                  : `Emergency Stop Protocol · ix ${currentInterval} (${intervalClock(currentInterval)})`}
              </h2>
              <p className="text-xs text-[#8b8988]">
                {live
                  ? 'EV allocation clamped to 0.0 kW until an authorized operator clears it. No auto-expiry.'
                  : 'Latches EV output to 0.0 kW immediately and records the blackout window in SHA-256 certificates.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close emergency modal"
            className="rounded-lg border border-white/10 p-1.5 text-[#8b8988] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-[#a1a0a5]">Hazard Kind</span>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as EmergencyKind)}
                className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              >
                {KINDS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-[#a1a0a5]">Operator ID (alphanumeric/_/-)</span>
              <input
                type="text"
                value={by}
                onChange={(e) => setBy(e.target.value)}
                maxLength={32}
                placeholder="ronit"
                className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-[#a1a0a5]">Reason / Audit Note</span>
            <input
              type="text"
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              maxLength={120}
              placeholder="Reason for latch or clearance"
              className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
            />
          </label>

          {live && (
            <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-[#e4e4e7]">
              <input
                type="checkbox"
                checked={operatorAuthorized}
                onChange={(e) => setOperatorAuthorized(e.target.checked)}
                className="h-4 w-4 accent-[#9312ff]"
              />
              <span>
                Send operator authorization header (<code>X-Operator-Role: operator</code>) — uncheck to test 403{' '}
                <code>EMG_DENY</code>
              </span>
            </label>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-[#f03b2a]/40 bg-[#f03b2a]/15 px-3 py-2 font-mono text-xs text-[#fca5a5]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-medium text-[#a1a0a5] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-all disabled:opacity-50 ${
                live
                  ? 'bg-[#45b558] text-black hover:brightness-110'
                  : 'bg-[#f03b2a] text-white hover:brightness-110'
              }`}
            >
              {live ? <ShieldCheck className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
              {busy ? 'Applying...' : live ? 'Clear Emergency Latch' : 'Latch Emergency Stop'}
            </button>
          </div>
        </form>

        {emergency.events.length > 0 && (
          <div className="border-t border-white/10 bg-black/40 px-5 py-3">
            <span className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#8b8988]">
              Immutable Emergency Event Log
            </span>
            <ul className="flex max-h-32 flex-col gap-1.5 overflow-y-auto font-mono text-xs">
              {emergency.events.slice(-6).map((ev, i) => (
                <li key={`${ev.k}-${ev.at}-${i}`} className="flex flex-wrap items-center gap-2 text-[#d4d4d8]">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      ev.k === 'rise' ? 'bg-[#f03b2a]/20 text-[#fca5a5]' : 'bg-[#45b558]/20 text-[#86efac]'
                    }`}
                  >
                    {ev.k}
                  </span>
                  <span className="text-[#c084fc]">{ev.kind}</span>
                  <span className="text-[#8b8988]">@{intervalClock(ev.at)} (ix {ev.at})</span>
                  <span>by {ev.by}</span>
                  <span className="text-[#a1a0a5]">— {ev.why}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
