import type { ModuleId } from '../types/ledger.ts';

export interface AppHistoryState {
  aezRoot?: boolean;
  aezExitGuard?: boolean;
  aezModule?: ModuleId;
}

const VALID_MODULES: ReadonlySet<string> = new Set<ModuleId>([
  'dashboard',
  'sales',
  'purchases',
  'inventory',
  'parties',
  'cash',
  'fixed-expenses',
  'daily-target',
  'payables',
  'receivables',
  'reports',
  'settings',
]);

export function isValidModuleId(value: unknown): value is ModuleId {
  return typeof value === 'string' && VALID_MODULES.has(value);
}

export function buildRootHistoryState(): AppHistoryState {
  return { aezRoot: true, aezModule: 'dashboard' };
}

export function buildExitGuardHistoryState(): AppHistoryState {
  return { aezExitGuard: true, aezModule: 'dashboard' };
}

export function buildModuleHistoryState(moduleId: ModuleId): AppHistoryState {
  return { aezModule: moduleId };
}

export type PopStateDecision =
  | { action: 'navigate'; moduleId: ModuleId }
  | { action: 'show-exit-confirm' }
  | { action: 'ignore' };

/**
 * Decides what the app should do when the browser/phone Back button triggers `popstate`.
 * - Walking back through visited modules navigates back to those modules, eventually landing on `dashboard`.
 * - Pressing Back once more from `dashboard` lands on the `aezRoot` sentinel and triggers the exit confirmation modal.
 */
export function resolvePopStateDecision(
  rawState: unknown,
  currentModule: ModuleId
): PopStateDecision {
  const st =
    rawState && typeof rawState === 'object' ? (rawState as AppHistoryState) : null;

  if (st?.aezRoot) {
    return currentModule !== 'dashboard'
      ? { action: 'navigate', moduleId: 'dashboard' }
      : { action: 'show-exit-confirm' };
  }

  if (st?.aezExitGuard) {
    return { action: 'navigate', moduleId: 'dashboard' };
  }

  if (st && isValidModuleId(st.aezModule)) {
    return { action: 'navigate', moduleId: st.aezModule };
  }

  // Fallback if history state was empty/untagged: go to dashboard first, otherwise prompt exit
  if (currentModule !== 'dashboard') {
    return { action: 'navigate', moduleId: 'dashboard' };
  }
  return { action: 'show-exit-confirm' };
}
