/**
 * HR + sales-ops layer for the Marassi CRM.
 *
 * Everything here is backed by Firestore so it is shared between the admin and
 * the employees (the old demo layer kept each browser's data on its own):
 *   users/{uid}     -> employee profile + role + permissions (extended)
 *   tasks/{id}      -> tasks the admin assigns to a team member
 *   callLogs/{id}   -> mandatory call comment + follow-up date
 *   quotes/{id}     -> prepared quotes (product + price)
 */
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import { Customer, UserRole } from '../types/models';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type PermissionKey =
  | 'leads'
  | 'tasks'
  | 'followups'
  | 'quotes'
  | 'performance'
  | 'employees';

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  leads: 'العملاء المحتملون',
  tasks: 'المهام',
  followups: 'المكالمات والمتابعات',
  quotes: 'عروض الأسعار',
  performance: 'مؤشر الأداء',
  employees: 'إدارة الموظفين',
};

export const ALL_PERMISSIONS: PermissionKey[] = [
  'leads',
  'tasks',
  'followups',
  'quotes',
  'performance',
  'employees',
];

export const DEFAULT_REP_PERMISSIONS: PermissionKey[] = ['leads', 'tasks', 'followups', 'quotes'];

export const CALL_OUTCOMES = [
  'مهتم',
  'طلب عرض سعر',
  'متابعة لاحقًا',
  'لم يرد',
  'مشغول',
  'غير مهتم',
  'تم الاتفاق',
] as const;

export interface EmployeeDoc {
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  permissions: PermissionKey[];
  phone?: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface TaskDoc {
  id: string;
  title: string;
  details: string;
  assignedToUid: string;
  assignedToName: string;
  createdByUid: string;
  createdByName: string;
  dueDate: string;
  priority: 'low' | 'normal' | 'high';
  status: 'open' | 'done';
  createdAt: string;
  completedAt?: string;
}

export interface CallLogDoc {
  id: string;
  customerId: string;
  customerName: string;
  byUid: string;
  byName: string;
  note: string;
  outcome: string;
  followUpAt: string;
  followUpDone: boolean;
  createdAt: string;
}

export interface QuoteItem {
  product: string;
  quantity: number;
  unit: string;
  unitPrice: number;
}

export interface QuoteDoc {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  byUid: string;
  byName: string;
  items: QuoteItem[];
  discountPercent: number;
  total: number;
  notes: string;
  createdAt: string;
  sentViaWhatsApp: boolean;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function generatePassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[values[i] % chars.length];
  }
  return out;
}

export function translateAuthError(code: string): string {
  const raw = (code || '').toUpperCase();
  if (raw.includes('PASSWORD_LOGIN_DISABLED') || raw.includes('OPERATION_NOT_ALLOWED')) {
    return 'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل في Firebase لهذا المشروع. لازم يتفعّل من إعدادات Firebase (Authentication ← Sign-in method ← Email/Password) قبل إنشاء حسابات الموظفين.';
  }
  if (raw.includes('EMAIL_EXISTS')) return 'البريد الإلكتروني مسجّل بالفعل. استخدم بريدًا آخر أو سجّل الدخول به.';
  if (raw.includes('WEAK_PASSWORD')) return 'كلمة المرور ضعيفة: لازم 6 أحرف على الأقل.';
  if (raw.includes('INVALID_EMAIL')) return 'البريد الإلكتروني غير صالح.';
  if (raw.includes('EMAIL_NOT_FOUND')) return 'لا يوجد حساب بهذا البريد.';
  if (raw.includes('INVALID_LOGIN_CREDENTIALS') || raw.includes('INVALID_PASSWORD')) {
    return 'البريد أو كلمة المرور غير صحيحة.';
  }
  if (raw.includes('TOO_MANY_ATTEMPTS')) return 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.';
  if (raw.includes('PERMISSION_DENIED') || raw.includes('Missing or insufficient permissions')) {
    return 'صلاحيات قاعدة البيانات (Firestore) مش منشورة بالشكل المطلوب. لازم تتحدث قواعد Firebase أولاً.';
  }
  return `تعذر إتمام العملية (${code || 'خطأ غير معروف'}).`;
}

function errorCode(error: unknown): string {
  if (error && typeof error === 'object') {
    const anyErr = error as { code?: string; message?: string };
    if (anyErr.code) return String(anyErr.code);
    if (anyErr.message) return String(anyErr.message);
  }
  return String(error);
}

export { errorCode };

/* ------------------------------------------------------------------ */
/* Employees                                                           */
/* ------------------------------------------------------------------ */

export interface CreateEmployeeInput {
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
  permissions: PermissionKey[];
  phone?: string;
}

/**
 * Creates the Firebase Auth account (email + password) and the matching
 * `users/{uid}` profile document with role + permissions.
 *
 * The Auth account is created through the Identity Toolkit REST endpoint so the
 * admin stays signed in as himself (the Firebase SDK would sign him out and in
 * as the new employee).
 */
export async function createEmployeeAccount(input: CreateEmployeeInput): Promise<EmployeeDoc> {
  const email = input.email.trim().toLowerCase();
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${firebaseConfig.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: input.password, returnSecureToken: true }),
    }
  );

  const payload = (await response.json()) as {
    localId?: string;
    error?: { message?: string };
  };

  if (!response.ok || !payload.localId) {
    throw new Error(translateAuthError(payload.error?.message || `HTTP_${response.status}`));
  }

  const now = new Date().toISOString();
  const employee: EmployeeDoc = {
    uid: payload.localId,
    email,
    fullName: input.fullName.trim(),
    role: input.role,
    permissions: input.permissions,
    phone: input.phone?.trim() || '',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, 'users', employee.uid), {
    ...employee,
    createdBy: auth.currentUser?.uid || '',
  });

  return employee;
}

export async function listEmployees(): Promise<EmployeeDoc[]> {
  const snap = await getDocs(collection(db, 'users'));
  const rows: EmployeeDoc[] = [];
  snap.forEach((d) => {
    const data = d.data() as Partial<EmployeeDoc>;
    rows.push({
      uid: d.id,
      email: data.email || '',
      fullName: data.fullName || data.email || 'بدون اسم',
      role: (data.role as UserRole) || 'SALES_REPRESENTATIVE',
      permissions: (data.permissions as PermissionKey[]) || [],
      phone: data.phone || '',
      isActive: data.isActive !== false,
      createdAt: data.createdAt as string | undefined,
      updatedAt: data.updatedAt as string | undefined,
    });
  });
  rows.sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar'));
  return rows;
}

export async function updateEmployee(
  uid: string,
  patch: Partial<Pick<EmployeeDoc, 'fullName' | 'role' | 'permissions' | 'phone' | 'isActive'>>
): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { ...patch, updatedAt: new Date().toISOString() });
}

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

export interface CreateTaskInput {
  title: string;
  details: string;
  assignedToUid: string;
  assignedToName: string;
  createdByUid: string;
  createdByName: string;
  dueDate: string;
  priority: 'low' | 'normal' | 'high';
}

export async function createTask(input: CreateTaskInput): Promise<void> {
  const ref = doc(collection(db, 'tasks'));
  const task: TaskDoc = {
    id: ref.id,
    title: input.title.trim(),
    details: input.details.trim(),
    assignedToUid: input.assignedToUid,
    assignedToName: input.assignedToName,
    createdByUid: input.createdByUid,
    createdByName: input.createdByName,
    dueDate: input.dueDate,
    priority: input.priority,
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  await setDoc(ref, task);
}

export async function setTaskStatus(taskId: string, status: 'open' | 'done'): Promise<void> {
  await updateDoc(doc(db, 'tasks', taskId), {
    status,
    completedAt: status === 'done' ? new Date().toISOString() : '',
  });
}

export async function deleteTask(taskId: string): Promise<void> {
  await deleteDoc(doc(db, 'tasks', taskId));
}

export function subscribeTasks(
  uid: string,
  seeAll: boolean,
  onData: (tasks: TaskDoc[]) => void,
  onError: (message: string) => void
): () => void {
  const source = seeAll ? collection(db, 'tasks') : collection(db, 'tasks');
  return onSnapshot(
    source,
    (snap) => {
      const rows: TaskDoc[] = [];
      snap.forEach((d) => {
        const task = d.data() as TaskDoc;
        if (seeAll || task.assignedToUid === uid) rows.push({ ...task, id: d.id });
      });
      rows.sort((a, b) => (a.status === b.status ? a.dueDate.localeCompare(b.dueDate) : a.status === 'open' ? -1 : 1));
      onData(rows);
    },
    (error) => onError(translateAuthError(errorCode(error)))
  );
}

/* ------------------------------------------------------------------ */
/* Call logs + follow-ups                                              */
/* ------------------------------------------------------------------ */

export interface LogCallInput {
  customerId: string;
  customerName: string;
  byUid: string;
  byName: string;
  note: string;
  outcome: string;
  followUpAt: string;
}

export async function logCall(input: LogCallInput): Promise<CallLogDoc> {
  const ref = doc(collection(db, 'callLogs'));
  const entry: CallLogDoc = {
    id: ref.id,
    customerId: input.customerId,
    customerName: input.customerName,
    byUid: input.byUid,
    byName: input.byName,
    note: input.note.trim(),
    outcome: input.outcome,
    followUpAt: input.followUpAt,
    followUpDone: false,
    createdAt: new Date().toISOString(),
  };
  await setDoc(ref, entry);
  return entry;
}

export async function completeFollowUp(callLogId: string): Promise<void> {
  await updateDoc(doc(db, 'callLogs', callLogId), {
    followUpDone: true,
    followUpDoneAt: new Date().toISOString(),
  });
}

export function subscribeCallLogs(
  uid: string,
  seeAll: boolean,
  onData: (rows: CallLogDoc[]) => void,
  onError: (message: string) => void
): () => void {
  return onSnapshot(
    collection(db, 'callLogs'),
    (snap) => {
      const rows: CallLogDoc[] = [];
      snap.forEach((d) => {
        const row = d.data() as CallLogDoc;
        if (seeAll || row.byUid === uid) rows.push({ ...row, id: d.id });
      });
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(rows);
    },
    (error) => onError(translateAuthError(errorCode(error)))
  );
}

/* ------------------------------------------------------------------ */
/* Quotes                                                              */
/* ------------------------------------------------------------------ */

export async function saveQuote(input: Omit<QuoteDoc, 'id' | 'createdAt'>): Promise<QuoteDoc> {
  const ref = doc(collection(db, 'quotes'));
  const quote: QuoteDoc = {
    ...input,
    id: ref.id,
    createdAt: new Date().toISOString(),
  };
  await setDoc(ref, quote);
  return quote;
}

export function subscribeQuotes(
  uid: string,
  seeAll: boolean,
  onData: (rows: QuoteDoc[]) => void,
  onError: (message: string) => void
): () => void {
  return onSnapshot(
    collection(db, 'quotes'),
    (snap) => {
      const rows: QuoteDoc[] = [];
      snap.forEach((d) => {
        const row = d.data() as QuoteDoc;
        if (seeAll || row.byUid === uid) rows.push({ ...row, id: d.id });
      });
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(rows);
    },
    (error) => onError(translateAuthError(errorCode(error)))
  );
}

export function quoteSubtotal(items: QuoteItem[]): number {
  return items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0), 0);
}

export function quoteTotal(items: QuoteItem[], discountPercent: number): number {
  const sub = quoteSubtotal(items);
  const discount = Math.min(Math.max(Number(discountPercent) || 0, 0), 100);
  return Math.round(sub - (sub * discount) / 100);
}

export function normalizePhoneForWhatsApp(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('1')) return `20${digits}`;
  return digits;
}

export function buildQuoteText(quote: {
  customerName: string;
  items: QuoteItem[];
  discountPercent: number;
  notes: string;
}): string {
  const lines: string[] = [];
  const today = new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
  const subtotal = quoteSubtotal(quote.items);
  const total = quoteTotal(quote.items, quote.discountPercent);

  lines.push('عرض سعر — مراسي بريك');
  lines.push(`التاريخ: ${today}`);
  lines.push(`العميل: ${quote.customerName}`);
  lines.push('------------------------------');
  quote.items.forEach((item) => {
    lines.push(`• ${item.product}`);
    lines.push(
      `  الكمية: ${item.quantity.toLocaleString('en-US')} ${item.unit} × ${item.unitPrice.toLocaleString('en-US')} جنيه = ${(
        item.quantity * item.unitPrice
      ).toLocaleString('en-US')} جنيه`
    );
  });
  lines.push('------------------------------');
  lines.push(`الإجمالي قبل الخصم: ${subtotal.toLocaleString('en-US')} جنيه`);
  if (quote.discountPercent > 0) {
    lines.push(`الخصم: ${quote.discountPercent}%`);
  }
  lines.push(`الإجمالي النهائي: ${total.toLocaleString('en-US')} جنيه`);
  if (quote.notes.trim()) {
    lines.push('------------------------------');
    lines.push(`ملاحظات: ${quote.notes.trim()}`);
  }
  lines.push('------------------------------');
  lines.push('الأسعار سارية 7 أيام من تاريخ العرض.');
  lines.push('مراسي بريك — 01118098886 / 01006706626');
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* Quote image (for the native share sheet)                            */
/* ------------------------------------------------------------------ */

export async function renderQuoteImage(quote: {
  customerName: string;
  items: QuoteItem[];
  discountPercent: number;
  notes: string;
}): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e02e3d';
  ctx.fillRect(0, 0, W, 16);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';

  ctx.fillStyle = '#111111';
  ctx.font = 'bold 56px Cairo, Tajawal, Arial';
  ctx.fillText('عرض سعر', W - 70, 130);
  ctx.fillStyle = '#6B7280';
  ctx.font = '34px Cairo, Tajawal, Arial';
  ctx.fillText('مراسي بريك', W - 70, 185);
  ctx.fillText(`التاريخ: ${new Date().toLocaleDateString('ar-EG')}`, W - 70, 235);

  ctx.fillStyle = '#111111';
  ctx.font = 'bold 40px Cairo, Tajawal, Arial';
  ctx.fillText(`العميل: ${quote.customerName}`, W - 70, 310);

  ctx.strokeStyle = '#ECECEF';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(70, 345);
  ctx.lineTo(W - 70, 345);
  ctx.stroke();

  let y = 410;
  quote.items.slice(0, 8).forEach((item) => {
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 32px Cairo, Tajawal, Arial';
    ctx.fillText(item.product, W - 70, y);
    ctx.fillStyle = '#6B7280';
    ctx.font = '28px Cairo, Tajawal, Arial';
    ctx.fillText(
      `${item.quantity.toLocaleString('en-US')} ${item.unit} × ${item.unitPrice.toLocaleString('en-US')} = ${(
        item.quantity * item.unitPrice
      ).toLocaleString('en-US')} جنيه`,
      W - 70,
      y + 42
    );
    y += 105;
  });

  if (quote.notes.trim()) {
    ctx.fillStyle = '#6B7280';
    ctx.font = '26px Cairo, Tajawal, Arial';
    ctx.fillText(`ملاحظات: ${quote.notes.trim()}`.slice(0, 90), W - 70, y + 10);
  }

  const total = quoteTotal(quote.items, quote.discountPercent);
  ctx.fillStyle = '#F6F7F9';
  ctx.fillRect(70, H - 300, W - 140, 120);
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 44px Cairo, Tajawal, Arial';
  ctx.fillText(`الإجمالي: ${total.toLocaleString('en-US')} جنيه`, W - 100, H - 225);

  ctx.fillStyle = '#6B7280';
  ctx.font = '26px Cairo, Tajawal, Arial';
  ctx.fillText('الأسعار سارية 7 أيام', W - 70, H - 130);
  ctx.fillText('مراسي بريك — 01118098886 / 01006706626', W - 70, H - 80);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

/* ------------------------------------------------------------------ */
/* KPI                                                                 */
/* ------------------------------------------------------------------ */

export interface EmployeeKpi {
  uid: string;
  fullName: string;
  role: UserRole;
  leads: number;
  calls: number;
  followUpsDone: number;
  followUpsOpen: number;
  followUpsOverdue: number;
  tasksDone: number;
  tasksOpen: number;
  tasksOverdue: number;
  quotes: number;
  quotesValue: number;
  points: number;
}

export function computeKpis(
  employees: EmployeeDoc[],
  customers: Customer[],
  tasks: TaskDoc[],
  callLogs: CallLogDoc[],
  quotes: QuoteDoc[],
  sinceISO: string | null
): EmployeeKpi[] {
  const now = Date.now();
  const inPeriod = (iso?: string) => (!sinceISO ? true : !!iso && iso >= sinceISO);

  return employees.map((employee) => {
    const myLeads = customers.filter((c) => c.assignedRepId === employee.uid);
    const myCalls = callLogs.filter((c) => c.byUid === employee.uid && inPeriod(c.createdAt));
    const myQuotes = quotes.filter((q) => q.byUid === employee.uid && inPeriod(q.createdAt));
    const myTasks = tasks.filter((t) => t.assignedToUid === employee.uid);

    const followUpsDone = myCalls.filter((c) => c.followUpDone).length;
    const followUpsOpen = myCalls.filter((c) => !c.followUpDone && c.followUpAt >= new Date().toISOString()).length;
    const followUpsOverdue = myCalls.filter(
      (c) => !c.followUpDone && c.followUpAt < new Date().toISOString()
    ).length;

    const tasksDone = myTasks.filter((t) => t.status === 'done' && inPeriod(t.completedAt)).length;
    const tasksOpen = myTasks.filter((t) => t.status === 'open').length;
    const tasksOverdue = myTasks.filter(
      (t) => t.status === 'open' && new Date(t.dueDate).getTime() < now
    ).length;

    const quotesValue = myQuotes.reduce((sum, q) => sum + (Number(q.total) || 0), 0);

    const points =
      myCalls.length * 2 +
      followUpsDone * 3 +
      tasksDone * 3 +
      myQuotes.length * 4 +
      myLeads.length * 1 -
      followUpsOverdue * 2 -
      tasksOverdue * 2;

    return {
      uid: employee.uid,
      fullName: employee.fullName,
      role: employee.role,
      leads: myLeads.length,
      calls: myCalls.length,
      followUpsDone,
      followUpsOpen,
      followUpsOverdue,
      tasksDone,
      tasksOpen,
      tasksOverdue,
      quotes: myQuotes.length,
      quotesValue,
      points: Math.max(points, 0),
    };
  });
}
