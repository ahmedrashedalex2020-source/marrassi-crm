import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  SlidersHorizontal,
  Download,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Sparkles,
  Check,
  ExternalLink,
  Info,
} from 'lucide-react';
import { OpenPipelineStage, StageProbabilityConfig } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import {
  DEFAULT_STAGE_PROBABILITIES,
  OPEN_FORECAST_STAGES,
  salesForecastService,
} from '../services/salesForecastService';
import {
  EGYPT_REGIONS,
  exportRowsToCSV,
  formatEgyptDateTime,
  formatNumber,
  PIPELINE_STAGE_META,
} from '../utils/formatters';

type ForecastTab = 'monthly' | 'by_rep' | 'by_product' | 'by_region' | 'opportunities';

export function SalesForecastView() {
  const { currentUser } = useAuth();
  const { db, setDatabase, openCustomerProfile, notify } = useCRM();

  const [activeTab, setActiveTab] = useState<ForecastTab>('monthly');
  const [repFilter, setRepFilter] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [showProbEditor, setShowProbEditor] = useState(false);
  const [showStageDetails, setShowStageDetails] = useState(false);

  const canEditProbabilities =
    currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'SALES_MANAGER';

  const report = useMemo(() => {
    if (!currentUser) return null;
    return salesForecastService.computeForecast(db, currentUser, {
      repId: repFilter,
      region: regionFilter,
      productId: productFilter,
    });
  }, [db, currentUser, repFilter, regionFilter, productFilter]);

  const [draftProbs, setDraftProbs] = useState<Pick<StageProbabilityConfig, OpenPipelineStage>>(
    () => ({
      new: db.forecastStageProbabilities?.new ?? DEFAULT_STAGE_PROBABILITIES.new,
      contacted: db.forecastStageProbabilities?.contacted ?? DEFAULT_STAGE_PROBABILITIES.contacted,
      qualification:
        db.forecastStageProbabilities?.qualification ?? DEFAULT_STAGE_PROBABILITIES.qualification,
      quote: db.forecastStageProbabilities?.quote ?? DEFAULT_STAGE_PROBABILITIES.quote,
      negotiation:
        db.forecastStageProbabilities?.negotiation ?? DEFAULT_STAGE_PROBABILITIES.negotiation,
    })
  );

  if (!currentUser || !report) return null;

  const activeReps = db.users.filter((u) => u.isActive && u.role === 'SALES_REPRESENTATIVE');

  const openEditorWithCurrent = () => {
    setDraftProbs({
      new: report.probabilities.new,
      contacted: report.probabilities.contacted,
      qualification: report.probabilities.qualification,
      quote: report.probabilities.quote,
      negotiation: report.probabilities.negotiation,
    });
    setShowProbEditor((prev) => !prev);
  };

  const handleSaveProbabilities = () => {
    const nextDb = salesForecastService.updateStageProbabilities(draftProbs, currentUser);
    setDatabase(nextDb);
    setShowProbEditor(false);
    notify('تم تحديث احتماليات الإغلاق حسب المرحلة وإعادة احتساب التوقع المرجّح.', 'success');
  };

  const handleApplyHistorical = () => {
    const suggested: Pick<StageProbabilityConfig, OpenPipelineStage> = {
      new:
        report.historicalSuggestions.find((s) => s.stage === 'new')?.suggestedProbability ??
        DEFAULT_STAGE_PROBABILITIES.new,
      contacted:
        report.historicalSuggestions.find((s) => s.stage === 'contacted')?.suggestedProbability ??
        DEFAULT_STAGE_PROBABILITIES.contacted,
      qualification:
        report.historicalSuggestions.find((s) => s.stage === 'qualification')
          ?.suggestedProbability ?? DEFAULT_STAGE_PROBABILITIES.qualification,
      quote:
        report.historicalSuggestions.find((s) => s.stage === 'quote')?.suggestedProbability ??
        DEFAULT_STAGE_PROBABILITIES.quote,
      negotiation:
        report.historicalSuggestions.find((s) => s.stage === 'negotiation')?.suggestedProbability ??
        DEFAULT_STAGE_PROBABILITIES.negotiation,
    };
    setDraftProbs(suggested);
    notify('تم تعبئة الاحتماليات المقترحة من البيانات التاريخية — اضغط «حفظ الاحتماليات» للاعتماد.', 'info');
  };

  const handleResetDefaults = () => {
    setDraftProbs({
      new: DEFAULT_STAGE_PROBABILITIES.new,
      contacted: DEFAULT_STAGE_PROBABILITIES.contacted,
      qualification: DEFAULT_STAGE_PROBABILITIES.qualification,
      quote: DEFAULT_STAGE_PROBABILITIES.quote,
      negotiation: DEFAULT_STAGE_PROBABILITIES.negotiation,
    });
  };

  const handleExportCSV = () => {
    const headers = [
      'البعد',
      'الاسم / الفترة',
      'فرص مفتوحة',
      'صفقات مرجحة (Weighted)',
      'صفقات مؤكدة (Odoo)',
      'Best Case',
      'Expected Case',
      'Worst Case',
    ];
    const rows: (string | number)[][] = [
      ...report.monthlyForecast.map((m) => [
        'شهري',
        m.monthLabel,
        m.openOpportunitiesCount,
        m.weightedOpenDeals,
        m.confirmedDealsCount,
        m.bestCaseTotal,
        m.expectedCaseTotal,
        m.worstCaseTotal,
      ]),
      ...report.byRep.map((r) => [
        'مندوب',
        r.repName,
        r.openOpportunitiesCount,
        r.weightedOpenDeals,
        r.confirmedDealsCount,
        r.bestCaseTotal,
        r.expectedCaseTotal,
        r.worstCaseTotal,
      ]),
    ];
    exportRowsToCSV('marasi-sales-forecast', headers, rows);
    notify('تم تصدير تقرير توقع المبيعات (بدون أسعار) بصيغة CSV.', 'success');
  };

  const maxScenarioTotal = Math.max(
    1,
    report.scenarios.best.totalProjectedDeals,
    report.scenarios.expected.totalProjectedDeals,
    report.scenarios.worst.totalProjectedDeals
  );

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-brand" />
            <h1 className="text-lg font-extrabold text-ink">توقع المبيعات (Sales Forecast)</h1>
          </div>
          <p className="text-xs text-ink-secondary mt-1">
            توقع حجم الصفقات والكميات عبر خط الفرص المرجّح (Weighted Pipeline) — بدون أسعار منشورة، وبفصل تام بين الفرص المفتوحة والصفقات المؤكدة المُسلَّمة إلى Odoo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openEditorWithCurrent}
            className="h-9 px-3.5 text-xs font-semibold text-ink bg-surface hover:bg-hover border border-hairline rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-brand" />
            <span>{canEditProbabilities ? 'احتماليات مراحل البيع' : 'عرض احتماليات المراحل'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="h-9 px-3.5 text-xs font-semibold text-ink-secondary bg-surface hover:bg-hover border border-hairline rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير CSV</span>
          </button>
        </div>
      </div>

      {/* Clear Estimation & Anti-Double-Counting Notice */}
      <div className="bg-elevated border border-hairline rounded-md px-4 py-3 flex items-start gap-2.5 text-xs text-ink-secondary">
        <Info className="w-4 h-4 text-brand shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="text-ink">ملاحظة منهجية:</strong> جميع التوقعات المعروضة{' '}
          <strong className="text-ink">تقديرية</strong> مبنية على عدد الفرص والكميات التقديرية × احتمالية كل مرحلة، وليست إيرادات مؤكدة. يتم استبعاد الصفقات المؤكدة والأوردرات المُسلَّمة إلى Odoo تلقائياً من الفرص المفتوحة لعدم احتساب أي صفقة مرتين
          {report.excludedConfirmedFromOpenCount > 0 && (
            <span>
              {' '}
              (تم استبعاد {report.excludedConfirmedFromOpenCount} سجل له أوردر مؤكد تلقائياً من الفرص المفتوحة)
            </span>
          )}
          .
        </div>
      </div>

      {/* Collapsible Stage Probabilities Editor */}
      {showProbEditor && (
        <section className="bg-surface rounded-md border border-brand-border p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
            <div>
              <h2 className="text-sm font-bold text-ink">
                احتمالية الإغلاق المرتبطة بمراحل البيع
              </h2>
              <p className="text-[11px] text-ink-secondary mt-0.5">
                معادلة Weighted Pipeline = الفرصة المفتوحة × احتمالية مرحلتها (%).
                {report.probabilities.updatedAt && (
                  <span>
                    {' '}
                    · آخر تعديل بواسطة {report.probabilities.updatedByName} في{' '}
                    {formatEgyptDateTime(report.probabilities.updatedAt)}
                  </span>
                )}
              </p>
            </div>

            {canEditProbabilities && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyHistorical}
                  className="h-8 px-3 text-xs font-semibold text-brand bg-brand-soft hover:bg-brand-soft border border-brand-border rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>تطبيق المقترح التاريخي</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="h-8 px-3 text-xs font-medium text-ink-secondary hover:text-ink border border-hairline rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>افتراضي</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {OPEN_FORECAST_STAGES.map((stage) => {
              const hist = report.historicalSuggestions.find((h) => h.stage === stage);
              return (
                <div
                  key={stage}
                  className="p-3 rounded-lg border border-hairline bg-elevated space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">
                      {PIPELINE_STAGE_META[stage].label}
                    </span>
                    <span className="text-xs font-mono font-bold tabular-nums text-brand">
                      {draftProbs[stage]}%
                    </span>
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    disabled={!canEditProbabilities}
                    value={draftProbs[stage]}
                    onChange={(e) =>
                      setDraftProbs((prev) => ({ ...prev, [stage]: Number(e.target.value) }))
                    }
                    className="w-full accent-brand cursor-pointer disabled:opacity-50"
                  />

                  <div className="flex items-center justify-between text-[11px] text-ink-secondary font-mono tabular-nums">
                    <span>المقترح تاريخياً:</span>
                    <strong className="text-ink">{hist?.suggestedProbability ?? 0}%</strong>
                  </div>
                  <div className="text-[10px] text-ink-secondary leading-snug">
                    {hist?.basisNote}
                  </div>
                </div>
              );
            })}
          </div>

          {canEditProbabilities && (
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
              <button
                type="button"
                onClick={() => setShowProbEditor(false)}
                className="h-8 px-3.5 text-xs font-medium text-ink-secondary hover:text-ink rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveProbabilities}
                className="h-8 px-4 text-xs font-bold text-white bg-brand hover:bg-brand-hover rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>حفظ الاحتماليات</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Calm Filter Bar */}
      <div className="bg-surface rounded-md border border-hairline px-4 py-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="fc-rep" className="text-xs font-semibold text-ink-secondary whitespace-nowrap">
            المندوب:
          </label>
          <select
            id="fc-rep"
            value={repFilter}
            onChange={(e) => setRepFilter(e.target.value)}
            className="h-8 px-2.5 text-xs bg-elevated border border-hairline rounded-lg text-ink focus:outline-none focus:border-brand"
          >
            <option value="all">جميع المندوبين</option>
            {activeReps.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
            <option value="unassigned">غير مسند</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="fc-region" className="text-xs font-semibold text-ink-secondary whitespace-nowrap">
            المنطقة:
          </label>
          <select
            id="fc-region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="h-8 px-2.5 text-xs bg-elevated border border-hairline rounded-lg text-ink focus:outline-none focus:border-brand"
          >
            <option value="all">جميع المناطق</option>
            {EGYPT_REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="fc-prod" className="text-xs font-semibold text-ink-secondary whitespace-nowrap">
            المنتج:
          </label>
          <select
            id="fc-prod"
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            className="h-8 px-2.5 text-xs bg-elevated border border-hairline rounded-lg text-ink focus:outline-none focus:border-brand"
          >
            <option value="all">جميع المنتجات</option>
            {db.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {(repFilter !== 'all' || regionFilter !== 'all' || productFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setRepFilter('all');
              setRegionFilter('all');
              setProductFilter('all');
            }}
            className="text-xs font-semibold text-brand hover:underline cursor-pointer mr-auto"
          >
            مسح الفلاتر
          </button>
        )}
      </div>

      {/* 5 Headline Pipeline & Forecast Metrics (Strictly Zero-Price) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-surface rounded-md border border-hairline p-4">
          <div className="text-xs font-semibold text-ink-secondary">حجم الفرص المفتوحة</div>
          <div className="mt-1.5 text-2xl font-extrabold text-ink font-mono tabular-nums">
            {formatNumber(report.openOpportunities.count)}
            <span className="text-xs font-normal text-ink-secondary mr-1">فرصة</span>
          </div>
          <div className="mt-1.5 text-[11px] text-ink-secondary leading-relaxed">
            {report.openOpportunities.quantitiesSummary}
          </div>
        </div>

        <div className="bg-surface rounded-md border border-hairline p-4">
          <div className="text-xs font-semibold text-ink-secondary">طلبات عروض الأسعار القائمة</div>
          <div className="mt-1.5 text-2xl font-extrabold text-ink font-mono tabular-nums">
            {formatNumber(report.activeQuotes.count)}
            <span className="text-xs font-normal text-ink-secondary mr-1">طلب سارٍ</span>
          </div>
          <div className="mt-1.5 text-[11px] text-ink-secondary leading-relaxed">
            {report.activeQuotes.uniqueOpportunitiesCount} فرصة · وزن مرجّح{' '}
            <strong className="font-mono tabular-nums text-ink">
              {formatNumber(report.activeQuotes.weightedDeals)}
            </strong>
          </div>
        </div>

        <div className="bg-surface rounded-md border border-hairline p-4">
          <div className="text-xs font-semibold text-ink-secondary">الفرص في مرحلة التفاوض</div>
          <div className="mt-1.5 text-2xl font-extrabold text-status-warn-text font-mono tabular-nums">
            {formatNumber(report.negotiationOpportunities.count)}
            <span className="text-xs font-normal text-ink-secondary mr-1">فرصة</span>
          </div>
          <div className="mt-1.5 text-[11px] text-ink-secondary leading-relaxed">
            احتمالية {report.negotiationOpportunities.probability}% · مرجّح{' '}
            <strong className="font-mono tabular-nums text-ink">
              {formatNumber(report.negotiationOpportunities.weightedDeals)}
            </strong>
          </div>
        </div>

        <div className="bg-surface rounded-md border border-brand-border p-4">
          <div className="text-xs font-semibold text-brand">
            المتوقع إغلاقه (Weighted Pipeline)
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-brand font-mono tabular-nums">
            {formatNumber(report.expectedClosingOrders.weightedDeals)}
            <span className="text-xs font-normal text-ink-secondary mr-1">صفقة مرجّحة</span>
          </div>
          <div className="mt-1.5 text-[11px] text-ink-secondary leading-relaxed">
            {report.expectedClosingOrders.quantitiesSummary}
          </div>
        </div>

        <div className="bg-surface rounded-md border border-hairline p-4">
          <div className="text-xs font-semibold text-status-ok-text">
            الصفقات المؤكدة (تسليم Odoo)
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-status-ok-text font-mono tabular-nums">
            {formatNumber(report.confirmedOrders.dealsCount)}
            <span className="text-xs font-normal text-ink-secondary mr-1">صفقة مؤكدة</span>
          </div>
          <div className="mt-1.5 text-[11px] text-ink-secondary leading-relaxed">
            غير محتسبة داخل الفرص المفتوحة · {report.confirmedOrders.quantitiesSummary}
          </div>
        </div>
      </div>

      {/* Best / Expected / Worst Scenarios Card */}
      <section className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
          <div>
            <h2 className="text-sm font-bold text-ink">
              سيناريوهات التوقع (Best / Expected / Worst Case)
            </h2>
            <p className="text-[11px] text-ink-secondary mt-0.5">
              إجمالي تقديري = الصفقات المؤكدة (Odoo) + المتوقع إغلاقه من الفرص المفتوحة (تقديري وليس إيراداً مؤكداً).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowStageDetails((prev) => !prev)}
            className="text-xs font-semibold text-ink-secondary hover:text-brand inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            {showStageDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showStageDetails ? 'إخفاء توزيع المراحل' : 'عرض المزيد (توزيع المراحل)'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              sc: report.scenarios.worst,
              accent: 'text-status-warn-text',
              bar: 'bg-status-warn-text',
            },
            {
              sc: report.scenarios.expected,
              accent: 'text-brand',
              bar: 'bg-brand',
            },
            {
              sc: report.scenarios.best,
              accent: 'text-status-ok-text',
              bar: 'bg-[#16A34A]',
            },
          ].map(({ sc, accent, bar }) => {
            const pct = Math.min(100, Math.round((sc.totalProjectedDeals / maxScenarioTotal) * 100));
            return (
              <div key={sc.key} className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-ink">{sc.label}</span>
                  <span className={`text-lg font-extrabold font-mono tabular-nums ${accent}`}>
                    {formatNumber(sc.totalProjectedDeals)} صفقة
                  </span>
                </div>

                <div className="h-2 bg-hover rounded-full overflow-hidden">
                  <div style={{ width: `${pct}%` }} className={`h-full rounded-full ${bar}`} />
                </div>

                <div className="text-[11px] text-ink-secondary font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>مؤكدة: {formatNumber(sc.confirmedDeals)}</span>
                  <span aria-hidden="true">·</span>
                  <span>متوقعة من المفتوحة: +{formatNumber(sc.projectedFromOpenDeals)}</span>
                </div>

                <div className="text-[11px] text-ink-secondary leading-relaxed">{sc.description}</div>

                {sc.projectedQuantitiesByUnit.length > 0 && (
                  <div className="text-[11px] text-ink-secondary font-mono tabular-nums pt-1 border-t border-hairline">
                    الكميات التقديرية:{' '}
                    {sc.projectedQuantitiesByUnit
                      .map((u) => `${formatNumber(u.quantity)} ${u.unit}`)
                      .join(' · ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Collapsible Stage Breakdown */}
        {showStageDetails && (
          <div className="pt-4 border-t border-hairline overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="text-ink-secondary border-b border-hairline">
                  <th className="py-2 font-semibold">مرحلة البيع</th>
                  <th className="py-2 font-semibold">احتمالية الإغلاق</th>
                  <th className="py-2 font-semibold">عدد الفرص المفتوحة</th>
                  <th className="py-2 font-semibold">الصفقات المرجّحة (Weighted)</th>
                  <th className="py-2 font-semibold">الكميات التقديرية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {report.stageBreakdown.map((st) => (
                  <tr key={st.stage} className="hover:bg-hover">
                    <td className="py-2.5 font-semibold text-ink">{st.stageLabel}</td>
                    <td className="py-2.5 font-mono tabular-nums text-brand font-bold">
                      {st.probability}%
                    </td>
                    <td className="py-2.5 font-mono tabular-nums text-ink">{st.count}</td>
                    <td className="py-2.5 font-mono tabular-nums font-bold text-ink">
                      {formatNumber(st.weightedDeals)}
                    </td>
                    <td className="py-2.5 text-ink-secondary">{st.quantitiesSummary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Breakdown Tabs */}
      <section className="bg-surface rounded-md border border-hairline overflow-hidden">
        <div className="px-4 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-elevated rounded-lg">
            {(
              [
                { id: 'monthly', label: 'التوقع الشهري' },
                { id: 'by_rep', label: 'حسب المندوب' },
                { id: 'by_product', label: 'حسب المنتج' },
                { id: 'by_region', label: 'حسب المنطقة' },
                { id: 'opportunities', label: `الفرص المفتوحة (${report.openOpportunities.count})` },
              ] as { id: ForecastTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab 1: Monthly Forecast */}
        {activeTab === 'monthly' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-elevated text-ink-secondary border-b border-hairline">
                  <th className="px-4 py-3 font-semibold">الشهر</th>
                  <th className="px-4 py-3 font-semibold">فرص مفتوحة</th>
                  <th className="px-4 py-3 font-semibold">مرجّح (Weighted)</th>
                  <th className="px-4 py-3 font-semibold">مؤكدة (Odoo)</th>
                  <th className="px-4 py-3 font-semibold">Worst Case</th>
                  <th className="px-4 py-3 font-semibold">Expected Case</th>
                  <th className="px-4 py-3 font-semibold">Best Case</th>
                  <th className="px-4 py-3 font-semibold">الكميات المرجّحة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {report.monthlyForecast.map((m) => (
                  <tr key={m.monthKey} className="hover:bg-hover">
                    <td className="px-4 py-3 font-bold text-ink whitespace-nowrap">
                      {m.monthLabel}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">{m.openOpportunitiesCount}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-brand font-semibold">
                      {formatNumber(m.weightedOpenDeals)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-status-ok-text font-semibold">
                      {m.confirmedDealsCount}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-status-warn-text">
                      {formatNumber(m.worstCaseTotal)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums font-extrabold text-ink">
                      {formatNumber(m.expectedCaseTotal)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-status-ok-text">
                      {formatNumber(m.bestCaseTotal)}
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">{m.weightedQuantitiesSummary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: By Rep */}
        {activeTab === 'by_rep' && (
          <div className="overflow-x-auto">
            {report.byRep.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-secondary">
                لا توجد فرص مطابقة للفلاتر المحددة.
              </div>
            ) : (
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-elevated text-ink-secondary border-b border-hairline">
                    <th className="px-4 py-3 font-semibold">المندوب</th>
                    <th className="px-4 py-3 font-semibold">فرص مفتوحة</th>
                    <th className="px-4 py-3 font-semibold">عروض قائمة</th>
                    <th className="px-4 py-3 font-semibold">تفاوض</th>
                    <th className="px-4 py-3 font-semibold">مرجّح (Weighted)</th>
                    <th className="px-4 py-3 font-semibold">مؤكدة (Odoo)</th>
                    <th className="px-4 py-3 font-semibold">Expected / Best</th>
                    <th className="px-4 py-3 font-semibold">المستهدف الشهري</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {report.byRep.map((r) => (
                    <tr key={r.repId} className="hover:bg-hover">
                      <td className="px-4 py-3 font-bold text-ink whitespace-nowrap">
                        {r.repName}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">{r.openOpportunitiesCount}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{r.activeQuotesCount}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-status-warn-text">
                        {r.negotiationCount}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-brand font-semibold">
                        {formatNumber(r.weightedOpenDeals)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-status-ok-text font-semibold">
                        {r.confirmedDealsCount}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        <strong className="text-ink">{formatNumber(r.expectedCaseTotal)}</strong>
                        <span className="text-ink-muted mx-1">/</span>
                        <span className="text-status-ok-text">{formatNumber(r.bestCaseTotal)}</span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-ink-secondary">
                        {r.monthlyTargetDeals !== null ? `${r.monthlyTargetDeals} صفقة` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 3: By Product */}
        {activeTab === 'by_product' && (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-elevated text-ink-secondary border-b border-hairline">
                  <th className="px-4 py-3 font-semibold">المنتج</th>
                  <th className="px-4 py-3 font-semibold">وحدة القياس</th>
                  <th className="px-4 py-3 font-semibold">فرص مفتوحة</th>
                  <th className="px-4 py-3 font-semibold">كمية مفتوحة</th>
                  <th className="px-4 py-3 font-semibold">كمية مرجّحة متوقعة</th>
                  <th className="px-4 py-3 font-semibold">صفقات مرجّحة</th>
                  <th className="px-4 py-3 font-semibold">مؤكدة (Odoo)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {report.byProduct.map((p) => (
                  <tr key={p.productId} className="hover:bg-hover">
                    <td className="px-4 py-3 font-bold text-ink">{p.productName}</td>
                    <td className="px-4 py-3 text-ink-secondary">{p.unit}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{p.openOpportunitiesCount}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {formatNumber(p.openQuantity)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-brand font-bold">
                      {formatNumber(p.weightedQuantity)} {p.unit}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums font-semibold text-ink">
                      {formatNumber(p.weightedOpenDeals)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-status-ok-text">
                      {p.confirmedDealsCount} صفقة ({formatNumber(p.confirmedQuantity)} {p.unit})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 4: By Region */}
        {activeTab === 'by_region' && (
          <div className="overflow-x-auto">
            {report.byRegion.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-secondary">
                لا توجد مناطق مطابقة للفلاتر المحددة.
              </div>
            ) : (
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-elevated text-ink-secondary border-b border-hairline">
                    <th className="px-4 py-3 font-semibold">المنطقة</th>
                    <th className="px-4 py-3 font-semibold">فرص مفتوحة</th>
                    <th className="px-4 py-3 font-semibold">عروض قائمة</th>
                    <th className="px-4 py-3 font-semibold">تفاوض</th>
                    <th className="px-4 py-3 font-semibold">صفقات مرجّحة</th>
                    <th className="px-4 py-3 font-semibold">مؤكدة (Odoo)</th>
                    <th className="px-4 py-3 font-semibold">الإجمالي المتوقع</th>
                    <th className="px-4 py-3 font-semibold">الكمية المرجّحة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {report.byRegion.map((rg) => (
                    <tr key={rg.region} className="hover:bg-hover">
                      <td className="px-4 py-3 font-bold text-ink whitespace-nowrap">
                        {rg.region}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {rg.openOpportunitiesCount}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">{rg.activeQuotesCount}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-status-warn-text">
                        {rg.negotiationCount}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-brand font-semibold">
                        {formatNumber(rg.weightedOpenDeals)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-status-ok-text font-semibold">
                        {rg.confirmedDealsCount}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-extrabold text-ink">
                        {formatNumber(rg.expectedCaseTotal)}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">{rg.quantitiesSummary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 5: Open Opportunities Detail */}
        {activeTab === 'opportunities' && (
          <div className="overflow-x-auto">
            {report.openOpportunityRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-secondary">
                لا توجد فرص مفتوحة ضمن الفلاتر المحددة حالياً.
              </div>
            ) : (
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-elevated text-ink-secondary border-b border-hairline">
                    <th className="px-4 py-3 font-semibold">العميل / الشركة</th>
                    <th className="px-4 py-3 font-semibold">المندوب · المنطقة</th>
                    <th className="px-4 py-3 font-semibold">المرحلة · الاحتمالية</th>
                    <th className="px-4 py-3 font-semibold">الوزن المرجّح</th>
                    <th className="px-4 py-3 font-semibold">الكمية (مقدرة / مرجحة)</th>
                    <th className="px-4 py-3 font-semibold">طلب عرض السعر / الشهر المتوقع</th>
                    <th className="px-4 py-3 font-semibold">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {report.openOpportunityRows.map((row) => (
                    <tr key={row.customerId} className="hover:bg-hover">
                      <td className="px-4 py-3">
                        <div className="font-bold text-ink">{row.companyName}</div>
                        <div className="text-[11px] text-ink-secondary">{row.customerName}</div>
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {row.repName} · {row.region}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`font-semibold ${PIPELINE_STAGE_META[row.stage].textColor}`}>
                          {row.stageLabel}
                        </span>
                        <span className="text-ink-muted mx-1.5">·</span>
                        <span className="font-mono tabular-nums font-bold text-brand">
                          {row.probability}%
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-bold text-ink">
                        {row.weightedDeal}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-ink-secondary">
                        {formatNumber(row.estimatedQuantity)} {row.estimatedUnit}
                        <span className="text-ink-muted mx-1">/</span>
                        <strong className="text-brand">
                          {formatNumber(row.weightedQuantity)}
                        </strong>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-ink-secondary">
                        {row.activeQuoteNumber ? (
                          <span className="font-mono text-ink">
                            {row.activeQuoteNumber} (حتى {row.activeQuoteValidUntil || '—'})
                          </span>
                        ) : (
                          <span>بدون طلب عرض سارٍ</span>
                        )}
                        <span className="mx-1.5">·</span>
                        <span>{row.expectedMonthLabel}</span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openCustomerProfile(row.customerId)}
                          className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <span>فتح الملف</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
