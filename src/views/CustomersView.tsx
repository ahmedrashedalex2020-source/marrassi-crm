import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Download,
  Upload,
  Filter,
  RotateCcw,
  Phone,
  MessageCircle,
  AlertTriangle,
  X,
  Copy,
  Check,
  ArrowLeftRight,
} from 'lucide-react';
import {
  Customer,
  CustomerType,
  LeadSource,
  PipelineStage,
  PriorityLevel,
} from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { customerService } from '../services/customerService';
import { salesService } from '../services/salesService';
import {
  ALL_PIPELINE_STAGES,
  CUSTOMER_TYPE_LABELS,
  EGYPT_GOVERNORATES,
  EGYPT_REGIONS,
  exportRowsToCSV,
  formatEgyptDate,
  isValidEgyptPhone,
  LEAD_SOURCE_LABELS,
  PIPELINE_STAGE_META,
  PRIORITY_META,
  toTelUrl,
  toWhatsAppUrl,
} from '../utils/formatters';

type FollowUpFilter = 'all' | 'overdue_14d' | 'unassigned' | 'new_this_week' | 'never_contacted';

export function CustomersView() {
  const { currentUser, canAssignCustomers } = useAuth();
  const { db, setDb, navPreset, openCustomerProfile, notify, runAutomationCheck } = useCRM();

  // All 11 filters
  const [searchQuery, setSearchQuery] = useState('');
  const [phoneFilter, setPhoneFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<CustomerType | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<LeadSource | 'all'>('all');
  const [repFilter, setRepFilter] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<PipelineStage | 'all'>('all');
  const [dateAddedFilter, setDateAddedFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<PriorityLevel | 'all'>('all');
  const [followUpFilter, setFollowUpFilter] = useState<FollowUpFilter>('all');

  const [listScope, setListScope] = useState<'active_leads' | 'handed_to_odoo'>('active_leads');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Sync deep-link presets from Dashboard / Alerts
  useEffect(() => {
    if (navPreset.customerStage) {
      if (navPreset.customerStage === 'handed_to_odoo') {
        setListScope('handed_to_odoo');
        setStageFilter('all');
      } else {
        setListScope('active_leads');
        setStageFilter(navPreset.customerStage);
      }
    }
    if (navPreset.customerFollowUp) {
      setListScope('active_leads');
      setFollowUpFilter(navPreset.customerFollowUp);
    }
  }, [navPreset]);

  if (!currentUser) return null;

  const accessibleCustomers = useMemo(
    () => customerService.getAccessibleCustomers(db, currentUser),
    [db, currentUser]
  );

  const salesReps = useMemo(
    () => db.users.filter((u) => u.role === 'SALES_REPRESENTATIVE'),
    [db.users]
  );

  const activeLeadCount = useMemo(
    () => accessibleCustomers.filter((c) => c.stage !== 'handed_to_odoo').length,
    [accessibleCustomers]
  );
  const handedCount = useMemo(
    () => accessibleCustomers.filter((c) => c.stage === 'handed_to_odoo').length,
    [accessibleCustomers]
  );

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const pQ = phoneFilter.replace(/\s+/g, '');
    const cQ = companyFilter.trim().toLowerCase();
    const nowMs = Date.now();

    return accessibleCustomers.filter((c) => {
      if (listScope === 'active_leads' && c.stage === 'handed_to_odoo') return false;
      if (listScope === 'handed_to_odoo' && c.stage !== 'handed_to_odoo') return false;
      if (q) {
        const hay = `${c.id} ${c.fullName} ${c.companyName} ${c.primaryPhone} ${c.region}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (pQ && !c.primaryPhone.includes(pQ) && !c.normalizedPhone.includes(pQ)) return false;
      if (cQ && !c.companyName.toLowerCase().includes(cQ)) return false;
      if (regionFilter !== 'all' && c.region !== regionFilter) return false;
      if (typeFilter !== 'all' && c.customerType !== typeFilter) return false;
      if (sourceFilter !== 'all' && c.source !== sourceFilter) return false;
      if (repFilter === 'unassigned' && c.assignedRepId !== null) return false;
      if (repFilter !== 'all' && repFilter !== 'unassigned' && c.assignedRepId !== repFilter)
        return false;
      if (stageFilter !== 'all' && c.stage !== stageFilter) return false;
      if (dateAddedFilter && c.createdAt.slice(0, 10) !== dateAddedFilter) return false;
      if (priorityFilter !== 'all' && c.priority !== priorityFilter) return false;

      if (followUpFilter === 'overdue_14d') {
        if (c.stage === 'lost' || c.stage === 'handed_to_odoo') return false;
        const ref = c.lastContactAt ?? c.createdAt;
        if ((nowMs - new Date(ref).getTime()) / 86400000 < 14) return false;
      } else if (followUpFilter === 'unassigned') {
        if (c.assignedRepId !== null) return false;
      } else if (followUpFilter === 'new_this_week') {
        if ((nowMs - new Date(c.createdAt).getTime()) / 86400000 > 7) return false;
      } else if (followUpFilter === 'never_contacted') {
        if (c.firstContactedAt) return false;
      }
      return true;
    });
  }, [
    accessibleCustomers,
    listScope,
    searchQuery,
    phoneFilter,
    companyFilter,
    regionFilter,
    typeFilter,
    sourceFilter,
    repFilter,
    stageFilter,
    dateAddedFilter,
    priorityFilter,
    followUpFilter,
  ]);

  const handleCopyOdooHandover = (e: React.MouseEvent, c: Customer) => {
    e.stopPropagation();
    const text = salesService.formatOdooHandoverCopyText(c);
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(c.id);
    notify(`تم نسخ بيانات تسليم «${c.companyName || c.fullName}» الجاهزة للإدخال في Odoo.`);
    window.setTimeout(() => setCopiedId((prev) => (prev === c.id ? null : prev)), 2000);
  };

  const hasActiveFilters =
    Boolean(searchQuery || phoneFilter || companyFilter || dateAddedFilter) ||
    regionFilter !== 'all' ||
    typeFilter !== 'all' ||
    sourceFilter !== 'all' ||
    repFilter !== 'all' ||
    stageFilter !== 'all' ||
    priorityFilter !== 'all' ||
    followUpFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setPhoneFilter('');
    setCompanyFilter('');
    setRegionFilter('all');
    setTypeFilter('all');
    setSourceFilter('all');
    setRepFilter('all');
    setStageFilter('all');
    setDateAddedFilter('');
    setPriorityFilter('all');
    setFollowUpFilter('all');
  };

  const handleImportDemo = () => {
    const res = customerService.importDemoBatch(currentUser);
    setDb(res.db);
    runAutomationCheck(true);
    notify(
      res.added > 0
        ? `تم استيراد ${res.added} عميل تجريبي وتوزيعهم تلقائياً (وتجاهل ${res.skippedDuplicates} مكرر).`
        : 'العملاء التجريبيون المستوردون موجودون مسبقاً — منع النظام التكرار عبر رقم الهاتف.',
      res.added > 0 ? 'success' : 'info'
    );
  };

  const handleExportCSV = () => {
    exportRowsToCSV(
      'marasi-plus-customers',
      [
        'Customer ID',
        'الاسم الكامل',
        'رقم الهاتف',
        'الشركة',
        'نوع العميل',
        'المنطقة',
        'المصدر',
        'المندوب',
        'المرحلة',
        'الأولوية',
        'الكمية التقديرية',
        'تاريخ الإضافة',
      ],
      filteredCustomers.map((c) => [
        c.id,
        c.fullName,
        c.primaryPhone,
        c.companyName,
        CUSTOMER_TYPE_LABELS[c.customerType],
        c.region,
        LEAD_SOURCE_LABELS[c.source],
        db.users.find((u) => u.id === c.assignedRepId)?.fullName ?? 'غير موزع',
        PIPELINE_STAGE_META[c.stage].label,
        PRIORITY_META[c.priority].label,
        `${c.estimatedQuantity} ${c.estimatedUnit}`,
        c.createdAt.slice(0, 10),
      ])
    );
    notify(`تم تصدير ${filteredCustomers.length} عميل إلى ملف CSV.`);
  };

  const getRepName = (repId: string | null) =>
    repId ? db.users.find((u) => u.id === repId)?.fullName ?? '—' : 'غير موزع';

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-ink">العملاء المحتملين (Leads)</h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            الظاهر{' '}
            <strong className="font-mono tabular-nums text-ink">
              {filteredCustomers.length}
            </strong>{' '}
            سجل · العملاء الذين يتم التعاقد معهم ينتقلون إلى «تم تسليمها إلى Odoo»
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleImportDemo}
            className="h-9 px-3 bg-surface hover:bg-hover border border-hairline text-ink text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>استيراد تجريبي</span>
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredCustomers.length === 0}
            className="h-9 px-3 bg-surface hover:bg-hover disabled:opacity-50 border border-hairline text-ink text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="h-9 px-3.5 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة عميل محتمل</span>
          </button>
        </div>
      </div>

      {/* Scope Switch: Active Leads vs Handed to Odoo */}
      <div className="flex items-center gap-2 border-b border-hairline">
        <button
          type="button"
          onClick={() => {
            setListScope('active_leads');
            setStageFilter('all');
          }}
          className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            listScope === 'active_leads'
              ? 'border-brand-border text-ink'
              : 'border-transparent text-ink-secondary hover:text-ink'
          }`}
        >
          العملاء المحتملين النشطين ({activeLeadCount})
        </button>
        <button
          type="button"
          onClick={() => {
            setListScope('handed_to_odoo');
            setStageFilter('all');
          }}
          className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
            listScope === 'handed_to_odoo'
              ? 'border-status-ok-border text-status-ok-text'
              : 'border-transparent text-ink-secondary hover:text-ink'
          }`}
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>تم تسليمها إلى Odoo ({handedCount})</span>
        </button>
      </div>

      {/* Search & 11-Filter Bar */}
      <section className="bg-surface border border-hairline rounded-md p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث بالاسم، الشركة، رقم الهاتف المصري، المنطقة، أو Customer ID..."
              className="w-full h-10 pr-9 pl-3 text-sm bg-surface border border-hairline rounded-md focus:border-brand focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="مرحلة البيع"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as PipelineStage | 'all')}
              className="h-10 px-3 text-xs bg-surface border border-hairline rounded-md focus:border-brand focus:outline-none"
            >
              <option value="all">كل المراحل</option>
              {ALL_PIPELINE_STAGES.map((st) => (
                <option key={st} value={st}>
                  {PIPELINE_STAGE_META[st].label}
                </option>
              ))}
            </select>

            <select
              aria-label="حالة المتابعة"
              value={followUpFilter}
              onChange={(e) => setFollowUpFilter(e.target.value as FollowUpFilter)}
              className="h-10 px-3 text-xs bg-surface border border-hairline rounded-md focus:border-brand focus:outline-none"
            >
              <option value="all">كل حالات المتابعة</option>
              <option value="overdue_14d">انقطاع أكثر من 14 يوماً</option>
              <option value="never_contacted">لم يتم التواصل بعد</option>
              <option value="new_this_week">جديد هذا الأسبوع</option>
              {canAssignCustomers && <option value="unassigned">غير موزع (قائمة الانتظار)</option>}
            </select>

            <button
              type="button"
              onClick={() => setShowAdvancedFilters((s) => !s)}
              className={`h-10 px-3 text-xs font-semibold rounded-md border inline-flex items-center gap-1.5 cursor-pointer ${
                showAdvancedFilters
                  ? 'bg-brand text-white border-brand'
                  : 'bg-surface text-ink border-hairline hover:bg-hover'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>فلاتر متقدمة</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-10 px-3 text-xs font-medium text-status-danger-text hover:bg-status-danger-bg rounded-md inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>مسح</span>
              </button>
            )}
          </div>
        </div>

        {/* Advanced 11-Field Filter Grid */}
        {showAdvancedFilters && (
          <div className="pt-3 border-t border-hairline grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              dir="ltr"
              value={phoneFilter}
              onChange={(e) => setPhoneFilter(e.target.value)}
              placeholder="فلتر رقم الهاتف (010...)"
              className="h-9 px-3 text-xs font-mono text-left bg-elevated border border-hairline rounded-md focus:border-brand focus:outline-none"
            />
            <input
              type="text"
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              placeholder="فلتر اسم الشركة..."
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md focus:border-brand focus:outline-none"
            />
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md"
            >
              <option value="all">كل المناطق</option>
              {EGYPT_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as CustomerType | 'all')}
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md"
            >
              <option value="all">كل أنواع العملاء</option>
              {(Object.keys(CUSTOMER_TYPE_LABELS) as CustomerType[]).map((t) => (
                <option key={t} value={t}>
                  {CUSTOMER_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as LeadSource | 'all')}
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md"
            >
              <option value="all">كل المصادر</option>
              {(Object.keys(LEAD_SOURCE_LABELS) as LeadSource[]).map((s) => (
                <option key={s} value={s}>
                  {LEAD_SOURCE_LABELS[s]}
                </option>
              ))}
            </select>
            {canAssignCustomers && (
              <select
                value={repFilter}
                onChange={(e) => setRepFilter(e.target.value)}
                className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md"
              >
                <option value="all">كل المندوبين</option>
                <option value="unassigned">غير موزع</option>
                {salesReps.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fullName}
                  </option>
                ))}
              </select>
            )}
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as PriorityLevel | 'all')}
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md"
            >
              <option value="all">كل درجات الأولوية</option>
              <option value="high">أولوية عالية</option>
              <option value="medium">أولوية متوسطة</option>
              <option value="low">أولوية منخفضة</option>
            </select>
            <input
              type="date"
              aria-label="تاريخ الإضافة"
              value={dateAddedFilter}
              onChange={(e) => setDateAddedFilter(e.target.value)}
              className="h-9 px-3 text-xs font-mono bg-elevated border border-hairline rounded-md"
            />
          </div>
        )}
      </section>

      {/* Desktop High-Density Table */}
      <section className="hidden lg:block bg-surface border border-hairline rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-elevated border-b border-hairline text-xs font-semibold text-ink-secondary">
                <th className="py-3 pr-5 pl-3">الرمز</th>
                <th className="py-3 px-3">العميل والشركة</th>
                <th className="py-3 px-3">الهاتف</th>
                <th className="py-3 px-3">المنطقة والنوع</th>
                <th className="py-3 px-3">المصدر</th>
                <th className="py-3 px-3">المرحلة والأولوية</th>
                <th className="py-3 px-3">المندوب</th>
                <th className="py-3 pl-5 pr-3">آخر تواصل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-sm">
              {filteredCustomers.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => openCustomerProfile(c.id)}
                  className="hover:bg-hover transition-colors cursor-pointer group"
                >
                  <td className="py-3 pr-5 pl-3 font-mono tabular-nums text-xs text-ink-secondary whitespace-nowrap">
                    {c.id}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-bold text-ink group-hover:text-brand">
                      {c.fullName}
                    </div>
                    <div className="text-xs text-ink-secondary mt-0.5">{c.companyName}</div>
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-xs text-ink whitespace-nowrap" dir="ltr">
                    {c.primaryPhone}
                  </td>
                  <td className="py-3 px-3 text-xs whitespace-nowrap">
                    <div className="font-medium text-ink">{c.region}</div>
                    <div className="text-ink-secondary mt-0.5">
                      {CUSTOMER_TYPE_LABELS[c.customerType]}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-xs text-ink-secondary whitespace-nowrap">
                    {LEAD_SOURCE_LABELS[c.source]}
                  </td>
                  <td className="py-3 px-3 text-xs whitespace-nowrap">
                    <div className={`font-semibold ${PIPELINE_STAGE_META[c.stage].textColor}`}>
                      {PIPELINE_STAGE_META[c.stage].label}
                    </div>
                    <div className={`mt-0.5 ${PRIORITY_META[c.priority].textColor}`}>
                      أولوية {PRIORITY_META[c.priority].label}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-xs whitespace-nowrap">
                    <span className={c.assignedRepId ? 'text-ink' : 'text-status-warn-text font-semibold'}>
                      {getRepName(c.assignedRepId)}
                    </span>
                  </td>
                  <td className="py-3 pl-5 pr-3 text-xs text-ink-secondary whitespace-nowrap">
                    {listScope === 'handed_to_odoo' ? (
                      <button
                        type="button"
                        onClick={(e) => handleCopyOdooHandover(e, c)}
                        className="h-7 px-2.5 rounded-md bg-status-ok-bg hover:bg-status-ok-bg border border-status-ok-border text-status-ok-text text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === c.id ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedId === c.id ? 'تم النسخ' : 'نسخ بيانات التسليم'}</span>
                      </button>
                    ) : c.lastContactAt ? (
                      formatEgyptDate(c.lastContactAt)
                    ) : (
                      'لم يُسجل بعد'
                    )}
                  </td>
                </tr>
              ))}
              {filteredCustomers.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-14 text-center">
                    <p className="text-sm font-semibold text-ink">
                      لا يوجد عملاء مطابقون لمعايير البحث الحالية.
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-3 h-9 px-4 bg-brand text-white text-xs font-medium rounded-md cursor-pointer"
                    >
                      إعادة ضبط الفلاتر
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mobile Cards View (Zero wide tables on mobile!) */}
      <section className="lg:hidden space-y-3">
        {filteredCustomers.map((c) => {
          const waUrl = toWhatsAppUrl(c.primaryPhone);
          return (
            <div
              key={c.id}
              className="bg-surface border border-hairline rounded-md p-4 space-y-3"
            >
              <button
                type="button"
                onClick={() => openCustomerProfile(c.id)}
                className="w-full text-right block"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-ink-secondary">{c.id}</span>
                  <span className={`font-semibold ${PIPELINE_STAGE_META[c.stage].textColor}`}>
                    {PIPELINE_STAGE_META[c.stage].label}
                  </span>
                </div>
                <div className="mt-1 text-base font-bold text-ink">{c.fullName}</div>
                <div className="text-xs text-ink-secondary mt-0.5">
                  {c.companyName} · {c.region} · {CUSTOMER_TYPE_LABELS[c.customerType]}
                </div>
                <div className="mt-1.5 text-xs text-ink-secondary flex flex-wrap items-center gap-2">
                  <span>المسؤول: {getRepName(c.assignedRepId)}</span>
                  <span>·</span>
                  <span>المصدر: {LEAD_SOURCE_LABELS[c.source]}</span>
                  <span>·</span>
                  <span className="font-mono text-ink">
                    {c.estimatedQuantity} {c.estimatedUnit}
                  </span>
                </div>
              </button>

              <div className="pt-2.5 border-t border-hairline grid grid-cols-3 gap-2">
                <a
                  href={toTelUrl(c.primaryPhone)}
                  className="h-10 bg-brand text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>اتصال</span>
                </a>
                {waUrl ? (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-10 bg-[#16A34A] text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>واتساب</span>
                  </a>
                ) : (
                  <span className="h-10 bg-elevated text-ink-muted text-xs rounded-md flex items-center justify-center">
                    واتساب غير متاح
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => openCustomerProfile(c.id)}
                  className="h-10 bg-elevated border border-hairline text-ink text-xs font-semibold rounded-md"
                >
                  فتح الملف
                </button>
              </div>
            </div>
          );
        })}

        {filteredCustomers.length === 0 && (
          <div className="bg-surface border border-hairline rounded-md p-8 text-center">
            <p className="text-sm font-semibold text-ink">لا توجد نتائج مطابقة.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 h-10 px-4 bg-brand text-white text-xs font-semibold rounded-md"
            >
              إعادة ضبط الفلاتر
            </button>
          </div>
        )}
      </section>

      {/* Add Customer Modal with Real-Time Egyptian Phone Duplicate Detection */}
      {isAddModalOpen && (
        <AddCustomerModal
          onClose={() => setIsAddModalOpen(false)}
          onOpenExisting={(existingId) => {
            setIsAddModalOpen(false);
            openCustomerProfile(existingId);
          }}
        />
      )}
    </div>
  );
}

function AddCustomerModal({
  onClose,
  onOpenExisting,
}: {
  onClose: () => void;
  onOpenExisting: (id: string) => void;
}) {
  const { currentUser, canAssignCustomers } = useAuth();
  const { db, setDb, notify, runAutomationCheck } = useCRM();

  const [fullName, setFullName] = useState('');
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('contractor');
  const [governorate, setGovernorate] = useState('الجيزة');
  const [region, setRegion] = useState('الشيخ زايد');
  const [address, setAddress] = useState('');
  const [source, setSource] = useState<LeadSource>('whatsapp');
  const [campaignName, setCampaignName] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [selectedProducts, setSelectedProducts] = useState<string[]>(['PRD-01']);
  const [estimatedQuantity, setEstimatedQuantity] = useState('100');
  const [assignedRepId, setAssignedRepId] = useState<string>('auto');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [duplicateCustomer, setDuplicateCustomer] = useState<Customer | null>(null);

  if (!currentUser) return null;

  const activeReps = db.users.filter((u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive);

  const handlePhoneChange = (val: string) => {
    setPrimaryPhone(val);
    setError(null);
    const check = customerService.checkDuplicateByPhone(db, val);
    setDuplicateCustomer(check.isDuplicate ? check.existingCustomer ?? null : null);
  };

  const toggleProduct = (pid: string) => {
    setSelectedProducts((prev) =>
      prev.includes(pid) ? (prev.length > 1 ? prev.filter((id) => id !== pid) : prev) : [...prev, pid]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('الاسم الكامل حقل إلزامي.');
      return;
    }
    if (!primaryPhone.trim() || !isValidEgyptPhone(primaryPhone)) {
      setError('يرجى إدخال رقم هاتف مصري صحيح (مثال: 010xxxxxxxx أو 011xxxxxxxx).');
      return;
    }

    const firstProd = db.products.find((p) => p.id === selectedProducts[0]);

    const res = customerService.createCustomer(
      {
        fullName,
        primaryPhone,
        secondaryPhone,
        companyName,
        customerType,
        governorate,
        city: region,
        region,
        address,
        source,
        campaignName,
        priority,
        requestedProducts: selectedProducts,
        estimatedQuantity: Number(estimatedQuantity) || 0,
        estimatedUnit: firstProd?.unit ?? 'ألف طوبة',
        assignedRepId:
          canAssignCustomers && assignedRepId !== 'auto'
            ? assignedRepId === 'unassigned'
              ? null
              : assignedRepId
            : undefined,
        notes,
      },
      currentUser
    );

    if (res.duplicate) {
      setDuplicateCustomer(res.duplicate);
      setError('تم اكتشاف عميل مسجل بنفس رقم الهاتف بعد توحيد صيغة الرقم المصري.');
      return;
    }

    setDb(res.db);
    runAutomationCheck(true);
    notify(`تم إنشاء العميل «${res.customer?.fullName}» بنجاح.`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="إغلاق"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-[1px]"
      />
      <div className="relative z-10 w-full max-w-2xl bg-surface border border-hairline rounded-md shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-ink">إضافة عميل جديد</h3>
            <p className="text-xs text-ink-secondary mt-0.5">
              يتحقق النظام تلقائياً من منع تكرار رقم الهاتف المصري وتطبيق قواعد التوزيع
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-ink-secondary hover:text-ink">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          {/* Duplicate Phone Alert */}
          {duplicateCustomer && (
            <div className="p-3.5 bg-status-danger-bg border border-status-danger-border rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs text-status-danger-text">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <strong>عميل مكرر مكتشف!</strong> رقم الهاتف مسجل مسبقاً باسم{' '}
                  <strong>{duplicateCustomer.fullName}</strong> ({duplicateCustomer.companyName} —{' '}
                  {duplicateCustomer.id}).
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenExisting(duplicateCustomer.id)}
                className="h-9 px-3 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md shrink-0 cursor-pointer"
              >
                فتح العميل الموجود
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">الاسم الكامل *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: م. أحمد عبد الله"
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                رقم الهاتف الأساسي (مصر) *
              </label>
              <input
                type="tel"
                dir="ltr"
                required
                value={primaryPhone}
                onChange={(e) => handlePhoneChange(e.target.value)}
                placeholder="010xxxxxxxx أو +2010xxxxxxxx"
                className="w-full h-10 px-3 text-sm font-mono text-left border border-hairline rounded-md focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">اسم الشركة</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="مثال: شركة النخبة للمقاولات"
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">رقم هاتف بديل</label>
              <input
                type="tel"
                dir="ltr"
                value={secondaryPhone}
                onChange={(e) => setSecondaryPhone(e.target.value)}
                placeholder="اختياري"
                className="w-full h-10 px-3 text-sm font-mono text-left border border-hairline rounded-md focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">نوع العميل</label>
              <select
                value={customerType}
                onChange={(e) => setCustomerType(e.target.value as CustomerType)}
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
              >
                {(Object.keys(CUSTOMER_TYPE_LABELS) as CustomerType[]).map((t) => (
                  <option key={t} value={t}>
                    {CUSTOMER_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">مصدر العميل</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as LeadSource)}
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
              >
                {(Object.keys(LEAD_SOURCE_LABELS) as LeadSource[]).map((s) => (
                  <option key={s} value={s}>
                    {LEAD_SOURCE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">المحافظة</label>
              <select
                value={governorate}
                onChange={(e) => setGovernorate(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
              >
                {EGYPT_GOVERNORATES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">المنطقة</label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
              >
                {EGYPT_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">الكمية التقديرية</label>
              <input
                type="number"
                dir="ltr"
                min={0}
                value={estimatedQuantity}
                onChange={(e) => setEstimatedQuantity(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono text-left border border-hairline rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">الأولوية</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
              >
                <option value="high">عالية</option>
                <option value="medium">متوسطة</option>
                <option value="low">منخفضة</option>
              </select>
            </div>

            {canAssignCustomers && (
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  توزيع المندوب
                </label>
                <select
                  value={assignedRepId}
                  onChange={(e) => setAssignedRepId(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-hairline rounded-md bg-surface"
                >
                  <option value="auto">
                    تلقائي حسب قاعدة النظام ({db.assignmentSettings.method === 'region' ? 'المنطقة' : db.assignmentSettings.method === 'round_robin' ? 'Round Robin' : 'يدوي'})
                  </option>
                  <option value="unassigned">ترك في قائمة غير الموزعين</option>
                  {activeReps.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Requested Products Multi-Select */}
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">المنتجات المطلوبة</div>
            <div className="grid grid-cols-2 gap-2">
              {db.products.map((prod) => {
                const active = selectedProducts.includes(prod.id);
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => toggleProduct(prod.id)}
                    className={`px-3 py-2 text-xs font-medium rounded-md border text-right transition-colors cursor-pointer ${
                      active
                        ? 'bg-brand text-white border-brand'
                        : 'bg-elevated text-ink border-hairline'
                    }`}
                  >
                    {prod.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">العنوان التفصيلي</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="اسم الشارع أو الموقع"
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">الحملة الإعلانية (إن وجدت)</label>
              <input
                type="text"
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                placeholder="مثال: حملة أكتوبر Q4"
                className="w-full h-10 px-3 text-sm border border-hairline rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink mb-1">ملاحظات</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="تفاصيل الموقع أو الاحتياجات الفنية..."
              className="w-full px-3 py-2 text-sm border border-hairline rounded-md resize-none"
            />
          </div>

          {error && (
            <div className="p-3 bg-status-danger-bg border border-status-danger-border text-xs text-status-danger-text rounded-md">
              {error}
            </div>
          )}

          <div className="pt-3 border-t border-hairline flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 bg-surface border border-hairline text-sm font-medium rounded-md cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={Boolean(duplicateCustomer)}
              className="h-10 px-5 bg-brand hover:bg-brand-hover disabled:opacity-50 text-white text-sm font-bold rounded-md cursor-pointer"
            >
              حفظ العميل
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
