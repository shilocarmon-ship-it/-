import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  Expense,
  ExpenseCategory,
  Household,
  PaidBy,
  PAYMENT_METHOD_LABELS,
} from '../types';
import { exportExpensesToCsv, formatDateHebrew, formatILSExact, paidByLabel } from '../utils/format';

interface ExpensesTableProps {
  household: Household;
  expenses: Expense[];
  monthKey: string;
  loading: boolean;
  onAdd: () => void;
  onEdit: (expense: Expense) => void;
  onDelete: (expenseId: string) => Promise<void>;
  onOpenImport: () => void;
  onSeedSample: () => Promise<void>;
}

type SortKey = 'date' | 'amount' | 'merchant';

export const ExpensesTable: React.FC<ExpensesTableProps> = ({
  household,
  expenses,
  monthKey,
  loading,
  onAdd,
  onEdit,
  onDelete,
  onOpenImport,
  onSeedSample,
}) => {
  const [search, setSearch] = useState('');
  const [paidByFilter, setPaidByFilter] = useState<'all' | PaidBy>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'apple_pay' | 'hapoalim'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [seeding, setSeeding] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = expenses.filter((e) => {
      if (paidByFilter !== 'all' && e.paidBy !== paidByFilter) return false;
      if (sourceFilter === 'apple_pay' && e.paymentMethod !== 'apple_pay') return false;
      if (sourceFilter === 'hapoalim' && e.paymentMethod !== 'direct_debit' && e.source !== 'hapoalim_sync') return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (q) {
        const hay = `${e.merchant} ${e.notes} ${CATEGORY_LABELS[e.category]} ${e.cardLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const mul = sortDir === 'desc' ? -1 : 1;
      if (sortKey === 'amount') return (a.amount - b.amount) * mul;
      if (sortKey === 'merchant') return a.merchant.localeCompare(b.merchant, 'he') * mul;
      return a.date.localeCompare(b.date) * mul;
    });
  }, [expenses, search, paidByFilter, sourceFilter, categoryFilter, sortKey, sortDir]);

  const filteredSum = useMemo(() => filtered.reduce((acc, e) => acc + e.amount, 0), [filtered]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSample();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="חיפוש בית עסק, הערה או קטגוריה..."
              className="w-full pr-9 pl-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:border-teal-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>ייבוא CSV / SMS</span>
            </button>
            <button
              type="button"
              onClick={() => exportExpensesToCsv(filtered, monthKey, household.hilaName, household.shiloName)}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ייצוא CSV</span>
            </button>
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>הוספת שורה</span>
            </button>
          </div>
        </div>

        {/* Interactive segmented filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([
              { id: 'all', label: 'כולם' },
              { id: 'hila', label: household.hilaName },
              { id: 'shilo', label: household.shiloName },
              { id: 'shared', label: 'משותף' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPaidByFilter(opt.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  paidByFilter === opt.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSourceFilter('all')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                sourceFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              כל האמצעים
            </button>
            <button
              type="button"
              onClick={() => setSourceFilter('apple_pay')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                sourceFilter === 'apple_pay' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Apple Pay
            </button>
            <button
              type="button"
              onClick={() => setSourceFilter('hapoalim')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                sourceFilter === 'hapoalim' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              בנק הפועלים
            </button>
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ExpenseCategory)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="all">כל הקטגוריות</option>
            {(Object.keys(CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <div className="mr-auto text-xs text-slate-500 whitespace-nowrap">
            {filtered.length} שורות · סה״כ{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatILSExact(filteredSum)}
            </span>
          </div>
        </div>
      </div>

      {/* Table body */}
      {loading ? (
        <div className="p-6 space-y-3">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="h-10 bg-slate-100 rounded-md animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center">
          <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
            {expenses.length === 0 ? 'עדיין אין הוצאות בחודש זה' : 'לא נמצאו הוצאות התואמות לסינון'}
          </h3>
          <p className="text-sm text-slate-500 mb-6">
            {expenses.length === 0
              ? 'אפשר להתחיל להוסיף הוצאות ידנית, לייבא מפירוט אשראי, או לטעון דוגמאות כדי לראות את הטבלה בפעולה.'
              : 'נסה לנקות את החיפוש או לשנות את מסנני המשתמש והקטגוריה.'}
          </p>
          {expenses.length === 0 && (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onAdd}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                הוספת הוצאה ראשונה
              </button>
              {!household.demoSeeded && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeed}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  {seeding ? 'טוען...' : 'טעינת 6 הוצאות לדוגמה'}
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="px-5 py-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('date')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    <span>תאריך</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('merchant')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    <span>בית עסק / תיאור</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 whitespace-nowrap">קטגוריה</th>
                <th className="px-4 py-3 whitespace-nowrap">מי שילם</th>
                <th className="px-4 py-3 whitespace-nowrap">אמצעי תשלום</th>
                <th className="px-4 py-3 whitespace-nowrap text-left">
                  <button
                    type="button"
                    onClick={() => toggleSort('amount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    <span>סכום</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-5 py-3 whitespace-nowrap text-left w-24">פעולות</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-5 py-3 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                    {formatDateHebrew(item.date)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{item.merchant}</div>
                    {(item.notes || item.cardLabel) && (
                      <div className="text-xs text-slate-500 truncate max-w-xs">
                        {[item.cardLabel, item.notes].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                    {CATEGORY_LABELS[item.category]}
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap">
                    <span
                      className={
                        item.paidBy === 'hila'
                          ? 'text-[#9D174D] font-medium'
                          : item.paidBy === 'shilo'
                            ? 'text-[#1E3A8A] font-medium'
                            : 'text-teal-800 font-medium'
                      }
                    >
                      {paidByLabel(item.paidBy, household.hilaName, household.shiloName)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap">
                    <span className={item.paymentMethod === 'apple_pay' || item.paymentMethod === 'direct_debit' ? 'text-slate-900 font-medium' : 'text-slate-500'}>
                      {PAYMENT_METHOD_LABELS[item.paymentMethod]}
                    </span>
                    {(item.source === 'apple_pay_shortcut' || item.source === 'hapoalim_sync') && (
                      <span className="text-teal-700 mr-1.5">· אוטומטי</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums font-semibold text-slate-900 text-left whitespace-nowrap">
                    {formatILSExact(item.amount)}
                  </td>
                  <td className="px-5 py-3 text-left whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        aria-label="עריכת הוצאה"
                        className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDelete(item.id)}
                        aria-label="מחיקת הוצאה"
                        className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
