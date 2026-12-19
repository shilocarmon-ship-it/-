import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  Expense,
  ExpenseCategory,
  FIELD_LIMITS,
  PaidBy,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
} from '../types';
import { guessCategory, todayIsoDate } from '../utils/format';

export interface ExpenseFormData {
  date: string;
  merchant: string;
  category: ExpenseCategory;
  amount: number;
  paidBy: PaidBy;
  paymentMethod: PaymentMethod;
  cardLabel: string;
  notes: string;
}

interface ExpenseModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: ExpenseFormData) => Promise<void>;
  editingExpense: Expense | null;
  defaultPaidBy: PaidBy;
  hilaName: string;
  shiloName: string;
}

const CATEGORIES = Object.keys(CATEGORY_LABELS) as ExpenseCategory[];
const METHODS = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[];

export const ExpenseModal: React.FC<ExpenseModalProps> = ({
  open,
  onClose,
  onSave,
  editingExpense,
  defaultPaidBy,
  hilaName,
  shiloName,
}) => {
  const [date, setDate] = useState(todayIsoDate());
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('groceries');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState<PaidBy>(defaultPaidBy);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('apple_pay');
  const [cardLabel, setCardLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingExpense) {
      setDate(editingExpense.date);
      setMerchant(editingExpense.merchant);
      setCategory(editingExpense.category);
      setCategoryTouched(true);
      setAmount(String(editingExpense.amount));
      setPaidBy(editingExpense.paidBy);
      setPaymentMethod(editingExpense.paymentMethod);
      setCardLabel(editingExpense.cardLabel || '');
      setNotes(editingExpense.notes || '');
    } else {
      setDate(todayIsoDate());
      setMerchant('');
      setCategory('groceries');
      setCategoryTouched(false);
      setAmount('');
      setPaidBy(defaultPaidBy);
      setPaymentMethod('apple_pay');
      setCardLabel('');
      setNotes('');
    }
    setError(null);
  }, [open, editingExpense, defaultPaidBy]);

  if (!open) return null;

  const handleMerchantChange = (val: string) => {
    setMerchant(val);
    if (!categoryTouched && val.trim().length >= 2) {
      setCategory(guessCategory(val));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMerchant = merchant.trim();
    const parsedAmount = Number(amount);
    if (!cleanMerchant) {
      setError('יש להזין את שם בית העסק או תיאור ההוצאה.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('יש לבחור תאריך תקין.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > FIELD_LIMITS.maxExpense) {
      setError('יש להזין סכום חיובי תקין.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        date,
        merchant: cleanMerchant.slice(0, FIELD_LIMITS.merchant),
        category,
        amount: Math.round(parsedAmount * 100) / 100,
        paidBy,
        paymentMethod,
        cardLabel: cardLabel.trim().slice(0, FIELD_LIMITS.cardLabel),
        notes: notes.trim().slice(0, FIELD_LIMITS.notes),
      });
      onClose();
    } catch {
      setError('שמירת ההוצאה נכשלה. נסה שוב.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            {editingExpense ? 'עריכת הוצאה' : 'הוספת הוצאה חדשה'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירה"
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="px-4 py-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">בית עסק / תיאור</label>
              <input
                type="text"
                value={merchant}
                onChange={(e) => handleMerchantChange(e.target.value)}
                maxLength={FIELD_LIMITS.merchant}
                placeholder="לדוגמה: רמי לוי, וולט, ארומה..."
                autoFocus
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">סכום (₪)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={FIELD_LIMITS.maxExpense}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">תאריך</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">קטגוריה</label>
              <select
                value={category}
                onChange={(e) => {
                  setCategoryTouched(true);
                  setCategory(e.target.value as ExpenseCategory);
                }}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">אמצעי תשלום</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              >
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">מי שילם?</label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'hila', label: hilaName },
                { id: 'shilo', label: shiloName },
                { id: 'shared', label: 'משותף' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPaidBy(opt.id)}
                  className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    paidBy === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">כרטיס / תיוג (לא חובה)</label>
              <input
                type="text"
                value={cardLabel}
                onChange={(e) => setCardLabel(e.target.value)}
                maxLength={FIELD_LIMITS.cardLabel}
                placeholder="לדוגמה: ויזה 4281"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">הערה (לא חובה)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={FIELD_LIMITS.notes}
                placeholder="פירוט קצר..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              ביטול
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'שומר...' : editingExpense ? 'שמירת שינויים' : 'הוספה לטבלה'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
