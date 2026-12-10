import type {
  BusinessProfile,
  BusinessWorkspaceSummary,
  LedgerData,
  ThemeId,
  UserAccount,
} from '../types/ledger.ts';
import { createEmptyLedger } from './demoSeed.ts';
import {
  hydrateCloudLedger,
  mergeLedgers,
  sanitizeLedgerForCloud,
  stripUndefinedDeep,
  validateFirestorePayload,
} from './ledgerMerge.ts';
import { isValidThemeId } from './themeStudio.ts';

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
  theme: ThemeId;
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

export interface CloudBootstrapUser {
  uid: string;
  email?: string | null;
  displayName?: string | null;
}

export interface LocalMigrationCandidate {
  activeBusinessId?: string;
  ledgersByBusiness: Record<string, LedgerData>;
  deletedIdsByBusiness: Record<string, Record<string, string>>;
}

export interface CloudFirestoreAdapter {
  getUserDoc(uid: string, fromServer: boolean): Promise<CloudUserProfileDoc | null>;
  setUserDoc(uid: string, payload: Record<string, unknown>): Promise<void>;
  updateUserDoc(
    uid: string,
    payload: Record<string, unknown>,
    throwOnError?: boolean
  ): Promise<boolean>;
  listBusinessDocs(
    uid: string,
    fromServer: boolean
  ): Promise<Array<{ id: string; data: CloudBusinessDoc }>>;
  getBusinessDoc(
    uid: string,
    businessId: string,
    fromServer: boolean
  ): Promise<CloudBusinessDoc | null>;
  setBusinessDoc(
    uid: string,
    businessId: string,
    payload: Record<string, unknown>
  ): Promise<void>;
  updateBusinessDoc(
    uid: string,
    businessId: string,
    payload: Record<string, unknown>
  ): Promise<void>;
  serverTimestamp(): unknown;
  findLocalMigration?: (email: string) => Promise<LocalMigrationCandidate | null>;
  markLocalMigrated?: (email: string, uid: string) => Promise<void>;
}

export function isNavigatorOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

export function sanitizeId(raw: string, fallback = 'biz_default'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || fallback;
}

export function summarizeBusiness(id: string, ledger: LedgerData): BusinessWorkspaceSummary {
  return {
    id,
    businessName: String(ledger.profile?.businessName || '').slice(0, 160),
    theme: isValidThemeId(ledger.profile?.theme) ? ledger.profile.theme : 'emerald',
    language: ledger.profile?.language === 'bn' ? 'bn' : 'en',
    setupCompleted: !!ledger.profile?.setupCompleted,
  };
}

export function buildWorkspaceCreatePayload(
  uid: string,
  businessId: string,
  ledger: LedgerData,
  deletedIds: Record<string, string>,
  serverTimestampFn: () => unknown
) {
  const cleanLedger = sanitizeLedgerForCloud(ledger);
  return validateFirestorePayload(
    {
      uid,
      businessId,
      businessName: cleanLedger.profile.businessName,
      theme: cleanLedger.profile.theme,
      language: cleanLedger.profile.language,
      setupCompleted: cleanLedger.profile.setupCompleted,
      ledger: cleanLedger,
      deletedIds: stripUndefinedDeep(deletedIds || {}),
      createdAt: serverTimestampFn(),
      updatedAt: serverTimestampFn(),
    },
    'setDoc',
    `users/${uid}/businesses/${businessId}`,
    'workspace_create'
  );
}

export function buildWorkspaceUpdatePayload(
  ledger: LedgerData,
  deletedIds: Record<string, string>,
  docPath: string,
  serverTimestampFn: () => unknown
) {
  const cleanLedger = sanitizeLedgerForCloud(ledger);
  return validateFirestorePayload(
    {
      businessName: cleanLedger.profile.businessName,
      theme: cleanLedger.profile.theme,
      language: cleanLedger.profile.language,
      setupCompleted: cleanLedger.profile.setupCompleted,
      ledger: cleanLedger,
      deletedIds: stripUndefinedDeep(deletedIds || {}),
      updatedAt: serverTimestampFn(),
    },
    'updateDoc',
    docPath,
    'workspace_update'
  );
}

export async function runUserCloudBootstrapWithAdapter(
  adapter: CloudFirestoreAdapter,
  fbUser: CloudBootstrapUser,
  preferredFullName?: string,
  consumePendingName?: (email: string) => string | undefined
): Promise<CloudBootstrapResult> {
  const uid = fbUser.uid;
  const email = (fbUser.email || '').trim().toLowerCase() || 'user@accountsez.local';
  const pendingName = consumePendingName ? consumePendingName(email) : undefined;
  const fullName = (
    preferredFullName?.trim() ||
    pendingName ||
    fbUser.displayName?.trim() ||
    email.split('@')[0] ||
    'Business Owner'
  ).slice(0, 120);

  const online = isNavigatorOnline();
  const userPath = `users/${uid}`;
  const bizCollPath = `users/${uid}/businesses`;

  const userData = await adapter.getUserDoc(uid, online);
  const localMigration = adapter.findLocalMigration
    ? await adapter.findLocalMigration(email).catch(() => null)
    : null;
  let migratedLocalData = false;

  const createOrPreserveBusinessDoc = async (
    bizId: string,
    candidateLedger: LedgerData,
    delMap: Record<string, string>,
    ledgersOut: Record<string, LedgerData>,
    deletedOut: Record<string, Record<string, string>>
  ) => {
    // Idempotency guard: if a workspace document already exists on server/cache, preserve & hydrate it
    try {
      const existingData = await adapter.getBusinessDoc(uid, bizId, online);
      if (existingData?.ledger) {
        ledgersOut[bizId] = hydrateCloudLedger(existingData.ledger);
        deletedOut[bizId] = existingData.deletedIds || {};
        return;
      }
    } catch {
      // Proceed cleanly to creation if doc genuinely doesn't exist
    }

    const sanitized = sanitizeLedgerForCloud(candidateLedger);
    const createPayload = buildWorkspaceCreatePayload(
      uid,
      bizId,
      sanitized,
      delMap,
      () => adapter.serverTimestamp()
    );
    await adapter.setBusinessDoc(uid, bizId, createPayload);
    ledgersOut[bizId] = sanitized;
    deletedOut[bizId] = delMap;
  };

  if (!userData) {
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

    const userPayload = validateFirestorePayload(
      {
        uid,
        fullName,
        email,
        activeBusinessId: initialBizId,
        createdAt: adapter.serverTimestamp(),
        updatedAt: adapter.serverTimestamp(),
      },
      'setDoc',
      userPath,
      'user_create'
    );
    await adapter.setUserDoc(uid, userPayload);

    const ledgersByBusiness: Record<string, LedgerData> = {};
    const deletedIdsByBusiness: Record<string, Record<string, string>> = {};

    if (migrationBizEntries.length > 0) {
      for (const [rawId, localLedger] of migrationBizEntries) {
        const bizId = sanitizeId(rawId, 'biz_default');
        const delMap = localMigration?.deletedIdsByBusiness[rawId] || {};
        await createOrPreserveBusinessDoc(
          bizId,
          localLedger,
          delMap,
          ledgersByBusiness,
          deletedIdsByBusiness
        );
      }
      if (adapter.markLocalMigrated) {
        await adapter.markLocalMigrated(email, uid).catch(() => {});
      }
      migratedLocalData = true;
    } else {
      await createOrPreserveBusinessDoc(
        'biz_default',
        createEmptyLedger({ setupCompleted: false }),
        {},
        ledgersByBusiness,
        deletedIdsByBusiness
      );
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

  // Existing cloud user — load existing business documents and preserve all existing records
  const bizDocs = await adapter.listBusinessDocs(uid, online);
  const ledgersByBusiness: Record<string, LedgerData> = {};
  const deletedIdsByBusiness: Record<string, Record<string, string>> = {};

  for (const d of bizDocs) {
    if (d.data?.ledger) {
      // Non-destructively hydrate only missing defaults (e.g. empty invoiceRegistry on legacy docs)
      ledgersByBusiness[d.id] = hydrateCloudLedger(d.data.ledger);
      deletedIdsByBusiness[d.id] = d.data.deletedIds || {};
    }
  }

  // Also inspect explicit active/default doc directly before ever concluding no workspace exists
  if (Object.keys(ledgersByBusiness).length === 0) {
    const candidateId = sanitizeId(userData.activeBusinessId || 'biz_default', 'biz_default');
    try {
      const directData = await adapter.getBusinessDoc(uid, candidateId, online);
      if (directData?.ledger) {
        ledgersByBusiness[candidateId] = hydrateCloudLedger(directData.ledger);
        deletedIdsByBusiness[candidateId] = directData.deletedIds || {};
      }
    } catch {
      // Ignore direct probe failure; createOrPreserveBusinessDoc checks biz_default below too
    }
  }

  // Safe migration of any leftover un-migrated local records for this email
  if (localMigration && Object.keys(localMigration.ledgersByBusiness).length > 0) {
    for (const [rawId, localLedger] of Object.entries(localMigration.ledgersByBusiness)) {
      const bizId = sanitizeId(rawId, 'biz_default');
      const localDel = localMigration.deletedIdsByBusiness[rawId] || {};
      const existingCloud = ledgersByBusiness[bizId];
      const bizDocPath = `${bizCollPath}/${bizId}`;
      if (existingCloud) {
        const mergedDel = { ...(deletedIdsByBusiness[bizId] || {}), ...localDel };
        const merged = mergeLedgers(existingCloud, localLedger, mergedDel);
        const updatePayload = buildWorkspaceUpdatePayload(
          merged,
          mergedDel,
          bizDocPath,
          () => adapter.serverTimestamp()
        );
        await adapter.updateBusinessDoc(uid, bizId, updatePayload);
        ledgersByBusiness[bizId] = merged;
        deletedIdsByBusiness[bizId] = mergedDel;
      } else {
        await createOrPreserveBusinessDoc(
          bizId,
          localLedger,
          localDel,
          ledgersByBusiness,
          deletedIdsByBusiness
        );
      }
    }
    if (adapter.markLocalMigrated) {
      await adapter.markLocalMigrated(email, uid).catch(() => {});
    }
    migratedLocalData = true;
  }

  // Guarantee at least one workspace exists only if genuinely none exist
  if (Object.keys(ledgersByBusiness).length === 0) {
    await createOrPreserveBusinessDoc(
      'biz_default',
      createEmptyLedger({ setupCompleted: false }),
      {},
      ledgersByBusiness,
      deletedIdsByBusiness
    );
  }

  let activeBusinessId =
    userData.activeBusinessId || Object.keys(ledgersByBusiness)[0] || 'biz_default';
  if (!ledgersByBusiness[activeBusinessId]) {
    activeBusinessId = Object.keys(ledgersByBusiness)[0] || 'biz_default';
    const userUpdate = validateFirestorePayload(
      {
        activeBusinessId,
        updatedAt: adapter.serverTimestamp(),
      },
      'updateDoc',
      userPath,
      'user_update'
    );
    await adapter.updateUserDoc(uid, userUpdate, false);
  }

  if (fbUser.email && userData.email?.trim().toLowerCase() !== email) {
    const emailUpdate = validateFirestorePayload(
      {
        email,
        updatedAt: adapter.serverTimestamp(),
      },
      'updateDoc',
      userPath,
      'user_update'
    );
    await adapter.updateUserDoc(uid, emailUpdate, false);
  }

  const businesses = Object.entries(ledgersByBusiness).map(([id, l]) =>
    summarizeBusiness(id, l)
  );

  return {
    user: {
      id: uid,
      fullName: userData.fullName || fullName,
      email: fbUser.email ? email : userData.email || email,
    },
    activeBusinessId,
    businesses,
    ledgersByBusiness,
    deletedIdsByBusiness,
    migratedLocalData,
  };
}

export async function saveCloudBusinessWorkspaceWithAdapter(
  adapter: CloudFirestoreAdapter,
  uid: string,
  businessId: string,
  localLedger: LedgerData,
  localDeletedIds: Record<string, string>,
  mergeWithServerFirst = false
): Promise<{ ledger: LedgerData; deletedIds: Record<string, string> }> {
  const safeBizId = sanitizeId(businessId, 'biz_default');
  const path = `users/${uid}/businesses/${safeBizId}`;

  let finalLedger = sanitizeLedgerForCloud(localLedger);
  let finalDeleted = stripUndefinedDeep(localDeletedIds || {});
  let docExists = true;

  if (mergeWithServerFirst) {
    try {
      const existingData = await adapter.getBusinessDoc(uid, safeBizId, true);
      if (existingData) {
        finalDeleted = { ...(existingData.deletedIds || {}), ...finalDeleted };
        finalLedger = mergeLedgers(existingData.ledger, finalLedger, finalDeleted);
      } else {
        docExists = false;
      }
    } catch {
      // Fallback to normal update attempt below
    }
  }

  try {
    if (docExists) {
      const updatePayload = buildWorkspaceUpdatePayload(
        finalLedger,
        finalDeleted,
        path,
        () => adapter.serverTimestamp()
      );
      await adapter.updateBusinessDoc(uid, safeBizId, updatePayload);
    } else {
      const createPayload = buildWorkspaceCreatePayload(
        uid,
        safeBizId,
        finalLedger,
        finalDeleted,
        () => adapter.serverTimestamp()
      );
      await adapter.setBusinessDoc(uid, safeBizId, createPayload);
    }
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : '';
    if (
      code === 'not-found' ||
      msg.includes('No document to update') ||
      msg.includes('not-found') ||
      msg.includes('NOT_FOUND')
    ) {
      const createPayload = buildWorkspaceCreatePayload(
        uid,
        safeBizId,
        finalLedger,
        finalDeleted,
        () => adapter.serverTimestamp()
      );
      await adapter.setBusinessDoc(uid, safeBizId, createPayload);
    } else {
      throw err;
    }
  }

  return { ledger: finalLedger, deletedIds: finalDeleted };
}

export async function createCloudBusinessWithAdapter(
  adapter: CloudFirestoreAdapter,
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
      email: profile.email,
      address: profile.address,
      mfsAccounts: profile.mfsAccounts,
      language: profile.language,
      theme: profile.theme,
      themeGradient: profile.themeGradient,
      customTheme: profile.customTheme,
      fontSize: profile.fontSize,
      fontStyle: profile.fontStyle,
      setupCompleted: !!profile.setupCompleted,
    })
  );

  const createPayload = buildWorkspaceCreatePayload(
    uid,
    newBizId,
    newLedger,
    {},
    () => adapter.serverTimestamp()
  );
  await adapter.setBusinessDoc(uid, newBizId, createPayload);

  const userUpdate = validateFirestorePayload(
    {
      activeBusinessId: newBizId,
      updatedAt: adapter.serverTimestamp(),
    },
    'updateDoc',
    `users/${uid}`,
    'user_update'
  );
  await adapter.updateUserDoc(uid, userUpdate, true);

  return { activeBusinessId: newBizId, ledger: newLedger };
}

export async function switchCloudActiveBusinessWithAdapter(
  adapter: CloudFirestoreAdapter,
  uid: string,
  businessId: string
): Promise<void> {
  const safeBizId = sanitizeId(businessId, 'biz_default');
  const userUpdate = validateFirestorePayload(
    {
      activeBusinessId: safeBizId,
      updatedAt: adapter.serverTimestamp(),
    },
    'updateDoc',
    `users/${uid}`,
    'user_update'
  );
  await adapter.updateUserDoc(uid, userUpdate, true);
}
