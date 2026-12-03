import { CRMDatabase, Product } from '../types/models';
import { createDefaultFollowUpSequenceConfigs } from './batch2SeedData';
import { createBatch4SeedData } from './batch4SeedData';

// v3: demo data removed — fresh installs start with an empty, real database.
export const CRM_SCHEMA_VERSION = 3;

/** Legacy helper kept for type compatibility with user-management code. */
export function demoHashPassword(pw: string): string {
  let h = 5381;
  for (let i = 0; i < pw.length; i++) {
    h = (h * 33) ^ pw.charCodeAt(i);
  }
  return `demo_${(h >>> 0).toString(16)}`;
}

const REAL_PRODUCTS: Product[] = [
  {
    id: 'PRD-01',
    name: 'طوب أسمنتي آلي 20×10×6 سم',
    category: 'طوب أسمنتي آلي',
    dimensions: '20×10×6 سم',
    unit: 'ألف طوبة',
    description:
      'طوب أسمنتي آلي مضغوط عالي الإجهاد مناسب لأعمال المباني والأساسات والجدران الحاملة — التسعير بعرض سعر خاص فقط.',
    status: 'active',
    isDemo: true,
  },
  {
    id: 'PRD-02',
    name: 'انترلوك',
    category: 'بلاط وأرصفة',
    dimensions: 'سماكات 6 سم / 8 سم',
    unit: 'متر مربع',
    description:
      'بلاط انترلوك خرساني مضغوط لأرصفة الكمبوندات، الطرق الداخلية، والمناطق الصناعية — التسعير بعرض سعر خاص فقط.',
    status: 'active',
    isDemo: true,
  },
  {
    id: 'PRD-03',
    name: 'طوب مصمت',
    category: 'طوب أسمنتي',
    dimensions: '25×12×6 سم',
    unit: 'ألف طوبة',
    description:
      'طوب أسمنتي مصمت فائق التحمل للقصات والأساسات والمناطق المعرضة للرطوبة والأحمال العالية — التسعير بعرض سعر خاص فقط.',
    status: 'active',
    isDemo: true,
  },
  {
    id: 'PRD-04',
    name: 'طوب مفرغ',
    category: 'طوب أسمنتي',
    dimensions: '40×20×20 سم',
    unit: 'ألف طوبة',
    description:
      'طوب أسمنتي مفرغ خفيف الوزن بعزل حراري وصوتي ممتاز للأسوار والمنشآت الصناعية والمباني الإدارية — التسعير بعرض سعر خاص فقط.',
    status: 'active',
    isDemo: true,
  },
];

export function createSeedDatabase(): CRMDatabase {
  return {
    schemaVersion: CRM_SCHEMA_VERSION,
    companySettings: {
      name: 'مراسي بلس للمنتجات الأسمنتية',
      englishBrand: 'MARASI PLUS CRM',
      country: 'جمهورية مصر العربية',
      currency: 'EGP',
      timezone: 'Africa/Cairo',
      primaryPhone: '01118098886',
      secondaryPhone: '01006706626',
      defaultPaymentTerms: '50% دفعة مقدمة عند تأكيد الأوردر + 50% عند التوريد أو بشيك بنكي معتمد.',
      defaultDeliveryTerms: 'التسليم خلال 3 إلى 5 أيام عمل من تأكيد الأوردر، وتُحتسب تكلفة النقل حسب المنطقة.',
      automationEnabled: {
        quoteNoReply48h: true,
        inactiveCustomer14d: true,
        paymentDueCollection: true,
        quoteExpiredAlert: true,
        approachingDelivery: true,
      },
    },
    teams: [],
    users: [],
    products: REAL_PRODUCTS,
    customers: [],
    activities: [],
    quotes: [],
    orders: [],
    payments: [],
    tasks: [],
    assignmentSettings: {
      method: 'region',
      lastRoundRobinRepIndex: 0,
    },
    automationLogs: [],
    metaSettings: {
      appId: '',
      pageId: '',
      backendWebhookEndpoint: '/api/integrations/meta/webhook',
      connectionStatus: 'not_connected_backend_required',
      lastConnectionAttempt: undefined,
      lastSyncAt: undefined,
      importedLeadsCount: 0,
      errorLog: [],
      logs: [],
    },
    geminiSettings: {
      backendProxyEndpoint: '/api/gemini/sales-intelligence',
      preferredModel: 'gemini-4-hydrogen',
      connectionStatus: 'not_connected_backend_required',
      lastTestedAt: undefined,
      lastTestMessage:
        'يعمل قسم الذكاء الاصطناعي حالياً في وضع التحليل الإحصائي المحلي التجريبي (DEMO). لتفعيل Gemini Live API اربط خادم Backend وسيط يحتوي على GEMINI_API_KEY.',
    },
    slaConfig: {
      newLeadResponseMinutes: 15,
      hotLeadResponseMinutes: 5,
      quoteFollowUpHours: 48,
      workCalendar: {
        workingDays: [0, 1, 2, 3, 4, 6], // Sat - Thu (Egypt working week, Friday off)
        startHour: 9,
        endHour: 17,
        holidays: ['2026-01-07', '2026-01-25', '2026-04-25', '2026-05-01', '2026-07-23', '2026-10-06'],
        timezone: 'Africa/Cairo',
      },
    },
    salesTargets: [],
    performanceWeights: {
      targetAchievement: 30,
      conversionToOdoo: 25,
      followUpCompliance: 20,
      firstResponseSpeed: 15,
      qualificationQuality: 10,
    },
    dailyWorkLogs: [],
    leadScoreProfiles: [],
    followUpSequenceConfigs: createDefaultFollowUpSequenceConfigs(),
    followUpEnrollments: [],
    fieldVisits: [],
    forecastStageProbabilities: {
      new: 10,
      contacted: 20,
      qualification: 35,
      quote: 55,
      negotiation: 75,
    },
    dismissedDuplicatePairs: [],
    coachingPlans: [],
    gamificationSettings: {
      enabled: true,
    },
    gamificationAchievements: [],
    ...createBatch4SeedData(),
  };
}
