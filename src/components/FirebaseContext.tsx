import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import type {
  ArchivedProofSummary,
  CertificatePayload,
  GarageVehicle,
  OperatorRole,
  OperatorSession,
} from '../engine/types';
import { auth, googleAuthProvider } from '../lib/firebase';
import {
  deleteVehicleFromFirestore,
  ensureUserProfileDocs,
  saveCertificateToFirestore,
  saveVehicleToFirestore,
  seedGarageToFirestore,
  subscribeUserCertificates,
  subscribeUserVehicles,
  updateVehicleInFirestore,
  type CloudCertificateSummary,
} from '../lib/firestoreGarage';

const OPERATOR_STORAGE_KEY = 'gridcredit_operator_session_v1';

export interface ActiveIdentity {
  displayName: string;
  handle: string;
  email: string;
  role: OperatorRole;
  provider: 'google' | 'operator';
}

interface FirebaseContextValue {
  user: User | null;
  operatorSession: OperatorSession | null;
  activeIdentity: ActiveIdentity | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  cloudVehicles: GarageVehicle[] | null;
  cloudCertificates: CloudCertificateSummary[];
  signInWithGoogle: () => Promise<boolean>;
  signInOperator: (payload: {
    displayName: string;
    handle: string;
    email: string;
    role: OperatorRole;
  }) => Promise<boolean>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
  syncSeedGarage: (vehicles: GarageVehicle[]) => Promise<void>;
  persistAddedVehicle: (vehicle: GarageVehicle) => Promise<void>;
  persistUpdatedVehicle: (
    vehicleId: string,
    patch: {
      pluggedIn?: boolean;
      needKwh?: number;
      deliveredKwh?: number;
      deadlineTick?: number;
      deadlineLabel?: string;
    },
  ) => Promise<void>;
  persistRemovedVehicle: (vehicleId: string) => Promise<void>;
  persistCertificate: (cert: CertificatePayload) => Promise<boolean>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function loadStoredOperator(): OperatorSession | null {
  try {
    const raw = window.localStorage.getItem(OPERATOR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OperatorSession;
    if (parsed && typeof parsed.id === 'string' && typeof parsed.displayName === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [operatorSession, setOperatorSession] = useState<OperatorSession | null>(() => loadStoredOperator());
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudVehicles, setCloudVehicles] = useState<GarageVehicle[] | null>(null);
  const [cloudCertificates, setCloudCertificates] = useState<CloudCertificateSummary[]>([]);
  const [edgeProofs, setEdgeProofs] = useState<ArchivedProofSummary[]>([]);

  useEffect(() => {
    void fetch('/api/proofs')
      .then((res) => (res.ok ? (res.json() as Promise<{ proofs?: ArchivedProofSummary[] }>) : null))
      .then((data) => {
        if (data?.proofs) setEdgeProofs(data.proofs);
      })
      .catch(() => {
        // Non-fatal
      });
  }, []);

  useEffect(() => {
    let unsubVehicles: (() => void) | null = null;
    let unsubCerts: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      unsubVehicles?.();
      unsubCerts?.();
      unsubVehicles = null;
      unsubCerts = null;

      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setCloudVehicles(null);
        setCloudCertificates([]);
        return;
      }

      try {
        await ensureUserProfileDocs(nextUser);
        unsubVehicles = subscribeUserVehicles(
          nextUser.uid,
          (vehicles) => setCloudVehicles(vehicles),
          (err) => setAuthError(err.message),
        );
        unsubCerts = subscribeUserCertificates(
          nextUser.uid,
          (certs) => setCloudCertificates(certs),
          (err) => setAuthError(err.message),
        );
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to sync account profile.');
      }
    });

    return () => {
      unsubAuth();
      unsubVehicles?.();
      unsubCerts?.();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      return true;
    } catch (err) {
      const rawCode =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      const message = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      if (rawCode === 'auth/popup-closed-by-user' || message.includes('popup-closed-by-user')) {
        return false;
      }
      if (rawCode === 'auth/unauthorized-domain' || message.includes('unauthorized-domain')) {
        const host = window.location.hostname || 'this domain';
        setAuthError(
          `Google Sign-In blocked by Firebase (auth/unauthorized-domain): "${host}" is not authorized on project gen-lang-client-0117525659. Use Operator Sign-In above — it works immediately on Cloudflare Edge.`,
        );
      } else if (rawCode === 'auth/popup-blocked' || message.includes('popup-blocked')) {
        setAuthError('Browser blocked the Google sign-in popup. Allow popups or use Operator Sign-In.');
      } else {
        setAuthError(`Google sign-in failed (${rawCode || message}). You can use Operator Sign-In instead.`);
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signInOperator = useCallback(
    async (payload: { displayName: string; handle: string; email: string; role: OperatorRole }) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as { session: OperatorSession };
        setOperatorSession(data.session);
        try {
          window.localStorage.setItem(OPERATOR_STORAGE_KEY, JSON.stringify(data.session));
        } catch {
          // Ignore storage quota issues
        }
        return true;
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Operator sign-in failed.');
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    [],
  );

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    setOperatorSession(null);
    try {
      window.localStorage.removeItem(OPERATOR_STORAGE_KEY);
    } catch {
      // Ignore
    }
    await Promise.allSettled([
      fetch('/api/auth/logout', { method: 'POST' }),
      user ? signOut(auth) : Promise.resolve(),
    ]);
  }, [user]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const activeIdentity = useMemo<ActiveIdentity | null>(() => {
    if (user) {
      const displayName = user.displayName || user.email?.split('@')[0] || 'Operator';
      const handle = displayName.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'operator';
      return {
        displayName,
        handle,
        email: user.email || '',
        role: 'operator',
        provider: 'google',
      };
    }
    if (operatorSession) {
      return {
        displayName: operatorSession.displayName,
        handle: operatorSession.handle,
        email: operatorSession.email,
        role: operatorSession.role,
        provider: 'operator',
      };
    }
    return null;
  }, [user, operatorSession]);

  const mergedCertificates = useMemo<CloudCertificateSummary[]>(() => {
    const byId = new Map<string, CloudCertificateSummary>();
    for (const c of cloudCertificates) byId.set(c.id, c);
    for (const p of edgeProofs) {
      if (!byId.has(p.id)) {
        byId.set(p.id, {
          id: p.id,
          ownerId: p.savedBy,
          tickIndex: p.tickIndex,
          timeLabel: p.timeLabel,
          allocatedEvKw: p.allocatedEvKw,
          headroomKw: p.headroomKw,
          inputDigest: p.inputDigest,
          outputDigest: p.outputDigest,
          verified: p.verified,
        });
      }
    }
    return Array.from(byId.values());
  }, [cloudCertificates, edgeProofs]);

  const syncSeedGarage = useCallback(
    async (vehicles: GarageVehicle[]) => {
      if (!user) return;
      await seedGarageToFirestore(user.uid, vehicles);
    },
    [user],
  );

  const persistAddedVehicle = useCallback(
    async (vehicle: GarageVehicle) => {
      if (!user) return;
      await saveVehicleToFirestore(user.uid, vehicle);
    },
    [user],
  );

  const persistUpdatedVehicle = useCallback(
    async (
      vehicleId: string,
      patch: {
        pluggedIn?: boolean;
        needKwh?: number;
        deliveredKwh?: number;
        deadlineTick?: number;
        deadlineLabel?: string;
      },
    ) => {
      if (!user) return;
      await updateVehicleInFirestore(user.uid, vehicleId, patch);
    },
    [user],
  );

  const persistRemovedVehicle = useCallback(
    async (vehicleId: string) => {
      if (!user) return;
      await deleteVehicleFromFirestore(user.uid, vehicleId);
    },
    [user],
  );

  const persistCertificate = useCallback(
    async (cert: CertificatePayload) => {
      let ok = false;
      try {
        const res = await fetch('/api/proofs/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            certificate: cert,
            savedBy: activeIdentity?.displayName ?? 'Operator',
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { proofs?: ArchivedProofSummary[] };
          if (data.proofs) setEdgeProofs(data.proofs);
          ok = true;
        }
      } catch {
        // Ignore edge save error if Firebase succeeds
      }
      if (user) {
        const fbOk = await saveCertificateToFirestore(user.uid, cert);
        ok = ok || fbOk;
      }
      return ok;
    },
    [user, activeIdentity],
  );

  return (
    <FirebaseContext.Provider
      value={{
        user,
        operatorSession,
        activeIdentity,
        authReady,
        signingIn,
        authError,
        cloudVehicles,
        cloudCertificates: mergedCertificates,
        signInWithGoogle,
        signInOperator,
        signOutUser,
        clearAuthError,
        syncSeedGarage,
        persistAddedVehicle,
        persistUpdatedVehicle,
        persistRemovedVehicle,
        persistCertificate,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
