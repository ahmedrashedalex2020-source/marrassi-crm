import {
  CRMDatabase,
  CustomerType,
  ObjectionCategory,
  SalesBestPractice,
  SalesObjectionEntry,
  User,
} from '../types/models';
import { CUSTOMER_TYPE_LABELS } from '../utils/formatters';
import { storageService } from './storageService';

export const OBJECTION_CATEGORY_LABELS: Record<ObjectionCategory, string> = {
  price_high: 'السعر مرتفع',
  cheaper_supplier: 'يوجد مورد أرخص',
  need_time: 'أحتاج وقتاً للتفكير',
  need_management_approval: 'أحتاج موافقة الإدارة',
  quantity_mismatch: 'الكمية غير مناسبة',
  need_sample: 'أحتاج عينة',
  delivery_timing: 'موعد التوريد غير مناسب',
  existing_supplier: 'لدي مورد حالي',
  quality_concern: 'غير متأكد من جودة المنتج',
  no_current_need: 'لا أحتاج المنتج حالياً',
};

export const ALL_OBJECTION_CATEGORIES: ObjectionCategory[] = [
  'price_high',
  'cheaper_supplier',
  'need_time',
  'need_management_approval',
  'quantity_mismatch',
  'need_sample',
  'delivery_timing',
  'existing_supplier',
  'quality_concern',
  'no_current_need',
];

export interface EnrichedObjection extends SalesObjectionEntry {
  liveOccurrencesCount: number;
  liveLostCount: number;
  lossConversionRate: number; // 0..100
  topSegmentLabels: string[];
  relatedProductNames: string[];
}

export interface SaveObjectionInput {
  id?: string;
  category: ObjectionCategory;
  title: string;
  bestResponse: string;
  discoveryQuestions: string[];
  relatedProductIds: string[];
  topSegments: CustomerType[];
  approveNow?: boolean;
}

export interface AddBestPracticeInput {
  title: string;
  objectionCategory: ObjectionCategory;
  customerType: CustomerType;
  productIds: string[];
  situation: string;
  winningAction: string;
  outcome: string;
  customerId?: string;
}

const VALID_CATEGORIES = new Set<string>(ALL_OBJECTION_CATEGORIES);

export const objectionsService = {
  computeObjectionsWithLiveStats(db: CRMDatabase): EnrichedObjection[] {
    const productMap = new Map(db.products.map((p) => [p.id, p.name]));

    // Build combined searchable text per customer (notes + activities + field visits + loss reason)
    const customerTexts = db.customers.map((c) => {
      const actNotes = db.activities
        .filter((a) => a.customerId === c.id)
        .map((a) => `${a.notes} ${a.outcome ?? ''}`)
        .join(' ');
      const visitNotes = db.fieldVisits
        .filter((v) => v.customerId === c.id)
        .map((v) => `${v.clientObjections} ${v.repNotes}`)
        .join(' ');
      return {
        customer: c,
        text: `${c.notes} ${c.lossReasonDetails ?? ''} ${actNotes} ${visitNotes}`,
      };
    });

    return (db.salesObjections ?? []).map((entry) => {
      const keywords = entry.keywords.length > 0 ? entry.keywords : [entry.title];
      const matchedCustomers = customerTexts.filter(({ text, customer }) => {
        if (entry.category === 'price_high' && customer.lossReason === 'price_higher') return true;
        if (entry.category === 'cheaper_supplier' && customer.lossReason === 'bought_competitor')
          return true;
        if (entry.category === 'quantity_mismatch' && customer.lossReason === 'quantity_mismatch')
          return true;
        if (
          entry.category === 'delivery_timing' &&
          customer.lossReason === 'delivery_transport_issue'
        )
          return true;
        if (
          entry.category === 'no_current_need' &&
          (customer.lossReason === 'project_postponed' ||
            customer.lossReason === 'project_cancelled')
        )
          return true;
        return keywords.some((kw) => kw && text.includes(kw));
      });

      const matchedLost = matchedCustomers.filter((m) => m.customer.stage === 'lost').length;
      const liveOccurrencesCount = entry.baseOccurrences + matchedCustomers.length;
      const liveLostCount = entry.baseLostCount + matchedLost;
      const lossConversionRate =
        liveOccurrencesCount > 0
          ? Math.min(100, Math.round((liveLostCount / liveOccurrencesCount) * 100))
          : 0;

      // Combine dynamic segments with seeded topSegments
      const segCounts = new Map<CustomerType, number>();
      entry.topSegments.forEach((s) => segCounts.set(s, (segCounts.get(s) ?? 0) + 1));
      matchedCustomers.forEach((m) => {
        const s = m.customer.customerType;
        segCounts.set(s, (segCounts.get(s) ?? 0) + 1);
      });
      const topSegmentLabels = Array.from(segCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([seg]) => CUSTOMER_TYPE_LABELS[seg]);

      const prodCounts = new Map<string, number>();
      entry.relatedProductIds.forEach((pid) => prodCounts.set(pid, (prodCounts.get(pid) ?? 0) + 1));
      matchedCustomers.forEach((m) =>
        m.customer.requestedProducts.forEach((pid) =>
          prodCounts.set(pid, (prodCounts.get(pid) ?? 0) + 1)
        )
      );
      const relatedProductNames = Array.from(prodCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([pid]) => productMap.get(pid) ?? pid);

      return {
        ...entry,
        liveOccurrencesCount,
        liveLostCount,
        lossConversionRate,
        topSegmentLabels,
        relatedProductNames,
      };
    });
  },

  async extractObjectionsViaGemini(
    db: CRMDatabase,
    actor: User
  ): Promise<{
    ok: boolean;
    addedCount?: number;
    db?: CRMDatabase;
    error?: string;
  }> {
    const productMap = new Map(db.products.map((p) => [p.id, p.name]));
    const notesSamples: {
      customerName: string;
      segment: string;
      products: string[];
      stage: string;
      text: string;
    }[] = [];

    db.fieldVisits.forEach((v) => {
      if (v.clientObjections?.trim()) {
        const cust = db.customers.find((c) => c.id === v.customerId);
        notesSamples.push({
          customerName: v.companyName,
          segment: cust ? CUSTOMER_TYPE_LABELS[cust.customerType] : 'مقاول',
          products: v.discussedProductIds.map((pid) => productMap.get(pid) ?? pid),
          stage: cust?.stage ?? 'negotiation',
          text: `${v.clientObjections} — ${v.repNotes}`,
        });
      }
    });

    db.customers.forEach((c) => {
      const combined = [c.notes, c.lossReasonDetails].filter(Boolean).join(' — ').trim();
      if (combined.length > 10) {
        notesSamples.push({
          customerName: c.companyName || c.fullName,
          segment: CUSTOMER_TYPE_LABELS[c.customerType],
          products: c.requestedProducts.map((pid) => productMap.get(pid) ?? pid),
          stage: c.stage,
          text: combined,
        });
      }
    });

    if (notesSamples.length === 0) {
      return { ok: false, error: 'لا توجد ملاحظات مسجلة كافية لاستخراج الاعتراضات منها.' };
    }

    const existingTitles = (db.salesObjections ?? []).map((o) => o.title);

    try {
      const res = await fetch('/api/gemini/extract-objections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notesSamples, existingTitles }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        extracted?: {
          category?: string;
          title?: string;
          bestResponse?: string;
          discoveryQuestions?: string[];
          evidenceSnippet?: string;
        }[];
      };

      if (!res.ok || !payload.ok || !Array.isArray(payload.extracted)) {
        return {
          ok: false,
          error:
            payload.error ||
            'تعذر استخراج الاعتراضات عبر Gemini API حالياً. يرجى المحاولة مرة أخرى.',
        };
      }

      const now = new Date().toISOString();
      let addedCount = 0;

      const nextDb = storageService.updateDatabase((state) => {
        const existingLower = new Set(
          (state.salesObjections ?? []).map((o) => o.title.trim().toLowerCase())
        );
        const newEntries: SalesObjectionEntry[] = [];

        payload.extracted!.forEach((item, idx) => {
          const title = String(item.title ?? '').trim();
          if (!title || existingLower.has(title.toLowerCase())) return;
          existingLower.add(title.toLowerCase());
          const cat: ObjectionCategory = VALID_CATEGORIES.has(String(item.category))
            ? (item.category as ObjectionCategory)
            : 'price_high';

          newEntries.push({
            id: `OBJ-AI-${Date.now()}-${idx}`,
            category: cat,
            title,
            keywords: title.split(/\s+/).filter((w) => w.length >= 3).slice(0, 4),
            baseOccurrences: 1,
            baseLostCount: 0,
            topSegments: ['contractor'],
            relatedProductIds: ['PRD-01'],
            bestResponse: String(item.bestResponse ?? '').trim(),
            discoveryQuestions: Array.isArray(item.discoveryQuestions)
              ? item.discoveryQuestions.map(String).filter(Boolean)
              : [],
            approvalStatus:
              actor.role === 'SUPER_ADMIN' || actor.role === 'SALES_MANAGER'
                ? 'pending_review'
                : 'pending_review',
            source: 'gemini_extracted',
            evidenceSnippet: String(item.evidenceSnippet ?? '').trim() || undefined,
            updatedAt: now,
          });
        });

        addedCount = newEntries.length;
        return {
          ...state,
          salesObjections: [...newEntries, ...(state.salesObjections ?? [])],
        };
      });

      return { ok: true, addedCount, db: nextDb };
    } catch {
      return {
        ok: false,
        error: 'تعذر الاتصال بخادم Gemini API لاستخراج الاعتراضات.',
      };
    }
  },

  saveObjection(
    input: SaveObjectionInput,
    actor: User
  ): { ok: boolean; error?: string; db?: CRMDatabase } {
    const canApprove = actor.role === 'SUPER_ADMIN' || actor.role === 'SALES_MANAGER';
    if (input.id && !canApprove) {
      return { ok: false, error: 'تعديل ردود الاعتراضات المعتمدة متاح للمدير أو السوبر أدمن فقط.' };
    }
    if (!input.title.trim() || !input.bestResponse.trim()) {
      return { ok: false, error: 'يرجى كتابة اسم الاعتراض وأفضل رد مقترح.' };
    }

    const now = new Date().toISOString();
    const nextDb = storageService.updateDatabase((state) => {
      const list = [...(state.salesObjections ?? [])];
      if (input.id) {
        const idx = list.findIndex((o) => o.id === input.id);
        if (idx >= 0) {
          const prev = list[idx];
          list[idx] = {
            ...prev,
            category: input.category,
            title: input.title.trim(),
            bestResponse: input.bestResponse.trim(),
            discoveryQuestions: input.discoveryQuestions.filter((q) => q.trim().length > 0),
            relatedProductIds: input.relatedProductIds,
            topSegments: input.topSegments,
            approvalStatus: input.approveNow && canApprove ? 'approved' : prev.approvalStatus,
            approvedByName:
              input.approveNow && canApprove ? actor.fullName : prev.approvedByName,
            approvedAt: input.approveNow && canApprove ? now : prev.approvedAt,
            updatedAt: now,
          };
        }
      } else {
        list.unshift({
          id: `OBJ-MAN-${Date.now()}`,
          category: input.category,
          title: input.title.trim(),
          keywords: input.title
            .trim()
            .split(/\s+/)
            .filter((w) => w.length >= 3)
            .slice(0, 4),
          baseOccurrences: 1,
          baseLostCount: 0,
          topSegments: input.topSegments.length > 0 ? input.topSegments : ['contractor'],
          relatedProductIds: input.relatedProductIds,
          bestResponse: input.bestResponse.trim(),
          discoveryQuestions: input.discoveryQuestions.filter((q) => q.trim().length > 0),
          approvalStatus: canApprove ? 'approved' : 'pending_review',
          approvedByName: canApprove ? actor.fullName : undefined,
          approvedAt: canApprove ? now : undefined,
          source: 'manual',
          updatedAt: now,
        });
      }
      return { ...state, salesObjections: list };
    });

    return { ok: true, db: nextDb };
  },

  approveObjection(
    objectionId: string,
    actor: User
  ): { ok: boolean; error?: string; db?: CRMDatabase } {
    if (actor.role === 'SALES_REPRESENTATIVE') {
      return { ok: false, error: 'اعتماد الردود متاح لمدير المبيعات أو السوبر أدمن فقط.' };
    }
    const now = new Date().toISOString();
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      salesObjections: (state.salesObjections ?? []).map((o) =>
        o.id === objectionId
          ? {
              ...o,
              approvalStatus: 'approved',
              approvedByName: actor.fullName,
              approvedAt: now,
              updatedAt: now,
            }
          : o
      ),
    }));
    return { ok: true, db: nextDb };
  },

  addBestPractice(
    input: AddBestPracticeInput,
    actor: User
  ): { ok: boolean; error?: string; db?: CRMDatabase } {
    if (!input.title.trim() || !input.winningAction.trim()) {
      return { ok: false, error: 'يرجى استكمال عنوان الموقف والإجراء الناجح.' };
    }
    const record: SalesBestPractice = {
      id: `BP-${Date.now()}`,
      title: input.title.trim(),
      objectionCategory: input.objectionCategory,
      customerType: input.customerType,
      productIds: input.productIds,
      situation: input.situation.trim(),
      winningAction: input.winningAction.trim(),
      outcome: input.outcome.trim() || 'تم حسم التعاقد وتسليم الملف إلى Odoo.',
      repName: actor.fullName,
      customerId: input.customerId || undefined,
      createdAt: new Date().toISOString(),
      isApproved: actor.role !== 'SALES_REPRESENTATIVE',
    };
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      salesBestPractices: [record, ...(state.salesBestPractices ?? [])],
    }));
    return { ok: true, db: nextDb };
  },
};
