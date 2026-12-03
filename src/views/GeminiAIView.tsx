import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  RefreshCw,
  AlertCircle,
  TrendingUp,
  Users,
  Layers,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowUpLeft,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { geminiService } from '../services/geminiService';
import { formatEgyptDateTime } from '../utils/formatters';

interface GeminiAIViewProps {
  onOpenCustomer: (customerId: string) => void;
}

export function GeminiAIView({ onOpenCustomer }: GeminiAIViewProps) {
  const { currentUser } = useAuth();
  const { db, notify } = useCRM();

  const [activeTab, setActiveTab] = useState<'acceptance' | 'reps' | 'segments'>('acceptance');
  const [refreshTick, setRefreshTick] = useState(0);

  const report = useMemo(() => {
    if (!currentUser) return null;
    // refreshTick triggers manual recomputation with fresh timestamp
    void refreshTick;
    return geminiService.runFullAnalysisReport(db, currentUser);
  }, [db, currentUser, refreshTick]);

  if (!currentUser || !report) return null;

  const handleRegenerate = () => {
    setRefreshTick((t) => t + 1);
    notify('تمت إعادة توليد تقرير تحليل المبيعات المحلي (DEMO) وفق أحدث بيانات النظام.', 'info');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-md bg-brand-soft text-brand flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-ink">
                تحليل المبيعات الذكي — Gemini AI
              </h1>
              <p className="text-xs text-ink-secondary">
                آخر توليد للتحليل: <span className="font-mono">{formatEgyptDateTime(report.generatedAt)}</span>
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRegenerate}
          className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md inline-flex items-center gap-2 cursor-pointer shadow-xs self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          <span>إعادة توليد التحليل الآن</span>
        </button>
      </div>

      {/* Honest Architectural & DEMO Disclaimer Banner */}
      <div className="rounded-lg bg-status-warn-bg border border-status-warn-border p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-status-warn-text shrink-0 mt-0.5" />
        <div className="text-xs text-status-warn-text leading-relaxed">
          <div className="font-bold text-status-warn-text mb-0.5">
            وضع التحليل التجريبي المحلي (DEMO — غير متصل بـ Gemini Live API)
          </div>
          {report.disclaimer}
        </div>
      </div>

      {/* Sample Size Bar */}
      <section className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
        {[
          { label: 'العملاء في العينة', val: report.sampleCounts.customers },
          { label: 'طلبات عروض الأسعار', val: report.sampleCounts.quotes },
          { label: 'تم تسليمها إلى Odoo', val: report.sampleCounts.orders },
          { label: 'الفرص الخاسرة', val: report.sampleCounts.lostDeals },
          { label: 'الأنشطة والملاحظات', val: report.sampleCounts.activities },
        ].map((item) => (
          <div key={item.label} className="p-2.5 rounded-md bg-elevated">
            <div className="text-[11px] text-ink-secondary">{item.label}</div>
            <div className="text-lg font-extrabold font-mono text-ink mt-0.5">{item.val}</div>
          </div>
        ))}
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 bg-surface p-2 rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
        {[
          { id: 'acceptance', label: 'تحليل القبول والرفض وعوامل الفوز', icon: TrendingUp },
          { id: 'reps', label: 'توصيات أداء المندوبين', icon: Users },
          { id: 'segments', label: 'استراتيجيات التعامل مع شرائح العملاء', icon: Layers },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-4 py-2 rounded-md text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                active
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-ink-secondary hover:bg-hover hover:text-ink'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Acceptance & Rejection */}
      {activeTab === 'acceptance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5 space-y-4">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <XCircle className="w-4 h-4 text-status-danger-text" />
              <span>أكثر أسباب رفض العروض وخسارة الفرص</span>
            </h2>
            <ul className="space-y-2.5 text-xs text-ink-secondary">
              {report.acceptanceAndRejection.topQuoteRejectionReasons.map((reason, idx) => (
                <li
                  key={idx}
                  className="p-3 rounded-md bg-status-danger-bg border border-status-danger-border text-status-danger-text font-medium"
                >
                  {reason}
                </li>
              ))}
            </ul>

            <h3 className="text-sm font-bold text-ink pt-2 flex items-center gap-2">
              <Clock className="w-4 h-4 text-status-warn-text" />
              <span>مشاكل المتابعة المتكررة</span>
            </h3>
            <ul className="space-y-2 text-xs text-ink-secondary">
              {report.acceptanceAndRejection.recurringFollowUpIssues.map((issue, idx) => (
                <li
                  key={idx}
                  className="p-3 rounded-md bg-status-warn-bg border border-status-warn-border text-status-warn-text"
                >
                  {issue}
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5 space-y-4">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-status-ok-text" />
              <span>أبرز عوامل الفوز بالصفقات في مراسي بلس</span>
            </h2>
            <ul className="space-y-2.5 text-xs">
              {report.acceptanceAndRejection.winningFactors.map((factor, idx) => (
                <li
                  key={idx}
                  className="p-3 rounded-md bg-status-ok-bg border border-status-ok-border text-status-ok-text font-medium"
                >
                  {factor}
                </li>
              ))}
            </ul>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="p-3.5 rounded-md bg-elevated border border-hairline">
                <div className="text-xs font-bold text-ink mb-2">أكثر المنتجات طلباً</div>
                <div className="space-y-1.5">
                  {report.acceptanceAndRejection.topDemandedProducts.map((p) => (
                    <div key={p.productName} className="flex justify-between text-xs">
                      <span className="text-ink-secondary truncate">{p.productName}</span>
                      <span className="font-mono font-bold text-brand">{p.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-md bg-elevated border border-hairline">
                <div className="text-xs font-bold text-ink mb-2">أكثر الشرائح تحويلاً</div>
                <div className="space-y-1.5">
                  {report.acceptanceAndRejection.highestConvertingSegments.slice(0, 4).map((seg) => (
                    <div key={seg.segmentLabel} className="flex justify-between text-xs">
                      <span className="text-ink-secondary truncate">{seg.segmentLabel}</span>
                      <span className="font-mono font-bold text-status-ok-text">
                        {seg.rate !== null ? `${seg.rate}%` : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Rep Coaching Insights */}
      {activeTab === 'reps' && (
        <div className="space-y-4">
          {report.repInsights.map((rep) => (
            <section
              key={rep.repId}
              className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-hairline">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-brand-soft text-brand font-bold text-sm flex items-center justify-center">
                    {rep.repName.slice(0, 2)}
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-ink">{rep.repName}</h2>
                    <p className="text-xs text-ink-secondary">توصيات إدارية مبنية على بيانات المندوب المسجلة</p>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-md bg-brand-soft border border-brand-border text-xs font-semibold text-ink leading-relaxed">
                <strong>التوصية التنفيذية: </strong>
                {rep.actionableAdvice}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-3.5 rounded-md bg-status-ok-bg border border-status-ok-border space-y-1.5">
                  <div className="font-bold text-status-ok-text">نقاط القوة</div>
                  {rep.strengths.map((s, i) => (
                    <div key={i} className="text-status-ok-text">• {s}</div>
                  ))}
                </div>
                <div className="p-3.5 rounded-md bg-status-warn-bg border border-status-warn-border space-y-1.5">
                  <div className="font-bold text-status-warn-text">نقاط تحتاج تحسين</div>
                  {rep.weaknesses.map((w, i) => (
                    <div key={i} className="text-status-warn-text">• {w}</div>
                  ))}
                </div>
                <div className="p-3.5 rounded-md bg-status-danger-bg border border-status-danger-border space-y-1.5">
                  <div className="font-bold text-status-danger-text">مشاكل متكررة وفرص</div>
                  {[...rep.recurringIssues, ...rep.conversionOpportunities].map((item, i) => (
                    <div key={i} className="text-status-danger-text">• {item}</div>
                  ))}
                </div>
              </div>

              {rep.customersNeedingFollowUp.length > 0 && (
                <div>
                  <div className="text-xs font-bold text-ink mb-2">
                    عملاء يحتاجون متابعة عاجلة مع {rep.repName}:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {rep.customersNeedingFollowUp.map((c) => (
                      <button
                        key={c.customerId}
                        type="button"
                        onClick={() => onOpenCustomer(c.customerId)}
                        className="px-3 py-2 rounded-md bg-elevated hover:bg-brand-soft border border-hairline hover:border-hairline-strong text-xs text-right inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <div>
                          <div className="font-bold text-ink">{c.customerName}</div>
                          <div className="text-[11px] text-status-danger-text">{c.reason}</div>
                        </div>
                        <ArrowUpLeft className="w-3.5 h-3.5 text-brand" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* TAB 3: Segment Strategies */}
      {activeTab === 'segments' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {report.segmentInsights.map((seg) => (
            <section
              key={seg.segment}
              className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-ink">{seg.segmentLabel}</h2>
                <span className="text-xs font-mono font-bold text-brand bg-brand-soft px-2.5 py-1 rounded-lg">
                  العينة: {seg.sampleSize} عميل
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-md bg-elevated">
                  <div className="text-[11px] font-semibold text-ink-secondary">أكثر المنتجات طلباً</div>
                  <div className="font-bold text-ink mt-0.5">{seg.topProducts.join('، ')}</div>
                </div>
                <div className="p-3 rounded-md bg-elevated">
                  <div className="text-[11px] font-semibold text-ink-secondary">سرعة اتخاذ القرار</div>
                  <div className="font-medium text-ink mt-0.5">{seg.decisionCycle}</div>
                </div>
                <div className="p-3 rounded-md bg-elevated">
                  <div className="text-[11px] font-semibold text-ink-secondary">أفضل نوع متابعة</div>
                  <div className="font-medium text-ink mt-0.5">{seg.bestFollowUpType}</div>
                </div>
                <div className="p-3 rounded-md bg-elevated">
                  <div className="text-[11px] font-semibold text-ink-secondary">أفضل توقيت للتواصل</div>
                  <div className="font-medium text-ink mt-0.5">{seg.bestContactTiming}</div>
                </div>
              </div>

              <div className="p-3 rounded-md bg-status-danger-bg text-xs text-status-danger-text">
                <strong>الاعتراضات الشائعة: </strong>
                {seg.commonObjections.join(' · ')}
              </div>

              <div className="p-3 rounded-md bg-brand-soft text-xs text-ink">
                <strong>الأسلوب المقترح: </strong>
                {seg.recommendedApproach}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Footer Transparency Note */}
      <div className="flex items-center gap-2 text-[11px] text-ink-secondary px-1">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>
          يتم احترام سياسة التسعير الخاصة بشركة مراسي بلس في جميع التوصيات: لا يتم توليد أو افتراض أي أسعار ثابتة أو مواعيد توريد غير مسجلة.
        </span>
      </div>
    </div>
  );
}
