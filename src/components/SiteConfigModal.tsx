import { useState } from 'react';
import { RotateCcw, Settings2, X } from 'lucide-react';
import type { SiteConfigDto } from '../engine/types';

interface SiteConfigModalProps {
  config: SiteConfigDto;
  todGatingEnabled: boolean;
  onSave: (next: Partial<SiteConfigDto> & { todGatingEnabled?: boolean }) => Promise<void>;
  onReset: () => Promise<void>;
  onClose: () => void;
}

function formatPeakWindows(pk: [number, number][]): string {
  return pk.map(([a, b]) => `${a}-${b}`).join(', ');
}

function parsePeakWindows(raw: string): [number, number][] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  return trimmed.split(',').map((part) => {
    const pieces = part.trim().split('-').map((v) => Number(v.trim()));
    if (pieces.length !== 2 || Number.isNaN(pieces[0]) || Number.isNaN(pieces[1])) {
      throw new Error('PK_PAIR: Peak windows must look like "9-12, 18-22"');
    }
    return [pieces[0], pieces[1]] as [number, number];
  });
}

export function SiteConfigModal({
  config,
  todGatingEnabled,
  onSave,
  onReset,
  onClose,
}: SiteConfigModalProps) {
  const [cap, setCap] = useState(String(config.cap));
  const [res, setRes] = useState(String(config.res));
  const [ph, setPh] = useState(String(config.ph));
  const [pf, setPf] = useState(String(config.pf));
  const [eRate, setERate] = useState(String(config.e));
  const [wRate, setWRate] = useState(String(config.w));
  const [dRate, setDRate] = useState(String(config.d));
  const [todOp, setTodOp] = useState(String(config.tod.op));
  const [todPk, setTodPk] = useState(String(config.tod.pk));
  const [pkText, setPkText] = useState(formatPeakWindows(config.pk));
  const [todGating, setTodGating] = useState(todGatingEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const flatKvah = (Number(eRate) || 0) + (Number(wRate) || 0);
  const safePf = Math.max(0.1, Number(pf) || 0.8);
  const previewOpRate = (flatKvah / safePf) * (Number(todOp) || 0.9);
  const previewPkRate = (flatKvah / safePf) * (Number(todPk) || 1.2);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const pk = parsePeakWindows(pkText);
      await onSave({
        cap: Number(cap),
        res: Number(res),
        ph: Number(ph),
        pf: Number(pf),
        e: Number(eRate),
        w: Number(wRate),
        d: Number(dRate),
        pk,
        tod: { op: Number(todOp), pk: Number(todPk) },
        todGatingEnabled: todGating,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid site configuration.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetDefaults = async () => {
    setBusy(true);
    setError(null);
    try {
      await onReset();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Site ceilings and MSEDCL HT VI ToD configuration"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#9312ff]/40 bg-[#0c0a13] shadow-[0_24px_80px_-20px_rgba(147,18,255,0.45)]">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Settings2 className="h-5 w-5 text-[#c084fc]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#f7f7f8]">
                Site Ceilings &amp; MSEDCL HT VI ToD Config
              </h2>
              <p className="text-xs text-[#8b8988]">
                Enforced by backend <code>site.cfg()</code> &amp; <code>tod.js</code> — reserve stays below cap, peak windows non-overlapping.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close site config modal"
            className="rounded-lg border border-white/10 p-1.5 text-[#8b8988] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#a1a0a5]">Ceiling (kW)</span>
              <input
                type="number"
                step="0.5"
                value={cap}
                onChange={(e) => setCap(e.target.value)}
                className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#a1a0a5]">Reserve (kW)</span>
              <input
                type="number"
                step="0.5"
                value={res}
                onChange={(e) => setRes(e.target.value)}
                className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#a1a0a5]">Phase Max (kW)</span>
              <input
                type="number"
                step="0.5"
                value={ph}
                onChange={(e) => setPh(e.target.value)}
                className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#a1a0a5]">Power Factor</span>
              <input
                type="number"
                step="0.05"
                value={pf}
                onChange={(e) => setPf(e.target.value)}
                className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#a1a0a5]">Energy (₹/kVAh)</span>
              <input
                type="number"
                step="0.01"
                value={eRate}
                onChange={(e) => setERate(e.target.value)}
                className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#a1a0a5]">Wheeling (₹/kVAh)</span>
              <input
                type="number"
                step="0.01"
                value={wRate}
                onChange={(e) => setWRate(e.target.value)}
                className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#a1a0a5]">Demand (₹/kVA)</span>
              <input
                type="number"
                step="5"
                value={dRate}
                onChange={(e) => setDRate(e.target.value)}
                className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              />
            </label>
            <div className="flex flex-col gap-1 text-xs">
              <span className="text-[#a1a0a5]">ToD Mult (op / pk)</span>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  step="0.05"
                  value={todOp}
                  onChange={(e) => setTodOp(e.target.value)}
                  aria-label="Off-peak multiplier"
                  className="rounded-xl border border-white/15 bg-black/75 px-2.5 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
                />
                <input
                  type="number"
                  step="0.05"
                  value={todPk}
                  onChange={(e) => setTodPk(e.target.value)}
                  aria-label="Peak multiplier"
                  className="rounded-xl border border-white/15 bg-black/75 px-2.5 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
                />
              </div>
            </div>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#a1a0a5]">
              Peak Hour Windows (24h clock ranges, e.g. <code>9-12, 18-22</code> or blank for all off-peak)
            </span>
            <input
              type="text"
              value={pkText}
              onChange={(e) => setPkText(e.target.value)}
              placeholder="9-12, 18-22"
              className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={todGating}
                onChange={(e) => setTodGating(e.target.checked)}
                className="h-4 w-4 accent-[#9312ff]"
              />
              <span className="text-[#e4e4e7]">
                Defer flexible EVs during Peak ToD hours (<code>tod.must()</code> gating)
              </span>
            </div>
            <span className="font-mono text-[#c084fc]">
              OP ₹{previewOpRate.toFixed(2)} · PK ₹{previewPkRate.toFixed(2)}/kWh
            </span>
          </label>

          {error && (
            <div role="alert" className="rounded-xl border border-[#f03b2a]/40 bg-[#f03b2a]/15 px-3 py-2 font-mono text-xs text-[#fca5a5]">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleResetDefaults}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-medium text-[#a1a0a5] hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Day Defaults
            </button>

            <div className="flex items-center gap-2">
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
                className="rounded-xl bg-gradient-to-r from-[#a020ff] to-[#7a1cf8] px-4 py-2 text-xs font-semibold text-white transition-all hover:brightness-110 disabled:opacity-50"
              >
                {busy ? 'Applying...' : 'Apply Site Config'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
