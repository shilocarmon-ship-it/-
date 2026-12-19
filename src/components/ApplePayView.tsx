import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Landmark, RefreshCw, Send, Smartphone } from 'lucide-react';
import { ActiveRole, Expense, Household } from '../types';
import { ParsedImportRow } from '../utils/format';
import { auth } from '../firebase';
import { BankHapoalimView } from './BankHapoalimView';

interface ApplePayViewProps {
  household: Household;
  activeRole: ActiveRole;
  expenses: Expense[];
  monthKey: string;
  onSyncNow: () => Promise<number>;
  onImportBankRows: (rows: ParsedImportRow[]) => Promise<number>;
  lastSyncCount: number | null;
}

interface StatusPayload {
  configured: boolean;
  usesEnvKey: boolean;
  hasClaimedKey: boolean;
  pendingCount: number;
  webhookUrl: string;
  bankWebhookUrl?: string;
}

export const ApplePayView: React.FC<ApplePayViewProps> = ({
  household,
  activeRole,
  expenses,
  monthKey,
  onSyncNow,
  onImportBankRows,
  lastSyncCount,
}) => {
  const [provider, setProvider] = useState<'apple_pay' | 'hapoalim'>('apple_pay');
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<'hila' | 'shilo'>(activeRole);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState(false);
  const [busyTest, setBusyTest] = useState(false);
  const [busySync, setBusySync] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = async () => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    try {
      const resp = await fetch(`/api/apple-pay/status?householdId=${encodeURIComponent(household.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) throw new Error('status_failed');
      const data = (await resp.json()) as StatusPayload;
      setStatus(data);
    } catch {
      setError('לא ניתן לטעון כרגע את סטטוס החיבור לשרת.');
    }
  };

  useEffect(() => {
    void loadStatus();
  }, [household.id]);

  const webhookUrl = status?.webhookUrl || `${window.location.origin}/api/apple-pay`;
  const keyPlaceholder = generatedKey || (status?.usesEnvKey ? '<המפתח שהוגדר ב-APPLE_PAY_WEBHOOK_KEY>' : '<לחץ למעלה להפקת מפתח>');

  const sampleJson = JSON.stringify(
    {
      householdId: household.id,
      key: keyPlaceholder,
      paidBy: selectedPerson,
      merchant: '[Merchant]',
      amount: '[Amount]',
      card: '[Card or Pass]',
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

  const handleGenerateKey = async () => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    setBusyKey(true);
    setError(null);
    setFeedback(null);
    try {
      const resp = await fetch('/api/apple-pay/rotate-key', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ householdId: household.id }),
      });
      const data = (await resp.json()) as { webhookKey?: string; webhookUrl?: string; error?: string };
      if (!resp.ok || !data.webhookKey) {
        setError(data.error || 'הפקת המפתח נכשלה.');
        return;
      }
      setGeneratedKey(data.webhookKey);
      setFeedback('הופק מפתח חיבור חדש. שמור והעתק אותו עכשיו לאפליקציית קיצורי דרך באייפון.');
      await loadStatus();
    } catch {
      setError('שגיאת תקשורת בעת הפקת המפתח.');
    } finally {
      setBusyKey(false);
    }
  };

  const handleSendTest = async () => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    setBusyTest(true);
    setError(null);
    setFeedback(null);
    try {
      const personName = selectedPerson === 'hila' ? household.hilaName : household.shiloName;
      const resp = await fetch('/api/apple-pay/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          householdId: household.id,
          paidBy: selectedPerson,
          merchant: `קפה בדיקה (${personName})`,
          amount: 28.5,
        }),
      });
      if (!resp.ok) throw new Error('test_failed');
      const imported = await onSyncNow();
      setFeedback(
        imported > 0
          ? `עסקת בדיקת Apple Pay ע״ס ₪28.50 עבור ${personName} נשלחה ונכנסה אוטומטית לטבלת ההוצאות!`
          : 'עסקת הבדיקה נשלחה לתור הסנכרון.'
      );
      await loadStatus();
    } catch {
      setError('שליחת עסקת הבדיקה נכשלה.');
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
          ? `יובאו ${count} עסקאות חדשות מ-Apple Pay לטבלה!`
          : 'אין כרגע עסקאות חדשות הממתינות לייבוא.'
      );
      await loadStatus();
    } finally {
      setBusySync(false);
    }
  };

  const bankWebhookUrl = status?.bankWebhookUrl || `${window.location.origin}/api/bank-sync`;

  return (
    <div className="space-y-6">
      {/* Provider switcher: Apple Pay | Bank Hapoalim */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => setProvider('apple_pay')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            provider === 'apple_pay' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>Apple Pay באייפון</span>
        </button>
        <button
          type="button"
          onClick={() => setProvider('hapoalim')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            provider === 'hapoalim' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Landmark className="w-4 h-4" />
          <span>בנק הפועלים (עו״ש)</span>
        </button>
      </div>

      {provider === 'hapoalim' ? (
        <BankHapoalimView
          household={household}
          expenses={expenses}
          monthKey={monthKey}
          webhookUrl={bankWebhookUrl}
          webhookKeyHint={keyPlaceholder}
          onImportBankRows={onImportBankRows}
          onSyncNow={onSyncNow}
        />
      ) : (
        <>
          {/* Intro & Live Action Row */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-teal-800 mb-2">
              <Smartphone className="w-5 h-5" />
              <span className="text-xs font-medium">סנכרון חי מאייפון</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-900 mb-2">
              חיבור אוטומטי מ-Apple Pay לטבלת ההוצאות
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              מכיוון שאפל לא מאפשרת לאתרים לקרוא ישירות את היסטוריית הארנק, החיבור מתבצע דרך האוטומציה המובנית של iPhone באפליקציית <strong>קיצורי דרך (Shortcuts)</strong>. ברגע שמשלמים ב-Apple Pay, האייפון שולח אוטומטית את שם בית העסק והסכום לכאן — והשורה מתווספת מיד לטבלה עם קטגוריה מתאימה.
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
              <span>בדיקת עסקאות חדשות</span>
            </button>
            <button
              type="button"
              disabled={busyTest}
              onClick={handleSendTest}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span>{busyTest ? 'שולח בדיקה...' : 'שליחת עסקת בדיקה חיה'}</span>
            </button>
          </div>
        </div>

        {(feedback || lastSyncCount !== null) && feedback && (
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

      {/* Endpoint details & Payload builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-slate-900">פרטי החיבור לאייפון</h3>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSelectedPerson('hila')}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  selectedPerson === 'hila' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                אייפון של {household.hilaName}
              </button>
              <button
                type="button"
                onClick={() => setSelectedPerson('shilo')}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  selectedPerson === 'shilo' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                אייפון של {household.shiloName}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">כתובת שליחה (Webhook URL)</label>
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
                onClick={() => void copyText('url', webhookUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {copiedId === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'url' ? 'הועתק' : 'העתקה'}</span>
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-600">מפתח חיבור מאובטח</label>
              {!status?.usesEnvKey && (
                <button
                  type="button"
                  disabled={busyKey}
                  onClick={handleGenerateKey}
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{busyKey ? 'מפיק...' : status?.hasClaimedKey ? 'החלפת מפתח חדש' : 'הפקת מפתח חיבור'}</span>
                </button>
              )}
            </div>
            {status?.usesEnvKey ? (
              <div className="px-3 py-2.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg">
                מוגדר מפתח קבוע דרך הגדרות הסביבה (APPLE_PAY_WEBHOOK_KEY).
              </div>
            ) : generatedKey ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  dir="ltr"
                  value={generatedKey}
                  className="flex-1 px-3 py-2 text-xs font-mono bg-amber-50 border border-amber-300 rounded-lg text-slate-900 text-left"
                />
                <button
                  type="button"
                  onClick={() => void copyText('key', generatedKey)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {copiedId === 'key' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'key' ? 'הועתק' : 'העתקה'}</span>
                </button>
              </div>
            ) : (
              <div className="px-3 py-2.5 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                לחץ על ״הפקת מפתח חיבור״ כדי לקבל מפתח חד-פעמי להדבקה באייפון. לקביעות מלאה בין הפעלות שרת, מומלץ להגדיר גם את המשתנה APPLE_PAY_WEBHOOK_KEY בהגדרות Secrets.
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-600">
                תבנית JSON עבור {selectedPerson === 'hila' ? household.hilaName : household.shiloName}
              </label>
              <button
                type="button"
                onClick={() => void copyText('json', sampleJson)}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                {copiedId === 'json' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'json' ? 'הועתק' : 'העתקת JSON'}</span>
              </button>
            </div>
            <pre
              dir="ltr"
              className="p-4 text-xs font-mono bg-slate-900 text-slate-100 rounded-lg overflow-x-auto text-left leading-relaxed"
            >
              {sampleJson}
            </pre>
          </div>
        </section>

        {/* Step-by-step Hebrew setup guide */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 mb-4">הגדרה מהירה באייפון (דקה אחת)</h3>
          <ol className="space-y-4 text-sm text-slate-700">
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-semibold text-teal-800 bg-teal-50 w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <div>
                פתח את אפליקציית <strong>קיצורי דרך (Shortcuts)</strong> באייפון ועבור ללשונית <strong>אוטומציה</strong> למטה.
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-semibold text-teal-800 bg-teal-50 w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <div>
                לחץ על <strong>+</strong> ובחר בטריגר <strong>עסקה (Transaction)</strong> תחת Apple Wallet. סמן <strong>הפעל מיידית (Run Immediately)</strong> ובחר בכרטיסים שלך.
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-semibold text-teal-800 bg-teal-50 w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <div>
                הוסף פעולה חדשה בשם <strong>Get Contents of URL (קבלת תוכן מכתובת URL)</strong> והדבק את כתובת השליחה שלמעלה.
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-semibold text-teal-800 bg-teal-50 w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                4
              </span>
              <div>
                שנה את השיטה (Method) ל-<strong>POST</strong> ואת גוף הבקשה (Request Body) ל-<strong>JSON</strong>. הכנס את השדות <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">householdId</code>, <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">key</code>, <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">paidBy</code>, ובחר את המשתנים הדינמיים <strong>Merchant</strong> ו-<strong>Amount</strong> מהקלט של העסקה.
              </div>
            </li>
          </ol>

          <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
            חזור על אותה הגדרה באייפון השני עם הערך <code className="font-mono text-slate-700">"hila"</code> או <code className="font-mono text-slate-700">"shilo"</code> בשדה <code className="font-mono text-slate-700">paidBy</code> — כך האפליקציה תדע לזהות מיד של מי הייתה כל רכישה.
          </div>
        </section>
      </div>
        </>
      )}
    </div>
  );
};
