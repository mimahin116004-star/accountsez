import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import nodemailer from 'nodemailer';
import { createDemoLedger, createEmptyLedger } from './src/utils/demoSeed.ts';
import type { BusinessProfile, BusinessWorkspaceSummary, LedgerData } from './src/types/ledger.ts';

const PORT = Number(process.env.PORT) || 3000;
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

interface StoredResetToken {
  email: string;
  codeHash: string;
  tokenHash: string;
  expiresAt: number;
  attempts: number;
}

interface StoreShape {
  users: Record<string, StoredUser>; // keyed by lowercase email
  ledgers: Record<string, LedgerData>; // legacy single-ledger map keyed by userId
  ledgersByBusiness: Record<string, Record<string, LedgerData>>; // userId -> { businessId: LedgerData }
  activeBusinessByUser: Record<string, string>; // userId -> activeBusinessId
  deletedIds: Record<string, Record<string, string>>; // legacy userId -> { itemId: deletedAt }
  deletedIdsByBusiness: Record<string, Record<string, Record<string, string>>>; // userId -> { businessId -> deletedMap }
  resetTokens: Record<string, StoredResetToken>; // keyed by lowercase email
}

let storeCache: StoreShape | null = null;
let writeQueue: Promise<void> = Promise.resolve();

async function ensureStore(): Promise<StoreShape> {
  if (storeCache) return storeCache;
  await fsp.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fsp.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    storeCache = {
      users: parsed.users || {},
      ledgers: parsed.ledgers || {},
      ledgersByBusiness: parsed.ledgersByBusiness || {},
      activeBusinessByUser: parsed.activeBusinessByUser || {},
      deletedIds: parsed.deletedIds || {},
      deletedIdsByBusiness: parsed.deletedIdsByBusiness || {},
      resetTokens: parsed.resetTokens || {},
    };
  } catch {
    storeCache = {
      users: {},
      ledgers: {},
      ledgersByBusiness: {},
      activeBusinessByUser: {},
      deletedIds: {},
      deletedIdsByBusiness: {},
      resetTokens: {},
    };
    await persistStore(storeCache);
  }
  return storeCache;
}

function getUserWorkspaces(store: StoreShape, userId: string, createDemoIfMissing = false): {
  activeBusinessId: string;
  businesses: BusinessWorkspaceSummary[];
  ledger: LedgerData;
  deletedMap: Record<string, string>;
} {
  if (!store.ledgersByBusiness[userId] || Object.keys(store.ledgersByBusiness[userId]).length === 0) {
    const legacy = store.ledgers[userId];
    const initial = legacy || (createDemoIfMissing ? createDemoLedger() : createEmptyLedger({ setupCompleted: false }));
    store.ledgersByBusiness[userId] = { biz_default: initial };
    if (store.deletedIds[userId]) {
      store.deletedIdsByBusiness[userId] = { biz_default: store.deletedIds[userId] };
    }
  }
  const map = store.ledgersByBusiness[userId];
  let activeBusinessId = store.activeBusinessByUser[userId];
  if (!activeBusinessId || !map[activeBusinessId]) {
    activeBusinessId = Object.keys(map)[0] || 'biz_default';
    store.activeBusinessByUser[userId] = activeBusinessId;
  }
  if (!store.deletedIdsByBusiness[userId]) {
    store.deletedIdsByBusiness[userId] = {};
  }
  if (!store.deletedIdsByBusiness[userId][activeBusinessId]) {
    store.deletedIdsByBusiness[userId][activeBusinessId] = {};
  }
  const businesses: BusinessWorkspaceSummary[] = Object.entries(map).map(([id, l]) => ({
    id,
    businessName: l.profile.businessName || '',
    theme: l.profile.theme || 'emerald',
    language: l.profile.language || 'en',
    setupCompleted: !!l.profile.setupCompleted,
  }));
  return {
    activeBusinessId,
    businesses,
    ledger: map[activeBusinessId],
    deletedMap: store.deletedIdsByBusiness[userId][activeBusinessId],
  };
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
    savedCustomers: mergeCollectionsById(
      (server.savedCustomers || []).map((c) => ({ ...c, createdAt: c.updatedAt })),
      (client.savedCustomers || []).map((c) => ({ ...c, createdAt: c.updatedAt })),
      deletedMap
    ),
    savedSuppliers: mergeCollectionsById(
      (server.savedSuppliers || []).map((s) => ({ ...s, createdAt: s.updatedAt })),
      (client.savedSuppliers || []).map((s) => ({ ...s, createdAt: s.updatedAt })),
      deletedMap
    ),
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
    store.ledgersByBusiness[userId] = { biz_default: ledger };
    store.activeBusinessByUser[userId] = 'biz_default';
    store.deletedIds[userId] = {};
    store.deletedIdsByBusiness[userId] = { biz_default: {} };
    await persistStore(store);

    const ws = getUserWorkspaces(store, userId);
    const token = signToken(userId, email);
    setSessionCookie(res, token);
    res.status(201).json({
      token,
      user: { id: user.id, fullName: user.fullName, email: user.email },
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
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

    const ws = getUserWorkspaces(store, user.id);
    const token = signToken(user.id, user.email);
    setSessionCookie(res, token);
    res.json({
      token,
      user: { id: user.id, fullName: user.fullName, email: user.email },
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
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
      const demo = createDemoLedger();
      store.ledgers[userId] = demo;
      store.ledgersByBusiness[userId] = { biz_default: demo };
      store.activeBusinessByUser[userId] = 'biz_default';
      store.deletedIds[userId] = {};
      store.deletedIdsByBusiness[userId] = { biz_default: {} };
      await persistStore(store);
    }
    const ws = getUserWorkspaces(store, user.id, true);
    await persistStore(store);

    const token = signToken(user.id, user.email);
    setSessionCookie(res, token);
    res.json({
      token,
      user: { id: user.id, fullName: user.fullName, email: user.email },
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
    });
  });

  function sha256Hex(input: string): string {
    return crypto.createHash('sha256').update(input).digest('hex');
  }

  function safeHexEqual(a: string, b: string): boolean {
    const ba = Buffer.from(a, 'utf8');
    const bb = Buffer.from(b, 'utf8');
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  }

  function resolveAppBaseUrl(req: Request): string {
    const envUrl = (process.env.APP_URL || '').trim();
    if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
      return envUrl.replace(/\/$/, '');
    }
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim().toLowerCase();
    const proto = rawProto === 'https' ? 'https' : 'http';
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
    const safeHost = /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
    return `${proto}://${safeHost}`;
  }

  async function sendPasswordResetMail(params: {
    to: string;
    fullName: string;
    code: string;
    resetUrl: string;
  }): Promise<{ sent: boolean; provider: 'resend' | 'smtp' | 'none'; error?: string }> {
    const subject = 'Accounts EZ — Password Reset Instructions';
    const textBody = [
      `Hello ${params.fullName},`,
      '',
      'We received a request to reset your Accounts EZ password.',
      `Your 6-digit reset code is: ${params.code}`,
      '',
      `Or click this link to reset your password directly:`,
      params.resetUrl,
      '',
      'This code and link will expire in 15 minutes. If you did not request this, you can safely ignore this email.',
    ].join('\n');

    const htmlBody = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;color:#0f172a;">
        <h2 style="margin:0 0 12px;color:#0f4c3a;">Accounts EZ Password Reset</h2>
        <p style="margin:0 0 12px;font-size:14px;">Hello <strong>${params.fullName.replace(/[<>&]/g, '')}</strong>,</p>
        <p style="margin:0 0 16px;font-size:14px;">Use the 6-digit verification code below or click the button to renew your password:</p>
        <div style="background:#f1f5f9;border-radius:8px;padding:14px;text-align:center;font-size:24px;font-weight:700;letter-spacing:6px;font-family:monospace;margin-bottom:18px;">
          ${params.code}
        </div>
        <p style="margin:0 0 18px;text-align:center;">
          <a href="${params.resetUrl}" style="display:inline-block;background:#0f4c3a;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;font-size:14px;">
            Renew Password
          </a>
        </p>
        <p style="margin:0;font-size:12px;color:#64748b;">This link and code expire in 15 minutes. If you did not request a reset, please ignore this email.</p>
      </div>
    `;

    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    if (resendKey) {
      try {
        const fromAddress = (process.env.SMTP_FROM || 'Accounts EZ <onboarding@resend.dev>').trim();
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [params.to],
            subject,
            text: textBody,
            html: htmlBody,
          }),
        });
        if (!resp.ok) {
          const errTxt = await resp.text();
          return { sent: false, provider: 'resend', error: errTxt || `Resend error (${resp.status})` };
        }
        return { sent: true, provider: 'resend' };
      } catch (err) {
        return {
          sent: false,
          provider: 'resend',
          error: err instanceof Error ? err.message : 'Resend request failed',
        };
      }
    }

    const smtpHost = (process.env.SMTP_HOST || '').trim();
    const smtpUser = (process.env.SMTP_USER || '').trim();
    const smtpPass = (process.env.SMTP_PASS || '').trim();
    if (smtpHost && smtpUser && smtpPass) {
      try {
        const smtpPort = Number(process.env.SMTP_PORT || 465);
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: { user: smtpUser, pass: smtpPass },
        });
        const fromAddress = (process.env.SMTP_FROM || `Accounts EZ <${smtpUser}>`).trim();
        await transporter.sendMail({
          from: fromAddress,
          to: params.to,
          subject,
          text: textBody,
          html: htmlBody,
        });
        return { sent: true, provider: 'smtp' };
      } catch (err) {
        return {
          sent: false,
          provider: 'smtp',
          error: err instanceof Error ? err.message : 'SMTP delivery failed',
        };
      }
    }

    return { sent: false, provider: 'none' };
  }

  app.post('/api/auth/forgot-password', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid registered email address' });
      return;
    }

    const store = await ensureStore();
    const user = store.users[email];
    if (!user) {
      res.status(404).json({ error: 'No account found with this email address' });
      return;
    }

    const rawCode = String(crypto.randomInt(100000, 999999));
    const rawToken = crypto.randomBytes(24).toString('hex');
    store.resetTokens[email] = {
      email,
      codeHash: sha256Hex(rawCode),
      tokenHash: sha256Hex(rawToken),
      expiresAt: Date.now() + 1000 * 60 * 15, // 15 minutes
      attempts: 0,
    };
    await persistStore(store);

    const baseUrl = resolveAppBaseUrl(req);
    const resetUrl = `${baseUrl}/?resetToken=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(email)}`;
    const mailRes = await sendPasswordResetMail({
      to: email,
      fullName: user.fullName,
      code: rawCode,
      resetUrl,
    });

    if (mailRes.sent) {
      res.json({
        ok: true,
        deliveryMode: 'email',
        message: `Password renewal link and 6-digit code sent to ${email}. Please check your inbox (and spam folder).`,
      });
      return;
    }

    if (mailRes.provider !== 'none') {
      res.status(502).json({
        error: `Could not deliver password reset email (${mailRes.error || 'mail provider error'}). Please check mail server configuration.`,
      });
      return;
    }

    const isProdRuntime =
      process.env.NODE_ENV === 'production' ||
      (fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html')) &&
        process.env.npm_lifecycle_event === 'start');

    if (isProdRuntime) {
      res.status(503).json({
        error:
          'Email delivery is not configured on the server yet. Configure SMTP or Resend credentials in server secrets to send reset emails.',
      });
      return;
    }

    res.json({
      ok: true,
      deliveryMode: 'preview',
      previewEmail: {
        to: email,
        code: rawCode,
        resetUrl,
      },
      message: `Mail preview generated for ${email}. Configure SMTP or Resend in environment secrets for live inbox delivery.`,
    });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    const resetToken = String(req.body?.resetToken || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = req.body?.confirmPassword !== undefined ? String(req.body.confirmPassword) : undefined;

    if (!email || (!code && !resetToken) || newPassword.length < 8) {
      res.status(400).json({
        error: 'Email, reset code (or reset link token), and a new password (min 8 chars) are required',
      });
      return;
    }
    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match' });
      return;
    }

    const store = await ensureStore();
    const user = store.users[email];
    const tokenEntry = store.resetTokens[email];
    if (!user || !tokenEntry) {
      res.status(400).json({ error: 'No active password reset request found for this email. Please request a new reset email.' });
      return;
    }
    if (Date.now() > tokenEntry.expiresAt) {
      delete store.resetTokens[email];
      await persistStore(store);
      res.status(400).json({ error: 'Your password reset code/link has expired. Please request a new one.' });
      return;
    }
    if (tokenEntry.attempts >= 5) {
      delete store.resetTokens[email];
      await persistStore(store);
      res.status(429).json({ error: 'Too many invalid attempts. Please request a new reset email.' });
      return;
    }

    const tokenMatched = resetToken ? safeHexEqual(sha256Hex(resetToken), tokenEntry.tokenHash) : false;
    const codeMatched = code ? safeHexEqual(sha256Hex(code), tokenEntry.codeHash) : false;

    if (!tokenMatched && !codeMatched) {
      tokenEntry.attempts += 1;
      await persistStore(store);
      res.status(403).json({ error: 'Invalid reset code or expired reset link' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    delete store.resetTokens[email];
    await persistStore(store);

    res.json({ ok: true, message: 'Password renewed successfully. You can now log in with your new password.' });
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
    const ws = getUserWorkspaces(store, user.id);
    res.json({
      authenticated: true,
      token,
      user: { id: user.id, fullName: user.fullName, email: user.email },
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
    });
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const store = await ensureStore();
    const ws = getUserWorkspaces(store, user.id);
    res.json({
      user: { id: user.id, fullName: user.fullName, email: user.email },
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/ledger', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const store = await ensureStore();
    const ws = getUserWorkspaces(store, user.id);
    res.json({
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
      deletedIds: ws.deletedMap,
    });
  });

  app.post('/api/businesses', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const profileInput = (req.body?.profile || {}) as Partial<BusinessProfile>;
    const store = await ensureStore();
    getUserWorkspaces(store, user.id);

    const newBizId = `biz_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const newLedger = createEmptyLedger({
      businessName: String(profileInput.businessName || '').trim(),
      phone: String(profileInput.phone || '').trim(),
      mfsAccounts: Array.isArray(profileInput.mfsAccounts) ? profileInput.mfsAccounts : undefined,
      language: profileInput.language === 'bn' ? 'bn' : 'en',
      theme: profileInput.theme || 'emerald',
      setupCompleted: !!profileInput.setupCompleted,
    });

    store.ledgersByBusiness[user.id][newBizId] = newLedger;
    store.activeBusinessByUser[user.id] = newBizId;
    store.deletedIdsByBusiness[user.id][newBizId] = {};
    await persistStore(store);

    const ws = getUserWorkspaces(store, user.id);
    res.status(201).json({
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
      deletedIds: ws.deletedMap,
    });
  });

  app.post('/api/businesses/switch', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const businessId = String(req.body?.businessId || '').trim();
    const store = await ensureStore();
    getUserWorkspaces(store, user.id);

    const bizMap = store.ledgersByBusiness[user.id] || {};
    if (!businessId || !bizMap[businessId]) {
      res.status(404).json({ error: 'Business workspace not found for this account' });
      return;
    }

    store.activeBusinessByUser[user.id] = businessId;
    await persistStore(store);

    const ws = getUserWorkspaces(store, user.id);
    res.json({
      activeBusinessId: ws.activeBusinessId,
      businesses: ws.businesses,
      ledger: ws.ledger,
      deletedIds: ws.deletedMap,
    });
  });

  app.post('/api/ledger/sync', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const clientLedger = req.body?.ledger as LedgerData | undefined;
    const clientDeletedIds = (req.body?.deletedIds || {}) as Record<string, string>;
    const requestedBizId = typeof req.body?.businessId === 'string' ? req.body.businessId.trim() : '';

    if (!clientLedger || !clientLedger.profile) {
      res.status(400).json({ error: 'Invalid ledger payload' });
      return;
    }

    const store = await ensureStore();
    const ws = getUserWorkspaces(store, user.id);
    const targetBizId =
      requestedBizId && store.ledgersByBusiness[user.id]?.[requestedBizId]
        ? requestedBizId
        : ws.activeBusinessId;

    const existingDeleted = store.deletedIdsByBusiness[user.id]?.[targetBizId] || {};
    const mergedDeleted = { ...existingDeleted, ...clientDeletedIds };
    store.deletedIdsByBusiness[user.id][targetBizId] = mergedDeleted;

    const mergedLedger = mergeLedgers(
      store.ledgersByBusiness[user.id][targetBizId],
      clientLedger,
      mergedDeleted
    );
    store.ledgersByBusiness[user.id][targetBizId] = mergedLedger;
    if (targetBizId === 'biz_default') {
      store.ledgers[user.id] = mergedLedger;
    }
    await persistStore(store);

    const refreshed = getUserWorkspaces(store, user.id);
    res.json({
      activeBusinessId: targetBizId,
      businesses: refreshed.businesses,
      ledger: mergedLedger,
      deletedIds: mergedDeleted,
      syncedAt: new Date().toISOString(),
    });
  });

  // Guarantee /api/* always responds with JSON (never HTML fallback)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      res.status(400).json({ error: msg });
      return;
    }
    next(err);
  });

  const httpServer = http.createServer(app);

  // Mount Vite dev middleware or static production build
  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (hasDist && process.env.npm_lifecycle_event === 'start');
  if (isProd && hasDist) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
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
