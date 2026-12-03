import React, { useMemo, useState } from 'react';
import {
  Flame,
  ThermometerSun,
  Sprout,
  Clock,
  SlidersHorizontal,
  Search,
  CheckCircle2,
  UserCheck,
  FileText,
  ArrowUpLeft,
  Info,
  X,
  Phone,
  Building2,
  MapPin,
  GitBranch,
} from 'lucide-react';
import { LeadScoreProfile, LeadScoreTier } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import {
  LEAD_SCORE_TIER_META,
  leadScoringService,
  RankedLeadRow,
} from '../services/leadScoringService';
import { followUpSequenceService } from '../services/followUpSequenceService';
import { salesService } from '../services/salesService';
import {
  CUSTOMER_TYPE_LABELS,
  PIPELINE_STAGE_META,
  toTelUrl,
} from '../utils/formatters';

export function HotLeadsView() {
  const { currentUser } = useAuth();
  const { db, setDatabase, notify, navigateTo, openCustomerProfile } = useCRM();

  const [tierFilter, setTierFilter] = useState<LeadScoreTier | 'all'>('all');
  const [repFilter, setRepFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [excludeLost, setExcludeLost] = useState(true);
  const [editingRow, setEditingRow] = useState<RankedLeadRow | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const allScored = useMemo(() => {
    if (!currentUser) return [];
    return leadScoringService.getRankedCustomers(db, currentUser, { excludeLost });
  }, [db, currentUser, excludeLost]);

  const filteredRows = useMemo(() => {
    if (!currentUser) return [];
    return leadScoringService.getRankedCustomers(db, currentUser, {
      tier: tierFilter,
      repId: repFilter,
      search,
      excludeLost,
    });
  }, [db, currentUser, tierFilter, repFilter, search, excludeLost]);

  const counts = useMemo(() => {
    const hot = allScored.filter((r) => r.breakdown.tier === 'hot').length;
    const warm = allScored.filter((r) => r.breakdown.tier === 'warm').length;
    const nurture = allScored.filter((r) => r.breakdown.tier === 'nurture').length;
    const low = allScored.filter((r) => r.breakdown.tier === 'low').length;
    const avg =
      allScored.length > 0
        ? Math.round(allScored.reduce((s, r) => s + r.breakdown.totalScore, 0) / allScored.length)
        : 0;
    return { hot, warm, nurture, low, avg, total: allScored.length };
  }, [allScored]);

  const reps = useMemo(
    () => db.users.filter((u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive),
    [db.users]
  );

  if (!currentUser) return null;

  const handleQuickEnroll = (row: RankedLeadRow) => {
    const seqType = followUpSequenceService.recommendSequenceTypeForCustomer(row.customer);
    const linkedQuote =
      seqType === 'quote_followup'
        ? db.quotes.find((q) => q.customerId === row.customer.id && q.status === 'issued')
        : undefined;
    const res = followUpSequenceService.enrollCustomer(
      {
        customerId: row.customer.id,
        sequenceType: seqType,
        quoteId: linkedQuote?.id,
        createFirstTaskImmediately: true,
      },
      currentUser
    );
    if (res.error) {
      notify(res.error, 'info');
      return;
    }
    setDatabase(res.db);
    notify(`تم إدراج ${row.customer.companyName} في مخطط المتابعات وإنشاء أول مهمة مقترحة.`);
  };

  const handleHandoverToOdoo = (row: RankedLeadRow) => {
    const res = salesService.handoverToOdoo(
      row.customer.id,
      currentUser,
      'تم التعاقد وتحويل العميل الساخن إلى Odoo.'
    );
    setDatabase(res.db);
    notify(`تم التعاقد وتحويل «${row.customer.companyName}» إلى Odoo بنجاح.`);
  };

  return (
    <div className="space-y-4">
      {/* Calm Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-bold text-ink">
            العملاء ذات الأولوية — Hot Leads
          </h1>
          <p className="text-[12px] text-ink-secondary mt-0.5">
            تقييم شفاف من 100 نقطة بدون أسعار منشورة — متوسط التقييم:{' '}
            <strong className="font-mono text-ink">{counts.avg}/100</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigateTo('followup_planner')}
            className="h-8 px-3 bg-surface hover:bg-hover border border-hairline text-ink text-[12px] font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
          >
            <GitBranch className="w-3.5 h-3.5 text-brand" />
            <span>مخطط المتابعات</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('lead_inbox')}
            className="h-8 px-3 bg-brand hover:bg-brand-hover text-white text-[12px] font-semibold rounded-lg transition-colors cursor-pointer"
          >
            صندوق العملاء
          </button>
        </div>
      </div>

      {/* Compact Tier KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            id: 'hot' as const,
            title: 'Hot — أولوية قصوى',
            range: '80 – 100',
            count: counts.hot,
            icon: Flame,
            iconBg: 'bg-status-danger-bg text-status-danger-text',
            valueColor: 'text-status-danger-text',
          },
          {
            id: 'warm' as const,
            title: 'Warm — فرص دافئة',
            range: '60 – 79',
            count: counts.warm,
            icon: ThermometerSun,
            iconBg: 'bg-brand-soft text-brand',
            valueColor: 'text-brand',
          },
          {
            id: 'nurture' as const,
            title: 'Nurture — تأهيل',
            range: '40 – 59',
            count: counts.nurture,
            icon: Sprout,
            iconBg: 'bg-brand-soft text-brand',
            valueColor: 'text-brand',
          },
          {
            id: 'low' as const,
            title: 'Low — منخفضة',
            range: 'أقل من 40',
            count: counts.low,
            icon: Clock,
            iconBg: 'bg-elevated text-ink-secondary',
            valueColor: 'text-ink-secondary',
          },
        ].map((card) => {
          const Icon = card.icon;
          const active = tierFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setTierFilter(active ? 'all' : card.id)}
              className={`bg-surface rounded-md border p-3 text-right transition-colors cursor-pointer flex items-center gap-3 ${
                active
                  ? 'border-brand bg-elevated'
                  : 'border-hairline hover:border-hairline-strong'
              }`}
            >
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${card.iconBg}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-ink-secondary truncate">{card.title}</div>
                <div className="flex items-baseline gap-2">
                  <span className={`text-[18px] font-bold font-mono tabular-nums ${card.valueColor}`}>
                    {card.count}
                  </span>
                  <span className="text-[10px] text-ink-muted">{card.range}</span>
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Filter Bar */}
      <section className="bg-surface rounded-lg border border-hairline p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `الكل (${counts.total})` },
              { id: 'hot', label: `Hot (${counts.hot})` },
              { id: 'warm', label: `Warm (${counts.warm})` },
              { id: 'nurture', label: `Nurture (${counts.nurture})` },
              { id: 'low', label: `Low Priority (${counts.low})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTierFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                tierFilter === tab.id
                  ? 'bg-brand text-white'
                  : 'bg-elevated text-ink-secondary hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالشركة، الاسم، المنطقة، الهاتف..."
              className="w-full h-9 pr-9 pl-3 text-xs bg-elevated border border-hairline rounded-md focus:border-brand focus:bg-elevated focus:outline-none"
            />
          </div>

          {currentUser.role !== 'SALES_REPRESENTATIVE' && (
            <select
              value={repFilter}
              onChange={(e) => setRepFilter(e.target.value)}
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md text-ink font-semibold focus:border-brand focus:outline-none"
            >
              <option value="all">جميع المندوبين</option>
              {reps.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fullName}
                </option>
              ))}
            </select>
          )}

          <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              checked={excludeLost}
              onChange={(e) => setExcludeLost(e.target.checked)}
              className="rounded border-hairline"
            />
            <span>استبعاد الصفقات الخاسرة</span>
          </label>
        </div>
      </section>

      {/* Ranked Lead Cards (Calm, Minimal, Expandable) */}
      <section className="space-y-2.5">
        {filteredRows.map((row) => {
          const { customer, breakdown } = row;
          const tierMeta = LEAD_SCORE_TIER_META[breakdown.tier];
          const isExpanded = expandedId === customer.id;

          return (
            <article
              key={customer.id}
              className="bg-surface rounded-md border border-hairline p-3.5 transition-colors hover:border-hairline-strong"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Compact Score Badge + Essential Lead Summary */}
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div
                    className={`w-11 h-11 rounded-md ${tierMeta.bgClass} flex flex-col items-center justify-center shrink-0 border border-black/5`}
                  >
                    <span className={`text-[15px] font-bold font-mono tabular-nums leading-none ${tierMeta.textClass}`}>
                      {breakdown.totalScore}
                    </span>
                    <span className="text-[9px] text-ink-secondary mt-0.5">/100</span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openCustomerProfile(customer.id)}
                        className="text-[14px] font-bold text-ink hover:text-brand transition-colors cursor-pointer text-right"
                      >
                        {customer.companyName}
                      </button>
                      <span className={`text-[11px] font-bold ${tierMeta.textClass}`}>
                        · {tierMeta.shortLabel}
                      </span>
                      <span className="text-[11px] text-ink-secondary">
                        · {PIPELINE_STAGE_META[customer.stage].label}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-secondary">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3 h-3" />
                        {customer.fullName} ({CUSTOMER_TYPE_LABELS[customer.customerType]})
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        {customer.region}
                      </span>
                      <a
                        href={toTelUrl(customer.primaryPhone)}
                        dir="ltr"
                        className="inline-flex items-center gap-1 font-mono text-brand hover:underline"
                      >
                        <Phone className="w-3 h-3" />
                        {customer.primaryPhone}
                      </a>
                      <span>المندوب: <strong className="text-ink-secondary">{row.repName}</strong></span>
                    </div>

                    {/* Top 3 concise reasons only */}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-secondary">
                      {breakdown.summaryReasons.slice(0, 3).map((reason, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-status-ok-text shrink-0" />
                          <span>{reason}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Clear Focused Actions including prominent "تجهيز عرض سعر احترافي" */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      navigateTo('quotes', { preselectedQuoteCustomerId: customer.id })
                    }
                    className="h-8 px-3 bg-brand hover:bg-brand-hover text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
                    title="إنشاء طلب عرض سعر احترافي بتاريخ إصدار وصلاحية فقط (بدون أسعار منشورة)"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>تجهيز عرض سعر احترافي</span>
                  </button>

                  {(customer.stage === 'quote' || customer.stage === 'negotiation') && (
                    <button
                      type="button"
                      onClick={() => handleHandoverToOdoo(row)}
                      className="h-8 px-2.5 bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>تم التعاقد - Odoo</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : customer.id)}
                    className="h-8 px-2.5 bg-elevated hover:bg-hover border border-hairline text-ink-secondary text-[11px] font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    {isExpanded ? 'إخفاء' : 'عرض المزيد'}
                  </button>
                </div>
              </div>

              {/* Folded Secondary Details + Secondary Actions behind "عرض المزيد" */}
              {isExpanded && (
                <div className="mt-3 pt-3 border-t border-hairline space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {breakdown.dimensions.map((dim) => {
                      const pct = Math.round((dim.score / dim.maxScore) * 100);
                      return (
                        <div key={dim.key} className="bg-elevated border border-hairline rounded-lg p-2">
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="text-ink-secondary font-semibold truncate">{dim.label}</span>
                            <span className="font-mono font-bold text-ink shrink-0">
                              {dim.score}/{dim.maxScore}
                            </span>
                          </div>
                          <div className="mt-1 h-1 bg-hover rounded-full overflow-hidden">
                            <div
                              style={{ width: `${pct}%` }}
                              className={`h-full rounded-full ${tierMeta.barClass}`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {row.profile?.manualAdjustmentNotes && (
                    <div className="px-3 py-2 rounded-lg bg-status-warn-bg border border-status-warn-border text-[11px] text-status-warn-text">
                      <strong>ملاحظة التقييم:</strong> {row.profile.manualAdjustmentNotes}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-[11px] text-ink-secondary">
                      طلبات عروض: <strong className="font-mono text-ink">{row.quotesCount}</strong> · زيارات:{' '}
                      <strong className="font-mono text-ink">{row.visitsCount}</strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingRow(row)}
                        className="h-7 px-2.5 bg-brand hover:bg-brand-hover text-white text-[11px] font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        <span>تعديل التقييم</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickEnroll(row)}
                        className="h-7 px-2.5 bg-brand-soft hover:bg-brand-soft text-brand text-[11px] font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1"
                      >
                        <GitBranch className="w-3 h-3" />
                        <span>إدراج في تسلسل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openCustomerProfile(customer.id)}
                        className="h-7 px-2.5 bg-elevated hover:bg-hover text-ink text-[11px] font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>الملف الكامل</span>
                        <ArrowUpLeft className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </article>
          );
        })}

        {filteredRows.length === 0 && (
          <div className="bg-surface rounded-lg border border-hairline py-14 text-center text-sm text-ink-secondary">
            لا يوجد عملاء مطابقون لمعايير التصفية الحالية.
          </div>
        )}
      </section>

      {/* Edit Qualification Signals Modal */}
      {editingRow && (
        <EditLeadScoreModal
          row={editingRow}
          onClose={() => setEditingRow(null)}
          onSaved={(nextDb) => {
            setDatabase(nextDb);
            setEditingRow(null);
            notify(`تم تحديث معطيات وتصنيف العميل «${editingRow.customer.companyName}» بنجاح.`);
          }}
        />
      )}
    </div>
  );
}

function EditLeadScoreModal({
  row,
  onClose,
  onSaved,
}: {
  row: RankedLeadRow;
  onClose: () => void;
  onSaved: (db: ReturnType<typeof leadScoringService.saveLeadScoreProfile>) => void;
}) {
  const { currentUser } = useAuth();
  const p = row.profile;

  const [hasActiveProject, setHasActiveProject] = useState<boolean>(Boolean(p?.hasActiveProject));
  const [seriousnessLevel, setSeriousnessLevel] = useState<
    NonNullable<LeadScoreProfile['seriousnessLevel']>
  >(p?.seriousnessLevel ?? 'high');
  const [quantityClarity, setQuantityClarity] = useState<
    NonNullable<LeadScoreProfile['quantityClarity']>
  >(p?.quantityClarity ?? (row.customer.estimatedQuantity > 0 ? 'estimated' : 'vague'));
  const [purchaseTimeline, setPurchaseTimeline] = useState<
    NonNullable<LeadScoreProfile['purchaseTimeline']>
  >(p?.purchaseTimeline ?? 'within_month');
  const [engagementLevel, setEngagementLevel] = useState<
    NonNullable<LeadScoreProfile['engagementLevel']>
  >(p?.engagementLevel ?? 'moderate');
  const [opportunityScale, setOpportunityScale] = useState<
    NonNullable<LeadScoreProfile['opportunityScale']>
  >(p?.opportunityScale ?? 'medium');
  const [decisionMakerRole, setDecisionMakerRole] = useState<
    NonNullable<LeadScoreProfile['decisionMakerRole']>
  >(p?.decisionMakerRole ?? 'unknown');
  const [notes, setNotes] = useState(p?.manualAdjustmentNotes ?? '');

  if (!currentUser) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextDb = leadScoringService.saveLeadScoreProfile(
      row.customer.id,
      {
        hasActiveProject,
        seriousnessLevel,
        quantityClarity,
        purchaseTimeline,
        engagementLevel,
        opportunityScale,
        decisionMakerRole,
        manualAdjustmentNotes: notes.trim(),
      },
      currentUser
    );
    onSaved(nextDb);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-surface rounded-lg border border-hairline shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="p-5 border-b border-hairline flex items-center justify-between gap-3 sticky top-0 bg-surface z-10">
          <div>
            <h2 className="text-base font-extrabold text-ink">
              تحديث معطيات التقييم — {row.customer.companyName}
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              سجّل فقط المعلومات المؤكدة بعد التواصل أو الزيارة الميدانية لإعادة احتساب الدرجة بدقة (بدون أي أسعار)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 text-ink-secondary hover:text-ink cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <label className="flex items-center gap-2.5 p-3 rounded-md bg-elevated border border-hairline cursor-pointer">
            <input
              type="checkbox"
              checked={hasActiveProject}
              onChange={(e) => setHasActiveProject(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            <span className="text-xs font-bold text-ink">
              العميل لديه مشروع قائم ومؤكد حالياً (يساهم في معيار جدية الشراء)
            </span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                1. جدية الشراء (حتى 25 نقطة)
              </label>
              <select
                value={seriousnessLevel}
                onChange={(e) => setSeriousnessLevel(e.target.value as typeof seriousnessLevel)}
                className="w-full h-10 px-3 text-xs bg-surface border border-hairline rounded-md"
              >
                <option value="confirmed">مؤكدة — مشروع قائم وجاهز للتوريد</option>
                <option value="high">عالية — اهتمام واضح وخطوات فعلية</option>
                <option value="moderate">متوسطة — قيد الدراسة</option>
                <option value="unclear">غير واضحة بعد</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                2. وضوح الكمية والاحتياج (حتى 20 نقطة)
              </label>
              <select
                value={quantityClarity}
                onChange={(e) => setQuantityClarity(e.target.value as typeof quantityClarity)}
                className="w-full h-10 px-3 text-xs bg-surface border border-hairline rounded-md"
              >
                <option value="exact">كمية ومواصفات محددة بدقة</option>
                <option value="estimated">كمية تقديرية مبدئية</option>
                <option value="vague">الكمية غير واضحة بعد</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                3. توقيت الشراء المستهدف (حتى 15 نقطة)
              </label>
              <select
                value={purchaseTimeline}
                onChange={(e) => setPurchaseTimeline(e.target.value as typeof purchaseTimeline)}
                className="w-full h-10 px-3 text-xs bg-surface border border-hairline rounded-md"
              >
                <option value="within_week">خلال أسبوع (عاجل)</option>
                <option value="within_month">خلال شهر</option>
                <option value="within_quarter">خلال 1 إلى 3 أشهر</option>
                <option value="flexible">مرن / غير محدد حالياً</option>
                <option value="unknown">غير معروف بعد</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                4. مستوى التفاعل مع المندوب (حتى 15 نقطة)
              </label>
              <select
                value={engagementLevel}
                onChange={(e) => setEngagementLevel(e.target.value as typeof engagementLevel)}
                className="w-full h-10 px-3 text-xs bg-surface border border-hairline rounded-md"
              >
                <option value="responsive">متفاعل وسريع الاستجابة</option>
                <option value="moderate">تفاعل متوسط</option>
                <option value="slow">استجابة بطيئة</option>
                <option value="no_reply">لا يرد على المحاولات الأخيرة</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                5. حجم الفرصة التجارية بالكميات (حتى 15 نقطة)
              </label>
              <select
                value={opportunityScale}
                onChange={(e) => setOpportunityScale(e.target.value as typeof opportunityScale)}
                className="w-full h-10 px-3 text-xs bg-surface border border-hairline rounded-md"
              >
                <option value="strategic">استراتيجية — توريد كبير متعدد المراحل</option>
                <option value="large">كبيرة — كميات مرتفعة</option>
                <option value="medium">متوسطة — مشروع قياسي</option>
                <option value="small">محدودة — كمية صغيرة</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                6. جاهزية اتخاذ القرار (حتى 10 نقاط)
              </label>
              <select
                value={decisionMakerRole}
                onChange={(e) => setDecisionMakerRole(e.target.value as typeof decisionMakerRole)}
                className="w-full h-10 px-3 text-xs bg-surface border border-hairline rounded-md"
              >
                <option value="decision_maker">صاحب قرار الشراء المباشر</option>
                <option value="influencer">مؤثر فني / مهندس استشاري</option>
                <option value="researcher">مسؤول جمع بيانات فقط</option>
                <option value="unknown">غير موثق بعد</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">
              ملاحظات التوثيق (حقائق مؤكدة من المكالمة أو الزيارة)
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: تم تأكيد جاهزية الموقع وتحديد كمية الطوب المطلوبة مع مدير المشتريات..."
              className="w-full p-3 text-xs bg-surface border border-hairline rounded-md focus:border-brand focus:outline-none"
            />
          </div>

          <div className="pt-3 border-t border-hairline flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-md border border-hairline text-xs font-bold text-ink-secondary hover:bg-hover cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-md bg-brand hover:bg-brand-hover text-white text-xs font-bold cursor-pointer"
            >
              حفظ وإعادة احتساب الدرجة
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
