import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Info,
  Search,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { customerService } from '../services/customerService';
import { salesService } from '../services/salesService';
import { Customer } from '../types/models';
import {
  formatDateArabic,
  formatDateTimeArabic,
  LEAD_SOURCE_LABELS,
} from '../utils/formatters';

/**
 * OdooHandoverView — Read-only review section for Social Media Leads that
 * reached contract closure (Won) and were handed over to Odoo.
 * Strictly zero prices and honest manual-copy preparation (no live Odoo API).
 */
export function OdooHandoverView() {
  const { currentUser } = useAuth();
  const { db, openCustomerProfile, notify } = useCRM();

  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const userMap = useMemo(
    () => new Map(db.users.map((u) => [u.id, u.fullName])),
    [db.users]
  );
  const productMap = useMemo(
    () => new Map(db.products.map((p) => [p.id, p.name])),
    [db.products]
  );

  const handedLeads = useMemo(() => {
    if (!currentUser) return [];
    let list = customerService
      .getAccessibleCustomers(db, currentUser)
      .filter((c) => c.stage === 'handed_to_odoo');

    if (repFilter !== 'all') {
      list = list.filter((c) => (c.odooHandover?.repId ?? c.assignedRepId) === repFilter);
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.companyName.toLowerCase().includes(q) ||
          c.fullName.toLowerCase().includes(q) ||
          c.region.toLowerCase().includes(q) ||
          c.primaryPhone.includes(q)
      );
    }

    return list.sort((a, b) =>
      (b.odooHandover?.handedOverAt ?? b.closedAt ?? b.createdAt).localeCompare(
        a.odooHandover?.handedOverAt ?? a.closedAt ?? a.createdAt
      )
    );
  }, [db, currentUser, repFilter, search]);

  const reps = useMemo(
    () => db.users.filter((u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive),
    [db.users]
  );

  if (!currentUser) return null;

  const handleCopy = async (customer: Customer) => {
    const text = salesService.formatOdooHandoverCopyText(customer);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedId(customer.id);
      notify('تم نسخ بيانات التسليم إلى الحافظة جاهزة للصق في Odoo.');
      setTimeout(() => setCopiedId((prev) => (prev === customer.id ? null : prev)), 2500);
    } catch {
      notify('تعذر النسخ التلقائي — يرجى المحاولة مرة أخرى.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-bold text-ink flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-status-ok-text" />
            تم تسليمها إلى Odoo
          </h2>
          <p className="text-[12px] text-ink-secondary mt-0.5">
            سجل العملاء المتعاقدين الذين اكتملت مرحلتهم هنا وتم تحويلهم لنظام Odoo — للمراجعة فقط.
          </p>
        </div>

        <div className="flex items-center gap-2 text-[12px] bg-status-ok-bg border border-status-ok-border text-status-ok-text px-3 py-1.5 rounded-lg font-semibold">
          <span>إجمالي المُسلّمين إلى Odoo:</span>
          <span className="font-mono font-bold text-[14px]">{handedLeads.length}</span>
        </div>
      </div>

      {/* Honest Scope Notice */}
      <div className="bg-elevated border border-hairline rounded-md px-4 py-2.5 flex items-center gap-2.5 text-[12px] text-ink-secondary">
        <Info className="w-4 h-4 text-status-ok-text shrink-0" />
        <span>
          <strong>نطاق المراجعة:</strong> هذا النظام مخصص لإدارة العملاء المحتملين حتى التعاقد فقط؛
          المتابعة التنفيذية والتوريدات والتحصيل تُدار داخل <strong>Odoo</strong>. زر «نسخ بيانات التسليم»
          يجهّز ملخصاً منظماً بدون أسعار للنسخ اليدوي (بدون ربط API فعلي مع Odoo حالياً).
        </span>
      </div>

      {/* Calm Filter Bar */}
      <div className="bg-surface border border-hairline rounded-md p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم الشركة أو العميل أو المنطقة أو الهاتف..."
            className="w-full pr-8 pl-3 py-1.5 text-[12px] border border-hairline rounded-lg bg-elevated focus:bg-elevated focus:outline-none focus:border-status-ok-border"
          />
        </div>

        {currentUser.role !== 'SALES_REPRESENTATIVE' && (
          <select
            value={repFilter}
            onChange={(e) => setRepFilter(e.target.value)}
            className="text-[12px] border border-hairline rounded-lg px-2.5 py-1.5 bg-elevated text-ink-secondary"
          >
            <option value="all">كل المندوبين</option>
            {reps.map((r) => (
              <option key={r.id} value={r.id}>
                {r.fullName}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Handed-over list */}
      {handedLeads.length === 0 ? (
        <div className="bg-surface border border-hairline rounded-md p-10 text-center">
          <p className="text-[13px] font-semibold text-ink-secondary">
            لا توجد سجلات مُسلّمة إلى Odoo ضمن الفلتر الحالي
          </p>
          <p className="text-[11px] text-ink-muted mt-1">
            عند إغلاق التعاقد لأي عميل محتمل والضغط على «تم التعاقد - تحويل إلى Odoo» سيظهر هنا تلقائياً.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {handedLeads.map((customer) => {
            const h = customer.odooHandover;
            const repName =
              h?.repName ??
              (customer.assignedRepId ? userMap.get(customer.assignedRepId) : null) ??
              'غير محدد';
            const needSummary =
              h?.needSummary ??
              (customer.requestedProducts
                .map((pid) => productMap.get(pid) ?? pid)
                .filter(Boolean)
                .join('، ') ||
                'منتجات أسمنتية');
            const quantitySummary =
              h?.quantitySummary ?? `${customer.estimatedQuantity} ${customer.estimatedUnit}`;
            const sourceLabel =
              h?.sourceLabel ?? LEAD_SOURCE_LABELS[customer.source] ?? customer.source;
            const isExpanded = expandedId === customer.id;
            const isCopied = copiedId === customer.id;

            return (
              <div
                key={customer.id}
                className="bg-surface border border-hairline rounded-md px-4 py-3 hover:border-hairline-strong transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Main summary */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-bold text-ink">
                        {customer.companyName}
                      </span>
                      <span className="text-[11px] text-ink-secondary">· {customer.fullName}</span>
                      <span className="text-[10px] font-semibold bg-status-ok-bg text-status-ok-text border border-status-ok-border px-2 py-0.5 rounded">
                        تم التسليم إلى Odoo
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-[11px] text-ink-secondary">
                      <span>
                        <strong className="text-ink-secondary font-medium">تاريخ التسليم:</strong>{' '}
                        {formatDateArabic(h?.handedOverAt ?? customer.closedAt)}
                      </span>
                      <span>
                        <strong className="text-ink-secondary font-medium">المندوب:</strong> {repName}
                      </span>
                      <span>
                        <strong className="text-ink-secondary font-medium">الكمية:</strong>{' '}
                        {quantitySummary}
                      </span>
                      <span>
                        <strong className="text-ink-secondary font-medium">المنطقة:</strong>{' '}
                        {h?.region ?? customer.region}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleCopy(customer)}
                      className={`inline-flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
                        isCopied
                          ? 'bg-[#16A34A] text-white border-status-ok-border'
                          : 'bg-[#16A34A] hover:bg-[#15803D] text-white border-status-ok-border'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          تم النسخ
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          نسخ بيانات التسليم
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => setExpandedId(isExpanded ? null : customer.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary hover:text-ink bg-elevated hover:bg-hover border border-hairline px-2.5 py-1.5 rounded-lg"
                    >
                      {isExpanded ? (
                        <>
                          إخفاء
                          <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          عرض المزيد
                          <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => openCustomerProfile(customer.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline px-1.5 py-1"
                      title="عرض الملف المرجعي"
                    >
                      الملف
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Folded Secondary Details */}
                {isExpanded && (
                  <div className="mt-3 pt-3 border-t border-hairline grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] text-ink-secondary">
                    <div>
                      <span className="text-ink-muted block">الاحتياج والمنتجات</span>
                      <span className="font-medium text-ink">{needSummary}</span>
                    </div>
                    <div>
                      <span className="text-ink-muted block">مصدر العميل / الهاتف</span>
                      <span className="font-medium text-ink">
                        {sourceLabel} · <span className="font-mono" dir="ltr">{customer.primaryPhone}</span>
                      </span>
                    </div>
                    <div>
                      <span className="text-ink-muted block">آخر تواصل مسجل</span>
                      <span className="font-medium text-ink">
                        {formatDateTimeArabic(h?.lastContactAt ?? customer.lastContactAt)}
                      </span>
                    </div>
                    {(h?.notes || customer.notes) && (
                      <div className="md:col-span-3 bg-elevated rounded-lg px-3 py-2 border border-hairline">
                        <span className="text-ink-muted block mb-0.5">ملاحظات التسليم</span>
                        <span className="text-ink-secondary">{h?.notes || customer.notes}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
