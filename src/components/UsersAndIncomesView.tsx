import React, { useEffect, useState } from 'react';
import { Check, LogOut } from 'lucide-react';
import { ActiveRole, AVATAR_URLS, FIELD_LIMITS, Household, SplitMode } from '../types';
import { formatILS } from '../utils/format';

interface UsersAndIncomesViewProps {
  household: Household;
  activeRole: ActiveRole;
  userEmail: string;
  onChangeRole: (role: ActiveRole) => Promise<void>;
  onSaveHousehold: (updates: {
    name: string;
    hilaName: string;
    shiloName: string;
    hilaIncome: number;
    shiloIncome: number;
    monthlyBudget: number;
    splitMode: SplitMode;
    partnerEmail: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const UsersAndIncomesView: React.FC<UsersAndIncomesViewProps> = ({
  household,
  activeRole,
  userEmail,
  onChangeRole,
  onSaveHousehold,
  onSignOut,
}) => {
  const [name, setName] = useState(household.name);
  const [hilaName, setHilaName] = useState(household.hilaName);
  const [shiloName, setShiloName] = useState(household.shiloName);
  const [hilaIncome, setHilaIncome] = useState(String(household.hilaIncome));
  const [shiloIncome, setShiloIncome] = useState(String(household.shiloIncome));
  const [monthlyBudget, setMonthlyBudget] = useState(String(household.monthlyBudget));
  const [splitMode, setSplitMode] = useState<SplitMode>(household.splitMode);
  const [partnerEmail, setPartnerEmail] = useState(household.partnerEmail || '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(household.name);
    setHilaName(household.hilaName);
    setShiloName(household.shiloName);
    setHilaIncome(String(household.hilaIncome));
    setShiloIncome(String(household.shiloIncome));
    setMonthlyBudget(String(household.monthlyBudget));
    setSplitMode(household.splitMode);
    setPartnerEmail(household.partnerEmail || '');
  }, [household]);

  const parsedHila = Math.max(0, Number(hilaIncome) || 0);
  const parsedShilo = Math.max(0, Number(shiloIncome) || 0);
  const totalIncome = parsedHila + parsedShilo;
  const hilaPct = totalIncome > 0 ? Math.round((parsedHila / totalIncome) * 100) : 50;
  const shiloPct = totalIncome > 0 ? 100 - hilaPct : 50;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = partnerEmail.trim().toLowerCase();
    if (cleanEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setError('כתובת המייל של בן/בת הזוג אינה תקינה.');
      return;
    }
    if (parsedHila > FIELD_LIMITS.maxIncome || parsedShilo > FIELD_LIMITS.maxIncome) {
      setError('סכום ההכנסה גבוה מהמותר.');
      return;
    }
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await onSaveHousehold({
        name: (name.trim() || 'התקציב של הילה ושילה').slice(0, FIELD_LIMITS.householdName),
        hilaName: (hilaName.trim() || 'הילה').slice(0, FIELD_LIMITS.memberName),
        shiloName: (shiloName.trim() || 'שילה').slice(0, FIELD_LIMITS.memberName),
        hilaIncome: Math.round(parsedHila),
        shiloIncome: Math.round(parsedShilo),
        monthlyBudget: Math.min(FIELD_LIMITS.maxIncome, Math.max(0, Math.round(Number(monthlyBudget) || 0))),
        splitMode,
        partnerEmail: cleanEmail.slice(0, FIELD_LIMITS.partnerEmail),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch {
      setError('שמירת ההגדרות נכשלה. נסה שוב.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {/* User profile cards: Hila & Shilo */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Hila card */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <img
                src={AVATAR_URLS.hila}
                alt={hilaName}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-slate-200"
              />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">{hilaName}</h2>
                <div className="text-xs text-[#9D174D] font-medium">
                  חלק מההכנסה המשותפת: {hilaPct}%
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onChangeRole('hila')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                activeRole === 'hila'
                  ? 'bg-[#9D174D] text-white border-[#9D174D]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {activeRole === 'hila' ? 'פרופיל פעיל במכשיר זה' : 'עבור לפרופיל הילה'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">שם תצוגה</label>
              <input
                type="text"
                value={hilaName}
                onChange={(e) => setHilaName(e.target.value)}
                maxLength={FIELD_LIMITS.memberName}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">הכנסה חודשית נטו (₪)</label>
              <input
                type="number"
                min="0"
                step="100"
                max={FIELD_LIMITS.maxIncome}
                value={hilaIncome}
                onChange={(e) => setHilaIncome(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              />
            </div>
          </div>
        </section>

        {/* Shilo card */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <img
                src={AVATAR_URLS.shilo}
                alt={shiloName}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-slate-200"
              />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">{shiloName}</h2>
                <div className="text-xs text-[#1E3A8A] font-medium">
                  חלק מההכנסה המשותפת: {shiloPct}%
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onChangeRole('shilo')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                activeRole === 'shilo'
                  ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {activeRole === 'shilo' ? 'פרופיל פעיל במכשיר זה' : 'עבור לפרופיל שילה'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">שם תצוגה</label>
              <input
                type="text"
                value={shiloName}
                onChange={(e) => setShiloName(e.target.value)}
                maxLength={FIELD_LIMITS.memberName}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">הכנסה חודשית נטו (₪)</label>
              <input
                type="number"
                min="0"
                step="100"
                max={FIELD_LIMITS.maxIncome}
                value={shiloIncome}
                onChange={(e) => setShiloIncome(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Household budget & partner sharing settings */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">הגדרות התקציב המשותף ושיתוף חשבונות</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              הכנסה משותפת כוללת: <span className="font-mono tabular-nums font-semibold text-slate-900">{formatILS(totalIncome)}</span>
            </p>
          </div>
          <span className="text-xs text-slate-500">{household.memberUids.length} חשבונות מחוברים</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">שם התקציב</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={FIELD_LIMITS.householdName}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">יעד תקציב חודשי (₪)</label>
            <input
              type="number"
              min="0"
              step="100"
              max={FIELD_LIMITS.maxIncome}
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(e.target.value)}
              placeholder="השאר 0 כדי להשתמש בסך ההכנסות"
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">שיטת חלוקת ההוצאות בין הילה לשילה</label>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSplitMode('proportional')}
                className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  splitMode === 'proportional' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                יחסי לפי שכר ({hilaPct}% / {shiloPct}%)
              </button>
              <button
                type="button"
                onClick={() => setSplitMode('equal')}
                className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  splitMode === 'equal' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                שווה (50% / 50%)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              אימייל Google של בן / בת הזוג להצטרפות משותפת
            </label>
            <input
              type="email"
              dir="ltr"
              value={partnerEmail}
              onChange={(e) => setPartnerEmail(e.target.value)}
              maxLength={FIELD_LIMITS.partnerEmail}
              placeholder="hila@gmail.com"
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 text-left focus:border-teal-700"
            />
            <p className="text-xs text-slate-500 mt-1">
              כאשר הילה או שילה יתחברו עם האימייל הזה, הם יצטרפו אוטומטית לאותו תקציב וטבלה.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-100">
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>מחובר כרגע: {userEmail}</span>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1 text-slate-600 hover:text-red-700 font-medium cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>התנתקות</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="w-4 h-4" />
                נשמר בהצלחה
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'שומר...' : 'שמירת הכנסות והגדרות'}
            </button>
          </div>
        </div>
      </section>
    </form>
  );
};
