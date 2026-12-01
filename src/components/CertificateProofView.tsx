import { useEffect, useState } from 'react';
import { BookmarkCheck, BookmarkPlus, CalendarClock, CheckCircle2, Copy, RotateCcw, ShieldAlert, ShieldCheck, Wrench } from 'lucide-react';
import { verifyCertificate } from '../engine/allocator';
import type { CertificatePayload, DayAudit } from '../engine/types';
import type { CloudCertificateSummary } from '../lib/firestoreGarage';
import { DayAuditPanel } from './DayAuditPanel';

interface CertificateProofViewProps {
  certificate: CertificatePayload;
  availableCertIds: string[];
  dayAudit: DayAudit | null;
  onSelectCertId: (id: string) => Promise<void>;
  canSaveToCloud?: boolean;
  cloudCertificates?: CloudCertificateSummary[];
  onSaveToCloud?: (cert: CertificatePayload) => Promise<boolean>;
}

interface VerificationState {
  valid: boolean;
  inputDigestMatch: boolean;
  outputDigestMatch: boolean;
  arithmeticValid: boolean;
  constraintsPassed: boolean;
}

export function CertificateProofView({
  certificate,
  availableCertIds,
  dayAudit,
  onSelectCertId,
  canSaveToCloud = false,
  cloudCertificates = [],
  onSaveToCloud,
}: CertificateProofViewProps) {
  const [proofScope, setProofScope] = useState<'tick' | 'day'>('tick');
  const [savingProof, setSavingProof] = useState(false);
  const [editedOutputs, setEditedOutputs] = useState(certificate.outputsCanonical);
  const [tampered, setTampered] = useState(false);
  const [verifyState, setVerifyState] = useState<VerificationState>({
    valid: certificate.verified,
    inputDigestMatch: true,
    outputDigestMatch: true,
    arithmeticValid: true,
    constraintsPassed: certificate.constraints.every((c) => c.passed),
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setEditedOutputs(certificate.outputsCanonical);
    setTampered(false);
    verifyCertificate(certificate).then(setVerifyState);
  }, [certificate]);

  const runVerification = async (nextOutputs: string) => {
    const candidate: CertificatePayload = {
      ...certificate,
      outputsCanonical: nextOutputs,
    };
    const res = await verifyCertificate(candidate);
    setVerifyState(res);
    setTampered(nextOutputs !== certificate.outputsCanonical);
  };

  const handleTamper = async () => {
    const tweaked = editedOutputs.includes('"allocatedEvKw":')
      ? editedOutputs.replace(/"allocatedEvKw":[0-9.]+/, '"allocatedEvKw":99.9')
      : `${editedOutputs} `;
    setEditedOutputs(tweaked);
    await runVerification(tweaked);
  };

  const handleRestore = async () => {
    setEditedOutputs(certificate.outputsCanonical);
    await runVerification(certificate.outputsCanonical);
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const { arithmetic } = certificate;

  return (
    <div className="flex flex-col gap-6">
      {dayAudit && (
        <div role="tablist" aria-label="Proof certificate scope" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={proofScope === 'tick'}
            onClick={() => setProofScope('tick')}
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              proofScope === 'tick'
                ? 'border-[#a020ff]/60 bg-[#9312ff] text-white'
                : 'border-white/10 bg-white/[0.03] text-[#a1a0a5] hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            15-min Tick Certificate ({certificate.id})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={proofScope === 'day'}
            onClick={() => setProofScope('day')}
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              proofScope === 'day'
                ? 'border-[#a020ff]/60 bg-[#9312ff] text-white'
                : 'border-white/10 bg-white/[0.03] text-[#a1a0a5] hover:text-white'
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            24h Day Audit (96 intervals · Rohan Baseline)
          </button>
        </div>
      )}

      {proofScope === 'day' && dayAudit ? (
        <DayAuditPanel audit={dayAudit} />
      ) : (
        <>
      {/* Header & Cert Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-xs text-[#c084fc]">
            Cryptographic Tick Proof · {certificate.timeLabel}
          </span>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#f7f7f8]">
            Certificate {certificate.id}
          </h2>
          <p className="text-xs text-[#8b8988]">
            Canonical SHA-256 input &amp; output digests. Change any number below to verify tamper detection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {availableCertIds.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="cert-select" className="text-xs text-[#8b8988]">
                Tick Cert:
              </label>
              <select
                id="cert-select"
                value={certificate.id}
                onChange={(e) => onSelectCertId(e.target.value)}
                className="rounded-xl border border-white/15 bg-black/80 px-3 py-2 font-mono text-xs text-[#f7f7f8] outline-none focus:border-[#a020ff]"
              >
                {[...availableCertIds].reverse().map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>
          )}

          {canSaveToCloud && onSaveToCloud && (
            <button
              type="button"
              disabled={savingProof || cloudCertificates.some((c) => c.id === certificate.id)}
              onClick={async () => {
                setSavingProof(true);
                try {
                  await onSaveToCloud(certificate);
                } finally {
                  setSavingProof(false);
                }
              }}
              className="flex items-center gap-1.5 rounded-xl border border-[#a020ff]/40 bg-[#9312ff]/15 px-3.5 py-2 text-xs font-semibold text-[#e9d5ff] transition-colors hover:bg-[#9312ff]/25 disabled:opacity-60"
            >
              {cloudCertificates.some((c) => c.id === certificate.id) ? (
                <>
                  <BookmarkCheck className="h-3.5 w-3.5 text-[#45b558]" />
                  Saved
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5 text-[#c084fc]" />
                  {savingProof ? 'Saving...' : 'Save Proof'}
                </>
              )}
            </button>
          )}

          <div
            data-testid="cert-verification-badge"
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              verifyState.valid
                ? 'border-[#45b558]/40 bg-[#45b558]/15 text-[#86efac]'
                : 'border-[#f03b2a]/50 bg-[#f03b2a]/15 text-[#fca5a5]'
            }`}
          >
            {verifyState.valid ? (
              <>
                <ShieldCheck className="h-4 w-4 text-[#45b558]" />
                <span>Verified SHA-256 Proof</span>
              </>
            ) : (
              <>
                <ShieldAlert className="h-4 w-4 text-[#f03b2a]" />
                <span>Verification Failed — Digest Mismatch</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Row 1: Arithmetic Proof + Checked Constraints */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Arithmetic Card */}
        <div className="rounded-2xl border border-white/10 bg-[#0c0a12]/95 p-5 lg:col-span-5">
          <h3 className="font-display text-base font-bold text-[#f7f7f8]">Capacity Arithmetic</h3>
          <p className="mt-0.5 text-xs text-[#8b8988]">
            Sanctioned limit minus non-EV building demand and safety reserve
          </p>

          <div className="mt-4 flex flex-col gap-2.5 font-mono text-sm">
            <div className="flex items-center justify-between text-[#f7f7f8]">
              <span>Sanctioned Site Limit</span>
              <span className="tabular-nums">{arithmetic.siteLimitKw.toFixed(2)} kW</span>
            </div>
            <div className="flex items-center justify-between text-[#a1a0a5]">
              <span>− Non-EV Building Load</span>
              <span className="tabular-nums">− {arithmetic.nonEvKw.toFixed(2)} kW</span>
            </div>
            <div className="flex items-center justify-between text-[#a1a0a5]">
              <span>− Safety Reserve</span>
              <span className="tabular-nums">− {arithmetic.reserveKw.toFixed(2)} kW</span>
            </div>
            <div className="my-1 border-t border-white/10 pt-2 flex items-center justify-between font-bold text-[#c084fc]">
              <span>= Allocatable EV Budget</span>
              <span className="tabular-nums">{arithmetic.allocatableKw.toFixed(2)} kW</span>
            </div>
            <div className="flex items-center justify-between text-[#f7f7f8]">
              <span>Allocated to EV Garage</span>
              <span className="tabular-nums">{arithmetic.allocatedEvKw.toFixed(2)} kW</span>
            </div>
            <div className="flex items-center justify-between text-[#45b558]">
              <span>Remaining Site Headroom</span>
              <span className="tabular-nums">{arithmetic.postAllocationHeadroomKw.toFixed(2)} kW</span>
            </div>
          </div>
        </div>

        {/* 4 Checked Constraints */}
        <div className="rounded-2xl border border-white/10 bg-[#0c0a12]/95 p-5 lg:col-span-7">
          <h3 className="font-display text-base font-bold text-[#f7f7f8]">Hard Constraints Checked</h3>
          <p className="mt-0.5 text-xs text-[#8b8988]">
            Every constraint is evaluated before sealing the certificate digest
          </p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {certificate.constraints.map((c) => (
              <div
                key={c.key}
                className="flex flex-col justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-[#f7f7f8]">{c.label}</span>
                  <span
                    className={`shrink-0 font-mono text-[11px] font-bold ${
                      c.passed ? 'text-[#45b558]' : 'text-[#f03b2a]'
                    }`}
                  >
                    {c.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-xs text-[#8b8988]">
                  <span>Measured: <strong className="text-[#f7f7f8]">{c.measured}</strong></span>
                  <span>Rule: {c.limit}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Digests & Interactive Judge Tamper Lab */}
      <div className="rounded-2xl border border-[#9312ff]/30 bg-[#0c0a12]/95 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#f7f7f8]">
              SHA-256 Digest Audit &amp; Tamper Check
            </h3>
            <p className="text-xs text-[#8b8988]">
              Poke at any number in the canonical output payload and re-run verification
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTamper}
              className="flex items-center gap-1.5 rounded-xl border border-[#f03b2a]/40 bg-[#f03b2a]/15 px-3.5 py-2 text-xs font-semibold text-[#fca5a5] transition-colors hover:bg-[#f03b2a]/25"
            >
              <Wrench className="h-3.5 w-3.5" />
              Simulate Tamper
            </button>
            {tampered && (
              <button
                type="button"
                onClick={handleRestore}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-[#f7f7f8] transition-colors hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore &amp; Re-verify
              </button>
            )}
            <button
              type="button"
              onClick={() => runVerification(editedOutputs)}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#a020ff] to-[#7a1cf8] px-4 py-2 text-xs font-semibold text-white transition-all hover:brightness-110"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Verify Digest
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-white/[0.08] bg-black/60 p-3">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-[#8b8988]">Input Digest (SHA-256)</span>
              <div className="flex items-center gap-2">
                <span className={verifyState.inputDigestMatch ? 'font-mono text-[#45b558]' : 'font-mono text-[#f03b2a]'}>
                  {verifyState.inputDigestMatch ? 'MATCH' : 'MISMATCH'}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('in', certificate.inputDigest)}
                  aria-label="Copy input digest"
                  className="text-[#8b8988] hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="break-all font-mono text-[11px] text-[#d8b4fe]">
              {copiedKey === 'in' ? 'Copied to clipboard' : certificate.inputDigest}
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-black/60 p-3">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-[#8b8988]">Output Digest (SHA-256)</span>
              <div className="flex items-center gap-2">
                <span className={verifyState.outputDigestMatch ? 'font-mono text-[#45b558]' : 'font-mono text-[#f03b2a]'}>
                  {verifyState.outputDigestMatch ? 'MATCH' : 'MISMATCH'}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('out', certificate.outputDigest)}
                  aria-label="Copy output digest"
                  className="text-[#8b8988] hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="break-all font-mono text-[11px] text-[#d8b4fe]">
              {copiedKey === 'out' ? 'Copied to clipboard' : certificate.outputDigest}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="canonical-output-editor" className="mb-1.5 block text-xs font-medium text-[#a1a0a5]">
            Canonical Output Payload (editable for judge audit)
          </label>
          <textarea
            id="canonical-output-editor"
            rows={4}
            value={editedOutputs}
            onChange={(e) => {
              setEditedOutputs(e.target.value);
              runVerification(e.target.value);
            }}
            className="w-full rounded-xl border border-white/10 bg-black/80 p-3 font-mono text-xs text-[#e4e4e7] outline-none focus:border-[#a020ff]"
          />
        </div>
      </div>

      {canSaveToCloud && cloudCertificates.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#0c0a12]/95 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#f7f7f8]">Saved Account Proofs</h3>
            <span className="font-mono text-xs text-[#c084fc] tabular-nums">
              {cloudCertificates.length} archived
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {cloudCertificates.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 text-xs"
              >
                <div className="flex items-center justify-between font-mono">
                  <span className="font-bold text-[#f7f7f8]">{item.id}</span>
                  <span className="text-[#45b558]">{item.timeLabel}</span>
                </div>
                <div className="flex items-center justify-between text-[#8b8988] tabular-nums">
                  <span>EV: {item.allocatedEvKw.toFixed(1)} kW</span>
                  <span>Headroom: {item.headroomKw.toFixed(1)} kW</span>
                </div>
                <p className="truncate font-mono text-[10px] text-[#a1a0a5]">{item.outputDigest}</p>
              </div>
            ))}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
