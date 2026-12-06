import {
  Activity,
  CRMDatabase,
  Customer,
  CustomerChangeLog,
  CustomerType,
  LeadSource,
  PipelineStage,
  PriorityLevel,
  User,
} from '../types/models';
import {
  CUSTOMER_TYPE_LABELS,
  LEAD_SOURCE_LABELS,
  normalizeEgyptPhone,
  PRIORITY_META,
} from '../utils/formatters';
import { assignmentService } from './assignmentService';
import { storageService } from './storageService';
import { deleteCustomerFromFirestore } from './firestoreSyncService';

export interface CreateCustomerInput {
  fullName: string;
  primaryPhone: string;
  secondaryPhone?: string;
  companyName: string;
  customerType: CustomerType;
  governorate: string;
  city: string;
  region: string;
  address: string;
  source: LeadSource;
  campaignName?: string;
  adName?: string;
  metaLeadId?: string;
  assignedRepId?: string | null;
  priority: PriorityLevel;
  requestedProducts: string[];
  estimatedQuantity: number;
  estimatedUnit: string;
  expectedPurchaseDate?: string;
  estimatedBudgetEGP?: number;
  notes: string;
  stage?: PipelineStage;
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  existingCustomer?: Customer;
  normalizedPhone: string;
}

/**
 * CustomerService — Role-scoped customer queries, Egyptian phone deduplication,
 * field-level audit history, and future REST API boundary.
 *
 * SECURITY NOTE: Role scoping here is UI-layer only for the Frontend DEMO.
 * Production deployments MUST enforce row-level access controls on the Backend.
 */
export const customerService = {
  /** Returns all customers accessible to the current user based on role/team. */
  getAccessibleCustomers(db: CRMDatabase, currentUser: User): Customer[] {
    if (currentUser.role === 'SUPER_ADMIN') {
      return db.customers;
    }

    if (currentUser.role === 'SALES_MANAGER') {
      const teamMemberIds = new Set(
        db.users
          .filter((u) => u.teamId && u.teamId === currentUser.teamId)
          .map((u) => u.id)
      );
      teamMemberIds.add(currentUser.id);

      const managedTeam = db.teams.find((t) => t.id === currentUser.teamId);
      const teamRegions = new Set(managedTeam?.regions ?? currentUser.assignedRegions);

      return db.customers.filter((c) => {
        if (c.assignedRepId && teamMemberIds.has(c.assignedRepId)) return true;
        // Allow manager to see unassigned leads within their team's regions
        if (c.assignedRepId === null && teamRegions.has(c.region)) return true;
        return false;
      });
    }

    // SALES_REPRESENTATIVE: strictly own assigned customers only
    return db.customers.filter((c) => c.assignedRepId === currentUser.id);
  },

  checkDuplicateByPhone(
    db: CRMDatabase,
    rawPhone: string,
    excludeCustomerId?: string
  ): DuplicateCheckResult {
    const normalizedPhone = normalizeEgyptPhone(rawPhone);
    if (!normalizedPhone || normalizedPhone.length < 8) {
      return { isDuplicate: false, normalizedPhone };
    }
    const existingCustomer = db.customers.find(
      (c) =>
        c.id !== excludeCustomerId &&
        (c.normalizedPhone === normalizedPhone ||
          (c.secondaryPhone && normalizeEgyptPhone(c.secondaryPhone) === normalizedPhone))
    );
    return {
      isDuplicate: Boolean(existingCustomer),
      existingCustomer,
      normalizedPhone,
    };
  },

  createCustomer(
    input: CreateCustomerInput,
    actor: User,
    options?: { skipDuplicateCheck?: boolean }
  ): { db: CRMDatabase; customer?: Customer; duplicate?: Customer } {
    const currentDb = storageService.loadDatabase();
    if (!options?.skipDuplicateCheck) {
      const dup = this.checkDuplicateByPhone(currentDb, input.primaryPhone);
      if (dup.isDuplicate && dup.existingCustomer) {
        return { db: currentDb, duplicate: dup.existingCustomer };
      }
    }

    const now = new Date().toISOString();
    const maxNum = currentDb.customers.reduce((max, c) => {
      const n = parseInt(c.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 1032);
    const newId = `CUS-${maxNum + 1}`;

    // Determine assignee
    let assignedRepId: string | null;
    let assignmentMethod = currentDb.assignmentSettings.method;
    let assignmentReason = 'تعيين مباشر عند إنشاء العميل';
    let nextRRIndex = currentDb.assignmentSettings.lastRoundRobinRepIndex;

    if (actor.role === 'SALES_REPRESENTATIVE') {
      // Rep creating a lead gets assigned to themselves
      assignedRepId = actor.id;
      assignmentMethod = 'manual';
      assignmentReason = `تم الإنشاء والإسناد مباشرة بواسطة المندوب ${actor.fullName}`;
    } else if (input.assignedRepId !== undefined) {
      assignedRepId = input.assignedRepId;
      assignmentMethod = 'manual';
      const rep = currentDb.users.find((u) => u.id === assignedRepId);
      assignmentReason = rep
        ? `تم الإسناد اليدوي إلى ${rep.fullName}`
        : 'تم وضعه في قائمة غير الموزعين';
    } else {
      const decision = assignmentService.decideAssignee(currentDb, input.region);
      assignedRepId = decision.repId;
      assignmentMethod = decision.method;
      assignmentReason = decision.reason;
      nextRRIndex = decision.nextRoundRobinIndex;
    }

    const customer: Customer = {
      id: newId,
      fullName: input.fullName.trim(),
      primaryPhone: input.primaryPhone.trim(),
      normalizedPhone: normalizeEgyptPhone(input.primaryPhone),
      secondaryPhone: input.secondaryPhone?.trim() || undefined,
      companyName: input.companyName.trim() || 'عميل مباشر',
      customerType: input.customerType,
      governorate: input.governorate,
      city: input.city.trim() || input.region,
      region: input.region,
      address: input.address.trim() || `${input.region} — ${input.governorate}`,
      source: input.source,
      campaignName: input.campaignName?.trim() || undefined,
      adName: input.adName?.trim() || undefined,
      metaLeadId: input.metaLeadId?.trim() || undefined,
      createdAt: now,
      assignedRepId,
      assignedAt: assignedRepId ? now : undefined,
      assignmentMethod,
      stage: input.stage ?? 'new',
      priority: input.priority,
      requestedProducts:
        input.requestedProducts.length > 0 ? input.requestedProducts : ['PRD-01'],
      estimatedQuantity: Math.max(0, Number(input.estimatedQuantity) || 0),
      estimatedUnit: input.estimatedUnit || 'ألف طوبة',
      expectedPurchaseDate: input.expectedPurchaseDate || undefined,
      estimatedBudgetEGP: undefined,
      notes: input.notes.trim(),
      changeLogs: [
        {
          id: `chg-${Date.now()}`,
          timestamp: now,
          userId: actor.id,
          userName: actor.fullName,
          field: 'إنشاء السجل',
          oldValue: '—',
          newValue: assignmentReason,
        },
      ],
      isDemo: true,
    };

    const createdActivity: Activity = {
      id: `ACT-${Date.now()}`,
      customerId: newId,
      type: 'created',
      timestamp: now,
      userId: actor.id,
      userName: actor.fullName,
      notes: `إنشاء سجل العميل (${LEAD_SOURCE_LABELS[input.source]}). ${assignmentReason}`,
      isDemo: true,
    };

    const nextDb = storageService.updateDatabase((db) => ({
      ...db,
      customers: [customer, ...db.customers],
      activities: [createdActivity, ...db.activities],
      assignmentSettings: {
        ...db.assignmentSettings,
        lastRoundRobinRepIndex: nextRRIndex,
      },
    }));

    return { db: nextDb, customer };
  },

  updateCustomer(
    customerId: string,
    patch: Partial<
      Pick<
        Customer,
        | 'fullName'
        | 'primaryPhone'
        | 'secondaryPhone'
        | 'companyName'
        | 'customerType'
        | 'governorate'
        | 'city'
        | 'region'
        | 'address'
        | 'source'
        | 'priority'
        | 'requestedProducts'
        | 'estimatedQuantity'
        | 'estimatedUnit'
        | 'expectedPurchaseDate'
        | 'estimatedBudgetEGP'
        | 'nextFollowUpAt'
        | 'notes'
      >
    >,
    actor: User
  ): { db: CRMDatabase; duplicate?: Customer } {
    const currentDb = storageService.loadDatabase();
    if (patch.primaryPhone) {
      const dup = this.checkDuplicateByPhone(currentDb, patch.primaryPhone, customerId);
      if (dup.isDuplicate && dup.existingCustomer) {
        return { db: currentDb, duplicate: dup.existingCustomer };
      }
    }

    const now = new Date().toISOString();
    const nextDb = storageService.updateDatabase((db) => {
      const existing = db.customers.find((c) => c.id === customerId);
      if (!existing) return db;

      const newLogs: CustomerChangeLog[] = [];
      const recordChange = (field: string, oldVal: string, newVal: string) => {
        if (oldVal !== newVal) {
          newLogs.push({
            id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: now,
            userId: actor.id,
            userName: actor.fullName,
            field,
            oldValue: oldVal || '—',
            newValue: newVal || '—',
          });
        }
      };

      if (patch.fullName !== undefined) recordChange('الاسم', existing.fullName, patch.fullName);
      if (patch.primaryPhone !== undefined)
        recordChange('رقم الهاتف', existing.primaryPhone, patch.primaryPhone);
      if (patch.companyName !== undefined)
        recordChange('الشركة', existing.companyName, patch.companyName);
      if (patch.region !== undefined) recordChange('المنطقة', existing.region, patch.region);
      if (patch.customerType !== undefined)
        recordChange(
          'نوع العميل',
          CUSTOMER_TYPE_LABELS[existing.customerType],
          CUSTOMER_TYPE_LABELS[patch.customerType]
        );
      if (patch.priority !== undefined)
        recordChange(
          'الأولوية',
          PRIORITY_META[existing.priority].label,
          PRIORITY_META[patch.priority].label
        );
      if (patch.notes !== undefined) recordChange('الملاحظات', existing.notes, patch.notes);

      const updated: Customer = {
        ...existing,
        ...patch,
        normalizedPhone: patch.primaryPhone
          ? normalizeEgyptPhone(patch.primaryPhone)
          : existing.normalizedPhone,
        changeLogs: [...newLogs, ...existing.changeLogs],
      };

      return {
        ...db,
        customers: db.customers.map((c) => (c.id === customerId ? updated : c)),
      };
    });

    return { db: nextDb };
  },

  deleteCustomer(customerId: string): CRMDatabase {
    void deleteCustomerFromFirestore(customerId);
    return storageService.updateDatabase((db) => ({
      ...db,
      customers: db.customers.filter((c) => c.id !== customerId),
      activities: db.activities.filter((a) => a.customerId !== customerId),
      tasks: db.tasks.filter((t) => t.customerId !== customerId),
    }));
  },

  importDemoBatch(actor: User): { db: CRMDatabase; added: number; skippedDuplicates: number } {
    const sampleBatch: CreateCustomerInput[] = [
      {
        fullName: 'م. تامر عبد الحميد',
        primaryPhone: '01150009001',
        companyName: 'شركة الديار للإنشاءات — استيراد تجريبي',
        customerType: 'contractor',
        governorate: 'الجيزة',
        city: 'الشيخ زايد',
        region: 'الشيخ زايد',
        address: 'زايد الجديدة — الحي الخامس',
        source: 'facebook_lead_form',
        campaignName: 'استيراد تجريبي CSV',
        priority: 'high',
        requestedProducts: ['PRD-01', 'PRD-02'],
        estimatedQuantity: 150,
        estimatedUnit: 'ألف طوبة',
        notes: 'سجل تجريبي مستورد لاختبار التوزيع ومنع التكرار.',
      },
      {
        fullName: 'أ. مجدي العطار',
        primaryPhone: '01270009002',
        companyName: 'مؤسسة العطار لمواد البناء — استيراد تجريبي',
        customerType: 'trader',
        governorate: 'القاهرة',
        city: 'بدر',
        region: 'القاهرة',
        address: 'المنطقة الصناعية بمدينة بدر',
        source: 'whatsapp',
        priority: 'medium',
        requestedProducts: ['PRD-04'],
        estimatedQuantity: 80,
        estimatedUnit: 'ألف طوبة',
        notes: 'سجل تجريبي مستورد عبر نموذج الاستيراد السريع.',
      },
    ];

    let added = 0;
    let skippedDuplicates = 0;
    let latestDb = storageService.loadDatabase();

    for (const item of sampleBatch) {
      const res = this.createCustomer(item, actor);
      latestDb = res.db;
      if (res.duplicate) skippedDuplicates += 1;
      else added += 1;
    }

    return { db: latestDb, added, skippedDuplicates };
  },
};
