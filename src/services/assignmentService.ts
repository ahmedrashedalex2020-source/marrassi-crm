import {
  Activity,
  AssignmentMethod,
  AssignmentSettings,
  CRMDatabase,
  User,
} from '../types/models';
import { storageService } from './storageService';

export interface AssignmentDecision {
  repId: string | null;
  method: AssignmentMethod;
  reason: string;
  nextRoundRobinIndex: number;
}

/**
 * AssignmentService — Lead distribution engine.
 * Supports:
 * 1. Region-based (active rep covering region with fewest open customers -> fallback Round Robin)
 * 2. Round Robin across active sales reps under max capacity
 * 3. Manual queue (assignedRepId = null until Manager/Admin assigns)
 */
export const assignmentService = {
  getSettings(db?: CRMDatabase): AssignmentSettings {
    const database = db ?? storageService.loadDatabase();
    return database.assignmentSettings;
  },

  updateMethod(method: AssignmentMethod): CRMDatabase {
    return storageService.updateDatabase((db) => ({
      ...db,
      assignmentSettings: {
        ...db.assignmentSettings,
        method,
      },
    }));
  },

  decideAssignee(db: CRMDatabase, region: string, overrideMethod?: AssignmentMethod): AssignmentDecision {
    const method = overrideMethod ?? db.assignmentSettings.method;
    const activeReps = db.users.filter(
      (u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive
    );

    if (method === 'manual' || activeReps.length === 0) {
      return {
        repId: null,
        method: 'manual',
        reason:
          activeReps.length === 0
            ? 'لا يوجد مندوب نشط متاح — وُضع العميل في قائمة غير الموزعين.'
            : 'التوزيع اليدوي مفعل — ينتظر إسناد مدير المبيعات.',
        nextRoundRobinIndex: db.assignmentSettings.lastRoundRobinRepIndex,
      };
    }

    const getLoad = (repId: string) =>
      db.customers.filter(
        (c) => c.assignedRepId === repId && c.stage !== 'lost'
      ).length;

    const withinCapacity = (u: User) => getLoad(u.id) < u.maxCustomers;

    if (method === 'region') {
      const regionMatches = activeReps.filter(
        (u) => u.assignedRegions.includes(region) && withinCapacity(u)
      );
      if (regionMatches.length > 0) {
        const chosen = [...regionMatches].sort((a, b) => getLoad(a.id) - getLoad(b.id))[0];
        return {
          repId: chosen.id,
          method: 'region',
          reason: `توزيع تلقائي حسب المنطقة (${region}) — الأقل حملاً (${getLoad(chosen.id)} عميل).`,
          nextRoundRobinIndex: db.assignmentSettings.lastRoundRobinRepIndex,
        };
      }
      // Fallback to Round Robin if no active rep covers that region
    }

    const eligibleReps = activeReps.filter(withinCapacity);
    const pool = eligibleReps.length > 0 ? eligibleReps : activeReps;
    const idx = db.assignmentSettings.lastRoundRobinRepIndex % pool.length;
    const chosen = pool[idx];

    return {
      repId: chosen.id,
      method: 'round_robin',
      reason:
        method === 'region'
          ? `لم يتوفر مندوب مخصص لمنطقة (${region}) — تم التوزيع تلقائياً بنظام Round Robin.`
          : 'توزيع تلقائي بالتناوب (Round Robin) على المندوبين النشطين.',
      nextRoundRobinIndex: (idx + 1) % pool.length,
    };
  },

  reassignCustomer(
    customerId: string,
    newRepId: string | null,
    actor: User
  ): CRMDatabase {
    return storageService.updateDatabase((db) => {
      const target = db.customers.find((c) => c.id === customerId);
      if (!target) return db;

      const oldRep = db.users.find((u) => u.id === target.assignedRepId);
      const newRep = db.users.find((u) => u.id === newRepId);
      const now = new Date().toISOString();

      const activity: Activity = {
        id: `ACT-${Date.now()}`,
        customerId,
        type: 'assigned',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: newRep
          ? `إعادة إسناد العميل إلى ${newRep.fullName} (توزيع يدوي).`
          : 'نقل العميل إلى قائمة غير الموزعين.',
        isDemo: true,
      };

      return {
        ...db,
        customers: db.customers.map((c) =>
          c.id === customerId
            ? {
                ...c,
                assignedRepId: newRepId,
                assignedAt: now,
                assignmentMethod: 'manual',
                changeLogs: [
                  {
                    id: `chg-${Date.now()}`,
                    timestamp: now,
                    userId: actor.id,
                    userName: actor.fullName,
                    field: 'المندوب المسؤول',
                    oldValue: oldRep?.fullName ?? 'غير موزع',
                    newValue: newRep?.fullName ?? 'غير موزع',
                  },
                  ...c.changeLogs,
                ],
              }
            : c
        ),
        activities: [activity, ...db.activities],
      };
    });
  },
};
