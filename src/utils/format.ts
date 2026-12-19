import { CATEGORY_LABELS, Expense, ExpenseCategory, PaidBy, PAYMENT_METHOD_LABELS } from '../types';

export function formatILS(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: 'ILS',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe);
}

export function formatILSExact(amount: number): string {
  const hasCents = Math.abs(amount % 1) > 0.004;
  return formatILS(amount, hasCents);
}

export function currentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function todayIsoDate(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthHebrew(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  return new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }).format(d);
}

export function formatDateHebrew(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [, m, d] = isoDate.split('-');
  return `${d}/${m}`;
}

export function guessCategory(merchant: string): ExpenseCategory {
  const m = merchant.toLowerCase();
  if (/רמי לוי|שופרסל|יוחננוף|ויקטורי|מגה|טיב טעם|אושר עד|קרפור|carrefour|am:pm|מכולת|סופר/.test(m)) {
    return 'groceries';
  }
  if (/וולט|wolt|תן ביס|ארומה|קפה|cafe|coffee|מסעד|בורגר|פיצה|סושי|מקדונלד|שווארמה|מאפיי/.test(m)) {
    return 'dining';
  }
  if (/פז|דלק|סונול|דור אלון|gett|גט|אובר|פנגו|רכבת|אגד|דן|רב קו|רב-קו|ליים/.test(m)) {
    return 'transport';
  }
  if (/חשמל|מים|ארנונה|גז|בזק|פרטנר|סלקום|פלאפון|הוט|ביטוח|וועד/.test(m)) {
    return 'bills';
  }
  if (/שכירות|משכנתא|דיור/.test(m)) {
    return 'housing';
  }
  if (/סופר פארם|בי פארם|מכבי|כללית|מאוחדת|לאומית|רופא|מרקחת/.test(m)) {
    return 'health';
  }
  if (/זארה|קסטרו|פוקס|איקאה|ikea|אמזון|אסוס|ksp|אייבורי|טרמינל/.test(m)) {
    return 'shopping';
  }
  if (/netflix|נטפליקס|spotify|ספוטיפיי|apple|icloud|google|youtube|disney/.test(m)) {
    return 'subscriptions';
  }
  if (/סינמה|פלאנט|הופעה|בר|פאב|מלון|טיסה|airbnb|booking|כושר|פילאטיס/.test(m)) {
    return 'leisure';
  }
  return 'other';
}

export function paidByLabel(paidBy: PaidBy, hilaName: string, shiloName: string): string {
  if (paidBy === 'hila') return hilaName;
  if (paidBy === 'shilo') return shiloName;
  return 'משותף';
}

export function exportExpensesToCsv(
  expenses: Expense[],
  monthKey: string,
  hilaName: string,
  shiloName: string
): void {
  const headers = ['תאריך', 'בית עסק', 'קטגוריה', 'מי שילם', 'אמצעי תשלום', 'סכום (₪)', 'הערות'];
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const rows = expenses.map((e) => [
    e.date,
    e.merchant,
    CATEGORY_LABELS[e.category],
    paidByLabel(e.paidBy, hilaName, shiloName),
    PAYMENT_METHOD_LABELS[e.paymentMethod],
    e.amount.toFixed(2),
    e.notes || '',
  ]);
  const bom = '\uFEFF';
  const csv = bom + [headers, ...rows].map((row) => row.map((cell) => escape(String(cell))).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `expenses-${monthKey}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export interface ParsedImportRow {
  date: string;
  merchant: string;
  amount: number;
  category: ExpenseCategory;
  paidBy: PaidBy;
  paymentMethod: 'apple_pay' | 'credit_card' | 'direct_debit' | 'transfer';
  source?: 'import' | 'hapoalim_sync';
  externalRef?: string;
}

export function parseStatementText(rawText: string, defaultPaidBy: PaidBy, fallbackMonth: string): ParsedImportRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedImportRow[] = [];
  for (const line of lines) {
    const parts = line.split(/[,\t;]+/).map((p) => p.replace(/^"|"$/g, '').trim());
    if (parts.length >= 2) {
      let amount: number | null = null;
      let date = `${fallbackMonth}-01`;
      let merchant = '';

      for (const p of parts) {
        const isoMatch = p.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const ilMatch = p.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
        if (isoMatch) {
          date = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
          continue;
        }
        if (ilMatch) {
          const day = ilMatch[1].padStart(2, '0');
          const mon = ilMatch[2].padStart(2, '0');
          const yr = ilMatch[3].length === 2 ? `20${ilMatch[3]}` : ilMatch[3];
          date = `${yr}-${mon}-${day}`;
          continue;
        }
        const cleanedNum = p.replace(/[₪$\s]/g, '').replace(',', '.');
        if (/^-?\d+(\.\d{1,2})?$/.test(cleanedNum) && amount === null) {
          const n = Math.abs(Number(cleanedNum));
          if (n > 0 && n <= 1_000_000) {
            amount = Math.round(n * 100) / 100;
            continue;
          }
        }
        if (!merchant && p.length >= 2) {
          merchant = p;
        }
      }

      if (merchant && amount !== null) {
        const isApplePay = /apple\s*pay|אפל\s*פיי|wallet/i.test(line);
        results.push({
          date,
          merchant: merchant.slice(0, 100),
          amount,
          category: guessCategory(merchant),
          paidBy: defaultPaidBy,
          paymentMethod: isApplePay ? 'apple_pay' : 'credit_card',
          source: 'import',
        });
        continue;
      }
    }

    const smsAmountMatch = line.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:₪|ש"ח|שח|ILS)/i);
    if (smsAmountMatch) {
      const amount = Number(smsAmountMatch[1].replace(',', '.'));
      if (Number.isFinite(amount) && amount > 0 && amount <= 1_000_000) {
        const afterAt = line.match(/(?:ב-|בבית עסק|אצל)\s*([^\d,.\n]{2,50})/);
        const merchant = (afterAt?.[1] || line.replace(smsAmountMatch[0], '')).trim().slice(0, 100);
        if (merchant) {
          results.push({
            date: todayIsoDate(),
            merchant,
            amount: Math.round(amount * 100) / 100,
            category: guessCategory(merchant),
            paidBy: defaultPaidBy,
            paymentMethod: /apple\s*pay|אפל\s*פיי/i.test(line) ? 'apple_pay' : 'credit_card',
            source: 'import',
          });
        }
      }
    }
  }
  return results.slice(0, 100);
}

function cleanAmountCell(val: string): number {
  const cleaned = val.replace(/[₪$\s"']/g, '').replace(/,/g, '');
  if (!cleaned || cleaned === '-') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

function makeBankExternalRef(date: string, merchant: string, amount: number): string {
  const norm = merchant.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9א-ת_]/g, '').slice(0, 48);
  return `hp_${date}_${amount.toFixed(2)}_${norm}`.slice(0, 120);
}

/**
 * Parses Bank Hapoalim checking account exports (CSV / TSV / copy-paste from website or app).
 * Automatically detects debit ("חובה") vs credit ("זכות") columns and keeps only outgoing expenses.
 */
export function parseBankHapoalimStatement(
  rawText: string,
  defaultPaidBy: PaidBy,
  fallbackMonth: string
): ParsedImportRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const rows: ParsedImportRow[] = [];
  let dateIdx = -1;
  let descIdx = -1;
  let debitIdx = -1;
  let creditIdx = -1;
  let refIdx = -1;

  for (const line of lines) {
    const delimiter = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cells = line.split(delimiter).map((c) => c.replace(/^"|"$/g, '').trim());

    // Detect Bank Hapoalim header row if present
    const isHeader = cells.some((c) => /תאריך/.test(c)) && cells.some((c) => /חובה|זכות|תיאור|פעולה/.test(c));
    if (isHeader) {
      cells.forEach((c, i) => {
        if (dateIdx === -1 && /תאריך/.test(c)) dateIdx = i;
        if (descIdx === -1 && /תיאור|פעולה|פרטים|שם/.test(c)) descIdx = i;
        if (debitIdx === -1 && /חובה|חיוב/.test(c)) debitIdx = i;
        if (creditIdx === -1 && /זכות|זיכוי/.test(c)) creditIdx = i;
        if (refIdx === -1 && /אסמכתא/.test(c)) refIdx = i;
      });
      continue;
    }

    // Header-guided parsing
    if (dateIdx !== -1 && descIdx !== -1 && debitIdx !== -1 && cells.length > Math.max(dateIdx, descIdx, debitIdx)) {
      const rawDate = cells[dateIdx] || '';
      const isoMatch = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const ilMatch = rawDate.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
      let date = `${fallbackMonth}-01`;
      if (isoMatch) date = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
      else if (ilMatch) {
        const yr = ilMatch[3].length === 2 ? `20${ilMatch[3]}` : ilMatch[3];
        date = `${yr}-${ilMatch[2].padStart(2, '0')}-${ilMatch[1].padStart(2, '0')}`;
      }

      const debit = Math.abs(cleanAmountCell(cells[debitIdx] || ''));
      const credit = creditIdx !== -1 ? Math.abs(cleanAmountCell(cells[creditIdx] || '')) : 0;
      const merchant = (cells[descIdx] || '').trim().slice(0, 100);
      const refNum = refIdx !== -1 ? (cells[refIdx] || '').trim() : '';

      // Skip salary / credit-only lines
      if (debit > 0 && credit === 0 && merchant) {
        const isTransfer = /העברה|ביט|bit|פייבוקס/.test(merchant);
        rows.push({
          date,
          merchant,
          amount: debit,
          category: guessCategory(merchant),
          paidBy: defaultPaidBy,
          paymentMethod: isTransfer ? 'transfer' : 'direct_debit',
          source: 'hapoalim_sync',
          externalRef: refNum ? `hp_ref_${refNum}_${date}_${debit.toFixed(2)}`.slice(0, 120) : makeBankExternalRef(date, merchant, debit),
        });
      }
      continue;
    }

    // Fallback: freeform copy-paste line from Bank Hapoalim table or SMS
    const parsedGeneric = parseStatementText(line, defaultPaidBy, fallbackMonth);
    for (const item of parsedGeneric) {
      if (/משכורת|הפקדה|זיכוי|החזר/.test(item.merchant)) continue;
      rows.push({
        ...item,
        paymentMethod: /העברה|ביט|bit/.test(item.merchant) ? 'transfer' : 'direct_debit',
        source: 'hapoalim_sync',
        externalRef: makeBankExternalRef(item.date, item.merchant, item.amount),
      });
    }
  }

  return rows.slice(0, 100);
}
