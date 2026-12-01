import { useState } from 'react';
import { LogIn, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { OperatorRole } from '../engine/types';

interface SignInModalProps {
  signingIn: boolean;
  authError: string | null;
  onOperatorSignIn: (payload: {
    displayName: string;
    handle: string;
    email: string;
    role: OperatorRole;
  }) => Promise<boolean>;
  onGoogleSignIn: () => Promise<boolean>;
  onClose: () => void;
}

export function SignInModal({
  signingIn,
  authError,
  onOperatorSignIn,
  onGoogleSignIn,
  onClose,
}: SignInModalProps) {
  const [displayName, setDisplayName] = useState('Jeet Kumar Sarkar');
  const [handle, setHandle] = useState('jeetron1x');
  const [email, setEmail] = useState('technojeet105520@gmail.com');
  const [role, setRole] = useState<OperatorRole>('operator');

  const handleOperatorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onOperatorSignIn({ displayName, handle, email, role });
    if (ok) onClose();
  };

  const handleGoogleClick = async () => {
    const ok = await onGoogleSignIn();
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to GridCredit"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#9312ff]/40 bg-[#0c0a13] shadow-[0_24px_80px_-20px_rgba(147,18,255,0.45)]">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#c084fc]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#f7f7f8]">
                Sign In to GridCredit
              </h2>
              <p className="text-xs text-[#8b8988]">
                Authenticate as an authorized site operator or via Google Cloud Sync
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in modal"
            className="rounded-lg border border-white/10 p-1.5 text-[#8b8988] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-5">
          <form onSubmit={handleOperatorSubmit} className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#c084fc]">
                Operator Session (Cloudflare Edge)
              </span>
              <span className="rounded-md border border-[#45b558]/35 bg-[#45b558]/10 px-2 py-0.5 font-mono text-[10px] text-[#86efac]">
                Instant · Edge Synced
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#a1a0a5]">Full Name</span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={64}
                  className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#a1a0a5]">Operator ID</span>
                <input
                  type="text"
                  required
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  maxLength={32}
                  className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs sm:col-span-2">
                <span className="text-[#a1a0a5]">Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={120}
                  className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#a1a0a5]">Role</span>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as OperatorRole)}
                  className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-sm text-[#f7f7f8] outline-none focus:border-[#a020ff]"
                >
                  <option value="operator">operator</option>
                  <option value="warden">warden</option>
                  <option value="admin">admin</option>
                </select>
              </label>
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="mt-1 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#a020ff] to-[#7a1cf8] px-4 py-2.5 text-xs font-semibold text-white transition-all hover:brightness-110 disabled:opacity-50"
            >
              <UserCheck className="h-4 w-4" />
              {signingIn ? 'Signing In...' : 'Sign In as Operator'}
            </button>
          </form>

          <div className="flex items-center gap-3 text-[11px] text-[#6b6970]">
            <div className="h-px flex-1 bg-white/10" />
            <span>OR</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <button
            type="button"
            onClick={handleGoogleClick}
            disabled={signingIn}
            className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-[#f7f7f8] transition-colors hover:border-[#a020ff]/60 hover:bg-white/[0.08] disabled:opacity-50"
          >
            <LogIn className="h-4 w-4 text-[#c084fc]" />
            Continue with Google (Firebase)
          </button>

          {authError && (
            <div
              role="alert"
              className="rounded-xl border border-[#f03b2a]/40 bg-[#f03b2a]/12 px-3 py-2.5 text-xs leading-relaxed text-[#fca5a5]"
            >
              {authError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
