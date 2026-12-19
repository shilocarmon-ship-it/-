import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ExpenseCategory =
  | 'groceries'
  | 'dining'
  | 'transport'
  | 'bills'
  | 'housing'
  | 'shopping'
  | 'health'
  | 'leisure'
  | 'subscriptions'
  | 'other';

type PaidBy = 'hila' | 'shilo' | 'shared';
type QueuePaymentMethod = 'apple_pay' | 'direct_debit' | 'transfer' | 'credit_card';
type QueueSource = 'apple_pay_shortcut' | 'hapoalim_sync';

interface QueuedApplePayTx {
  id: string;
  householdId: string;
  date: string;
  month: string;
  merchant: string;
  category: ExpenseCategory;
  amount: number;
  paidBy: PaidBy;
  paymentMethod: QueuePaymentMethod;
  source: QueueSource;
  cardLabel: string;
  notes: string;
  externalRef: string;
  receivedAt: string;
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface PairingRecord {
  keyHash: string;
  householdId: string;
  ownerUid: string;
  createdAt: string;
}

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PENDING_ITEMS = 200;

const ALLOWED_CATEGORIES: ExpenseCategory[] = [
  'groceries',
  'dining',
  'transport',
  'bills',
  'housing',
  'shopping',
  'health',
  'leisure',
  'subscriptions',
  'other',
];

function loadFirebaseConfig(): FirebaseAppletConfig {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(cfgPath, 'utf-8');
  const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
  if (!parsed.apiKey || !parsed.projectId) {
    throw new Error('Missing Firebase apiKey or projectId in firebase-applet-config.json');
  }
  return { apiKey: parsed.apiKey, projectId: parsed.projectId };
}

const firebaseConfig = loadFirebaseConfig();

// In-memory store (no plaintext secrets stored on disk)
const pendingTransactions: QueuedApplePayTx[] = [];
const pairingKeysByHousehold = new Map<string, PairingRecord>();
const tokenCache = new Map<string, { user: VerifiedUser; expiresAt: number }>();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeMatchHex(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function todayJerusalem(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

function guessCategoryFromMerchant(merchant: string): ExpenseCategory {
  const m = merchant.toLowerCase();
  if (/רמי לוי|שופרסל|יוחננוף|ויקטורי|מגה|טיב טעם|אושר עד|קרפור|carrefour|am:pm|ampm|מכולת|סופר|יינות ביתן/.test(m)) {
    return 'groceries';
  }
  if (/וולט|wolt|תן ביס|10bis|ארומה|aroma|קפה|cafe|coffee|מסעד|בורגר|פיצה|סושי|מקדונלד|shawarma|שווארמה|מאפיי/.test(m)) {
    return 'dining';
  }
  if (/פז|דלק|סונול|דור אלון|gett|גט|אובר|uber|פנגו|pango|סלופארק|רכבת|אגד|דן|רב קו|רב-קו|hopon|ליים|lime|bird/.test(m)) {
    return 'transport';
  }
  if (/חשמל|מי |ארנונה|גז|בזק|פרטנר|סלקום|פלאפון|הוט|hot|yes|יס|ביטוח|ביטוח לאומי|עיריית|ועד בית/.test(m)) {
    return 'bills';
  }
  if (/שכירות|משכנתא|דיור|הלוואה/.test(m)) {
    return 'housing';
  }
  if (/סופר פארם|super-pharm|בי פארם|מכבי|כללית|מאוחדת|לאומית|רופא|בית מרקחת|דנט/.test(m)) {
    return 'health';
  }
  if (/זארה|zara|קסטרו|פוקס|fox|h&m|ikea|איקאה|אמזון|amazon|אסוס|asos|ksp|אייבורי|טרמינל|terminal/.test(m)) {
    return 'shopping';
  }
  if (/netflix|נטפליקס|spotify|ספוטיפיי|apple\.com|icloud|google|יוטיוב|youtube|disney/.test(m)) {
    return 'subscriptions';
  }
  if (/סינמה|yes planet|פלאנט|הופעה|בר|פאב|מלון|טיסה|airbnb|booking|חדר כושר|פילאטיס/.test(m)) {
    return 'leisure';
  }
  return 'other';
}

function parseAmount(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 && raw <= 1_000_000 ? Math.round(raw * 100) / 100 : null;
  }
  if (typeof raw === 'string') {
    // Handles strings sent by iOS Shortcuts such as "₪42.50", "42,50 ILS", "1,234.50"
    let cleaned = raw.replace(/[^\d.,-]/g, '').trim();
    if (!cleaned) return null;
    if (cleaned.includes(',') && cleaned.includes('.')) {
      cleaned = cleaned.replace(/,/g, '');
    } else if (cleaned.includes(',')) {
      const parts = cleaned.split(',');
      if (parts[parts.length - 1].length === 2) {
        cleaned = cleaned.replace(',', '.');
      } else {
        cleaned = cleaned.replace(/,/g, '');
      }
    }
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 && num <= 1_000_000 ? Math.round(num * 100) / 100 : null;
  }
  return null;
}

function getWebhookBaseUrl(req: Request): string {
  const configuredUrl = process.env.APP_URL?.trim();
  if (configuredUrl && /^https?:\/\//i.test(configuredUrl)) {
    return configuredUrl.replace(/\/+$/, '');
  }
  const forwardedProto = req.header('x-forwarded-proto');
  const proto = forwardedProto ? forwardedProto.split(',')[0].trim() : req.protocol;
  const host = req.header('x-forwarded-host')?.split(',')[0].trim() || req.header('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

async function verifyFirebaseIdToken(req: Request): Promise<VerifiedUser | null> {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return null;
  }

  const cacheKey = sha256Hex(idToken);
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId || !u?.email || !u?.emailVerified) return null;
    const verified: VerifiedUser = {
      uid: u.localId,
      email: u.email,
      emailVerified: Boolean(u.emailVerified),
    };
    if (tokenCache.size > 200) {
      tokenCache.clear();
    }
    tokenCache.set(cacheKey, { user: verified, expiresAt: Date.now() + 30_000 });
    return verified;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  verifiedUser?: VerifiedUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = await verifyFirebaseIdToken(req);
  if (!user) {
    res.status(401).json({ error: 'נדרשת התחברות מאומתת עם חשבון Google.' });
    return;
  }
  req.verifiedUser = user;
  next();
}

function parseBankHapoalimMessage(rawText: string): { merchant: string; amount: number; notes: string } | null {
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const amountMatch = text.match(/(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:₪|ש"ח|שח|ILS)/i);
  if (!amountMatch) return null;
  const amount = parseAmount(amountMatch[1]);
  if (amount === null) return null;

  const payeeMatch = text.match(/(?:בגין|לטובת|לפקודת|עבור|ב-|אצל|מבית עסק)\s+([^.,\n]{2,60})/);
  const merchant = (payeeMatch?.[1] || 'חיוב מחשבון בנק הפועלים').trim().slice(0, 100);
  return {
    merchant,
    amount,
    notes: text.slice(0, 260),
  };
}

function enqueueTransaction(input: {
  householdId: string;
  merchant: string;
  amount: number;
  paidBy: PaidBy;
  paymentMethod?: QueuePaymentMethod;
  source?: QueueSource;
  category?: ExpenseCategory;
  date?: string;
  cardLabel?: string;
  notes?: string;
  externalRef?: string;
}): QueuedApplePayTx {
  const safeDate = input.date && VALID_DATE_RE.test(input.date) ? input.date : todayJerusalem();
  const safeMonth = safeDate.slice(0, 7);
  const safeMerchant = input.merchant.trim().slice(0, 100) || 'תשלום Apple Pay';
  const safeCategory =
    input.category && ALLOWED_CATEGORIES.includes(input.category)
      ? input.category
      : guessCategoryFromMerchant(safeMerchant);
  const safeSource: QueueSource = input.source === 'hapoalim_sync' ? 'hapoalim_sync' : 'apple_pay_shortcut';
  const safeMethod: QueuePaymentMethod =
    input.paymentMethod || (safeSource === 'hapoalim_sync' ? 'direct_debit' : 'apple_pay');

  const tx: QueuedApplePayTx = {
    id: `${safeSource === 'hapoalim_sync' ? 'hp' : 'ap'}_${crypto.randomBytes(8).toString('hex')}`,
    householdId: input.householdId,
    date: safeDate,
    month: safeMonth,
    merchant: safeMerchant,
    category: safeCategory,
    amount: input.amount,
    paidBy: input.paidBy,
    paymentMethod: safeMethod,
    source: safeSource,
    cardLabel: (input.cardLabel || (safeSource === 'hapoalim_sync' ? 'בנק הפועלים' : '')).trim().slice(0, 40),
    notes: (
      input.notes ||
      (safeSource === 'hapoalim_sync'
        ? 'נשאב אוטומטית מהתראת בנק הפועלים'
        : 'נשאב אוטומטית דרך קיצורי דרך (Apple Pay)')
    )
      .trim()
      .slice(0, 300),
    externalRef: (
      input.externalRef ||
      `${safeSource === 'hapoalim_sync' ? 'hp' : 'ap'}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
    )
      .trim()
      .slice(0, 120),
    receivedAt: new Date().toISOString(),
  };

  pendingTransactions.push(tx);
  while (pendingTransactions.length > MAX_PENDING_ITEMS) {
    pendingTransactions.shift();
  }
  return tx;
}

function resolveWebhookAuth(providedKey: string): { valid: boolean; householdId: string | null; isEnvKey: boolean } {
  const cleanKey = providedKey.trim();
  if (!cleanKey || cleanKey.length > 256) {
    return { valid: false, householdId: null, isEnvKey: false };
  }
  const providedHash = sha256Hex(cleanKey);

  const envKey = process.env.APPLE_PAY_WEBHOOK_KEY?.trim();
  if (envKey) {
    const envHash = sha256Hex(envKey);
    if (timingSafeMatchHex(providedHash, envHash)) {
      return { valid: true, householdId: null, isEnvKey: true };
    }
  }

  for (const record of pairingKeysByHousehold.values()) {
    if (timingSafeMatchHex(providedHash, record.keyHash)) {
      return { valid: true, householdId: record.householdId, isEnvKey: false };
    }
  }

  return { valid: false, householdId: null, isEnvKey: false };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Authenticated status for the Apple Pay sync setup panel
  app.get('/api/apple-pay/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const rawHouseholdId = String(req.query.householdId || '').trim();
    if (!VALID_ID_RE.test(rawHouseholdId)) {
      res.status(400).json({ error: 'מזהה תקציב לא תקין.' });
      return;
    }
    const usesEnvKey = Boolean(process.env.APPLE_PAY_WEBHOOK_KEY?.trim());
    const hasClaimedKey = pairingKeysByHousehold.has(rawHouseholdId);
    const pendingCount = pendingTransactions.filter((t) => t.householdId === rawHouseholdId).length;
    res.json({
      configured: usesEnvKey || hasClaimedKey,
      usesEnvKey,
      hasClaimedKey,
      pendingCount,
      webhookUrl: `${getWebhookBaseUrl(req)}/api/apple-pay`,
      bankWebhookUrl: `${getWebhookBaseUrl(req)}/api/bank-sync`,
    });
  });

  // Authenticated endpoint to generate/rotate a pairing key when env var is not configured
  app.post('/api/apple-pay/rotate-key', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.verifiedUser!;
    const householdId = typeof req.body?.householdId === 'string' ? req.body.householdId.trim() : '';
    if (!VALID_ID_RE.test(householdId)) {
      res.status(400).json({ error: 'מזהה תקציב לא תקין.' });
      return;
    }
    if (process.env.APPLE_PAY_WEBHOOK_KEY?.trim()) {
      res.status(409).json({
        error: 'מוגדר מפתח קבוע בהגדרות הסביבה (APPLE_PAY_WEBHOOK_KEY).',
      });
      return;
    }

    const newKey = `ap_${crypto.randomBytes(18).toString('base64url')}`;
    pairingKeysByHousehold.set(householdId, {
      keyHash: sha256Hex(newKey),
      householdId,
      ownerUid: user.uid,
      createdAt: new Date().toISOString(),
    });

    res.json({
      webhookKey: newKey,
      webhookUrl: `${getWebhookBaseUrl(req)}/api/apple-pay`,
    });
  });

  // Public webhook called automatically by iOS Shortcuts (Wallet -> Transaction automation)
  app.post('/api/apple-pay', (req: Request, res: Response) => {
    const headerKey = req.header('x-apple-pay-key') || '';
    const authHeader = req.header('authorization') || '';
    const bearerKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const bodyKey = typeof req.body?.key === 'string' ? req.body.key : '';
    const providedKey = headerKey || bearerKey || bodyKey;

    const authResult = resolveWebhookAuth(providedKey);
    if (!authResult.valid) {
      res.status(401).json({ error: 'מפתח חיבור Apple Pay חסר או שגוי.' });
      return;
    }

    const bodyHouseholdId = typeof req.body?.householdId === 'string' ? req.body.householdId.trim() : '';
    const targetHouseholdId = authResult.householdId || bodyHouseholdId;
    if (!VALID_ID_RE.test(targetHouseholdId)) {
      res.status(400).json({ error: 'חובה לשלוח householdId תקין בגוף הבקשה.' });
      return;
    }

    const amount = parseAmount(req.body?.amount);
    if (amount === null) {
      res.status(400).json({ error: 'סכום העסקה לא תקין.' });
      return;
    }

    const merchant = typeof req.body?.merchant === 'string' ? req.body.merchant : 'תשלום Apple Pay';
    const rawPaidBy = typeof req.body?.paidBy === 'string' ? req.body.paidBy.trim().toLowerCase() : 'shilo';
    const paidBy: PaidBy =
      rawPaidBy === 'hila' || rawPaidBy === 'הילה'
        ? 'hila'
        : rawPaidBy === 'shared' || rawPaidBy === 'משותף'
          ? 'shared'
          : 'shilo';

    const rawCat = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
    const category = ALLOWED_CATEGORIES.includes(rawCat as ExpenseCategory)
      ? (rawCat as ExpenseCategory)
      : undefined;

    const tx = enqueueTransaction({
      householdId: targetHouseholdId,
      merchant,
      amount,
      paidBy,
      category,
      date: typeof req.body?.date === 'string' ? req.body.date.trim() : undefined,
      cardLabel: typeof req.body?.card === 'string' ? req.body.card : undefined,
      notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
      externalRef: typeof req.body?.externalRef === 'string' ? req.body.externalRef : undefined,
    });

    res.status(201).json({ ok: true, id: tx.id, merchant: tx.merchant, amount: tx.amount, category: tx.category });
  });

  // Authenticated test trigger from inside the app UI so users can verify Apple Pay sync end-to-end
  app.post('/api/apple-pay/test', requireAuth, (req: AuthedRequest, res: Response) => {
    const householdId = typeof req.body?.householdId === 'string' ? req.body.householdId.trim() : '';
    if (!VALID_ID_RE.test(householdId)) {
      res.status(400).json({ error: 'מזהה תקציב לא תקין.' });
      return;
    }
    const rawPaidBy = req.body?.paidBy;
    const paidBy: PaidBy = rawPaidBy === 'hila' || rawPaidBy === 'shared' ? rawPaidBy : 'shilo';
    const amount = parseAmount(req.body?.amount ?? 34.9);
    if (amount === null) {
      res.status(400).json({ error: 'סכום לא תקין.' });
      return;
    }
    const merchant = typeof req.body?.merchant === 'string' && req.body.merchant.trim()
      ? req.body.merchant.trim()
      : 'ארומה אספרסו בר (בדיקת Apple Pay)';

    const tx = enqueueTransaction({
      householdId,
      merchant,
      amount,
      paidBy,
      cardLabel: 'Apple Pay •••• 4281',
      notes: 'עסקת בדיקה חיה מסימולטור קיצורי דרך',
    });

    res.status(201).json({ ok: true, transaction: tx });
  });

  // Public webhook called by iOS Shortcuts Automation for Bank Hapoalim SMS / email debit alerts
  app.post('/api/bank-sync', (req: Request, res: Response) => {
    const headerKey = req.header('x-apple-pay-key') || req.header('x-bank-sync-key') || '';
    const authHeader = req.header('authorization') || '';
    const bearerKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const bodyKey = typeof req.body?.key === 'string' ? req.body.key : '';
    const providedKey = headerKey || bearerKey || bodyKey;

    const authResult = resolveWebhookAuth(providedKey);
    if (!authResult.valid) {
      res.status(401).json({ error: 'מפתח חיבור חסר או שגוי.' });
      return;
    }

    const bodyHouseholdId = typeof req.body?.householdId === 'string' ? req.body.householdId.trim() : '';
    const targetHouseholdId = authResult.householdId || bodyHouseholdId;
    if (!VALID_ID_RE.test(targetHouseholdId)) {
      res.status(400).json({ error: 'חובה לשלוח householdId תקין בגוף הבקשה.' });
      return;
    }

    const rawMessage = typeof req.body?.message === 'string' ? req.body.message : '';
    const parsedFromMsg = rawMessage ? parseBankHapoalimMessage(rawMessage) : null;

    const amount = parseAmount(req.body?.amount) ?? parsedFromMsg?.amount ?? null;
    if (amount === null) {
      res.status(400).json({ error: 'לא זוהה סכום חיוב תקין מהודעת הבנק.' });
      return;
    }

    const merchant =
      (typeof req.body?.merchant === 'string' && req.body.merchant.trim()) ||
      parsedFromMsg?.merchant ||
      'חיוב מבנק הפועלים';

    const rawPaidBy = typeof req.body?.paidBy === 'string' ? req.body.paidBy.trim().toLowerCase() : 'shared';
    const paidBy: PaidBy =
      rawPaidBy === 'hila' || rawPaidBy === 'הילה'
        ? 'hila'
        : rawPaidBy === 'shilo' || rawPaidBy === 'שילה'
          ? 'shilo'
          : 'shared';

    const rawCat = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
    const category = ALLOWED_CATEGORIES.includes(rawCat as ExpenseCategory)
      ? (rawCat as ExpenseCategory)
      : undefined;

    const tx = enqueueTransaction({
      householdId: targetHouseholdId,
      merchant,
      amount,
      paidBy,
      paymentMethod: 'direct_debit',
      source: 'hapoalim_sync',
      category,
      date: typeof req.body?.date === 'string' ? req.body.date.trim() : undefined,
      cardLabel: typeof req.body?.account === 'string' ? req.body.account : 'בנק הפועלים עו״ש',
      notes: (typeof req.body?.notes === 'string' && req.body.notes.trim()) || parsedFromMsg?.notes || 'חויב אוטומטית בחשבון בנק הפועלים',
      externalRef: typeof req.body?.externalRef === 'string' ? req.body.externalRef : undefined,
    });

    res.status(201).json({ ok: true, id: tx.id, merchant: tx.merchant, amount: tx.amount, category: tx.category });
  });

  // Authenticated live test trigger for Bank Hapoalim debit alert
  app.post('/api/bank-sync/test', requireAuth, (req: AuthedRequest, res: Response) => {
    const householdId = typeof req.body?.householdId === 'string' ? req.body.householdId.trim() : '';
    if (!VALID_ID_RE.test(householdId)) {
      res.status(400).json({ error: 'מזהה תקציב לא תקין.' });
      return;
    }

    const tx = enqueueTransaction({
      householdId,
      merchant: 'עיריית תל אביב - ארנונה (בדיקה)',
      amount: 465.0,
      paidBy: 'shared',
      paymentMethod: 'direct_debit',
      source: 'hapoalim_sync',
      cardLabel: 'בנק הפועלים עו״ש',
      notes: 'חיוב בדיקה חי מסנכרון התראות בנק הפועלים',
    });

    res.status(201).json({ ok: true, transaction: tx });
  });

  // Authenticated fetch of queued Apple Pay charges for the household
  app.get('/api/apple-pay/pending', requireAuth, (req: AuthedRequest, res: Response) => {
    const householdId = String(req.query.householdId || '').trim();
    if (!VALID_ID_RE.test(householdId)) {
      res.status(400).json({ error: 'מזהה תקציב לא תקין.' });
      return;
    }
    const items = pendingTransactions.filter((t) => t.householdId === householdId);
    res.json({ items });
  });

  // Authenticated acknowledgment once items have been persisted to Firestore
  app.post('/api/apple-pay/ack', requireAuth, (req: AuthedRequest, res: Response) => {
    const householdId = typeof req.body?.householdId === 'string' ? req.body.householdId.trim() : '';
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (!VALID_ID_RE.test(householdId) || ids.length > 200) {
      res.status(400).json({ error: 'בקשת אישור לא תקינה.' });
      return;
    }
    const idSet = new Set(ids.filter((v: unknown): v is string => typeof v === 'string' && VALID_ID_RE.test(v)));
    for (let i = pendingTransactions.length - 1; i >= 0; i--) {
      const tx = pendingTransactions[i];
      if (tx.householdId === householdId && idSet.has(tx.id)) {
        pendingTransactions.splice(i, 1);
      }
    }
    res.json({ ok: true });
  });

  // Dev Vite middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
