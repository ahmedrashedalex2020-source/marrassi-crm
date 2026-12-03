import {
  CRMDatabase,
  Customer,
  CustomerFollowUpSuggestion,
  CustomerType,
  GeminiFullReport,
  GeminiSettings,
  LossReasonCode,
  RepAIInsight,
  SegmentAIInsight,
  User,
} from '../types/models';
import {
  CUSTOMER_TYPE_LABELS,
  LOSS_REASON_LABELS,
  PIPELINE_STAGE_META,
} from '../utils/formatters';
import { analyticsService, buildDateRangeFromPreset } from './analyticsService';
import { customerService } from './customerService';
import { storageService } from './storageService';

const DEMO_DISCLAIMER =
  'تحليل محلي تجريبي (DEMO — غير متصل بـ Gemini Live API). التوصيات مبنية حصراً على بيانات النظام المتاحة دون اختراع أسعار أو مواعيد توريد. للتشغيل الفعلي عبر Gemini، اربط خادم Backend وسيط يحتوي على GEMINI_API_KEY.';

export interface IGeminiIntelligenceService {
  analyzeSalesNotes(db: CRMDatabase, user: User): {
    frequentThemes: string[];
    followUpIssues: string[];
    winningFactors: string[];
  };
  analyzeLossReasons(db: CRMDatabase, user: User): {
    summary: { reasonLabel: string; count: number; percent: number }[];
    topQuoteRejections: string[];
  };
  generateRepRecommendations(db: CRMDatabase, user: User): RepAIInsight[];
  generateSegmentRecommendations(db: CRMDatabase, user: User): SegmentAIInsight[];
  summarizeCustomerHistory(db: CRMDatabase, customer: Customer): string;
  generateFollowUpSuggestion(db: CRMDatabase, customer: Customer): CustomerFollowUpSuggestion;
  runFullAnalysisReport(db: CRMDatabase, user: User): GeminiFullReport;
}

/**
 * GeminiService — Pluggable AI Sales Intelligence layer.
 *
 * SECURITY & ARCHITECTURE BOUNDARY:
 * - Never embeds GEMINI_API_KEY in frontend code or LocalStorage.
 * - Never calls Google Gemini API directly from the browser.
 * - Never falsely claims a live Gemini API response when disconnected.
 * - Ready to proxy requests to a future server-side endpoint (/api/gemini/sales-intelligence)
 *   using @google/genai with model 'gemini-4-hydrogen'.
 */
export const geminiService: IGeminiIntelligenceService & {
  saveProxyConfig(patch: Pick<GeminiSettings, 'backendProxyEndpoint' | 'preferredModel'>): CRMDatabase;
  testBackendProxy(): { db: CRMDatabase; ok: boolean; message: string };
} = {
  analyzeSalesNotes(db, user) {
    const customers = customerService.getAccessibleCustomers(db, user);
    const customerIds = new Set(customers.map((c) => c.id));
    const notesText = [
      ...customers.map((c) => c.notes),
      ...db.activities.filter((a) => customerIds.has(a.customerId)).map((a) => a.notes),
    ].join(' ');

    const frequentThemes: string[] = [];
    if (notesText.includes('النقل') || notesText.includes('نولون')) {
      frequentThemes.push('تكلفة النقل والتفريغ بند مؤثر في المفاوضات ويستلزم توضيحه منفصلاً داخل عرض السعر.');
    }
    if (notesText.includes('عينة') || notesText.includes('عينات')) {
      frequentThemes.push('طلب العينات وشهادات الإجهاد عامل حاسم في إقناع المقاولين والمكاتب الهندسية.');
    }
    if (notesText.includes('شيك') || notesText.includes('دفعات') || notesText.includes('آجل')) {
      frequentThemes.push('مرونة جدول السداد وتقسيم الدفعات تتكرر كشرط أساسي لدى المطورين والمقاولين.');
    }
    if (frequentThemes.length === 0) {
      frequentThemes.push('البيانات النصية المتاحة محدودة؛ يوصى بتسجيل ملاحظات أوضح بعد كل مكالمة وزيارة.');
    }

    const alerts = analyticsService.computeUrgentAlerts(db, user);
    const followUpIssues: string[] = [];
    if (alerts.quotesNoReply48h.length > 0) {
      followUpIssues.push(
        `يوجد ${alerts.quotesNoReply48h.length} عرض سعر صادر تجاوز 48 ساعة دون تسجيل رد العميل أو سبب الاعتراض.`
      );
    }
    if (alerts.inactiveCustomers14d.length > 0) {
      followUpIssues.push(
        `يوجد ${alerts.inactiveCustomers14d.length} عميل نشط انقطع التواصل معهم لأكثر من 14 يوماً.`
      );
    }
    if (alerts.overdueTasks.length > 0) {
      followUpIssues.push(
        `تراكم ${alerts.overdueTasks.length} مهمة متأخرة عن موعد التنفيذ مما يرفع خطر خسارة الفرص.`
      );
    }
    if (followUpIssues.length === 0) {
      followUpIssues.push('لا توجد مشكلات متابعة حرجة مسجلة حالياً ضمن العينة المتاحة.');
    }

    const wonCustomers = customers.filter((c) => c.stage === 'handed_to_odoo');
    const winningFactors: string[] = [];
    if (wonCustomers.length >= 2) {
      const fastResponded = wonCustomers.filter((c) => {
        if (!c.firstContactedAt) return false;
        const hrs =
          (new Date(c.firstContactedAt).getTime() - new Date(c.createdAt).getTime()) / 3600000;
        return hrs <= 3;
      }).length;
      winningFactors.push(
        `${Math.round((fastResponded / wonCustomers.length) * 100)}% من الصفقات الرابحة تم التواصل الأول معها خلال أقل من 3 ساعات.`
      );
      const visitedWon = wonCustomers.filter((c) =>
        db.activities.some((a) => a.customerId === c.id && a.type === 'visit')
      ).length;
      if (visitedWon > 0) {
        winningFactors.push(
          `الزيارات الميدانية ومعاينة الموقع ارتبطت مباشرة بإغلاق ${visitedWon} صفقة من إجمالي ${wonCustomers.length} صفقة رابحة.`
        );
      }
      winningFactors.push(
        'العملاء الذين استلموا عرض سعر مفصل ببند نقل منفصل ودفعة مقدمة واضحة سجلوا أعلى التزام بالتأكيد.'
      );
    } else {
      winningFactors.push('البيانات غير كافية لاستخلاص عوامل الفوز بشكل إحصائي موثوق.');
    }

    return { frequentThemes, followUpIssues, winningFactors };
  },

  analyzeLossReasons(db, user) {
    const customers = customerService.getAccessibleCustomers(db, user);
    const lost = customers.filter((c) => c.stage === 'lost' && c.lossReason);
    if (lost.length === 0) {
      return {
        summary: [],
        topQuoteRejections: ['البيانات غير كافية — لا توجد فرص مغلقة كخاسرة ضمن النطاق الحالي.'],
      };
    }

    const counts = new Map<LossReasonCode, number>();
    lost.forEach((c) => {
      counts.set(c.lossReason!, (counts.get(c.lossReason!) ?? 0) + 1);
    });

    const summary = Array.from(counts.entries())
      .map(([code, count]) => ({
        reasonLabel: LOSS_REASON_LABELS[code],
        count,
        percent: Math.round((count / lost.length) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    const topQuoteRejections = summary.slice(0, 3).map(
      (s) => `${s.reasonLabel} (${s.count} فرصة · ${s.percent}% من إجمالي الخسائر المسجلة)`
    );

    return { summary, topQuoteRejections };
  },

  generateRepRecommendations(db, user) {
    const range = buildDateRangeFromPreset('last_30_days');
    const leaderboard = analyticsService.computeRepLeaderboard(db, user, { dateRange: range });
    const nowMs = Date.now();

    return leaderboard.map((row) => {
      const repCustomers = db.customers.filter((c) => c.assignedRepId === row.repId);
      const repQuotes = db.quotes.filter((q) => q.repId === row.repId && q.status !== 'cancelled');
      const repLost = repCustomers.filter((c) => c.stage === 'lost');

      const strengths: string[] = [];
      const weaknesses: string[] = [];
      const recurringIssues: string[] = [];
      const conversionOpportunities: string[] = [];

      if (row.avgFirstResponseHours !== null && row.avgFirstResponseHours <= 2.5) {
        strengths.push(`سرعة استجابة أولى ممتازة بمتوسط ${row.avgFirstResponseHours} ساعة.`);
      }
      if (row.ordersCount >= 2) {
        strengths.push(`إغلاق وتحويل ${row.ordersCount} صفقات متعاقدة إلى Odoo.`);
      }
      if (row.followUpComplianceRate !== null && row.followUpComplianceRate >= 70) {
        strengths.push(`التزام جيد بالمتابعات المجدولة بنسبة ${row.followUpComplianceRate.toFixed(0)}%.`);
      }
      if (strengths.length === 0) {
        strengths.push('انتظام في تسجيل بيانات العملاء والأنشطة على النظام.');
      }

      if (row.conversionRate !== null && row.conversionRate < 45) {
        weaknesses.push(
          `معدل تحويل عروض الأسعار إلى أوامر توريد منخفض نسبياً (${row.conversionRate.toFixed(1)}%).`
        );
      }
      if (row.followUpComplianceRate !== null && row.followUpComplianceRate < 65) {
        weaknesses.push(
          `نسبة الالتزام بالمتابعات تحتاج تحسين (${row.followUpComplianceRate.toFixed(1)}%).`
        );
      }
      if (row.avgFirstResponseHours !== null && row.avgFirstResponseHours > 4) {
        weaknesses.push(`متوسط زمن أول رد مرتفع (${row.avgFirstResponseHours} ساعة).`);
      }
      if (weaknesses.length === 0) {
        weaknesses.push('لا توجد نقاط ضعف حادة مسجلة ضمن العينة الحالية.');
      }

      const unRepliedQuotes = repQuotes.filter(
        (q) =>
          q.status === 'issued' &&
          !q.clientRespondedAt &&
          (nowMs - new Date(q.issueDate).getTime()) / 3600000 >= 48
      );
      if (unRepliedQuotes.length > 0) {
        recurringIssues.push(`تأخر متابعة ${unRepliedQuotes.length} عرض سعر بعد مرور 48 ساعة.`);
      }
      if (repLost.some((c) => c.lossReason === 'delayed_response')) {
        recurringIssues.push('خسارة فرصة واحدة على الأقل بسبب تأخر الرد أو المتابعة.');
      }
      if (repLost.some((c) => c.lossReason === 'price_higher')) {
        recurringIssues.push('اعتراضات متكررة حول مقارنة سعر الوحدة والنقل بالمنافسين.');
      }
      if (recurringIssues.length === 0) {
        recurringIssues.push('لم تُرصد مشاكل متكررة حادة خلال الفترة الحالية.');
      }

      const customersNeedingFollowUp = repCustomers
        .filter((c) => {
          if (c.stage === 'lost' || c.stage === 'handed_to_odoo') return false;
          const ref = c.lastContactAt ?? c.createdAt;
          const days = (nowMs - new Date(ref).getTime()) / 86400000;
          return days >= 4 || !c.firstContactedAt;
        })
        .slice(0, 3)
        .map((c) => ({
          customerId: c.id,
          customerName: `${c.companyName} (${c.fullName})`,
          reason: !c.firstContactedAt
            ? 'لم يتم إجراء أول اتصال بعد'
            : `آخر تواصل منذ ${Math.floor(
                (nowMs - new Date(c.lastContactAt!).getTime()) / 86400000
              )} يوماً`,
        }));

      const negotiating = repCustomers.filter((c) => c.stage === 'negotiation' || c.stage === 'quote');
      if (negotiating.length > 0) {
        conversionOpportunities.push(
          `يوجد ${negotiating.length} عميل في مرحلتي عرض السعر والتفاوض قابلين للتحويل السريع هذا الأسبوع.`
        );
      } else {
        conversionOpportunities.push('التركيز على تأهيل العملاء الجدد لرفع حجم الفرص في مرحلة عرض السعر.');
      }

      const actionableAdvice =
        unRepliedQuotes.length > 0
          ? `المندوب ${row.repName} لديه ${row.customersCount} عملاء مسندين، لكن توجد ${unRepliedQuotes.length} عروض أسعار بدون متابعة بعد 48 ساعة. يوصى بتسجيل سبب الاعتراض فور إرسال العرض والالتزام باتصال متابعة خلال 48 ساعة.`
          : `أداء ${row.repName} مستقر بـ ${row.ordersCount} أوامر توريد. يوصى بالتركيز على متابعة العملاء في مرحلة التفاوض وتوثيق نتائج المكالمات لرفع معدل التحويل.`;

      return {
        repId: row.repId,
        repName: row.repName,
        strengths,
        weaknesses,
        recurringIssues,
        customersNeedingFollowUp,
        conversionOpportunities,
        actionableAdvice,
      };
    });
  },

  generateSegmentRecommendations(db, user) {
    const customers = customerService.getAccessibleCustomers(db, user);
    const segments: {
      segment: CustomerType;
      cycle: string;
      followUp: string;
      timing: string;
      approach: string;
    }[] = [
      {
        segment: 'contractor',
        cycle: 'متوسطة (5 إلى 14 يوماً) — مرتبطة بجدول الصب ومراحل تنفيذ الموقع.',
        followUp: 'زيارة ميدانية للموقع + اتصال هاتفي مباشر بمهندس المشتريات.',
        timing: 'من 9:00 صباحاً حتى 12:30 ظهراً قبل ذروة أعمال الموقع.',
        approach: 'التركيز على الالتزام بمواعيد التوريد، جودة الإجهاد، وتوضيح تكلفة النقل والونش منفصلة.',
      },
      {
        segment: 'developer',
        cycle: 'طويلة نسبياً (14 إلى 30 يوماً) — تتطلب اعتماد العينات ومراجعة العقود والمالية.',
        followUp: 'اجتماع فني مع إدارة المشتريات وتسليم عينات معتمدة.',
        timing: 'من 10:30 صباحاً حتى 3:00 عصراً خلال أيام العمل الرسمية.',
        approach: 'إبراز القدرة الإنتاجية للكميات الكبيرة، استمرارية التوريد للمراحل المتعددة، وخطط الدفعات المنظمة.',
      },
      {
        segment: 'trader',
        cycle: 'سريعة (2 إلى 7 أيام) — يعتمد القرار على سرعة التحميل واستمرارية الإتاحة.',
        followUp: 'رسالة واتساب سريعة متبوعة بمكالمة هاتفية.',
        timing: 'صباحاً من 8:30 حتى 11:00 قبل تحرك سيارات النقل.',
        approach: 'التركيز على مرونة التوريد الدوري للمخازن وبناء علاقة إعادة طلب شهرية منتظمة.',
      },
      {
        segment: 'engineering_office',
        cycle: 'طويلة (15 إلى 35 يوماً) — دور استشاري يركز على المطابقة الفنية أولاً.',
        followUp: 'إرسال الملف الفني وشهادات الجودة ومتابعة هاتفية منظمة.',
        timing: 'من 11:00 صباحاً حتى 4:00 عصراً.',
        approach: 'تقديم مواصفات فنية دقيقة للأبعاد ونسب التحمل لضمان إدراج مراسي بلس في قائمة الموردين المعتمدين.',
      },
      {
        segment: 'direct_client',
        cycle: 'سريعة إلى متوسطة (3 إلى 10 أيام) — قرار فردي يبحث عن الثقة وسهولة التنزيل.',
        followUp: 'واتساب بالصور وتوضيح خطوات التوريد والتنزيل.',
        timing: 'من 1:00 ظهراً حتى 7:00 مساءً.',
        approach: 'تقديم إرشاد مبسط لاختيار نوع الطوب أو الانترلوك المناسب للفيلا أو السور وتوضيح آلية النقل.',
      },
    ];

    return segments.map((cfg) => {
      const segCustomers = customers.filter((c) => {
        if (cfg.segment === 'trader') {
          return c.customerType === 'trader' || c.customerType === 'distributor';
        }
        if (cfg.segment === 'engineering_office') {
          return c.customerType === 'engineering_office' || c.customerType === 'consultant';
        }
        return c.customerType === cfg.segment;
      });

      const productFreq = new Map<string, number>();
      segCustomers.forEach((c) =>
        c.requestedProducts.forEach((pid) => {
          const pName = db.products.find((p) => p.id === pid)?.name ?? pid;
          productFreq.set(pName, (productFreq.get(pName) ?? 0) + 1);
        })
      );
      const topProducts =
        segCustomers.length > 0
          ? Array.from(productFreq.entries())
              .sort((a, b) => b[1] - a[1])
              .slice(0, 2)
              .map(([name]) => name)
          : ['البيانات غير كافية'];

      const lostSeg = segCustomers.filter((c) => c.stage === 'lost' && c.lossReason);
      const commonObjections =
        lostSeg.length > 0
          ? Array.from(new Set(lostSeg.map((c) => LOSS_REASON_LABELS[c.lossReason!])))
          : segCustomers.length > 0
            ? ['مقارنة تكلفة النقل وشروط الدفعات (بناءً على ملاحظات التفاوض المسجلة)']
            : ['البيانات غير كافية'];

      return {
        segment: cfg.segment,
        segmentLabel:
          cfg.segment === 'trader'
            ? 'التجار والموزعون'
            : cfg.segment === 'engineering_office'
              ? 'المكاتب الهندسية والاستشاريون'
              : CUSTOMER_TYPE_LABELS[cfg.segment],
        sampleSize: segCustomers.length,
        topProducts,
        decisionCycle: segCustomers.length > 0 ? cfg.cycle : 'البيانات غير كافية',
        commonObjections,
        bestFollowUpType: cfg.followUp,
        bestContactTiming: cfg.timing,
        recommendedApproach: cfg.approach,
      };
    });
  },

  summarizeCustomerHistory(db, customer) {
    const acts = db.activities.filter((a) => a.customerId === customer.id);
    const cQuotes = db.quotes.filter((q) => q.customerId === customer.id);
    if (acts.length === 0 && cQuotes.length === 0) {
      return 'البيانات غير كافية لتكوين ملخص تاريخي لهذا العميل بعد.';
    }
    const odooNote =
      customer.stage === 'handed_to_odoo'
        ? ' وتم التعاقد وتحويل بياناته إلى Odoo.'
        : ' ولم يتم تحويله إلى Odoo بعد.';
    return `العميل (${customer.companyName}) في مرحلة «${
      PIPELINE_STAGE_META[customer.stage].label
    }» بمنطقة ${customer.region}. تم تسجيل ${acts.length} نشاطاً، وإصدار ${
      cQuotes.length
    } طلب عرض سعر (بدون أسعار منشورة)${odooNote}`;
  },

  generateFollowUpSuggestion(db, customer) {
    const acts = db.activities.filter((a) => a.customerId === customer.id);
    const cQuotes = db.quotes.filter((q) => q.customerId === customer.id);
    const latestQuote = cQuotes[0];
    const prodNames = customer.requestedProducts
      .map((pid) => db.products.find((p) => p.id === pid)?.name)
      .filter(Boolean)
      .join(' و');

    const hasSufficientData = Boolean(
      customer.requestedProducts.length > 0 || acts.length > 0 || cQuotes.length > 0
    );

    if (!hasSufficientData) {
      return {
        generatedAt: new Date().toISOString(),
        mode: 'demo_local_analysis',
        disclaimer: DEMO_DISCLAIMER,
        hasSufficientData: false,
        nextStep: 'البيانات غير كافية — يرجى إجراء مكالمة تأهيل أولى وتسجيل المنتجات والكميات المطلوبة.',
        recommendedChannel: 'اتصال هاتفي',
        suggestedMessage:
          `مرحباً أستاذ ${customer.fullName}، معكم فريق مبيعات مراسي بلس للمنتجات الأسمنتية. نود معرفة تفاصيل المشروع والمنتجات المطلوبة لإعداد عرض سعر خاص لحضرتك.`,
        likelyObjection: 'عدم وضوح المواصفات أو الكمية المطلوبة بعد.',
        keyPointsToClarify: ['المنتج المطلوب والمقاس', 'الكمية التقديرية وموقع التسليم', 'موعد بدء التوريد المتوقع'],
      };
    }

    let nextStep = 'إجراء مكالمة متابعة وتحديث موعد الخطوة التالية في النظام.';
    let recommendedChannel = 'اتصال هاتفي ثم رسالة واتساب توثيقية';
    let likelyObjection = 'مقارنة تكلفة النقل أو جدول السداد مع الموردين المنافسين.';
    let keyPointsToClarify = [
      'تأكيد المواصفات الفنية والكميات دون إعطاء أسعار شفوية ثابتة خارج عرض السعر الرسمي.',
      'توضيح موقع التسليم الدقيق لاحتساب تكلفة النقل بشكل عادل.',
      'معرفة موعد اتخاذ القرار والشخص المسؤول عن الاعتماد.',
    ];
    let suggestedMessage = `السلام عليكم أستاذ ${customer.fullName}، معكم مبيعات مراسي بلس للمنتجات الأسمنتية بخصوص احتياجاتكم من (${
      prodNames || 'المنتجات الأسمنتية'
    }) في منطقة ${customer.region}. يسعدنا متابعة طلبكم ومعرفة أي ملاحظات فنية أو لوجستية تحتاجون توضيحها.`;

    if (customer.stage === 'new') {
      nextStep = 'اتصال تأهيل سريع خلال ساعتين لتأكيد الكمية والموقع وتحديد موعد معاينة أو عرض سعر خاص.';
      recommendedChannel = 'اتصال هاتفي فوري';
      likelyObjection = 'السؤال عن سعر فوري قبل تحديد الكمية ومنطقة التوصيل.';
      keyPointsToClarify = [
        'التأكيد أن التسعير يتم عبر عرض سعر خاص ومكتوب حسب الكمية وموقع التوريد.',
        'تحديد نوع المنتج والمقاس والكمية المطلوبة.',
        'تأكيد إمكانية إرسال عينات أو زيارة المصنع.',
      ];
    } else if (customer.stage === 'quote' || customer.stage === 'negotiation') {
      nextStep = latestQuote
        ? `متابعة عرض السعر رقم ${latestQuote.quoteNumber} ومعرفة أي اعتراض فني أو مالي قبل انتهاء صلاحيته (${latestQuote.validUntil}).`
        : 'إصدار عرض سعر خاص ومفصل ببنود المنتجات والنقل والخصومات.';
      recommendedChannel = 'اتصال هاتفي مع صاحب القرار';
      likelyObjection = 'طلب مراجعة شروط السداد أو مقارنة نولون النقل.';
      suggestedMessage = `السلام عليكم أستاذ ${customer.fullName}، نتابع معكم بخصوص عرض السعر الخاص بشركة ${customer.companyName} (${
        latestQuote?.quoteNumber ?? 'المُرسل مؤخراً'
      }). هل توجد أي استفسارات حول المواصفات الفنية أو خطة التوريد لمراجعتها معكم؟`;
    } else if (customer.stage === 'handed_to_odoo') {
      nextStep = 'تم التعاقد وتسليم العميل إلى Odoo — تُدار المتابعة التشغيلية والتوريدات من نظام Odoo.';
      recommendedChannel = 'مراجعة بيانات التسليم في Odoo';
      likelyObjection = 'لا يوجد — العميل خارج مرحلة العملاء المحتملين حالياً.';
    }

    return {
      generatedAt: new Date().toISOString(),
      mode: 'demo_local_analysis',
      disclaimer: DEMO_DISCLAIMER,
      hasSufficientData: true,
      nextStep,
      recommendedChannel,
      suggestedMessage,
      likelyObjection,
      keyPointsToClarify,
    };
  },

  runFullAnalysisReport(db, user) {
    const customers = customerService.getAccessibleCustomers(db, user);
    const customerIds = new Set(customers.map((c) => c.id));
    const quotes = db.quotes.filter((q) => customerIds.has(q.customerId));
    const orders = db.orders.filter(
      (o) => customerIds.has(o.customerId) && o.status !== 'cancelled'
    );
    const lost = customers.filter((c) => c.stage === 'lost');
    const activities = db.activities.filter((a) => customerIds.has(a.customerId));

    const notesAnalysis = this.analyzeSalesNotes(db, user);
    const lossAnalysis = this.analyzeLossReasons(db, user);

    // Top demanded products
    const prodCounts = new Map<string, number>();
    customers.forEach((c) =>
      c.requestedProducts.forEach((pid) => {
        const name = db.products.find((p) => p.id === pid)?.name ?? pid;
        prodCounts.set(name, (prodCounts.get(name) ?? 0) + 1);
      })
    );
    const topDemandedProducts = Array.from(prodCounts.entries())
      .map(([productName, count]) => ({ productName, count }))
      .sort((a, b) => b.count - a.count);

    // Highest converting segments
    const segmentGroups = new Map<CustomerType, { total: number; won: number }>();
    customers.forEach((c) => {
      const cur = segmentGroups.get(c.customerType) ?? { total: 0, won: 0 };
      cur.total += 1;
      if (c.stage === 'handed_to_odoo') cur.won += 1;
      segmentGroups.set(c.customerType, cur);
    });
    const highestConvertingSegments = Array.from(segmentGroups.entries())
      .map(([seg, stat]) => ({
        segmentLabel: CUSTOMER_TYPE_LABELS[seg],
        rate: stat.total > 0 ? Math.round((stat.won / stat.total) * 100) : null,
        count: stat.total,
      }))
      .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));

    return {
      generatedAt: new Date().toISOString(),
      mode: 'demo_local_analysis',
      disclaimer: DEMO_DISCLAIMER,
      sampleCounts: {
        customers: customers.length,
        quotes: quotes.length,
        orders: orders.length,
        lostDeals: lost.length,
        activities: activities.length,
      },
      acceptanceAndRejection: {
        topQuoteRejectionReasons: lossAnalysis.topQuoteRejections,
        topDemandedProducts,
        highestConvertingSegments,
        lossReasonsSummary: lossAnalysis.summary,
        recurringFollowUpIssues: notesAnalysis.followUpIssues,
        winningFactors: notesAnalysis.winningFactors,
      },
      repInsights: this.generateRepRecommendations(db, user),
      segmentInsights: this.generateSegmentRecommendations(db, user),
    };
  },

  saveProxyConfig(patch) {
    return storageService.updateDatabase((db) => ({
      ...db,
      geminiSettings: {
        ...db.geminiSettings,
        backendProxyEndpoint: patch.backendProxyEndpoint.trim() || '/api/gemini/sales-intelligence',
        preferredModel: patch.preferredModel.trim() || 'gemini-4-hydrogen',
      },
    }));
  },

  testBackendProxy() {
    const now = new Date().toISOString();
    const message =
      'لم يتم الاتصال الفعلي بـ Gemini Live API: النسخة الحالية تعمل على المتصفح فقط (Frontend DEMO) بدون خادم Backend وسيط. لحماية مفتاح GEMINI_API_KEY لا يُجرى أي اتصال مباشر من المتصفح.';

    const db = storageService.updateDatabase((state) => ({
      ...state,
      geminiSettings: {
        ...state.geminiSettings,
        connectionStatus: 'not_connected_backend_required',
        lastTestedAt: now,
        lastTestMessage: message,
      },
    }));

    return { db, ok: false, message };
  },
};
