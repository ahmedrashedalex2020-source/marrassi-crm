import {
  Activity,
  CRMDatabase,
  Customer,
  LeadScoreBreakdown,
  LeadScoreDimension,
  LeadScoreProfile,
  LeadScoreTier,
  User,
} from '../types/models';
import { customerService } from './customerService';
import { storageService } from './storageService';

export const LEAD_SCORE_TIER_META: Record<
  LeadScoreTier,
  {
    label: string;
    shortLabel: string;
    rangeLabel: string;
    textClass: string;
    bgClass: string;
    barClass: string;
  }
> = {
  hot: {
    label: 'Hot — عميل ساخن',
    shortLabel: 'Hot',
    rangeLabel: '80 – 100',
    textClass: 'text-brand',
    bgClass: 'bg-brand-soft',
    barClass: 'bg-brand',
  },
  warm: {
    label: 'Warm — عميل دافئ',
    shortLabel: 'Warm',
    rangeLabel: '60 – 79',
    textClass: 'text-status-warn-text',
    bgClass: 'bg-status-warn-bg',
    barClass: 'bg-status-warn-text',
  },
  nurture: {
    label: 'Nurture — يحتاج متابعة وتأهيل',
    shortLabel: 'Nurture',
    rangeLabel: '40 – 59',
    textClass: 'text-ink',
    bgClass: 'bg-elevated',
    barClass: 'bg-ink-secondary',
  },
  low: {
    label: 'Low Priority — أولوية منخفضة',
    shortLabel: 'Low Priority',
    rangeLabel: 'أقل من 40',
    textClass: 'text-ink-muted',
    bgClass: 'bg-elevated',
    barClass: 'bg-ink-muted',
  },
};

export interface RankedLeadRow {
  customer: Customer;
  profile?: LeadScoreProfile;
  breakdown: LeadScoreBreakdown;
  repName: string;
  quotesCount: number;
  visitsCount: number;
  activitiesCount: number;
}

function classifyTier(score: number): LeadScoreTier {
  if (score >= 80) return 'hot';
  if (score >= 60) return 'warm';
  if (score >= 40) return 'nurture';
  return 'low';
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * LeadScoringService — 100-Point Explainable B2B Lead Scoring Engine.
 * Strictly grounded in recorded CRM facts (activities, quotes, visits, quantities, timelines,
 * and rep-verified qualification signals). Never uses expected order value alone to determine
 * seriousness, never fabricates facts, and never exposes published product prices.
 */
export const leadScoringService = {
  evaluateCustomer(db: CRMDatabase, customer: Customer): LeadScoreBreakdown {
    const profile = db.leadScoreProfiles.find((p) => p.customerId === customer.id);
    const customerQuotes = db.quotes.filter((q) => q.customerId === customer.id);
    const customerOrders = db.orders.filter(
      (o) => o.customerId === customer.id && o.status !== 'cancelled'
    );
    const customerVisits = db.fieldVisits.filter(
      (v) => v.customerId === customer.id && v.status !== 'cancelled'
    );
    const customerActivities = db.activities.filter(
      (a) => a.customerId === customer.id && a.type !== 'created' && a.type !== 'assigned'
    );

    const nowMs = Date.now();
    const summaryReasons: string[] = [];

    // ------------------------------------------------------------------
    // 1. جدية الشراء (Purchase Seriousness — Max 25 pts)
    // Never derived from monetary budget alone.
    // ------------------------------------------------------------------
    let seriousnessScore = 0;
    const seriousnessReasons: string[] = [];

    if (customer.stage === 'lost') {
      seriousnessScore = 2;
      seriousnessReasons.push('الفرصة مسجلة كـ «خسارة» حالياً');
    } else {
      if (profile?.hasActiveProject) {
        seriousnessScore += 8;
        seriousnessReasons.push('لديه مشروع قائم ومؤكد');
        summaryReasons.push('لديه مشروع قائم');
      } else if (
        customer.customerType === 'contractor' ||
        customer.customerType === 'developer'
      ) {
        seriousnessScore += 5;
        seriousnessReasons.push('طبيعة النشاط (مقاولات / تطوير عقاري) تشير لاحتياج فعلي');
      }

      if (profile?.seriousnessLevel === 'confirmed') {
        seriousnessScore += 9;
        seriousnessReasons.push('تأكيد مباشر من المندوب بجدية الشراء المرتفعة');
      } else if (profile?.seriousnessLevel === 'high') {
        seriousnessScore += 6;
        seriousnessReasons.push('جدية شراء عالية مرصودة أثناء التأهيل');
      } else if (profile?.seriousnessLevel === 'moderate') {
        seriousnessScore += 3;
        seriousnessReasons.push('جدية متوسطة وتحتاج استكمال التأهيل');
      }

      if (customerQuotes.length > 0) {
        seriousnessScore += 6;
        seriousnessReasons.push(`طلب عرض سعر مسجّل (${customerQuotes.length})`);
        summaryReasons.push('طلب عرض سعر');
      } else if (customer.stage === 'negotiation' || customer.stage === 'quote') {
        seriousnessScore += 5;
        seriousnessReasons.push('وصل لمرحلة طلب عرض السعر أو التفاوض');
      }

      if (customerOrders.length > 0) {
        seriousnessScore += 5;
        seriousnessReasons.push(`لديه سجل أوامر توريد مؤكدة (${customerOrders.length})`);
        summaryReasons.push('لديه أوامر توريد سابقة');
      } else if (
        customerVisits.some(
          (v) => v.outcome === 'confirmed_opportunity' || v.outcome === 'quote_requested'
        )
      ) {
        seriousnessScore += 4;
        seriousnessReasons.push('زيارة ميدانية أثبتت فرصة بيع مؤكدة أو طلب عرض سعر');
      }

      if (seriousnessReasons.length === 0) {
        seriousnessScore = 5;
        seriousnessReasons.push('لا تزال جدية الشراء بحاجة لتأكيد عبر مكالمة التأهيل الأولى');
      }
    }
    seriousnessScore = clamp(seriousnessScore, 0, 25);

    // ------------------------------------------------------------------
    // 2. وضوح الكمية والاحتياج (Quantity & Need Clarity — Max 20 pts)
    // ------------------------------------------------------------------
    let quantityScore = 0;
    const quantityReasons: string[] = [];

    if (customer.requestedProducts.length > 0) {
      quantityScore += 7;
      quantityReasons.push(`تم تحديد ${customer.requestedProducts.length} صنف أسمنتي مطلوب`);
    } else {
      quantityReasons.push('لم تُحدد الأصناف الأسمنتية المطلوبة بعد');
    }

    if (customer.estimatedQuantity > 0 && customer.estimatedUnit) {
      quantityScore += 7;
      const qtyText = `يحتاج كمية محددة (${customer.estimatedQuantity.toLocaleString('en-US')} ${customer.estimatedUnit})`;
      quantityReasons.push(qtyText);
      summaryReasons.push(qtyText);
    } else {
      quantityReasons.push('الكمية المطلوبة غير مسجلة بعد');
    }

    if (profile?.quantityClarity === 'exact') {
      quantityScore += 6;
      quantityReasons.push('المواصفات والمقاسات والكميات محددة بدقة من العميل');
    } else if (profile?.quantityClarity === 'estimated') {
      quantityScore += 3;
      quantityReasons.push('الكمية تقديرية وتحتاج حصر نهائي من الموقع');
    } else if (customer.address && customer.region) {
      quantityScore += 2;
      quantityReasons.push(`منطقة التوريد واضحة (${customer.region})`);
    }
    quantityScore = clamp(quantityScore, 0, 20);

    // ------------------------------------------------------------------
    // 3. توقيت الشراء (Purchase Timing — Max 15 pts)
    // ------------------------------------------------------------------
    let timingScore = 0;
    const timingReasons: string[] = [];

    if (profile?.purchaseTimeline === 'within_week') {
      timingScore = 15;
      timingReasons.push('يريد الشراء والتوريد خلال أسبوع');
      summaryReasons.push('يريد الشراء خلال أسبوع');
    } else if (profile?.purchaseTimeline === 'within_month') {
      timingScore = 11;
      timingReasons.push('توقيت الشراء المستهدف خلال شهر');
      summaryReasons.push('يخطط للشراء خلال شهر');
    } else if (profile?.purchaseTimeline === 'within_quarter') {
      timingScore = 7;
      timingReasons.push('توقيت الشراء خلال الربع القادم (1–3 أشهر)');
    } else if (profile?.purchaseTimeline === 'flexible') {
      timingScore = 4;
      timingReasons.push('توقيت الشراء مرن وغير عاجل حالياً');
    } else if (customer.expectedPurchaseDate) {
      const daysUntil = Math.ceil(
        (new Date(customer.expectedPurchaseDate).getTime() - nowMs) / 86400000
      );
      if (daysUntil <= 7) {
        timingScore = 15;
        timingReasons.push(`موعد الشراء المتوقع قريب جداً (${customer.expectedPurchaseDate})`);
        summaryReasons.push('يريد الشراء خلال أسبوع');
      } else if (daysUntil <= 30) {
        timingScore = 11;
        timingReasons.push(`موعد الشراء المتوقع خلال 30 يوماً (${customer.expectedPurchaseDate})`);
        summaryReasons.push('موعد الشراء خلال شهر');
      } else if (daysUntil <= 90) {
        timingScore = 7;
        timingReasons.push(`موعد الشراء المتوقع خلال 3 أشهر (${customer.expectedPurchaseDate})`);
      } else {
        timingScore = 4;
        timingReasons.push(`موعد الشراء المتوقع بعيد (${customer.expectedPurchaseDate})`);
      }
    } else {
      timingScore = 3;
      timingReasons.push('لم يُسجّل تاريخ متوقع للشراء بعد');
    }
    timingScore = clamp(timingScore, 0, 15);

    // ------------------------------------------------------------------
    // 4. التفاعل مع المندوب (Rep Engagement — Max 15 pts)
    // ------------------------------------------------------------------
    let engagementScore = 0;
    const engagementReasons: string[] = [];

    if (profile?.engagementLevel === 'responsive') {
      engagementScore += 8;
      engagementReasons.push('تفاعل سريع وإيجابي مع المندوب');
      summaryReasons.push('متفاعل مع المندوب');
    } else if (profile?.engagementLevel === 'moderate') {
      engagementScore += 5;
      engagementReasons.push('تفاعل متوسط مع المندوب');
    } else if (profile?.engagementLevel === 'slow') {
      engagementScore += 2;
      engagementReasons.push('استجابة بطيئة ويحتاج متابعة منظمة');
    } else if (profile?.engagementLevel === 'no_reply') {
      engagementScore += 0;
      engagementReasons.push('لم يرد على محاولات التواصل الأخيرة');
    }

    if (customerActivities.length >= 3) {
      engagementScore += 5;
      engagementReasons.push(`تم تسجيل ${customerActivities.length} تفاعلات موثقة في السجل`);
    } else if (customerActivities.length >= 1) {
      engagementScore += 3;
      engagementReasons.push(`تم تسجيل ${customerActivities.length} تفاعل مع العميل`);
    } else {
      engagementReasons.push('لم يتم تسجيل أي مكالمة أو زيارة موثقة بعد');
    }

    if (customer.lastContactAt) {
      const daysSinceLast = Math.floor(
        (nowMs - new Date(customer.lastContactAt).getTime()) / 86400000
      );
      if (daysSinceLast <= 5) {
        engagementScore += 3;
        engagementReasons.push('آخر تواصل حديث خلال آخر 5 أيام');
      } else if (daysSinceLast <= 14) {
        engagementScore += 1;
        engagementReasons.push(`آخر تواصل منذ ${daysSinceLast} يوماً`);
      }
    }
    engagementScore = clamp(engagementScore, 0, 15);

    // ------------------------------------------------------------------
    // 5. حجم الفرصة التجارية (Commercial Opportunity Scale — Max 15 pts)
    // Strictly volume/segment/breadth-based — ZERO prices displayed or required.
    // ------------------------------------------------------------------
    let opportunityScore = 0;
    const opportunityReasons: string[] = [];

    if (profile?.opportunityScale === 'strategic') {
      opportunityScore = 15;
      opportunityReasons.push('فرصة تجارية استراتيجية (مشروع كبير متعدد الدفعات)');
      summaryReasons.push('حجم فرصة تجارية استراتيجية');
    } else if (profile?.opportunityScale === 'large') {
      opportunityScore = 12;
      opportunityReasons.push('فرصة تجارية كبيرة بناءً على الكميات ونطاق المشروع');
      summaryReasons.push('حجم فرصة تجارية كبيرة');
    } else if (profile?.opportunityScale === 'medium') {
      opportunityScore = 8;
      opportunityReasons.push('فرصة تجارية متوسطة الحجم');
    } else if (profile?.opportunityScale === 'small') {
      opportunityScore = 5;
      opportunityReasons.push('فرصة تجارية محدودة الحجم حالياً');
    } else {
      // Grounded purely on segment + quantity + product breadth (not monetary price)
      if (customer.customerType === 'developer' || customer.customerType === 'distributor') {
        opportunityScore += 6;
        opportunityReasons.push('فئة العميل (مطور عقاري / موزع) ذات قابلية توريد متكررة');
      } else if (customer.customerType === 'contractor' || customer.customerType === 'trader') {
        opportunityScore += 4;
        opportunityReasons.push('فئة العميل (مقاول / تاجر مواد بناء) تدعم طلبيات منتظمة');
      } else {
        opportunityScore += 2;
      }

      if (customer.estimatedQuantity >= 50) {
        opportunityScore += 6;
        opportunityReasons.push('كمية توريد مطلوبة مرتفعة مقارنة بمتوسط الطلبيات');
      } else if (customer.estimatedQuantity >= 20) {
        opportunityScore += 4;
        opportunityReasons.push('كمية توريد متوسطة قابلة للتكرار');
      } else if (customer.estimatedQuantity > 0) {
        opportunityScore += 2;
      }

      if (customer.requestedProducts.length >= 2) {
        opportunityScore += 3;
        opportunityReasons.push(`احتياج متعدد الأصناف (${customer.requestedProducts.length} خطوط منتجات)`);
      }
    }
    opportunityScore = clamp(opportunityScore, 0, 15);

    // ------------------------------------------------------------------
    // 6. جاهزية اتخاذ القرار (Decision Readiness — Max 10 pts)
    // ------------------------------------------------------------------
    let decisionScore = 0;
    const decisionReasons: string[] = [];

    if (profile?.decisionMakerRole === 'decision_maker') {
      decisionScore = 10;
      decisionReasons.push('التواصل المباشر مع صاحب قرار الشراء');
      summaryReasons.push('صاحب قرار الشراء');
    } else if (profile?.decisionMakerRole === 'influencer') {
      decisionScore = 6;
      decisionReasons.push('الشخص المقابل مؤثر فني/استشاري يرفع التوصية للإدارة');
    } else if (profile?.decisionMakerRole === 'researcher') {
      decisionScore = 3;
      decisionReasons.push('جهة التواصل تجمع بيانات أولية وليست صاحبة القرار النهائي');
    } else {
      // Infer cautiously from stage/orders without inventing roles
      if (customer.stage === 'negotiation' || customerVisits.length > 0) {
        decisionScore = 7;
        decisionReasons.push('مرحلة التفاوض أو الزيارات الميدانية تشير لقرب اعتماد القرار (يُفضل تأكيد صاحب القرار)');
      } else {
        decisionScore = 3;
        decisionReasons.push('لم يتم توثيق دور صاحب قرار الشراء بعد');
      }
    }
    decisionScore = clamp(decisionScore, 0, 10);

    const dimensions: LeadScoreDimension[] = [
      {
        key: 'purchaseSeriousness',
        label: 'جدية الشراء',
        score: seriousnessScore,
        maxScore: 25,
        reasons: seriousnessReasons,
      },
      {
        key: 'quantityAndNeedClarity',
        label: 'وضوح الكمية والاحتياج',
        score: quantityScore,
        maxScore: 20,
        reasons: quantityReasons,
      },
      {
        key: 'purchaseTiming',
        label: 'توقيت الشراء',
        score: timingScore,
        maxScore: 15,
        reasons: timingReasons,
      },
      {
        key: 'repEngagement',
        label: 'التفاعل مع المندوب',
        score: engagementScore,
        maxScore: 15,
        reasons: engagementReasons,
      },
      {
        key: 'opportunitySize',
        label: 'حجم الفرصة التجارية',
        score: opportunityScore,
        maxScore: 15,
        reasons: opportunityReasons,
      },
      {
        key: 'decisionReadiness',
        label: 'جاهزية اتخاذ القرار',
        score: decisionScore,
        maxScore: 10,
        reasons: decisionReasons,
      },
    ];

    const totalScore = clamp(
      dimensions.reduce((sum, d) => sum + d.score, 0),
      0,
      100
    );
    const tier = classifyTier(totalScore);

    // Ensure at least 2 grounded summary reasons even for Low Priority / Nurture leads
    const finalSummary =
      summaryReasons.length > 0
        ? Array.from(new Set(summaryReasons)).slice(0, 6)
        : dimensions
            .flatMap((d) => d.reasons)
            .filter(Boolean)
            .slice(0, 3);

    return {
      customerId: customer.id,
      totalScore,
      tier,
      tierLabel: LEAD_SCORE_TIER_META[tier].label,
      dimensions,
      summaryReasons: finalSummary,
      hasManualProfile: Boolean(profile),
    };
  },

  getRankedCustomers(
    db: CRMDatabase,
    currentUser: User,
    filters?: {
      tier?: LeadScoreTier | 'all';
      repId?: string | 'all';
      search?: string;
      excludeLost?: boolean;
    }
  ): RankedLeadRow[] {
    const accessible = customerService.getAccessibleCustomers(db, currentUser);
    const repMap = new Map(db.users.map((u) => [u.id, u.fullName]));

    let rows: RankedLeadRow[] = accessible
      .filter((c) => c.stage !== 'handed_to_odoo')
      .filter((c) => (filters?.excludeLost ? c.stage !== 'lost' : true))
      .map((customer) => {
        const breakdown = this.evaluateCustomer(db, customer);
        const profile = db.leadScoreProfiles.find((p) => p.customerId === customer.id);
        return {
          customer,
          profile,
          breakdown,
          repName: customer.assignedRepId
            ? repMap.get(customer.assignedRepId) ?? 'غير محدد'
            : 'غير مسند',
          quotesCount: db.quotes.filter((q) => q.customerId === customer.id).length,
          visitsCount: db.fieldVisits.filter(
            (v) => v.customerId === customer.id && v.status !== 'cancelled'
          ).length,
          activitiesCount: db.activities.filter((a) => a.customerId === customer.id).length,
        };
      });

    if (filters?.tier && filters.tier !== 'all') {
      rows = rows.filter((r) => r.breakdown.tier === filters.tier);
    }
    if (filters?.repId && filters.repId !== 'all') {
      rows = rows.filter((r) => r.customer.assignedRepId === filters.repId);
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.customer.companyName.toLowerCase().includes(q) ||
          r.customer.fullName.toLowerCase().includes(q) ||
          r.customer.region.toLowerCase().includes(q) ||
          r.customer.primaryPhone.includes(q)
      );
    }

    return rows.sort((a, b) => b.breakdown.totalScore - a.breakdown.totalScore);
  },

  saveLeadScoreProfile(
    customerId: string,
    patch: Omit<LeadScoreProfile, 'customerId' | 'updatedAt' | 'updatedByUserId' | 'updatedByName' | 'isDemo'>,
    actor: User
  ): CRMDatabase {
    const now = new Date().toISOString();

    return storageService.updateDatabase((db) => {
      const exists = db.leadScoreProfiles.some((p) => p.customerId === customerId);
      const nextProfile: LeadScoreProfile = {
        customerId,
        ...patch,
        updatedAt: now,
        updatedByUserId: actor.id,
        updatedByName: actor.fullName,
        isDemo: true,
      };

      const nextProfiles = exists
        ? db.leadScoreProfiles.map((p) => (p.customerId === customerId ? nextProfile : p))
        : [nextProfile, ...db.leadScoreProfiles];

      const activity: Activity = {
        id: `ACT-SCR-${Date.now()}`,
        customerId,
        type: 'note',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `تحديث معطيات تقييم جودة العميل (Lead Scoring): ${
          patch.manualAdjustmentNotes?.trim() || 'تحديث بيانات التأهيل والجدية والقرار'
        }`,
        outcome: 'تم تحديث درجة الأولوية وفق المعطيات الجديدة',
        isDemo: true,
      };

      return {
        ...db,
        leadScoreProfiles: nextProfiles,
        activities: [activity, ...db.activities],
      };
    });
  },
};
