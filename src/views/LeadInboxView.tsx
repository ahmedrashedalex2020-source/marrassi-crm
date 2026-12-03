import React, { useMemo, useState } from 'react';
import {
  Inbox,
  Search,
  Phone,
  MessageCircle,
  CheckCircle2,
  XCircle,
  SlidersHorizontal,
  Clock,
  BarChart2,
  UserCheck,
  Flame,
  X,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  ActivityType,
  Customer,
  LeadSource,
  LossReasonCode,
  SLAConfig,
} from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import {
  formatMinutesArabic,
  isWithinWorkHours,
  leadInboxService,
  LeadSLAStatus,
} from '../services/leadInboxService';
import { LossReasonModal } from '../components/modals/LossReasonModal';
import {
  CUSTOMER_TYPE_LABELS,
  formatEgyptDateTime,
  formatPercent,
  LEAD_SOURCE_LABELS,
  toTelUrl,
  toWhatsAppUrl,
} from '../utils/formatters';

const WEEKDAY_LABELS: { day: number; label: string }[] = [
  { day: 6, label: 'السبت' },
  { day: 0, label: 'الأحد' },
  { day: 1, label: 'الإثنين' },
  { day: 2, label: 'الثلاثاء' },
  { day: 3, label: 'الأربعاء' },
  { day: 4, label: 'الخميس' },
  { day: 5, label: 'الجمعة' },
];

const SOURCE_FILTER_OPTIONS: { id: LeadSource | 'all'; label: string }[] = [
  { id: 'all', label: 'كل المصادر' },
  { id: 'meta_lead_ads', label: 'Meta Lead Ads' },
  { id: 'facebook_lead_form', label: 'نماذج فيسبوك' },
  { id: 'facebook_messenger', label: 'ماسنجر' },
  { id: 'whatsapp', label: 'واتساب' },
  { id: 'field_visit', label: 'زيارات ميدانية' },
  { id: 'referral', label: 'إحالات' },
  { id: 'inbound_call', label: 'اتصال / إدخال يدوي' },
];

export function LeadInboxView() {
  const { currentUser, canAssignCustomers } = useAuth();
  const { db, setDatabase, openCustomerProfile, notify } = useCRM();

  const [activeTab, setActiveTab] = useState<'inbox' | 'sla_report'>('inbox');
  const [sourceFilter, setSourceFilter] = useState<LeadSource | 'all'>('all');
  const [slaFilter, setSlaFilter] = useState<'all' | 'uncontacted_only' | LeadSLAStatus>('all');
  const [search, setSearch] = useState('');

  // Quick Contact Outcome Modal
  const [contactTarget, setContactTarget] = useState<Customer | null>(null);
  const [contactChannel, setContactChannel] =
    useState<Extract<ActivityType, 'call' | 'whatsapp' | 'visit'>>('call');
  const [contactOutcome, setContactOutcome] = useState('تم التواصل الأولي والعميل مهتم');
  const [contactNotes, setContactNotes] = useState('');

  // Reject Lead Modal (Mandatory Loss Reason)
  const [rejectTarget, setRejectTarget] = useState<Customer | null>(null);

  // SLA & Work Calendar Settings Modal
  const [slaModalOpen, setSlaModalOpen] = useState(false);
  const [slaDraft, setSlaDraft] = useState<SLAConfig>(db.slaConfig);
  const [newHolidayDate, setNewHolidayDate] = useState('');

  const inboxRows = useMemo(() => {
    if (!currentUser) return [];
    return leadInboxService.getInboxLeads(db, currentUser, {
      source: sourceFilter,
      slaStatus: slaFilter,
      search,
      includeContacted: true,
    });
  }, [db, currentUser, sourceFilter, slaFilter, search]);

  const repResponseReport = useMemo(() => {
    if (!currentUser) return [];
    return leadInboxService.computeRepResponseReport(db, currentUser);
  }, [db, currentUser]);

  if (!currentUser) return null;

  const activeReps = db.users.filter(
    (u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive
  );
  const workingNow = isWithinWorkHours(new Date(), db.slaConfig.workCalendar);

  const summaryCounts = {
    total: inboxRows.length,
    uncontacted: inboxRows.filter((r) => !r.customer.firstContactedAt).length,
    breached: inboxRows.filter((r) => r.sla.status === 'breached').length,
    hot: inboxRows.filter((r) => r.isHot && !r.customer.firstContactedAt).length,
  };

  const handleAssignRep = (customerId: string, repId: string) => {
    const nextDb = leadInboxService.assignLeadToRep(
      customerId,
      repId === 'unassigned' ? null : repId,
      currentUser
    );
    setDatabase(nextDb);
    notify('تم تحديث إسناد العميل وتسجيل وقت الإسناد.', 'success');
  };

  const handleQualifyLead = (customer: Customer) => {
    const res = leadInboxService.qualifyLead(customer.id, currentUser);
    if (res.error) {
      notify(res.error, 'error');
      return;
    }
    setDatabase(res.db);
    notify(`تم تحويل «${customer.companyName}» إلى عميل مؤهل.`, 'success');
  };

  const handleRejectConfirm = (reason: LossReasonCode, details: string) => {
    if (!rejectTarget) return;
    const res = leadInboxService.rejectLead(rejectTarget.id, reason, details, currentUser);
    if (res.error) {
      notify(res.error, 'error');
      return;
    }
    setDatabase(res.db);
    notify(`تم رفض العميل «${rejectTarget.companyName}» مع توثيق السبب.`, 'info');
    setRejectTarget(null);
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactTarget) return;
    const nextDb = leadInboxService.logContactOutcome(
      contactTarget.id,
      contactChannel,
      contactOutcome,
      contactNotes,
      currentUser
    );
    setDatabase(nextDb);
    notify(`تم تسجيل نتيجة التواصل وتحديث مؤشر SLA للعميل ${contactTarget.companyName}.`, 'success');
    setContactTarget(null);
    setContactNotes('');
  };

  const handleOpenSlaModal = () => {
    setSlaDraft(db.slaConfig);
    setNewHolidayDate('');
    setSlaModalOpen(true);
  };

  const handleSaveSlaConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const nextDb = leadInboxService.updateSLAConfig(slaDraft);
    setDatabase(nextDb);
    setSlaModalOpen(false);
    notify('تم حفظ قواعد SLA وتقويم ساعات العمل بنجاح.', 'success');
  };

  const toggleWorkingDay = (day: number) => {
    setSlaDraft((prev) => {
      const exists = prev.workCalendar.workingDays.includes(day);
      return {
        ...prev,
        workCalendar: {
          ...prev.workCalendar,
          workingDays: exists
            ? prev.workCalendar.workingDays.filter((d) => d !== day)
            : [...prev.workCalendar.workingDays, day],
        },
      };
    });
  };

  const addHoliday = () => {
    if (!newHolidayDate) return;
    setSlaDraft((prev) => ({
      ...prev,
      workCalendar: {
        ...prev.workCalendar,
        holidays: Array.from(new Set([...prev.workCalendar.holidays, newHolidayDate])).sort(),
      },
    }));
    setNewHolidayDate('');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ink flex items-center gap-2">
            <Inbox className="w-6 h-6 text-brand" />
            <span>صندوق العملاء الجديدة — Lead Inbox</span>
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            تجميع مركزي للعملاء من جميع المصادر مع مؤشر SLA يحترم ساعات العمل والإجازات · الحالة الآن:{' '}
            <strong className={workingNow ? 'text-status-ok-text' : 'text-ink-secondary'}>
              {workingNow ? 'داخل ساعات الدوام الرسمي' : 'خارج ساعات الدوام (لا يُحتسب تأخير)'}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-surface border border-hairline rounded-md text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('inbox')}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                activeTab === 'inbox'
                  ? 'bg-brand-soft text-brand'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              صندوق العملاء ({summaryCounts.total})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sla_report')}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'sla_report'
                  ? 'bg-brand-soft text-brand'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>تقرير زمن الاستجابة</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenSlaModal}
            className="h-9 px-3.5 bg-surface hover:bg-hover border border-hairline text-ink text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-brand" />
            <span>قواعد SLA وتقويم العمل</span>
          </button>
        </div>
      </div>

      {/* SLA Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => {
            setActiveTab('inbox');
            setSlaFilter('all');
          }}
          className="bg-surface rounded-lg border border-hairline p-4 text-right hover:border-hairline-strong cursor-pointer"
        >
          <div className="text-xs text-ink-secondary">إجمالي العملاء بالصندوق</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-ink mt-1">
            {summaryCounts.total}
          </div>
          <div className="text-[11px] text-ink-secondary mt-0.5">
            هدف أول تواصل: {db.slaConfig.newLeadResponseMinutes} دقيقة
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('inbox');
            setSlaFilter('uncontacted_only');
          }}
          className="bg-surface rounded-lg border border-hairline p-4 text-right hover:border-status-warn-border cursor-pointer"
        >
          <div className="text-xs text-ink-secondary">لم يتم التواصل معهم</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-status-warn-text mt-1">
            {summaryCounts.uncontacted}
          </div>
          <div className="text-[11px] text-status-warn-text mt-0.5">يظهر باللون التحذيري</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('inbox');
            setSlaFilter('breached');
          }}
          className="bg-surface rounded-lg border border-hairline p-4 text-right hover:border-status-danger-border cursor-pointer"
        >
          <div className="text-xs text-ink-secondary">تجاوز وقت الاستجابة (SLA)</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-status-danger-text mt-1">
            {summaryCounts.breached}
          </div>
          <div className="text-[11px] text-status-danger-text mt-0.5">محسوب بساعات العمل فقط</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('inbox');
            setSlaFilter('hot_immediate');
          }}
          className="bg-surface rounded-lg border border-hairline p-4 text-right hover:border-brand-border cursor-pointer"
        >
          <div className="text-xs text-ink-secondary">عملاء ساخنة (أولوية فورية)</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-brand mt-1">
            {summaryCounts.hot}
          </div>
          <div className="text-[11px] text-brand mt-0.5">
            هدف الساخن: {db.slaConfig.hotLeadResponseMinutes} دقائق
          </div>
        </button>
      </section>

      {activeTab === 'inbox' ? (
        <>
          {/* Filter Bar */}
          <section className="bg-surface rounded-lg border border-hairline p-4 space-y-3">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث بالاسم، الشركة، الهاتف، المنطقة، أو المندوب..."
                  className="w-full h-10 pr-10 pl-3 text-xs bg-elevated border border-transparent focus:border-brand focus:bg-elevated rounded-md focus:outline-none"
                />
              </div>

              <select
                aria-label="فلترة حسب حالة SLA"
                value={slaFilter}
                onChange={(e) =>
                  setSlaFilter(e.target.value as 'all' | 'uncontacted_only' | LeadSLAStatus)
                }
                className="h-10 px-3 text-xs font-semibold bg-elevated border border-hairline rounded-md cursor-pointer"
              >
                <option value="all">جميع حالات SLA</option>
                <option value="uncontacted_only">لم يتم التواصل معهم فقط</option>
                <option value="breached">متجاوز SLA (أحمر)</option>
                <option value="hot_immediate">ساخن — أولوية فورية</option>
                <option value="warning_uncontacted">تحذيري (لم يُتواصل معه)</option>
                <option value="outside_hours">خارج ساعات الدوام</option>
                <option value="contacted_on_time">تم التواصل ضمن SLA</option>
                <option value="contacted_late">تم التواصل بعد SLA</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SOURCE_FILTER_OPTIONS.map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => setSourceFilter(src.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    sourceFilter === src.id
                      ? 'bg-brand text-white'
                      : 'bg-elevated text-ink-secondary hover:bg-hover'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>
          </section>

          {/* Fast Actionable Lead Inbox List */}
          <section className="space-y-3">
            {inboxRows.map((row) => {
              const { customer, sla } = row;
              const borderHighlight =
                sla.status === 'breached'
                  ? 'border-status-danger-border'
                  : sla.status === 'hot_immediate'
                    ? 'border-brand-border'
                    : sla.status === 'warning_uncontacted'
                      ? 'border-status-warn-border'
                      : 'border-hairline';

              return (
                <div
                  key={customer.id}
                  className={`bg-surface rounded-lg border ${borderHighlight} shadow-[0_2px_8px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-3`}
                >
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {row.isHot && (
                          <span className="inline-flex items-center gap-1 font-bold text-brand">
                            <Flame className="w-3.5 h-3.5" />
                            عميل ساخن
                          </span>
                        )}
                        {row.isHot && <span className="text-ink-muted">·</span>}
                        <span className={`font-bold ${sla.colorClass}`}>{sla.label}</span>
                        <span className="text-ink-muted">·</span>
                        <span className="text-ink-secondary">{sla.detailText}</span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-2">
                        <button
                          type="button"
                          onClick={() => openCustomerProfile(customer.id)}
                          className="text-base font-extrabold text-ink hover:text-brand cursor-pointer text-right"
                        >
                          {customer.fullName} — {customer.companyName}
                        </button>
                        <span dir="ltr" className="text-xs font-mono font-bold text-brand">
                          {customer.primaryPhone}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
                        <span>المنطقة: {customer.region} ({customer.governorate})</span>
                        <span>·</span>
                        <span>النوع: {CUSTOMER_TYPE_LABELS[customer.customerType]}</span>
                        <span>·</span>
                        <span>
                          المنتج المطلوب: {row.productNames.join('، ') || 'منتجات أسمنتية'} ({customer.estimatedQuantity} {customer.estimatedUnit})
                        </span>
                        <span>·</span>
                        <span>المصدر: {LEAD_SOURCE_LABELS[customer.source]}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-secondary">
                        <span>
                          الاستلام: <strong className="font-mono">{formatEgyptDateTime(customer.createdAt)}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          الإسناد:{' '}
                          <strong className="font-mono">
                            {customer.assignedAt ? formatEgyptDateTime(customer.assignedAt) : 'لم يُسند بعد'}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>
                          المندوب: <strong className="text-ink">{row.assignedRepName}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          حالة أول تواصل:{' '}
                          <strong
                            className={
                              customer.firstContactedAt ? 'text-status-ok-text' : 'text-status-danger-text'
                            }
                          >
                            {customer.firstContactedAt
                              ? `تم (${formatEgyptDateTime(customer.firstContactedAt)})`
                              : 'لم يتم التواصل بعد'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* 6 Required Quick Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <a
                        href={toTelUrl(customer.primaryPhone)}
                        className="h-9 px-3 rounded-md bg-status-ok-bg hover:bg-status-ok-bg text-status-ok-text text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>اتصال</span>
                      </a>

                      <a
                        href={
                          toWhatsAppUrl(
                            customer.primaryPhone,
                            `مرحباً أستاذ ${customer.fullName}، معك ${currentUser.fullName} من شركة مراسي بلس للمنتجات الأسمنتية بخصوص طلبكم للمنتجات الأسمنتية.`
                          ) ?? '#'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="h-9 px-3 rounded-md bg-status-ok-bg hover:bg-status-ok-bg text-status-ok-text text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>واتساب</span>
                      </a>

                      {canAssignCustomers && (
                        <select
                          aria-label={`إسناد ${customer.fullName} لمندوب`}
                          value={customer.assignedRepId ?? 'unassigned'}
                          onChange={(e) => handleAssignRep(customer.id, e.target.value)}
                          className="h-9 px-2.5 text-xs font-semibold bg-elevated border border-hairline rounded-md cursor-pointer"
                        >
                          <option value="unassigned">غير مسند</option>
                          {activeReps.map((rep) => (
                            <option key={rep.id} value={rep.id}>
                              إسناد: {rep.fullName}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setContactTarget(customer);
                          setContactChannel('call');
                          setContactOutcome('تم التواصل الأولي وتحديد الاحتياج');
                          setContactNotes('');
                        }}
                        className="h-9 px-3 rounded-md bg-brand hover:bg-brand-hover text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>تسجيل نتيجة التواصل</span>
                      </button>

                      {customer.stage === 'new' && (
                        <button
                          type="button"
                          onClick={() => handleQualifyLead(customer)}
                          className="h-9 px-3 rounded-md bg-brand-soft hover:bg-brand-soft text-brand text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>تحويل لمؤهل</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setRejectTarget(customer)}
                        className="h-9 px-3 rounded-md bg-status-danger-bg hover:bg-status-danger-bg text-status-danger-text text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>رفض</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {inboxRows.length === 0 && (
              <div className="bg-surface rounded-lg border border-hairline p-12 text-center text-sm text-ink-secondary">
                لا توجد نتائج مطابقة للفلاتر الحالية في صندوق العملاء.
              </div>
            )}
          </section>
        </>
      ) : (
        /* Rep Response Time Report Tab */
        <section className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-hairline">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <Clock className="w-4 h-4 text-brand" />
              <span>تقرير زمن استجابة المندوبين (محسوب بدقائق العمل الرسمية فقط)</span>
            </h2>
            <p className="text-xs text-ink-secondary mt-1">
              يستبعد التقرير أوقات خارج الدوام والإجازات الرسمية تلقائياً وفق تقويم العمل المضبوط ({db.slaConfig.workCalendar.startHour}:00 – {db.slaConfig.workCalendar.endHour}:00)
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-elevated border-b border-hairline text-[11px] font-bold text-ink-secondary">
                  <th className="py-3 px-4">المندوب</th>
                  <th className="py-3 px-4">إجمالي العملاء</th>
                  <th className="py-3 px-4">تم التواصل</th>
                  <th className="py-3 px-4">لم يُتواصل بعد</th>
                  <th className="py-3 px-4">متوسط زمن الرد</th>
                  <th className="py-3 px-4">أسرع / أبطأ رد</th>
                  <th className="py-3 px-4">الالتزام بـ SLA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-xs">
                {repResponseReport.map((rep) => (
                  <tr key={rep.repId} className="hover:bg-hover">
                    <td className="py-3.5 px-4 font-bold text-ink">{rep.repName}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums">{rep.totalLeads}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-status-ok-text font-bold">
                      {rep.contactedCount}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-status-danger-text font-bold">
                      {rep.uncontactedCount}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-ink">
                      {rep.avgBusinessMinutes !== null
                        ? formatMinutesArabic(rep.avgBusinessMinutes)
                        : '—'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-ink-secondary">
                      {rep.fastestMinutes !== null && rep.slowestMinutes !== null
                        ? `${formatMinutesArabic(rep.fastestMinutes)} / ${formatMinutesArabic(rep.slowestMinutes)}`
                        : '—'}
                    </td>
                    <td className="py-3.5 px-4 min-w-[160px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-hover rounded-full overflow-hidden">
                          <div
                            style={{ width: `${rep.slaCompliancePercent ?? 0}%` }}
                            className={`h-full rounded-full ${
                              (rep.slaCompliancePercent ?? 0) >= 75
                                ? 'bg-[#16A34A]'
                                : (rep.slaCompliancePercent ?? 0) >= 50
                                  ? 'bg-status-warn-text'
                                  : 'bg-brand'
                            }`}
                          />
                        </div>
                        <span className="font-mono font-bold text-ink w-12 text-left">
                          {formatPercent(rep.slaCompliancePercent)}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Quick Contact Outcome Modal */}
      {contactTarget && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="bg-surface rounded-lg border border-hairline max-w-lg w-full p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-ink">تسجيل نتيجة التواصل الأولي</h3>
                <p className="text-xs text-ink-secondary">
                  {contactTarget.fullName} — {contactTarget.companyName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContactTarget(null)}
                aria-label="إغلاق"
                className="p-1.5 text-ink-secondary hover:text-ink rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleContactSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-ink mb-1.5">وسيلة التواصل</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'call', label: 'مكالمة' },
                      { id: 'whatsapp', label: 'واتساب' },
                      { id: 'visit', label: 'زيارة' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setContactChannel(c.id)}
                      className={`h-9 rounded-md text-xs font-bold border cursor-pointer ${
                        contactChannel === c.id
                          ? 'bg-brand-soft border-brand-border text-brand'
                          : 'bg-surface border-hairline text-ink-secondary'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-ink mb-1.5">نتيجة التواصل</label>
                <input
                  type="text"
                  required
                  value={contactOutcome}
                  onChange={(e) => setContactOutcome(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-hairline rounded-md focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink mb-1.5">ملاحظات</label>
                <textarea
                  rows={3}
                  value={contactNotes}
                  onChange={(e) => setContactNotes(e.target.value)}
                  placeholder="تفاصيل المكالمة، الكميات المطلوبة، وموعد التوريد المتوقع..."
                  className="w-full p-3 text-sm border border-hairline rounded-md focus:border-brand focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setContactTarget(null)}
                  className="h-10 px-4 rounded-md border border-hairline text-xs font-bold text-ink-secondary cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-md bg-brand hover:bg-brand-hover text-white text-xs font-bold cursor-pointer"
                >
                  حفظ النتيجة وتحديث SLA
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Lead with Mandatory Loss Reason */}
      <LossReasonModal
        isOpen={Boolean(rejectTarget)}
        customerName={rejectTarget ? `${rejectTarget.companyName} (${rejectTarget.fullName})` : ''}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleRejectConfirm}
      />

      {/* Editable SLA Rules & Work Calendar Modal */}
      {slaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-surface rounded-lg border border-hairline max-w-xl w-full p-5 sm:p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-extrabold text-ink">
                  إعدادات SLA وتقويم ساعات العمل الرسمية
                </h3>
                <p className="text-xs text-ink-secondary">
                  العملاء الواردون خارج ساعات العمل أو خلال الإجازات لا يُحتسب عليهم تأخير حتى بداية الدوام
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSlaModalOpen(false)}
                aria-label="إغلاق"
                className="p-1.5 text-ink-secondary hover:text-ink rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSlaConfig} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-ink mb-1">
                    أول تواصل للعميل الجديد (دقيقة)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={slaDraft.newLeadResponseMinutes}
                    onChange={(e) =>
                      setSlaDraft((p) => ({
                        ...p,
                        newLeadResponseMinutes: Number(e.target.value) || 15,
                      }))
                    }
                    className="w-full h-10 px-3 text-sm font-mono border border-hairline rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-ink mb-1">
                    أولوية العميل الساخن (دقيقة)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={slaDraft.hotLeadResponseMinutes}
                    onChange={(e) =>
                      setSlaDraft((p) => ({
                        ...p,
                        hotLeadResponseMinutes: Number(e.target.value) || 5,
                      }))
                    }
                    className="w-full h-10 px-3 text-sm font-mono border border-hairline rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-ink mb-1">
                    متابعة عرض السعر (ساعة)
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={168}
                    value={slaDraft.quoteFollowUpHours}
                    onChange={(e) =>
                      setSlaDraft((p) => ({
                        ...p,
                        quoteFollowUpHours: Number(e.target.value) || 48,
                      }))
                    }
                    className="w-full h-10 px-3 text-sm font-mono border border-hairline rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-ink mb-1">
                    بداية الدوام (ساعة 24)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={slaDraft.workCalendar.startHour}
                    onChange={(e) =>
                      setSlaDraft((p) => ({
                        ...p,
                        workCalendar: { ...p.workCalendar, startHour: Number(e.target.value) },
                      }))
                    }
                    className="w-full h-10 px-3 text-sm font-mono border border-hairline rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-ink mb-1">
                    نهاية الدوام (ساعة 24)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={slaDraft.workCalendar.endHour}
                    onChange={(e) =>
                      setSlaDraft((p) => ({
                        ...p,
                        workCalendar: { ...p.workCalendar, endHour: Number(e.target.value) },
                      }))
                    }
                    className="w-full h-10 px-3 text-sm font-mono border border-hairline rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-ink mb-1.5">أيام العمل الرسمية</label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_LABELS.map((w) => {
                    const active = slaDraft.workCalendar.workingDays.includes(w.day);
                    return (
                      <button
                        key={w.day}
                        type="button"
                        onClick={() => toggleWorkingDay(w.day)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                          active
                            ? 'bg-brand-soft border-brand-border text-brand'
                            : 'bg-surface border-hairline text-ink-secondary'
                        }`}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-ink mb-1.5">
                  الإجازات الرسمية (لا يُحتسب خلالها تأخير SLA)
                </label>
                <div className="flex gap-2 mb-2">
                  <input
                    type="date"
                    value={newHolidayDate}
                    onChange={(e) => setNewHolidayDate(e.target.value)}
                    className="flex-1 h-9 px-3 text-xs font-mono border border-hairline rounded-md"
                  />
                  <button
                    type="button"
                    onClick={addHoliday}
                    className="h-9 px-3 rounded-md bg-brand-soft text-brand text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة إجازة</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {slaDraft.workCalendar.holidays.map((h) => (
                    <span
                      key={h}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-elevated border border-hairline text-[11px] font-mono text-ink-secondary"
                    >
                      {h}
                      <button
                        type="button"
                        onClick={() =>
                          setSlaDraft((p) => ({
                            ...p,
                            workCalendar: {
                              ...p.workCalendar,
                              holidays: p.workCalendar.holidays.filter((x) => x !== h),
                            },
                          }))
                        }
                        className="text-status-danger-text hover:text-status-danger-text cursor-pointer"
                        aria-label={`حذف ${h}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSlaModalOpen(false)}
                  className="h-10 px-4 rounded-md border border-hairline text-xs font-bold text-ink-secondary cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-md bg-brand hover:bg-brand-hover text-white text-xs font-bold cursor-pointer"
                >
                  حفظ القواعد
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
