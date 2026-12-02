import type { BusinessProfile, BusinessWorkspaceSummary, LedgerData, UserAccount } from '../types/ledger';
import { createDemoLedger, createEmptyLedger } from './demoSeed';
import { hydrateCloudLedger } from './ledgerMerge';
import { idbGet, idbSet } from './offlineDb';

export const LOCAL_OFFLINE_TOKEN = 'local-offline-session';

interface LocalUserRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHashHex: string;
  saltHex: string;
  createdAt: string;
}

interface LocalResetRecord {
  email: string;
  codeHashHex: string;
  expiresAt: number;
  attempts: number;
}

interface LocalAuthStore {
  users: Record<string, LocalUserRecord>;
  ledgers: Record<string, LedgerData>;
  ledgersByBusiness: Record<string, Record<string, LedgerData>>;
  activeBusinessByUser: Record<string, string>;
  resets: Record<string, LocalResetRecord>;
}

const LOCAL_STORE_KEY = 'local_auth_ledger_store_v1';

// In-memory fallback if IndexedDB is blocked in private browsing
let memoryStore: LocalAuthStore = {
  users: {},
  ledgers: {},
  ledgersByBusiness: {},
  activeBusinessByUser: {},
  resets: {},
};

async function loadLocalStore(): Promise<LocalAuthStore> {
  const stored = await idbGet<Partial<LocalAuthStore>>(LOCAL_STORE_KEY);
  if (stored && typeof stored === 'object') {
    memoryStore = {
      users: stored.users || {},
      ledgers: stored.ledgers || {},
      ledgersByBusiness: stored.ledgersByBusiness || {},
      activeBusinessByUser: stored.activeBusinessByUser || {},
      resets: stored.resets || {},
    };
  }
  return memoryStore;
}

async function saveLocalStore(store: LocalAuthStore): Promise<void> {
  memoryStore = store;
  await idbSet(LOCAL_STORE_KEY, store);
}

function getLocalUserWorkspaces(store: LocalAuthStore, userId: string, createDemoIfMissing = false): {
  activeBusinessId: string;
  businesses: BusinessWorkspaceSummary[];
  ledger: LedgerData;
} {
  if (!store.ledgersByBusiness[userId] || Object.keys(store.ledgersByBusiness[userId]).length === 0) {
    const initial =
      store.ledgers[userId] ||
      (createDemoIfMissing ? createDemoLedger() : createEmptyLedger({ setupCompleted: false }));
    store.ledgersByBusiness[userId] = { biz_default: initial };
  }
  const bizMap = store.ledgersByBusiness[userId];
  let activeBusinessId = store.activeBusinessByUser[userId];
  if (!activeBusinessId || !bizMap[activeBusinessId]) {
    activeBusinessId = Object.keys(bizMap)[0] || 'biz_default';
    store.activeBusinessByUser[userId] = activeBusinessId;
  }
  const businesses: BusinessWorkspaceSummary[] = Object.entries(bizMap).map(([id, l]) => ({
    id,
    businessName: l.profile.businessName || '',
    theme: l.profile.theme || 'emerald',
    language: l.profile.language || 'en',
    setupCompleted: !!l.profile.setupCompleted,
  }));
  return {
    activeBusinessId,
    businesses,
    ledger: hydrateCloudLedger(bizMap[activeBusinessId]),
  };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

async function derivePasswordHash(
  password: string,
  saltHex?: string
): Promise<{ hashHex: string; saltHex: string }> {
  const saltBytes = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const usedSaltHex = saltHex || bytesToHex(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return { hashHex: bytesToHex(new Uint8Array(bits)), saltHex: usedSaltHex };
}

export async function localDemoAuth(): Promise<{
  token: string;
  user: UserAccount;
  activeBusinessId: string;
  businesses: BusinessWorkspaceSummary[];
  ledger: LedgerData;
}> {
  const store = await loadLocalStore();
  const email = 'demo@accountsez.local';
  let userRec = store.users[email];
  if (!userRec) {
    const userId = 'usr_demo_bismillah';
    const randomPass = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
    const { hashHex, saltHex } = await derivePasswordHash(randomPass);
    userRec = {
      id: userId,
      fullName: 'Tariqul Islam',
      email,
      passwordHashHex: hashHex,
      saltHex,
      createdAt: new Date().toISOString(),
    };
    const demo = createDemoLedger();
    store.users[email] = userRec;
    store.ledgers[userId] = demo;
    store.ledgersByBusiness[userId] = { biz_default: demo };
    store.activeBusinessByUser[userId] = 'biz_default';
    await saveLocalStore(store);
  }
  const ws = getLocalUserWorkspaces(store, userRec.id, true);
  await saveLocalStore(store);
  return {
    token: LOCAL_OFFLINE_TOKEN,
    user: { id: userRec.id, fullName: userRec.fullName, email: userRec.email },
    activeBusinessId: ws.activeBusinessId,
    businesses: ws.businesses,
    ledger: ws.ledger,
  };
}

export async function localRegister(params: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<
  | {
      ok: true;
      data: {
        token: string;
        user: UserAccount;
        activeBusinessId: string;
        businesses: BusinessWorkspaceSummary[];
        ledger: LedgerData;
      };
    }
  | { ok: false; error: string }
> {
  const fullName = params.fullName.trim();
  const email = params.email.trim().toLowerCase();
  if (!fullName) return { ok: false, error: 'Full name is required' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address' };
  }
  if (params.password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters' };
  }
  if (params.password !== params.confirmPassword) {
    return { ok: false, error: 'Passwords do not match' };
  }

  const store = await loadLocalStore();
  if (store.users[email]) {
    return { ok: false, error: 'An account with this email already exists' };
  }

  const userId = `usr_${Date.now()}_${bytesToHex(crypto.getRandomValues(new Uint8Array(4)))}`;
  const { hashHex, saltHex } = await derivePasswordHash(params.password);
  const userRec: LocalUserRecord = {
    id: userId,
    fullName,
    email,
    passwordHashHex: hashHex,
    saltHex,
    createdAt: new Date().toISOString(),
  };
  const ledger = createEmptyLedger({ setupCompleted: false });
  store.users[email] = userRec;
  store.ledgers[userId] = ledger;
  store.ledgersByBusiness[userId] = { biz_default: ledger };
  store.activeBusinessByUser[userId] = 'biz_default';
  await saveLocalStore(store);

  const ws = getLocalUserWorkspaces(store, userId);
  return {
    ok: true,
    data: {
      token: LOCAL_OFFLINE_TOKEN,
      user: { id: userRec.id, fullName: userRec.fullName, email: userRec.email },
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
    },
  };
}

export async function localLogin(params: {
  email: string;
  password: string;
}): Promise<
  | {
      ok: true;
      data: {
        token: string;
        user: UserAccount;
        activeBusinessId: string;
        businesses: BusinessWorkspaceSummary[];
        ledger: LedgerData;
      };
    }
  | { ok: false; error: string }
> {
  const email = params.email.trim().toLowerCase();
  if (!email || !params.password) {
    return { ok: false, error: 'Email and password are required' };
  }

  const store = await loadLocalStore();
  const userRec = store.users[email];
  if (!userRec) {
    return { ok: false, error: 'Invalid email or password' };
  }

  const { hashHex } = await derivePasswordHash(params.password, userRec.saltHex);
  if (!constantTimeHexEqual(hashHex, userRec.passwordHashHex)) {
    return { ok: false, error: 'Invalid email or password' };
  }

  const ws = getLocalUserWorkspaces(store, userRec.id);
  return {
    ok: true,
    data: {
      token: LOCAL_OFFLINE_TOKEN,
      user: { id: userRec.id, fullName: userRec.fullName, email: userRec.email },
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
    },
  };
}

export async function localForgotPassword(emailRaw: string): Promise<
  | {
      ok: true;
      data: {
        ok: true;
        deliveryMode: 'preview';
        previewEmail: { to: string; code: string; resetUrl: string };
        message: string;
      };
    }
  | { ok: false; error: string }
> {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please enter a valid registered email address' };
  }
  const store = await loadLocalStore();
  if (!store.users[email]) {
    return { ok: false, error: 'No account found with this email address' };
  }

  const randomVal = new Uint32Array(1);
  crypto.getRandomValues(randomVal);
  const code = String(100000 + (randomVal[0] % 900000));
  store.resets[email] = {
    email,
    codeHashHex: await sha256Hex(code),
    expiresAt: Date.now() + 1000 * 60 * 15,
    attempts: 0,
  };
  await saveLocalStore(store);

  return {
    ok: true,
    data: {
      ok: true,
      deliveryMode: 'preview',
      previewEmail: {
        to: email,
        code,
        resetUrl: '',
      },
      message: `Password reset code prepared for ${email}.`,
    },
  };
}

export async function localResetPassword(params: {
  email: string;
  code: string;
  newPassword: string;
  confirmPassword?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  const code = params.code.trim();
  if (!email || !code || params.newPassword.length < 8) {
    return { ok: false, error: 'Email, reset code, and a new password (min 8 chars) are required' };
  }
  if (params.confirmPassword !== undefined && params.newPassword !== params.confirmPassword) {
    return { ok: false, error: 'Passwords do not match' };
  }

  const store = await loadLocalStore();
  const userRec = store.users[email];
  const resetRec = store.resets[email];
  if (!userRec || !resetRec) {
    return { ok: false, error: 'No active password reset request found for this email.' };
  }
  if (Date.now() > resetRec.expiresAt) {
    delete store.resets[email];
    await saveLocalStore(store);
    return { ok: false, error: 'Your password reset code has expired. Please request a new one.' };
  }
  if (resetRec.attempts >= 5) {
    delete store.resets[email];
    await saveLocalStore(store);
    return { ok: false, error: 'Too many invalid attempts. Please request a new code.' };
  }

  const codeHash = await sha256Hex(code);
  if (!constantTimeHexEqual(codeHash, resetRec.codeHashHex)) {
    resetRec.attempts += 1;
    await saveLocalStore(store);
    return { ok: false, error: 'Invalid reset code' };
  }

  const { hashHex, saltHex } = await derivePasswordHash(params.newPassword);
  userRec.passwordHashHex = hashHex;
  userRec.saltHex = saltHex;
  delete store.resets[email];
  await saveLocalStore(store);
  return { ok: true };
}

export async function localChangePassword(params: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  if (params.newPassword.length < 8) {
    return { ok: false, error: 'New password must be at least 8 characters' };
  }
  const store = await loadLocalStore();
  const userRec = store.users[email];
  if (!userRec) {
    return { ok: false, error: 'Account not found in local storage' };
  }
  const curr = await derivePasswordHash(params.currentPassword, userRec.saltHex);
  if (!constantTimeHexEqual(curr.hashHex, userRec.passwordHashHex)) {
    return { ok: false, error: 'Current password is incorrect' };
  }
  const next = await derivePasswordHash(params.newPassword);
  userRec.passwordHashHex = next.hashHex;
  userRec.saltHex = next.saltHex;
  await saveLocalStore(store);
  return { ok: true };
}

export async function localUpdateCredentials(params: {
  currentEmail: string;
  newEmail: string;
  newPassword?: string;
}): Promise<{ ok: true; updatedEmail: string } | { ok: false; error: string }> {
  const currentEmail = params.currentEmail.trim().toLowerCase();
  const newEmail = params.newEmail.trim().toLowerCase();
  const newPassword = params.newPassword || '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
    return { ok: false, error: 'Please enter a valid email address' };
  }
  if (!newPassword && newEmail === currentEmail) {
    return { ok: false, error: 'Enter a new email or a new password (min 8 chars)' };
  }
  if (newPassword && newPassword.length < 8) {
    return { ok: false, error: 'New password must be at least 8 characters' };
  }

  const store = await loadLocalStore();
  const userRec = store.users[currentEmail];
  if (!userRec) {
    return { ok: false, error: 'Account not found in local storage' };
  }

  if (newEmail !== currentEmail) {
    if (store.users[newEmail]) {
      return { ok: false, error: 'An account with this email already exists' };
    }
    delete store.users[currentEmail];
    userRec.email = newEmail;
    store.users[newEmail] = userRec;
  }

  if (newPassword) {
    const next = await derivePasswordHash(newPassword);
    userRec.passwordHashHex = next.hashHex;
    userRec.saltHex = next.saltHex;
  }

  await saveLocalStore(store);
  return { ok: true, updatedEmail: userRec.email };
}

export async function localSaveUserLedger(
  userId: string,
  ledger: LedgerData,
  businessId?: string
): Promise<void> {
  const store = await loadLocalStore();
  if (!store.ledgersByBusiness[userId]) {
    store.ledgersByBusiness[userId] = {};
  }
  const targetId = businessId || store.activeBusinessByUser[userId] || 'biz_default';
  store.ledgersByBusiness[userId][targetId] = ledger;
  store.activeBusinessByUser[userId] = targetId;
  if (targetId === 'biz_default') {
    store.ledgers[userId] = ledger;
  }
  await saveLocalStore(store);
}

export async function localCreateBusiness(
  userId: string,
  profile: Partial<BusinessProfile>
): Promise<{
  activeBusinessId: string;
  businesses: BusinessWorkspaceSummary[];
  ledger: LedgerData;
}> {
  const store = await loadLocalStore();
  getLocalUserWorkspaces(store, userId);
  const newBizId = `biz_${Date.now()}_${bytesToHex(crypto.getRandomValues(new Uint8Array(3)))}`;
  const newLedger = createEmptyLedger({
    businessName: profile.businessName || '',
    phone: profile.phone || '',
    mfsAccounts: profile.mfsAccounts,
    language: profile.language || 'en',
    theme: profile.theme || 'emerald',
    setupCompleted: !!profile.setupCompleted,
  });
  store.ledgersByBusiness[userId][newBizId] = newLedger;
  store.activeBusinessByUser[userId] = newBizId;
  await saveLocalStore(store);
  return getLocalUserWorkspaces(store, userId);
}

export async function localSwitchBusiness(
  userId: string,
  businessId: string
): Promise<{
  ok: true;
  activeBusinessId: string;
  businesses: BusinessWorkspaceSummary[];
  ledger: LedgerData;
} | { ok: false; error: string }> {
  const store = await loadLocalStore();
  getLocalUserWorkspaces(store, userId);
  if (!store.ledgersByBusiness[userId]?.[businessId]) {
    return { ok: false, error: 'Business not found' };
  }
  store.activeBusinessByUser[userId] = businessId;
  await saveLocalStore(store);
  const ws = getLocalUserWorkspaces(store, userId);
  return { ok: true, ...ws };
}
