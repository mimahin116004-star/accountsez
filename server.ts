import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { createDemoLedger, createEmptyLedger } from './src/utils/demoSeed.ts';
import type { LedgerData } from './src/types/ledger.ts';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'accounts-ez-store.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const COOKIE_NAME = 'aez_session';

interface StoredUser {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

interface StoreShape {
  users: Record<string, StoredUser>; // keyed by lowercase email
  ledgers: Record<string, LedgerData>; // keyed by userId
  deletedIds: Record<string, Record<string, string>>; // userId -> { itemId: deletedAt }
}

let storeCache: StoreShape | null = null;
let writeQueue: Promise<void> = Promise.resolve();

async function ensureStore(): Promise<StoreShape> {
  if (storeCache) return storeCache;
  await fsp.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fsp.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoreShape;
    storeCache = {
      users: parsed.users || {},
      ledgers: parsed.ledgers || {},
      deletedIds: parsed.deletedIds || {},
    };
  } catch {
    storeCache = { users: {}, ledgers: {}, deletedIds: {} };
    await persistStore(storeCache);
  }
  return storeCache;
}

function persistStore(store: StoreShape): Promise<void> {
  writeQueue = writeQueue.then(async () => {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
    await fsp.writeFile(tmpFile, JSON.stringify(store, null, 2), 'utf8');
    await fsp.rename(tmpFile, DB_FILE);
  });
  return writeQueue;
}

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, s, 64).toString('hex');
  return { hash: derived, salt: s };
}

function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function signToken(userId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, email, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): { sub: string; email: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub: string;
      email: string;
      exp: number;
    };
    if (!data.sub || !data.email || Date.now() > data.exp) return null;
    return { sub: data.sub, email: data.email };
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

function setSessionCookie(res: Response, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=${60 * 60 * 24 * 30}`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0`
  );
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req);
    token = cookies[COOKIE_NAME] || '';
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const verified = verifyToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }

  const store = await ensureStore();
  const user = store.users[verified.email.toLowerCase()];
  if (!user || user.id !== verified.sub) {
    res.status(401).json({ error: 'Account not found' });
    return;
  }

  req.authUser = user;
  next();
}

/**
 * Deterministic ID-based merge to synchronize offline changes without duplicates or lost edits.
 */
function mergeCollectionsById<T extends { id: string; updatedAt?: string; createdAt?: string }>(
  serverArr: T[],
  clientArr: T[],
  deletedMap: Record<string, string>
): T[] {
  const map = new Map<string, T>();
  for (const item of serverArr) {
    if (!deletedMap[item.id]) {
      map.set(item.id, item);
    }
  }
  for (const item of clientArr) {
    const delAt = deletedMap[item.id];
    const itemTime = item.updatedAt || item.createdAt || '';
    if (delAt && delAt >= itemTime) {
      map.delete(item.id);
      continue;
    }
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const exTime = existing.updatedAt || existing.createdAt || '';
      if (itemTime >= exTime) {
        map.set(item.id, item);
      }
    }
  }
  return Array.from(map.values());
}

function mergeLedgers(
  server: LedgerData | undefined,
  client: LedgerData,
  deletedMap: Record<string, string>
): LedgerData {
  if (!server) return client;
  const clientNewer = (client.lastModifiedAt || '') >= (server.lastModifiedAt || '');

  // Merge array collections by ID while honoring deletedMap tombstones
  return {
    profile: clientNewer ? client.profile : server.profile,
    openingBalances: clientNewer ? client.openingBalances : server.openingBalances,
    products: mergeCollectionsById(server.products || [], client.products || [], deletedMap),
    openingInventory: mergeCollectionsById(
      server.openingInventory || [],
      client.openingInventory || [],
      deletedMap
    ),
    sales: mergeCollectionsById(server.sales || [], client.sales || [], deletedMap),
    purchases: mergeCollectionsById(server.purchases || [], client.purchases || [], deletedMap),
    settlements: mergeCollectionsById(server.settlements || [], client.settlements || [], deletedMap),
    expenses: mergeCollectionsById(server.expenses || [], client.expenses || [], deletedMap),
    transfers: mergeCollectionsById(server.transfers || [], client.transfers || [], deletedMap),
    balanceAdjustments: mergeCollectionsById(
      server.balanceAdjustments || [],
      client.balanceAdjustments || [],
      deletedMap
    ),
    dailyTargetAdjustments:
      clientNewer ? client.dailyTargetAdjustments || [] : server.dailyTargetAdjustments || [],
    auditLog: [...(server.auditLog || []), ...(client.auditLog || [])]
      .filter((entry, index, arr) => arr.findIndex((x) => x.id === entry.id) === index)
      .slice(-250),
    lastModifiedAt: new Date().toISOString(),
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  // CSRF / Origin check for state-changing cookie-authenticated requests
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const origin = req.headers.origin;
      const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
      if (origin && host) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== host && !req.headers.authorization && req.headers['x-requested-with'] !== 'AccountsEZ') {
            res.status(403).json({ error: 'Cross-origin request blocked' });
            return;
          }
        } catch {
          // ignore malformed origin
        }
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timezone: 'Asia/Dhaka' });
  });

  app.post('/api/auth/register', async (req, res) => {
    const fullName = String(req.body?.fullName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!fullName) {
      res.status(400).json({ error: 'Full name is required' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match' });
      return;
    }

    const store = await ensureStore();
    if (store.users[email]) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const { hash, salt } = hashPassword(password);
    const user: StoredUser = {
      id: userId,
      fullName,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
    };
    const ledger = createEmptyLedger({ setupCompleted: false });
    store.users[email] = user;
    store.ledgers[userId] = ledger;
    store.deletedIds[userId] = {};
    await persistStore(store);

    const token = signToken(userId, email);
    setSessionCookie(res, token);
    res.status(201).json({
      token,
      user: { id: user.id, fullName: user.fullName, email: user.email },
      ledger,
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const store = await ensureStore();
    const user = store.users[email];
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const ledger = store.ledgers[user.id] || createEmptyLedger({ setupCompleted: false });
    const token = signToken(user.id, user.email);
    setSessionCookie(res, token);
    res.json({
      token,
      user: { id: user.id, fullName: user.fullName, email: user.email },
      ledger,
    });
  });

  app.post('/api/auth/demo', async (_req, res) => {
    const email = 'demo@accountsez.local';
    const store = await ensureStore();
    let user = store.users[email];
    if (!user) {
      const userId = 'usr_demo_bismillah';
      const { hash, salt } = hashPassword(crypto.randomBytes(16).toString('hex'));
      user = {
        id: userId,
        fullName: 'Tariqul Islam',
        email,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: new Date().toISOString(),
      };
      store.users[email] = user;
      store.ledgers[userId] = createDemoLedger();
      store.deletedIds[userId] = {};
      await persistStore(store);
    } else if (!store.ledgers[user.id]) {
      store.ledgers[user.id] = createDemoLedger();
      await persistStore(store);
    }

    const token = signToken(user.id, user.email);
    setSessionCookie(res, token);
    res.json({
      token,
      user: { id: user.id, fullName: user.fullName, email: user.email },
      ledger: store.ledgers[user.id],
    });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const verificationText = String(req.body?.verificationText || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!email || !verificationText || newPassword.length < 8) {
      res.status(400).json({
        error: 'Valid email, verification info (full name or business phone), and password (min 8 chars) are required',
      });
      return;
    }

    const store = await ensureStore();
    const user = store.users[email];
    if (!user) {
      res.status(404).json({ error: 'No account found with that email address' });
      return;
    }

    const ledger = store.ledgers[user.id];
    const matchesName = user.fullName.toLowerCase() === verificationText.toLowerCase();
    const normalizedInputPhone = verificationText.replace(/[\s-]/g, '');
    const normalizedBizPhone = (ledger?.profile?.phone || '').replace(/[\s-]/g, '');
    const matchesPhone = normalizedBizPhone.length > 0 && normalizedInputPhone === normalizedBizPhone;

    if (!matchesName && !matchesPhone) {
      res.status(403).json({
        error: 'Verification did not match your registered Full Name or Business Phone Number',
      });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    await persistStore(store);

    res.json({ ok: true, message: 'Password updated successfully. You can now log in.' });
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!verifyPassword(currentPassword, user.passwordHash, user.passwordSalt)) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters' });
      return;
    }

    const store = await ensureStore();
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    await persistStore(store);
    res.json({ ok: true });
  });

  app.get('/api/auth/session', async (req, res) => {
    const authHeader = req.headers.authorization;
    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const cookies = parseCookies(req);
      token = cookies[COOKIE_NAME] || '';
    }
    if (!token) {
      res.json({ authenticated: false, user: null });
      return;
    }
    const verified = verifyToken(token);
    if (!verified) {
      res.json({ authenticated: false, user: null });
      return;
    }
    const store = await ensureStore();
    const user = store.users[verified.email.toLowerCase()];
    if (!user || user.id !== verified.sub) {
      res.json({ authenticated: false, user: null });
      return;
    }
    const ledger = store.ledgers[user.id] || createEmptyLedger({ setupCompleted: false });
    res.json({
      authenticated: true,
      user: { id: user.id, fullName: user.fullName, email: user.email },
      ledger,
    });
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const store = await ensureStore();
    const ledger = store.ledgers[user.id] || createEmptyLedger({ setupCompleted: false });
    res.json({
      user: { id: user.id, fullName: user.fullName, email: user.email },
      ledger,
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/ledger', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const store = await ensureStore();
    const ledger = store.ledgers[user.id] || createEmptyLedger({ setupCompleted: false });
    res.json({ ledger, deletedIds: store.deletedIds[user.id] || {} });
  });

  app.post('/api/ledger/sync', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const clientLedger = req.body?.ledger as LedgerData | undefined;
    const clientDeletedIds = (req.body?.deletedIds || {}) as Record<string, string>;

    if (!clientLedger || !clientLedger.profile) {
      res.status(400).json({ error: 'Invalid ledger payload' });
      return;
    }

    const store = await ensureStore();
    const existingDeleted = store.deletedIds[user.id] || {};
    const mergedDeleted = { ...existingDeleted, ...clientDeletedIds };
    store.deletedIds[user.id] = mergedDeleted;

    const mergedLedger = mergeLedgers(store.ledgers[user.id], clientLedger, mergedDeleted);
    store.ledgers[user.id] = mergedLedger;
    await persistStore(store);

    res.json({
      ledger: mergedLedger,
      deletedIds: mergedDeleted,
      syncedAt: new Date().toISOString(),
    });
  });

  const httpServer = http.createServer(app);

  // Mount Vite dev middleware or static production build
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));
  if (isProd) {
    app.use(express.static(path.resolve(process.cwd(), 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(process.cwd(), 'dist/index.html'));
    });
  } else {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Accounts EZ server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
