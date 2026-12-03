import React, { useMemo, useState } from 'react';
import {
  GitBranch,
  ShieldAlert,
  Play,
  CheckCircle2,
  StopCircle,
  Plus,
  Settings2,
  Clock,
  Phone,
  MessageSquare,
  MapPin,
  FileText,
  ClipboardCheck,
  AlertTriangle,
  RotateCcw,
  ArrowUpLeft,
} from 'lucide-react';
import {
  FollowUpEnrollmentStatus,
  FollowUpSequenceConfig,
  FollowUpSequenceType,
  FollowUpStepChannel,
} from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { customerService } from '../services/customerService';
import {
  ENROLLMENT_STATUS_META,
  EvaluatedEnrollment,
  followUpSequenceService,
  SEQUENCE_TYPE_LABELS,
} from '../services/followUpSequenceService';
import { PIPELINE_STAGE_META } from '../utils/formatters';

const CHANNEL_META: Record<
  FollowUpStepChannel,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  call: { label: 'مكالمة مقترحة', icon: Phone },
  whatsapp_draft: { label: 'رسالة واتساب (بموافقة)', icon: MessageSquare },
  visit: { label: 'زيارة ميدانية مقترحة', icon: MapPin },
  review_quote: { label: 'متابعة طلب عرض سعر', icon: FileText },
  internal_review: { label: 'مراجعة داخلية / إغلاق', icon: ClipboardCheck },
};

const TRIGGER_LABELS: Record<
  FollowUpSequenceConfig['steps'][number]['triggerRelativeTo'],
  string
> = {
  enrollment: 'بعد بدء التسلسل بـ',
  quote_issue: 'بعد إصدار طلب العرض بـ',
  quote_expiry_before: 'قبل انتهاء صلاحية الطلب بـ',
  quote_expiry_after: 'بعد انتهاء صلاحية الطلب بـ',
};

export function FollowUpPlannerView() {
  const { currentUser } = useAuth();
  const { db, setDatabase, notify, openCustomerProfile } = useCRM();

  const [activeTab, setActiveTab] = useState<'enrollments' | 'enroll' | 'settings'>('enrollments');
  const [seqTypeFilter, setSeqTypeFilter] = useState<FollowUpSequenceType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'stopped'>('active');

  // Enroll form state
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [selectedSequenceType, setSelectedSequenceType] =
    useState<FollowUpSequenceType>('new_lead');
  const [selectedQuoteId, setSelectedQuoteId] = useState<string>('');
  const [whatsappConsent, setWhatsappConsent] = useState<boolean>(false);
  const [createFirstTask, setCreateFirstTask] = useState<boolean>(true);

  const accessibleCustomers = useMemo(() => {
    if (!currentUser) return [];
    return customerService
      .getAccessibleCustomers(db, currentUser)
      .filter((c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost');
  }, [db, currentUser]);

  const enrollments = useMemo(() => {
    if (!currentUser) return [];
    return followUpSequenceService.getAccessibleEnrollments(db, currentUser);
  }, [db, currentUser]);

  const filteredEnrollments = useMemo(() => {
    return enrollments.filter((row) => {
      if (seqTypeFilter !== 'all' && row.enrollment.sequenceType !== seqTypeFilter) return false;
      if (statusFilter === 'active' && row.enrollment.status !== 'active') return false;
      if (statusFilter === 'stopped' && row.enrollment.status === 'active') return false;
      return true;
    });
  }, [enrollments, seqTypeFilter, statusFilter]);

  const activeCount = enrollments.filter((e) => e.enrollment.status === 'active').length;
  const stageChangedAlertCount = enrollments.filter((e) => e.stageChangedSinceStart).length;
  const dueStepsCount = enrollments
    .filter((e) => e.enrollment.status === 'active')
    .reduce((sum, e) => sum + e.steps.filter((s) => s.isDueNow).length, 0);

  if (!currentUser) return null;

  const canEditSettings =
    currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'SALES_MANAGER';

  const customerQuotes = db.quotes.filter((q) => q.customerId === selectedCustomerId);
  const previewConfig = db.followUpSequenceConfigs.find((c) => c.type === selectedSequenceType);

  const handleCustomerPick = (cid: string) => {
    setSelectedCustomerId(cid);
    const found = accessibleCustomers.find((c) => c.id === cid);
    if (found) {
      const rec = followUpSequenceService.recommendSequenceTypeForCustomer(found);
      setSelectedSequenceType(rec);
      const q = db.quotes.find((qt) => qt.customerId === cid && qt.status === 'issued');
      setSelectedQuoteId(q?.id ?? '');
    }
  };

  const handleEnrollSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      notify('يرجى اختيار العميل أولاً.', 'error');
      return;
    }
    const res = followUpSequenceService.enrollCustomer(
      {
        customerId: selectedCustomerId,
        sequenceType: selectedSequenceType,
        quoteId: selectedSequenceType === 'quote_followup' ? selectedQuoteId || undefined : undefined,
        whatsappConsentConfirmed: whatsappConsent,
        createFirstTaskImmediately: createFirstTask,
      },
      currentUser
    );
    if (res.error) {
      notify(res.error, 'error');
      return;
    }
    setDatabase(res.db);
    notify('تم إدراج العميل في تسلسل المهام المقترحة بنجاح (بدون إرسال رسائل آلية).');
    setSelectedCustomerId('');
    setWhatsappConsent(false);
    setActiveTab('enrollments');
  };

  const handleCreateStepTask = (enrollmentId: string, stepKey: string) => {
    const res = followUpSequenceService.createSuggestedStepTask(enrollmentId, stepKey, currentUser);
    setDatabase(res.db);
    notify(res.message, res.created ? 'success' : 'info');
  };

  const handleCompleteStep = (enrollmentId: string, stepKey: string) => {
    const nextDb = followUpSequenceService.completeSequenceStep(
      enrollmentId,
      stepKey,
      'تم تنفيذ الخطوة وتوثيقها من مخطط المتابعات',
      currentUser
    );
    setDatabase(nextDb);
    notify('تم توثيق تنفيذ الخطوة وتحديث سجل العميل.');
  };

  const handleStopSequence = (
    row: EvaluatedEnrollment,
    mode: 'client_replied' | 'stage_changed' | 'manual'
  ) => {
    const nextDb = followUpSequenceService.stopEnrollment(
      row.enrollment.id,
      mode,
      '',
      currentUser
    );
    setDatabase(nextDb);
    notify(`تم إيقاف تسلسل «${row.customer.companyName}» وإلغاء المهام غير المنفذة منعاً للإزعاج.`);
  };

  const handleToggleConsent = (enrollmentId: string, nextVal: boolean) => {
    const nextDb = followUpSequenceService.toggleWhatsAppConsent(enrollmentId, nextVal);
    setDatabase(nextDb);
    notify(
      nextVal
        ? 'تم تأكيد توفر وسيلة واتساب وموافقة العميل لإنشاء مهمة التواصل اليدوي.'
        : 'تم إلغاء تأكيد موافقة الواتساب لهذا التسلسل.',
      'info'
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ink">
            مخطط المتابعات الذكي — Follow-up Planner
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            تسلسلات مهام متابعة منظمة للعملاء المحتملين (عميل جديد · طلب عرض سعر · تفاوض وحسم التعاقد) مع إيقاف تلقائي عند الرد أو التحويل إلى Odoo
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('enroll')}
          className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>إدراج عميل في تسلسل</span>
        </button>
      </div>

      {/* Mandatory Compliance Banner: Suggested Tasks ONLY, Zero Auto-Sending */}
      <div className="p-4 rounded-lg bg-brand-soft border border-brand-border flex items-start gap-3 text-xs text-brand">
        <ShieldAlert className="w-5 h-5 text-brand shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong>ضابط تشغيلي ثابت:</strong> جميع الخطوات في هذا القسم هي{' '}
          <strong>تسلسلات مهام مقترحة للمندوب فقط وليست رسائل آلية مرسلة للعميل</strong>. لا يقوم
          النظام بإرسال أي رسالة واتساب أو إجراء أي اتصال تلقائياً دون تكامل معتمد وموافقة صريحة من
          المستخدم والعميل. كما يتم منع إنشاء أي مهام مكررة عبر مفتاح تتبع فريد لكل خطوة.
        </div>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface rounded-lg border border-hairline p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
            <GitBranch className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-secondary">تسلسلات نشطة حالياً</div>
            <div className="text-2xl font-extrabold font-mono text-ink">{activeCount}</div>
          </div>
        </div>

        <div className="bg-surface rounded-lg border border-hairline p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-secondary">خطوات مستحقة للتنفيذ الآن</div>
            <div className="text-2xl font-extrabold font-mono text-brand">{dueStepsCount}</div>
          </div>
        </div>

        <div className="bg-surface rounded-lg border border-hairline p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-status-danger-bg text-status-danger-text flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-secondary">تسلسلات تغيّرت مرحلة عميلها (يوصى بإيقافها)</div>
            <div className="text-2xl font-extrabold font-mono text-status-danger-text">
              {stageChangedAlertCount}
            </div>
          </div>
        </div>
      </section>

      {/* Main Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-hairline pb-2">
        {(
          [
            { id: 'enrollments', label: `التسلسلات الجارية (${enrollments.length})`, icon: Play },
            { id: 'enroll', label: 'إدراج عميل جديد في تسلسل', icon: Plus },
            { id: 'settings', label: 'إعدادات الفترات الزمنية', icon: Settings2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-4 rounded-md text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                active
                  ? 'bg-brand text-white'
                  : 'bg-surface border border-hairline text-ink-secondary hover:text-ink'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Active & Historical Enrollments */}
      {activeTab === 'enrollments' && (
        <div className="space-y-4">
          <div className="bg-surface rounded-lg border border-hairline p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'كل التسلسلات' },
                  { id: 'new_lead', label: 'عميل جديد' },
                  { id: 'quote_followup', label: 'متابعة طلب عرض سعر' },
                  { id: 'negotiation_closing', label: 'تفاوض وحسم التعاقد' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSeqTypeFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    seqTypeFilter === f.id
                      ? 'bg-brand text-white'
                      : 'bg-elevated text-ink-secondary hover:text-ink'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'active', label: 'النشطة فقط' },
                  { id: 'stopped', label: 'المتوقفة والمكتملة' },
                  { id: 'all', label: 'الكل' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStatusFilter(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    statusFilter === s.id
                      ? 'bg-brand text-white'
                      : 'bg-elevated text-ink-secondary'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {filteredEnrollments.map((row) => {
            const stMeta = ENROLLMENT_STATUS_META[row.enrollment.status];
            const isActive = row.enrollment.status === 'active';

            return (
              <article
                key={row.enrollment.id}
                className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden"
              >
                {/* Enrollment Header */}
                <div className="p-5 border-b border-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openCustomerProfile(row.customer.id)}
                        className="text-base font-extrabold text-ink hover:text-brand cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>{row.customer.companyName}</span>
                        <ArrowUpLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-bold text-brand">
                        · {row.config.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${stMeta.bgClass} ${stMeta.textClass}`}
                      >
                        {stMeta.label}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
                      <span>المندوب: <strong className="text-ink">{row.assignedRepName}</strong></span>
                      <span>المرحلة الحالية: <strong className="text-ink">{PIPELINE_STAGE_META[row.customer.stage].label}</strong></span>
                      <span>
                        التقدم: <strong className="font-mono text-ink">{row.completedCount}/{row.totalSteps}</strong> خطوات
                      </span>
                      {row.quote && (
                        <span>
                          طلب العرض: <strong className="font-mono text-ink">{row.quote.quoteNumber}</strong>{' '}
                          (إصدار {row.quote.issueDate.slice(0, 10)} · صلاحية {row.quote.validUntil} — بدون سعر منشور)
                        </span>
                      )}
                    </div>

                    {row.stageChangedSinceStart && (
                      <div className="mt-2 p-2.5 rounded-md bg-status-danger-bg border border-status-danger-border text-xs text-status-danger-text flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          انتقل العميل من «{PIPELINE_STAGE_META[row.enrollment.stageAtStart].label}» إلى «{PIPELINE_STAGE_META[row.customer.stage].label}» — يُنصح بإيقاف هذا التسلسل الآن.
                        </span>
                      </div>
                    )}

                    {row.enrollment.stoppedReason && (
                      <div className="mt-2 text-xs text-ink-secondary">
                        <strong>سبب الإيقاف:</strong> {row.enrollment.stoppedReason}
                      </div>
                    )}
                  </div>

                  {/* Stop Sequence Buttons (when active) */}
                  {isActive && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStopSequence(row, 'client_replied')}
                        className="h-8 px-3 rounded-lg bg-brand-soft hover:bg-brand-soft text-brand text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <StopCircle className="w-3.5 h-3.5" />
                        <span>إيقاف — رد العميل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStopSequence(row, 'stage_changed')}
                        className="h-8 px-3 rounded-lg bg-status-warn-bg hover:bg-status-warn-bg text-status-warn-text text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <StopCircle className="w-3.5 h-3.5" />
                        <span>إيقاف — تغيّرت المرحلة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStopSequence(row, 'manual')}
                        className="h-8 px-3 rounded-lg bg-status-danger-bg hover:bg-status-danger-bg text-status-danger-text text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <StopCircle className="w-3.5 h-3.5" />
                        <span>إيقاف التسلسل</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* WhatsApp Consent Toggle for New Lead Sequence */}
                {isActive && row.steps.some((s) => s.template.requiresConsentNote) && (
                  <div className="px-5 py-2.5 bg-elevated border-b border-hairline flex items-center justify-between gap-3 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-ink-secondary">
                      <input
                        type="checkbox"
                        checked={Boolean(row.enrollment.whatsappConsentConfirmed)}
                        onChange={(e) => handleToggleConsent(row.enrollment.id, e.target.checked)}
                        className="rounded"
                      />
                      <span>
                        تأكيد توفر رقم واتساب وموافقة العميل المناسبة (مطلوب قبل إنشاء مهمة رسالة واتساب)
                      </span>
                    </label>
                  </div>
                )}

                {/* Steps Timeline */}
                <div className="divide-y divide-hairline">
                  {row.steps.map((step) => {
                    const ch = CHANNEL_META[step.template.channel];
                    const ChIcon = ch.icon;
                    return (
                      <div
                        key={step.template.key}
                        className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-elevated"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5 ${
                              step.isCompleted
                                ? 'bg-status-ok-bg text-status-ok-text'
                                : step.isDueNow && isActive
                                  ? 'bg-brand-soft text-brand'
                                  : 'bg-elevated text-ink-secondary'
                            }`}
                          >
                            {step.isCompleted ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              step.template.stepNumber
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-xs font-bold ${
                                  step.isCompleted
                                    ? 'line-through text-ink-muted'
                                    : 'text-ink'
                                }`}
                              >
                                {step.template.title}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] text-ink-secondary">
                                <ChIcon className="w-3 h-3 text-brand" />
                                {ch.label}
                              </span>
                              <span className="text-[11px] font-mono text-ink-secondary">
                                · الاستحقاق: {step.dueDateISO}
                              </span>
                              {step.template.requiresManagerApproval && (
                                <span className="text-[11px] font-bold text-status-warn-text">
                                  · يتطلب موافقة الإدارة
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-ink-secondary mt-0.5 leading-relaxed">
                              {step.template.suggestedGuidance}
                            </p>
                          </div>
                        </div>

                        {isActive && !step.isCompleted && (
                          <div className="flex items-center gap-2 shrink-0">
                            {step.hasTaskCreated ? (
                              <span className="text-[11px] font-bold text-status-ok-text px-2.5 py-1 rounded-lg bg-status-ok-bg">
                                مهمة مُنشأة (ممنوع التكرار)
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  handleCreateStepTask(row.enrollment.id, step.template.key)
                                }
                                className="h-8 px-3 rounded-lg bg-brand-soft hover:bg-brand-soft text-brand text-xs font-bold cursor-pointer whitespace-nowrap"
                              >
                                إنشاء مهمة مقترحة
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleCompleteStep(row.enrollment.id, step.template.key)
                              }
                              className="h-8 px-3 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              تم التنفيذ
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}

          {filteredEnrollments.length === 0 && (
            <div className="bg-surface rounded-lg border border-hairline py-14 text-center text-sm text-ink-secondary">
              لا توجد تسلسلات مطابقة للتصفية الحالية. يمكنك إدراج عميل جديد من الزر أعلاه.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Enroll Customer in a Sequence */}
      {activeTab === 'enroll' && (
        <section className="bg-surface rounded-lg border border-hairline p-6 max-w-3xl">
          <h2 className="text-base font-extrabold text-ink mb-1">
            إدراج عميل في تسلسل مهام متابعة مقترحة
          </h2>
          <p className="text-xs text-ink-secondary mb-5">
            اختر العميل ونوع التسلسل المناسب لمرحلته. سيمنع النظام تلقائياً أي إدراج مكرر أو مهام مكررة.
          </p>

          <form onSubmit={handleEnrollSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-ink mb-1.5">العميل *</label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => handleCustomerPick(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-surface border border-hairline rounded-md"
                  required
                >
                  <option value="">— اختر العميل —</option>
                  {accessibleCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName} — {c.fullName} ({PIPELINE_STAGE_META[c.stage].label})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-ink mb-1.5">
                  نوع التسلسل المقترح *
                </label>
                <select
                  value={selectedSequenceType}
                  onChange={(e) =>
                    setSelectedSequenceType(e.target.value as FollowUpSequenceType)
                  }
                  className="w-full h-10 px-3 text-xs bg-surface border border-hairline rounded-md"
                >
                  {db.followUpSequenceConfigs.map((cfg) => (
                    <option key={cfg.type} value={cfg.type} disabled={!cfg.isEnabled}>
                      {cfg.name} {!cfg.isEnabled ? '(معطّل)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedSequenceType === 'quote_followup' && (
              <div>
                <label className="block text-xs font-bold text-ink mb-1.5">
                  ربط بطلب عرض سعر (اختياري — لحساب تواريخ الاستلام وقبل/بعد الصلاحية)
                </label>
                <select
                  value={selectedQuoteId}
                  onChange={(e) => setSelectedQuoteId(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-surface border border-hairline rounded-md"
                >
                  <option value="">— بدون ربط مباشر بطلب محدد —</option>
                  {customerQuotes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.quoteNumber} — إصدار {q.issueDate.slice(0, 10)} · صالح حتى {q.validUntil} (بدون سعر منشور)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-2.5 p-3.5 rounded-md bg-elevated border border-hairline">
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={createFirstTask}
                  onChange={(e) => setCreateFirstTask(e.target.checked)}
                  className="rounded"
                />
                <span className="font-semibold">إنشاء المهمة المقترحة الأولى مباشرة في مركز المهام</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={whatsappConsent}
                  onChange={(e) => setWhatsappConsent(e.target.checked)}
                  className="rounded"
                />
                <span>
                  العميل لديه وسيلة تواصل واتساب وموافقة مناسبة لتجهيز مهمة رسالة واتساب يدوياً
                </span>
              </label>
            </div>

            {previewConfig && (
              <div className="border border-hairline rounded-md p-4">
                <div className="text-xs font-extrabold text-ink mb-2">
                  معاينة خطوات «{previewConfig.name}»:
                </div>
                <ol className="space-y-2 text-xs text-ink-secondary">
                  {previewConfig.steps.map((s) => (
                    <li key={s.key} className="flex items-start gap-2">
                      <span className="font-mono font-bold text-brand">{s.stepNumber}.</span>
                      <div>
                        <strong className="text-ink">{s.title}</strong> —{' '}
                        <span>
                          {TRIGGER_LABELS[s.triggerRelativeTo]} {s.offsetValue}{' '}
                          {s.offsetUnit === 'hours' ? 'ساعة' : 'يوم'}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('enrollments')}
                className="h-10 px-4 rounded-md border border-hairline text-xs font-bold text-ink-secondary cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-md bg-brand hover:bg-brand-hover text-white text-xs font-bold cursor-pointer"
              >
                تفعيل التسلسل للعميل
              </button>
            </div>
          </form>
        </section>
      )}

      {/* TAB 3: Customizable Timing Settings */}
      {activeTab === 'settings' && (
        <SequenceTimingSettingsPanel
          configs={db.followUpSequenceConfigs}
          canEdit={canEditSettings}
          onSaveConfig={(cfg) => {
            const nextDb = followUpSequenceService.updateSequenceConfig(cfg);
            setDatabase(nextDb);
            notify(`تم حفظ تعديلات الفترات الزمنية لـ «${cfg.name}».`);
          }}
          onReset={() => {
            const nextDb = followUpSequenceService.resetSequenceConfigsToDefaults();
            setDatabase(nextDb);
            notify('تمت إعادة إعدادات الفترات الزمنية للوضع الافتراضي.', 'info');
          }}
        />
      )}
    </div>
  );
}

function SequenceTimingSettingsPanel({
  configs,
  canEdit,
  onSaveConfig,
  onReset,
}: {
  configs: FollowUpSequenceConfig[];
  canEdit: boolean;
  onSaveConfig: (cfg: FollowUpSequenceConfig) => void;
  onReset: () => void;
}) {
  const [drafts, setDrafts] = useState<FollowUpSequenceConfig[]>(configs);

  const updateStepOffset = (
    type: FollowUpSequenceType,
    stepKey: string,
    patch: Partial<FollowUpSequenceConfig['steps'][number]>
  ) => {
    setDrafts((prev) =>
      prev.map((cfg) =>
        cfg.type === type
          ? {
              ...cfg,
              steps: cfg.steps.map((s) => (s.key === stepKey ? { ...s, ...patch } : s)),
            }
          : cfg
      )
    );
  };

  const toggleEnabled = (type: FollowUpSequenceType, isEnabled: boolean) => {
    setDrafts((prev) =>
      prev.map((cfg) => (cfg.type === type ? { ...cfg, isEnabled } : cfg))
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-ink-secondary">
          {canEdit
            ? 'يمكنك تعديل الفترات الزمنية لكل خطوة في تسلسلات المتابعة (بالساعات أو الأيام) وتفعيل أو تعطيل أي تسلسل.'
            : 'عرض إعدادات الفترات الزمنية (التعديل متاح للسوبر أدمن ومدير المبيعات فقط).'}
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              onReset();
              setDrafts(followUpSequenceService.resetSequenceConfigsToDefaults().followUpSequenceConfigs);
            }}
            className="h-8 px-3 rounded-lg bg-surface border border-hairline text-xs font-bold text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>استعادة الفترات الافتراضية</span>
          </button>
        )}
      </div>

      {drafts.map((cfg) => (
        <section
          key={cfg.type}
          className="bg-surface rounded-lg border border-hairline p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-ink">{cfg.name}</h3>
              <p className="text-xs text-ink-secondary mt-0.5">{cfg.description}</p>
            </div>

            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={cfg.isEnabled}
                  onChange={(e) => toggleEnabled(cfg.type, e.target.checked)}
                />
                <span>مفعّل</span>
              </label>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => onSaveConfig(cfg)}
                  className="h-8 px-4 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-bold cursor-pointer"
                >
                  حفظ الإعدادات
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            {cfg.steps.map((step) => (
              <div
                key={step.key}
                className="p-3 rounded-md bg-elevated border border-hairline flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink">
                    {step.stepNumber}. {step.title}
                  </div>
                  <div className="text-[11px] text-ink-secondary mt-0.5">{step.suggestedGuidance}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-ink-secondary">
                    {TRIGGER_LABELS[step.triggerRelativeTo]}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    disabled={!canEdit}
                    value={step.offsetValue}
                    onChange={(e) =>
                      updateStepOffset(cfg.type, step.key, {
                        offsetValue: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-16 h-8 px-2 text-xs font-mono text-center bg-surface border border-hairline rounded-lg"
                  />
                  <select
                    disabled={!canEdit}
                    value={step.offsetUnit}
                    onChange={(e) =>
                      updateStepOffset(cfg.type, step.key, {
                        offsetUnit: e.target.value as 'hours' | 'days',
                      })
                    }
                    className="h-8 px-2 text-xs bg-surface border border-hairline rounded-lg"
                  >
                    <option value="hours">ساعة</option>
                    <option value="days">يوم</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
