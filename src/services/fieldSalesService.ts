import {
  Activity,
  CRMDatabase,
  FieldVisit,
  FieldVisitLocation,
  FieldVisitOutcome,
  Task,
  User,
} from '../types/models';
import { customerService } from './customerService';
import { storageService } from './storageService';
import { getTodayISO } from '../utils/formatters';

export const VISIT_OUTCOME_META: Record<
  FieldVisitOutcome,
  { label: string; textClass: string; bgClass: string }
> = {
  confirmed_opportunity: {
    label: 'فرصة بيع مؤكدة',
    textClass: 'text-status-ok-text',
    bgClass: 'bg-status-ok-bg',
  },
  quote_requested: {
    label: 'طلب عرض سعر',
    textClass: 'text-brand',
    bgClass: 'bg-brand-soft',
  },
  samples_requested: {
    label: 'طلب عينات',
    textClass: 'text-ink',
    bgClass: 'bg-elevated',
  },
  another_visit_requested: {
    label: 'طلب زيارة أخرى',
    textClass: 'text-ink-secondary',
    bgClass: 'bg-elevated',
  },
  negotiation: {
    label: 'تفاوض',
    textClass: 'text-status-warn-text',
    bgClass: 'bg-status-warn-bg',
  },
  no_current_need: {
    label: 'لا يوجد احتياج حالياً',
    textClass: 'text-ink-muted',
    bgClass: 'bg-elevated',
  },
  lost_opportunity: {
    label: 'خسارة الفرصة',
    textClass: 'text-status-danger-text',
    bgClass: 'bg-status-danger-bg',
  },
};

export const OPPORTUNITY_SCALE_META: Record<
  FieldVisit['opportunityScale'],
  { label: string; weight: number }
> = {
  strategic: { label: 'استراتيجية (كبيرة جداً)', weight: 4 },
  large: { label: 'كبيرة', weight: 3 },
  medium: { label: 'متوسطة', weight: 2 },
  small: { label: 'محدودة', weight: 1 },
};

export interface CreateFieldVisitInput {
  customerId: string;
  visitAddress: string;
  contactPersonName: string;
  visitDate: string;
  startTime: string;
  endTime: string;
  visitGoal: string;
  discussedProductIds: string[];
  expectedQuantity: number;
  expectedUnit: string;
  outcome: FieldVisitOutcome;
  competitorsPresent: string;
  clientObjections: string;
  nextStep: string;
  nextFollowUpDate?: string;
  repNotes: string;
  opportunityScale: FieldVisit['opportunityScale'];
  status: FieldVisit['status'];
  optionalLocation?: FieldVisitLocation;
}

export interface WeeklyCalendarDay {
  isoDate: string;
  dayNameAr: string;
  shortDate: string;
  isToday: boolean;
  isWeekend: boolean;
  visits: FieldVisit[];
}

export interface RepFieldSalesReportRow {
  repId: string;
  repName: string;
  totalVisits: number;
  completedVisits: number;
  scheduledVisits: number;
  convertedToQuoteCount: number;
  visitToQuoteRate: number | null;
  convertedToOrderCount: number;
  visitToOrderRate: number | null;
  avgOpportunityScaleLabel: string;
  avgExpectedQuantity: number;
  positiveOutcomesCount: number;
}

export interface FieldSalesReportSummary {
  totalVisits: number;
  completedVisits: number;
  scheduledVisits: number;
  overallVisitToQuoteRate: number | null;
  overallVisitToOrderRate: number | null;
  avgOpportunityScaleLabel: string;
  avgExpectedQuantity: number;
  outcomeBreakdown: { outcome: FieldVisitOutcome; label: string; count: number; percent: number }[];
  repRows: RepFieldSalesReportRow[];
}

const ARABIC_DAYS = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

function scaleScoreToLabel(avgWeight: number): string {
  if (avgWeight >= 3.4) return 'استراتيجية (كبيرة جداً)';
  if (avgWeight >= 2.5) return 'كبيرة';
  if (avgWeight >= 1.6) return 'متوسطة';
  if (avgWeight > 0) return 'محدودة';
  return '—';
}

/**
 * FieldSalesService — Full B2B Field Visit Management, Weekly Calendar, & Conversion Reporting.
 * Strictly price-free: never stores or displays published product prices.
 * Location recording is strictly optional (opt-in only).
 */
export const fieldSalesService = {
  getAccessibleVisits(db: CRMDatabase, currentUser: User): FieldVisit[] {
    if (currentUser.role === 'SUPER_ADMIN') {
      return [...db.fieldVisits].sort((a, b) =>
        `${b.visitDate}T${b.startTime}`.localeCompare(`${a.visitDate}T${a.startTime}`)
      );
    }
    if (currentUser.role === 'SALES_REPRESENTATIVE') {
      return db.fieldVisits
        .filter((v) => v.repId === currentUser.id)
        .sort((a, b) =>
          `${b.visitDate}T${b.startTime}`.localeCompare(`${a.visitDate}T${a.startTime}`)
        );
    }
    const accessibleCustomerIds = new Set(
      customerService.getAccessibleCustomers(db, currentUser).map((c) => c.id)
    );
    return db.fieldVisits
      .filter((v) => v.repId === currentUser.id || accessibleCustomerIds.has(v.customerId))
      .sort((a, b) =>
        `${b.visitDate}T${b.startTime}`.localeCompare(`${a.visitDate}T${a.startTime}`)
      );
  },

  createVisit(
    input: CreateFieldVisitInput,
    actor: User
  ): { db: CRMDatabase; visit?: FieldVisit; error?: string } {
    const currentDb = storageService.loadDatabase();
    const customer = currentDb.customers.find((c) => c.id === input.customerId);
    if (!customer) {
      return { db: currentDb, error: 'الرجاء اختيار العميل أولاً.' };
    }
    if (!input.visitDate || !input.visitGoal.trim()) {
      return { db: currentDb, error: 'يرجى تحديد تاريخ الزيارة وهدف الزيارة.' };
    }

    const now = new Date().toISOString();
    const visit: FieldVisit = {
      id: `VST-${Date.now()}`,
      customerId: customer.id,
      companyName: customer.companyName,
      repId: actor.id,
      repName: actor.fullName,
      visitAddress: input.visitAddress.trim() || `${customer.region} — ${customer.address}`,
      contactPersonName: input.contactPersonName.trim() || customer.fullName,
      visitDate: input.visitDate,
      startTime: input.startTime || '10:00',
      endTime: input.endTime || '11:00',
      visitGoal: input.visitGoal.trim(),
      discussedProductIds: input.discussedProductIds,
      expectedQuantity: Math.max(0, Number(input.expectedQuantity) || 0),
      expectedUnit: input.expectedUnit.trim() || customer.estimatedUnit || 'ألف طوبة',
      outcome: input.outcome,
      competitorsPresent: input.competitorsPresent.trim() || 'غير محدد',
      clientObjections: input.clientObjections.trim() || 'لا توجد اعتراضات مسجلة',
      nextStep: input.nextStep.trim() || 'متابعة الخطوة القادمة مع العميل',
      nextFollowUpDate: input.nextFollowUpDate || undefined,
      repNotes: input.repNotes.trim(),
      opportunityScale: input.opportunityScale,
      optionalLocation: input.optionalLocation,
      status: input.status,
      createdAt: now,
      isDemo: true,
    };

    const nextDb = storageService.updateDatabase((db) => {
      const activity: Activity = {
        id: `ACT-VST-${Date.now()}`,
        customerId: customer.id,
        type: 'visit',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `زيارة ميدانية (${visit.visitDate} ${visit.startTime}–${visit.endTime}): ${visit.visitGoal}`,
        outcome: VISIT_OUTCOME_META[visit.outcome].label,
        nextFollowUpAt: visit.nextFollowUpDate,
        isDemo: true,
      };

      const extraTasks: Task[] = [];
      if (visit.nextFollowUpDate) {
        const ruleKey = `visit_followup:${visit.id}`;
        extraTasks.push({
          id: `TSK-VST-${Date.now()}`,
          title: `متابعة بعد الزيارة الميدانية — ${customer.companyName}`,
          customerId: customer.id,
          type: visit.outcome === 'quote_requested' ? 'review_quote' : 'call',
          assignedUserId: actor.id,
          createdAt: now,
          dueDate: visit.nextFollowUpDate,
          priority:
            visit.outcome === 'confirmed_opportunity' || visit.outcome === 'quote_requested'
              ? 'high'
              : 'medium',
          status: visit.nextFollowUpDate < getTodayISO() ? 'overdue' : 'new',
          notes: `الخطوة القادمة من الزيارة: ${visit.nextStep}`,
          automationRuleKey: ruleKey,
          automationReason: 'مهمة متابعة مجدولة من وحدة الزيارات الميدانية',
          isDemo: true,
        });
      }

      return {
        ...db,
        fieldVisits: [visit, ...db.fieldVisits],
        activities: [activity, ...db.activities],
        tasks: [...extraTasks, ...db.tasks],
        customers: db.customers.map((c) =>
          c.id === customer.id
            ? {
                ...c,
                lastContactAt: visit.status === 'completed' ? now : c.lastContactAt,
                firstContactedAt: c.firstContactedAt ?? now,
                nextFollowUpAt: visit.nextFollowUpDate ?? c.nextFollowUpAt,
              }
            : c
        ),
      };
    });

    return { db: nextDb, visit };
  },

  updateVisit(
    visitId: string,
    patch: Partial<CreateFieldVisitInput>,
    actor: User
  ): CRMDatabase {
    const now = new Date().toISOString();
    return storageService.updateDatabase((db) => {
      const target = db.fieldVisits.find((v) => v.id === visitId);
      if (!target) return db;

      const updated: FieldVisit = {
        ...target,
        ...patch,
        visitAddress: patch.visitAddress !== undefined ? patch.visitAddress.trim() : target.visitAddress,
        contactPersonName:
          patch.contactPersonName !== undefined
            ? patch.contactPersonName.trim()
            : target.contactPersonName,
        visitGoal: patch.visitGoal !== undefined ? patch.visitGoal.trim() : target.visitGoal,
        competitorsPresent:
          patch.competitorsPresent !== undefined
            ? patch.competitorsPresent.trim()
            : target.competitorsPresent,
        clientObjections:
          patch.clientObjections !== undefined
            ? patch.clientObjections.trim()
            : target.clientObjections,
        nextStep: patch.nextStep !== undefined ? patch.nextStep.trim() : target.nextStep,
        repNotes: patch.repNotes !== undefined ? patch.repNotes.trim() : target.repNotes,
      };

      const activity: Activity = {
        id: `ACT-VST-UPD-${Date.now()}`,
        customerId: target.customerId,
        type: 'visit',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `تحديث بيانات الزيارة الميدانية (${updated.visitDate}): ${updated.visitGoal}`,
        outcome: VISIT_OUTCOME_META[updated.outcome].label,
        isDemo: true,
      };

      return {
        ...db,
        fieldVisits: db.fieldVisits.map((v) => (v.id === visitId ? updated : v)),
        activities: [activity, ...db.activities],
      };
    });
  },

  /**
   * Computes Saturday-to-Friday weekly calendar grid (Egypt business week).
   */
  getEgyptWeekStartISO(referenceDateISO = getTodayISO()): string {
    const d = new Date(`${referenceDateISO}T12:00:00`);
    const dayOfWeek = d.getDay(); // 0=Sun ... 6=Sat
    const diffToSat = dayOfWeek === 6 ? 0 : dayOfWeek + 1;
    d.setDate(d.getDate() - diffToSat);
    return d.toISOString().slice(0, 10);
  },

  shiftWeekISO(weekStartISO: string, deltaWeeks: number): string {
    const d = new Date(`${weekStartISO}T12:00:00`);
    d.setDate(d.getDate() + deltaWeeks * 7);
    return d.toISOString().slice(0, 10);
  },

  buildWeeklyCalendar(visits: FieldVisit[], weekStartISO: string): WeeklyCalendarDay[] {
    const today = getTodayISO();
    const days: WeeklyCalendarDay[] = [];
    const base = new Date(`${weekStartISO}T12:00:00`);

    for (let i = 0; i < 7; i++) {
      const cur = new Date(base);
      cur.setDate(base.getDate() + i);
      const isoDate = cur.toISOString().slice(0, 10);
      const dow = cur.getDay();
      days.push({
        isoDate,
        dayNameAr: ARABIC_DAYS[dow],
        shortDate: `${cur.getDate()}/${cur.getMonth() + 1}`,
        isToday: isoDate === today,
        isWeekend: dow === 5, // Friday in Egypt
        visits: visits
          .filter((v) => v.visitDate === isoDate && v.status !== 'cancelled')
          .sort((a, b) => a.startTime.localeCompare(b.startTime)),
      });
    }

    return days;
  },

  computeFieldSalesReport(db: CRMDatabase, currentUser: User): FieldSalesReportSummary {
    const visits = this.getAccessibleVisits(db, currentUser).filter(
      (v) => v.status !== 'cancelled'
    );

    const hasConvertedToQuote = (v: FieldVisit): boolean => {
      if (v.outcome === 'quote_requested' || Boolean(v.linkedQuoteId)) return true;
      return db.quotes.some(
        (q) => q.customerId === v.customerId && q.issueDate.slice(0, 10) >= v.visitDate
      );
    };

    const customerMap = new Map(db.customers.map((c) => [c.id, c]));
    const hasConvertedToOrder = (v: FieldVisit): boolean => {
      if (Boolean(v.linkedOrderId)) return true;
      const cust = customerMap.get(v.customerId);
      if (!cust || cust.stage !== 'handed_to_odoo') return false;
      const handoverDate = (cust.odooHandover?.handedOverAt ?? cust.closedAt ?? '').slice(0, 10);
      return !handoverDate || handoverDate >= v.visitDate;
    };

    const completedVisits = visits.filter((v) => v.status === 'completed');
    const scheduledVisits = visits.filter((v) => v.status === 'scheduled');
    const conversionBase = completedVisits.length > 0 ? completedVisits : visits;

    const totalQuoteConverted = conversionBase.filter(hasConvertedToQuote).length;
    const totalOrderConverted = conversionBase.filter(hasConvertedToOrder).length;

    const avgWeight =
      visits.length > 0
        ? visits.reduce((s, v) => s + OPPORTUNITY_SCALE_META[v.opportunityScale].weight, 0) /
          visits.length
        : 0;

    const avgQty =
      visits.length > 0
        ? Math.round(visits.reduce((s, v) => s + v.expectedQuantity, 0) / visits.length)
        : 0;

    // Group by reps present in accessible scope
    const repIds = Array.from(
      new Set([
        ...db.users
          .filter((u) => {
            if (currentUser.role === 'SUPER_ADMIN') return u.role === 'SALES_REPRESENTATIVE';
            if (currentUser.role === 'SALES_MANAGER') {
              return u.role === 'SALES_REPRESENTATIVE' && u.teamId === currentUser.teamId;
            }
            return u.id === currentUser.id;
          })
          .map((u) => u.id),
        ...visits.map((v) => v.repId),
      ])
    );

    const repRows: RepFieldSalesReportRow[] = repIds
      .map((repId) => {
        const user = db.users.find((u) => u.id === repId);
        const repVisits = visits.filter((v) => v.repId === repId);
        const repCompleted = repVisits.filter((v) => v.status === 'completed');
        const repScheduled = repVisits.filter((v) => v.status === 'scheduled');
        const repBase = repCompleted.length > 0 ? repCompleted : repVisits;

        const qConv = repBase.filter(hasConvertedToQuote).length;
        const oConv = repBase.filter(hasConvertedToOrder).length;
        const positiveCount = repVisits.filter((v) =>
          ['confirmed_opportunity', 'quote_requested', 'samples_requested', 'negotiation'].includes(
            v.outcome
          )
        ).length;

        const repAvgWeight =
          repVisits.length > 0
            ? repVisits.reduce((s, v) => s + OPPORTUNITY_SCALE_META[v.opportunityScale].weight, 0) /
              repVisits.length
            : 0;

        const repAvgQty =
          repVisits.length > 0
            ? Math.round(repVisits.reduce((s, v) => s + v.expectedQuantity, 0) / repVisits.length)
            : 0;

        return {
          repId,
          repName: user?.fullName ?? repVisits[0]?.repName ?? 'مندوب مبيعات',
          totalVisits: repVisits.length,
          completedVisits: repCompleted.length,
          scheduledVisits: repScheduled.length,
          convertedToQuoteCount: qConv,
          visitToQuoteRate:
            repBase.length > 0 ? Math.round((qConv / repBase.length) * 1000) / 10 : null,
          convertedToOrderCount: oConv,
          visitToOrderRate:
            repBase.length > 0 ? Math.round((oConv / repBase.length) * 1000) / 10 : null,
          avgOpportunityScaleLabel: scaleScoreToLabel(repAvgWeight),
          avgExpectedQuantity: repAvgQty,
          positiveOutcomesCount: positiveCount,
        };
      })
      .sort((a, b) => b.totalVisits - a.totalVisits);

    const allOutcomes: FieldVisitOutcome[] = [
      'confirmed_opportunity',
      'quote_requested',
      'samples_requested',
      'another_visit_requested',
      'negotiation',
      'no_current_need',
      'lost_opportunity',
    ];

    const outcomeBreakdown = allOutcomes.map((outcome) => {
      const count = visits.filter((v) => v.outcome === outcome).length;
      return {
        outcome,
        label: VISIT_OUTCOME_META[outcome].label,
        count,
        percent: visits.length > 0 ? Math.round((count / visits.length) * 100) : 0,
      };
    });

    return {
      totalVisits: visits.length,
      completedVisits: completedVisits.length,
      scheduledVisits: scheduledVisits.length,
      overallVisitToQuoteRate:
        conversionBase.length > 0
          ? Math.round((totalQuoteConverted / conversionBase.length) * 1000) / 10
          : null,
      overallVisitToOrderRate:
        conversionBase.length > 0
          ? Math.round((totalOrderConverted / conversionBase.length) * 1000) / 10
          : null,
      avgOpportunityScaleLabel: scaleScoreToLabel(avgWeight),
      avgExpectedQuantity: avgQty,
      outcomeBreakdown,
      repRows,
    };
  },
};
