import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { BusinessSetupWizard } from './components/BusinessSetupWizard';
import { CashBalanceView } from './components/CashBalanceView';
import { DailyTargetView } from './components/DailyTargetView';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { PayablesReceivablesView } from './components/PayablesReceivablesView';
import { PurchasesView } from './components/PurchasesView';
import { ReportsView } from './components/ReportsView';
import { SalesView } from './components/SalesView';
import { SettingsView } from './components/SettingsView';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type {
  BalanceAdjustment,
  BusinessProfile,
  ExpenseCategory,
  ExpenseRecord,
  Language,
  LedgerData,
  ModuleId,
  OpeningBalanceEntry,
  OpeningInventoryItem,
  Product,
  PurchaseTransaction,
  SaleTransaction,
  SettlementRecord,
  ThemeId,
  TransferRecord,
  UserAccount,
} from './types/ledger';
import { recomputeLedgerState } from './utils/accounting';
import { safeFetchJson } from './utils/api';
import { getDhakaMonthKey, getDhakaToday } from './utils/dateDhaka';
import {
  LOCAL_OFFLINE_TOKEN,
  localDemoAuth,
  localSaveUserLedger,
} from './utils/localAuthFallback';
import { clearOfflineEnvelope, loadOfflineEnvelope, saveOfflineEnvelope } from './utils/offlineDb';

export default function App() {
  const isOnline = useOnlineStatus();
  const [booting, setBooting] = useState(true);
  const [token, setToken] = useState<string>('');
  const [user, setUser] = useState<UserAccount | null>(null);
  const [ledger, setLedger] = useState<LedgerData | null>(null);
  const [deletedIds, setDeletedIds] = useState<Record<string, string>>({});
  const [hasPendingSync, setHasPendingSync] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const [authLang, setAuthLang] = useState<Language>('en');
  const [previewTheme, setPreviewTheme] = useState<ThemeId>('emerald');
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [dhakaToday, setDhakaToday] = useState<string>(() => getDhakaToday());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getDhakaMonthKey());

  const activeTheme: ThemeId = ledger?.profile?.theme || previewTheme;
  const activeLang: Language = ledger?.profile?.language || authLang;

  // Apply theme attribute on <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', activeTheme);
  }, [activeTheme]);

  // Midnight (12:00 AM Asia/Dhaka) automatic refresh check every 30s
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextToday = getDhakaToday();
      if (nextToday !== dhakaToday) {
        setDhakaToday(nextToday);
        setSelectedMonth((prev) => (prev === dhakaToday.slice(0, 7) ? nextToday.slice(0, 7) : prev));
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [dhakaToday]);

  // Sync function (idempotent merge on server, or local IndexedDB persistence in static/offline mode)
  const syncWithServer = useCallback(
    async (targetLedger: LedgerData, targetDeleted: Record<string, string>, currentToken: string, activeUser: UserAccount) => {
      if (currentToken === LOCAL_OFFLINE_TOKEN) {
        try {
          await localSaveUserLedger(activeUser.id, targetLedger);
          await saveOfflineEnvelope({
            user: activeUser,
            ledger: targetLedger,
            deletedIds: targetDeleted,
            hasPendingSync: false,
            lastSyncedAt: new Date().toISOString(),
          });
          setHasPendingSync(false);
        } catch {
          setHasPendingSync(true);
        }
        return;
      }
      if (!navigator.onLine) {
        setHasPendingSync(true);
        return;
      }
      setIsSyncing(true);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Requested-With': 'AccountsEZ',
        };
        if (currentToken) {
          headers.Authorization = `Bearer ${currentToken}`;
        }
        const res = await safeFetchJson<{
          ledger?: LedgerData;
          deletedIds?: Record<string, string>;
          syncedAt?: string;
        }>('/api/ledger/sync', {
          method: 'POST',
          headers,
          body: JSON.stringify({ ledger: targetLedger, deletedIds: targetDeleted }),
        });
        if (!res.ok || !res.data?.ledger) {
          if (res.apiUnavailable) {
            await localSaveUserLedger(activeUser.id, targetLedger).catch(() => {});
          }
          setHasPendingSync(true);
          return;
        }
        const data = res.data;
        if (data.ledger) {
          setLedger(data.ledger);
          setDeletedIds(data.deletedIds || targetDeleted);
          setHasPendingSync(false);
          await saveOfflineEnvelope({
            user: activeUser,
            ledger: data.ledger,
            deletedIds: data.deletedIds || targetDeleted,
            hasPendingSync: false,
            lastSyncedAt: data.syncedAt || new Date().toISOString(),
          });
        }
      } catch {
        setHasPendingSync(true);
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  // Initial bootstrap: IndexedDB offline cache first, then server session check (or ?autostart=1 demo)
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      const params = new URLSearchParams(window.location.search);
      const autostart = params.get('autostart') === '1';

      const offlineEnv = await loadOfflineEnvelope();
      if (!cancelled && offlineEnv && !autostart) {
        setUser(offlineEnv.user);
        setLedger(offlineEnv.ledger);
        setDeletedIds(offlineEnv.deletedIds || {});
        setHasPendingSync(offlineEnv.hasPendingSync);
      }

      if (autostart) {
        try {
          const demoRes = navigator.onLine
            ? await safeFetchJson<{
                token: string;
                user: UserAccount;
                ledger: LedgerData;
              }>('/api/auth/demo', {
                method: 'POST',
                headers: { 'X-Requested-With': 'AccountsEZ' },
              })
            : { ok: false, status: 0, data: null, error: null, apiUnavailable: true };

          const payload =
            demoRes.ok && demoRes.data?.user
              ? demoRes.data
              : demoRes.apiUnavailable
              ? await localDemoAuth()
              : null;

          if (payload && !cancelled) {
            setToken(payload.token);
            setUser(payload.user);
            setLedger(payload.ledger);
            setDeletedIds({});
            setHasPendingSync(false);
            await saveOfflineEnvelope({
              user: payload.user,
              ledger: payload.ledger,
              deletedIds: {},
              hasPendingSync: false,
              lastSyncedAt: new Date().toISOString(),
            });
          }
        } catch {
          // ignore
        }
      } else if (navigator.onLine) {
        try {
          const meRes = await safeFetchJson<{
            authenticated: boolean;
            token?: string;
            user: UserAccount | null;
            ledger?: LedgerData;
          }>('/api/auth/session');
          if (meRes.ok && meRes.data) {
            const data = meRes.data;
            if (!cancelled && data.authenticated && data.user && data.ledger) {
              if (data.token) setToken(data.token);
              setUser(data.user);
              if (offlineEnv && offlineEnv.hasPendingSync && offlineEnv.user.id === data.user.id) {
                await syncWithServer(offlineEnv.ledger, offlineEnv.deletedIds || {}, data.token || '', data.user);
              } else {
                setLedger(data.ledger);
                await saveOfflineEnvelope({
                  user: data.user,
                  ledger: data.ledger,
                  deletedIds: {},
                  hasPendingSync: false,
                  lastSyncedAt: new Date().toISOString(),
                });
              }
            }
          } else if (meRes.apiUnavailable && offlineEnv && !cancelled) {
            setToken(LOCAL_OFFLINE_TOKEN);
            setHasPendingSync(false);
          }
        } catch {
          // Offline fallback already loaded from IndexedDB
        }
      }
      if (!cancelled) setBooting(false);
    }
    boot();
    return () => {
      cancelled = true;
    };
  }, [syncWithServer]);

  // Automatically sync pending offline changes when internet returns
  const latestRef = useRef({ ledger, deletedIds, token, user, hasPendingSync });
  latestRef.current = { ledger, deletedIds, token, user, hasPendingSync };

  useEffect(() => {
    if (isOnline && latestRef.current.hasPendingSync && latestRef.current.ledger && latestRef.current.user) {
      syncWithServer(
        latestRef.current.ledger,
        latestRef.current.deletedIds,
        latestRef.current.token,
        latestRef.current.user
      );
    }
  }, [isOnline, syncWithServer]);

  // Unified ledger mutation helper: updates state, saves immediately to IndexedDB, and syncs if online
  const mutateLedger = useCallback(
    (updater: (prev: LedgerData) => LedgerData, newlyDeletedIds?: string | string[]) => {
      if (!ledger || !user) return;
      const updated: LedgerData = {
        ...updater(ledger),
        lastModifiedAt: new Date().toISOString(),
      };
      const delArray = Array.isArray(newlyDeletedIds)
        ? newlyDeletedIds
        : newlyDeletedIds
        ? [newlyDeletedIds]
        : [];
      const nowIso = new Date().toISOString();
      const nextDeleted = delArray.length > 0 ? { ...deletedIds } : deletedIds;
      for (const id of delArray) {
        nextDeleted[id] = nowIso;
      }

      setLedger(updated);
      setDeletedIds(nextDeleted);
      setHasPendingSync(true);

      void saveOfflineEnvelope({
        user,
        ledger: updated,
        deletedIds: nextDeleted,
        hasPendingSync: true,
        lastSyncedAt: null,
      }).then(() => {
        if (navigator.onLine) {
          void syncWithServer(updated, nextDeleted, token, user);
        }
      });
    },
    [ledger, user, deletedIds, token, syncWithServer]
  );

  const ledgerState = useMemo(() => {
    if (!ledger) return null;
    return recomputeLedgerState(ledger, dhakaToday);
  }, [ledger, dhakaToday]);

  // Keep selectedMonth valid
  useEffect(() => {
    if (ledgerState && !ledgerState.months[selectedMonth]) {
      setSelectedMonth(ledgerState.currentMonthKey);
    }
  }, [ledgerState, selectedMonth]);

  const handleAuthenticated = async (payload: {
    token: string;
    user: UserAccount;
    ledger: LedgerData;
  }) => {
    setToken(payload.token);
    setUser(payload.user);
    setLedger(payload.ledger);
    setDeletedIds({});
    setHasPendingSync(false);
    setActiveModule('dashboard');
    setSelectedMonth(getDhakaMonthKey());
    await saveOfflineEnvelope({
      user: payload.user,
      ledger: payload.ledger,
      deletedIds: {},
      hasPendingSync: false,
      lastSyncedAt: new Date().toISOString(),
    });
  };

  const handleLogout = async () => {
    if (navigator.onLine && token !== LOCAL_OFFLINE_TOKEN) {
      try {
        await fetch('/api/auth/logout', { method: 'POST' });
      } catch {
        // ignore
      }
    }
    await clearOfflineEnvelope();
    setToken('');
    setUser(null);
    setLedger(null);
    setDeletedIds({});
    setActiveModule('dashboard');
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center text-sm text-[var(--text-secondary)]">
        Loading Accounts EZ...
      </div>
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

  return (
    <AppShell
      businessName={ledger.profile.businessName}
      userFullName={user.fullName}
      activeModule={activeModule}
      onNavigate={setActiveModule}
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
      isSyncing={isSyncing}
      onManualSync={() => {
        if (ledger && user) {
          void syncWithServer(ledger, deletedIds, token, user);
        }
      }}
      onLogout={handleLogout}
    >
      {activeModule === 'dashboard' && (
        <DashboardView
          businessName={ledger.profile.businessName}
          monthSnapshot={monthSnapshot}
          ledgerState={ledgerState}
          mfsAccounts={ledger.profile.mfsAccounts}
          lang={activeLang}
          onNavigate={setActiveModule}
        />
      )}

      {activeModule === 'sales' && (
        <SalesView
          ledger={ledger}
          ledgerState={ledgerState}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          onGoToInventory={() => setActiveModule('inventory')}
          onSaveSale={(sale: SaleTransaction, isEdit: boolean) => {
            mutateLedger((prev) => ({
              ...prev,
              sales: isEdit
                ? prev.sales.map((s) => (s.id === sale.id ? sale : s))
                : [...prev.sales, sale],
              auditLog: [
                ...prev.auditLog,
                {
                  id: `aud_${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  action: isEdit ? 'edit' : 'create',
                  entityType: 'Sale',
                  summary: `${isEdit ? 'Edited' : 'Recorded'} sale to ${sale.customerName} (${sale.totalPrice})`,
                },
              ],
            }));
            setSelectedMonth(sale.date.slice(0, 7));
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
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
          onGoToInventory={() => setActiveModule('inventory')}
          onSavePurchase={(purchase: PurchaseTransaction, isEdit: boolean, newProduct?: Product) => {
            mutateLedger((prev) => ({
              ...prev,
              products:
                newProduct && !prev.products.some((pr) => pr.id === newProduct.id)
                  ? [...prev.products, newProduct]
                  : prev.products,
              purchases: isEdit
                ? prev.purchases.map((p) => (p.id === purchase.id ? purchase : p))
                : [...prev.purchases, purchase],
              auditLog: [
                ...prev.auditLog,
                {
                  id: `aud_${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  action: isEdit ? 'edit' : 'create',
                  entityType: 'Purchase',
                  summary: `${isEdit ? 'Edited' : 'Recorded'} purchase from ${purchase.supplierName} (${purchase.totalPrice})`,
                },
              ],
            }));
            setSelectedMonth(purchase.date.slice(0, 7));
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
          monthSnapshot={monthSnapshot}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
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

      {activeModule === 'daily-target' && (
        <DailyTargetView
          monthSnapshot={monthSnapshot}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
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
          onSetManualAdjustment={(date, amount, reason) => {
            mutateLedger((prev) => {
              const filtered = prev.dailyTargetAdjustments.filter((a) => a.date !== date);
              return {
                ...prev,
                dailyTargetAdjustments:
                  amount !== 0 ? [...filtered, { date, amount, reason }] : filtered,
              };
            });
          }}
        />
      )}

      {activeModule === 'payables' && (
        <PayablesReceivablesView
          mode="ap"
          payables={ledgerState.payables}
          receivables={ledgerState.receivables}
          mfsAccounts={ledger.profile.mfsAccounts}
          lang={activeLang}
          onAddSettlement={(settlement: SettlementRecord) => {
            mutateLedger((prev) => ({
              ...prev,
              settlements: [...prev.settlements, settlement],
            }));
          }}
        />
      )}

      {activeModule === 'receivables' && (
        <PayablesReceivablesView
          mode="ar"
          payables={ledgerState.payables}
          receivables={ledgerState.receivables}
          mfsAccounts={ledger.profile.mfsAccounts}
          lang={activeLang}
          onAddSettlement={(settlement: SettlementRecord) => {
            mutateLedger((prev) => ({
              ...prev,
              settlements: [...prev.settlements, settlement],
            }));
          }}
        />
      )}

      {activeModule === 'reports' && (
        <ReportsView
          ledger={ledger}
          ledgerState={ledgerState}
          selectedMonth={monthSnapshot.monthKey}
          lang={activeLang}
        />
      )}

      {activeModule === 'settings' && (
        <SettingsView
          token={token}
          user={user}
          ledger={ledger}
          lang={activeLang}
          onUpdateProfile={(profile: BusinessProfile) => {
            mutateLedger((prev) => ({ ...prev, profile }));
          }}
          onImportBackup={(imported: LedgerData) => {
            mutateLedger(() => imported);
          }}
        />
      )}
    </AppShell>
  );
}
