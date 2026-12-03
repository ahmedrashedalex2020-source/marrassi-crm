import {
  CRMDatabase,
  PerformanceRatingTier,
  PerformanceScoreWeights,
  User,
} from '../types/models';
import { getTodayISO } from '../utils/formatters';
import { storageService } from './storageService';
import { salesTargetService } from './salesTargetService';

export const DEFAULT_PERFORMANCE_WEIGHTS: PerformanceScoreWeights = {
  targetAchievement: 30,
  conversionToOdoo: 25,
  followUpCompliance: 20,
  firstResponseSpeed: 15,
  qualificationQuality: 10,
};

export const PERFORMANCE_WEIGHT_META: {
  key: keyof PerformanceScoreWeights;
  label: string;
  description: string;
}[] = [
  {
    key: 'targetAchievement',
    label: 'تحقيق مستهدف التعاقدات والنشاط',
    description: 'نسبة تحقيق مستهدفات الشهر (التعاقدات المسلّمة إلى Odoo وطلبات العروض والتواصل)',
  },
  {
    key: 'conversionToOdoo',
    label: 'معدل التحويل إلى Odoo',
    description: 'قدرة المندوب على تحويل العملاء المحتملين إلى تعاقد فعلي مُسلَّم إلى Odoo',
  },
  {
    key: 'followUpCompliance',
    label: 'الالتزام بالمتابعات',
    description: 'نسبة إغلاق مهام المتابعة المستحقة في موعدها المحدد دون تأخير',
  },
  {
    key: 'firstResponseSpeed',
    label: 'سرعة أول استجابة',
    description: 'متوسط زمن أول تواصل بعد وصول العميل المحتمل مقارنة بسياسة الـ SLA',
  },
  {
    key: 'qualificationQuality',
    label: 'جودة تأهيل العملاء',
    description: 'اكتمال بيانات العميل المؤهل والانتقال المنظم للمراحل وتحديث خطوات المتابعة',
  },
];

export const PERFORMANCE_TIER_META: Record<
  PerformanceRatingTier,
  {
    label: string;
    englishLabel: string;
    minScore: number;
    textColor: string;
    barColor: string;
  }
> = {
  excellent: {
    label: 'ممتاز',
    englishLabel: 'Excellent',
    minScore: 85,
    textColor: 'text-status-ok-text',
    barColor: 'bg-status-ok-text',
  },
  very_good: {
    label: 'جيد جداً',
    englishLabel: 'Very Good',
    minScore: 70,
    textColor: 'text-brand',
    barColor: 'bg-brand',
  },
  good: {
    label: 'جيد',
    englishLabel: 'Good',
    minScore: 55,
    textColor: 'text-status-warn-text',
    barColor: 'bg-status-warn-text',
  },
  needs_improvement: {
    label: 'يحتاج تطوير',
    englishLabel: 'Needs Improvement',
    minScore: 0,
    textColor: 'text-status-danger-text',
    barColor: 'bg-status-danger-text',
  },
};

export interface PerformanceScoreComponent {
  key: keyof PerformanceScoreWeights;
  label: string;
  weight: number;
  rawScore: number; // 0..100
  weightedPoints: number;
  detail: string;
}

export interface RepPerformanceEvaluation {
  rep: User;
  teamName: string;
  totalScore: number; // 0..100
  tier: PerformanceRatingTier;
  tierLabel: string;
  tierEnglishLabel: string;
  // Core lead-stage counts & rates (strictly zero prices / zero repeat purchase / zero collections)
  assignedLeadsCount: number;
  contactedLeadsCount: number;
  qualifiedLeadsCount: number;
  callsCount: number;
  visitsCount: number;
  quoteRequestsCount: number;
  handedToOdooCount: number;
  conversionRate: number | null;
  followUpComplianceRate: number | null;
  avgFirstResponseHours: number | null;
  qualificationQualityRate: number | null;
  targetOdooCount: number | null;
  achievedOdooCount: number;
  targetAchievementPercent: number | null;
  // Fairness & sample guardrails
  tenureDays: number;
  hasSufficientSample: boolean;
  sampleStatusLabel: string;
  fairnessNotice: string;
  // Explainability
  components: PerformanceScoreComponent[];
  reasons: string[];
  recommendations: string[];
}

const MIN_LEADS_FOR_FINAL_RATING = 5;
const MIN_TENURE_DAYS_FOR_FINAL_RATING = 14;

function resolveTier(score: number): PerformanceRatingTier {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'very_good';
  if (score >= 55) return 'good';
  return 'needs_improvement';
}

function scoreFirstResponse(avgHours: number | null): number {
  if (avgHours === null) return 45;
  if (avgHours <= 0.5) return 100;
  if (avgHours <= 1.5) return 90;
  if (avgHours <= 3) return 78;
  if (avgHours <= 6) return 62;
  if (avgHours <= 12) return 45;
  return 25;
}

function scoreConversion(rate: number | null, targetRate: number): number {
  if (rate === null) return 40;
  const benchmark = Math.max(15, targetRate);
  return Math.min(100, Math.round((rate / benchmark) * 100));
}

export const performanceService = {
  getWeights(db: CRMDatabase): PerformanceScoreWeights {
    const w = db.performanceWeights;
    if (!w) return DEFAULT_PERFORMANCE_WEIGHTS;
    const sum =
      w.targetAchievement +
      w.conversionToOdoo +
      w.followUpCompliance +
      w.firstResponseSpeed +
      w.qualificationQuality;
    return Math.round(sum) === 100 ? w : DEFAULT_PERFORMANCE_WEIGHTS;
  },

  updateWeights(
    weights: PerformanceScoreWeights,
    actor: User
  ): { ok: boolean; error?: string; db?: CRMDatabase } {
    if (actor.role !== 'SUPER_ADMIN') {
      return { ok: false, error: 'تعديل أوزان التقييم متاح للسوبر أدمن فقط.' };
    }
    const vals = Object.values(weights);
    if (vals.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) {
      return { ok: false, error: 'يجب أن تكون كل الأوزان أرقاماً صحيحة بين 0 و 100.' };
    }
    const total = Math.round(vals.reduce((s, v) => s + v, 0));
    if (total !== 100) {
      return {
        ok: false,
        error: `يجب أن يكون مجموع الأوزان 100% بالضبط (المجموع الحالي: ${total}%).`,
      };
    }

    const cleaned: PerformanceScoreWeights = {
      targetAchievement: Math.round(weights.targetAchievement),
      conversionToOdoo: Math.round(weights.conversionToOdoo),
      followUpCompliance: Math.round(weights.followUpCompliance),
      firstResponseSpeed: Math.round(weights.firstResponseSpeed),
      qualificationQuality: Math.round(weights.qualificationQuality),
    };

    const nextDb = storageService.updateDatabase((db) => ({
      ...db,
      performanceWeights: cleaned,
    }));
    return { ok: true, db: nextDb };
  },

  resetWeights(actor: User): { ok: boolean; error?: string; db?: CRMDatabase } {
    return this.updateWeights(DEFAULT_PERFORMANCE_WEIGHTS, actor);
  },

  evaluateReps(
    db: CRMDatabase,
    currentUser: User,
    monthKey = salesTargetService.getCurrentMonthKey()
  ): RepPerformanceEvaluation[] {
    const weights = this.getWeights(db);
    const today = getTodayISO();
    const nowMs = Date.now();
    const teamMap = new Map(db.teams.map((t) => [t.id, t.name]));

    const accessibleReps = db.users.filter((u) => {
      if (u.role !== 'SALES_REPRESENTATIVE') return false;
      if (currentUser.role === 'SUPER_ADMIN') return true;
      if (currentUser.role === 'SALES_MANAGER') return u.teamId === currentUser.teamId;
      return u.id === currentUser.id;
    });

    const evaluations = accessibleReps.map((rep) => {
      const repCustomers = db.customers.filter((c) => c.assignedRepId === rep.id);
      const repCustomerIds = new Set(repCustomers.map((c) => c.id));

      // Deduplicated customer metrics
      const assignedLeadsCount = repCustomerIds.size;
      const contactedLeadsCount = new Set(
        repCustomers.filter((c) => Boolean(c.firstContactedAt)).map((c) => c.id)
      ).size;
      const qualifiedLeadsCount = new Set(
        repCustomers
          .filter((c) =>
            ['qualification', 'quote', 'negotiation', 'handed_to_odoo'].includes(c.stage)
          )
          .map((c) => c.id)
      ).size;
      const handedToOdooCount = new Set(
        repCustomers.filter((c) => c.stage === 'handed_to_odoo').map((c) => c.id)
      ).size;

      const callsCount = db.activities.filter(
        (a) =>
          a.type === 'call' &&
          (a.userId === rep.id || repCustomerIds.has(a.customerId))
      ).length;

      const fieldVisitsCount = db.fieldVisits.filter(
        (v) => v.status === 'completed' && v.repId === rep.id
      ).length;
      const visitActivityKeys = new Set(
        db.activities
          .filter((a) => a.type === 'visit' && a.userId === rep.id)
          .map((a) => `${a.customerId}:${a.timestamp.slice(0, 10)}`)
      );
      const visitsCount = Math.max(fieldVisitsCount, visitActivityKeys.size);

      const quoteRequestsCount = db.quotes.filter(
        (q) =>
          q.status !== 'draft' &&
          q.status !== 'cancelled' &&
          (q.repId === rep.id || repCustomerIds.has(q.customerId))
      ).length;

      const conversionRate =
        assignedLeadsCount > 0 ? (handedToOdooCount / assignedLeadsCount) * 100 : null;

      // Average first response time (hours)
      const contactedWithTimes = repCustomers.filter((c) => Boolean(c.firstContactedAt));
      const avgFirstResponseHours =
        contactedWithTimes.length > 0
          ? Math.round(
              (contactedWithTimes.reduce((sum, c) => {
                const hrs =
                  (new Date(c.firstContactedAt!).getTime() - new Date(c.createdAt).getTime()) /
                  3600000;
                return sum + Math.max(0, hrs);
              }, 0) /
                contactedWithTimes.length) *
                10
            ) / 10
          : null;

      // Follow-up compliance (due tasks up to today only)
      const dueTasks = db.tasks.filter(
        (t) =>
          t.assignedUserId === rep.id &&
          t.status !== 'cancelled' &&
          t.dueDate <= today
      );
      const completedOnTime = dueTasks.filter(
        (t) =>
          t.status === 'completed' &&
          Boolean(t.closedAt) &&
          t.closedAt!.slice(0, 10) <= t.dueDate
      );
      const followUpComplianceRate =
        dueTasks.length > 0 ? (completedOnTime.length / dueTasks.length) * 100 : null;

      // Qualification quality: contacted leads with clear product + quantity + stage progression or follow-up date
      const qualificationQualityRate =
        assignedLeadsCount > 0
          ? (repCustomers.filter((c) => {
              const hasNeed = c.requestedProducts.length > 0 && c.estimatedQuantity > 0;
              const progressed = c.stage !== 'new';
              const hasPlan =
                c.stage === 'handed_to_odoo' ||
                c.stage === 'lost' ||
                Boolean(c.nextFollowUpAt);
              return hasNeed && progressed && hasPlan;
            }).length /
              assignedLeadsCount) *
            100
          : null;

      // Monthly target progress for this rep
      const repTarget = db.salesTargets.find(
        (t) => t.monthKey === monthKey && t.scope === 'rep' && t.ownerId === rep.id
      );
      const targetEval = repTarget
        ? salesTargetService.evaluateTarget(db, repTarget)
        : null;
      const targetAchievementPercent = targetEval ? targetEval.overallPercent : null;
      const targetOdooCount = repTarget ? repTarget.targetOrdersCount : null;
      const achievedOdooInMonth =
        targetEval?.metrics.find((m) => m.key === 'handedToOdoo')?.achieved ??
        handedToOdooCount;

      // Component raw scores (0..100)
      const targetRaw =
        targetAchievementPercent !== null
          ? Math.min(100, targetAchievementPercent)
          : Math.min(100, Math.round((handedToOdooCount / Math.max(1, assignedLeadsCount)) * 220));
      const conversionRaw = scoreConversion(
        conversionRate,
        repTarget?.targetConversionRate ?? 35
      );
      const complianceRaw =
        followUpComplianceRate !== null ? Math.round(followUpComplianceRate) : 60;
      const speedRaw = scoreFirstResponse(avgFirstResponseHours);
      const qualRaw =
        qualificationQualityRate !== null ? Math.round(qualificationQualityRate) : 50;

      const components: PerformanceScoreComponent[] = [
        {
          key: 'targetAchievement',
          label: 'تحقيق المستهدف الشهري',
          weight: weights.targetAchievement,
          rawScore: targetRaw,
          weightedPoints: Math.round((targetRaw * weights.targetAchievement) / 100),
          detail:
            targetAchievementPercent !== null
              ? `إنجاز ${targetAchievementPercent}% (${achievedOdooInMonth} من ${targetOdooCount} تعاقد Odoo)`
              : 'لا يوجد مستهدف شهري محدد لهذا الشهر',
        },
        {
          key: 'conversionToOdoo',
          label: 'التحويل إلى Odoo',
          weight: weights.conversionToOdoo,
          rawScore: conversionRaw,
          weightedPoints: Math.round((conversionRaw * weights.conversionToOdoo) / 100),
          detail:
            conversionRate !== null
              ? `${conversionRate.toFixed(1)}% (${handedToOdooCount} تعاقد من ${assignedLeadsCount} عميل)`
              : 'لا توجد فرص كافية لحساب التحويل',
        },
        {
          key: 'followUpCompliance',
          label: 'الالتزام بالمتابعات',
          weight: weights.followUpCompliance,
          rawScore: complianceRaw,
          weightedPoints: Math.round((complianceRaw * weights.followUpCompliance) / 100),
          detail:
            followUpComplianceRate !== null
              ? `${followUpComplianceRate.toFixed(0)}% (${completedOnTime.length} من ${dueTasks.length} مهمة مستحقة)`
              : 'لا توجد مهام مستحقة مقيمة بعد',
        },
        {
          key: 'firstResponseSpeed',
          label: 'سرعة أول استجابة',
          weight: weights.firstResponseSpeed,
          rawScore: speedRaw,
          weightedPoints: Math.round((speedRaw * weights.firstResponseSpeed) / 100),
          detail:
            avgFirstResponseHours !== null
              ? `متوسط ${avgFirstResponseHours} ساعة لأول رد`
              : 'لم يُسجَّل زمن أول استجابة بعد',
        },
        {
          key: 'qualificationQuality',
          label: 'جودة تأهيل العملاء',
          weight: weights.qualificationQuality,
          rawScore: qualRaw,
          weightedPoints: Math.round((qualRaw * weights.qualificationQuality) / 100),
          detail:
            qualificationQualityRate !== null
              ? `${qualificationQualityRate.toFixed(0)}% من السجلات مؤهلة ببيانات وخطة متابعة`
              : 'بانتظار استكمال بيانات العملاء',
        },
      ];

      const totalScore = Math.min(
        100,
        Math.round(
          components.reduce((sum, c) => sum + (c.rawScore * c.weight) / 100, 0)
        )
      );
      const tier = resolveTier(totalScore);
      const tierMeta = PERFORMANCE_TIER_META[tier];

      // Tenure & statistical fairness guardrails
      const tenureDays = rep.joinedAt
        ? Math.max(1, Math.floor((nowMs - new Date(rep.joinedAt).getTime()) / 86400000))
        : 60;
      const hasSufficientSample =
        assignedLeadsCount >= MIN_LEADS_FOR_FINAL_RATING &&
        tenureDays >= MIN_TENURE_DAYS_FOR_FINAL_RATING;

      const sampleStatusLabel = hasSufficientSample
        ? 'تقييم معتمد'
        : 'عينة قيد التكوين (تقييم مبدئي)';

      const fairnessNotice = !hasSufficientSample
        ? tenureDays < MIN_TENURE_DAYS_FOR_FINAL_RATING
          ? `مندوب منضم حديثاً (${tenureDays} يوم عمل · ${assignedLeadsCount} عميل مسند) — يُعرض التقييم استرشادياً فقط حتى إتمام ${MIN_TENURE_DAYS_FOR_FINAL_RATING} يوماً ولا يُقارن نهائياً بمندوب بقاعدة أكبر.`
          : `حجم الفرص المسندة (${assignedLeadsCount} عميل) أقل من الحد الأدنى الإحصائي (${MIN_LEADS_FOR_FINAL_RATING} عملاء) — التقييم استرشادي لحين توازن حجم الفرص.`
        : `عينة عادلة للمقارنة: ${tenureDays} يوم عمل · ${assignedLeadsCount} عميل محتمل مسند.`;

      // Transparent reasons & actionable recommendations
      const reasons: string[] = [];
      const recommendations: string[] = [];

      if (conversionRate !== null && conversionRate >= 35) {
        reasons.push(
          `معدل تحويل قوي إلى Odoo (${conversionRate.toFixed(1)}%) بواقع ${handedToOdooCount} تعاقد.`
        );
      } else if (conversionRate !== null) {
        reasons.push(
          `معدل التحويل إلى Odoo (${conversionRate.toFixed(1)}%) أقل من المستهدف المعتاد (${repTarget?.targetConversionRate ?? 35}%).`
        );
        recommendations.push(
          'مراجعة العملاء المتوقفين في مرحلة طلب عرض السعر والتفاوض لحسم التعاقد وتسليمهم إلى Odoo.'
        );
      }

      if (followUpComplianceRate !== null && followUpComplianceRate >= 80) {
        reasons.push(
          `التزام مرتفع بمواعيد المتابعة (${followUpComplianceRate.toFixed(0)}%).`
        );
      } else if (followUpComplianceRate !== null) {
        reasons.push(
          `انخفاض الالتزام بمواعيد المتابعة المستحقة (${followUpComplianceRate.toFixed(0)}%).`
        );
        recommendations.push(
          'التركيز يومياً على إغلاق المهام المستحقة من شاشة «خطة يومي» قبل انتهاء مؤقت الموعد.'
        );
      }

      if (avgFirstResponseHours !== null && avgFirstResponseHours <= 2) {
        reasons.push(`سرعة استجابة جيدة لأول تواصل (${avgFirstResponseHours} ساعة).`);
      } else if (avgFirstResponseHours !== null) {
        reasons.push(
          `تأخر متوسط أول استجابة (${avgFirstResponseHours} ساعة) عن المستهدف السريع.`
        );
        recommendations.push(
          'التواصل مع العملاء الجدد خلال 15 دقيقة من التوزيع لرفع فرص التأهيل والتعاقد.'
        );
      }

      if (callsCount >= 8 && handedToOdooCount === 0) {
        reasons.push(
          `نشاط مكالمات مرتفع (${callsCount} مكالمة) دون تعاقدات مسلّمة إلى Odoo حتى الآن (المكالمات وحدها ليست مؤشر نجاح بيعي).`
        );
        recommendations.push(
          'تحسين جودة مكالمة التأهيل وتحديد صانع القرار وتجهيز طلب عرض سعر منظم للعملاء الجادين.'
        );
      }

      if (qualificationQualityRate !== null && qualificationQualityRate < 75) {
        recommendations.push(
          'استكمال المنتجات المطلوبة والكمية وموعد المتابعة القادم لكل عميل محتمل جديد.'
        );
      }

      if (recommendations.length === 0) {
        recommendations.push(
          'الحفاظ على نفس وتيرة المتابعة السريعة ونقل ممارسات الإغلاق الناجحة لباقي الفريق.'
        );
      }

      return {
        rep,
        teamName: rep.teamId ? teamMap.get(rep.teamId) ?? 'غير محدد' : 'غير محدد',
        totalScore,
        tier,
        tierLabel: tierMeta.label,
        tierEnglishLabel: tierMeta.englishLabel,
        assignedLeadsCount,
        contactedLeadsCount,
        qualifiedLeadsCount,
        callsCount,
        visitsCount,
        quoteRequestsCount,
        handedToOdooCount,
        conversionRate,
        followUpComplianceRate,
        avgFirstResponseHours,
        qualificationQualityRate,
        targetOdooCount,
        achievedOdooCount: achievedOdooInMonth,
        targetAchievementPercent,
        tenureDays,
        hasSufficientSample,
        sampleStatusLabel,
        fairnessNotice,
        components,
        reasons,
        recommendations,
      };
    });

    return evaluations.sort((a, b) => {
      if (a.hasSufficientSample !== b.hasSufficientSample) {
        return a.hasSufficientSample ? -1 : 1;
      }
      return b.totalScore - a.totalScore || b.handedToOdooCount - a.handedToOdooCount;
    });
  },
};
