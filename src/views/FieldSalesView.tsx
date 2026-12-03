import React, { useMemo, useState } from 'react';
import {
  MapPin,
  Calendar,
  BarChart3,
  Plus,
  Search,
  Clock,
  Building2,
  User as UserIcon,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Navigation,
  FileText,
  X,
  Edit3,
  Eye,
  Swords,
  MessageSquareWarning,
  ArrowUpLeft,
  Package,
} from 'lucide-react';
import {
  FieldVisit,
  FieldVisitLocation,
  FieldVisitOutcome,
} from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { customerService } from '../services/customerService';
import {
  CreateFieldVisitInput,
  fieldSalesService,
  OPPORTUNITY_SCALE_META,
  VISIT_OUTCOME_META,
} from '../services/fieldSalesService';
import { formatPercent, getTodayISO } from '../utils/formatters';

const ALL_OUTCOMES: FieldVisitOutcome[] = [
  'confirmed_opportunity',
  'quote_requested',
  'samples_requested',
  'another_visit_requested',
  'negotiation',
  'no_current_need',
  'lost_opportunity',
];

export function FieldSalesView() {
  const { currentUser } = useAuth();
  const { db, setDatabase, notify, navigateTo, openCustomerProfile } = useCRM();

  const [activeTab, setActiveTab] = useState<'list' | 'calendar' | 'report'>('list');
  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('all');
  const [outcomeFilter, setOutcomeFilter] = useState<FieldVisitOutcome | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FieldVisit['status']>('all');

  const [weekStartISO, setWeekStartISO] = useState<string>(() =>
    fieldSalesService.getEgyptWeekStartISO()
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState<FieldVisit | null>(null);
  const [prefillDate, setPrefillDate] = useState<string>(getTodayISO());
  const [detailVisit, setDetailVisit] = useState<FieldVisit | null>(null);

  const accessibleVisits = useMemo(() => {
    if (!currentUser) return [];
    return fieldSalesService.getAccessibleVisits(db, currentUser);
  }, [db, currentUser]);

  const filteredVisits = useMemo(() => {
    return accessibleVisits.filter((v) => {
      if (repFilter !== 'all' && v.repId !== repFilter) return false;
      if (outcomeFilter !== 'all' && v.outcome !== outcomeFilter) return false;
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          v.companyName.toLowerCase().includes(q) ||
          v.contactPersonName.toLowerCase().includes(q) ||
          v.visitAddress.toLowerCase().includes(q) ||
          v.visitGoal.toLowerCase().includes(q) ||
          v.repName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [accessibleVisits, repFilter, outcomeFilter, statusFilter, search]);

  const weeklyDays = useMemo(() => {
    return fieldSalesService.buildWeeklyCalendar(accessibleVisits, weekStartISO);
  }, [accessibleVisits, weekStartISO]);

  const report = useMemo(() => {
    if (!currentUser) return null;
    return fieldSalesService.computeFieldSalesReport(db, currentUser);
  }, [db, currentUser]);

  const reps = useMemo(
    () => db.users.filter((u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive),
    [db.users]
  );

  const productNameMap = useMemo(
    () => new Map(db.products.map((p) => [p.id, p.name])),
    [db.products]
  );

  if (!currentUser || !report) return null;

  const openCreateForDate = (dateISO = getTodayISO()) => {
    setEditingVisit(null);
    setPrefillDate(dateISO);
    setFormOpen(true);
  };

  const openEditVisit = (visit: FieldVisit) => {
    setEditingVisit(visit);
    setPrefillDate(visit.visitDate);
    setFormOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ink">
            إدارة الزيارات الميدانية — Field Sales
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            توثيق زيارات المواقع والشركات بجميع التفاصيل، تقويم زيارات أسبوعي، وتقارير التحويل إلى طلبات عروض أسعار وتعاقدات Odoo — بدون أي أسعار منشورة
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateForDate(getTodayISO())}
          className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>تسجيل زيارة ميدانية</span>
        </button>
      </div>

      {/* Top KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface rounded-lg border border-hairline p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-secondary">إجمالي الزيارات الميدانية</div>
            <div className="text-2xl font-extrabold font-mono text-ink">{report.totalVisits}</div>
            <div className="text-[11px] text-ink-secondary">
              مكتملة: {report.completedVisits} · مجدولة: {report.scheduledVisits}
            </div>
          </div>
        </div>

        <div className="bg-surface rounded-lg border border-hairline p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-secondary">تحويل الزيارة إلى طلب عرض سعر</div>
            <div className="text-2xl font-extrabold font-mono text-brand">
              {formatPercent(report.overallVisitToQuoteRate)}
            </div>
            <div className="text-[11px] text-ink-secondary">طلبات بدون سعر منشور</div>
          </div>
        </div>

        <div className="bg-surface rounded-lg border border-hairline p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-status-ok-bg text-status-ok-text flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-secondary">تحويل الزيارة إلى تعاقد (Odoo)</div>
            <div className="text-2xl font-extrabold font-mono text-status-ok-text">
              {formatPercent(report.overallVisitToOrderRate)}
            </div>
            <div className="text-[11px] text-ink-secondary">تعاقدات مسلّمة إلى Odoo</div>
          </div>
        </div>

        <div className="bg-surface rounded-lg border border-hairline p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-ink-secondary">متوسط حجم الفرص من الزيارات</div>
            <div className="text-base font-extrabold text-ink truncate mt-0.5">
              {report.avgOpportunityScaleLabel}
            </div>
            <div className="text-[11px] text-ink-secondary font-mono">
              متوسط الكمية: {report.avgExpectedQuantity.toLocaleString('en-US')} وحدة/زيارة
            </div>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-hairline pb-2">
        {(
          [
            { id: 'list', label: `سجل الزيارات (${accessibleVisits.length})`, icon: MapPin },
            { id: 'calendar', label: 'التقويم الأسبوعي للزيارات', icon: Calendar },
            { id: 'report', label: 'تقرير أداء الزيارات والتحويل', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-4 rounded-md text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                active
                  ? 'bg-brand text-white'
                  : 'bg-surface border border-hairline text-ink-secondary hover:text-ink'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Visits Registry */}
      {activeTab === 'list' && (
        <div className="space-y-4">
          <div className="bg-surface rounded-lg border border-hairline p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[210px]">
              <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالشركة، الشخص المقابل، العنوان، هدف الزيارة..."
                className="w-full h-9 pr-9 pl-3 text-xs bg-elevated border border-hairline rounded-md focus:border-brand focus:bg-elevated focus:outline-none"
              />
            </div>

            {currentUser.role !== 'SALES_REPRESENTATIVE' && (
              <select
                value={repFilter}
                onChange={(e) => setRepFilter(e.target.value)}
                className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md font-semibold text-ink"
              >
                <option value="all">جميع المندوبين</option>
                {reps.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fullName}
                  </option>
                ))}
              </select>
            )}

            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as FieldVisitOutcome | 'all')}
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md font-semibold text-ink"
            >
              <option value="all">جميع نتائج الزيارة (7)</option>
              {ALL_OUTCOMES.map((out) => (
                <option key={out} value={out}>
                  {VISIT_OUTCOME_META[out].label}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | FieldVisit['status'])}
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-md font-semibold text-ink"
            >
              <option value="all">كل الحالات</option>
              <option value="completed">مكتملة</option>
              <option value="scheduled">مجدولة</option>
              <option value="cancelled">ملغاة</option>
            </select>
          </div>

          <div className="space-y-3">
            {filteredVisits.map((visit) => {
              const outMeta = VISIT_OUTCOME_META[visit.outcome];
              const discussedNames = visit.discussedProductIds
                .map((id) => productNameMap.get(id) ?? id)
                .join(' · ');

              return (
                <article
                  key={visit.id}
                  className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5 hover:border-hairline-strong transition-colors"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openCustomerProfile(visit.customerId)}
                          className="text-base font-extrabold text-ink hover:text-brand cursor-pointer inline-flex items-center gap-1"
                        >
                          <span>{visit.companyName}</span>
                          <ArrowUpLeft className="w-3.5 h-3.5" />
                        </button>
                        <span
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${outMeta.bgClass} ${outMeta.textClass}`}
                        >
                          {outMeta.label}
                        </span>
                        <span className="text-[11px] font-bold text-ink-secondary">
                          · {visit.status === 'completed' ? 'مكتملة' : visit.status === 'scheduled' ? 'مجدولة' : 'ملغاة'}
                        </span>
                        {visit.optionalLocation && (
                          <span className="text-[11px] font-semibold text-status-ok-text inline-flex items-center gap-1">
                            <Navigation className="w-3 h-3" />
                            موقع موثق اختيارياً
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
                        <span className="inline-flex items-center gap-1 font-mono text-ink font-bold">
                          <Calendar className="w-3.5 h-3.5 text-brand" />
                          {visit.visitDate}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Clock className="w-3.5 h-3.5" />
                          {visit.startTime} – {visit.endTime}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <UserIcon className="w-3.5 h-3.5" />
                          المقابل: <strong className="text-ink">{visit.contactPersonName}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5" />
                          المندوب: <strong className="text-ink">{visit.repName}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {visit.visitAddress}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1 text-xs">
                        <div className="p-2.5 rounded-md bg-elevated border border-hairline">
                          <div className="text-[11px] font-bold text-ink-secondary">هدف الزيارة</div>
                          <div className="text-ink mt-0.5">{visit.visitGoal}</div>
                        </div>
                        <div className="p-2.5 rounded-md bg-elevated border border-hairline">
                          <div className="text-[11px] font-bold text-ink-secondary">
                            المنتجات والكمية المتوقعة (بدون أسعار)
                          </div>
                          <div className="text-ink mt-0.5">
                            {discussedNames || 'لم تُحدد منتجات'} —{' '}
                            <strong className="font-mono">
                              {visit.expectedQuantity.toLocaleString('en-US')} {visit.expectedUnit}
                            </strong>
                          </div>
                        </div>
                        <div className="p-2.5 rounded-md bg-elevated border border-hairline">
                          <div className="text-[11px] font-bold text-ink-secondary">
                            الخطوة القادمة والمتابعة
                          </div>
                          <div className="text-ink mt-0.5">
                            {visit.nextStep}
                            {visit.nextFollowUpDate && (
                              <span className="block font-mono text-[11px] text-brand mt-0.5">
                                المتابعة القادمة: {visit.nextFollowUpDate}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-ink-secondary">
                        <span className="inline-flex items-center gap-1">
                          <Swords className="w-3.5 h-3.5 text-brand" />
                          <strong>المنافسون:</strong> {visit.competitorsPresent}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquareWarning className="w-3.5 h-3.5 text-status-danger-text" />
                          <strong>الاعتراضات:</strong> {visit.clientObjections}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-row lg:flex-col items-stretch gap-2 shrink-0 lg:w-40">
                      <button
                        type="button"
                        onClick={() => setDetailVisit(visit)}
                        className="h-8 px-3 rounded-lg bg-elevated hover:bg-hover text-ink text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>التفاصيل الكاملة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditVisit(visit)}
                        className="h-8 px-3 rounded-lg bg-brand-soft hover:bg-brand-soft text-brand text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل الزيارة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          navigateTo('quotes', { preselectedQuoteCustomerId: visit.customerId })
                        }
                        className="h-8 px-3 rounded-lg bg-surface hover:bg-hover border border-hairline text-ink text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-brand" />
                        <span>طلب عرض سعر</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}

            {filteredVisits.length === 0 && (
              <div className="bg-surface rounded-lg border border-hairline py-14 text-center text-sm text-ink-secondary">
                لا توجد زيارات ميدانية مطابقة للتصفية الحالية.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Weekly Visits Calendar (Saturday -> Friday Egypt Week) */}
      {activeTab === 'calendar' && (
        <section className="space-y-4">
          <div className="bg-surface rounded-lg border border-hairline p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-ink">
                تقويم الزيارات الأسبوعي (السبت ← الجمعة)
              </h2>
              <p className="text-xs text-ink-secondary font-mono mt-0.5">
                {weeklyDays[0]?.isoDate} إلى {weeklyDays[6]?.isoDate}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setWeekStartISO((w) => fieldSalesService.shiftWeekISO(w, -1))}
                className="h-8 px-3 rounded-lg border border-hairline bg-surface hover:bg-hover text-xs font-bold text-ink inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
                <span>الأسبوع السابق</span>
              </button>
              <button
                type="button"
                onClick={() => setWeekStartISO(fieldSalesService.getEgyptWeekStartISO())}
                className="h-8 px-3 rounded-lg bg-brand-soft text-brand text-xs font-bold cursor-pointer"
              >
                هذا الأسبوع
              </button>
              <button
                type="button"
                onClick={() => setWeekStartISO((w) => fieldSalesService.shiftWeekISO(w, 1))}
                className="h-8 px-3 rounded-lg border border-hairline bg-surface hover:bg-hover text-xs font-bold text-ink inline-flex items-center gap-1 cursor-pointer"
              >
                <span>الأسبوع القادم</span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
            {weeklyDays.map((day) => (
              <div
                key={day.isoDate}
                className={`rounded-lg border p-3 flex flex-col justify-between min-h-[240px] ${
                  day.isToday
                    ? 'bg-elevated border-brand-border ring-1 ring-brand/25'
                    : day.isWeekend
                      ? 'bg-elevated border-hairline'
                      : 'bg-surface border-hairline'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 pb-2 border-b border-hairline">
                    <div>
                      <div className="text-xs font-extrabold text-ink">
                        {day.dayNameAr}
                        {day.isToday && (
                          <span className="text-[10px] text-brand mr-1">(اليوم)</span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-ink-secondary">{day.shortDate}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateForDate(day.isoDate)}
                      title="إضافة زيارة في هذا اليوم"
                      className="w-6 h-6 rounded-lg bg-elevated hover:bg-brand-soft text-brand flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="mt-2.5 space-y-2">
                    {day.visits.map((v) => {
                      const outMeta = VISIT_OUTCOME_META[v.outcome];
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setDetailVisit(v)}
                          className="w-full p-2.5 rounded-md border border-hairline bg-surface hover:border-hairline-strong text-right transition-colors cursor-pointer space-y-1"
                        >
                          <div className="text-[11px] font-mono font-bold text-brand">
                            {v.startTime} – {v.endTime}
                          </div>
                          <div className="text-xs font-bold text-ink truncate">
                            {v.companyName}
                          </div>
                          <div className="text-[10px] text-ink-secondary truncate">{v.repName}</div>
                          <div className={`text-[10px] font-bold ${outMeta.textClass}`}>
                            {outMeta.label}
                          </div>
                        </button>
                      );
                    })}

                    {day.visits.length === 0 && (
                      <div className="py-8 text-center text-[11px] text-ink-muted">
                        {day.isWeekend ? 'عطلة أسبوعية' : 'لا توجد زيارات'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: Field Sales Performance & Conversion Report */}
      {activeTab === 'report' && (
        <div className="space-y-5">
          {/* Per-Rep Conversion Table */}
          <section className="bg-surface rounded-lg border border-hairline overflow-hidden">
            <div className="p-5 border-b border-hairline">
              <h2 className="text-base font-extrabold text-ink">
                تقرير الزيارات الميدانية ونسب التحويل لكل مندوب
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                عدد الزيارات، نسبة تحويل الزيارة إلى طلب عرض سعر، نسبة تحويل الزيارة إلى تعاقد Odoo، ومتوسط حجم الفرص بالكميات (بدون أي أسعار منشورة)
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-elevated border-b border-hairline text-[11px] font-bold text-ink-secondary">
                    <th className="py-3 px-4">المندوب</th>
                    <th className="py-3 px-4">عدد الزيارات</th>
                    <th className="py-3 px-4">مكتملة / مجدولة</th>
                    <th className="py-3 px-4">تحويل لطلب عرض سعر</th>
                    <th className="py-3 px-4">تحويل لتعاقد Odoo</th>
                    <th className="py-3 px-4">متوسط حجم الفرص (بدون سعر)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-xs">
                  {report.repRows.map((row) => (
                    <tr key={row.repId} className="hover:bg-hover">
                      <td className="py-3.5 px-4 font-bold text-ink">{row.repName}</td>
                      <td className="py-3.5 px-4 font-mono font-extrabold text-ink">
                        {row.totalVisits}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-ink-secondary">
                        {row.completedVisits} / {row.scheduledVisits}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-mono font-bold text-brand">
                          {formatPercent(row.visitToQuoteRate)}
                        </span>
                        <span className="text-[11px] text-ink-secondary mr-1.5">
                          ({row.convertedToQuoteCount})
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-mono font-bold text-status-ok-text">
                          {formatPercent(row.visitToOrderRate)}
                        </span>
                        <span className="text-[11px] text-ink-secondary mr-1.5">
                          ({row.convertedToOrderCount})
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-ink">{row.avgOpportunityScaleLabel}</div>
                        <div className="text-[11px] text-ink-secondary font-mono">
                          متوسط {row.avgExpectedQuantity.toLocaleString('en-US')} وحدة / زيارة
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 7 Outcomes Breakdown */}
          <section className="bg-surface rounded-lg border border-hairline p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-ink">
              توزيع نتائج الزيارات الميدانية السبع
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {report.outcomeBreakdown.map((item) => {
                const meta = VISIT_OUTCOME_META[item.outcome];
                return (
                  <div key={item.outcome} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-bold ${meta.textClass}`}>{item.label}</span>
                      <span className="font-mono text-ink font-bold">
                        {item.count} زيارة ({item.percent}%)
                      </span>
                    </div>
                    <div className="h-2 bg-hover rounded-full overflow-hidden">
                      <div
                        style={{ width: `${Math.max(item.count > 0 ? 6 : 0, item.percent)}%` }}
                        className="h-full bg-brand rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Visit Detail Modal */}
      {detailVisit && (
        <VisitDetailModal
          visit={detailVisit}
          productNameMap={productNameMap}
          onClose={() => setDetailVisit(null)}
          onEdit={() => {
            const v = detailVisit;
            setDetailVisit(null);
            openEditVisit(v);
          }}
        />
      )}

      {/* Create / Edit Field Visit Modal */}
      {formOpen && (
        <FieldVisitFormModal
          existingVisit={editingVisit}
          defaultDate={prefillDate}
          onClose={() => {
            setFormOpen(false);
            setEditingVisit(null);
          }}
          onSaved={(nextDb, msg) => {
            setDatabase(nextDb);
            setFormOpen(false);
            setEditingVisit(null);
            notify(msg);
          }}
        />
      )}
    </div>
  );
}

function VisitDetailModal({
  visit,
  productNameMap,
  onClose,
  onEdit,
}: {
  visit: FieldVisit;
  productNameMap: Map<string, string>;
  onClose: () => void;
  onEdit: () => void;
}) {
  const outMeta = VISIT_OUTCOME_META[visit.outcome];
  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-surface rounded-lg border border-hairline shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="p-5 border-b border-hairline flex items-center justify-between sticky top-0 bg-surface">
          <div>
            <h2 className="text-base font-extrabold text-ink">
              تفاصيل الزيارة الميدانية — {visit.companyName}
            </h2>
            <p className="text-xs text-ink-secondary font-mono mt-0.5">
              {visit.visitDate} · {visit.startTime} – {visit.endTime} · المندوب: {visit.repName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 text-ink-secondary hover:text-ink cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-md bg-elevated border border-hairline">
              <div className="text-ink-secondary">الشخص المقابل</div>
              <div className="font-bold text-ink mt-0.5">{visit.contactPersonName}</div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline">
              <div className="text-ink-secondary">نتيجة الزيارة</div>
              <div className={`font-extrabold mt-0.5 ${outMeta.textClass}`}>{outMeta.label}</div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline sm:col-span-2">
              <div className="text-ink-secondary">عنوان الزيارة</div>
              <div className="font-bold text-ink mt-0.5">{visit.visitAddress}</div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline sm:col-span-2">
              <div className="text-ink-secondary">هدف الزيارة</div>
              <div className="text-ink mt-0.5">{visit.visitGoal}</div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline">
              <div className="text-ink-secondary">المنتجات التي تمت مناقشتها</div>
              <div className="font-bold text-ink mt-0.5">
                {visit.discussedProductIds.map((id) => productNameMap.get(id) ?? id).join('، ') || '—'}
              </div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline">
              <div className="text-ink-secondary">الكميات المتوقعة وحجم الفرصة (بدون سعر)</div>
              <div className="font-bold text-ink mt-0.5 font-mono">
                {visit.expectedQuantity.toLocaleString('en-US')} {visit.expectedUnit} ·{' '}
                {OPPORTUNITY_SCALE_META[visit.opportunityScale].label}
              </div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline">
              <div className="text-ink-secondary">المنافسون الموجودون</div>
              <div className="text-ink mt-0.5">{visit.competitorsPresent}</div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline">
              <div className="text-ink-secondary">اعتراضات العميل</div>
              <div className="text-ink mt-0.5">{visit.clientObjections}</div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline">
              <div className="text-ink-secondary">الخطوة القادمة</div>
              <div className="text-ink mt-0.5">{visit.nextStep}</div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline">
              <div className="text-ink-secondary">تاريخ المتابعة القادمة</div>
              <div className="font-mono font-bold text-brand mt-0.5">
                {visit.nextFollowUpDate || 'غير محدد'}
              </div>
            </div>
            <div className="p-3 rounded-md bg-elevated border border-hairline sm:col-span-2">
              <div className="text-ink-secondary">ملاحظات المندوب</div>
              <div className="text-ink mt-0.5 leading-relaxed">
                {visit.repNotes || 'لا توجد ملاحظات إضافية'}
              </div>
            </div>
            {visit.optionalLocation && (
              <div className="p-3 rounded-md bg-status-ok-bg border border-status-ok-border sm:col-span-2">
                <div className="text-status-ok-text font-bold">الموقع المسجل اختيارياً</div>
                <div className="text-status-ok-text mt-0.5">
                  {visit.optionalLocation.label || 'إحداثيات الموقع'}{' '}
                  {visit.optionalLocation.lat !== undefined &&
                    visit.optionalLocation.lng !== undefined && (
                      <span className="font-mono" dir="ltr">
                        ({visit.optionalLocation.lat.toFixed(4)}, {visit.optionalLocation.lng.toFixed(4)})
                      </span>
                    )}
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-hairline flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-md border border-hairline text-xs font-bold text-ink-secondary cursor-pointer"
            >
              إغلاق
            </button>
            <button
              type="button"
              onClick={onEdit}
              className="h-9 px-4 rounded-md bg-brand hover:bg-brand-hover text-white text-xs font-bold cursor-pointer"
            >
              تعديل بيانات الزيارة
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FieldVisitFormModal({
  existingVisit,
  defaultDate,
  onClose,
  onSaved,
}: {
  existingVisit: FieldVisit | null;
  defaultDate: string;
  onClose: () => void;
  onSaved: (db: ReturnType<typeof fieldSalesService.updateVisit>, msg: string) => void;
}) {
  const { currentUser } = useAuth();
  const { db } = useCRM();

  const accessibleCustomers = useMemo(() => {
    if (!currentUser) return [];
    return customerService.getAccessibleCustomers(db, currentUser);
  }, [db, currentUser]);

  const initialCustomer =
    accessibleCustomers.find((c) => c.id === existingVisit?.customerId) ?? accessibleCustomers[0];

  const [customerId, setCustomerId] = useState(existingVisit?.customerId ?? initialCustomer?.id ?? '');
  const [visitAddress, setVisitAddress] = useState(
    existingVisit?.visitAddress ??
      (initialCustomer ? `${initialCustomer.region} — ${initialCustomer.address}` : '')
  );
  const [contactPersonName, setContactPersonName] = useState(
    existingVisit?.contactPersonName ?? initialCustomer?.fullName ?? ''
  );
  const [visitDate, setVisitDate] = useState(existingVisit?.visitDate ?? defaultDate);
  const [startTime, setStartTime] = useState(existingVisit?.startTime ?? '10:00');
  const [endTime, setEndTime] = useState(existingVisit?.endTime ?? '11:00');
  const [visitGoal, setVisitGoal] = useState(existingVisit?.visitGoal ?? '');
  const [discussedProductIds, setDiscussedProductIds] = useState<string[]>(
    existingVisit?.discussedProductIds ?? ['PRD-01']
  );
  const [expectedQuantity, setExpectedQuantity] = useState<string>(
    String(existingVisit?.expectedQuantity ?? initialCustomer?.estimatedQuantity ?? 25)
  );
  const [expectedUnit, setExpectedUnit] = useState(
    existingVisit?.expectedUnit ?? initialCustomer?.estimatedUnit ?? 'ألف طوبة'
  );
  const [outcome, setOutcome] = useState<FieldVisitOutcome>(
    existingVisit?.outcome ?? 'confirmed_opportunity'
  );
  const [opportunityScale, setOpportunityScale] = useState<FieldVisit['opportunityScale']>(
    existingVisit?.opportunityScale ?? 'medium'
  );
  const [status, setStatus] = useState<FieldVisit['status']>(
    existingVisit?.status ?? 'completed'
  );
  const [competitorsPresent, setCompetitorsPresent] = useState(
    existingVisit?.competitorsPresent ?? ''
  );
  const [clientObjections, setClientObjections] = useState(existingVisit?.clientObjections ?? '');
  const [nextStep, setNextStep] = useState(existingVisit?.nextStep ?? '');
  const [nextFollowUpDate, setNextFollowUpDate] = useState(existingVisit?.nextFollowUpDate ?? '');
  const [repNotes, setRepNotes] = useState(existingVisit?.repNotes ?? '');

  // Strictly optional geolocation (never required)
  const [optionalLocation, setOptionalLocation] = useState<FieldVisitLocation | undefined>(
    existingVisit?.optionalLocation
  );
  const [locationLabel, setLocationLabel] = useState(existingVisit?.optionalLocation?.label ?? '');
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!currentUser) return null;

  const handleCustomerChange = (cid: string) => {
    setCustomerId(cid);
    const c = accessibleCustomers.find((x) => x.id === cid);
    if (c && !existingVisit) {
      setVisitAddress(`${c.region} — ${c.address}`);
      setContactPersonName(c.fullName);
      setExpectedQuantity(String(c.estimatedQuantity || 25));
      setExpectedUnit(c.estimatedUnit || 'ألف طوبة');
      if (c.requestedProducts.length > 0) {
        setDiscussedProductIds(c.requestedProducts);
      }
    }
  };

  const toggleProduct = (pid: string) => {
    setDiscussedProductIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const handleOptionalBrowserLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoStatus('تحديد الموقع الجغرافي غير متاح في هذا المتصفح — يمكنك المتابعة بدونه أو كتابة معلم يدوي اختيارياً.');
      return;
    }
    setGeoStatus('جارٍ طلب الإذن الاختياري للموقع...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOptionalLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: locationLabel.trim() || 'موقع الزيارة (بموافقة المندوب)',
          capturedAt: new Date().toISOString(),
          source: 'browser_geolocation_opt_in',
        });
        setGeoStatus('تم حفظ إحداثيات الموقع اختيارياً بنجاح.');
      },
      () => {
        setGeoStatus('لم يتم منح إذن الموقع — لا مشكلة، مشاركة الموقع اختيارية تماماً.');
      },
      { timeout: 6000 }
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const finalLocation: FieldVisitLocation | undefined = optionalLocation
      ? { ...optionalLocation, label: locationLabel.trim() || optionalLocation.label }
      : locationLabel.trim()
        ? {
            label: locationLabel.trim(),
            capturedAt: new Date().toISOString(),
            source: 'manual_landmark',
          }
        : undefined;

    const payload: CreateFieldVisitInput = {
      customerId,
      visitAddress,
      contactPersonName,
      visitDate,
      startTime,
      endTime,
      visitGoal,
      discussedProductIds,
      expectedQuantity: Math.max(0, Number(expectedQuantity) || 0),
      expectedUnit,
      outcome,
      competitorsPresent,
      clientObjections,
      nextStep,
      nextFollowUpDate: nextFollowUpDate || undefined,
      repNotes,
      opportunityScale,
      status,
      optionalLocation: finalLocation,
    };

    if (existingVisit) {
      const nextDb = fieldSalesService.updateVisit(existingVisit.id, payload, currentUser);
      onSaved(nextDb, 'تم تحديث بيانات الزيارة الميدانية بنجاح.');
      return;
    }

    const res = fieldSalesService.createVisit(payload, currentUser);
    if (res.error) {
      setError(res.error);
      return;
    }
    onSaved(res.db, 'تم تسجيل الزيارة الميدانية وتحديث سجل العميل بنجاح.');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-surface rounded-lg border border-hairline shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto">
        <div className="p-5 border-b border-hairline flex items-center justify-between sticky top-0 bg-surface z-10">
          <div>
            <h2 className="text-base font-extrabold text-ink">
              {existingVisit ? 'تعديل زيارة ميدانية' : 'تسجيل زيارة ميدانية جديدة'}
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              توثيق كامل تفاصيل الزيارة والكميات المتوقعة والنتائج — بدون أي أسعار منشورة
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 text-ink-secondary hover:text-ink cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-md bg-status-danger-bg border border-status-danger-border text-status-danger-text">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-ink mb-1">العميل / الشركة *</label>
              <select
                value={customerId}
                onChange={(e) => handleCustomerChange(e.target.value)}
                disabled={Boolean(existingVisit)}
                required
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              >
                {accessibleCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName} — {c.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">اسم الشخص المقابل *</label>
              <input
                type="text"
                value={contactPersonName}
                onChange={(e) => setContactPersonName(e.target.value)}
                required
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-ink mb-1">عنوان الزيارة *</label>
              <input
                type="text"
                value={visitAddress}
                onChange={(e) => setVisitAddress(e.target.value)}
                required
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              />
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">تاريخ الزيارة *</label>
              <input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                required
                className="w-full h-10 px-3 font-mono bg-surface border border-hairline rounded-md"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-ink mb-1">وقت البداية</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full h-10 px-2.5 font-mono bg-surface border border-hairline rounded-md"
                />
              </div>
              <div>
                <label className="block font-bold text-ink mb-1">وقت النهاية</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full h-10 px-2.5 font-mono bg-surface border border-hairline rounded-md"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-ink mb-1">هدف الزيارة *</label>
              <input
                type="text"
                value={visitGoal}
                onChange={(e) => setVisitGoal(e.target.value)}
                required
                placeholder="مثال: معاينة الموقع، تقديم عينات الطوب الآلي، مراجعة الكميات..."
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-ink mb-1.5">
                المنتجات التي تمت مناقشتها
              </label>
              <div className="flex flex-wrap gap-2">
                {db.products.map((prod) => {
                  const selected = discussedProductIds.includes(prod.id);
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => toggleProduct(prod.id)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        selected
                          ? 'bg-brand border-brand text-white'
                          : 'bg-elevated border-hairline text-ink-secondary'
                      }`}
                    >
                      {prod.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">الكمية المتوقعة</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  value={expectedQuantity}
                  onChange={(e) => setExpectedQuantity(e.target.value)}
                  className="w-full h-10 px-3 font-mono bg-surface border border-hairline rounded-md"
                />
                <input
                  type="text"
                  value={expectedUnit}
                  onChange={(e) => setExpectedUnit(e.target.value)}
                  placeholder="ألف طوبة / م²"
                  className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">حجم الفرصة التجارية (بدون سعر)</label>
              <select
                value={opportunityScale}
                onChange={(e) =>
                  setOpportunityScale(e.target.value as FieldVisit['opportunityScale'])
                }
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              >
                <option value="strategic">استراتيجية (كبيرة جداً)</option>
                <option value="large">كبيرة</option>
                <option value="medium">متوسطة</option>
                <option value="small">محدودة</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">نتيجة الزيارة *</label>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as FieldVisitOutcome)}
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              >
                {ALL_OUTCOMES.map((out) => (
                  <option key={out} value={out}>
                    {VISIT_OUTCOME_META[out].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">حالة الزيارة</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as FieldVisit['status'])}
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              >
                <option value="completed">مكتملة</option>
                <option value="scheduled">مجدولة</option>
                <option value="cancelled">ملغاة</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">المنافسون الموجودون</label>
              <input
                type="text"
                value={competitorsPresent}
                onChange={(e) => setCompetitorsPresent(e.target.value)}
                placeholder="أسماء المنافسين أو الموردين الحاليين إن وجدوا"
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              />
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">اعتراضات العميل</label>
              <input
                type="text"
                value={clientObjections}
                onChange={(e) => setClientObjections(e.target.value)}
                placeholder="مواعيد التوريد، العينات، شروط النقل..."
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              />
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">الخطوة القادمة *</label>
              <input
                type="text"
                value={nextStep}
                onChange={(e) => setNextStep(e.target.value)}
                required
                placeholder="مثال: تسليم عينات، فتح طلب عرض سعر، زيارة ثانية..."
                className="w-full h-10 px-3 bg-surface border border-hairline rounded-md"
              />
            </div>

            <div>
              <label className="block font-bold text-ink mb-1">تاريخ المتابعة القادمة</label>
              <input
                type="date"
                value={nextFollowUpDate}
                onChange={(e) => setNextFollowUpDate(e.target.value)}
                className="w-full h-10 px-3 font-mono bg-surface border border-hairline rounded-md"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-ink mb-1">ملاحظات المندوب</label>
              <textarea
                rows={3}
                value={repNotes}
                onChange={(e) => setRepNotes(e.target.value)}
                placeholder="تفاصيل الموقع، جاهزية التشوين، تقييم التفاعل..."
                className="w-full p-3 bg-surface border border-hairline rounded-md"
              />
            </div>

            {/* Strictly Optional Location Recording */}
            <div className="sm:col-span-2 p-3.5 rounded-md bg-elevated border border-hairline space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-ink">
                    تسجيل موقع الزيارة (اختياري تماماً — غير مفروض)
                  </div>
                  <div className="text-[11px] text-ink-secondary">
                    يمكنك كتابة معلم جغرافي يدوياً أو التقاط الإحداثيات بموافقتك فقط، أو ترك الحقل فارغاً.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOptionalBrowserLocation}
                  className="h-8 px-3 rounded-lg bg-surface hover:bg-brand-soft border border-hairline text-brand font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>التقاط الموقع اختيارياً</span>
                </button>
              </div>
              <input
                type="text"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="وصف معلم الموقع اختيارياً (مثال: بوابة الكمبوند الشمالية — الشيخ زايد)"
                className="w-full h-9 px-3 bg-surface border border-hairline rounded-lg"
              />
              {geoStatus && <div className="text-[11px] text-status-ok-text">{geoStatus}</div>}
            </div>
          </div>

          <div className="pt-3 border-t border-hairline flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-md border border-hairline text-xs font-bold text-ink-secondary cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-md bg-brand hover:bg-brand-hover text-white text-xs font-bold cursor-pointer"
            >
              {existingVisit ? 'حفظ التعديلات' : 'تسجيل الزيارة الميدانية'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
