import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { AccountsEZLoader } from './components/AccountsEZLoader';
import { AppShell, ClosingTargetAlert } from './components/AppShell';
import { AuthCompletedPayload, AuthScreen } from './components/AuthScreen';
import { BusinessSetupWizard } from './components/BusinessSetupWizard';
import { CashBalanceView } from './components/CashBalanceView';
import { DailyTargetView } from './components/DailyTargetView';
import { DashboardView } from './components/DashboardView';
import { DismissibleOverlay } from './components/DismissibleOverlay';
import { InventoryView } from './components/InventoryView';
import { MonthlyFixedExpenseView } from './components/MonthlyFixedExpenseView';
import { PartiesDirectoryView } from './components/PartiesDirectoryView';
import { CreditRecordPatch, PayablesReceivablesView } from './components/PayablesReceivablesView';
import { PurchasesView } from './components/PurchasesView';
import { ReportsView } from './components/ReportsView';
import { SalesView } from './components/SalesView';
import { SettingsView } from './components/SettingsView';
import { auth } from './firebase';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type {
  BalanceAdjustment,
  BusinessProfile,
  BusinessWorkspaceSummary,
  CustomThemePalette,
  ExpenseCategory,
  ExpenseRecord,
  FontSizeId,
  FontStyleId,
  Language,
  LedgerData,
  ModuleId,
  OpeningBalanceEntry,
  OpeningInventoryItem,
  PartyAddressType,
  PaymentAllocation,
  PdfPlacedImage,
  Product,
  PurchaseTransaction,
  SaleTransaction,
  SavedParty,
  SettlementRecord,
  SupplySourceType,
  ThemeGradientId,
  ThemeId,
  TransferRecord,
  UnitType,
  UserAccount,
} from './types/ledger';
import {
  allocateGroupCreditEdit,
  GroupedCreditRecord,
  recomputeLedgerState,
  round2,
  sumPaymentCashMethods,
} from './utils/accounting';
import {
  applyDocumentTypography,
  normalizeFontSize,
  normalizeFontStyle,
} from './utils/typography';
import {
  createCloudBusiness,
  ensureUserCloudBootstrap,
  saveCloudBusinessWorkspace,
  subscribeUserBusinesses,
  switchCloudActiveBusiness,
} from './utils/cloudLedger';
import {
  containsBanglaChars,
  registerBilingualPair,
  syncCustomDictionaryEntries,
} from './utils/bilingualEngine';
import { containsEnglishLetters, normalizeBanglaNFC } from './utils/banglaInput';
import { formatDateDDMMYYYY, getDhakaMonthKey, getDhakaToday } from './utils/dateDhaka';
import { clampAttachmentScale } from './utils/imageAssets';
import { recordInvoicePreviewOrExport } from './utils/invoice';
import { evaluateLastThreeHoursWindow, getDhakaTimeInfo } from './utils/operationHours';
import {
  buildExitGuardHistoryState,
  buildModuleHistoryState,
  buildRootHistoryState,
  resolvePopStateDecision,
} from './utils/navigationHistory';
import { sanitizePdfPlacedImages } from './utils/pdfPageLayout';
import {
  applyGlobalPartyUpdate,
  deletePartyFromLedger,
  type GlobalPartyEditPayload,
} from './utils/partyDirectory';
import type { ProductGroupDescriptor } from './utils/productGrouping';
import { applyThemeToDocument } from './utils/themeStudio';
import { DEFAULT_MFS_ACCOUNTS } from './utils/demoSeed';
import {
  LOCAL_OFFLINE_TOKEN,
  localCreateBusiness,
  localDemoAuth,
  localSaveUserLedger,
  localSwitchBusiness,
} from './utils/localAuthFallback';
import { clearOfflineEnvelope, loadOfflineEnvelope, saveOfflineEnvelope } from './utils/offlineDb';

function buildBusinessSummary(id: string, l: LedgerData): BusinessWorkspaceSummary {
  return {
    id,
    businessName: l.profile.businessName || '',
    theme: l.profile.theme || 'emerald',
    language: l.profile.language || 'en',
    setupCompleted: !!l.profile.setupCompleted,
  };
}

function upsertBusinessSummaryList(
  existing: BusinessWorkspaceSummary[],
  id: string,
  l: LedgerData
): BusinessWorkspaceSummary[] {
  const summary = buildBusinessSummary(id, l);
  const idx = existing.findIndex((b) => b.id === id);
  if (idx >= 0) {
    return existing.map((b) => (b.id === id ? summary : b));
  }
  return [...existing, summary];
}

function upsertSavedParty(
  existing: SavedParty[] | undefined,
  role: 'customer' | 'supplier',
  info: {
    name: string;
    nameBn?: string;
    sourceType?: SupplySourceType;
    entityName?: string;
    entityNameBn?: string;
    phone?: string;
    email?: string;
    address?: string;
    addressBn?: string;
    addressType?: PartyAddressType;
  }
): SavedParty[] {
  const list = [...(existing || [])];
  const trimmedName = info.name.trim();
  if (!trimmedName) return list;
  const norm = trimmedName.toLowerCase();
  const nowIso = new Date().toISOString();
  const idx = list.findIndex((p) => p.name.trim().toLowerCase() === norm);
  const prev = idx >= 0 ? list[idx] : undefined;
  const cleanAddr = info.address?.trim() || prev?.address;
  const nextNameBn = info.nameBn?.trim() || prev?.nameBn;
  const nextEntity = info.entityName?.trim() || prev?.entityName;
  const nextEntityBn = info.entityNameBn?.trim() || prev?.entityNameBn;
  const nextAddrBn = info.addressBn?.trim() || (cleanAddr ? prev?.addressBn : undefined);
  const nextSourceType =
    role === 'supplier' ? info.sourceType || prev?.sourceType : undefined;
  const nextEntry: SavedParty = {
    id: prev ? prev.id : `${role === 'customer' ? 'cust' : 'sup'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    role,
    ...(nextSourceType ? { sourceType: nextSourceType } : {}),
    name: trimmedName,
    ...(nextNameBn ? { nameBn: nextNameBn } : {}),
    entityName: nextEntity || undefined,
    ...(nextEntityBn ? { entityNameBn: nextEntityBn } : {}),
    phone: info.phone?.trim() || prev?.phone || undefined,
    email: info.email?.trim() || prev?.email || undefined,
    address: cleanAddr || undefined,
    ...(nextAddrBn ? { addressBn: nextAddrBn } : {}),
    addressType: cleanAddr ? info.addressType || prev?.addressType : undefined,
    updatedAt: nowIso,
  };
  if (idx >= 0) {
    list[idx] = nextEntry;
  } else {
    list.push(nextEntry);
  }
  return list;
}

function readjustCreditPaymentAllocation(
  prev: PaymentAllocation,
  newTotalAmount: number,
  newCreditAmount: number,
  mfsIds: string[]
): PaymentAllocation {
  const newImmediatePaid = Math.max(0, round2(newTotalAmount - newCreditAmount));
  const currentImmediatePaid = sumPaymentCashMethods(prev, mfsIds);
  const delta = round2(newImmediatePaid - currentImmediatePaid);

  const next: PaymentAllocation = {
    cash: round2(prev.cash || 0),
    bank: round2(prev.bank || 0),
    bkash: round2(prev.bkash || 0),
    otherMfs: { ...(prev.otherMfs || {}) },
    credit: round2(newCreditAmount),
  };

  if (delta > 0.001) {
    next.cash = round2(next.cash + delta);
  } else if (delta < -0.001) {
    let toDeduct = round2(-delta);
    const takeFromCash = Math.min(next.cash, toDeduct);
    next.cash = round2(next.cash - takeFromCash);
    toDeduct = round2(toDeduct - takeFromCash);

    if (toDeduct > 0.001) {
      const takeFromBank = Math.min(next.bank, toDeduct);
      next.bank = round2(next.bank - takeFromBank);
      toDeduct = round2(toDeduct - takeFromBank);
    }
    if (toDeduct > 0.001) {
      const takeFromBkash = Math.min(next.bkash, toDeduct);
      next.bkash = round2(next.bkash - takeFromBkash);
      toDeduct = round2(toDeduct - takeFromBkash);
    }
    for (const id of mfsIds) {
      if (toDeduct <= 0.001) break;
      const cur = round2(next.otherMfs[id] || 0);
      const take = Math.min(cur, toDeduct);
      next.otherMfs[id] = round2(cur - take);
      toDeduct = round2(toDeduct - take);
    }
  }
  return next;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [booting, setBooting] = useState(true);
  const [token, setToken] = useState<string>('');
  const [isDemo, setIsDemo] = useState(false);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [ledger, setLedger] = useState<LedgerData | null>(null);
  const [deletedIds, setDeletedIds] = useState<Record<string, string>>({});
  const [activeBusinessId, setActiveBusinessId] = useState<string>('biz_default');
  const [businesses, setBusinesses] = useState<BusinessWorkspaceSummary[]>([]);
  const [ledgersByBusiness, setLedgersByBusiness] = useState<Record<string, LedgerData>>({});
  const [deletedIdsByBusiness, setDeletedIdsByBusiness] = useState<Record<string, Record<string, string>>>({});
  const [addingBusiness, setAddingBusiness] = useState(false);
  const [creatingBusiness, setCreatingBusiness] = useState(false);
  const [switchingBusiness, setSwitchingBusiness] = useState(false);
  const [migrationBanner, setMigrationBanner] = useState(false);

  const [hasPendingSync, setHasPendingSync] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const [authLang, setAuthLang] = useState<Language>('en');
  const [previewTheme, setPreviewTheme] = useState<ThemeId>('emerald');
  const [previewThemeConfig, setPreviewThemeConfig] = useState<{
    theme: ThemeId;
    themeGradient?: ThemeGradientId;
    customTheme?: CustomThemePalette;
  } | null>(null);
  const [previewFontSize, setPreviewFontSize] = useState<FontSizeId | null>(null);
  const [previewFontStyle, setPreviewFontStyle] = useState<FontStyleId | null>(null);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [openNewProductInPurchase, setOpenNewProductInPurchase] = useState(false);
  const [targetProductGroup, setTargetProductGroup] = useState<ProductGroupDescriptor | null>(null);
  const [targetPurchaseProductId, setTargetPurchaseProductId] = useState<string | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const historyInitializedRef = useRef(false);
  const allowExitRef = useRef(false);
  const activeModuleRef = useRef<ModuleId>('dashboard');
  activeModuleRef.current = activeModule;
  const [dhakaNow, setDhakaNow] = useState<Date>(() => new Date());
  const [dhakaToday, setDhakaToday] = useState<string>(() => getDhakaToday());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getDhakaMonthKey());

  const activeTheme: ThemeId =
    activeModule === 'settings' && previewThemeConfig
      ? previewThemeConfig.theme
      : ledger?.profile?.theme || previewTheme;
  const activeThemeGradient: ThemeGradientId | undefined =
    activeModule === 'settings' && previewThemeConfig
      ? previewThemeConfig.themeGradient
      : ledger?.profile?.themeGradient;
  const activeCustomTheme: CustomThemePalette | undefined =
    activeModule === 'settings' && previewThemeConfig
      ? previewThemeConfig.customTheme
      : ledger?.profile?.customTheme;
  const activeLang: Language = ledger?.profile?.language || authLang;
  const activeFontSize: FontSizeId = normalizeFontSize(
    activeModule === 'settings' && previewFontSize ? previewFontSize : ledger?.profile?.fontSize
  );
  const activeFontStyle: FontStyleId = normalizeFontStyle(
    activeModule === 'settings' && previewFontStyle ? previewFontStyle : ledger?.profile?.fontStyle
  );

  // Apply theme attribute, custom image-extracted palette variables & gradient tokens on <html>
  useEffect(() => {
    applyThemeToDocument(activeTheme, activeCustomTheme, activeThemeGradient);
  }, [activeTheme, activeCustomTheme, activeThemeGradient]);

  // Keep <html lang="..."> synced with active UI language
  useEffect(() => {
    document.documentElement.lang = activeLang;
  }, [activeLang]);

  // Apply font size & font style attributes on <html>
  useEffect(() => {
    applyDocumentTypography(activeFontSize, activeFontStyle);
  }, [activeFontSize, activeFontStyle]);

  // Keep user/business custom bilingual dictionary synced in the translation engine
  useEffect(() => {
    syncCustomDictionaryEntries(ledger?.profile?.customBilingualPairs);
  }, [ledger?.profile?.customBilingualPairs]);

  const handlePreviewTypography = useCallback(
    (fontSize: FontSizeId | null, fontStyle: FontStyleId | null) => {
      setPreviewFontSize(fontSize);
      setPreviewFontStyle(fontStyle);
    },
    []
  );

  const handlePreviewThemeConfig = useCallback(
    (
      config: {
        theme: ThemeId;
        themeGradient?: ThemeGradientId;
        customTheme?: CustomThemePalette;
      } | null
    ) => {
      setPreviewThemeConfig(config);
    },
    []
  );

  // Midnight (12:00 AM Asia/Dhaka) & closing-window clock refresh every 30s
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setDhakaNow(now);
      const nextToday = getDhakaToday();
      if (nextToday !== dhakaToday) {
        setDhakaToday(nextToday);
        setSelectedMonth((prev) => (prev === dhakaToday.slice(0, 7) ? nextToday.slice(0, 7) : prev));
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [dhakaToday]);

  // Cloud Firestore sync (or local IndexedDB persistence in Demo mode)
  const syncWithCloud = useCallback(
    async (
      targetLedger: LedgerData,
      targetDeleted: Record<string, string>,
      demoMode: boolean,
      activeUser: UserAccount,
      targetBizId: string,
      currentBusinesses: BusinessWorkspaceSummary[],
      currentLedgersMap: Record<string, LedgerData>,
      currentDeletedMap: Record<string, Record<string, string>>,
      mergeWithServerFirst = false
    ) => {
      const nextLedgersMap = { ...currentLedgersMap, [targetBizId]: targetLedger };
      const nextDeletedMap = { ...currentDeletedMap, [targetBizId]: targetDeleted };
      const nextBusinesses = upsertBusinessSummaryList(currentBusinesses, targetBizId, targetLedger);

      if (demoMode) {
        try {
          await localSaveUserLedger(activeUser.id, targetLedger, targetBizId);
          await saveOfflineEnvelope({
            user: activeUser,
            ledger: targetLedger,
            deletedIds: targetDeleted,
            activeBusinessId: targetBizId,
            businesses: nextBusinesses,
            ledgersByBusiness: nextLedgersMap,
            deletedIdsByBusiness: nextDeletedMap,
            hasPendingSync: false,
            lastSyncedAt: new Date().toISOString(),
          });
          setHasPendingSync(false);
        } catch {
          setHasPendingSync(true);
        }
        return;
      }

      if (!navigator.onLine || !auth.currentUser || auth.currentUser.uid !== activeUser.id) {
        setHasPendingSync(true);
        return;
      }

      setIsSyncing(true);
      try {
        const result = await saveCloudBusinessWorkspace(
          activeUser.id,
          targetBizId,
          targetLedger,
          targetDeleted,
          mergeWithServerFirst
        );
        const resolvedBusinesses = upsertBusinessSummaryList(
          currentBusinesses,
          targetBizId,
          result.ledger
        );
        const mergedMap = { ...nextLedgersMap, [targetBizId]: result.ledger };
        const mergedDelMap = { ...nextDeletedMap, [targetBizId]: result.deletedIds };

        setLedger(result.ledger);
        setDeletedIds(result.deletedIds);
        setBusinesses(resolvedBusinesses);
        setLedgersByBusiness(mergedMap);
        setDeletedIdsByBusiness(mergedDelMap);
        setHasPendingSync(false);

        await saveOfflineEnvelope({
          user: activeUser,
          ledger: result.ledger,
          deletedIds: result.deletedIds,
          activeBusinessId: targetBizId,
          businesses: resolvedBusinesses,
          ledgersByBusiness: mergedMap,
          deletedIdsByBusiness: mergedDelMap,
          hasPendingSync: false,
          lastSyncedAt: new Date().toISOString(),
        });
      } catch {
        setHasPendingSync(true);
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  // Track latest state in refs for async listeners
  const latestRef = useRef({
    ledger,
    deletedIds,
    token,
    isDemo,
    user,
    hasPendingSync,
    activeBusinessId,
    businesses,
    ledgersByBusiness,
    deletedIdsByBusiness,
  });
  latestRef.current = {
    ledger,
    deletedIds,
    token,
    isDemo,
    user,
    hasPendingSync,
    activeBusinessId,
    businesses,
    ledgersByBusiness,
    deletedIdsByBusiness,
  };

  // Initial bootstrap: ?autostart=1 Demo OR Firebase Auth persistent session + IndexedDB offline cache
  useEffect(() => {
    let cancelled = false;
    let unsubscribeAuth: (() => void) | undefined;

    async function boot() {
      const params = new URLSearchParams(window.location.search);
      const autostart = params.get('autostart') === '1';

      if (autostart) {
        try {
          const payload = await localDemoAuth();
          if (!cancelled) {
            const bizId = payload.activeBusinessId || 'biz_default';
            const map = { [bizId]: payload.ledger };
            const delMap = { [bizId]: {} };
            setToken(LOCAL_OFFLINE_TOKEN);
            setIsDemo(true);
            setUser(payload.user);
            setActiveBusinessId(bizId);
            setBusinesses(payload.businesses);
            setLedger(payload.ledger);
            setDeletedIds({});
            setLedgersByBusiness(map);
            setDeletedIdsByBusiness(delMap);
            setHasPendingSync(false);
            await saveOfflineEnvelope({
              user: payload.user,
              ledger: payload.ledger,
              deletedIds: {},
              activeBusinessId: bizId,
              businesses: payload.businesses,
              ledgersByBusiness: map,
              deletedIdsByBusiness: delMap,
              hasPendingSync: false,
              lastSyncedAt: new Date().toISOString(),
            });
          }
        } finally {
          if (!cancelled) setBooting(false);
        }
        return;
      }

      const offlineEnv = await loadOfflineEnvelope();
      if (!cancelled && offlineEnv) {
        const bizId = offlineEnv.activeBusinessId || 'biz_default';
        const bizList =
          offlineEnv.businesses && offlineEnv.businesses.length > 0
            ? offlineEnv.businesses
            : [buildBusinessSummary(bizId, offlineEnv.ledger)];
        const cachedDemo = offlineEnv.user.id === 'usr_demo_bismillah';
        setToken(cachedDemo ? LOCAL_OFFLINE_TOKEN : 'firebase-cloud-session');
        setIsDemo(cachedDemo);
        setUser(offlineEnv.user);
        setLedger(offlineEnv.ledger);
        setDeletedIds(offlineEnv.deletedIds || {});
        setActiveBusinessId(bizId);
        setBusinesses(bizList);
        setLedgersByBusiness(offlineEnv.ledgersByBusiness || { [bizId]: offlineEnv.ledger });
        setDeletedIdsByBusiness(offlineEnv.deletedIdsByBusiness || { [bizId]: offlineEnv.deletedIds || {} });
        setHasPendingSync(offlineEnv.hasPendingSync);
      }

      unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
        if (cancelled) return;

        // Keep explicit local demo mode untouched unless user explicitly signs in
        if (!fbUser) {
          if (latestRef.current.isDemo) {
            setBooting(false);
            return;
          }
          // If offline with a cached session, keep the offline workspace accessible
          if (!navigator.onLine && latestRef.current.user && latestRef.current.ledger) {
            setBooting(false);
            return;
          }
          // Online and signed out in Firebase -> clear stale cloud envelope
          if (offlineEnv && offlineEnv.user.id !== 'usr_demo_bismillah') {
            await clearOfflineEnvelope();
            if (!cancelled) {
              setToken('');
              setIsDemo(false);
              setUser(null);
              setLedger(null);
              setDeletedIds({});
              setBusinesses([]);
              setLedgersByBusiness({});
              setDeletedIdsByBusiness({});
              setHasPendingSync(false);
            }
          }
          if (!cancelled) setBooting(false);
          return;
        }

        try {
          const bootData = await ensureUserCloudBootstrap(fbUser);
          if (cancelled) return;

          const curOffline = await loadOfflineEnvelope();
          const hasOfflineMutationsForUser =
            !!curOffline && curOffline.hasPendingSync && curOffline.user.id === fbUser.uid;

          setToken('firebase-cloud-session');
          setIsDemo(false);
          setUser(bootData.user);
          if (bootData.migratedLocalData) {
            setMigrationBanner(true);
          }

          if (hasOfflineMutationsForUser && curOffline) {
            const offlineBizId = curOffline.activeBusinessId || bootData.activeBusinessId;
            setActiveBusinessId(offlineBizId);
            await syncWithCloud(
              curOffline.ledger,
              curOffline.deletedIds || {},
              false,
              bootData.user,
              offlineBizId,
              bootData.businesses,
              bootData.ledgersByBusiness,
              bootData.deletedIdsByBusiness,
              true
            );
          } else {
            const activeId = bootData.activeBusinessId;
            const activeLedger = bootData.ledgersByBusiness[activeId];
            const activeDeleted = bootData.deletedIdsByBusiness[activeId] || {};
            setActiveBusinessId(activeId);
            setBusinesses(bootData.businesses);
            setLedgersByBusiness(bootData.ledgersByBusiness);
            setDeletedIdsByBusiness(bootData.deletedIdsByBusiness);
            setLedger(activeLedger);
            setDeletedIds(activeDeleted);
            setHasPendingSync(false);
            await saveOfflineEnvelope({
              user: bootData.user,
              ledger: activeLedger,
              deletedIds: activeDeleted,
              activeBusinessId: activeId,
              businesses: bootData.businesses,
              ledgersByBusiness: bootData.ledgersByBusiness,
              deletedIdsByBusiness: bootData.deletedIdsByBusiness,
              hasPendingSync: false,
              lastSyncedAt: new Date().toISOString(),
            });
          }
        } catch (err) {
          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            console.error('[Cloud Bootstrap] Failed to initialize user workspace:', err);
          }
        } finally {
          if (!cancelled) setBooting(false);
        }
      });
    }

    void boot();
    return () => {
      cancelled = true;
      if (unsubscribeAuth) unsubscribeAuth();
    };
  }, [syncWithCloud]);

  // Real-time Cloud Firestore listener for multi-device / cross-browser updates
  useEffect(() => {
    if (isDemo || !user?.id || !isOnline) return;
    if (!auth.currentUser || auth.currentUser.uid !== user.id) return;

    const unsub = subscribeUserBusinesses(user.id, (payload) => {
      const cur = latestRef.current;
      if (cur.isDemo || cur.user?.id !== user.id) return;

      setBusinesses(payload.businesses);
      setLedgersByBusiness(payload.ledgersByBusiness);
      setDeletedIdsByBusiness(payload.deletedIdsByBusiness);

      const cloudActive = payload.ledgersByBusiness[cur.activeBusinessId];
      const cloudDeleted = payload.deletedIdsByBusiness[cur.activeBusinessId] || {};
      if (cloudActive && !cur.hasPendingSync) {
        if (cloudActive.lastModifiedAt !== cur.ledger?.lastModifiedAt) {
          setLedger(cloudActive);
          setDeletedIds(cloudDeleted);
          void saveOfflineEnvelope({
            user: cur.user,
            ledger: cloudActive,
            deletedIds: cloudDeleted,
            activeBusinessId: cur.activeBusinessId,
            businesses: payload.businesses,
            ledgersByBusiness: payload.ledgersByBusiness,
            deletedIdsByBusiness: payload.deletedIdsByBusiness,
            hasPendingSync: false,
            lastSyncedAt: new Date().toISOString(),
          });
        }
      }
    });

    return () => unsub();
  }, [isDemo, user?.id, isOnline]);

  // Automatically flush queued offline changes with merge-first protection when internet returns
  useEffect(() => {
    if (
      isOnline &&
      !latestRef.current.isDemo &&
      latestRef.current.hasPendingSync &&
      latestRef.current.ledger &&
      latestRef.current.user
    ) {
      void syncWithCloud(
        latestRef.current.ledger,
        latestRef.current.deletedIds,
        false,
        latestRef.current.user,
        latestRef.current.activeBusinessId,
        latestRef.current.businesses,
        latestRef.current.ledgersByBusiness,
        latestRef.current.deletedIdsByBusiness,
        true
      );
    }
  }, [isOnline, syncWithCloud]);

  // Unified ledger mutation helper: updates state, saves immediately to IndexedDB, and syncs to Firestore if online
  const mutateLedger = useCallback(
    (updater: (prev: LedgerData) => LedgerData, newlyDeletedIds?: string | string[]) => {
      const cur = latestRef.current;
      const baseLedger = cur.ledger;
      const curUser = cur.user;
      if (!baseLedger || !curUser) return;
      const updated: LedgerData = {
        ...updater(baseLedger),
        lastModifiedAt: new Date().toISOString(),
      };
      const delArray = Array.isArray(newlyDeletedIds)
        ? newlyDeletedIds
        : newlyDeletedIds
        ? [newlyDeletedIds]
        : [];
      const nowIso = new Date().toISOString();
      const nextDeleted = delArray.length > 0 ? { ...cur.deletedIds } : cur.deletedIds;
      for (const id of delArray) {
        nextDeleted[id] = nowIso;
      }

      const nextBusinesses = upsertBusinessSummaryList(cur.businesses, cur.activeBusinessId, updated);
      const nextLedgersMap = { ...cur.ledgersByBusiness, [cur.activeBusinessId]: updated };
      const nextDeletedMap = { ...cur.deletedIdsByBusiness, [cur.activeBusinessId]: nextDeleted };

      // Advance synchronous ref snapshot so consecutive same-tick calls (e.g. product rename + row update + invoice rekey) compose without stale-closure overwrites
      latestRef.current = {
        ...cur,
        ledger: updated,
        deletedIds: nextDeleted,
        businesses: nextBusinesses,
        ledgersByBusiness: nextLedgersMap,
        deletedIdsByBusiness: nextDeletedMap,
        hasPendingSync: true,
      };

      setLedger(updated);
      setDeletedIds(nextDeleted);
      setBusinesses(nextBusinesses);
      setLedgersByBusiness(nextLedgersMap);
      setDeletedIdsByBusiness(nextDeletedMap);
      setHasPendingSync(true);

      void saveOfflineEnvelope({
        user: curUser,
        ledger: updated,
        deletedIds: nextDeleted,
        activeBusinessId: cur.activeBusinessId,
        businesses: nextBusinesses,
        ledgersByBusiness: nextLedgersMap,
        deletedIdsByBusiness: nextDeletedMap,
        hasPendingSync: true,
        lastSyncedAt: null,
      }).then(() => {
        if (cur.isDemo || navigator.onLine) {
          void syncWithCloud(
            updated,
            nextDeleted,
            cur.isDemo,
            curUser,
            cur.activeBusinessId,
            nextBusinesses,
            nextLedgersMap,
            nextDeletedMap,
            false
          );
        }
      });
    },
    [syncWithCloud]
  );

  const ledgerState = useMemo(() => {
    if (!ledger) return null;
    return recomputeLedgerState(ledger, dhakaToday);
  }, [ledger, dhakaToday]);

  const closingTargetAlert = useMemo<ClosingTargetAlert | null>(() => {
    if (!ledger || !ledgerState || !ledger.profile.setupCompleted) return null;
    const { todayIso, minutesOfDay } = getDhakaTimeInfo(dhakaNow);
    const win = evaluateLastThreeHoursWindow({
      openTime: ledger.profile.businessOpenTime,
      closeTime: ledger.profile.businessCloseTime,
      nowMinutes: minutesOfDay,
    });
    if (!win.isInLastThreeHours) return null;

    const todayMonthKey = todayIso.slice(0, 7);
    const snap = ledgerState.months[todayMonthKey];
    if (!snap) return null;
    const dt = snap.dailyTarget;
    if (dt.isHolidayToday || dt.todaysTarget <= 0.005) return null;

    const todaysTarget = dt.todaysTarget;
    const todaysActualGp = dt.todaysActualGrossProfit;
    const diff = round2(todaysTarget - todaysActualGp);

    return {
      visible: true,
      isHolidayToday: false,
      todaysTarget,
      todaysActualGp,
      remainingToEarn: diff > 0.005 ? diff : 0,
      surplusAmount: diff <= 0.005 ? round2(-diff) : 0,
      openTime: win.openTime,
      closeTime: win.closeTime,
      minutesUntilClose: win.minutesUntilClose,
      dateIso: todayIso,
    };
  }, [ledger, ledgerState, dhakaNow]);

  const handleEnsureInvoiceRevision = useCallback(
    (
      kind: 'sale' | 'purchase',
      groupKey: string,
      contentHash: string
    ): { invoiceNumber: string; revisionCount: number } => {
      if (!ledger) {
        return {
          invoiceNumber: kind === 'sale' ? 'INV-S-0001' : 'INV-P-0001',
          revisionCount: 0,
        };
      }
      const nowIso = new Date().toISOString();
      const res = recordInvoicePreviewOrExport(
        ledger.invoiceRegistry,
        kind,
        groupKey,
        contentHash,
        nowIso
      );
      if (res.changed) {
        mutateLedger((prev) => {
          const check = recordInvoicePreviewOrExport(
            prev.invoiceRegistry,
            kind,
            groupKey,
            contentHash,
            nowIso
          );
          if (!check.changed) return prev;
          return {
            ...prev,
            invoiceRegistry: check.registry,
          };
        });
      }
      return {
        invoiceNumber: res.invoiceNumber,
        revisionCount: res.revisionCount,
      };
    },
    [ledger, mutateLedger]
  );

  const handleUpdateProfilePatch = useCallback(
    (patch: Partial<BusinessProfile>) => {
      mutateLedger((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
        },
      }));
    },
    [mutateLedger]
  );

  const handleUpdateInvoiceNumber = useCallback(
    (groupKey: string, nextInvoiceNumber: string, nextGroupKey?: string) => {
      const cleanNo = nextInvoiceNumber.trim().slice(0, 48);
      if (!cleanNo) return;
      const nowIso = new Date().toISOString();
      mutateLedger((prev) => {
        const base = prev.invoiceRegistry || { salesSeq: 0, purchasesSeq: 0, entries: {} };
        const entries = { ...(base.entries || {}) };
        const targetKey = nextGroupKey || groupKey;
        const existing = entries[groupKey] || entries[targetKey];
        if (nextGroupKey && nextGroupKey !== groupKey && entries[groupKey]) {
          delete entries[groupKey];
        }
        entries[targetKey] = {
          invoiceNumber: cleanNo,
          createdAt: existing?.createdAt || nowIso,
          contentHash: existing?.contentHash,
          revisionCount: existing?.revisionCount ?? 0,
          ...(existing?.customNote ? { customNote: existing.customNote } : {}),
          ...(existing?.customImageDataUrl ? { customImageDataUrl: existing.customImageDataUrl } : {}),
          ...(existing?.customImageDataUrl && existing?.customImageScale !== undefined
            ? { customImageScale: existing.customImageScale }
            : {}),
          ...(existing?.customImages?.length ? { customImages: existing.customImages } : {}),
          updatedAt: nowIso,
        };
        return {
          ...prev,
          invoiceRegistry: {
            ...base,
            entries,
          },
        };
      });
    },
    [mutateLedger]
  );

  const handleUpdateInvoiceNote = useCallback(
    (groupKey: string, customNote: string) => {
      const cleanNote = customNote.trim().slice(0, 800);
      const nowIso = new Date().toISOString();
      mutateLedger((prev) => {
        const base = prev.invoiceRegistry || { salesSeq: 0, purchasesSeq: 0, entries: {} };
        const entries = { ...(base.entries || {}) };
        const existing = entries[groupKey];
        entries[groupKey] = {
          invoiceNumber: existing?.invoiceNumber || '',
          createdAt: existing?.createdAt || nowIso,
          contentHash: existing?.contentHash,
          revisionCount: existing?.revisionCount ?? 0,
          ...(cleanNote ? { customNote: cleanNote } : {}),
          ...(existing?.customImageDataUrl ? { customImageDataUrl: existing.customImageDataUrl } : {}),
          ...(existing?.customImageDataUrl && existing?.customImageScale !== undefined
            ? { customImageScale: existing.customImageScale }
            : {}),
          ...(existing?.customImages?.length ? { customImages: existing.customImages } : {}),
          updatedAt: nowIso,
        };
        return {
          ...prev,
          invoiceRegistry: {
            ...base,
            entries,
          },
        };
      });
    },
    [mutateLedger]
  );

  const handleUpdateInvoiceImages = useCallback(
    (groupKey: string, customImages: PdfPlacedImage[]) => {
      const safeImages = sanitizePdfPlacedImages(customImages);
      const nowIso = new Date().toISOString();
      mutateLedger((prev) => {
        const base = prev.invoiceRegistry || { salesSeq: 0, purchasesSeq: 0, entries: {} };
        const entries = { ...(base.entries || {}) };
        const existing = entries[groupKey];
        const firstImg = safeImages[0];
        entries[groupKey] = {
          invoiceNumber: existing?.invoiceNumber || '',
          createdAt: existing?.createdAt || nowIso,
          contentHash: existing?.contentHash,
          revisionCount: existing?.revisionCount ?? 0,
          ...(existing?.customNote ? { customNote: existing.customNote } : {}),
          ...(firstImg
            ? {
                customImageDataUrl: firstImg.dataUrl,
                customImageScale: firstImg.scale,
                customImages: safeImages,
              }
            : {}),
          updatedAt: nowIso,
        };
        return {
          ...prev,
          invoiceRegistry: {
            ...base,
            entries,
          },
        };
      });
    },
    [mutateLedger]
  );

  const handleUpdateInvoiceImage = useCallback(
    (groupKey: string, customImageDataUrl: string | undefined, customImageScale?: number) => {
      const nowIso = new Date().toISOString();
      mutateLedger((prev) => {
        const base = prev.invoiceRegistry || { salesSeq: 0, purchasesSeq: 0, entries: {} };
        const entries = { ...(base.entries || {}) };
        const existing = entries[groupKey];
        const nextScale = customImageDataUrl
          ? customImageScale !== undefined
            ? clampAttachmentScale(customImageScale)
            : existing?.customImageScale !== undefined
            ? clampAttachmentScale(existing.customImageScale)
            : undefined
          : undefined;
        entries[groupKey] = {
          invoiceNumber: existing?.invoiceNumber || '',
          createdAt: existing?.createdAt || nowIso,
          contentHash: existing?.contentHash,
          revisionCount: existing?.revisionCount ?? 0,
          ...(existing?.customNote ? { customNote: existing.customNote } : {}),
          ...(customImageDataUrl ? { customImageDataUrl } : {}),
          ...(nextScale !== undefined ? { customImageScale: nextScale } : {}),
          updatedAt: nowIso,
        };
        return {
          ...prev,
          invoiceRegistry: {
            ...base,
            entries,
          },
        };
      });
    },
    [mutateLedger]
  );

  const handleUpdateInvoiceImageScale = useCallback(
    (groupKey: string, customImageScale: number) => {
      const clampedScale = clampAttachmentScale(customImageScale);
      const nowIso = new Date().toISOString();
      mutateLedger((prev) => {
        const base = prev.invoiceRegistry || { salesSeq: 0, purchasesSeq: 0, entries: {} };
        const entries = { ...(base.entries || {}) };
        const existing = entries[groupKey];
        if (!existing?.customImageDataUrl) return prev;
        entries[groupKey] = {
          invoiceNumber: existing.invoiceNumber || '',
          createdAt: existing.createdAt || nowIso,
          contentHash: existing.contentHash,
          revisionCount: existing.revisionCount ?? 0,
          ...(existing.customNote ? { customNote: existing.customNote } : {}),
          customImageDataUrl: existing.customImageDataUrl,
          customImageScale: clampedScale,
          ...(existing.customImages?.length ? { customImages: existing.customImages } : {}),
          updatedAt: nowIso,
        };
        return {
          ...prev,
          invoiceRegistry: {
            ...base,
            entries,
          },
        };
      });
    },
    [mutateLedger]
  );

  const handleQuickEditProduct = useCallback(
    (productId: string, patch: { name: string; nameBn?: string; unit: UnitType }) => {
      if (!ledger) return;
      const existing = ledger.products.find((p) => p.id === productId);
      if (!existing) return;
      const cleanName = normalizeBanglaNFC(patch.name).trim();
      const cleanUnit = normalizeBanglaNFC(patch.unit).trim() || existing.unit;
      if (!cleanName) return;

      let nextName = existing.name;
      let nextNameBn = existing.nameBn;

      if (activeLang === 'bn') {
        if (containsBanglaChars(cleanName)) {
          nextNameBn = cleanName;
          if (!containsEnglishLetters(existing.name)) {
            nextName = cleanName;
          } else {
            registerBilingualPair(existing.name, cleanName);
          }
        } else {
          nextName = cleanName;
        }
      } else {
        nextName = cleanName;
        if (patch.nameBn !== undefined) {
          nextNameBn = normalizeBanglaNFC(patch.nameBn).trim() || undefined;
        }
        if (nextNameBn && containsEnglishLetters(nextName)) {
          registerBilingualPair(nextName, nextNameBn);
        } else if (containsEnglishLetters(cleanName) && containsBanglaChars(existing.name)) {
          registerBilingualPair(cleanName, existing.name);
        }
      }

      mutateLedger((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === productId
            ? {
                ...p,
                name: nextName,
                ...(nextNameBn ? { nameBn: nextNameBn } : {}),
                unit: cleanUnit,
              }
            : p
        ),
        auditLog: [
          ...prev.auditLog,
          {
            id: `aud_${Date.now()}`,
            timestamp: new Date().toISOString(),
            action: 'edit',
            entityType: 'Product',
            summary: `Updated product ${cleanName} (${cleanUnit})`,
          },
        ],
      }));
    },
    [ledger, activeLang, mutateLedger]
  );

  const handleUpdatePartyProfile = useCallback(
    (payload: GlobalPartyEditPayload) => {
      mutateLedger((prev) => {
        const updated = applyGlobalPartyUpdate(prev, payload);
        return {
          ...updated,
          auditLog: [
            ...updated.auditLog,
            {
              id: `aud_${Date.now()}`,
              timestamp: new Date().toISOString(),
              action: 'edit',
              entityType: payload.role === 'customer' ? 'CustomerProfile' : 'SupplierProfile',
              summary: `Synced ${payload.role} profile ${payload.name}${
                payload.originalName && payload.originalName !== payload.name
                  ? ` (renamed from ${payload.originalName})`
                  : ''
              }`,
            },
          ],
        };
      });
    },
    [mutateLedger]
  );

  const handleDeleteParty = useCallback(
    (role: 'customer' | 'supplier', partyName: string) => {
      const curLedger = latestRef.current.ledger;
      if (!curLedger) return;
      const preview = deletePartyFromLedger(curLedger, role, partyName, {
        deleteTransactions: true,
      });
      if (preview.removedIds.length === 0 && curLedger === preview.nextLedger) return;
      mutateLedger(
        (prev) =>
          deletePartyFromLedger(prev, role, partyName, {
            deleteTransactions: true,
          }).nextLedger,
        preview.removedIds
      );
    },
    [mutateLedger]
  );

  const navigateToModule = useCallback((next: ModuleId) => {
    setExitConfirmOpen(false);
    if (next === activeModuleRef.current) return;
    if (typeof window !== 'undefined' && historyInitializedRef.current) {
      if (next === 'dashboard') {
        window.history.replaceState(buildExitGuardHistoryState(), '');
      } else {
        window.history.pushState(buildModuleHistoryState(next), '');
      }
    }
    setActiveModule(next);
  }, []);

  const isAuthenticatedWorkspace = Boolean(user && ledger?.profile.setupCompleted);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isAuthenticatedWorkspace) {
      historyInitializedRef.current = false;
      allowExitRef.current = false;
      setExitConfirmOpen(false);
      return;
    }

    if (!historyInitializedRef.current) {
      historyInitializedRef.current = true;
      allowExitRef.current = false;
      window.history.replaceState(buildRootHistoryState(), '');
      window.history.pushState(buildExitGuardHistoryState(), '');
    }

    const handlePopState = (event: PopStateEvent) => {
      if (allowExitRef.current) return;
      const decision = resolvePopStateDecision(event.state, activeModuleRef.current);
      if (decision.action === 'navigate') {
        setExitConfirmOpen(false);
        setActiveModule(decision.moduleId);
        if (event.state && typeof event.state === 'object' && 'aezRoot' in event.state) {
          window.history.pushState(buildExitGuardHistoryState(), '');
        }
      } else if (decision.action === 'show-exit-confirm') {
        setExitConfirmOpen(true);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isAuthenticatedWorkspace]);

  const handleUpdateProductGrouping = useCallback(
    (payload: {
      customProductClusters: NonNullable<LedgerData['customProductClusters']>;
      dismissedAutoClusterKeys: string[];
      products?: Product[];
      auditSummary: string;
    }) => {
      mutateLedger((prev) => ({
        ...prev,
        ...(payload.products ? { products: payload.products } : {}),
        customProductClusters: payload.customProductClusters,
        dismissedAutoClusterKeys: payload.dismissedAutoClusterKeys,
        auditLog: [
          ...prev.auditLog,
          {
            id: `aud_${Date.now()}`,
            timestamp: new Date().toISOString(),
            action: 'edit',
            entityType: 'ProductGroup',
            summary: payload.auditSummary,
          },
        ],
      }));
    },
    [mutateLedger]
  );

  // Keep selectedMonth valid
  useEffect(() => {
    if (ledgerState && !ledgerState.months[selectedMonth]) {
      setSelectedMonth(ledgerState.currentMonthKey);
    }
  }, [ledgerState, selectedMonth]);

  const handleAuthenticated = async (payload: AuthCompletedPayload) => {
    const bizId = payload.activeBusinessId || 'biz_default';
    const bizList =
      payload.businesses && payload.businesses.length > 0
        ? payload.businesses
        : [buildBusinessSummary(bizId, payload.ledger)];
    const map = payload.ledgersByBusiness || { [bizId]: payload.ledger };
    const delMap = payload.deletedIdsByBusiness || { [bizId]: {} };
    const activeDel = delMap[bizId] || {};

    setToken(payload.token);
    setIsDemo(!!payload.isDemo);
    setUser(payload.user);
    setActiveBusinessId(bizId);
    setBusinesses(bizList);
    setLedger(payload.ledger);
    setDeletedIds(activeDel);
    setLedgersByBusiness(map);
    setDeletedIdsByBusiness(delMap);
    setHasPendingSync(false);
    setAddingBusiness(false);
    setMigrationBanner(!!payload.migratedLocalData);
    setActiveModule('dashboard');
    setSelectedMonth(getDhakaMonthKey());
    await saveOfflineEnvelope({
      user: payload.user,
      ledger: payload.ledger,
      deletedIds: activeDel,
      activeBusinessId: bizId,
      businesses: bizList,
      ledgersByBusiness: map,
      deletedIdsByBusiness: delMap,
      hasPendingSync: false,
      lastSyncedAt: new Date().toISOString(),
    });
  };

  const handleSwitchBusiness = async (targetBizId: string) => {
    if (!user || !ledger || targetBizId === activeBusinessId) return;

    const currentMap = { ...ledgersByBusiness, [activeBusinessId]: ledger };
    const currentDelMap = { ...deletedIdsByBusiness, [activeBusinessId]: deletedIds };

    setSwitchingBusiness(true);
    try {
      if (isDemo || token === LOCAL_OFFLINE_TOKEN) {
        const res = await localSwitchBusiness(user.id, targetBizId);
        if (res.ok) {
          const nextMap = { ...currentMap, [res.activeBusinessId]: res.ledger };
          setActiveBusinessId(res.activeBusinessId);
          setBusinesses(res.businesses);
          setLedger(res.ledger);
          setDeletedIds(currentDelMap[res.activeBusinessId] || {});
          setLedgersByBusiness(nextMap);
          setDeletedIdsByBusiness(currentDelMap);
          setActiveModule('dashboard');
          setSelectedMonth(getDhakaMonthKey());
          await saveOfflineEnvelope({
            user,
            ledger: res.ledger,
            deletedIds: currentDelMap[res.activeBusinessId] || {},
            activeBusinessId: res.activeBusinessId,
            businesses: res.businesses,
            ledgersByBusiness: nextMap,
            deletedIdsByBusiness: currentDelMap,
            hasPendingSync: false,
            lastSyncedAt: new Date().toISOString(),
          });
        }
        return;
      }

      const cachedTarget = currentMap[targetBizId];
      if (!cachedTarget) return;

      if (hasPendingSync && navigator.onLine) {
        await syncWithCloud(
          ledger,
          deletedIds,
          false,
          user,
          activeBusinessId,
          businesses,
          currentMap,
          currentDelMap,
          true
        );
      }

      if (navigator.onLine) {
        await switchCloudActiveBusiness(user.id, targetBizId).catch(() => {});
      }

      const cachedDel = currentDelMap[targetBizId] || {};
      setActiveBusinessId(targetBizId);
      setLedger(cachedTarget);
      setDeletedIds(cachedDel);
      setActiveModule('dashboard');
      setSelectedMonth(getDhakaMonthKey());
      await saveOfflineEnvelope({
        user,
        ledger: cachedTarget,
        deletedIds: cachedDel,
        activeBusinessId: targetBizId,
        businesses,
        ledgersByBusiness: currentMap,
        deletedIdsByBusiness: currentDelMap,
        hasPendingSync: false,
        lastSyncedAt: new Date().toISOString(),
      });
    } finally {
      setSwitchingBusiness(false);
    }
  };

  const handleCreateBusiness = async (profile: BusinessProfile) => {
    if (!user) return;
    const currentMap = ledger ? { ...ledgersByBusiness, [activeBusinessId]: ledger } : ledgersByBusiness;
    const currentDelMap = ledger ? { ...deletedIdsByBusiness, [activeBusinessId]: deletedIds } : deletedIdsByBusiness;

    const applyCreated = async (
      newBizId: string,
      newBusinesses: BusinessWorkspaceSummary[],
      newLedger: LedgerData
    ) => {
      const nextMap = { ...currentMap, [newBizId]: newLedger };
      const nextDelMap = { ...currentDelMap, [newBizId]: {} };
      setActiveBusinessId(newBizId);
      setBusinesses(newBusinesses);
      setLedger(newLedger);
      setDeletedIds({});
      setLedgersByBusiness(nextMap);
      setDeletedIdsByBusiness(nextDelMap);
      setHasPendingSync(false);
      setAddingBusiness(false);
      setActiveModule('dashboard');
      setSelectedMonth(newLedger.profile.initialMonthKey || getDhakaMonthKey());
      await saveOfflineEnvelope({
        user,
        ledger: newLedger,
        deletedIds: {},
        activeBusinessId: newBizId,
        businesses: newBusinesses,
        ledgersByBusiness: nextMap,
        deletedIdsByBusiness: nextDelMap,
        hasPendingSync: false,
        lastSyncedAt: new Date().toISOString(),
      });
    };

    setCreatingBusiness(true);
    try {
      if (isDemo || token === LOCAL_OFFLINE_TOKEN) {
        const created = await localCreateBusiness(user.id, profile);
        await applyCreated(created.activeBusinessId, created.businesses, created.ledger);
        return;
      }

      const created = await createCloudBusiness(user.id, profile);
      const nextBusinesses = upsertBusinessSummaryList(businesses, created.activeBusinessId, created.ledger);
      await applyCreated(created.activeBusinessId, nextBusinesses, created.ledger);
    } finally {
      setCreatingBusiness(false);
    }
  };

  const handleLogout = async () => {
    if (!isDemo && navigator.onLine && user && ledger && hasPendingSync) {
      try {
        await saveCloudBusinessWorkspace(user.id, activeBusinessId, ledger, deletedIds, true);
      } catch {
        // Proceed with logout even if final flush fails
      }
    }
    if (!isDemo) {
      try {
        await signOut(auth);
      } catch {
        // ignore
      }
    }
    await clearOfflineEnvelope();
    setToken('');
    setIsDemo(false);
    setUser(null);
    setLedger(null);
    setDeletedIds({});
    setBusinesses([]);
    setActiveBusinessId('biz_default');
    setLedgersByBusiness({});
    setDeletedIdsByBusiness({});
    setAddingBusiness(false);
    setMigrationBanner(false);
    setHasPendingSync(false);
    setActiveModule('dashboard');
  };

  if (booting) {
    return (
      <AccountsEZLoader
        variant="fullscreen"
        label={
          activeLang === 'bn'
            ? 'আপনার হিসাবের কর্মক্ষেত্র চালু হচ্ছে...'
            : 'Loading your workspace...'
        }
        sublabel={
          activeLang === 'bn'
            ? 'বিক্রয়, মজুদ ও ব্যালেন্স প্রস্তুত করা হচ্ছে'
            : 'Preparing sales, inventory & ledger balances'
        }
      />
    );
  }

  if (!user || !ledger || !ledgerState) {
    return (
      <AuthScreen
        lang={authLang}
        onToggleLang={() => setAuthLang((l) => (l === 'en' ? 'bn' : 'en'))}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (addingBusiness) {
    return (
      <BusinessSetupWizard
        isAdditionalBusiness
        submitting={creatingBusiness}
        onCancel={() => setAddingBusiness(false)}
        initialProfile={{
          businessName: '',
          phone: ledger.profile.phone || '',
          mfsAccounts: DEFAULT_MFS_ACCOUNTS,
          language: activeLang,
          theme: activeTheme,
          setupCompleted: false,
          initialMonthKey: getDhakaMonthKey(),
          customHolidays: {},
          removedDefaultHolidays: {},
          expenseCategories: ledger.profile.expenseCategories,
        }}
        onPreviewLang={(l) => setAuthLang(l)}
        onPreviewTheme={(th) => setPreviewTheme(th)}
        onComplete={(profile) => {
          void handleCreateBusiness(profile);
        }}
      />
    );
  }

  if (!ledger.profile.setupCompleted) {
    return (
      <BusinessSetupWizard
        initialProfile={ledger.profile}
        onPreviewLang={(l) => setAuthLang(l)}
        onPreviewTheme={(th) => setPreviewTheme(th)}
        onComplete={(profile) => {
          mutateLedger((prev) => ({
            ...prev,
            profile,
            auditLog: [
              ...prev.auditLog,
              {
                id: `aud_${Date.now()}`,
                timestamp: new Date().toISOString(),
                action: 'create',
                entityType: 'BusinessSetup',
                summary: `Completed initial setup for ${profile.businessName}`,
              },
            ],
          }));
        }}
      />
    );
  }

  const monthSnapshot = ledgerState.months[selectedMonth] || ledgerState.months[ledgerState.currentMonthKey];
  const enabledOtherMfsIds = ledger.profile.mfsAccounts
    .filter((m) => m.enabled && m.id !== 'bkash')
    .map((m) => m.id);

  const handleUpdateGroupCreditRecord = (
    kind: 'ap' | 'ar',
    group: GroupedCreditRecord,
    patch: CreditRecordPatch
  ) => {
    const allocations = allocateGroupCreditEdit(group, patch.totalAmount, patch.creditAmount);
    const allocMap = new Map(allocations.map((a) => [a.id, a]));
    if (allocMap.size === 0) return;

    mutateLedger((prev) => {
      const nowIso = new Date().toISOString();
      if (kind === 'ap') {
        return {
          ...prev,
          purchases: prev.purchases.map((p) => {
            const alloc = allocMap.get(p.id);
            if (!alloc) return p;
            const nextPayments = readjustCreditPaymentAllocation(
              p.payments,
              alloc.totalAmount,
              alloc.creditAmount,
              enabledOtherMfsIds
            );
            return {
              ...p,
              totalPrice: round2(alloc.totalAmount),
              payments: nextPayments,
              expectedPaymentDate: patch.dueDate,
              note: patch.note,
              updatedAt: nowIso,
            };
          }),
          auditLog: [
            ...prev.auditLog,
            {
              id: `aud_${Date.now()}`,
              timestamp: nowIso,
              action: 'edit',
              entityType: 'Payable',
              summary: `Updated payable for ${group.partyName} (${formatDateDDMMYYYY(group.date)} · Bill: ${patch.totalAmount}, Payable: ${patch.creditAmount})`,
            },
          ],
        };
      }

      return {
        ...prev,
        sales: prev.sales.map((s) => {
          const alloc = allocMap.get(s.id);
          if (!alloc) return s;
          const nextPayments = readjustCreditPaymentAllocation(
            s.payments,
            alloc.totalAmount,
            alloc.creditAmount,
            enabledOtherMfsIds
          );
          return {
            ...s,
            totalPrice: round2(alloc.totalAmount),
            payments: nextPayments,
            expectedCollectionDate: patch.dueDate,
            note: patch.note,
            updatedAt: nowIso,
          };
        }),
        auditLog: [
          ...prev.auditLog,
          {
            id: `aud_${Date.now()}`,
            timestamp: nowIso,
            action: 'edit',
            entityType: 'Receivable',
            summary: `Updated receivable for ${group.partyName} (${formatDateDDMMYYYY(group.date)} · Bill: ${patch.totalAmount}, Receivable: ${patch.creditAmount})`,
          },
        ],
      };
    });
  };

  return (
    <AppShell
      businessName={ledger.profile.businessName}
      businessNameBn={ledger.profile.businessNameBn}
      businessLogoUrl={ledger.profile.logoPngDataUrl}
      userFullName={user.fullName}
      businesses={businesses}
      activeBusinessId={activeBusinessId}
      onSwitchBusiness={(id) => {
        void handleSwitchBusiness(id);
      }}
      onAddBusiness={() => setAddingBusiness(true)}
      activeModule={activeModule}
      onNavigate={navigateToModule}
      selectedMonth={monthSnapshot.monthKey}
      availableMonths={ledgerState.orderedMonthKeys}
      onSelectMonth={setSelectedMonth}
      lang={activeLang}
      onToggleLang={() => {
        const nextLang: Language = activeLang === 'en' ? 'bn' : 'en';
        mutateLedger((prev) => ({
          ...prev,
          profile: { ...prev.profile, language: nextLang },
        }));
      }}
      isOnline={isOnline}
      hasPendingSync={hasPendingSync}
      isSyncing={isSyncing || switchingBusiness}
      onManualSync={() => {
        if (ledger && user) {
          void syncWithCloud(
            ledger,
            deletedIds,
            isDemo,
            user,
            activeBusinessId,
            businesses,
            ledgersByBusiness,
            deletedIdsByBusiness,
            true
          );
        }
      }}
      onLogout={handleLogout}
      closingTargetAlert={closingTargetAlert}
    >
      {migrationBanner && (
        <div
          role="status"
          className="no-print mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 flex items-center justify-between gap-3 text-xs font-medium text-emerald-900"
        >
          <span>
            {activeLang === 'bn'
              ? 'এই ব্রাউজারে আগে সংরক্ষিত ব্যবসার হিসাবগুলো আপনার ক্লাউড অ্যাকাউন্টে নিরাপদে যুক্ত হয়েছে।'
              : 'Existing local records from this browser were safely synced to your cloud account.'}
          </span>
          <button
            type="button"
            onClick={() => setMigrationBanner(false)}
            aria-label={activeLang === 'bn' ? 'বিজ্ঞপ্তি বন্ধ করুন' : 'Dismiss migration notice'}
            className="min-w-[28px] min-h-[28px] rounded hover:bg-emerald-100 inline-flex items-center justify-center font-bold cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {activeModule === 'dashboard' && (
        <DashboardView
          businessName={ledger.profile.businessName}
          ledger={ledger}
          monthSnapshot={monthSnapshot}
          ledgerState={ledgerState}
          mfsAccounts={ledger.profile.mfsAccounts}
          lang={activeLang}
          isRefreshing={isSyncing || switchingBusiness}
          onNavigate={navigateToModule}
          onUpdatePartyProfile={handleUpdatePartyProfile}
        />
      )}

      {activeModule === 'sales' && (
        <SalesView
          ledger={ledger}
          ledgerState={ledgerState}
          activeBusinessId={activeBusinessId}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          onGoToInventory={() => navigateToModule('inventory')}
          onQuickEditProduct={handleQuickEditProduct}
          onEnsureInvoiceRevision={handleEnsureInvoiceRevision}
          onUpdateInvoiceNumber={handleUpdateInvoiceNumber}
          onUpdateInvoiceNote={handleUpdateInvoiceNote}
          onUpdateInvoiceImage={handleUpdateInvoiceImage}
          onUpdateInvoiceImageScale={handleUpdateInvoiceImageScale}
          onUpdateInvoiceImages={handleUpdateInvoiceImages}
          onUpdateProfilePatch={handleUpdateProfilePatch}
          onUpdatePartyProfile={handleUpdatePartyProfile}
          onSaveSales={(
            salesList: SaleTransaction[],
            isEdit: boolean,
            frequentCustomer?: {
              name: string;
              nameBn?: string;
              entityName?: string;
              entityNameBn?: string;
              phone?: string;
              email?: string;
              address?: string;
              addressBn?: string;
              addressType?: PartyAddressType;
            } | null,
            replacedIds?: string[]
          ) => {
            if (salesList.length === 0) return;
            const replaceList =
              replacedIds && replacedIds.length > 0
                ? replacedIds
                : isEdit
                ? [salesList[0].id]
                : [];
            const replaceSet = new Set(replaceList);
            const newIdsSet = new Set(salesList.map((s) => s.id));
            const removedIds = replaceList.filter((id) => !newIdsSet.has(id));
            const removedSet = new Set(removedIds);

            mutateLedger(
              (prev) => {
                let nextSales: SaleTransaction[];
                if (isEdit && replaceSet.size > 0) {
                  const firstIdx = prev.sales.findIndex((s) => replaceSet.has(s.id));
                  const remaining = prev.sales.filter((s) => !replaceSet.has(s.id));
                  if (firstIdx >= 0) {
                    const insertAt = prev.sales
                      .slice(0, firstIdx)
                      .filter((s) => !replaceSet.has(s.id)).length;
                    nextSales = [
                      ...remaining.slice(0, insertAt),
                      ...salesList,
                      ...remaining.slice(insertAt),
                    ];
                  } else {
                    nextSales = [...remaining, ...salesList];
                  }
                } else {
                  nextSales = [...prev.sales, ...salesList];
                }
                const nextSettlements =
                  removedSet.size > 0
                    ? prev.settlements.filter(
                        (st) => !(st.kind === 'ar' && removedSet.has(st.referenceId))
                      )
                    : prev.settlements;
                const nextSavedCustomers = frequentCustomer
                  ? upsertSavedParty(prev.savedCustomers, 'customer', frequentCustomer)
                  : prev.savedCustomers;
                const sumPrice = round2(salesList.reduce((acc, s) => acc + s.totalPrice, 0));
                return {
                  ...prev,
                  sales: nextSales,
                  settlements: nextSettlements,
                  savedCustomers: nextSavedCustomers,
                  auditLog: [
                    ...prev.auditLog,
                    {
                      id: `aud_${Date.now()}`,
                      timestamp: new Date().toISOString(),
                      action: isEdit ? 'edit' : 'create',
                      entityType: 'Sale',
                      summary: `${isEdit ? 'Edited' : 'Recorded'} sale to ${salesList[0].customerName} (${salesList.length} item${salesList.length > 1 ? 's' : ''}, ${sumPrice})`,
                    },
                  ],
                };
              },
              removedIds.length > 0 ? removedIds : undefined
            );
            setSelectedMonth(salesList[0].date.slice(0, 7));
          }}
          onDeleteSale={(saleId: string) => {
            const target = ledger.sales.find((s) => s.id === saleId);
            mutateLedger(
              (prev) => ({
                ...prev,
                sales: prev.sales.filter((s) => s.id !== saleId),
                settlements: prev.settlements.filter(
                  (st) => !(st.kind === 'ar' && st.referenceId === saleId)
                ),
                auditLog: [
                  ...prev.auditLog,
                  {
                    id: `aud_${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    action: 'delete',
                    entityType: 'Sale',
                    summary: `Deleted sale ${target?.customerName || saleId} (${target?.totalPrice || 0})`,
                  },
                ],
              }),
              saleId
            );
          }}
        />
      )}

      {activeModule === 'purchases' && (
        <PurchasesView
          ledger={ledger}
          ledgerState={ledgerState}
          activeBusinessId={activeBusinessId}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          onGoToInventory={() => navigateToModule('inventory')}
          onQuickEditProduct={handleQuickEditProduct}
          openNewProductOnEnter={openNewProductInPurchase}
          targetProductGroup={targetProductGroup}
          targetProductId={targetPurchaseProductId}
          onTargetProductConsumed={() => setTargetPurchaseProductId(null)}
          onClearTargetProductGroup={() => setTargetProductGroup(null)}
          onNewProductIntentConsumed={() => setOpenNewProductInPurchase(false)}
          onEnsureInvoiceRevision={handleEnsureInvoiceRevision}
          onUpdateInvoiceNumber={handleUpdateInvoiceNumber}
          onUpdateInvoiceNote={handleUpdateInvoiceNote}
          onUpdateInvoiceImage={handleUpdateInvoiceImage}
          onUpdateInvoiceImageScale={handleUpdateInvoiceImageScale}
          onUpdateInvoiceImages={handleUpdateInvoiceImages}
          onUpdateProfilePatch={handleUpdateProfilePatch}
          onUpdatePartyProfile={handleUpdatePartyProfile}
          onDismissOutOfStockReminder={(productId: string) => {
            mutateLedger((prev) => {
              const cur = prev.profile.dismissedOutOfStockIds || [];
              if (cur.includes(productId)) return prev;
              return {
                ...prev,
                profile: {
                  ...prev.profile,
                  dismissedOutOfStockIds: [...cur, productId],
                },
              };
            });
          }}
          onSavePurchases={(
            purchaseList: PurchaseTransaction[],
            isEdit: boolean,
            newProducts: Product[],
            supplierInfo?: {
              name: string;
              nameBn?: string;
              sourceType?: SupplySourceType;
              entityName?: string;
              entityNameBn?: string;
              phone?: string;
              email?: string;
              address?: string;
              addressBn?: string;
              addressType?: PartyAddressType;
            },
            replacedIds?: string[]
          ) => {
            if (purchaseList.length === 0) return;
            const replaceList =
              replacedIds && replacedIds.length > 0
                ? replacedIds
                : isEdit
                ? [purchaseList[0].id]
                : [];
            const replaceSet = new Set(replaceList);
            const newIdsSet = new Set(purchaseList.map((p) => p.id));
            const removedIds = replaceList.filter((id) => !newIdsSet.has(id));
            const removedSet = new Set(removedIds);

            mutateLedger(
              (prev) => {
                const existingProdIds = new Set(prev.products.map((pr) => pr.id));
                const mergedProducts = [...prev.products];
                for (const np of newProducts) {
                  if (!existingProdIds.has(np.id)) {
                    mergedProducts.push(np);
                    existingProdIds.add(np.id);
                  }
                }

                let nextPurchases: PurchaseTransaction[];
                if (isEdit && replaceSet.size > 0) {
                  const firstIdx = prev.purchases.findIndex((p) => replaceSet.has(p.id));
                  const remaining = prev.purchases.filter((p) => !replaceSet.has(p.id));
                  if (firstIdx >= 0) {
                    const insertAt = prev.purchases
                      .slice(0, firstIdx)
                      .filter((p) => !replaceSet.has(p.id)).length;
                    nextPurchases = [
                      ...remaining.slice(0, insertAt),
                      ...purchaseList,
                      ...remaining.slice(insertAt),
                    ];
                  } else {
                    nextPurchases = [...remaining, ...purchaseList];
                  }
                } else {
                  nextPurchases = [...prev.purchases, ...purchaseList];
                }

                const nextSettlements =
                  removedSet.size > 0
                    ? prev.settlements.filter(
                        (st) => !(st.kind === 'ap' && removedSet.has(st.referenceId))
                      )
                    : prev.settlements;

                const restockedIds = new Set(purchaseList.map((p) => p.productId));
                const nextDismissed = (prev.profile.dismissedOutOfStockIds || []).filter(
                  (id) => !restockedIds.has(id)
                );

                const nextSavedSuppliers = supplierInfo
                  ? upsertSavedParty(prev.savedSuppliers, 'supplier', supplierInfo)
                  : prev.savedSuppliers;
                const sumPrice = round2(purchaseList.reduce((acc, p) => acc + p.totalPrice, 0));

                const customGroupProductAdds = new Map<string, string[]>();
                for (const np of newProducts) {
                  if (np.groupKey && (prev.customProductClusters || []).some((c) => c.id === np.groupKey)) {
                    const list = customGroupProductAdds.get(np.groupKey) || [];
                    list.push(np.id);
                    customGroupProductAdds.set(np.groupKey, list);
                  }
                }
                const nextCustomProductClusters =
                  customGroupProductAdds.size > 0
                    ? (prev.customProductClusters || []).map((c) => {
                        const additions = customGroupProductAdds.get(c.id);
                        if (!additions || additions.length === 0) return c;
                        return {
                          ...c,
                          productIds: Array.from(new Set([...c.productIds, ...additions])),
                          updatedAt: new Date().toISOString(),
                        };
                      })
                    : prev.customProductClusters;

                return {
                  ...prev,
                  profile: {
                    ...prev.profile,
                    dismissedOutOfStockIds: nextDismissed,
                  },
                  products: mergedProducts,
                  ...(nextCustomProductClusters !== undefined
                    ? { customProductClusters: nextCustomProductClusters }
                    : {}),
                  purchases: nextPurchases,
                  settlements: nextSettlements,
                  savedSuppliers: nextSavedSuppliers,
                  auditLog: [
                    ...prev.auditLog,
                    {
                      id: `aud_${Date.now()}`,
                      timestamp: new Date().toISOString(),
                      action: isEdit ? 'edit' : 'create',
                      entityType: 'Purchase',
                      summary: `${isEdit ? 'Edited' : 'Recorded'} purchase from ${purchaseList[0].supplierName} (${purchaseList.length} item${purchaseList.length > 1 ? 's' : ''}, ${sumPrice})`,
                    },
                  ],
                };
              },
              removedIds.length > 0 ? removedIds : undefined
            );
            setSelectedMonth(purchaseList[0].date.slice(0, 7));
          }}
          onDeletePurchase={(purchaseId: string) => {
            const target = ledger.purchases.find((p) => p.id === purchaseId);
            const removedSettlementIds = ledger.settlements
              .filter((st) => st.kind === 'ap' && st.referenceId === purchaseId)
              .map((st) => st.id);
            mutateLedger(
              (prev) => ({
                ...prev,
                purchases: prev.purchases.filter((p) => p.id !== purchaseId),
                settlements: prev.settlements.filter(
                  (st) => !(st.kind === 'ap' && st.referenceId === purchaseId)
                ),
                auditLog: [
                  ...prev.auditLog,
                  {
                    id: `aud_${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    action: 'delete',
                    entityType: 'Purchase',
                    summary: `Deleted purchase ${target?.supplierName || purchaseId} (${target?.totalPrice || 0})`,
                  },
                ],
              }),
              [purchaseId, ...removedSettlementIds]
            );
          }}
        />
      )}

      {activeModule === 'inventory' && (
        <InventoryView
          ledger={ledger}
          ledgerState={ledgerState}
          monthSnapshot={monthSnapshot}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          onGoToPurchaseNewProduct={(group) => {
            setTargetProductGroup(group || null);
            setTargetPurchaseProductId(null);
            setOpenNewProductInPurchase(true);
            navigateToModule('purchases');
          }}
          onGoToPurchaseProduct={(productId) => {
            setTargetProductGroup(null);
            setOpenNewProductInPurchase(false);
            setTargetPurchaseProductId(productId);
            navigateToModule('purchases');
          }}
          onQuickEditProduct={handleQuickEditProduct}
          onUpdatePartyProfile={handleUpdatePartyProfile}
          onUpdateProductGrouping={handleUpdateProductGrouping}
          onAddProduct={(product: Product) => {
            mutateLedger((prev) => ({
              ...prev,
              products: [...prev.products, product],
            }));
          }}
          onAddOpeningInventory={(product: Product, opening: OpeningInventoryItem) => {
            mutateLedger((prev) => {
              const exists = prev.products.some((p) => p.id === product.id);
              return {
                ...prev,
                products: exists ? prev.products : [...prev.products, product],
                openingInventory: [...prev.openingInventory, opening],
              };
            });
          }}
          onEditProduct={(updatedProduct: Product, updatedOpening?: OpeningInventoryItem | null) => {
            mutateLedger((prev) => {
              let nextOpening = prev.openingInventory;
              if (updatedOpening) {
                const exists = prev.openingInventory.some((o) => o.id === updatedOpening.id);
                nextOpening = exists
                  ? prev.openingInventory.map((o) => (o.id === updatedOpening.id ? updatedOpening : o))
                  : [...prev.openingInventory, updatedOpening];
              }
              return {
                ...prev,
                products: prev.products.map((p) => (p.id === updatedProduct.id ? updatedProduct : p)),
                openingInventory: nextOpening,
                auditLog: [
                  ...prev.auditLog,
                  {
                    id: `aud_${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    action: 'edit',
                    entityType: 'Product',
                    summary: `Updated product ${updatedProduct.name} (${updatedProduct.unit})`,
                  },
                ],
              };
            });
          }}
          onDeleteProduct={(productId: string) => {
            const target = ledger.products.find((p) => p.id === productId);
            const removedOpenIds = ledger.openingInventory
              .filter((o) => o.productId === productId)
              .map((o) => o.id);
            const removedPurchaseIds = ledger.purchases
              .filter((p) => p.productId === productId)
              .map((p) => p.id);
            const removedSaleIds = ledger.sales
              .filter((s) => s.productId === productId)
              .map((s) => s.id);
            const removedSettlementIds = ledger.settlements
              .filter(
                (st) =>
                  (st.kind === 'ap' && removedPurchaseIds.includes(st.referenceId)) ||
                  (st.kind === 'ar' && removedSaleIds.includes(st.referenceId))
              )
              .map((st) => st.id);

            mutateLedger(
              (prev) => ({
                ...prev,
                products: prev.products.filter((p) => p.id !== productId),
                openingInventory: prev.openingInventory.filter((o) => o.productId !== productId),
                purchases: prev.purchases.filter((p) => p.productId !== productId),
                sales: prev.sales.filter((s) => s.productId !== productId),
                settlements: prev.settlements.filter(
                  (st) =>
                    !(st.kind === 'ap' && removedPurchaseIds.includes(st.referenceId)) &&
                    !(st.kind === 'ar' && removedSaleIds.includes(st.referenceId))
                ),
                auditLog: [
                  ...prev.auditLog,
                  {
                    id: `aud_${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    action: 'delete',
                    entityType: 'Product',
                    summary: `Deleted product ${target?.name || productId}`,
                  },
                ],
              }),
              [productId, ...removedOpenIds, ...removedPurchaseIds, ...removedSaleIds, ...removedSettlementIds]
            );
          }}
        />
      )}

      {activeModule === 'cash' && (
        <CashBalanceView
          ledger={ledger}
          ledgerState={ledgerState}
          monthSnapshot={monthSnapshot}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          onNavigate={navigateToModule}
          onSaveOpeningBalances={(opening: OpeningBalanceEntry) => {
            mutateLedger((prev) => ({ ...prev, openingBalances: opening }));
          }}
          onAddAdjustment={(adj: BalanceAdjustment) => {
            mutateLedger((prev) => ({
              ...prev,
              balanceAdjustments: [...prev.balanceAdjustments, adj],
            }));
          }}
          onDeleteAdjustment={(adjId: string) => {
            const target = ledger.balanceAdjustments.find((a) => a.id === adjId);
            mutateLedger(
              (prev) => ({
                ...prev,
                balanceAdjustments: prev.balanceAdjustments.filter((a) => a.id !== adjId),
                auditLog: [
                  ...prev.auditLog,
                  {
                    id: `aud_${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    action: 'delete',
                    entityType: 'BalanceAdjustment',
                    summary: `Deleted balance adjustment (${target?.account || ''} ${target?.amount || 0})`,
                  },
                ],
              }),
              adjId
            );
          }}
          onAddTransfer={(tr: TransferRecord) => {
            mutateLedger((prev) => ({
              ...prev,
              transfers: [...prev.transfers, tr],
            }));
          }}
          onDeleteTransfer={(id: string) => {
            const target = ledger.transfers.find((t) => t.id === id);
            mutateLedger(
              (prev) => ({
                ...prev,
                transfers: prev.transfers.filter((t) => t.id !== id),
                auditLog: [
                  ...prev.auditLog,
                  {
                    id: `aud_${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    action: 'delete',
                    entityType: 'Transfer',
                    summary: `Deleted transfer (${target?.fromAccount || ''} -> ${target?.toAccount || ''} ${target?.amount || 0})`,
                  },
                ],
              }),
              id
            );
          }}
        />
      )}

      {activeModule === 'fixed-expenses' && (
        <MonthlyFixedExpenseView
          ledger={ledger}
          ledgerState={ledgerState}
          monthSnapshot={monthSnapshot}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          onNavigate={navigateToModule}
          onSaveExpense={(exp: ExpenseRecord, isEdit: boolean) => {
            mutateLedger((prev) => ({
              ...prev,
              expenses: isEdit
                ? prev.expenses.map((e) => (e.id === exp.id ? exp : e))
                : [...prev.expenses, exp],
            }));
          }}
          onDeleteExpense={(id: string) => {
            const target = ledger.expenses.find((e) => e.id === id);
            const removedSettlementIds = ledger.settlements
              .filter((st) => st.kind === 'expense' && st.referenceId === id)
              .map((st) => st.id);
            mutateLedger(
              (prev) => ({
                ...prev,
                expenses: prev.expenses.filter((e) => e.id !== id),
                settlements: prev.settlements.filter(
                  (st) => !(st.kind === 'expense' && st.referenceId === id)
                ),
                auditLog: [
                  ...prev.auditLog,
                  {
                    id: `aud_${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    action: 'delete',
                    entityType: 'Expense',
                    summary: `Deleted expense ${target?.categoryName || id} (${target?.totalAmount || 0})`,
                  },
                ],
              }),
              [id, ...removedSettlementIds]
            );
          }}
          onAddSettlement={(settlement: SettlementRecord) => {
            mutateLedger((prev) => ({
              ...prev,
              settlements: [...prev.settlements, settlement],
            }));
          }}
          onDeleteSettlement={(settlementId: string) => {
            const target = ledger.settlements.find((st) => st.id === settlementId);
            mutateLedger(
              (prev) => ({
                ...prev,
                settlements: prev.settlements.filter((st) => st.id !== settlementId),
                auditLog: [
                  ...prev.auditLog,
                  {
                    id: `aud_${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    action: 'delete',
                    entityType: 'ExpenseSettlement',
                    summary: `Deleted expense settlement (${target?.amount || 0})`,
                  },
                ],
              }),
              settlementId
            );
          }}
          onSaveExpenseCategories={(cats: ExpenseCategory[]) => {
            mutateLedger((prev) => ({
              ...prev,
              profile: { ...prev.profile, expenseCategories: cats },
            }));
          }}
        />
      )}

      {activeModule === 'daily-target' && (
        <DailyTargetView
          monthSnapshot={monthSnapshot}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          businessOpenTime={ledger.profile.businessOpenTime}
          businessCloseTime={ledger.profile.businessCloseTime}
          onToggleHoliday={(mk, date, currentlyHoliday) => {
            mutateLedger((prev) => {
              const custom = { ...(prev.profile.customHolidays || {}) };
              const removed = { ...(prev.profile.removedDefaultHolidays || {}) };
              const customSet = new Set(custom[mk] || []);
              const remSet = new Set(removed[mk] || []);

              if (currentlyHoliday) {
                customSet.delete(date);
                remSet.add(date);
              } else {
                remSet.delete(date);
                customSet.add(date);
              }

              custom[mk] = Array.from(customSet);
              removed[mk] = Array.from(remSet);
              return {
                ...prev,
                profile: {
                  ...prev.profile,
                  customHolidays: custom,
                  removedDefaultHolidays: removed,
                },
              };
            });
          }}
          onSaveMonthlyTargetProfit={(amount) => {
            const cleanAmt = round2(Math.max(0, Number.isFinite(amount) ? amount : 0));
            mutateLedger((prev) => ({
              ...prev,
              profile: {
                ...prev.profile,
                monthlyTargetProfit: cleanAmt,
              },
              auditLog: [
                ...prev.auditLog,
                {
                  id: `aud_${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  action: 'edit',
                  entityType: 'DailyTarget',
                  summary: `Updated monthly target profit to ${cleanAmt}`,
                },
              ],
            }));
          }}
          onSaveBusinessHours={(openTime, closeTime) => {
            mutateLedger((prev) => ({
              ...prev,
              profile: {
                ...prev.profile,
                businessOpenTime: openTime,
                businessCloseTime: closeTime,
              },
              auditLog: [
                ...prev.auditLog,
                {
                  id: `aud_${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  action: 'edit',
                  entityType: 'BusinessHours',
                  summary: `Updated business operation hours (${openTime} - ${closeTime})`,
                },
              ],
            }));
          }}
        />
      )}

      {activeModule === 'payables' && (
        <PayablesReceivablesView
          mode="ap"
          ledger={ledger}
          ledgerState={ledgerState}
          payables={ledgerState.payables}
          receivables={ledgerState.receivables}
          mfsAccounts={ledger.profile.mfsAccounts}
          lang={activeLang}
          onAddSettlements={(settlements: SettlementRecord[]) => {
            mutateLedger((prev) => ({
              ...prev,
              settlements: [...prev.settlements, ...settlements],
            }));
          }}
          onUpdateGroupRecord={(group: GroupedCreditRecord, patch: CreditRecordPatch) => {
            handleUpdateGroupCreditRecord('ap', group, patch);
          }}
          onUpdatePartyProfile={handleUpdatePartyProfile}
        />
      )}

      {activeModule === 'receivables' && (
        <PayablesReceivablesView
          mode="ar"
          ledger={ledger}
          ledgerState={ledgerState}
          payables={ledgerState.payables}
          receivables={ledgerState.receivables}
          mfsAccounts={ledger.profile.mfsAccounts}
          lang={activeLang}
          onAddSettlements={(settlements: SettlementRecord[]) => {
            mutateLedger((prev) => ({
              ...prev,
              settlements: [...prev.settlements, ...settlements],
            }));
          }}
          onUpdateGroupRecord={(group: GroupedCreditRecord, patch: CreditRecordPatch) => {
            handleUpdateGroupCreditRecord('ar', group, patch);
          }}
          onUpdatePartyProfile={handleUpdatePartyProfile}
        />
      )}

      {activeModule === 'parties' && (
        <PartiesDirectoryView
          ledger={ledger}
          ledgerState={ledgerState}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          onUpdatePartyProfile={handleUpdatePartyProfile}
          onDeleteParty={handleDeleteParty}
        />
      )}

      {activeModule === 'reports' && (
        <ReportsView
          ledger={ledger}
          ledgerState={ledgerState}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          onUpdateProfilePatch={handleUpdateProfilePatch}
          onQuickUpdateSale={(saleId, patch) => {
            mutateLedger((prev) => ({
              ...prev,
              sales: prev.sales.map((s) =>
                s.id === saleId
                  ? { ...s, ...patch, updatedAt: new Date().toISOString() }
                  : s
              ),
            }));
          }}
          onQuickUpdatePurchase={(purchaseId, patch) => {
            mutateLedger((prev) => ({
              ...prev,
              purchases: prev.purchases.map((p) =>
                p.id === purchaseId
                  ? { ...p, ...patch, updatedAt: new Date().toISOString() }
                  : p
              ),
            }));
          }}
        />
      )}

      {activeModule === 'settings' && (
        <SettingsView
          key={activeBusinessId}
          token={token}
          user={user}
          ledger={ledger}
          lang={activeLang}
          onPreviewTypography={handlePreviewTypography}
          onPreviewThemeConfig={handlePreviewThemeConfig}
          onUserEmailUpdated={(nextEmail: string) => {
            const cleanEmail = nextEmail.trim().toLowerCase();
            if (!cleanEmail) return;
            setUser((prev) => {
              if (!prev) return prev;
              const nextUser = { ...prev, email: cleanEmail };
              if (ledger) {
                void saveOfflineEnvelope({
                  user: nextUser,
                  ledger,
                  deletedIds,
                  activeBusinessId,
                  businesses,
                  ledgersByBusiness,
                  deletedIdsByBusiness,
                  hasPendingSync,
                  lastSyncedAt: new Date().toISOString(),
                });
              }
              return nextUser;
            });
          }}
          onUpdateProfile={(profile: BusinessProfile) => {
            setPreviewFontSize(null);
            setPreviewFontStyle(null);
            setPreviewThemeConfig(null);
            mutateLedger((prev) => ({ ...prev, profile }));
          }}
          onImportBackup={(imported: LedgerData) => {
            mutateLedger(() => imported);
          }}
        />
      )}

      {exitConfirmOpen && (
        <DismissibleOverlay
          onClose={() => {
            setExitConfirmOpen(false);
            window.history.pushState(buildExitGuardHistoryState(), '');
          }}
          ariaLabel={activeLang === 'bn' ? 'অ্যাপ থেকে বের হওয়ার নিশ্চিতকরণ' : 'Exit confirmation'}
          overlayClassName="!z-[100]"
        >
          <div
            data-testid="exit-confirm-modal"
            className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {activeLang === 'bn' ? 'আপনি কি বের হতে চান?' : 'Do you want to exit?'}
              </h3>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                {activeLang === 'bn'
                  ? 'হ্যাঁ চাপলে আপনি Accounts EZ থেকে বের হয়ে যাবেন।'
                  : 'Press Yes to leave Accounts EZ, or No to stay on the Dashboard.'}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                data-testid="exit-confirm-no"
                onClick={() => {
                  setExitConfirmOpen(false);
                  window.history.pushState(buildExitGuardHistoryState(), '');
                }}
                className="min-h-[40px] px-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                {activeLang === 'bn' ? 'না' : 'No'}
              </button>
              <button
                type="button"
                data-testid="exit-confirm-yes"
                onClick={() => {
                  setExitConfirmOpen(false);
                  allowExitRef.current = true;
                  window.history.back();
                }}
                className="min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                {activeLang === 'bn' ? 'হ্যাঁ' : 'Yes'}
              </button>
            </div>
          </div>
        </DismissibleOverlay>
      )}
    </AppShell>
  );
}
