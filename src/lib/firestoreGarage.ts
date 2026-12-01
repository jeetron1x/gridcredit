import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { detectEvModel } from '../engine/evDatabase';
import type { CertificatePayload, GarageVehicle } from '../engine/types';
import { db, handleFirestoreError, OperationType } from './firebase';

// Blueprint-synchronized constants matching firebase-blueprint.json
const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const MAX_ID_LEN = 128;
const MAX_DISPLAY_NAME_LEN = 80;
const MAX_EMAIL_LEN = 200;
const MAX_PLATE_LEN = 24;
const MAX_OWNER_LABEL_LEN = 64;
const MAX_MODEL_QUERY_LEN = 100;
const MAX_BRAND_LEN = 64;
const MAX_MODEL_LEN = 80;
const MAX_CATEGORY_LEN = 40;
const MAX_CONNECTOR_LEN = 32;
const MAX_TIME_LABEL_LEN = 16;
const MAX_DIGEST_LEN = 128;

export interface CloudCertificateSummary {
  id: string;
  ownerId: string;
  tickIndex: number;
  timeLabel: string;
  allocatedEvKw: number;
  headroomKw: number;
  inputDigest: string;
  outputDigest: string;
  verified: boolean;
}

function sanitizeId(raw: string, fallback = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, MAX_ID_LEN);
  return ID_PATTERN.test(cleaned) ? cleaned : fallback;
}

function clampString(val: string, minLen: number, maxLen: number, fallback: string): string {
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed.length >= minLen ? trimmed : fallback;
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.round(val * 100) / 100));
}

function buildVehicleDocPayload(uid: string, vehicle: GarageVehicle) {
  const safeUid = sanitizeId(uid, 'user');
  const safeId = sanitizeId(vehicle.id, 'veh');
  return {
    id: safeId,
    ownerId: safeUid,
    plate: clampString(vehicle.plate, 2, MAX_PLATE_LEN, 'MH12 EV 0000'),
    owner: clampString(vehicle.owner, 1, MAX_OWNER_LABEL_LEN, 'Driver'),
    isUserOwned: Boolean(vehicle.isUserOwned),
    modelQuery: clampString(`${vehicle.spec.brand} ${vehicle.spec.model}`, 1, MAX_MODEL_QUERY_LEN, 'EV'),
    brand: clampString(vehicle.spec.brand, 1, MAX_BRAND_LEN, 'EV'),
    model: clampString(vehicle.spec.model, 1, MAX_MODEL_LEN, 'Model'),
    category: clampString(vehicle.spec.category, 1, MAX_CATEGORY_LEN, 'SUV'),
    batteryKwh: clampNum(vehicle.spec.batteryKwh, 5, 250),
    maxAcKw: clampNum(vehicle.spec.maxAcKw, 1, 50),
    phasesSupported: vehicle.spec.phasesSupported === 3 ? 3 : 1,
    connector: clampString(vehicle.spec.connector, 2, MAX_CONNECTOR_LEN, 'Type 2 / CCS2'),
    needKwh: clampNum(vehicle.needKwh, 1, 250),
    deliveredKwh: clampNum(vehicle.deliveredKwh, 0, 250),
    deadlineTick: clampNum(vehicle.deadlineTick, 0, 1000),
    deadlineLabel: clampString(vehicle.deadlineLabel, 4, MAX_TIME_LABEL_LEN, '00:00'),
    arrivalTick: clampNum(vehicle.arrivalTick, 0, 1000),
    pluggedIn: Boolean(vehicle.pluggedIn),
  };
}

export async function ensureUserProfileDocs(user: User): Promise<void> {
  const uid = sanitizeId(user.uid, 'user');
  const displayName = clampString(
    user.displayName || user.email?.split('@')[0] || 'GridCredit Operator',
    1,
    MAX_DISPLAY_NAME_LEN,
    'GridCredit Operator',
  );
  const email = clampString(user.email || '', 3, MAX_EMAIL_LEN, 'operator@example.com');

  const privatePath = `users/${uid}/private/profile`;
  const privateRef = doc(db, 'users', uid, 'private', 'profile');
  try {
    const privateSnap = await getDoc(privateRef);
    if (!privateSnap.exists()) {
      await setDoc(privateRef, {
        uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }

  const publicPath = `users/${uid}/public/info`;
  const publicRef = doc(db, 'users', uid, 'public', 'info');
  try {
    const publicSnap = await getDoc(publicRef);
    if (!publicSnap.exists()) {
      await setDoc(publicRef, {
        uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(publicRef, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }
}

export function subscribeUserVehicles(
  uid: string,
  onData: (vehicles: GarageVehicle[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/vehicles`;
  const q = query(collection(db, 'users', safeUid, 'vehicles'), where('ownerId', '==', safeUid));

  return onSnapshot(
    q,
    (snapshot) => {
      const vehicles: GarageVehicle[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const detected = detectEvModel(String(d.modelQuery || `${d.brand || ''} ${d.model || ''}`));
        return {
          id: String(d.id || docSnap.id),
          plate: String(d.plate || 'MH12 EV 0000'),
          owner: String(d.owner || 'Operator'),
          isUserOwned: Boolean(d.isUserOwned),
          spec: {
            ...detected,
            brand: String(d.brand || detected.brand),
            model: String(d.model || detected.model),
            batteryKwh: Number(d.batteryKwh ?? detected.batteryKwh),
            maxAcKw: Number(d.maxAcKw ?? detected.maxAcKw),
            phasesSupported: Number(d.phasesSupported) === 3 ? 3 : 1,
          },
          needKwh: Number(d.needKwh ?? 20),
          deliveredKwh: Number(d.deliveredKwh ?? 0),
          deadlineTick: Number(d.deadlineTick ?? 24),
          deadlineLabel: String(d.deadlineLabel || '00:00'),
          arrivalTick: Number(d.arrivalTick ?? 0),
          pluggedIn: Boolean(d.pluggedIn),
        };
      });
      vehicles.sort((a, b) => a.id.localeCompare(b.id));
      onData(vehicles);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );
}

export function subscribeUserCertificates(
  uid: string,
  onData: (certs: CloudCertificateSummary[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/certificates`;
  const q = query(collection(db, 'users', safeUid, 'certificates'), where('ownerId', '==', safeUid));

  return onSnapshot(
    q,
    (snapshot) => {
      const certs: CloudCertificateSummary[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          ownerId: String(d.ownerId || safeUid),
          tickIndex: Number(d.tickIndex ?? 0),
          timeLabel: String(d.timeLabel || '18:00'),
          allocatedEvKw: Number(d.allocatedEvKw ?? 0),
          headroomKw: Number(d.headroomKw ?? 0),
          inputDigest: String(d.inputDigest || ''),
          outputDigest: String(d.outputDigest || ''),
          verified: Boolean(d.verified),
        };
      });
      certs.sort((a, b) => b.tickIndex - a.tickIndex);
      onData(certs);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );
}

export async function seedGarageToFirestore(uid: string, vehicles: GarageVehicle[]): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const batch = writeBatch(db);
  for (const v of vehicles) {
    const payload = buildVehicleDocPayload(safeUid, v);
    const ref = doc(db, 'users', safeUid, 'vehicles', payload.id);
    batch.set(ref, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${safeUid}/vehicles`);
  }
}

export async function saveVehicleToFirestore(uid: string, vehicle: GarageVehicle): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const payload = buildVehicleDocPayload(safeUid, vehicle);
  const path = `users/${safeUid}/vehicles/${payload.id}`;
  try {
    await setDoc(doc(db, 'users', safeUid, 'vehicles', payload.id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVehicleInFirestore(
  uid: string,
  vehicleId: string,
  patch: {
    pluggedIn?: boolean;
    needKwh?: number;
    deliveredKwh?: number;
    deadlineTick?: number;
    deadlineLabel?: string;
  },
): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeId = sanitizeId(vehicleId, 'veh');
  const path = `users/${safeUid}/vehicles/${safeId}`;

  const updateFields: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.pluggedIn === 'boolean') {
    updateFields.pluggedIn = patch.pluggedIn;
  }
  if (typeof patch.needKwh === 'number') {
    updateFields.needKwh = clampNum(patch.needKwh, 1, 250);
  }
  if (typeof patch.deliveredKwh === 'number') {
    updateFields.deliveredKwh = clampNum(patch.deliveredKwh, 0, 250);
  }
  if (typeof patch.deadlineTick === 'number') {
    updateFields.deadlineTick = clampNum(patch.deadlineTick, 0, 1000);
  }
  if (typeof patch.deadlineLabel === 'string') {
    updateFields.deadlineLabel = clampString(patch.deadlineLabel, 4, MAX_TIME_LABEL_LEN, '00:00');
  }

  try {
    await updateDoc(doc(db, 'users', safeUid, 'vehicles', safeId), updateFields);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVehicleFromFirestore(uid: string, vehicleId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeId = sanitizeId(vehicleId, 'veh');
  const path = `users/${safeUid}/vehicles/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'vehicles', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCertificateToFirestore(
  uid: string,
  cert: CertificatePayload,
): Promise<boolean> {
  const safeUid = sanitizeId(uid, 'user');
  const safeCertId = sanitizeId(cert.id, 'CERT');
  const path = `users/${safeUid}/certificates/${safeCertId}`;
  const ref = doc(db, 'users', safeUid, 'certificates', safeCertId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return false;
    }
    await setDoc(ref, {
      id: safeCertId,
      ownerId: safeUid,
      tickIndex: clampNum(cert.tickIndex, 0, 10000),
      timeLabel: clampString(cert.timeLabel, 4, MAX_TIME_LABEL_LEN, '18:00'),
      allocatedEvKw: clampNum(cert.arithmetic.allocatedEvKw, 0, 100),
      headroomKw: clampNum(cert.arithmetic.postAllocationHeadroomKw, 0, 100),
      inputDigest: clampString(cert.inputDigest, 16, MAX_DIGEST_LEN, '0'.repeat(64)),
      outputDigest: clampString(cert.outputDigest, 16, MAX_DIGEST_LEN, '0'.repeat(64)),
      verified: Boolean(cert.verified),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
