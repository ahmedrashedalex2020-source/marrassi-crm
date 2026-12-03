import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  ExternalLink,
  X,
  ArrowUpRight,
  ArrowDownRight,
  TrendingUp,
  Database,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import {
  ExecutiveComparisonPeriod,
  executiveDashboardService,
  ExecutiveDimensionRow,
  ExecutiveDrilldownRecord,
} from '../services/executiveDashboardService';
import { formatNumber } from '../utils/formatters';

type ExecTab = 'teams_reps' | 'sources_campaigns' | 'products_regions' | 'objections_losses';

export function ExecutiveDashboardView() {
  const { currentUser } = useAuth();
  const { db, openCustomerProfile, navigateTo } = useCRM();

  const [period, setPeriod] = useState<ExecutiveComparisonPeriod>('week_vs_last_week');
  const [activeTab, setActiveTab] = useState<ExecTab>('teams_reps');
  const [drilldown, setDrilldown] = useState<{
    title: string;
    records: ExecutiveDrilldownRecord[];
  } | null>(null);

  const report = useMemo(() => {
    if (!currentUser) return null;
    return executiveDashboardService.buildReport(db, currentUser, period);
  }, [db, currentUser, period]);

  if (!currentUser || !report) return null;

  const renderDimensionTable = (title: string, rows: ExecutiveDimensionRow[]) => (
    <div className="space-y-2">
      <h3 className="text-xs font-bold text-ink px-4 pt-3">{title}</h3>
      {rows.length === 0 ? (
        <div className="px-4 pb-4 text-xs text-ink-secondary">لا توجد بيانات مسجلة في هذا البعد.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="bg-elevated text-ink-secondary border-y border-hairline">
                <th className="px-4 py-2.5 font-semibold">البند</th>
                <th className="px-4 py-2.5 font-semibold">إجمالي العملاء</th>
                <th className="px-4 py-2.5 font-semibold">فرص مفتوحة</th>
                <th className="px-4 py-2.5 font-semibold">طلبات عروض</th>
                <th className="px-4 py-2.5 font-semibold">تسليم Odoo</th>
                <th className="px-4 py-2.5 font-semibold">مفقودة</th>
                <th className="px-4 py-2.5 font-semibold">معدل التحويل</th>
                <th className="px-4 py-2.5 font-semibold">الكميات التقديرية</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {rows.map((row) => (
                <tr key={row.key} className="hover:bg-hover">
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDrilldown({
                          title: `${row.label} (${row.drilldownRecords.length})`,
                          records: row.drilldownRecords,
                        })
                      }
                      className="text-right font-bold text-brand hover:underline cursor-pointer"
                    >
                      {row.label}
                    </button>
                    {row.sublabel && (
                      <div className="text-[11px] text-ink-secondary">{row.sublabel}</div>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums font-bold">{row.totalLeads}</td>
                  <td className="px-4 py-2.5 font-mono tabular-nums">{row.openCount}</td>
                  <td className="px-4 py-2.5 font-mono tabular-nums">{row.quotesCount}</td>
                  <td className="px-4 py-2.5 font-mono tabular-nums font-semibold text-status-ok-text">
                    {row.handedToOdooCount}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-status-danger-text">
                    {row.lostCount}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums font-semibold">
                    {row.conversionRatePct !== null ? `${row.conversionRatePct}%` : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-ink-secondary">{row.quantitiesSummary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header + Period Comparison Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-brand" />
            <h1 className="text-lg font-extrabold text-ink">لوحة الإدارة التنفيذية</h1>
          </div>
          <p className="text-xs text-ink-secondary mt-1">
            رؤية موحدة لأداء الشركة والفِرق والمندوبين والمصادر والحملات والمنتجات والمناطق والجودة والتنبؤ والـ SLA — اضغط على أي مؤشر للدخول مباشرة للعملاء المنتِجين له (بدون أسعار).
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface border border-hairline rounded-md">
          <button
            type="button"
            onClick={() => setPeriod('week_vs_last_week')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              period === 'week_vs_last_week'
                ? 'bg-brand-soft text-brand'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            هذا الأسبوع مقابل السابق
          </button>
          <button
            type="button"
            onClick={() => setPeriod('month_vs_last_month')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              period === 'month_vs_last_month'
                ? 'bg-brand-soft text-brand'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            هذا الشهر مقابل السابق
          </button>
        </div>
      </div>

      {/* Company KPIs with Period Deltas (Clickable Drill-Down) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {report.companyKPIs.map((kpi) => {
          const isUp = (kpi.deltaPercent ?? 0) > 0;
          const isDown = (kpi.deltaPercent ?? 0) < 0;
          const goodTrend =
            (isUp && kpi.isPositiveGood) || (isDown && !kpi.isPositiveGood);
          const badTrend =
            (isDown && kpi.isPositiveGood) || (isUp && !kpi.isPositiveGood);

          return (
            <button
              key={kpi.id}
              type="button"
              onClick={() =>
                setDrilldown({ title: kpi.drilldownTitle, records: kpi.drilldownRecords })
              }
              className="text-right bg-surface rounded-md border border-hairline hover:border-brand-border p-4 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="text-xs font-semibold text-ink-secondary">{kpi.label}</div>
              <div className="text-xl font-extrabold text-ink font-mono tabular-nums">
                {kpi.formattedCurrent}
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                <span
                  className={`inline-flex items-center gap-0.5 font-semibold ${
                    goodTrend
                      ? 'text-status-ok-text'
                      : badTrend
                        ? 'text-status-danger-text'
                        : 'text-ink-secondary'
                  }`}
                >
                  {isUp && <ArrowUpRight className="w-3.5 h-3.5" />}
                  {isDown && <ArrowDownRight className="w-3.5 h-3.5" />}
                  <span>{kpi.deltaLabel}</span>
                </span>
                <span className="text-ink-muted">السابق: {kpi.previousValue}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Executive Operational Pulse Strip: Forecast + Data Quality + SLA/Productivity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="bg-surface rounded-md border border-hairline p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink inline-flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-brand" />
              <span>توقعات المبيعات (تقديري)</span>
            </span>
            <button
              type="button"
              onClick={() => navigateTo('sales_forecast')}
              className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
            >
              فتح التوقعات
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums text-xs">
            <div>
              <div className="text-[10px] text-ink-secondary">Weighted</div>
              <div className="font-extrabold text-brand">
                {formatNumber(report.forecastSummary.weightedDeals)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ink-secondary">Expected</div>
              <div className="font-extrabold text-ink">
                {formatNumber(report.forecastSummary.expectedCaseTotal)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ink-secondary">مؤكدة Odoo</div>
              <div className="font-extrabold text-status-ok-text">
                {report.forecastSummary.confirmedOdooCount}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-surface rounded-md border border-hairline p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink inline-flex items-center gap-1.5">
              <Database className="w-4 h-4 text-brand" />
              <span>جودة البيانات</span>
            </span>
            <button
              type="button"
              onClick={() => navigateTo('data_quality')}
              className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
            >
              فتح مركز الجودة
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums text-xs">
            <div>
              <div className="text-[10px] text-ink-secondary">نسبة الجودة</div>
              <div className="font-extrabold text-status-ok-text">
                {report.dataQualitySummary.overallScorePercent}%
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ink-secondary">مشكلات مفتوحة</div>
              <div className="font-extrabold text-ink">
                {report.dataQualitySummary.totalIssuesCount}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ink-secondary">أولوية عالية</div>
              <div className="font-extrabold text-status-danger-text">
                {report.dataQualitySummary.highSeverityCount}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-surface rounded-md border border-hairline p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-brand" />
              <span>إنتاجية الفريق والتزام SLA</span>
            </span>
            <button
              type="button"
              onClick={() =>
                setDrilldown({
                  title: `مهام المتابعة المتأخرة (${report.productivityAndSLA.overdueTaskRecords.length})`,
                  records: report.productivityAndSLA.overdueTaskRecords,
                })
              }
              className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
            >
              عرض المتأخرات
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums text-xs">
            <div>
              <div className="text-[10px] text-ink-secondary">التزام SLA</div>
              <div className="font-extrabold text-ink">
                {report.productivityAndSLA.slaCompliancePercent}%
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ink-secondary">متوسط الاستجابة</div>
              <div className="font-extrabold text-brand">
                {report.productivityAndSLA.avgFirstResponseHours !== null
                  ? `${report.productivityAndSLA.avgFirstResponseHours}س`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ink-secondary">مهام متأخرة</div>
              <div className="font-extrabold text-status-danger-text">
                {report.productivityAndSLA.overdueTasksNow}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dimensional Analytics Tabs */}
      <section className="bg-surface rounded-md border border-hairline overflow-hidden">
        <div className="px-4 py-3 border-b border-hairline">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-elevated rounded-lg w-fit">
            {(
              [
                { id: 'teams_reps', label: 'أداء الفِرق والمندوبين' },
                { id: 'sources_campaigns', label: 'المصادر والحملات' },
                { id: 'products_regions', label: 'المنتجات والمناطق' },
                { id: 'objections_losses', label: 'الاعتراضات والخسائر' },
              ] as { id: ExecTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === t.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {activeTab === 'teams_reps' && (
          <div className="divide-y divide-hairline">
            {renderDimensionTable('أداء الفِرق', report.teamPerformance)}
            {renderDimensionTable('أداء المندوبين', report.repPerformance)}
          </div>
        )}

        {activeTab === 'sources_campaigns' && (
          <div className="divide-y divide-hairline">
            {renderDimensionTable('تحليل مصادر العملاء', report.bySource)}
            {renderDimensionTable('تحليل الحملات الإعلانية', report.byCampaign)}
          </div>
        )}

        {activeTab === 'products_regions' && (
          <div className="divide-y divide-hairline">
            {renderDimensionTable('تحليل المنتجات الأسمنتية (بالكميات)', report.byProduct)}
            {renderDimensionTable('تحليل المناطق الجغرافية', report.byRegion)}
          </div>
        )}

        {activeTab === 'objections_losses' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-hairline">
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-ink">أكثر اعتراضات المبيعات تكراراً</h3>
                <button
                  type="button"
                  onClick={() => navigateTo('objections_library')}
                  className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
                >
                  مكتبة الاعتراضات
                </button>
              </div>
              <div className="space-y-2">
                {report.topObjections.map((obj) => (
                  <div
                    key={obj.id}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-hairline last:border-b-0"
                  >
                    <span className="font-semibold text-ink">{obj.title}</span>
                    <span className="font-mono tabular-nums text-ink-secondary shrink-0">
                      {obj.occurrences} مرة · خسارة {obj.lossRatePercent}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 space-y-3">
              <h3 className="text-xs font-bold text-ink">تحليل أسباب الخسارة</h3>
              {report.lossReasons.length === 0 ? (
                <div className="text-xs text-ink-secondary">لا توجد فرص مفقودة مسجلة.</div>
              ) : (
                <div className="space-y-2">
                  {report.lossReasons.map((lr) => (
                    <button
                      key={lr.code}
                      type="button"
                      onClick={() =>
                        setDrilldown({
                          title: `سبب الخسارة: ${lr.label} (${lr.count})`,
                          records: lr.drilldownRecords,
                        })
                      }
                      className="w-full text-right flex items-center justify-between text-xs py-1.5 border-b border-hairline last:border-b-0 hover:text-brand cursor-pointer"
                    >
                      <span className="font-semibold">{lr.label}</span>
                      <span className="font-mono tabular-nums text-status-danger-text font-bold">
                        {lr.count} فرصة ({lr.percent}%)
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Metric Drill-Down Modal */}
      {drilldown && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-surface rounded-lg border border-hairline shadow-xl w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-ink">{drilldown.title}</h3>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                aria-label="إغلاق"
                className="p-1.5 text-ink-secondary hover:text-ink rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-hairline flex-1">
              {drilldown.records.length === 0 ? (
                <div className="p-8 text-center text-xs text-ink-secondary">
                  لا توجد سجلات عملاء مرتبطة بهذا المؤشر خلال الفترة المختارة.
                </div>
              ) : (
                drilldown.records.map((rec) => (
                  <div
                    key={`${rec.customerId}-${rec.meta}`}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-hover"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink truncate">
                        {rec.companyName}{' '}
                        <span className="font-normal text-ink-secondary">({rec.fullName})</span>
                      </div>
                      <div className="text-[11px] text-ink-secondary mt-0.5">
                        {rec.stageLabel} · {rec.repName} · {rec.region} · {rec.meta}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDrilldown(null);
                        openCustomerProfile(rec.customerId);
                      }}
                      className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>فتح الملف</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
