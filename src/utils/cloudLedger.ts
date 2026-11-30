import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  BusinessProfile,
  BusinessWorkspaceSummary,
  Language,
  LedgerData,
  UserAccount,
} from '../types/ledger';
import { createEmptyLedger } from './demoSeed';
import { mergeLedgers, sanitizeLedgerForCloud, stripUndefinedDeep } from './ledgerMerge';
import {
  findUnmigratedLocalDataForEmail,
  markLocalDataMigratedForEmail,
} from './localMigration';

export interface CloudUserProfileDoc {
  uid: string;
  fullName: string;
  email: string;
  activeBusinessId: string;
}

export interface CloudBusinessDoc {
  uid: string;
  businessId: string;
  businessName: string;
  theme: 'emerald' | 'indigo' | 'amber' | 'slate';
  language: 'en' | 'bn';
  setupCompleted: boolean;
  ledger: LedgerData;
  deletedIds: Record<string, string>;
}

export interface CloudBootstrapResult {
  user: UserAccount;
  activeBusinessId: string;
  businesses: BusinessWorkspaceSummary[];
  ledgersByBusiness: Record<string, LedgerData>;
  deletedIdsByBusiness: Record<string, Record<string, string>>;
  migratedLocalData: boolean;
}

function sanitizeId(raw: string, fallback = 'biz_default'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || fallback;
}

function summarizeBusiness(id: string, ledger: LedgerData): BusinessWorkspaceSummary {
  return {
    id,
    businessName: String(ledger.profile?.businessName || '').slice(0, 160),
    theme: ['emerald', 'indigo', 'amber', 'slate'].includes(ledger.profile?.theme)
      ? ledger.profile.theme
      : 'emerald',
    language: ledger.profile?.language === 'bn' ? 'bn' : 'en',
    setupCompleted: !!ledger.profile?.setupCompleted,
  };
}

function buildWorkspaceCreatePayload(
  uid: string,
  businessId: string,
  ledger: LedgerData,
  deletedIds: Record<string, string>
) {
  const cleanLedger = sanitizeLedgerForCloud(ledger);
  return {
    uid,
    businessId,
    businessName: cleanLedger.profile.businessName,
    theme: cleanLedger.profile.theme,
    language: cleanLedger.profile.language,
    setupCompleted: cleanLedger.profile.setupCompleted,
    ledger: cleanLedger,
    deletedIds: stripUndefinedDeep(deletedIds || {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildWorkspaceUpdatePayload(
  ledger: LedgerData,
  deletedIds: Record<string, string>
) {
  const cleanLedger = sanitizeLedgerForCloud(ledger);
  return {
    businessName: cleanLedger.profile.businessName,
    theme: cleanLedger.profile.theme,
    language: cleanLedger.profile.language,
    setupCompleted: cleanLedger.profile.setupCompleted,
    ledger: cleanLedger,
    deletedIds: stripUndefinedDeep(deletedIds || {}),
    updatedAt: serverTimestamp(),
  };
}

const pendingNameByEmail = new Map<string, string>();
const inFlightBootstrapByUid = new Map<string, Promise<CloudBootstrapResult>>();

export function registerPendingDisplayName(email: string, fullName: string): void {
  const norm = email.trim().toLowerCase();
  const clean = fullName.trim();
  if (norm && clean) {
    pendingNameByEmail.set(norm, clean);
  }
}

/**
 * Ensures the signed-in Firebase user has a `/users/{uid}` document and at least
 * one `/users/{uid}/businesses/{businessId}` workspace in Cloud Firestore.
 * Deduplicates concurrent calls for the same UID (e.g. AuthScreen + onAuthStateChanged).
 */
export function ensureUserCloudBootstrap(
  fbUser: FirebaseUser,
  preferredFullName?: string
): Promise<CloudBootstrapResult> {
  const existingPromise = inFlightBootstrapByUid.get(fbUser.uid);
  if (existingPromise) return existingPromise;

  const promise = runUserCloudBootstrap(fbUser, preferredFullName).finally(() => {
    inFlightBootstrapByUid.delete(fbUser.uid);
  });
  inFlightBootstrapByUid.set(fbUser.uid, promise);
  return promise;
}

async function runUserCloudBootstrap(
  fbUser: FirebaseUser,
  preferredFullName?: string
): Promise<CloudBootstrapResult> {
  const uid = fbUser.uid;
  const email = (fbUser.email || '').trim().toLowerCase() || 'user@accountsez.local';
  const pendingName = pendingNameByEmail.get(email);
  if (pendingName) pendingNameByEmail.delete(email);
  const fullName = (
    preferredFullName?.trim() ||
    pendingName ||
    fbUser.displayName?.trim() ||
    email.split('@')[0] ||
    'Business Owner'
  ).slice(0, 120);

  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const bizCollPath = `users/${uid}/businesses`;
  const bizCollRef = collection(db, 'users', uid, 'businesses');

  let userSnap;
  try {
    userSnap = navigator.onLine ? await getDocFromServer(userRef) : await getDoc(userRef);
  } catch {
    try {
      userSnap = await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }

  const localMigration = await findUnmigratedLocalDataForEmail(email).catch(() => null);
  let migratedLocalData = false;

  if (!userSnap.exists()) {
    const migrationBizEntries = localMigration
      ? Object.entries(localMigration.ledgersByBusiness)
      : [];
    const initialBizId =
      migrationBizEntries.length > 0
        ? sanitizeId(
            localMigration?.activeBusinessId || migrationBizEntries[0][0],
            'biz_default'
          )
        : 'biz_default';

    try {
      await setDoc(userRef, {
        uid,
        fullName,
        email,
        activeBusinessId: initialBizId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    const ledgersByBusiness: Record<string, LedgerData> = {};
    const deletedIdsByBusiness: Record<string, Record<string, string>> = {};

    if (migrationBizEntries.length > 0) {
      for (const [rawId, localLedger] of migrationBizEntries) {
        const bizId = sanitizeId(rawId, 'biz_default');
        const delMap = localMigration?.deletedIdsByBusiness[rawId] || {};
        const sanitized = sanitizeLedgerForCloud(localLedger);
        try {
          await setDoc(
            doc(db, 'users', uid, 'businesses', bizId),
            buildWorkspaceCreatePayload(uid, bizId, sanitized, delMap)
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `${bizCollPath}/${bizId}`);
        }
        ledgersByBusiness[bizId] = sanitized;
        deletedIdsByBusiness[bizId] = delMap;
      }
      await markLocalDataMigratedForEmail(email, uid).catch(() => {});
      migratedLocalData = true;
    } else {
      const emptyLedger = sanitizeLedgerForCloud(createEmptyLedger({ setupCompleted: false }));
      try {
        await setDoc(
          doc(db, 'users', uid, 'businesses', 'biz_default'),
          buildWorkspaceCreatePayload(uid, 'biz_default', emptyLedger, {})
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `${bizCollPath}/biz_default`);
      }
      ledgersByBusiness.biz_default = emptyLedger;
      deletedIdsByBusiness.biz_default = {};
    }

    const businesses = Object.entries(ledgersByBusiness).map(([id, l]) =>
      summarizeBusiness(id, l)
    );

    return {
      user: { id: uid, fullName, email },
      activeBusinessId: initialBizId,
      businesses,
      ledgersByBusiness,
      deletedIdsByBusiness,
      migratedLocalData,
    };
  }

  // Existing cloud user
  const userData = userSnap.data() as CloudUserProfileDoc;
  const bizQuery = query(bizCollRef, where('uid', '==', uid));
  let bizSnap;
  try {
    bizSnap = navigator.onLine ? await getDocsFromServer(bizQuery) : await getDocs(bizQuery);
  } catch {
    try {
      bizSnap = await getDocs(bizQuery);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, bizCollPath);
    }
  }

  const ledgersByBusiness: Record<string, LedgerData> = {};
  const deletedIdsByBusiness: Record<string, Record<string, string>> = {};

  for (const d of bizSnap.docs) {
    const data = d.data() as CloudBusinessDoc;
    if (data?.ledger) {
      ledgersByBusiness[d.id] = data.ledger;
      deletedIdsByBusiness[d.id] = data.deletedIds || {};
    }
  }

  // Safe migration of any leftover un-migrated local records for this email
  if (localMigration && Object.keys(localMigration.ledgersByBusiness).length > 0) {
    for (const [rawId, localLedger] of Object.entries(localMigration.ledgersByBusiness)) {
      const bizId = sanitizeId(rawId, 'biz_default');
      const localDel = localMigration.deletedIdsByBusiness[rawId] || {};
      const existingCloud = ledgersByBusiness[bizId];
      if (existingCloud) {
        const mergedDel = { ...(deletedIdsByBusiness[bizId] || {}), ...localDel };
        const merged = mergeLedgers(existingCloud, localLedger, mergedDel);
        try {
          await updateDoc(
            doc(db, 'users', uid, 'businesses', bizId),
            buildWorkspaceUpdatePayload(merged, mergedDel)
          );
          ledgersByBusiness[bizId] = merged;
          deletedIdsByBusiness[bizId] = mergedDel;
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `${bizCollPath}/${bizId}`);
        }
      } else {
        const sanitized = sanitizeLedgerForCloud(localLedger);
        try {
          await setDoc(
            doc(db, 'users', uid, 'businesses', bizId),
            buildWorkspaceCreatePayload(uid, bizId, sanitized, localDel)
          );
          ledgersByBusiness[bizId] = sanitized;
          deletedIdsByBusiness[bizId] = localDel;
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `${bizCollPath}/${bizId}`);
        }
      }
    }
    await markLocalDataMigratedForEmail(email, uid).catch(() => {});
    migratedLocalData = true;
  }

  // Guarantee at least one workspace exists
  if (Object.keys(ledgersByBusiness).length === 0) {
    const emptyLedger = sanitizeLedgerForCloud(createEmptyLedger({ setupCompleted: false }));
    try {
      await setDoc(
        doc(db, 'users', uid, 'businesses', 'biz_default'),
        buildWorkspaceCreatePayload(uid, 'biz_default', emptyLedger, {})
      );
      ledgersByBusiness.biz_default = emptyLedger;
      deletedIdsByBusiness.biz_default = {};
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `${bizCollPath}/biz_default`);
    }
  }

  let activeBusinessId = userData.activeBusinessId || Object.keys(ledgersByBusiness)[0] || 'biz_default';
  if (!ledgersByBusiness[activeBusinessId]) {
    activeBusinessId = Object.keys(ledgersByBusiness)[0] || 'biz_default';
    try {
      await updateDoc(userRef, {
        activeBusinessId,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore non-fatal pointer update
    }
  }

  const businesses = Object.entries(ledgersByBusiness).map(([id, l]) =>
    summarizeBusiness(id, l)
  );

  return {
    user: {
      id: uid,
      fullName: userData.fullName || fullName,
      email: userData.email || email,
    },
    activeBusinessId,
    businesses,
    ledgersByBusiness,
    deletedIdsByBusiness,
    migratedLocalData,
  };
}

/**
 * Persists a business workspace to Cloud Firestore.
 * When `mergeWithServerFirst` is true (e.g. flushing queued offline edits),
 * reads the latest cloud version first and runs deterministic timestamp + ID merge
 * so newer transactions from another browser/device are never overwritten.
 */
export async function saveCloudBusinessWorkspace(
  uid: string,
  businessId: string,
  localLedger: LedgerData,
  localDeletedIds: Record<string, string>,
  mergeWithServerFirst = false
): Promise<{ ledger: LedgerData; deletedIds: Record<string, string> }> {
  const safeBizId = sanitizeId(businessId, 'biz_default');
  const path = `users/${uid}/businesses/${safeBizId}`;
  const bizRef = doc(db, 'users', uid, 'businesses', safeBizId);

  let finalLedger = sanitizeLedgerForCloud(localLedger);
  let finalDeleted = stripUndefinedDeep(localDeletedIds || {});
  let docExists = true;

  if (mergeWithServerFirst) {
    try {
      const serverSnap = await getDocFromServer(bizRef);
      if (serverSnap.exists()) {
        const data = serverSnap.data() as CloudBusinessDoc;
        finalDeleted = { ...(data.deletedIds || {}), ...finalDeleted };
        finalLedger = mergeLedgers(data.ledger, finalLedger, finalDeleted);
      } else {
        docExists = false;
      }
    } catch {
      // Fallback to normal update attempt below
    }
  }

  try {
    if (docExists) {
      await updateDoc(bizRef, buildWorkspaceUpdatePayload(finalLedger, finalDeleted));
    } else {
      await setDoc(bizRef, buildWorkspaceCreatePayload(uid, safeBizId, finalLedger, finalDeleted));
    }
  } catch (err) {
    // If document didn't exist on update, create it once
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('No document to update') || msg.includes('not-found')) {
      try {
        await setDoc(bizRef, buildWorkspaceCreatePayload(uid, safeBizId, finalLedger, finalDeleted));
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, path);
      }
    } else {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  return { ledger: finalLedger, deletedIds: finalDeleted };
}

export async function createCloudBusiness(
  uid: string,
  profile: BusinessProfile
): Promise<{
  activeBusinessId: string;
  ledger: LedgerData;
}> {
  const newBizId = sanitizeId(
    `biz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'biz_new'
  );
  const newLedger = sanitizeLedgerForCloud(
    createEmptyLedger({
      businessName: profile.businessName,
      phone: profile.phone,
      mfsAccounts: profile.mfsAccounts,
      language: profile.language,
      theme: profile.theme,
      fontSize: profile.fontSize,
      fontStyle: profile.fontStyle,
      setupCompleted: !!profile.setupCompleted,
    })
  );
  const bizPath = `users/${uid}/businesses/${newBizId}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'businesses', newBizId),
      buildWorkspaceCreatePayload(uid, newBizId, newLedger, {})
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, bizPath);
  }

  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeBusinessId: newBizId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  return { activeBusinessId: newBizId, ledger: newLedger };
}

export async function switchCloudActiveBusiness(
  uid: string,
  businessId: string
): Promise<void> {
  const safeBizId = sanitizeId(businessId, 'biz_default');
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeBusinessId: safeBizId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export function subscribeUserBusinesses(
  uid: string,
  onUpdate: (payload: {
    businesses: BusinessWorkspaceSummary[];
    ledgersByBusiness: Record<string, LedgerData>;
    deletedIdsByBusiness: Record<string, Record<string, string>>;
  }) => void
): Unsubscribe {
  const collPath = `users/${uid}/businesses`;
  const bizQuery = query(collection(db, 'users', uid, 'businesses'), where('uid', '==', uid));
  return onSnapshot(
    bizQuery,
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const ledgersByBusiness: Record<string, LedgerData> = {};
      const deletedIdsByBusiness: Record<string, Record<string, string>> = {};
      const businesses: BusinessWorkspaceSummary[] = [];

      for (const docSnap of snapshot.docs) {
        const data = docSnap.data() as CloudBusinessDoc;
        if (!data?.ledger) continue;
        ledgersByBusiness[docSnap.id] = data.ledger;
        deletedIdsByBusiness[docSnap.id] = data.deletedIds || {};
        businesses.push(summarizeBusiness(docSnap.id, data.ledger));
      }
      if (businesses.length > 0) {
        onUpdate({ businesses, ledgersByBusiness, deletedIdsByBusiness });
      }
    },
    (error) => {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, collPath);
    }
  );
}

export function formatFirebaseAuthError(
  error: unknown,
  lang: Language,
  context: 'auth' | 'reset' = 'auth'
): {
  message: string;
  needsEmailProviderEnable?: boolean;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMsg = error instanceof Error ? error.message : String(error || '');

  if (code === 'auth/operation-not-allowed' || rawMsg.includes('operation-not-allowed')) {
    return {
      needsEmailProviderEnable: true,
      message:
        lang === 'bn'
          ? 'ফায়ারবেস কনসোলে Email/Password সাইন-ইন এখনো চালু করা হয়নি। নিচের "Continue with Google" বাটন দিয়ে এখনই প্রবেশ করুন, অথবা Firebase Console -> Authentication -> Sign-in method থেকে Email/Password চালু করুন।'
          : 'Email/Password sign-in is not enabled in Firebase Console yet. You can sign in right now with "Continue with Google", or enable Email/Password under Firebase Console -> Authentication -> Sign-in method.',
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      message:
        lang === 'bn'
          ? 'এই ইমেইলে ইতিমধ্যেই একটি অ্যাকাউন্ট রয়েছে। অনুগ্রহ করে লগইন করুন।'
          : 'An account with this email already exists. Please log in instead.',
    };
  }
  if (code === 'auth/user-not-found' && context === 'reset') {
    return {
      message:
        lang === 'bn'
          ? 'এই ইমেইলে কোনো নিবন্ধিত অ্যাকাউন্ট পাওয়া যায়নি।'
          : 'No registered account found with this email address.',
    };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      message:
        lang === 'bn'
          ? 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।'
          : 'Invalid email or password.',
    };
  }
  if (code === 'auth/weak-password') {
    return {
      message:
        lang === 'bn'
          ? 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'
          : 'Password must be at least 8 characters.',
    };
  }
  if (code === 'auth/invalid-email' || code === 'auth/missing-email') {
    return {
      message:
        lang === 'bn'
          ? 'অনুগ্রহ করে সঠিক ইমেইল ঠিকানা লিখুন।'
          : 'Please enter a valid email address.',
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      message:
        lang === 'bn'
          ? 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।'
          : 'Too many attempts. Please wait a minute and try again.',
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      message:
        lang === 'bn'
          ? 'ইন্টারনেট সংযোগ ব্যর্থ হয়েছে। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'
          : 'Network connection failed. Please check your internet and try again.',
    };
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      message:
        lang === 'bn'
          ? 'গুগল সাইন-ইন পপআপ সম্পন্ন হওয়ার আগেই বন্ধ হয়ে গেছে।'
          : 'Google sign-in popup was closed before completing.',
    };
  }
  if (code === 'auth/unauthorized-domain') {
    return {
      message:
        lang === 'bn'
          ? 'এই ডোমেইনটি Firebase Authorized Domains-এ যুক্ত করা নেই।'
          : 'This domain is not in Firebase Authorized Domains yet. Add it in Firebase Console -> Authentication -> Settings.',
    };
  }

  return {
    message: rawMsg || (lang === 'bn' ? 'সাইন-ইন ব্যর্থ হয়েছে।' : 'Authentication failed.'),
  };
}
