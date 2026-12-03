import {
  CRMDatabase,
  GamificationAchievement,
  GamificationBadgeCode,
  User,
} from '../types/models';
import { generateUUID } from '../utils/formatters';
import { storageService } from './storageService';

export interface GamificationCriterion {
  key: string;
  label: string;
  weightPercent: number;
  explanation: string;
}

export const GAMIFICATION_CRITERIA: GamificationCriterion[] = [
  {
    key: 'followup_compliance',
    label: 'الالتزام بالمتابعة في موعدها',
    weightPercent: 25,
    explanation: 'نسبة المهام المستحقة التي أُغلقت في موعدها الفعلي — يقيس الانضباط لا كثرة المهام الوهمية.',
  },
  {
    key: 'conversion_rate',
    label: 'معدل التحويل إلى Odoo',
    weightPercent: 25,
    explanation: 'نسبة الصفقات المؤكدة والمُسلَّمة إلى Odoo من إجمالي الفرص المغلقة.',
  },
  {
    key: 'first_response',
    label: 'سرعة الاستجابة الأولى (SLA)',
    weightPercent: 20,
    explanation: 'متوسط سرعة التواصل الأول مع عميل السوشيال ميديا الجديد مقارنة بساعات العمل.',
  },
  {
    key: 'odoo_volume',
    label: 'حجم التعاقدات والكميات المُسلَّمة لـ Odoo',
    weightPercent: 20,
    explanation: 'عدد التعاقدات المؤكدة والكميات المسلّمة إلى Odoo (بدون أي أسعار منشورة).',
  },
  {
    key: 'improvement',
    label: 'التحسن مقارنة بالفترة السابقة',
    weightPercent: 10,
    explanation: 'مدى التقدم الفعلي في التأهيل والإغلاق مقارنة بالأسبوع السابق.',
  },
];

export interface GamificationBadgeMeta {
  code: GamificationBadgeCode;
  title: string;
  description: string;
}

export const GAMIFICATION_BADGES: Record<GamificationBadgeCode, GamificationBadgeMeta> = {
  fastest_response: {
    code: 'fastest_response',
    title: 'أسرع استجابة',
    description: 'أسرع متوسط زمن تواصل أول مع العملاء الجدد.',
  },
  followup_champion: {
    code: 'followup_champion',
    title: 'أعلى التزام بالمتابعة',
    description: 'أعلى نسبة التزام بإغلاق مهام المتابعة في موعدها.',
  },
  odoo_volume_leader: {
    code: 'odoo_volume_leader',
    title: 'أعلى حجم تعاقدات (Odoo)',
    description: 'أكبر عدد صفقات مؤكدة وكميات مُسلَّمة إلى Odoo (بدون أسعار).',
  },
  top_converter: {
    code: 'top_converter',
    title: 'أفضل معدل تحويل',
    description: 'أعلى نسبة تحويل للفرص إلى تعاقدات مؤكدة في Odoo.',
  },
  lead_qualifier: {
    code: 'lead_qualifier',
    title: 'أكثر عملاء جدد تم تأهيلهم',
    description: 'أعلى عدد عملاء محتملين تم تأهيلهم ونقلهم لمراحل متقدمة ببيانات مكتملة.',
  },
  most_improved: {
    code: 'most_improved',
    title: 'أفضل تحسن أسبوعي',
    description: 'أكبر تحسن ملموس في التقدم والتحويل مقارنة بالفترة السابقة.',
  },
};

export interface RepLeaderboardEntry {
  rank: number;
  rep: User;
  teamName: string;
  overallScore: number; // 0..100 transparent weighted composite
  followUpCompliancePct: number;
  conversionRatePct: number;
  avgFirstResponseHours: number | null;
  handedToOdooCount: number;
  qualifiedLeadsCount: number;
  improvementDelta: number; // +N vs previous week
  earnedBadges: GamificationBadgeCode[];
  breakdown: {
    followUpPoints: number;
    conversionPoints: number;
    responsePoints: number;
    volumePoints: number;
    improvementPoints: number;
  };
}

export interface WeeklyAchievementHighlight {
  badgeCode: GamificationBadgeCode;
  title: string;
  winnerRepId: string | null;
  winnerRepName: string;
  metricSummary: string;
}

export interface GamificationOverview {
  enabled: boolean;
  criteria: GamificationCriterion[];
  leaderboard: RepLeaderboardEntry[];
  weeklyHighlights: WeeklyAchievementHighlight[];
  savedAchievements: GamificationAchievement[];
}

/**
 * GamificationService — Optional, transparent, anti-gaming sales motivation engine.
 * Never ranks by raw call/activity counts and never displays prices.
 */
export const gamificationService = {
  toggleEnabled(enabled: boolean, actor: User): CRMDatabase {
    return storageService.updateDatabase((db) => ({
      ...db,
      gamificationSettings: {
        enabled,
        updatedAt: new Date().toISOString(),
        updatedByName: actor.fullName,
      },
    }));
  },

  awardAchievement(
    input: {
      repId: string;
      badgeCode: GamificationBadgeCode;
      periodLabel: string;
      evidenceNote: string;
    },
    actor: User
  ): CRMDatabase {
    const currentDb = storageService.loadDatabase();
    const rep = currentDb.users.find((u) => u.id === input.repId);
    if (!rep) return currentDb;

    const record: GamificationAchievement = {
      id: generateUUID(),
      repId: rep.id,
      repName: rep.fullName,
      badgeCode: input.badgeCode,
      badgeTitle: GAMIFICATION_BADGES[input.badgeCode].title,
      periodLabel: input.periodLabel.trim() || 'الأسبوع الحالي',
      evidenceNote: input.evidenceNote.trim() || GAMIFICATION_BADGES[input.badgeCode].description,
      awardedByName: actor.fullName,
      awardedAt: new Date().toISOString(),
      isDemo: true,
    };

    return storageService.updateDatabase((db) => ({
      ...db,
      gamificationAchievements: [record, ...(db.gamificationAchievements ?? [])],
    }));
  },

  computeOverview(db: CRMDatabase, currentUser: User): GamificationOverview {
    const nowMs = Date.now();
    const oneWeekMs = 7 * 86400000;
    const teamMap = new Map(db.teams.map((t) => [t.id, t.name]));

    let reps = db.users.filter((u) => u.isActive && u.role === 'SALES_REPRESENTATIVE');
    if (currentUser.role === 'SALES_MANAGER' && currentUser.teamId) {
      const teamReps = reps.filter((u) => u.teamId === currentUser.teamId);
      if (teamReps.length > 0) reps = teamReps;
    }

    const rawStats = reps.map((rep) => {
      const custs = db.customers.filter((c) => c.assignedRepId === rep.id);
      const handed = custs.filter((c) => c.stage === 'handed_to_odoo');
      const lost = custs.filter((c) => c.stage === 'lost');
      const qualified = custs.filter((c) =>
        ['qualification', 'quote', 'negotiation', 'handed_to_odoo'].includes(c.stage)
      );

      // Follow-up compliance (quality, NOT raw task spam)
      const repTasks = db.tasks.filter((t) => t.assignedUserId === rep.id && t.status !== 'cancelled');
      const dueTasks = repTasks.filter((t) => new Date(t.dueDate).getTime() <= nowMs);
      const completedOnTime = dueTasks.filter((t) => t.status === 'completed').length;
      const followUpCompliancePct =
        dueTasks.length > 0 ? Math.round((completedOnTime / dueTasks.length) * 100) : 85;

      // Conversion rate to Odoo
      const closedTotal = handed.length + lost.length;
      const conversionRatePct =
        closedTotal > 0 ? Math.round((handed.length / closedTotal) * 100) : 0;

      // Average first response time (hours)
      const respHours = custs
        .filter((c) => c.firstContactedAt)
        .map((c) =>
          Math.max(
            0,
            (new Date(c.firstContactedAt!).getTime() - new Date(c.createdAt).getTime()) / 3600000
          )
        );
      const avgFirstResponseHours =
        respHours.length > 0
          ? Math.round((respHours.reduce((s, v) => s + v, 0) / respHours.length) * 10) / 10
          : null;

      // Week-over-week improvement (meaningful stage advances / qualified leads / handovers — NOT raw calls)
      const progressThisWeek = custs.filter((c) => {
        const ts = new Date(c.closedAt ?? c.lastContactAt ?? c.createdAt).getTime();
        return (
          nowMs - ts <= oneWeekMs &&
          ['qualification', 'quote', 'negotiation', 'handed_to_odoo'].includes(c.stage)
        );
      }).length;
      const progressPrevWeek = custs.filter((c) => {
        const ts = new Date(c.closedAt ?? c.lastContactAt ?? c.createdAt).getTime();
        return (
          nowMs - ts > oneWeekMs &&
          nowMs - ts <= 2 * oneWeekMs &&
          ['qualification', 'quote', 'negotiation', 'handed_to_odoo'].includes(c.stage)
        );
      }).length;
      const improvementDelta = progressThisWeek - progressPrevWeek;

      return {
        rep,
        teamName: rep.teamId ? teamMap.get(rep.teamId) ?? 'فريق المبيعات' : 'فريق المبيعات',
        followUpCompliancePct,
        conversionRatePct,
        avgFirstResponseHours,
        handedToOdooCount: handed.length,
        qualifiedLeadsCount: qualified.length,
        improvementDelta,
      };
    });

    const maxHanded = Math.max(1, ...rawStats.map((s) => s.handedToOdooCount));

    // Determine winners for the 6 weekly highlights
    const fastest = [...rawStats]
      .filter((s) => s.avgFirstResponseHours !== null)
      .sort((a, b) => (a.avgFirstResponseHours ?? 999) - (b.avgFirstResponseHours ?? 999))[0];
    const bestFollowUp = [...rawStats].sort(
      (a, b) => b.followUpCompliancePct - a.followUpCompliancePct
    )[0];
    const topVolume = [...rawStats].sort((a, b) => b.handedToOdooCount - a.handedToOdooCount)[0];
    const topConverter = [...rawStats].sort((a, b) => b.conversionRatePct - a.conversionRatePct)[0];
    const topQualifier = [...rawStats].sort(
      (a, b) => b.qualifiedLeadsCount - a.qualifiedLeadsCount
    )[0];
    const mostImproved = [...rawStats].sort((a, b) => b.improvementDelta - a.improvementDelta)[0];

    const leaderboard: RepLeaderboardEntry[] = rawStats
      .map((s) => {
        const responseScore =
          s.avgFirstResponseHours === null
            ? 50
            : s.avgFirstResponseHours <= 1
              ? 100
              : s.avgFirstResponseHours <= 2
                ? 85
                : s.avgFirstResponseHours <= 4
                  ? 65
                  : 40;
        const volumeScore = Math.round((s.handedToOdooCount / maxHanded) * 100);
        const improvementScore = Math.min(100, Math.max(30, 60 + s.improvementDelta * 15));

        const followUpPoints = Math.round((s.followUpCompliancePct * 0.25) * 10) / 10;
        const conversionPoints = Math.round((s.conversionRatePct * 0.25) * 10) / 10;
        const responsePoints = Math.round((responseScore * 0.2) * 10) / 10;
        const volumePoints = Math.round((volumeScore * 0.2) * 10) / 10;
        const improvementPoints = Math.round((improvementScore * 0.1) * 10) / 10;

        const overallScore = Math.round(
          followUpPoints + conversionPoints + responsePoints + volumePoints + improvementPoints
        );

        const earnedBadges: GamificationBadgeCode[] = [];
        if (fastest && fastest.rep.id === s.rep.id) earnedBadges.push('fastest_response');
        if (bestFollowUp && bestFollowUp.rep.id === s.rep.id)
          earnedBadges.push('followup_champion');
        if (topVolume && topVolume.rep.id === s.rep.id && s.handedToOdooCount > 0)
          earnedBadges.push('odoo_volume_leader');
        if (topConverter && topConverter.rep.id === s.rep.id && s.conversionRatePct > 0)
          earnedBadges.push('top_converter');
        if (topQualifier && topQualifier.rep.id === s.rep.id && s.qualifiedLeadsCount > 0)
          earnedBadges.push('lead_qualifier');
        if (mostImproved && mostImproved.rep.id === s.rep.id && s.improvementDelta > 0)
          earnedBadges.push('most_improved');

        return {
          rank: 0,
          rep: s.rep,
          teamName: s.teamName,
          overallScore,
          followUpCompliancePct: s.followUpCompliancePct,
          conversionRatePct: s.conversionRatePct,
          avgFirstResponseHours: s.avgFirstResponseHours,
          handedToOdooCount: s.handedToOdooCount,
          qualifiedLeadsCount: s.qualifiedLeadsCount,
          improvementDelta: s.improvementDelta,
          earnedBadges,
          breakdown: {
            followUpPoints,
            conversionPoints,
            responsePoints,
            volumePoints,
            improvementPoints,
          },
        };
      })
      .sort((a, b) => b.overallScore - a.overallScore)
      .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

    const weeklyHighlights: WeeklyAchievementHighlight[] = [
      {
        badgeCode: 'fastest_response',
        title: GAMIFICATION_BADGES.fastest_response.title,
        winnerRepId: fastest?.rep.id ?? null,
        winnerRepName: fastest?.rep.fullName ?? '—',
        metricSummary:
          fastest?.avgFirstResponseHours !== null && fastest?.avgFirstResponseHours !== undefined
            ? `متوسط ${fastest.avgFirstResponseHours} ساعة`
            : 'لا توجد بيانات كافية',
      },
      {
        badgeCode: 'followup_champion',
        title: GAMIFICATION_BADGES.followup_champion.title,
        winnerRepId: bestFollowUp?.rep.id ?? null,
        winnerRepName: bestFollowUp?.rep.fullName ?? '—',
        metricSummary: bestFollowUp ? `التزام ${bestFollowUp.followUpCompliancePct}%` : '—',
      },
      {
        badgeCode: 'odoo_volume_leader',
        title: GAMIFICATION_BADGES.odoo_volume_leader.title,
        winnerRepId: topVolume?.rep.id ?? null,
        winnerRepName: topVolume?.rep.fullName ?? '—',
        metricSummary: topVolume ? `${topVolume.handedToOdooCount} تعاقد مُسلَّم إلى Odoo` : '—',
      },
      {
        badgeCode: 'top_converter',
        title: GAMIFICATION_BADGES.top_converter.title,
        winnerRepId: topConverter?.rep.id ?? null,
        winnerRepName: topConverter?.rep.fullName ?? '—',
        metricSummary: topConverter ? `معدل تحويل ${topConverter.conversionRatePct}%` : '—',
      },
      {
        badgeCode: 'lead_qualifier',
        title: GAMIFICATION_BADGES.lead_qualifier.title,
        winnerRepId: topQualifier?.rep.id ?? null,
        winnerRepName: topQualifier?.rep.fullName ?? '—',
        metricSummary: topQualifier ? `${topQualifier.qualifiedLeadsCount} عميل مؤهل` : '—',
      },
      {
        badgeCode: 'most_improved',
        title: GAMIFICATION_BADGES.most_improved.title,
        winnerRepId: mostImproved?.rep.id ?? null,
        winnerRepName: mostImproved?.rep.fullName ?? '—',
        metricSummary: mostImproved
          ? mostImproved.improvementDelta >= 0
            ? `+${mostImproved.improvementDelta} فرص متقدمة عن الأسبوع السابق`
            : `${mostImproved.improvementDelta} مقارنة بالأسبوع السابق`
          : '—',
      },
    ];

    return {
      enabled: db.gamificationSettings?.enabled ?? true,
      criteria: GAMIFICATION_CRITERIA,
      leaderboard,
      weeklyHighlights,
      savedAchievements: db.gamificationAchievements ?? [],
    };
  },
};
