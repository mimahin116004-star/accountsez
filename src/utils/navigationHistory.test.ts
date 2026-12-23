import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildExitGuardHistoryState,
  buildModuleHistoryState,
  buildRootHistoryState,
  resolvePopStateDecision,
} from './navigationHistory.ts';

test('resolvePopStateDecision walks back through modules to dashboard and then prompts exit', () => {
  // User visited Dashboard -> Sales -> Purchases and hits Back from Purchases
  const step1 = resolvePopStateDecision(buildModuleHistoryState('sales'), 'purchases');
  assert.deepEqual(step1, { action: 'navigate', moduleId: 'sales' });

  // Hits Back from Sales -> reaches exit guard (dashboard)
  const step2 = resolvePopStateDecision(buildExitGuardHistoryState(), 'sales');
  assert.deepEqual(step2, { action: 'navigate', moduleId: 'dashboard' });

  // Hits Back from Dashboard -> reaches root sentinel -> shows exit confirmation
  const step3 = resolvePopStateDecision(buildRootHistoryState(), 'dashboard');
  assert.deepEqual(step3, { action: 'show-exit-confirm' });
});

test('resolvePopStateDecision sends non-dashboard root or untagged pops to dashboard first', () => {
  assert.deepEqual(resolvePopStateDecision(buildRootHistoryState(), 'settings'), {
    action: 'navigate',
    moduleId: 'dashboard',
  });
  assert.deepEqual(resolvePopStateDecision(null, 'inventory'), {
    action: 'navigate',
    moduleId: 'dashboard',
  });
  assert.deepEqual(resolvePopStateDecision(undefined, 'dashboard'), {
    action: 'show-exit-confirm',
  });
});

test('resolvePopStateDecision ignores invalid module names and safely redirects to dashboard', () => {
  assert.deepEqual(resolvePopStateDecision({ aezModule: 'unknown-page' }, 'purchases'), {
    action: 'navigate',
    moduleId: 'dashboard',
  });
  assert.deepEqual(resolvePopStateDecision({ aezModule: 'unknown-page' }, 'dashboard'), {
    action: 'show-exit-confirm',
  });
});
