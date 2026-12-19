import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AVATAR_URLS,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  Expense,
  ExpenseCategory,
  Household,
  PAYMENT_METHOD_LABELS,
} from '../types';
import { formatDateHebrew, formatILS, formatILSExact, paidByLabel } from '../utils/format';

interface OverviewSectionProps {
  household: Household;
  expenses: Expense[];
  onGoToExpenses: () => void;
  onGoToMembers: () => void;
  onGoToApplePay: () => void;
  onAddExpense: () => void;
}

export const OverviewSection: React.FC<OverviewSectionProps> = ({
  household,
  expenses,
  onGoToExpenses,
  onGoToMembers,
  onGoToApplePay,
  onAddExpense,
}) => {
  const stats = useMemo(() => {
    const totalIncome = household.hilaIncome + household.shiloIncome;
    let totalSpent = 0;
    let hilaPaid = 0;
    let shiloPaid = 0;
    let sharedPaid = 0;
    let applePayTotal = 0;
    let applePayCount = 0;
    const byCategory = new Map<ExpenseCategory, number>();

    for (const e of expenses) {
      totalSpent += e.amount;
      if (e.paidBy === 'hila') hilaPaid += e.amount;
      else if (e.paidBy === 'shilo') shiloPaid += e.amount;
      else sharedPaid += e.amount;

      if (e.paymentMethod === 'apple_pay') {
        applePayTotal += e.amount;
        applePayCount += 1;
      }
      byCategory.set(e.category, (byCategory.get(e.category) || 0) + e.amount);
    }

    const remaining = totalIncome - totalSpent;
    const targetBudget = household.monthlyBudget > 0 ? household.monthlyBudget : totalIncome;
    const utilizationPct = targetBudget > 0 ? Math.min(999, Math.round((totalSpent / targetBudget) * 100)) : 0;

    // Split settlement calculation between Hila and Shilo
    const hilaRatio =
      household.splitMode === 'equal' || totalIncome <= 0
        ? 0.5
        : household.hilaIncome / totalIncome;
    const shiloRatio = 1 - hilaRatio;
    const personalTotal = hilaPaid + shiloPaid;
    const hilaShouldPay = personalTotal * hilaRatio;
    const hilaDiff = hilaPaid - hilaShouldPay; // positive => Hila paid more than her share

    const categoryRows = Array.from(byCategory.entries())
      .map(([cat, value]) => ({
        category: cat,
        name: CATEGORY_LABELS[cat],
        value: Math.round(value * 100) / 100,
        color: CATEGORY_COLORS[cat],
      }))
      .sort((a, b) => b.value - a.value);

    return {
      totalIncome,
      totalSpent,
      remaining,
      targetBudget,
      utilizationPct,
      hilaPaid,
      shiloPaid,
      sharedPaid,
      applePayTotal,
      applePayCount,
      hilaRatio,
      shiloRatio,
      hilaDiff,
      categoryRows,
    };
  }, [household, expenses]);

  const recent = useMemo(() => expenses.slice(0, 6), [expenses]);

  const settlementText =
    Math.abs(stats.hilaDiff) < 1
      ? 'ההוצאות האישיות מאוזנות לחלוטין בין הילה לשילה'
      : stats.hilaDiff > 0
        ? `${household.shiloName} חייב ל${household.hilaName} סכום של ${formatILS(Math.abs(stats.hilaDiff))} לאיזון החודש`
        : `${household.hilaName} חייבת ל${household.shiloName} סכום של ${formatILS(Math.abs(stats.hilaDiff))} לאיזון החודש`;

  return (
    <div className="space-y-6">
      {/* 4-column KPI summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 mb-2">הכנסה חודשית משותפת</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {formatILS(stats.totalIncome)}
          </div>
          <div className="text-xs text-slate-500 mt-2 flex items-center gap-1.5 flex-wrap">
            <span>{household.hilaName}: {formatILS(household.hilaIncome)}</span>
            <span aria-hidden="true">·</span>
            <span>{household.shiloName}: {formatILS(household.shiloIncome)}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 mb-2">סך הוצאות החודש</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {formatILSExact(stats.totalSpent)}
          </div>
          <div className="text-xs text-slate-500 mt-2">
            {expenses.length} עסקאות
            {stats.targetBudget > 0 && ` · ${stats.utilizationPct}% מהתקציב`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 mb-2">
            {stats.remaining >= 0 ? 'נותר החודש' : 'חריגה מההכנסות'}
          </div>
          <div
            className={`font-mono tabular-nums text-2xl font-semibold ${
              stats.remaining >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatILS(Math.abs(stats.remaining))}
          </div>
          <div className="text-xs text-slate-500 mt-2">
            {stats.remaining >= 0 ? 'יתרה פנויה לחיסכון' : 'נדרשת בדיקת הוצאות'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 mb-2">תשלומי Apple Pay</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {formatILSExact(stats.applePayTotal)}
          </div>
          <button
            type="button"
            onClick={onGoToApplePay}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline mt-2 cursor-pointer"
          >
            {stats.applePayCount} עסקאות · הגדרות סנכרון
          </button>
        </div>
      </div>

      {/* Main 2-column split: Hila vs Shilo breakdown & Category chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Right column in RTL: Split & Incomes comparison */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-base font-semibold text-slate-900">חלוקה והתחשבנות חודשית</h2>
              <button
                type="button"
                onClick={onGoToMembers}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline cursor-pointer whitespace-nowrap"
              >
                עדכון הכנסות
              </button>
            </div>

            <div className="space-y-5">
              {/* Hila row */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <img
                      src={AVATAR_URLS.hila}
                      alt={household.hilaName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover border border-slate-200"
                    />
                    <div>
                      <div className="text-sm font-medium text-slate-900">{household.hilaName}</div>
                      <div className="text-xs text-slate-500">
                        שכר: {formatILS(household.hilaIncome)} · חלק {Math.round(stats.hilaRatio * 100)}%
                      </div>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#9D174D]">
                    {formatILSExact(stats.hilaPaid)}
                  </div>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#9D174D] rounded-full transition-all"
                    style={{
                      width: `${
                        stats.totalSpent > 0 ? Math.min(100, (stats.hilaPaid / stats.totalSpent) * 100) : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* Shilo row */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <img
                      src={AVATAR_URLS.shilo}
                      alt={household.shiloName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover border border-slate-200"
                    />
                    <div>
                      <div className="text-sm font-medium text-slate-900">{household.shiloName}</div>
                      <div className="text-xs text-slate-500">
                        שכר: {formatILS(household.shiloIncome)} · חלק {Math.round(stats.shiloRatio * 100)}%
                      </div>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#1E3A8A]">
                    {formatILSExact(stats.shiloPaid)}
                  </div>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#1E3A8A] rounded-full transition-all"
                    style={{
                      width: `${
                        stats.totalSpent > 0 ? Math.min(100, (stats.shiloPaid / stats.totalSpent) * 100) : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {stats.sharedPaid > 0 && (
                <div className="flex items-center justify-between pt-2 text-sm text-slate-600 border-t border-slate-100">
                  <span>שולם מחשבון משותף</span>
                  <span className="font-mono tabular-nums font-medium text-teal-800">
                    {formatILSExact(stats.sharedPaid)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100">
            <div className="text-xs text-slate-500 mb-1">
              מצב חלוקה: {household.splitMode === 'equal' ? 'שווה (50/50)' : 'יחסי לפי הכנסה'}
            </div>
            <div className="text-sm font-medium text-slate-900">{settlementText}</div>
          </div>
        </section>

        {/* Left column in RTL: Category breakdown chart */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">התפלגות הוצאות לפי קטגוריה</h2>
            <span className="text-xs text-slate-500">{stats.categoryRows.length} קטגוריות פעילות</span>
          </div>

          {stats.categoryRows.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center">
              <p className="text-sm text-slate-500 mb-4">עדיין אין הוצאות בחודש זה להצגה בגרף.</p>
              <button
                type="button"
                onClick={onAddExpense}
                className="px-4 py-2 text-sm font-medium text-teal-700 border border-teal-700 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
              >
                הוספת הוצאה ראשונה
              </button>
            </div>
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.categoryRows.slice(0, 7)}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
                >
                  <XAxis
                    type="number"
                    tickFormatter={(v) => `₪${Math.round(v)}`}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={108}
                    tick={{ fontSize: 12, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val) => [formatILSExact(Number(val)), 'סכום']}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                      direction: 'rtl',
                    }}
                  />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={20}>
                    {stats.categoryRows.slice(0, 7).map((entry) => (
                      <Cell key={entry.category} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Recent transactions preview */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-slate-900">הוצאות אחרונות החודש</h2>
          <button
            type="button"
            onClick={onGoToExpenses}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline cursor-pointer whitespace-nowrap"
          >
            לכל הטבלה ({expenses.length})
          </button>
        </div>

        {recent.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            לא נרשמו הוצאות עדיין בחודש זה. לחץ על ״הוצאה חדשה״ כדי להתחיל או עבור לטבלת ההוצאות לטעינת דוגמה.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <tbody className="divide-y divide-slate-100">
                {recent.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-6 py-3 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap w-20">
                      {formatDateHebrew(item.date)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{item.merchant}</td>
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {CATEGORY_LABELS[item.category]}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {paidByLabel(item.paidBy, household.hilaName, household.shiloName)}
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className={item.paymentMethod === 'apple_pay' ? 'text-slate-900 font-medium' : 'text-slate-500'}>
                        {PAYMENT_METHOD_LABELS[item.paymentMethod]}
                      </span>
                    </td>
                    <td className="px-6 py-3 font-mono tabular-nums font-semibold text-slate-900 text-left whitespace-nowrap">
                      {formatILSExact(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
