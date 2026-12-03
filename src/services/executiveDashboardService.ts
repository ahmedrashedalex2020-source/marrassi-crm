import {
  CRMDatabase,
  Customer,
  LeadSource,
  LossReasonCode,
  User,
} from '../types/models';
import {
  ACTIVE_PIPELINE_STAGES,
  LEAD_SOURCE_LABELS,
  LOSS_REASON_LABELS,
  PIPELINE_STAGE_META,
} from '../utils/formatters';
import { customerService } from './customerService';
import { dataQualityService } from './dataQualityService';
import { objectionsService } from './objectionsService';
import { salesForecastService } from './salesForecastService';

export type ExecutiveComparisonPeriod = 'week_vs_last_week' | 'month_vs_last_month';

export interface ExecutiveDrilldownRecord {
  customerId: string;
  companyName: string;
  fullName: string;
  stageLabel: string;
  repName: string;
  region: string;
  meta: string;
}

export interface ExecutiveDeltaMetric {
  id: string;
  label: string;
  currentValue: number;
  previousValue: number;
  formattedCurrent: string;
  formattedPrevious: string;
  deltaPercent: number | null;
  deltaLabel: string;
  isPositiveGood: boolean;
  drilldownTitle: string;
  drilldownRecords: ExecutiveDrilldownRecord[];
}

export interface ExecutiveDimensionRow {
  key: string;
  label: string;
  sublabel?: string;
  totalLeads: number;
  openCount: number;
  quotesCount: number;
  handedToOdooCount: number;
  lostCount: number;
  conversionRatePct: number | null;
  quantitiesSummary?: string;
  drilldownRecords: ExecutiveDrilldownRecord[];
}

export interface ExecutiveDashboardReport {
  period: ExecutiveComparisonPeriod;
  periodLabel: string;
  companyKPIs: ExecutiveDeltaMetric[];
  teamPerformance: ExecutiveDimensionRow[];
  repPerformance: ExecutiveDimensionRow[];
  bySource: ExecutiveDimensionRow[];
  byCampaign: ExecutiveDimensionRow[];
  byProduct: ExecutiveDimensionRow[];
  byRegion: ExecutiveDimensionRow[];
  topObjections: {
    id: string;
    title: string;
    occurrences: number;
    lossRatePercent: number;
  }[];
  lossReasons: {
    code: LossReasonCode;
    label: string;
    count: number;
    percent: number;
    drilldownRecords: ExecutiveDrilldownRecord[];
  }[];
  forecastSummary: {
    openCount: number;
    weightedDeals: number;
    confirmedOdooCount: number;
    bestCaseTotal: number;
    expectedCaseTotal: number;
    worstCaseTotal: number;
  };
  dataQualitySummary: {
    overallScorePercent: number;
    totalIssuesCount: number;
    highSeverityCount: number;
  };
  productivityAndSLA: {
    slaCompliancePercent: number;
    avgFirstResponseHours: number | null;
    completedTasksInPeriod: number;
    overdueTasksNow: number;
    activeWorkLogsToday: number;
    overdueTaskRecords: ExecutiveDrilldownRecord[];
  };
}

function computeDelta(current: number, previous: number): { deltaPercent: number | null; deltaLabel: string } {
  if (previous === 0) {
    if (current === 0) return { deltaPercent: 0, deltaLabel: 'ثابت (0%)' };
    return { deltaPercent: null, deltaLabel: `+${current} مقارنة بـ 0` };
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return { deltaPercent: 0, deltaLabel: 'ثابت (0%)' };
  return { deltaPercent: pct, deltaLabel: `${pct > 0 ? '+' : ''}${pct}%` };
}

function toDrilldown(c: Customer, userMap: Map<string, User>, extraMeta?: string): ExecutiveDrilldownRecord {
  const rep = c.assignedRepId ? userMap.get(c.assignedRepId) : undefined;
  return {
    customerId: c.id,
    companyName: c.companyName,
    fullName: c.fullName,
    stageLabel: PIPELINE_STAGE_META[c.stage].label,
    repName: rep?.fullName ?? 'غير مسند',
    region: c.region,
    meta: extraMeta ?? `${c.estimatedQuantity} ${c.estimatedUnit}`,
  };
}

/**
 * ExecutiveDashboardService — Section 20 Management Dashboard.
 * Aggregates Company, Teams, Reps, Sources, Campaigns, Products, Regions,
 * Objections, Losses, Forecast, Data Quality, Daily Productivity, and SLA
 * with Week-vs-Last-Week and Month-vs-Last-Month deltas + metric drill-down.
 * Strictly zero-price and Leads-to-Odoo scoped (no repeat purchase or collections).
 */
export const executiveDashboardService = {
  buildReport(
    db: CRMDatabase,
    currentUser: User,
    period: ExecutiveComparisonPeriod
  ): ExecutiveDashboardReport {
    const nowMs = Date.now();
    const spanDays = period === 'week_vs_last_week' ? 7 : 30;
    const spanMs = spanDays * 86400000;
    const currentStart = nowMs - spanMs;
    const previousStart = nowMs - 2 * spanMs;

    const scopedCustomers = customerService.getAccessibleCustomers(db, currentUser);
    const scopedIds = new Set(scopedCustomers.map((c) => c.id));
    const userMap = new Map(db.users.map((u) => [u.id, u]));
    const custMap = new Map(scopedCustomers.map((c) => [c.id, c]));

    const inCurrent = (iso?: string) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return !Number.isNaN(t) && t >= currentStart && t <= nowMs;
    };
    const inPrevious = (iso?: string) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return !Number.isNaN(t) && t >= previousStart && t < currentStart;
    };

    // 1. Company KPIs with Period-over-Period comparison & drill-down
    const newLeadsCurr = scopedCustomers.filter((c) => inCurrent(c.createdAt));
    const newLeadsPrev = scopedCustomers.filter((c) => inPrevious(c.createdAt));

    const scopedQuotes = db.quotes.filter((q) => scopedIds.has(q.customerId) && q.status !== 'cancelled');
    const quotesCurr = scopedQuotes.filter((q) => inCurrent(q.issueDate));
    const quotesPrev = scopedQuotes.filter((q) => inPrevious(q.issueDate));
    const quotesCurrCustomers = Array.from(new Set(quotesCurr.map((q) => q.customerId)))
      .map((cid) => custMap.get(cid))
      .filter((c): c is Customer => Boolean(c));

    const handedCurr = scopedCustomers.filter(
      (c) =>
        c.stage === 'handed_to_odoo' &&
        inCurrent(c.odooHandover?.handedOverAt ?? c.closedAt ?? c.lastContactAt ?? c.createdAt)
    );
    const handedPrev = scopedCustomers.filter(
      (c) =>
        c.stage === 'handed_to_odoo' &&
        inPrevious(c.odooHandover?.handedOverAt ?? c.closedAt ?? c.lastContactAt ?? c.createdAt)
    );

    const lostCurr = scopedCustomers.filter(
      (c) => c.stage === 'lost' && inCurrent(c.closedAt ?? c.lastContactAt ?? c.createdAt)
    );
    const lostPrev = scopedCustomers.filter(
      (c) => c.stage === 'lost' && inPrevious(c.closedAt ?? c.lastContactAt ?? c.createdAt)
    );

    const openNow = scopedCustomers.filter((c) => ACTIVE_PIPELINE_STAGES.includes(c.stage));

    const scopedTasks = db.tasks.filter((t) => scopedIds.has(t.customerId) && t.status !== 'cancelled');
    const completedTasksCurr = scopedTasks.filter(
      (t) => t.status === 'completed' && inCurrent(t.closedAt ?? t.dueDate)
    );
    const completedTasksPrev = scopedTasks.filter(
      (t) => t.status === 'completed' && inPrevious(t.closedAt ?? t.dueDate)
    );

    const mkDeltaMetric = (params: {
      id: string;
      label: string;
      curr: number;
      prev: number;
      unit: string;
      isPositiveGood: boolean;
      records: Customer[];
    }): ExecutiveDeltaMetric => {
      const d = computeDelta(params.curr, params.prev);
      return {
        id: params.id,
        label: params.label,
        currentValue: params.curr,
        previousValue: params.prev,
        formattedCurrent: `${params.curr} ${params.unit}`,
        formattedPrevious: `${params.prev} ${params.unit}`,
        deltaPercent: d.deltaPercent,
        deltaLabel: d.deltaLabel,
        isPositiveGood: params.isPositiveGood,
        drilldownTitle: `${params.label} (${params.records.length})`,
        drilldownRecords: params.records.map((c) => toDrilldown(c, userMap)),
      };
    };

    const companyKPIs: ExecutiveDeltaMetric[] = [
      mkDeltaMetric({
        id: 'new_leads',
        label: 'عملاء السوشيال الجدد',
        curr: newLeadsCurr.length,
        prev: newLeadsPrev.length,
        unit: 'عميل',
        isPositiveGood: true,
        records: newLeadsCurr,
      }),
      mkDeltaMetric({
        id: 'quotes_issued',
        label: 'طلبات عروض الأسعار الصادرة',
        curr: quotesCurr.length,
        prev: quotesPrev.length,
        unit: 'طلب',
        isPositiveGood: true,
        records: quotesCurrCustomers,
      }),
      mkDeltaMetric({
        id: 'handed_odoo',
        label: 'صفقات تم تسليمها إلى Odoo',
        curr: handedCurr.length,
        prev: handedPrev.length,
        unit: 'صفقة',
        isPositiveGood: true,
        records: handedCurr,
      }),
      mkDeltaMetric({
        id: 'lost_deals',
        label: 'فرص مفقودة',
        curr: lostCurr.length,
        prev: lostPrev.length,
        unit: 'فرصة',
        isPositiveGood: false,
        records: lostCurr,
      }),
      mkDeltaMetric({
        id: 'tasks_completed',
        label: 'مهام المتابعة المنجزة',
        curr: completedTasksCurr.length,
        prev: completedTasksPrev.length,
        unit: 'مهمة',
        isPositiveGood: true,
        records: Array.from(new Set(completedTasksCurr.map((t) => t.customerId)))
          .map((cid) => custMap.get(cid))
          .filter((c): c is Customer => Boolean(c)),
      }),
    ];

    const buildDimRow = (
      key: string,
      label: string,
      customers: Customer[],
      sublabel?: string
    ): ExecutiveDimensionRow => {
      const ids = new Set(customers.map((c) => c.id));
      const openCount = customers.filter((c) => ACTIVE_PIPELINE_STAGES.includes(c.stage)).length;
      const handedCount = customers.filter((c) => c.stage === 'handed_to_odoo').length;
      const lostCount = customers.filter((c) => c.stage === 'lost').length;
      const qCount = scopedQuotes.filter((q) => ids.has(q.customerId)).length;
      const closed = handedCount + lostCount;
      const unitMap = new Map<string, number>();
      for (const c of customers) {
        if (c.estimatedQuantity > 0) {
          unitMap.set(c.estimatedUnit, (unitMap.get(c.estimatedUnit) ?? 0) + c.estimatedQuantity);
        }
      }
      const quantitiesSummary =
        Array.from(unitMap.entries())
          .map(([u, q]) => `${new Intl.NumberFormat('en-US').format(Math.round(q))} ${u}`)
          .join(' · ') || '—';

      return {
        key,
        label,
        sublabel,
        totalLeads: customers.length,
        openCount,
        quotesCount: qCount,
        handedToOdooCount: handedCount,
        lostCount,
        conversionRatePct: closed > 0 ? Math.round((handedCount / closed) * 100) : null,
        quantitiesSummary,
        drilldownRecords: customers.map((c) => toDrilldown(c, userMap)),
      };
    };

    // 2. Team performance
    const teamPerformance = db.teams.map((team) => {
      const teamMemberIds = new Set(
        db.users.filter((u) => u.teamId === team.id).map((u) => u.id)
      );
      const teamCustomers = scopedCustomers.filter(
        (c) => (c.assignedRepId && teamMemberIds.has(c.assignedRepId)) || (!c.assignedRepId && team.regions.includes(c.region))
      );
      const mgr = userMap.get(team.managerId);
      return buildDimRow(
        team.id,
        team.name,
        teamCustomers,
        mgr ? `مدير الفريق: ${mgr.fullName}` : undefined
      );
    });

    // 3. Rep performance
    const repsInScope = db.users.filter((u) => u.isActive && u.role === 'SALES_REPRESENTATIVE');
    const repPerformance = repsInScope
      .map((rep) => {
        const repCusts = scopedCustomers.filter((c) => c.assignedRepId === rep.id);
        return buildDimRow(rep.id, rep.fullName, repCusts, rep.assignedRegions.slice(0, 2).join('، '));
      })
      .filter((r) => r.totalLeads > 0 || currentUser.role === 'SUPER_ADMIN')
      .sort((a, b) => b.handedToOdooCount - a.handedToOdooCount || b.totalLeads - a.totalLeads);

    // 4. Lead Sources
    const sourcesMap = new Map<LeadSource, Customer[]>();
    for (const c of scopedCustomers) {
      const arr = sourcesMap.get(c.source) ?? [];
      arr.push(c);
      sourcesMap.set(c.source, arr);
    }
    const bySource = Array.from(sourcesMap.entries())
      .map(([src, list]) => buildDimRow(src, LEAD_SOURCE_LABELS[src] ?? src, list))
      .sort((a, b) => b.totalLeads - a.totalLeads);

    // 5. Campaigns
    const campMap = new Map<string, Customer[]>();
    for (const c of scopedCustomers) {
      if (!c.campaignName?.trim()) continue;
      const key = c.campaignName.trim();
      const arr = campMap.get(key) ?? [];
      arr.push(c);
      campMap.set(key, arr);
    }
    const byCampaign = Array.from(campMap.entries())
      .map(([camp, list]) => buildDimRow(camp, camp, list))
      .sort((a, b) => b.totalLeads - a.totalLeads);

    // 6. Products
    const byProduct = db.products.map((prod) => {
      const list = scopedCustomers.filter((c) => c.requestedProducts.includes(prod.id));
      return buildDimRow(prod.id, prod.name, list, prod.unit);
    });

    // 7. Regions
    const regMap = new Map<string, Customer[]>();
    for (const c of scopedCustomers) {
      const arr = regMap.get(c.region) ?? [];
      arr.push(c);
      regMap.set(c.region, arr);
    }
    const byRegion = Array.from(regMap.entries())
      .map(([reg, list]) => buildDimRow(reg, reg, list))
      .sort((a, b) => b.totalLeads - a.totalLeads);

    // 8. Top Objections (reuse objectionsService)
    const objInsights = objectionsService.computeObjectionsWithLiveStats(db);
    const topObjections = objInsights.slice(0, 6).map((o) => ({
      id: o.id,
      title: o.title,
      occurrences: o.liveOccurrencesCount,
      lossRatePercent: o.lossConversionRate,
    }));

    // 9. Loss Reasons
    const allLost = scopedCustomers.filter((c) => c.stage === 'lost');
    const lossBuckets = new Map<LossReasonCode, Customer[]>();
    for (const c of allLost) {
      const code: LossReasonCode = c.lossReason ?? 'other';
      const arr = lossBuckets.get(code) ?? [];
      arr.push(c);
      lossBuckets.set(code, arr);
    }
    const lossReasons = Array.from(lossBuckets.entries())
      .map(([code, list]) => ({
        code,
        label: LOSS_REASON_LABELS[code],
        count: list.length,
        percent: allLost.length > 0 ? Math.round((list.length / allLost.length) * 100) : 0,
        drilldownRecords: list.map((c) => toDrilldown(c, userMap, c.lossReasonDetails ?? '')),
      }))
      .sort((a, b) => b.count - a.count);

    // 10. Forecast & Data Quality summaries (reuse Batch 5 services directly — zero duplication!)
    const fc = salesForecastService.computeForecast(db, currentUser);
    const dq = dataQualityService.scanDatabase(db, currentUser);

    // 11. SLA & Daily Productivity
    const slaLimitHours = Math.max(0.25, (db.slaConfig?.newLeadResponseMinutes ?? 15) / 60);
    const respondedCustomers = scopedCustomers.filter((c) => c.firstContactedAt);
    const responseHours = respondedCustomers.map((c) =>
      Math.max(
        0,
        (new Date(c.firstContactedAt!).getTime() - new Date(c.createdAt).getTime()) / 3600000
      )
    );
    const avgFirstResponseHours =
      responseHours.length > 0
        ? Math.round((responseHours.reduce((s, v) => s + v, 0) / responseHours.length) * 10) / 10
        : null;
    // Count within generous 2h operational SLA threshold or configured work SLA
    const withinSlaCount = responseHours.filter((h) => h <= Math.max(2, slaLimitHours)).length;
    const slaCompliancePercent =
      responseHours.length > 0 ? Math.round((withinSlaCount / responseHours.length) * 100) : 100;

    const overdueTasksNowList = scopedTasks.filter(
      (t) =>
        t.status !== 'completed' &&
        t.status !== 'cancelled' &&
        new Date(t.dueDate).getTime() < nowMs
    );
    const todayStr = new Date().toISOString().slice(0, 10);
    const activeWorkLogsToday = (db.dailyWorkLogs ?? []).filter(
      (l) => l.dateISO === todayStr
    ).length;

    return {
      period,
      periodLabel:
        period === 'week_vs_last_week'
          ? 'هذا الأسبوع مقابل الأسبوع السابق'
          : 'هذا الشهر مقابل الشهر السابق',
      companyKPIs,
      teamPerformance,
      repPerformance,
      bySource,
      byCampaign,
      byProduct,
      byRegion,
      topObjections,
      lossReasons,
      forecastSummary: {
        openCount: openNow.length,
        weightedDeals: fc.expectedClosingOrders.weightedDeals,
        confirmedOdooCount: fc.confirmedOrders.dealsCount,
        bestCaseTotal: fc.scenarios.best.totalProjectedDeals,
        expectedCaseTotal: fc.scenarios.expected.totalProjectedDeals,
        worstCaseTotal: fc.scenarios.worst.totalProjectedDeals,
      },
      dataQualitySummary: {
        overallScorePercent: dq.overallScorePercent,
        totalIssuesCount: dq.totalIssuesCount,
        highSeverityCount: dq.highSeverityCount,
      },
      productivityAndSLA: {
        slaCompliancePercent,
        avgFirstResponseHours,
        completedTasksInPeriod: completedTasksCurr.length,
        overdueTasksNow: overdueTasksNowList.length,
        activeWorkLogsToday,
        overdueTaskRecords: overdueTasksNowList
          .map((t) => {
            const c = custMap.get(t.customerId);
            return c ? toDrilldown(c, userMap, `مهمة متأخرة: ${t.title}`) : null;
          })
          .filter((r): r is ExecutiveDrilldownRecord => Boolean(r)),
      },
    };
  },
};
