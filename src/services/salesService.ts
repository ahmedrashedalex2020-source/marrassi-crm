import {
  Activity,
  ActivityType,
  CRMDatabase,
  Customer,
  LossReasonCode,
  OdooHandoverRecord,
  PipelineStage,
  User,
  UserRole,
} from '../types/models';
import { demoHashPassword } from '../data/seedData';
import {
  formatDateTimeArabic,
  LEAD_SOURCE_LABELS,
  LOSS_REASON_LABELS,
  PIPELINE_STAGE_META,
} from '../utils/formatters';
import { storageService } from './storageService';

export interface LogActivityInput {
  customerId: string;
  type: ActivityType;
  notes: string;
  outcome?: string;
  nextFollowUpAt?: string;
}

export interface StageChangeInput {
  customerId: string;
  newStage: PipelineStage;
  lossReason?: LossReasonCode;
  lossReasonDetails?: string;
  handoverNotes?: string;
}

export interface UpsertUserInput {
  id?: string;
  username: string;
  fullName: string;
  role: UserRole;
  teamId?: string;
  phone: string;
  email: string;
  assignedRegions: string[];
  isActive: boolean;
  maxCustomers: number;
  password?: string;
}

/**
 * SalesService — Handles 7-stage social-media leads pipeline transitions,
 * Won handover to Odoo (with task & sequence closure), timeline activities,
 * and demo User/Team management.
 */
export const salesService = {
  /**
   * Transitions a qualified/negotiating lead to final Won state: "تم التسليم إلى Odoo".
   * Records structured handover details, cancels open CRM tasks, stops active follow-up sequences,
   * and removes the lead from active operational queues.
   */
  handoverToOdoo(
    customerId: string,
    actor: User,
    extraNotes?: string
  ): { db: CRMDatabase; error?: string } {
    const now = new Date().toISOString();
    const db = storageService.updateDatabase((current) => {
      const customer = current.customers.find((c) => c.id === customerId);
      if (!customer) return current;

      const productMap = new Map(current.products.map((p) => [p.id, p.name]));
      const userMap = new Map(current.users.map((u) => [u.id, u.fullName]));
      const oldLabel = PIPELINE_STAGE_META[customer.stage].label;
      const newLabel = PIPELINE_STAGE_META.handed_to_odoo.label;

      const needSummary =
        customer.requestedProducts
          .map((pid) => productMap.get(pid) ?? pid)
          .filter(Boolean)
          .join('، ') || 'منتجات أسمنتية';

      const repId = customer.assignedRepId ?? actor.id;
      const repName = userMap.get(repId) ?? actor.fullName;

      const handoverRecord: OdooHandoverRecord = {
        handedOverAt: now,
        repId,
        repName,
        needSummary,
        quantitySummary: `${customer.estimatedQuantity} ${customer.estimatedUnit}`,
        region: customer.region,
        sourceLabel: LEAD_SOURCE_LABELS[customer.source] ?? customer.source,
        lastContactAt: customer.lastContactAt ?? now,
        notes: extraNotes?.trim() || customer.notes || undefined,
      };

      const activity: Activity = {
        id: `ACT-${Date.now()}`,
        customerId,
        type: 'stage_change',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `تم التعاقد وتحويل العميل إلى Odoo (من مرحلة «${oldLabel}»). أُوقفت مهام وتسلسلات المتابعة النشطة تلقائياً.${
          extraNotes?.trim() ? ` — ملاحظة التسليم: ${extraNotes.trim()}` : ''
        }`,
        metadata: {
          previousStage: customer.stage,
          newStage: 'handed_to_odoo',
        },
        isDemo: true,
      };

      return {
        ...current,
        customers: current.customers.map((c) => {
          if (c.id !== customerId) return c;
          return {
            ...c,
            stage: 'handed_to_odoo',
            closedAt: now,
            lastContactAt: now,
            firstContactedAt: c.firstContactedAt ?? now,
            lossReason: undefined,
            lossReasonDetails: undefined,
            odooHandover: handoverRecord,
            changeLogs: [
              {
                id: `chg-${Date.now()}`,
                timestamp: now,
                userId: actor.id,
                userName: actor.fullName,
                field: 'تسليم إلى Odoo',
                oldValue: oldLabel,
                newValue: newLabel,
              },
              ...c.changeLogs,
            ],
          };
        }),
        // Cancel open tasks for this lead so it exits My Daily Tasks immediately
        tasks: current.tasks.map((t) =>
          t.customerId === customerId && t.status !== 'completed' && t.status !== 'cancelled'
            ? { ...t, status: 'cancelled' as const }
            : t
        ),
        // Stop any active follow-up sequence enrollments
        followUpEnrollments: current.followUpEnrollments.map((enr) =>
          enr.customerId === customerId && enr.status === 'active'
            ? {
                ...enr,
                status: 'stopped_stage_changed' as const,
                stoppedAt: now,
                stoppedReason: 'تم التعاقد وتسليم العميل إلى Odoo — أُوقف التسلسل تلقائياً.',
              }
            : enr
        ),
        activities: [activity, ...current.activities],
      };
    });

    return { db };
  },

  /**
   * Formats a clean, price-free Arabic handover block ready for manual paste into Odoo CRM/ERP.
   */
  formatOdooHandoverCopyText(customer: Customer): string {
    const h = customer.odooHandover;
    const lines = [
      '=== بيانات تسليم عميل متعاقد إلى Odoo (MARASI PLUS CRM) ===',
      `الشركة / المشروع: ${customer.companyName}`,
      `اسم المسؤول: ${customer.fullName}`,
      `رقم الهاتف: ${customer.primaryPhone}`,
      `المنطقة / المحافظة: ${customer.region} — ${customer.governorate}`,
      `مصدر العميل: ${h?.sourceLabel ?? LEAD_SOURCE_LABELS[customer.source] ?? customer.source}${
        customer.campaignName ? ` (${customer.campaignName})` : ''
      }`,
      `المنتجات والاحتياج: ${h?.needSummary ?? 'منتجات أسمنتية'}`,
      `الكمية التقديرية: ${h?.quantitySummary ?? `${customer.estimatedQuantity} ${customer.estimatedUnit}`}`,
      `المندوب المسؤول: ${h?.repName ?? 'غير محدد'}`,
      `تاريخ التسليم إلى Odoo: ${formatDateTimeArabic(h?.handedOverAt ?? customer.closedAt)}`,
      `آخر تواصل مسجل: ${formatDateTimeArabic(h?.lastContactAt ?? customer.lastContactAt)}`,
      `ملاحظات التسليم: ${h?.notes || customer.notes || 'لا توجد ملاحظات إضافية'}`,
      'ملاحظة: تجهيز يدوي للنسخ إلى Odoo (لا توجد أسعار منشورة).',
    ];
    return lines.join('\n');
  },

  changeCustomerStage(
    input: StageChangeInput,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    if (input.newStage === 'handed_to_odoo') {
      return this.handoverToOdoo(input.customerId, actor, input.handoverNotes);
    }

    if (input.newStage === 'lost') {
      if (!input.lossReason) {
        return {
          db: storageService.loadDatabase(),
          error: 'يجب اختيار سبب الخسارة قبل نقل العميل إلى المرفوض / المفقود.',
        };
      }
      if (!input.lossReasonDetails || input.lossReasonDetails.trim().length < 4) {
        return {
          db: storageService.loadDatabase(),
          error: 'يرجى كتابة شرح تفصيلي لسبب الخسارة.',
        };
      }
    }

    const now = new Date().toISOString();
    const db = storageService.updateDatabase((current) => {
      const customer = current.customers.find((c) => c.id === input.customerId);
      if (!customer || customer.stage === input.newStage) return current;

      const oldLabel = PIPELINE_STAGE_META[customer.stage].label;
      const newLabel = PIPELINE_STAGE_META[input.newStage].label;
      const lossNote =
        input.newStage === 'lost' && input.lossReason
          ? ` — سبب الخسارة: ${LOSS_REASON_LABELS[input.lossReason]} (${input.lossReasonDetails?.trim()})`
          : '';

      const activity: Activity = {
        id: `ACT-${Date.now()}`,
        customerId: input.customerId,
        type: 'stage_change',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `تغيير مرحلة البيع من «${oldLabel}» إلى «${newLabel}»${lossNote}`,
        metadata: {
          previousStage: customer.stage,
          newStage: input.newStage,
        },
        isDemo: true,
      };

      return {
        ...current,
        customers: current.customers.map((c) => {
          if (c.id !== input.customerId) return c;
          return {
            ...c,
            stage: input.newStage,
            lossReason: input.newStage === 'lost' ? input.lossReason : undefined,
            lossReasonDetails:
              input.newStage === 'lost' ? input.lossReasonDetails?.trim() : undefined,
            closedAt: input.newStage === 'lost' ? now : c.closedAt,
            lastContactAt: now,
            firstContactedAt: c.firstContactedAt ?? now,
            changeLogs: [
              {
                id: `chg-${Date.now()}`,
                timestamp: now,
                userId: actor.id,
                userName: actor.fullName,
                field: 'مرحلة البيع',
                oldValue: oldLabel,
                newValue: newLabel,
              },
              ...c.changeLogs,
            ],
          };
        }),
        activities: [activity, ...current.activities],
      };
    });

    return { db };
  },

  logActivity(input: LogActivityInput, actor: User): CRMDatabase {
    const now = new Date().toISOString();
    const activity: Activity = {
      id: `ACT-${Date.now()}`,
      customerId: input.customerId,
      type: input.type,
      timestamp: now,
      userId: actor.id,
      userName: actor.fullName,
      notes: input.notes.trim(),
      outcome: input.outcome?.trim() || undefined,
      nextFollowUpAt: input.nextFollowUpAt || undefined,
      isDemo: true,
    };

    const isDirectContact = ['call', 'visit', 'whatsapp', 'quote_sent'].includes(input.type);

    return storageService.updateDatabase((db) => ({
      ...db,
      activities: [activity, ...db.activities],
      customers: db.customers.map((c) => {
        if (c.id !== input.customerId) return c;
        return {
          ...c,
          firstContactedAt:
            isDirectContact && !c.firstContactedAt ? now : c.firstContactedAt,
          lastContactAt: isDirectContact ? now : c.lastContactAt,
          nextFollowUpAt: input.nextFollowUpAt || c.nextFollowUpAt,
        };
      }),
    }));
  },

  upsertUser(input: UpsertUserInput): { db: CRMDatabase; error?: string } {
    const currentDb = storageService.loadDatabase();
    const cleanUsername = input.username.trim().toLowerCase();
    if (!cleanUsername || !input.fullName.trim()) {
      return { db: currentDb, error: 'اسم المستخدم والاسم الكامل حقول إلزامية.' };
    }

    const dupUser = currentDb.users.find(
      (u) => u.username.toLowerCase() === cleanUsername && u.id !== input.id
    );
    if (dupUser) {
      return { db: currentDb, error: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' };
    }

    const db = storageService.updateDatabase((state) => {
      if (input.id) {
        return {
          ...state,
          users: state.users.map((u) =>
            u.id === input.id
              ? {
                  ...u,
                  username: cleanUsername,
                  fullName: input.fullName.trim(),
                  role: input.role,
                  teamId: input.teamId || undefined,
                  phone: input.phone.trim(),
                  email: input.email.trim(),
                  assignedRegions: input.assignedRegions,
                  isActive: input.isActive,
                  maxCustomers: Math.max(1, Number(input.maxCustomers) || 25),
                  demoPasswordHash: input.password?.trim()
                    ? demoHashPassword(input.password.trim())
                    : u.demoPasswordHash,
                }
              : u
          ),
        };
      }

      const newUser: User = {
        id: `usr-${Date.now()}`,
        username: cleanUsername,
        demoPasswordHash: demoHashPassword(input.password?.trim() || 'demo123'),
        fullName: input.fullName.trim(),
        role: input.role,
        teamId: input.teamId || undefined,
        phone: input.phone.trim() || '01090000099',
        email: input.email.trim() || `${cleanUsername}@marasiplus-demo.eg`,
        assignedRegions: input.assignedRegions,
        isActive: input.isActive,
        maxCustomers: Math.max(1, Number(input.maxCustomers) || 25),
        isDemo: true,
      };
      return {
        ...state,
        users: [...state.users, newUser],
      };
    });

    return { db };
  },

  toggleUserActive(userId: string): CRMDatabase {
    return storageService.updateDatabase((db) => ({
      ...db,
      users: db.users.map((u) =>
        u.id === userId ? { ...u, isActive: !u.isActive } : u
      ),
    }));
  },

  deleteUser(userId: string): { db: CRMDatabase; error?: string } {
    const currentDb = storageService.loadDatabase();
    const target = currentDb.users.find((u) => u.id === userId);
    if (!target) return { db: currentDb };
    if (target.username === 'admin') {
      return { db: currentDb, error: 'لا يمكن حذف حساب السوبر أدمن الأساسي.' };
    }
    const db = storageService.updateDatabase((state) => ({
      ...state,
      users: state.users.filter((u) => u.id !== userId),
      customers: state.customers.map((c) =>
        c.assignedRepId === userId ? { ...c, assignedRepId: null } : c
      ),
    }));
    return { db };
  },
};
