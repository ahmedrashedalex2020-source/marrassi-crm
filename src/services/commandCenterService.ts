import {
  CRMDatabase,
  Customer,
  SalesActionRequiredItem,
  User,
} from '../types/models';
import { getTodayISO, PIPELINE_STAGE_META } from '../utils/formatters';
import { customerService } from './customerService';
import { quoteService } from './quoteService';

export interface CommandCenterMetrics {
  newCustomersToday: number;
  uncontactedCustomers: number;
  avgFirstResponseHours: number | null;
  hotLeadsCount: number;
  activeLeadsCount: number;
  pendingQuotesCount: number;
  delayedQuotesCount: number;
  dealsInNegotiationCount: number;
  handedToOdooCount: number;
  leadToOdooRate: number | null;
}

export interface DailyLeadsPoint {
  isoDate: string;
  label: string;
  newLeadsCount: number;
  quotesCount: number;
  handedToOdooCount: number;
}

export interface RepComparisonRow {
  repId: string;
  repName: string;
  totalLeads: number;
  activeLeadsCount: number;
  uncontactedCount: number;
  quotesCount: number;
  delayedQuotesCount: number;
  handedToOdooCount: number;
  conversionRate: number | null;
  avgResponseHours: number | null;
}

/**
 * CommandCenterService — Real-time Social Media Leads executive snapshot,
 * daily leads/quotes/Odoo-handover trend, rep comparison (strictly zero prices),
 * and lead-stage management escalation engine.
 */
export const commandCenterService = {
  isHotLead(customer: Customer): boolean {
    if (customer.stage === 'lost' || customer.stage === 'handed_to_odoo') {
      return false;
    }
    return customer.priority === 'high' || customer.stage === 'negotiation';
  },

  computeMetrics(db: CRMDatabase, currentUser: User): CommandCenterMetrics {
    const today = getTodayISO();
    const nowMs = Date.now();
    const customers = customerService.getAccessibleCustomers(db, currentUser);
    const activeLeads = customers.filter(
      (c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost'
    );
    const activeIds = new Set(activeLeads.map((c) => c.id));

    const quotes = db.quotes.filter((q) => activeIds.has(q.customerId));

    const newCustomersToday = customers.filter((c) => c.createdAt.slice(0, 10) === today).length;
    const uncontactedCustomers = activeLeads.filter((c) => !c.firstContactedAt).length;

    const responseHoursList = customers
      .filter((c) => c.firstContactedAt)
      .map((c) => {
        const diff =
          (new Date(c.firstContactedAt!).getTime() - new Date(c.createdAt).getTime()) / 3600000;
        return Math.max(0.05, diff);
      });
    const avgFirstResponseHours =
      responseHoursList.length > 0
        ? Math.round(
            (responseHoursList.reduce((s, v) => s + v, 0) / responseHoursList.length) * 10
          ) / 10
        : null;

    const hotLeadsCount = activeLeads.filter((c) => this.isHotLead(c)).length;
    const activeLeadsCount = activeLeads.length;

    const pendingQuotesCount = quotes.filter((q) =>
      ['issued', 'viewed', 'negotiation'].includes(q.status)
    ).length;

    const quoteSlaHours = db.slaConfig?.quoteFollowUpHours ?? 48;
    const delayedQuotesCount = quotes.filter((q) => {
      if (q.status !== 'issued' && q.status !== 'viewed') return false;
      if (q.clientRespondedAt) return false;
      const hrs = (nowMs - new Date(q.issueDate).getTime()) / 3600000;
      return hrs >= quoteSlaHours;
    }).length;

    const dealsInNegotiationCount = activeLeads.filter(
      (c) => c.stage === 'negotiation' || (c.stage === 'quote' && c.priority === 'high')
    ).length;

    const handedToOdooCount = customers.filter((c) => c.stage === 'handed_to_odoo').length;
    const leadToOdooRate =
      customers.length > 0
        ? Math.round((handedToOdooCount / customers.length) * 1000) / 10
        : null;

    return {
      newCustomersToday,
      uncontactedCustomers,
      avgFirstResponseHours,
      hotLeadsCount,
      activeLeadsCount,
      pendingQuotesCount,
      delayedQuotesCount,
      dealsInNegotiationCount,
      handedToOdooCount,
      leadToOdooRate,
    };
  },

  computeDailyLeadsTrend(
    db: CRMDatabase,
    currentUser: User,
    days = 14
  ): DailyLeadsPoint[] {
    const customers = customerService.getAccessibleCustomers(db, currentUser);
    const allowedIds = new Set(customers.map((c) => c.id));
    const quotes = db.quotes.filter(
      (q) => allowedIds.has(q.customerId) && q.status !== 'cancelled'
    );

    const todayStr = getTodayISO();
    const todayDate = new Date(`${todayStr}T00:00:00Z`);
    const points: DailyLeadsPoint[] = [];

    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(todayDate.getTime() - i * 86400000);
      const isoDate = d.toISOString().slice(0, 10);
      const label = new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric',
        month: 'short',
      }).format(d);

      const dayLeads = customers.filter((c) => c.createdAt.slice(0, 10) === isoDate);
      const dayQuotes = quotes.filter((q) => q.issueDate.slice(0, 10) === isoDate);
      const dayHanded = customers.filter(
        (c) =>
          c.stage === 'handed_to_odoo' &&
          (c.odooHandover?.handedOverAt ?? c.closedAt ?? '').slice(0, 10) === isoDate
      );

      points.push({
        isoDate,
        label,
        newLeadsCount: dayLeads.length,
        quotesCount: dayQuotes.length,
        handedToOdooCount: dayHanded.length,
      });
    }

    return points;
  },

  computeRepComparison(db: CRMDatabase, currentUser: User): RepComparisonRow[] {
    const customers = customerService.getAccessibleCustomers(db, currentUser);
    const nowMs = Date.now();
    const quoteSlaHours = db.slaConfig?.quoteFollowUpHours ?? 48;

    const visibleReps = db.users.filter((u) => {
      if (u.role !== 'SALES_REPRESENTATIVE' || !u.isActive) return false;
      if (currentUser.role === 'SUPER_ADMIN') return true;
      if (currentUser.role === 'SALES_MANAGER') return u.teamId === currentUser.teamId;
      return u.id === currentUser.id;
    });

    return visibleReps
      .map((rep) => {
        const repCustomers = customers.filter((c) => c.assignedRepId === rep.id);
        const repActive = repCustomers.filter(
          (c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost'
        );
        const repCustIds = new Set(repCustomers.map((c) => c.id));
        const repActiveIds = new Set(repActive.map((c) => c.id));

        const uncontactedCount = repActive.filter((c) => !c.firstContactedAt).length;

        const repQuotes = db.quotes.filter(
          (q) => repCustIds.has(q.customerId) && q.status !== 'cancelled'
        );
        const delayedQuotesCount = repQuotes.filter(
          (q) =>
            repActiveIds.has(q.customerId) &&
            (q.status === 'issued' || q.status === 'viewed') &&
            !q.clientRespondedAt &&
            (nowMs - new Date(q.issueDate).getTime()) / 3600000 >= quoteSlaHours
        ).length;

        const handedToOdooCount = repCustomers.filter(
          (c) => c.stage === 'handed_to_odoo'
        ).length;

        const conversionRate =
          repCustomers.length > 0
            ? Math.round((handedToOdooCount / repCustomers.length) * 1000) / 10
            : null;

        const respHours = repCustomers
          .filter((c) => c.firstContactedAt)
          .map((c) =>
            Math.max(
              0.05,
              (new Date(c.firstContactedAt!).getTime() - new Date(c.createdAt).getTime()) /
                3600000
            )
          );
        const avgResponseHours =
          respHours.length > 0
            ? Math.round((respHours.reduce((s, v) => s + v, 0) / respHours.length) * 10) / 10
            : null;

        return {
          repId: rep.id,
          repName: rep.fullName,
          totalLeads: repCustomers.length,
          activeLeadsCount: repActive.length,
          uncontactedCount,
          quotesCount: repQuotes.length,
          delayedQuotesCount,
          handedToOdooCount,
          conversionRate,
          avgResponseHours,
        };
      })
      .sort((a, b) => b.handedToOdooCount - a.handedToOdooCount || b.activeLeadsCount - a.activeLeadsCount);
  },

  /**
   * Builds the lead-stage SALES ACTION REQUIRED intervention feed (strictly excluding Odoo-handed & post-contract items).
   */
  computeSalesActionRequired(
    db: CRMDatabase,
    currentUser: User
  ): SalesActionRequiredItem[] {
    const items: SalesActionRequiredItem[] = [];
    const nowMs = Date.now();
    const customers = customerService.getAccessibleCustomers(db, currentUser);
    const activeLeads = customers.filter(
      (c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost'
    );
    const activeIds = new Set(activeLeads.map((c) => c.id));
    const userMap = new Map(db.users.map((u) => [u.id, u]));
    const customerMap = new Map(activeLeads.map((c) => [c.id, c]));
    const repStats = this.computeRepComparison(db, currentUser);

    // 1. Rep has new uncontacted leads
    activeLeads
      .filter((c) => !c.firstContactedAt)
      .slice(0, 4)
      .forEach((c) => {
        const rep = c.assignedRepId ? userMap.get(c.assignedRepId) : null;
        const hrsAgo = Math.max(1, Math.round((nowMs - new Date(c.createdAt).getTime()) / 3600000));
        items.push({
          id: `act-uncontacted-${c.id}`,
          issueType: 'rep_uncontacted_leads',
          responsibleName: rep ? rep.fullName : 'غير مسند (صندوق العملاء)',
          responsibleUserId: rep?.id,
          customerId: c.id,
          customerName: `${c.companyName} (${c.fullName})`,
          problem: `عميل محتمل جديد بدون تواصل منذ ${hrsAgo} ساعة`,
          severity: hrsAgo >= 12 || c.priority === 'high' ? 'critical' : 'high',
          suggestedAction: rep
            ? 'اتصال فوري أو إعادة إسناد العميل'
            : 'إسناد فوري لأقرب مندوب في المنطقة',
          targetSection: 'lead_inbox',
        });
      });

    // 2. Rep has quotes without follow-up (> 48h or expiring) for active leads
    db.quotes
      .filter((q) => activeIds.has(q.customerId))
      .filter(
        (q) =>
          (q.status === 'issued' || q.status === 'viewed') &&
          !q.clientRespondedAt &&
          ((nowMs - new Date(q.issueDate).getTime()) / 3600000 >=
            (db.slaConfig?.quoteFollowUpHours ?? 48) ||
            quoteService.isExpiringSoon(q))
      )
      .forEach((q) => {
        const c = customerMap.get(q.customerId);
        const rep = userMap.get(q.repId);
        const hrs = Math.round((nowMs - new Date(q.issueDate).getTime()) / 3600000);
        items.push({
          id: `act-quote-${q.id}`,
          issueType: 'rep_unfollowed_quotes',
          responsibleName: rep?.fullName ?? 'غير محدد',
          responsibleUserId: rep?.id,
          customerId: q.customerId,
          customerName: c ? `${c.companyName} (${q.quoteNumber})` : q.quoteNumber,
          problem: `طلب عرض سعر بدون متابعة منذ ${hrs} ساعة (صالح حتى ${q.validUntil})`,
          severity: hrs >= 72 ? 'critical' : 'high',
          suggestedAction: 'متابعة هاتفية مباشرة لحسم الملاحظات قبل انتهاء الصلاحية',
          targetSection: 'quotes',
        });
      });

    // 3. High-priority active opportunities stalled in quote/negotiation
    activeLeads
      .filter((c) => {
        if (c.stage !== 'negotiation' && c.stage !== 'quote') return false;
        if (c.priority !== 'high') return false;
        const lastTouch = c.lastContactAt ?? c.createdAt;
        const daysSince = (nowMs - new Date(lastTouch).getTime()) / 86400000;
        return daysSince >= 4;
      })
      .forEach((c) => {
        const rep = c.assignedRepId ? userMap.get(c.assignedRepId) : null;
        const daysSince = Math.floor(
          (nowMs - new Date(c.lastContactAt ?? c.createdAt).getTime()) / 86400000
        );
        items.push({
          id: `act-atrisk-${c.id}`,
          issueType: 'high_value_at_risk',
          responsibleName: rep?.fullName ?? 'غير مسند',
          responsibleUserId: rep?.id,
          customerId: c.id,
          customerName: `${c.companyName} (${c.fullName})`,
          problem: `فرصة ذات أولوية عالية في «${PIPELINE_STAGE_META[c.stage].label}» متوقفة منذ ${daysSince} أيام`,
          severity: 'critical',
          suggestedAction: 'مكالمة حسم مشتركة لإغلاق التعاقد والتحويل إلى Odoo',
          targetSection: 'pipeline',
        });
      });

    // 4. Rep has low lead-to-Odoo conversion rate (< 20% with >= 4 leads)
    repStats
      .filter((r) => r.totalLeads >= 4 && (r.conversionRate ?? 0) < 20)
      .forEach((r) => {
        items.push({
          id: `act-lowconv-${r.repId}`,
          issueType: 'rep_low_conversion',
          responsibleName: r.repName,
          responsibleUserId: r.repId,
          customerName: `محفظة المندوب (${r.activeLeadsCount} عميل محتمل نشط)`,
          problem: `نسبة تحويل إلى Odoo منخفضة (${r.conversionRate ?? 0}%) مع ${r.delayedQuotesCount} عرض متأخر`,
          severity: (r.conversionRate ?? 0) < 10 ? 'critical' : 'medium',
          suggestedAction: 'جلسة توجيه بيعي ومراجعة الفرص المتوقفة في التفاوض',
          targetSection: 'reports',
        });
      });

    // 5. Stalled active leads with no contact >= 14 days
    activeLeads
      .filter((c) => {
        const lastTouch = c.lastContactAt ?? c.createdAt;
        const daysSince = (nowMs - new Date(lastTouch).getTime()) / 86400000;
        return daysSince >= 14;
      })
      .slice(0, 3)
      .forEach((c) => {
        const rep = c.assignedRepId ? userMap.get(c.assignedRepId) : null;
        const daysSince = Math.floor(
          (nowMs - new Date(c.lastContactAt ?? c.createdAt).getTime()) / 86400000
        );
        items.push({
          id: `act-stalled-${c.id}`,
          issueType: 'stalled_lead',
          responsibleName: rep?.fullName ?? 'غير مسند',
          responsibleUserId: rep?.id,
          customerId: c.id,
          customerName: `${c.companyName} (${c.fullName})`,
          problem: `عميل محتمل بدون أي متابعة مسجلة منذ ${daysSince} يوماً`,
          severity: c.priority === 'high' ? 'high' : 'medium',
          suggestedAction: 'مكالمة إعادة تنشيط أو تحديث حالة العميل في المسار',
          targetSection: 'customers',
        });
      });

    const severityRank = { critical: 0, high: 1, medium: 2 };
    return items.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  },
};
