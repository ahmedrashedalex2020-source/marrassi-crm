import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Printer,
  Edit3,
  Trash2,
  ArrowLeftRight,
  AlertTriangle,
  X,
  History,
} from 'lucide-react';
import { Quote, QuoteStatus } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { customerService } from '../services/customerService';
import { salesService } from '../services/salesService';
import { quoteService } from '../services/quoteService';
import {
  formatEgyptDate,
  formatEgyptDateTime,
  getTodayISO,
  QUOTE_STATUS_META,
} from '../utils/formatters';

type QuoteViewTab = 'quotes' | 'catalog';
type QuoteFilterMode = 'all' | 'issued' | 'no_reply_48h' | 'expiring_soon' | 'accepted' | 'expired';

export function QuotesView() {
  const { currentUser } = useAuth();
  const {
    db,
    setDb,
    navPreset,
    openCustomerProfile,
    navigateTo,
    notify,
    runAutomationCheck,
    clearPreselectedQuoteCustomer,
  } = useCRM();

  const [activeTab, setActiveTab] = useState<QuoteViewTab>('quotes');
  const [filterMode, setFilterMode] = useState<QuoteFilterMode>('all');
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [printingQuote, setPrintingQuote] = useState<Quote | null>(null);
  const [historyQuote, setHistoryQuote] = useState<Quote | null>(null);

  useEffect(() => {
    if (navPreset.quoteFilter) {
      setFilterMode(navPreset.quoteFilter);
      setActiveTab('quotes');
    }
    if (navPreset.preselectedQuoteCustomerId) {
      setActiveTab('quotes');
      setEditingQuote(null);
      setPreselectedCustomerId(navPreset.preselectedQuoteCustomerId);
      setIsModalOpen(true);
    }
  }, [navPreset]);

  if (!currentUser) return null;

  const accessibleCustomers = useMemo(
    () => customerService.getAccessibleCustomers(db, currentUser),
    [db, currentUser]
  );
  const accessibleIds = useMemo(
    () => new Set(accessibleCustomers.map((c) => c.id)),
    [accessibleCustomers]
  );

  const visibleQuotes = useMemo(() => {
    const nowMs = Date.now();
    return db.quotes
      .filter((q) => accessibleIds.has(q.customerId))
      .filter((q) => {
        if (filterMode === 'issued') return q.status === 'issued';
        if (filterMode === 'accepted') return q.status === 'accepted';
        if (filterMode === 'expired') return quoteService.isExpired(q);
        if (filterMode === 'expiring_soon') return quoteService.isExpiringSoon(q);
        if (filterMode === 'no_reply_48h') {
          return (
            q.status === 'issued' &&
            !q.clientRespondedAt &&
            (nowMs - new Date(q.issueDate).getTime()) / 3600000 >= 48
          );
        }
        return true;
      });
  }, [db.quotes, accessibleIds, filterMode]);

  const handleStatusChange = (quoteId: string, status: QuoteStatus) => {
    const nextDb = quoteService.updateQuoteStatus(quoteId, status, currentUser);
    setDb(nextDb);
    runAutomationCheck(true);
    notify(`تم تحديث حالة العرض إلى «${QUOTE_STATUS_META[status].label}».`);
  };

  const handleHandoverToOdoo = (quote: Quote) => {
    const customer = db.customers.find((c) => c.id === quote.customerId);
    if (!customer) return;
    const summaryProducts = quote.items
      .map((i) => `${i.productName} (${i.quantity} ${i.unit})`)
      .join(' + ');
    const res = salesService.handoverToOdoo(
      quote.customerId,
      currentUser,
      `تم التعاقد بناءً على طلب عرض السعر ${quote.quoteNumber} (إصدار ${quote.issueDate.slice(0, 10)}) — الأصناف: ${summaryProducts}.`
    );
    setDb(res.db);
    runAutomationCheck(true);
    notify(
      `تم توثيق التعاقد وتحويل «${customer.companyName}» إلى قائمة تسليم Odoo وإيقاف المتابعات المفتوحة.`
    );
    navigateTo('odoo_handover');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 no-print">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-ink">
            طلبات عروض الأسعار وكتالوج المنتجات
          </h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            قاعدة ثابتة: عروض الأسعار تظهر بدون سعر منشور وتُسجَّل كطلب عرض سعر بتاريخ إصدار وصلاحية فقط
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingQuote(null);
            setIsModalOpen(true);
          }}
          className="h-10 px-4 bg-brand hover:bg-brand-hover text-white text-xs sm:text-sm font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>إنشاء طلب عرض سعر</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-hairline no-print">
        <button
          type="button"
          onClick={() => setActiveTab('quotes')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'quotes'
              ? 'border-brand-border text-ink'
              : 'border-transparent text-ink-secondary'
          }`}
        >
          عروض الأسعار ({visibleQuotes.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'catalog'
              ? 'border-brand-border text-ink'
              : 'border-transparent text-ink-secondary'
          }`}
        >
          كتالوج المنتجات الداخلي ({db.products.length})
        </button>
      </div>

      {/* TAB 1: QUOTES */}
      {activeTab === 'quotes' && (
        <div className="space-y-4 no-print">
          {/* Segmented Filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'الكل'],
                ['issued', 'صادر'],
                ['no_reply_48h', 'بدون رد > 48 ساعة'],
                ['expiring_soon', 'قاربت على الانتهاء'],
                ['accepted', 'مقبول'],
                ['expired', 'منتهي الصلاحية'],
              ] as [QuoteFilterMode, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                  filterMode === key
                    ? 'bg-brand text-white border-brand'
                    : 'bg-surface text-ink-secondary border-hairline hover:bg-hover'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {visibleQuotes.map((q) => {
              const customer = db.customers.find((c) => c.id === q.customerId);
              const rep = db.users.find((u) => u.id === q.repId);
              const expiringSoon = quoteService.isExpiringSoon(q);
              const expired = quoteService.isExpired(q);
              const isHandedToOdoo = customer?.stage === 'handed_to_odoo';

              return (
                <div
                  key={q.id}
                  className="bg-surface border border-hairline rounded-md p-4 space-y-2.5"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-ink">{q.quoteNumber}</span>
                        <span>·</span>
                        <span className={QUOTE_STATUS_META[q.status].textColor}>
                          {QUOTE_STATUS_META[q.status].label}
                        </span>
                        {expiringSoon && (
                          <>
                            <span>·</span>
                            <span className="text-status-warn-text font-semibold inline-flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              قارب على انتهاء الصلاحية
                            </span>
                          </>
                        )}
                        {expired && (
                          <>
                            <span>·</span>
                            <span className="text-status-danger-text font-semibold">منتهي الصلاحية</span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => customer && openCustomerProfile(customer.id)}
                        className="mt-1 text-base font-bold text-ink hover:text-brand cursor-pointer text-right block"
                      >
                        {customer?.companyName ?? 'عميل'} — {customer?.fullName ?? ''}
                      </button>

                      <div className="text-xs text-ink-secondary mt-0.5">
                        الإصدار: {formatEgyptDate(q.issueDate)} · صالح حتى:{' '}
                        <span className="font-mono">{q.validUntil}</span> · المندوب:{' '}
                        {rep?.fullName ?? '—'}
                      </div>
                    </div>

                    <div className="flex flex-col sm:items-end gap-1">
                      <div className="text-sm font-bold text-ink">
                        طلب عرض سعر — بدون سعر منشور
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-ink-secondary">
                        تاريخ الإصدار: {formatEgyptDate(q.issueDate)} · الصلاحية: {q.validUntil}
                      </div>
                    </div>
                  </div>

                  {/* Line Items Summary (Quantities Only — Strictly No Published Prices) */}
                  <div className="text-xs text-ink-secondary bg-elevated border border-hairline rounded-sm p-3 space-y-1">
                    {q.items.map((item) => (
                      <div key={item.id} className="flex flex-wrap justify-between gap-2">
                        <span className="font-semibold text-ink">{item.productName}</span>
                        <span className="font-mono tabular-nums text-ink-secondary">
                          الكمية المطلوبة: {item.quantity} {item.unit}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Actions Row */}
                  <div className="pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="تحديث حالة العرض"
                        value={q.status}
                        onChange={(e) => handleStatusChange(q.id, e.target.value as QuoteStatus)}
                        className="h-9 px-2.5 text-xs font-medium bg-elevated border border-hairline rounded-md cursor-pointer"
                      >
                        {(Object.keys(QUOTE_STATUS_META) as QuoteStatus[]).map((st) => (
                          <option key={st} value={st}>
                            الحالة: {QUOTE_STATUS_META[st].label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuote(q);
                          setIsModalOpen(true);
                        }}
                        className="h-9 px-3 bg-surface hover:bg-hover border border-hairline text-xs font-semibold text-ink rounded-md inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setHistoryQuote(q)}
                        className="h-9 px-3 bg-surface hover:bg-hover border border-hairline text-xs font-semibold text-ink-secondary rounded-md inline-flex items-center gap-1 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>التعديلات ({q.revisions.length})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPrintingQuote(q)}
                        className="h-9 px-3 bg-surface hover:bg-hover border border-hairline text-xs font-semibold text-ink rounded-md inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>طباعة / PDF</span>
                      </button>
                    </div>

                    {isHandedToOdoo ? (
                      <button
                        type="button"
                        onClick={() => navigateTo('odoo_handover')}
                        className="text-xs font-semibold text-status-ok-text hover:underline cursor-pointer"
                      >
                        تم التعاقد — مُسلَّم إلى Odoo
                      </button>
                    ) : (
                      q.status !== 'cancelled' &&
                      q.status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => handleHandoverToOdoo(q)}
                          className="h-8 px-3 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <span>تم التعاقد - تحويل إلى Odoo</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}

            {visibleQuotes.length === 0 && (
              <div className="bg-surface border border-hairline rounded-md p-10 text-center">
                <p className="text-sm font-semibold text-ink">
                  لا توجد عروض أسعار مطابقة للتصفية الحالية.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: INTERNAL PRODUCT CATALOG (STRICTLY NO PUBLISHED PRICES) */}
      {activeTab === 'catalog' && (
        <div className="space-y-4 no-print">
          <div className="p-3.5 bg-brand-soft border border-brand-border rounded-md text-xs text-ink">
            <strong>قاعدة تسعير مراسي بلس:</strong> الكتالوج داخلي للمواصفات والوحدات فقط ولا يتضمن أي أسعار عامة أو ثابتة؛ يتم تسعير كل طلبية عبر عرض سعر خاص حسب الكمية والموقع.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {db.products.map((prod) => (
              <div
                key={prod.id}
                className="bg-surface border border-hairline rounded-md p-5 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span className="font-mono font-bold text-brand">{prod.id}</span>
                  <span className={prod.status === 'active' ? 'text-status-ok-text font-semibold' : 'text-ink-secondary'}>
                    {prod.status === 'active' ? 'نشط' : 'غير نشط'}
                  </span>
                </div>
                <h3 className="text-base font-bold text-ink">{prod.name}</h3>
                <div className="text-xs text-ink-secondary">
                  النوع: {prod.category} · المقاس: {prod.dimensions} · الوحدة:{' '}
                  <strong>{prod.unit}</strong>
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">{prod.description}</p>
                <div className="pt-2 border-t border-hairline text-xs font-semibold text-brand">
                  السعر: يُحدد عبر عرض سعر خاص فقط
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create / Edit Quote Modal */}
      {isModalOpen && (
        <QuoteEditorModal
          existingQuote={editingQuote}
          preselectedCustomerId={preselectedCustomerId}
          onClose={() => {
            setIsModalOpen(false);
            setEditingQuote(null);
            setPreselectedCustomerId(null);
            clearPreselectedQuoteCustomer();
          }}
        />
      )}

      {/* Revision History Modal */}
      {historyQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/65" onClick={() => setHistoryQuote(null)} />
          <div className="relative z-10 w-full max-w-lg bg-surface border border-hairline rounded-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <h3 className="text-base font-bold text-ink">
                سجل تغييرات عرض السعر {historyQuote.quoteNumber}
              </h3>
              <button type="button" onClick={() => setHistoryQuote(null)}>
                <X className="w-5 h-5 text-ink-secondary" />
              </button>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {historyQuote.revisions.map((rev) => (
                <div key={rev.id} className="p-3 bg-elevated border border-hairline rounded-sm text-xs space-y-1">
                  <div className="flex justify-between text-ink-secondary">
                    <span className="font-bold text-ink">{rev.userName}</span>
                    <span>{formatEgyptDateTime(rev.timestamp)}</span>
                  </div>
                  <div className="text-ink">{rev.summary}</div>
                  <div className="text-[11px] text-ink-secondary">
                    طلب عرض سعر مسجل بدون سعر منشور
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Printable Quote Sheet Modal */}
      {printingQuote && (
        <PrintableQuoteModal
          quote={printingQuote}
          onClose={() => setPrintingQuote(null)}
        />
      )}
    </div>
  );
}

function QuoteEditorModal({
  existingQuote,
  preselectedCustomerId,
  onClose,
}: {
  existingQuote: Quote | null;
  preselectedCustomerId?: string | null;
  onClose: () => void;
}) {
  const { currentUser } = useAuth();
  const { db, setDb, notify, runAutomationCheck } = useCRM();

  const accessibleCustomers = customerService
    .getAccessibleCustomers(db, currentUser!)
    .filter((c) => c.stage !== 'handed_to_odoo' || c.id === existingQuote?.customerId);

  const [customerId, setCustomerId] = useState(
    existingQuote?.customerId ?? preselectedCustomerId ?? accessibleCustomers[0]?.id ?? ''
  );
  const [validUntil, setValidUntil] = useState(
    existingQuote?.validUntil ??
      new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [status, setStatus] = useState<QuoteStatus>(existingQuote?.status ?? 'issued');
  const [items, setItems] = useState<
    { productId: string; quantity: number; unitPriceEGP: number }[]
  >(
    existingQuote
      ? existingQuote.items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          unitPriceEGP: 0,
        }))
      : [{ productId: db.products[0]?.id ?? 'PRD-01', quantity: 50, unitPriceEGP: 0 }]
  );
  const [paymentTerms, setPaymentTerms] = useState(
    existingQuote?.paymentTerms ?? db.companySettings.defaultPaymentTerms
  );
  const [notes, setNotes] = useState(existingQuote?.notes ?? '');
  const [revisionSummary, setRevisionSummary] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!currentUser) return null;

  const updateItem = (
    idx: number,
    patch: Partial<{ productId: string; quantity: number; unitPriceEGP: number }>
  ) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch, unitPriceEGP: 0 } : it)));
  };

  const addLineItem = () => {
    setItems((prev) => [
      ...prev,
      { productId: db.products[0]?.id ?? 'PRD-01', quantity: 10, unitPriceEGP: 0 },
    ]);
  };

  const removeLineItem = (idx: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = quoteService.saveQuote(
      {
        id: existingQuote?.id,
        customerId,
        validUntil,
        items: items.map((i) => ({ ...i, unitPriceEGP: 0 })),
        discountEGP: 0,
        transportCostEGP: 0,
        paymentTerms,
        notes,
        status,
        revisionSummary,
      },
      currentUser
    );
    if (res.error) {
      setError(res.error);
      return;
    }
    setDb(res.db);
    runAutomationCheck(true);
    notify(
      existingQuote
        ? `تم حفظ تعديلات طلب عرض السعر ${res.quote?.quoteNumber}.`
        : `تم تسجيل طلب عرض السعر ${res.quote?.quoteNumber} محلياً بدون سعر منشور.`
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-black/65" onClick={onClose} />
      <div className="relative z-10 w-full max-w-3xl bg-surface border border-hairline rounded-lg shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-ink">
              {existingQuote ? `تعديل طلب عرض السعر ${existingQuote.quoteNumber}` : 'إنشاء طلب عرض سعر جديد'}
            </h3>
            <p className="text-xs text-ink-secondary mt-0.5">
              يُحفظ الطلب بتاريخ الإصدار وتاريخ الصلاحية والكميات المطلوبة فقط — بدون نشر أي أسعار
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="w-5 h-5 text-ink-secondary" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-ink mb-1">العميل *</label>
              <select
                value={customerId}
                disabled={Boolean(existingQuote)}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-hairline rounded-md bg-surface disabled:bg-elevated"
              >
                {accessibleCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName} — {c.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">صالح حتى *</label>
              <input
                type="date"
                required
                min={getTodayISO()}
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full h-10 px-3 text-xs font-mono border border-hairline rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">حالة العرض</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as QuoteStatus)}
                className="w-full h-10 px-3 text-xs border border-hairline rounded-md bg-surface"
              >
                {(Object.keys(QUOTE_STATUS_META) as QuoteStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {QUOTE_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Multi-Product Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-ink">بنود المنتجات داخل العرض</span>
              <button
                type="button"
                onClick={addLineItem}
                className="text-xs font-semibold text-brand hover:text-brand inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة منتج آخر</span>
              </button>
            </div>

            {items.map((item, idx) => {
              const prod = db.products.find((p) => p.id === item.productId);
              return (
                <div
                  key={idx}
                  className="p-3 bg-elevated border border-hairline rounded-md grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                >
                  <div className="sm:col-span-7">
                    <label className="block text-[11px] text-ink-secondary mb-1">المنتج</label>
                    <select
                      value={item.productId}
                      onChange={(e) => updateItem(idx, { productId: e.target.value })}
                      className="w-full h-9 px-2.5 text-xs bg-surface border border-hairline rounded-lg"
                    >
                      {db.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] text-ink-secondary mb-1">
                      الكمية ({prod?.unit ?? ''})
                    </label>
                    <input
                      type="number"
                      min={1}
                      dir="ltr"
                      value={item.quantity}
                      onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })}
                      className="w-full h-9 px-2.5 text-xs font-mono text-left bg-surface border border-hairline rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-between gap-1 h-9">
                    <span className="text-[11px] font-semibold text-ink-secondary">
                      بدون سعر منشور
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLineItem(idx)}
                        aria-label="حذف البند"
                        className="p-1 text-status-danger-text hover:bg-status-danger-bg rounded-sm cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-3.5 bg-brand-soft border border-brand-border text-ink rounded-md text-xs">
            <strong>سياسة مراسي بلس:</strong> يُسجَّل هذا المستند كـ «طلب عرض سعر» بالكميات وتاريخ الإصدار والصلاحية فقط دون إظهار أو نشر أي أرقام أسعار.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">شروط السداد</label>
              <input
                type="text"
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">ملاحظات</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md"
              />
            </div>
          </div>

          {existingQuote && (
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                سبب التعديل (يُسجل في تاريخ التغييرات)
              </label>
              <input
                type="text"
                value={revisionSummary}
                onChange={(e) => setRevisionSummary(e.target.value)}
                placeholder="مثال: تعديل تكلفة النقل بعد التفاوض"
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md"
              />
            </div>
          )}

          {error && (
            <div className="p-3 bg-status-danger-bg border border-status-danger-border text-xs text-status-danger-text rounded-md">
              {error}
            </div>
          )}

          <div className="pt-3 border-t border-hairline flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 bg-surface border border-hairline text-sm rounded-md cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="h-10 px-5 bg-brand hover:bg-brand-hover text-white text-sm font-bold rounded-md cursor-pointer"
            >
              حفظ عرض السعر
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PrintableQuoteModal({ quote, onClose }: { quote: Quote; onClose: () => void }) {
  const { db } = useCRM();
  const customer = db.customers.find((c) => c.id === quote.customerId);
  const rep = db.users.find((u) => u.id === quote.repId);

  return (
    <div className="fixed inset-0 z-50 bg-surface overflow-y-auto p-6 sm:p-10">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Print Action Bar (Hidden when printing) */}
        <div className="flex items-center justify-between pb-4 border-b border-hairline no-print">
          <div className="text-sm font-bold text-ink">
            معاينة الطباعة / حفظ PDF — {quote.quoteNumber}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-10 px-4 bg-brand text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 bg-surface border border-hairline text-xs font-semibold rounded-md cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>

        {/* Printable Document */}
        <div className="border border-hairline p-6 sm:p-8 space-y-6 bg-surface">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-brand pb-5">
            <div>
              <h1 className="text-2xl font-bold text-ink">{db.companySettings.name}</h1>
              <p className="text-xs font-mono text-ink-secondary mt-0.5">
                MARASI PLUS — EGYPT · DEMO QUOTE
              </p>
              <div className="mt-2 text-xs text-ink-secondary font-mono" dir="ltr">
                Tel: {db.companySettings.primaryPhone} / {db.companySettings.secondaryPhone}
              </div>
            </div>
            <div className="text-left text-xs space-y-1">
              <div className="text-base font-bold text-brand">طلب عرض سعر (بدون سعر منشور)</div>
              <div className="font-mono font-bold text-ink">{quote.quoteNumber}</div>
              <div>تاريخ الإصدار: {formatEgyptDate(quote.issueDate)}</div>
              <div>صالح حتى: {quote.validUntil}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs bg-elevated p-4 border border-hairline">
            <div>
              <div className="text-ink-secondary">مُقدَّم إلى:</div>
              <div className="font-bold text-sm text-ink mt-0.5">
                {customer?.companyName}
              </div>
              <div className="mt-0.5">{customer?.fullName}</div>
              <div>{customer?.address}</div>
            </div>
            <div className="text-left">
              <div className="text-ink-secondary">مسؤول المبيعات:</div>
              <div className="font-bold text-sm text-ink mt-0.5">{rep?.fullName}</div>
              <div className="mt-0.5">حالة التسعير: يُحدد مباشرة عند الاعتماد</div>
            </div>
          </div>

          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-brand text-white">
                <th className="py-2.5 px-3">المنتج</th>
                <th className="py-2.5 px-3">الوحدة</th>
                <th className="py-2.5 px-3 text-left">الكمية المطلوبة</th>
                <th className="py-2.5 px-3 text-left">حالة السعر</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline border-b border-hairline">
              {quote.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 px-3 font-semibold">{item.productName}</td>
                  <td className="py-2.5 px-3">{item.unit}</td>
                  <td className="py-2.5 px-3 text-left font-mono tabular-nums">{item.quantity}</td>
                  <td className="py-2.5 px-3 text-left text-ink-secondary">
                    بدون سعر منشور
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="p-3 bg-elevated border border-hairline text-xs text-ink-secondary">
            هذا المستند «طلب عرض سعر» يوثق الأصناف والكميات وتاريخ الإصدار والصلاحية فقط ولا يحتوي على أي أسعار منشورة.
          </div>

          <div className="text-xs text-ink-secondary space-y-1.5 pt-4 border-t border-hairline">
            <div>
              <strong>شروط السداد:</strong> {quote.paymentTerms}
            </div>
            <div>
              <strong>شروط التسليم:</strong>{' '}
              {quote.deliveryTerms ?? db.companySettings.defaultDeliveryTerms}
            </div>
            {quote.notes && (
              <div>
                <strong>ملاحظات:</strong> {quote.notes}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
