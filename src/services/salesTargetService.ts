import { CRMDatabase, SalesTarget, User } from '../types/models';
import { getTodayISO } from '../utils/formatters';
import { storageService } from './storageService';

export type TargetMetricKey =
  | 'handedToOdoo'
  | 'newCustomers'
  | 'contactedLeads'
  | 'quotesCount'
  | 'callsCount'
  | 'visitsCount'
  | 'conversionRate'
  | 'followUpComplianceRate';

export type TargetMetricStatus = 'achieved' | 'on_track' | 'at_risk' | 'behind';

export interface TargetMetricProgress {
  key: TargetMetricKey;
  label: string;
  unit: string;
  target: number;
  achieved: number;
  remaining: number;
  percent: number;
  requiredDailyRate: number | null;
  projectedEndOfMonth: number;
  status: TargetMetricStatus;
  isRateMetric: boolean;
  isPrimary: boolean;
  helperNote?: string;
}

export interface TargetEvaluation {
  target: SalesTarget;
  overallPercent: number;
  overallStatus: TargetMetricStatus;
  daysElapsed: number;
  daysRemaining: number;
  totalDaysInMonth: number;
  metrics: TargetMetricProgress[];
  primaryMetrics: TargetMetricProgress[];
  secondaryMetrics: TargetMetricProgress[];
}

export interface UpsertSalesTargetInput {
  id?: string;
  monthKey: string;
  scope: 'company' | 'team' | 'rep';
  ownerId?: string;
  ownerName: string;
  targetOrdersCount: number;
  targetNewCustomers: number;
  targetContactedLeads: number;
  targetCallsCount: number;
  targetVisitsCount: number;
  targetQuotesCount: number;
  targetConversionRate: number;
  targetFollowUpComplianceRate: number;
}

function getMonthCalendarStats(monthKey: string): {
  startDate: string;
  endDate: string;
  totalDaysInMonth: number;
  daysElapsed: number;
  daysRemaining: number;
} {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Number(mStr) || new Date().getMonth() + 1;
  const totalDaysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
    totalDaysInMonth
  ).padStart(2, '0')}`;

  const todayISO = getTodayISO();
  const todayMonthKey = todayISO.slice(0, 7);

  if (monthKey < todayMonthKey) {
    return {
      startDate,
      endDate,
      totalDaysInMonth,
      daysElapsed: totalDaysInMonth,
      daysRemaining: 0,
    };
  }
  if (monthKey > todayMonthKey) {
    return {
      startDate,
      endDate,
      totalDaysInMonth,
      daysElapsed: 0,
      daysRemaining: totalDaysInMonth,
    };
  }

  const todayDay = Math.min(totalDaysInMonth, Math.max(1, Number(todayISO.slice(8, 10)) || 1));
  return {
    startDate,
    endDate,
    totalDaysInMonth,
    daysElapsed: todayDay,
    daysRemaining: Math.max(0, totalDaysInMonth - todayDay),
  };
}

function isDateInMonth(iso: string | undefined, monthKey: string): boolean {
  if (!iso) return false;
  return iso.slice(0, 7) === monthKey;
}

function getScopeRepIds(db: CRMDatabase, target: SalesTarget): Set<string> | null {
  if (target.scope === 'company') return null; // all reps / all records
  if (target.scope === 'rep' && target.ownerId) {
    return new Set([target.ownerId]);
  }
  if (target.scope === 'team' && target.ownerId) {
    const teamRepIds = db.users
      .filter((u) => u.teamId === target.ownerId && u.role === 'SALES_REPRESENTATIVE')
      .map((u) => u.id);
    return new Set(teamRepIds);
  }
  return new Set();
}

function resolveMetricStatus(
  percent: number,
  expectedPacePercent: number,
  isRateMetric: boolean
): TargetMetricStatus {
  if (percent >= 100) return 'achieved';
  const benchmark = isRateMetric ? 85 : Math.max(15, expectedPacePercent);
  if (percent >= benchmark * 0.9) return 'on_track';
  if (percent >= benchmark * 0.65) return 'at_risk';
  return 'behind';
}

function buildCountMetric(params: {
  key: TargetMetricKey;
  label: string;
  unit: string;
  target: number;
  achieved: number;
  daysElapsed: number;
  daysRemaining: number;
  totalDaysInMonth: number;
  isPrimary: boolean;
  helperNote?: string;
}): TargetMetricProgress {
  const safeTarget = Math.max(0, Math.round(params.target));
  const safeAchieved = Math.max(0, Math.round(params.achieved));
  const remaining = Math.max(0, safeTarget - safeAchieved);
  const percent =
    safeTarget > 0 ? Math.min(200, Math.round((safeAchieved / safeTarget) * 100)) : 0;
  const requiredDailyRate =
    remaining === 0
      ? 0
      : params.daysRemaining > 0
        ? Math.round((remaining / params.daysRemaining) * 10) / 10
        : null;

  const dailyPace = params.daysElapsed > 0 ? safeAchieved / params.daysElapsed : 0;
  const projectedEndOfMonth =
    params.daysElapsed > 0
      ? Math.round(dailyPace * params.totalDaysInMonth)
      : safeAchieved;

  const expectedPacePct =
    params.totalDaysInMonth > 0 ? (params.daysElapsed / params.totalDaysInMonth) * 100 : 100;

  return {
    key: params.key,
    label: params.label,
    unit: params.unit,
    target: safeTarget,
    achieved: safeAchieved,
    remaining,
    percent,
    requiredDailyRate,
    projectedEndOfMonth,
    status: resolveMetricStatus(percent, expectedPacePct, false),
    isRateMetric: false,
    isPrimary: params.isPrimary,
    helperNote: params.helperNote,
  };
}

function buildRateMetric(params: {
  key: TargetMetricKey;
  label: string;
  target: number;
  achieved: number;
  isPrimary: boolean;
  helperNote?: string;
}): TargetMetricProgress {
  const safeTarget = Math.max(1, Math.min(100, Math.round(params.target)));
  const safeAchieved = Math.max(0, Math.min(100, Math.round(params.achieved * 10) / 10));
  const remaining = Math.max(0, Math.round((safeTarget - safeAchieved) * 10) / 10);
  const percent = Math.min(150, Math.round((safeAchieved / safeTarget) * 100));

  return {
    key: params.key,
    label: params.label,
    unit: '%',
    target: safeTarget,
    achieved: safeAchieved,
    remaining,
    percent,
    requiredDailyRate: null,
    projectedEndOfMonth: Math.round(safeAchieved),
    status: resolveMetricStatus(percent, 100, true),
    isRateMetric: true,
    isPrimary: params.isPrimary,
    helperNote: params.helperNote,
  };
}

function distributeInteger(total: number, weights: number[]): number[] {
  const safeTotal = Math.max(0, Math.round(total));
  if (weights.length === 0) return [];
  const weightSum = weights.reduce((s, w) => s + Math.max(1, w), 0);
  const raw = weights.map((w) => (safeTotal * Math.max(1, w)) / weightSum);
  const floored = raw.map((v) => Math.floor(v));
  let remainder = safeTotal - floored.reduce((s, v) => s + v, 0);

  const ranked = raw
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < ranked.length && remainder > 0; i++) {
    floored[ranked[i].idx] += 1;
    remainder -= 1;
  }
  return floored;
}

export const salesTargetService = {
  getCurrentMonthKey(): string {
    return getTodayISO().slice(0, 7);
  },

  getAvailableMonths(db: CRMDatabase): string[] {
    const current = this.getCurrentMonthKey();
    const set = new Set<string>([current]);
    // Include previous and next month for planning convenience
    const [y, m] = current.split('-').map(Number);
    const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
    const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
    set.add(prev);
    set.add(next);
    db.salesTargets.forEach((t) => {
      if (t.monthKey) set.add(t.monthKey);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  },

  formatMonthLabelArabic(monthKey: string): string {
    const [yStr, mStr] = monthKey.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    if (!year || !month) return monthKey;
    return new Intl.DateTimeFormat('ar-EG', { month: 'long', year: 'numeric' }).format(
      new Date(Date.UTC(year, month - 1, 15))
    );
  },

  getAccessibleTargets(db: CRMDatabase, currentUser: User, monthKey: string): SalesTarget[] {
    const inMonth = db.salesTargets.filter((t) => t.monthKey === monthKey);
    if (currentUser.role === 'SUPER_ADMIN') {
      return inMonth;
    }
    if (currentUser.role === 'SALES_MANAGER') {
      const teamRepIds = new Set(
        db.users
          .filter((u) => u.teamId === currentUser.teamId && u.role === 'SALES_REPRESENTATIVE')
          .map((u) => u.id)
      );
      return inMonth.filter(
        (t) =>
          t.scope === 'company' ||
          (t.scope === 'team' && t.ownerId === currentUser.teamId) ||
          (t.scope === 'rep' && t.ownerId && teamRepIds.has(t.ownerId))
      );
    }
    return inMonth.filter((t) => t.scope === 'rep' && t.ownerId === currentUser.id);
  },

  evaluateTarget(db: CRMDatabase, target: SalesTarget): TargetEvaluation {
    const cal = getMonthCalendarStats(target.monthKey);
    const repIds = getScopeRepIds(db, target);
    const today = getTodayISO();

    const scopedCustomers = db.customers.filter((c) => {
      if (repIds === null) return true;
      return c.assignedRepId !== null && repIds.has(c.assignedRepId);
    });
    const scopedCustomerIds = new Set(scopedCustomers.map((c) => c.id));

    // Deduplicated customer metrics in target month
    const newCustomerIds = new Set(
      scopedCustomers
        .filter((c) => isDateInMonth(c.createdAt, target.monthKey))
        .map((c) => c.id)
    );
    const contactedLeadIds = new Set(
      scopedCustomers
        .filter(
          (c) =>
            Boolean(c.firstContactedAt) &&
            (isDateInMonth(c.firstContactedAt, target.monthKey) ||
              isDateInMonth(c.createdAt, target.monthKey))
        )
        .map((c) => c.id)
    );
    const handedToOdooIds = new Set(
      scopedCustomers
        .filter(
          (c) =>
            c.stage === 'handed_to_odoo' &&
            isDateInMonth(c.odooHandover?.handedOverAt ?? c.closedAt ?? c.createdAt, target.monthKey)
        )
        .map((c) => c.id)
    );

    const callsCount = db.activities.filter(
      (a) =>
        a.type === 'call' &&
        isDateInMonth(a.timestamp, target.monthKey) &&
        (repIds === null || repIds.has(a.userId) || scopedCustomerIds.has(a.customerId))
    ).length;

    const visitsFromFieldModule = db.fieldVisits.filter(
      (v) =>
        v.status === 'completed' &&
        isDateInMonth(v.visitDate, target.monthKey) &&
        (repIds === null || repIds.has(v.repId) || scopedCustomerIds.has(v.customerId))
    ).length;

    const visitActivityIds = new Set(
      db.activities
        .filter(
          (a) =>
            a.type === 'visit' &&
            isDateInMonth(a.timestamp, target.monthKey) &&
            (repIds === null || repIds.has(a.userId) || scopedCustomerIds.has(a.customerId))
        )
        .map((a) => `${a.customerId}:${a.timestamp.slice(0, 10)}`)
    );
    const visitsCount = Math.max(visitsFromFieldModule, visitActivityIds.size);

    const quotesCount = db.quotes.filter(
      (q) =>
        q.status !== 'draft' &&
        q.status !== 'cancelled' &&
        isDateInMonth(q.issueDate, target.monthKey) &&
        (repIds === null || repIds.has(q.repId) || scopedCustomerIds.has(q.customerId))
    ).length;

    // Conversion rate: deduplicated Odoo handovers / active base in period (or scoped leads)
    const conversionDenom = Math.max(newCustomerIds.size, scopedCustomers.length);
    const conversionAchieved =
      conversionDenom > 0
        ? Math.min(100, (handedToOdooIds.size / conversionDenom) * 100)
        : 0;

    // Follow-up compliance rate: due tasks in month completed on or before due date
    const dueTasks = db.tasks.filter(
      (t) =>
        t.status !== 'cancelled' &&
        isDateInMonth(t.dueDate, target.monthKey) &&
        t.dueDate <= today &&
        (repIds === null || repIds.has(t.assignedUserId) || scopedCustomerIds.has(t.customerId))
    );
    const completedOnTime = dueTasks.filter(
      (t) =>
        t.status === 'completed' &&
        Boolean(t.closedAt) &&
        t.closedAt!.slice(0, 10) <= t.dueDate
    );
    const complianceAchieved =
      dueTasks.length > 0 ? (completedOnTime.length / dueTasks.length) * 100 : 0;

    const metrics: TargetMetricProgress[] = [
      buildCountMetric({
        key: 'handedToOdoo',
        label: 'تعاقدات مسلّمة إلى Odoo',
        unit: 'تعاقد',
        target: target.targetOrdersCount,
        achieved: handedToOdooIds.size,
        ...cal,
        isPrimary: true,
        helperNote: 'المقياس الرئيسي لنجاح التحويل في نهاية المسار',
      }),
      buildCountMetric({
        key: 'newCustomers',
        label: 'عملاء محتملون جدد',
        unit: 'عميل',
        target: target.targetNewCustomers,
        achieved: newCustomerIds.size,
        ...cal,
        isPrimary: true,
      }),
      buildCountMetric({
        key: 'quotesCount',
        label: 'طلبات عروض الأسعار',
        unit: 'طلب',
        target: target.targetQuotesCount,
        achieved: quotesCount,
        ...cal,
        isPrimary: true,
        helperNote: 'طلبات عروض بدون أسعار منشورة',
      }),
      buildRateMetric({
        key: 'conversionRate',
        label: 'نسبة التحويل إلى Odoo',
        target: target.targetConversionRate ?? 35,
        achieved: conversionAchieved,
        isPrimary: true,
      }),
      buildCountMetric({
        key: 'contactedLeads',
        label: 'عملاء تم التواصل معهم',
        unit: 'عميل',
        target: target.targetContactedLeads ?? Math.max(1, Math.round(target.targetNewCustomers * 0.85)),
        achieved: contactedLeadIds.size,
        ...cal,
        isPrimary: false,
      }),
      buildCountMetric({
        key: 'callsCount',
        label: 'عدد المكالمات',
        unit: 'مكالمة',
        target: target.targetCallsCount ?? Math.max(5, Math.round(target.targetNewCustomers * 2.5)),
        achieved: callsCount,
        ...cal,
        isPrimary: false,
        helperNote: 'عدد المكالمات مؤشر نشاط فقط وليس مقياساً منفرداً لنجاح البيع',
      }),
      buildCountMetric({
        key: 'visitsCount',
        label: 'الزيارات الميدانية المكتملة',
        unit: 'زيارة',
        target: target.targetVisitsCount ?? Math.max(2, Math.round(target.targetNewCustomers * 0.5)),
        achieved: visitsCount,
        ...cal,
        isPrimary: false,
      }),
      buildRateMetric({
        key: 'followUpComplianceRate',
        label: 'الالتزام بالمتابعات',
        target: target.targetFollowUpComplianceRate ?? 85,
        achieved: complianceAchieved,
        isPrimary: false,
      }),
    ];

    // Overall weighted achievement (Odoo handovers 35%, conversion 20%, quotes 15%, contacted 15%, compliance 15%)
    const mMap = new Map(metrics.map((m) => [m.key, Math.min(100, m.percent)]));
    const overallPercent = Math.round(
      (mMap.get('handedToOdoo') ?? 0) * 0.35 +
        (mMap.get('conversionRate') ?? 0) * 0.2 +
        (mMap.get('quotesCount') ?? 0) * 0.15 +
        (mMap.get('contactedLeads') ?? 0) * 0.15 +
        (mMap.get('followUpComplianceRate') ?? 0) * 0.15
    );
    const expectedPacePct =
      cal.totalDaysInMonth > 0 ? (cal.daysElapsed / cal.totalDaysInMonth) * 100 : 100;

    return {
      target,
      overallPercent,
      overallStatus: resolveMetricStatus(overallPercent, expectedPacePct, false),
      daysElapsed: cal.daysElapsed,
      daysRemaining: cal.daysRemaining,
      totalDaysInMonth: cal.totalDaysInMonth,
      metrics,
      primaryMetrics: metrics.filter((m) => m.isPrimary),
      secondaryMetrics: metrics.filter((m) => !m.isPrimary),
    };
  },

  upsertTarget(
    input: UpsertSalesTargetInput,
    actor: User
  ): { ok: boolean; error?: string; db?: CRMDatabase; target?: SalesTarget } {
    if (actor.role === 'SALES_REPRESENTATIVE') {
      return { ok: false, error: 'لا تملك صلاحية إنشاء أو تعديل المستهدفات الشهرية.' };
    }
    if (actor.role === 'SALES_MANAGER' && input.scope === 'company') {
      return { ok: false, error: 'تعديل مستهدف الشركة الكلي متاح للسوبر أدمن فقط.' };
    }

    let savedTarget: SalesTarget | undefined;
    const nextDb = storageService.updateDatabase((db) => {
      const existingIdx = db.salesTargets.findIndex(
        (t) =>
          (input.id && t.id === input.id) ||
          (t.monthKey === input.monthKey &&
            t.scope === input.scope &&
            (t.ownerId ?? '') === (input.ownerId ?? ''))
      );

      const record: SalesTarget = {
        id:
          existingIdx >= 0
            ? db.salesTargets[existingIdx].id
            : `TGT-${input.scope.toUpperCase()}-${Date.now()}`,
        monthKey: input.monthKey,
        scope: input.scope,
        ownerId: input.scope === 'company' ? undefined : input.ownerId,
        ownerName: input.ownerName.trim() || 'مستهدف شهري',
        targetSalesEGP: 0,
        targetOrdersCount: Math.max(0, Math.round(input.targetOrdersCount)),
        targetNewCustomers: Math.max(0, Math.round(input.targetNewCustomers)),
        targetContactedLeads: Math.max(0, Math.round(input.targetContactedLeads)),
        targetCallsCount: Math.max(0, Math.round(input.targetCallsCount)),
        targetVisitsCount: Math.max(0, Math.round(input.targetVisitsCount)),
        targetQuotesCount: Math.max(0, Math.round(input.targetQuotesCount)),
        targetConversionRate: Math.max(1, Math.min(100, Math.round(input.targetConversionRate))),
        targetFollowUpComplianceRate: Math.max(
          1,
          Math.min(100, Math.round(input.targetFollowUpComplianceRate))
        ),
        isDemo: true,
      };
      savedTarget = record;

      const updatedTargets = [...db.salesTargets];
      if (existingIdx >= 0) {
        updatedTargets[existingIdx] = record;
      } else {
        updatedTargets.push(record);
      }

      return { ...db, salesTargets: updatedTargets };
    });

    return { ok: true, db: nextDb, target: savedTarget };
  },

  distributeCompanyTarget(
    monthKey: string,
    mode: 'equal' | 'capacity',
    actor: User
  ): { ok: boolean; error?: string; db?: CRMDatabase; createdOrUpdatedCount?: number } {
    if (actor.role === 'SALES_REPRESENTATIVE') {
      return { ok: false, error: 'لا تملك صلاحية توزيع المستهدفات.' };
    }

    let count = 0;
    const nextDb = storageService.updateDatabase((db) => {
      const companyTarget = db.salesTargets.find(
        (t) => t.monthKey === monthKey && t.scope === 'company'
      );
      if (!companyTarget) return db;

      const activeReps = db.users.filter(
        (u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive
      );
      if (activeReps.length === 0) return db;

      const repWeights = activeReps.map((r) =>
        mode === 'capacity' ? Math.max(1, r.maxCustomers || 25) : 1
      );

      const repOdoo = distributeInteger(companyTarget.targetOrdersCount, repWeights);
      const repNew = distributeInteger(companyTarget.targetNewCustomers, repWeights);
      const repContacted = distributeInteger(
        companyTarget.targetContactedLeads ?? Math.round(companyTarget.targetNewCustomers * 0.85),
        repWeights
      );
      const repCalls = distributeInteger(
        companyTarget.targetCallsCount ?? Math.round(companyTarget.targetNewCustomers * 2.5),
        repWeights
      );
      const repVisits = distributeInteger(
        companyTarget.targetVisitsCount ?? Math.round(companyTarget.targetNewCustomers * 0.5),
        repWeights
      );
      const repQuotes = distributeInteger(companyTarget.targetQuotesCount, repWeights);

      const updated = [...db.salesTargets];

      const upsertInList = (record: SalesTarget) => {
        const idx = updated.findIndex(
          (t) =>
            t.monthKey === record.monthKey &&
            t.scope === record.scope &&
            (t.ownerId ?? '') === (record.ownerId ?? '')
        );
        if (idx >= 0) {
          updated[idx] = { ...record, id: updated[idx].id };
        } else {
          updated.push(record);
        }
        count += 1;
      };

      const repTargetMap = new Map<string, SalesTarget>();
      activeReps.forEach((rep, idx) => {
        const rec: SalesTarget = {
          id: `TGT-REP-${rep.id}-${monthKey}`,
          monthKey,
          scope: 'rep',
          ownerId: rep.id,
          ownerName: rep.fullName,
          targetSalesEGP: 0,
          targetOrdersCount: repOdoo[idx],
          targetNewCustomers: repNew[idx],
          targetContactedLeads: repContacted[idx],
          targetCallsCount: repCalls[idx],
          targetVisitsCount: repVisits[idx],
          targetQuotesCount: repQuotes[idx],
          targetConversionRate: companyTarget.targetConversionRate ?? 35,
          targetFollowUpComplianceRate: companyTarget.targetFollowUpComplianceRate ?? 85,
          isDemo: true,
        };
        repTargetMap.set(rep.id, rec);
        upsertInList(rec);
      });

      // Aggregate teams directly from their assigned active reps
      db.teams.forEach((team) => {
        const teamReps = activeReps.filter((r) => r.teamId === team.id);
        if (teamReps.length === 0) return;
        const sumField = (getter: (rt: SalesTarget) => number) =>
          teamReps.reduce((s, r) => s + getter(repTargetMap.get(r.id)!), 0);

        upsertInList({
          id: `TGT-TEAM-${team.id}-${monthKey}`,
          monthKey,
          scope: 'team',
          ownerId: team.id,
          ownerName: team.name,
          targetSalesEGP: 0,
          targetOrdersCount: sumField((x) => x.targetOrdersCount),
          targetNewCustomers: sumField((x) => x.targetNewCustomers),
          targetContactedLeads: sumField((x) => x.targetContactedLeads ?? 0),
          targetCallsCount: sumField((x) => x.targetCallsCount ?? 0),
          targetVisitsCount: sumField((x) => x.targetVisitsCount ?? 0),
          targetQuotesCount: sumField((x) => x.targetQuotesCount),
          targetConversionRate: companyTarget.targetConversionRate ?? 35,
          targetFollowUpComplianceRate: companyTarget.targetFollowUpComplianceRate ?? 85,
          isDemo: true,
        });
      });

      return { ...db, salesTargets: updated };
    });

    if (count === 0) {
      return {
        ok: false,
        error: 'يرجى إنشاء مستهدف الشركة لهذا الشهر أولاً قبل التوزيع التلقائي.',
      };
    }

    return { ok: true, db: nextDb, createdOrUpdatedCount: count };
  },
};
