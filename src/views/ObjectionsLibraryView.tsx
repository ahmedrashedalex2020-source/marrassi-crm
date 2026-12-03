import React, { useMemo, useState } from 'react';
import {
  ShieldQuestion,
  Sparkles,
  Plus,
  Search,
  CheckCircle2,
  Edit3,
  Copy,
  ChevronDown,
  ChevronUp,
  Trophy,
  X,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { CustomerType, ObjectionCategory } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import {
  ALL_OBJECTION_CATEGORIES,
  EnrichedObjection,
  OBJECTION_CATEGORY_LABELS,
  objectionsService,
} from '../services/objectionsService';
import { CUSTOMER_TYPE_LABELS, formatEgyptDate } from '../utils/formatters';

type LibraryTab = 'objections' | 'best_practices';

export function ObjectionsLibraryView() {
  const { currentUser } = useAuth();
  const { db, setDb, notify, openCustomerProfile } = useCRM();

  const canApprove =
    currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'SALES_MANAGER';

  const [activeTab, setActiveTab] = useState<LibraryTab>('objections');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ObjectionCategory | 'all'>('all');
  const [approvalFilter, setApprovalFilter] = useState<'all' | 'approved' | 'pending_review'>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  // Edit / Create Objection Modal
  const [objModalOpen, setObjModalOpen] = useState(false);
  const [objForm, setObjForm] = useState<{
    id?: string;
    category: ObjectionCategory;
    title: string;
    bestResponse: string;
    questionsText: string;
    relatedProductIds: string[];
    topSegments: CustomerType[];
    approveNow: boolean;
  }>({
    category: 'price_high',
    title: '',
    bestResponse: '',
    questionsText: '',
    relatedProductIds: ['PRD-01'],
    topSegments: ['contractor'],
    approveNow: true,
  });

  // Add Best Practice Modal
  const [bpModalOpen, setBpModalOpen] = useState(false);
  const [bpForm, setBpForm] = useState<{
    title: string;
    objectionCategory: ObjectionCategory;
    customerType: CustomerType;
    productIds: string[];
    situation: string;
    winningAction: string;
    outcome: string;
  }>({
    title: '',
    objectionCategory: 'price_high',
    customerType: 'contractor',
    productIds: ['PRD-01'],
    situation: '',
    winningAction: '',
    outcome: 'تم حسم التعاقد وتسليم العميل إلى Odoo.',
  });

  const enrichedObjections = useMemo(
    () => objectionsService.computeObjectionsWithLiveStats(db),
    [db]
  );

  if (!currentUser) return null;

  const filteredObjections = enrichedObjections.filter((o) => {
    if (categoryFilter !== 'all' && o.category !== categoryFilter) return false;
    if (approvalFilter !== 'all' && o.approvalStatus !== approvalFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        o.title.toLowerCase().includes(q) ||
        o.bestResponse.toLowerCase().includes(q) ||
        OBJECTION_CATEGORY_LABELS[o.category].toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pendingCount = enrichedObjections.filter((o) => o.approvalStatus === 'pending_review').length;
  const productMap = new Map(db.products.map((p) => [p.id, p.name]));

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExtractViaGemini = async () => {
    setExtracting(true);
    setExtractError(null);
    const res = await objectionsService.extractObjectionsViaGemini(db, currentUser);
    setExtracting(false);

    if (!res.ok || !res.db) {
      setExtractError(res.error ?? 'تعذر استخراج الاعتراضات عبر Gemini.');
      notify(res.error ?? 'تعذر استخراج الاعتراضات عبر Gemini.', 'error');
      return;
    }

    setDb(res.db);
    if ((res.addedCount ?? 0) > 0) {
      setApprovalFilter('pending_review');
      notify(`تم استخراج ${res.addedCount} اعتراض جديد من ملاحظات المندوبين بانتظار المراجعة والاعتماد.`);
    } else {
      notify('لم يتم العثور على اعتراضات جديدة غير مسجلة بالفعل في المكتبة.', 'info');
    }
  };

  const openCreateObj = () => {
    setObjForm({
      id: undefined,
      category: 'price_high',
      title: '',
      bestResponse: '',
      questionsText: '',
      relatedProductIds: ['PRD-01'],
      topSegments: ['contractor'],
      approveNow: canApprove,
    });
    setObjModalOpen(true);
  };

  const openEditObj = (o: EnrichedObjection) => {
    setObjForm({
      id: o.id,
      category: o.category,
      title: o.title,
      bestResponse: o.bestResponse,
      questionsText: o.discoveryQuestions.join('\n'),
      relatedProductIds: o.relatedProductIds,
      topSegments: o.topSegments,
      approveNow: o.approvalStatus === 'approved',
    });
    setObjModalOpen(true);
  };

  const handleSaveObjection = (e: React.FormEvent) => {
    e.preventDefault();
    const res = objectionsService.saveObjection(
      {
        id: objForm.id,
        category: objForm.category,
        title: objForm.title,
        bestResponse: objForm.bestResponse,
        discoveryQuestions: objForm.questionsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        relatedProductIds: objForm.relatedProductIds,
        topSegments: objForm.topSegments,
        approveNow: objForm.approveNow,
      },
      currentUser
    );
    if (!res.ok || !res.db) {
      notify(res.error ?? 'تعذر حفظ الاعتراض.', 'error');
      return;
    }
    setDb(res.db);
    setObjModalOpen(false);
    notify('تم حفظ الاعتراض والرد المقترح بنجاح.');
  };

  const handleApprove = (id: string) => {
    const res = objectionsService.approveObjection(id, currentUser);
    if (!res.ok || !res.db) {
      notify(res.error ?? 'تعذر اعتماد الرد.', 'error');
      return;
    }
    setDb(res.db);
    notify('تم اعتماد الرد في مكتبة الاعتراضات.');
  };

  const handleSaveBestPractice = (e: React.FormEvent) => {
    e.preventDefault();
    const res = objectionsService.addBestPractice(bpForm, currentUser);
    if (!res.ok || !res.db) {
      notify(res.error ?? 'تعذر حفظ التجربة الناجحة.', 'error');
      return;
    }
    setDb(res.db);
    setBpModalOpen(false);
    setBpForm({
      title: '',
      objectionCategory: 'price_high',
      customerType: 'contractor',
      productIds: ['PRD-01'],
      situation: '',
      winningAction: '',
      outcome: 'تم حسم التعاقد وتسليم العميل إلى Odoo.',
    });
    notify('تمت إضافة التجربة الناجحة إلى مكتبة Best Practices.');
  };

  const handleCopyResponse = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('تم نسخ الرد المقترح.');
    } catch {
      notify('تعذر النسخ التلقائي.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-ink flex items-center gap-2">
            <ShieldQuestion className="w-5 h-5 text-brand" />
            <span>مكتبة الاعتراضات والتجارب الناجحة</span>
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            قاعدة معرفة عملية لاعتراضات عملاء المنتجات الأسمنتية مع ردود معتمدة وأسئلة استكشاف بدون نشر أسعار
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'objections' && (
            <>
              <button
                type="button"
                disabled={extracting}
                onClick={() => void handleExtractViaGemini()}
                className="h-9 px-3 bg-surface hover:bg-hover text-ink border border-hairline text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {extracting ? (
                  <Loader2 className="w-3.5 h-3.5 text-brand animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-brand" />
                )}
                <span>استخراج اعتراضات (Gemini)</span>
              </button>
              <button
                type="button"
                onClick={openCreateObj}
                className="h-9 px-3.5 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة اعتراض</span>
              </button>
            </>
          )}

          {activeTab === 'best_practices' && (
            <button
              type="button"
              onClick={() => setBpModalOpen(true)}
              className="h-9 px-3.5 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة تجربة ناجحة</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-surface p-1.5 rounded-md border border-hairline">
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('objections')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'objections'
                ? 'bg-brand text-white'
                : 'text-ink-secondary hover:bg-hover'
            }`}
          >
            <ShieldQuestion className="w-3.5 h-3.5" />
            <span>مكتبة الاعتراضات ({enrichedObjections.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('best_practices')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'best_practices'
                ? 'bg-brand text-white'
                : 'text-ink-secondary hover:bg-hover'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>التجارب الناجحة — Best Practices ({db.salesBestPractices.length})</span>
          </button>
        </div>

        {pendingCount > 0 && activeTab === 'objections' && (
          <span className="text-[11px] font-semibold text-status-warn-text px-2">
            {pendingCount} اعتراض بانتظار اعتماد الإدارة
          </span>
        )}
      </div>

      {extractError && (
        <div className="p-3 rounded-lg bg-status-danger-bg border border-status-danger-border text-xs text-status-danger-text flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-status-danger-text" />
          <span>{extractError}</span>
        </div>
      )}

      {/* TAB 1: Objections List */}
      {activeTab === 'objections' && (
        <div className="space-y-3.5">
          {/* Calm Filter Row */}
          <div className="bg-surface rounded-md border border-hairline p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث في الاعتراضات أو الردود..."
                className="w-full h-9 pr-8 pl-3 text-xs bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as ObjectionCategory | 'all')}
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
            >
              <option value="all">كل التصنيفات (10 تصنيفات)</option>
              {ALL_OBJECTION_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {OBJECTION_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            <select
              value={approvalFilter}
              onChange={(e) =>
                setApprovalFilter(e.target.value as 'all' | 'approved' | 'pending_review')
              }
              className="h-9 px-3 text-xs bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
            >
              <option value="all">كل حالات الاعتماد</option>
              <option value="approved">معتمد من الإدارة</option>
              <option value="pending_review">بانتظار الاعتماد</option>
            </select>
          </div>

          {/* Cards */}
          <div className="space-y-3">
            {filteredObjections.map((obj) => {
              const isOpen = Boolean(expandedIds[obj.id]);
              return (
                <article
                  key={obj.id}
                  className="bg-surface rounded-md border border-hairline p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-hairline">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <h2 className="text-sm font-bold text-ink">{obj.title}</h2>
                        <span className="text-[11px] text-ink-secondary">
                          · {OBJECTION_CATEGORY_LABELS[obj.category]}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            obj.approvalStatus === 'approved'
                              ? 'text-status-ok-text'
                              : 'text-status-warn-text'
                          }`}
                        >
                          · {obj.approvalStatus === 'approved' ? 'معتمد من الإدارة' : 'بانتظار الاعتماد'}
                        </span>
                        {obj.source === 'gemini_extracted' && (
                          <span className="text-[11px] text-brand">· مستخرج بـ Gemini</span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink-secondary font-mono tabular-nums mt-1">
                        مرات الظهور: <strong className="text-ink">{obj.liveOccurrencesCount}</strong> ·
                        التحول لخسارة:{' '}
                        <strong
                          className={
                            obj.lossConversionRate >= 35 ? 'text-status-danger-text' : 'text-ink-secondary'
                          }
                        >
                          {obj.lossConversionRate}%
                        </strong>{' '}
                        · الشرائح: {obj.topSegmentLabels.join('، ') || '—'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyResponse(obj.bestResponse)}
                        className="h-7 px-2.5 text-[11px] font-semibold text-ink-secondary hover:text-brand border border-hairline rounded-md inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>نسخ الرد</span>
                      </button>

                      {canApprove && obj.approvalStatus === 'pending_review' && (
                        <button
                          type="button"
                          onClick={() => handleApprove(obj.id)}
                          className="h-7 px-2.5 text-[11px] font-bold bg-[#16A34A] hover:bg-[#15803D] text-white rounded-md inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>اعتماد</span>
                        </button>
                      )}

                      {canApprove && (
                        <button
                          type="button"
                          onClick={() => openEditObj(obj)}
                          className="h-7 px-2.5 text-[11px] font-semibold text-brand hover:bg-brand-soft border border-brand-border rounded-md inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>تعديل</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Best Response */}
                  <div className="p-3 rounded-lg bg-elevated border border-hairline space-y-1">
                    <div className="text-[11px] font-bold text-ink">أفضل رد مقترح:</div>
                    <p className="text-xs text-ink-secondary leading-relaxed">{obj.bestResponse}</p>
                  </div>

                  {/* Expandable Details */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleExpand(obj.id)}
                      className="text-xs font-semibold text-ink-secondary hover:text-brand inline-flex items-center gap-1 cursor-pointer"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isOpen
                          ? 'إخفاء الأسئلة والمنتجات المرتبطة'
                          : `عرض المزيد (${obj.discoveryQuestions.length} أسئلة للمندوب والمنتجات المرتبطة)`}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="mt-3 pt-3 border-t border-hairline space-y-2.5 text-xs">
                        {obj.discoveryQuestions.length > 0 && (
                          <div>
                            <div className="font-bold text-ink mb-1">
                              الأسئلة التي يجب على المندوب طرحها:
                            </div>
                            <ul className="list-disc pr-4 space-y-1 text-ink-secondary">
                              {obj.discoveryQuestions.map((q, i) => (
                                <li key={i}>{q}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div className="text-[11px] text-ink-secondary">
                          المنتجات المرتبطة:{' '}
                          <strong className="text-ink">
                            {obj.relatedProductNames.join(' · ') || 'كل المنتجات'}
                          </strong>
                          {obj.approvedByName && (
                            <span> · اعتُمِد بواسطة {obj.approvedByName}</span>
                          )}
                        </div>
                        {obj.evidenceSnippet && (
                          <div className="text-[11px] text-ink-secondary bg-brand-soft border border-brand-border rounded-lg px-2.5 py-1.5">
                            <strong>من ملاحظات المندوبين:</strong> {obj.evidenceSnippet}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}

            {filteredObjections.length === 0 && (
              <div className="bg-surface rounded-md border border-hairline p-8 text-center text-xs text-ink-secondary">
                لا توجد اعتراضات مطابقة لمعايير البحث الحالية.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Best Practices Library */}
      {activeTab === 'best_practices' && (
        <div className="space-y-3">
          {db.salesBestPractices.map((bp) => (
            <article
              key={bp.id}
              className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-hairline">
                <div>
                  <h2 className="text-sm font-bold text-ink">{bp.title}</h2>
                  <div className="text-[11px] text-ink-secondary mt-0.5">
                    {OBJECTION_CATEGORY_LABELS[bp.objectionCategory]} ·{' '}
                    {CUSTOMER_TYPE_LABELS[bp.customerType]} · المندوب: {bp.repName} ·{' '}
                    {formatEgyptDate(bp.createdAt)}
                  </div>
                </div>
                {bp.customerId && (
                  <button
                    type="button"
                    onClick={() => openCustomerProfile(bp.customerId!)}
                    className="text-[11px] font-bold text-brand hover:underline cursor-pointer"
                  >
                    عرض ملف العميل
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-elevated border border-hairline">
                  <div className="text-[11px] font-bold text-ink-secondary mb-1">الموقف</div>
                  <p className="text-ink-secondary leading-relaxed">{bp.situation}</p>
                </div>
                <div className="p-3 rounded-lg bg-brand-soft border border-brand-border">
                  <div className="text-[11px] font-bold text-brand mb-1">الإجراء الناجح</div>
                  <p className="text-ink leading-relaxed">{bp.winningAction}</p>
                </div>
                <div className="p-3 rounded-lg bg-status-ok-bg border border-status-ok-border">
                  <div className="text-[11px] font-bold text-status-ok-text mb-1">النتيجة</div>
                  <p className="text-status-ok-text leading-relaxed">{bp.outcome}</p>
                </div>
              </div>

              {bp.productIds.length > 0 && (
                <div className="text-[11px] text-ink-secondary">
                  المنتجات: {bp.productIds.map((id) => productMap.get(id) ?? id).join(' · ')}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Objection Modal */}
      {objModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-surface rounded-md border border-hairline w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h3 className="text-sm font-bold text-ink">
                {objForm.id ? 'تعديل الاعتراض والرد المعتمد' : 'إضافة اعتراض جديد للمكتبة'}
              </h3>
              <button
                type="button"
                onClick={() => setObjModalOpen(false)}
                className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveObjection} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    التصنيف
                  </label>
                  <select
                    value={objForm.category}
                    onChange={(e) =>
                      setObjForm((p) => ({ ...p, category: e.target.value as ObjectionCategory }))
                    }
                    className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg"
                  >
                    {ALL_OBJECTION_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {OBJECTION_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    اسم الاعتراض
                  </label>
                  <input
                    type="text"
                    required
                    value={objForm.title}
                    onChange={(e) => setObjForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="مثال: تكلفة النقل مرتفعة للموقع"
                    className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                  أفضل رد مقترح (بدون أسعار أو خصومات غير معتمدة)
                </label>
                <textarea
                  rows={4}
                  required
                  value={objForm.bestResponse}
                  onChange={(e) => setObjForm((p) => ({ ...p, bestResponse: e.target.value }))}
                  className="w-full p-2.5 bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                  الأسئلة التي يطرحها المندوب (سؤال واحد في كل سطر)
                </label>
                <textarea
                  rows={3}
                  value={objForm.questionsText}
                  onChange={(e) => setObjForm((p) => ({ ...p, questionsText: e.target.value }))}
                  placeholder="هل المقارنة شاملة النقل؟"
                  className="w-full p-2.5 bg-elevated border border-hairline rounded-lg focus:border-brand focus:bg-elevated focus:outline-none"
                />
              </div>

              {canApprove && (
                <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={objForm.approveNow}
                    onChange={(e) => setObjForm((p) => ({ ...p, approveNow: e.target.checked }))}
                  />
                  <span>اعتماد الرد رسمياً فوراً للفريق</span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-hairline">
                <button
                  type="button"
                  onClick={() => setObjModalOpen(false)}
                  className="h-9 px-3.5 text-ink-secondary hover:bg-hover rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 bg-brand hover:bg-brand-hover text-white font-bold rounded-lg cursor-pointer"
                >
                  حفظ الاعتراض
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Best Practice Modal */}
      {bpModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-surface rounded-md border border-hairline w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h3 className="text-sm font-bold text-ink">
                توثيق تجربة ناجحة جديدة (Best Practice)
              </h3>
              <button
                type="button"
                onClick={() => setBpModalOpen(false)}
                className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBestPractice} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                  عنوان التجربة الناجحة
                </label>
                <input
                  type="text"
                  required
                  value={bpForm.title}
                  onChange={(e) => setBpForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="مثال: إقناع مقاول بتوريد عينات انترلوك وحسم التعاقد"
                  className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    تصنيف الاعتراض
                  </label>
                  <select
                    value={bpForm.objectionCategory}
                    onChange={(e) =>
                      setBpForm((p) => ({
                        ...p,
                        objectionCategory: e.target.value as ObjectionCategory,
                      }))
                    }
                    className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg"
                  >
                    {ALL_OBJECTION_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {OBJECTION_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    شريحة العميل
                  </label>
                  <select
                    value={bpForm.customerType}
                    onChange={(e) =>
                      setBpForm((p) => ({ ...p, customerType: e.target.value as CustomerType }))
                    }
                    className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg"
                  >
                    {(Object.keys(CUSTOMER_TYPE_LABELS) as CustomerType[]).map((t) => (
                      <option key={t} value={t}>
                        {CUSTOMER_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                  الموقف الذي واجهه المندوب
                </label>
                <textarea
                  rows={2}
                  required
                  value={bpForm.situation}
                  onChange={(e) => setBpForm((p) => ({ ...p, situation: e.target.value }))}
                  className="w-full p-2.5 bg-elevated border border-hairline rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                  ما الذي فعله المندوب بنجاح؟ (بدون أسعار)
                </label>
                <textarea
                  rows={3}
                  required
                  value={bpForm.winningAction}
                  onChange={(e) => setBpForm((p) => ({ ...p, winningAction: e.target.value }))}
                  className="w-full p-2.5 bg-elevated border border-hairline rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                  النتيجة النهائية
                </label>
                <input
                  type="text"
                  value={bpForm.outcome}
                  onChange={(e) => setBpForm((p) => ({ ...p, outcome: e.target.value }))}
                  className="w-full h-9 px-2.5 bg-elevated border border-hairline rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-hairline">
                <button
                  type="button"
                  onClick={() => setBpModalOpen(false)}
                  className="h-9 px-3.5 text-ink-secondary hover:bg-hover rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 bg-brand hover:bg-brand-hover text-white font-bold rounded-lg cursor-pointer"
                >
                  حفظ التجربة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
