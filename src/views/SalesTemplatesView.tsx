import React, { useMemo, useState } from 'react';
import {
  MessageSquareText,
  Copy,
  MessageCircle,
  Edit3,
  Plus,
  Check,
  X,
  Info,
  RotateCcw,
} from 'lucide-react';
import { SalesMessageTemplate, SalesTemplateCategory } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { customerService } from '../services/customerService';
import {
  ALL_TEMPLATE_CATEGORIES,
  DYNAMIC_TEMPLATE_VARIABLES,
  SALES_TEMPLATE_CATEGORY_LABELS,
  salesTemplatesService,
} from '../services/salesTemplatesService';
import { PIPELINE_STAGE_META } from '../utils/formatters';

export function SalesTemplatesView() {
  const { currentUser } = useAuth();
  const { db, setDb, notify } = useCRM();

  const accessibleCustomers = useMemo(() => {
    if (!currentUser) return [];
    return customerService
      .getAccessibleCustomers(db, currentUser)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [db, currentUser]);

  const [categoryFilter, setCategoryFilter] = useState<SalesTemplateCategory | 'all'>('all');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    () => db.salesTemplates[0]?.id ?? ''
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    () => accessibleCustomers[0]?.id ?? ''
  );

  const [editMode, setEditMode] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] = useState<SalesTemplateCategory>('new_lead_welcome');
  const [draftBody, setDraftBody] = useState('');
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const templates = db.salesTemplates ?? [];
  const filteredTemplates = useMemo(
    () =>
      categoryFilter === 'all'
        ? templates
        : templates.filter((t) => t.category === categoryFilter),
    [templates, categoryFilter]
  );

  const activeTemplate: SalesMessageTemplate | null = useMemo(
    () =>
      filteredTemplates.find((t) => t.id === selectedTemplateId) ??
      filteredTemplates[0] ??
      null,
    [filteredTemplates, selectedTemplateId]
  );

  const selectedCustomer = useMemo(
    () => accessibleCustomers.find((c) => c.id === selectedCustomerId) ?? null,
    [accessibleCustomers, selectedCustomerId]
  );

  if (!currentUser) return null;

  const renderedMessage = activeTemplate
    ? salesTemplatesService.renderTemplateForCustomer(activeTemplate.body, {
        db,
        currentUser,
        customer: selectedCustomer,
      })
    : '';

  const waUrl = selectedCustomer
    ? salesTemplatesService.buildWhatsAppUrl(selectedCustomer.primaryPhone, renderedMessage)
    : null;

  const startEdit = (tpl: SalesMessageTemplate) => {
    setIsCreatingNew(false);
    setDraftTitle(tpl.title);
    setDraftCategory(tpl.category);
    setDraftBody(tpl.body);
    setEditMode(true);
  };

  const startCreate = () => {
    setIsCreatingNew(true);
    setDraftTitle('');
    setDraftCategory('quote_followup');
    setDraftBody(
      'أهلاً بحضرتك يا أستاذ {customer_name}، مع حضرتك {representative_name} من مراسي بلس بخصوص احتياج شركة {company_name} لمنتج ({product_name}).'
    );
    setEditMode(true);
  };

  const insertVariable = (token: string) => {
    setDraftBody((prev) => `${prev}${prev.endsWith(' ') || prev === '' ? '' : ' '}${token}`);
  };

  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = salesTemplatesService.saveTemplate(
      {
        id: isCreatingNew ? undefined : activeTemplate?.id,
        category: draftCategory,
        title: draftTitle,
        body: draftBody,
      },
      currentUser
    );
    if (!res.ok || !res.db) {
      notify(res.error ?? 'تعذر حفظ القالب.', 'error');
      return;
    }
    setDb(res.db);
    if (isCreatingNew && res.db.salesTemplates[0]) {
      setSelectedTemplateId(res.db.salesTemplates[0].id);
    }
    setEditMode(false);
    setIsCreatingNew(false);
    notify('تم حفظ قالب الرسالة بنجاح.');
  };

  const handleCopy = async () => {
    if (!renderedMessage) return;
    try {
      await navigator.clipboard.writeText(renderedMessage);
      setCopiedId(activeTemplate?.id ?? 'copied');
      setTimeout(() => setCopiedId(null), 2000);
      notify('تم نسخ الرسالة الجاهزة بنجاح.');
    } catch {
      notify('تعذر النسخ التلقائي — يرجى نسخ النص يدوياً.', 'error');
    }
  };

  const handleResetDefaults = () => {
    const next = salesTemplatesService.resetDefaultTemplates();
    setDb(next);
    setEditMode(false);
    setSelectedTemplateId(next.salesTemplates[0]?.id ?? '');
    notify('تمت استعادة قوالب الرسائل الافتراضية.');
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-ink flex items-center gap-2">
            <MessageSquareText className="w-5 h-5 text-brand" />
            <span>مكتبة رسائل البيع (Sales Templates)</span>
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            رسائل احترافية بالعربية المصرية لمرحلة العملاء المحتملين حتى التعاقد إلى Odoo — قابلة للتعديل والنسخ وفتح واتساب بدون إرسال تلقائي أو أسعار
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {currentUser.role === 'SUPER_ADMIN' && (
            <button
              type="button"
              onClick={handleResetDefaults}
              className="h-9 px-3 bg-surface hover:bg-hover text-ink-secondary border border-hairline text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>استعادة الافتراضي</span>
            </button>
          )}
          <button
            type="button"
            onClick={startCreate}
            className="h-9 px-3.5 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>قالب جديد</span>
          </button>
        </div>
      </div>

      {/* Customer Picker & Category Filter */}
      <section className="bg-surface rounded-md border border-hairline p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
            تطبيق المتغيرات الديناميكية على عميل (للمعاينة والنسخ وواتساب)
          </label>
          <select
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
            className="w-full h-9 px-3 text-xs font-semibold bg-elevated border border-hairline rounded-lg text-ink focus:border-brand focus:bg-elevated focus:outline-none"
          >
            <option value="">معاينة افتراضية بدون عميل محدد</option>
            {accessibleCustomers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.companyName} — {c.fullName} ({PIPELINE_STAGE_META[c.stage].label}) ·{' '}
                {c.primaryPhone}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
            تصفية حسب تصنيف الرسالة
          </label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as SalesTemplateCategory | 'all')}
            className="w-full h-9 px-3 text-xs bg-elevated border border-hairline rounded-lg text-ink focus:border-brand focus:bg-elevated focus:outline-none"
          >
            <option value="all">كل التصنيفات ({templates.length})</option>
            {ALL_TEMPLATE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {SALES_TEMPLATE_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Main Split View: Template List + Live Preview / Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Template Selector List */}
        <section className="lg:col-span-5 bg-surface rounded-md border border-hairline divide-y divide-hairline">
          {filteredTemplates.map((tpl) => {
            const selected = activeTemplate?.id === tpl.id && !isCreatingNew;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setSelectedTemplateId(tpl.id);
                  setEditMode(false);
                  setIsCreatingNew(false);
                }}
                className={`w-full p-3.5 text-right transition-colors cursor-pointer ${
                  selected ? 'bg-brand-soft' : 'hover:bg-hover'
                }`}
              >
                <div
                  className={`text-xs font-bold ${
                    selected ? 'text-brand' : 'text-ink'
                  }`}
                >
                  {tpl.title}
                </div>
                <div className="text-[11px] text-ink-secondary mt-0.5">
                  {SALES_TEMPLATE_CATEGORY_LABELS[tpl.category]} · آخر تحديث بواسطة {tpl.updatedByName}
                </div>
              </button>
            );
          })}
          {filteredTemplates.length === 0 && (
            <div className="p-6 text-center text-xs text-ink-secondary">
              لا توجد قوالب في هذا التصنيف حالياً.
            </div>
          )}
        </section>

        {/* Live Rendered Preview or Editor */}
        <section className="lg:col-span-7 bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-4">
          {editMode ? (
            <form onSubmit={handleSaveTemplate} className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-hairline">
                <h2 className="text-sm font-bold text-ink">
                  {isCreatingNew ? 'إنشاء قالب رسالة جديد' : 'تعديل قالب الرسالة'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditMode(false);
                    setIsCreatingNew(false);
                  }}
                  className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    عنوان القالب
                  </label>
                  <input
                    type="text"
                    required
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="مثال: متابعة عرض السعر بعد 48 ساعة"
                    className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    التصنيف
                  </label>
                  <select
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value as SalesTemplateCategory)}
                    className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg"
                  >
                    {ALL_TEMPLATE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {SALES_TEMPLATE_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Clickable Dynamic Variable Insertion Bar */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-ink-secondary">
                  إدراج متغير ديناميكي في النص:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DYNAMIC_TEMPLATE_VARIABLES.map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => insertVariable(v.token)}
                      className="px-2 py-1 text-[11px] font-mono bg-elevated hover:bg-brand-soft text-ink border border-hairline hover:border-hairline-strong rounded-md cursor-pointer"
                      title={v.label}
                    >
                      {v.token}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                  نص الرسالة (بدون أي أسعار)
                </label>
                <textarea
                  rows={7}
                  required
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  className="w-full p-3 bg-elevated border border-hairline rounded-lg leading-relaxed focus:border-brand focus:bg-elevated focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
                <button
                  type="button"
                  onClick={() => {
                    setEditMode(false);
                    setIsCreatingNew(false);
                  }}
                  className="h-9 px-3.5 text-ink-secondary hover:bg-hover rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 bg-brand hover:bg-brand-hover text-white font-bold rounded-lg cursor-pointer"
                >
                  حفظ القالب
                </button>
              </div>
            </form>
          ) : activeTemplate ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-hairline">
                <div>
                  <h2 className="text-sm font-bold text-ink">{activeTemplate.title}</h2>
                  <div className="text-[11px] text-ink-secondary mt-0.5">
                    {SALES_TEMPLATE_CATEGORY_LABELS[activeTemplate.category]}
                    {selectedCustomer && (
                      <span>
                        {' '}
                        · مطبّق على: <strong className="text-ink">{selectedCustomer.companyName}</strong>
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => startEdit(activeTemplate)}
                  className="h-8 px-2.5 text-xs font-semibold text-brand hover:bg-brand-soft border border-brand-border rounded-lg inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>تعديل القالب</span>
                </button>
              </div>

              {/* Rendered Message Preview */}
              <div className="p-4 rounded-lg bg-elevated border border-hairline text-xs text-ink whitespace-pre-line leading-relaxed">
                {renderedMessage}
              </div>

              {/* Action Buttons: Copy + Manual WhatsApp */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedId === activeTemplate.id ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === activeTemplate.id ? 'تم النسخ' : 'نسخ الرسالة'}</span>
                  </button>

                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-4 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>فتح واتساب ({selectedCustomer?.primaryPhone})</span>
                    </a>
                  ) : (
                    <span className="text-[11px] text-ink-secondary">
                      اختر عميلاً برقم هاتف لتفعيل زر فتح واتساب
                    </span>
                  )}
                </div>
              </div>

              <div className="text-[11px] text-ink-secondary flex items-center gap-1.5 pt-2 border-t border-hairline">
                <Info className="w-3.5 h-3.5 text-brand shrink-0" />
                <span>
                  لا يتم إرسال أي رسالة تلقائياً — زر واتساب يفتح المحادثة بالنص الجاهز لتراجعه وتضغط إرسال بنفسك.
                </span>
              </div>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-ink-secondary">
              اختر قالباً من القائمة لاستعراضه أو تعديله.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
