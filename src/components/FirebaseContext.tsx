import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import type { CertificatePayload, GarageVehicle } from '../engine/types';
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

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  cloudVehicles: GarageVehicle[] | null;
  cloudCertificates: CloudCertificateSummary[];
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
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

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudVehicles, setCloudVehicles] = useState<GarageVehicle[] | null>(null);
  const [cloudCertificates, setCloudCertificates] = useState<CloudCertificateSummary[]>([]);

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
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      if (!message.includes('popup-closed-by-user')) {
        setAuthError('Google sign-in could not be completed.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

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
      if (!user) return false;
      return saveCertificateToFirestore(user.uid, cert);
    },
    [user],
  );

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        cloudVehicles,
        cloudCertificates,
        signInWithGoogle,
        signOutUser,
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
