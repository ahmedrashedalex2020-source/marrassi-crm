import {
  Activity,
  CRMDatabase,
  Customer,
  CustomerChangeLog,
  DataQualityIssueCategory,
  DataQualitySeverity,
  LossReasonCode,
  PipelineStage,
  Task,
  User,
} from '../types/models';
import {
  ACTIVE_PIPELINE_STAGES,
  ALL_PIPELINE_STAGES,
  getTodayISO,
  isValidEgyptPhone,
  normalizeEgyptPhone,
  PAYMENT_METHOD_LABELS,
  PIPELINE_STAGE_META,
} from '../utils/formatters';
import { customerService } from './customerService';
import { storageService } from './storageService';

export interface DataQualityCategoryMeta {
  category: DataQualityIssueCategory;
  label: string;
  description: string;
  defaultSeverity: DataQualitySeverity;
}

export const DATA_QUALITY_CATEGORIES: DataQualityCategoryMeta[] = [
  {
    category: 'duplicate_customers',
    label: 'العملاء المكررين',
    description: 'سجلات عملاء بنفس رقم الهاتف الموحّد أو تطابق واضح في الاسم والشركة (لا يُدمج تلقائياً).',
    defaultSeverity: 'high',
  },
  {
    category: 'invalid_phone',
    label: 'عملاء بدون أرقام صحيحة',
    description: 'رقم هاتف مفقود أو لا يطابق صيغة رقم مصري صحيح (010/011/012/015 أو أرضي 02).',
    defaultSeverity: 'high',
  },
  {
    category: 'unassigned_customer',
    label: 'عملاء بدون مندوب',
    description: 'عملاء نشطون في قائمة الانتظار دون مندوب مسؤول أو مسندون لمستخدم غير نشط.',
    defaultSeverity: 'high',
  },
  {
    category: 'missing_stage',
    label: 'عملاء بدون مرحلة بيع',
    description: 'سجلات تفتقر إلى مرحلة صالحة داخل مسار المبيعات.',
    defaultSeverity: 'high',
  },
  {
    category: 'opportunity_no_followup',
    label: 'فرص بدون موعد متابعة',
    description: 'فرص مفتوحة بدون تاريخ متابعة قادم صالح أو بموعد فائت بلا مهمة مفتوحة.',
    defaultSeverity: 'medium',
  },
  {
    category: 'quote_missing_validity',
    label: 'عروض أسعار بدون تاريخ صلاحية',
    description: 'طلبات عروض أسعار تفتقر إلى تاريخ صلاحية صالح أو بصلاحية تسبق تاريخ الإصدار.',
    defaultSeverity: 'medium',
  },
  {
    category: 'order_without_quote',
    label: 'أوردرات غير مرتبطة بعرض سعر',
    description: 'أوردرات مؤكدة غير ملغاة لا تشير إلى طلب عرض سعر مرتبط عند الحاجة.',
    defaultSeverity: 'medium',
  },
  {
    category: 'payment_without_order',
    label: 'دفعات غير مرتبطة بأوردر',
    description: 'سجلات دفعات لا تشير إلى أوردر قائم في النظام (بدون عرض مبالغ).',
    defaultSeverity: 'high',
  },
  {
    category: 'incomplete_loss_reason',
    label: 'أسباب خسارة غير مكتملة',
    description: 'فرص مفقودة بدون تحديد سبب الخسارة الرسمي أو بدون تفاصيل توضيحية كافية.',
    defaultSeverity: 'medium',
  },
  {
    category: 'unclear_notes',
    label: 'ملاحظات غير واضحة',
    description: 'ملاحظات فارغة أو مختصرة جداً على عملاء مفتوحين أو أنشطة تواصل حديثة.',
    defaultSeverity: 'low',
  },
];

export interface DataQualityIssue {
  id: string;
  category: DataQualityIssueCategory;
  categoryLabel: string;
  severity: DataQualitySeverity;
  entityType: 'customer' | 'quote' | 'order' | 'payment' | 'activity' | 'duplicate_pair';
  entityId: string;
  customerId?: string;
  secondaryCustomerId?: string;
  title: string;
  details: string;
  repId: string | null;
  repName: string;
  canQuickFix: boolean;
  actionLabel: string;
  /** Optional raw snippet for editing forms */
  currentValue?: string;
}

export interface DataQualityCategorySummary {
  category: DataQualityIssueCategory;
  label: string;
  severity: DataQualitySeverity;
  checkedCount: number;
  issuesCount: number;
  healthyCount: number;
  passRatePercent: number;
}

export interface DataQualityRepSummary {
  repId: string;
  repName: string;
  issuesCount: number;
  highSeverityCount: number;
}

export interface DataQualityReport {
  generatedAt: string;
  overallScorePercent: number;
  totalChecksEvaluated: number;
  totalHealthyChecks: number;
  totalIssuesCount: number;
  highSeverityCount: number;
  mediumSeverityCount: number;
  lowSeverityCount: number;
  categories: DataQualityCategorySummary[];
  issues: DataQualityIssue[];
  byRep: DataQualityRepSummary[];
}

const VAGUE_NOTE_SET = new Set([
  'تمام',
  'تم',
  'تم التواصل',
  'اتصلت',
  'مكالمة',
  'متابعة',
  'لا يوجد',
  'غير محدد',
  'ok',
  'okay',
  'done',
  'test',
  '-',
  '—',
  '...',
]);

function isUnclearNoteText(raw?: string | null): boolean {
  const text = (raw ?? '').trim();
  if (!text) return true;
  const lowered = text.toLowerCase();
  if (VAGUE_NOTE_SET.has(lowered)) return true;
  // Require at least 12 characters of meaningful text
  return text.length < 12;
}

function normalizeCompanyName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^(شركة|مؤسسة|مجموعة|مكتب)\s+/u, '');
}

function buildPairKey(idA: string, idB: string): string {
  return [idA, idB].sort().join('|');
}

function isValidDateString(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return false;
  const t = new Date(val).getTime();
  return !Number.isNaN(t);
}

/**
 * DataQualityService — Live 10-point CRM data quality audit & safe user-confirmed fixes.
 * Safety invariant: NEVER deletes or merges customer records automatically.
 * Pricing invariant: NEVER exposes prices, totals, or EGP figures in any diagnostic output.
 */
export const dataQualityService = {
  scanDatabase(db: CRMDatabase, currentUser: User): DataQualityReport {
    const todayISO = getTodayISO();
    const nowMs = Date.now();
    const scopedCustomers = customerService.getAccessibleCustomers(db, currentUser);
    const scopedCustomerIds = new Set(scopedCustomers.map((c) => c.id));
    const customerMap = new Map(scopedCustomers.map((c) => [c.id, c]));
    const userMap = new Map(db.users.map((u) => [u.id, u]));
    const activeUserIds = new Set(db.users.filter((u) => u.isActive).map((u) => u.id));
    const quoteIds = new Set(db.quotes.map((q) => q.id));
    const orderIds = new Set(db.orders.map((o) => o.id));
    const dismissedPairs = new Set((db.dismissedDuplicatePairs ?? []).map((p) => p.pairKey));

    const issues: DataQualityIssue[] = [];
    const checkedByCat = new Map<DataQualityIssueCategory, number>();
    const issueCountByCat = new Map<DataQualityIssueCategory, number>();

    const registerChecked = (cat: DataQualityIssueCategory, count: number) => {
      checkedByCat.set(cat, Math.max(0, count));
    };

    const pushIssue = (issue: DataQualityIssue) => {
      issues.push(issue);
      issueCountByCat.set(issue.category, (issueCountByCat.get(issue.category) ?? 0) + 1);
    };

    const repInfo = (repId: string | null) => {
      if (!repId) return { repId: null, repName: 'غير مسند' };
      const u = userMap.get(repId);
      return { repId, repName: u?.fullName ?? 'مستخدم غير موجود' };
    };

    // 1. Duplicate customers (exact normalized phone or strong company+name match)
    registerChecked('duplicate_customers', scopedCustomers.length);
    const seenPairs = new Set<string>();
    for (let i = 0; i < scopedCustomers.length; i++) {
      for (let j = i + 1; j < scopedCustomers.length; j++) {
        const a = scopedCustomers[i];
        const b = scopedCustomers[j];
        const pairKey = buildPairKey(a.id, b.id);
        if (seenPairs.has(pairKey) || dismissedPairs.has(pairKey)) continue;

        const phoneA = normalizeEgyptPhone(a.primaryPhone || a.normalizedPhone || '');
        const phoneB = normalizeEgyptPhone(b.primaryPhone || b.normalizedPhone || '');
        const secA = a.secondaryPhone ? normalizeEgyptPhone(a.secondaryPhone) : '';
        const secB = b.secondaryPhone ? normalizeEgyptPhone(b.secondaryPhone) : '';

        let matchReason = '';
        if (phoneA.length >= 8 && (phoneA === phoneB || (secB && phoneA === secB))) {
          matchReason = `تطابق رقم الهاتف (${phoneA})`;
        } else if (secA.length >= 8 && secA === phoneB) {
          matchReason = `تطابق الهاتف البديل (${secA})`;
        } else {
          const compA = normalizeCompanyName(a.companyName);
          const compB = normalizeCompanyName(b.companyName);
          const nameA = a.fullName.trim().toLowerCase();
          const nameB = b.fullName.trim().toLowerCase();
          if (
            compA.length >= 4 &&
            !compA.includes('عميل مباشر') &&
            compA === compB &&
            nameA === nameB
          ) {
            matchReason = `تطابق اسم العميل والشركة (${a.companyName})`;
          }
        }

        if (matchReason) {
          seenPairs.add(pairKey);
          const rInfo = repInfo(a.assignedRepId);
          pushIssue({
            id: `dq-dup-${pairKey}`,
            category: 'duplicate_customers',
            categoryLabel: 'العملاء المكررين',
            severity: 'high',
            entityType: 'duplicate_pair',
            entityId: pairKey,
            customerId: a.id,
            secondaryCustomerId: b.id,
            title: `${a.companyName} (${a.fullName}) ↔ ${b.companyName} (${b.fullName})`,
            details: `${matchReason} — يتطلب مراجعة وتأكيد يدوي قبل أي دمج.`,
            repId: rInfo.repId,
            repName: rInfo.repName,
            canQuickFix: true,
            actionLabel: 'مراجعة وتأكيد الدمج',
          });
        }
      }
    }

    // 2. Customers without valid Egyptian phone numbers
    registerChecked('invalid_phone', scopedCustomers.length);
    for (const c of scopedCustomers) {
      if (!c.primaryPhone?.trim() || !isValidEgyptPhone(c.primaryPhone)) {
        const rInfo = repInfo(c.assignedRepId);
        pushIssue({
          id: `dq-phone-${c.id}`,
          category: 'invalid_phone',
          categoryLabel: 'عملاء بدون أرقام صحيحة',
          severity: 'high',
          entityType: 'customer',
          entityId: c.id,
          customerId: c.id,
          title: `${c.companyName} — ${c.fullName}`,
          details: c.primaryPhone?.trim()
            ? `الرقم المسجل «${c.primaryPhone}» لا يطابق صيغة رقم مصري صحيح.`
            : 'رقم الهاتف الأساسي غير مسجل.',
          repId: rInfo.repId,
          repName: rInfo.repName,
          canQuickFix: true,
          actionLabel: 'تصحيح الرقم',
          currentValue: c.primaryPhone || '',
        });
      }
    }

    // 3. Unassigned active customers (or assigned to inactive/missing user)
    const activeNonLost = scopedCustomers.filter((c) => c.stage !== 'lost');
    registerChecked('unassigned_customer', activeNonLost.length);
    for (const c of activeNonLost) {
      if (!c.assignedRepId || !activeUserIds.has(c.assignedRepId)) {
        pushIssue({
          id: `dq-unassigned-${c.id}`,
          category: 'unassigned_customer',
          categoryLabel: 'عملاء بدون مندوب',
          severity: 'high',
          entityType: 'customer',
          entityId: c.id,
          customerId: c.id,
          title: `${c.companyName} — ${c.fullName}`,
          details: !c.assignedRepId
            ? `العميل في منطقة ${c.region} بدون مندوب مسؤول حتى الآن.`
            : `العميل مسند لمستخدم غير نشط أو غير موجود (${c.assignedRepId}).`,
          repId: null,
          repName: 'غير مسند',
          canQuickFix: true,
          actionLabel: 'إسناد لمندوب',
        });
      }
    }

    // 4. Customers without valid pipeline stage
    const validStageSet = new Set<string>(ALL_PIPELINE_STAGES);
    registerChecked('missing_stage', scopedCustomers.length);
    for (const c of scopedCustomers) {
      if (!c.stage || !validStageSet.has(c.stage)) {
        const rInfo = repInfo(c.assignedRepId);
        pushIssue({
          id: `dq-stage-${c.id}`,
          category: 'missing_stage',
          categoryLabel: 'عملاء بدون مرحلة بيع',
          severity: 'high',
          entityType: 'customer',
          entityId: c.id,
          customerId: c.id,
          title: `${c.companyName} — ${c.fullName}`,
          details: 'مرحلة البيع غير محددة أو غير صالحة داخل المسار.',
          repId: rInfo.repId,
          repName: rInfo.repName,
          canQuickFix: true,
          actionLabel: 'تحديد المرحلة',
        });
      }
    }

    // 5. Open opportunities without valid upcoming follow-up date
    const openOpportunities = scopedCustomers.filter((c) =>
      ACTIVE_PIPELINE_STAGES.includes(c.stage)
    );
    const futureOpenTasksByCustomer = new Set(
      db.tasks
        .filter(
          (t) =>
            scopedCustomerIds.has(t.customerId) &&
            (t.status === 'new' || t.status === 'in_progress') &&
            isValidDateString(t.dueDate) &&
            new Date(t.dueDate).getTime() >= nowMs - 86400000
        )
        .map((t) => t.customerId)
    );
    registerChecked('opportunity_no_followup', openOpportunities.length);
    for (const c of openOpportunities) {
      const hasValidDate = isValidDateString(c.nextFollowUpAt);
      const isPast = hasValidDate && new Date(c.nextFollowUpAt!).getTime() < nowMs - 86400000;
      if (!hasValidDate || (isPast && !futureOpenTasksByCustomer.has(c.id))) {
        const rInfo = repInfo(c.assignedRepId);
        pushIssue({
          id: `dq-followup-${c.id}`,
          category: 'opportunity_no_followup',
          categoryLabel: 'فرص بدون موعد متابعة',
          severity: 'medium',
          entityType: 'customer',
          entityId: c.id,
          customerId: c.id,
          title: `${c.companyName} — ${c.fullName}`,
          details: !hasValidDate
            ? `فرصة مفتوحة في مرحلة «${PIPELINE_STAGE_META[c.stage].label}» بدون موعد متابعة مسجل.`
            : `موعد المتابعة المسجل فائت (${c.nextFollowUpAt!.slice(0, 10)}) بدون مهمة متابعة قادمة.`,
          repId: rInfo.repId,
          repName: rInfo.repName,
          canQuickFix: true,
          actionLabel: 'تحديد موعد متابعة',
          currentValue: todayISO,
        });
      }
    }

    // 6. Quotes without valid validity date (validUntil missing, invalid, or before issueDate)
    const scopedQuotes = db.quotes.filter(
      (q) => scopedCustomerIds.has(q.customerId) && q.status !== 'cancelled'
    );
    registerChecked('quote_missing_validity', scopedQuotes.length);
    for (const q of scopedQuotes) {
      const issueDay = q.issueDate ? q.issueDate.slice(0, 10) : '';
      const validOk =
        Boolean(q.validUntil?.trim()) &&
        isValidDateString(q.validUntil) &&
        (!issueDay || q.validUntil.slice(0, 10) >= issueDay);
      if (!validOk) {
        const cust = customerMap.get(q.customerId);
        const rInfo = repInfo(q.repId);
        pushIssue({
          id: `dq-quote-val-${q.id}`,
          category: 'quote_missing_validity',
          categoryLabel: 'عروض أسعار بدون تاريخ صلاحية',
          severity: 'medium',
          entityType: 'quote',
          entityId: q.id,
          customerId: q.customerId,
          title: `طلب عرض سعر ${q.quoteNumber} — ${cust?.companyName ?? 'عميل'}`,
          details: !q.validUntil?.trim()
            ? 'تاريخ الصلاحية غير محدد على طلب عرض السعر.'
            : `تاريخ الصلاحية (${q.validUntil}) غير صالح أو يسبق تاريخ الإصدار (${issueDay}).`,
          repId: rInfo.repId,
          repName: rInfo.repName,
          canQuickFix: true,
          actionLabel: 'تعيين تاريخ الصلاحية',
          currentValue: q.validUntil || '',
        });
      }
    }

    // 7. Orders not linked to a quote request when needed (strictly zero-price)
    const scopedOrders = db.orders.filter(
      (o) => scopedCustomerIds.has(o.customerId) && o.status !== 'cancelled'
    );
    registerChecked('order_without_quote', scopedOrders.length);
    for (const o of scopedOrders) {
      if (!o.quoteId || !quoteIds.has(o.quoteId)) {
        const cust = customerMap.get(o.customerId);
        const rInfo = repInfo(o.repId);
        pushIssue({
          id: `dq-order-qt-${o.id}`,
          category: 'order_without_quote',
          categoryLabel: 'أوردرات غير مرتبطة بعرض سعر',
          severity: 'medium',
          entityType: 'order',
          entityId: o.id,
          customerId: o.customerId,
          title: `أوردر ${o.orderNumber} — ${cust?.companyName ?? 'عميل'}`,
          details: !o.quoteId
            ? 'الأوردر غير مرتبط بأي طلب عرض سعر مرجعي في النظام.'
            : `رقم عرض السعر المرتبط (${o.quoteId}) غير موجود في سجل طلبات عروض الأسعار.`,
          repId: rInfo.repId,
          repName: rInfo.repName,
          canQuickFix: true,
          actionLabel: 'ربط بطلب عرض سعر',
        });
      }
    }

    // 8. Payments not linked to an existing order (strictly zero-price — NO EGP shown)
    const scopedPayments = db.payments.filter((p) => scopedCustomerIds.has(p.customerId));
    registerChecked('payment_without_order', scopedPayments.length);
    for (const p of scopedPayments) {
      if (!p.orderId || !orderIds.has(p.orderId)) {
        const cust = customerMap.get(p.customerId);
        const rInfo = repInfo(cust?.assignedRepId ?? null);
        pushIssue({
          id: `dq-pay-ord-${p.id}`,
          category: 'payment_without_order',
          categoryLabel: 'دفعات غير مرتبطة بأوردر',
          severity: 'high',
          entityType: 'payment',
          entityId: p.id,
          customerId: p.customerId,
          title: `سجل دفعة ${p.id} — ${cust?.companyName ?? 'عميل'}`,
          details: `تاريخ الاستحقاق ${p.dueDate} · طريقة الدفع: ${PAYMENT_METHOD_LABELS[p.method]} — غير مرتبط بأوردر قائم.`,
          repId: rInfo.repId,
          repName: rInfo.repName,
          canQuickFix: true,
          actionLabel: 'ربط بأوردر',
        });
      }
    }

    // 9. Incomplete loss reasons on lost deals
    const lostCustomers = scopedCustomers.filter((c) => c.stage === 'lost');
    registerChecked('incomplete_loss_reason', lostCustomers.length);
    for (const c of lostCustomers) {
      const missingCode = !c.lossReason;
      const missingDetails = !c.lossReasonDetails || c.lossReasonDetails.trim().length < 10;
      if (missingCode || missingDetails) {
        const rInfo = repInfo(c.assignedRepId);
        pushIssue({
          id: `dq-loss-${c.id}`,
          category: 'incomplete_loss_reason',
          categoryLabel: 'أسباب خسارة غير مكتملة',
          severity: 'medium',
          entityType: 'customer',
          entityId: c.id,
          customerId: c.id,
          title: `${c.companyName} — ${c.fullName}`,
          details: missingCode
            ? 'الفرصة مغلقة كمفقودة بدون اختيار سبب خسارة من القائمة.'
            : 'تم اختيار سبب الخسارة لكن التفاصيل التوضيحية ناقصة أو غير كافية.',
          repId: rInfo.repId,
          repName: rInfo.repName,
          canQuickFix: true,
          actionLabel: 'استكمال سبب الخسارة',
          currentValue: c.lossReasonDetails || '',
        });
      }
    }

    // 10. Unclear notes (open customers or recent manual activities with empty/vague notes)
    const manualActivityTypes = new Set(['call', 'visit', 'note', 'whatsapp']);
    const scopedManualActivities = db.activities
      .filter((a) => scopedCustomerIds.has(a.customerId) && manualActivityTypes.has(a.type))
      .slice(0, 60);
    registerChecked('unclear_notes', openOpportunities.length + scopedManualActivities.length);

    for (const c of openOpportunities) {
      if (isUnclearNoteText(c.notes)) {
        const rInfo = repInfo(c.assignedRepId);
        pushIssue({
          id: `dq-note-cus-${c.id}`,
          category: 'unclear_notes',
          categoryLabel: 'ملاحظات غير واضحة',
          severity: 'low',
          entityType: 'customer',
          entityId: c.id,
          customerId: c.id,
          title: `ملاحظات العميل: ${c.companyName}`,
          details: c.notes?.trim()
            ? `الملاحظة الحالية مختصرة جداً أو غير واضحة: «${c.notes.trim()}»`
            : 'لا توجد ملاحظات مسجلة لاحتياج العميل أو حالته.',
          repId: rInfo.repId,
          repName: rInfo.repName,
          canQuickFix: true,
          actionLabel: 'توضيح الملاحظة',
          currentValue: c.notes || '',
        });
      }
    }

    for (const a of scopedManualActivities) {
      if (isUnclearNoteText(a.notes)) {
        const cust = customerMap.get(a.customerId);
        const rInfo = repInfo(a.userId);
        pushIssue({
          id: `dq-note-act-${a.id}`,
          category: 'unclear_notes',
          categoryLabel: 'ملاحظات غير واضحة',
          severity: 'low',
          entityType: 'activity',
          entityId: a.id,
          customerId: a.customerId,
          title: `ملاحظة نشاط على ${cust?.companyName ?? 'عميل'}`,
          details: a.notes?.trim()
            ? `ملاحظة النشاط مختصرة جداً: «${a.notes.trim()}»`
            : 'تم تسجيل نشاط تواصل بدون توضيح النتيجة.',
          repId: rInfo.repId,
          repName: rInfo.repName,
          canQuickFix: true,
          actionLabel: 'توضيح الملاحظة',
          currentValue: a.notes || '',
        });
      }
    }

    // Build category summaries & real aggregate quality score
    let totalChecksEvaluated = 0;
    let totalHealthyChecks = 0;

    const categories: DataQualityCategorySummary[] = DATA_QUALITY_CATEGORIES.map((meta) => {
      const checkedCount = checkedByCat.get(meta.category) ?? 0;
      const issuesCount = issueCountByCat.get(meta.category) ?? 0;
      const healthyCount = Math.max(0, checkedCount - issuesCount);
      const passRatePercent =
        checkedCount === 0
          ? 100
          : Math.max(0, Math.min(100, Math.round((healthyCount / checkedCount) * 1000) / 10));

      totalChecksEvaluated += checkedCount;
      totalHealthyChecks += healthyCount;

      return {
        category: meta.category,
        label: meta.label,
        severity: meta.defaultSeverity,
        checkedCount,
        issuesCount,
        healthyCount,
        passRatePercent,
      };
    });

    const overallScorePercent =
      totalChecksEvaluated === 0
        ? 100
        : Math.max(
            0,
            Math.min(100, Math.round((totalHealthyChecks / totalChecksEvaluated) * 1000) / 10)
          );

    // Group issues by rep
    const repBuckets = new Map<string, DataQualityRepSummary>();
    for (const iss of issues) {
      const key = iss.repId ?? 'unassigned';
      const entry = repBuckets.get(key) ?? {
        repId: key,
        repName: iss.repName,
        issuesCount: 0,
        highSeverityCount: 0,
      };
      entry.issuesCount += 1;
      if (iss.severity === 'high') entry.highSeverityCount += 1;
      repBuckets.set(key, entry);
    }

    const severityRank: Record<DataQualitySeverity, number> = { high: 0, medium: 1, low: 2 };
    issues.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

    return {
      generatedAt: new Date().toISOString(),
      overallScorePercent,
      totalChecksEvaluated,
      totalHealthyChecks,
      totalIssuesCount: issues.length,
      highSeverityCount: issues.filter((i) => i.severity === 'high').length,
      mediumSeverityCount: issues.filter((i) => i.severity === 'medium').length,
      lowSeverityCount: issues.filter((i) => i.severity === 'low').length,
      categories,
      issues,
      byRep: Array.from(repBuckets.values()).sort((a, b) => b.issuesCount - a.issuesCount),
    };
  },

  /**
   * User-confirmed duplicate merge ONLY. Never invoked automatically.
   * Re-links all related entities to primaryCustomerId and deletes duplicateCustomerId.
   */
  mergeDuplicateCustomers(
    primaryCustomerId: string,
    duplicateCustomerId: string,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    if (primaryCustomerId === duplicateCustomerId) {
      return { db: storageService.loadDatabase(), error: 'لا يمكن دمج نفس السجل مع نفسه.' };
    }
    const now = new Date().toISOString();
    const nextDb = storageService.updateDatabase((db) => {
      const primary = db.customers.find((c) => c.id === primaryCustomerId);
      const duplicate = db.customers.find((c) => c.id === duplicateCustomerId);
      if (!primary || !duplicate) return db;

      const mergedProducts = Array.from(
        new Set([...primary.requestedProducts, ...duplicate.requestedProducts])
      );
      const mergedSecondaryPhone =
        primary.secondaryPhone ||
        (duplicate.normalizedPhone !== primary.normalizedPhone ? duplicate.primaryPhone : undefined);
      const mergedNotes = [
        primary.notes?.trim(),
        duplicate.notes?.trim() && duplicate.notes.trim() !== primary.notes?.trim()
          ? `[مدمج من ${duplicate.id}]: ${duplicate.notes.trim()}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const changeLog: CustomerChangeLog = {
        id: `chg-merge-${Date.now()}`,
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        field: 'دمج سجل مكرر (بتأكيد المستخدم)',
        oldValue: `${duplicate.id} (${duplicate.companyName})`,
        newValue: `تم الدمج في ${primary.id} ونقل الأنشطة والطلبات والمهام المرتبطة.`,
      };

      const mergeActivity: Activity = {
        id: `ACT-MERGE-${Date.now()}`,
        customerId: primary.id,
        type: 'note',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `تم دمج السجل المكرر ${duplicate.id} (${duplicate.companyName} — ${duplicate.fullName}) في هذا العميل بعد التأكيد اليدوي.`,
        isDemo: true,
      };

      const updatedPrimary: Customer = {
        ...primary,
        secondaryPhone: mergedSecondaryPhone,
        requestedProducts: mergedProducts,
        notes: mergedNotes,
        assignedRepId: primary.assignedRepId ?? duplicate.assignedRepId,
        changeLogs: [changeLog, ...primary.changeLogs],
      };

      return {
        ...db,
        customers: db.customers
          .filter((c) => c.id !== duplicateCustomerId)
          .map((c) => (c.id === primaryCustomerId ? updatedPrimary : c)),
        activities: [
          mergeActivity,
          ...db.activities.map((a) =>
            a.customerId === duplicateCustomerId ? { ...a, customerId: primaryCustomerId } : a
          ),
        ],
        quotes: db.quotes.map((q) =>
          q.customerId === duplicateCustomerId ? { ...q, customerId: primaryCustomerId } : q
        ),
        orders: db.orders.map((o) =>
          o.customerId === duplicateCustomerId ? { ...o, customerId: primaryCustomerId } : o
        ),
        payments: db.payments.map((p) =>
          p.customerId === duplicateCustomerId ? { ...p, customerId: primaryCustomerId } : p
        ),
        tasks: db.tasks.map((t) =>
          t.customerId === duplicateCustomerId ? { ...t, customerId: primaryCustomerId } : t
        ),
        fieldVisits: db.fieldVisits.map((v) =>
          v.customerId === duplicateCustomerId ? { ...v, customerId: primaryCustomerId } : v
        ),
        followUpEnrollments: db.followUpEnrollments.map((e) =>
          e.customerId === duplicateCustomerId ? { ...e, customerId: primaryCustomerId } : e
        ),
        aiCoachAnalyses: db.aiCoachAnalyses.map((a) =>
          a.customerId === duplicateCustomerId ? { ...a, customerId: primaryCustomerId } : a
        ),
      };
    });

    return { db: nextDb };
  },

  dismissDuplicatePair(customerIdA: string, customerIdB: string, actor: User): CRMDatabase {
    const pairKey = buildPairKey(customerIdA, customerIdB);
    const now = new Date().toISOString();
    return storageService.updateDatabase((db) => {
      const existing = db.dismissedDuplicatePairs ?? [];
      if (existing.some((p) => p.pairKey === pairKey)) return db;
      return {
        ...db,
        dismissedDuplicatePairs: [
          { pairKey, dismissedAt: now, dismissedByName: actor.fullName },
          ...existing,
        ],
      };
    });
  },

  fixCustomerPhone(
    customerId: string,
    newPhone: string,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    if (!isValidEgyptPhone(newPhone)) {
      return {
        db: storageService.loadDatabase(),
        error: 'يرجى إدخال رقم مصري صحيح (مثال: 010xxxxxxxx أو 02xxxxxxxx).',
      };
    }
    const res = customerService.updateCustomer(customerId, { primaryPhone: newPhone.trim() }, actor);
    if (res.duplicate) {
      return {
        db: res.db,
        error: `هذا الرقم مسجل بالفعل لدى العميل ${res.duplicate.companyName} (${res.duplicate.fullName}).`,
      };
    }
    return { db: res.db };
  },

  assignCustomerRep(customerId: string, repId: string, actor: User): CRMDatabase {
    const now = new Date().toISOString();
    return storageService.updateDatabase((db) => {
      const rep = db.users.find((u) => u.id === repId && u.isActive);
      const cust = db.customers.find((c) => c.id === customerId);
      if (!rep || !cust) return db;

      const activity: Activity = {
        id: `ACT-DQ-ASN-${Date.now()}`,
        customerId,
        type: 'assigned',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `تم إسناد العميل إلى ${rep.fullName} عبر مركز جودة البيانات.`,
        isDemo: true,
      };

      const changeLog: CustomerChangeLog = {
        id: `chg-dq-asn-${Date.now()}`,
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        field: 'المندوب المسؤول',
        oldValue: cust.assignedRepId ?? 'غير مسند',
        newValue: rep.fullName,
      };

      return {
        ...db,
        customers: db.customers.map((c) =>
          c.id === customerId
            ? {
                ...c,
                assignedRepId: rep.id,
                assignedAt: now,
                assignmentMethod: 'manual',
                changeLogs: [changeLog, ...c.changeLogs],
              }
            : c
        ),
        activities: [activity, ...db.activities],
      };
    });
  },

  fixCustomerStage(customerId: string, newStage: PipelineStage, actor: User): CRMDatabase {
    const now = new Date().toISOString();
    return storageService.updateDatabase((db) => {
      const cust = db.customers.find((c) => c.id === customerId);
      if (!cust) return db;

      const changeLog: CustomerChangeLog = {
        id: `chg-dq-stg-${Date.now()}`,
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        field: 'مرحلة البيع',
        oldValue: cust.stage ? PIPELINE_STAGE_META[cust.stage]?.label ?? String(cust.stage) : 'غير محددة',
        newValue: PIPELINE_STAGE_META[newStage].label,
      };

      return {
        ...db,
        customers: db.customers.map((c) =>
          c.id === customerId
            ? { ...c, stage: newStage, changeLogs: [changeLog, ...c.changeLogs] }
            : c
        ),
      };
    });
  },

  scheduleOpportunityFollowUp(
    customerId: string,
    nextDateYYYYMMDD: string,
    createTask: boolean,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    if (!nextDateYYYYMMDD || !isValidDateString(nextDateYYYYMMDD)) {
      return { db: storageService.loadDatabase(), error: 'يرجى اختيار تاريخ متابعة صالح.' };
    }
    const isoTarget = new Date(`${nextDateYYYYMMDD}T10:00:00`).toISOString();
    const now = new Date().toISOString();

    const nextDb = storageService.updateDatabase((db) => {
      const cust = db.customers.find((c) => c.id === customerId);
      if (!cust) return db;

      const changeLog: CustomerChangeLog = {
        id: `chg-dq-fup-${Date.now()}`,
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        field: 'موعد المتابعة القادم',
        oldValue: cust.nextFollowUpAt ? cust.nextFollowUpAt.slice(0, 10) : 'غير محدد',
        newValue: nextDateYYYYMMDD,
      };

      const nextTasks = [...db.tasks];
      if (createTask) {
        const task: Task = {
          id: `TSK-DQ-${Date.now()}`,
          title: `متابعة فرصة: ${cust.companyName}`,
          customerId: cust.id,
          type: 'call',
          assignedUserId: cust.assignedRepId ?? actor.id,
          createdAt: now,
          dueDate: isoTarget,
          priority: cust.priority,
          status: 'new',
          notes: 'مهمة متابعة مجدولة عبر مركز جودة البيانات لضمان استمرارية المتابعة.',
          isDemo: true,
        };
        nextTasks.unshift(task);
      }

      return {
        ...db,
        customers: db.customers.map((c) =>
          c.id === customerId
            ? { ...c, nextFollowUpAt: isoTarget, changeLogs: [changeLog, ...c.changeLogs] }
            : c
        ),
        tasks: nextTasks,
      };
    });

    return { db: nextDb };
  },

  fixQuoteValidity(
    quoteId: string,
    validUntilYYYYMMDD: string,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    if (!validUntilYYYYMMDD || !isValidDateString(validUntilYYYYMMDD)) {
      return { db: storageService.loadDatabase(), error: 'يرجى اختيار تاريخ صلاحية صالح.' };
    }
    const now = new Date().toISOString();
    const currentDb = storageService.loadDatabase();
    const target = currentDb.quotes.find((q) => q.id === quoteId);
    if (!target) {
      return { db: currentDb, error: 'طلب عرض السعر غير موجود.' };
    }
    const issueDay = target.issueDate ? target.issueDate.slice(0, 10) : '';
    if (issueDay && validUntilYYYYMMDD < issueDay) {
      return {
        db: currentDb,
        error: `تاريخ الصلاحية يجب أن يكون في أو بعد تاريخ الإصدار (${issueDay}).`,
      };
    }

    const nextDb = storageService.updateDatabase((db) => ({
      ...db,
      quotes: db.quotes.map((q) =>
        q.id === quoteId
          ? {
              ...q,
              validUntil: validUntilYYYYMMDD,
              revisions: [
                {
                  id: `rev-dq-${Date.now()}`,
                  timestamp: now,
                  userId: actor.id,
                  userName: actor.fullName,
                  summary: `تحديث تاريخ الصلاحية إلى ${validUntilYYYYMMDD} عبر مركز جودة البيانات`,
                  previousTotalEGP: 0,
                  newTotalEGP: 0,
                },
                ...q.revisions,
              ],
            }
          : q
      ),
    }));

    return { db: nextDb };
  },

  linkOrderToQuote(
    orderId: string,
    quoteId: string,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    const currentDb = storageService.loadDatabase();
    const order = currentDb.orders.find((o) => o.id === orderId);
    const quote = currentDb.quotes.find((q) => q.id === quoteId);
    if (!order || !quote) {
      return { db: currentDb, error: 'تعذر العثور على الأوردر أو طلب عرض السعر المحدد.' };
    }
    const now = new Date().toISOString();
    const activity: Activity = {
      id: `ACT-DQ-OQ-${Date.now()}`,
      customerId: order.customerId,
      type: 'note',
      timestamp: now,
      userId: actor.id,
      userName: actor.fullName,
      notes: `تم ربط الأوردر ${order.orderNumber} بطلب عرض السعر ${quote.quoteNumber} عبر مركز جودة البيانات.`,
      isDemo: true,
    };

    const nextDb = storageService.updateDatabase((db) => ({
      ...db,
      orders: db.orders.map((o) => (o.id === orderId ? { ...o, quoteId: quote.id } : o)),
      activities: [activity, ...db.activities],
    }));
    return { db: nextDb };
  },

  linkPaymentToOrder(
    paymentId: string,
    orderId: string,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    const currentDb = storageService.loadDatabase();
    const payment = currentDb.payments.find((p) => p.id === paymentId);
    const order = currentDb.orders.find((o) => o.id === orderId);
    if (!payment || !order) {
      return { db: currentDb, error: 'تعذر العثور على الدفعة أو الأوردر المحدد.' };
    }
    const now = new Date().toISOString();
    const activity: Activity = {
      id: `ACT-DQ-PO-${Date.now()}`,
      customerId: payment.customerId,
      type: 'note',
      timestamp: now,
      userId: actor.id,
      userName: actor.fullName,
      notes: `تم ربط سجل الدفعة ${payment.id} بالأوردر ${order.orderNumber} عبر مركز جودة البيانات.`,
      isDemo: true,
    };

    const nextDb = storageService.updateDatabase((db) => ({
      ...db,
      payments: db.payments.map((p) => (p.id === paymentId ? { ...p, orderId: order.id } : p)),
      activities: [activity, ...db.activities],
    }));
    return { db: nextDb };
  },

  fixLossReason(
    customerId: string,
    lossReason: LossReasonCode,
    lossReasonDetails: string,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    const cleaned = lossReasonDetails.trim();
    if (cleaned.length < 10) {
      return {
        db: storageService.loadDatabase(),
        error: 'يرجى كتابة توضيح واضح لسبب الخسارة (10 أحرف على الأقل).',
      };
    }
    const now = new Date().toISOString();
    const nextDb = storageService.updateDatabase((db) => ({
      ...db,
      customers: db.customers.map((c) => {
        if (c.id !== customerId) return c;
        const changeLog: CustomerChangeLog = {
          id: `chg-dq-loss-${Date.now()}`,
          timestamp: now,
          userId: actor.id,
          userName: actor.fullName,
          field: 'استكمال سبب الخسارة',
          oldValue: c.lossReasonDetails || 'ناقص',
          newValue: cleaned,
        };
        return {
          ...c,
          lossReason,
          lossReasonDetails: cleaned,
          changeLogs: [changeLog, ...c.changeLogs],
        };
      }),
    }));
    return { db: nextDb };
  },

  fixUnclearNote(
    targetType: 'customer' | 'activity',
    targetId: string,
    newNotes: string,
    actor: User
  ): { db: CRMDatabase; error?: string } {
    const cleaned = newNotes.trim();
    if (isUnclearNoteText(cleaned)) {
      return {
        db: storageService.loadDatabase(),
        error: 'يرجى كتابة ملاحظة واضحة ومفيدة (12 حرفاً على الأقل).',
      };
    }
    if (targetType === 'customer') {
      const res = customerService.updateCustomer(targetId, { notes: cleaned }, actor);
      return { db: res.db };
    }
    const nextDb = storageService.updateDatabase((db) => ({
      ...db,
      activities: db.activities.map((a) => (a.id === targetId ? { ...a, notes: cleaned } : a)),
    }));
    return { db: nextDb };
  },
};
