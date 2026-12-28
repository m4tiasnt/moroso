import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, signInAnonymously, type Auth } from 'firebase/auth';
import {
  disableNetwork,
  enableNetwork,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

function readEnv(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

const firebaseConfig: FirebaseOptions = {
  apiKey: readEnv(import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: readEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: readEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID),
  storageBucket: readEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET) || undefined,
  messagingSenderId: readEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID) || undefined,
  appId: readEnv(import.meta.env.VITE_FIREBASE_APP_ID),
  measurementId: readEnv(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID) || undefined,
};

export const isFirebaseConfigured: boolean = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  const existingApps = getApps();
  const isFirstInit = existingApps.length === 0;
  appInstance = isFirstInit ? initializeApp(firebaseConfig) : getApp();
  authInstance = getAuth(appInstance);

  if (isFirstInit) {
    try {
      dbInstance = initializeFirestore(appInstance, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } catch {
      // Fallback seguro en HMR o entornos sin IndexedDB persistente
      dbInstance = getFirestore(appInstance);
    }
  } else {
    dbInstance = getFirestore(appInstance);
  }
}

export const firebaseApp: FirebaseApp | null = appInstance;
export const auth: Auth | null = authInstance;
export const db: Firestore | null = dbInstance;

let pendingAuthPromise: Promise<string> | null = null;
let pendingReconnectPromise: Promise<void> | null = null;

/**
 * Fuerza la reconexión del canal de red de Firestore.
 * Deduplica llamadas concurrentes con una promesa en vuelo.
 */
export async function reconnectFirestore(): Promise<void> {
  if (!db) return;

  if (pendingReconnectPromise) {
    return pendingReconnectPromise;
  }

  const firestore = db;
  pendingReconnectPromise = (async () => {
    try {
      await disableNetwork(firestore);
      await enableNetwork(firestore);
    } finally {
      pendingReconnectPromise = null;
    }
  })();

  return pendingReconnectPromise;
}

export function requireFirestore(): Firestore {
  if (!isFirebaseConfigured || !db) {
    throw new Error(
      'Firebase no está configurado. Verificá las variables de entorno VITE_FIREBASE_*.'
    );
  }
  return db;
}

export function requireAuth(): Auth {
  if (!isFirebaseConfigured || !auth) {
    throw new Error(
      'Firebase Auth no está configurado. Verificá las variables de entorno VITE_FIREBASE_*.'
    );
  }
  return auth;
}

/**
 * Resuelve la sesión anónima actual o inicia una silenciosamente.
 * Deduplica llamadas concurrentes y espera a que el estado persistido de Auth esté listo.
 */
export async function ensureAnonymousAuth(): Promise<string> {
  const authClient = requireAuth();

  if (authClient.currentUser) {
    return authClient.currentUser.uid;
  }

  if (pendingAuthPromise) {
    return pendingAuthPromise;
  }

  pendingAuthPromise = (async () => {
    try {
      await authClient.authStateReady();
      if (authClient.currentUser) {
        return authClient.currentUser.uid;
      }
      const credential = await signInAnonymously(authClient);
      return credential.user.uid;
    } finally {
      pendingAuthPromise = null;
    }
  })();

  return pendingAuthPromise;
}

// Pre-calienta la sesión anónima en paralelo con el arranque de React y el router
if (typeof window !== 'undefined' && isFirebaseConfigured) {
  void ensureAnonymousAuth().catch(() => {
    // useGroup reintentará y manejará cualquier error de red al abrir un grupo
  });
}
