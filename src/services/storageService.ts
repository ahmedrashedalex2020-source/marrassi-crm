import {
  CRMDatabase,
  Customer,
  FollowUpSequenceType,
  PipelineStage,
  RolePermissionsMatrix,
  SalesTarget,
} from '../types/models';
import { CRM_SCHEMA_VERSION, createSeedDatabase } from '../data/seedData';
import { LEAD_SOURCE_LABELS } from '../utils/formatters';

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionsMatrix = {
  SUPER_ADMIN: {
    takeLeads: true,
    callLeads: true,
    viewAllLeads: true,
    reassignLeads: true,
    manageUsers: true,
  },
  SALES_MANAGER: {
    takeLeads: true,
    callLeads: true,
    viewAllLeads: true,
    reassignLeads: true,
    manageUsers: false,
  },
  SALES_REPRESENTATIVE: {
    takeLeads: true,
    callLeads: true,
    viewAllLeads: false,
    reassignLeads: false,
    manageUsers: false,
  },
};

const STORAGE_KEY = 'marasi_plus_crm_db_v2';

type RemoteSyncHandler = ((db: CRMDatabase) => void) | null;
let remoteSyncHandler: RemoteSyncHandler = null;
const SESSION_KEY = 'marasi_plus_crm_demo_session_v2';

function normalizeDatabaseForLeadsScope(db: CRMDatabase): CRMDatabase {
  const defaults = createSeedDatabase();
  const productMap = new Map(db.products.map((p) => [p.id, p.name]));
  const userMap = new Map(db.users.map((u) => [u.id, u.fullName]));

  const validStages = new Set<string>([
    'new',
    'contacted',
    'qualification',
    'quote',
    'negotiation',
    'handed_to_odoo',
    'lost',
  ]);

  const normalizedCustomers: Customer[] = (db.customers ?? defaults.customers).map((c) => {
    const rawStage = String(c.stage);
    const isLegacyWon =
      rawStage === 'order' || rawStage === 'delivery' || rawStage === 'reorder';
    const stage: PipelineStage = isLegacyWon
      ? 'handed_to_odoo'
      : validStages.has(rawStage)
        ? (rawStage as PipelineStage)
        : 'new';

    const existingHandover = c.odooHandover;
    const odooHandover =
      stage === 'handed_to_odoo'
        ? existingHandover ?? {
            handedOverAt: c.closedAt ?? c.lastContactAt ?? c.createdAt,
            repId: c.assignedRepId ?? 'usr-admin',
            repName: c.assignedRepId ? userMap.get(c.assignedRepId) ?? 'غير محدد' : 'غير محدد',
            needSummary:
              c.requestedProducts
                .map((pid) => productMap.get(pid) ?? pid)
                .filter(Boolean)
                .join('، ') || 'منتجات أسمنتية',
            quantitySummary: `${c.estimatedQuantity} ${c.estimatedUnit}`,
            region: c.region,
            sourceLabel: LEAD_SOURCE_LABELS[c.source] ?? c.source,
            lastContactAt: c.lastContactAt,
            notes: c.notes,
          }
        : undefined;

    return {
      ...c,
      stage,
      estimatedBudgetEGP: undefined,
      odooHandover,
    };
  });

  const handedCustomerIds = new Set(
    normalizedCustomers.filter((c) => c.stage === 'handed_to_odoo').map((c) => c.id)
  );

  // Normalize tasks: exclude collection & post-contract delivery tasks and close tasks for handed_to_odoo leads
  const normalizedTasks = (db.tasks ?? defaults.tasks)
    .filter((t) => t.type !== 'collection' && t.type !== 'delivery_followup')
    .map((t) =>
      handedCustomerIds.has(t.customerId) && t.status !== 'completed' && t.status !== 'cancelled'
        ? { ...t, status: 'cancelled' as const }
        : t
    );

  // Normalize sequence configs & enrollments (replace legacy existing_customer with negotiation_closing)
  const validSeqTypes = new Set<FollowUpSequenceType>([
    'new_lead',
    'quote_followup',
    'negotiation_closing',
  ]);
  const rawConfigs =
    Array.isArray(db.followUpSequenceConfigs) && db.followUpSequenceConfigs.length > 0
      ? db.followUpSequenceConfigs
      : defaults.followUpSequenceConfigs;
  const normalizedConfigs = defaults.followUpSequenceConfigs.map((defCfg) => {
    const match = rawConfigs.find((rc) => rc.type === defCfg.type);
    return match ?? defCfg;
  });

  const normalizedEnrollments = (
    Array.isArray(db.followUpEnrollments) ? db.followUpEnrollments : defaults.followUpEnrollments
  ).map((enr) => {
    const rawType = String(enr.sequenceType);
    const seqType: FollowUpSequenceType = validSeqTypes.has(rawType as FollowUpSequenceType)
      ? (rawType as FollowUpSequenceType)
      : 'negotiation_closing';
    const isHanded = handedCustomerIds.has(enr.customerId);
    return {
      ...enr,
      sequenceType: seqType,
      status: isHanded && enr.status === 'active' ? ('stopped_stage_changed' as const) : enr.status,
      stoppedReason:
        isHanded && enr.status === 'active'
          ? 'تم التعاقد وتسليم العميل إلى Odoo — أُوقف التسلسل تلقائياً.'
          : enr.stoppedReason,
    };
  });

  const defaultUserMap = new Map(defaults.users.map((u) => [u.id, u]));
  const normalizedUsers = (db.users ?? defaults.users).map((u) => ({
    ...u,
    joinedAt: u.joinedAt ?? defaultUserMap.get(u.id)?.joinedAt,
  }));

  const teamNameMap = new Map((db.teams ?? defaults.teams).map((t) => [t.id, t.name]));
  const rawTargets =
    Array.isArray(db.salesTargets) && db.salesTargets.length > 0
      ? db.salesTargets
      : defaults.salesTargets;

  const normalizedTargets: SalesTarget[] = rawTargets.map((t) => {
    const fixedOwnerId =
      t.scope === 'team' && t.ownerId === 'team-west-central' ? 'team-west' : t.ownerId;
    const matchedDefault = defaults.salesTargets.find(
      (dt) => dt.scope === t.scope && dt.ownerId === fixedOwnerId
    );
    const resolvedName =
      t.scope === 'team' && fixedOwnerId
        ? teamNameMap.get(fixedOwnerId) ?? t.ownerName
        : t.scope === 'rep' && fixedOwnerId
          ? userMap.get(fixedOwnerId) ?? t.ownerName
          : t.ownerName;

    return {
      ...t,
      ownerId: fixedOwnerId,
      ownerName: resolvedName,
      targetSalesEGP: 0,
      targetContactedLeads:
        t.targetContactedLeads ??
        matchedDefault?.targetContactedLeads ??
        Math.max(1, Math.round(t.targetNewCustomers * 0.85)),
      targetCallsCount:
        t.targetCallsCount ??
        matchedDefault?.targetCallsCount ??
        Math.max(5, Math.round(t.targetNewCustomers * 2.5)),
      targetVisitsCount:
        t.targetVisitsCount ??
        matchedDefault?.targetVisitsCount ??
        Math.max(2, Math.round(t.targetNewCustomers * 0.5)),
      targetConversionRate:
        t.targetConversionRate ?? matchedDefault?.targetConversionRate ?? 35,
      targetFollowUpComplianceRate:
        t.targetFollowUpComplianceRate ?? matchedDefault?.targetFollowUpComplianceRate ?? 85,
    };
  });

  // Ensure team-cairo target also exists for the current month if missing from older localStorage
  const currentMonthKey = defaults.salesTargets[0]?.monthKey;
  if (
    currentMonthKey &&
    !normalizedTargets.some(
      (t) => t.monthKey === currentMonthKey && t.scope === 'team' && t.ownerId === 'team-cairo'
    )
  ) {
    const cairoDefault = defaults.salesTargets.find((dt) => dt.ownerId === 'team-cairo');
    if (cairoDefault) normalizedTargets.push(cairoDefault);
  }

  const rawWeights = db.performanceWeights;
  const weightsSum = rawWeights
    ? rawWeights.targetAchievement +
      rawWeights.conversionToOdoo +
      rawWeights.followUpCompliance +
      rawWeights.firstResponseSpeed +
      rawWeights.qualificationQuality
    : 0;
  const normalizedWeights =
    rawWeights && Math.round(weightsSum) === 100 ? rawWeights : defaults.performanceWeights;

  return {
    ...defaults,
    ...db,
    users: normalizedUsers,
    customers: normalizedCustomers,
    tasks: normalizedTasks,
    slaConfig: db.slaConfig ?? defaults.slaConfig,
    salesTargets: normalizedTargets,
    performanceWeights: normalizedWeights,
    dailyWorkLogs: Array.isArray(db.dailyWorkLogs) ? db.dailyWorkLogs : [],
    leadScoreProfiles:
      Array.isArray(db.leadScoreProfiles) && db.leadScoreProfiles.length > 0
        ? db.leadScoreProfiles
        : defaults.leadScoreProfiles,
    followUpSequenceConfigs: normalizedConfigs,
    followUpEnrollments: normalizedEnrollments,
    fieldVisits:
      Array.isArray(db.fieldVisits) && db.fieldVisits.length > 0
        ? db.fieldVisits
        : defaults.fieldVisits,
    aiCoachAnalyses: Array.isArray(db.aiCoachAnalyses)
      ? db.aiCoachAnalyses
      : defaults.aiCoachAnalyses,
    salesObjections:
      Array.isArray(db.salesObjections) && db.salesObjections.length > 0
        ? db.salesObjections
        : defaults.salesObjections,
    salesBestPractices:
      Array.isArray(db.salesBestPractices) && db.salesBestPractices.length > 0
        ? db.salesBestPractices
        : defaults.salesBestPractices,
    salesTemplates:
      Array.isArray(db.salesTemplates) && db.salesTemplates.length > 0
        ? db.salesTemplates
        : defaults.salesTemplates,
    forecastStageProbabilities: db.forecastStageProbabilities
      ? {
          new: Number.isFinite(db.forecastStageProbabilities.new)
            ? Math.min(100, Math.max(0, db.forecastStageProbabilities.new))
            : defaults.forecastStageProbabilities.new,
          contacted: Number.isFinite(db.forecastStageProbabilities.contacted)
            ? Math.min(100, Math.max(0, db.forecastStageProbabilities.contacted))
            : defaults.forecastStageProbabilities.contacted,
          qualification: Number.isFinite(db.forecastStageProbabilities.qualification)
            ? Math.min(100, Math.max(0, db.forecastStageProbabilities.qualification))
            : defaults.forecastStageProbabilities.qualification,
          quote: Number.isFinite(db.forecastStageProbabilities.quote)
            ? Math.min(100, Math.max(0, db.forecastStageProbabilities.quote))
            : defaults.forecastStageProbabilities.quote,
          negotiation: Number.isFinite(db.forecastStageProbabilities.negotiation)
            ? Math.min(100, Math.max(0, db.forecastStageProbabilities.negotiation))
            : defaults.forecastStageProbabilities.negotiation,
          updatedAt: db.forecastStageProbabilities.updatedAt,
          updatedByName: db.forecastStageProbabilities.updatedByName,
        }
      : defaults.forecastStageProbabilities,
    dismissedDuplicatePairs: Array.isArray(db.dismissedDuplicatePairs)
      ? db.dismissedDuplicatePairs
      : [],
    coachingPlans:
      Array.isArray(db.coachingPlans) && db.coachingPlans.length > 0
        ? db.coachingPlans
        : defaults.coachingPlans,
    gamificationSettings: db.gamificationSettings ?? defaults.gamificationSettings,
    gamificationAchievements: Array.isArray(db.gamificationAchievements)
      ? db.gamificationAchievements
      : defaults.gamificationAchievements,
    rolePermissions: {
      SUPER_ADMIN: {
        ...DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN,
        ...(db.rolePermissions?.SUPER_ADMIN ?? {}),
        manageUsers: true,
      },
      SALES_MANAGER: {
        ...DEFAULT_ROLE_PERMISSIONS.SALES_MANAGER,
        ...(db.rolePermissions?.SALES_MANAGER ?? {}),
      },
      SALES_REPRESENTATIVE: {
        ...DEFAULT_ROLE_PERMISSIONS.SALES_REPRESENTATIVE,
        ...(db.rolePermissions?.SALES_REPRESENTATIVE ?? {}),
      },
    },
    quotes: (db.quotes ?? defaults.quotes).map((q) => ({
      ...q,
      productsSubtotalEGP: 0,
      discountEGP: 0,
      transportCostEGP: 0,
      grandTotalEGP: 0,
      items: q.items.map((it) => ({ ...it, unitPriceEGP: 0, lineTotalEGP: 0 })),
    })),
  };
}

/**
 * StorageService — Abstracted persistence adapter.
 * Currently backed by browser LocalStorage for the Frontend-only DEMO build.
 * Future Backend migration: replace load/save/update with async REST API calls
 * against your Node/Express/Postgres backend while keeping service contracts intact.
 */
export const storageService = {
  loadDatabase(): CRMDatabase {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = normalizeDatabaseForLeadsScope(createSeedDatabase());
        this.saveDatabase(seed);
        return seed;
      }
      const parsed = JSON.parse(raw) as Partial<CRMDatabase>;
      if (!parsed || parsed.schemaVersion !== CRM_SCHEMA_VERSION || !Array.isArray(parsed.customers)) {
        const seed = normalizeDatabaseForLeadsScope(createSeedDatabase());
        this.saveDatabase(seed);
        return seed;
      }
      return normalizeDatabaseForLeadsScope(parsed as CRMDatabase);
    } catch {
      const seed = normalizeDatabaseForLeadsScope(createSeedDatabase());
      this.saveDatabase(seed);
      return seed;
    }
  },

  saveDatabase(db: CRMDatabase): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Ignore quota errors in restricted iframe sandboxes
    }
    try {
      remoteSyncHandler?.(db);
    } catch {
      // Remote sync is best-effort
    }
  },

  setRemoteSyncHandler(handler: RemoteSyncHandler): void {
    remoteSyncHandler = handler;
  },

  updateDatabase(updater: (db: CRMDatabase) => CRMDatabase): CRMDatabase {
    const current = this.loadDatabase();
    const next = updater(current);
    this.saveDatabase(next);
    return next;
  },

  resetToSeedData(): CRMDatabase {
    const seed = normalizeDatabaseForLeadsScope(createSeedDatabase());
    this.saveDatabase(seed);
    return seed;
  },

  getStorageSizeKB(): number {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY) || '';
      return Math.round((new Blob([raw]).size / 1024) * 10) / 10;
    } catch {
      return 0;
    }
  },

  saveSessionUserId(userId: string | null): void {
    try {
      if (userId) {
        window.localStorage.setItem(SESSION_KEY, userId);
      } else {
        window.localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore
    }
  },

  loadSessionUserId(): string | null {
    try {
      return window.localStorage.getItem(SESSION_KEY);
    } catch {
      return null;
    }
  },
};
