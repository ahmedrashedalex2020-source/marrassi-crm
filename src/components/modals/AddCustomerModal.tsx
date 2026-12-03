import React, { useMemo, useState } from 'react';
import { X, AlertTriangle, ExternalLink } from 'lucide-react';
import { CustomerType, LeadSource, PriorityLevel } from '../../types/models';
import { useAuth } from '../../context/AuthContext';
import { useCRM } from '../../context/CRMContext';
import { customerService } from '../../services/customerService';
import {
  CUSTOMER_TYPE_LABELS,
  EGYPT_GOVERNORATES,
  EGYPT_REGIONS,
  LEAD_SOURCE_LABELS,
  normalizeEgyptPhone,
} from '../../utils/formatters';
import { BrandLogo } from '../BrandLogo';

interface AddCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (customerId: string) => void;
  onOpenExisting: (customerId: string) => void;
}

export function AddCustomerModal({
  isOpen,
  onClose,
  onCreated,
  onOpenExisting,
}: AddCustomerModalProps) {
  const { currentUser, canAssignCustomers } = useAuth();
  const { db, setDatabase, notify } = useCRM();

  const [fullName, setFullName] = useState('');
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('contractor');
  const [governorate, setGovernorate] = useState(EGYPT_GOVERNORATES[0]);
  const [region, setRegion] = useState(EGYPT_REGIONS[0]);
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [source, setSource] = useState<LeadSource>('whatsapp');
  const [campaignName, setCampaignName] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [selectedProducts, setSelectedProducts] = useState<string[]>(['prod-1']);
  const [estimatedQuantity, setEstimatedQuantity] = useState('50');
  const [estimatedUnit, setEstimatedUnit] = useState('ألف طوبة');
  const [expectedPurchaseDate, setExpectedPurchaseDate] = useState('');
  const [nextFollowUpAt, setNextFollowUpAt] = useState('');
  const [assignedRepId, setAssignedRepId] = useState<string>('auto');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const normalizedPreview = useMemo(
    () => normalizeEgyptPhone(primaryPhone),
    [primaryPhone]
  );

  const liveDuplicate = useMemo(() => {
    if (normalizedPreview.length < 10) return undefined;
    const check = customerService.checkDuplicateByPhone(db, normalizedPreview);
    return check.isDuplicate ? check.existingCustomer : undefined;
  }, [db, normalizedPreview]);

  if (!isOpen || !currentUser) return null;

  const toggleProduct = (pid: string) => {
    setSelectedProducts((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const activeReps = db.users.filter(
    (u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('يرجى إدخال الاسم الكامل للعميل.');
      return;
    }

    const res = customerService.createCustomer(
      {
        fullName,
        primaryPhone,
        secondaryPhone,
        companyName,
        customerType,
        governorate,
        city: city || region,
        region,
        address,
        source,
        campaignName,
        priority,
        requestedProducts: selectedProducts.length
          ? selectedProducts
          : [db.products[0]?.id ?? 'PRD-01'],
        estimatedQuantity: Number(estimatedQuantity) || 0,
        estimatedUnit,
        expectedPurchaseDate: expectedPurchaseDate || undefined,
        assignedRepId:
          canAssignCustomers && assignedRepId !== 'auto'
            ? assignedRepId === 'unassigned'
              ? null
              : assignedRepId
            : undefined,
        notes: nextFollowUpAt ? `${notes}\nموعد المتابعة القادم: ${nextFollowUpAt}`.trim() : notes,
      },
      currentUser
    );

    if (res.duplicate) {
      setError(`رقم الهاتف مسجل بالفعل باسم «${res.duplicate.companyName} (${res.duplicate.fullName})».`);
      return;
    }

    if (!res.customer) {
      setError('تعذر إضافة العميل. يرجى مراجعة البيانات المدخلة.');
      return;
    }

    setDatabase(res.db);
    notify(`تم إضافة العميل «${res.customer.companyName}» بنجاح وتطبيق قواعد التوزيع.`, 'success');
    onCreated(res.customer.id);
    setFullName('');
    setPrimaryPhone('');
    setSecondaryPhone('');
    setCompanyName('');
    setAddress('');
    setNotes('');
    onClose();
  };

  const inputClass =
    'w-full h-10 px-3.5 text-sm bg-[#F6F7F9] text-[#111111] placeholder:text-[#6B7280] border border-[#ECECEF] focus:border-[#e02e3d] focus:bg-white rounded-xl focus:outline-none transition-colors';
  const selectClass =
    'w-full h-10 px-3 text-sm bg-[#F6F7F9] text-[#111111] border border-[#ECECEF] focus:border-[#e02e3d] focus:bg-white rounded-xl focus:outline-none transition-colors cursor-pointer';
  const labelClass = 'block text-xs font-semibold text-[#111111] mb-1.5';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إضافة عميل جديد"
    >
      <button
        type="button"
        aria-label="إغلاق"
        onClick={onClose}
        className="fixed inset-0 bg-black/25 backdrop-blur-[2px] cursor-default"
      />

      <div className="relative z-10 w-full max-w-3xl bg-white text-[#111111] rounded-[20px] border border-[#ECECEF] shadow-[0_12px_40px_rgba(17,17,17,0.12)] max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#ECECEF] flex items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="sm" />
            <div className="min-w-0">
              <h2 className="text-base font-display font-bold text-[#111111] truncate">
                إضافة عميل محتمل جديد
              </h2>
              <p className="text-xs text-[#6B7280] truncate">
                يتم توحيد الرقم المصري تلقائياً ومنع التكرار قبل الحفظ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 text-[#6B7280] hover:text-[#111111] hover:bg-[#F6F7F9] rounded-xl cursor-pointer transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5 bg-white">
          {/* Live Duplicate Warning */}
          {liveDuplicate && (
            <div className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-[#e02e3d]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#e02e3d]" />
                <div>
                  <strong>تنبيه تكرار رقم الهاتف!</strong> الرقم{' '}
                  <span className="font-mono font-bold">{normalizedPreview}</span> مسجل بالفعل باسم{' '}
                  <strong>{liveDuplicate.fullName}</strong> ({liveDuplicate.companyName}).
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenExisting(liveDuplicate.id);
                }}
                className="h-9 px-3.5 bg-[#e02e3d] hover:bg-[#c82231] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>فتح العميل الموجود</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>الاسم الكامل *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: م. شريف عبد الرحمن"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>رقم الهاتف الأساسي (مصري) *</label>
              <input
                type="tel"
                dir="ltr"
                required
                value={primaryPhone}
                onChange={(e) => setPrimaryPhone(e.target.value)}
                placeholder="010xxxxxxxx أو +2010xxxxxxxx"
                className={`${inputClass} font-mono text-left`}
              />
            </div>

            <div>
              <label className={labelClass}>اسم الشركة / المشروع</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="مثال: شركة الرواد للمقاولات"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>رقم هاتف بديل</label>
              <input
                type="tel"
                dir="ltr"
                value={secondaryPhone}
                onChange={(e) => setSecondaryPhone(e.target.value)}
                placeholder="اختياري"
                className={`${inputClass} font-mono text-left`}
              />
            </div>

            <div>
              <label className={labelClass}>نوع العميل</label>
              <select
                value={customerType}
                onChange={(e) => setCustomerType(e.target.value as CustomerType)}
                className={selectClass}
              >
                {(Object.keys(CUSTOMER_TYPE_LABELS) as CustomerType[]).map((t) => (
                  <option key={t} value={t}>
                    {CUSTOMER_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>مصدر العميل</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as LeadSource)}
                className={selectClass}
              >
                {(Object.keys(LEAD_SOURCE_LABELS) as LeadSource[]).map((s) => (
                  <option key={s} value={s}>
                    {LEAD_SOURCE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>المحافظة</label>
              <select
                value={governorate}
                onChange={(e) => setGovernorate(e.target.value)}
                className={selectClass}
              >
                {EGYPT_GOVERNORATES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>المنطقة</label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className={selectClass}
              >
                {EGYPT_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>المدينة / العنوان</label>
              <input
                type="text"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  if (!city) setCity(region);
                }}
                placeholder="العنوان التفصيلي أو موقع المشروع"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>درجة الاهتمام</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className={selectClass}
              >
                <option value="high">ساخن (عالية)</option>
                <option value="medium">دافئ (متوسطة)</option>
                <option value="low">بارد (منخفضة)</option>
              </select>
            </div>
          </div>

          {/* Requested Products (no prices anywhere) */}
          <div>
            <label className="block text-xs font-semibold text-[#111111] mb-2">
              المنتجات المطلوبة
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {db.products.map((prod) => {
                const checked = selectedProducts.includes(prod.id);
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => toggleProduct(prod.id)}
                    className={`p-3 rounded-xl border text-right text-xs font-semibold transition-colors cursor-pointer flex items-center justify-between ${
                      checked
                        ? 'bg-[#e02e3d]/8 border-[#e02e3d] text-[#111111]'
                        : 'bg-[#F6F7F9] border-[#ECECEF] text-[#6B7280] hover:bg-white hover:text-[#111111]'
                    }`}
                  >
                    <span>{prod.name}</span>
                    <span className="text-[11px] text-[#6B7280]">{prod.unit}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>الكمية التقديرية</label>
              <input
                type="number"
                min={0}
                dir="ltr"
                value={estimatedQuantity}
                onChange={(e) => setEstimatedQuantity(e.target.value)}
                className={`${inputClass} font-mono text-left`}
              />
            </div>

            <div>
              <label className={labelClass}>الوحدة</label>
              <select
                value={estimatedUnit}
                onChange={(e) => setEstimatedUnit(e.target.value)}
                className={selectClass}
              >
                <option value="ألف طوبة">ألف طوبة</option>
                <option value="متر مربع">متر مربع</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>موعد الشراء المتوقع</label>
              <input
                type="date"
                value={expectedPurchaseDate}
                onChange={(e) => setExpectedPurchaseDate(e.target.value)}
                className="w-full h-10 px-3 text-xs font-mono bg-[#F6F7F9] text-[#111111] border border-[#ECECEF] focus:border-[#e02e3d] focus:bg-white rounded-xl focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label className={labelClass}>موعد التواصل القادم</label>
              <input
                type="date"
                value={nextFollowUpAt}
                onChange={(e) => setNextFollowUpAt(e.target.value)}
                className="w-full h-10 px-3 text-xs font-mono bg-[#F6F7F9] text-[#111111] border border-[#ECECEF] focus:border-[#e02e3d] focus:bg-white rounded-xl focus:outline-none transition-colors"
              />
            </div>

            {canAssignCustomers && (
              <div className="sm:col-span-2">
                <label className={labelClass}>المندوب المسؤول</label>
                <select
                  value={assignedRepId}
                  onChange={(e) => setAssignedRepId(e.target.value)}
                  className={selectClass}
                >
                  <option value="auto">
                    توزيع تلقائي (
                    {db.assignmentSettings.method === 'region'
                      ? 'حسب المنطقة'
                      : db.assignmentSettings.method === 'round_robin'
                        ? 'Round Robin'
                        : 'قائمة يدوية'}
                    )
                  </option>
                  <option value="unassigned">ترك في قائمة غير المسند</option>
                  {activeReps.map((rep) => (
                    <option key={rep.id} value={rep.id}>
                      {rep.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {(source === 'meta_lead_ads' || source === 'facebook_lead_form') && (
            <div>
              <label className={labelClass}>اسم الحملة الإعلانية (اختياري)</label>
              <input
                type="text"
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                placeholder="مثال: حملة مقاولين أكتوبر وزايد"
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label className={labelClass}>ملاحظات</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="تفاصيل الموقع، متطلبات التوريد، أو ملاحظات العميل..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#F6F7F9] text-[#111111] placeholder:text-[#6B7280] border border-[#ECECEF] focus:border-[#e02e3d] focus:bg-white rounded-xl focus:outline-none resize-none transition-colors"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#e02e3d]"
            >
              {error}
            </div>
          )}

          <div className="pt-4 border-t border-[#ECECEF] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 bg-white hover:bg-[#F6F7F9] border border-[#ECECEF] text-[#6B7280] hover:text-[#111111] text-sm font-semibold rounded-xl cursor-pointer transition-colors"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={Boolean(liveDuplicate)}
              className="h-10 px-5 bg-[#e02e3d] hover:bg-[#c82231] disabled:opacity-50 text-white text-sm font-bold rounded-xl cursor-pointer transition-colors"
            >
              حفظ العميل
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
