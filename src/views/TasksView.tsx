import React, { useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Bot,
  X,
} from 'lucide-react';
import { PriorityLevel, Task, TaskType } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { taskService } from '../services/taskService';
import { customerService } from '../services/customerService';
import {
  formatEgyptDate,
  formatEgyptDateTime,
  getTodayISO,
  PRIORITY_META,
  TASK_STATUS_META,
  TASK_TYPE_LABELS,
} from '../utils/formatters';

interface TasksViewProps {
  onOpenCustomer: (customerId: string) => void;
}

export function TasksView({ onOpenCustomer }: TasksViewProps) {
  const { currentUser, canAssignCustomers } = useAuth();
  const { db, setDatabase, runAutomationCheck, notify } = useCRM();

  const [tab, setTab] = useState<'today' | 'overdue' | 'upcoming' | 'completed' | 'all'>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [completingTask, setCompletingTask] = useState<Task | null>(null);
  const [outcomeText, setOutcomeText] = useState('');

  // Create form state
  const [title, setTitle] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [type, setType] = useState<TaskType>('call');
  const [assignedUserId, setAssignedUserId] = useState('');
  const [dueDate, setDueDate] = useState(getTodayISO());
  const [priority, setPriority] = useState<PriorityLevel>('high');
  const [notes, setNotes] = useState('');

  const accessibleTasks = useMemo(() => {
    if (!currentUser) return [];
    return taskService.getAccessibleTasks(db, currentUser);
  }, [db, currentUser]);

  const accessibleCustomers = useMemo(() => {
    if (!currentUser) return [];
    return customerService.getAccessibleCustomers(db, currentUser);
  }, [db, currentUser]);

  if (!currentUser) return null;

  const today = getTodayISO();
  const customerMap = new Map(db.customers.map((c) => [c.id, c]));
  const userMap = new Map(db.users.map((u) => [u.id, u.fullName]));

  const counts = {
    today: accessibleTasks.filter(
      (t) =>
        t.status !== 'completed' &&
        t.status !== 'cancelled' &&
        t.dueDate.slice(0, 10) === today
    ).length,
    overdue: accessibleTasks.filter((t) => taskService.computeEffectiveStatus(t) === 'overdue')
      .length,
    upcoming: accessibleTasks.filter(
      (t) =>
        t.status !== 'completed' &&
        t.status !== 'cancelled' &&
        t.dueDate.slice(0, 10) > today
    ).length,
    completed: accessibleTasks.filter((t) => t.status === 'completed').length,
    all: accessibleTasks.length,
  };

  const filteredTasks = accessibleTasks
    .filter((t) => {
      const eff = taskService.computeEffectiveStatus(t);
      if (tab === 'today')
        return t.status !== 'completed' && t.status !== 'cancelled' && t.dueDate.slice(0, 10) === today;
      if (tab === 'overdue') return eff === 'overdue';
      if (tab === 'upcoming')
        return t.status !== 'completed' && t.status !== 'cancelled' && t.dueDate.slice(0, 10) > today;
      if (tab === 'completed') return t.status === 'completed';
      return true;
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const openCreate = () => {
    setTitle('');
    setCustomerId(accessibleCustomers[0]?.id ?? '');
    setAssignedUserId(currentUser.id);
    setDueDate(today);
    setNotes('');
    setCreateOpen(true);
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !customerId) return;
    const res = taskService.createTask(
      {
        title,
        customerId,
        type,
        assignedUserId: canAssignCustomers ? assignedUserId || currentUser.id : currentUser.id,
        dueDate,
        priority,
        notes,
      },
      currentUser
    );
    setDatabase(res.db);
    setCreateOpen(false);
    notify('تم إنشاء المهمة بنجاح.', 'success');
  };

  const handleCompleteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingTask) return;
    const nextDb = taskService.completeTask(
      completingTask.id,
      outcomeText || 'تم التنفيذ',
      currentUser
    );
    setDatabase(nextDb);
    setCompletingTask(null);
    setOutcomeText('');
    notify('تم إغلاق المهمة وتسجيل النتيجة في سجل العميل.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ink">
            مركز المتابعات والمهام والأتمتة
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            تنبيهات داخل التطبيق (محلية — ليست Push Notifications حقيقية) مع 5 قواعد أتمتة تمنع التكرار
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => runAutomationCheck(false)}
            className="h-9 px-3.5 bg-surface hover:bg-hover border border-hairline text-ink text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-brand" />
            <span>تشغيل فحص القواعد الآن</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة مهمة</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="bg-surface rounded-lg border border-hairline p-3 overflow-x-auto">
        <div className="inline-flex items-center gap-1 p-1 bg-elevated rounded-md min-w-max">
          {(
            [
              { id: 'today', label: `مهام اليوم (${counts.today})` },
              { id: 'overdue', label: `متأخرة (${counts.overdue})` },
              { id: 'upcoming', label: `قادمة (${counts.upcoming})` },
              { id: 'completed', label: `مكتملة (${counts.completed})` },
              { id: 'all', label: `الكل (${counts.all})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer whitespace-nowrap ${
                tab === t.id ? 'bg-surface text-brand shadow-2xs' : 'text-ink-secondary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Layout: Tasks List + Local Automation Rules Log */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-8 space-y-3">
          {filteredTasks.map((task) => {
            const effStatus = taskService.computeEffectiveStatus(task);
            const cust = customerMap.get(task.customerId);
            return (
              <div
                key={task.id}
                className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-ink">{task.title}</span>
                    <span className={`text-xs ${TASK_STATUS_META[effStatus].textColor}`}>
                      · {TASK_STATUS_META[effStatus].label}
                    </span>
                  </div>

                  <div className="text-xs text-ink-secondary flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenCustomer(task.customerId)}
                      className="font-bold text-brand hover:underline cursor-pointer"
                    >
                      {cust?.companyName ?? task.customerId}
                    </button>
                    <span>·</span>
                    <span>{TASK_TYPE_LABELS[task.type]}</span>
                    <span>·</span>
                    <span>المسؤول: {userMap.get(task.assignedUserId) ?? '—'}</span>
                    <span>·</span>
                    <span className={PRIORITY_META[task.priority].textColor}>
                      أولوية {PRIORITY_META[task.priority].label}
                    </span>
                  </div>

                  <div className="text-[11px] text-ink-secondary flex items-center gap-1.5">
                    {effStatus === 'overdue' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-status-danger-text" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-brand" />
                    )}
                    <span>موعد التنفيذ: {formatEgyptDate(task.dueDate)}</span>
                    {task.outcome && <span>· النتيجة: {task.outcome}</span>}
                  </div>

                  {task.automationReason && (
                    <div className="mt-1 text-[11px] text-ink bg-brand-soft px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5">
                      <Bot className="w-3.5 h-3.5 text-brand shrink-0" />
                      <span>أتمتة محلية: {task.automationReason}</span>
                    </div>
                  )}
                </div>

                {task.status !== 'completed' && task.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCompletingTask(task);
                      setOutcomeText('');
                    }}
                    className="h-9 px-3.5 bg-status-ok-bg hover:bg-status-ok-bg text-status-ok-text border border-status-ok-border text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-center"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>إغلاق وتسجيل نتيجة</span>
                  </button>
                )}
              </div>
            );
          })}

          {filteredTasks.length === 0 && (
            <div className="bg-surface rounded-lg border border-hairline p-12 text-center text-xs text-ink-secondary">
              لا توجد مهام في هذا التبويب حالياً.
            </div>
          )}
        </section>

        {/* Local Automation Rules Summary Panel */}
        <aside className="xl:col-span-4 bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-brand" />
            <h2 className="text-sm font-extrabold text-ink">
              قواعد الأتمتة المحلية النشطة (5)
            </h2>
          </div>

          <ul className="space-y-2 text-xs text-ink-secondary">
            <li className="p-2.5 rounded-md bg-elevated">
              1. عرض سعر صادر لأكثر من <strong>48 ساعة</strong> بلا رد ← مهمة متابعة.
            </li>
            <li className="p-2.5 rounded-md bg-elevated">
              2. عميل نشط بلا تواصل منذ <strong>14 يوماً</strong> ← مهمة إعادة تواصل.
            </li>
            <li className="p-2.5 rounded-md bg-elevated">
              3. وصول تاريخ استحقاق دفعة أو تأخرها ← مهمة تحصيل.
            </li>
            <li className="p-2.5 rounded-md bg-elevated">
              4. انتهاء صلاحية عرض سعر ← تنبيه مراجعة وتجديد.
            </li>
            <li className="p-2.5 rounded-md bg-elevated">
              5. اقتراب موعد توريد خلال 48 ساعة ← مهمة متابعة تسليم.
            </li>
          </ul>

          <div className="pt-3 border-t border-hairline">
            <div className="text-xs font-bold text-ink mb-2">آخر فحوصات القواعد:</div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {db.automationLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="text-[11px] text-ink-secondary p-2 rounded-lg bg-elevated">
                  <div className="font-semibold text-ink">{log.summary}</div>
                  <div className="mt-0.5">{formatEgyptDateTime(log.timestamp)}</div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Create Task Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="إغلاق"
            onClick={() => setCreateOpen(false)}
            className="fixed inset-0 bg-black/65"
          />
          <div className="relative z-10 w-full max-w-lg bg-surface rounded-lg border border-hairline shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-ink">إنشاء مهمة جديدة</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1.5 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTask} className="space-y-3">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="عنوان المهمة *"
                className="w-full h-10 px-3 text-sm bg-elevated border border-hairline rounded-md"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="h-10 px-3 text-xs bg-elevated border border-hairline rounded-md"
                >
                  {accessibleCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName}
                    </option>
                  ))}
                </select>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as TaskType)}
                  className="h-10 px-3 text-xs bg-elevated border border-hairline rounded-md"
                >
                  {(Object.keys(TASK_TYPE_LABELS) as TaskType[]).map((t) => (
                    <option key={t} value={t}>
                      {TASK_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-10 px-3 text-xs font-mono bg-elevated border border-hairline rounded-md"
                />
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                  className="h-10 px-3 text-xs bg-elevated border border-hairline rounded-md"
                >
                  <option value="high">أولوية عالية</option>
                  <option value="medium">أولوية متوسطة</option>
                  <option value="low">أولوية منخفضة</option>
                </select>
              </div>
              {canAssignCustomers && (
                <select
                  value={assignedUserId}
                  onChange={(e) => setAssignedUserId(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-elevated border border-hairline rounded-md"
                >
                  {db.users
                    .filter((u) => u.isActive)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        تعيين لـ: {u.fullName}
                      </option>
                    ))}
                </select>
              )}
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات إضافية..."
                className="w-full px-3 py-2 text-xs bg-elevated border border-hairline rounded-md resize-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="h-9 px-4 bg-surface border border-hairline text-xs font-semibold rounded-md cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 bg-brand text-white text-xs font-bold rounded-md cursor-pointer"
                >
                  حفظ المهمة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Complete Task Modal */}
      {completingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="إغلاق"
            onClick={() => setCompletingTask(null)}
            className="fixed inset-0 bg-black/65"
          />
          <div className="relative z-10 w-full max-w-md bg-surface rounded-lg border border-hairline shadow-2xl p-6 space-y-4">
            <h3 className="text-sm font-extrabold text-ink">إغلاق المهمة وتسجيل النتيجة</h3>
            <p className="text-xs text-ink-secondary">{completingTask.title}</p>
            <form onSubmit={handleCompleteSubmit} className="space-y-3">
              <textarea
                rows={3}
                required
                value={outcomeText}
                onChange={(e) => setOutcomeText(e.target.value)}
                placeholder="سجّل نتيجة المتابعة (مثال: تم التواصل مع العميل وطلب تحديث عرض السعر)..."
                className="w-full px-3 py-2 text-sm bg-elevated border border-hairline rounded-md resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCompletingTask(null)}
                  className="h-9 px-4 bg-surface border border-hairline text-xs font-semibold rounded-md cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 bg-[#16A34A] text-white text-xs font-bold rounded-md cursor-pointer"
                >
                  إغلاق المهمة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
