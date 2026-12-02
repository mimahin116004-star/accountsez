import {
  EmailAuthProvider,
  linkWithCredential,
  linkWithPopup,
  reauthenticateWithPopup,
  updateEmail,
  updatePassword,
  verifyBeforeUpdateEmail,
  type User as FirebaseUser,
} from 'firebase/auth';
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
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import type {
  BusinessProfile,
  BusinessWorkspaceSummary,
  Language,
  LedgerData,
} from '../types/ledger';
import {
  buildWorkspaceCreatePayload as buildCreatePayloadCore,
  buildWorkspaceUpdatePayload as buildUpdatePayloadCore,
  createCloudBusinessWithAdapter,
  runUserCloudBootstrapWithAdapter,
  saveCloudBusinessWorkspaceWithAdapter,
  summarizeBusiness,
  switchCloudActiveBusinessWithAdapter,
  type CloudBootstrapResult,
  type CloudBusinessDoc,
  type CloudFirestoreAdapter,
  type CloudUserProfileDoc,
} from './cloudSyncEngine';
import {
  hydrateCloudLedger,
  validateFirestorePayload,
  type FirestorePayloadKind,
} from './ledgerMerge';
import {
  findUnmigratedLocalDataForEmail,
  markLocalDataMigratedForEmail,
} from './localMigration';

export type {
  CloudBootstrapResult,
  CloudBusinessDoc,
  CloudUserProfileDoc,
} from './cloudSyncEngine';

export function buildWorkspaceCreatePayload(
  uid: string,
  businessId: string,
  ledger: LedgerData,
  deletedIds: Record<string, string>
) {
  return buildCreatePayloadCore(uid, businessId, ledger, deletedIds, () => serverTimestamp());
}

export function buildWorkspaceUpdatePayload(
  ledger: LedgerData,
  deletedIds: Record<string, string>,
  docPath = 'users/{uid}/businesses/{businessId}'
) {
  return buildUpdatePayloadCore(ledger, deletedIds, docPath, () => serverTimestamp());
}

async function safeSetDoc<T extends Record<string, unknown>>(
  ref: ReturnType<typeof doc>,
  data: T,
  docPath: string,
  kind: FirestorePayloadKind
): Promise<void> {
  const validated = validateFirestorePayload(data, 'setDoc', docPath, kind);
  try {
    await setDoc(ref, validated);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

async function safeUpdateDoc<T extends Record<string, unknown>>(
  ref: ReturnType<typeof doc>,
  data: T,
  docPath: string,
  kind: FirestorePayloadKind,
  throwOnError = true
): Promise<boolean> {
  const validated = validateFirestorePayload(data, 'updateDoc', docPath, kind);
  try {
    await updateDoc(ref, validated);
    return true;
  } catch (err) {
    if (!throwOnError) return false;
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

function isNotFoundError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : '';
  return (
    code === 'not-found' ||
    msg.includes('No document to update') ||
    msg.includes('not-found') ||
    msg.includes('NOT_FOUND')
  );
}

const firebaseFirestoreAdapter: CloudFirestoreAdapter = {
  async getUserDoc(uid, fromServer) {
    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);
    let snap;
    try {
      snap = fromServer ? await getDocFromServer(userRef) : await getDoc(userRef);
    } catch {
      try {
        snap = await getDoc(userRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, userPath);
      }
    }
    return snap.exists() ? (snap.data() as CloudUserProfileDoc) : null;
  },

  async setUserDoc(uid, payload) {
    await safeSetDoc(doc(db, 'users', uid), payload, `users/${uid}`, 'user_create');
  },

  async updateUserDoc(uid, payload, throwOnError = true) {
    return safeUpdateDoc(doc(db, 'users', uid), payload, `users/${uid}`, 'user_update', throwOnError);
  },

  async listBusinessDocs(uid, fromServer) {
    const bizCollPath = `users/${uid}/businesses`;
    const bizQuery = query(collection(db, 'users', uid, 'businesses'), where('uid', '==', uid));
    let snap;
    try {
      snap = fromServer ? await getDocsFromServer(bizQuery) : await getDocs(bizQuery);
    } catch {
      try {
        snap = await getDocs(bizQuery);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, bizCollPath);
      }
    }
    return snap.docs.map((d) => ({
      id: d.id,
      data: d.data() as CloudBusinessDoc,
    }));
  },

  async getBusinessDoc(uid, businessId, fromServer) {
    const bizDocRef = doc(db, 'users', uid, 'businesses', businessId);
    const snap = fromServer
      ? await getDocFromServer(bizDocRef).catch(() => getDoc(bizDocRef))
      : await getDoc(bizDocRef);
    return snap.exists() ? (snap.data() as CloudBusinessDoc) : null;
  },

  async setBusinessDoc(uid, businessId, payload) {
    await safeSetDoc(
      doc(db, 'users', uid, 'businesses', businessId),
      payload,
      `users/${uid}/businesses/${businessId}`,
      'workspace_create'
    );
  },

  async updateBusinessDoc(uid, businessId, payload) {
    const bizPath = `users/${uid}/businesses/${businessId}`;
    const validated = validateFirestorePayload(payload, 'updateDoc', bizPath, 'workspace_update');
    try {
      await updateDoc(doc(db, 'users', uid, 'businesses', businessId), validated);
    } catch (err) {
      if (isNotFoundError(err)) {
        throw err;
      }
      handleFirestoreError(err, OperationType.UPDATE, bizPath);
    }
  },

  serverTimestamp: () => serverTimestamp(),
  findLocalMigration: (email) => findUnmigratedLocalDataForEmail(email),
  markLocalMigrated: (email, uid) => markLocalDataMigratedForEmail(email, uid),
};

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

  const promise = runUserCloudBootstrapWithAdapter(
    firebaseFirestoreAdapter,
    fbUser,
    preferredFullName,
    (email) => {
      const val = pendingNameByEmail.get(email);
      if (val) pendingNameByEmail.delete(email);
      return val;
    }
  ).finally(() => {
    inFlightBootstrapByUid.delete(fbUser.uid);
  });
  inFlightBootstrapByUid.set(fbUser.uid, promise);
  return promise;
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
  return saveCloudBusinessWorkspaceWithAdapter(
    firebaseFirestoreAdapter,
    uid,
    businessId,
    localLedger,
    localDeletedIds,
    mergeWithServerFirst
  );
}

export async function createCloudBusiness(
  uid: string,
  profile: BusinessProfile
): Promise<{
  activeBusinessId: string;
  ledger: LedgerData;
}> {
  return createCloudBusinessWithAdapter(firebaseFirestoreAdapter, uid, profile);
}

export async function switchCloudActiveBusiness(
  uid: string,
  businessId: string
): Promise<void> {
  return switchCloudActiveBusinessWithAdapter(firebaseFirestoreAdapter, uid, businessId);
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
        const hydrated = hydrateCloudLedger(data.ledger);
        ledgersByBusiness[docSnap.id] = hydrated;
        deletedIdsByBusiness[docSnap.id] = data.deletedIds || {};
        businesses.push(summarizeBusiness(docSnap.id, hydrated));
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

export async function syncCloudUserEmail(uid: string, email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!uid || !cleanEmail) return;
  await safeUpdateDoc(
    doc(db, 'users', uid),
    {
      email: cleanEmail,
      updatedAt: serverTimestamp(),
    },
    `users/${uid}`,
    'user_update',
    false
  );
}

export interface UpdateAccountCredentialsResult {
  ok: boolean;
  updatedEmail: string;
  passwordSaved: boolean;
  emailUpdatedImmediately: boolean;
  emailVerificationSentTo?: string;
  hasPasswordProvider: boolean;
  hasGoogleProvider: boolean;
  requiresRecentLogin?: boolean;
  needsEmailProviderEnable?: boolean;
  message: string;
}

/**
 * Sets or updates the signed-in user's Email and Password without requiring
 * an old password — supporting Google Sign-In accounts (linking Email+Password
 * so either Google or Email+Password works) as well as existing Email+Password accounts.
 */
export async function updateFirebaseAccountCredentials(params: {
  newEmail: string;
  newPassword: string;
  lang: Language;
}): Promise<UpdateAccountCredentialsResult> {
  const fbUser = auth.currentUser;
  const lang = params.lang;
  if (!fbUser) {
    return {
      ok: false,
      updatedEmail: '',
      passwordSaved: false,
      emailUpdatedImmediately: false,
      hasPasswordProvider: false,
      hasGoogleProvider: false,
      message:
        lang === 'bn'
          ? 'অনুগ্রহ করে পুনরায় লগইন করে চেষ্টা করুন।'
          : 'Please log in again before updating your login credentials.',
    };
  }

  const currentEmail = (fbUser.email || '').trim().toLowerCase();
  const cleanEmail = params.newEmail.trim().toLowerCase();
  const newPassword = params.newPassword;
  const hasPasswordProvider = fbUser.providerData.some((p) => p.providerId === 'password');
  const hasGoogleProvider = fbUser.providerData.some((p) => p.providerId === 'google.com');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      ok: false,
      updatedEmail: currentEmail,
      passwordSaved: false,
      emailUpdatedImmediately: false,
      hasPasswordProvider,
      hasGoogleProvider,
      message:
        lang === 'bn' ? 'অনুগ্রহ করে সঠিক ইমেইল ঠিকানা লিখুন।' : 'Please enter a valid email address.',
    };
  }

  const emailChanged = cleanEmail !== currentEmail;
  if (!newPassword && !emailChanged) {
    return {
      ok: false,
      updatedEmail: currentEmail,
      passwordSaved: false,
      emailUpdatedImmediately: false,
      hasPasswordProvider,
      hasGoogleProvider,
      message:
        lang === 'bn'
          ? 'নতুন ইমেইল অথবা কমপক্ষে ৮ অক্ষরের নতুন পাসওয়ার্ড লিখুন।'
          : 'Enter a new email address or a new password (at least 8 characters).',
    };
  }

  if (newPassword && newPassword.length < 8) {
    return {
      ok: false,
      updatedEmail: currentEmail,
      passwordSaved: false,
      emailUpdatedImmediately: false,
      hasPasswordProvider,
      hasGoogleProvider,
      message:
        lang === 'bn'
          ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'
          : 'New password must be at least 8 characters.',
    };
  }

  const runWithGoogleReauthFallback = async <T>(op: () => Promise<T>): Promise<T> => {
    try {
      return await op();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/requires-recent-login' && hasGoogleProvider) {
        await reauthenticateWithPopup(fbUser, googleProvider);
        return await op();
      }
      throw err;
    }
  };

  let passwordSaved = false;
  let emailUpdatedImmediately = false;
  let emailVerificationSentTo: string | undefined;
  let finalEmail = currentEmail;

  try {
    if (newPassword) {
      if (!hasPasswordProvider) {
        const credEmail = fbUser.email || cleanEmail;
        const cred = EmailAuthProvider.credential(credEmail, newPassword);
        await runWithGoogleReauthFallback(() => linkWithCredential(fbUser, cred));
      } else {
        await runWithGoogleReauthFallback(() => updatePassword(fbUser, newPassword));
      }
      passwordSaved = true;
    }

    if (emailChanged) {
      try {
        await runWithGoogleReauthFallback(() => updateEmail(fbUser, cleanEmail));
        emailUpdatedImmediately = true;
        finalEmail = cleanEmail;
        await syncCloudUserEmail(fbUser.uid, cleanEmail);
      } catch (emailErr) {
        const errCode =
          typeof emailErr === 'object' && emailErr !== null && 'code' in emailErr
            ? String((emailErr as { code?: unknown }).code || '')
            : '';
        const errMsg = emailErr instanceof Error ? emailErr.message : String(emailErr || '');
        if (
          errCode === 'auth/operation-not-allowed' ||
          errMsg.includes('verify the new email')
        ) {
          auth.languageCode = lang === 'bn' ? 'bn' : 'en';
          await runWithGoogleReauthFallback(() => verifyBeforeUpdateEmail(fbUser, cleanEmail));
          emailVerificationSentTo = cleanEmail;
        } else {
          throw emailErr;
        }
      }
    }

    await fbUser.reload().catch(() => {});
    const nowHasPassword = fbUser.providerData.some((p) => p.providerId === 'password');
    const nowHasGoogle = fbUser.providerData.some((p) => p.providerId === 'google.com');
    const resolvedEmail = (fbUser.email || finalEmail).trim().toLowerCase();

    let message = '';
    if (passwordSaved && emailVerificationSentTo) {
      message =
        lang === 'bn'
          ? `নতুন পাসওয়ার্ড সংরক্ষিত হয়েছে! ${emailVerificationSentTo} ঠিকানায় একটি যাচাইকরণ লিংক পাঠানো হয়েছে—লিংকে ক্লিক করলেই নতুন ইমেইল সক্রিয় হবে।`
          : `Password saved! A verification link was sent to ${emailVerificationSentTo}—click it once to switch your login email.`;
    } else if (emailVerificationSentTo) {
      message =
        lang === 'bn'
          ? `${emailVerificationSentTo} ঠিকানায় যাচাইকরণ লিংক পাঠানো হয়েছে। লিংকে ক্লিক করলেই নতুন ইমেইলে লগইন করতে পারবেন।`
          : `Verification link sent to ${emailVerificationSentTo}. Click the link in your inbox to complete changing your login email.`;
    } else if (passwordSaved && emailUpdatedImmediately) {
      message =
        lang === 'bn'
          ? `নতুন ইমেইল (${resolvedEmail}) ও পাসওয়ার্ড সংরক্ষিত হয়েছে। এখন ইমেইল-পাসওয়ার্ড অথবা Google দিয়ে লগইন করতে পারবেন।`
          : `New email (${resolvedEmail}) and password saved. You can now log in with Email & Password or Google.`;
    } else if (emailUpdatedImmediately) {
      message =
        lang === 'bn'
          ? `লগইন ইমেইল ${resolvedEmail}-এ আপডেট হয়েছে।`
          : `Login email updated to ${resolvedEmail}.`;
    } else {
      message =
        lang === 'bn'
          ? 'পাসওয়ার্ড সংরক্ষিত হয়েছে! এখন আপনি ইমেইল-পাসওয়ার্ড অথবা Google উভয়ভাবেই লগইন করতে পারবেন।'
          : 'Password saved! You can now log in with Email & Password or Google.';
    }

    return {
      ok: true,
      updatedEmail: resolvedEmail,
      passwordSaved,
      emailUpdatedImmediately,
      emailVerificationSentTo,
      hasPasswordProvider: nowHasPassword || passwordSaved,
      hasGoogleProvider: nowHasGoogle,
      message,
    };
  } catch (err) {
    const formatted = formatFirebaseAuthError(err, lang);
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    return {
      ok: false,
      updatedEmail: finalEmail,
      passwordSaved,
      emailUpdatedImmediately,
      hasPasswordProvider: hasPasswordProvider || passwordSaved,
      hasGoogleProvider,
      requiresRecentLogin: code === 'auth/requires-recent-login',
      needsEmailProviderEnable: formatted.needsEmailProviderEnable,
      message: formatted.message,
    };
  }
}

export async function linkGoogleToCurrentAccount(lang: Language): Promise<{
  ok: boolean;
  message: string;
  hasGoogleProvider: boolean;
}> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    return {
      ok: false,
      hasGoogleProvider: false,
      message: lang === 'bn' ? 'পুনরায় লগইন করে চেষ্টা করুন।' : 'Please log in again first.',
    };
  }
  try {
    await linkWithPopup(fbUser, googleProvider);
    await fbUser.reload().catch(() => {});
    return {
      ok: true,
      hasGoogleProvider: true,
      message:
        lang === 'bn'
          ? 'Google অ্যাকাউন্ট সফলভাবে যুক্ত হয়েছে! এখন ইমেইল-পাসওয়ার্ড অথবা Google দিয়ে লগইন করতে পারবেন।'
          : 'Google account linked! You can now sign in with either Email & Password or Google.',
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/provider-already-linked') {
      return {
        ok: true,
        hasGoogleProvider: true,
        message:
          lang === 'bn'
            ? 'Google অ্যাকাউন্ট ইতিমধ্যেই যুক্ত আছে।'
            : 'Google Sign-In is already linked to this account.',
      };
    }
    const formatted = formatFirebaseAuthError(err, lang);
    return {
      ok: false,
      hasGoogleProvider: fbUser.providerData.some((p) => p.providerId === 'google.com'),
      message: formatted.message,
    };
  }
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
          ? 'এই ইমেইলে ইতিমধ্যেই একটি অ্যাকাউন্ট রয়েছে।'
          : 'An account with this email already exists.',
    };
  }
  if (code === 'auth/credential-already-in-use') {
    return {
      message:
        lang === 'bn'
          ? 'এই ইমেইল বা Google অ্যাকাউন্টটি ইতিমধ্যেই অন্য একটি অ্যাকাউন্টের সাথে যুক্ত।'
          : 'This email or Google credential is already linked to another account.',
    };
  }
  if (code === 'auth/provider-already-linked') {
    return {
      message:
        lang === 'bn'
          ? 'এই লগইন পদ্ধতিটি ইতিমধ্যেই আপনার অ্যাকাউন্টে যুক্ত আছে।'
          : 'This sign-in method is already linked to your account.',
    };
  }
  if (code === 'auth/requires-recent-login') {
    return {
      message:
        lang === 'bn'
          ? 'নিরাপত্তার জন্য সেশনটি একটু পুরোনো হয়েছে। নিচের বাটন থেকে ইমেইল লিংক পাঠান অথবা নতুন করে লগইন করে আবার চেষ্টা করুন।'
          : 'Your sign-in session is older than a few minutes. Send a quick verification link below or sign in again to save without an old password.',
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

  let displayMsg = rawMsg;
  if (rawMsg.startsWith('{') && rawMsg.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(rawMsg) as { error?: string; path?: string };
      if (parsed?.error) {
        displayMsg = parsed.path ? `${parsed.error} (${parsed.path})` : parsed.error;
      }
    } catch {
      // keep rawMsg
    }
  }

  return {
    message: displayMsg || (lang === 'bn' ? 'সাইন-ইন ব্যর্থ হয়েছে।' : 'Authentication failed.'),
  };
}
