import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Boxes,
  Building2,
  ChevronRight,
  FileText,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  ShoppingCart,
  Target,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { BusinessWorkspaceSummary, Language, ModuleId } from '../types/ledger';
import { localizeLedgerText, resolveLocalizedRecordField } from '../utils/bilingualEngine';
import { formatMonthLabel } from '../utils/dateDhaka';
import { formatBDT, t } from '../utils/i18n';
import { formatDurationMinutes, formatTime12h } from '../utils/operationHours';
import { AccountsEZSquareIcon } from './AccountsEZBrand';
import { AccountsEZLoader } from './AccountsEZLoader';
import { BrandBrushstroke, CardBrushAccents } from './BrandDecoration';
import { DismissibleOverlay } from './DismissibleOverlay';
import { PWAInstallButton } from './PWAInstallButton';

export interface ClosingTargetAlert {
  visible: boolean;
  isHolidayToday: boolean;
  todaysTarget: number;
  todaysActualGp: number;
  remainingToEarn: number;
  surplusAmount: number;
  openTime: string;
  closeTime: string;
  minutesUntilClose: number;
  dateIso: string;
}

interface Props {
  businessName: string;
  businessNameBn?: string;
  businessLogoUrl?: string;
  userFullName: string;
  businesses?: BusinessWorkspaceSummary[];
  activeBusinessId?: string;
  onSwitchBusiness?: (businessId: string) => void;
  onAddBusiness?: () => void;
  activeModule: ModuleId;
  onNavigate: (mod: ModuleId) => void;
  selectedMonth: string;
  availableMonths: string[];
  onSelectMonth: (monthKey: string) => void;
  lang: Language;
  onToggleLang: () => void;
  isOnline: boolean;
  hasPendingSync: boolean;
  isSyncing: boolean;
  onManualSync: () => void;
  onLogout: () => void;
  closingTargetAlert?: ClosingTargetAlert | null;
  children: React.ReactNode;
}

const SIDEBAR_COLLAPSE_KEY = 'aez_sidebar_collapsed';

export const AppShell: React.FC<Props> = ({
  businessName,
  businessNameBn,
  businessLogoUrl,
  userFullName,
  businesses = [],
  activeBusinessId,
  onSwitchBusiness,
  onAddBusiness,
  activeModule,
  onNavigate,
  selectedMonth,
  availableMonths,
  onSelectMonth,
  lang,
  onToggleLang,
  isOnline,
  hasPendingSync,
  isSyncing,
  onManualSync,
  onLogout,
  closingTargetAlert,
  children,
}) => {
  const [rightMenuOpen, setRightMenuOpen] = useState(false);
  const [dismissedAlertDate, setDismissedAlertDate] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebarCollapsed();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navItems: Array<{ id: ModuleId; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: t('dashboard', lang), icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { id: 'sales', label: t('sales', lang), icon: <BarChart3 className="w-4 h-4 shrink-0" /> },
    { id: 'purchases', label: t('purchases', lang), icon: <ShoppingCart className="w-4 h-4 shrink-0" /> },
    { id: 'inventory', label: t('inventory', lang), icon: <Boxes className="w-4 h-4 shrink-0" /> },
    { id: 'cash', label: t('cashBalance', lang), icon: <Wallet className="w-4 h-4 shrink-0" /> },
    { id: 'fixed-expenses', label: t('fixedExpenses', lang), icon: <Receipt className="w-4 h-4 shrink-0" /> },
    { id: 'daily-target', label: t('dailyTarget', lang), icon: <Target className="w-4 h-4 shrink-0" /> },
    { id: 'payables', label: t('payables', lang), icon: <ArrowUpRight className="w-4 h-4 shrink-0" /> },
    { id: 'receivables', label: t('receivables', lang), icon: <ArrowDownLeft className="w-4 h-4 shrink-0" /> },
    { id: 'parties', label: t('parties', lang), icon: <Users className="w-4 h-4 shrink-0" /> },
    { id: 'reports', label: t('reports', lang), icon: <FileText className="w-4 h-4 shrink-0" /> },
    { id: 'settings', label: t('settings', lang), icon: <Settings className="w-4 h-4 shrink-0" /> },
  ];

  const handleRightDrawerNav = (id: ModuleId) => {
    onNavigate(id);
    setRightMenuOpen(false);
  };

  const collapseLabel = sidebarCollapsed
    ? lang === 'bn'
      ? 'সাইডবার বড় করুন (Ctrl+B)'
      : 'Expand sidebar (Ctrl+B)'
    : lang === 'bn'
    ? 'সাইডবার ছোট করুন (Ctrl+B)'
    : 'Collapse sidebar (Ctrl+B)';

  const resolvedEntityName = businessName
    ? resolveLocalizedRecordField(businessName, businessNameBn, lang, 'business')
    : t('appName', lang);
  const activeNavLabel =
    navItems.find((n) => n.id === activeModule)?.label || t('appName', lang);

  return (
    <div className="print-shell min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex">
      {/* Desktop Sidebar */}
      <aside
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className={`no-print hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] z-30 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64'
        }`}
      >
        <div
          className={`relative overflow-hidden border-b border-[var(--border-hairline)] ${
            sidebarCollapsed ? 'px-2.5 py-3 flex flex-col items-center gap-2.5' : 'px-4 py-4 space-y-3'
          }`}
        >
          <CardBrushAccents corners="tr" tone="subtle" />
          <div
            className={`relative z-10 flex items-center ${
              sidebarCollapsed ? 'flex-col gap-2 w-full' : 'justify-between gap-2'
            }`}
          >
            <div className={`flex items-center min-w-0 ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
              {businessLogoUrl ? (
                <img
                  src={businessLogoUrl}
                  alt={businessName ? resolveLocalizedRecordField(businessName, businessNameBn, lang, 'business') : t('appName', lang)}
                  className={`${
                    sidebarCollapsed ? 'w-10 h-10' : 'w-11 h-11'
                  } rounded-xl object-contain border border-[var(--border-hairline)] bg-white p-0.5 shadow-xs shrink-0`}
                />
              ) : (
                <AccountsEZSquareIcon
                  size={sidebarCollapsed ? 40 : 44}
                  alt={t('appName', lang)}
                  className="border border-[var(--border-hairline)] shadow-xs shrink-0"
                />
              )}
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="text-base font-extrabold text-[var(--text-primary)] leading-tight truncate">
                    {businessName
                      ? resolveLocalizedRecordField(businessName, businessNameBn, lang, 'business')
                      : t('appName', lang)}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] truncate">
                    {localizeLedgerText(userFullName, lang, 'person')}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="sidebar-collapse-toggle"
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={collapseLabel}
              title={collapseLabel}
              className="min-w-[32px] min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          {!sidebarCollapsed && (businesses.length > 0 || onAddBusiness) && (
            <div className="space-y-1.5">
              {businesses.length > 0 && onSwitchBusiness && (
                <div>
                  <label htmlFor="desktop-business-switcher" className="sr-only">
                    {t('switchBusiness', lang)}
                  </label>
                  <div className="relative flex items-center">
                    <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none" />
                    <select
                      id="desktop-business-switcher"
                      aria-label={t('switchBusiness', lang)}
                      value={activeBusinessId || businesses[0]?.id || ''}
                      onChange={(e) => onSwitchBusiness(e.target.value)}
                      className="w-full min-h-[36px] pl-8 pr-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
                    >
                      {businesses.map((biz) => (
                        <option key={biz.id} value={biz.id}>
                          {biz.businessName
                            ? localizeLedgerText(biz.businessName, lang, 'business')
                            : lang === 'bn' ? 'অসম্পূর্ণ ব্যবসা' : 'Unnamed Business'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
              {onAddBusiness && (
                <button
                  type="button"
                  onClick={onAddBusiness}
                  className="w-full min-h-[34px] px-2.5 rounded-lg border border-dashed border-[var(--border-hairline)] text-[11px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-soft)] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('addBusiness', lang)}</span>
                </button>
              )}
            </div>
          )}

          {sidebarCollapsed && onAddBusiness && (
            <button
              type="button"
              onClick={onAddBusiness}
              title={t('addBusiness', lang)}
              aria-label={t('addBusiness', lang)}
              className="relative z-10 w-10 h-9 rounded-lg border border-dashed border-[var(--border-hairline)] text-[var(--accent-ink)] hover:bg-[var(--accent-soft)] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav
          aria-label={lang === 'bn' ? 'মূল নেভিগেশন' : 'Main navigation'}
          className={`flex-1 overflow-y-auto py-3 space-y-1 ${sidebarCollapsed ? 'px-2' : 'px-3'}`}
        >
          {navItems.map((item) => {
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-item-${item.id}`}
                onClick={() => onNavigate(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                aria-label={item.label}
                className={`w-full min-h-[42px] py-2 rounded-lg flex items-center text-sm font-medium transition-colors cursor-pointer ${
                  sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3 text-left'
                } ${
                  active
                    ? 'bg-[var(--accent)] text-white aez-gradient-active'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.icon}
                {!sidebarCollapsed && <span className="leading-snug">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className={`p-3 border-t border-[var(--border-hairline)] space-y-2 ${sidebarCollapsed ? 'px-2' : ''}`}>
          {!sidebarCollapsed && <PWAInstallButton lang={lang} />}
          <button
            type="button"
            onClick={onLogout}
            title={sidebarCollapsed ? t('logout', lang) : undefined}
            aria-label={t('logout', lang)}
            className={`w-full min-h-[40px] rounded-lg flex items-center text-xs font-semibold bg-red-600 hover:bg-red-700 text-white transition-colors cursor-pointer ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>{t('logout', lang)}</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div
        className={`print-main flex-1 flex flex-col min-w-0 transition-[padding-left] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-64'
        }`}
      >
        {/* Upper Ribbon */}
        <header className="no-print sticky top-0 z-20 relative overflow-hidden bg-[var(--bg-surface)]/95 backdrop-blur-md border-b border-[var(--border-hairline)] px-3 sm:px-6 py-2.5 lg:py-0 lg:h-[72px] flex items-center justify-between gap-2 lg:gap-4">
          <BrandBrushstroke
            variant="header-swoosh"
            className="hidden lg:block pointer-events-none absolute right-6 -bottom-1 w-80 h-7 text-[var(--accent)] opacity-15"
          />
          {/* Entity Logo + Entity Name, then Folder/Section Title (e.g. Dashboard, Cash Balance) */}
          <div className="relative flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <BrandBrushstroke
              variant="header-swoosh"
              className="lg:hidden pointer-events-none absolute -right-4 -bottom-2 w-44 sm:w-60 h-6 text-[var(--accent)] opacity-20"
            />
            <button
              type="button"
              data-testid="topbar-entity-link"
              onClick={() => onNavigate('dashboard')}
              className="relative z-10 rounded-lg inline-flex items-center gap-2.5 sm:gap-3 min-w-0 max-w-[62%] sm:max-w-[60%] lg:max-w-none shrink cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              aria-label={`${resolvedEntityName} — ${t('dashboard', lang)}`}
              title={resolvedEntityName}
            >
              {businessLogoUrl ? (
                <img
                  data-testid="topbar-entity-logo"
                  src={businessLogoUrl}
                  alt={resolvedEntityName}
                  className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl object-contain border border-[var(--border-hairline)] bg-white p-0.5 shadow-xs shrink-0"
                />
              ) : (
                <span data-testid="topbar-entity-logo-fallback" className="inline-flex shrink-0">
                  <AccountsEZSquareIcon
                    size={44}
                    alt={resolvedEntityName}
                    className="!w-10 !h-10 sm:!w-12 sm:!h-12 border border-[var(--border-hairline)] shadow-xs shrink-0"
                  />
                </span>
              )}
              <span
                data-testid="topbar-entity-name"
                className="text-sm sm:text-lg font-extrabold text-[var(--text-primary)] tracking-tight truncate"
              >
                {resolvedEntityName}
              </span>
            </button>
            <ChevronRight
              aria-hidden="true"
              className="relative z-10 w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--text-muted)] shrink-0"
            />
            <h1
              data-testid="topbar-section-title"
              className="relative z-10 min-w-0 text-xs sm:text-base font-bold text-[var(--accent-ink)] tracking-tight truncate"
            >
              {activeNavLabel}
            </h1>
          </div>

          {/* Right: Sync Status (sm+) + Top-right three-line hamburger button */}
          <div className="relative z-10 flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Connectivity / Sync Indicator */}
            <button
              type="button"
              onClick={onManualSync}
              disabled={!isOnline || isSyncing}
              title={isOnline ? t('online', lang) : t('offline', lang)}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] lg:min-h-[40px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 text-xs font-medium text-[var(--text-secondary)] cursor-pointer whitespace-nowrap"
            >
              {!isOnline ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                  <span className="text-amber-700">{t('offline', lang)}</span>
                </>
              ) : isSyncing ? (
                <AccountsEZLoader
                  variant="inline"
                  size={16}
                  label={t('syncing', lang)}
                />
              ) : hasPendingSync ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 text-amber-600" />
                  <span>{t('pendingSync', lang)}</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{t('online', lang)}</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="topbar-menu-button"
              onClick={() => setRightMenuOpen(true)}
              aria-label={lang === 'bn' ? 'নেভিগেশন মেনু খুলুন' : 'Open navigation menu'}
              aria-expanded={rightMenuOpen}
              aria-controls="right-slideout-sidebar"
              className="shrink-0 w-10 h-10 min-w-[40px] min-h-[40px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] flex items-center justify-center cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Closing-Hours Remaining Profit Target Notification (last 3 hours before closing time) */}
        {closingTargetAlert?.visible && dismissedAlertDate !== closingTargetAlert.dateIso && (
          <div
            role="status"
            data-testid="closing-hours-target-notification"
            className={`no-print border-b px-3 sm:px-6 py-2.5 ${
              closingTargetAlert.remainingToEarn > 0.005
                ? 'border-red-200 bg-gradient-to-r from-red-50 via-amber-50 to-red-50 text-red-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-950'
            }`}
          >
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-start sm:items-center gap-2 min-w-0">
                <Target
                  className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                    closingTargetAlert.remainingToEarn > 0.005 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                />
                <div className="min-w-0">
                  {closingTargetAlert.remainingToEarn > 0.005 ? (
                    <span className="font-bold">
                      {lang === 'bn'
                        ? `ব্যবসা বন্ধ হতে ${formatDurationMinutes(closingTargetAlert.minutesUntilClose, lang)} বাকি (${formatTime12h(closingTargetAlert.closeTime, lang)}) — আজকের দৈনিক লক্ষ্য পূরণে আরও ${formatBDT(closingTargetAlert.remainingToEarn, lang)} মুনাফা অর্জন বাকি।`
                        : `${formatDurationMinutes(closingTargetAlert.minutesUntilClose, lang)} left before closing (${formatTime12h(closingTargetAlert.closeTime, lang)}) — Remaining profit to earn today's target: ${formatBDT(closingTargetAlert.remainingToEarn, lang)}.`}
                    </span>
                  ) : (
                    <span className="font-bold">
                      {lang === 'bn'
                        ? `ব্যবসা বন্ধ হতে ${formatDurationMinutes(closingTargetAlert.minutesUntilClose, lang)} বাকি (${formatTime12h(closingTargetAlert.closeTime, lang)}) — আজকের দৈনিক লক্ষ্য অর্জিত (+${formatBDT(closingTargetAlert.surplusAmount, lang)} অতিরিক্ত)।`
                        : `${formatDurationMinutes(closingTargetAlert.minutesUntilClose, lang)} left before closing (${formatTime12h(closingTargetAlert.closeTime, lang)}) — Daily target met (+${formatBDT(closingTargetAlert.surplusAmount, lang)} surplus).`}
                    </span>
                  )}
                  <span className="ml-2 text-[11px] opacity-80 font-mono-num">
                    ({lang === 'bn' ? 'অর্জিত' : 'Earned'}: {formatBDT(closingTargetAlert.todaysActualGp, lang)} /{' '}
                    {lang === 'bn' ? 'লক্ষ্য' : 'Target'}: {formatBDT(closingTargetAlert.todaysTarget, lang)})
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('sales')}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold text-white cursor-pointer ${
                    closingTargetAlert.remainingToEarn > 0.005
                      ? 'bg-red-700 hover:bg-red-800'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  {t('createSalesEntry', lang)}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('daily-target')}
                  className="min-h-[30px] px-2.5 rounded-lg border border-current/25 bg-white/75 hover:bg-white text-[11px] font-semibold cursor-pointer"
                >
                  {t('dailyTarget', lang)}
                </button>
                <button
                  type="button"
                  data-testid="closing-hours-target-dismiss"
                  onClick={() => setDismissedAlertDate(closingTargetAlert.dateIso)}
                  aria-label={lang === 'bn' ? 'বিজ্ঞপ্তি বন্ধ করুন' : 'Dismiss closing reminder'}
                  className="min-w-[28px] min-h-[28px] rounded-lg hover:bg-black/5 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="aez-main-backdrop flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
          {!isOnline && (
            <div className="no-print sm:hidden mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 flex items-center justify-between text-xs font-medium text-amber-800">
              <span className="inline-flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5" />
                {t('offline', lang)}
              </span>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Top-Right Slide-Out Navigation Sidebar */}
      {rightMenuOpen && (
        <DismissibleOverlay
          variant="drawer-right"
          onClose={() => setRightMenuOpen(false)}
          overlayClassName="no-print"
          panelClassName="h-full max-w-full flex"
          ariaLabel={lang === 'bn' ? 'নেভিগেশন মেনু' : 'Navigation menu'}
        >
          <aside
            id="right-slideout-sidebar"
            data-testid="right-slideout-sidebar"
            className="h-full w-[min(320px,86vw)] bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] shadow-2xl flex flex-col overflow-hidden aez-drawer-right"
          >
            <div className="relative overflow-hidden border-b border-[var(--border-hairline)] px-4 py-4 space-y-3 shrink-0">
              <CardBrushAccents corners="tr" tone="subtle" />
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {businessLogoUrl ? (
                    <img
                      src={businessLogoUrl}
                      alt={resolvedEntityName}
                      className="w-9 h-9 rounded-lg object-contain border border-[var(--border-hairline)] bg-white p-0.5 shadow-xs shrink-0"
                    />
                  ) : (
                    <AccountsEZSquareIcon
                      size={36}
                      alt={t('appName', lang)}
                      className="border border-[var(--border-hairline)] shadow-xs shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div
                      data-testid="right-drawer-brand-wordmark"
                      className="aez-brand-wordmark text-lg leading-tight select-none"
                    >
                      {lang === 'bn' ? (
                        <>
                          <span className="aez-brand-accounts">একাউন্টস</span>{' '}
                          <span className="aez-brand-ez text-base">ইজি</span>
                        </>
                      ) : (
                        <>
                          <span className="aez-brand-accounts">Accounts</span>{' '}
                          <span className="aez-brand-ez text-base">EZ</span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                      {resolvedEntityName}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] truncate">
                      {localizeLedgerText(userFullName, lang, 'person')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="right-drawer-close-btn"
                  onClick={() => setRightMenuOpen(false)}
                  aria-label={lang === 'bn' ? 'মেনু বন্ধ করুন' : 'Close menu'}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative z-10 space-y-2">
                {businesses.length > 0 && onSwitchBusiness && (
                  <div>
                    <label htmlFor="right-drawer-business-switcher" className="sr-only">
                      {t('switchBusiness', lang)}
                    </label>
                    <div className="relative flex items-center">
                      <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none" />
                      <select
                        id="right-drawer-business-switcher"
                        aria-label={t('switchBusiness', lang)}
                        value={activeBusinessId || businesses[0]?.id || ''}
                        onChange={(e) => {
                          onSwitchBusiness(e.target.value);
                          setRightMenuOpen(false);
                        }}
                        className="w-full min-h-[38px] pl-8 pr-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
                      >
                        {businesses.map((biz) => (
                          <option key={biz.id} value={biz.id}>
                            {biz.businessName
                              ? localizeLedgerText(biz.businessName, lang, 'business')
                              : lang === 'bn'
                              ? 'অসম্পূর্ণ ব্যবসা'
                              : 'Unnamed Business'}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
                {onAddBusiness && (
                  <button
                    type="button"
                    data-testid="right-drawer-add-business-btn"
                    onClick={() => {
                      setRightMenuOpen(false);
                      onAddBusiness();
                    }}
                    className="w-full min-h-[36px] px-2.5 rounded-lg border border-dashed border-[var(--border-hairline)] text-[11px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-soft)] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('addBusiness', lang)}</span>
                  </button>
                )}

                {/* Month & Language Shifter (directly under Add New Business) */}
                <div
                  data-testid="right-drawer-month-lang-controls"
                  className="grid grid-cols-2 gap-2 pt-0.5"
                >
                  <div className="min-w-0">
                    <label htmlFor="global-month-select" className="sr-only">
                      {t('currentMonth', lang)}
                    </label>
                    <select
                      id="global-month-select"
                      data-testid="right-drawer-month-select"
                      aria-label={t('currentMonth', lang)}
                      value={selectedMonth}
                      onChange={(e) => onSelectMonth(e.target.value)}
                      className="w-full min-h-[38px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
                    >
                      {availableMonths.map((mk) => (
                        <option key={mk} value={mk}>
                          {formatMonthLabel(mk, lang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    data-testid="right-drawer-lang-toggle"
                    onClick={onToggleLang}
                    aria-label={lang === 'bn' ? 'ভাষা পরিবর্তন করুন' : 'Toggle Language'}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Languages className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
                  </button>
                </div>
              </div>
            </div>

            <nav
              aria-label={lang === 'bn' ? 'ডান সাইডবার নেভিগেশন' : 'Slide-out navigation'}
              className="flex-1 overflow-y-auto px-3 py-3 space-y-1"
            >
              {navItems.map((item) => {
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`right-drawer-nav-${item.id}`}
                    onClick={() => handleRightDrawerNav(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full min-h-[44px] py-2 px-3 rounded-lg flex items-center gap-3 text-left text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent)] text-white aez-gradient-active'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {item.icon}
                    <span className="leading-snug">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[var(--border-hairline)] space-y-2 shrink-0">
              <PWAInstallButton lang={lang} />
              <button
                type="button"
                onClick={() => {
                  setRightMenuOpen(false);
                  onLogout();
                }}
                className="w-full min-h-[42px] rounded-lg flex items-center justify-center gap-2.5 px-3 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{t('logout', lang)}</span>
              </button>
            </div>
          </aside>
        </DismissibleOverlay>
      )}
    </div>
  );
};
