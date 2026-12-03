import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Flame,
  Inbox,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { commandCenterService } from '../services/commandCenterService';

export function SalesCommandCenterView() {
  const { currentUser } = useAuth();
  const { db, navigateTo, openCustomerProfile } = useCRM();

  const [trendMetric, setTrendMetric] = useState<'newLeads' | 'quotes' | 'handedToOdoo'>('newLeads');
  const [showMoreMetrics, setShowMoreMetrics] = useState(false);
  const [showAllActions, setShowAllActions] = useState(false);

  const metrics = useMemo(
    () => (currentUser ? commandCenterService.computeMetrics(db, currentUser) : null),
    [db, currentUser]
  );

  const dailyTrend = useMemo(
    () => (currentUser ? commandCenterService.computeDailyLeadsTrend(db, currentUser, 14) : []),
    [db, currentUser]
  );

  const repComparison = useMemo(
    () => (currentUser ? commandCenterService.computeRepComparison(db, currentUser) : []),
    [db, currentUser]
  );

  const actionRequired = useMemo(
    () => (currentUser ? commandCenterService.computeSalesActionRequired(db, currentUser) : []),
    [db, currentUser]
  );

  if (!currentUser || !metrics) return null;

  const isRep = currentUser.role === 'SALES_REPRESENTATIVE';
  const maxTrendVal = Math.max(
    1,
    ...dailyTrend.map((d) =>
      trendMetric === 'newLeads'
        ? d.newLeadsCount
        : trendMetric === 'quotes'
          ? d.quotesCount
          : d.handedToOdooCount
    )
  );

  // Calm default: show max 3 management action items unless "عرض الكل" is toggled
  const visibleActions = showAllActions ? actionRequired : actionRequired.slice(0, 3);

  return (
    <div className="space-y-4">
      {/* Calm Minimal Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-bold text-ink">
            {isRep ? 'ملخص نشاطي اليومي' : 'مركز قيادة العملاء المحتملين'}
          </h2>
          <p className="text-[12px] text-ink-secondary mt-0.5">
            نظرة هادئة ومباشرة على تدفق عملاء السوشيال ميديا حتى التعاقد والتحويل إلى Odoo (بدون أي أسعار منشورة).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => navigateTo('my_daily_tasks')}
            className="text-[12px] font-semibold bg-brand hover:bg-brand-hover text-white px-3 py-1.5 rounded-lg transition-colors"
          >
            مهامي اليومية
          </button>
          <button
            onClick={() => navigateTo('lead_inbox')}
            className="text-[12px] font-semibold bg-surface hover:bg-hover text-ink border border-hairline px-3 py-1.5 rounded-lg transition-colors"
          >
            صندوق العملاء ({metrics.uncontactedCustomers})
          </button>
        </div>
      </div>

      {/* 4 Clean Primary KPI Cards (Compact, Calm, Spacious) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          onClick={() => navigateTo('lead_inbox')}
          className="text-right bg-surface border border-hairline hover:border-hairline-strong rounded-md p-3.5 transition-colors"
        >
          <div className="flex items-center justify-between text-ink-secondary">
            <span className="text-[11px] font-medium">عملاء لم يُتواصل معهم</span>
            <Inbox className="w-4 h-4 text-status-danger-text" />
          </div>
          <div className="text-[22px] font-bold text-ink mt-1 font-mono">
            {metrics.uncontactedCustomers}
          </div>
          <div className="text-[11px] text-ink-secondary mt-0.5">
            جدد اليوم: <strong className="text-ink">{metrics.newCustomersToday}</strong>
          </div>
        </button>

        <button
          onClick={() => navigateTo('hot_leads')}
          className="text-right bg-surface border border-hairline hover:border-hairline-strong rounded-md p-3.5 transition-colors"
        >
          <div className="flex items-center justify-between text-ink-secondary">
            <span className="text-[11px] font-medium">العملاء ذات الأولوية</span>
            <Flame className="w-4 h-4 text-brand" />
          </div>
          <div className="text-[22px] font-bold text-ink mt-1 font-mono">
            {metrics.hotLeadsCount}
          </div>
          <div className="text-[11px] text-ink-secondary mt-0.5">
            إجمالي النشطين: <strong className="text-ink">{metrics.activeLeadsCount}</strong>
          </div>
        </button>

        <button
          onClick={() => navigateTo('quotes')}
          className="text-right bg-surface border border-hairline hover:border-hairline-strong rounded-md p-3.5 transition-colors"
        >
          <div className="flex items-center justify-between text-ink-secondary">
            <span className="text-[11px] font-medium">طلبات عروض بانتظار المتابعة</span>
            <FileText className="w-4 h-4 text-brand" />
          </div>
          <div className="text-[22px] font-bold text-ink mt-1 font-mono">
            {metrics.pendingQuotesCount}
          </div>
          <div className="text-[11px] text-ink-secondary mt-0.5">
            متأخرة (+48س):{' '}
            <strong className={metrics.delayedQuotesCount > 0 ? 'text-status-danger-text' : 'text-status-ok-text'}>
              {metrics.delayedQuotesCount}
            </strong>
          </div>
        </button>

        <button
          onClick={() => navigateTo('odoo_handover')}
          className="text-right bg-surface border border-hairline hover:border-status-ok-border rounded-md p-3.5 transition-colors"
        >
          <div className="flex items-center justify-between text-ink-secondary">
            <span className="text-[11px] font-medium">تم التسليم إلى Odoo</span>
            <UserCheck className="w-4 h-4 text-status-ok-text" />
          </div>
          <div className="text-[22px] font-bold text-status-ok-text mt-1 font-mono">
            {metrics.handedToOdooCount}
          </div>
          <div className="text-[11px] text-ink-secondary mt-0.5">
            نسبة التحويل:{' '}
            <strong className="text-ink">
              {metrics.leadToOdooRate !== null ? `${metrics.leadToOdooRate}%` : '—'}
            </strong>
          </div>
        </button>
      </div>

      {/* Expandable Secondary KPIs behind "عرض المزيد" */}
      <div>
        <button
          onClick={() => setShowMoreMetrics((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-secondary hover:text-ink"
        >
          {showMoreMetrics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {showMoreMetrics ? 'إخفاء المؤشرات الإضافية' : 'عرض المزيد من المؤشرات'}
        </button>

        {showMoreMetrics && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mt-2.5">
            <div className="bg-elevated border border-hairline rounded-md p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-ink-secondary">متوسط زمن أول تواصل</div>
                <div className="text-[16px] font-bold text-ink font-mono mt-0.5">
                  {metrics.avgFirstResponseHours !== null ? `${metrics.avgFirstResponseHours} ساعة` : '—'}
                </div>
              </div>
              <Clock className="w-4 h-4 text-ink-secondary" />
            </div>

            <div className="bg-elevated border border-hairline rounded-md p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-ink-secondary">صفقات قريبة من التعاقد</div>
                <div className="text-[16px] font-bold text-ink font-mono mt-0.5">
                  {metrics.dealsInNegotiationCount}
                </div>
              </div>
              <TrendingUp className="w-4 h-4 text-brand" />
            </div>

            <div className="bg-elevated border border-hairline rounded-md p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-ink-secondary">إجمالي العملاء المحتملين النشطين</div>
                <div className="text-[16px] font-bold text-ink font-mono mt-0.5">
                  {metrics.activeLeadsCount}
                </div>
              </div>
              <Users className="w-4 h-4 text-brand" />
            </div>
          </div>
        )}
      </div>

      {/* Main Middle Grid: Daily Trend + Rep Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Daily Leads / Quotes / Odoo Handover Trend */}
        <div className="lg:col-span-7 bg-surface border border-hairline rounded-md p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-[13px] font-bold text-ink">حركة آخر 14 يوماً</h3>
              <p className="text-[11px] text-ink-secondary">توزيع العملاء الجدد وطلبات العروض والتسليم إلى Odoo</p>
            </div>
            <div className="inline-flex bg-elevated p-0.5 rounded-lg text-[11px]">
              {(
                [
                  { id: 'newLeads', label: 'عملاء جدد' },
                  { id: 'quotes', label: 'طلبات عروض' },
                  { id: 'handedToOdoo', label: 'تسليم Odoo' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setTrendMetric(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    trendMetric === tab.id
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-end gap-1.5 h-36 pt-3">
            {dailyTrend.map((d) => {
              const val =
                trendMetric === 'newLeads'
                  ? d.newLeadsCount
                  : trendMetric === 'quotes'
                    ? d.quotesCount
                    : d.handedToOdooCount;
              const pct = Math.max(6, Math.round((val / maxTrendVal) * 100));
              const barColor =
                trendMetric === 'newLeads'
                  ? 'bg-brand'
                  : trendMetric === 'quotes'
                    ? 'bg-brand'
                    : 'bg-[#16A34A]';
              return (
                <div
                  key={d.isoDate}
                  className="flex-1 flex flex-col items-center gap-1 group"
                  title={`${d.label}: ${val}`}
                >
                  <span className="text-[10px] font-mono text-ink-secondary opacity-80">
                    {val > 0 ? val : ''}
                  </span>
                  <div className="w-full h-24 bg-elevated rounded-md flex items-end overflow-hidden">
                    <div
                      className={`w-full ${barColor} rounded-t-md transition-all`}
                      style={{ height: `${val > 0 ? pct : 4}%`, opacity: val > 0 ? 0.85 : 0.2 }}
                    />
                  </div>
                  <span className="text-[9px] text-ink-muted truncate max-w-full">{d.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Rep Performance Compact Table */}
        <div className="lg:col-span-5 bg-surface border border-hairline rounded-md p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[13px] font-bold text-ink">أداء المندوبين</h3>
            <button
              onClick={() => navigateTo('reports')}
              className="text-[11px] font-semibold text-brand hover:underline"
            >
              التقرير التفصيلي
            </button>
          </div>

          {repComparison.length === 0 ? (
            <p className="text-[12px] text-ink-muted py-8 text-center">لا توجد بيانات مندوبين ضمن النطاق.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="border-b border-hairline text-ink-secondary">
                    <th className="text-right py-1.5 font-medium">المندوب</th>
                    <th className="text-center py-1.5 font-medium">نشط</th>
                    <th className="text-center py-1.5 font-medium">عروض</th>
                    <th className="text-center py-1.5 font-medium">Odoo</th>
                    <th className="text-center py-1.5 font-medium">التحويل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {repComparison.map((rep) => (
                    <tr key={rep.repId} className="hover:bg-hover">
                      <td className="py-2 font-semibold text-ink">
                        {rep.repName}
                        {rep.uncontactedCount > 0 && (
                          <span className="mr-1.5 text-[10px] text-status-danger-text font-normal">
                            ({rep.uncontactedCount} بدون رد)
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-center font-mono text-ink-secondary">
                        {rep.activeLeadsCount}
                      </td>
                      <td className="py-2 text-center font-mono text-ink-secondary">
                        {rep.quotesCount}
                      </td>
                      <td className="py-2 text-center font-mono font-bold text-status-ok-text">
                        {rep.handedToOdooCount}
                      </td>
                      <td className="py-2 text-center font-mono text-ink-secondary">
                        {rep.conversionRate !== null ? `${rep.conversionRate}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Shortened Management Escalation Section (MAX 3 compact items by default + "عرض الكل") */}
      <div className="bg-surface border border-hairline rounded-md p-4">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-status-warn-text" />
            <h3 className="text-[13px] font-bold text-ink">
              حالات تحتاج تدخل الإدارة
            </h3>
            <span className="text-[11px] font-mono text-ink-secondary">({actionRequired.length})</span>
          </div>

          {actionRequired.length > 3 && (
            <button
              onClick={() => setShowAllActions((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
            >
              {showAllActions ? (
                <>
                  عرض أقل
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  عرض الكل ({actionRequired.length})
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          )}
        </div>

        {visibleActions.length === 0 ? (
          <p className="text-[12px] text-ink-secondary py-2">
            لا توجد حالات عاجلة تحتاج تدخل حالياً — جميع المتابعات تحت السيطرة.
          </p>
        ) : (
          <div className="divide-y divide-hairline">
            {visibleActions.map((item) => {
              const dotClass =
                item.severity === 'critical'
                  ? 'bg-brand'
                  : item.severity === 'high'
                    ? 'bg-status-warn-text'
                    : 'bg-ink-muted';
              return (
                <div
                  key={item.id}
                  className="py-2 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                    <span className="font-semibold text-ink truncate">
                      {item.customerName}
                    </span>
                    <span className="text-ink-secondary truncate">— {item.problem}</span>
                    <span className="hidden sm:inline text-[11px] text-ink-muted shrink-0">
                      ({item.responsibleName})
                    </span>
                  </div>

                  <button
                    onClick={() => {
                      if (item.customerId) openCustomerProfile(item.customerId);
                      else navigateTo(item.targetSection);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:text-brand shrink-0"
                  >
                    متابعة
                    <ArrowLeft className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
