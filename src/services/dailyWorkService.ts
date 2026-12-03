import {
  CRMDatabase,
  Customer,
  DailyWorkLog,
  DailyWorkSummarySnapshot,
  DailyWorkUncompletedReason,
  PipelineStage,
  User,
} from '../types/models';
import { getTodayISO, PIPELINE_STAGE_META, TASK_TYPE_LABELS } from '../utils/formatters';
import { customerService } from './customerService';
import { quoteService } from './quoteService';
import { storageService } from './storageService';
import { taskService } from './taskService';

export type DailyPlanBucket =
  | 'urgent'
  | 'new_leads'
  | 'quotes_followup'
  | 'todays_calls'
  | 'todays_visits'
  | 'deals_to_close';

export interface PriorityBreakdown {
  totalScore: number; // 0-100
  leadAgePoints: number;
  opportunityWeightPoints: number;
  stagePoints: number;
  lastContactPoints: number;
  scheduleUrgencyPoints: number;
  interestPoints: number;
  closeProbabilityPoints: number;
  explanation: string;
}

export interface DailyActionItem {
  id: string;
  bucket: DailyPlanBucket;
  title: string;
  subtitle: string;
  customerId: string;
  customerName: string;
  companyName: string;
  phone: string;
  stage: PipelineStage;
  dueDateLabel: string;
  /** Exact ISO deadline used by the live ticking countdown bar in My Daily Tasks */
  deadlineAtISO: string;
  /** Total SLA/work window in minutes for progress-bar percentage calculation */
  windowMinutes: number;
  taskId?: string;
  quoteId?: string;
  isImportant: boolean;
  priority: PriorityBreakdown;
}

export interface DailyWorkPlan {
  dateISO: string;
  todayLog: DailyWorkLog | null;
  masterRankedQueue: DailyActionItem[];
  buckets: Record<DailyPlanBucket, DailyActionItem[]>;
  liveSummary: DailyWorkSummarySnapshot;
}

const STAGE_PRIORITY_POINTS: Record<PipelineStage, number> = {
  negotiation: 20,
  quote: 17,
  new: 16,
  contacted: 14,
  qualification: 13,
  handed_to_odoo: 0,
  lost: 0,
};

const CLOSE_PROBABILITY_POINTS: Record<PipelineStage, number> = {
  negotiation: 15,
  quote: 11,
  qualification: 8,
  contacted: 6,
  new: 5,
  handed_to_odoo: 0,
  lost: 0,
};

/**
 * Computes a realistic local deadline timestamp + window so every task has a live
 * countdown timer bar (green -> yellow -> red) in front of the assigned sales rep.
 */
function computeTaskDeadline(
  dueDateStr: string,
  priority: 'high' | 'medium' | 'low',
  seedHash: number,
  nowMs: number,
  todayISO: string
): { deadlineAtISO: string; windowMinutes: number } {
  const dueDay = dueDateStr.slice(0, 10);

  // Overdue task: deadline already passed
  if (dueDay < todayISO) {
    const overdueDate = new Date(`${dueDay}T17:00:00`);
    return {
      deadlineAtISO: overdueDate.toISOString(),
      windowMinutes: 240,
    };
  }

  // Due today: spread realistically around current session window (45m to 5h from now)
  if (dueDay === todayISO) {
    const slotOffsets = priority === 'high' ? [25, 55, 95, 140] : [90, 150, 220, 300];
    const minsRemaining = slotOffsets[Math.abs(seedHash) % slotOffsets.length];
    const windowMinutes = priority === 'high' ? 180 : 360;
    return {
      deadlineAtISO: new Date(nowMs + minsRemaining * 60000).toISOString(),
      windowMinutes,
    };
  }

  // Future task: end of workday (17:00 local) on due date
  const futureDate = new Date(`${dueDay}T17:00:00`);
  const windowMinutes = Math.max(480, Math.round((futureDate.getTime() - nowMs) / 60000));
  return {
    deadlineAtISO: futureDate.toISOString(),
    windowMinutes,
  };
}

function hashId(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * DailyWorkService — Personal "خطة يومي" engine for Social Media Leads CRM.
 * Excludes leads already handed over to Odoo or marked Lost.
 * Computes deterministic 7-factor priority scores, live countdown deadlines,
 * and verifies end-of-day stats STRICTLY from recorded activities, quotes, and tasks.
 */
export const dailyWorkService = {
  computePriorityBreakdown(
    customer: Customer,
    dueDateISO: string | undefined,
    extraUrgencyBoost = 0
  ): PriorityBreakdown {
    const nowMs = Date.now();
    const today = getTodayISO();

    const ageHours = Math.max(0, (nowMs - new Date(customer.createdAt).getTime()) / 3600000);
    const leadAgePoints = ageHours <= 24 ? 14 : ageHours <= 72 ? 10 : 6;

    const qty = customer.estimatedQuantity || 0;
    const opportunityWeightPoints =
      qty >= 1000 || customer.customerType === 'developer' || customer.customerType === 'contractor'
        ? 15
        : qty >= 100
          ? 11
          : 7;

    const stagePoints = STAGE_PRIORITY_POINTS[customer.stage] ?? 8;

    const lastContactPoints = !customer.firstContactedAt
      ? 15
      : (() => {
          const daysGap =
            (nowMs - new Date(customer.lastContactAt ?? customer.createdAt).getTime()) / 86400000;
          if (daysGap >= 14) return 14;
          if (daysGap >= 5) return 10;
          if (daysGap >= 2) return 7;
          return 4;
        })();

    let scheduleUrgencyPoints = 6;
    if (dueDateISO) {
      const dueDay = dueDateISO.slice(0, 10);
      if (dueDay < today) scheduleUrgencyPoints = 16;
      else if (dueDay === today) scheduleUrgencyPoints = 13;
      else scheduleUrgencyPoints = 7;
    }

    const interestPoints =
      customer.priority === 'high' ? 12 : customer.priority === 'medium' ? 8 : 4;

    const closeProbabilityPoints = CLOSE_PROBABILITY_POINTS[customer.stage] ?? 5;

    const totalScore = Math.min(
      100,
      Math.round(
        leadAgePoints +
          opportunityWeightPoints +
          stagePoints +
          lastContactPoints +
          scheduleUrgencyPoints +
          interestPoints +
          closeProbabilityPoints +
          extraUrgencyBoost
      )
    );

    const reasons: string[] = [];
    if (!customer.firstContactedAt) reasons.push('لم يُتواصل معه بعد');
    if (dueDateISO && dueDateISO.slice(0, 10) < today) reasons.push('موعد متابعة متأخر');
    if (customer.priority === 'high') reasons.push('اهتمام مرتفع');
    if (customer.stage === 'negotiation') reasons.push('قريب من التعاقد والتحويل إلى Odoo');
    if (reasons.length === 0) reasons.push(`مرحلة ${PIPELINE_STAGE_META[customer.stage].label}`);

    return {
      totalScore,
      leadAgePoints,
      opportunityWeightPoints,
      stagePoints,
      lastContactPoints,
      scheduleUrgencyPoints,
      interestPoints,
      closeProbabilityPoints,
      explanation: reasons.join(' · '),
    };
  },

  computeLiveDaySummary(
    db: CRMDatabase,
    user: User,
    dateISO = getTodayISO()
  ): DailyWorkSummarySnapshot {
    const todaysActivities = db.activities.filter(
      (a) => a.userId === user.id && a.timestamp.slice(0, 10) === dateISO
    );

    const contactedCustomerIds = new Set(
      todaysActivities
        .filter((a) => ['call', 'whatsapp', 'visit', 'quote_sent'].includes(a.type))
        .map((a) => a.customerId)
    );

    const callsCount = todaysActivities.filter((a) => a.type === 'call').length;
    const visitsCount = todaysActivities.filter((a) => a.type === 'visit').length;
    const quotesSentCount = db.quotes.filter(
      (q) => q.repId === user.id && q.issueDate.slice(0, 10) === dateISO && q.status !== 'cancelled'
    ).length;

    const activeCustomerIds = new Set(
      db.customers
        .filter((c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost')
        .map((c) => c.id)
    );
    const userTasks = db.tasks.filter(
      (t) => t.assignedUserId === user.id && activeCustomerIds.has(t.customerId)
    );
    const completedTasksCount = userTasks.filter(
      (t) => t.status === 'completed' && t.closedAt?.slice(0, 10) === dateISO
    ).length;

    const uncompletedTasksCount = userTasks.filter((t) => {
      if (t.status === 'completed' || t.status === 'cancelled') return false;
      return t.dueDate.slice(0, 10) <= dateISO;
    }).length;

    const stageMovesCount = todaysActivities.filter((a) => a.type === 'stage_change').length;

    return {
      contactedCustomersCount: contactedCustomerIds.size,
      callsCount,
      visitsCount,
      quotesSentCount,
      completedTasksCount,
      uncompletedTasksCount,
      stageMovesCount,
    };
  },

  buildDailyPlan(db: CRMDatabase, user: User): DailyWorkPlan {
    const today = getTodayISO();
    const nowMs = Date.now();
    const accessibleCustomers = customerService
      .getAccessibleCustomers(db, user)
      .filter((c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost');

    const myCustomers =
      user.role === 'SALES_REPRESENTATIVE'
        ? accessibleCustomers
        : accessibleCustomers.filter((c) => c.assignedRepId === user.id).length > 0
          ? accessibleCustomers.filter((c) => c.assignedRepId === user.id)
          : accessibleCustomers;

    const activeCustomerMap = new Map(accessibleCustomers.map((c) => [c.id, c]));
    const myCustomerIds = new Set(myCustomers.map((c) => c.id));

    const myTasks = taskService
      .getAccessibleTasks(db, user)
      .filter((t) => activeCustomerMap.has(t.customerId))
      .filter((t) => {
        if (user.role === 'SALES_REPRESENTATIVE') return t.assignedUserId === user.id;
        return t.assignedUserId === user.id || myCustomerIds.has(t.customerId);
      })
      .filter((t) => t.status !== 'completed' && t.status !== 'cancelled');

    const buckets: Record<DailyPlanBucket, DailyActionItem[]> = {
      urgent: [],
      new_leads: [],
      quotes_followup: [],
      todays_calls: [],
      todays_visits: [],
      deals_to_close: [],
    };

    const addItem = (item: DailyActionItem) => {
      buckets[item.bucket].push(item);
    };

    // 1. Urgent tasks, Calls & Visits (active leads only)
    myTasks.forEach((t) => {
      const c = activeCustomerMap.get(t.customerId);
      if (!c) return;
      const effStatus = taskService.computeEffectiveStatus(t);
      const dueDay = t.dueDate.slice(0, 10);
      const deadline = computeTaskDeadline(t.dueDate, t.priority, hashId(t.id), nowMs, today);

      if (effStatus === 'overdue' || (t.priority === 'high' && dueDay <= today)) {
        addItem({
          id: `urgent-${t.id}`,
          bucket: 'urgent',
          title: t.title,
          subtitle: `${TASK_TYPE_LABELS[t.type]} · ${effStatus === 'overdue' ? 'متأخرة' : 'عاجلة اليوم'}`,
          customerId: c.id,
          customerName: c.fullName,
          companyName: c.companyName,
          phone: c.primaryPhone,
          stage: c.stage,
          dueDateLabel: dueDay,
          deadlineAtISO: deadline.deadlineAtISO,
          windowMinutes: deadline.windowMinutes,
          taskId: t.id,
          isImportant: true,
          priority: this.computePriorityBreakdown(c, t.dueDate, effStatus === 'overdue' ? 12 : 8),
        });
      }

      if ((t.type === 'call' || t.type === 'whatsapp') && dueDay <= today) {
        addItem({
          id: `call-${t.id}`,
          bucket: 'todays_calls',
          title: t.title,
          subtitle: t.notes || 'مكالمة متابعة مجدولة',
          customerId: c.id,
          customerName: c.fullName,
          companyName: c.companyName,
          phone: c.primaryPhone,
          stage: c.stage,
          dueDateLabel: dueDay,
          deadlineAtISO: deadline.deadlineAtISO,
          windowMinutes: deadline.windowMinutes,
          taskId: t.id,
          isImportant: t.priority === 'high' || effStatus === 'overdue',
          priority: this.computePriorityBreakdown(c, t.dueDate, 4),
        });
      }

      if (t.type === 'field_visit' && dueDay <= today) {
        addItem({
          id: `visit-${t.id}`,
          bucket: 'todays_visits',
          title: t.title,
          subtitle: `${c.region} — ${c.address}`,
          customerId: c.id,
          customerName: c.fullName,
          companyName: c.companyName,
          phone: c.primaryPhone,
          stage: c.stage,
          dueDateLabel: dueDay,
          deadlineAtISO: deadline.deadlineAtISO,
          windowMinutes: deadline.windowMinutes,
          taskId: t.id,
          isImportant: true,
          priority: this.computePriorityBreakdown(c, t.dueDate, 6),
        });
      }
    });

    // 2. New leads requiring first contact (SLA countdown bar!)
    const newSlaMins = db.slaConfig?.newLeadResponseMinutes ?? 60;
    const hotSlaMins = db.slaConfig?.hotLeadResponseMinutes ?? 15;
    myCustomers
      .filter((c) => !c.firstContactedAt || c.stage === 'new')
      .forEach((c) => {
        const slaMins = c.priority === 'high' ? hotSlaMins : newSlaMins;
        const createdMs = new Date(c.createdAt).getTime();
        const deadlineMs = createdMs + slaMins * 60000;
        // If uncontacted lead is fresh or recently seeded, keep countdown active; if old, shows overdue red bar
        const effectiveDeadlineISO = new Date(deadlineMs).toISOString();

        addItem({
          id: `newlead-${c.id}`,
          bucket: 'new_leads',
          title: `أول تواصل مع ${c.companyName}`,
          subtitle: `${c.fullName} · ${c.region} · ${c.estimatedQuantity} ${c.estimatedUnit}`,
          customerId: c.id,
          customerName: c.fullName,
          companyName: c.companyName,
          phone: c.primaryPhone,
          stage: c.stage,
          dueDateLabel: today,
          deadlineAtISO: effectiveDeadlineISO,
          windowMinutes: slaMins,
          isImportant: true,
          priority: this.computePriorityBreakdown(c, today, !c.firstContactedAt ? 14 : 6),
        });
      });

    // 3. Quotes needing follow-up (STRICTLY without published prices!)
    const quoteSlaHours = db.slaConfig?.quoteFollowUpHours ?? 48;
    db.quotes
      .filter(
        (q) =>
          myCustomerIds.has(q.customerId) &&
          ['issued', 'viewed', 'negotiation'].includes(q.status)
      )
      .forEach((q) => {
        const c = activeCustomerMap.get(q.customerId);
        if (!c) return;
        const hrsAgo = Math.round((nowMs - new Date(q.issueDate).getTime()) / 3600000);
        const expiringSoon = quoteService.isExpiringSoon(q);
        const followUpDeadlineMs = new Date(q.issueDate).getTime() + quoteSlaHours * 3600000;

        addItem({
          id: `quote-${q.id}`,
          bucket: 'quotes_followup',
          title: `متابعة طلب عرض سعر ${q.quoteNumber}`,
          subtitle: `صادر منذ ${hrsAgo} ساعة · صالح حتى ${q.validUntil}${expiringSoon ? ' (قارب الانتهاء)' : ''} · بدون سعر منشور`,
          customerId: c.id,
          customerName: c.fullName,
          companyName: c.companyName,
          phone: c.primaryPhone,
          stage: c.stage,
          dueDateLabel: q.validUntil,
          deadlineAtISO: new Date(followUpDeadlineMs).toISOString(),
          windowMinutes: quoteSlaHours * 60,
          quoteId: q.id,
          isImportant: hrsAgo >= quoteSlaHours || expiringSoon,
          priority: this.computePriorityBreakdown(c, q.validUntil, hrsAgo >= 48 ? 10 : 5),
        });
      });

    // 4. Deals needing closing & handover to Odoo (negotiation stage)
    myCustomers
      .filter((c) => c.stage === 'negotiation')
      .forEach((c) => {
        const dueDay = c.expectedPurchaseDate ?? today;
        const deadline = computeTaskDeadline(dueDay, 'high', hashId(`close-${c.id}`), nowMs, today);
        addItem({
          id: `close-${c.id}`,
          bucket: 'deals_to_close',
          title: `حسم التعاقد والتحويل إلى Odoo — ${c.companyName}`,
          subtitle: `في التفاوض · ${c.estimatedQuantity} ${c.estimatedUnit}`,
          customerId: c.id,
          customerName: c.fullName,
          companyName: c.companyName,
          phone: c.primaryPhone,
          stage: c.stage,
          dueDateLabel: dueDay,
          deadlineAtISO: deadline.deadlineAtISO,
          windowMinutes: deadline.windowMinutes,
          isImportant: true,
          priority: this.computePriorityBreakdown(c, dueDay, 10),
        });
      });

    (Object.keys(buckets) as DailyPlanBucket[]).forEach((k) => {
      buckets[k].sort((a, b) => b.priority.totalScore - a.priority.totalScore);
    });

    const seenKeys = new Set<string>();
    const masterRankedQueue: DailyActionItem[] = [];
    const allItems = (Object.values(buckets) as DailyActionItem[][]).flat();
    allItems
      .sort((a, b) => b.priority.totalScore - a.priority.totalScore)
      .forEach((item) => {
        const dedupKey = item.taskId
          ? `task:${item.taskId}`
          : item.quoteId
            ? `quote:${item.quoteId}`
            : `${item.bucket}:${item.customerId}`;
        if (!seenKeys.has(dedupKey)) {
          seenKeys.add(dedupKey);
          masterRankedQueue.push(item);
        }
      });

    const todayLog =
      db.dailyWorkLogs.find((l) => l.userId === user.id && l.dateISO === today) ?? null;

    const liveSummary = this.computeLiveDaySummary(db, user, today);

    return {
      dateISO: today,
      todayLog,
      masterRankedQueue,
      buckets,
      liveSummary,
    };
  },

  startWorkDay(user: User): CRMDatabase {
    const today = getTodayISO();
    const now = new Date().toISOString();
    return storageService.updateDatabase((db) => {
      const existing = db.dailyWorkLogs.find(
        (l) => l.userId === user.id && l.dateISO === today
      );
      if (existing) {
        return {
          ...db,
          dailyWorkLogs: db.dailyWorkLogs.map((l) =>
            l.id === existing.id ? { ...l, endedAt: undefined } : l
          ),
        };
      }
      const newLog: DailyWorkLog = {
        id: `DWL-${Date.now()}`,
        userId: user.id,
        dateISO: today,
        startedAt: now,
        uncompletedReasons: [],
        isDemo: true,
      };
      return {
        ...db,
        dailyWorkLogs: [newLog, ...db.dailyWorkLogs],
      };
    });
  },

  endWorkDay(
    user: User,
    uncompletedReasons: DailyWorkUncompletedReason[]
  ): { db: CRMDatabase; summary: DailyWorkSummarySnapshot } {
    const today = getTodayISO();
    const now = new Date().toISOString();
    let computedSummary: DailyWorkSummarySnapshot = {
      contactedCustomersCount: 0,
      callsCount: 0,
      visitsCount: 0,
      quotesSentCount: 0,
      completedTasksCount: 0,
      uncompletedTasksCount: 0,
      stageMovesCount: 0,
    };

    const nextDb = storageService.updateDatabase((db) => {
      computedSummary = this.computeLiveDaySummary(db, user, today);
      const existing = db.dailyWorkLogs.find(
        (l) => l.userId === user.id && l.dateISO === today
      );
      if (existing) {
        return {
          ...db,
          dailyWorkLogs: db.dailyWorkLogs.map((l) =>
            l.id === existing.id
              ? {
                  ...l,
                  endedAt: now,
                  uncompletedReasons,
                  summarySnapshot: computedSummary,
                }
              : l
          ),
        };
      }
      const newLog: DailyWorkLog = {
        id: `DWL-${Date.now()}`,
        userId: user.id,
        dateISO: today,
        startedAt: now,
        endedAt: now,
        uncompletedReasons,
        summarySnapshot: computedSummary,
        isDemo: true,
      };
      return {
        ...db,
        dailyWorkLogs: [newLog, ...db.dailyWorkLogs],
      };
    });

    return { db: nextDb, summary: computedSummary };
  },
};
