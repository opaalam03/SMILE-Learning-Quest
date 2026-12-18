import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInAnonymously,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const auth = getAuth(app);
export const db = createFirestoreInstance();
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

let anonSignInPromise: Promise<{ user: FirebaseUser | null; disabled: boolean }> | null = null;
let anonProviderDisabled = false;

export function hasFirebaseMpAuth(fbUser: FirebaseUser | null): boolean {
  return Boolean(fbUser && (fbUser.isAnonymous || fbUser.emailVerified));
}

export function isAnonymousProviderDisabled(): boolean {
  return anonProviderDisabled;
}

export async function ensureAnonymousFirebaseSession(): Promise<{
  user: FirebaseUser | null;
  disabled: boolean;
}> {
  try {
    await auth.authStateReady();
  } catch {
    // ignore
  }
  if (hasFirebaseMpAuth(auth.currentUser)) {
    return { user: auth.currentUser, disabled: false };
  }
  if (anonProviderDisabled) {
    return { user: null, disabled: true };
  }
  if (anonSignInPromise) {
    return anonSignInPromise;
  }

  anonSignInPromise = (async () => {
    try {
      const cred = await signInAnonymously(auth);
      anonProviderDisabled = false;
      return { user: cred.user, disabled: false };
    } catch (err: unknown) {
      const code = String((err as { code?: unknown })?.code || '');
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/admin-restricted-operation'
      ) {
        anonProviderDisabled = true;
        return { user: null, disabled: true };
      }
      return { user: null, disabled: false };
    } finally {
      anonSignInPromise = null;
    }
  })();

  return anonSignInPromise;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreLatency(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = performance.now();
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true, latencyMs: Math.round(performance.now() - start) };
  } catch (error) {
    const latencyMs = Math.round(performance.now() - start);
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      return {
        ok: false,
        latencyMs,
        error: 'Koneksi ke Firestore gagal (klien offline atau konfigurasi belum siap).',
      };
    }
    // Permission error on test/connection still confirms live server round-trip
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('missing or insufficient')) {
      return { ok: true, latencyMs };
    }
    return { ok: false, latencyMs, error: msg };
  }
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Firestore client is offline.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
