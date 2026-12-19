import { Timestamp } from 'firebase/firestore';

export type ExpenseCategory =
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

export type PaidBy = 'hila' | 'shilo' | 'shared';
export type PaymentMethod = 'apple_pay' | 'credit_card' | 'bit' | 'transfer' | 'cash' | 'direct_debit';
export type ExpenseSource = 'manual' | 'apple_pay_shortcut' | 'hapoalim_sync' | 'import';
export type SplitMode = 'proportional' | 'equal';
export type ActiveRole = 'shilo' | 'hila';
export type NavTab = 'overview' | 'expenses' | 'members' | 'apple_pay';

export interface Household {
  id: string;
  ownerUid: string;
  name: string;
  memberUids: string[];
  partnerEmail: string;
  hilaName: string;
  shiloName: string;
  hilaIncome: number;
  shiloIncome: number;
  monthlyBudget: number;
  currency: 'ILS';
  splitMode: SplitMode;
  demoSeeded: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Expense {
  id: string;
  householdId: string;
  createdByUid: string;
  date: string;
  month: string;
  merchant: string;
  category: ExpenseCategory;
  amount: number;
  paidBy: PaidBy;
  paymentMethod: PaymentMethod;
  source: ExpenseSource;
  cardLabel: string;
  notes: string;
  externalRef: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  activeRole: ActiveRole;
  householdId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PendingApplePayTx {
  id: string;
  householdId: string;
  date: string;
  month: string;
  merchant: string;
  category: ExpenseCategory;
  amount: number;
  paidBy: PaidBy;
  paymentMethod?: PaymentMethod;
  source?: ExpenseSource;
  cardLabel: string;
  notes: string;
  externalRef: string;
  receivedAt: string;
}

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  groceries: 'סופר ומכולת',
  dining: 'מסעדות וקפה',
  transport: 'תחבורה ודלק',
  bills: 'חשבונות וביטוחים',
  housing: 'דיור ושכירות',
  shopping: 'קניות וביגוד',
  health: 'בריאות ופארם',
  leisure: 'פנאי ובילויים',
  subscriptions: 'מנויים ודיגיטל',
  other: 'אחר',
};

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  groceries: '#0F766E',
  dining: '#B45309',
  transport: '#1D4ED8',
  bills: '#475569',
  housing: '#0F172A',
  shopping: '#9D174D',
  health: '#15803D',
  leisure: '#6D28D9',
  subscriptions: '#0369A1',
  other: '#64748B',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  apple_pay: 'Apple Pay',
  credit_card: 'כרטיס אשראי',
  bit: 'ביט / פייבוקס',
  transfer: 'העברה בנקאית',
  cash: 'מזומן',
  direct_debit: 'בנק הפועלים / הוראת קבע',
};

export const SOURCE_LABELS: Record<ExpenseSource, string> = {
  manual: 'הזנה ידנית',
  apple_pay_shortcut: 'סונכרן מ-Apple Pay',
  hapoalim_sync: 'סונכרן מבנק הפועלים',
  import: 'ייבוא מקובץ',
};

export const AVATAR_URLS: Record<ActiveRole, string> = {
  hila: '/src/assets/images/avatar_hila_1797713785738.jpg',
  shilo: '/src/assets/images/avatar_shilo_1797713785340.jpg',
};

export const HERO_IMAGE_URL = '/src/assets/images/household_signin_hero_1797713785810.jpg';

export const FIELD_LIMITS = {
  householdName: 80,
  memberName: 40,
  partnerEmail: 160,
  merchant: 100,
  cardLabel: 40,
  notes: 300,
  externalRef: 120,
  maxIncome: 10_000_000,
  maxExpense: 1_000_000,
} as const;
