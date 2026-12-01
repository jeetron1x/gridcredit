import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  FastForward,
  LogIn,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { BackgroundStage } from './components/BackgroundStage';
import { CertificateProofView } from './components/CertificateProofView';
import { EmergencyProtocolModal } from './components/EmergencyProtocolModal';
import { useFirebase } from './components/FirebaseContext';
import { GarageManager } from './components/GarageManager';
import { LoadChart } from './components/LoadChart';
import { PhaseBalancePanel } from './components/PhaseBalancePanel';
import { SignInModal } from './components/SignInModal';
import { SiteConfigModal } from './components/SiteConfigModal';
import BlurText from './components/reactbits/BlurText';
import ClickSpark from './components/reactbits/ClickSpark';
import CountUp from './components/reactbits/CountUp';
import SpotlightCard from './components/reactbits/SpotlightCard';
import type {
  CertificatePayload,
  DayAudit,
  EmergencyKind,
  GridStateResponse,
  SiteConfigDto,
} from './engine/types';

type ActiveScreen = 'live' | 'proof';

export default function App() {
  const [state, setState] = useState<GridStateResponse | null>(null);
  const [dayAudit, setDayAudit] = useState<DayAudit | null>(null);
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('live');
  const [selectedCert, setSelectedCert] = useState<CertificatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const replayTimerRef = useRef<number | null>(null);
  const meterSeqRef = useRef(1);
  const syncedUidRef = useRef<string | null>(null);

  const {
    user,
    activeIdentity,
    signingIn,
    authError,
    cloudVehicles,
    cloudCertificates,
    signInWithGoogle,
    signInOperator,
    signOutUser,
    clearAuthError,
    syncSeedGarage,
    persistAddedVehicle,
    persistUpdatedVehicle,
    persistRemovedVehicle,
    persistCertificate,
  } = useFirebase();

  const refreshDayAudit = useCallback(async () => {
    try {
      const res = await fetch('/api/day');
      if (res.ok) {
        const audit: DayAudit = await res.json();
        setDayAudit(audit);
      }
    } catch {
      // Non-fatal background audit refresh
    }
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: GridStateResponse = await res.json();
      setState(data);
      setSelectedCert((prev) => (prev && prev.id === data.lastCert.id ? data.lastCert : prev ?? data.lastCert));
      setErrorBanner(null);
    } catch (err) {
      setErrorBanner('Reconnecting to GridCredit controller — showing last cached snapshot.');
      console.warn('State poll error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchState();
    void refreshDayAudit();
  }, [fetchState, refreshDayAudit]);

  useEffect(() => {
    if (!user) {
      syncedUidRef.current = null;
      return;
    }
    if (cloudVehicles === null || !state) return;
    if (syncedUidRef.current === user.uid) return;

    syncedUidRef.current = user.uid;
    if (cloudVehicles.length === 0) {
      void syncSeedGarage(state.garage).catch((err) => {
        console.warn('Initial garage seed skipped:', err);
      });
    } else {
      void fetch('/api/garage/replace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vehicles: cloudVehicles }),
      })
        .then((res) => (res.ok ? (res.json() as Promise<GridStateResponse>) : null))
        .then((next) => {
          if (next) {
            setState(next);
            setSelectedCert(next.lastCert);
          }
        })
        .catch((err) => {
          console.warn('Garage replace sync failed:', err);
        });
    }
  }, [user, cloudVehicles, state, syncSeedGarage]);

  // Periodic background meter pulse (every 4s) & state sync
  useEffect(() => {
    const interval = window.setInterval(async () => {
      try {
        await fetch('/api/metering', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device_id: 'pzem-garage-main',
            seq: meterSeqRef.current++,
            samples: [{}],
          }),
        });
      } catch {
        // Ignore transient meter hiccups
      }
    }, 4000);
    return () => window.clearInterval(interval);
  }, []);

  const applyNextState = useCallback(
    (next: GridStateResponse) => {
      setState(next);
      setSelectedCert(next.lastCert);
      setErrorBanner(null);
      void refreshDayAudit();
    },
    [refreshDayAudit],
  );

  const handleTick = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/tick', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: GridStateResponse = await res.json();
      applyNextState(data);
    } catch {
      setErrorBanner('Unable to advance tick right now. Retrying connection...');
    } finally {
      setBusy(false);
    }
  }, [applyNextState]);

  const handleReset = useCallback(async () => {
    if (replayTimerRef.current) {
      window.clearInterval(replayTimerRef.current);
      replayTimerRef.current = null;
      setReplaying(false);
    }
    setBusy(true);
    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: GridStateResponse = await res.json();
      applyNextState(data);
    } catch {
      setErrorBanner('Unable to reset site controller right now.');
    } finally {
      setBusy(false);
    }
  }, [applyNextState]);

  const toggleReplay = useCallback(() => {
    if (replaying) {
      if (replayTimerRef.current) window.clearInterval(replayTimerRef.current);
      replayTimerRef.current = null;
      setReplaying(false);
      return;
    }
    setReplaying(true);
    let steps = 0;
    replayTimerRef.current = window.setInterval(async () => {
      steps += 1;
      await handleTick();
      if (steps >= 10) {
        if (replayTimerRef.current) window.clearInterval(replayTimerRef.current);
        replayTimerRef.current = null;
        setReplaying(false);
      }
    }, 650);
  }, [replaying, handleTick]);

  useEffect(() => {
    return () => {
      if (replayTimerRef.current) window.clearInterval(replayTimerRef.current);
    };
  }, []);

  const handleAddVehicle = async (payload: {
    modelQuery: string;
    plate?: string;
    needKwh?: number;
    deadlineOffsetTicks?: number;
    maxAcKwOverride?: number;
  }) => {
    const res = await fetch('/api/garage/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const json = (await res.json()) as { added?: { id?: string }; state: GridStateResponse };
      applyNextState(json.state);
      if (user && json.added) {
        void persistAddedVehicle(json.added as Parameters<typeof persistAddedVehicle>[0]).catch((err) => {
          setErrorBanner('Saved locally, but cloud sync could not complete.');
          console.warn('Cloud add vehicle error:', err);
        });
      }
      return json.added?.id ?? null;
    }
    return null;
  };

  const handleRemoveVehicle = async (vehicleId: string) => {
    const res = await fetch(`/api/garage/${encodeURIComponent(vehicleId)}`, { method: 'DELETE' });
    if (res.ok) {
      const next: GridStateResponse = await res.json();
      applyNextState(next);
      if (user) {
        void persistRemovedVehicle(vehicleId).catch((err) => {
          setErrorBanner('Removed locally, but cloud sync could not complete.');
          console.warn('Cloud remove vehicle error:', err);
        });
      }
    }
  };

  const handleUpdateVehicle = async (
    vehicleId: string,
    payload: { pluggedIn?: boolean; needKwh?: number; deadlineOffsetTicks?: number },
  ) => {
    const res = await fetch(`/api/garage/${encodeURIComponent(vehicleId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const next: GridStateResponse = await res.json();
      applyNextState(next);
      const updatedVeh = next.garage.find((v) => v.id === vehicleId);
      if (user && updatedVeh) {
        void persistUpdatedVehicle(vehicleId, {
          pluggedIn: updatedVeh.pluggedIn,
          needKwh: updatedVeh.needKwh,
          deadlineTick: updatedVeh.deadlineTick,
          deadlineLabel: updatedVeh.deadlineLabel,
        }).catch((err) => {
          setErrorBanner('Updated locally, but cloud sync could not complete.');
          console.warn('Cloud update vehicle error:', err);
        });
      }
    }
  };

  const handleRiseEmergency = async (payload: { kind: EmergencyKind; by: string; why: string }) => {
    const res = await fetch('/api/emergency/rise', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as GridStateResponse & { message?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.message || data.error || `HTTP ${res.status}`);
    }
    applyNextState(data);
  };

  const handleStopEmergency = async (payload: {
    kind: EmergencyKind;
    by: string;
    why: string;
    operatorAuthorized: boolean;
  }) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (payload.operatorAuthorized) {
      headers['X-Operator-Role'] = 'operator';
    }
    const res = await fetch('/api/emergency/stop', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        kind: payload.kind,
        by: payload.by,
        why: payload.why,
      }),
    });
    const data = (await res.json()) as GridStateResponse & { message?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.message || data.error || `HTTP ${res.status}`);
    }
    applyNextState(data);
  };

  const handleUpdateConfig = async (
    nextCfg: Partial<SiteConfigDto> & { todGatingEnabled?: boolean },
  ) => {
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextCfg),
    });
    const data = (await res.json()) as GridStateResponse & { message?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.message || data.error || `HTTP ${res.status}`);
    }
    applyNextState(data);
  };

  const handleSelectCertId = async (certId: string) => {
    const res = await fetch(`/api/cert/${encodeURIComponent(certId)}`);
    if (res.ok) {
      const cert: CertificatePayload = await res.json();
      setSelectedCert(cert);
      setActiveScreen('proof');
    }
  };

  const scrollToSection = (id: string, screen: ActiveScreen = 'live') => {
    setActiveScreen(screen);
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const certIds = state?.history.map((h) => h.certId) ?? [];
  const emergencyLive = state?.emergency.status === 'live';

  return (
    <ClickSpark sparkColor="#c084fc" sparkSize={12} sparkRadius={22} sparkCount={8} duration={420}>
      <div className="relative min-h-screen bg-[#030305] text-[#f7f7f8]">
        <BackgroundStage />

        <div className="relative z-10 mx-auto flex max-w-[1260px] flex-col px-4 pb-16 sm:px-6 lg:px-8">
          {/* Top Navigation Bar */}
          <header className="flex items-center justify-between gap-4 py-5">
            <a
              href="#top"
              className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight text-[#f7f7f8] whitespace-nowrap shrink-0"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#a020ff] to-[#7a1cf8] text-white">
                <Zap className="h-4 w-4" />
              </span>
              GridCredit
            </a>

            <nav aria-label="Primary navigation" className="hidden items-center gap-6 text-sm font-medium text-[#a1a0a5] md:flex">
              <button
                type="button"
                onClick={() => scrollToSection('dashboard-deck', 'live')}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                  activeScreen === 'live' ? 'text-white' : ''
                }`}
              >
                Live Deck
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('garage-section', 'live')}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
              >
                EV Garage
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('dashboard-deck', 'proof')}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                  activeScreen === 'proof' ? 'text-white' : ''
                }`}
              >
                Proof &amp; Cert
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('ledger-strip', 'live')}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
              >
                Tariff Ledger
              </button>
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              {activeIdentity ? (
                <div className="flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] pl-3 pr-1.5 py-1">
                  <span className="max-w-[120px] truncate text-xs font-medium text-[#e9d5ff]">
                    {activeIdentity.displayName}
                  </span>
                  <span className="hidden rounded-full bg-[#9312ff]/25 px-2 py-0.5 font-mono text-[10px] text-[#d8b4fe] sm:inline">
                    {activeIdentity.role}
                  </span>
                  <button
                    type="button"
                    onClick={signOutUser}
                    aria-label="Sign out"
                    className="flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-[#d4d4d8] transition-colors hover:bg-white/15 hover:text-white"
                  >
                    <LogOut className="h-3 w-3" />
                    Sign Out
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    clearAuthError();
                    setSignInModalOpen(true);
                  }}
                  disabled={signingIn}
                  className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-[#f7f7f8] whitespace-nowrap shrink-0 transition-colors hover:border-[#a020ff]/60 hover:bg-white/10 disabled:opacity-50"
                >
                  <LogIn className="h-3.5 w-3.5 text-[#c084fc]" />
                  {signingIn ? 'Signing In...' : 'Sign In'}
                </button>
              )}

              <button
                type="button"
                onClick={handleTick}
                disabled={busy || !state}
                className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#a020ff] to-[#7a1cf8] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-all hover:brightness-110 disabled:opacity-50"
              >
                <FastForward className="h-3.5 w-3.5" />
                Advance 15m Tick
              </button>
            </div>
          </header>

          {/* Hero Section */}
          <section id="top" className="mx-auto flex max-w-3xl flex-col items-center pt-2 pb-6 text-center sm:pt-4 sm:pb-7">
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#f7f7f8] sm:text-5xl [text-wrap:balance]">
              <span className="bg-gradient-to-r from-[#d8b4fe] via-[#a020ff] to-[#7a1cf8] bg-clip-text text-transparent">
                GridCredit
              </span>{' '}
              <BlurText
                text="Allocate Every Kilowatt, Prove Every Watt."
                delay={65}
                animateBy="words"
                direction="bottom"
                className="inline-flex flex-wrap justify-center"
              />
            </h1>

            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#a1a0a5] sm:text-[15px]">
              Share a fixed {(state?.site.limitKw ?? 45).toFixed(1)} kW garage feed across your Tesla Model S Plaid, Tata Curvv.ev, Rimac Nevera, and society fleet — with MSEDCL HT VI ToD gating, emergency latch protection, and SHA-256 certificates at every 15-minute tick.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleTick}
                disabled={busy || !state}
                className="flex items-center gap-2 rounded-full bg-gradient-to-r from-[#a020ff] to-[#7a1cf8] px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition-all hover:brightness-110 disabled:opacity-50"
              >
                <FastForward className="h-4 w-4" />
                Advance 15m Tick
              </button>

              <button
                type="button"
                onClick={toggleReplay}
                disabled={!state}
                className="flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-5 py-2.5 text-sm font-semibold text-[#f7f7f8] whitespace-nowrap transition-colors hover:border-[#a020ff]/60 hover:bg-white/[0.09]"
              >
                {replaying ? <Pause className="h-4 w-4 text-[#c084fc]" /> : <Play className="h-4 w-4 text-[#c084fc]" />}
                {replaying ? 'Pause Replay' : 'Replay Evening (10x)'}
              </button>

              <button
                type="button"
                onClick={handleReset}
                disabled={busy}
                aria-label="Reset evening simulation"
                className="flex items-center gap-1.5 rounded-full border border-white/10 bg-transparent px-4 py-2.5 text-sm font-medium text-[#8b8988] whitespace-nowrap transition-colors hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </button>
            </div>
          </section>

          {/* Main Dashboard Panel */}
          <main
            id="dashboard-deck"
            className="relative overflow-hidden rounded-2xl border border-[#9312ff]/35 bg-[#09080f]/95 shadow-[0_30px_90px_-30px_rgba(147,18,255,0.35)]"
          >
            <div aria-hidden="true" className="violet-horizon-line h-[2px] w-full" />

            {/* Dashboard Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:px-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <div role="tablist" aria-label="GridCredit workspace screens" className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/50 p-1">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeScreen === 'live'}
                    onClick={() => setActiveScreen('live')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
                      activeScreen === 'live'
                        ? 'bg-[#9312ff] text-white'
                        : 'text-[#8b8988] hover:text-[#f7f7f8]'
                    }`}
                  >
                    Live Control Deck
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeScreen === 'proof'}
                    onClick={() => setActiveScreen('proof')}
                    className={`flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
                      activeScreen === 'proof'
                        ? 'bg-[#9312ff] text-white'
                        : 'text-[#8b8988] hover:text-[#f7f7f8]'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Proof &amp; Certificate
                  </button>
                </div>

                {state?.regime && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold ${
                      state.regime.code === 'pk'
                        ? 'border-amber-400/30 bg-amber-500/10 text-amber-300'
                        : 'border-[#45b558]/35 bg-[#45b558]/10 text-[#86efac]'
                    }`}
                  >
                    {state.regime.code === 'pk' ? 'Peak ToD' : 'Off-Peak ToD'} · ₹
                    {state.regime.rateInr.toFixed(2)}/kWh
                    {state.regime.deferredCount > 0 && (
                      <span className="text-[#d8b4fe]">· {state.regime.deferredCount} deferred</span>
                    )}
                  </span>
                )}
              </div>

              {state && (
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#a1a0a5]">
                  <span className="hidden sm:inline">{state.site.name}</span>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span className="font-mono text-[#f7f7f8]">
                    Tick #{state.tickIndex} ({state.timeLabel})
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectCertId(state.lastCertId)}
                    className="font-mono font-semibold text-[#c084fc] hover:underline"
                  >
                    {state.lastCertId} ✓
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfigModalOpen(true)}
                    className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-[#e4e4e7] transition-colors hover:border-[#a020ff]/60 hover:text-white"
                  >
                    <Settings2 className="h-3.5 w-3.5 text-[#c084fc]" />
                    Site &amp; ToD
                  </button>

                  <button
                    type="button"
                    onClick={() => setEmergencyModalOpen(true)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      emergencyLive
                        ? 'border-[#f03b2a]/60 bg-[#f03b2a]/20 text-[#fca5a5] hover:bg-[#f03b2a]/30'
                        : 'border-[#f03b2a]/35 bg-[#f03b2a]/10 text-[#fca5a5] hover:bg-[#f03b2a]/20'
                    }`}
                  >
                    {emergencyLive ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-[#f03b2a]" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 text-[#f03b2a]" />
                    )}
                    {emergencyLive ? 'Emergency Latched' : 'Emergency Stop'}
                  </button>
                </div>
              )}
            </div>

            {emergencyLive && state && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f03b2a]/40 bg-[#f03b2a]/15 px-6 py-2.5 text-xs text-[#fecaca]"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#f03b2a]" />
                  <span>
                    <strong>Emergency stop latched</strong> — EV charging cut to 0.0 kW at interval{' '}
                    {state.emergency.at} (
                    {state.emergency.events[state.emergency.events.length - 1]?.kind ?? 'fault'}:{' '}
                    {state.emergency.events[state.emergency.events.length - 1]?.why ?? 'active'}). No auto-expiry.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEmergencyModalOpen(true)}
                  className="rounded-lg bg-[#f03b2a] px-3 py-1 font-semibold text-white hover:brightness-110"
                >
                  Operator Clear
                </button>
              </div>
            )}

            {(errorBanner || authError) && (
              <div role="alert" className="border-b border-[#f03b2a]/30 bg-[#f03b2a]/10 px-6 py-2 text-xs text-[#fca5a5]">
                {errorBanner || authError}
              </div>
            )}

            {/* Loading Skeleton or Active Content */}
            {loading && !state ? (
              <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl bg-white/[0.04]" />
                ))}
              </div>
            ) : state ? (
              <div className="flex flex-col gap-6 p-4 sm:p-6">
                {/* 4-Card KPI & Uncontrolled vs Coordinated Ledger Strip */}
                <section id="ledger-strip" aria-label="Site capacity and tariff ledger" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <SpotlightCard
                    className="!rounded-2xl !border !border-white/[0.08] !bg-[#0f0d18] !p-4"
                    spotlightColor="#a020ff"
                    intensity={0.2}
                    borderGlow={0.45}
                  >
                    <span className="text-xs text-[#8b8988]">Remaining Headroom</span>
                    <div className="mt-1 flex items-baseline gap-1.5 font-mono text-2xl font-bold text-[#f7f7f8] tabular-nums">
                      <CountUp to={state.site.headroomKw} decimals={1} duration={0.6} />
                      <span className="text-sm font-medium text-[#8b8988]">kW</span>
                    </div>
                    <p className="mt-1 text-xs text-[#45b558]">
                      Allocatable now: {state.site.allocatableKw.toFixed(1)} kW (res {state.site.reserveKw.toFixed(1)})
                    </p>
                  </SpotlightCard>

                  <SpotlightCard
                    className="!rounded-2xl !border !border-white/[0.08] !bg-[#0f0d18] !p-4"
                    spotlightColor="#a020ff"
                    intensity={0.2}
                    borderGlow={0.45}
                  >
                    <span className="text-xs text-[#8b8988]">EV Energy Served</span>
                    <div className="mt-1 flex items-baseline gap-1.5 font-mono text-2xl font-bold text-[#f7f7f8] tabular-nums">
                      <CountUp to={state.ledger.servedKwh} decimals={1} duration={0.6} />
                      <span className="text-sm font-medium text-[#8b8988]">kWh</span>
                    </div>
                    <p className="mt-1 text-xs text-[#a1a0a5]">
                      Current EV draw: {state.site.evLoadKw.toFixed(1)} kW
                    </p>
                  </SpotlightCard>

                  <SpotlightCard
                    className="!rounded-2xl !border !border-white/[0.08] !bg-[#0f0d18] !p-4"
                    spotlightColor="#f03b2a"
                    intensity={0.18}
                    borderGlow={0.4}
                  >
                    <span className="text-xs text-[#8b8988]">Coordinated vs Uncontrolled</span>
                    <div className="mt-1 flex items-baseline gap-2 font-mono text-2xl font-bold text-[#f7f7f8] tabular-nums">
                      <span>₹<CountUp to={state.ledger.coordinatedInr} decimals={0} duration={0.6} /></span>
                      <span className="text-sm font-medium text-[#f03b2a] line-through">
                        ₹{state.ledger.uncontrolledInr.toFixed(0)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#fca5a5]">
                      Uncontrolled peak: {state.site.uncontrolledTotalKw.toFixed(1)} kW
                    </p>
                  </SpotlightCard>

                  <SpotlightCard
                    className="!rounded-2xl !border !border-[#45b558]/25 !bg-[#0f0d18] !p-4"
                    spotlightColor="#45b558"
                    intensity={0.22}
                    borderGlow={0.5}
                  >
                    <span className="text-xs text-[#8b8988]">Evening + Demand Savings</span>
                    <div className="mt-1 flex items-baseline gap-1.5 font-mono text-2xl font-bold text-[#45b558] tabular-nums">
                      <span>₹<CountUp to={state.ledger.savingsInr} decimals={1} duration={0.6} /></span>
                    </div>
                    <p className="mt-1 text-xs text-[#86efac]">
                      Monthly demand: ₹{state.dayAudit.demandSavingsInr.toFixed(0)}/mo ({state.ledger.peakDemandAvoidedKw.toFixed(1)} kW clipped)
                    </p>
                  </SpotlightCard>
                </section>

                {activeScreen === 'live' ? (
                  <>
                    {/* Middle Row: Animated Load Chart + 3-Phase Balance */}
                    <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                      <div className="rounded-2xl border border-white/[0.08] bg-[#0c0a13] p-4 sm:p-5 lg:col-span-8">
                        <LoadChart
                          history={state.history}
                          limitKw={state.site.limitKw}
                          onSelectCert={handleSelectCertId}
                        />
                      </div>

                      <div className="rounded-2xl border border-white/[0.08] bg-[#0c0a13] p-4 sm:p-5 lg:col-span-4">
                        <PhaseBalancePanel
                          site={state.site}
                          phases={state.phases}
                          lastMetering={state.lastMetering}
                        />
                      </div>
                    </section>

                    {/* Bottom Section: Smart EV Garage & AnimatedList Queue */}
                    <section id="garage-section" className="rounded-2xl border border-white/[0.08] bg-[#0c0a13] p-4 sm:p-5">
                      <GarageManager
                        garage={state.garage}
                        sessions={state.sessions}
                        unmet={state.unmet}
                        siteLimitKw={state.site.limitKw}
                        phaseCeilingKw={state.phases.ceilingKw}
                        onAddVehicle={handleAddVehicle}
                        onRemoveVehicle={handleRemoveVehicle}
                        onUpdateVehicle={handleUpdateVehicle}
                        busy={busy}
                      />
                    </section>
                  </>
                ) : (
                  <CertificateProofView
                    certificate={selectedCert ?? state.lastCert}
                    availableCertIds={certIds}
                    dayAudit={dayAudit}
                    onSelectCertId={handleSelectCertId}
                    canSaveToCloud={Boolean(activeIdentity)}
                    cloudCertificates={cloudCertificates}
                    onSaveToCloud={persistCertificate}
                  />
                )}
              </div>
            ) : null}
          </main>

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-5 text-xs text-[#8b8988]">
            <span>GridCredit · Shared EV Garage Load Allocator &amp; SHA-256 Proof Studio</span>
            <span>MSEDCL HT VI ToD + Emergency Latch + Greedy EDF + 3-phase VUF ≤ 2%</span>
          </footer>
        </div>
      </div>

      {emergencyModalOpen && state && (
        <EmergencyProtocolModal
          emergency={state.emergency}
          currentInterval={state.regime.interval}
          defaultOperatorId={activeIdentity?.handle ?? 'ronit'}
          onRise={handleRiseEmergency}
          onStop={handleStopEmergency}
          onClose={() => setEmergencyModalOpen(false)}
        />
      )}

      {configModalOpen && state && (
        <SiteConfigModal
          config={state.config}
          todGatingEnabled={state.regime.todGatingEnabled}
          onSave={handleUpdateConfig}
          onReset={handleReset}
          onClose={() => setConfigModalOpen(false)}
        />
      )}

      {signInModalOpen && (
        <SignInModal
          signingIn={signingIn}
          authError={authError}
          onOperatorSignIn={signInOperator}
          onGoogleSignIn={signInWithGoogle}
          onClose={() => setSignInModalOpen(false)}
        />
      )}
    </ClickSpark>
  );
}
