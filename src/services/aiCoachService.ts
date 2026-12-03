import {
  AICoachCommand,
  AICoachSavedAnalysis,
  CRMDatabase,
  Customer,
  User,
} from '../types/models';
import {
  CUSTOMER_TYPE_LABELS,
  LEAD_SOURCE_LABELS,
  LOSS_REASON_LABELS,
  PIPELINE_STAGE_META,
} from '../utils/formatters';
import { customerService } from './customerService';
import { storageService } from './storageService';

export interface AICoachCommandMeta {
  id: AICoachCommand;
  label: string;
  shortDesc: string;
  isPrimary: boolean;
}

export const AI_COACH_COMMANDS: AICoachCommandMeta[] = [
  {
    id: 'analyze_status',
    label: 'حلل حالة العميل',
    shortDesc: 'تشخيص شامل لوضع العميل ومستوى جاهزيته للتعاقد',
    isPrimary: true,
  },
  {
    id: 'next_step',
    label: 'اقترح الخطوة التالية',
    shortDesc: 'خطة تحرك عملية وفورية لتقريب العميل من التعاقد',
    isPrimary: true,
  },
  {
    id: 'why_not_closed',
    label: 'لماذا لم يتم إغلاق الصفقة؟',
    shortDesc: 'تحليل أسباب التوقف أو التأخير في مراحل المسار',
    isPrimary: true,
  },
  {
    id: 'handle_price_objection',
    label: 'كيف أتعامل مع اعتراض السعر؟',
    shortDesc: 'معالجة ذكية للاعتراض بدون أسعار أو خصومات غير معتمدة',
    isPrimary: true,
  },
  {
    id: 'write_followup_message',
    label: 'اكتب رسالة متابعة احترافية',
    shortDesc: 'صياغة رسالة مصرية مهنية جاهزة للنسخ أو واتساب',
    isPrimary: false,
  },
  {
    id: 'prepare_next_call',
    label: 'حضرني للمكالمة القادمة',
    shortDesc: 'نقاط الحوار، التوقعات، وكيفية توجيه المكالمة',
    isPrimary: false,
  },
  {
    id: 'qualification_questions',
    label: 'اقترح أسئلة لتأهيل العميل',
    shortDesc: 'أسئلة كشف الاحتياج والكمية وصانع القرار وتوقيت المشروع',
    isPrimary: false,
  },
  {
    id: 'upsell_opportunities',
    label: 'ما فرص البيع الإضافي وزيادة حجم الكمية؟',
    shortDesc: 'منتجات أسمنتية مكملة وتوحيد مراحل المشروع بدون ذكر أسعار',
    isPrimary: false,
  },
];

export const aiCoachService = {
  buildCustomerContextPayload(db: CRMDatabase, customer: Customer) {
    const productMap = new Map(db.products.map((p) => [p.id, p]));
    const nowMs = Date.now();

    const requestedProducts = customer.requestedProducts.map((pid) => {
      const p = productMap.get(pid);
      return p ? `${p.name} (${p.dimensions})` : pid;
    });

    const activities = db.activities
      .filter((a) => a.customerId === customer.id)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 10)
      .map((a) => ({
        date: a.timestamp.slice(0, 10),
        type: a.type,
        by: a.userName,
        notes: a.notes,
        outcome: a.outcome ?? '',
      }));

    // Strictly ZERO prices / EGP fields sent to Gemini
    const quoteRequests = db.quotes
      .filter((q) => q.customerId === customer.id && q.status !== 'cancelled')
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate))
      .slice(0, 5)
      .map((q) => ({
        quoteNumber: q.quoteNumber,
        issueDate: q.issueDate.slice(0, 10),
        validUntil: q.validUntil,
        status: q.status,
        hoursSinceIssue: Math.max(
          0,
          Math.floor((nowMs - new Date(q.issueDate).getTime()) / 3600000)
        ),
        clientResponded: Boolean(q.clientRespondedAt),
        items: q.items.map((it) => `${it.productName}: ${it.quantity} ${it.unit}`),
        notes: q.notes,
      }));

    const fieldVisits = db.fieldVisits
      .filter((v) => v.customerId === customer.id)
      .slice(0, 5)
      .map((v) => ({
        date: v.visitDate,
        outcome: v.outcome,
        clientObjections: v.clientObjections,
        competitorsPresent: v.competitorsPresent,
        nextStep: v.nextStep,
        notes: v.repNotes,
      }));

    const openTasks = db.tasks
      .filter(
        (t) => t.customerId === customer.id && t.status !== 'completed' && t.status !== 'cancelled'
      )
      .slice(0, 5)
      .map((t) => ({
        title: t.title,
        dueDate: t.dueDate,
        status: t.status,
        notes: t.notes,
      }));

    const hoursSinceLastContact = customer.lastContactAt
      ? Math.max(0, Math.floor((nowMs - new Date(customer.lastContactAt).getTime()) / 3600000))
      : null;

    return {
      customerName: customer.fullName,
      companyName: customer.companyName,
      customerType: CUSTOMER_TYPE_LABELS[customer.customerType],
      region: customer.region,
      governorate: customer.governorate,
      source: LEAD_SOURCE_LABELS[customer.source],
      stage: PIPELINE_STAGE_META[customer.stage].label,
      priority: customer.priority,
      requestedProducts,
      estimatedQuantity: `${customer.estimatedQuantity} ${customer.estimatedUnit}`,
      expectedPurchaseDate: customer.expectedPurchaseDate ?? 'غير محدد',
      hoursSinceLastContact,
      nextFollowUpAt: customer.nextFollowUpAt?.slice(0, 10) ?? 'غير مجدول',
      notes: customer.notes,
      lossReason: customer.lossReason ? LOSS_REASON_LABELS[customer.lossReason] : undefined,
      lossReasonDetails: customer.lossReasonDetails,
      quoteRequests,
      activities,
      fieldVisits,
      openTasks,
    };
  },

  async runCoachCommand(
    db: CRMDatabase,
    customer: Customer,
    command: AICoachCommand,
    actor: User
  ): Promise<{
    ok: boolean;
    analysis?: AICoachSavedAnalysis;
    db?: CRMDatabase;
    error?: string;
  }> {
    const cmdMeta = AI_COACH_COMMANDS.find((c) => c.id === command);
    const commandLabel = cmdMeta?.label ?? command;
    const customerContext = this.buildCustomerContextPayload(db, customer);

    try {
      const response = await fetch('/api/gemini/sales-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command,
          commandLabel,
          customerContext,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        model?: string;
        error?: string;
        result?: {
          summary?: string;
          recommendations?: string[];
          suggestedQuestions?: string[];
          suggestedMessage?: string;
          warnings?: string[];
        };
      };

      if (!response.ok || !payload.ok || !payload.result) {
        return {
          ok: false,
          error:
            payload.error ||
            'تعذر الحصول على رد من Gemini API حالياً. يرجى المحاولة مرة أخرى.',
        };
      }

      const savedRecord: AICoachSavedAnalysis = {
        id: `COACH-${Date.now()}`,
        customerId: customer.id,
        customerName: customer.companyName || customer.fullName,
        repId: actor.id,
        repName: actor.fullName,
        command,
        commandLabel,
        createdAt: new Date().toISOString(),
        summary: payload.result.summary || '',
        recommendations: payload.result.recommendations ?? [],
        suggestedQuestions: payload.result.suggestedQuestions ?? [],
        suggestedMessage: payload.result.suggestedMessage || '',
        warnings:
          payload.result.warnings && payload.result.warnings.length > 0
            ? payload.result.warnings
            : [
                'لا تُقدّم أي أسعار شفوية أو خصومات غير معتمدة.',
                'لا تَعِد بموعد توريد قبل التأكيد الرسمي مع التشغيل.',
              ],
        modelUsed: payload.model || 'gemini-4-hydrogen',
      };

      const nextDb = storageService.updateDatabase((state) => ({
        ...state,
        aiCoachAnalyses: [savedRecord, ...(state.aiCoachAnalyses ?? [])].slice(0, 60),
      }));

      return { ok: true, analysis: savedRecord, db: nextDb };
    } catch {
      return {
        ok: false,
        error: 'تعذر الاتصال بخادم Gemini API. تأكد من تشغيل الخادم ثم أعد المحاولة.',
      };
    }
  },

  getSavedAnalyses(
    db: CRMDatabase,
    currentUser: User,
    customerId?: string
  ): AICoachSavedAnalysis[] {
    const accessibleIds = new Set(
      customerService.getAccessibleCustomers(db, currentUser).map((c) => c.id)
    );
    return (db.aiCoachAnalyses ?? [])
      .filter((a) => {
        if (customerId && a.customerId !== customerId) return false;
        if (currentUser.role === 'SUPER_ADMIN') return true;
        return accessibleIds.has(a.customerId) || a.repId === currentUser.id;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  deleteSavedAnalysis(analysisId: string): CRMDatabase {
    return storageService.updateDatabase((state) => ({
      ...state,
      aiCoachAnalyses: (state.aiCoachAnalyses ?? []).filter((a) => a.id !== analysisId),
    }));
  },
};
