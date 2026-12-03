import {
  CRMDatabase,
  Customer,
  SalesMessageTemplate,
  SalesTemplateCategory,
  User,
} from '../types/models';
import { createBatch4SeedData } from '../data/batch4SeedData';
import { normalizeEgyptPhone } from '../utils/formatters';
import { storageService } from './storageService';

export const SALES_TEMPLATE_CATEGORY_LABELS: Record<SalesTemplateCategory, string> = {
  new_lead_welcome: 'ترحيب بعميل جديد',
  no_answer_call: 'بعد عدم الرد على الاتصال',
  quote_request_received: 'تأكيد استلام طلب عرض السعر',
  quote_followup: 'متابعة طلب عرض السعر',
  price_objection_handling: 'معالجة اعتراض السعر',
  post_visit_followup: 'متابعة بعد الزيارة الميدانية',
  contract_confirmation: 'تأكيد التعاقد والتسليم إلى Odoo',
};

export const ALL_TEMPLATE_CATEGORIES: SalesTemplateCategory[] = [
  'new_lead_welcome',
  'no_answer_call',
  'quote_request_received',
  'quote_followup',
  'price_objection_handling',
  'post_visit_followup',
  'contract_confirmation',
];

export const DYNAMIC_TEMPLATE_VARIABLES: { token: string; label: string }[] = [
  { token: '{customer_name}', label: 'اسم العميل' },
  { token: '{company_name}', label: 'اسم الشركة' },
  { token: '{product_name}', label: 'المنتج المطلوب' },
  { token: '{quote_number}', label: 'رقم طلب عرض السعر' },
  { token: '{quote_expiry}', label: 'تاريخ انتهاء الصلاحية' },
  { token: '{representative_name}', label: 'اسم المندوب' },
  { token: '{company_phone}', label: 'رقم تليفون الشركة' },
];

export interface SaveTemplateInput {
  id?: string;
  category: SalesTemplateCategory;
  title: string;
  body: string;
}

export const salesTemplatesService = {
  renderTemplateForCustomer(
    body: string,
    params: { db: CRMDatabase; currentUser: User; customer?: Customer | null }
  ): string {
    const { db, currentUser, customer } = params;
    const productMap = new Map(db.products.map((p) => [p.id, p.name]));

    let productName = 'المنتجات الأسمنتية';
    let quoteNumber = 'قيد الإصدار';
    let quoteExpiry = 'خلال 7 أيام من الإصدار';

    if (customer) {
      const pNames = customer.requestedProducts
        .map((pid) => productMap.get(pid))
        .filter(Boolean);
      if (pNames.length > 0) {
        productName = pNames.join(' و');
      }
      const latestQuote = db.quotes
        .filter((q) => q.customerId === customer.id && q.status !== 'cancelled')
        .sort((a, b) => b.issueDate.localeCompare(a.issueDate))[0];
      if (latestQuote) {
        quoteNumber = latestQuote.quoteNumber;
        quoteExpiry = latestQuote.validUntil;
      }
    }

    const repName =
      customer?.assignedRepId
        ? db.users.find((u) => u.id === customer.assignedRepId)?.fullName ?? currentUser.fullName
        : currentUser.fullName;

    const replacements: Record<string, string> = {
      '{customer_name}': customer?.fullName || 'عميلنا الكريم',
      '{company_name}': customer?.companyName || 'شركتكم الموقرة',
      '{product_name}': productName,
      '{quote_number}': quoteNumber,
      '{quote_expiry}': quoteExpiry,
      '{representative_name}': repName,
      '{company_phone}': db.companySettings.primaryPhone || '01118098886',
    };

    let output = body;
    Object.entries(replacements).forEach(([token, val]) => {
      output = output.split(token).join(val);
    });
    return output;
  },

  buildWhatsAppUrl(phone: string | undefined, renderedText: string): string | null {
    if (!phone) return null;
    const normalized = normalizeEgyptPhone(phone);
    if (!normalized || normalized.length < 10) return null;
    const intl = normalized.startsWith('20')
      ? normalized
      : normalized.startsWith('0')
        ? `2${normalized}`
        : `20${normalized}`;
    return `https://wa.me/${intl}?text=${encodeURIComponent(renderedText)}`;
  },

  saveTemplate(
    input: SaveTemplateInput,
    actor: User
  ): { ok: boolean; error?: string; db?: CRMDatabase } {
    if (!input.title.trim() || !input.body.trim()) {
      return { ok: false, error: 'يرجى إدخال عنوان ونص الرسالة.' };
    }
    const now = new Date().toISOString();
    const nextDb = storageService.updateDatabase((state) => {
      const list = [...(state.salesTemplates ?? [])];
      if (input.id) {
        const idx = list.findIndex((t) => t.id === input.id);
        if (idx >= 0) {
          list[idx] = {
            ...list[idx],
            category: input.category,
            title: input.title.trim(),
            body: input.body.trim(),
            updatedAt: now,
            updatedByName: actor.fullName,
          };
        }
      } else {
        const created: SalesMessageTemplate = {
          id: `TPL-CUSTOM-${Date.now()}`,
          category: input.category,
          title: input.title.trim(),
          body: input.body.trim(),
          updatedAt: now,
          updatedByName: actor.fullName,
          isCustom: true,
        };
        list.unshift(created);
      }
      return { ...state, salesTemplates: list };
    });

    return { ok: true, db: nextDb };
  },

  resetDefaultTemplates(): CRMDatabase {
    const defaults = createBatch4SeedData().salesTemplates;
    return storageService.updateDatabase((state) => ({
      ...state,
      salesTemplates: defaults,
    }));
  },
};
