import React, { useMemo, useState } from 'react';
import {
  UserCheck,
  Plus,
  ExternalLink,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import { CoachingPlanStatus } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { coachingService, RepCoachingDiagnosis } from '../services/coachingService';
import { formatEgyptDate } from '../utils/formatters';

const SEVERITY_TEXT: Record<'high' | 'medium' | 'low', { label: string; className: string }> = {
  high: { label: 'أولوية توجيه عالية', className: 'text-status-danger-text font-bold' },
  medium: { label: 'فرصة تحسين واضحة', className: 'text-status-warn-text font-semibold' },
  low: { label: 'أداء مستقر', className: 'text-status-ok-text font-semibold' },
};

const PLAN_STATUS_LABELS: Record<CoachingPlanStatus, { label: string; className: string }> = {
  active: { label: 'نشطة', className: 'text-brand font-semibold' },
  in_progress: { label: 'قيد التنفيذ', className: 'text-status-warn-text font-semibold' },
  completed: { label: 'مكتملة', className: 'text-status-ok-text font-semibold' },
};

export function ManagerCoachingView() {
  const { currentUser } = useAuth();
  const { db, setDatabase, openCustomerProfile, notify } = useCRM();

  const [activeTab, setActiveTab] = useState<'diagnosis' | 'plans'>('diagnosis');
  const [expandedRepIds, setExpandedRepIds] = useState<Record<string, boolean>>({});

  // Plan modal state
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [formRepId, setFormRepId] = useState('');
  const [formIssue, setFormIssue] = useState('');
  const [formCause, setFormCause] = useState('');
  const [formTraining, setFormTraining] = useState('');
  const [formGoal, setFormGoal] = useState('');
  const [formKpiLabel, setFormKpiLabel] = useState('');
  const [formBaseline, setFormBaseline] = useState('');
  const [formTarget, setFormTarget] = useState('');
  const [formReviewDate, setFormReviewDate] = useState('');
  const [formEvidence, setFormEvidence] = useState<{ label: string; customerId?: string }[]>([]);

  const diagnoses = useMemo(() => {
    if (!currentUser) return [];
    return coachingService.diagnoseTeam(db, currentUser);
  }, [db, currentUser]);

  const scopedPlans = useMemo(() => {
    const allowedRepIds = new Set(diagnoses.map((d) => d.rep.id));
    return (db.coachingPlans ?? []).filter((p) => allowedRepIds.has(p.repId));
  }, [db.coachingPlans, diagnoses]);

  if (!currentUser) return null;

  const openPlanFromDiagnosis = (diag?: RepCoachingDiagnosis) => {
    if (diag) {
      setFormRepId(diag.rep.id);
      setFormIssue(diag.topIssueTitle);
      setFormCause(diag.probableCause);
      setFormTraining(diag.suggestedTrainingAction);
      setFormGoal(diag.nextWeekGoal);
      setFormKpiLabel(diag.kpiMetricLabel);
      setFormBaseline(diag.baselineValue);
      setFormTarget(diag.targetValue);
      setFormReviewDate(diag.recommendedReviewDate);
      setFormEvidence(diag.evidenceExamples);
    } else {
      setFormRepId(diagnoses[0]?.rep.id ?? '');
      setFormIssue('');
      setFormCause('');
      setFormTraining('');
      setFormGoal('');
      setFormKpiLabel('نسبة المتابعة أو التحويل إلى Odoo');
      setFormBaseline('');
      setFormTarget('');
      setFormReviewDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
      setFormEvidence([]);
    }
    setPlanModalOpen(true);
  };

  const handleSavePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const res = coachingService.createPlan(
      {
        repId: formRepId,
        issueTitle: formIssue,
        probableCause: formCause,
        evidenceExamples: formEvidence,
        trainingAction: formTraining,
        nextWeekGoal: formGoal,
        kpiMetricLabel: formKpiLabel,
        baselineValue: formBaseline,
        targetValue: formTarget,
        reviewDate: formReviewDate,
      },
      currentUser
    );
    if (res.error) {
      notify(res.error, 'error');
      return;
    }
    setDatabase(res.db);
    setPlanModalOpen(false);
    setActiveTab('plans');
    notify('تم إنشاء خطة التطوير الفردية وحفظها بنجاح.', 'success');
  };

  const handleChangePlanStatus = (planId: string, status: CoachingPlanStatus) => {
    const nextDb = coachingService.updatePlanStatus(planId, status);
    setDatabase(nextDb);
    notify(`تم تحديث حالة الخطة إلى «${PLAN_STATUS_LABELS[status].label}».`, 'success');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-brand" />
            <h1 className="text-lg font-extrabold text-ink">
              توجيه وتطوير فريق المبيعات (Manager Coaching)
            </h1>
          </div>
          <p className="text-xs text-ink-secondary mt-1">
            تشخيص عملي لأداء كل مندوب بالأدلة الحقيقية من الـ CRM، مع إجراءات تدريبية وخطط تطوير فردية قابلة للقياس أسبوعياً.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openPlanFromDiagnosis()}
          className="h-9 px-4 text-xs font-bold text-white bg-brand hover:bg-brand-hover rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>إنشاء خطة تطوير فردية</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-surface border border-hairline rounded-md w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('diagnosis')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab === 'diagnosis'
              ? 'bg-brand-soft text-brand'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          تشخيص المندوبين ({diagnoses.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab === 'plans'
              ? 'bg-brand-soft text-brand'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          خطط التطوير الفردية ({scopedPlans.length})
        </button>
      </div>

      {/* Tab 1: Per-Rep Coaching Diagnosis */}
      {activeTab === 'diagnosis' && (
        <div className="space-y-4">
          {diagnoses.map((diag) => {
            const isExpanded = Boolean(expandedRepIds[diag.rep.id]);
            const sev = SEVERITY_TEXT[diag.severity];
            const activePlanCount = scopedPlans.filter(
              (p) => p.repId === diag.rep.id && p.status !== 'completed'
            ).length;

            return (
              <section
                key={diag.rep.id}
                className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-4"
              >
                {/* Top Summary Row */}
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-hairline">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-extrabold text-ink">
                        {diag.rep.fullName}
                      </h2>
                      <span className="text-xs text-ink-muted" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-ink-secondary">{diag.teamName}</span>
                      <span className="text-xs text-ink-muted" aria-hidden="true">
                        ·
                      </span>
                      <span className={`text-xs ${sev.className}`}>{sev.label}</span>
                    </div>
                    <div className="text-[11px] text-ink-secondary font-mono tabular-nums flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>فرص نشطة: {diag.metricsSnapshot.activeLeadsCount}</span>
                      <span>
                        متابعة العروض (48س):{' '}
                        {diag.metricsSnapshot.quotesFollowedRate !== null
                          ? `${diag.metricsSnapshot.quotesFollowedRate}%`
                          : '—'}
                      </span>
                      <span>مهام متأخرة: {diag.metricsSnapshot.overdueTasksCount}</span>
                      <span>
                        متوسط الاستجابة:{' '}
                        {diag.metricsSnapshot.avgFirstResponseHours !== null
                          ? `${diag.metricsSnapshot.avgFirstResponseHours}س`
                          : '—'}
                      </span>
                      <span>تسليمات Odoo: {diag.metricsSnapshot.handedToOdooCount}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {activePlanCount > 0 && (
                      <span className="text-[11px] text-status-ok-text font-semibold">
                        {activePlanCount} خطة نشطة
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openPlanFromDiagnosis(diag)}
                      className="h-8 px-3 text-xs font-bold text-white bg-brand hover:bg-brand-hover rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>اعتماد خطة تطوير</span>
                    </button>
                  </div>
                </div>

                {/* Core 4 Coaching Fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-ink-secondary">أهم مشكلة في الأداء</div>
                    <div className="font-bold text-ink leading-relaxed">
                      {diag.topIssueTitle}
                    </div>
                    <div className="text-ink-secondary leading-relaxed pt-1">
                      <strong className="text-ink">السبب المحتمل:</strong> {diag.probableCause}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-ink-secondary">الإجراء التدريبي المقترح</div>
                    <div className="font-semibold text-ink leading-relaxed">
                      {diag.suggestedTrainingAction}
                    </div>
                    <div className="text-ink-secondary leading-relaxed pt-1">
                      <strong className="text-brand">هدف الأسبوع القادم:</strong>{' '}
                      {diag.nextWeekGoal}
                    </div>
                  </div>
                </div>

                {/* KPI Target + Review Date Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-hairline text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="text-ink-secondary">
                      مؤشر القياس: <strong className="text-ink">{diag.kpiMetricLabel}</strong>
                    </span>
                    <span className="font-mono tabular-nums text-ink-secondary">
                      من <strong className="text-status-warn-text">{diag.baselineValue}</strong> إلى{' '}
                      <strong className="text-status-ok-text">{diag.targetValue}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-ink-secondary font-mono tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-brand" />
                      <span>موعد المراجعة: {formatEgyptDate(diag.recommendedReviewDate)}</span>
                    </span>
                  </div>

                  {diag.evidenceExamples.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRepIds((prev) => ({
                          ...prev,
                          [diag.rep.id]: !prev[diag.rep.id],
                        }))
                      }
                      className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isExpanded
                          ? 'إخفاء الأمثلة من البيانات'
                          : `عرض المزيد (${diag.evidenceExamples.length} أمثلة من البيانات)`}
                      </span>
                    </button>
                  )}
                </div>

                {/* Collapsible Evidence Examples */}
                {isExpanded && diag.evidenceExamples.length > 0 && (
                  <div className="pt-2 space-y-1.5">
                    <div className="text-[11px] font-bold text-ink-secondary">
                      أمثلة فعلية من بيانات الـ CRM تدعم التشخيص:
                    </div>
                    {diag.evidenceExamples.map((ev, idx) => (
                      <div
                        key={idx}
                        className="px-3 py-2 rounded-lg bg-elevated border border-hairline flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-ink-secondary">{ev.label}</span>
                        {ev.customerId && (
                          <button
                            type="button"
                            onClick={() => openCustomerProfile(ev.customerId!)}
                            className="text-brand font-semibold hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <span>فتح العميل</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Tab 2: Saved Individual Development Plans */}
      {activeTab === 'plans' && (
        <div className="space-y-3">
          {scopedPlans.length === 0 ? (
            <div className="bg-surface rounded-md border border-hairline p-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-ink-muted mx-auto" />
              <div className="text-sm font-bold text-ink">لا توجد خطط تطوير فردية بعد</div>
              <p className="text-xs text-ink-secondary">
                ابدأ باعتماد خطة تطوير من تشخيص أي مندوب لمتابعة التحسن أسبوعياً.
              </p>
            </div>
          ) : (
            scopedPlans.map((plan) => (
              <section
                key={plan.id}
                className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-hairline">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-ink">{plan.repName}</span>
                      <span className="text-ink-muted" aria-hidden="true">
                        ·
                      </span>
                      <span className={`text-xs ${PLAN_STATUS_LABELS[plan.status].className}`}>
                        {PLAN_STATUS_LABELS[plan.status].label}
                      </span>
                      <span className="text-ink-muted" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-ink-secondary font-mono tabular-nums">
                        مراجعة: {formatEgyptDate(plan.reviewDate)}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-ink mt-1">{plan.issueTitle}</div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(['active', 'in_progress', 'completed'] as CoachingPlanStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleChangePlanStatus(plan.id, st)}
                        className={`h-7 px-2.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                          plan.status === st
                            ? 'bg-brand-soft border-brand-border text-brand'
                            : 'bg-surface border-hairline text-ink-secondary hover:text-ink'
                        }`}
                      >
                        {PLAN_STATUS_LABELS[st].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-ink-secondary">
                  <div>
                    <strong className="text-ink">الإجراء التدريبي:</strong> {plan.trainingAction}
                  </div>
                  <div>
                    <strong className="text-ink">هدف الأسبوع القادم:</strong> {plan.nextWeekGoal}
                  </div>
                </div>

                <div className="text-xs text-ink-secondary flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
                  <span>
                    مؤشر القياس: <strong className="text-ink">{plan.kpiMetricLabel}</strong>
                  </span>
                  <span>
                    من <strong className="text-status-warn-text">{plan.baselineValue}</strong> إلى{' '}
                    <strong className="text-status-ok-text">{plan.targetValue}</strong>
                  </span>
                  <span>بإشراف: {plan.managerName}</span>
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* Create Coaching Plan Modal */}
      {planModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSavePlan}
            className="bg-surface rounded-lg border border-hairline shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-ink">إنشاء خطة تطوير فردية لمندوب</h3>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                aria-label="إغلاق"
                className="p-1.5 text-ink-secondary hover:text-ink rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-ink mb-1">المندوب</label>
                  <select
                    value={formRepId}
                    onChange={(e) => setFormRepId(e.target.value)}
                    className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg"
                  >
                    {diagnoses.map((d) => (
                      <option key={d.rep.id} value={d.rep.id}>
                        {d.rep.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-ink mb-1">موعد مراجعة الأداء</label>
                  <input
                    type="date"
                    value={formReviewDate}
                    onChange={(e) => setFormReviewDate(e.target.value)}
                    className="w-full h-9 px-3 font-mono bg-elevated border border-hairline rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-ink mb-1">أهم مشكلة في الأداء</label>
                <input
                  type="text"
                  required
                  value={formIssue}
                  onChange={(e) => setFormIssue(e.target.value)}
                  placeholder="مثال: المندوب يصدر طلبات عروض أسعار لكنه لا يتابع بعدها خلال 48 ساعة"
                  className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-ink mb-1">السبب المحتمل</label>
                <input
                  type="text"
                  value={formCause}
                  onChange={(e) => setFormCause(e.target.value)}
                  className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-ink mb-1">الإجراء التدريبي المقترح</label>
                <textarea
                  rows={2}
                  required
                  value={formTraining}
                  onChange={(e) => setFormTraining(e.target.value)}
                  className="w-full p-2.5 bg-elevated border border-hairline rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-ink mb-1">هدف التحسن للأسبوع القادم</label>
                <textarea
                  rows={2}
                  required
                  value={formGoal}
                  onChange={(e) => setFormGoal(e.target.value)}
                  className="w-full p-2.5 bg-elevated border border-hairline rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-ink mb-1">مؤشر القياس</label>
                  <input
                    type="text"
                    value={formKpiLabel}
                    onChange={(e) => setFormKpiLabel(e.target.value)}
                    className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink mb-1">الوضع الحالي</label>
                  <input
                    type="text"
                    value={formBaseline}
                    onChange={(e) => setFormBaseline(e.target.value)}
                    placeholder="50%"
                    className="w-full h-9 px-3 font-mono bg-elevated border border-hairline rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink mb-1">المستهدف</label>
                  <input
                    type="text"
                    value={formTarget}
                    onChange={(e) => setFormTarget(e.target.value)}
                    placeholder="85%"
                    className="w-full h-9 px-3 font-mono bg-elevated border border-hairline rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-hairline bg-elevated flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="h-8 px-3.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="h-8 px-4 text-xs font-bold text-white bg-brand hover:bg-brand-hover rounded-lg cursor-pointer"
              >
                حفظ الخطة الفردية
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
