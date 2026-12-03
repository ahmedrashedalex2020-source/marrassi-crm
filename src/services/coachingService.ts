import {
  CoachingPlan,
  CoachingPlanStatus,
  CRMDatabase,
  User,
} from '../types/models';
import { generateUUID, LOSS_REASON_LABELS } from '../utils/formatters';
import { storageService } from './storageService';

export interface RepCoachingEvidence {
  label: string;
  customerId?: string;
}

export interface RepCoachingDiagnosis {
  rep: User;
  teamName: string;
  severity: 'high' | 'medium' | 'low';
  topIssueTitle: string;
  probableCause: string;
  evidenceExamples: RepCoachingEvidence[];
  suggestedTrainingAction: string;
  nextWeekGoal: string;
  kpiMetricLabel: string;
  baselineValue: string;
  targetValue: string;
  recommendedReviewDate: string; // YYYY-MM-DD
  metricsSnapshot: {
    activeLeadsCount: number;
    quotesFollowedRate: number | null;
    overdueTasksCount: number;
    avgFirstResponseHours: number | null;
    conversionToOdooRate: number | null;
    handedToOdooCount: number;
  };
}

export interface CreateCoachingPlanInput {
  repId: string;
  issueTitle: string;
  probableCause: string;
  evidenceExamples: RepCoachingEvidence[];
  trainingAction: string;
  nextWeekGoal: string;
  kpiMetricLabel: string;
  baselineValue: string;
  targetValue: string;
  reviewDate: string;
}

function addDaysYYYYMMDD(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

/**
 * CoachingService — Data-driven Manager Coaching diagnostics & Individual Development Plans.
 * Strictly zero-price and Leads-to-Odoo scoped.
 */
export const coachingService = {
  getScopedReps(db: CRMDatabase, actor: User): User[] {
    const activeReps = db.users.filter((u) => u.isActive && u.role === 'SALES_REPRESENTATIVE');
    if (actor.role === 'SUPER_ADMIN') return activeReps;
    if (actor.role === 'SALES_MANAGER') {
      return activeReps.filter((u) => u.teamId === actor.teamId);
    }
    return activeReps.filter((u) => u.id === actor.id);
  },

  diagnoseTeam(db: CRMDatabase, actor: User): RepCoachingDiagnosis[] {
    const nowMs = Date.now();
    const reps = this.getScopedReps(db, actor);
    const teamMap = new Map(db.teams.map((t) => [t.id, t.name]));
    const reviewDate = addDaysYYYYMMDD(7);

    return reps.map((rep) => {
      const repCustomers = db.customers.filter((c) => c.assignedRepId === rep.id);
      const repCustMap = new Map(repCustomers.map((c) => [c.id, c]));
      const activeLeads = repCustomers.filter(
        (c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost'
      );
      const handedToOdoo = repCustomers.filter((c) => c.stage === 'handed_to_odoo');
      const lostDeals = repCustomers.filter((c) => c.stage === 'lost');

      // 1) Quotes follow-up within 48h
      const repQuotes = db.quotes.filter(
        (q) => q.repId === rep.id && q.status !== 'cancelled' && q.status !== 'draft'
      );
      const unfollowedQuotes48h = repQuotes.filter((q) => {
        if (q.status === 'accepted' || q.status === 'rejected') return false;
        const issuedMs = new Date(q.issueDate).getTime();
        const ageHours = (nowMs - issuedMs) / 3600000;
        if (ageHours < 48) return false;
        const hasFollowUpAfter = db.activities.some(
          (a) =>
            a.customerId === q.customerId &&
            a.userId === rep.id &&
            ['call', 'visit', 'whatsapp'].includes(a.type) &&
            new Date(a.timestamp).getTime() > issuedMs + 3600000
        );
        return !hasFollowUpAfter;
      });
      const quotesFollowedRate =
        repQuotes.length > 0
          ? Math.round(((repQuotes.length - unfollowedQuotes48h.length) / repQuotes.length) * 100)
          : null;

      // 2) Overdue tasks
      const overdueTasks = db.tasks.filter(
        (t) =>
          t.assignedUserId === rep.id &&
          t.status !== 'completed' &&
          t.status !== 'cancelled' &&
          new Date(t.dueDate).getTime() < nowMs
      );

      // 3) First response speed
      const responseHoursList = repCustomers
        .filter((c) => c.firstContactedAt && c.createdAt)
        .map((c) => {
          const diffH =
            (new Date(c.firstContactedAt!).getTime() - new Date(c.createdAt).getTime()) / 3600000;
          return Math.max(0, diffH);
        });
      const avgFirstResponseHours =
        responseHoursList.length > 0
          ? Math.round(
              (responseHoursList.reduce((s, v) => s + v, 0) / responseHoursList.length) * 10
            ) / 10
          : null;

      // 4) Inactive open leads > 7 days
      const staleLeads = activeLeads.filter((c) => {
        const refTime = c.lastContactAt ?? c.createdAt;
        return (nowMs - new Date(refTime).getTime()) / 86400000 >= 7;
      });

      // 5) Conversion to Odoo
      const closedCount = handedToOdoo.length + lostDeals.length;
      const conversionToOdooRate =
        closedCount > 0 ? Math.round((handedToOdoo.length / closedCount) * 100) : null;

      // Prioritize the most impactful coaching issue based on real data
      let severity: 'high' | 'medium' | 'low' = 'low';
      let topIssueTitle = 'أداء متوازن — فرصة لتسريع الإغلاق وتوسيع الفرص الساخنة';
      let probableCause = 'المندوب يلتزم بالمتابعة الأساسية ويمكن رفع إنتاجه عبر التركيز على فرص التفاوض القريبة من التسليم لـ Odoo.';
      let evidenceExamples: RepCoachingEvidence[] = [];
      let suggestedTrainingAction =
        'جلسة مراجعة قصيرة على الصفقات المفتوحة في مرحلة التفاوض وتطبيق ردود الاعتراضات المعتمدة.';
      let nextWeekGoal =
        'ترقية فرصتين مؤهلتين على الأقل إلى مرحلة طلب عرض سعر أو التعاقد والتسليم إلى Odoo.';
      let kpiMetricLabel = 'معدل التحويل إلى Odoo';
      let baselineValue =
        conversionToOdooRate !== null ? `${conversionToOdooRate}%` : `${handedToOdoo.length} صفقة`;
      let targetValue =
        conversionToOdooRate !== null
          ? `${Math.min(90, conversionToOdooRate + 10)}%`
          : `${handedToOdoo.length + 2} صفقات`;

      if (unfollowedQuotes48h.length > 0 && (quotesFollowedRate ?? 100) < 85) {
        severity = unfollowedQuotes48h.length >= 2 ? 'high' : 'medium';
        topIssueTitle = 'المندوب يصدر طلبات عروض أسعار لكنه لا يسجل متابعة خلال 48 ساعة';
        probableCause =
          'عدم جدولة مهمة متابعة تلقائية فور إرسال طلب عرض السعر، مما يترك العميل دون تواصل في فترة اتخاذ القرار.';
        evidenceExamples = unfollowedQuotes48h.slice(0, 3).map((q) => {
          const c = repCustMap.get(q.customerId);
          return {
            label: `${c?.companyName ?? 'عميل'} — طلب ${q.quoteNumber} (صالح حتى ${q.validUntil}) بلا متابعة مسجلة`,
            customerId: q.customerId,
          };
        });
        suggestedTrainingAction =
          'تدريب المندوب على خطة متابعة طلب عرض السعر خلال 48 ساعة وتفعيل تسلسل متابعة العروض فور الإصدار.';
        nextWeekGoal =
          'الاتصال بجميع العملاء أصحاب طلبات عروض الأسعار القائمة خلال 48 ساعة وتسجيل نتيجة واضحة وموعد الخطوة التالية.';
        kpiMetricLabel = 'نسبة طلبات عروض الأسعار المتابَعة خلال 48 ساعة';
        baselineValue = `${quotesFollowedRate ?? 0}%`;
        targetValue = '85%';
      } else if (overdueTasks.length >= 2) {
        severity = 'high';
        topIssueTitle = `تراكم ${overdueTasks.length} مهام متابعة متأخرة دون إغلاق`;
        probableCause =
          'عدم البدء بالمهام المتأخرة في أول ساعتين من يوم العمل أو جدولة مواعيد مزدحمة في نفس اليوم.';
        evidenceExamples = overdueTasks.slice(0, 3).map((t) => {
          const c = repCustMap.get(t.customerId);
          return {
            label: `${t.title} (${c?.companyName ?? 'عميل'}) — مستحقة منذ ${t.dueDate.slice(0, 10)}`,
            customerId: t.customerId,
          };
        });
        suggestedTrainingAction =
          'تنظيم بداية يوم العمل عبر شاشة «مهامي اليومية» وإغلاق المهام المتأخرة قبل الساعة 11 صباحاً.';
        nextWeekGoal = 'تصفية جميع المهام المتأخرة والوصول بنسبة الالتزام بالمواعيد إلى 90% فأكثر.';
        kpiMetricLabel = 'نسبة الالتزام بمواعيد المتابعة';
        baselineValue = `${overdueTasks.length} مهمة متأخرة`;
        targetValue = '0 مهام متأخرة (التزام 90%+)';
      } else if (avgFirstResponseHours !== null && avgFirstResponseHours > 2.5) {
        severity = 'high';
        topIssueTitle = `بطء زمن الاستجابة الأولى للعملاء الجدد (متوسط ${avgFirstResponseHours} ساعة)`;
        probableCause =
          'تأخر فتح صندوق العملاء الجدد عند وصول عملاء السوشيال ميديا، ما يرفع احتمالية تعاقد العميل مع منافس.';
        const slowLeads = repCustomers
          .filter((c) => c.firstContactedAt)
          .sort(
            (a, b) =>
              new Date(b.firstContactedAt!).getTime() -
              new Date(b.createdAt).getTime() -
              (new Date(a.firstContactedAt!).getTime() - new Date(a.createdAt).getTime())
          )
          .slice(0, 3);
        evidenceExamples = slowLeads.map((c) => {
          const hrs =
            Math.round(
              ((new Date(c.firstContactedAt!).getTime() - new Date(c.createdAt).getTime()) /
                3600000) *
                10
            ) / 10;
          return {
            label: `${c.companyName} — أول تواصل بعد ${hrs} ساعة`,
            customerId: c.id,
          };
        });
        suggestedTrainingAction =
          'تدريب المندوب على مراجعة «صندوق العملاء الجديدة» كل 15 دقيقة واستخدام قالب الترحيب الفوري.';
        nextWeekGoal = 'خفض متوسط زمن الاستجابة الأولى إلى أقل من ساعة واحدة خلال ساعات العمل.';
        kpiMetricLabel = 'متوسط زمن أول استجابة';
        baselineValue = `${avgFirstResponseHours} ساعة`;
        targetValue = 'أقل من 1 ساعة';
      } else if (staleLeads.length > 0) {
        severity = 'medium';
        topIssueTitle = `وجود ${staleLeads.length} فرص مفتوحة بلا تواصل منذ أكثر من أسبوع`;
        probableCause =
          'التركيز على العملاء الجدد مع إهمال متابعة الفرص المؤهلة في منتصف المسار.';
        evidenceExamples = staleLeads.slice(0, 3).map((c) => ({
          label: `${c.companyName} (${c.fullName}) — آخر تواصل ${c.lastContactAt?.slice(0, 10) ?? 'غير مسجل'}`,
          customerId: c.id,
        }));
        suggestedTrainingAction =
          'جلسة تنشيط للفرص الراكدة باستخدام «مدرب المبيعات الذكي» لصياغة رسالة متابعة مخصصة.';
        nextWeekGoal = 'التواصل مع جميع الفرص المتوقفة خلال 72 ساعة وتحديد قرار واضح (تقدم أو إغلاق).';
        kpiMetricLabel = 'عدد الفرص الراكدة (+7 أيام)';
        baselineValue = `${staleLeads.length} فرصة`;
        targetValue = '0 فرص راكدة';
      } else if (lostDeals.length >= 2 && (conversionToOdooRate ?? 100) < 55) {
        severity = 'medium';
        topIssueTitle = 'انخفاض معدل الإغلاق والتسليم إلى Odoo بسبب اعتراضات المنافسين والسعر';
        probableCause = 'الحاجة لتقوية مهارات معالجة الاعتراضات وتوضيح القيمة المضافة وجودة التوريد.';
        evidenceExamples = lostDeals.slice(0, 3).map((c) => ({
          label: `${c.companyName} — سبب الخسارة: ${c.lossReason ? LOSS_REASON_LABELS[c.lossReason] : 'غير محدد'}`,
          customerId: c.id,
        }));
        suggestedTrainingAction =
          'تدريب عملي من «مكتبة الاعتراضات» على الرد الاحترافي على اعتراضات السعر والمنافسين دون تقديم خصومات غير معتمدة.';
        nextWeekGoal = 'رفع معدل تحويل الفرص المؤهلة إلى Odoo بنسبة 15% خلال الأسبوعين القادمين.';
        kpiMetricLabel = 'معدل التحويل إلى Odoo';
        baselineValue = `${conversionToOdooRate ?? 0}%`;
        targetValue = `${Math.min(85, (conversionToOdooRate ?? 40) + 15)}%`;
      } else {
        evidenceExamples = activeLeads.slice(0, 2).map((c) => ({
          label: `${c.companyName} — فرصة نشطة (${c.estimatedQuantity} ${c.estimatedUnit})`,
          customerId: c.id,
        }));
      }

      return {
        rep,
        teamName: rep.teamId ? teamMap.get(rep.teamId) ?? 'فريق المبيعات' : 'فريق المبيعات',
        severity,
        topIssueTitle,
        probableCause,
        evidenceExamples,
        suggestedTrainingAction,
        nextWeekGoal,
        kpiMetricLabel,
        baselineValue,
        targetValue,
        recommendedReviewDate: reviewDate,
        metricsSnapshot: {
          activeLeadsCount: activeLeads.length,
          quotesFollowedRate,
          overdueTasksCount: overdueTasks.length,
          avgFirstResponseHours,
          conversionToOdooRate,
          handedToOdooCount: handedToOdoo.length,
        },
      };
    });
  },

  createPlan(input: CreateCoachingPlanInput, manager: User): { db: CRMDatabase; plan?: CoachingPlan; error?: string } {
    const currentDb = storageService.loadDatabase();
    const rep = currentDb.users.find((u) => u.id === input.repId);
    if (!rep) {
      return { db: currentDb, error: 'يرجى اختيار مندوب مبيعات صحيح.' };
    }
    if (!input.issueTitle.trim() || !input.trainingAction.trim() || !input.nextWeekGoal.trim()) {
      return { db: currentDb, error: 'يرجى استكمال المشكلة والإجراء التدريبي وهدف الأسبوع القادم.' };
    }

    const now = new Date().toISOString();
    const plan: CoachingPlan = {
      id: generateUUID(),
      repId: rep.id,
      repName: rep.fullName,
      managerId: manager.id,
      managerName: manager.fullName,
      issueTitle: input.issueTitle.trim(),
      probableCause: input.probableCause.trim() || 'مراجعة سلوك المتابعة والتأهيل.',
      evidenceExamples: input.evidenceExamples,
      trainingAction: input.trainingAction.trim(),
      nextWeekGoal: input.nextWeekGoal.trim(),
      kpiMetricLabel: input.kpiMetricLabel.trim() || 'مؤشر الالتزام والتحويل',
      baselineValue: input.baselineValue.trim() || 'الحالي',
      targetValue: input.targetValue.trim() || 'المستهدف',
      reviewDate: input.reviewDate || addDaysYYYYMMDD(7),
      status: 'active',
      createdAt: now,
      updatedAt: now,
      isDemo: true,
    };

    const nextDb = storageService.updateDatabase((db) => ({
      ...db,
      coachingPlans: [plan, ...(db.coachingPlans ?? [])],
    }));

    return { db: nextDb, plan };
  },

  updatePlanStatus(planId: string, status: CoachingPlanStatus): CRMDatabase {
    const now = new Date().toISOString();
    return storageService.updateDatabase((db) => ({
      ...db,
      coachingPlans: (db.coachingPlans ?? []).map((p) =>
        p.id === planId ? { ...p, status, updatedAt: now } : p
      ),
    }));
  },
};
