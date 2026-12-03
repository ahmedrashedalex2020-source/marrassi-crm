import React, { useMemo, useState } from 'react';
import {
  Database,
  CheckCircle2,
  AlertTriangle,
  Download,
  ExternalLink,
  Wrench,
  X,
  ChevronDown,
  ChevronUp,
  Search,
  ShieldCheck,
  GitMerge,
} from 'lucide-react';
import {
  DataQualityIssueCategory,
  DataQualitySeverity,
  LossReasonCode,
  PipelineStage,
} from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { DataQualityIssue, dataQualityService } from '../services/dataQualityService';
import {
  ALL_PIPELINE_STAGES,
  exportRowsToCSV,
  formatEgyptDate,
  formatNumber,
  getTodayISO,
  LOSS_REASON_LABELS,
  ORDER_STATUS_META,
  PIPELINE_STAGE_META,
  QUOTE_STATUS_META,
} from '../utils/formatters';

const SEVERITY_META: Record<DataQualitySeverity, { label: string; textClass: string }> = {
  high: { label: 'عالية', textClass: 'text-status-danger-text font-bold' },
  medium: { label: 'متوسطة', textClass: 'text-status-warn-text font-semibold' },
  low: { label: 'منخفضة', textClass: 'text-ink-secondary font-medium' },
};

function addDaysISO(days: number): string {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

export function DataQualityView() {
  const { currentUser } = useAuth();
  const { db, setDatabase, openCustomerProfile, navigateTo, notify } = useCRM();

  const [categoryFilter, setCategoryFilter] = useState<DataQualityIssueCategory | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState<DataQualitySeverity | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRepSummary, setShowRepSummary] = useState(false);

  // Active fix modal state
  const [activeIssue, setActiveIssue] = useState<DataQualityIssue | null>(null);
  const [fixPhone, setFixPhone] = useState('');
  const [fixRepId, setFixRepId] = useState('');
  const [fixStage, setFixStage] = useState<PipelineStage>('new');
  const [fixDate, setFixDate] = useState(addDaysISO(2));
  const [fixCreateTask, setFixCreateTask] = useState(true);
  const [fixQuoteId, setFixQuoteId] = useState('');
  const [fixOrderId, setFixOrderId] = useState('');
  const [fixLossCode, setFixLossCode] = useState<LossReasonCode>('price_higher');
  const [fixNotes, setFixNotes] = useState('');
  const [mergePrimaryId, setMergePrimaryId] = useState('');
  const [mergeConfirmed, setMergeConfirmed] = useState(false);

  const report = useMemo(() => {
    if (!currentUser) return null;
    return dataQualityService.scanDatabase(db, currentUser);
  }, [db, currentUser]);

  const activeReps = useMemo(
    () => db.users.filter((u) => u.isActive && u.role === 'SALES_REPRESENTATIVE'),
    [db.users]
  );

  const filteredIssues = useMemo(() => {
    if (!report) return [];
    const q = searchQuery.trim().toLowerCase();
    return report.issues.filter((iss) => {
      if (categoryFilter !== 'all' && iss.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && iss.severity !== severityFilter) return false;
      if (q) {
        const hay = `${iss.title} ${iss.details} ${iss.categoryLabel} ${iss.repName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report, categoryFilter, severityFilter, searchQuery]);

  if (!currentUser || !report) return null;

  const scoreColor =
    report.overallScorePercent >= 90
      ? 'text-status-ok-text'
      : report.overallScorePercent >= 75
        ? 'text-status-warn-text'
        : 'text-status-danger-text';
  const scoreBar =
    report.overallScorePercent >= 90
      ? 'bg-[#16A34A]'
      : report.overallScorePercent >= 75
        ? 'bg-status-warn-text'
        : 'bg-brand';

  const openFixModal = (issue: DataQualityIssue) => {
    setActiveIssue(issue);
    setMergeConfirmed(false);
    setFixPhone(issue.currentValue ?? '');
    setFixRepId(activeReps[0]?.id ?? '');
    setFixStage('new');
    setFixDate(issue.category === 'quote_missing_validity' ? addDaysISO(7) : addDaysISO(1));
    setFixCreateTask(true);
    setFixLossCode('price_higher');
    setFixNotes(issue.currentValue ?? '');

    if (issue.category === 'duplicate_customers' && issue.customerId) {
      setMergePrimaryId(issue.customerId);
    }
    if (issue.category === 'order_without_quote' && issue.customerId) {
      const custQuotes = db.quotes.filter(
        (q) => q.customerId === issue.customerId && q.status !== 'cancelled'
      );
      setFixQuoteId(custQuotes[0]?.id ?? '');
    }
    if (issue.category === 'payment_without_order' && issue.customerId) {
      const custOrders = db.orders.filter(
        (o) => o.customerId === issue.customerId && o.status !== 'cancelled'
      );
      setFixOrderId(custOrders[0]?.id ?? '');
    }
  };

  const closeFixModal = () => {
    setActiveIssue(null);
    setMergeConfirmed(false);
  };

  const handleApplyFix = () => {
    if (!activeIssue) return;

    switch (activeIssue.category) {
      case 'duplicate_customers': {
        if (!activeIssue.customerId || !activeIssue.secondaryCustomerId) return;
        if (!mergeConfirmed) {
          notify('يرجى تفعيل مربع التأكيد أولاً — لا يتم الدمج أبداً بدون تأكيد صريح.', 'error');
          return;
        }
        const primaryId = mergePrimaryId || activeIssue.customerId;
        const dupId =
          primaryId === activeIssue.customerId
            ? activeIssue.secondaryCustomerId
            : activeIssue.customerId;
        const res = dataQualityService.mergeDuplicateCustomers(primaryId, dupId, currentUser);
        if (res.error) {
          notify(res.error, 'error');
          return;
        }
        setDatabase(res.db);
        notify('تم دمج السجل المكرر بنجاح ونقل كافة السجلات المرتبطة بعد التأكيد.', 'success');
        closeFixModal();
        return;
      }

      case 'invalid_phone': {
        if (!activeIssue.customerId) return;
        const res = dataQualityService.fixCustomerPhone(
          activeIssue.customerId,
          fixPhone,
          currentUser
        );
        if (res.error) {
          notify(res.error, 'error');
          return;
        }
        setDatabase(res.db);
        notify('تم تصحيح رقم الهاتف وتحديث السجل بنجاح.', 'success');
        closeFixModal();
        return;
      }

      case 'unassigned_customer': {
        if (!activeIssue.customerId || !fixRepId) {
          notify('يرجى اختيار المندوب أولاً.', 'error');
          return;
        }
        const nextDb = dataQualityService.assignCustomerRep(
          activeIssue.customerId,
          fixRepId,
          currentUser
        );
        setDatabase(nextDb);
        notify('تم إسناد العميل إلى المندوب المحدد بنجاح.', 'success');
        closeFixModal();
        return;
      }

      case 'missing_stage': {
        if (!activeIssue.customerId) return;
        const nextDb = dataQualityService.fixCustomerStage(
          activeIssue.customerId,
          fixStage,
          currentUser
        );
        setDatabase(nextDb);
        notify('تم تعيين مرحلة البيع بنجاح.', 'success');
        closeFixModal();
        return;
      }

      case 'opportunity_no_followup': {
        if (!activeIssue.customerId) return;
        const res = dataQualityService.scheduleOpportunityFollowUp(
          activeIssue.customerId,
          fixDate,
          fixCreateTask,
          currentUser
        );
        if (res.error) {
          notify(res.error, 'error');
          return;
        }
        setDatabase(res.db);
        notify('تم تحديد موعد المتابعة القادم بنجاح.', 'success');
        closeFixModal();
        return;
      }

      case 'quote_missing_validity': {
        const res = dataQualityService.fixQuoteValidity(activeIssue.entityId, fixDate, currentUser);
        if (res.error) {
          notify(res.error, 'error');
          return;
        }
        setDatabase(res.db);
        notify('تم تحديث تاريخ صلاحية طلب عرض السعر بنجاح.', 'success');
        closeFixModal();
        return;
      }

      case 'order_without_quote': {
        if (!fixQuoteId) {
          notify('يرجى اختيار طلب عرض سعر للربط أو إنشاء طلب عرض سعر جديد للعميل.', 'error');
          return;
        }
        const res = dataQualityService.linkOrderToQuote(
          activeIssue.entityId,
          fixQuoteId,
          currentUser
        );
        if (res.error) {
          notify(res.error, 'error');
          return;
        }
        setDatabase(res.db);
        notify('تم ربط الأوردر بطلب عرض السعر المرجعي بنجاح.', 'success');
        closeFixModal();
        return;
      }

      case 'payment_without_order': {
        if (!fixOrderId) {
          notify('يرجى اختيار أوردر قائم لربط سجل الدفعة به.', 'error');
          return;
        }
        const res = dataQualityService.linkPaymentToOrder(
          activeIssue.entityId,
          fixOrderId,
          currentUser
        );
        if (res.error) {
          notify(res.error, 'error');
          return;
        }
        setDatabase(res.db);
        notify('تم ربط سجل الدفعة بالأوردر المحدد بنجاح.', 'success');
        closeFixModal();
        return;
      }

      case 'incomplete_loss_reason': {
        if (!activeIssue.customerId) return;
        const res = dataQualityService.fixLossReason(
          activeIssue.customerId,
          fixLossCode,
          fixNotes,
          currentUser
        );
        if (res.error) {
          notify(res.error, 'error');
          return;
        }
        setDatabase(res.db);
        notify('تم استكمال سبب الخسارة وتفاصيله بنجاح.', 'success');
        closeFixModal();
        return;
      }

      case 'unclear_notes': {
        const targetType = activeIssue.entityType === 'activity' ? 'activity' : 'customer';
        const res = dataQualityService.fixUnclearNote(
          targetType,
          activeIssue.entityId,
          fixNotes,
          currentUser
        );
        if (res.error) {
          notify(res.error, 'error');
          return;
        }
        setDatabase(res.db);
        notify('تم تحديث الملاحظة وتوضيحها بنجاح.', 'success');
        closeFixModal();
        return;
      }
    }
  };

  const handleDismissDuplicate = () => {
    if (!activeIssue?.customerId || !activeIssue?.secondaryCustomerId) return;
    const nextDb = dataQualityService.dismissDuplicatePair(
      activeIssue.customerId,
      activeIssue.secondaryCustomerId,
      currentUser
    );
    setDatabase(nextDb);
    notify('تم وسم السجلين بأنهما ليسا مكررين بدون حذف أي بيانات.', 'info');
    closeFixModal();
  };

  const handleExportCSV = () => {
    const headers = ['الفئة', 'الخطورة', 'السجل', 'المشكلة المكتشفة', 'المندوب المسؤول'];
    const rows = report.issues.map((iss) => [
      iss.categoryLabel,
      SEVERITY_META[iss.severity].label,
      iss.title,
      iss.details,
      iss.repName,
    ]);
    exportRowsToCSV('marasi-data-quality-report', headers, rows);
    notify('تم تصدير تقرير جودة البيانات بصيغة CSV.', 'success');
  };

  // Duplicate pair lookup for modal
  const dupA =
    activeIssue?.category === 'duplicate_customers' && activeIssue.customerId
      ? db.customers.find((c) => c.id === activeIssue.customerId)
      : undefined;
  const dupB =
    activeIssue?.category === 'duplicate_customers' && activeIssue.secondaryCustomerId
      ? db.customers.find((c) => c.id === activeIssue.secondaryCustomerId)
      : undefined;

  const customerQuotesForOrderFix =
    activeIssue?.category === 'order_without_quote' && activeIssue.customerId
      ? db.quotes.filter((q) => q.customerId === activeIssue.customerId && q.status !== 'cancelled')
      : [];

  const customerOrdersForPaymentFix =
    activeIssue?.category === 'payment_without_order' && activeIssue.customerId
      ? db.orders.filter((o) => o.customerId === activeIssue.customerId && o.status !== 'cancelled')
      : [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-brand" />
            <h1 className="text-lg font-extrabold text-ink">
              مركز جودة البيانات (Data Quality Center)
            </h1>
          </div>
          <p className="text-xs text-ink-secondary mt-1">
            فحص حي لـ 10 معايير أساسية لسلامة سجلات العملاء والفرص وطلبات عروض الأسعار — مع معالجة آمنة بدون حذف أو دمج تلقائي أبداً.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          className="h-9 px-3.5 text-xs font-semibold text-ink-secondary bg-surface hover:bg-hover border border-hairline rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تصدير تقرير الجودة CSV</span>
        </button>
      </div>

      {/* Overall Data Quality Score Report */}
      <section className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-ink-secondary">نسبة جودة البيانات الإجمالية</div>
            <div className="flex items-baseline gap-3">
              <span className={`text-3xl font-extrabold font-mono tabular-nums ${scoreColor}`}>
                {report.overallScorePercent}%
              </span>
              <span className="text-xs text-ink-secondary font-mono tabular-nums">
                ({formatNumber(report.totalHealthyChecks)} فحص سليم من أصل{' '}
                {formatNumber(report.totalChecksEvaluated)})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs">
            <div>
              <div className="text-ink-secondary">إجمالي المشكلات</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-ink">
                {report.totalIssuesCount}
              </div>
            </div>
            <div className="h-8 w-px bg-hover" />
            <div>
              <div className="text-ink-secondary">أولوية عالية</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-status-danger-text">
                {report.highSeverityCount}
              </div>
            </div>
            <div>
              <div className="text-ink-secondary">متوسطة</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-status-warn-text">
                {report.mediumSeverityCount}
              </div>
            </div>
            <div>
              <div className="text-ink-secondary">منخفضة</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-ink-secondary">
                {report.lowSeverityCount}
              </div>
            </div>
          </div>
        </div>

        <div className="h-2 bg-hover rounded-full overflow-hidden">
          <div
            style={{ width: `${Math.min(100, report.overallScorePercent)}%` }}
            className={`h-full rounded-full transition-all ${scoreBar}`}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-status-ok-text shrink-0" />
            <span>
              سياسة الأمان: لا يتم حذف أو دمج أي سجل عميل تلقائياً — جميع عمليات الدمج تتطلب مراجعة وتأكيداً صريحاً من المستخدم.
            </span>
          </div>

          {report.byRep.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRepSummary((prev) => !prev)}
              className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {showRepSummary ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>
                {showRepSummary ? 'إخفاء توزيع المندوبين' : 'عرض المزيد (توزيع حسب المندوب)'}
              </span>
            </button>
          )}
        </div>

        {showRepSummary && report.byRep.length > 0 && (
          <div className="pt-3 border-t border-hairline grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {report.byRep.map((r) => (
              <div
                key={r.repId}
                className="px-3 py-2.5 rounded-lg border border-hairline bg-elevated flex items-center justify-between text-xs"
              >
                <span className="font-semibold text-ink truncate">{r.repName}</span>
                <span className="font-mono tabular-nums text-ink-secondary shrink-0">
                  <strong className="text-ink">{r.issuesCount}</strong> مشكلة
                  {r.highSeverityCount > 0 && (
                    <span className="text-status-danger-text mr-1">({r.highSeverityCount} عالية)</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 10 Audit Categories Overview (Clickable Filters) */}
      <section className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-ink">فحوصات جودة البيانات العشرة</h2>
          {categoryFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className="text-xs font-semibold text-brand hover:underline cursor-pointer"
            >
              عرض كل الفئات
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {report.categories.map((cat) => {
            const isSelected = categoryFilter === cat.category;
            const hasIssues = cat.issuesCount > 0;
            return (
              <button
                key={cat.category}
                type="button"
                onClick={() =>
                  setCategoryFilter((prev) => (prev === cat.category ? 'all' : cat.category))
                }
                className={`text-right p-3 rounded-lg border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-brand-border bg-brand-soft'
                    : 'border-hairline bg-elevated hover:border-hairline-strong'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink leading-snug">
                    {cat.label}
                  </span>
                  {hasIssues ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-status-warn-text shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-status-ok-text shrink-0" />
                  )}
                </div>
                <div className="mt-2 flex items-baseline justify-between font-mono tabular-nums text-[11px]">
                  <span className={hasIssues ? 'text-status-danger-text font-bold' : 'text-status-ok-text font-semibold'}>
                    {hasIssues ? `${cat.issuesCount} مشكلة` : 'سليم'}
                  </span>
                  <span className="text-ink-secondary">
                    {cat.passRatePercent}% ({cat.checkedCount})
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Actionable Issues Table */}
      <section className="bg-surface rounded-md border border-hairline overflow-hidden">
        <div className="px-4 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-ink">
              المشكلات المكتشفة ({filteredIssues.length})
            </h2>
            <div className="flex items-center gap-1 p-0.5 bg-elevated rounded-lg">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'high', label: 'عالية' },
                  { id: 'medium', label: 'متوسطة' },
                  { id: 'low', label: 'منخفضة' },
                ] as { id: DataQualitySeverity | 'all'; label: string }[]
              ).map((sev) => (
                <button
                  key={sev.id}
                  type="button"
                  onClick={() => setSeverityFilter(sev.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                    severityFilter === sev.id
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {sev.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث في المشكلات..."
              className="w-full h-8 pr-8 pl-3 text-xs bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
            />
          </div>
        </div>

        {filteredIssues.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-status-ok-text mx-auto" />
            <div className="text-sm font-bold text-ink">
              لا توجد مشكلات جودة مطابقة للفلتر الحالي
            </div>
            <p className="text-xs text-ink-secondary">
              جميع السجلات ضمن هذا النطاق مطابقة لمعايير جودة البيانات.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-hairline">
            {filteredIssues.map((iss) => (
              <div
                key={iss.id}
                className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-hover"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={SEVERITY_META[iss.severity].textClass}>
                      {SEVERITY_META[iss.severity].label}
                    </span>
                    <span className="text-ink-muted" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-semibold text-brand">{iss.categoryLabel}</span>
                    <span className="text-ink-muted" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-ink-secondary">{iss.repName}</span>
                  </div>
                  <div className="text-xs font-bold text-ink">{iss.title}</div>
                  <div className="text-[11px] text-ink-secondary leading-relaxed">{iss.details}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {iss.customerId && (
                    <button
                      type="button"
                      onClick={() => openCustomerProfile(iss.customerId!)}
                      className="h-8 px-2.5 text-xs font-medium text-ink-secondary hover:text-ink border border-hairline rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>فتح الملف</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                  {iss.canQuickFix && (
                    <button
                      type="button"
                      onClick={() => openFixModal(iss)}
                      className="h-8 px-3 text-xs font-bold text-white bg-brand hover:bg-brand-hover rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {iss.category === 'duplicate_customers' ? (
                        <GitMerge className="w-3.5 h-3.5" />
                      ) : (
                        <Wrench className="w-3.5 h-3.5" />
                      )}
                      <span>{iss.actionLabel}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Safe User-Confirmed Remediation Modal */}
      {activeIssue && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-surface rounded-lg border border-hairline shadow-xl w-full max-w-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-ink">{activeIssue.actionLabel}</h3>
                <div className="text-[11px] text-ink-secondary mt-0.5">
                  {activeIssue.categoryLabel} · {activeIssue.title}
                </div>
              </div>
              <button
                type="button"
                onClick={closeFixModal}
                aria-label="إغلاق"
                className="p-1.5 text-ink-secondary hover:text-ink rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="text-ink-secondary leading-relaxed">{activeIssue.details}</div>

              {/* 1. Duplicate Customers — Explicit Side-by-Side Confirmation */}
              {activeIssue.category === 'duplicate_customers' && dupA && dupB && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[dupA, dupB].map((c) => {
                      const isPrimary = mergePrimaryId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setMergePrimaryId(c.id)}
                          className={`text-right p-3.5 rounded-md border transition-colors cursor-pointer space-y-1 ${
                            isPrimary
                              ? 'border-brand-border bg-brand-soft'
                              : 'border-hairline bg-elevated'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-bold text-brand">
                              {c.id}
                            </span>
                            <span className="text-[11px] font-bold text-ink">
                              {isPrimary ? 'السجل الرئيسي (يُحتفظ به)' : 'سجل مكرر (يُدمج)'}
                            </span>
                          </div>
                          <div className="font-bold text-ink">{c.companyName}</div>
                          <div className="text-ink-secondary">{c.fullName}</div>
                          <div dir="ltr" className="font-mono text-ink-secondary text-right">
                            {c.primaryPhone}
                          </div>
                          <div className="text-[11px] text-ink-secondary">
                            المرحلة: {PIPELINE_STAGE_META[c.stage].label} · {c.region}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-status-danger-bg border border-status-danger-border text-status-danger-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mergeConfirmed}
                      onChange={(e) => setMergeConfirmed(e.target.checked)}
                      className="mt-0.5 accent-brand"
                    />
                    <span className="leading-relaxed">
                      أؤكد يدوياً دمج السجل المكرر داخل السجل الرئيسي المختار أعلاه، ونقل جميع الأنشطة وطلبات عروض الأسعار والمهام المرتبطة به.
                    </span>
                  </label>
                </div>
              )}

              {/* 2. Invalid Phone */}
              {activeIssue.category === 'invalid_phone' && (
                <div className="space-y-1.5">
                  <label className="block font-semibold text-ink">
                    رقم الهاتف المصري الصحيح
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={fixPhone}
                    onChange={(e) => setFixPhone(e.target.value)}
                    placeholder="010xxxxxxxx"
                    className="w-full h-9 px-3 text-right font-mono bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                  />
                </div>
              )}

              {/* 3. Unassigned Customer */}
              {activeIssue.category === 'unassigned_customer' && (
                <div className="space-y-1.5">
                  <label className="block font-semibold text-ink">
                    اختر المندوب المسؤول
                  </label>
                  <select
                    value={fixRepId}
                    onChange={(e) => setFixRepId(e.target.value)}
                    className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                  >
                    {activeReps.map((rep) => (
                      <option key={rep.id} value={rep.id}>
                        {rep.fullName} ({rep.assignedRegions.slice(0, 2).join('، ')})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 4. Missing Stage */}
              {activeIssue.category === 'missing_stage' && (
                <div className="space-y-1.5">
                  <label className="block font-semibold text-ink">مرحلة البيع الصحيحة</label>
                  <select
                    value={fixStage}
                    onChange={(e) => setFixStage(e.target.value as PipelineStage)}
                    className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                  >
                    {ALL_PIPELINE_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {PIPELINE_STAGE_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 5. Opportunity Without Follow-up */}
              {activeIssue.category === 'opportunity_no_followup' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="block font-semibold text-ink">
                      تاريخ المتابعة القادم
                    </label>
                    <input
                      type="date"
                      min={getTodayISO()}
                      value={fixDate}
                      onChange={(e) => setFixDate(e.target.value)}
                      className="w-full h-9 px-3 font-mono bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fixCreateTask}
                      onChange={(e) => setFixCreateTask(e.target.checked)}
                      className="accent-brand"
                    />
                    <span>إنشاء مهمة متابعة مرتبطة للمندوب في نفس التاريخ</span>
                  </label>
                </div>
              )}

              {/* 6. Quote Missing Validity Date */}
              {activeIssue.category === 'quote_missing_validity' && (
                <div className="space-y-1.5">
                  <label className="block font-semibold text-ink">
                    تاريخ صلاحية طلب عرض السعر (بدون أسعار منشورة)
                  </label>
                  <input
                    type="date"
                    value={fixDate}
                    onChange={(e) => setFixDate(e.target.value)}
                    className="w-full h-9 px-3 font-mono bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                  />
                </div>
              )}

              {/* 7. Order Without Quote */}
              {activeIssue.category === 'order_without_quote' && (
                <div className="space-y-3">
                  {customerQuotesForOrderFix.length > 0 ? (
                    <div className="space-y-1.5">
                      <label className="block font-semibold text-ink">
                        اختر طلب عرض سعر قائم لنفس العميل
                      </label>
                      <select
                        value={fixQuoteId}
                        onChange={(e) => setFixQuoteId(e.target.value)}
                        className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                      >
                        {customerQuotesForOrderFix.map((q) => (
                          <option key={q.id} value={q.id}>
                            {q.quoteNumber} · إصدار {formatEgyptDate(q.issueDate)} · صلاحية{' '}
                            {q.validUntil} ({QUOTE_STATUS_META[q.status].label})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="p-3 rounded-lg bg-elevated border border-hairline space-y-2">
                      <div className="text-ink-secondary">
                        لا يوجد طلب عرض سعر مسجل لهذا العميل حالياً. يمكنك إنشاء طلب عرض سعر مرجعي (بتاريخ إصدار وصلاحية فقط، بدون سعر منشور) ثم ربطه بالأوردر.
                      </div>
                      {activeIssue.customerId && (
                        <button
                          type="button"
                          onClick={() => {
                            const cid = activeIssue.customerId!;
                            closeFixModal();
                            navigateTo('quotes', { preselectedQuoteCustomerId: cid });
                          }}
                          className="h-8 px-3 text-xs font-bold text-brand bg-surface border border-brand-border rounded-lg hover:bg-brand-soft cursor-pointer"
                        >
                          إنشاء طلب عرض سعر لهذا العميل
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 8. Payment Without Order */}
              {activeIssue.category === 'payment_without_order' && (
                <div className="space-y-2">
                  {customerOrdersForPaymentFix.length > 0 ? (
                    <div className="space-y-1.5">
                      <label className="block font-semibold text-ink">
                        اختر الأوردر المرتبط بهذا السجل
                      </label>
                      <select
                        value={fixOrderId}
                        onChange={(e) => setFixOrderId(e.target.value)}
                        className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                      >
                        {customerOrdersForPaymentFix.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.orderNumber} · تسليم {o.scheduledDeliveryDate} (
                            {ORDER_STATUS_META[o.status].label})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="p-3 rounded-lg bg-elevated border border-hairline text-ink-secondary">
                      لا يوجد أوردر نشط مسجل لهذا العميل حالياً لربط سجل الدفعة به. يرجى مراجعة ملف العميل أولاً.
                    </div>
                  )}
                </div>
              )}

              {/* 9. Incomplete Loss Reason */}
              {activeIssue.category === 'incomplete_loss_reason' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="block font-semibold text-ink">سبب الخسارة الرسمي</label>
                    <select
                      value={fixLossCode}
                      onChange={(e) => setFixLossCode(e.target.value as LossReasonCode)}
                      className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                    >
                      {(Object.keys(LOSS_REASON_LABELS) as LossReasonCode[]).map((code) => (
                        <option key={code} value={code}>
                          {LOSS_REASON_LABELS[code]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-semibold text-ink">
                      تفاصيل سبب الخسارة (10 أحرف على الأقل)
                    </label>
                    <textarea
                      rows={3}
                      value={fixNotes}
                      onChange={(e) => setFixNotes(e.target.value)}
                      placeholder="اكتب السبب الفعلي لخسارة الفرصة بدون أرقام أسعار..."
                      className="w-full p-2.5 bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                    />
                  </div>
                </div>
              )}

              {/* 10. Unclear Notes */}
              {activeIssue.category === 'unclear_notes' && (
                <div className="space-y-1.5">
                  <label className="block font-semibold text-ink">
                    ملاحظة واضحة ومفيدة (12 حرفاً على الأقل)
                  </label>
                  <textarea
                    rows={3}
                    value={fixNotes}
                    onChange={(e) => setFixNotes(e.target.value)}
                    placeholder="وثّق احتياج العميل أو نتيجة التواصل والخطوة القادمة بوضوح..."
                    className="w-full p-2.5 bg-elevated border border-hairline rounded-lg focus:outline-none focus:border-brand"
                  />
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-hairline flex flex-wrap items-center justify-between gap-2 bg-elevated">
              <div>
                {activeIssue.category === 'duplicate_customers' && (
                  <button
                    type="button"
                    onClick={handleDismissDuplicate}
                    className="h-8 px-3 text-xs font-semibold text-ink-secondary hover:text-ink border border-hairline bg-surface rounded-lg cursor-pointer"
                  >
                    ليس مكرراً (تجاهل)
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeFixModal}
                  className="h-8 px-3.5 text-xs font-medium text-ink-secondary hover:text-ink rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleApplyFix}
                  disabled={
                    (activeIssue.category === 'duplicate_customers' && !mergeConfirmed) ||
                    (activeIssue.category === 'order_without_quote' &&
                      customerQuotesForOrderFix.length === 0) ||
                    (activeIssue.category === 'payment_without_order' &&
                      customerOrdersForPaymentFix.length === 0)
                  }
                  className="h-8 px-4 text-xs font-bold text-white bg-brand hover:bg-brand-hover disabled:opacity-45 disabled:cursor-not-allowed rounded-lg cursor-pointer"
                >
                  {activeIssue.category === 'duplicate_customers'
                    ? 'تأكيد الدمج النهائي'
                    : 'حفظ المعالجة'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
