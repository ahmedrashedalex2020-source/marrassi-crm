import React, { useMemo, useState } from 'react';
import {
  Target,
  Plus,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Edit3,
  X,
  Info,
  Share2,
} from 'lucide-react';
import { SalesTarget } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import {
  salesTargetService,
  TargetEvaluation,
  TargetMetricProgress,
  TargetMetricStatus,
} from '../services/salesTargetService';
import { formatNumber } from '../utils/formatters';

type ScopeTab = 'company' | 'team' | 'rep' | 'compare';

const STATUS_STYLE: Record<
  TargetMetricStatus,
  { label: string; text: string; bar: string }
> = {
  achieved: { label: 'مُحقق', text: 'text-status-ok-text', bar: 'bg-[#16A34A]' },
  on_track: { label: 'على المسار', text: 'text-brand', bar: 'bg-brand' },
  at_risk: { label: 'يحتاج تسريع', text: 'text-status-warn-text', bar: 'bg-status-warn-text' },
  behind: { label: 'متأخر عن الوتيرة', text: 'text-status-danger-text', bar: 'bg-brand' },
};

const SCOPE_LABELS: Record<'company' | 'team' | 'rep', string> = {
  company: 'مستهدف الشركة',
  team: 'مستهدف الفريق',
  rep: 'مستهدف المندوب',
};

function MetricRow({ metric }: { metric: TargetMetricProgress }) {
  const st = STATUS_STYLE[metric.status];
  const barWidth = Math.min(100, Math.max(0, metric.percent));
  const targetDisplay = metric.isRateMetric
    ? `${metric.target}%`
    : `${formatNumber(metric.target)} ${metric.unit}`;
  const achievedDisplay = metric.isRateMetric
    ? `${metric.achieved}%`
    : `${formatNumber(metric.achieved)}`;
  const remainingDisplay = metric.isRateMetric
    ? `${metric.remaining}%`
    : `${formatNumber(metric.remaining)}`;

  return (
    <div className="p-3.5 rounded-lg border border-hairline bg-elevated space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-ink truncate">{metric.label}</div>
          <div className="text-[11px] text-ink-secondary mt-0.5 font-mono tabular-nums">
            المحقق {achievedDisplay} من {targetDisplay}
          </div>
        </div>
        <div className="text-left shrink-0">
          <div className={`text-sm font-extrabold font-mono tabular-nums ${st.text}`}>
            {metric.percent}%
          </div>
          <div className={`text-[10px] font-semibold ${st.text}`}>{st.label}</div>
        </div>
      </div>

      <div className="h-1.5 bg-hover rounded-full overflow-hidden">
        <div
          style={{ width: `${barWidth}%` }}
          className={`h-full rounded-full transition-all ${st.bar}`}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-secondary font-mono tabular-nums">
        <span>المتبقي: {remainingDisplay}</span>
        {!metric.isRateMetric && (
          <span>
            المطلوب يومياً:{' '}
            {metric.requiredDailyRate !== null ? `${metric.requiredDailyRate}/يوم` : 'انتهى الشهر'}
          </span>
        )}
        <span>
          توقع نهاية الشهر:{' '}
          <strong className="text-ink">
            {metric.isRateMetric ? `${metric.projectedEndOfMonth}%` : formatNumber(metric.projectedEndOfMonth)}
          </strong>
        </span>
      </div>

      {metric.helperNote && (
        <div className="text-[10px] text-ink-secondary pt-0.5">{metric.helperNote}</div>
      )}
    </div>
  );
}

function TargetCard({
  evaluation,
  canEdit,
  onEdit,
}: {
  evaluation: TargetEvaluation;
  canEdit: boolean;
  onEdit: (target: SalesTarget) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const st = STATUS_STYLE[evaluation.overallStatus];

  return (
    <section className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-ink">{evaluation.target.ownerName}</h2>
            <span className="text-[11px] text-ink-secondary">
              · {SCOPE_LABELS[evaluation.target.scope]}
            </span>
          </div>
          <div className="text-[11px] text-ink-secondary mt-0.5 font-mono tabular-nums">
            مضى {evaluation.daysElapsed} من {evaluation.totalDaysInMonth} يوم · المتبقي{' '}
            {evaluation.daysRemaining} يوم · الإنجاز الكلي:{' '}
            <strong className={st.text}>{evaluation.overallPercent}%</strong> ({st.label})
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="w-24 hidden sm:block">
            <div className="h-2 bg-hover rounded-full overflow-hidden">
              <div
                style={{ width: `${Math.min(100, evaluation.overallPercent)}%` }}
                className={`h-full rounded-full ${st.bar}`}
              />
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => onEdit(evaluation.target)}
              className="h-8 px-2.5 text-xs font-semibold text-brand hover:bg-brand-soft border border-brand-border rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>تعديل</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary 4 Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {evaluation.primaryMetrics.map((m) => (
          <MetricRow key={m.key} metric={m} />
        ))}
      </div>

      {/* Secondary 4 Metrics Folded Behind "عرض المزيد" */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="text-xs font-semibold text-ink-secondary hover:text-brand inline-flex items-center gap-1.5 cursor-pointer"
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>
            {expanded
              ? 'إخفاء المؤشرات التفصيلية'
              : `عرض المزيد (${evaluation.secondaryMetrics.length} مؤشرات نشاط ومتابعة)`}
          </span>
        </button>

        {expanded && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
            {evaluation.secondaryMetrics.map((m) => (
              <MetricRow key={m.key} metric={m} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

interface TargetFormState {
  id?: string;
  scope: 'company' | 'team' | 'rep';
  ownerId: string;
  ownerName: string;
  targetOrdersCount: number;
  targetNewCustomers: number;
  targetContactedLeads: number;
  targetQuotesCount: number;
  targetCallsCount: number;
  targetVisitsCount: number;
  targetConversionRate: number;
  targetFollowUpComplianceRate: number;
}

export function SalesTargetsView() {
  const { currentUser } = useAuth();
  const { db, setDb, notify } = useCRM();

  const availableMonths = useMemo(() => salesTargetService.getAvailableMonths(db), [db]);
  const [monthKey, setMonthKey] = useState<string>(salesTargetService.getCurrentMonthKey());
  const isRep = currentUser?.role === 'SALES_REPRESENTATIVE';
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  const isManagerOrAdmin = currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'SALES_MANAGER';

  const [scopeTab, setScopeTab] = useState<ScopeTab>(isRep ? 'rep' : 'company');
  const [modalOpen, setModalOpen] = useState(false);
  const [distributeOpen, setDistributeOpen] = useState(false);
  const [distributeMode, setDistributeMode] = useState<'equal' | 'capacity'>('equal');

  const [form, setForm] = useState<TargetFormState>({
    scope: 'rep',
    ownerId: '',
    ownerName: '',
    targetOrdersCount: 5,
    targetNewCustomers: 12,
    targetContactedLeads: 10,
    targetQuotesCount: 8,
    targetCallsCount: 30,
    targetVisitsCount: 6,
    targetConversionRate: 35,
    targetFollowUpComplianceRate: 85,
  });

  const accessibleTargets = useMemo(() => {
    if (!currentUser) return [];
    return salesTargetService.getAccessibleTargets(db, currentUser, monthKey);
  }, [db, currentUser, monthKey]);

  const evaluations = useMemo(
    () => accessibleTargets.map((t) => salesTargetService.evaluateTarget(db, t)),
    [db, accessibleTargets]
  );

  if (!currentUser) return null;

  const companyEvals = evaluations.filter((e) => e.target.scope === 'company');
  const teamEvals = evaluations.filter((e) => e.target.scope === 'team');
  const repEvals = evaluations.filter((e) => e.target.scope === 'rep');

  const activeReps = db.users.filter((u) => {
    if (u.role !== 'SALES_REPRESENTATIVE' || !u.isActive) return false;
    if (currentUser.role === 'SALES_MANAGER') return u.teamId === currentUser.teamId;
    return true;
  });

  const accessibleTeams = db.teams.filter((t) =>
    currentUser.role === 'SALES_MANAGER' ? t.id === currentUser.teamId : true
  );

  const openCreateModal = () => {
    const defaultScope: 'company' | 'team' | 'rep' = isSuperAdmin ? 'company' : 'rep';
    const firstRep = activeReps[0];
    setForm({
      id: undefined,
      scope: defaultScope,
      ownerId: defaultScope === 'rep' ? firstRep?.id ?? '' : '',
      ownerName:
        defaultScope === 'company'
          ? 'شركة مراسي بلس — المستهدف الشهري'
          : firstRep?.fullName ?? '',
      targetOrdersCount: defaultScope === 'company' ? 15 : 5,
      targetNewCustomers: defaultScope === 'company' ? 36 : 12,
      targetContactedLeads: defaultScope === 'company' ? 32 : 10,
      targetQuotesCount: defaultScope === 'company' ? 24 : 8,
      targetCallsCount: defaultScope === 'company' ? 90 : 30,
      targetVisitsCount: defaultScope === 'company' ? 18 : 6,
      targetConversionRate: 35,
      targetFollowUpComplianceRate: 85,
    });
    setModalOpen(true);
  };

  const openEditModal = (t: SalesTarget) => {
    setForm({
      id: t.id,
      scope: t.scope,
      ownerId: t.ownerId ?? '',
      ownerName: t.ownerName,
      targetOrdersCount: t.targetOrdersCount,
      targetNewCustomers: t.targetNewCustomers,
      targetContactedLeads: t.targetContactedLeads ?? Math.round(t.targetNewCustomers * 0.85),
      targetQuotesCount: t.targetQuotesCount,
      targetCallsCount: t.targetCallsCount ?? Math.round(t.targetNewCustomers * 2.5),
      targetVisitsCount: t.targetVisitsCount ?? Math.round(t.targetNewCustomers * 0.5),
      targetConversionRate: t.targetConversionRate ?? 35,
      targetFollowUpComplianceRate: t.targetFollowUpComplianceRate ?? 85,
    });
    setModalOpen(true);
  };

  const handleScopeChange = (newScope: 'company' | 'team' | 'rep') => {
    if (newScope === 'company') {
      setForm((prev) => ({
        ...prev,
        scope: 'company',
        ownerId: '',
        ownerName: 'شركة مراسي بلس — المستهدف الشهري',
      }));
    } else if (newScope === 'team') {
      const firstTeam = accessibleTeams[0];
      setForm((prev) => ({
        ...prev,
        scope: 'team',
        ownerId: firstTeam?.id ?? '',
        ownerName: firstTeam?.name ?? '',
      }));
    } else {
      const firstRep = activeReps[0];
      setForm((prev) => ({
        ...prev,
        scope: 'rep',
        ownerId: firstRep?.id ?? '',
        ownerName: firstRep?.fullName ?? '',
      }));
    }
  };

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const res = salesTargetService.upsertTarget(
      {
        id: form.id,
        monthKey,
        scope: form.scope,
        ownerId: form.scope === 'company' ? undefined : form.ownerId,
        ownerName: form.ownerName,
        targetOrdersCount: form.targetOrdersCount,
        targetNewCustomers: form.targetNewCustomers,
        targetContactedLeads: form.targetContactedLeads,
        targetQuotesCount: form.targetQuotesCount,
        targetCallsCount: form.targetCallsCount,
        targetVisitsCount: form.targetVisitsCount,
        targetConversionRate: form.targetConversionRate,
        targetFollowUpComplianceRate: form.targetFollowUpComplianceRate,
      },
      currentUser
    );
    if (!res.ok || !res.db) {
      notify(res.error ?? 'تعذر حفظ المستهدف.', 'error');
      return;
    }
    setDb(res.db);
    setModalOpen(false);
    notify('تم حفظ المستهدف الشهري بنجاح.');
  };

  const handleAutoDistribute = () => {
    const res = salesTargetService.distributeCompanyTarget(monthKey, distributeMode, currentUser);
    if (!res.ok || !res.db) {
      notify(res.error ?? 'تعذر التوزيع التلقائي.', 'error');
      return;
    }
    setDb(res.db);
    setDistributeOpen(false);
    setScopeTab('rep');
    notify(`تم توزيع مستهدف الشركة تلقائياً على الفرق والمندوبين (${res.createdOrUpdatedCount} مستهدف).`);
  };

  const canEditTarget = (t: SalesTarget) => {
    if (isSuperAdmin) return true;
    if (currentUser.role === 'SALES_MANAGER' && t.scope !== 'company') return true;
    return false;
  };

  const visibleList =
    isRep || scopeTab === 'rep'
      ? repEvals
      : scopeTab === 'team'
        ? teamEvals
        : companyEvals;

  return (
    <div className="space-y-4">
      {/* Calm Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-ink flex items-center gap-2">
            <Target className="w-5 h-5 text-brand" />
            <span>مستهدفات المبيعات الشهرية</span>
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            متابعة تحقيق المستهدفات وتوقع نهاية الشهر لنطاق العملاء المحتملين حتى التحويل إلى Odoo (بدون أي أسعار)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="اختيار الشهر"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="h-9 px-3 text-xs font-semibold bg-surface border border-hairline rounded-lg text-ink cursor-pointer focus:border-brand focus:outline-none"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {salesTargetService.formatMonthLabelArabic(m)} ({m})
              </option>
            ))}
          </select>

          {isManagerOrAdmin && (
            <>
              <button
                type="button"
                onClick={() => setDistributeOpen(true)}
                className="h-9 px-3 text-xs font-semibold bg-surface hover:bg-hover text-ink border border-hairline rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Share2 className="w-3.5 h-3.5 text-brand" />
                <span>توزيع تلقائي</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="h-9 px-3.5 text-xs font-bold bg-brand hover:bg-brand-hover text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إنشاء / تعديل مستهدف</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Scope Tabs (Admin / Manager) */}
      {isManagerOrAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-surface p-1.5 rounded-md border border-hairline">
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'company', label: `الشركة (${companyEvals.length})` },
                { id: 'team', label: `الفرق (${teamEvals.length})` },
                { id: 'rep', label: `المندوبين (${repEvals.length})` },
                { id: 'compare', label: 'مقارنة الفعلي بالمستهدف' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScopeTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  scopeTab === tab.id
                    ? 'bg-brand text-white'
                    : 'text-ink-secondary hover:bg-hover hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-ink-secondary px-2 hidden md:inline">
            عدد المكالمات وحده مؤشر نشاط وليس مقياساً منفرداً لنجاح البيع
          </span>
        </div>
      )}

      {/* Comparison Matrix View */}
      {isManagerOrAdmin && scopeTab === 'compare' ? (
        <section className="bg-surface rounded-md border border-hairline p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-ink">
              مقارنة الأداء الفعلي بالمستهدف — {salesTargetService.formatMonthLabelArabic(monthKey)}
            </h2>
            <span className="text-[11px] text-ink-secondary">بدون أرقام أسعار</span>
          </div>

          {repEvals.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-secondary space-y-2">
              <p>لا توجد مستهدفات مسجلة للمندوبين في هذا الشهر بعد.</p>
              <button
                type="button"
                onClick={openCreateModal}
                className="text-xs font-bold text-brand hover:underline cursor-pointer"
              >
                إضافة أول مستهدف لهذا الشهر
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-hairline text-ink-secondary">
                    <th className="py-2.5 px-3 font-semibold">المندوب</th>
                    <th className="py-2.5 px-3 font-semibold">تعاقدات Odoo</th>
                    <th className="py-2.5 px-3 font-semibold">عملاء جدد</th>
                    <th className="py-2.5 px-3 font-semibold">طلبات عروض</th>
                    <th className="py-2.5 px-3 font-semibold">التحويل %</th>
                    <th className="py-2.5 px-3 font-semibold">الإنجاز الكلي</th>
                    <th className="py-2.5 px-3 font-semibold">توقع نهاية الشهر (Odoo)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline font-mono tabular-nums">
                  {repEvals.map((ev) => {
                    const mOdoo = ev.metrics.find((m) => m.key === 'handedToOdoo')!;
                    const mNew = ev.metrics.find((m) => m.key === 'newCustomers')!;
                    const mQuote = ev.metrics.find((m) => m.key === 'quotesCount')!;
                    const mConv = ev.metrics.find((m) => m.key === 'conversionRate')!;
                    const st = STATUS_STYLE[ev.overallStatus];
                    return (
                      <tr key={ev.target.id} className="hover:bg-hover">
                        <td className="py-2.5 px-3 font-sans font-bold text-ink">
                          {ev.target.ownerName}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-status-ok-text">{mOdoo.achieved}</span>
                          <span className="text-ink-muted"> / {mOdoo.target}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          {mNew.achieved}
                          <span className="text-ink-muted"> / {mNew.target}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          {mQuote.achieved}
                          <span className="text-ink-muted"> / {mQuote.target}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          {mConv.achieved}%
                          <span className="text-ink-muted"> / {mConv.target}%</span>
                        </td>
                        <td className={`py-2.5 px-3 font-extrabold ${st.text}`}>
                          {ev.overallPercent}%
                        </td>
                        <td className="py-2.5 px-3 text-ink font-semibold">
                          {mOdoo.projectedEndOfMonth} تعاقد
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          {visibleList.length === 0 ? (
            <section className="bg-surface rounded-md border border-hairline p-8 text-center space-y-2.5">
              <div className="text-sm font-bold text-ink">
                لا يوجد مستهدف مسجل لهذا النطاق في {salesTargetService.formatMonthLabelArabic(monthKey)}
              </div>
              <p className="text-xs text-ink-secondary">
                {isManagerOrAdmin
                  ? 'يمكنك إنشاء مستهدف جديد أو توزيع مستهدف الشركة تلقائياً على الفرق والمندوبين.'
                  : 'سيظهر مستهدفك الشهري هنا بمجرد اعتماده من مدير المبيعات.'}
              </p>
              {isManagerOrAdmin && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إنشاء مستهدف الآن</span>
                </button>
              )}
            </section>
          ) : (
            visibleList.map((ev) => (
              <TargetCard
                key={ev.target.id}
                evaluation={ev}
                canEdit={canEditTarget(ev.target)}
                onEdit={openEditModal}
              />
            ))
          )}
        </div>
      )}

      {/* Calm Footnote */}
      <div className="bg-elevated border border-hairline rounded-md p-3 flex items-start gap-2 text-[11px] text-ink-secondary">
        <Info className="w-4 h-4 text-brand shrink-0 mt-0.5" />
        <span>
          يُحتسب توقع نهاية الشهر بناءً على متوسط الإنجاز اليومي الفعلي خلال الأيام المنقضية من الشهر، مع تقييم النشاط (المكالمات والزيارات) بالتوازي مع التحويل الفعلي إلى Odoo والالتزام بالمتابعات.
        </span>
      </div>

      {/* Create / Edit Target Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-surface rounded-md border border-hairline w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                <SlidersHorizontal className="w-4 h-4 text-brand" />
                <span>
                  {form.id ? 'تعديل المستهدف الشهري' : 'إنشاء مستهدف شهري جديد'} ({monthKey})
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTarget} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    مستوى المستهدف
                  </label>
                  <select
                    value={form.scope}
                    disabled={Boolean(form.id)}
                    onChange={(e) =>
                      handleScopeChange(e.target.value as 'company' | 'team' | 'rep')
                    }
                    className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none disabled:opacity-60"
                  >
                    {isSuperAdmin && <option value="company">الشركة بالكامل</option>}
                    <option value="team">فريق مبيعات</option>
                    <option value="rep">مندوب مبيعات</option>
                  </select>
                </div>

                {form.scope === 'team' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                      الفريق
                    </label>
                    <select
                      value={form.ownerId}
                      disabled={Boolean(form.id)}
                      onChange={(e) => {
                        const team = accessibleTeams.find((t) => t.id === e.target.value);
                        setForm((prev) => ({
                          ...prev,
                          ownerId: e.target.value,
                          ownerName: team?.name ?? '',
                        }));
                      }}
                      className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none disabled:opacity-60"
                    >
                      {accessibleTeams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {form.scope === 'rep' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                      المندوب
                    </label>
                    <select
                      value={form.ownerId}
                      disabled={Boolean(form.id)}
                      onChange={(e) => {
                        const rep = activeReps.find((r) => r.id === e.target.value);
                        setForm((prev) => ({
                          ...prev,
                          ownerId: e.target.value,
                          ownerName: rep?.fullName ?? '',
                        }));
                      }}
                      className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none disabled:opacity-60"
                    >
                      {activeReps.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { key: 'targetOrdersCount', label: 'تعاقدات مسلّمة إلى Odoo' },
                  { key: 'targetNewCustomers', label: 'العملاء المحتملين الجدد' },
                  { key: 'targetContactedLeads', label: 'العملاء المتواصل معهم' },
                  { key: 'targetQuotesCount', label: 'طلبات عروض الأسعار' },
                  { key: 'targetCallsCount', label: 'عدد المكالمات المستهدف' },
                  { key: 'targetVisitsCount', label: 'عدد الزيارات الميدانية' },
                  { key: 'targetConversionRate', label: 'نسبة التحويل إلى Odoo (%)' },
                  { key: 'targetFollowUpComplianceRate', label: 'نسبة الالتزام بالمتابعة (%)' },
                ].map((field) => (
                  <div key={field.key}>
                    <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={field.key.includes('Rate') ? 100 : 10000}
                      required
                      value={form[field.key as keyof TargetFormState] as number}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          [field.key]: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full h-9 px-2.5 font-mono tabular-nums bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-hairline">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-3.5 text-xs font-semibold text-ink-secondary hover:bg-hover rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  حفظ المستهدف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auto-Distribute Modal */}
      {distributeOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-surface rounded-md border border-hairline w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h3 className="text-sm font-bold text-ink">
                توزيع مستهدف الشركة تلقائياً ({monthKey})
              </h3>
              <button
                type="button"
                onClick={() => setDistributeOpen(false)}
                className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-ink-secondary leading-relaxed">
              سيتم تقسيم مستهدف الشركة الشهري تلقائياً على جميع المندوبين النشطين وتجميع حصص كل فريق دون أي فوارق عددية.
            </p>

            <div className="space-y-2 text-xs">
              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-hairline cursor-pointer hover:bg-hover">
                <input
                  type="radio"
                  name="distMode"
                  checked={distributeMode === 'equal'}
                  onChange={() => setDistributeMode('equal')}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-ink">توزيع متساوٍ بين المندوبين النشطين</div>
                  <div className="text-[11px] text-ink-secondary">
                    يقسم الأهداف بالتساوي على المندوبين ثم يجمع حصة كل فريق.
                  </div>
                </div>
              </label>
              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-hairline cursor-pointer hover:bg-hover">
                <input
                  type="radio"
                  name="distMode"
                  checked={distributeMode === 'capacity'}
                  onChange={() => setDistributeMode('capacity')}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-ink">توزيع نسبي حسب السعة القصوى لكل مندوب</div>
                  <div className="text-[11px] text-ink-secondary">
                    يوزع الأهداف بما يتناسب مع الحد الأقصى للعملاء المحدد لكل مندوب.
                  </div>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
              <button
                type="button"
                onClick={() => setDistributeOpen(false)}
                className="h-9 px-3.5 text-xs font-semibold text-ink-secondary hover:bg-hover rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleAutoDistribute}
                className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                تطبيق التوزيع
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
