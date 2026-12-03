import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  Filter,
  Info,
  TrendingUp,
  Users,
  FileText,
  Clock,
  AlertTriangle,
  Layers,
  MapPin,
  BookOpen,
  ExternalLink,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  CustomerType,
  DateRangePreset,
  LeadSource,
  UnifiedKPICatalogItem,
} from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { analyticsService, buildDateRange } from '../services/analyticsService';
import {
  CUSTOMER_TYPE_LABELS,
  EGYPT_REGIONS,
  exportRowsToCSV,
  formatNumber,
  formatPercent,
  LEAD_SOURCE_LABELS,
} from '../utils/formatters';

type ReportTab =
  | 'kpis_catalog'
  | 'overview'
  | 'reps'
  | 'sources'
  | 'regions'
  | 'quotes'
  | 'loss'
  | 'segments'
  | 'followup';

const PERIOD_OPTIONS: { value: DateRangePreset; label: string }[] = [
  { value: 'today', label: 'اليوم' },
  { value: 'last_7_days', label: 'آخر 7 أيام' },
  { value: 'last_30_days', label: 'آخر 30 يوم' },
  { value: 'this_month', label: 'هذا الشهر' },
  { value: 'last_month', label: 'الشهر السابق' },
  { value: 'custom', label: 'فترة مخصصة' },
];

export function ReportsView() {
  const { currentUser } = useAuth();
  const { db, notify, openCustomerProfile } = useCRM();

  const [activeTab, setActiveTab] = useState<ReportTab>('kpis_catalog');
  const [kpiCategoryFilter, setKpiCategoryFilter] = useState<
    'all' | 'speed' | 'funnel' | 'execution' | 'quality'
  >('all');
  const [expandedFormulaIds, setExpandedFormulaIds] = useState<Record<string, boolean>>({});
  const [drilldownKpi, setDrilldownKpi] = useState<UnifiedKPICatalogItem | null>(null);
  const [preset, setPreset] = useState<DateRangePreset>('last_30_days');
  const [customStart, setCustomStart] = useState(buildDateRange('last_30_days').startDate);
  const [customEnd, setCustomEnd] = useState(buildDateRange('last_30_days').endDate);
  const [repFilter, setRepFilter] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<LeadSource | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<CustomerType | 'all'>('all');

  const dateRange = useMemo(
    () => buildDateRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const analyticsFilter = useMemo(
    () => ({
      dateRange,
      repId: repFilter,
      region: regionFilter,
      source: sourceFilter,
      customerType: typeFilter,
    }),
    [dateRange, repFilter, regionFilter, sourceFilter, typeFilter]
  );

  const snapshot = useMemo(() => {
    if (!currentUser) return null;
    return analyticsService.computeSnapshot(db, currentUser, analyticsFilter);
  }, [db, currentUser, analyticsFilter]);

  const scoped = useMemo(() => {
    if (!currentUser) return null;
    return analyticsService.getScopedDataset(db, currentUser, analyticsFilter);
  }, [db, currentUser, analyticsFilter]);

  const kpiCatalog = useMemo(() => {
    if (!currentUser) return [];
    return analyticsService.computeUnifiedKPICatalog(db, currentUser, analyticsFilter);
  }, [db, currentUser, analyticsFilter]);

  if (!currentUser || !snapshot || !scoped) return null;

  const salesReps = db.users.filter((u) => u.role === 'SALES_REPRESENTATIVE');
  const { kpis, charts, repLeaderboard, pipelineSummary } = snapshot;

  const filteredCatalog =
    kpiCategoryFilter === 'all'
      ? kpiCatalog
      : kpiCatalog.filter((item) => item.category === kpiCategoryFilter);

  const toggleFormula = (id: string) => {
    setExpandedFormulaIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExportCurrentReport = () => {
    if (activeTab === 'kpis_catalog') {
      exportRowsToCSV(
        'marasi-unified-kpis-catalog',
        ['الرمز', 'المؤشر', 'القيمة', 'التعريف', 'المعادلة', 'الفترة', 'مصدر البيانات'],
        kpiCatalog.map((k) => [
          k.code,
          k.name,
          k.formattedValue,
          k.definition,
          k.formula,
          k.periodLabel,
          k.dataSource,
        ])
      );
      notify('تم تصدير كتالوج المؤشرات الموحدة بصيغة CSV بنجاح (بدون أي أسعار).');
      return;
    }
    if (activeTab === 'reps') {
      exportRowsToCSV(
        'marasi-reps-report',
        [
          'المندوب',
          'عدد العملاء المحتملين',
          'طلبات عروض الأسعار',
          'التعاقدات المحولة إلى Odoo',
          'نسبة التحويل (%)',
          'الالتزام بالمتابعة (%)',
          'متوسط أول رد (ساعة)',
        ],
        repLeaderboard.map((r) => [
          r.repName,
          r.customersCount,
          r.quotesCount,
          r.ordersCount,
          r.conversionRate !== null ? r.conversionRate.toFixed(1) : '—',
          r.followUpComplianceRate !== null ? r.followUpComplianceRate.toFixed(1) : '—',
          r.avgFirstResponseHours !== null ? r.avgFirstResponseHours : '—',
        ])
      );
    } else if (activeTab === 'sources') {
      exportRowsToCSV(
        'marasi-sources-report',
        ['المصدر', 'إجمالي العملاء', 'تم التعاقد (Odoo)', 'نسبة التحويل (%)'],
        charts.customersBySource.map((s) => [
          s.label,
          s.count,
          s.convertedCount,
          s.count > 0 ? ((s.convertedCount / s.count) * 100).toFixed(1) : '—',
        ])
      );
    } else if (activeTab === 'regions') {
      exportRowsToCSV(
        'marasi-regions-report',
        ['المنطقة', 'عدد العملاء المحتملين'],
        charts.customersByRegion.map((r) => [r.region, r.count])
      );
    } else if (activeTab === 'loss') {
      exportRowsToCSV(
        'marasi-loss-reasons-report',
        ['سبب الخسارة', 'عدد الفرص', 'النسبة (%)'],
        charts.lossReasons.map((l) => [l.label, l.count, l.percent])
      );
    } else if (activeTab === 'segments') {
      exportRowsToCSV(
        'marasi-segments-report',
        ['شريحة العميل', 'عدد العملاء', 'نسبة التحويل إلى Odoo (%)'],
        charts.customersBySegment.map((s) => [
          s.label,
          s.count,
          s.conversionRate !== null ? s.conversionRate.toFixed(1) : '—',
        ])
      );
    } else {
      exportRowsToCSV(
        'marasi-leads-kpis',
        ['المؤشر', 'القيمة', 'الفترة'],
        [
          ['العملاء الجدد', kpis.totalNewCustomers, `${dateRange.startDate} -> ${dateRange.endDate}`],
          ['الفرص المفتوحة', kpis.openOpportunities, 'حالي'],
          [
            'طلبات عروض الأسعار الصادرة (غير الملغاة)',
            kpis.issuedQuotesCount,
            `${dateRange.startDate} -> ${dateRange.endDate}`,
          ],
          [
            'تم التعاقد والتحويل إلى Odoo',
            kpis.ordersCount,
            `${dateRange.startDate} -> ${dateRange.endDate}`,
          ],
          [
            'متوسط زمن أول رد (ساعة)',
            kpis.avgFirstResponseHours ?? '—',
            `${dateRange.startDate} -> ${dateRange.endDate}`,
          ],
          [
            'نسبة تحويل طلب العرض إلى تعاقد Odoo (%)',
            kpis.quoteToOrderRate !== null ? kpis.quoteToOrderRate.toFixed(1) : '—',
            `${dateRange.startDate} -> ${dateRange.endDate}`,
          ],
          [
            'نسبة الالتزام بالمتابعة (%)',
            kpis.followUpComplianceRate !== null ? kpis.followUpComplianceRate.toFixed(1) : '—',
            `${dateRange.startDate} -> ${dateRange.endDate}`,
          ],
        ]
      );
    }
    notify('تم تصدير التقرير بصيغة CSV بنجاح (بدون أي أسعار).');
  };

  const quoteStatusSummary = useMemo(() => {
    const validQuotes = scoped.quotes.filter((q) => q.status !== 'cancelled');
    const accepted = validQuotes.filter((q) => q.status === 'accepted').length;
    const rejected = validQuotes.filter((q) => q.status === 'rejected').length;
    const expired = validQuotes.filter((q) => q.status === 'expired').length;
    const active = validQuotes.filter((q) =>
      ['issued', 'viewed', 'negotiation'].includes(q.status)
    ).length;
    return { total: validQuotes.length, accepted, rejected, expired, active };
  }, [scoped.quotes]);

  const productDemand = useMemo(() => {
    return db.products.map((prod) => {
      const requestsCount = scoped.customers.filter((c) =>
        c.requestedProducts.includes(prod.id)
      ).length;
      const quotedQty = scoped.quotes
        .filter((q) => q.status !== 'cancelled')
        .flatMap((q) => q.items)
        .filter((it) => it.productId === prod.id)
        .reduce((s, it) => s + it.quantity, 0);
      const handedCount = scoped.customers.filter(
        (c) => c.stage === 'handed_to_odoo' && c.requestedProducts.includes(prod.id)
      ).length;
      return { ...prod, requestsCount, quotedQty, handedCount };
    });
  }, [db.products, scoped]);

  const TABS: { id: ReportTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'kpis_catalog', label: 'كتالوج المؤشرات الموحدة (13)', icon: BookOpen },
    { id: 'overview', label: 'الملخص والمسار', icon: BarChart3 },
    { id: 'reps', label: 'أداء المندوبين', icon: Users },
    { id: 'sources', label: 'مصادر السوشيال ميديا', icon: TrendingUp },
    { id: 'regions', label: 'المناطق والمنتجات', icon: MapPin },
    { id: 'quotes', label: 'طلبات عروض الأسعار', icon: FileText },
    { id: 'loss', label: 'أسباب الخسارة', icon: AlertTriangle },
    { id: 'segments', label: 'شرائح العملاء', icon: Layers },
    { id: 'followup', label: 'الالتزام بالمتابعة', icon: Clock },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-ink">
            تقارير وتحليلات العملاء المحتملين (BI Reports)
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            تحليلات تدفق عملاء السوشيال ميديا وسرعة الرد والتحويل إلى Odoo بدون أي أرقام أسعار
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCurrentReport}
          className="h-9 px-3.5 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تصدير التقرير CSV</span>
        </button>
      </div>

      {/* Filters Card */}
      <section className="bg-surface rounded-md border border-hairline p-4">
        <div className="flex items-center gap-1.5 text-xs font-bold text-ink mb-2.5">
          <Filter className="w-3.5 h-3.5 text-brand" />
          <span>فلاتر التحليل</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">الفترة</label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as DateRangePreset)}
              className="w-full h-9 px-2.5 text-xs bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
            >
              {PERIOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {currentUser.role !== 'SALES_REPRESENTATIVE' && (
            <div>
              <label className="block text-[11px] font-semibold text-ink-secondary mb-1">المندوب</label>
              <select
                value={repFilter}
                onChange={(e) => setRepFilter(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
              >
                <option value="all">جميع المندوبين</option>
                {salesReps.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">المنطقة</label>
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
            >
              <option value="all">كل المناطق</option>
              {EGYPT_REGIONS.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">المصدر</label>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as LeadSource | 'all')}
              className="w-full h-9 px-2.5 text-xs bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
            >
              <option value="all">كل المصادر</option>
              {(Object.keys(LEAD_SOURCE_LABELS) as LeadSource[]).map((src) => (
                <option key={src} value={src}>
                  {LEAD_SOURCE_LABELS[src]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">شريحة العميل</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as CustomerType | 'all')}
              className="w-full h-9 px-2.5 text-xs bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
            >
              <option value="all">كل الشرائح</option>
              {(Object.keys(CUSTOMER_TYPE_LABELS) as CustomerType[]).map((t) => (
                <option key={t} value={t}>
                  {CUSTOMER_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {preset === 'custom' && (
          <div className="mt-3 pt-3 border-t border-hairline flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-ink-secondary">من:</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="h-8 px-2.5 font-mono bg-elevated border border-hairline rounded-lg"
            />
            <span className="font-semibold text-ink-secondary">إلى:</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="h-8 px-2.5 font-mono bg-elevated border border-hairline rounded-lg"
            />
          </div>
        )}
      </section>

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-surface p-1.5 rounded-md border border-hairline">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? 'bg-brand text-white'
                  : 'text-ink-secondary hover:bg-hover hover:text-ink'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 0: Unified KPIs Catalog (Single Source of Truth) */}
      {activeTab === 'kpis_catalog' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: `كل المؤشرات (${kpiCatalog.length})` },
                  { id: 'speed', label: 'سرعة الاستجابة والتواصل' },
                  { id: 'funnel', label: 'قمع التحويل حتى Odoo' },
                  { id: 'execution', label: 'التنفيذ والمستهدف' },
                  { id: 'quality', label: 'الجودة والإنتاجية' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setKpiCategoryFilter(cat.id)}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    kpiCategoryFilter === cat.id
                      ? 'bg-brand text-white'
                      : 'bg-surface border border-hairline text-ink-secondary hover:text-ink'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-ink-secondary">
              مصدر حساب واحد موحّد مع لوحة التحكم · بدون تكرار للعميل · بدون أي أسعار
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredCatalog.map((item) => {
              const isFormulaOpen = Boolean(expandedFormulaIds[item.id]);
              return (
                <article
                  key={item.id}
                  className="bg-surface rounded-md border border-hairline p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono text-ink-secondary">
                          {item.code} · {item.dataSource}
                        </div>
                        <h3 className="text-xs font-bold text-ink mt-0.5 leading-snug">
                          {item.name}
                        </h3>
                      </div>
                      <div className="text-left shrink-0">
                        <div className="text-lg font-extrabold font-mono tabular-nums text-brand">
                          {item.formattedValue}
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-ink-secondary leading-relaxed">{item.definition}</p>

                    <div className="text-[10px] text-ink-secondary font-mono tabular-nums">
                      الفترة: {item.periodLabel} · حجم العينة: {item.sampleCount}
                    </div>

                    {item.note && (
                      <div className="text-[11px] text-status-warn-text bg-status-warn-bg border border-status-warn-border rounded-lg px-2.5 py-1.5">
                        {item.note}
                      </div>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-hairline space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleFormula(item.id)}
                        className="text-[11px] font-semibold text-ink-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isFormulaOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        <span>{isFormulaOpen ? 'إخفاء المعادلة' : 'عرض المعادلة'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDrilldownKpi(item)}
                        className="text-[11px] font-bold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>فتح التفاصيل ({item.drilldownRecords.length})</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>

                    {isFormulaOpen && (
                      <div className="p-2.5 rounded-lg bg-elevated border border-hairline text-[11px] text-ink-secondary space-y-1">
                        <div>
                          <strong className="text-ink">المعادلة:</strong> {item.formula}
                        </div>
                        <div className="font-mono text-[10px] text-ink-secondary tabular-nums">
                          البسط: {item.numerator} · المقام: {item.denominator}
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 1: Overview KPIs */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              {
                label: 'إجمالي العملاء الجدد',
                value: formatNumber(kpis.totalNewCustomers),
                sub: 'حسب تاريخ تسجيل العميل',
              },
              {
                label: 'نسبة التواصل الأولي',
                value: formatPercent(kpis.contactRate),
                sub: 'تم التواصل / العملاء الجدد',
              },
              {
                label: 'تحويل التأهيل لطلب عرض سعر',
                value: formatPercent(kpis.qualifiedToQuoteRate),
                sub: 'عملاء مؤهلون استلموا طلب عرض',
              },
              {
                label: 'تحويل طلب العرض لتعاقد Odoo',
                value: formatPercent(kpis.quoteToOrderRate),
                sub: 'باستبعاد الطلبات الملغاة',
              },
              {
                label: 'تم التعاقد (تسليم إلى Odoo)',
                value: formatNumber(kpis.ordersCount),
                sub: 'عملاء مكتملو التعاقد',
              },
              {
                label: 'متوسط زمن أول رد',
                value:
                  kpis.avgFirstResponseHours !== null
                    ? `${kpis.avgFirstResponseHours.toFixed(1)} ساعة`
                    : '—',
                sub: 'أول تواصل - وقت التسجيل',
              },
              {
                label: 'نسبة الالتزام بالمتابعة',
                value: formatPercent(kpis.followUpComplianceRate),
                sub: 'مكتمل بالموعد / المستحق',
              },
              {
                label: 'معدل الخسارة (Loss Rate)',
                value: formatPercent(kpis.lossRate),
                sub: 'الخاسرة / (المحوّلة + الخاسرة)',
              },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-surface rounded-md border border-hairline p-4">
                <div className="text-xs font-semibold text-ink-secondary">{kpi.label}</div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-ink mt-1">
                  {kpi.value}
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5">{kpi.sub}</div>
              </div>
            ))}
          </div>

          {/* Pipeline Breakdown Table (Counts Only) */}
          <div className="bg-surface rounded-md border border-hairline p-4">
            <h2 className="text-sm font-bold text-ink mb-3">
              ملخص مراحل العملاء المحتملين (Pipeline Summary)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-hairline text-ink-secondary">
                    <th className="py-2 px-3 font-semibold">المرحلة</th>
                    <th className="py-2 px-3 font-semibold">عدد العملاء</th>
                    <th className="py-2 px-3 font-semibold w-1/2">النسبة من المسار</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {pipelineSummary.map((st) => {
                    const totalCount = Math.max(
                      1,
                      pipelineSummary.reduce((s, x) => s + x.count, 0)
                    );
                    const pct = Math.round((st.count / totalCount) * 100);
                    return (
                      <tr key={st.stage} className="hover:bg-hover">
                        <td className="py-2.5 px-3 font-bold text-ink">{st.label}</td>
                        <td className="py-2.5 px-3 font-mono font-semibold">{st.count}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-hover rounded-full overflow-hidden">
                              <div
                                style={{ width: `${pct}%` }}
                                className="h-full bg-brand rounded-full"
                              />
                            </div>
                            <span className="font-mono text-[11px] text-ink-secondary w-9">{pct}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-brand-soft border border-brand-border rounded-md p-3.5 flex items-start gap-2.5 text-xs text-ink">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-brand" />
            <div>
              <strong>نطاق التقارير:</strong> تقيس جميع التقارير أداء فريق السوشيال ميديا من لحظة دخول العميل المحتمل وحتى حسم التعاقد وتسليمه إلى Odoo، دون عرض أي أسعار أو أرقام مالية.
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Sales Reps Performance */}
      {activeTab === 'reps' && (
        <div className="bg-surface rounded-md border border-hairline p-4">
          <h2 className="text-sm font-bold text-ink mb-3">تقرير أداء مندوبي المبيعات</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-hairline text-ink-secondary">
                  <th className="py-2.5 px-3 font-semibold">المندوب</th>
                  <th className="py-2.5 px-3 font-semibold">العملاء المحتملين</th>
                  <th className="py-2.5 px-3 font-semibold">طلبات العروض</th>
                  <th className="py-2.5 px-3 font-semibold">تعاقدات (Odoo)</th>
                  <th className="py-2.5 px-3 font-semibold">التحويل إلى Odoo</th>
                  <th className="py-2.5 px-3 font-semibold">الالتزام بالمتابعة</th>
                  <th className="py-2.5 px-3 font-semibold">متوسط أول رد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {repLeaderboard.map((rep) => (
                  <tr key={rep.repId} className="hover:bg-hover">
                    <td className="py-2.5 px-3 font-bold text-ink">{rep.repName}</td>
                    <td className="py-2.5 px-3 font-mono">{rep.customersCount}</td>
                    <td className="py-2.5 px-3 font-mono">{rep.quotesCount}</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-status-ok-text">
                      {rep.ordersCount}
                    </td>
                    <td className="py-2.5 px-3 font-mono">{formatPercent(rep.conversionRate)}</td>
                    <td className="py-2.5 px-3 font-mono">
                      {formatPercent(rep.followUpComplianceRate)}
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      {rep.avgFirstResponseHours !== null ? `${rep.avgFirstResponseHours} س` : '—'}
                    </td>
                  </tr>
                ))}
                {repLeaderboard.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-ink-secondary">
                      لا توجد بيانات مندوبين ضمن الفلاتر المختارة.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Marketing Sources */}
      {activeTab === 'sources' && (
        <div className="bg-surface rounded-md border border-hairline p-4">
          <h2 className="text-sm font-bold text-ink mb-3">
            تقرير مصادر السوشيال ميديا وجودة التحويل إلى Odoo
          </h2>
          <div className="space-y-3">
            {charts.customersBySource.map((src) => {
              const rate = src.count > 0 ? (src.convertedCount / src.count) * 100 : null;
              const max = Math.max(...charts.customersBySource.map((x) => x.count), 1);
              return (
                <div
                  key={src.sourceKey}
                  className="p-3 rounded-lg bg-elevated border border-hairline"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-bold text-ink">{src.label}</span>
                    <div className="flex items-center gap-3 text-xs font-mono">
                      <span className="text-ink-secondary">{src.count} عميل</span>
                      <span className="text-status-ok-text font-bold">
                        {src.convertedCount} تعاقد Odoo
                      </span>
                      <span className="text-brand font-bold">تحويل: {formatPercent(rate)}</span>
                    </div>
                  </div>
                  <div className="h-1.5 bg-hover rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.round((src.count / max) * 100)}%` }}
                      className="h-full bg-brand rounded-full"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: Regions & Products */}
      {activeTab === 'regions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-surface rounded-md border border-hairline p-4">
            <h2 className="text-sm font-bold text-ink mb-3">تقرير المناطق الجغرافية</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-hairline text-ink-secondary">
                    <th className="py-2 px-3 font-semibold">المنطقة</th>
                    <th className="py-2 px-3 font-semibold">عدد العملاء المحتملين</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {charts.customersByRegion.map((reg) => (
                    <tr key={reg.region} className="hover:bg-hover">
                      <td className="py-2 px-3 font-bold text-ink">{reg.region}</td>
                      <td className="py-2 px-3 font-mono font-semibold text-brand">
                        {reg.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-surface rounded-md border border-hairline p-4">
            <h2 className="text-sm font-bold text-ink mb-1">المنتجات الأكثر طلباً</h2>
            <p className="text-[11px] text-ink-secondary mb-3">
              إحصاء الطلبات والكميات المطلوبة فقط — بدون نشر أي أسعار.
            </p>
            <div className="space-y-2.5">
              {productDemand.map((prod) => (
                <div
                  key={prod.id}
                  className="p-3 rounded-lg bg-elevated border border-hairline flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold text-ink">{prod.name}</div>
                    <div className="text-[11px] text-ink-secondary mt-0.5">
                      مطلوب لدى {prod.requestsCount} عميل · كمية بطلبات العروض:{' '}
                      {formatNumber(prod.quotedQty)} {prod.unit}
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="text-xs font-mono font-bold text-status-ok-text">
                      {prod.handedCount} تعاقد
                    </div>
                    <div className="text-[10px] text-ink-secondary">مُسلَّم إلى Odoo</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Quote Requests & Conversion */}
      {activeTab === 'quotes' && (
        <div className="bg-surface rounded-md border border-hairline p-4 space-y-4">
          <h2 className="text-sm font-bold text-ink">
            تقرير طلبات عروض الأسعار والتحويل إلى Odoo (بدون أسعار منشورة)
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              {
                label: 'الطلبات الفعالة (غير الملغاة)',
                val: quoteStatusSummary.total,
                color: 'text-ink',
              },
              { label: 'مقبولة', val: quoteStatusSummary.accepted, color: 'text-status-ok-text' },
              {
                label: 'قيد المتابعة / التفاوض',
                val: quoteStatusSummary.active,
                color: 'text-brand',
              },
              { label: 'مرفوضة', val: quoteStatusSummary.rejected, color: 'text-status-danger-text' },
              { label: 'منتهية الصلاحية', val: quoteStatusSummary.expired, color: 'text-status-warn-text' },
            ].map((box) => (
              <div key={box.label} className="p-3.5 rounded-lg bg-elevated border border-hairline">
                <div className="text-[11px] text-ink-secondary">{box.label}</div>
                <div className={`text-xl font-extrabold font-mono mt-1 ${box.color}`}>{box.val}</div>
              </div>
            ))}
          </div>
          <div className="p-3.5 rounded-lg bg-brand-soft border border-brand-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-ink">
              طلبات عروض الأسعار تُسجَّل بتاريخ الإصدار والصلاحية والكميات فقط دون نشر أسعار
            </span>
            <span className="font-mono font-bold text-brand">
              معدل تحويل طلب العرض لتعاقد Odoo: {formatPercent(kpis.quoteToOrderRate)}
            </span>
          </div>
        </div>
      )}

      {/* TAB 6: Loss Reasons */}
      {activeTab === 'loss' && (
        <div className="bg-surface rounded-md border border-hairline p-4">
          <h2 className="text-sm font-bold text-ink mb-3">تقرير أسباب عدم التعاقد (الخسارة)</h2>
          {charts.lossReasons.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-secondary">
              لا توجد فرص مغلقة كخاسرة ضمن نطاق الفلاتر المختارة.
            </div>
          ) : (
            <div className="space-y-3">
              {charts.lossReasons.map((l) => (
                <div key={l.code} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-ink">{l.label}</span>
                    <span className="font-mono font-bold text-status-danger-text">
                      {l.count} فرصة ({l.percent}%)
                    </span>
                  </div>
                  <div className="h-2 bg-status-danger-bg rounded-full overflow-hidden">
                    <div
                      style={{ width: `${l.percent}%` }}
                      className="h-full bg-brand rounded-full"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: Customer Segments */}
      {activeTab === 'segments' && (
        <div className="bg-surface rounded-md border border-hairline p-4">
          <h2 className="text-sm font-bold text-ink mb-3">تقرير شرائح العملاء المحتملين</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-hairline text-ink-secondary">
                  <th className="py-2.5 px-3 font-semibold">الشريحة</th>
                  <th className="py-2.5 px-3 font-semibold">عدد العملاء</th>
                  <th className="py-2.5 px-3 font-semibold">نسبة التحويل إلى Odoo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {charts.customersBySegment.map((seg) => (
                  <tr key={seg.type} className="hover:bg-hover">
                    <td className="py-2.5 px-3 font-bold text-ink">{seg.label}</td>
                    <td className="py-2.5 px-3 font-mono">{seg.count}</td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-status-ok-text">
                      {formatPercent(seg.conversionRate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 8: Follow-up Compliance */}
      {activeTab === 'followup' && (
        <div className="bg-surface rounded-md border border-hairline p-4 space-y-4">
          <h2 className="text-sm font-bold text-ink">
            تقرير الالتزام بالمتابعة وسرعة الاستجابة
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-4 rounded-lg bg-elevated border border-hairline">
              <div className="text-xs text-ink-secondary">
                نسبة الالتزام بالمتابعة (المهام المستحقة فقط)
              </div>
              <div className="text-xl font-extrabold font-mono text-brand mt-1">
                {formatPercent(kpis.followUpComplianceRate)}
              </div>
            </div>
            <div className="p-4 rounded-lg bg-elevated border border-hairline">
              <div className="text-xs text-ink-secondary">متوسط زمن أول رد</div>
              <div className="text-xl font-extrabold font-mono text-ink mt-1">
                {kpis.avgFirstResponseHours !== null ? `${kpis.avgFirstResponseHours} ساعة` : '—'}
              </div>
            </div>
            <div className="p-4 rounded-lg bg-status-danger-bg border border-status-danger-border">
              <div className="text-xs text-status-danger-text">مهام متابعة متأخرة حالياً</div>
              <div className="text-xl font-extrabold font-mono text-status-danger-text mt-1">
                {snapshot.urgentAlerts.overdueTasks.length}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Interactive KPI Drill-Down Drawer */}
      {drilldownKpi && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex justify-end">
          <div className="bg-surface w-full max-w-lg h-full flex flex-col border-r border-hairline shadow-2xl">
            <div className="p-4 border-b border-hairline flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-mono text-ink-secondary">
                  {drilldownKpi.code} · {drilldownKpi.periodLabel}
                </div>
                <h3 className="text-sm font-bold text-ink mt-0.5">
                  {drilldownKpi.drilldownTitle}
                </h3>
                <div className="text-xs text-ink-secondary mt-1">
                  القيمة المحسوبة:{' '}
                  <strong className="font-mono text-brand">{drilldownKpi.formattedValue}</strong>{' '}
                  · مصدر البيانات: {drilldownKpi.dataSource}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrilldownKpi(null)}
                aria-label="إغلاق التفاصيل"
                className="p-1.5 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-elevated border-b border-hairline text-[11px] text-ink-secondary">
              <strong className="text-ink">المعادلة المعتمدة:</strong> {drilldownKpi.formula}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {drilldownKpi.drilldownRecords.length === 0 ? (
                <div className="py-12 text-center text-xs text-ink-secondary">
                  لا توجد سجلات مطابقة ضمن الفلاتر والفترة الزمنية المختارة.
                </div>
              ) : (
                drilldownKpi.drilldownRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 rounded-lg border border-hairline hover:border-brand-border hover:bg-hover flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink truncate">{rec.title}</div>
                      <div className="text-[11px] text-ink-secondary truncate mt-0.5">
                        {rec.subtitle}
                      </div>
                      <div className="text-[11px] font-semibold text-brand mt-1">
                        {rec.meta}
                        {rec.date && (
                          <span className="text-ink-muted font-mono mr-2">· {rec.date}</span>
                        )}
                      </div>
                    </div>
                    {rec.customerId && (
                      <button
                        type="button"
                        onClick={() => {
                          const cid = rec.customerId!;
                          setDrilldownKpi(null);
                          openCustomerProfile(cid);
                        }}
                        className="h-8 px-2.5 text-[11px] font-bold text-brand hover:bg-brand-soft rounded-lg shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        ملف العميل
                      </button>
                    )}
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
