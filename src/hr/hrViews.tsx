import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Loader2,
  MessageCircle,
  Package,
  PhoneCall,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { Customer, UserRole } from '../types/models';
import { ROLE_LABELS } from '../utils/formatters';
import {
  ALL_PERMISSIONS,
  CALL_OUTCOMES,
  CallLogDoc,
  DEFAULT_REP_PERMISSIONS,
  EmployeeDoc,
  EmployeeKpi,
  PERMISSION_LABELS,
  PermissionKey,
  QuoteDoc,
  QuoteItem,
  TaskDoc,
  buildQuoteText,
  completeFollowUp,
  computeKpis,
  createEmployeeAccount,
  createTask,
  deleteTask,
  errorCode,
  generatePassword,
  listEmployees,
  logCall,
  normalizePhoneForWhatsApp,
  quoteSubtotal,
  quoteTotal,
  renderQuoteImage,
  saveQuote,
  setTaskStatus,
  subscribeCallLogs,
  subscribeQuotes,
  subscribeTasks,
  translateAuthError,
  updateEmployee,
} from './hrService';

/* ------------------------------------------------------------------ */
/* Small shared pieces                                                 */
/* ------------------------------------------------------------------ */

const card = 'bg-white border border-[#ECECEF] rounded-2xl shadow-[0_1px_2px_rgba(17,17,17,0.04)]';
const inputCls =
  'w-full h-10 px-3 text-xs bg-white border border-[#D5D5DC] rounded-xl text-[#111111] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#e02e3d]';
const labelCls = 'block text-[11px] font-bold text-[#374151] mb-1.5';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function toLocalInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

function defaultFollowUpValue(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return toLocalInput(d);
}

function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ar-EG', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDay(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' });
}

function PageHeader({
  title,
  subtitle,
  icon: Icon,
  action,
}: {
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 mb-5">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#e02e3d]/10 text-[#e02e3d] flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-lg font-display font-extrabold text-[#111111] leading-tight">{title}</h1>
          <p className="text-xs text-[#6B7280] mt-1">{subtitle}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mb-4 px-3.5 py-3 text-xs font-semibold text-[#b91c1c] bg-[#FEF2F2] border border-[#FECACA] rounded-xl flex items-start gap-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <span className="leading-relaxed">{message}</span>
    </div>
  );
}

function Stat({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'default' | 'good' | 'bad' }) {
  const color = tone === 'bad' ? 'text-[#e02e3d]' : tone === 'good' ? 'text-[#15803D]' : 'text-[#111111]';
  return (
    <div className="rounded-xl border border-[#ECECEF] px-3 py-2.5 bg-[#FAFAFB]">
      <div className={`text-base font-extrabold ${color}`}>{value}</div>
      <div className="text-[10px] text-[#6B7280] mt-0.5">{label}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1) Employees + permissions                                          */
/* ------------------------------------------------------------------ */

export function EmployeesView() {
  const { currentUser } = useAuth();
  const { notify } = useCRM();
  const [employees, setEmployees] = useState<EmployeeDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('SALES_REPRESENTATIVE');
  const [password, setPassword] = useState(generatePassword());
  const [permissions, setPermissions] = useState<PermissionKey[]>([...DEFAULT_REP_PERMISSIONS]);

  const isAdmin = currentUser?.role === 'SUPER_ADMIN';

  const refresh = async () => {
    setLoading(true);
    try {
      const rows = await listEmployees();
      setEmployees(rows);
      setLoadError(null);
    } catch (error) {
      setLoadError(translateAuthError(errorCode(error)));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const togglePermission = (key: PermissionKey) => {
    setPermissions((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!fullName.trim() || !email.trim() || password.length < 6) {
      setFormError('الاسم والبريد مطلوبين، وكلمة المرور 6 أحرف على الأقل.');
      return;
    }
    setSaving(true);
    try {
      const employee = await createEmployeeAccount({
        fullName,
        email,
        password,
        role,
        permissions,
        phone,
      });
      setCreated({ email: employee.email, password });
      notify(`تم إنشاء حساب ${employee.fullName} بصلاحيات محددة.`);
      setFullName('');
      setEmail('');
      setPhone('');
      setRole('SALES_REPRESENTATIVE');
      setPassword(generatePassword());
      setPermissions([...DEFAULT_REP_PERMISSIONS]);
      setShowForm(false);
      await refresh();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : translateAuthError(errorCode(error)));
    } finally {
      setSaving(false);
    }
  };

  const patchEmployee = async (
    uid: string,
    patch: Partial<Pick<EmployeeDoc, 'role' | 'permissions' | 'isActive'>>
  ) => {
    try {
      await updateEmployee(uid, patch);
      await refresh();
      notify('تم تحديث بيانات الموظف.');
    } catch (error) {
      notify(translateAuthError(errorCode(error)), 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="إدارة الموظفين"
        subtitle="إنشاء حساب للموظف ببريد وكلمة مرور، وتحديد صلاحياته في النظام."
        icon={UserPlus}
        action={
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="h-9 px-3.5 bg-[#e02e3d] hover:bg-[#c82231] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>موظف جديد</span>
          </button>
        }
      />

      {!isAdmin && (
        <ErrorBanner message="إضافة الموظفين وتحديد الصلاحيات متاحة للسوبر أدمن فقط. الصفحة دي للعرض بس." />
      )}
      {loadError && <ErrorBanner message={loadError} />}

      {created && (
        <div className={`${card} p-4 mb-4 border-[#BBF7D0] bg-[#F0FDF4]`}>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#15803D] mt-0.5 shrink-0" />
            <div className="text-xs text-[#111111] leading-relaxed">
              <div className="font-bold mb-1">تم إنشاء الحساب. ابعت البيانات دي للموظف:</div>
              <div className="font-mono" dir="ltr">
                {created.email} / {created.password}
              </div>
              <div className="text-[11px] text-[#6B7280] mt-1">
                كلمة المرور مش مخزّنة في قاعدة البيانات، فلو ضاعت اعمل واحدة جديدة.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(`${created.email} / ${created.password}`);
                notify('تم نسخ بيانات الدخول.');
              }}
              className="ms-auto h-8 px-2.5 text-[11px] font-bold border border-[#BBF7D0] rounded-lg text-[#15803D] inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              نسخ
            </button>
          </div>
        </div>
      )}

      {showForm && isAdmin && (
        <form onSubmit={submit} className={`${card} p-4 sm:p-5 mb-4`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>الاسم الكامل</label>
              <input className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="مثال: أحمد محمود" />
            </div>
            <div>
              <label className={labelCls}>البريد الإلكتروني (يُستخدم للدخول)</label>
              <input
                className={inputCls}
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="employee@marassibrickegypt.com"
              />
            </div>
            <div>
              <label className={labelCls}>رقم الموبايل (اختياري)</label>
              <input className={inputCls} dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01xxxxxxxxx" />
            </div>
            <div>
              <label className={labelCls}>الدور</label>
              <select className={inputCls} value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                <option value="SALES_REPRESENTATIVE">مندوب مبيعات</option>
                <option value="SALES_MANAGER">مدير مبيعات</option>
                <option value="SUPER_ADMIN">سوبر أدمن</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>كلمة المرور</label>
              <div className="flex gap-2">
                <input className={inputCls} dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} />
                <button
                  type="button"
                  onClick={() => setPassword(generatePassword())}
                  className="h-10 px-3 text-[11px] font-bold border border-[#ECECEF] rounded-xl text-[#111111] hover:bg-[#F6F7F9] cursor-pointer whitespace-nowrap"
                >
                  كلمة جديدة
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <label className={labelCls}>الصلاحيات</label>
            <div className="flex flex-wrap gap-2">
              {ALL_PERMISSIONS.map((key) => {
                const active = permissions.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => togglePermission(key)}
                    className={`h-8 px-3 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-[#e02e3d]/8 border-[#e02e3d]/30 text-[#e02e3d]'
                        : 'bg-white border-[#ECECEF] text-[#6B7280]'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                    {PERMISSION_LABELS[key]}
                  </button>
                );
              })}
            </div>
          </div>

          {formError && <div className="mt-3"><ErrorBanner message={formError} /></div>}

          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-4 bg-[#e02e3d] hover:bg-[#c82231] disabled:opacity-60 text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
              إنشاء الحساب
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="h-10 px-4 border border-[#ECECEF] text-xs font-bold rounded-xl text-[#6B7280] cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      <div className={`${card} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-[#ECECEF] flex items-center justify-between">
          <div className="text-xs font-bold text-[#111111]">الموظفون ({employees.length})</div>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-[#6B7280]" />}
        </div>
        {employees.length === 0 && !loading ? (
          <div className="p-6 text-center text-xs text-[#6B7280]">لا يوجد موظفون بعد. اضغط «موظف جديد» للبدء.</div>
        ) : (
          <ul className="divide-y divide-[#ECECEF]">
            {employees.map((employee) => (
              <li key={employee.uid} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#111111]">{employee.fullName}</div>
                    <div className="text-[11px] text-[#6B7280] font-mono" dir="ltr">
                      {employee.email}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-[#F6F7F9] text-[#374151]">
                      {ROLE_LABELS[employee.role]}
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => patchEmployee(employee.uid, { isActive: !employee.isActive })}
                        className={`text-[10px] font-bold px-2 py-1 rounded-lg border cursor-pointer ${
                          employee.isActive
                            ? 'border-[#BBF7D0] text-[#15803D] bg-[#F0FDF4]'
                            : 'border-[#FECACA] text-[#b91c1c] bg-[#FEF2F2]'
                        }`}
                      >
                        {employee.isActive ? 'مفعّل' : 'موقوف'}
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ALL_PERMISSIONS.map((key) => {
                    const active = employee.permissions.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={!isAdmin}
                        onClick={() =>
                          patchEmployee(employee.uid, {
                            permissions: active
                              ? employee.permissions.filter((p) => p !== key)
                              : [...employee.permissions, key],
                          })
                        }
                        className={`text-[10px] font-bold px-2 py-1 rounded-lg border ${
                          active
                            ? 'border-[#e02e3d]/30 text-[#e02e3d] bg-[#e02e3d]/8'
                            : 'border-[#ECECEF] text-[#9CA3AF] bg-white'
                        } ${isAdmin ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        {PERMISSION_LABELS[key]}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2) Tasks                                                            */
/* ------------------------------------------------------------------ */

export function TasksView() {
  const { currentUser } = useAuth();
  const { notify } = useCRM();
  const [tasks, setTasks] = useState<TaskDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [employees, setEmployees] = useState<EmployeeDoc[]>([]);
  const [tab, setTab] = useState<'mine' | 'all'>('mine');

  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [dueDate, setDueDate] = useState(() => toLocalInput(new Date()).slice(0, 10));
  const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const canAssign = currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'SALES_MANAGER';

  useEffect(() => {
    if (!currentUser) return undefined;
    return subscribeTasks(currentUser.id, tab === 'all', setTasks, setError);
  }, [currentUser?.id, tab]);

  useEffect(() => {
    if (!canAssign) return;
    listEmployees()
      .then((rows) => {
        setEmployees(rows.filter((e) => e.isActive));
        setAssignedTo((prev) => prev || rows.filter((e) => e.isActive)[0]?.uid || '');
      })
      .catch(() => setEmployees([]));
  }, [canAssign]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentUser) return;
    if (!title.trim() || !assignedTo) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    try {
      const target = employees.find((e) => e.uid === assignedTo);
      await createTask({
        title,
        details,
        assignedToUid: assignedTo,
        assignedToName: target?.fullName || '',
        createdByUid: currentUser.id,
        createdByName: currentUser.fullName,
        dueDate,
        priority,
      });
      setTitle('');
      setDetails('');
      setShowErrors(false);
      notify('تم إسناد المهمة للموظف.');
    } catch (err) {
      notify(translateAuthError(errorCode(err)), 'error');
    } finally {
      setSaving(false);
    }
  };

  const openTasks = tasks.filter((t) => t.status === 'open');
  const doneTasks = tasks.filter((t) => t.status === 'done');

  return (
    <div>
      <PageHeader
        title="المهام"
        subtitle="إسناد مهام لفريق العمل من اللوحة، ومتابعة تنفيذها."
        icon={CheckCircle2}
      />

      {error && <ErrorBanner message={error} />}

      {canAssign && (
        <form onSubmit={submit} className={`${card} p-4 sm:p-5 mb-4`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={labelCls}>عنوان المهمة</label>
              <input
                className={`${inputCls} ${showErrors && !title.trim() ? 'border-[#e02e3d]' : ''}`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: متابعة عرض سعر مع شركة النور"
              />
              {showErrors && !title.trim() && (
                <p className="mt-1 text-[11px] font-bold text-[#e02e3d]">اكتب عنوان المهمة الأول.</p>
              )}
            </div>
            <div>
              <label className={labelCls}>الموظف المسؤول</label>
              <select
                className={`${inputCls} ${showErrors && !assignedTo ? 'border-[#e02e3d]' : ''}`}
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
              >
                {employees.length === 0 && <option value="">لا يوجد موظفون</option>}
                {employees.map((employee) => (
                  <option key={employee.uid} value={employee.uid}>
                    {employee.fullName}
                  </option>
                ))}
              </select>
              {showErrors && !assignedTo && (
                <p className="mt-1 text-[11px] font-bold text-[#e02e3d]">اختر الموظف المسؤول.</p>
              )}
            </div>
            <div>
              <label className={labelCls}>تاريخ التسليم</label>
              <input type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>الأولوية</label>
              <select
                className={inputCls}
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'low' | 'normal' | 'high')}
              >
                <option value="low">منخفضة</option>
                <option value="normal">عادية</option>
                <option value="high">عالية</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>تفاصيل (اختياري)</label>
              <textarea
                className={`${inputCls} h-20 py-2`}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="المطلوب بالتفصيل..."
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="mt-4 h-10 px-4 bg-[#e02e3d] hover:bg-[#c82231] disabled:opacity-60 text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            إسناد المهمة
          </button>
        </form>
      )}

      <div className="flex gap-1.5 mb-3">
        <button
          type="button"
          onClick={() => setTab('mine')}
          className={`h-8 px-3 rounded-lg text-[11px] font-bold cursor-pointer ${
            tab === 'mine' ? 'bg-[#e02e3d]/8 text-[#e02e3d]' : 'bg-white border border-[#ECECEF] text-[#6B7280]'
          }`}
        >
          مهامي
        </button>
        {canAssign && (
          <button
            type="button"
            onClick={() => setTab('all')}
            className={`h-8 px-3 rounded-lg text-[11px] font-bold cursor-pointer ${
              tab === 'all' ? 'bg-[#e02e3d]/8 text-[#e02e3d]' : 'bg-white border border-[#ECECEF] text-[#6B7280]'
            }`}
          >
            كل مهام الفريق
          </button>
        )}
      </div>

      <div className={`${card} overflow-hidden`}>
        {tasks.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#6B7280]">لا توجد مهام بعد.</div>
        ) : (
          <ul className="divide-y divide-[#ECECEF]">
            {[...openTasks, ...doneTasks].map((task) => {
              const overdue = task.status === 'open' && new Date(task.dueDate).getTime() < Date.now();
              return (
                <li key={task.id} className="p-4 flex items-start gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await setTaskStatus(task.id, task.status === 'done' ? 'open' : 'done');
                      } catch (err) {
                        notify(translateAuthError(errorCode(err)), 'error');
                      }
                    }}
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                      task.status === 'done'
                        ? 'bg-[#15803D] border-[#15803D] text-white'
                        : 'bg-white border-[#D1D5DB]'
                    }`}
                    aria-label="تغيير حالة المهمة"
                  >
                    {task.status === 'done' && <Check className="w-3.5 h-3.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-xs font-bold ${
                        task.status === 'done' ? 'text-[#9CA3AF] line-through' : 'text-[#111111]'
                      }`}
                    >
                      {task.title}
                    </div>
                    {task.details && <div className="text-[11px] text-[#6B7280] mt-0.5">{task.details}</div>}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#6B7280]">
                      <span className="font-bold text-[#374151]">{task.assignedToName}</span>
                      <span>·</span>
                      <span className={overdue ? 'text-[#e02e3d] font-bold' : ''}>
                        التسليم: {formatDay(task.dueDate)}
                      </span>
                      {task.priority === 'high' && (
                        <span className="text-[#e02e3d] font-bold">أولوية عالية</span>
                      )}
                      {overdue && <span className="text-[#e02e3d] font-bold">متأخرة</span>}
                    </div>
                  </div>
                  {canAssign && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deleteTask(task.id);
                          notify('تم حذف المهمة.', 'info');
                        } catch (err) {
                          notify(translateAuthError(errorCode(err)), 'error');
                        }
                      }}
                      className="p-1.5 text-[#9CA3AF] hover:text-[#e02e3d] cursor-pointer"
                      aria-label="حذف المهمة"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4) Call log + follow-ups                                            */
/* ------------------------------------------------------------------ */

export function FollowUpsView() {
  const { currentUser } = useAuth();
  const { db, notify } = useCRM();
  const [logs, setLogs] = useState<CallLogDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Customer | null>(null);
  const [note, setNote] = useState('');
  const [outcome, setOutcome] = useState<string>(CALL_OUTCOMES[0]);
  const [followUpAt, setFollowUpAt] = useState(defaultFollowUpValue());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!currentUser) return undefined;
    return subscribeCallLogs(currentUser.id, false, setLogs, setError);
  }, [currentUser?.id]);

  const customers = useMemo(() => {
    const q = search.trim();
    const list = db.customers || [];
    if (!q) return list.slice(0, 8);
    return list
      .filter(
        (c) =>
          c.fullName.includes(q) ||
          (c.companyName || '').includes(q) ||
          (c.primaryPhone || '').includes(q)
      )
      .slice(0, 8);
  }, [db.customers, search]);

  const dueList = useMemo(() => {
    return logs
      .filter((l) => !l.followUpDone)
      .sort((a, b) => a.followUpAt.localeCompare(b.followUpAt));
  }, [logs]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!currentUser) return;
    if (!selected) {
      setFormError('اختر العميل الأول.');
      return;
    }
    if (note.trim().length < 10) {
      setFormError('لازم تكتب تعليق عن المكالمة (10 أحرف على الأقل) قبل الحفظ.');
      return;
    }
    if (!followUpAt) {
      setFormError('لازم تحدد تاريخ ووقت المتابعة عشان يجيلك تنبيه.');
      return;
    }
    setSaving(true);
    try {
      await logCall({
        customerId: selected.id,
        customerName: selected.fullName,
        byUid: currentUser.id,
        byName: currentUser.fullName,
        note,
        outcome,
        followUpAt: new Date(followUpAt).toISOString(),
      });
      notify('تم تسجيل المكالمة وتحديد موعد المتابعة.');
      setNote('');
      setOutcome(CALL_OUTCOMES[0]);
      setFollowUpAt(defaultFollowUpValue());
      setSelected(null);
      setSearch('');
    } catch (err) {
      setFormError(translateAuthError(errorCode(err)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="المكالمات والمتابعات"
        subtitle="كل مكالمة لازم يتكتب فيها تعليق عن اللي حصل مع العميل وتاريخ متابعة، ويجيلك جرس تنبيه في وقته."
        icon={PhoneCall}
      />

      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={submit} className={`${card} p-4 sm:p-5`}>
          <div className="text-xs font-bold text-[#111111] mb-3">تسجيل مكالمة</div>

          <label className={labelCls}>العميل</label>
          <div className="relative mb-2">
            <Search className="w-4 h-4 text-[#6B7280] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              className={`${inputCls} pr-9`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو الشركة أو التليفون..."
            />
          </div>
          {selected ? (
            <div className="mb-3 px-3 py-2 rounded-xl bg-[#e02e3d]/8 border border-[#e02e3d]/20 flex items-center justify-between">
              <div className="text-xs font-bold text-[#111111]">{selected.fullName}</div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-[10px] font-bold text-[#e02e3d] cursor-pointer"
              >
                تغيير
              </button>
            </div>
          ) : (
            <ul className="mb-3 max-h-40 overflow-auto rounded-xl border border-[#ECECEF] divide-y divide-[#ECECEF]">
              {customers.length === 0 && (
                <li className="px-3 py-2 text-[11px] text-[#6B7280]">لا نتائج</li>
              )}
              {customers.map((customer) => (
                <li key={customer.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(customer)}
                    className="w-full text-right px-3 py-2 hover:bg-[#F6F7F9] cursor-pointer"
                  >
                    <div className="text-[11px] font-bold text-[#111111]">{customer.fullName}</div>
                    <div className="text-[10px] text-[#6B7280]">
                      {customer.companyName || customer.region || '—'} · {customer.primaryPhone}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <label className={labelCls}>تعليق على المكالمة (إجباري)</label>
          <textarea
            className={`${inputCls} h-24 py-2 mb-3`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="اللي حصل مع العميل في المكالمة..."
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>نتيجة المكالمة</label>
              <select className={inputCls} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                {CALL_OUTCOMES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>موعد المتابعة (إجباري)</label>
              <input
                type="datetime-local"
                className={inputCls}
                value={followUpAt}
                onChange={(e) => setFollowUpAt(e.target.value)}
              />
            </div>
          </div>

          {formError && <div className="mt-3"><ErrorBanner message={formError} /></div>}

          <button
            type="submit"
            disabled={saving}
            className="mt-4 h-10 px-4 bg-[#e02e3d] hover:bg-[#c82231] disabled:opacity-60 text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            حفظ المكالمة
          </button>
        </form>

        <div className={`${card} overflow-hidden`}>
          <div className="px-4 py-3 border-b border-[#ECECEF] flex items-center justify-between">
            <div className="text-xs font-bold text-[#111111]">تنبيهات المتابعة ({dueList.length})</div>
            <Bell className="w-4 h-4 text-[#e02e3d]" />
          </div>
          {dueList.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#6B7280]">لا توجد متابعات مفتوحة.</div>
          ) : (
            <ul className="divide-y divide-[#ECECEF] max-h-[420px] overflow-auto">
              {dueList.map((log) => {
                const overdue = log.followUpAt < new Date().toISOString();
                return (
                  <li key={log.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#111111]">{log.customerName}</div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5">{log.note}</div>
                        <div className={`text-[10px] mt-1 font-bold ${overdue ? 'text-[#e02e3d]' : 'text-[#374151]'}`}>
                          {overdue ? 'متأخرة: ' : 'المتابعة: '}
                          {formatDateTime(log.followUpAt)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await completeFollowUp(log.id);
                            notify('تم إغلاق المتابعة.');
                          } catch (err) {
                            notify(translateAuthError(errorCode(err)), 'error');
                          }
                        }}
                        className="h-7 px-2 text-[10px] font-bold border border-[#ECECEF] rounded-lg text-[#374151] hover:bg-[#F6F7F9] cursor-pointer whitespace-nowrap"
                      >
                        تم
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className={`${card} overflow-hidden mt-4`}>
        <div className="px-4 py-3 border-b border-[#ECECEF] text-xs font-bold text-[#111111]">
          آخر المكالمات المسجلة
        </div>
        {logs.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#6B7280]">لا توجد مكالمات مسجلة بعد.</div>
        ) : (
          <ul className="divide-y divide-[#ECECEF] max-h-80 overflow-auto">
            {logs.slice(0, 20).map((log) => (
              <li key={log.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-[#111111]">{log.customerName}</div>
                  <div className="text-[10px] text-[#6B7280]">{formatDateTime(log.createdAt)}</div>
                </div>
                <div className="text-[11px] text-[#6B7280] mt-0.5">{log.note}</div>
                <div className="text-[10px] text-[#374151] mt-1">
                  {log.outcome} · متابعة: {formatDateTime(log.followUpAt)}
                  {log.followUpDone ? ' · تمت' : ''}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3) KPI                                                              */
/* ------------------------------------------------------------------ */

export function PerformanceView() {
  const { db } = useCRM();
  const [employees, setEmployees] = useState<EmployeeDoc[]>([]);
  const [tasks, setTasks] = useState<TaskDoc[]>([]);
  const [logs, setLogs] = useState<CallLogDoc[]>([]);
  const [quotes, setQuotes] = useState<QuoteDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<'today' | 'week' | 'month' | 'all'>('month');

  useEffect(() => {
    listEmployees()
      .then(setEmployees)
      .catch((err) => setError(translateAuthError(errorCode(err))));
    const unsubTasks = subscribeTasks('', true, setTasks, setError);
    const unsubLogs = subscribeCallLogs('', true, setLogs, setError);
    const unsubQuotes = subscribeQuotes('', true, setQuotes, setError);
    return () => {
      unsubTasks();
      unsubLogs();
      unsubQuotes();
    };
  }, []);

  const sinceISO = useMemo(() => {
    const now = new Date();
    if (period === 'today') {
      now.setHours(0, 0, 0, 0);
      return now.toISOString();
    }
    if (period === 'week') {
      now.setDate(now.getDate() - 7);
      return now.toISOString();
    }
    if (period === 'month') {
      now.setDate(now.getDate() - 30);
      return now.toISOString();
    }
    return null;
  }, [period]);

  const kpis: EmployeeKpi[] = useMemo(
    () => computeKpis(employees, db.customers || [], tasks, logs, quotes, sinceISO),
    [employees, db.customers, tasks, logs, quotes, sinceISO]
  );

  const maxPoints = Math.max(1, ...kpis.map((k) => k.points));

  return (
    <div>
      <PageHeader
        title="مؤشر أداء الموظفين"
        subtitle="أرقام كل موظف: مكالمات، متابعات، مهام، عروض أسعار، وعملاء."
        icon={BarChart3}
      />

      {error && <ErrorBanner message={error} />}

      <div className="flex gap-1.5 mb-4">
        {(
          [
            ['today', 'اليوم'],
            ['week', 'آخر 7 أيام'],
            ['month', 'آخر 30 يوم'],
            ['all', 'الكل'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setPeriod(key)}
            className={`h-8 px-3 rounded-lg text-[11px] font-bold cursor-pointer ${
              period === key ? 'bg-[#e02e3d]/8 text-[#e02e3d]' : 'bg-white border border-[#ECECEF] text-[#6B7280]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {kpis.length === 0 ? (
        <div className={`${card} p-6 text-center text-xs text-[#6B7280]`}>
          مفيش موظفين مسجلين بعد. أضف موظف من صفحة «إدارة الموظفين» عشان يظهر مؤشره هنا.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {kpis
            .slice()
            .sort((a, b) => b.points - a.points)
            .map((kpi) => (
              <div key={kpi.uid} className={`${card} p-4`}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-[#111111]">{kpi.fullName}</div>
                    <div className="text-[10px] text-[#6B7280]">{ROLE_LABELS[kpi.role]}</div>
                  </div>
                  <div className="text-left">
                    <div className="text-lg font-extrabold text-[#e02e3d]">{kpi.points}</div>
                    <div className="text-[10px] text-[#6B7280]">نقطة</div>
                  </div>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-[#F3F4F6] overflow-hidden">
                  <div
                    className="h-full bg-[#e02e3d]"
                    style={{ width: `${Math.round((kpi.points / maxPoints) * 100)}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  <Stat label="مكالمات" value={String(kpi.calls)} />
                  <Stat label="متابعات مفتوحة" value={String(kpi.followUpsOpen)} tone={kpi.followUpsOverdue > 0 ? 'bad' : 'default'} />
                  <Stat label="متابعات متأخرة" value={String(kpi.followUpsOverdue)} tone={kpi.followUpsOverdue > 0 ? 'bad' : 'good'} />
                  <Stat label="مهام مكتملة" value={String(kpi.tasksDone)} tone="good" />
                  <Stat label="مهام مفتوحة" value={String(kpi.tasksOpen)} />
                  <Stat label="عروض أسعار" value={String(kpi.quotes)} />
                  <Stat label="عملاء باسمه" value={String(kpi.leads)} />
                  <Stat
                    label="قيمة العروض"
                    value={`${kpi.quotesValue.toLocaleString('en-US')} ج`}
                  />
                  <Stat label="متابعات تمت" value={String(kpi.followUpsDone)} tone="good" />
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 5) Quote builder                                                    */
/* ------------------------------------------------------------------ */

export function QuotesView() {
  const { currentUser } = useAuth();
  const { db, notify } = useCRM();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Customer | null>(null);
  const [items, setItems] = useState<QuoteItem[]>([
    { product: 'بلوك 20', quantity: 1000, unit: 'بلوك', unitPrice: 0 },
  ]);
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<QuoteDoc | null>(null);
  const [recent, setRecent] = useState<QuoteDoc[]>([]);

  useEffect(() => {
    if (!currentUser) return undefined;
    return subscribeQuotes(currentUser.id, currentUser.role !== 'SALES_REPRESENTATIVE', setRecent, setError);
  }, [currentUser?.id]);

  const customers = useMemo(() => {
    const q = search.trim();
    const list = db.customers || [];
    if (!q) return list.slice(0, 6);
    return list
      .filter((c) => c.fullName.includes(q) || (c.companyName || '').includes(q) || (c.primaryPhone || '').includes(q))
      .slice(0, 6);
  }, [db.customers, search]);

  const customerQuotes = useMemo(
    () => (selected ? recent.filter((quote) => quote.customerId === selected.id) : []),
    [recent, selected]
  );

  const subtotal = quoteSubtotal(items);
  const total = quoteTotal(items, discount);

  const quoteText = useMemo(
    () =>
      buildQuoteText({
        customerName: selected?.fullName || '—',
        items,
        discountPercent: discount,
        notes,
      }),
    [selected, items, discount, notes]
  );

  const updateItem = (index: number, patch: Partial<QuoteItem>) => {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const save = async () => {
    if (!currentUser) return;
    if (!selected) {
      setError('اختر العميل الأول.');
      return;
    }
    if (items.some((item) => !item.product.trim() || item.unitPrice <= 0 || item.quantity <= 0)) {
      setError('كل بند لازم يكون فيه منتج وكمية وسعر وحدة.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const quote = await saveQuote({
        customerId: selected.id,
        customerName: selected.fullName,
        phone: selected.primaryPhone || '',
        byUid: currentUser.id,
        byName: currentUser.fullName,
        items,
        discountPercent: discount,
        total,
        notes,
        sentViaWhatsApp: false,
      });
      setSaved(quote);
      notify('تم حفظ عرض السعر.');
    } catch (err) {
      setError(translateAuthError(errorCode(err)));
    } finally {
      setSaving(false);
    }
  };

  const shareImage = async () => {
    if (!selected) {
      setError('اختر العميل الأول.');
      return;
    }
    const blob = await renderQuoteImage({
      customerName: selected.fullName,
      items,
      discountPercent: discount,
      notes,
    });
    if (!blob) {
      setError('تعذر تجهيز صورة العرض.');
      return;
    }
    const file = new File([blob], 'marassi-quote.png', { type: 'image/png' });
    const nav = navigator as Navigator & {
      canShare?: (data?: { files?: File[] }) => boolean;
      share?: (data: { files?: File[]; text?: string; title?: string }) => Promise<void>;
    };
    try {
      if (nav.canShare && nav.canShare({ files: [file] }) && nav.share) {
        await nav.share({ files: [file], text: quoteText, title: 'عرض سعر — مراسي بريك' });
        return;
      }
    } catch {
      // fall through to download
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'marassi-quote.png';
    link.click();
    URL.revokeObjectURL(url);
    notify('تم تنزيل صورة العرض — ابعتها من واتساب الموظف نفسه.');
  };

  const openWhatsApp = () => {
    const phone = normalizePhoneForWhatsApp(selected?.primaryPhone || '');
    if (!phone) {
      setError('رقم تليفون العميل غير موجود.');
      return;
    }
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(quoteText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div>
      <PageHeader
        title="عروض الأسعار"
        subtitle="أدخل المنتج والسعر، جهّز العرض، وابعته للعميل على واتساب."
        icon={FileText}
      />

      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`${card} p-4 sm:p-5`}>
          <div className="text-xs font-bold text-[#111111] mb-3">بيانات العرض</div>

          <label className={labelCls}>العميل</label>
          <div className="relative mb-2">
            <Search className="w-4 h-4 text-[#6B7280] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              className={`${inputCls} pr-9`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو الشركة أو التليفون..."
            />
          </div>
          {selected ? (
            <div className="mb-3 px-3 py-2 rounded-xl bg-[#e02e3d]/8 border border-[#e02e3d]/20 flex items-center justify-between">
              <div className="text-xs font-bold text-[#111111]">
                {selected.fullName}
                <span className="text-[10px] text-[#6B7280] font-mono ms-2" dir="ltr">
                  {selected.primaryPhone}
                </span>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="text-[10px] font-bold text-[#e02e3d] cursor-pointer">
                تغيير
              </button>
            </div>
          ) : (
            <ul className="mb-3 max-h-36 overflow-auto rounded-xl border border-[#ECECEF] divide-y divide-[#ECECEF]">
              {customers.length === 0 && <li className="px-3 py-2 text-[11px] text-[#6B7280]">لا نتائج</li>}
              {customers.map((customer) => (
                <li key={customer.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(customer)}
                    className="w-full text-right px-3 py-2 hover:bg-[#F6F7F9] cursor-pointer"
                  >
                    <div className="text-[11px] font-bold text-[#111111]">{customer.fullName}</div>
                    <div className="text-[10px] text-[#6B7280]">
                      {customer.companyName || customer.region || '—'} · {customer.primaryPhone}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <label className={labelCls}>بنود العرض</label>
          <div className="space-y-2">
            {items.map((item, index) => (
              <div key={index} className="grid grid-cols-12 gap-2">
                <div className="col-span-5">
                  <input
                    className={inputCls}
                    value={item.product}
                    onChange={(e) => updateItem(index, { product: e.target.value })}
                    placeholder="المنتج"
                  />
                </div>
                <div className="col-span-2">
                  <input
                    className={inputCls}
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) => updateItem(index, { quantity: Number(e.target.value) })}
                    placeholder="الكمية"
                  />
                </div>
                <div className="col-span-2">
                  <input
                    className={inputCls}
                    value={item.unit}
                    onChange={(e) => updateItem(index, { unit: e.target.value })}
                    placeholder="الوحدة"
                  />
                </div>
                <div className="col-span-3">
                  <input
                    className={inputCls}
                    type="number"
                    min={0}
                    value={item.unitPrice}
                    onChange={(e) => updateItem(index, { unitPrice: Number(e.target.value) })}
                    placeholder="سعر الوحدة"
                  />
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setItems((prev) => [...prev, { product: '', quantity: 1, unit: 'بلوك', unitPrice: 0 }])}
            className="mt-2 h-8 px-2.5 text-[11px] font-bold border border-[#ECECEF] rounded-lg text-[#374151] inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            بند آخر
          </button>

          <div className="grid grid-cols-2 gap-3 mt-3">
            <div>
              <label className={labelCls}>الخصم %</label>
              <input
                className={inputCls}
                type="number"
                min={0}
                max={100}
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
              />
            </div>
            <div>
              <label className={labelCls}>الإجمالي</label>
              <div className="h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#ECECEF] flex items-center text-xs font-extrabold text-[#111111]">
                {total.toLocaleString('en-US')} جنيه
                <span className="text-[10px] font-normal text-[#6B7280] ms-2">
                  (قبل الخصم {subtotal.toLocaleString('en-US')})
                </span>
              </div>
            </div>
          </div>

          <div className="mt-3">
            <label className={labelCls}>ملاحظات</label>
            <textarea
              className={`${inputCls} h-16 py-2`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: التسليم خلال 5 أيام من التأكيد."
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="h-10 px-4 bg-[#e02e3d] hover:bg-[#c82231] disabled:opacity-60 text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Package className="w-4 h-4" />}
              تجهيز العرض
            </button>
            <button
              type="button"
              onClick={openWhatsApp}
              className="h-10 px-4 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              إرسال على واتساب
            </button>
            <button
              type="button"
              onClick={() => void shareImage()}
              className="h-10 px-4 border border-[#ECECEF] text-xs font-bold rounded-xl text-[#374151] inline-flex items-center gap-2 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              مشاركة كصورة
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(quoteText);
                notify('تم نسخ نص العرض.');
              }}
              className="h-10 px-4 border border-[#ECECEF] text-xs font-bold rounded-xl text-[#374151] inline-flex items-center gap-2 cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              نسخ النص
            </button>
          </div>
          {saved && (
            <div className="mt-3 text-[11px] text-[#15803D] font-bold">
              تم حفظ العرض رقم {saved.id.slice(0, 6)} بإجمالي {saved.total.toLocaleString('en-US')} جنيه.
            </div>
          )}
        </div>

        <div className={`${card} p-4 sm:p-5`}>
          <div className="text-xs font-bold text-[#111111] mb-3 flex items-center gap-2">
            <Send className="w-4 h-4 text-[#e02e3d]" />
            معاينة الرسالة اللي هتتبعت
          </div>
          <pre
            dir="rtl"
            className="whitespace-pre-wrap text-[11px] leading-relaxed bg-[#F9FAFB] border border-[#ECECEF] rounded-xl p-3 text-[#111111] font-sans"
          >
            {quoteText}
          </pre>
          <div className="mt-3 text-[10px] text-[#6B7280] leading-relaxed">
            زر واتساب بيفتح محادثة العميل برسالة العرض جاهزة، والموظف بيدوس إرسال. الإرسال التلقائي من غير تدخل
            محتاج WhatsApp Business API على رقم الشركة (إعداد منفصل).
          </div>
        </div>
      </div>

      {selected && customerQuotes.length > 0 && (
        <div className={`${card} overflow-hidden mt-4`}>
          <div className="px-4 py-3 border-b border-[#ECECEF] text-xs font-bold text-[#111111]">
            عروض سابقة لـ {selected.fullName}
          </div>
          <ul className="divide-y divide-[#ECECEF]">
            {customerQuotes.map((quote) => (
              <li key={quote.id} className="px-4 py-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-[#111111]">
                    {quote.items.map((item) => item.product).join('، ') || 'عرض سعر'}
                  </div>
                  <div className="text-[10px] text-[#6B7280]">
                    {formatDateTime(quote.createdAt)} · {quote.total.toLocaleString('en-US')} جنيه
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const phone = normalizePhoneForWhatsApp(quote.phone || selected.primaryPhone || '');
                    if (!phone) {
                      setError('رقم تليفون العميل غير موجود.');
                      return;
                    }
                    const text = buildQuoteText({
                      customerName: quote.customerName,
                      items: quote.items,
                      discountPercent: quote.discountPercent,
                      notes: quote.notes,
                    });
                    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
                  }}
                  className="h-7 px-2 text-[10px] font-bold border border-[#ECECEF] rounded-lg text-[#374151] hover:bg-[#F6F7F9] cursor-pointer whitespace-nowrap"
                >
                  إعادة إرسال
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={`${card} overflow-hidden mt-4`}>
        <div className="px-4 py-3 border-b border-[#ECECEF] text-xs font-bold text-[#111111]">
          آخر العروض
        </div>
        {recent.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#6B7280]">لا توجد عروض محفوظة بعد.</div>
        ) : (
          <ul className="divide-y divide-[#ECECEF] max-h-64 overflow-auto">
            {recent.slice(0, 15).map((quote) => (
              <li key={quote.id} className="px-4 py-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-[#111111]">{quote.customerName}</div>
                  <div className="text-[10px] text-[#6B7280]">
                    {formatDateTime(quote.createdAt)} · {quote.byName}
                  </div>
                </div>
                <div className="text-xs font-extrabold text-[#111111]">
                  {quote.total.toLocaleString('en-US')} ج
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bell (follow-up reminders)                                          */
/* ------------------------------------------------------------------ */

const NOTIFIED_KEY = 'crm-notified-followups';

function readNotified(): string[] {
  try {
    const raw = window.localStorage.getItem(NOTIFIED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function FollowUpBell() {
  const { currentUser } = useAuth();
  const { navigateTo, notify } = useCRM();
  const [logs, setLogs] = useState<CallLogDoc[]>([]);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!currentUser) return undefined;
    return subscribeCallLogs(currentUser.id, false, setLogs, () => {});
  }, [currentUser?.id]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const due = useMemo(
    () => logs.filter((log) => !log.followUpDone && new Date(log.followUpAt).getTime() <= now),
    [logs, now]
  );

  useEffect(() => {
    if (!currentUser || due.length === 0) return;
    const notified = readNotified();
    const fresh = due.filter((log) => !notified.includes(log.id));
    if (fresh.length === 0) return;
    notify(
      fresh.length === 1
        ? `تنبيه متابعة: ${fresh[0].customerName} مستني مكالمة دلوقتي.`
        : `عندك ${fresh.length} متابعات مستحقة دلوقتي.`,
      'info'
    );
    try {
      window.localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...notified, ...fresh.map((f) => f.id)]));
    } catch {
      // ignore storage failures
    }
  }, [due, currentUser, notify]);

  if (!currentUser) return null;

  return (
    <button
      type="button"
      onClick={() => navigateTo('followups')}
      className="relative w-9 h-9 rounded-xl border border-[#ECECEF] hover:bg-[#F6F7F9] flex items-center justify-center cursor-pointer shrink-0"
      aria-label="تنبيهات المتابعة"
    >
      <Bell className="w-4 h-4 text-[#374151]" />
      {due.length > 0 && (
        <span className="absolute -top-1 -left-1 min-w-[16px] h-4 px-1 rounded-full bg-[#e02e3d] text-white text-[9px] font-bold flex items-center justify-center">
          {due.length}
        </span>
      )}
    </button>
  );
}

export { Users, ShieldCheck };
