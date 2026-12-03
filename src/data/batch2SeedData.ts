import {
  Customer,
  FieldVisit,
  FollowUpEnrollment,
  FollowUpSequenceConfig,
  LeadScoreProfile,
  Order,
  Quote,
  User,
} from '../types/models';

function daysOffsetISO(daysOffset: number, hoursOffset = 0): string {
  return new Date(Date.now() + daysOffset * 86400000 + hoursOffset * 3600000).toISOString();
}

function dateOnlyOffset(daysOffset: number): string {
  return new Date(Date.now() + daysOffset * 86400000).toISOString().slice(0, 10);
}

export function createDefaultFollowUpSequenceConfigs(): FollowUpSequenceConfig[] {
  return [
    {
      type: 'new_lead',
      name: 'تسلسل العميل الجديد',
      description:
        'مهام مقترحة للمندوب لتأهيل العميل الجديد وتقليل زمن الاستجابة (مهام داخلية فقط وليست رسائل آلية).',
      applicableStages: ['new', 'qualification'],
      isEnabled: true,
      steps: [
        {
          stepNumber: 1,
          key: 'new_attempt_1_call',
          title: 'المحاولة الأولى: اتصال هاتفي للتأهيل',
          channel: 'call',
          offsetValue: 0,
          offsetUnit: 'hours',
          triggerRelativeTo: 'enrollment',
          suggestedGuidance:
            'التعرف على نوع المشروع، الموقع، الأصناف المطلوبة، الكمية التقديرية، وتوقيت التوريد المستهدف.',
        },
        {
          stepNumber: 2,
          key: 'new_attempt_2_retry_call',
          title: 'إعادة محاولة اتصال عند عدم الرد',
          channel: 'call',
          offsetValue: 4,
          offsetUnit: 'hours',
          triggerRelativeTo: 'enrollment',
          suggestedGuidance:
            'إعادة الاتصال في فترة عمل مناسبة إذا لم يتم الرد في المحاولة الأولى مع توثيق النتيجة.',
        },
        {
          stepNumber: 3,
          key: 'new_attempt_3_whatsapp_draft',
          title: 'رسالة واتساب تعريفية (عند توفر الوسيلة والموافقة)',
          channel: 'whatsapp_draft',
          offsetValue: 24,
          offsetUnit: 'hours',
          triggerRelativeTo: 'enrollment',
          requiresConsentNote: true,
          suggestedGuidance:
            'إرسال رسالة تعريفية قصيرة يدوياً من المندوب فقط عند وجود رقم واتساب وموافقة مناسبة من العميل — بدون ذكر أي أسعار.',
        },
        {
          stepNumber: 4,
          key: 'new_attempt_4_followup',
          title: 'متابعة لاحقة لاستكمال المواصفات والكميات',
          channel: 'call',
          offsetValue: 3,
          offsetUnit: 'days',
          triggerRelativeTo: 'enrollment',
          suggestedGuidance:
            'مراجعة جاهزية الموقع للزيارة الميدانية أو تجهيز طلب عرض سعر رسمي بالمواصفات المطلوبة.',
        },
        {
          stepNumber: 5,
          key: 'new_attempt_5_close_or_requalify',
          title: 'إغلاق الفرصة أو إعادة التأهيل حسب النتيجة',
          channel: 'internal_review',
          offsetValue: 7,
          offsetUnit: 'days',
          triggerRelativeTo: 'enrollment',
          suggestedGuidance:
            'تحديد ما إذا كان العميل سينتقل لمرحلة طلب عرض السعر أو إعادة الجدولة أو إغلاق السجل بسبب واضح.',
        },
      ],
    },
    {
      type: 'quote_followup',
      name: 'تسلسل متابعة طلب عرض السعر',
      description:
        'مهام مقترحة لمتابعة طلبات عروض الأسعار الصادرة (بتاريخ إصدار وصلاحية فقط بدون أسعار منشورة) حتى تحويلها لأمر توريد.',
      applicableStages: ['quote', 'negotiation'],
      isEnabled: true,
      steps: [
        {
          stepNumber: 1,
          key: 'quote_24h_receipt',
          title: 'متابعة استلام طلب عرض السعر',
          channel: 'call',
          offsetValue: 24,
          offsetUnit: 'hours',
          triggerRelativeTo: 'quote_issue',
          suggestedGuidance:
            'التأكد من استلام العميل لطلب عرض السعر ومطابقة الأصناف والكميات ومواعيد التوريد.',
        },
        {
          stepNumber: 2,
          key: 'quote_48h_decision',
          title: 'متابعة قرار العميل والجدول الزمني',
          channel: 'call',
          offsetValue: 48,
          offsetUnit: 'hours',
          triggerRelativeTo: 'quote_issue',
          suggestedGuidance:
            'معرفة موقف الإدارة الهندسية أو المشتريات وتحديد موعد متوقع لتأكيد أمر التوريد.',
        },
        {
          stepNumber: 3,
          key: 'quote_4d_objections',
          title: 'معرفة الاعتراضات الفنية أو اللوجستية',
          channel: 'review_quote',
          offsetValue: 4,
          offsetUnit: 'days',
          triggerRelativeTo: 'quote_issue',
          suggestedGuidance:
            'رصد أي اعتراضات تتعلق بموعد التوريد، العينات، شروط السداد، أو الكميات ومناقشتها مع مدير المبيعات.',
        },
        {
          stepNumber: 4,
          key: 'quote_pre_expiry_alert',
          title: 'تنبيه قبل انتهاء صلاحية طلب عرض السعر',
          channel: 'review_quote',
          offsetValue: 24,
          offsetUnit: 'hours',
          triggerRelativeTo: 'quote_expiry_before',
          suggestedGuidance:
            'تذكير العميل بقرب انتهاء صلاحية الطلب والتأكد من رغبته في التثبيت قبل انتهاء المدة.',
        },
        {
          stepNumber: 5,
          key: 'quote_post_expiry_renewal',
          title: 'مراجعة وتجديد الطلب بعد انتهاء الصلاحية (بموافقة الإدارة)',
          channel: 'internal_review',
          offsetValue: 1,
          offsetUnit: 'days',
          triggerRelativeTo: 'quote_expiry_after',
          requiresManagerApproval: true,
          suggestedGuidance:
            'مراجعة الطلب المنتهي مع مدير المبيعات لتجديد تاريخ الصلاحية فقط بعد موافقة الإدارة أو إغلاق الفرصة.',
        },
      ],
    },
    {
      type: 'negotiation_closing',
      name: 'تسلسل التفاوض وحسم التعاقد (قبل التسليم إلى Odoo)',
      description:
        'مهام مقترحة للمندوب لإنهاء التفاوض وحل الاعتراضات وتثبيت التعاقد تمهيداً لتسليم العميل إلى Odoo.',
      applicableStages: ['negotiation', 'quote'],
      isEnabled: true,
      steps: [
        {
          stepNumber: 1,
          key: 'neg_confirm_specs',
          title: 'تأكيد المواصفات النهائية وجدول التوريد',
          channel: 'call',
          offsetValue: 1,
          offsetUnit: 'days',
          triggerRelativeTo: 'enrollment',
          suggestedGuidance:
            'مراجعة الأصناف النهائية والكميات وعنوان الموقع والتأكد من عدم وجود أي متطلبات معلّقة.',
        },
        {
          stepNumber: 2,
          key: 'neg_resolve_objections',
          title: 'معالجة الاعتراضات الفنية أو اللوجستية',
          channel: 'visit',
          offsetValue: 3,
          offsetUnit: 'days',
          triggerRelativeTo: 'enrollment',
          suggestedGuidance:
            'ترتيب مكالمة أو زيارة لحل أي تحفظات حول العينات أو مواعيد النقل بمشاركة مدير المبيعات عند الحاجة.',
        },
        {
          stepNumber: 3,
          key: 'neg_final_decision',
          title: 'حسم التعاقد أو توثيق سبب التوقف',
          channel: 'review_quote',
          offsetValue: 5,
          offsetUnit: 'days',
          triggerRelativeTo: 'enrollment',
          suggestedGuidance:
            'عند موافقة العميل النهائية يتم الضغط على «تم التعاقد - تحويل إلى Odoo» لإنهاء مرحلة الـ Lead.',
        },
      ],
    },
  ];
}

export function createBatch2SeedData(
  customers: Customer[],
  quotes: Quote[],
  orders: Order[],
  users: User[]
): {
  leadScoreProfiles: LeadScoreProfile[];
  followUpSequenceConfigs: FollowUpSequenceConfig[];
  followUpEnrollments: FollowUpEnrollment[];
  fieldVisits: FieldVisit[];
} {
  const getCustomer = (idx: number) => customers[idx % Math.max(1, customers.length)];
  const findByStage = (stages: Customer['stage'][]) =>
    customers.filter((c) => stages.includes(c.stage));
  const findUser = (id: string) => users.find((u) => u.id === id) ?? users[0];

  const ahmed = findUser('usr-ahmed');
  const mohamed = findUser('usr-mohamed');
  const mostafa = findUser('usr-mostafa');
  const manager = findUser('usr-manager');

  const hotCandidates = findByStage(['negotiation', 'quote']);
  const warmCandidates = findByStage(['qualification', 'contacted', 'quote']);
  const newCandidates = findByStage(['new', 'contacted', 'qualification']);
  const negCandidates = findByStage(['negotiation', 'quote']);

  const leadScoreProfiles: LeadScoreProfile[] = [];
  const usedProfileIds = new Set<string>();

  const pushProfile = (
    customer: Customer | undefined,
    data: Omit<LeadScoreProfile, 'customerId' | 'updatedAt' | 'isDemo'>
  ) => {
    if (!customer || usedProfileIds.has(customer.id)) return;
    usedProfileIds.add(customer.id);
    leadScoreProfiles.push({
      customerId: customer.id,
      ...data,
      updatedAt: daysOffsetISO(-1),
      isDemo: true,
    });
  };

  // Verified profiles grounded in project reality (zero fabricated prices)
  pushProfile(hotCandidates[0], {
    hasActiveProject: true,
    decisionMakerRole: 'decision_maker',
    purchaseTimeline: 'within_week',
    seriousnessLevel: 'confirmed',
    quantityClarity: 'exact',
    engagementLevel: 'responsive',
    opportunityScale: 'strategic',
    manualAdjustmentNotes: 'المشروع قائم فعلياً في مرحلة المباني، والكمية محددة بدقة، ومدير المشتريات صاحب القرار المباشر.',
    updatedByUserId: ahmed.id,
    updatedByName: ahmed.fullName,
  });

  pushProfile(hotCandidates[1], {
    hasActiveProject: true,
    decisionMakerRole: 'decision_maker',
    purchaseTimeline: 'within_week',
    seriousnessLevel: 'confirmed',
    quantityClarity: 'exact',
    engagementLevel: 'responsive',
    opportunityScale: 'large',
    manualAdjustmentNotes: 'طلب عرض سعر معتمد للكميات ومستعد للبدء في التوريد خلال أسبوع بعد مراجعة العينات.',
    updatedByUserId: mohamed.id,
    updatedByName: mohamed.fullName,
  });

  pushProfile(hotCandidates[2], {
    hasActiveProject: true,
    decisionMakerRole: 'decision_maker',
    purchaseTimeline: 'within_month',
    seriousnessLevel: 'high',
    quantityClarity: 'exact',
    engagementLevel: 'responsive',
    opportunityScale: 'large',
    manualAdjustmentNotes: 'شركة مقاولات لديها مشروع نشط وكميات واضحة مع تواصل مستمر مع المندوب.',
    updatedByUserId: mostafa.id,
    updatedByName: mostafa.fullName,
  });

  pushProfile(warmCandidates[0], {
    hasActiveProject: true,
    decisionMakerRole: 'influencer',
    purchaseTimeline: 'within_month',
    seriousnessLevel: 'high',
    quantityClarity: 'estimated',
    engagementLevel: 'moderate',
    opportunityScale: 'medium',
    manualAdjustmentNotes: 'مهندس الموقع يجمع العروض الفنية لعرضها على المدير التنفيذي خلال أسبوعين.',
    updatedByUserId: ahmed.id,
    updatedByName: ahmed.fullName,
  });

  pushProfile(newCandidates[0], {
    hasActiveProject: true,
    decisionMakerRole: 'researcher',
    purchaseTimeline: 'within_quarter',
    seriousnessLevel: 'moderate',
    quantityClarity: 'vague',
    engagementLevel: 'slow',
    opportunityScale: 'medium',
    manualAdjustmentNotes: 'عميل جديد ما زال في مرحلة حصر الكميات والمقارنة بين البدائل.',
    updatedByUserId: manager.id,
    updatedByName: manager.fullName,
  });

  // Follow-up Enrollments (strictly task suggestions, zero auto-messaging)
  const followUpEnrollments: FollowUpEnrollment[] = [];
  const newLeadC = newCandidates[0] ?? getCustomer(0);
  const quoteForSeq = quotes.find((q) => q.status === 'issued') ?? quotes[0];
  const quoteCust =
    customers.find((c) => c.id === quoteForSeq?.customerId) ?? hotCandidates[0] ?? getCustomer(1);
  const negCust = negCandidates[0] ?? getCustomer(2);
  const secondNewCust = newCandidates[1] ?? getCustomer(3);

  if (newLeadC) {
    followUpEnrollments.push({
      id: 'SEQ-ENR-01',
      customerId: newLeadC.id,
      sequenceType: 'new_lead',
      assignedUserId: newLeadC.assignedRepId ?? ahmed.id,
      startedAt: daysOffsetISO(-1, -4),
      stageAtStart: newLeadC.stage,
      status: 'active',
      completedStepKeys: ['new_attempt_1_call'],
      generatedTaskKeys: ['seq:SEQ-ENR-01:step:new_attempt_2_retry_call'],
      whatsappConsentConfirmed: true,
      isDemo: true,
    });
  }

  if (quoteCust) {
    followUpEnrollments.push({
      id: 'SEQ-ENR-02',
      customerId: quoteCust.id,
      sequenceType: 'quote_followup',
      quoteId: quoteForSeq?.id,
      assignedUserId: quoteCust.assignedRepId ?? mohamed.id,
      startedAt: daysOffsetISO(-2),
      stageAtStart: quoteCust.stage,
      status: 'active',
      completedStepKeys: ['quote_24h_receipt'],
      generatedTaskKeys: ['seq:SEQ-ENR-02:step:quote_48h_decision'],
      whatsappConsentConfirmed: true,
      isDemo: true,
    });
  }

  if (negCust) {
    followUpEnrollments.push({
      id: 'SEQ-ENR-03',
      customerId: negCust.id,
      sequenceType: 'negotiation_closing',
      assignedUserId: negCust.assignedRepId ?? mostafa.id,
      startedAt: daysOffsetISO(-3),
      stageAtStart: negCust.stage,
      status: 'active',
      completedStepKeys: ['neg_confirm_specs'],
      generatedTaskKeys: ['seq:SEQ-ENR-03:step:neg_resolve_objections'],
      whatsappConsentConfirmed: true,
      isDemo: true,
    });
  }

  if (secondNewCust && secondNewCust.id !== newLeadC?.id) {
    followUpEnrollments.push({
      id: 'SEQ-ENR-04',
      customerId: secondNewCust.id,
      sequenceType: 'new_lead',
      assignedUserId: secondNewCust.assignedRepId ?? ahmed.id,
      startedAt: daysOffsetISO(-4),
      stageAtStart: 'new',
      status: 'stopped_client_replied',
      stoppedAt: daysOffsetISO(-2),
      stoppedReason: 'تم إيقاف التسلسل تلقائياً بعد رد العميل وتحديد موعد زيارة ميدانية.',
      completedStepKeys: ['new_attempt_1_call', 'new_attempt_2_retry_call'],
      generatedTaskKeys: [],
      whatsappConsentConfirmed: false,
      isDemo: true,
    });
  }

  // Field Sales Visits (aligned to each rep's own customers, covering all 7 outcomes — zero prices)
  const ahmedCusts = customers.filter((c) => c.assignedRepId === ahmed.id);
  const mohamedCusts = customers.filter((c) => c.assignedRepId === mohamed.id);
  const mostafaCusts = customers.filter((c) => c.assignedRepId === mostafa.id);

  const c0 = ahmedCusts[0] ?? getCustomer(0);
  const c1 = ahmedCusts[1] ?? getCustomer(1);
  const c7 = ahmedCusts[2] ?? getCustomer(2);

  const c2 = mohamedCusts[0] ?? getCustomer(3);
  const c3 = mohamedCusts[1] ?? getCustomer(4);
  const c6 = mohamedCusts[2] ?? getCustomer(5);

  const c4 = mostafaCusts[0] ?? getCustomer(6);
  const c5 = mostafaCusts[1] ?? getCustomer(7);
  const c8 = mostafaCusts[2] ?? getCustomer(8);

  const q0 = quotes.find((q) => q.customerId === c0.id) ?? quotes[0];
  const q1 = quotes.find((q) => q.customerId === c1.id) ?? quotes[1];
  const o0 = orders.find((o) => o.customerId === c0.id) ?? orders[0];
  const o1 = orders.find((o) => o.customerId === c3.id) ?? orders[1];

  const fieldVisits: FieldVisit[] = [
    {
      id: 'VST-001',
      customerId: c0.id,
      companyName: c0.companyName,
      repId: ahmed.id,
      repName: ahmed.fullName,
      visitAddress: `${c0.region} — ${c0.address}`,
      contactPersonName: c0.fullName,
      visitDate: dateOnlyOffset(-3),
      startTime: '10:00',
      endTime: '11:15',
      visitGoal: 'معاينة موقع المشروع وتأكيد مواصفات الطوب الأسمنتي الآلي وجدول التوريد',
      discussedProductIds: ['PRD-01', 'PRD-04'],
      expectedQuantity: 65,
      expectedUnit: 'ألف طوبة',
      outcome: 'confirmed_opportunity',
      competitorsPresent: 'مصنع النور للمنتجات الأسمنتية',
      clientObjections: 'القلق من الالتزام بمواعيد التوريد الصباحية قبل الساعة 8 صباحاً',
      nextStep: 'تأكيد جدول النقل اليومي وتثبيت أمر التوريد للمرحلة الأولى',
      nextFollowUpDate: dateOnlyOffset(1),
      repNotes: 'الموقع جاهز للتشوين والمهندس الاستشاري اعتمد عينة مراسي بلس بعد اختبار الإجهاد.',
      opportunityScale: 'strategic',
      linkedQuoteId: q0?.id,
      linkedOrderId: o0?.id,
      optionalLocation: {
        lat: 30.0444,
        lng: 30.9765,
        label: 'موقع المشروع — الشيخ زايد (تسجيل اختياري)',
        capturedAt: daysOffsetISO(-3),
        source: 'manual_landmark',
      },
      status: 'completed',
      createdAt: daysOffsetISO(-4),
      isDemo: true,
    },
    {
      id: 'VST-002',
      customerId: c1.id,
      companyName: c1.companyName,
      repId: ahmed.id,
      repName: ahmed.fullName,
      visitAddress: `${c1.region} — ${c1.address}`,
      contactPersonName: c1.fullName,
      visitDate: dateOnlyOffset(-1),
      startTime: '12:30',
      endTime: '13:30',
      visitGoal: 'مناقشة توريد انترلوك 6 سم للممرات الخارجية والباركينج',
      discussedProductIds: ['PRD-02'],
      expectedQuantity: 2400,
      expectedUnit: 'م²',
      outcome: 'quote_requested',
      competitorsPresent: 'شركة الرواد للانترلوك',
      clientObjections: 'طلب التأكد من ثبات الألوان وتوفر لونين (رمادي وأحمر) في نفس الدفعة',
      nextStep: 'إصدار طلب عرض سعر رسمي بتاريخ إصدار وصلاحية وتحديد جدول تسليم على دفعتين',
      nextFollowUpDate: dateOnlyOffset(1),
      repNotes: 'العميل يفضل التوريد على مرحلتين بالتزامن مع أعمال التسوية والبردورات.',
      opportunityScale: 'large',
      linkedQuoteId: q1?.id,
      status: 'completed',
      createdAt: daysOffsetISO(-2),
      isDemo: true,
    },
    {
      id: 'VST-003',
      customerId: c2.id,
      companyName: c2.companyName,
      repId: mohamed.id,
      repName: mohamed.fullName,
      visitAddress: `${c2.region} — ${c2.address}`,
      contactPersonName: c2.fullName,
      visitDate: dateOnlyOffset(0),
      startTime: '10:30',
      endTime: '11:30',
      visitGoal: 'تقديم عينات طوب أسمنتي مصمت ومفرغ لمكتب المشتريات',
      discussedProductIds: ['PRD-03', 'PRD-04'],
      expectedQuantity: 45,
      expectedUnit: 'ألف طوبة',
      outcome: 'samples_requested',
      competitorsPresent: 'مصنع الصفوة — المنطقة الصناعية',
      clientObjections: 'الاستشاري يشترط شهادة اختبار كسر معتمدة قبل الترسية',
      nextStep: 'تجهيز 10 قطع عينات + شهادة اختبار الكسر وتسليمها للمكتب الهندسي',
      nextFollowUpDate: dateOnlyOffset(2),
      repNotes: 'تفاعل ممتاز من مدير المشروع ومستعد لبدء التوريد فور اعتماد العينات.',
      opportunityScale: 'large',
      status: 'completed',
      createdAt: daysOffsetISO(-1),
      isDemo: true,
    },
    {
      id: 'VST-004',
      customerId: c3.id,
      companyName: c3.companyName,
      repId: mohamed.id,
      repName: mohamed.fullName,
      visitAddress: `${c3.region} — ${c3.address}`,
      contactPersonName: c3.fullName,
      visitDate: dateOnlyOffset(-2),
      startTime: '14:00',
      endTime: '15:00',
      visitGoal: 'جلسة تفاوض على شروط التوريد وجدولة الدفعات لمشروع سكني',
      discussedProductIds: ['PRD-01', 'PRD-03'],
      expectedQuantity: 80,
      expectedUnit: 'ألف طوبة',
      outcome: 'negotiation',
      competitorsPresent: 'مورّد محلي بمدينة 6 أكتوبر',
      clientObjections: 'طلب مرونة في جدولة النقل الليلي وتقليل مدة التحضير',
      nextStep: 'عرض مقترح التوريد المرن مع مدير المبيعات ومتابعة الاعتماد النهائي',
      nextFollowUpDate: dateOnlyOffset(1),
      repNotes: 'العميل قريب جداً من الإغلاق وينتظر تأكيد خطة النقل خلال 48 ساعة.',
      opportunityScale: 'strategic',
      linkedOrderId: o1?.id,
      status: 'completed',
      createdAt: daysOffsetISO(-3),
      isDemo: true,
    },
    {
      id: 'VST-005',
      customerId: c4.id,
      companyName: c4.companyName,
      repId: mostafa.id,
      repName: mostafa.fullName,
      visitAddress: `${c4.region} — ${c4.address}`,
      contactPersonName: c4.fullName,
      visitDate: dateOnlyOffset(-4),
      startTime: '11:00',
      endTime: '12:00',
      visitGoal: 'زيارة تعريفية لمدير المشتريات وعرض خطوط إنتاج مراسي بلس',
      discussedProductIds: ['PRD-01', 'PRD-02'],
      expectedQuantity: 35,
      expectedUnit: 'ألف طوبة',
      outcome: 'another_visit_requested',
      competitorsPresent: 'موردان قائمان في القاهرة الجديدة',
      clientObjections: 'المدير الفني لم يكن متواجداً وطلب اجتماعاً مشتركاً بالموقع',
      nextStep: 'تنسيق زيارة ثانية بحضور المدير الفني لمعاينة المقاسات المطلوبة',
      nextFollowUpDate: dateOnlyOffset(2),
      repNotes: 'انطباع إيجابي أولي وتم طلب كتالوج المواصفات الفنية بدون أسعار.',
      opportunityScale: 'medium',
      status: 'completed',
      createdAt: daysOffsetISO(-5),
      isDemo: true,
    },
    {
      id: 'VST-006',
      customerId: c5.id,
      companyName: c5.companyName,
      repId: mostafa.id,
      repName: mostafa.fullName,
      visitAddress: `${c5.region} — ${c5.address}`,
      contactPersonName: c5.fullName,
      visitDate: dateOnlyOffset(-5),
      startTime: '13:00',
      endTime: '13:45',
      visitGoal: 'متابعة احتياجات المرحلة القادمة لتاجر مواد بناء',
      discussedProductIds: ['PRD-04'],
      expectedQuantity: 20,
      expectedUnit: 'ألف طوبة',
      outcome: 'no_current_need',
      competitorsPresent: 'لا يوجد منافس محدد حالياً',
      clientObjections: 'المخزن ممتلئ حالياً بسبب تباطؤ مؤقت في السحب',
      nextStep: 'إعادة التواصل بعد 3 أسابيع لمراجعة حركة السحب',
      nextFollowUpDate: dateOnlyOffset(14),
      repNotes: 'العلاقة جيدة والعميل طلب التذكير بداية الشهر القادم.',
      opportunityScale: 'small',
      status: 'completed',
      createdAt: daysOffsetISO(-6),
      isDemo: true,
    },
    {
      id: 'VST-007',
      customerId: c6.id,
      companyName: c6.companyName,
      repId: mohamed.id,
      repName: mohamed.fullName,
      visitAddress: `${c6.region} — ${c6.address}`,
      contactPersonName: c6.fullName,
      visitDate: dateOnlyOffset(-6),
      startTime: '09:30',
      endTime: '10:15',
      visitGoal: 'مراجعة أسباب توقف المفاوضات لمشروع تجاري',
      discussedProductIds: ['PRD-01'],
      expectedQuantity: 30,
      expectedUnit: 'ألف طوبة',
      outcome: 'lost_opportunity',
      competitorsPresent: 'مصنع قريب من موقع المشروع مباشرة',
      clientObjections: 'العميل فضّل التعاقد مع مورد مجاور للموقع لتقليل مسافة النقل',
      nextStep: 'توثيق سبب الخسارة والاحتفاظ بالعلاقة للمشاريع المستقبلية في غرب القاهرة',
      nextFollowUpDate: dateOnlyOffset(30),
      repNotes: 'تمت الزيارة بمهنية مع ترك بيانات التواصل لأي مشاريع قادمة.',
      opportunityScale: 'medium',
      status: 'completed',
      createdAt: daysOffsetISO(-7),
      isDemo: true,
    },
    {
      id: 'VST-008',
      customerId: c7.id,
      companyName: c7.companyName,
      repId: ahmed.id,
      repName: ahmed.fullName,
      visitDate: dateOnlyOffset(1),
      visitAddress: `${c7.region} — ${c7.address}`,
      contactPersonName: c7.fullName,
      startTime: '11:00',
      endTime: '12:00',
      visitGoal: 'زيارة ميدانية مجدولة لمراجعة كميات الطوب الآلي والانترلوك للمرحلة الثانية',
      discussedProductIds: ['PRD-01', 'PRD-02'],
      expectedQuantity: 55,
      expectedUnit: 'ألف طوبة',
      outcome: 'quote_requested',
      competitorsPresent: 'قيد الاستكشاف خلال الزيارة',
      clientObjections: 'لا توجد اعتراضات مسجلة حتى الآن',
      nextStep: 'حصر الكميات النهائية مع مهندس الموقع وفتح طلب عرض سعر',
      nextFollowUpDate: dateOnlyOffset(3),
      repNotes: 'موعد مؤكد مع مهندس الموقع الساعة 11 صباحاً.',
      opportunityScale: 'large',
      status: 'scheduled',
      createdAt: daysOffsetISO(0),
      isDemo: true,
    },
    {
      id: 'VST-009',
      customerId: c8.id,
      companyName: c8.companyName,
      repId: mostafa.id,
      repName: mostafa.fullName,
      visitDate: dateOnlyOffset(2),
      visitAddress: `${c8.region} — ${c8.address}`,
      contactPersonName: c8.fullName,
      startTime: '13:00',
      endTime: '14:15',
      visitGoal: 'زيارة موقع مشروع سكني جديد بالقاهرة لبحث توريد طوب مصمت ومفرغ',
      discussedProductIds: ['PRD-03', 'PRD-04'],
      expectedQuantity: 40,
      expectedUnit: 'ألف طوبة',
      outcome: 'confirmed_opportunity',
      competitorsPresent: 'مورّد محلي بالعبور',
      clientObjections: 'الاستفسار عن القدرة على التوريد المنتظم 3 مرات أسبوعياً',
      nextStep: 'مراجعة خطة التوريد الأسبوعية وإصدار طلب عرض سعر رسمي',
      nextFollowUpDate: dateOnlyOffset(4),
      repNotes: 'زيارة مجدولة بناءً على مكالمة التأهيل الأخيرة.',
      opportunityScale: 'large',
      status: 'scheduled',
      createdAt: daysOffsetISO(0),
      isDemo: true,
    },
  ];

  return {
    leadScoreProfiles,
    followUpSequenceConfigs: createDefaultFollowUpSequenceConfigs(),
    followUpEnrollments,
    fieldVisits,
  };
}
