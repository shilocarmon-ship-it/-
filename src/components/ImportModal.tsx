import React, { useMemo, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { CATEGORY_LABELS, PaidBy } from '../types';
import { formatILSExact, ParsedImportRow, parseStatementText } from '../utils/format';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (rows: ParsedImportRow[]) => Promise<void>;
  defaultPaidBy: PaidBy;
  monthKey: string;
  hilaName: string;
  shiloName: string;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  onClose,
  onImport,
  defaultPaidBy,
  monthKey,
  hilaName,
  shiloName,
}) => {
  const [rawText, setRawText] = useState('');
  const [paidBy, setPaidBy] = useState<PaidBy>(defaultPaidBy);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewRows = useMemo(
    () => parseStatementText(rawText, paidBy, monthKey),
    [rawText, paidBy, monthKey]
  );

  if (!open) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512_000) {
      setError('הקובץ גדול מדי (מקסימום 500KB).');
      return;
    }
    const text = await file.text();
    setRawText(text);
    setError(null);
  };

  const handleImport = async () => {
    if (previewRows.length === 0) {
      setError('לא זוהו עסקאות תקינות. הדבק שורות במבנה תאריך, בית עסק, סכום או התראות אשראי.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onImport(previewRows);
      setRawText('');
      onClose();
    } catch {
      setError('הייבוא נכשל. נסה שוב.');
    } finally {
      setBusy(false);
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
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-lg font-semibold text-slate-900">ייבוא הוצאות מפירוט אשראי או הודעות</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירה"
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="px-4 py-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'hila', label: hilaName },
                { id: 'shilo', label: shiloName },
                { id: 'shared', label: 'משותף' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPaidBy(opt.id)}
                  className={`py-1.5 px-3 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    paidBy === opt.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              <span>העלאת קובץ CSV</span>
              <input type="file" accept=".csv,.txt" onChange={handleFile} className="hidden" />
            </label>
          </div>

          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={5}
            placeholder={`הדבק כאן שורות מפירוט אשראי או הודעות SMS, לדוגמה:\n2026-12-14, רמי לוי שיווק השקמה, 428.50\nעסקה ע"ס 48.00 ₪ ב-ארומה תל אביב (Apple Pay)\n15/12/2026, פז תחנות דלק, 210`}
            className="w-full px-3.5 py-3 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-teal-700"
          />

          {previewRows.length > 0 && (
            <div className="border-t border-slate-200 pt-4">
              <div className="text-sm font-medium text-slate-800 mb-2">
                זוהו {previewRows.length} עסקאות לייבוא
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {previewRows.map((row, idx) => (
                  <div key={`${row.date}-${idx}`} className="flex items-center justify-between gap-3 px-3.5 py-2 text-sm">
                    <div className="min-w-0 truncate">
                      <span className="font-mono text-xs text-slate-500 ml-2">{row.date}</span>
                      <span className="text-slate-900 font-medium">{row.merchant}</span>
                      <span className="text-xs text-slate-500 mr-2">· {CATEGORY_LABELS[row.category]}</span>
                    </div>
                    <div className="font-mono tabular-nums font-medium text-slate-900 shrink-0">
                      {formatILSExact(row.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            ביטול
          </button>
          <button
            type="button"
            disabled={busy || previewRows.length === 0}
            onClick={handleImport}
            className="px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
          >
            {busy ? 'מייבא...' : `ייבוא ${previewRows.length || ''} עסקאות`}
          </button>
        </div>
      </div>
    </div>
  );
};
