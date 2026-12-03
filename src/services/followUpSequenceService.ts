import {
  Activity,
  CRMDatabase,
  Customer,
  FollowUpEnrollment,
  FollowUpEnrollmentStatus,
  FollowUpSequenceConfig,
  FollowUpSequenceStepTemplate,
  FollowUpSequenceType,
  Quote,
  Task,
  TaskType,
  User,
} from '../types/models';
import { createDefaultFollowUpSequenceConfigs } from '../data/batch2SeedData';
import { customerService } from './customerService';
import { storageService } from './storageService';
import { getTodayISO } from '../utils/formatters';

export const SEQUENCE_TYPE_LABELS: Record<FollowUpSequenceType, string> = {
  new_lead: 'تسلسل العميل المحتمل الجديد',
  quote_followup: 'تسلسل متابعة طلب عرض السعر',
  negotiation_closing: 'تسلسل التفاوض وحسم التعاقد',
};

export const ENROLLMENT_STATUS_META: Record<
  FollowUpEnrollmentStatus,
  { label: string; textClass: string; bgClass: string }
> = {
  active: { label: 'نشط', textClass: 'text-status-ok-text', bgClass: 'bg-status-ok-bg' },
  stopped_client_replied: {
    label: 'متوقف — رد العميل',
    textClass: 'text-brand',
    bgClass: 'bg-brand-soft',
  },
  stopped_stage_changed: {
    label: 'متوقف — تغيّرت المرحلة',
    textClass: 'text-status-warn-text',
    bgClass: 'bg-status-warn-bg',
  },
  stopped_manual: {
    label: 'متوقف يدوياً',
    textClass: 'text-ink-secondary',
    bgClass: 'bg-elevated',
  },
  completed: { label: 'مكتمل', textClass: 'text-status-ok-text', bgClass: 'bg-status-ok-bg' },
};

export interface EvaluatedSequenceStep {
  template: FollowUpSequenceStepTemplate;
  dueDateISO: string; // YYYY-MM-DD
  dueTimestampISO: string;
  taskRuleKey: string;
  isCompleted: boolean;
  hasTaskCreated: boolean;
  linkedTaskId?: string;
  isDueNow: boolean;
}

export interface EvaluatedEnrollment {
  enrollment: FollowUpEnrollment;
  customer: Customer;
  quote?: Quote;
  config: FollowUpSequenceConfig;
  assignedRepName: string;
  steps: EvaluatedSequenceStep[];
  stageChangedSinceStart: boolean;
  completedCount: number;
  totalSteps: number;
}

function addOffsetMs(baseMs: number, value: number, unit: 'hours' | 'days', sign = 1): number {
  const unitMs = unit === 'hours' ? 3600000 : 86400000;
  return baseMs + sign * value * unitMs;
}

function mapStepChannelToTaskType(channel: FollowUpSequenceStepTemplate['channel']): TaskType {
  switch (channel) {
    case 'call':
      return 'call';
    case 'whatsapp_draft':
      return 'whatsapp';
    case 'visit':
      return 'field_visit';
    case 'review_quote':
    case 'internal_review':
      return 'review_quote';
  }
}

export function buildSequenceTaskKey(enrollmentId: string, stepKey: string): string {
  return `seq:${enrollmentId}:step:${stepKey}`;
}

/**
 * FollowUpSequenceService — Suggested Task Sequences Planner.
 * IMPORTANT OPERATIONAL BOUNDARY:
 * All sequence steps generate internal suggested tasks for the sales rep ONLY.
 * This service NEVER sends automated messages or places automated calls without
 * an approved integration and explicit user action & client consent.
 */
export const followUpSequenceService = {
  recommendSequenceTypeForCustomer(customer: Customer): FollowUpSequenceType {
    if (customer.stage === 'negotiation') {
      return 'negotiation_closing';
    }
    if (customer.stage === 'quote') {
      return 'quote_followup';
    }
    return 'new_lead';
  },

  evaluateStepDue(
    enrollment: FollowUpEnrollment,
    step: FollowUpSequenceStepTemplate,
    quote?: Quote
  ): { dueDateISO: string; dueTimestampISO: string } {
    const enrollMs = new Date(enrollment.startedAt).getTime();
    let targetMs = enrollMs;

    if (step.triggerRelativeTo === 'quote_issue' && quote?.issueDate) {
      targetMs = addOffsetMs(new Date(quote.issueDate).getTime(), step.offsetValue, step.offsetUnit, 1);
    } else if (step.triggerRelativeTo === 'quote_expiry_before' && quote?.validUntil) {
      targetMs = addOffsetMs(new Date(quote.validUntil).getTime(), step.offsetValue, step.offsetUnit, -1);
    } else if (step.triggerRelativeTo === 'quote_expiry_after' && quote?.validUntil) {
      targetMs = addOffsetMs(new Date(quote.validUntil).getTime(), step.offsetValue, step.offsetUnit, 1);
    } else {
      targetMs = addOffsetMs(enrollMs, step.offsetValue, step.offsetUnit, 1);
    }

    const d = new Date(targetMs);
    return {
      dueDateISO: d.toISOString().slice(0, 10),
      dueTimestampISO: d.toISOString(),
    };
  },

  getAccessibleEnrollments(db: CRMDatabase, currentUser: User): EvaluatedEnrollment[] {
    const accessibleIds = new Set(
      customerService.getAccessibleCustomers(db, currentUser).map((c) => c.id)
    );
    const repMap = new Map(db.users.map((u) => [u.id, u.fullName]));
    const today = getTodayISO();

    const rows: EvaluatedEnrollment[] = [];

    for (const enrollment of db.followUpEnrollments) {
      if (!accessibleIds.has(enrollment.customerId)) continue;
      const customer = db.customers.find((c) => c.id === enrollment.customerId);
      if (!customer) continue;
      const config =
        db.followUpSequenceConfigs.find((cfg) => cfg.type === enrollment.sequenceType) ??
        createDefaultFollowUpSequenceConfigs().find((cfg) => cfg.type === enrollment.sequenceType)!;
      const quote = enrollment.quoteId
        ? db.quotes.find((q) => q.id === enrollment.quoteId)
        : db.quotes.find((q) => q.customerId === customer.id && q.status === 'issued');

      const steps: EvaluatedSequenceStep[] = config.steps.map((template) => {
        const { dueDateISO, dueTimestampISO } = this.evaluateStepDue(enrollment, template, quote);
        const taskRuleKey = buildSequenceTaskKey(enrollment.id, template.key);
        const linkedTask = db.tasks.find(
          (t) =>
            t.automationRuleKey === taskRuleKey &&
            t.status !== 'cancelled'
        );
        const isCompleted =
          enrollment.completedStepKeys.includes(template.key) ||
          linkedTask?.status === 'completed';

        return {
          template,
          dueDateISO,
          dueTimestampISO,
          taskRuleKey,
          isCompleted,
          hasTaskCreated: Boolean(linkedTask) || enrollment.generatedTaskKeys.includes(taskRuleKey),
          linkedTaskId: linkedTask?.id,
          isDueNow: !isCompleted && dueDateISO <= today,
        };
      });

      const stageChangedSinceStart =
        enrollment.status === 'active' && customer.stage !== enrollment.stageAtStart;

      rows.push({
        enrollment,
        customer,
        quote,
        config,
        assignedRepName: repMap.get(enrollment.assignedUserId) ?? 'غير محدد',
        steps,
        stageChangedSinceStart,
        completedCount: steps.filter((s) => s.isCompleted).length,
        totalSteps: steps.length,
      });
    }

    return rows.sort((a, b) => {
      if (a.enrollment.status === 'active' && b.enrollment.status !== 'active') return -1;
      if (a.enrollment.status !== 'active' && b.enrollment.status === 'active') return 1;
      return b.enrollment.startedAt.localeCompare(a.enrollment.startedAt);
    });
  },

  enrollCustomer(
    input: {
      customerId: string;
      sequenceType: FollowUpSequenceType;
      quoteId?: string;
      whatsappConsentConfirmed?: boolean;
      createFirstTaskImmediately?: boolean;
    },
    actor: User
  ): { db: CRMDatabase; enrollment?: FollowUpEnrollment; error?: string } {
    const currentDb = storageService.loadDatabase();
    const customer = currentDb.customers.find((c) => c.id === input.customerId);
    if (!customer) {
      return { db: currentDb, error: 'العميل المحدد غير موجود.' };
    }

    // Prevent duplicate active enrollment of the same sequence for the same customer
    const duplicateActive = currentDb.followUpEnrollments.find(
      (e) =>
        e.customerId === input.customerId &&
        e.sequenceType === input.sequenceType &&
        e.status === 'active'
    );
    if (duplicateActive) {
      return {
        db: currentDb,
        error: 'العميل مُدرج بالفعل في نفس التسلسل النشط حالياً — تم منع التكرار.',
      };
    }

    const config = currentDb.followUpSequenceConfigs.find((c) => c.type === input.sequenceType);
    if (!config || !config.isEnabled) {
      return { db: currentDb, error: 'هذا التسلسل معطّل حالياً من إعدادات النظام.' };
    }

    const now = new Date().toISOString();
    const enrollmentId = `SEQ-${Date.now()}`;
    const assignedUserId = customer.assignedRepId ?? actor.id;
    const firstStep = config.steps[0];
    const linkedQuote = input.quoteId
      ? currentDb.quotes.find((q) => q.id === input.quoteId)
      : undefined;

    const newEnrollment: FollowUpEnrollment = {
      id: enrollmentId,
      customerId: customer.id,
      sequenceType: input.sequenceType,
      quoteId: linkedQuote?.id,
      assignedUserId,
      startedAt: now,
      stageAtStart: customer.stage,
      status: 'active',
      completedStepKeys: [],
      generatedTaskKeys: [],
      whatsappConsentConfirmed: Boolean(input.whatsappConsentConfirmed),
      isDemo: true,
    };

    const nextDb = storageService.updateDatabase((db) => {
      const createdTasks: Task[] = [];
      const generatedKeys: string[] = [];

      if (input.createFirstTaskImmediately && firstStep) {
        const ruleKey = buildSequenceTaskKey(enrollmentId, firstStep.key);
        const alreadyExists = db.tasks.some(
          (t) =>
            (t.automationRuleKey === ruleKey ||
              (t.customerId === customer.id &&
                t.title.includes(firstStep.title) &&
                t.status !== 'completed' &&
                t.status !== 'cancelled'))
        );

        if (!alreadyExists) {
          const due = this.evaluateStepDue(newEnrollment, firstStep, linkedQuote);
          generatedKeys.push(ruleKey);
          createdTasks.push({
            id: `TSK-SEQ-${Date.now()}`,
            title: `${firstStep.title} — ${customer.companyName}`,
            customerId: customer.id,
            type: mapStepChannelToTaskType(firstStep.channel),
            assignedUserId,
            createdAt: now,
            dueDate: due.dueDateISO,
            priority: input.sequenceType === 'quote_followup' ? 'high' : 'medium',
            status: 'new',
            notes: `${firstStep.suggestedGuidance} (مهمة مقترحة من ${config.name} — بدون إرسال آلي).`,
            automationRuleKey: ruleKey,
            automationReason: `مهمة مقترحة من مخطط المتابعات (${config.name})`,
            isDemo: true,
          });
        }
      }

      const enrollmentToSave: FollowUpEnrollment = {
        ...newEnrollment,
        generatedTaskKeys: generatedKeys,
      };

      const activity: Activity = {
        id: `ACT-SEQ-${Date.now()}`,
        customerId: customer.id,
        type: 'note',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `إدراج العميل في «${config.name}» (مهام مقترحة للمندوب بدون رسائل آلية).`,
        isDemo: true,
      };

      return {
        ...db,
        followUpEnrollments: [enrollmentToSave, ...db.followUpEnrollments],
        tasks: [...createdTasks, ...db.tasks],
        activities: [activity, ...db.activities],
      };
    });

    return { db: nextDb, enrollment: newEnrollment };
  },

  createSuggestedStepTask(
    enrollmentId: string,
    stepKey: string,
    actor: User
  ): { db: CRMDatabase; created: boolean; message: string } {
    const currentDb = storageService.loadDatabase();
    const enrollment = currentDb.followUpEnrollments.find((e) => e.id === enrollmentId);
    if (!enrollment || enrollment.status !== 'active') {
      return { db: currentDb, created: false, message: 'التسلسل غير نشط حالياً.' };
    }

    const customer = currentDb.customers.find((c) => c.id === enrollment.customerId);
    const config = currentDb.followUpSequenceConfigs.find(
      (c) => c.type === enrollment.sequenceType
    );
    const step = config?.steps.find((s) => s.key === stepKey);
    if (!customer || !config || !step) {
      return { db: currentDb, created: false, message: 'تعذر العثور على بيانات الخطوة.' };
    }

    if (step.requiresConsentNote && !enrollment.whatsappConsentConfirmed) {
      return {
        db: currentDb,
        created: false,
        message:
          'لا يمكن إنشاء مهمة رسالة واتساب قبل تأكيد توفر وسيلة التواصل وموافقة العميل المناسبة.',
      };
    }

    const ruleKey = buildSequenceTaskKey(enrollment.id, step.key);
    const duplicate = currentDb.tasks.find(
      (t) =>
        t.automationRuleKey === ruleKey && t.status !== 'cancelled'
    );
    if (duplicate) {
      return {
        db: currentDb,
        created: false,
        message: 'هذه المهمة المقترحة مُنشأة مسبقاً — تم منع إنشاء مهمة مكررة.',
      };
    }

    const quote = enrollment.quoteId
      ? currentDb.quotes.find((q) => q.id === enrollment.quoteId)
      : undefined;
    const due = this.evaluateStepDue(enrollment, step, quote);
    const now = new Date().toISOString();

    const nextDb = storageService.updateDatabase((db) => {
      const task: Task = {
        id: `TSK-SEQ-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: `${step.title} — ${customer.companyName}`,
        customerId: customer.id,
        type: mapStepChannelToTaskType(step.channel),
        assignedUserId: enrollment.assignedUserId || actor.id,
        createdAt: now,
        dueDate: due.dueDateISO,
        priority: step.requiresManagerApproval || enrollment.sequenceType === 'quote_followup' ? 'high' : 'medium',
        status: due.dueDateISO < getTodayISO() ? 'overdue' : 'new',
        notes: `${step.suggestedGuidance} (مهمة مقترحة للمندوب فقط — لا يتم إرسال أي رسالة تلقائياً).`,
        automationRuleKey: ruleKey,
        automationReason: `مهمة مقترحة من ${config.name}`,
        isDemo: true,
      };

      return {
        ...db,
        tasks: [task, ...db.tasks],
        followUpEnrollments: db.followUpEnrollments.map((e) =>
          e.id === enrollmentId
            ? {
                ...e,
                generatedTaskKeys: Array.from(new Set([...e.generatedTaskKeys, ruleKey])),
              }
            : e
        ),
      };
    });

    return {
      db: nextDb,
      created: true,
      message: `تم إنشاء المهمة المقترحة «${step.title}» بتاريخ ${due.dueDateISO}.`,
    };
  },

  completeSequenceStep(
    enrollmentId: string,
    stepKey: string,
    outcome: string,
    actor: User
  ): CRMDatabase {
    const now = new Date().toISOString();
    const ruleKey = buildSequenceTaskKey(enrollmentId, stepKey);

    return storageService.updateDatabase((db) => {
      const enrollment = db.followUpEnrollments.find((e) => e.id === enrollmentId);
      if (!enrollment) return db;
      const config = db.followUpSequenceConfigs.find((c) => c.type === enrollment.sequenceType);
      const step = config?.steps.find((s) => s.key === stepKey);
      const nextCompleted = Array.from(new Set([...enrollment.completedStepKeys, stepKey]));
      const allDone = Boolean(config && nextCompleted.length >= config.steps.length);

      const activity: Activity = {
        id: `ACT-SEQ-DONE-${Date.now()}`,
        customerId: enrollment.customerId,
        type: step?.channel === 'visit' ? 'visit' : step?.channel === 'whatsapp_draft' ? 'whatsapp' : 'call',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `تنفيذ خطوة المتابعة: ${step?.title ?? stepKey}`,
        outcome: outcome.trim() || 'تم التنفيذ والتوثيق',
        isDemo: true,
      };

      return {
        ...db,
        followUpEnrollments: db.followUpEnrollments.map((e) =>
          e.id === enrollmentId
            ? {
                ...e,
                completedStepKeys: nextCompleted,
                status: allDone ? 'completed' : e.status,
              }
            : e
        ),
        tasks: db.tasks.map((t) =>
          t.automationRuleKey === ruleKey && t.status !== 'completed'
            ? {
                ...t,
                status: 'completed',
                outcome: outcome.trim() || 'تم التنفيذ ضمن مخطط المتابعات',
                closedAt: now,
              }
            : t
        ),
        activities: [activity, ...db.activities],
        customers: db.customers.map((c) =>
          c.id === enrollment.customerId
            ? { ...c, lastContactAt: now, firstContactedAt: c.firstContactedAt ?? now }
            : c
        ),
      };
    });
  },

  toggleWhatsAppConsent(enrollmentId: string, confirmed: boolean): CRMDatabase {
    return storageService.updateDatabase((db) => ({
      ...db,
      followUpEnrollments: db.followUpEnrollments.map((e) =>
        e.id === enrollmentId ? { ...e, whatsappConsentConfirmed: confirmed } : e
      ),
    }));
  },

  stopEnrollment(
    enrollmentId: string,
    stopMode: 'client_replied' | 'stage_changed' | 'manual',
    customNote: string,
    actor: User
  ): CRMDatabase {
    const now = new Date().toISOString();
    const statusMap: Record<typeof stopMode, FollowUpEnrollmentStatus> = {
      client_replied: 'stopped_client_replied',
      stage_changed: 'stopped_stage_changed',
      manual: 'stopped_manual',
    };
    const defaultReasonMap: Record<typeof stopMode, string> = {
      client_replied: 'تم إيقاف التسلسل بسبب رد العميل واستجابته للمندوب.',
      stage_changed: 'تم إيقاف التسلسل بسبب انتقال العميل إلى مرحلة بيعية أخرى.',
      manual: 'تم إيقاف التسلسل يدوياً من قبل المستخدم.',
    };
    const reasonText = customNote.trim() || defaultReasonMap[stopMode];

    return storageService.updateDatabase((db) => {
      const target = db.followUpEnrollments.find((e) => e.id === enrollmentId);
      if (!target) return db;

      const keyPrefix = `seq:${enrollmentId}:step:`;
      const activity: Activity = {
        id: `ACT-SEQ-STOP-${Date.now()}`,
        customerId: target.customerId,
        type: 'note',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `إيقاف تسلسل المتابعة (${SEQUENCE_TYPE_LABELS[target.sequenceType]}): ${reasonText}`,
        isDemo: true,
      };

      return {
        ...db,
        followUpEnrollments: db.followUpEnrollments.map((e) =>
          e.id === enrollmentId
            ? {
                ...e,
                status: statusMap[stopMode],
                stoppedAt: now,
                stoppedReason: reasonText,
              }
            : e
        ),
        // Cancel pending auto-generated sequence tasks so reps do not see stale tasks
        tasks: db.tasks.map((t) =>
          t.automationRuleKey?.startsWith(keyPrefix) &&
          t.status !== 'completed' &&
          t.status !== 'cancelled'
            ? { ...t, status: 'cancelled', closedAt: now }
            : t
        ),
        activities: [activity, ...db.activities],
      };
    });
  },

  updateSequenceConfig(updated: FollowUpSequenceConfig): CRMDatabase {
    return storageService.updateDatabase((db) => ({
      ...db,
      followUpSequenceConfigs: db.followUpSequenceConfigs.map((cfg) =>
        cfg.type === updated.type ? updated : cfg
      ),
    }));
  },

  resetSequenceConfigsToDefaults(): CRMDatabase {
    return storageService.updateDatabase((db) => ({
      ...db,
      followUpSequenceConfigs: createDefaultFollowUpSequenceConfigs(),
    }));
  },
};
