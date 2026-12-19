import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  ActiveRole,
  AVATAR_URLS,
  Expense,
  Household,
  NavTab,
  PendingApplePayTx,
  SplitMode,
  UserProfile,
} from './types';
import {
  currentMonthKey,
  formatMonthHebrew,
  ParsedImportRow,
  shiftMonth,
} from './utils/format';
import { SignInView } from './components/SignInView';
import { OverviewSection } from './components/OverviewSection';
import { ExpensesTable } from './components/ExpensesTable';
import { ExpenseFormData, ExpenseModal } from './components/ExpenseModal';
import { ImportModal } from './components/ImportModal';
import { UsersAndIncomesView } from './components/UsersAndIncomesView';
import { ApplePayView } from './components/ApplePayView';

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'overview', label: 'סקירה' },
  { id: 'expenses', label: 'טבלת הוצאות' },
  { id: 'members', label: 'הכנסות ומשתמשים' },
  { id: 'apple_pay', label: 'סנכרון וחיבורים' },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [household, setHousehold] = useState<Household | null>(null);
  const [loadingHousehold, setLoadingHousehold] = useState(false);
  const [activeRole, setActiveRole] = useState<ActiveRole>('shilo');

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey());
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loadingExpenses, setLoadingExpenses] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [lastSyncCount, setLastSyncCount] = useState<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setHousehold(null);
        setExpenses([]);
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Sign in failed:', err);
      setAuthError('ההתחברות בוטלה או נכשלה. נסה שוב.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveTab('overview');
  };

  // Load or bootstrap household & user profile after sign-in
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;

    const bootstrap = async () => {
      setLoadingHousehold(true);
      try {
        const uid = user.uid;
        const emailLower = (user.email || '').trim().toLowerCase();

        // 1. Check user profile for preferred active role
        let role: ActiveRole = emailLower.includes('hila') ? 'hila' : 'shilo';
        const userDocRef = doc(db, 'users', uid);
        let profileExists = false;
        try {
          const profSnap = await getDoc(userDocRef);
          if (profSnap.exists()) {
            profileExists = true;
            const profData = profSnap.data() as UserProfile;
            if (profData.activeRole === 'hila' || profData.activeRole === 'shilo') {
              role = profData.activeRole;
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        }
        if (!cancelled) setActiveRole(role);

        // 2. Find household where user is already a member
        let foundHousehold: Household | null = null;
        try {
          const memberQuery = query(
            collection(db, 'households'),
            where('memberUids', 'array-contains', uid),
            limit(5)
          );
          const snap = await getDocs(memberQuery);
          if (!snap.empty) {
            const d = snap.docs[0];
            foundHousehold = { id: d.id, ...(d.data() as Omit<Household, 'id'>) };
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'households');
        }

        // 3. If not a member yet, check if invited by partnerEmail
        if (!foundHousehold && emailLower) {
          try {
            const inviteQuery = query(
              collection(db, 'households'),
              where('partnerEmail', '==', emailLower),
              limit(5)
            );
            const invSnap = await getDocs(inviteQuery);
            if (!invSnap.empty) {
              const d = invSnap.docs[0];
              const hData = d.data() as Omit<Household, 'id'>;
              if (!hData.memberUids.includes(uid) && hData.memberUids.length < 5) {
                await updateDoc(doc(db, 'households', d.id), {
                  memberUids: arrayUnion(uid),
                  updatedAt: serverTimestamp(),
                });
                foundHousehold = {
                  id: d.id,
                  ...hData,
                  memberUids: [...hData.memberUids, uid],
                };
                if (!cancelled) showToast('הצטרפת לתקציב המשותף בהצלחה!');
              }
            }
          } catch (err) {
            handleFirestoreError(err, OperationType.LIST, 'households');
          }
        }

        // 4. Otherwise create a fresh shared household
        if (!foundHousehold) {
          const newId = `hh_${uid.slice(0, 20)}`;
          const newRef = doc(db, 'households', newId);
          const payload = {
            ownerUid: uid,
            name: 'התקציב של הילה ושילה',
            memberUids: [uid],
            partnerEmail: '',
            hilaName: 'הילה',
            shiloName: 'שילה',
            hilaIncome: 12000,
            shiloIncome: 14000,
            monthlyBudget: 0,
            currency: 'ILS' as const,
            splitMode: 'proportional' as const,
            demoSeeded: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          try {
            await setDoc(newRef, payload);
            foundHousehold = {
              id: newId,
              ...payload,
              createdAt: Timestamp.now(),
              updatedAt: Timestamp.now(),
            };
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `households/${newId}`);
          }
        }

        // 5. Ensure user profile doc exists
        if (!profileExists && foundHousehold) {
          try {
            await setDoc(userDocRef, {
              uid,
              displayName: (user.displayName || '').slice(0, 80),
              activeRole: role,
              householdId: foundHousehold.id,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
          }
        }

        if (!cancelled) setHousehold(foundHousehold);
      } finally {
        if (!cancelled) setLoadingHousehold(false);
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, showToast]);

  // Live listener for selected month's expenses
  const householdId = household?.id || null;
  useEffect(() => {
    if (!authReady || !user || !householdId) return;
    setLoadingExpenses(true);
    const path = `households/${householdId}/expenses`;
    const q = query(
      collection(db, path),
      where('month', '==', selectedMonth),
      limit(250)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Expense[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Expense, 'id'>),
        }));
        list.sort((a, b) => b.date.localeCompare(a.date));
        setExpenses(list);
        setLoadingExpenses(false);
      },
      (error) => {
        setLoadingExpenses(false);
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, user, householdId, selectedMonth]);

  // Sync queued Apple Pay webhook items from Express inbox into Firestore
  const syncApplePayPending = useCallback(async (): Promise<number> => {
    if (!user || !householdId) return 0;
    try {
      const token = await user.getIdToken();
      const resp = await fetch(`/api/apple-pay/pending?householdId=${encodeURIComponent(householdId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return 0;
      const data = (await resp.json()) as { items?: PendingApplePayTx[] };
      const items = data.items || [];
      if (items.length === 0) {
        setLastSyncCount(0);
        return 0;
      }

      const ackIds: string[] = [];
      for (const item of items) {
        const expId = `exp_${item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)}`;
        const expPath = `households/${householdId}/expenses/${expId}`;
        try {
          await setDoc(doc(db, 'households', householdId, 'expenses', expId), {
            householdId,
            createdByUid: user.uid,
            date: item.date,
            month: item.month,
            merchant: item.merchant.slice(0, 100),
            category: item.category,
            amount: item.amount,
            paidBy: item.paidBy,
            paymentMethod: item.paymentMethod || 'apple_pay',
            source: item.source || 'apple_pay_shortcut',
            cardLabel: item.cardLabel.slice(0, 40),
            notes: item.notes.slice(0, 300),
            externalRef: item.externalRef.slice(0, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          ackIds.push(item.id);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, expPath);
        }
      }

      if (ackIds.length > 0) {
        await fetch('/api/apple-pay/ack', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ householdId, ids: ackIds }),
        });
        showToast(`סונכרנו ${ackIds.length} עסקאות חדשות בהצלחה!`);
      }
      setLastSyncCount(ackIds.length);
      return ackIds.length;
    } catch {
      return 0;
    }
  }, [user, householdId, showToast]);

  // Run one-time pending Apple Pay check when household loads
  useEffect(() => {
    if (!householdId || !user) return;
    void syncApplePayPending();
  }, [householdId, user, syncApplePayPending]);

  const handleChangeRole = async (role: ActiveRole) => {
    setActiveRole(role);
    if (!user || !household) return;
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        activeRole: role,
        updatedAt: serverTimestamp(),
      });
      showToast(`עברת לפרופיל של ${role === 'hila' ? household.hilaName : household.shiloName}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleSaveHousehold = async (updates: {
    name: string;
    hilaName: string;
    shiloName: string;
    hilaIncome: number;
    shiloIncome: number;
    monthlyBudget: number;
    splitMode: SplitMode;
    partnerEmail: string;
  }) => {
    if (!household) return;
    const path = `households/${household.id}`;
    try {
      await updateDoc(doc(db, 'households', household.id), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      setHousehold((prev) => (prev ? { ...prev, ...updates } : prev));
      showToast('ההכנסות והגדרות התקציב נשמרו.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleSaveExpense = async (data: ExpenseFormData) => {
    if (!user || !household) return;
    const month = data.date.slice(0, 7);
    if (editingExpense) {
      const path = `households/${household.id}/expenses/${editingExpense.id}`;
      try {
        await updateDoc(doc(db, 'households', household.id, 'expenses', editingExpense.id), {
          date: data.date,
          month,
          merchant: data.merchant,
          category: data.category,
          amount: data.amount,
          paidBy: data.paidBy,
          paymentMethod: data.paymentMethod,
          cardLabel: data.cardLabel,
          notes: data.notes,
          updatedAt: serverTimestamp(),
        });
        showToast('ההוצאה עודכנה.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    } else {
      const newId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const path = `households/${household.id}/expenses/${newId}`;
      try {
        await setDoc(doc(db, 'households', household.id, 'expenses', newId), {
          householdId: household.id,
          createdByUid: user.uid,
          date: data.date,
          month,
          merchant: data.merchant,
          category: data.category,
          amount: data.amount,
          paidBy: data.paidBy,
          paymentMethod: data.paymentMethod,
          source: 'manual',
          cardLabel: data.cardLabel,
          notes: data.notes,
          externalRef: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (month !== selectedMonth) {
          setSelectedMonth(month);
        }
        showToast('ההוצאה נוספה לטבלה.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!household) return;
    const path = `households/${household.id}/expenses/${expenseId}`;
    try {
      await deleteDoc(doc(db, 'households', household.id, 'expenses', expenseId));
      showToast('ההוצאה הוסרה.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleImportRows = async (rows: ParsedImportRow[]): Promise<number> => {
    if (!user || !household) return 0;
    const batch = writeBatch(db);
    const sliced = rows.slice(0, 50);
    for (let i = 0; i < sliced.length; i++) {
      const r = sliced[i];
      const isBank = r.source === 'hapoalim_sync';
      const newId = `${isBank ? 'hp' : 'imp'}_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
      batch.set(doc(db, 'households', household.id, 'expenses', newId), {
        householdId: household.id,
        createdByUid: user.uid,
        date: r.date,
        month: r.date.slice(0, 7),
        merchant: r.merchant.slice(0, 100),
        category: r.category,
        amount: r.amount,
        paidBy: r.paidBy,
        paymentMethod: r.paymentMethod,
        source: r.source || 'import',
        cardLabel: isBank ? 'בנק הפועלים' : '',
        notes: isBank ? 'יובא מתנועות עו״ש בנק הפועלים' : 'יובא מפירוט אשראי / הודעה',
        externalRef: (r.externalRef || '').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      showToast(`יובאו ${sliced.length} הוצאות בהצלחה.`);
      return sliced.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `households/${household.id}/expenses`);
    }
  };

  const handleSeedSample = async () => {
    if (!user || !household || household.demoSeeded) return;
    const samples = [
      { day: '02', merchant: 'שכירות חודשית', category: 'housing' as const, amount: 6400, paidBy: 'shared' as const, paymentMethod: 'transfer' as const, source: 'manual' as const, notes: 'הוראת קבע' },
      { day: '05', merchant: 'רמי לוי שיווק השקמה', category: 'groceries' as const, amount: 642.8, paidBy: 'hila' as const, paymentMethod: 'apple_pay' as const, source: 'apple_pay_shortcut' as const, notes: 'קניות שבועיות' },
      { day: '08', merchant: 'פז תחנות דלק', category: 'transport' as const, amount: 285, paidBy: 'shilo' as const, paymentMethod: 'apple_pay' as const, source: 'apple_pay_shortcut' as const, notes: 'תדלוק מלא' },
      { day: '10', merchant: 'ארומה אספרסו בר', category: 'dining' as const, amount: 54, paidBy: 'hila' as const, paymentMethod: 'apple_pay' as const, source: 'apple_pay_shortcut' as const, notes: 'קפה ומאפה' },
      { day: '12', merchant: 'חברת החשמל', category: 'bills' as const, amount: 418, paidBy: 'shilo' as const, paymentMethod: 'credit_card' as const, source: 'manual' as const, notes: 'חשבון דו-חודשי' },
      { day: '15', merchant: 'וולט - סושי שכונתי', category: 'dining' as const, amount: 189, paidBy: 'shilo' as const, paymentMethod: 'apple_pay' as const, source: 'apple_pay_shortcut' as const, notes: 'ארוחת ערב' },
    ];

    const batch = writeBatch(db);
    samples.forEach((s, idx) => {
      const id = `demo_${selectedMonth.replace('-', '')}_${idx}`;
      batch.set(doc(db, 'households', household.id, 'expenses', id), {
        householdId: household.id,
        createdByUid: user.uid,
        date: `${selectedMonth}-${s.day}`,
        month: selectedMonth,
        merchant: s.merchant,
        category: s.category,
        amount: s.amount,
        paidBy: s.paidBy,
        paymentMethod: s.paymentMethod,
        source: s.source,
        cardLabel: s.paymentMethod === 'apple_pay' ? 'Apple Pay' : '',
        notes: s.notes,
        externalRef: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    batch.update(doc(db, 'households', household.id), {
      demoSeeded: true,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      setHousehold((prev) => (prev ? { ...prev, demoSeeded: true } : prev));
      showToast('נטענו 6 הוצאות לדוגמה.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `households/${household.id}/expenses`);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <div className="text-sm text-slate-500">טוען...</div>
      </div>
    );
  }

  if (!user) {
    return <SignInView onSignIn={handleSignIn} error={authError} />;
  }

  if (loadingHousehold || !household) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <div className="text-sm text-slate-600">מכין את התקציב המשותף של הילה ושילה...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col" dir="rtl">
      {/* Top Bar Contract: strictly 3 single-line zones */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="font-display text-lg font-semibold text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            תקציב הבית
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'text-teal-800 border-teal-700'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => {
              setEditingExpense(null);
              setExpenseModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>הוצאה חדשה</span>
          </button>
        </div>

        {/* Mobile single-row navigation strip */}
        <nav className="flex md:hidden items-center justify-between px-4 border-t border-slate-100 overflow-x-auto gap-4">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-2.5 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === item.id
                  ? 'text-teal-800 border-teal-700'
                  : 'text-slate-600 border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Workspace toolbar: Month selector & Active user switcher */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">{household.name}</h1>
            <div className="flex items-center gap-2 mt-1">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
                aria-label="חודש קודם"
                className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white rounded-md border border-transparent hover:border-slate-200 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-sm font-medium text-slate-700 min-w-[120px] text-center">
                {formatMonthHebrew(selectedMonth)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                aria-label="חודש הבא"
                className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white rounded-md border border-transparent hover:border-slate-200 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 hidden sm:inline">משתמש פעיל:</span>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(['hila', 'shilo'] as const).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => void handleChangeRole(role)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    activeRole === role
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <img
                    src={AVATAR_URLS[role]}
                    alt={role === 'hila' ? household.hilaName : household.shiloName}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                  <span>{role === 'hila' ? household.hilaName : household.shiloName}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Active view */}
        {activeTab === 'overview' && (
          <OverviewSection
            household={household}
            expenses={expenses}
            onGoToExpenses={() => setActiveTab('expenses')}
            onGoToMembers={() => setActiveTab('members')}
            onGoToApplePay={() => setActiveTab('apple_pay')}
            onAddExpense={() => {
              setEditingExpense(null);
              setExpenseModalOpen(true);
            }}
          />
        )}

        {activeTab === 'expenses' && (
          <ExpensesTable
            household={household}
            expenses={expenses}
            monthKey={selectedMonth}
            loading={loadingExpenses}
            onAdd={() => {
              setEditingExpense(null);
              setExpenseModalOpen(true);
            }}
            onEdit={(exp) => {
              setEditingExpense(exp);
              setExpenseModalOpen(true);
            }}
            onDelete={handleDeleteExpense}
            onOpenImport={() => setImportModalOpen(true)}
            onSeedSample={handleSeedSample}
          />
        )}

        {activeTab === 'members' && (
          <UsersAndIncomesView
            household={household}
            activeRole={activeRole}
            userEmail={user.email || ''}
            onChangeRole={handleChangeRole}
            onSaveHousehold={handleSaveHousehold}
            onSignOut={handleSignOut}
          />
        )}

        {activeTab === 'apple_pay' && (
          <ApplePayView
            household={household}
            activeRole={activeRole}
            expenses={expenses}
            monthKey={selectedMonth}
            onSyncNow={syncApplePayPending}
            onImportBankRows={handleImportRows}
            lastSyncCount={lastSyncCount}
          />
        )}
      </main>

      {/* Subtle footer */}
      <footer className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70">
        <span>תקציב הבית · {household.hilaName} ו{household.shiloName}</span>
        <span>הנתונים מסונכרנים ומגובים בזמן אמת</span>
      </footer>

      {/* Modals */}
      <ExpenseModal
        open={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
        }}
        onSave={handleSaveExpense}
        editingExpense={editingExpense}
        defaultPaidBy={activeRole}
        hilaName={household.hilaName}
        shiloName={household.shiloName}
      />

      <ImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImport={async (rows) => {
          await handleImportRows(rows);
        }}
        defaultPaidBy={activeRole}
        monthKey={selectedMonth}
        hilaName={household.hilaName}
        shiloName={household.shiloName}
      />

      {/* Toast notice */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 bg-slate-900 text-white text-sm rounded-lg shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
