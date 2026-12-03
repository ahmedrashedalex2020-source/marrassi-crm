import React, { useMemo, useState } from 'react';
import {
  Plus,
  X,
  UserPlus,
  Phone,
  MapPin,
  StickyNote,
  CheckSquare,
  FileText,
  MessageCircle,
} from 'lucide-react';
import { Activity, PipelineStage, Task } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { customerService } from '../services/customerService';
import { storageService } from '../services/storageService';
import {
  ALL_PIPELINE_STAGES,
  generateUUID,
  PIPELINE_STAGE_META,
  toTelUrl,
  toWhatsAppUrl,
} from '../utils/formatters';

type QuickModalMode = null | 'call' | 'note' | 'task';

interface MobileQuickActionFabProps {
  onQuickAddCustomer: () => void;
}

export function MobileQuickActionFab({ onQuickAddCustomer }: MobileQuickActionFabProps) {
  const { currentUser } = useAuth();
  const { db, setDatabase, navigateTo, notify } = useCRM();

  const [menuOpen, setMenuOpen] = useState(false);
  const [modalMode, setModalMode] = useState<QuickModalMode>(null);

  const [customerId, setCustomerId] = useState('');
  const [notes, setNotes] = useState('');
  const [callOutcome, setCallOutcome] = useState('مهتم ويطلب متابعة');
  const [newStage, setNewStage] = useState<PipelineStage | 'keep'>('keep');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  );

  const accessibleCustomers = useMemo(() => {
    if (!currentUser) return [];
    return customerService
      .getAccessibleCustomers(db, currentUser)
      .filter((c) => c.stage !== 'lost')
      .slice(0, 40);
  }, [db, currentUser]);

  if (!currentUser) return null;

  const selectedCustomer = accessibleCustomers.find((c) => c.id === customerId) ?? accessibleCustomers[0];

  const openQuickModal = (mode: Exclude<QuickModalMode, null>) => {
    setMenuOpen(false);
    setCustomerId(accessibleCustomers[0]?.id ?? '');
    setNotes('');
    setNewStage('keep');
    setTaskTitle('');
    setModalMode(mode);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = selectedCustomer;
    if (!target) {
      notify('لا يوجد عملاء متاحون لتسجيل الإجراء.', 'error');
      return;
    }

    const now = new Date().toISOString();

    if (modalMode === 'call' || modalMode === 'note') {
      const cleaned = notes.trim();
      if (cleaned.length < 4) {
        notify('يرجى كتابة ملخص واضح للمكالمة أو الملاحظة.', 'error');
        return;
      }

      const activity: Activity = {
        id: generateUUID(),
        customerId: target.id,
        type: modalMode === 'call' ? 'call' : 'note',
        timestamp: now,
        userId: currentUser.id,
        userName: currentUser.fullName,
        notes: cleaned,
        outcome: modalMode === 'call' ? callOutcome : undefined,
        isDemo: true,
      };

      const nextDb = storageService.updateDatabase((state) => ({
        ...state,
        activities: [activity, ...state.activities],
        customers: state.customers.map((c) => {
          if (c.id !== target.id) return c;
          const stageUpdated = newStage !== 'keep' ? newStage : c.stage;
          return {
            ...c,
            stage: stageUpdated,
            lastContactAt: now,
            firstContactedAt: c.firstContactedAt ?? now,
            notes: modalMode === 'note' ? `${c.notes ? `${c.notes}\n` : ''}${cleaned}` : c.notes,
          };
        }),
      }));
      setDatabase(nextDb);
      setModalMode(null);
      notify(
        modalMode === 'call'
          ? `تم تسجيل المكالمة مع ${target.companyName} بنجاح.`
          : `تمت إضافة الملاحظة لملف ${target.companyName}.`,
        'success'
      );
      return;
    }

    if (modalMode === 'task') {
      const title = taskTitle.trim() || `متابعة ${target.companyName}`;
      const task: Task = {
        id: generateUUID(),
        title,
        customerId: target.id,
        type: 'call',
        assignedUserId: currentUser.id,
        createdAt: now,
        dueDate: new Date(`${taskDueDate}T10:00:00`).toISOString(),
        priority: target.priority,
        status: 'new',
        notes: notes.trim() || 'مهمة متابعة سريعة.',
        isDemo: true,
      };
      const nextDb = storageService.updateDatabase((state) => ({
        ...state,
        tasks: [task, ...state.tasks],
        customers: state.customers.map((c) =>
          c.id === target.id ? { ...c, nextFollowUpAt: task.dueDate } : c
        ),
      }));
      setDatabase(nextDb);
      setModalMode(null);
      notify(`تم إنشاء المهمة وتحديث موعد المتابعة لـ ${target.companyName}.`, 'success');
    }
  };

  const quickActions = [
    {
      id: 'add_customer',
      label: 'إضافة عميل',
      icon: UserPlus,
      onClick: () => {
        setMenuOpen(false);
        onQuickAddCustomer();
      },
    },
    {
      id: 'log_call',
      label: 'تسجيل مكالمة',
      icon: Phone,
      onClick: () => openQuickModal('call'),
    },
    {
      id: 'log_visit',
      label: 'تسجيل زيارة',
      icon: MapPin,
      onClick: () => {
        setMenuOpen(false);
        navigateTo('field_sales');
      },
    },
    {
      id: 'add_note',
      label: 'إضافة ملاحظة',
      icon: StickyNote,
      onClick: () => openQuickModal('note'),
    },
    {
      id: 'create_task',
      label: 'إنشاء مهمة',
      icon: CheckSquare,
      onClick: () => openQuickModal('task'),
    },
    {
      id: 'create_quote',
      label: 'إنشاء طلب عرض سعر',
      icon: FileText,
      onClick: () => {
        setMenuOpen(false);
        navigateTo('quotes', {
          preselectedQuoteCustomerId: accessibleCustomers[0]?.id ?? null,
        });
      },
    },
  ];

  const waLink = selectedCustomer ? toWhatsAppUrl(selectedCustomer.primaryPhone) : null;

  return (
    <>
      {/* Floating Quick Action Menu */}
      <div className="fixed bottom-20 left-4 lg:bottom-6 lg:left-6 z-40 flex flex-col items-end gap-2 no-print">
        {menuOpen && (
          <div className="bg-elevated border border-hairline rounded-lg shadow-xl p-2 w-56 space-y-1">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={act.onClick}
                  className="w-full px-3 py-2.5 text-right rounded-md text-xs font-semibold text-ink hover:bg-brand-soft hover:text-brand flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <Icon className="w-4 h-4 text-brand shrink-0" />
                  <span>{act.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="إجراء سريع"
          aria-expanded={menuOpen}
          className="w-12 h-12 rounded-lg bg-brand hover:bg-brand-hover text-white shadow-lg flex items-center justify-center transition-colors cursor-pointer"
        >
          {menuOpen ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
        </button>
      </div>

      {/* Fast Inline Action Modal (Call / Note / Task + Direct Call & WhatsApp Links) */}
      {modalMode && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSubmit}
            className="bg-surface rounded-lg border border-hairline shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
              <h3 className="text-sm font-display font-extrabold text-ink">
                {modalMode === 'call'
                  ? 'تسجيل مكالمة سريعة'
                  : modalMode === 'note'
                    ? 'إضافة ملاحظة سريعة'
                    : 'إنشاء مهمة متابعة'}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label="إغلاق"
                className="p-1.5 text-ink-secondary hover:text-ink rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-ink mb-1">العميل</label>
                <select
                  value={selectedCustomer?.id ?? ''}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full h-9 px-3 bg-elevated text-ink border border-hairline rounded-md focus:border-brand focus:outline-none"
                >
                  {accessibleCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName} — {c.fullName}
                    </option>
                  ))}
                </select>

                {selectedCustomer && (
                  <div className="mt-2 flex items-center gap-2">
                    <a
                      href={toTelUrl(selectedCustomer.primaryPhone)}
                      className="h-8 px-3 rounded-md bg-elevated border border-hairline text-ink font-semibold inline-flex items-center gap-1.5 hover:border-brand hover:text-brand transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5 text-brand" />
                      <span>اتصال سريع</span>
                    </a>
                    {waLink && (
                      <a
                        href={waLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-3 rounded-md bg-whatsapp hover:bg-whatsapp-hover text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>واتساب</span>
                      </a>
                    )}
                  </div>
                )}
              </div>

              {modalMode === 'call' && (
                <>
                  <div>
                    <label className="block font-semibold text-ink mb-1">نتيجة المكالمة</label>
                    <select
                      value={callOutcome}
                      onChange={(e) => setCallOutcome(e.target.value)}
                      className="w-full h-9 px-3 bg-elevated text-ink border border-hairline rounded-md focus:border-brand focus:outline-none"
                    >
                      <option value="مهتم ويطلب متابعة">مهتم ويطلب متابعة</option>
                      <option value="طلب عرض سعر">طلب عرض سعر</option>
                      <option value="لا يرد — إعادة المحاولة">لا يرد — إعادة المحاولة</option>
                      <option value="تحديد موعد زيارة ميدانية">تحديد موعد زيارة ميدانية</option>
                      <option value="تأكيد التعاقد وتسليم إلى Odoo">تأكيد التعاقد وتسليم إلى Odoo</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-ink mb-1">
                      تحديث مرحلة البيع (اختياري)
                    </label>
                    <select
                      value={newStage}
                      onChange={(e) => setNewStage(e.target.value as PipelineStage | 'keep')}
                      className="w-full h-9 px-3 bg-elevated text-ink border border-hairline rounded-md focus:border-brand focus:outline-none"
                    >
                      <option value="keep">الإبقاء على المرحلة الحالية</option>
                      {ALL_PIPELINE_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {PIPELINE_STAGE_META[st].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {modalMode === 'task' && (
                <>
                  <div>
                    <label className="block font-semibold text-ink mb-1">عنوان المهمة</label>
                    <input
                      type="text"
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="مثال: متابعة طلب عرض السعر وتأكيد الكمية"
                      className="w-full h-9 px-3 bg-elevated text-ink placeholder:text-ink-muted border border-hairline rounded-md focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-ink mb-1">تاريخ الاستحقاق</label>
                    <input
                      type="date"
                      value={taskDueDate}
                      onChange={(e) => setTaskDueDate(e.target.value)}
                      className="w-full h-9 px-3 font-mono bg-elevated text-ink border border-hairline rounded-md focus:border-brand focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block font-semibold text-ink mb-1">
                  {modalMode === 'task' ? 'تفاصيل إضافية' : 'الملخص والملاحظات (بدون أسعار)'}
                </label>
                <textarea
                  rows={3}
                  required={modalMode !== 'task'}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="سجل تفاصيل التواصل أو الخطوة التالية بوضوح..."
                  className="w-full p-2.5 bg-elevated text-ink placeholder:text-ink-muted border border-hairline rounded-md focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-hairline bg-elevated flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="h-8 px-3.5 text-xs font-medium text-ink-secondary hover:text-ink border border-hairline rounded-md cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="h-8 px-4 text-xs font-bold text-white bg-brand hover:bg-brand-hover rounded-md cursor-pointer"
              >
                حفظ
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
