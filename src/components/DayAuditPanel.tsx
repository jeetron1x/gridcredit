import { useMemo, useState } from 'react';
import { CheckCircle2, Copy, RotateCcw, ShieldAlert, ShieldCheck, Wrench } from 'lucide-react';
import type { DayAudit, DayCertificate } from '../engine/types';

interface DayAuditPanelProps {
  audit: DayAudit;
}

function ixClock(ix: number): string {
  const m = ix * 15;
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function DayAuditPanel({ audit }: DayAuditPanelProps) {
  const [tamperedCert, setTamperedCert] = useState<DayCertificate | null>(null);
  const [verifyResult, setVerifyResult] = useState<{ ok: boolean; err: string[] } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [copied, setCopied] = useState<'d' | 'o' | null>(null);

  const activeCert = tamperedCert ?? audit.cert;
  const activeVerification = verifyResult ?? audit.verification;
  const { summary } = audit;

  const chartStats = useMemo(() => {
    const ivs = activeCert.o.iv;
    const loads = activeCert.d.load;
    const cap = activeCert.site.cap;
    const usable = Math.max(1, cap - activeCert.site.res);
    const maxKw = Math.max(
      cap + 8,
      ...ivs.map((r, i) => (loads[i] ?? 0) + r.ev),
    );
    return { ivs, loads, cap, usable, maxKw };
  }, [activeCert]);

  const handleTamperDay = async () => {
    setVerifying(true);
    try {
      const clone: DayCertificate = JSON.parse(JSON.stringify(audit.cert));
      if (clone.o.iv[10]) {
        clone.o.iv[10].ev = Math.round((clone.o.iv[10].ev + 5) * 100) / 100;
      }
      setTamperedCert(clone);
      const res = await fetch('/api/day/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clone),
      });
      if (res.ok) {
        setVerifyResult(await res.json());
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleRestore = async () => {
    setVerifying(true);
    try {
      setTamperedCert(null);
      const res = await fetch('/api/day/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(audit.cert),
      });
      if (res.ok) {
        setVerifyResult(await res.json());
      } else {
        setVerifyResult(null);
      }
    } finally {
      setVerifying(false);
    }
  };

  const copyDigest = (which: 'd' | 'o', value: string) => {
    navigator.clipboard?.writeText(value);
    setCopied(which);
    setTimeout(() => setCopied(null), 1400);
  };

  const w = 760;
  const h = 210;
  const pad = { top: 18, right: 16, bottom: 26, left: 38 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const barW = plotW / 96;
  const toY = (kw: number) => pad.top + plotH - (Math.max(0, kw) / chartStats.maxKw) * plotH;

  return (
    <div className="flex flex-col gap-5">
      {/* Header + Backend Verification Status */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-xs text-[#c084fc]">
            24h Deterministic Audit · backend/src/alloc.js + cert.js + rohan.js
          </span>
          <h3 className="font-display text-xl font-bold text-[#f7f7f8]">
            96-Interval Day Certificate (v{activeCert.v})
          </h3>
          <p className="text-xs text-[#8b8988]">
            Canonical JSON SHA-256 verification across all 96 quarter-hour intervals and 20 sessions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTamperDay}
            disabled={verifying}
            className="flex items-center gap-1.5 rounded-xl border border-[#f03b2a]/40 bg-[#f03b2a]/15 px-3.5 py-2 text-xs font-semibold text-[#fca5a5] hover:bg-[#f03b2a]/25 disabled:opacity-50"
          >
            <Wrench className="h-3.5 w-3.5" />
            Tamper iv[10] (+5 kW)
          </button>
          {tamperedCert && (
            <button
              type="button"
              onClick={handleRestore}
              disabled={verifying}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-[#f7f7f8] hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Clean Day
            </button>
          )}
          <div
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-xs font-semibold ${
              activeVerification.ok
                ? 'border-[#45b558]/40 bg-[#45b558]/15 text-[#86efac]'
                : 'border-[#f03b2a]/50 bg-[#f03b2a]/15 text-[#fca5a5]'
            }`}
          >
            {activeVerification.ok ? (
              <>
                <ShieldCheck className="h-4 w-4 text-[#45b558]" />
                <span>cert.check(): PASS</span>
              </>
            ) : (
              <>
                <ShieldAlert className="h-4 w-4 text-[#f03b2a]" />
                <span>FAIL [{activeVerification.err.join(', ')}]</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 4 Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
          <span className="text-xs text-[#8b8988]">Total 24h Demand</span>
          <div className="mt-1 font-mono text-lg font-bold text-[#f7f7f8] tabular-nums">
            {summary.totalDemandKwh.toFixed(1)} kWh
          </div>
          <span className="text-[11px] text-[#a1a0a5]">
            Served {summary.servedKwh.toFixed(1)} · Unmet {summary.unmetKwh.toFixed(1)}
          </span>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
          <span className="text-xs text-[#8b8988]">Coordinated Peak</span>
          <div className="mt-1 font-mono text-lg font-bold text-[#c084fc] tabular-nums">
            {summary.coordinatedPeakKw.toFixed(1)} kW
          </div>
          <span className="text-[11px] text-[#8b8988]">
            vs {summary.uncontrolledPeakKw.toFixed(1)} kW uncontrolled
          </span>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
          <span className="text-xs text-[#8b8988]">Monthly Demand Savings</span>
          <div className="mt-1 font-mono text-lg font-bold text-[#45b558] tabular-nums">
            ₹{summary.demandSavingsInr.toFixed(0)}/mo
          </div>
          <span className="text-[11px] text-[#86efac]">
            MSEDCL HT VI @ ₹{activeCert.site.d}/kVA
          </span>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
          <span className="text-xs text-[#8b8988]">24h ToD Energy Bill</span>
          <div className="mt-1 font-mono text-lg font-bold text-[#f7f7f8] tabular-nums">
            ₹{summary.energyBillInr.toFixed(0)}
          </div>
          <span className="text-[11px] text-[#a1a0a5]">
            {activeCert.o.emg.length} emergency events
          </span>
        </div>
      </div>

      {/* 96-interval 24-hour chart */}
      <div className="rounded-2xl border border-white/10 bg-[#07060b] p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#f7f7f8]">96-Interval Load Profile (00:00 – 23:45 IST)</span>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#a1a0a5]">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-xs bg-[#475569]" /> Base Load
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-xs bg-[#9312ff]" /> EV Allocated
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-xs bg-[#f59e0b]/40" /> Peak ToD
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-xs bg-[#f03b2a]/40" /> Emergency Cut
            </span>
          </div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="h-[190px] w-full">
          {chartStats.ivs.map((iv, i) => {
            const x = pad.left + i * barW;
            const load = chartStats.loads[i] ?? 0;
            const total = load + iv.ev;
            const loadY = toY(load);
            const totalY = toY(total);
            return (
              <g key={iv.ix}>
                {iv.reg === 'pk' && (
                  <rect
                    x={x}
                    y={pad.top}
                    width={Math.max(1, barW)}
                    height={plotH}
                    fill="rgba(245, 158, 11, 0.08)"
                  />
                )}
                {iv.off && (
                  <rect
                    x={x}
                    y={pad.top}
                    width={Math.max(1, barW)}
                    height={plotH}
                    fill="rgba(240, 59, 42, 0.14)"
                  />
                )}
                <rect
                  x={x + 0.5}
                  y={totalY}
                  width={Math.max(1.5, barW - 1)}
                  height={Math.max(0, loadY - totalY)}
                  fill="#9312ff"
                />
                <rect
                  x={x + 0.5}
                  y={loadY}
                  width={Math.max(1.5, barW - 1)}
                  height={Math.max(0, pad.top + plotH - loadY)}
                  fill="#475569"
                />
              </g>
            );
          })}
          {/* Usable Ceiling (cap - res) */}
          <line
            x1={pad.left}
            y1={toY(chartStats.usable)}
            x2={w - pad.right}
            y2={toY(chartStats.usable)}
            stroke="#45b558"
            strokeDasharray="4 4"
            strokeWidth={1.3}
          />
          {/* Hard Site Limit */}
          <line
            x1={pad.left}
            y1={toY(chartStats.cap)}
            x2={w - pad.right}
            y2={toY(chartStats.cap)}
            stroke="#f03b2a"
            strokeDasharray="4 4"
            strokeWidth={1.3}
          />
          {[0, 24, 48, 72, 95].map((ix) => (
            <text
              key={ix}
              x={pad.left + ix * barW}
              y={h - 6}
              textAnchor="middle"
              className="fill-[#8b8988] text-[10px]"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {ixClock(ix)}
            </text>
          ))}
        </svg>
      </div>

      {/* Canonical SHA-256 Digests */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/60 p-3">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-[#8b8988]">Day Input Digest `h.d` (SHA-256)</span>
            <button
              type="button"
              onClick={() => copyDigest('d', activeCert.h.d)}
              className="flex items-center gap-1 text-[#c084fc] hover:text-white"
            >
              {copied === 'd' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === 'd' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="break-all font-mono text-[11px] text-[#d8b4fe]">{activeCert.h.d}</p>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/60 p-3">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-[#8b8988]">Day Output Digest `h.o` (SHA-256)</span>
            <button
              type="button"
              onClick={() => copyDigest('o', activeCert.h.o)}
              className="flex items-center gap-1 text-[#c084fc] hover:text-white"
            >
              {copied === 'o' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === 'o' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="break-all font-mono text-[11px] text-[#d8b4fe]">{activeCert.h.o}</p>
        </div>
      </div>

      {/* 20-Session Day Audit Table */}
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0c0a12]/95">
        <table className="w-full text-left font-mono text-xs">
          <thead className="border-b border-white/10 bg-white/[0.03] text-[#8b8988]">
            <tr>
              <th className="px-3.5 py-2.5">Session</th>
              <th className="px-3.5 py-2.5">Window</th>
              <th className="px-3.5 py-2.5">Rate</th>
              <th className="px-3.5 py-2.5">Need</th>
              <th className="px-3.5 py-2.5">Delivered</th>
              <th className="px-3.5 py-2.5">Unmet</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {activeCert.o.ses.map((s) => (
              <tr key={s.id} className={s.miss > 0 ? 'bg-[#f03b2a]/10 text-[#fecaca]' : 'text-[#e4e4e7]'}>
                <td className="px-3.5 py-2 font-semibold">{s.id}</td>
                <td className="px-3.5 py-2 text-[#a1a0a5]">
                  {ixClock(s.st)} → {ixClock(s.dl)}
                </td>
                <td className="px-3.5 py-2">{s.kw.toFixed(1)} kW</td>
                <td className="px-3.5 py-2">{s.kwh.toFixed(2)} kWh</td>
                <td className="px-3.5 py-2 text-[#45b558]">{s.got.toFixed(2)} kWh</td>
                <td className={`px-3.5 py-2 ${s.miss > 0 ? 'font-bold text-[#f03b2a]' : 'text-[#8b8988]'}`}>
                  {s.miss.toFixed(2)} kWh
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
