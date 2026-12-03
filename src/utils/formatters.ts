import {
  CustomerType,
  LeadSource,
  LossReasonCode,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PipelineStage,
  PriorityLevel,
  QuoteStatus,
  TaskStatus,
  TaskType,
  UserRole,
} from '../types/models';

export const EGYPT_TIMEZONE = 'Africa/Cairo';

export function formatEGP(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  return `${formatted} ج.م`;
}

export function formatCompactEGP(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(2)} مليون ج.م`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)} ألف ج.م`;
  }
  return `${Math.round(amount)} ج.م`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(1)}%`;
}

export function formatEgyptDate(isoString?: string | null): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: EGYPT_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatEgyptDateTime(isoString?: string | null): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: EGYPT_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export const formatDateArabic = formatEgyptDate;
export const formatDateTimeArabic = formatEgyptDateTime;

/**
 * Normalizes Egyptian mobile/landline phone numbers for reliable duplicate detection.
 * Converts +2010..., 002010..., 2010..., spaces, dashes -> 010xxxxxxxx
 */
export function normalizeEgyptPhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0020') && digits.length >= 14) {
    return '0' + digits.slice(4);
  }
  if (digits.startsWith('20') && digits.length >= 12) {
    return '0' + digits.slice(2);
  }
  if (digits.length === 10 && /^[1][0125]/.test(digits)) {
    return '0' + digits;
  }
  return digits;
}

export function isValidEgyptPhone(raw: string): boolean {
  const normalized = normalizeEgyptPhone(raw);
  return /^01[0125]\d{8}$/.test(normalized) || /^02\d{8}$/.test(normalized);
}

export function toWhatsAppUrl(rawPhone: string, prefillText?: string): string | null {
  const normalized = normalizeEgyptPhone(rawPhone);
  if (!/^01[0125]\d{8}$/.test(normalized)) return null;
  const intl = `2${normalized}`;
  const query = prefillText ? `?text=${encodeURIComponent(prefillText)}` : '';
  return `https://wa.me/${intl}${query}`;
}

export function toTelUrl(rawPhone: string): string {
  const normalized = normalizeEgyptPhone(rawPhone);
  return `tel:${normalized || rawPhone.replace(/\s+/g, '')}`;
}

export function getTodayISO(): string {
  // Returns YYYY-MM-DD in Egypt timezone
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: EGYPT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return parts;
}

/** Standard RFC4122 v4 UUID helper for backend-portable entity IDs */
export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function exportRowsToCSV(
  filenamePrefix: string,
  headers: string[],
  rows: (string | number | null | undefined)[][]
): void {
  const escapeCsv = (val: string | number | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filenamePrefix}-${getTodayISO()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ============================================================================
// Arabic Domain Dictionaries
// ============================================================================

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'السوبر أدمن',
  SALES_MANAGER: 'مدير المبيعات',
  SALES_REPRESENTATIVE: 'مندوب مبيعات',
};

export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  contractor: 'مقاول',
  developer: 'مطور عقاري',
  trader: 'تاجر مواد بناء',
  distributor: 'موزع',
  engineering_office: 'مكتب هندسي',
  consultant: 'استشاري',
  direct_client: 'عميل مباشر',
};

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  meta_lead_ads: 'Meta Lead Ads',
  facebook_lead_form: 'Facebook Lead Form',
  facebook_messenger: 'Facebook Messenger',
  whatsapp: 'واتساب',
  field_visit: 'زيارة ميدانية',
  referral: 'إحالة',
  inbound_call: 'اتصال وارد',
  other: 'مصدر آخر',
};

export const PIPELINE_STAGE_META: Record<
  PipelineStage,
  { label: string; textColor: string; barColor: string; order: number }
> = {
  new: { label: 'جديد', textColor: 'text-ink-secondary', barColor: 'bg-ink-muted', order: 1 },
  contacted: { label: 'تواصل', textColor: 'text-ink', barColor: 'bg-ink-secondary', order: 2 },
  qualification: { label: 'مؤهل', textColor: 'text-brand font-semibold', barColor: 'bg-brand/70', order: 3 },
  quote: { label: 'عرض سعر', textColor: 'text-status-warn-text font-medium', barColor: 'bg-status-warn-text', order: 4 },
  negotiation: { label: 'تفاوض', textColor: 'text-brand font-bold', barColor: 'bg-brand', order: 5 },
  handed_to_odoo: {
    label: 'تم التعاقد (تسليم إلى Odoo)',
    textColor: 'text-status-ok-text font-semibold',
    barColor: 'bg-status-ok-text',
    order: 6,
  },
  lost: { label: 'مرفوض / مفقود', textColor: 'text-status-danger-text', barColor: 'bg-status-danger-text', order: 7 },
};

export const ACTIVE_PIPELINE_STAGES: PipelineStage[] = [
  'new',
  'contacted',
  'qualification',
  'quote',
  'negotiation',
];

export const ALL_PIPELINE_STAGES: PipelineStage[] = [
  ...ACTIVE_PIPELINE_STAGES,
  'handed_to_odoo',
  'lost',
];

export const PRIORITY_META: Record<PriorityLevel, { label: string; textColor: string }> = {
  high: { label: 'عالية', textColor: 'text-brand font-bold' },
  medium: { label: 'متوسطة', textColor: 'text-status-warn-text font-medium' },
  low: { label: 'منخفضة', textColor: 'text-ink-secondary' },
};

export const LOSS_REASON_LABELS: Record<LossReasonCode, string> = {
  price_higher: 'السعر أعلى من المنافس',
  bought_competitor: 'العميل اشترى من منافس',
  not_serious: 'عدم جدية العميل',
  product_unavailable: 'عدم توافر المنتج',
  quantity_mismatch: 'عدم مناسبة الكمية',
  delayed_response: 'تأخر الرد أو المتابعة',
  delivery_transport_issue: 'مشكلة في النقل أو التوصيل',
  project_postponed: 'تأجيل المشروع',
  project_cancelled: 'إلغاء المشروع',
  other: 'سبب آخر',
};

export const QUOTE_STATUS_META: Record<QuoteStatus, { label: string; textColor: string }> = {
  draft: { label: 'مسودة', textColor: 'text-ink-secondary' },
  issued: { label: 'صادر', textColor: 'text-ink font-semibold' },
  viewed: { label: 'تمت المشاهدة', textColor: 'text-status-ok-text font-medium' },
  negotiation: { label: 'تفاوض', textColor: 'text-status-warn-text font-medium' },
  accepted: { label: 'مقبول', textColor: 'text-status-ok-text font-semibold' },
  rejected: { label: 'مرفوض', textColor: 'text-status-danger-text font-medium' },
  expired: { label: 'منتهي الصلاحية', textColor: 'text-status-warn-text font-medium' },
  cancelled: { label: 'ملغي', textColor: 'text-ink-muted' },
};

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; textColor: string }> = {
  new: { label: 'جديد', textColor: 'text-ink font-medium' },
  preparing: { label: 'قيد التجهيز', textColor: 'text-status-warn-text font-medium' },
  ready: { label: 'جاهز للتوريد', textColor: 'text-status-ok-text font-medium' },
  out_for_delivery: { label: 'خرج للتسليم', textColor: 'text-brand font-semibold' },
  delivered: { label: 'تم التسليم', textColor: 'text-status-ok-text font-semibold' },
  partial: { label: 'تسليم جزئي', textColor: 'text-status-warn-text font-medium' },
  cancelled: { label: 'ملغي', textColor: 'text-status-danger-text' },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'نقدي',
  bank_transfer: 'تحويل بنكي',
  cheque: 'شيك',
  e_wallet: 'تحويل إلكتروني',
  other: 'أخرى',
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; textColor: string }> = {
  paid: { label: 'مسدد بالكامل', textColor: 'text-status-ok-text font-semibold' },
  partial: { label: 'سداد جزئي', textColor: 'text-status-warn-text font-medium' },
  due_today: { label: 'مستحق اليوم', textColor: 'text-brand font-semibold' },
  overdue: { label: 'متأخر', textColor: 'text-status-danger-text font-semibold' },
  upcoming: { label: 'مستحق لاحقاً', textColor: 'text-ink-secondary' },
};

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  call: 'اتصال',
  whatsapp: 'واتساب',
  field_visit: 'زيارة ميدانية',
  send_quote: 'إرسال عرض سعر',
  review_quote: 'مراجعة عرض سعر',
  negotiation_followup: 'متابعة تفاوض',
  collection: 'تحصيل',
  delivery_followup: 'متابعة تسليم',
  reorder: 'إعادة طلب',
};

export const TASK_STATUS_META: Record<TaskStatus, { label: string; textColor: string }> = {
  new: { label: 'جديدة', textColor: 'text-ink font-semibold' },
  in_progress: { label: 'قيد التنفيذ', textColor: 'text-status-warn-text font-medium' },
  completed: { label: 'مكتملة', textColor: 'text-status-ok-text font-semibold' },
  overdue: { label: 'متأخرة', textColor: 'text-status-danger-text font-semibold' },
  cancelled: { label: 'ملغاة', textColor: 'text-ink-muted' },
};

export const EGYPT_REGIONS = [
  'الشيخ زايد',
  '6 أكتوبر',
  'حدائق أكتوبر',
  'الحي الصناعي',
  'مدينة السادس من أكتوبر',
  'الجيزة',
  'القاهرة',
  'القليوبية',
  'مناطق أخرى',
];

export const EGYPT_GOVERNORATES = [
  'الجيزة',
  'القاهرة',
  'القليوبية',
  'المنوفية',
  'الشرقية',
  'الإسكندرية',
  'أخرى',
];
