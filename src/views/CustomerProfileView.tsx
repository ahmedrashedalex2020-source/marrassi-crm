import React, { useState } from 'react';
import {
  ArrowRight,
  Phone,
  MessageCircle,
  Plus,
  FileText,
  Sparkles,
  CheckCircle2,
  MapPin,
  Copy,
  Check,
  Edit3,
  Save,
  ArrowLeftRight,
} from 'lucide-react';
import {
  ActivityType,
  CustomerFollowUpSuggestion,
  CustomerType,
  LossReasonCode,
  PipelineStage,
  PriorityLevel,
  TaskType,
} from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { assignmentService } from '../services/assignmentService';
import { customerService } from '../services/customerService';
import { geminiService } from '../services/geminiService';
import { salesService } from '../services/salesService';
import { taskService } from '../services/taskService';
import {
  ALL_PIPELINE_STAGES,
  CUSTOMER_TYPE_LABELS,
  EGYPT_REGIONS,
  formatEgyptDate,
  formatEgyptDateTime,
  getTodayISO,
  LEAD_SOURCE_LABELS,
  LOSS_REASON_LABELS,
  PIPELINE_STAGE_META,
  PRIORITY_META,
  QUOTE_STATUS_META,
  TASK_STATUS_META,
  TASK_TYPE_LABELS,
  toTelUrl,
  toWhatsAppUrl,
} from '../utils/formatters';

type ProfileTab = 'basic' | 'activities' | 'quotes' | 'tasks' | 'changelog';

const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  created: 'إنشاء السجل',
  call: 'مكالمة هاتفية',
  visit: 'زيارة ميدانية',
  whatsapp: 'تواصل واتساب',
  note: 'ملاحظة',
  quote_sent: 'إصدار طلب عرض سعر',
  quote_updated: 'تحديث طلب عرض سعر',
  stage_change: 'تغيير مرحلة البيع',
  order_created: 'تعاقد وتحويل إلى Odoo',
  delivery: 'تسليم إلى Odoo',
  payment: 'مراجعة داخلية',
  reorder: 'تحديث حالة',
  assigned: 'توزيع / إعادة إسناد',
};

export function CustomerProfileView({ customerId }: { customerId: string }) {
  const { currentUser, canAssignCustomers } = useAuth();
  const { db, setDb, closeCustomerProfile, navigateTo, notify, runAutomationCheck } = useCRM();

  const [activeTab, setActiveTab] = useState<ProfileTab>('basic');
  const [quickActivityType, setQuickActivityType] = useState<ActivityType | null>(null);
  const [activityNotes, setActivityNotes] = useState('');
  const [activityOutcome, setActivityOutcome] = useState('');
  const [activityNextFollowUp, setActivityNextFollowUp] = useState('');

  const [showAddTask, setShowAddTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskType, setTaskType] = useState<TaskType>('call');
  const [taskDue, setTaskDue] = useState(getTodayISO());
  const [taskNotes, setTaskNotes] = useState('');

  const [pendingLostModal, setPendingLostModal] = useState(false);
  const [lossReason, setLossReason] = useState<LossReasonCode>('price_higher');
  const [lossDetails, setLossDetails] = useState('');

  const [aiSuggestion, setAiSuggestion] = useState<CustomerFollowUpSuggestion | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [copiedOdoo, setCopiedOdoo] = useState(false);
  const [showOdooModal, setShowOdooModal] = useState(false);
  const [odooNotes, setOdooNotes] = useState('');

  const [isEditingBasic, setIsEditingBasic] = useState(false);

  const customer = db.customers.find((c) => c.id === customerId);

  const [editForm, setEditForm] = useState(() => ({
    fullName: customer?.fullName ?? '',
    primaryPhone: customer?.primaryPhone ?? '',
    companyName: customer?.companyName ?? '',
    customerType: customer?.customerType ?? ('contractor' as CustomerType),
    region: customer?.region ?? 'الشيخ زايد',
    address: customer?.address ?? '',
    priority: customer?.priority ?? ('medium' as PriorityLevel),
    estimatedQuantity: String(customer?.estimatedQuantity ?? 0),
    notes: customer?.notes ?? '',
  }));

  if (!currentUser || !customer) {
    return (
      <div className="bg-surface border border-hairline rounded-md p-8 text-center">
        <p className="text-sm text-ink-secondary">تعذر العثور على ملف العميل.</p>
        <button
          type="button"
          onClick={closeCustomerProfile}
          className="mt-4 h-10 px-4 bg-brand text-white text-xs font-semibold rounded-md cursor-pointer"
        >
          العودة لقائمة العملاء
        </button>
      </div>
    );
  }

  const assignedRep = db.users.find((u) => u.id === customer.assignedRepId);
  const customerActivities = db.activities
    .filter((a) => a.customerId === customer.id)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const customerQuotes = db.quotes.filter((q) => q.customerId === customer.id);
  const customerTasks = db.tasks.filter((t) => t.customerId === customer.id);
  const isHandedToOdoo = customer.stage === 'handed_to_odoo';

  const waUrl = toWhatsAppUrl(
    customer.primaryPhone,
    `السلام عليكم أستاذ ${customer.fullName}، معكم فريق مبيعات مراسي بلس للمنتجات الأسمنتية.`
  );

  const handleStageSelect = (nextStage: PipelineStage) => {
    if (nextStage === customer.stage) return;
    if (nextStage === 'lost') {
      setPendingLostModal(true);
      return;
    }
    if (nextStage === 'handed_to_odoo') {
      setShowOdooModal(true);
      return;
    }
    const res = salesService.changeCustomerStage(
      { customerId: customer.id, newStage: nextStage },
      currentUser
    );
    if (res.error) {
      notify(res.error, 'error');
      return;
    }
    setDb(res.db);
    notify(`تم تحديث المرحلة إلى «${PIPELINE_STAGE_META[nextStage].label}».`);
  };

  const handleConfirmOdooHandover = (e: React.FormEvent) => {
    e.preventDefault();
    const res = salesService.handoverToOdoo(
      customer.id,
      currentUser,
      odooNotes.trim() || undefined
    );
    setDb(res.db);
    setShowOdooModal(false);
    setOdooNotes('');
    notify(
      `تم توثيق التعاقد وتحويل «${customer.companyName || customer.fullName}» إلى قائمة تسليم Odoo وإيقاف المتابعات المفتوحة.`
    );
  };

  const handleCopyOdooText = () => {
    const text = salesService.formatOdooHandoverCopyText(customer);
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedOdoo(true);
    notify('تم نسخ بيانات التسليم الجاهزة للإدخال في Odoo.');
    window.setTimeout(() => setCopiedOdoo(false), 2000);
  };

  const handleConfirmLost = (e: React.FormEvent) => {
    e.preventDefault();
    const res = salesService.changeCustomerStage(
      {
        customerId: customer.id,
        newStage: 'lost',
        lossReason,
        lossReasonDetails: lossDetails,
      },
      currentUser
    );
    if (res.error) {
      notify(res.error, 'error');
      return;
    }
    setDb(res.db);
    setPendingLostModal(false);
    setLossDetails('');
    notify('تم نقل الفرصة إلى الخاسرة (Lost) وتسجيل السبب في السجل الزمني.');
  };

  const handleLogActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickActivityType || !activityNotes.trim()) return;
    const nextDb = salesService.logActivity(
      {
        customerId: customer.id,
        type: quickActivityType,
        notes: activityNotes,
        outcome: activityOutcome,
        nextFollowUpAt: activityNextFollowUp || undefined,
      },
      currentUser
    );
    setDb(nextDb);
    setQuickActivityType(null);
    setActivityNotes('');
    setActivityOutcome('');
    setActivityNextFollowUp('');
    setActiveTab('activities');
    notify('تم تسجيل النشاط في السجل الزمني للعميل.');
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const res = taskService.createTask(
      {
        title: taskTitle,
        customerId: customer.id,
        type: taskType,
        assignedUserId: customer.assignedRepId ?? currentUser.id,
        dueDate: taskDue,
        priority: customer.priority,
        notes: taskNotes,
      },
      currentUser
    );
    setDb(res.db);
    setShowAddTask(false);
    setTaskTitle('');
    setTaskNotes('');
    setActiveTab('tasks');
    notify('تمت إضافة المهمة بنجاح.');
  };

  const handleSaveBasicEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = customerService.updateCustomer(
      customer.id,
      {
        fullName: editForm.fullName,
        primaryPhone: editForm.primaryPhone,
        companyName: editForm.companyName,
        customerType: editForm.customerType,
        region: editForm.region,
        address: editForm.address,
        priority: editForm.priority,
        estimatedQuantity: Number(editForm.estimatedQuantity) || 0,
        notes: editForm.notes,
      },
      currentUser
    );
    if (res.duplicate) {
      notify(`رقم الهاتف مستخدم مسبقاً لدى ${res.duplicate.fullName}.`, 'error');
      return;
    }
    setDb(res.db);
    setIsEditingBasic(false);
    notify('تم حفظ تعديلات العميل وتسجيلها في سجل التغييرات.');
  };

  const handleReassignRep = (newRepId: string) => {
    const nextDb = assignmentService.reassignCustomer(
      customer.id,
      newRepId === 'unassigned' ? null : newRepId,
      currentUser
    );
    setDb(nextDb);
    notify('تم تحديث المندوب المسؤول عن العميل.');
  };

  const handleGenerateAISuggestion = () => {
    const suggestion = geminiService.generateFollowUpSuggestion(db, customer);
    setAiSuggestion(suggestion);
  };

  const tabs: { id: ProfileTab; label: string; count?: number }[] = [
    { id: 'basic', label: 'البيانات الأساسية' },
    { id: 'activities', label: 'الأنشطة والتواصل', count: customerActivities.length },
    { id: 'quotes', label: 'طلبات عروض الأسعار', count: customerQuotes.length },
    { id: 'tasks', label: 'المهام', count: customerTasks.length },
    { id: 'changelog', label: 'سجل التغييرات', count: customer.changeLogs.length },
  ];

  return (
    <div className="space-y-5">
      {/* Back Breadcrumb */}
      <button
        type="button"
        onClick={closeCustomerProfile}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:text-brand cursor-pointer"
      >
        <ArrowRight className="w-4 h-4" />
        <span>العودة إلى قائمة العملاء</span>
      </button>

      {/* Top Profile Header Card */}
      <section className="bg-surface border border-hairline rounded-md p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
              <span className="font-mono">{customer.id}</span>
              <span>·</span>
              <span>{CUSTOMER_TYPE_LABELS[customer.customerType]}</span>
              <span>·</span>
              <span>{customer.region}</span>
              <span>·</span>
              <span className={`font-bold ${PIPELINE_STAGE_META[customer.stage].textColor}`}>
                {PIPELINE_STAGE_META[customer.stage].label}
              </span>
            </div>
            <h2 className="mt-1 text-xl sm:text-2xl font-bold text-ink">
              {customer.fullName}
            </h2>
            <p className="text-sm text-ink-secondary mt-0.5">
              {customer.companyName} ·{' '}
              <span dir="ltr" className="font-mono text-ink">
                {customer.primaryPhone}
              </span>
            </p>
            <div className="mt-1.5 text-xs text-ink-secondary">
              المندوب المسؤول:{' '}
              <strong className="text-ink">
                {assignedRep?.fullName ?? 'غير موزع'}
              </strong>
              {' · '}
              المصدر: {LEAD_SOURCE_LABELS[customer.source]}
            </div>
          </div>

          {/* Stage Selector + Rep Reassignment */}
          <div className="flex flex-wrap items-center gap-2">
            <div>
              <label className="block text-[11px] text-ink-secondary mb-1">تحديث المرحلة</label>
              <select
                value={customer.stage}
                onChange={(e) => handleStageSelect(e.target.value as PipelineStage)}
                className="h-10 px-3 text-xs font-semibold bg-elevated border border-hairline rounded-md text-ink cursor-pointer"
              >
                {ALL_PIPELINE_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {PIPELINE_STAGE_META[st].label}
                  </option>
                ))}
              </select>
            </div>

            {canAssignCustomers && (
              <div>
                <label className="block text-[11px] text-ink-secondary mb-1">إعادة إسناد المندوب</label>
                <select
                  value={customer.assignedRepId ?? 'unassigned'}
                  onChange={(e) => handleReassignRep(e.target.value)}
                  className="h-10 px-3 text-xs font-medium bg-elevated border border-hairline rounded-md text-ink cursor-pointer"
                >
                  <option value="unassigned">غير موزع</option>
                  {db.users
                    .filter((u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive)
                    .map((rep) => (
                      <option key={rep.id} value={rep.id}>
                        {rep.fullName}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Mobile-Friendly Quick Action Buttons */}
        <div className="pt-4 border-t border-hairline flex flex-wrap items-center gap-2">
          <a
            href={toTelUrl(customer.primaryPhone)}
            className="h-10 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5"
          >
            <Phone className="w-4 h-4" />
            <span>اتصال</span>
          </a>

          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noreferrer"
              className="h-10 px-4 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4" />
              <span>واتساب</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => setQuickActivityType('call')}
            className="h-10 px-3.5 bg-surface hover:bg-hover border border-hairline text-ink text-xs font-semibold rounded-md cursor-pointer"
          >
            تسجيل مكالمة
          </button>

          <button
            type="button"
            onClick={() => setQuickActivityType('visit')}
            className="h-10 px-3.5 bg-surface hover:bg-hover border border-hairline text-ink text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>تسجيل زيارة</span>
          </button>

          <button
            type="button"
            onClick={() => setQuickActivityType('note')}
            className="h-10 px-3.5 bg-surface hover:bg-hover border border-hairline text-ink text-xs font-semibold rounded-md cursor-pointer"
          >
            إضافة ملاحظة
          </button>

          <button
            type="button"
            onClick={() => setShowAddTask(true)}
            className="h-10 px-3.5 bg-surface hover:bg-hover border border-hairline text-ink text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة مهمة</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('quotes', { preselectedQuoteCustomerId: customer.id })}
            className="h-9 px-3.5 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>تجهيز عرض سعر احترافي</span>
          </button>

          {!isHandedToOdoo && (
            <button
              type="button"
              onClick={() => setShowOdooModal(true)}
              className="h-9 px-3.5 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>تم التعاقد - تحويل إلى Odoo</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleGenerateAISuggestion}
            className="h-9 px-3.5 bg-brand-soft hover:bg-brand-soft border border-brand-border text-brand text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-brand" />
            <span>اقترح الخطوة التالية بالذكاء الاصطناعي</span>
          </button>
        </div>

        {/* Read-only Odoo Handover Summary Card when already handed over */}
        {isHandedToOdoo && (
          <div className="p-4 rounded-md bg-status-ok-bg border border-status-ok-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs">
              <div className="font-bold text-status-ok-text flex items-center gap-1.5">
                <ArrowLeftRight className="w-4 h-4" />
                <span>تم التعاقد وتسليم بيانات العميل إلى Odoo (مراجعة فقط)</span>
              </div>
              <div className="text-status-ok-text">
                تاريخ التحويل:{' '}
                <strong className="font-mono">
                  {formatEgyptDateTime(
                    customer.odooHandover?.handedOverAt ?? customer.closedAt ?? customer.lastContactAt
                  )}
                </strong>
                {customer.odooHandover?.repName && (
                  <> · المندوب: {customer.odooHandover.repName}</>
                )}
              </div>
              {customer.odooHandover?.notes && (
                <div className="text-ink-secondary">ملاحظات التسليم: {customer.odooHandover.notes}</div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyOdooText}
                className="h-9 px-3.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedOdoo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedOdoo ? 'تم النسخ' : 'نسخ بيانات التسليم'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('odoo_handover')}
                className="h-9 px-3 rounded-lg bg-surface border border-status-ok-border text-status-ok-text text-xs font-semibold cursor-pointer"
              >
                قائمة تسليم Odoo
              </button>
            </div>
          </div>
        )}

        {/* AI Assistant Inline Panel */}
        {aiSuggestion && (
          <div className="p-4 bg-elevated border border-brand-border rounded-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-ink flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-brand" />
                <span>مساعد المندوب الذكي — توصية مبنية على سجل العميل</span>
              </div>
              <span className="text-[11px] text-ink-secondary">
                {formatEgyptDateTime(aiSuggestion.generatedAt)}
              </span>
            </div>
            <p className="text-[11px] text-brand bg-brand-soft border border-brand-border px-3 py-1.5 rounded-sm">
              {aiSuggestion.disclaimer}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="font-bold text-ink">الخطوة التالية المقترحة:</div>
                <p className="mt-1 text-ink-secondary leading-relaxed">{aiSuggestion.nextStep}</p>
              </div>
              <div>
                <div className="font-bold text-ink">نوع التواصل الأنسب:</div>
                <p className="mt-1 text-ink-secondary">{aiSuggestion.recommendedChannel}</p>
                <div className="font-bold text-ink mt-2">الاعتراض المحتمل:</div>
                <p className="mt-0.5 text-ink-secondary">{aiSuggestion.likelyObjection}</p>
              </div>
            </div>
            <div className="bg-surface border border-hairline rounded-sm p-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-ink">رسالة متابعة مقترحة (بدون وعود أسعار ثابتة):</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(aiSuggestion.suggestedMessage).catch(() => {});
                    setCopiedMsg(true);
                    window.setTimeout(() => setCopiedMsg(false), 1500);
                  }}
                  className="text-xs text-brand inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedMsg ? <Check className="w-3.5 h-3.5 text-status-ok-text" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedMsg ? 'تم النسخ' : 'نسخ'}</span>
                </button>
              </div>
              <p className="text-xs text-ink-secondary leading-relaxed">{aiSuggestion.suggestedMessage}</p>
            </div>
            <div className="text-xs">
              <div className="font-bold text-ink mb-1">النقاط التي يجب توضيحها للعميل:</div>
              <ul className="list-disc pr-4 space-y-0.5 text-ink-secondary">
                {aiSuggestion.keyPointsToClarify.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* Quick Activity Form Drawer */}
      {quickActivityType && (
        <form
          onSubmit={handleLogActivity}
          className="bg-surface border border-brand-border rounded-md p-4 space-y-3"
        >
          <div className="text-sm font-bold text-ink">
            {ACTIVITY_TYPE_LABELS[quickActivityType]} — {customer.fullName}
          </div>
          <textarea
            rows={2}
            required
            value={activityNotes}
            onChange={(e) => setActivityNotes(e.target.value)}
            placeholder="سجّل تفاصيل التواصل أو الملاحظة..."
            className="w-full px-3 py-2 text-sm border border-hairline rounded-md"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={activityOutcome}
              onChange={(e) => setActivityOutcome(e.target.value)}
              placeholder="نتيجة التواصل (مثال: طلب عرض سعر / لم يرد)"
              className="h-10 px-3 text-sm border border-hairline rounded-md"
            />
            <input
              type="date"
              value={activityNextFollowUp}
              onChange={(e) => setActivityNextFollowUp(e.target.value)}
              className="h-10 px-3 text-sm font-mono border border-hairline rounded-md"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuickActivityType(null)}
              className="h-9 px-3.5 bg-surface border border-hairline text-xs font-medium rounded-md cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="h-9 px-4 bg-brand text-white text-xs font-bold rounded-md cursor-pointer"
            >
              حفظ النشاط
            </button>
          </div>
        </form>
      )}

      {/* Quick Add Task Form */}
      {showAddTask && (
        <form
          onSubmit={handleCreateTask}
          className="bg-surface border border-brand-border rounded-md p-4 space-y-3"
        >
          <div className="text-sm font-bold text-ink">إضافة مهمة متابعة للعميل</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="عنوان المهمة..."
              className="sm:col-span-2 h-10 px-3 text-sm border border-hairline rounded-md"
            />
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as TaskType)}
              className="h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
            >
              {(Object.keys(TASK_TYPE_LABELS) as TaskType[]).map((t) => (
                <option key={t} value={t}>
                  {TASK_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="date"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
              className="h-10 px-3 text-sm font-mono border border-hairline rounded-md"
            />
            <input
              type="text"
              value={taskNotes}
              onChange={(e) => setTaskNotes(e.target.value)}
              placeholder="ملاحظات المهمة..."
              className="h-10 px-3 text-sm border border-hairline rounded-md"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddTask(false)}
              className="h-9 px-3.5 bg-surface border border-hairline text-xs rounded-md cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="h-9 px-4 bg-brand text-white text-xs font-bold rounded-md cursor-pointer"
            >
              حفظ المهمة
            </button>
          </div>
        </form>
      )}

      {/* 7 Profile Tabs */}
      <section className="bg-surface border border-hairline rounded-md overflow-hidden">
        <div className="px-4 pt-3 border-b border-hairline overflow-x-auto">
          <div className="flex items-center gap-1 min-w-max">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-brand-border text-ink'
                    : 'border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span className="mr-1.5 font-mono text-xs text-ink-secondary">({tab.count})</span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5">
          {/* TAB 1: Basic Info (Editable) */}
          {activeTab === 'basic' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-ink">بيانات العميل التفصيلية</h3>
                {!isEditingBasic && (
                  <button
                    type="button"
                    onClick={() => setIsEditingBasic(true)}
                    className="h-9 px-3 bg-elevated hover:bg-hover border border-hairline text-xs font-semibold text-ink rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>تعديل البيانات</span>
                  </button>
                )}
              </div>

              {isEditingBasic ? (
                <form onSubmit={handleSaveBasicEdit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">الاسم</label>
                      <input
                        type="text"
                        required
                        value={editForm.fullName}
                        onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                        className="w-full h-10 px-3 text-sm border border-hairline rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">الهاتف الأساسي</label>
                      <input
                        type="tel"
                        dir="ltr"
                        required
                        value={editForm.primaryPhone}
                        onChange={(e) => setEditForm({ ...editForm, primaryPhone: e.target.value })}
                        className="w-full h-10 px-3 text-sm font-mono text-left border border-hairline rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">الشركة</label>
                      <input
                        type="text"
                        value={editForm.companyName}
                        onChange={(e) => setEditForm({ ...editForm, companyName: e.target.value })}
                        className="w-full h-10 px-3 text-sm border border-hairline rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">المنطقة</label>
                      <select
                        value={editForm.region}
                        onChange={(e) => setEditForm({ ...editForm, region: e.target.value })}
                        className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
                      >
                        {EGYPT_REGIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">نوع العميل</label>
                      <select
                        value={editForm.customerType}
                        onChange={(e) =>
                          setEditForm({ ...editForm, customerType: e.target.value as CustomerType })
                        }
                        className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
                      >
                        {(Object.keys(CUSTOMER_TYPE_LABELS) as CustomerType[]).map((t) => (
                          <option key={t} value={t}>
                            {CUSTOMER_TYPE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">الأولوية</label>
                      <select
                        value={editForm.priority}
                        onChange={(e) =>
                          setEditForm({ ...editForm, priority: e.target.value as PriorityLevel })
                        }
                        className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
                      >
                        <option value="high">عالية</option>
                        <option value="medium">متوسطة</option>
                        <option value="low">منخفضة</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-ink mb-1">العنوان</label>
                      <input
                        type="text"
                        value={editForm.address}
                        onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                        className="w-full h-10 px-3 text-sm border border-hairline rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-ink mb-1">ملاحظات</label>
                      <textarea
                        rows={2}
                        value={editForm.notes}
                        onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-hairline rounded-md"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingBasic(false)}
                      className="h-9 px-3.5 bg-surface border border-hairline text-xs rounded-md cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      className="h-9 px-4 bg-brand text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>حفظ التعديلات</span>
                    </button>
                  </div>
                </form>
              ) : (
                <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-sm divide-y md:divide-y-0 divide-hairline">
                  <div className="py-2 flex justify-between border-b border-hairline">
                    <dt className="text-ink-secondary">المحافظة / المدينة / المنطقة</dt>
                    <dd className="font-medium text-ink">
                      {customer.governorate} · {customer.city} · {customer.region}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between border-b border-hairline">
                    <dt className="text-ink-secondary">العنوان التفصيلي</dt>
                    <dd className="font-medium text-ink">{customer.address}</dd>
                  </div>
                  <div className="py-2 flex justify-between border-b border-hairline">
                    <dt className="text-ink-secondary">المنتجات المطلوبة</dt>
                    <dd className="font-medium text-ink text-left">
                      {customer.requestedProducts
                        .map((pid) => db.products.find((p) => p.id === pid)?.name ?? pid)
                        .join(' · ')}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between border-b border-hairline">
                    <dt className="text-ink-secondary">الكمية التقديرية</dt>
                    <dd className="font-mono tabular-nums font-semibold text-ink">
                      {customer.estimatedQuantity} {customer.estimatedUnit}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between border-b border-hairline">
                    <dt className="text-ink-secondary">الأولوية</dt>
                    <dd className={PRIORITY_META[customer.priority].textColor}>
                      {PRIORITY_META[customer.priority].label}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between border-b border-hairline">
                    <dt className="text-ink-secondary">الحملة / الإعلان / Meta Lead ID</dt>
                    <dd className="text-xs text-ink text-left">
                      {customer.campaignName || '—'}
                      {customer.metaLeadId ? ` · ${customer.metaLeadId}` : ''}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between border-b border-hairline">
                    <dt className="text-ink-secondary">تاريخ الإنشاء / آخر تواصل</dt>
                    <dd className="text-xs text-ink">
                      {formatEgyptDate(customer.createdAt)} ·{' '}
                      {customer.lastContactAt ? formatEgyptDate(customer.lastContactAt) : 'لم يتم بعد'}
                    </dd>
                  </div>
                  <div className="py-2 md:col-span-2">
                    <dt className="text-ink-secondary mb-1">ملاحظات العميل</dt>
                    <dd className="text-ink leading-relaxed bg-elevated p-3 rounded-md border border-hairline">
                      {customer.notes || 'لا توجد ملاحظات مسجلة.'}
                    </dd>
                  </div>
                  {customer.stage === 'lost' && customer.lossReason && (
                    <div className="py-2 md:col-span-2">
                      <dt className="text-status-danger-text font-semibold mb-1">سبب خسارة الفرصة</dt>
                      <dd className="text-xs text-status-danger-text bg-status-danger-bg p-3 rounded-md border border-status-danger-border">
                        <strong>{LOSS_REASON_LABELS[customer.lossReason]}:</strong>{' '}
                        {customer.lossReasonDetails}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          )}

          {/* TAB 2: Chronological Activities Timeline */}
          {activeTab === 'activities' && (
            <div className="space-y-3">
              {customerActivities.map((act) => (
                <div
                  key={act.id}
                  className="p-3.5 bg-elevated border border-hairline rounded-md space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-ink">
                        {ACTIVITY_TYPE_LABELS[act.type]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-ink-secondary">{act.userName}</span>
                    </div>
                    <span className="text-ink-secondary">{formatEgyptDateTime(act.timestamp)}</span>
                  </div>
                  <p className="text-sm text-ink leading-relaxed">{act.notes}</p>
                  {(act.outcome || act.nextFollowUpAt) && (
                    <div className="text-xs text-ink-secondary flex flex-wrap gap-3 pt-1">
                      {act.outcome && (
                        <span>
                          النتيجة: <strong className="text-ink">{act.outcome}</strong>
                        </span>
                      )}
                      {act.nextFollowUpAt && (
                        <span>
                          المتابعة القادمة:{' '}
                          <strong className="font-mono text-brand">
                            {formatEgyptDate(act.nextFollowUpAt)}
                          </strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {customerActivities.length === 0 && (
                <p className="text-sm text-ink-secondary text-center py-8">
                  لا توجد أنشطة مسجلة لهذا العميل حتى الآن.
                </p>
              )}
            </div>
          )}

          {/* TAB 3: Quotes */}
          {activeTab === 'quotes' && (
            <div className="space-y-3">
              {customerQuotes.map((q) => (
                <div
                  key={q.id}
                  className="p-4 bg-elevated border border-hairline rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-ink">{q.quoteNumber}</span>
                      <span>·</span>
                      <span className={QUOTE_STATUS_META[q.status].textColor}>
                        {QUOTE_STATUS_META[q.status].label}
                      </span>
                    </div>
                    <div className="text-xs text-ink-secondary mt-1">
                      الإصدار: {formatEgyptDate(q.issueDate)} · صالح حتى: {q.validUntil} ·{' '}
                      {q.items.length} بنود
                    </div>
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-ink">
                      طلب عرض سعر — بدون سعر منشور
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateTo('quotes')}
                      className="text-xs font-semibold text-brand hover:text-brand mt-0.5 cursor-pointer"
                    >
                      إدارة وطباعة الطلب
                    </button>
                  </div>
                </div>
              ))}
              {customerQuotes.length === 0 && (
                <div className="text-center py-8">
                  <p className="text-sm text-ink-secondary">لم تصدر طلبات عروض أسعار لهذا العميل بعد.</p>
                  <button
                    type="button"
                    onClick={() => navigateTo('quotes', { preselectedQuoteCustomerId: customer.id })}
                    className="mt-3 h-9 px-4 bg-brand text-white text-xs font-bold rounded-md cursor-pointer"
                  >
                    تجهيز عرض سعر احترافي
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: Customer Tasks */}
          {activeTab === 'tasks' && (
            <div className="space-y-3">
              {customerTasks.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 bg-elevated border border-hairline rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className={TASK_STATUS_META[t.status].textColor}>
                        {TASK_STATUS_META[t.status].label}
                      </span>
                      <span>·</span>
                      <span className="text-ink-secondary">{TASK_TYPE_LABELS[t.type]}</span>
                      <span>·</span>
                      <span className="font-mono text-ink-secondary">{t.dueDate}</span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-ink">{t.title}</div>
                    {t.automationReason && (
                      <div className="mt-0.5 text-[11px] text-brand">{t.automationReason}</div>
                    )}
                  </div>
                  {t.status !== 'completed' && t.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextDb = taskService.completeTask(
                          t.id,
                          'تم التنفيذ من ملف العميل',
                          currentUser
                        );
                        setDb(nextDb);
                        runAutomationCheck(true);
                        notify('تم إغلاق المهمة بنجاح.');
                      }}
                      className="h-9 px-3 bg-[#16A34A] text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>إغلاق كمكتملة</span>
                    </button>
                  )}
                </div>
              ))}
              {customerTasks.length === 0 && (
                <p className="text-sm text-ink-secondary text-center py-8">
                  لا توجد مهام مرتبطة بهذا العميل.
                </p>
              )}
            </div>
          )}

          {/* TAB 7: Change Log */}
          {activeTab === 'changelog' && (
            <div className="divide-y divide-hairline text-xs">
              {customer.changeLogs.map((log) => (
                <div key={log.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-ink">{log.field}:</span>{' '}
                    <span className="text-ink-secondary">{log.oldValue}</span> ←{' '}
                    <span className="text-ink font-medium">{log.newValue}</span>
                  </div>
                  <div className="text-ink-secondary">
                    {log.userName} · {formatEgyptDateTime(log.timestamp)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Mandatory Loss Reason Modal */}
      {pendingLostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/65" onClick={() => setPendingLostModal(false)} />
          <form
            onSubmit={handleConfirmLost}
            className="relative z-10 w-full max-w-md bg-surface border border-hairline rounded-md p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-status-danger-text">
              إغلاق الفرصة كخاسرة (Lost) — سبب إلزامي
            </h3>
            <p className="text-xs text-ink-secondary">
              لا يمكن نقل العميل إلى الفرص الخاسرة بدون اختيار سبب الخسارة وكتابة توضيح للاستفادة منه في تحليلات المبيعات.
            </p>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">سبب الخسارة *</label>
              <select
                value={lossReason}
                onChange={(e) => setLossReason(e.target.value as LossReasonCode)}
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
              >
                {(Object.keys(LOSS_REASON_LABELS) as LossReasonCode[]).map((code) => (
                  <option key={code} value={code}>
                    {LOSS_REASON_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                شرح تفصيلي لسبب الخسارة *
              </label>
              <textarea
                rows={3}
                required
                minLength={4}
                value={lossDetails}
                onChange={(e) => setLossDetails(e.target.value)}
                placeholder="اذكر تفاصيل المنافس أو الاعتراض السعري أو سبب التأجيل..."
                className="w-full px-3 py-2 text-sm border border-hairline rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingLostModal(false)}
                className="h-9 px-3.5 bg-surface border border-hairline text-xs rounded-md cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md cursor-pointer"
              >
                تأكيد إغلاق الفرصة كخاسرة
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Handover to Odoo Confirmation Modal */}
      {showOdooModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/65" onClick={() => setShowOdooModal(false)} />
          <form
            onSubmit={handleConfirmOdooHandover}
            className="relative z-10 w-full max-w-md bg-surface border border-hairline rounded-md p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center gap-2 text-status-ok-text">
              <ArrowLeftRight className="w-4 h-4" />
              <h3 className="text-sm font-bold">تم التعاقد — تحويل العميل إلى Odoo</h3>
            </div>
            <p className="text-xs text-ink-secondary leading-relaxed">
              سيتم إغلاق هذا العميل كـ «تم التعاقد (تسليم إلى Odoo)»، وإيقاف كافة المهام وتسلسلات المتابعة المفتوحة وإخراجه من قوائم المتابعة اليومية. يُجهَّز السجل للنسخ والإدخال في Odoo (لا يوجد ربط API مباشر حالياً).
            </p>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                ملاحظات التسليم لإدارة Odoo (اختياري — بدون أي أسعار)
              </label>
              <textarea
                rows={3}
                value={odooNotes}
                onChange={(e) => setOdooNotes(e.target.value)}
                placeholder="مثال: تم الاتفاق على الأصناف والكميات والموقع وجاهز لفتح ملف العميل في Odoo..."
                className="w-full px-3 py-2 text-xs border border-hairline rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowOdooModal(false)}
                className="h-9 px-3.5 bg-surface border border-hairline text-xs rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="h-9 px-4 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                تأكيد التعاقد والتحويل إلى Odoo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
