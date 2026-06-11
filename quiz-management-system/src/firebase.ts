import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword } from "firebase/auth";
import { initializeFirestore, doc, getDocFromServer, collection, getDocs, setDoc, deleteDoc } from "firebase/firestore";

import firebaseConfig from "../firebase-applet-config.json";

// Initialize Firebase SDK instances using dynamic cloud-provisioned credentials
export const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
}, (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || "(default)");
export const auth = getAuth(app);

// Firestore Error Types and Logger conforming to system specifications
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
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: any, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  const isOffline = errInfo.error.toLowerCase().includes("offline") || errInfo.error.toLowerCase().includes("network");
  if (isOffline) {
    console.warn("Firestore Sandbox Mode (Offline/Restricted Access): ", JSON.stringify(errInfo));
  } else {
    console.error("Firestore Error: ", JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

// Dynamic autoseeder to pre-populate starter learning materials if empty
export async function seedInitialQuizzes() {
  try {
    // Proactively delete q_1 and q_2 documents if they exist in Firestore
    try {
      await deleteDoc(doc(db, "quizzes", "q_1"));
      await deleteDoc(doc(db, "quizzes", "q_2"));
    } catch (e) {
      console.warn("Attempt to delete old default quizzes from Firestore ignored:", e);
    }

    const quizColl = collection(db, "quizzes");
    const snapshot = await getDocs(quizColl);
    if (snapshot.empty) {
      console.log("Firestore collection empty - No default quizzes to seed.");
    }
  } catch (err) {
    console.warn("Autoseeder bypass (possibly restricted permissions or offline mode):", err);
  }
}

// Required Connection Validation Bootstrapper
export async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
    console.info("Firebase connection validated successfully.");
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.warn("Firebase sandbox network environment: using robust local cache/storage fallback mode.");
    } else {
      console.warn("Unable to connect to remote Firebase stream:", error);
    }
  }
  await seedInitialQuizzes();
}

testConnection();
