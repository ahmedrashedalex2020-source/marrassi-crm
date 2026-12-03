import {
  ActivityType,
  CRMDatabase,
  Customer,
  LeadSource,
  LossReasonCode,
  SLAConfig,
  User,
  WorkCalendarConfig,
} from '../types/models';
import { assignmentService } from './assignmentService';
import { customerService } from './customerService';
import { salesService } from './salesService';
import { storageService } from './storageService';

export type LeadSLAStatus =
  | 'contacted_on_time'
  | 'contacted_late'
  | 'hot_immediate'
  | 'warning_uncontacted'
  | 'breached'
  | 'outside_hours';

export interface LeadSLAEvaluation {
  status: LeadSLAStatus;
  businessMinutesElapsed: number;
  targetMinutes: number;
  isOutsideWorkHoursNow: boolean;
  label: string;
  detailText: string;
  colorClass: string;
  bgClass: string;
}

export interface InboxLeadRow {
  customer: Customer;
  assignedRepName: string;
  productNames: string[];
  sla: LeadSLAEvaluation;
  isHot: boolean;
}

export interface RepResponseReportRow {
  repId: string;
  repName: string;
  totalLeads: number;
  contactedCount: number;
  uncontactedCount: number;
  withinSlaCount: number;
  breachedSlaCount: number;
  avgBusinessMinutes: number | null;
  fastestMinutes: number | null;
  slowestMinutes: number | null;
  slaCompliancePercent: number | null;
}

/**
 * Helper: get Cairo-local components of a Date (works reliably in browser without extra libs).
 */
function getCairoParts(date: Date, timeZone = 'Africa/Cairo') {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  parts.forEach((p) => {
    map[p.type] = p.value;
  });
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    dateISO: `${map.year}-${map.month}-${map.day}`,
    dayOfWeek: weekdayMap[map.weekday] ?? date.getDay(),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
  };
}

/**
 * Computes elapsed WORKING minutes between two timestamps, strictly excluding:
 * - Non-working days (e.g. Friday in Egypt)
 * - Hours outside [startHour, endHour)
 * - Configured holiday dates (YYYY-MM-DD)
 *
 * Uses fast day-level math (O(days)) so it runs instantaneously across hundreds of leads.
 */
export function calculateBusinessMinutesElapsed(
  fromIso: string,
  toIso: string,
  calendar: WorkCalendarConfig
): number {
  const startMs = new Date(fromIso).getTime();
  const endMs = new Date(toIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return 0;

  const workingDaysSet = new Set(calendar.workingDays);
  const holidaysSet = new Set(calendar.holidays);
  const startMinOfDay = calendar.startHour * 60;
  const endMinOfDay = calendar.endHour * 60;
  if (endMinOfDay <= startMinOfDay) return 0;
  const fullDayWorkMins = endMinOfDay - startMinOfDay;

  // Cap loop to 60 days for safety
  const cappedEndMs = Math.min(endMs, startMs + 60 * 86400000);
  const startParts = getCairoParts(new Date(startMs), calendar.timezone);
  const endParts = getCairoParts(new Date(cappedEndMs), calendar.timezone);

  const isWorkDay = (dateISO: string, dayOfWeek: number) =>
    workingDaysSet.has(dayOfWeek) && !holidaysSet.has(dateISO);

  // Same Cairo calendar day fast path
  if (startParts.dateISO === endParts.dateISO) {
    if (!isWorkDay(startParts.dateISO, startParts.dayOfWeek)) return 0;
    const sMin = Math.max(startMinOfDay, startParts.hour * 60 + startParts.minute);
    const eMin = Math.min(endMinOfDay, endParts.hour * 60 + endParts.minute);
    return Math.max(0, eMin - sMin);
  }

  let total = 0;

  // First day partial
  if (isWorkDay(startParts.dateISO, startParts.dayOfWeek)) {
    const sMin = Math.max(startMinOfDay, startParts.hour * 60 + startParts.minute);
    total += Math.max(0, endMinOfDay - sMin);
  }

  // Intermediate full days
  const cursor = new Date(`${startParts.dateISO}T12:00:00Z`);
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  let guard = 0;
  while (guard < 60) {
    guard++;
    const iso = cursor.toISOString().slice(0, 10);
    if (iso >= endParts.dateISO) break;
    const dow = cursor.getUTCDay();
    if (isWorkDay(iso, dow)) {
      total += fullDayWorkMins;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  // Final day partial
  if (isWorkDay(endParts.dateISO, endParts.dayOfWeek)) {
    const eMin = Math.min(endMinOfDay, endParts.hour * 60 + endParts.minute);
    total += Math.max(0, eMin - startMinOfDay);
  }

  return total;
}

export function isWithinWorkHours(date: Date, calendar: WorkCalendarConfig): boolean {
  const parts = getCairoParts(date, calendar.timezone);
  if (!calendar.workingDays.includes(parts.dayOfWeek)) return false;
  if (calendar.holidays.includes(parts.dateISO)) return false;
  const minuteOfDay = parts.hour * 60 + parts.minute;
  return minuteOfDay >= calendar.startHour * 60 && minuteOfDay < calendar.endHour * 60;
}

export function formatMinutesArabic(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} دقيقة`;
  const hrs = Math.floor(minutes / 60);
  const rem = Math.round(minutes % 60);
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    const remHrs = hrs % 24;
    return remHrs > 0 ? `${days} يوم و${remHrs} س` : `${days} يوم`;
  }
  return rem > 0 ? `${hrs} س ${rem} د` : `${hrs} ساعة`;
}

/**
 * LeadInboxService — Central Lead Inbox, Working-Hours-Aware SLA Engine,
 * Quick Lead Actions, and Per-Rep Response-Time Reporting.
 */
export const leadInboxService = {
  evaluateLeadSLA(customer: Customer, slaConfig: SLAConfig): LeadSLAEvaluation {
    const isHot = customer.priority === 'high';
    const targetMinutes = isHot
      ? slaConfig.hotLeadResponseMinutes
      : slaConfig.newLeadResponseMinutes;
    const now = new Date();
    const nowIso = now.toISOString();
    const currentlyWorking = isWithinWorkHours(now, slaConfig.workCalendar);

    // Case 1: Already contacted
    if (customer.firstContactedAt) {
      const elapsed = calculateBusinessMinutesElapsed(
        customer.createdAt,
        customer.firstContactedAt,
        slaConfig.workCalendar
      );
      const onTime = elapsed <= targetMinutes;
      return {
        status: onTime ? 'contacted_on_time' : 'contacted_late',
        businessMinutesElapsed: elapsed,
        targetMinutes,
        isOutsideWorkHoursNow: !currentlyWorking,
        label: onTime ? 'تم التواصل ضمن SLA' : 'تم التواصل بعد SLA',
        detailText: `زمن أول رد: ${formatMinutesArabic(elapsed)}`,
        colorClass: onTime ? 'text-status-ok-text' : 'text-status-warn-text',
        bgClass: onTime ? 'bg-status-ok-bg' : 'bg-status-warn-bg',
      };
    }

    // Case 2: Not yet contacted
    const businessMinutesElapsed = calculateBusinessMinutesElapsed(
      customer.createdAt,
      nowIso,
      slaConfig.workCalendar
    );

    // Received outside work hours & 0 business minutes elapsed -> DO NOT count as delay!
    if (businessMinutesElapsed === 0 && !currentlyWorking) {
      return {
        status: 'outside_hours',
        businessMinutesElapsed: 0,
        targetMinutes,
        isOutsideWorkHoursNow: true,
        label: 'خارج ساعات الدوام',
        detailText: 'لا يُحتسب تأخير خارج الدوام أو في الإجازات',
        colorClass: 'text-ink-secondary',
        bgClass: 'bg-elevated',
      };
    }

    if (businessMinutesElapsed > targetMinutes) {
      return {
        status: 'breached',
        businessMinutesElapsed,
        targetMinutes,
        isOutsideWorkHoursNow: !currentlyWorking,
        label: 'تجاوز وقت الاستجابة (SLA)',
        detailText: `تأخير ${formatMinutesArabic(businessMinutesElapsed)} (الهدف ${targetMinutes} د)`,
        colorClass: 'text-status-danger-text',
        bgClass: 'bg-status-danger-bg',
      };
    }

    if (isHot) {
      return {
        status: 'hot_immediate',
        businessMinutesElapsed,
        targetMinutes,
        isOutsideWorkHoursNow: !currentlyWorking,
        label: 'عميل ساخن — أولوية فورية',
        detailText: `مضى ${formatMinutesArabic(businessMinutesElapsed)} من ساعات العمل`,
        colorClass: 'text-brand',
        bgClass: 'bg-brand-soft',
      };
    }

    return {
      status: 'warning_uncontacted',
      businessMinutesElapsed,
      targetMinutes,
      isOutsideWorkHoursNow: !currentlyWorking,
      label: 'لم يتم التواصل بعد',
      detailText: `مضى ${formatMinutesArabic(businessMinutesElapsed)} (الحد ${targetMinutes} د)`,
      colorClass: 'text-status-warn-text',
      bgClass: 'bg-status-warn-bg',
    };
  },

  getInboxLeads(
    db: CRMDatabase,
    currentUser: User,
    filters?: {
      source?: LeadSource | 'all';
      slaStatus?: LeadSLAStatus | 'all' | 'uncontacted_only';
      search?: string;
      includeContacted?: boolean;
    }
  ): InboxLeadRow[] {
    const customers = customerService.getAccessibleCustomers(db, currentUser);
    const userMap = new Map(db.users.map((u) => [u.id, u.fullName]));
    const productMap = new Map(db.products.map((p) => [p.id, p.name]));

    let rows: InboxLeadRow[] = customers
      .filter((c) => c.stage !== 'lost' && c.stage !== 'handed_to_odoo')
      .map((c) => ({
        customer: c,
        assignedRepName: c.assignedRepId ? userMap.get(c.assignedRepId) ?? 'غير معروف' : 'غير مسند',
        productNames: c.requestedProducts.map((id) => productMap.get(id) ?? id),
        sla: this.evaluateLeadSLA(c, db.slaConfig),
        isHot: c.priority === 'high',
      }));

    if (filters?.source && filters.source !== 'all') {
      rows = rows.filter((r) => r.customer.source === filters.source);
    }

    if (filters?.slaStatus && filters.slaStatus !== 'all') {
      if (filters.slaStatus === 'uncontacted_only') {
        rows = rows.filter((r) => !r.customer.firstContactedAt);
      } else {
        rows = rows.filter((r) => r.sla.status === filters.slaStatus);
      }
    } else if (filters?.includeContacted === false) {
      rows = rows.filter((r) => !r.customer.firstContactedAt || r.customer.stage === 'new');
    }

    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.customer.fullName.toLowerCase().includes(q) ||
          r.customer.companyName.toLowerCase().includes(q) ||
          r.customer.primaryPhone.includes(q) ||
          r.customer.region.toLowerCase().includes(q) ||
          r.assignedRepName.toLowerCase().includes(q)
      );
    }

    // Sort: breached first -> hot_immediate -> warning_uncontacted -> outside_hours -> contacted
    const statusPriority: Record<LeadSLAStatus, number> = {
      breached: 0,
      hot_immediate: 1,
      warning_uncontacted: 2,
      outside_hours: 3,
      contacted_late: 4,
      contacted_on_time: 5,
    };

    return rows.sort((a, b) => {
      const pDiff = statusPriority[a.sla.status] - statusPriority[b.sla.status];
      if (pDiff !== 0) return pDiff;
      return b.customer.createdAt.localeCompare(a.customer.createdAt);
    });
  },

  computeRepResponseReport(db: CRMDatabase, currentUser: User): RepResponseReportRow[] {
    const customers = customerService.getAccessibleCustomers(db, currentUser);
    const visibleReps = db.users.filter((u) => {
      if (u.role !== 'SALES_REPRESENTATIVE' || !u.isActive) return false;
      if (currentUser.role === 'SUPER_ADMIN') return true;
      if (currentUser.role === 'SALES_MANAGER') return u.teamId === currentUser.teamId;
      return u.id === currentUser.id;
    });

    return visibleReps.map((rep) => {
      const repLeads = customers.filter((c) => c.assignedRepId === rep.id);
      let contactedCount = 0;
      let uncontactedCount = 0;
      let withinSlaCount = 0;
      let breachedSlaCount = 0;
      const responseMins: number[] = [];

      repLeads.forEach((c) => {
        const evalSla = this.evaluateLeadSLA(c, db.slaConfig);
        if (c.firstContactedAt) {
          contactedCount++;
          responseMins.push(evalSla.businessMinutesElapsed);
          if (evalSla.status === 'contacted_on_time') withinSlaCount++;
          else breachedSlaCount++;
        } else {
          uncontactedCount++;
          if (evalSla.status === 'breached') breachedSlaCount++;
        }
      });

      const avgBusinessMinutes =
        responseMins.length > 0
          ? Math.round(responseMins.reduce((s, v) => s + v, 0) / responseMins.length)
          : null;
      const fastestMinutes =
        responseMins.length > 0 ? Math.min(...responseMins) : null;
      const slowestMinutes =
        responseMins.length > 0 ? Math.max(...responseMins) : null;
      const evaluated = withinSlaCount + breachedSlaCount;
      const slaCompliancePercent =
        evaluated > 0 ? Math.round((withinSlaCount / evaluated) * 1000) / 10 : null;

      return {
        repId: rep.id,
        repName: rep.fullName,
        totalLeads: repLeads.length,
        contactedCount,
        uncontactedCount,
        withinSlaCount,
        breachedSlaCount,
        avgBusinessMinutes,
        fastestMinutes,
        slowestMinutes,
        slaCompliancePercent,
      };
    });
  },

  updateSLAConfig(config: SLAConfig): CRMDatabase {
    return storageService.updateDatabase((db) => ({
      ...db,
      slaConfig: config,
    }));
  },

  logContactOutcome(
    customerId: string,
    channel: Extract<ActivityType, 'call' | 'whatsapp' | 'visit'>,
    outcome: string,
    notes: string,
    actor: User,
    nextFollowUpAt?: string
  ): CRMDatabase {
    return salesService.logActivity(
      {
        customerId,
        type: channel,
        notes: notes.trim() || 'تسجيل تواصل أولي من صندوق العملاء الجديدة',
        outcome: outcome.trim() || 'تم التواصل',
        nextFollowUpAt,
      },
      actor
    );
  },

  qualifyLead(customerId: string, actor: User): { db: CRMDatabase; error?: string } {
    return salesService.changeCustomerStage(
      {
        customerId,
        newStage: 'qualification',
      },
      actor
    );
  },

  rejectLead(
    customerId: string,
    lossReason: LossReasonCode,
    lossReasonDetails: string,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    return salesService.changeCustomerStage(
      {
        customerId,
        newStage: 'lost',
        lossReason,
        lossReasonDetails,
      },
      actor
    );
  },

  assignLeadToRep(customerId: string, targetRepId: string | null, actor: User): CRMDatabase {
    return assignmentService.reassignCustomer(customerId, targetRepId, actor);
  },
};
