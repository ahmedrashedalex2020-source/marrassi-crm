import React, { useMemo, useState } from 'react';
import {
  Users,
  Briefcase,
  ArrowLeftRight,
  TrendingUp,
  ArrowUp,
  FileText,
  Phone,
  CheckCircle2,
  Calendar,
  AlertTriangle,
  Clock,
  BarChart3,
} from 'lucide-react';
import { DateRangePreset } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { analyticsService, buildDateRange } from '../services/analyticsService';
import { customerService } from '../services/customerService';
import { taskService } from '../services/taskService';
import {
  CUSTOMER_TYPE_LABELS,
  formatEgyptDate,
  formatNumber,
  formatPercent,
  PIPELINE_STAGE_META,
  TASK_TYPE_LABELS,
} from '../utils/formatters';

const PERIOD_OPTIONS: { value: DateRangePreset; label: string }[] = [
  { value: 'today', label: 'اليوم' },
  { value: 'last_7_days', label: 'آخر 7 أيام' },
  { value: 'last_30_days', label: 'آخر 30 يوم' },
  { value: 'this_month', label: 'هذا الشهر' },
  { value: 'last_month', label: 'الشهر السابق' },
  { value: 'custom', label: 'فترة مخصصة' },
];

const PIPELINE_CHEVRON_COLORS = [
  '#1D6CF5', // جديد
  '#0EA5E9', // تواصل
  '#0284C7', // مؤهل
  '#14B8A6', // عرض سعر
  '#F59E0B', // تفاوض
  '#15803D', // تم التعاقد (Odoo)
];

const LETTER_TILE_COLORS = [
  'bg-status-warn-bg text-status-warn-text',
  'bg-status-ok-bg text-status-ok-text',
  'bg-brand-soft text-brand',
  'bg-brand-soft text-brand',
  'bg-brand-soft text-brand',
];

export function DashboardView() {
  const { currentUser } = useAuth();
  const { db, navigateTo, openCustomerProfile } = useCRM();

  const [preset, setPreset] = useState<DateRangePreset>('last_30_days');
  const [customStart, setCustomStart] = useState(buildDateRange('last_30_days').startDate);
  const [customEnd, setCustomEnd] = useState(buildDateRange('last_30_days').endDate);
  const [activeChartTab, setActiveChartTab] = useState<'timeline' | 'sources' | 'regions' | 'loss'>(
    'timeline'
  );
  const [hoveredPointIdx, setHoveredPointIdx] = useState<number>(9);
  const [bottomRightTab, setBottomRightTab] = useState<'urgent' | 'contacts'>('urgent');

  const dateRange = useMemo(
    () => buildDateRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const snapshot = useMemo(() => {
    if (!currentUser) return null;
    return analyticsService.computeSnapshot(db, currentUser, { dateRange });
  }, [db, currentUser, dateRange]);

  const accessibleCustomers = useMemo(() => {
    if (!currentUser) return [];
    return customerService.getAccessibleCustomers(db, currentUser);
  }, [db, currentUser]);

  const activeLeads = useMemo(
    () => accessibleCustomers.filter((c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost'),
    [accessibleCustomers]
  );

  const recentLeads = useMemo(() => {
    return [...activeLeads]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5);
  }, [activeLeads]);

  const recentActivities = useMemo(() => {
    const allowedIds = new Set(accessibleCustomers.map((c) => c.id));
    return db.activities
      .filter((a) => allowedIds.has(a.customerId))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 5);
  }, [db.activities, accessibleCustomers]);

  const upcomingTasks = useMemo(() => {
    if (!currentUser) return [];
    return taskService
      .getAccessibleTasks(db, currentUser)
      .filter((t) => t.status !== 'completed' && t.status !== 'cancelled')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5);
  }, [db, currentUser]);

  if (!currentUser || !snapshot) return null;

  const isRep = currentUser.role === 'SALES_REPRESENTATIVE';
  const { kpis, repPersonal, pipelineSummary, charts, repLeaderboard, urgentAlerts } = snapshot;

  const userNameMap = new Map(db.users.map((u) => [u.id, u.fullName]));
  const customerMap = new Map(db.customers.map((c) => [c.id, c]));

  const areaPoints = charts.newCustomersByDay;
  const maxAreaCount = Math.max(...areaPoints.map((p) => p.count), 4);
  const svgW = 540;
  const svgH = 170;
  const padX = 24;
  const padY = 18;
  const coords = areaPoints.map((pt, idx) => {
    const x =
      padX +
      (areaPoints.length > 1
        ? (idx / (areaPoints.length - 1)) * (svgW - padX * 2)
        : (svgW - padX * 2) / 2);
    const y = svgH - padY - (pt.count / maxAreaCount) * (svgH - padY * 2);
    return { x, y, ...pt };
  });
  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${svgH - padY} L ${coords[0].x.toFixed(1)} ${svgH - padY} Z`
      : '';
  const safeHoverIdx = Math.min(hoveredPointIdx, Math.max(0, coords.length - 1));
  const activePoint = coords[safeHoverIdx];

  const relativeTimeArabic = (iso: string) => {
    const diffHrs = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 3600000));
    if (diffHrs < 1) return 'منذ دقائق';
    if (diffHrs < 24) return `منذ ${diffHrs} س`;
    const days = Math.floor(diffHrs / 24);
    return `منذ ${days} يوم`;
  };

  const formatCalendarChip = (isoDate: string) => {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return { month: '—', day: '—' };
    return {
      month: new Intl.DateTimeFormat('ar-EG', { month: 'short' }).format(d),
      day: String(d.getDate()),
    };
  };

  const maxRepLeads = Math.max(...repLeaderboard.map((r) => r.customersCount), 1);
  const totalPipelineLeads = pipelineSummary.reduce((sum, st) => sum + st.count, 0);

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-ink">
            {isRep ? `لوحة متابعتي — ${currentUser.fullName}` : 'لوحة متابعة العملاء المحتملين'}
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            الفترة: <span className="font-mono">{dateRange.startDate}</span> إلى{' '}
            <span className="font-mono">{dateRange.endDate}</span> · نطاق عملاء السوشيال ميديا حتى التحويل إلى Odoo
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="اختيار الفترة الزمنية"
            value={preset}
            onChange={(e) => setPreset(e.target.value as DateRangePreset)}
            className="h-9 px-3 text-xs font-semibold bg-surface border border-hairline rounded-lg text-ink cursor-pointer focus:border-brand focus:outline-none"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 px-2.5 text-xs font-mono bg-surface border border-hairline rounded-lg"
              />
              <span className="text-xs text-ink-secondary">إلى</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 px-2.5 text-xs font-mono bg-surface border border-hairline rounded-lg"
              />
            </div>
          )}
        </div>
      </div>

      {/* ROW 1: 4 Calm KPI Cards (Zero Prices) */}
      {isRep ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => navigateTo('customers')}
            className="bg-surface rounded-md border border-hairline p-4 text-right hover:border-hairline-strong transition-all cursor-pointer flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-ink-secondary">عملائي الجدد</div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-ink">
                {formatNumber(repPersonal.myNewCustomers)}
              </div>
              <div className="text-[11px] text-status-ok-text font-medium">
                فرصي المفتوحة: {repPersonal.myOpenOpportunities}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('quotes')}
            className="bg-surface rounded-md border border-hairline p-4 text-right hover:border-hairline-strong transition-all cursor-pointer flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-full bg-status-ok-bg text-status-ok-text flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-ink-secondary">طلبات عروض الأسعار</div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-ink">
                {formatNumber(repPersonal.myQuotesCount)}
              </div>
              <div className="text-[11px] text-status-ok-text font-medium">
                تعاقدات (Odoo): {repPersonal.myOrdersCount}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('my_daily_tasks')}
            className="bg-surface rounded-md border border-hairline p-4 text-right hover:border-hairline-strong transition-all cursor-pointer flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-full bg-status-warn-bg text-status-warn-text flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-ink-secondary">مهامي اليوم / المتأخرة</div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-ink">
                {repPersonal.myTasksToday}{' '}
                <span className="text-xs text-status-danger-text">({repPersonal.myOverdueTasks} متأخرة)</span>
              </div>
              <div className="text-[11px] text-status-warn-text font-medium">فتح خطة يومي</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('odoo_handover')}
            className="bg-surface rounded-md border border-hairline p-4 text-right hover:border-hairline-strong transition-all cursor-pointer flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-full bg-status-ok-bg text-status-ok-text flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-ink-secondary">نسبة التحويل إلى Odoo</div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-ink">
                {formatPercent(repPersonal.myConversionRate)}
              </div>
              <div className="text-[11px] text-status-ok-text font-medium">
                التعاقدات المحوّلة خلال الفترة
              </div>
            </div>
          </button>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => navigateTo('customers')}
              className="bg-surface rounded-md border border-hairline p-4 text-right hover:border-hairline-strong transition-all cursor-pointer flex items-center gap-3.5"
            >
              <div className="w-10 h-10 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-ink-secondary">إجمالي العملاء الجدد</div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-ink">
                  {formatNumber(kpis.totalNewCustomers)}
                </div>
                <div className="text-[11px] text-status-ok-text font-semibold inline-flex items-center gap-1">
                  <ArrowUp className="w-3 h-3" />
                  <span>{kpis.newCustomersThisWeek} هذا الأسبوع</span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('pipeline')}
              className="bg-surface rounded-md border border-hairline p-4 text-right hover:border-hairline-strong transition-all cursor-pointer flex items-center gap-3.5"
            >
              <div className="w-10 h-10 rounded-full bg-status-ok-bg text-status-ok-text flex items-center justify-center shrink-0">
                <Briefcase className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-ink-secondary">الفرص المفتوحة</div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-ink">
                  {formatNumber(kpis.openOpportunities)}
                </div>
                <div className="text-[11px] text-status-ok-text font-semibold">
                  {kpis.issuedQuotesCount} طلب عرض سعر صادر
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('odoo_handover')}
              className="bg-surface rounded-md border border-hairline p-4 text-right hover:border-hairline-strong transition-all cursor-pointer flex items-center gap-3.5"
            >
              <div className="w-10 h-10 rounded-full bg-status-ok-bg text-status-ok-text flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-ink-secondary">تم التعاقد (تسليم إلى Odoo)</div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-status-ok-text">
                  {formatNumber(kpis.ordersCount)}
                </div>
                <div className="text-[11px] text-status-ok-text font-semibold">
                  عرض قائمة التسليم للنسخ
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('reports')}
              className="bg-surface rounded-md border border-hairline p-4 text-right hover:border-hairline-strong transition-all cursor-pointer flex items-center gap-3.5"
            >
              <div className="w-10 h-10 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-ink-secondary">نسبة التحويل إلى Odoo</div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-ink">
                  {formatPercent(kpis.conversionToOrderRate)}
                </div>
                <div className="text-[11px] text-status-ok-text font-semibold">
                  من عرض سعر لتعاقد: {formatPercent(kpis.quoteToOrderRate)}
                </div>
              </div>
            </button>
          </section>

          {/* Compact Secondary 4-KPI Strip */}
          <section className="bg-surface rounded-md border border-hairline grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-hairline">
            <button
              type="button"
              onClick={() => navigateTo('customers', { customerFollowUp: 'new_this_week' })}
              className="p-3 text-right hover:bg-hover transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-ink-secondary">عملاء جدد هذا الأسبوع</div>
              <div className="text-base font-extrabold font-mono tabular-nums text-ink mt-0.5">
                {formatNumber(kpis.newCustomersThisWeek)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('quotes', { quoteFilter: 'issued' })}
              className="p-3 text-right hover:bg-hover transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-ink-secondary">طلبات عروض الأسعار الصادرة</div>
              <div className="text-base font-extrabold font-mono tabular-nums text-brand mt-0.5">
                {formatNumber(kpis.issuedQuotesCount)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('reports')}
              className="p-3 text-right hover:bg-hover transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-ink-secondary">الالتزام بالمتابعة</div>
              <div className="text-base font-extrabold font-mono tabular-nums text-status-ok-text mt-0.5">
                {formatPercent(kpis.followUpComplianceRate)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('reports')}
              className="p-3 text-right hover:bg-hover transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-ink-secondary">متوسط زمن أول رد</div>
              <div className="text-base font-extrabold font-mono tabular-nums text-ink mt-0.5">
                {kpis.avgFirstResponseHours !== null
                  ? `${kpis.avgFirstResponseHours.toFixed(1)} ساعة`
                  : '—'}
              </div>
            </button>
          </section>
        </>
      )}

      {/* ROW 2 (7/5): Sales Pipeline Chevron Bar + Activity Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <section className="xl:col-span-7 bg-surface rounded-md border border-hairline p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-ink">مسار العملاء المحتملين حتى Odoo</h2>
              <button
                type="button"
                onClick={() => navigateTo('pipeline')}
                className="text-xs font-semibold text-brand hover:underline cursor-pointer"
              >
                فتح لوحة Kanban
              </button>
            </div>

            <div className="grid grid-cols-6 gap-1 mb-4">
              {pipelineSummary.map((st, idx) => (
                <button
                  key={st.stage}
                  type="button"
                  onClick={() =>
                    st.stage === 'handed_to_odoo'
                      ? navigateTo('odoo_handover')
                      : navigateTo('customers', { customerStage: st.stage })
                  }
                  title={`${st.label}: ${st.count} عملاء`}
                  style={{
                    backgroundColor: PIPELINE_CHEVRON_COLORS[idx % PIPELINE_CHEVRON_COLORS.length],
                    clipPath:
                      idx === 0
                        ? 'polygon(0% 0%, 92% 0%, 100% 50%, 92% 100%, 0% 100%)'
                        : 'polygon(0% 0%, 92% 0%, 100% 50%, 92% 100%, 0% 100%, 8% 50%)',
                  }}
                  className="h-4 w-full rounded-xs hover:opacity-90 transition-opacity cursor-pointer"
                />
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {pipelineSummary.map((st, idx) => (
                <button
                  key={`stat-${st.stage}`}
                  type="button"
                  onClick={() =>
                    st.stage === 'handed_to_odoo'
                      ? navigateTo('odoo_handover')
                      : navigateTo('customers', { customerStage: st.stage })
                  }
                  className="text-right p-2 rounded-lg hover:bg-hover transition-colors cursor-pointer"
                >
                  <div
                    style={{
                      color: idx === 5 ? '#15803D' : idx === 0 ? '#1D6CF5' : '#475569',
                    }}
                    className="text-[11px] font-bold truncate"
                  >
                    {st.label}
                  </div>
                  <div className="text-lg font-extrabold font-mono tabular-nums text-ink mt-0.5">
                    {st.count}
                  </div>
                  <div className="text-[10px] text-ink-secondary">عميل محتمل</div>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-hairline flex items-center justify-between text-xs">
            <span className="text-ink-secondary">إجمالي العملاء داخل المسار (غير المفقودين)</span>
            <span className="text-base font-extrabold font-mono tabular-nums text-ink">
              {formatNumber(totalPipelineLeads)} عميل
            </span>
          </div>
        </section>

        <section className="xl:col-span-5 bg-surface rounded-md border border-hairline p-4 sm:p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-ink">أحدث أنشطة المتابعة</h2>
            <button
              type="button"
              onClick={() => navigateTo('customers')}
              className="text-xs font-semibold text-brand hover:underline cursor-pointer"
            >
              عرض الكل
            </button>
          </div>

          <div className="space-y-2.5 flex-1">
            {recentActivities.map((act) => {
              const cust = customerMap.get(act.customerId);
              const iconStyle =
                act.type === 'quote_sent' || act.type === 'quote_updated'
                  ? { bg: 'bg-brand-soft text-brand', Icon: FileText }
                  : act.type === 'call' || act.type === 'whatsapp'
                    ? { bg: 'bg-status-ok-bg text-status-ok-text', Icon: Phone }
                    : act.type === 'order_created' || act.type === 'delivery'
                      ? { bg: 'bg-status-ok-bg text-status-ok-text', Icon: ArrowLeftRight }
                      : { bg: 'bg-brand-soft text-brand', Icon: CheckCircle2 };
              const ActIcon = iconStyle.Icon;

              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => openCustomerProfile(act.customerId)}
                  className="w-full flex items-start gap-2.5 text-right hover:bg-hover p-1.5 -mx-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <div
                    className={`w-8 h-8 rounded-lg ${iconStyle.bg} flex items-center justify-center shrink-0`}
                  >
                    <ActIcon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-ink truncate">
                      {cust?.companyName ?? act.customerId} — {act.notes}
                    </div>
                    <div className="text-[11px] text-ink-secondary mt-0.5">بواسطة {act.userName}</div>
                  </div>
                  <span className="text-[10px] text-ink-muted whitespace-nowrap shrink-0">
                    {relativeTimeArabic(act.timestamp)}
                  </span>
                </button>
              );
            })}
            {recentActivities.length === 0 && (
              <div className="py-8 text-center text-xs text-ink-secondary">
                لا توجد أنشطة مسجلة بعد.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* ROW 3 (5/7): Team Performance + Leads Trend Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <section className="xl:col-span-5 bg-surface rounded-md border border-hairline p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-ink">أداء المندوبين (التحويل إلى Odoo)</h2>
              <button
                type="button"
                onClick={() => navigateTo('reports')}
                className="text-xs font-semibold text-brand hover:underline cursor-pointer"
              >
                تقرير مفصل
              </button>
            </div>

            <div className="space-y-3.5">
              {repLeaderboard.map((rep) => {
                const barPct = Math.max(8, Math.round((rep.customersCount / maxRepLeads) * 100));
                return (
                  <div key={rep.repId} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-full bg-brand-soft text-brand text-[11px] font-bold flex items-center justify-center shrink-0">
                          {rep.repName.slice(0, 2)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-ink truncate">
                            {rep.repName}
                          </div>
                          <div className="text-[11px] text-ink-secondary">
                            {rep.customersCount} عميل · {rep.quotesCount} طلب عرض · {rep.ordersCount}{' '}
                            تعاقد Odoo
                          </div>
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        <div className="text-xs font-extrabold font-mono tabular-nums text-status-ok-text">
                          تحويل {formatPercent(rep.conversionRate)}
                        </div>
                        <div className="text-[10px] font-mono text-ink-secondary">
                          التزام {formatPercent(rep.taskAdherenceRate)}
                        </div>
                      </div>
                    </div>

                    <div className="h-1.5 bg-hover rounded-full overflow-hidden">
                      <div
                        style={{ width: `${barPct}%` }}
                        className="h-full bg-brand rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
              {repLeaderboard.length === 0 && (
                <div className="py-8 text-center text-xs text-ink-secondary">
                  لا توجد بيانات مندوبين متاحة في النطاق الحالي.
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="xl:col-span-7 bg-surface rounded-md border border-hairline p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-bold text-ink">
                  {activeChartTab === 'timeline' && 'تدفق العملاء المحتملين الجدد بمرور الوقت'}
                  {activeChartTab === 'sources' && 'العملاء حسب مصدر السوشيال ميديا'}
                  {activeChartTab === 'regions' && 'توزيع العملاء حسب المنطقة'}
                  {activeChartTab === 'loss' && 'أسباب عدم التعاقد (الخسارة)'}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-elevated rounded-lg">
                {(
                  [
                    { id: 'timeline', label: 'الزمني' },
                    { id: 'sources', label: 'المصادر' },
                    { id: 'regions', label: 'المناطق' },
                    { id: 'loss', label: 'الخسارة' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveChartTab(t.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      activeChartTab === t.id
                        ? 'bg-surface text-brand shadow-2xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {activeChartTab === 'timeline' && (
              <div className="relative pt-1">
                {activePoint && (
                  <div className="flex items-center justify-between text-xs mb-1.5 px-1">
                    <span className="text-ink-secondary">
                      التاريخ: <strong className="text-ink">{activePoint.dateLabel}</strong>
                    </span>
                    <span className="font-mono font-bold text-brand">
                      {activePoint.count} عميل محتمل جديد
                    </span>
                  </div>
                )}
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-44 overflow-visible"
                  role="img"
                  aria-label="مخطط تدفق العملاء المحتملين بمرور الوقت"
                >
                  <defs>
                    <linearGradient id="marasiAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563EB" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75, 1].map((g) => (
                    <line
                      key={g}
                      x1={padX}
                      x2={svgW - padX}
                      y1={padY + (svgH - padY * 2) * g}
                      y2={padY + (svgH - padY * 2) * g}
                      stroke="#EEF2F7"
                      strokeWidth="1"
                    />
                  ))}
                  {areaPath && <path d={areaPath} fill="url(#marasiAreaGrad)" />}
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke="#1D6CF5"
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                  )}
                  {coords.map((pt, idx) => (
                    <g
                      key={pt.isoDate}
                      onMouseEnter={() => setHoveredPointIdx(idx)}
                      onClick={() => setHoveredPointIdx(idx)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={idx === safeHoverIdx ? 5 : 3.2}
                        fill="#FFFFFF"
                        stroke="#1D6CF5"
                        strokeWidth={idx === safeHoverIdx ? 2.5 : 1.8}
                      />
                    </g>
                  ))}
                </svg>
                <div className="flex items-center justify-between text-[10px] text-ink-muted px-3 mt-1">
                  {areaPoints
                    .filter((_, i) => i % 2 === 0 || i === areaPoints.length - 1)
                    .map((p) => (
                      <span key={p.isoDate}>{p.dateLabel}</span>
                    ))}
                </div>
              </div>
            )}

            {activeChartTab === 'sources' && (
              <div className="space-y-2.5 pt-1">
                {charts.customersBySource.slice(0, 6).map((s) => {
                  const maxS = Math.max(...charts.customersBySource.map((x) => x.count), 1);
                  return (
                    <div key={s.sourceKey} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-ink">{s.label}</span>
                        <span className="font-mono text-ink-secondary">
                          {s.count} عميل · {s.convertedCount} Odoo
                        </span>
                      </div>
                      <div className="h-1.5 bg-hover rounded-full overflow-hidden">
                        <div
                          style={{ width: `${Math.round((s.count / maxS) * 100)}%` }}
                          className="h-full bg-brand rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeChartTab === 'regions' && (
              <div className="space-y-2.5 pt-1">
                {charts.customersByRegion.slice(0, 6).map((r) => {
                  const maxR = Math.max(...charts.customersByRegion.map((x) => x.count), 1);
                  return (
                    <div key={r.region} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-ink">{r.region}</span>
                        <span className="font-mono text-ink-secondary">{r.count} عميل</span>
                      </div>
                      <div className="h-1.5 bg-hover rounded-full overflow-hidden">
                        <div
                          style={{ width: `${Math.round((r.count / maxR) * 100)}%` }}
                          className="h-full bg-[#16A34A] rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeChartTab === 'loss' && (
              <div className="space-y-2.5 pt-1">
                {charts.lossReasons.length === 0 ? (
                  <div className="py-10 text-center text-xs text-ink-secondary">
                    لا توجد فرص خاسرة مسجلة في النطاق الحالي.
                  </div>
                ) : (
                  charts.lossReasons.map((l) => (
                    <div key={l.code} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-ink">{l.label}</span>
                        <span className="font-mono text-status-danger-text">
                          {l.count} ({l.percent}%)
                        </span>
                      </div>
                      <div className="h-1.5 bg-status-danger-bg rounded-full overflow-hidden">
                        <div
                          style={{ width: `${l.percent}%` }}
                          className="h-full bg-brand rounded-full"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* ROW 4 (3 Columns): Recent Leads + Upcoming Follow-ups + Urgent Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="bg-surface rounded-md border border-hairline p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-ink">أحدث العملاء المحتملين</h2>
            <button
              type="button"
              onClick={() => navigateTo('customers')}
              className="text-xs font-semibold text-brand hover:underline cursor-pointer"
            >
              عرض الكل
            </button>
          </div>
          <div className="space-y-2.5">
            {recentLeads.map((lead, idx) => (
              <button
                key={lead.id}
                type="button"
                onClick={() => openCustomerProfile(lead.id)}
                className="w-full flex items-center justify-between gap-2.5 p-1.5 -mx-1.5 rounded-lg hover:bg-hover text-right transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 ${
                      LETTER_TILE_COLORS[idx % LETTER_TILE_COLORS.length]
                    }`}
                  >
                    {(lead.companyName || lead.fullName).trim()[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-ink truncate">
                      {lead.companyName || lead.fullName}
                    </div>
                    <div className="text-[11px] text-ink-secondary truncate">
                      {CUSTOMER_TYPE_LABELS[lead.customerType]} · {lead.region}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] text-ink-muted shrink-0">
                  {relativeTimeArabic(lead.createdAt)}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="bg-surface rounded-md border border-hairline p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-ink">المتابعات والمهام القادمة</h2>
            <button
              type="button"
              onClick={() => navigateTo('tasks')}
              className="text-xs font-semibold text-brand hover:underline cursor-pointer"
            >
              عرض الكل
            </button>
          </div>
          <div className="space-y-2.5">
            {upcomingTasks.map((task) => {
              const chip = formatCalendarChip(task.dueDate);
              const isOverdue = taskService.computeEffectiveStatus(task) === 'overdue';
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => openCustomerProfile(task.customerId)}
                  className="w-full flex items-center justify-between gap-2.5 p-1.5 -mx-1.5 rounded-lg hover:bg-hover text-right transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg flex flex-col items-center justify-center leading-none shrink-0 ${
                        isOverdue
                          ? 'bg-status-danger-bg text-status-danger-text'
                          : 'bg-brand-soft text-brand'
                      }`}
                    >
                      <span className="text-[9px] font-semibold">{chip.month}</span>
                      <span className="text-xs font-extrabold font-mono mt-0.5">{chip.day}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink truncate">{task.title}</div>
                      <div className="text-[11px] text-ink-secondary truncate">
                        {userNameMap.get(task.assignedUserId) ?? '—'} · {TASK_TYPE_LABELS[task.type]}
                      </div>
                    </div>
                  </div>
                  <Calendar
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isOverdue ? 'text-status-danger-text' : 'text-ink-muted'
                    }`}
                  />
                </button>
              );
            })}
            {upcomingTasks.length === 0 && (
              <div className="py-8 text-center text-xs text-ink-secondary">
                لا توجد مهام قادمة حالياً.
              </div>
            )}
          </div>
        </section>

        <section className="bg-surface rounded-md border border-hairline p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-ink">
              {bottomRightTab === 'urgent' ? 'تنبيهات المتابعة السريعة' : 'أكبر الكميات المطلوبة'}
            </h2>
            <div className="inline-flex p-0.5 bg-elevated rounded-lg text-[11px]">
              <button
                type="button"
                onClick={() => setBottomRightTab('urgent')}
                className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                  bottomRightTab === 'urgent' ? 'bg-surface text-brand shadow-2xs' : 'text-ink-secondary'
                }`}
              >
                تنبيهات
              </button>
              <button
                type="button"
                onClick={() => setBottomRightTab('contacts')}
                className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                  bottomRightTab === 'contacts'
                    ? 'bg-surface text-brand shadow-2xs'
                    : 'text-ink-secondary'
                }`}
              >
                الأعلى كمية
              </button>
            </div>
          </div>

          {bottomRightTab === 'urgent' ? (
            <div className="space-y-2 text-xs">
              <button
                type="button"
                onClick={() => navigateTo('quotes', { quoteFilter: 'no_reply_48h' })}
                className="w-full p-2.5 rounded-lg bg-brand-soft hover:bg-brand-soft flex items-center justify-between cursor-pointer transition-colors"
              >
                <span className="font-semibold text-brand flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-brand" />
                  طلبات عروض بلا رد (+48 ساعة)
                </span>
                <span className="font-mono font-extrabold text-brand">
                  {urgentAlerts.quotesNoReply48h.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('customers', { customerFollowUp: 'overdue_14d' })}
                className="w-full p-2.5 rounded-lg bg-status-warn-bg hover:bg-status-warn-bg flex items-center justify-between cursor-pointer transition-colors"
              >
                <span className="font-semibold text-status-warn-text flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-status-warn-text" />
                  عملاء بلا تواصل (+14 يوم)
                </span>
                <span className="font-mono font-extrabold text-status-warn-text">
                  {urgentAlerts.inactiveCustomers14d.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('tasks', { taskFilter: 'overdue' })}
                className="w-full p-2.5 rounded-lg bg-status-danger-bg hover:bg-status-danger-bg flex items-center justify-between cursor-pointer transition-colors"
              >
                <span className="font-semibold text-status-danger-text flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-status-danger-text" />
                  مهام متابعة متأخرة
                </span>
                <span className="font-mono font-extrabold text-status-danger-text">
                  {urgentAlerts.overdueTasks.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('quotes', { quoteFilter: 'expiring_soon' })}
                className="w-full p-2.5 rounded-lg bg-brand-soft hover:bg-brand-soft flex items-center justify-between cursor-pointer transition-colors"
              >
                <span className="font-semibold text-brand flex items-center gap-2">
                  <FileText className="w-3.5 h-3.5 text-brand" />
                  طلبات عروض قاربت على الانتهاء
                </span>
                <span className="font-mono font-extrabold text-brand">
                  {urgentAlerts.expiringQuotes.length}
                </span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {[...activeLeads]
                .sort((a, b) => (b.estimatedQuantity || 0) - (a.estimatedQuantity || 0))
                .slice(0, 5)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openCustomerProfile(c.id)}
                    className="w-full flex items-center justify-between gap-2 p-1.5 -mx-1.5 rounded-lg hover:bg-hover text-right cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink truncate">{c.fullName}</div>
                      <div className="text-[11px] text-ink-secondary truncate">
                        {c.companyName} · {c.estimatedQuantity} {c.estimatedUnit}
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-brand shrink-0">
                      {PIPELINE_STAGE_META[c.stage].label} · {formatEgyptDate(c.lastContactAt)}
                    </span>
                  </button>
                ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
