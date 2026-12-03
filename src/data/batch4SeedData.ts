import {
  AICoachSavedAnalysis,
  SalesBestPractice,
  SalesMessageTemplate,
  SalesObjectionEntry,
} from '../types/models';

function daysAgoISO(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString();
}

export function createBatch4SeedData(): {
  aiCoachAnalyses: AICoachSavedAnalysis[];
  salesObjections: SalesObjectionEntry[];
  salesBestPractices: SalesBestPractice[];
  salesTemplates: SalesMessageTemplate[];
} {
  const salesObjections: SalesObjectionEntry[] = [
    {
      id: 'OBJ-01',
      category: 'price_high',
      title: 'السعر مرتفع',
      keywords: ['سعر', 'غالي', 'مرتفع', 'التكلفة', 'أغلى'],
      baseOccurrences: 14,
      baseLostCount: 4,
      topSegments: ['contractor', 'trader'],
      relatedProductIds: ['PRD-01', 'PRD-02'],
      bestResponse:
        'مقدر تماماً حرص حضرتك على ميزانية المشروع. في مراسي بلس التسعير بيتحدد بدقة حسب الكمية وموقع التوريد وسماكة وإجهاد المنتج. خلينا نراجع مع بعض الكمية الإجمالية ومراحل التنفيذ وتكلفة النقل عشان نرفع طلب مراجعة رسمي للإدارة بأفضل هيكل توريد مناسب للمشروع — بدون ما نقلل من جودة الإجهاد أو المقاسات.',
      discoveryQuestions: [
        'هل المقارنة شاملة تكلفة النقل والتنزيل ولا سعر أرض المصنع فقط؟',
        'هل نقدر نجمع كمية أكثر من مرحلة في طلب واحد لمراجعته مع الإدارة؟',
        'إيه أهم بند لحضرتك في المشروع: الإجهاد والمطابقة للاستشاري ولا جدول التوريد؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'طارق عبد العزيز',
      approvedAt: daysAgoISO(12),
      source: 'seeded',
      updatedAt: daysAgoISO(12),
      isDemo: true,
    },
    {
      id: 'OBJ-02',
      category: 'cheaper_supplier',
      title: 'يوجد مورد أرخص',
      keywords: ['منافس', 'مورد أرخص', 'مورد تاني', 'عرض أقل'],
      baseOccurrences: 11,
      baseLostCount: 4,
      topSegments: ['contractor', 'developer'],
      relatedProductIds: ['PRD-01', 'PRD-03'],
      bestResponse:
        'طبيعي جداً إن حضرتك تقارن بين أكثر من عرض. بس قبل القرار خلينا نتأكد إننا بنقارن نفس المواصفات الفنية: نسبة الأسمنت، الإجهاد، الكسر أثناء التنزيل، والالتزام بموعد التوريد. فرق المواصفة البسيط بيعوض نفسه أضعاف في تقليل الهالك داخل الموقع. يسعدنا نبعت لحضرتك عينة للمقارنة الفنية المباشرة.',
      discoveryQuestions: [
        'هل العرض المنافس بنفس الأبعاد ونسبة التحمل المطلوبة من الاستشاري؟',
        'هل المورد البديل بيضمن نفس نسبة الهالك والالتزام بجدول الصب؟',
        'إيه أكتر نقطة لو راجعناها في طلب العرض تخلي مراسي بلس الاختيار الأول لحضرتك؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'م. شريف المنياوي',
      approvedAt: daysAgoISO(10),
      source: 'seeded',
      updatedAt: daysAgoISO(10),
      isDemo: true,
    },
    {
      id: 'OBJ-03',
      category: 'need_time',
      title: 'أحتاج وقتاً للتفكير',
      keywords: ['وقت', 'أفكر', 'مراجعة', 'لاحقاً', 'الأسبوع الجاي'],
      baseOccurrences: 12,
      baseLostCount: 2,
      topSegments: ['direct_client', 'contractor'],
      relatedProductIds: ['PRD-01', 'PRD-02', 'PRD-04'],
      bestResponse:
        'أكيد طبعاً، ده قرار مهم ومحتاج مراجعة بهدوء. عشان أساعد حضرتك توفر وقتك، إيه النقطة المحددة اللي لسه محتاج تتأكد منها (المواصفة، الكمية، ولا جدول التوريد)؟ ونتفق على ميعاد مكالمة قصيرة بعد 48 ساعة نتابع فيه قبل انتهاء صلاحية طلب العرض.',
      discoveryQuestions: [
        'إيه أكتر بند محتاج توضيح إضافي قبل ما تاخد القرار؟',
        'إمتى الموعد المتوقع لبدء الأعمال في الموقع؟',
        'إيه الوقت الأنسب نعمل فيه متابعة سريعة خلال اليومين الجايين؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'طارق عبد العزيز',
      approvedAt: daysAgoISO(14),
      source: 'seeded',
      updatedAt: daysAgoISO(14),
      isDemo: true,
    },
    {
      id: 'OBJ-04',
      category: 'need_management_approval',
      title: 'أحتاج موافقة الإدارة',
      keywords: ['موافقة', 'الإدارة', 'المدير', 'المشتريات', 'الاستشاري'],
      baseOccurrences: 9,
      baseLostCount: 2,
      topSegments: ['developer', 'engineering_office'],
      relatedProductIds: ['PRD-02', 'PRD-01'],
      bestResponse:
        'تمام جداً ومفهوم إن الاعتماد بيمر على الإدارة أو لجنة المشتريات. خليني أجهز لحضرتك ملف منظم يشمل طلب عرض السعر الرسمي والمواصفات الفنية وأبعاد المنتج وعينة فعلية لو الإدارة حابة تطلع عليها، عشان عرضك يكون جاهز وواضح.',
      discoveryQuestions: [
        'إيه المستندات أو العينات اللي الإدارة بتطلبها عادة عشان تعتمد المورد؟',
        'إمتى موعد اجتماع الإدارة أو المشتريات للمراجعة؟',
        'هل يفضل نحضر زيارة سريعة أو مكالمة ثلاثية مع مسؤول المشتريات لتوضيح التفاصيل الفنية؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'طارق عبد العزيز',
      approvedAt: daysAgoISO(9),
      source: 'seeded',
      updatedAt: daysAgoISO(9),
      isDemo: true,
    },
    {
      id: 'OBJ-05',
      category: 'quantity_mismatch',
      title: 'الكمية غير مناسبة',
      keywords: ['كمية', 'أقل', 'كبيرة', 'تجزئة', 'مراحل'],
      baseOccurrences: 7,
      baseLostCount: 2,
      topSegments: ['direct_client', 'trader'],
      relatedProductIds: ['PRD-01', 'PRD-04'],
      bestResponse:
        'بنتعامل بمرونة كاملة مع احتياج كل موقع. خلينا نحسب مع بعض المساحة أو عدد الأدوار بدقة، ونشوف إمكانية تنظيم الكمية على دفعات متفق عليها أو توحيد الحمولة لتقليل تكلفة النقل، وبعدها نرفع طلب العرض المعدّل للإدارة للاعتماد.',
      discoveryQuestions: [
        'هل الكمية الحالية لمرحلة واحدة من المشروع ولا للمشروع بالكامل؟',
        'هل في مساحة تخزين كافية في الموقع لاستلام حمولة كاملة؟',
        'إيه الحد الأدنى اللي حضرتك محتاجه في أول نقلة؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'م. شريف المنياوي',
      approvedAt: daysAgoISO(15),
      source: 'seeded',
      updatedAt: daysAgoISO(15),
      isDemo: true,
    },
    {
      id: 'OBJ-06',
      category: 'need_sample',
      title: 'أحتاج عينة',
      keywords: ['عينة', 'عينات', 'فحص', 'اختبار', 'استشاري'],
      baseOccurrences: 13,
      baseLostCount: 1,
      topSegments: ['developer', 'engineering_office', 'consultant'],
      relatedProductIds: ['PRD-02', 'PRD-01', 'PRD-03'],
      bestResponse:
        'طلب ممتاز جداً وإحنا بنشجعه لأن جودة المنتج بتتكلم عن نفسها. خلينا نحدد نوع العينة المطلوبة (طوب آلي / مصمت / مفرغ / انترلوك سماكة 6 أو 8 سم) وعنوان الموقع أو المكتب عشان ننسق تسليم العينة وميعاد متابعة الفحص الفني مباشرة.',
      discoveryQuestions: [
        'إيه المقاسات والسماكات المحددة اللي الاستشاري طالب فحصها؟',
        'إمتى ميعاد اعتماد العينة في المكتب الهندسي أو الموقع؟',
        'بمجرد اعتماد العينة، إيه الكمية المتوقعة لأول مرحلة تعاقد؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'م. شريف المنياوي',
      approvedAt: daysAgoISO(8),
      source: 'seeded',
      updatedAt: daysAgoISO(8),
      isDemo: true,
    },
    {
      id: 'OBJ-07',
      category: 'delivery_timing',
      title: 'موعد التوريد غير مناسب',
      keywords: ['توريد', 'موعد', 'تأخير', 'شحن', 'نقل', 'ونش'],
      baseOccurrences: 8,
      baseLostCount: 2,
      topSegments: ['contractor', 'developer'],
      relatedProductIds: ['PRD-01', 'PRD-02'],
      bestResponse:
        'التزام مواعيد الموقع عندنا أولوية قصوى، وعشان ما نديش لحضرتك وعد غير مؤكد، خليني أراجع مع إدارة التشغيل وجدول التحميل الفعلي بناءً على الكمية وموقع المشروع وأرجع لحضرتك بموعد توريد مؤكد ومكتوب ضمن خطة التعاقد.',
      discoveryQuestions: [
        'إيه التاريخ الفعلي اللي لازم أول نقلة توصل فيه للموقع؟',
        'هل الموقع جاهز لدخول سيارات النقل الثقيل وفيه ساعات محددة للتنزيل؟',
        'هل التوريد مطلوب دفعة واحدة ولا على جدول مراحل أسبوعي؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'طارق عبد العزيز',
      approvedAt: daysAgoISO(11),
      source: 'seeded',
      updatedAt: daysAgoISO(11),
      isDemo: true,
    },
    {
      id: 'OBJ-08',
      category: 'existing_supplier',
      title: 'لدي مورد حالي',
      keywords: ['مورد حالي', 'بتعامل مع', 'مصنع تاني', 'موردنا'],
      baseOccurrences: 10,
      baseLostCount: 3,
      topSegments: ['trader', 'contractor'],
      relatedProductIds: ['PRD-01', 'PRD-03', 'PRD-04'],
      bestResponse:
        'شيء ممتاز إن عند حضرتك شريك توريد مستقر، وإحنا مش بنطلب تستبدله فجأة. أغلب عملائنا الكبار بيعتمدوا مراسي بلس كمورد ثانٍ معتمد يغطي الضغط أو الطلبات العاجلة. خلينا نبدأ بطلب عرض سعر وعينة عشان نكون جاهزين لحضرتك في أول فرصة أو مرحلة جديدة.',
      discoveryQuestions: [
        'إيه أكتر تحدي بيواجه حضرتك أحياناً مع المورد الحالي وقت ذروة الشغل؟',
        'هل بتحتاجوا مورد احتياطي معتمد في حال زيادة الكمية أو ضغط المواعيد؟',
        'ممكن نبعت لحضرتك ملف المواصفات والعينات للتقييم الفني؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'طارق عبد العزيز',
      approvedAt: daysAgoISO(16),
      source: 'seeded',
      updatedAt: daysAgoISO(16),
      isDemo: true,
    },
    {
      id: 'OBJ-09',
      category: 'quality_concern',
      title: 'غير متأكد من جودة المنتج',
      keywords: ['جودة', 'كسر', 'تحمل', 'إجهاد', 'مطابق'],
      baseOccurrences: 6,
      baseLostCount: 1,
      topSegments: ['engineering_office', 'consultant', 'developer'],
      relatedProductIds: ['PRD-02', 'PRD-03'],
      bestResponse:
        'حق حضرتك الكامل تتأكد من الجودة قبل أي خطوة. منتجات مراسي بلس بتتصنع آلياً وبمعايير إجهاد ثابتة، وبنرحب تماماً بإرسال عينات للفحص في المعمل أو زيارة ميدانية للتأكد من الانتظام في المقاس والكبس قبل التعاقد.',
      discoveryQuestions: [
        'إيه اختبارات الإجهاد أو الامتصاص اللي الاستشاري بيشترطها للمشروع؟',
        'هل تحب ننسق زيارة لمعاينة خط الإنتاج أو إرسال عينة معتمدة للموقع؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'م. شريف المنياوي',
      approvedAt: daysAgoISO(13),
      source: 'seeded',
      updatedAt: daysAgoISO(13),
      isDemo: true,
    },
    {
      id: 'OBJ-10',
      category: 'no_current_need',
      title: 'لا أحتاج المنتج حالياً',
      keywords: ['مش محتاج', 'تأجل', 'لاحقاً', 'لسه بدري', 'المشروع وقف'],
      baseOccurrences: 8,
      baseLostCount: 3,
      topSegments: ['direct_client', 'contractor'],
      relatedProductIds: ['PRD-01', 'PRD-04'],
      bestResponse:
        'مفيش أي مشكلة إطلاقاً، ونتمنى لحضرتك كل التوفيق في تجهيزات المشروع. خليني أسجل عندك بس الموعد التقريبي اللي هتبدأ فيه أعمال المباني أو الرصف، وأتواصل مع حضرتك قبلها بأسبوعين عشان نجهز طلب العرض والعينات في الوقت المناسب.',
      discoveryQuestions: [
        'إمتى تقريباً متوقع تبدأ المرحلة اللي هتحتاج فيها الطوب أو الانترلوك؟',
        'هل تفضل أبعتلك ملف تعريفي مختصر بالمنتجات على الواتساب كمرجع لوقت البدء؟',
      ],
      approvalStatus: 'approved',
      approvedByName: 'طارق عبد العزيز',
      approvedAt: daysAgoISO(18),
      source: 'seeded',
      updatedAt: daysAgoISO(18),
      isDemo: true,
    },
  ];

  const salesBestPractices: SalesBestPractice[] = [
    {
      id: 'BP-01',
      title: 'تحويل اعتراض «أحتاج عينة» إلى تعاقد سريع لمشروع كمبوند بالشيخ زايد',
      objectionCategory: 'need_sample',
      customerType: 'contractor',
      productIds: ['PRD-01', 'PRD-03'],
      situation:
        'عميل مقاولات طلب طوب أسمنتي آلي ومصمت وتردد في التأكيد قبل عرض عينات على استشاري الموقع.',
      winningAction:
        'نسّق المندوب تسليم عينات مختومة بالمواصفة الفنية خلال 24 ساعة مع تحديد ميعاد متابعة محدد مع مهندس المشتريات فور الفحص، دون إعطاء وعود غير مؤكدة.',
      outcome: 'تم اعتماد العينة خلال 48 ساعة وحسم التعاقد وتسليم الملف إلى Odoo.',
      repName: 'أحمد سمير',
      customerId: 'CUS-1001',
      createdAt: daysAgoISO(18),
      isApproved: true,
      isDemo: true,
    },
    {
      id: 'BP-02',
      title: 'معالجة مقارنة المورد الأرخص عبر توضيح بند النقل ونسبة الهالك',
      objectionCategory: 'cheaper_supplier',
      customerType: 'developer',
      productIds: ['PRD-02'],
      situation:
        'عميل تطوير عقاري ذكر وجود عرض منافس أقل للانترلوك وطلب تخفيضاً فورياً عبر الهاتف.',
      winningAction:
        'رفض المندوب تقديم خصم شفوي غير معتمد، وسأل العميل إن كان عرض المنافس يشمل النقل والتنزيل ونفس سماكة 8 سم، ثم جهّز طلب عرض سعر منظم ومفصل البنود للمراجعة مع الإدارة.',
      outcome: 'اقتنع العميل بدقة المواصفة والشفافية وتم تحويل الفرصة إلى تعاقد Odoo.',
      repName: 'محمد حسام',
      createdAt: daysAgoISO(11),
      isApproved: true,
      isDemo: true,
    },
    {
      id: 'BP-03',
      title: 'تجاوز تأخر رد 48 ساعة بعد طلب عرض السعر بخطوة مراجعة اللوجستيات',
      objectionCategory: 'need_time',
      customerType: 'contractor',
      productIds: ['PRD-01'],
      situation:
        'توقف العميل عن الرد لمدة يومين بعد استلام طلب عرض السعر الخاص بمشروع في 6 أكتوبر.',
      winningAction:
        'أرسل المندوب رسالة واتساب مختصرة تسأل هل يوجد استفسار حول الكمية أو النقل أو جدول المشروع مع اقتراح مكالمة 5 دقائق، مما كشف حاجة العميل لتقسيم التوريد على مرحلتين.',
      outcome: 'أعاد العميل التفاعل وتم تأكيد طلب التعاقد ونقل العميل إلى Odoo.',
      repName: 'أحمد سمير',
      createdAt: daysAgoISO(6),
      isApproved: true,
      isDemo: true,
    },
  ];

  const salesTemplates: SalesMessageTemplate[] = [
    {
      id: 'TPL-01',
      category: 'new_lead_welcome',
      title: 'رسالة ترحيب بعميل جديد من السوشيال ميديا',
      body: `أهلاً بحضرتك يا أستاذ {customer_name}،
مع حضرتك {representative_name} من فريق مبيعات شركة مراسي بلس للمنتجات الأسمنتية.
شكراً لتواصلك معانا بخصوص احتياج شركة {company_name} لمنتج ({product_name}).
يسعدني أتواصل مع حضرتك في مكالمة سريعة عشان نعرف الكمية المطلوبة وموقع المشروع ونجهز لحضرتك طلب عرض سعر رسمي ومناسب للمشروع.
في انتظار الوقت المناسب للاتصال، أو تقدر تكلمنا مباشرة على {company_phone}.`,
      updatedAt: daysAgoISO(10),
      updatedByName: 'طارق عبد العزيز',
      isDemo: true,
    },
    {
      id: 'TPL-02',
      category: 'no_answer_call',
      title: 'رسالة مهذبة بعد عدم الرد على الاتصال',
      body: `السلام عليكم يا أستاذ {customer_name}،
حاولت أتواصل مع حضرتك تليفونياً منذ قليل بخصوص استفسار شركة {company_name} عن ({product_name}) من مراسي بلس.
لو حضرتك مشغول حالياً، ابعتلي الوقت الأنسب أرجع أتصل بيك فيه، أو اكتبلي الكمية المطلوبة ومكان الموقع عشان نجهزلك طلب عرض سعر مخصص.
مع حضرتك {representative_name} — {company_phone}.`,
      updatedAt: daysAgoISO(9),
      updatedByName: 'طارق عبد العزيز',
      isDemo: true,
    },
    {
      id: 'TPL-03',
      category: 'quote_request_received',
      title: 'رسالة تأكيد استلام وتجهيز طلب عرض السعر',
      body: `السلام عليكم أستاذ {customer_name}،
تم تسجيل وتجهيز طلب عرض السعر الرسمي رقم ({quote_number}) الخاص بشركة {company_name} لمنتج ({product_name})، والطلب صالح للمراجعة حتى تاريخ {quote_expiry}.
التسعير النهائي بيتم اعتماده رسمياً وفق الكمية وموقع التسليم المحدد في الطلب دون أسعار منشورة ثابتة.
لو في أي تعديل في الكميات أو المواصفات ابعتلي فوراً عشان نحدثه لحضرتك.
{representative_name} — مراسي بلس ({company_phone}).`,
      updatedAt: daysAgoISO(8),
      updatedByName: 'م. شريف المنياوي',
      isDemo: true,
    },
    {
      id: 'TPL-04',
      category: 'quote_followup',
      title: 'رسالة متابعة طلب عرض السعر (بعد 48 ساعة)',
      body: `مساء الخير أستاذ {customer_name}،
بتابع مع حضرتك بخصوص طلب عرض السعر رقم ({quote_number}) الخاص بشركة {company_name} لمنتج ({product_name})، وقبل انتهاء صلاحيته يوم {quote_expiry}.
حبيت أتأكد إن الطلب وصل لحضرتك بوضوح، ولو في أي استفسار بخصوص الكمية أو المواصفات الفنية أو تكلفة النقل أو جدول المشروع يسعدني نراجعه مع بعض النهارده.
إمتى يناسب حضرتك نعمل مكالمة سريعة لمدة 5 دقايق؟
{representative_name} — {company_phone}.`,
      updatedAt: daysAgoISO(7),
      updatedByName: 'طارق عبد العزيز',
      isDemo: true,
    },
    {
      id: 'TPL-05',
      category: 'price_objection_handling',
      title: 'رسالة معالجة اعتراض السعر (بدون ذكر أسعار أو خصومات غير معتمدة)',
      body: `أهلاً بحضرتك يا أستاذ {customer_name}،
مقدر تماماً ملاحظة حضرتك بخصوص التكلفة في طلب ({quote_number}) لشركة {company_name}.
في مراسي بلس بنحرص إن المقارنة تكون على نفس المواصفة والإجهاد وتكلفة النقل الفعلية للموقع. لو تحب نراجع مع بعض إجمالي كمية ({product_name}) أو مراحل التنفيذ عشان نرفع للإدارة طلب مراجعة رسمي لخطة النقل والكمية بما يناسب مشروع حضرتك، أنا جاهز نتكلم في الوقت اللي يناسبك.
{representative_name} — {company_phone}.`,
      updatedAt: daysAgoISO(6),
      updatedByName: 'م. شريف المنياوي',
      isDemo: true,
    },
    {
      id: 'TPL-06',
      category: 'post_visit_followup',
      title: 'رسالة متابعة بعد الزيارة الميدانية للموقع',
      body: `السلام عليكم أستاذ {customer_name}،
تشرفت جداً بزيارة موقع شركة {company_name} النهارده ومعاينة احتياجات المشروع من ({product_name}).
تم توثيق كافة الملاحظات الفنية والكميات ومواصفات الموقع، وجارٍ استكمال خطوات طلب العرض ({quote_number}) والتنسيق مع الإدارة المختصة.
هتواصل مع حضرتك في الموعد المتفق عليه لمتابعة الخطوة القادمة، وتحت أمرك في أي استفسار على {company_phone}.
تحياتي، {representative_name} — مراسي بلس.`,
      updatedAt: daysAgoISO(5),
      updatedByName: 'طارق عبد العزيز',
      isDemo: true,
    },
    {
      id: 'TPL-07',
      category: 'contract_confirmation',
      title: 'رسالة تأكيد التعاقد وتحويل البيانات إلى Odoo',
      body: `أهلاً بحضرتك يا أستاذ {customer_name}،
بنسعد جداً بتعاون شركة {company_name} مع مراسي بلس بخصوص طلب ({quote_number}) لمنتج ({product_name}).
بمجرد تأكيد حضرتك النهائي على المواصفات والكميات، بيتم اعتماد التعاقد وتحويل ملف الطلب مباشرة إلى إدارة التشغيل على نظام Odoo للتنسيق الرسمي لباقي إجراءات التوريد.
هل نعتمد بدء إجراءات التعاقد النهارده؟
مع حضرتك {representative_name} — {company_phone}.`,
      updatedAt: daysAgoISO(4),
      updatedByName: 'م. شريف المنياوي',
      isDemo: true,
    },
  ];

  const aiCoachAnalyses: AICoachSavedAnalysis[] = [
    {
      id: 'COACH-SEED-1',
      customerId: 'CUS-1002',
      customerName: 'شركة الرواد للتطوير العقاري',
      repId: 'usr-ahmed',
      repName: 'أحمد سمير',
      command: 'next_step',
      commandLabel: 'اقترح الخطوة التالية',
      createdAt: daysAgoISO(1),
      summary:
        'العميل في مرحلة تفاوض على كمية انترلوك كبيرة ومعه طلب عرض سعر يقترب من انتهاء الصلاحية. الأولوية الآن هي مكالمة مباشرة مع صانع القرار لحسم المواصفة والنقل قبل انتهاء الطلب.',
      recommendations: [
        'التأكد من استلام طلب عرض السعر ومراجعة الكمية وسماكة الانترلوك المطلوبة للموقع.',
        'سؤال العميل هل التردد الحالي متعلق بهيكل التسعير أم بجدول مراحل التنفيذ أم النقل.',
        'اقتراح مراجعة الكمية الإجمالية وتكلفة النقل مع الإدارة في حال وجود اعتراض.',
        'تثبيت موعد متابعة محدد خلال 24 ساعة قبل تاريخ انتهاء صلاحية الطلب.',
      ],
      suggestedQuestions: [
        'هل وصل لحضرتك طلب العرض رقم MP-Q-2026-0102 وهل المواصفة مطابقة لطلب الاستشاري؟',
        'إيه الجدول الزمني الفعلي لبدء أعمال الرصف في المشروع؟',
        'هل تفضل ننسق عينة فنية سريعة للموقع قبل اعتماد التعاقد؟',
      ],
      suggestedMessage:
        'السلام عليكم يا فندم، بنتابع مع حضرتك بخصوص طلب عرض السعر الخاص بمشروع الرواد للانترلوك قبل انتهاء صلاحيته. حابين نتأكد هل في أي استفسار حول الكمية أو المواصفة أو النقل نراجعه مع الإدارة النهارده؟',
      warnings: [
        'لا تُعطِ أي أسعار شفوية أو خصومات غير معتمدة خلال المكالمة.',
        'لا تعد بموعد توريد مؤكد قبل الرجوع لجدول التشغيل.',
      ],
      modelUsed: 'gemini-4-hydrogen (مثال محفوظ)',
      isDemo: true,
    },
  ];

  return {
    aiCoachAnalyses,
    salesObjections,
    salesBestPractices,
    salesTemplates,
  };
}
