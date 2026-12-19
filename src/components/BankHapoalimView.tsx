import React, { useMemo, useState } from 'react';
import { Check, Copy, Landmark, RefreshCw, Send, Upload } from 'lucide-react';
import { CATEGORY_LABELS, Expense, Household, PaidBy } from '../types';
import { formatILSExact, parseBankHapoalimStatement, ParsedImportRow } from '../utils/format';
import { auth } from '../firebase';

interface BankHapoalimViewProps {
  household: Household;
  expenses: Expense[];
  monthKey: string;
  webhookUrl: string;
  webhookKeyHint: string;
  onImportBankRows: (rows: ParsedImportRow[]) => Promise<number>;
  onSyncNow: () => Promise<number>;
}

export const BankHapoalimView: React.FC<BankHapoalimViewProps> = ({
  household,
  expenses,
  monthKey,
  webhookUrl,
  webhookKeyHint,
  onImportBankRows,
  onSyncNow,
}) => {
  const [rawText, setRawText] = useState('');
  const [defaultPaidBy, setDefaultPaidBy] = useState<PaidBy>('shared');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [busyImport, setBusyImport] = useState(false);
  const [busyTest, setBusyTest] = useState(false);
  const [busySync, setBusySync] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const existingRefs = useMemo(
    () => new Set(expenses.map((e) => e.externalRef).filter(Boolean)),
    [expenses]
  );

  const parsedRows = useMemo(
    () => parseBankHapoalimStatement(rawText, defaultPaidBy, monthKey),
    [rawText, defaultPaidBy, monthKey]
  );

  const filteredRows = useMemo(() => {
    if (!skipDuplicates) return parsedRows;
    return parsedRows.filter((r) => !r.externalRef || !existingRefs.has(r.externalRef));
  }, [parsedRows, skipDuplicates, existingRefs]);

  const skippedCount = parsedRows.length - filteredRows.length;

  const sampleJson = JSON.stringify(
    {
      householdId: household.id,
      key: webhookKeyHint,
      paidBy: 'shared',
      account: 'בנק הפועלים עו״ש',
      message: '[Shortcut Input / SMS Text]',
    },
    null,
    2
  );

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('העתקה נכשלה — סמן והעתק ידנית.');
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_024_000) {
      setError('הקובץ גדול מדי (מקסימום 1MB).');
      return;
    }
    const text = await file.text();
    setRawText(text);
    setError(null);
    setFeedback(null);
  };

  const handleImport = async () => {
    if (filteredRows.length === 0) {
      setError('אין חיובים חדשים לייבוא.');
      return;
    }
    setBusyImport(true);
    setError(null);
    setFeedback(null);
    try {
      const count = await onImportBankRows(filteredRows);
      setFeedback(`יובאו בהצלחה ${count} חיובים מבנק הפועלים לטבלת ההוצאות.`);
      setRawText('');
    } catch {
      setError('ייבוא תנועות בנק הפועלים נכשל. נסה שוב.');
    } finally {
      setBusyImport(false);
    }
  };

  const handleTestBankAlert = async () => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    setBusyTest(true);
    setError(null);
    setFeedback(null);
    try {
      const resp = await fetch('/api/bank-sync/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ householdId: household.id }),
      });
      if (!resp.ok) throw new Error('test_failed');
      const count = await onSyncNow();
      setFeedback(
        count > 0
          ? 'חיוב בדיקה מבנק הפועלים (ארנונה · ₪465) נקלט ונכנס לטבלת ההוצאות!'
          : 'חיוב הבדיקה נשלח לתור הסנכרון.'
      );
    } catch {
      setError('שליחת חיוב הבדיקה נכשלה.');
    } finally {
      setBusyTest(false);
    }
  };

  const handleManualSync = async () => {
    setBusySync(true);
    setError(null);
    try {
      const count = await onSyncNow();
      setFeedback(
        count > 0
          ? `יובאו ${count} חיובים חדשים מבנק הפועלים!`
          : 'אין כרגע חיובים חדשים הממתינים לסנכרון.'
      );
    } finally {
      setBusySync(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Intro & Actions */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-teal-800 mb-2">
              <Landmark className="w-5 h-5" />
              <span className="text-xs font-medium">בנק הפועלים · ללא שמירת סיסמת בנק</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-900 mb-2">
              סנכרון הוצאות מהחשבון בבנק הפועלים
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              כדי לשמור על אבטחה מלאה, האפליקציה לא מבקשת את סיסמת הבנק שלכם. ניתן למשוך חיובי עו״ש והוראות קבע בשתי דרכים פשוטות: <strong>ייבוא קובץ תנועות / הדבקה מאתר בנק הפועלים</strong> (מזהה אוטומטית עמודות חובה/זכות ומונע כפילויות), או <strong>סנכרון אוטומטי מהודעות SMS</strong> דרך קיצורי דרך באייפון.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busySync}
              onClick={handleManualSync}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${busySync ? 'animate-spin' : ''}`} />
              <span>בדיקת חיובים חדשים</span>
            </button>
            <button
              type="button"
              disabled={busyTest}
              onClick={handleTestBankAlert}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span>{busyTest ? 'שולח...' : 'שליחת חיוב בדיקה מהבנק'}</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div className="mt-4 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
            {feedback}
          </div>
        )}
        {error && (
          <div className="mt-4 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}
      </section>

      {/* Main 2-column split: Direct statement import + Automatic SMS webhook */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Bank Hapoalim Statement Importer */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-slate-900">1. ייבוא תנועות עו״ש מבנק הפועלים</h3>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>העלאת קובץ CSV</span>
              <input type="file" accept=".csv,.txt,.tsv" onChange={handleFile} className="hidden" />
            </label>
          </div>

          <p className="text-xs text-slate-500">
            באתר או באפליקציית בנק הפועלים: <strong>עובר ושב ← ייצוא לאקסל/CSV</strong> (או סמן והעתק את טבלת התנועות והדבק כאן). זיכויים ומשכורות מסוננים אוטומטית כך שייכנסו רק חיובי הוצאה.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'shared', label: 'חשבון משותף' },
                { id: 'hila', label: household.hilaName },
                { id: 'shilo', label: household.shiloName },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDefaultPaidBy(opt.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    defaultPaidBy === opt.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
                className="accent-teal-700 rounded"
              />
              <span>דלג על כפילויות קיימות</span>
            </label>
          </div>

          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={5}
            placeholder={`דוגמה לייבוא מבנק הפועלים:\nתאריך, תיאור הפעולה, אסמכתא, חובה, זכות\n15/12/2026, עיריית תל אביב - ארנונה, 84512, 465.00,\n16/12/2026, חברת החשמל לישראל, 84609, 392.40,\n17/12/2026, משכורת, 90001,, 14000.00`}
            className="w-full px-3.5 py-3 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50 focus:bg-white text-slate-900 focus:border-teal-700 leading-relaxed"
          />

          {parsedRows.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  נמצאו <strong>{filteredRows.length}</strong> חיובים חדשים לייבוא
                  {skippedCount > 0 && ` (דולגו ${skippedCount} כפילויות)`}
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatILSExact(filteredRows.reduce((acc, r) => acc + r.amount, 0))}
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {filteredRows.map((row, i) => (
                  <div key={`${row.externalRef || row.date}-${i}`} className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs">
                    <div className="min-w-0 truncate">
                      <span className="font-mono text-slate-500 ml-2">{row.date}</span>
                      <span className="font-medium text-slate-900">{row.merchant}</span>
                      <span className="text-slate-400 mr-2">· {CATEGORY_LABELS[row.category]}</span>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                      {formatILSExact(row.amount)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busyImport || filteredRows.length === 0}
                  onClick={handleImport}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
                >
                  {busyImport ? 'מייבא...' : `ייבוא ${filteredRows.length} חיובים לטבלה`}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Automatic Bank Hapoalim SMS / Alert Webhook */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">2. סנכרון אוטומטי מהודעות הבנק</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            באפליקציית <strong>קיצורי דרך (Shortcuts)</strong> באייפון אפשר ליצור אוטומציה שמופעלת בכל הודעת SMS שמכילה ״בנק הפועלים״ או ״הוראת קבע״, ושולחת את תוכן ההודעה לכתובת הבאה:
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">כתובת קליטה לבנק הפועלים</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                dir="ltr"
                value={webhookUrl}
                className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-left"
              />
              <button
                type="button"
                onClick={() => void copyText('bank_url', webhookUrl)}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {copiedId === 'bank_url' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'bank_url' ? 'הועתק' : 'העתקה'}</span>
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-600">תבנית JSON ל-Shortcuts (SMS)</label>
              <button
                type="button"
                onClick={() => void copyText('bank_json', sampleJson)}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                {copiedId === 'bank_json' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'bank_json' ? 'הועתק' : 'העתקת JSON'}</span>
              </button>
            </div>
            <pre
              dir="ltr"
              className="p-3.5 text-xs font-mono bg-slate-900 text-slate-100 rounded-lg overflow-x-auto text-left leading-relaxed"
            >
              {sampleJson}
            </pre>
          </div>

          <div className="text-xs text-slate-500 border-t border-slate-100 pt-3 leading-relaxed">
            השרת מזהה אוטומטית את סכום החיוב, שם בית העסק והקטגוריה מתוך נוסח ההודעה בעברית ומוסיף את השורה ישירות לטבלה תחת <strong>בנק הפועלים / הוראת קבע</strong>.
          </div>
        </section>
      </div>
    </div>
  );
};
