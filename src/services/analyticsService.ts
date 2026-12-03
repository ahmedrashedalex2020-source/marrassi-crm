import {
  AnalyticsFilter,
  CRMDatabase,
  Customer,
  CustomerType,
  DateRangeFilter,
  DateRangePreset,
  LeadSource,
  LossReasonCode,
  Order,
  Payment,
  PipelineStage,
  Quote,
  Task,
  UnifiedKPICatalogItem,
  UnifiedKPIDrilldownRecord,
  User,
} from '../types/models';
import {
  ALL_PIPELINE_STAGES,
  CUSTOMER_TYPE_LABELS,
  getTodayISO,
  LEAD_SOURCE_LABELS,
  LOSS_REASON_LABELS,
  PIPELINE_STAGE_META,
} from '../utils/formatters';
import { customerService } from './customerService';
import { quoteService } from './quoteService';

export function buildDateRangeFromPreset(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string
): DateRangeFilter {
  const todayStr = getTodayISO();
  const today = new Date(`${todayStr}T00:00:00Z`);

  const shiftDays = (days: number) => {
    const d = new Date(today.getTime() + days * 86400000);
    return d.toISOString().slice(0, 10);
  };

  if (preset === 'today') {
    return { preset, startDate: todayStr, endDate: todayStr };
  }
  if (preset === 'last_7_days') {
    return { preset, startDate: shiftDays(-6), endDate: todayStr };
  }
  if (preset === 'last_30_days') {
    return { preset, startDate: shiftDays(-29), endDate: todayStr };
  }
  if (preset === 'this_month') {
    const first = `${todayStr.slice(0, 7)}-01`;
    return { preset, startDate: first, endDate: todayStr };
  }
  if (preset === 'last_month') {
    const y = today.getUTCFullYear();
    const m = today.getUTCMonth(); // 0-indexed current month
    const prevFirst = new Date(Date.UTC(y, m - 1, 1));
    const prevLast = new Date(Date.UTC(y, m, 0));
    return {
      preset,
      startDate: prevFirst.toISOString().slice(0, 10),
      endDate: prevLast.toISOString().slice(0, 10),
    };
  }
  return {
    preset: 'custom',
    startDate: customStart || shiftDays(-29),
    endDate: customEnd || todayStr,
  };
}

function isDateInRange(isoOrDate: string | undefined, range: DateRangeFilter): boolean {
  if (!isoOrDate) return false;
  const day = isoOrDate.slice(0, 10);
  return day >= range.startDate && day <= range.endDate;
}

export interface RepPerformanceRow {
  repId: string;
  repName: string;
  customersCount: number;
  quotesCount: number;
  ordersCount: number;
  ordersValueEGP: number;
  conversionRate: number | null;
  followUpComplianceRate: number | null;
  avgFirstResponseHours: number | null;
}

export interface UrgentAlertsSummary {
  quotesNoReply48h: Quote[];
  inactiveCustomers14d: Customer[];
  overdueTasks: Task[];
  paymentsDueToday: Payment[];
  overduePayments: Payment[];
  expiringQuotes: Quote[];
}

export interface DashboardMetrics {
  newCustomersCount: number;
  newCustomersThisWeekCount: number;
  openOpportunitiesCount: number;
  issuedQuotesCount: number;
  confirmedOrdersCount: number;
  confirmedOrdersValueEGP: number;
  collectedAmountEGP: number;
  outstandingReceivablesEGP: number;
  avgFirstResponseHours: number | null;
  quoteToOrderConversionRate: number | null;
  // Additional consistent KPIs for Reports
  contactRate: number | null;
  qualifiedToQuoteRate: number | null;
  avgOrderValueEGP: number | null;
  followUpComplianceRate: number | null;
  lossRate: number | null;
}

/**
 * AnalyticsService — Implements standardized, auditable BI formulas for MARASI PLUS CRM.
 * Rules enforced:
 * - Cancelled quotes and cancelled orders are strictly excluded from sales & conversion.
 * - Future tasks are never counted inside due tasks for compliance.
 * - Customer creation date is never conflated with order confirmation date.
 * - Returns null (displayed as "—") whenever denominator / sample size is 0.
 */
export const buildDateRange = buildDateRangeFromPreset;

export interface AnalyticsSnapshot {
  kpis: {
    totalNewCustomers: number;
    newCustomersThisWeek: number;
    openOpportunities: number;
    issuedQuotesCount: number;
    ordersCount: number;
    totalOrdersValueEGP: number;
    totalCollectedEGP: number;
    totalReceivablesEGP: number;
    avgFirstResponseHours: number | null;
    conversionToOrderRate: number | null;
    quoteToOrderRate: number | null;
    contactRate: number | null;
    qualifiedToQuoteRate: number | null;
    avgOrderValueEGP: number | null;
    followUpComplianceRate: number | null;
    lossRate: number | null;
  };
  repPersonal: {
    myNewCustomers: number;
    myOpenOpportunities: number;
    myQuotesCount: number;
    myOrdersCount: number;
    myTasksToday: number;
    myOverdueTasks: number;
    myConversionRate: number | null;
  };
  pipelineSummary: {
    stage: PipelineStage;
    label: string;
    count: number;
    valueEGP: number;
  }[];
  totalPipelineValueEGP: number;
  charts: {
    newCustomersByDay: {
      isoDate: string;
      dateLabel: string;
      count: number;
      valueEGP: number;
    }[];
    monthlyOrdersValue: {
      monthKey: string;
      monthLabel: string;
      valueEGP: number;
      count: number;
    }[];
    customersBySource: {
      sourceKey: LeadSource;
      label: string;
      count: number;
      convertedCount: number;
    }[];
    customersByRegion: {
      region: string;
      count: number;
      ordersValueEGP: number;
    }[];
    lossReasons: {
      code: LossReasonCode;
      label: string;
      count: number;
      percent: number;
    }[];
    collectionsVsReceivables: {
      collectedEGP: number;
      receivablesEGP: number;
      overdueEGP: number;
    };
    customersBySegment: {
      type: CustomerType;
      label: string;
      count: number;
      ordersValueEGP: number;
      conversionRate: number | null;
    }[];
  };
  repLeaderboard: (RepPerformanceRow & { taskAdherenceRate: number | null })[];
  urgentAlerts: {
    quotesNoReply48h: (Quote & { customerName: string; hoursAgo: number })[];
    inactiveCustomers14d: (Customer & { daysAgo: number })[];
    overdueTasks: Task[];
    paymentsDueToday: (Payment & { customerName: string })[];
    paymentsOverdue: (Payment & { customerName: string })[];
    expiringQuotes: (Quote & { customerName: string })[];
  };
}

export const analyticsService = {
  getScopedDataset(db: CRMDatabase, currentUser: User, filter: AnalyticsFilter) {
    let customers = customerService.getAccessibleCustomers(db, currentUser);

    if (filter.repId && filter.repId !== 'all') {
      customers = customers.filter((c) => c.assignedRepId === filter.repId);
    }
    if (filter.region && filter.region !== 'all') {
      customers = customers.filter((c) => c.region === filter.region);
    }
    if (filter.source && filter.source !== 'all') {
      customers = customers.filter((c) => c.source === filter.source);
    }
    if (filter.customerType && filter.customerType !== 'all') {
      customers = customers.filter((c) => c.customerType === filter.customerType);
    }

    const customerIds = new Set(customers.map((c) => c.id));
    const quotes = db.quotes.filter((q) => customerIds.has(q.customerId));
    const orders = db.orders.filter((o) => customerIds.has(o.customerId));
    const payments = db.payments.filter((p) => customerIds.has(p.customerId));
    const tasks = db.tasks.filter((t) => customerIds.has(t.customerId));
    const activities = db.activities.filter((a) => customerIds.has(a.customerId));

    return { customers, quotes, orders, payments, tasks, activities };
  },

  computeMetrics(db: CRMDatabase, currentUser: User, filter: AnalyticsFilter): DashboardMetrics {
    const { customers, quotes, orders, payments, tasks } = this.getScopedDataset(
      db,
      currentUser,
      filter
    );
    const range = filter.dateRange;
    const weekRange = buildDateRangeFromPreset('last_7_days');
    const today = getTodayISO();

    const newCustomersInPeriod = customers.filter((c) => isDateInRange(c.createdAt, range));
    const newCustomersThisWeek = customers.filter((c) => isDateInRange(c.createdAt, weekRange));

    const openOpportunities = customers.filter((c) =>
      ['new', 'contacted', 'qualification', 'quote', 'negotiation'].includes(c.stage)
    );

    const eligibleQuotesInPeriod = quotes.filter(
      (q) =>
        q.status !== 'draft' &&
        q.status !== 'cancelled' &&
        isDateInRange(q.issueDate, range)
    );

    const handedToOdooInPeriod = customers.filter(
      (c) =>
        c.stage === 'handed_to_odoo' &&
        isDateInRange(c.odooHandover?.handedOverAt ?? c.closedAt ?? c.createdAt, range)
    );
    const confirmedOrdersInPeriod = handedToOdooInPeriod;
    const confirmedOrdersValueEGP = 0;
    const collectedAmountEGP = 0;
    const outstandingReceivablesEGP = 0;

    const contactedInPeriod = newCustomersInPeriod.filter((c) => Boolean(c.firstContactedAt));
    let avgFirstResponseHours: number | null = null;
    if (contactedInPeriod.length > 0) {
      const totalHours = contactedInPeriod.reduce((sum, c) => {
        const diff =
          (new Date(c.firstContactedAt!).getTime() - new Date(c.createdAt).getTime()) / 3600000;
        return sum + Math.max(0, diff);
      }, 0);
      avgFirstResponseHours = Math.round((totalHours / contactedInPeriod.length) * 10) / 10;
    }

    const contactRate =
      newCustomersInPeriod.length > 0
        ? (contactedInPeriod.length / newCustomersInPeriod.length) * 100
        : null;

    const qualifiedCustomers = newCustomersInPeriod.filter((c) => c.stage !== 'new');
    const quotedCustomerIds = new Set(
      quotes.filter((q) => q.status !== 'cancelled' && q.status !== 'draft').map((q) => q.customerId)
    );
    const qualifiedWithQuote = qualifiedCustomers.filter((c) => quotedCustomerIds.has(c.id));
    const qualifiedToQuoteRate =
      qualifiedCustomers.length > 0
        ? (qualifiedWithQuote.length / qualifiedCustomers.length) * 100
        : null;

    const customerById = new Map(customers.map((c) => [c.id, c]));
    const quotesConvertedToOrder = eligibleQuotesInPeriod.filter(
      (q) => q.status === 'accepted' || customerById.get(q.customerId)?.stage === 'handed_to_odoo'
    );
    const quoteToOrderConversionRate =
      eligibleQuotesInPeriod.length > 0
        ? (quotesConvertedToOrder.length / eligibleQuotesInPeriod.length) * 100
        : null;

    const avgOrderValueEGP =
      confirmedOrdersInPeriod.length > 0
        ? confirmedOrdersValueEGP / confirmedOrdersInPeriod.length
        : null;

    const dueTasksInPeriod = tasks.filter(
      (t) =>
        t.status !== 'cancelled' &&
        t.dueDate <= today &&
        isDateInRange(t.dueDate, range)
    );
    const completedOnTime = dueTasksInPeriod.filter(
      (t) =>
        t.status === 'completed' &&
        t.closedAt &&
        t.closedAt.slice(0, 10) <= t.dueDate
    );
    const followUpComplianceRate =
      dueTasksInPeriod.length > 0
        ? (completedOnTime.length / dueTasksInPeriod.length) * 100
        : null;

    const closedWon = customers.filter(
      (c) =>
        c.stage === 'handed_to_odoo' &&
        isDateInRange(c.odooHandover?.handedOverAt ?? c.closedAt ?? c.createdAt, range)
    ).length;
    const closedLost = customers.filter(
      (c) => c.stage === 'lost' && isDateInRange(c.closedAt ?? c.createdAt, range)
    ).length;
    const totalClosed = closedWon + closedLost;
    const lossRate = totalClosed > 0 ? (closedLost / totalClosed) * 100 : null;

    return {
      newCustomersCount: newCustomersInPeriod.length,
      newCustomersThisWeekCount: newCustomersThisWeek.length,
      openOpportunitiesCount: openOpportunities.length,
      issuedQuotesCount: eligibleQuotesInPeriod.length,
      confirmedOrdersCount: confirmedOrdersInPeriod.length,
      confirmedOrdersValueEGP,
      collectedAmountEGP,
      outstandingReceivablesEGP,
      avgFirstResponseHours,
      quoteToOrderConversionRate,
      contactRate,
      qualifiedToQuoteRate,
      avgOrderValueEGP,
      followUpComplianceRate,
      lossRate,
    };
  },

  computeCharts(db: CRMDatabase, currentUser: User, filter: AnalyticsFilter) {
    const { customers, orders, payments } = this.getScopedDataset(db, currentUser, filter);
    const range = filter.dateRange;

    const dayMap = new Map<string, number>();
    customers
      .filter((c) => isDateInRange(c.createdAt, range))
      .forEach((c) => {
        const day = c.createdAt.slice(0, 10);
        dayMap.set(day, (dayMap.get(day) ?? 0) + 1);
      });
    const customersByDay = Array.from(dayMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-10)
      .map(([date, count]) => ({ label: date.slice(5), fullDate: date, count }));

    const sourceMap = new Map<LeadSource, number>();
    customers.forEach((c) => sourceMap.set(c.source, (sourceMap.get(c.source) ?? 0) + 1));
    const customersBySource = Array.from(sourceMap.entries())
      .map(([source, count]) => ({
        key: source,
        label: LEAD_SOURCE_LABELS[source],
        count,
      }))
      .sort((a, b) => b.count - a.count);

    const regionMap = new Map<string, number>();
    customers.forEach((c) => regionMap.set(c.region, (regionMap.get(c.region) ?? 0) + 1));
    const customersByRegion = Array.from(regionMap.entries())
      .map(([region, count]) => ({ label: region, count }))
      .sort((a, b) => b.count - a.count);

    const pipelineDistribution = ALL_PIPELINE_STAGES.map((stage: PipelineStage) => {
      const items = customers.filter((c) => c.stage === stage);
      return {
        stage,
        label: PIPELINE_STAGE_META[stage].label,
        barColor: PIPELINE_STAGE_META[stage].barColor,
        count: items.length,
        estimatedValueEGP: 0,
      };
    });

    const monthMap = new Map<string, { valueEGP: number; count: number }>();
    orders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) => {
        const ym = o.createdAt.slice(0, 7);
        const cur = monthMap.get(ym) ?? { valueEGP: 0, count: 0 };
        cur.valueEGP += o.totalValueEGP;
        cur.count += 1;
        monthMap.set(ym, cur);
      });
    const monthlyOrdersValue = Array.from(monthMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, data]) => ({ month, ...data }));

    const lossMap = new Map<LossReasonCode, number>();
    customers
      .filter((c) => c.stage === 'lost' && c.lossReason)
      .forEach((c) => {
        lossMap.set(c.lossReason!, (lossMap.get(c.lossReason!) ?? 0) + 1);
      });
    const lossReasons = Array.from(lossMap.entries())
      .map(([code, count]) => ({
        code,
        label: LOSS_REASON_LABELS[code],
        count,
      }))
      .sort((a, b) => b.count - a.count);

    const validOrderIds = new Set(
      orders.filter((o) => o.status !== 'cancelled').map((o) => o.id)
    );
    const validPayments = payments.filter((p) => validOrderIds.has(p.orderId));
    const totalCollected = validPayments.reduce((s, p) => s + p.amountPaidEGP, 0);
    const totalRemaining = validPayments.reduce(
      (s, p) => s + Math.max(0, p.totalDueEGP - p.amountPaidEGP),
      0
    );

    const segmentMap = new Map<CustomerType, number>();
    customers.forEach((c) =>
      segmentMap.set(c.customerType, (segmentMap.get(c.customerType) ?? 0) + 1)
    );
    const customersBySegment = Array.from(segmentMap.entries())
      .map(([type, count]) => ({
        type,
        label: CUSTOMER_TYPE_LABELS[type],
        count,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      customersByDay,
      customersBySource,
      customersByRegion,
      pipelineDistribution,
      monthlyOrdersValue,
      lossReasons,
      collectionsVsReceivables: {
        collectedEGP: totalCollected,
        remainingEGP: totalRemaining,
      },
      customersBySegment,
    };
  },

  computeRepLeaderboard(
    db: CRMDatabase,
    currentUser: User,
    filter: AnalyticsFilter
  ): RepPerformanceRow[] {
    const today = getTodayISO();
    const accessibleReps = db.users.filter((u) => {
      if (u.role !== 'SALES_REPRESENTATIVE') return false;
      if (currentUser.role === 'SUPER_ADMIN') return true;
      if (currentUser.role === 'SALES_MANAGER') return u.teamId === currentUser.teamId;
      return u.id === currentUser.id;
    });

    return accessibleReps
      .map((rep) => {
        const repCustomers = db.customers.filter((c) => c.assignedRepId === rep.id);
        const repCustomerIds = new Set(repCustomers.map((c) => c.id));
        const repQuotes = db.quotes.filter(
          (q) =>
            (q.repId === rep.id || repCustomerIds.has(q.customerId)) &&
            q.status !== 'draft' &&
            q.status !== 'cancelled' &&
            isDateInRange(q.issueDate, filter.dateRange)
        );
        const repWonLeads = repCustomers.filter((c) => c.stage === 'handed_to_odoo');
        const ordersValueEGP = 0;

        const conversionRate =
          repCustomers.length > 0 ? (repWonLeads.length / repCustomers.length) * 100 : null;

        const dueTasks = db.tasks.filter(
          (t) =>
            t.assignedUserId === rep.id &&
            t.status !== 'cancelled' &&
            t.dueDate <= today &&
            isDateInRange(t.dueDate, filter.dateRange)
        );
        const completedOnTime = dueTasks.filter(
          (t) =>
            t.status === 'completed' &&
            t.closedAt &&
            t.closedAt.slice(0, 10) <= t.dueDate
        );
        const followUpComplianceRate =
          dueTasks.length > 0 ? (completedOnTime.length / dueTasks.length) * 100 : null;

        const contacted = repCustomers.filter((c) => Boolean(c.firstContactedAt));
        const avgFirstResponseHours =
          contacted.length > 0
            ? Math.round(
                (contacted.reduce(
                  (s, c) =>
                    s +
                    Math.max(
                      0,
                      (new Date(c.firstContactedAt!).getTime() -
                        new Date(c.createdAt).getTime()) /
                        3600000
                    ),
                  0
                ) /
                  contacted.length) *
                  10
              ) / 10
            : null;

        return {
          repId: rep.id,
          repName: rep.fullName,
          customersCount: repCustomers.length,
          quotesCount: repQuotes.length,
          ordersCount: repWonLeads.length,
          ordersValueEGP,
          conversionRate: conversionRate !== null ? Math.min(100, conversionRate) : null,
          followUpComplianceRate,
          avgFirstResponseHours,
        };
      })
      .sort((a, b) => b.ordersCount - a.ordersCount || b.customersCount - a.customersCount);
  },

  computeUrgentAlerts(db: CRMDatabase, currentUser: User): UrgentAlertsSummary {
    const customers = customerService.getAccessibleCustomers(db, currentUser);
    const customerIds = new Set(customers.map((c) => c.id));
    const nowMs = Date.now();
    const today = getTodayISO();

    const activeLeads = customers.filter(
      (c) => c.stage !== 'lost' && c.stage !== 'handed_to_odoo'
    );
    const activeIds = new Set(activeLeads.map((c) => c.id));

    const quotesNoReply48h = db.quotes.filter((q) => {
      if (!activeIds.has(q.customerId)) return false;
      if (q.status !== 'issued' || q.clientRespondedAt) return false;
      return (nowMs - new Date(q.issueDate).getTime()) / 3600000 >= 48;
    });

    const inactiveCustomers14d = activeLeads.filter((c) => {
      const ref = c.lastContactAt ?? c.createdAt;
      return (nowMs - new Date(ref).getTime()) / 86400000 >= 14;
    });

    const overdueTasks = db.tasks.filter(
      (t) =>
        activeIds.has(t.customerId) &&
        t.status !== 'completed' &&
        t.status !== 'cancelled' &&
        (t.status === 'overdue' || t.dueDate < today)
    );

    const expiringQuotes = db.quotes.filter(
      (q) => activeIds.has(q.customerId) && quoteService.isExpiringSoon(q)
    );

    return {
      quotesNoReply48h,
      inactiveCustomers14d,
      overdueTasks,
      paymentsDueToday: [],
      overduePayments: [],
      expiringQuotes,
    };
  },

  computeSnapshot(db: CRMDatabase, currentUser: User, filter: AnalyticsFilter): AnalyticsSnapshot {
    const metrics = this.computeMetrics(db, currentUser, filter);
    const { customers, orders, payments, tasks } = this.getScopedDataset(db, currentUser, filter);
    const baseAlerts = this.computeUrgentAlerts(db, currentUser);
    const leaderboard = this.computeRepLeaderboard(db, currentUser, filter);
    const today = getTodayISO();
    const nowMs = Date.now();

    const customerMap = new Map(db.customers.map((c) => [c.id, c]));

    // Conversion to order rate (non-cancelled orders / total customers in scope)
    const conversionToOrderRate =
      customers.length > 0
        ? Math.min(100, (metrics.confirmedOrdersCount / Math.max(1, metrics.newCustomersCount || customers.length)) * 100)
        : null;

    // Personal rep KPIs
    const myCustomers = db.customers.filter((c) => c.assignedRepId === currentUser.id);
    const myNewCustomers = myCustomers.filter((c) => isDateInRange(c.createdAt, filter.dateRange)).length;
    const myOpenOpportunities = myCustomers.filter((c) =>
      ['new', 'qualification', 'quote', 'negotiation'].includes(c.stage)
    ).length;
    const myQuotes = db.quotes.filter(
      (q) =>
        q.repId === currentUser.id &&
        q.status !== 'draft' &&
        q.status !== 'cancelled' &&
        isDateInRange(q.issueDate, filter.dateRange)
    );
    const myOrders = db.orders.filter(
      (o) =>
        o.repId === currentUser.id &&
        o.status !== 'cancelled' &&
        isDateInRange(o.createdAt, filter.dateRange)
    );
    const myTasksToday = tasks.filter(
      (t) =>
        t.assignedUserId === currentUser.id &&
        t.status !== 'completed' &&
        t.status !== 'cancelled' &&
        t.dueDate === today
    ).length;
    const myOverdueTasks = tasks.filter(
      (t) =>
        t.assignedUserId === currentUser.id &&
        t.status !== 'completed' &&
        t.status !== 'cancelled' &&
        (t.status === 'overdue' || t.dueDate < today)
    ).length;

    const activeStages: PipelineStage[] = [
      'new',
      'contacted',
      'qualification',
      'quote',
      'negotiation',
      'handed_to_odoo',
    ];
    const pipelineSummary = activeStages.map((stage) => {
      const stageCustomers = customers.filter((c) => c.stage === stage);
      return {
        stage,
        label: PIPELINE_STAGE_META[stage].label,
        count: stageCustomers.length,
        valueEGP: 0,
      };
    });
    const totalPipelineValueEGP = 0;

    // 10-point period timeline of new leads (strictly lead count, zero EGP)
    const startMs = new Date(`${filter.dateRange.startDate}T00:00:00Z`).getTime();
    const endMs = new Date(`${filter.dateRange.endDate}T23:59:59Z`).getTime();
    const spanMs = Math.max(86400000, endMs - startMs);
    const bucketCount = 10;
    let runningLeads = 0;
    const newCustomersByDay = Array.from({ length: bucketCount }, (_, i) => {
      const bStart = startMs + (i / bucketCount) * spanMs;
      const bEnd = startMs + ((i + 1) / bucketCount) * spanMs;
      const bDate = new Date(bEnd);
      const isoDate = bDate.toISOString().slice(0, 10);
      const dateLabel = new Intl.DateTimeFormat('ar-EG', {
        month: 'short',
        day: 'numeric',
      }).format(bDate);
      const bucketCustomers = customers.filter((c) => {
        const t = new Date(c.createdAt).getTime();
        return t >= bStart && t <= bEnd;
      });
      runningLeads += bucketCustomers.length;
      return {
        isoDate,
        dateLabel,
        count: bucketCustomers.length,
        valueEGP: runningLeads,
      };
    });

    // Monthly Odoo handovers (last 6 months)
    const monthBuckets: { monthKey: string; monthLabel: string; valueEGP: number; count: number }[] = [];
    const nowDate = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - i, 1));
      const monthKey = d.toISOString().slice(0, 7);
      const monthLabel = new Intl.DateTimeFormat('ar-EG', { month: 'short' }).format(d);
      const monthHanded = customers.filter(
        (c) =>
          c.stage === 'handed_to_odoo' &&
          (c.odooHandover?.handedOverAt ?? c.closedAt ?? c.createdAt).slice(0, 7) === monthKey
      );
      monthBuckets.push({
        monthKey,
        monthLabel,
        valueEGP: 0,
        count: monthHanded.length,
      });
    }

    // Customers by source
    const sourceMap = new Map<LeadSource, { count: number; convertedCount: number }>();
    customers.forEach((c) => {
      const cur = sourceMap.get(c.source) ?? { count: 0, convertedCount: 0 };
      cur.count += 1;
      if (c.stage === 'handed_to_odoo') cur.convertedCount += 1;
      sourceMap.set(c.source, cur);
    });
    const customersBySource = Array.from(sourceMap.entries())
      .map(([sourceKey, val]) => ({
        sourceKey,
        label: LEAD_SOURCE_LABELS[sourceKey],
        count: val.count,
        convertedCount: val.convertedCount,
      }))
      .sort((a, b) => b.count - a.count);

    // Customers by region (count & handed_to_odoo count, zero EGP)
    const regionMap = new Map<string, { count: number; ordersValueEGP: number }>();
    customers.forEach((c) => {
      const cur = regionMap.get(c.region) ?? { count: 0, ordersValueEGP: 0 };
      cur.count += 1;
      if (c.stage === 'handed_to_odoo') cur.ordersValueEGP += 1;
      regionMap.set(c.region, cur);
    });
    const customersByRegion = Array.from(regionMap.entries())
      .map(([region, val]) => ({ region, ...val }))
      .sort((a, b) => b.count - a.count);

    // Loss reasons with percent
    const lostCustomers = customers.filter((c) => c.stage === 'lost' && c.lossReason);
    const lossCounts = new Map<LossReasonCode, number>();
    lostCustomers.forEach((c) =>
      lossCounts.set(c.lossReason!, (lossCounts.get(c.lossReason!) ?? 0) + 1)
    );
    const lossReasons = Array.from(lossCounts.entries())
      .map(([code, count]) => ({
        code,
        label: LOSS_REASON_LABELS[code],
        count,
        percent: lostCustomers.length > 0 ? Math.round((count / lostCustomers.length) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const overdueEGP = 0;

    // Customers by segment
    const segMap = new Map<CustomerType, { count: number; won: number; ordersValueEGP: number }>();
    customers.forEach((c) => {
      const cur = segMap.get(c.customerType) ?? { count: 0, won: 0, ordersValueEGP: 0 };
      cur.count += 1;
      if (c.stage === 'handed_to_odoo') {
        cur.won += 1;
        cur.ordersValueEGP += 1;
      }
      segMap.set(c.customerType, cur);
    });
    const customersBySegment = Array.from(segMap.entries())
      .map(([type, val]) => ({
        type,
        label: CUSTOMER_TYPE_LABELS[type],
        count: val.count,
        ordersValueEGP: val.ordersValueEGP,
        conversionRate: val.count > 0 ? (val.won / val.count) * 100 : null,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      kpis: {
        totalNewCustomers: metrics.newCustomersCount,
        newCustomersThisWeek: metrics.newCustomersThisWeekCount,
        openOpportunities: metrics.openOpportunitiesCount,
        issuedQuotesCount: metrics.issuedQuotesCount,
        ordersCount: metrics.confirmedOrdersCount,
        totalOrdersValueEGP: metrics.confirmedOrdersValueEGP,
        totalCollectedEGP: metrics.collectedAmountEGP,
        totalReceivablesEGP: metrics.outstandingReceivablesEGP,
        avgFirstResponseHours: metrics.avgFirstResponseHours,
        conversionToOrderRate,
        quoteToOrderRate: metrics.quoteToOrderConversionRate,
        contactRate: metrics.contactRate,
        qualifiedToQuoteRate: metrics.qualifiedToQuoteRate,
        avgOrderValueEGP: metrics.avgOrderValueEGP,
        followUpComplianceRate: metrics.followUpComplianceRate,
        lossRate: metrics.lossRate,
      },
      repPersonal: {
        myNewCustomers,
        myOpenOpportunities,
        myQuotesCount: myQuotes.length,
        myOrdersCount: myOrders.length,
        myTasksToday,
        myOverdueTasks,
        myConversionRate:
          myQuotes.length > 0 ? Math.min(100, (myOrders.length / myQuotes.length) * 100) : null,
      },
      pipelineSummary,
      totalPipelineValueEGP,
      charts: {
        newCustomersByDay,
        monthlyOrdersValue: monthBuckets,
        customersBySource,
        customersByRegion,
        lossReasons,
        collectionsVsReceivables: {
          collectedEGP: metrics.collectedAmountEGP,
          receivablesEGP: metrics.outstandingReceivablesEGP,
          overdueEGP,
        },
        customersBySegment,
      },
      repLeaderboard: leaderboard.map((row) => ({
        ...row,
        taskAdherenceRate: row.followUpComplianceRate,
      })),
      urgentAlerts: {
        quotesNoReply48h: baseAlerts.quotesNoReply48h.map((q) => ({
          ...q,
          customerName: customerMap.get(q.customerId)?.companyName ?? q.customerId,
          hoursAgo: Math.max(48, Math.floor((nowMs - new Date(q.issueDate).getTime()) / 3600000)),
        })),
        inactiveCustomers14d: baseAlerts.inactiveCustomers14d.map((c) => ({
          ...c,
          daysAgo: Math.max(
            14,
            Math.floor((nowMs - new Date(c.lastContactAt ?? c.createdAt).getTime()) / 86400000)
          ),
        })),
        overdueTasks: baseAlerts.overdueTasks,
        paymentsDueToday: baseAlerts.paymentsDueToday.map((p) => ({
          ...p,
          customerName: customerMap.get(p.customerId)?.companyName ?? p.customerId,
        })),
        paymentsOverdue: baseAlerts.overduePayments.map((p) => ({
          ...p,
          customerName: customerMap.get(p.customerId)?.companyName ?? p.customerId,
        })),
        expiringQuotes: baseAlerts.expiringQuotes.map((q) => ({
          ...q,
          customerName: customerMap.get(q.customerId)?.companyName ?? q.customerId,
        })),
      },
    };
  },

  /**
   * Single Source of Truth — Unified KPIs Catalog (Section 23).
   * Enforces strict customer deduplication (new Set), zero prices/EGP,
   * and Lead-to-Odoo scope with exact definitions, formulas, and drill-down records.
   */
  computeUnifiedKPICatalog(
    db: CRMDatabase,
    currentUser: User,
    filter: AnalyticsFilter
  ): UnifiedKPICatalogItem[] {
    const { customers, quotes, tasks, activities } = this.getScopedDataset(db, currentUser, filter);
    const range = filter.dateRange;
    const today = getTodayISO();
    const nowMs = Date.now();
    const periodLabel = `${range.startDate} إلى ${range.endDate}`;

    const customerMap = new Map(customers.map((c) => [c.id, c]));
    const userNameMap = new Map(db.users.map((u) => [u.id, u.fullName]));
    const scopedCustomerIds = new Set(customers.map((c) => c.id));
    const scopedVisits = db.fieldVisits.filter((v) => scopedCustomerIds.has(v.customerId));

    const toCustomerRecord = (c: Customer, meta: string, date?: string): UnifiedKPIDrilldownRecord => ({
      id: `rec-${c.id}`,
      customerId: c.id,
      title: c.companyName || c.fullName,
      subtitle: `${c.fullName} · ${c.region} · ${PIPELINE_STAGE_META[c.stage].label}`,
      meta,
      date: (date ?? c.createdAt).slice(0, 10),
    });

    // Deduplicated base sets for period
    const newLeadsInPeriod = customers.filter((c) => isDateInRange(c.createdAt, range));
    const contactedNewLeads = newLeadsInPeriod.filter((c) => Boolean(c.firstContactedAt));

    // 1. Lead Response Time
    const responseRecords: UnifiedKPIDrilldownRecord[] = [];
    let totalResponseHours = 0;
    contactedNewLeads.forEach((c) => {
      const hrs = Math.max(
        0,
        (new Date(c.firstContactedAt!).getTime() - new Date(c.createdAt).getTime()) / 3600000
      );
      totalResponseHours += hrs;
      responseRecords.push(
        toCustomerRecord(c, `أول استجابة: ${hrs.toFixed(1)} ساعة`, c.firstContactedAt)
      );
    });
    const avgResponseHours =
      contactedNewLeads.length > 0
        ? Math.round((totalResponseHours / contactedNewLeads.length) * 10) / 10
        : null;

    // 2. Lead Contact Rate
    const contactRate =
      newLeadsInPeriod.length > 0
        ? (contactedNewLeads.length / newLeadsInPeriod.length) * 100
        : null;

    // 3. Lead Qualification Rate (deduplicated new leads reaching qualification or beyond)
    const qualifiedNewLeads = newLeadsInPeriod.filter((c) =>
      ['qualification', 'quote', 'negotiation', 'handed_to_odoo'].includes(c.stage)
    );
    const qualificationRate =
      newLeadsInPeriod.length > 0
        ? (qualifiedNewLeads.length / newLeadsInPeriod.length) * 100
        : null;

    // 4. Quote Request Conversion Rate (deduplicated qualified leads receiving non-cancelled quote)
    const qualifiedPool = newLeadsInPeriod.filter((c) => c.stage !== 'new');
    const validQuotes = quotes.filter((q) => q.status !== 'draft' && q.status !== 'cancelled');
    const quotedCustomerIds = new Set(validQuotes.map((q) => q.customerId));
    const qualifiedWithQuote = qualifiedPool.filter((c) => quotedCustomerIds.has(c.id));
    const quoteRequestRate =
      qualifiedPool.length > 0 ? (qualifiedWithQuote.length / qualifiedPool.length) * 100 : null;

    // 5. Quote-to-Odoo Conversion Rate
    const eligibleQuotesInPeriod = validQuotes.filter((q) => isDateInRange(q.issueDate, range));
    const convertedQuotes = eligibleQuotesInPeriod.filter((q) => {
      const cust = customerMap.get(q.customerId);
      return q.status === 'accepted' || cust?.stage === 'handed_to_odoo';
    });
    const quoteToOdooRate =
      eligibleQuotesInPeriod.length > 0
        ? (convertedQuotes.length / eligibleQuotesInPeriod.length) * 100
        : null;

    // 6. Sales Cycle Length (days from lead createdAt to handed_to_odoo date)
    const handedInPeriod = customers.filter(
      (c) =>
        c.stage === 'handed_to_odoo' &&
        isDateInRange(c.odooHandover?.handedOverAt ?? c.closedAt ?? c.createdAt, range)
    );
    let totalCycleDays = 0;
    const cycleRecords: UnifiedKPIDrilldownRecord[] = [];
    handedInPeriod.forEach((c) => {
      const endIso = c.odooHandover?.handedOverAt ?? c.closedAt ?? c.createdAt;
      const days = Math.max(
        1,
        Math.round((new Date(endIso).getTime() - new Date(c.createdAt).getTime()) / 86400000)
      );
      totalCycleDays += days;
      cycleRecords.push(toCustomerRecord(c, `دورة التعاقد: ${days} يوم`, endIso));
    });
    const avgCycleDays =
      handedInPeriod.length > 0
        ? Math.round((totalCycleDays / handedInPeriod.length) * 10) / 10
        : null;

    // 7. Follow-up Compliance (strictly due tasks up to today in period)
    const dueTasksInPeriod = tasks.filter(
      (t) =>
        t.status !== 'cancelled' &&
        t.dueDate <= today &&
        isDateInRange(t.dueDate, range)
    );
    const completedOnTimeTasks = dueTasksInPeriod.filter(
      (t) => t.status === 'completed' && Boolean(t.closedAt) && t.closedAt!.slice(0, 10) <= t.dueDate
    );
    const followUpCompliance =
      dueTasksInPeriod.length > 0
        ? (completedOnTimeTasks.length / dueTasksInPeriod.length) * 100
        : null;

    // 8. Visit-to-Odoo Conversion (deduplicated customers visited -> handed_to_odoo)
    const visitedCustomerIds = new Set<string>();
    scopedVisits
      .filter((v) => v.status === 'completed' && isDateInRange(v.visitDate, range))
      .forEach((v) => visitedCustomerIds.add(v.customerId));
    activities
      .filter((a) => a.type === 'visit' && isDateInRange(a.timestamp, range))
      .forEach((a) => visitedCustomerIds.add(a.customerId));
    const visitedCustomers = Array.from(visitedCustomerIds)
      .map((id) => customerMap.get(id))
      .filter((c): c is Customer => Boolean(c));
    const visitedConverted = visitedCustomers.filter((c) => c.stage === 'handed_to_odoo');
    const visitToOdooRate =
      visitedCustomers.length > 0
        ? (visitedConverted.length / visitedCustomers.length) * 100
        : null;

    // 9. Sales Target Achievement (Odoo handovers vs monthly target for active scope)
    const targetMonthKey = range.endDate.slice(0, 7);
    const relevantTarget =
      filter.repId && filter.repId !== 'all'
        ? db.salesTargets.find(
            (t) => t.monthKey === targetMonthKey && t.scope === 'rep' && t.ownerId === filter.repId
          )
        : currentUser.role === 'SALES_REPRESENTATIVE'
          ? db.salesTargets.find(
              (t) =>
                t.monthKey === targetMonthKey && t.scope === 'rep' && t.ownerId === currentUser.id
            )
          : currentUser.role === 'SALES_MANAGER'
            ? db.salesTargets.find(
                (t) =>
                  t.monthKey === targetMonthKey &&
                  t.scope === 'team' &&
                  t.ownerId === currentUser.teamId
              )
            : db.salesTargets.find((t) => t.monthKey === targetMonthKey && t.scope === 'company');

    const handedInTargetMonth = customers.filter(
      (c) =>
        c.stage === 'handed_to_odoo' &&
        (c.odooHandover?.handedOverAt ?? c.closedAt ?? c.createdAt).slice(0, 7) === targetMonthKey
    );
    const targetOdooDenom = relevantTarget?.targetOrdersCount ?? 0;
    const targetAchievementRate =
      targetOdooDenom > 0 ? (handedInTargetMonth.length / targetOdooDenom) * 100 : null;

    // 10. Weighted Pipeline Opportunities (Zero-Price stage probability weighted count)
    const stageWeights: Partial<Record<PipelineStage, number>> = {
      new: 0.1,
      contacted: 0.2,
      qualification: 0.4,
      quote: 0.65,
      negotiation: 0.85,
    };
    const openLeads = customers.filter((c) => stageWeights[c.stage] !== undefined);
    const weightedOpportunities =
      Math.round(
        openLeads.reduce((sum, c) => sum + (stageWeights[c.stage] ?? 0), 0) * 10
      ) / 10;

    // 11. Lost Opportunity Rate
    const lostInPeriod = customers.filter(
      (c) => c.stage === 'lost' && isDateInRange(c.closedAt ?? c.createdAt, range)
    );
    const closedTotal = handedInPeriod.length + lostInPeriod.length;
    const lostRate = closedTotal > 0 ? (lostInPeriod.length / closedTotal) * 100 : null;

    // 12. Lead Aging (average open age in days for active leads)
    let totalAgeDays = 0;
    const agingRecords: UnifiedKPIDrilldownRecord[] = openLeads
      .map((c) => {
        const ageDays = Math.max(
          0,
          Math.floor((nowMs - new Date(c.createdAt).getTime()) / 86400000)
        );
        totalAgeDays += ageDays;
        return { ageDays, c };
      })
      .sort((a, b) => b.ageDays - a.ageDays)
      .map(({ ageDays, c }) =>
        toCustomerRecord(c, `عمر الفرصة: ${ageDays} يوم`, c.createdAt)
      );
    const avgLeadAgingDays =
      openLeads.length > 0 ? Math.round((totalAgeDays / openLeads.length) * 10) / 10 : null;

    // 13. Activity Productivity (deduplicated active customers touched & handovers per 10 activities)
    const periodActivities = activities.filter(
      (a) =>
        ['call', 'whatsapp', 'visit', 'quote_sent'].includes(a.type) &&
        isDateInRange(a.timestamp, range)
    );
    const uniqueTouchedCustomerIds = new Set(periodActivities.map((a) => a.customerId));
    const activityProductivity =
      periodActivities.length > 0
        ? Math.round((handedInPeriod.length / periodActivities.length) * 1000) / 10
        : null;

    return [
      {
        id: 'kpi-lead-response-time',
        code: 'LRT',
        name: 'متوسط زمن أول استجابة (Lead Response Time)',
        category: 'speed',
        value: avgResponseHours,
        formattedValue: avgResponseHours !== null ? `${avgResponseHours} ساعة` : '—',
        unitLabel: 'ساعة',
        definition: 'متوسط الوقت المنقضي بين دخول العميل المحتمل وتسجيل أول تواصل فعلي معه.',
        formula: 'مجموع (وقت أول تواصل - وقت التسجيل) ÷ عدد العملاء الجدد الذين تم التواصل معهم',
        periodLabel,
        dataSource: 'سجل العملاء المحتملين (Customers)',
        sampleCount: contactedNewLeads.length,
        numerator: Math.round(totalResponseHours * 10) / 10,
        denominator: contactedNewLeads.length,
        drilldownTitle: 'تفاصيل سرعة أول استجابة للعملاء',
        drilldownRecords: responseRecords,
      },
      {
        id: 'kpi-lead-contact-rate',
        code: 'LCR',
        name: 'نسبة التواصل الأولي (Lead Contact Rate)',
        category: 'speed',
        value: contactRate,
        formattedValue: contactRate !== null ? `${contactRate.toFixed(1)}%` : '—',
        unitLabel: '%',
        definition: 'نسبة العملاء المحتملين الجدد الذين تم التواصل معهم فعلياً (بدون تكرار العميل).',
        formula: '(عدد العملاء الجدد المتواصل معهم ÷ إجمالي العملاء الجدد) × 100',
        periodLabel,
        dataSource: 'سجل العملاء المحتملين (Customers)',
        sampleCount: newLeadsInPeriod.length,
        numerator: contactedNewLeads.length,
        denominator: newLeadsInPeriod.length,
        drilldownTitle: 'العملاء الجدد ضمن نسبة التواصل الأولي',
        drilldownRecords: newLeadsInPeriod.map((c) =>
          toCustomerRecord(
            c,
            c.firstContactedAt ? 'تم التواصل الأولي' : 'بانتظار أول تواصل',
            c.firstContactedAt ?? c.createdAt
          )
        ),
      },
      {
        id: 'kpi-lead-qualification-rate',
        code: 'LQR',
        name: 'نسبة تأهيل العملاء (Lead Qualification Rate)',
        category: 'funnel',
        value: qualificationRate,
        formattedValue: qualificationRate !== null ? `${qualificationRate.toFixed(1)}%` : '—',
        unitLabel: '%',
        definition: 'نسبة العملاء الجدد الذين تجاوزوا مرحلة التواصل الأولي إلى التأهيل وما بعدها.',
        formula: '(عدد العملاء المؤهلين فأعلى ÷ إجمالي العملاء الجدد) × 100',
        periodLabel,
        dataSource: 'مسار العملاء المحتملين (Pipeline)',
        sampleCount: newLeadsInPeriod.length,
        numerator: qualifiedNewLeads.length,
        denominator: newLeadsInPeriod.length,
        drilldownTitle: 'العملاء المؤهلون خلال الفترة',
        drilldownRecords: qualifiedNewLeads.map((c) =>
          toCustomerRecord(c, `الكمية التقديرية: ${c.estimatedQuantity} ${c.estimatedUnit}`)
        ),
      },
      {
        id: 'kpi-quote-request-rate',
        code: 'QRR',
        name: 'نسبة التحويل إلى طلب عرض سعر',
        category: 'funnel',
        value: quoteRequestRate,
        formattedValue: quoteRequestRate !== null ? `${quoteRequestRate.toFixed(1)}%` : '—',
        unitLabel: '%',
        definition: 'نسبة العملاء غير الجدد الذين صدر لهم طلب عرض سعر فعال (بدون أسعار منشورة).',
        formula: '(عدد العملاء الفريدين الحاصلين على طلب عرض ÷ العملاء المتواصل معهم) × 100',
        periodLabel,
        dataSource: 'سجل طلبات عروض الأسعار (Quotes)',
        sampleCount: qualifiedPool.length,
        numerator: qualifiedWithQuote.length,
        denominator: qualifiedPool.length,
        drilldownTitle: 'العملاء الحاصلون على طلبات عروض أسعار',
        drilldownRecords: qualifiedWithQuote.map((c) =>
          toCustomerRecord(c, 'صدر له طلب عرض سعر فعال')
        ),
      },
      {
        id: 'kpi-quote-to-odoo',
        code: 'QTO',
        name: 'تحويل طلب العرض إلى تعاقد Odoo',
        category: 'funnel',
        value: quoteToOdooRate,
        formattedValue: quoteToOdooRate !== null ? `${quoteToOdooRate.toFixed(1)}%` : '—',
        unitLabel: '%',
        definition: 'نسبة طلبات عروض الأسعار الصادرة (غير الملغاة) التي انتهت بتعاقد مُسلَّم إلى Odoo.',
        formula: '(طلبات العروض المقبولة / المحوّلة إلى Odoo ÷ إجمالي الطلبات الصادرة) × 100',
        periodLabel,
        dataSource: 'طلبات العروض وسجل تسليم Odoo',
        sampleCount: eligibleQuotesInPeriod.length,
        numerator: convertedQuotes.length,
        denominator: eligibleQuotesInPeriod.length,
        drilldownTitle: 'طلبات عروض الأسعار الصادرة خلال الفترة',
        drilldownRecords: eligibleQuotesInPeriod.map((q) => {
          const cust = customerMap.get(q.customerId);
          return {
            id: q.id,
            customerId: q.customerId,
            title: `${q.quoteNumber} — ${cust?.companyName ?? q.customerId}`,
            subtitle: `المندوب: ${userNameMap.get(q.repId) ?? q.repId} · صالح حتى ${q.validUntil}`,
            meta: q.status === 'accepted' || cust?.stage === 'handed_to_odoo' ? 'محوّل إلى Odoo' : `الحالة: ${q.status}`,
            date: q.issueDate.slice(0, 10),
          };
        }),
      },
      {
        id: 'kpi-sales-cycle-length',
        code: 'SCL',
        name: 'متوسط دورة التعاقد حتى Odoo (Sales Cycle)',
        category: 'funnel',
        value: avgCycleDays,
        formattedValue: avgCycleDays !== null ? `${avgCycleDays} يوم` : '—',
        unitLabel: 'يوم',
        definition: 'متوسط عدد الأيام من تسجيل العميل المحتمل وحتى حسم التعاقد وتسليمه إلى Odoo.',
        formula: 'مجموع (تاريخ التسليم إلى Odoo - تاريخ التسجيل) ÷ عدد التعاقدات المسلّمة',
        periodLabel,
        dataSource: 'سجل العملاء المسلّمين إلى Odoo',
        sampleCount: handedInPeriod.length,
        numerator: totalCycleDays,
        denominator: handedInPeriod.length,
        drilldownTitle: 'تفاصيل مدة دورة التعاقد حتى Odoo',
        drilldownRecords: cycleRecords,
      },
      {
        id: 'kpi-followup-compliance',
        code: 'FUC',
        name: 'الالتزام بالمتابعات (Follow-up Compliance)',
        category: 'execution',
        value: followUpCompliance,
        formattedValue: followUpCompliance !== null ? `${followUpCompliance.toFixed(1)}%` : '—',
        unitLabel: '%',
        definition: 'نسبة مهام المتابعة المستحقة حتى اليوم التي أُغلقت في موعدها أو قبله (تُستبعد المهام المستقبلية).',
        formula: '(المهام المكتملة في موعدها ÷ إجمالي المهام المستحقة خلال الفترة) × 100',
        periodLabel,
        dataSource: 'سجل المهام والمتابعات (Tasks)',
        sampleCount: dueTasksInPeriod.length,
        numerator: completedOnTimeTasks.length,
        denominator: dueTasksInPeriod.length,
        drilldownTitle: 'المهام المستحقة ضمن قياس الالتزام',
        drilldownRecords: dueTasksInPeriod.map((t) => {
          const cust = customerMap.get(t.customerId);
          const onTime =
            t.status === 'completed' && Boolean(t.closedAt) && t.closedAt!.slice(0, 10) <= t.dueDate;
          return {
            id: t.id,
            customerId: t.customerId,
            title: t.title,
            subtitle: `${cust?.companyName ?? t.customerId} · ${userNameMap.get(t.assignedUserId) ?? '—'}`,
            meta: onTime ? 'مكتمل في الموعد' : t.status === 'completed' ? 'مكتمل بعد الموعد' : 'لم يكتمل بعد',
            date: t.dueDate.slice(0, 10),
          };
        }),
      },
      {
        id: 'kpi-visit-to-odoo',
        code: 'VTO',
        name: 'تحويل الزيارات الميدانية إلى تعاقد Odoo',
        category: 'execution',
        value: visitToOdooRate,
        formattedValue: visitToOdooRate !== null ? `${visitToOdooRate.toFixed(1)}%` : '—',
        unitLabel: '%',
        definition: 'نسبة العملاء الفريدين الذين نُفذت لهم زيارة ميدانية مكتملة وتم تحويلهم إلى Odoo.',
        formula: '(عدد العملاء المُزارين المحوّلين إلى Odoo ÷ إجمالي العملاء الفريدين المُزارين) × 100',
        periodLabel,
        dataSource: 'الزيارات الميدانية وسجل الأنشطة (Field Visits)',
        sampleCount: visitedCustomers.length,
        numerator: visitedConverted.length,
        denominator: visitedCustomers.length,
        drilldownTitle: 'العملاء الذين نُفذت لهم زيارات ميدانية',
        drilldownRecords: visitedCustomers.map((c) =>
          toCustomerRecord(
            c,
            c.stage === 'handed_to_odoo' ? 'تم التحويل إلى Odoo' : 'قيد المتابعة بعد الزيارة'
          )
        ),
      },
      {
        id: 'kpi-sales-target-achievement',
        code: 'STA',
        name: 'تحقيق مستهدف التعاقدات الشهري (Target Achievement)',
        category: 'execution',
        value: targetAchievementRate,
        formattedValue:
          targetAchievementRate !== null ? `${targetAchievementRate.toFixed(1)}%` : '—',
        unitLabel: '%',
        definition: 'نسبة التعاقدات الفعلية المسلّمة إلى Odoo خلال شهر المستهدف مقارنة بالمستهدف المعتمد.',
        formula: '(عدد التعاقدات المسلّمة إلى Odoo في الشهر ÷ المستهدف الشهري) × 100',
        periodLabel: `شهر ${targetMonthKey}`,
        dataSource: 'نظام مستهدفات المبيعات (Sales Targets)',
        sampleCount: targetOdooDenom,
        numerator: handedInTargetMonth.length,
        denominator: targetOdooDenom,
        drilldownTitle: 'التعاقدات المحسوبة ضمن المستهدف الشهري',
        drilldownRecords: handedInTargetMonth.map((c) =>
          toCustomerRecord(
            c,
            `مندوب: ${c.assignedRepId ? userNameMap.get(c.assignedRepId) ?? '—' : '—'}`,
            c.odooHandover?.handedOverAt ?? c.closedAt
          )
        ),
      },
      {
        id: 'kpi-weighted-pipeline',
        code: 'WPO',
        name: 'الفرص المرجّحة حسب المرحلة (Weighted Pipeline)',
        category: 'funnel',
        value: weightedOpportunities,
        formattedValue: `${weightedOpportunities} فرصة مرجّحة`,
        unitLabel: 'فرصة',
        definition:
          'تقدير عددي مرجّح للفرص المفتوحة وفق احتمالية إغلاق كل مرحلة (جديد 10% · تواصل 20% · تأهيل 40% · عرض سعر 65% · تفاوض 85%) — بدون أي أسعار.',
        formula: 'مجموع (عدد الفرص في كل مرحلة مفتوحة × وزن احتمالية المرحلة)',
        periodLabel: 'الحالة الحالية للمسار',
        dataSource: 'مسار العملاء المفتوحين (Active Pipeline)',
        sampleCount: openLeads.length,
        numerator: weightedOpportunities,
        denominator: openLeads.length,
        drilldownTitle: 'الفرص المفتوحة المرجّحة حسب المرحلة',
        drilldownRecords: openLeads.map((c) =>
          toCustomerRecord(c, `وزن المرحلة: ${Math.round((stageWeights[c.stage] ?? 0) * 100)}%`)
        ),
      },
      {
        id: 'kpi-lost-opportunity-rate',
        code: 'LOR',
        name: 'معدل الفرص المفقودة (Lost Opportunity Rate)',
        category: 'quality',
        value: lostRate,
        formattedValue: lostRate !== null ? `${lostRate.toFixed(1)}%` : '—',
        unitLabel: '%',
        definition: 'نسبة الفرص المغلقة كخاسرة من إجمالي الفرص المحسومة (المحوّلة إلى Odoo + المفقودة).',
        formula: '(الفرص المفقودة ÷ (التعاقدات المسلّمة إلى Odoo + الفرص المفقودة)) × 100',
        periodLabel,
        dataSource: 'سجل الفرص المغلقة (Customers)',
        sampleCount: closedTotal,
        numerator: lostInPeriod.length,
        denominator: closedTotal,
        drilldownTitle: 'تفاصيل الفرص المفقودة خلال الفترة',
        drilldownRecords: lostInPeriod.map((c) =>
          toCustomerRecord(
            c,
            c.lossReason ? LOSS_REASON_LABELS[c.lossReason] : 'غير محدد',
            c.closedAt ?? c.createdAt
          )
        ),
      },
      {
        id: 'kpi-lead-aging',
        code: 'LAG',
        name: 'متوسط عمر العميل المحتمل النشط (Lead Aging)',
        category: 'quality',
        value: avgLeadAgingDays,
        formattedValue: avgLeadAgingDays !== null ? `${avgLeadAgingDays} يوم` : '—',
        unitLabel: 'يوم',
        definition: 'متوسط عدد الأيام منذ تسجيل العملاء المفتوحين حالياً دون حسم (مؤشر لتراكم الفرص الراكدة).',
        formula: 'مجموع (تاريخ اليوم - تاريخ تسجيل كل عميل مفتوح) ÷ عدد العملاء المفتوحين',
        periodLabel: 'الحالة الحالية للمسار',
        dataSource: 'العملاء المفتوحين (Open Leads)',
        sampleCount: openLeads.length,
        numerator: totalAgeDays,
        denominator: openLeads.length,
        drilldownTitle: 'أعمار العملاء المفتوحين (الأقدم أولاً)',
        drilldownRecords: agingRecords,
      },
      {
        id: 'kpi-activity-productivity',
        code: 'APR',
        name: 'إنتاجية الأنشطة نحو التعاقد (Activity Productivity)',
        category: 'quality',
        value: activityProductivity,
        formattedValue: activityProductivity !== null ? `${activityProductivity}%` : '—',
        unitLabel: '%',
        definition:
          'نسبة التعاقدات المسلّمة إلى Odoo مقارنة بإجمالي أنشطة التواصل المسجلة (مكالمات، واتساب، زيارات، طلبات عروض) على عملاء فريدين.',
        formula: '(التعاقدات المسلّمة إلى Odoo ÷ إجمالي أنشطة التواصل المسجلة) × 100',
        periodLabel,
        dataSource: 'سجل الأنشطة والعملاء الفريدين (Activities)',
        sampleCount: periodActivities.length,
        numerator: handedInPeriod.length,
        denominator: periodActivities.length,
        note: `تمت معالجة ${uniqueTouchedCustomerIds.size} عميل فريد (منعاً لتكرار العد). تنبيه: كثرة الأنشطة المسجلة وحدها ليست دليلاً على نجاح البيع دون تحويل فعلي إلى Odoo.`,
        drilldownTitle: 'العملاء الفريدون الذين نُفذت عليهم أنشطة خلال الفترة',
        drilldownRecords: Array.from(uniqueTouchedCustomerIds)
          .map((id) => customerMap.get(id))
          .filter((c): c is Customer => Boolean(c))
          .map((c) => {
            const actCount = periodActivities.filter((a) => a.customerId === c.id).length;
            return toCustomerRecord(c, `${actCount} نشاط مسجل (محسوب كعميل واحد)`);
          }),
      },
    ];
  },
};

