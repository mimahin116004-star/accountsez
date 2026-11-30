import type { LedgerData } from '../types/ledger';
import { idbGet, idbSet, loadOfflineEnvelope } from './offlineDb';

const LOCAL_STORE_KEY = 'local_auth_ledger_store_v1';
const MIGRATED_EMAILS_KEY = 'accounts_ez_cloud_migrated_emails_v1';

interface LegacyLocalUser {
  id: string;
  fullName: string;
  email: string;
}

interface LegacyLocalStore {
  users?: Record<string, LegacyLocalUser>;
  ledgers?: Record<string, LedgerData>;
  ledgersByBusiness?: Record<string, Record<string, LedgerData>>;
  activeBusinessByUser?: Record<string, string>;
}

export interface LocalMigrationPayload {
  activeBusinessId?: string;
  ledgersByBusiness: Record<string, LedgerData>;
  deletedIdsByBusiness: Record<string, Record<string, string>>;
}

function hasMeaningfulLedgerData(l: LedgerData | undefined): boolean {
  if (!l) return false;
  return !!(
    l.profile?.setupCompleted ||
    l.profile?.businessName?.trim() ||
    (l.sales?.length || 0) > 0 ||
    (l.purchases?.length || 0) > 0 ||
    (l.products?.length || 0) > 0 ||
    (l.expenses?.length || 0) > 0 ||
    (l.openingInventory?.length || 0) > 0 ||
    (l.openingBalances?.cash || 0) !== 0 ||
    (l.openingBalances?.bank || 0) !== 0 ||
    (l.openingBalances?.bkash || 0) !== 0
  );
}

/**
 * Inspects browser IndexedDB (legacy localAuthFallback store + offlineDb active_envelope)
 * for any un-migrated business records belonging to `email` (never touching demo data).
 */
export async function findUnmigratedLocalDataForEmail(
  email: string
): Promise<LocalMigrationPayload | null> {
  const normEmail = email.trim().toLowerCase();
  if (!normEmail || normEmail === 'demo@accountsez.local') return null;

  const migratedMap = (await idbGet<Record<string, string>>(MIGRATED_EMAILS_KEY)) || {};
  if (migratedMap[normEmail]) return null;

  const foundLedgers: Record<string, LedgerData> = {};
  const foundDeleted: Record<string, Record<string, string>> = {};
  let preferredActiveId: string | undefined;

  // 1. Legacy localAuthFallback store
  const legacyStore = await idbGet<LegacyLocalStore>(LOCAL_STORE_KEY);
  const localUser = legacyStore?.users?.[normEmail];
  if (localUser && localUser.id !== 'usr_demo_bismillah') {
    const bizMap = legacyStore?.ledgersByBusiness?.[localUser.id] || {};
    for (const [bizId, ledger] of Object.entries(bizMap)) {
      if (hasMeaningfulLedgerData(ledger)) {
        foundLedgers[bizId] = ledger;
      }
    }
    const legacySingle = legacyStore?.ledgers?.[localUser.id];
    if (Object.keys(foundLedgers).length === 0 && hasMeaningfulLedgerData(legacySingle)) {
      foundLedgers.biz_default = legacySingle!;
    }
    preferredActiveId = legacyStore?.activeBusinessByUser?.[localUser.id];
  }

  // 2. Offline envelope for matching email
  const env = await loadOfflineEnvelope();
  if (
    env &&
    env.user?.email?.trim().toLowerCase() === normEmail &&
    env.user?.id !== 'usr_demo_bismillah'
  ) {
    if (env.ledgersByBusiness) {
      for (const [bizId, ledger] of Object.entries(env.ledgersByBusiness)) {
        if (hasMeaningfulLedgerData(ledger)) {
          const existing = foundLedgers[bizId];
          if (!existing || (ledger.lastModifiedAt || '') >= (existing.lastModifiedAt || '')) {
            foundLedgers[bizId] = ledger;
          }
        }
      }
    } else if (hasMeaningfulLedgerData(env.ledger)) {
      const bizId = env.activeBusinessId || 'biz_default';
      foundLedgers[bizId] = env.ledger;
    }

    if (env.deletedIdsByBusiness) {
      for (const [bizId, del] of Object.entries(env.deletedIdsByBusiness)) {
        foundDeleted[bizId] = { ...(foundDeleted[bizId] || {}), ...(del || {}) };
      }
    } else if (env.deletedIds) {
      const bizId = env.activeBusinessId || 'biz_default';
      foundDeleted[bizId] = { ...(foundDeleted[bizId] || {}), ...env.deletedIds };
    }
    if (!preferredActiveId && env.activeBusinessId) {
      preferredActiveId = env.activeBusinessId;
    }
  }

  if (Object.keys(foundLedgers).length === 0) {
    return null;
  }

  return {
    activeBusinessId: preferredActiveId,
    ledgersByBusiness: foundLedgers,
    deletedIdsByBusiness: foundDeleted,
  };
}

export async function markLocalDataMigratedForEmail(email: string, uid: string): Promise<void> {
  const normEmail = email.trim().toLowerCase();
  if (!normEmail) return;
  const migratedMap = (await idbGet<Record<string, string>>(MIGRATED_EMAILS_KEY)) || {};
  migratedMap[normEmail] = `${uid}:${new Date().toISOString()}`;
  await idbSet(MIGRATED_EMAILS_KEY, migratedMap);
}
