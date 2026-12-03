import React, { useMemo, useState } from 'react';
import {
  Award,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  X,
} from 'lucide-react';
import { PerformanceScoreWeights } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import {
  DEFAULT_PERFORMANCE_WEIGHTS,
  PERFORMANCE_TIER_META,
  PERFORMANCE_WEIGHT_META,
  performanceService,
  RepPerformanceEvaluation,
} from '../services/performanceService';
import { salesTargetService } from '../services/salesTargetService';
import { formatPercent } from '../utils/formatters';

function RepEvaluationCard({
  ev,
  rank,
}: {
  ev: RepPerformanceEvaluation;
  rank: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const tierMeta = PERFORMANCE_TIER_META[ev.tier];

  return (
    <section className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-3.5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-hairline">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-brand-soft text-brand font-mono font-extrabold text-xs flex items-center justify-center shrink-0">
            #{rank}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm font-bold text-ink">{ev.rep.fullName}</h2>
              <span className="text-[11px] text-ink-secondary">· {ev.teamName}</span>
              <span className="text-[11px] text-ink-secondary font-mono tabular-nums">
                · {ev.tenureDays} يوم عمل
              </span>
            </div>
            <div className="text-[11px] mt-0.5">
              <span className={`font-bold ${tierMeta.textColor}`}>
                {ev.tierLabel} ({ev.tierEnglishLabel})
              </span>
              <span className="text-ink-muted"> · </span>
              <span
                className={
                  ev.hasSufficientSample
                    ? 'text-ink-secondary'
                    : 'text-status-warn-text font-semibold'
                }
              >
                {ev.sampleStatusLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
          <div className="w-28 hidden md:block">
            <div className="h-2 bg-hover rounded-full overflow-hidden">
              <div
                style={{ width: `${ev.totalScore}%` }}
                className={`h-full rounded-full ${tierMeta.barColor}`}
              />
            </div>
          </div>
          <div className="text-left">
            <div className={`text-xl font-extrabold font-mono tabular-nums leading-none ${tierMeta.textColor}`}>
              {ev.totalScore}
              <span className="text-xs text-ink-muted font-semibold"> / 100</span>
            </div>
            <div className="text-[10px] text-ink-secondary mt-0.5">نقاط الأداء</div>
          </div>
        </div>
      </div>

      {/* Fairness Guardrail Banner when sample/tenure is below threshold */}
      {!ev.hasSufficientSample && (
        <div className="px-3 py-2 rounded-lg bg-status-warn-bg border border-status-warn-border text-[11px] text-status-warn-text flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-status-warn-text" />
          <span>{ev.fairnessNotice}</span>
        </div>
      )}

      {/* Calm 6-Metric Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-right">
        {[
          { label: 'عملاء مسندون', value: `${ev.assignedLeadsCount}` },
          { label: 'تم التواصل', value: `${ev.contactedLeadsCount}` },
          { label: 'طلبات عروض', value: `${ev.quoteRequestsCount}` },
          {
            label: 'تعاقدات Odoo',
            value: `${ev.handedToOdooCount}`,
            accent: 'text-status-ok-text',
          },
          {
            label: 'معدل التحويل',
            value: formatPercent(ev.conversionRate),
            accent: 'text-brand',
          },
          {
            label: 'أول استجابة',
            value:
              ev.avgFirstResponseHours !== null ? `${ev.avgFirstResponseHours} س` : '—',
          },
        ].map((item) => (
          <div
            key={item.label}
            className="p-2.5 rounded-lg bg-elevated border border-hairline"
          >
            <div className="text-[10px] text-ink-secondary truncate">{item.label}</div>
            <div
              className={`text-sm font-extrabold font-mono tabular-nums mt-0.5 ${
                item.accent ?? 'text-ink'
              }`}
            >
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Expandable Details (Activity, Weighted Breakdown, Reasons & Recommendations) */}
      <div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="text-xs font-semibold text-ink-secondary hover:text-brand inline-flex items-center gap-1.5 cursor-pointer"
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>
            {expanded
              ? 'إخفاء تفاصيل التقييم والأسباب'
              : 'عرض المزيد (تفاصيل الأوزان، أسباب التقييم، وتوصيات التحسين)'}
          </span>
        </button>

        {expanded && (
          <div className="mt-3.5 pt-3.5 border-t border-hairline space-y-4">
            {/* Secondary Metrics Line */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-secondary font-mono tabular-nums">
              <span>المكالمات: {ev.callsCount}</span>
              <span>· الزيارات: {ev.visitsCount}</span>
              <span>· الالتزام بالمتابعة: {formatPercent(ev.followUpComplianceRate)}</span>
              <span>· جودة التأهيل: {formatPercent(ev.qualificationQualityRate)}</span>
              <span>
                · المستهدف الشهري:{' '}
                {ev.targetOdooCount !== null
                  ? `${ev.achievedOdooCount} / ${ev.targetOdooCount} تعاقد (${ev.targetAchievementPercent ?? 0}%)`
                  : 'غير محدد'}
              </span>
            </div>

            {/* Weighted Score Components */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-ink">تفصيل نقاط التقييم حسب الأوزان</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {ev.components.map((comp) => (
                  <div
                    key={comp.key}
                    className="p-2.5 rounded-lg border border-hairline bg-elevated space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">
                        {comp.label}{' '}
                        <span className="text-[10px] text-ink-secondary font-mono">
                          (وزن {comp.weight}%)
                        </span>
                      </span>
                      <span className="font-mono font-bold text-brand tabular-nums">
                        {comp.rawScore}/100
                      </span>
                    </div>
                    <div className="h-1.5 bg-hover rounded-full overflow-hidden">
                      <div
                        style={{ width: `${comp.rawScore}%` }}
                        className="h-full bg-brand rounded-full"
                      />
                    </div>
                    <div className="text-[11px] text-ink-secondary">{comp.detail}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Reasons & Recommendations */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="p-3 rounded-lg bg-elevated border border-hairline space-y-1.5">
                <div className="text-xs font-bold text-ink flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand" />
                  <span>أسباب التقييم</span>
                </div>
                <ul className="space-y-1 text-xs text-ink-secondary list-disc pr-4">
                  {ev.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>

              <div className="p-3 rounded-lg bg-brand-soft border border-brand-border space-y-1.5">
                <div className="text-xs font-bold text-ink flex items-center gap-1.5">
                  <Lightbulb className="w-3.5 h-3.5 text-status-warn-text" />
                  <span>توصيات التحسين العملية</span>
                </div>
                <ul className="space-y-1 text-xs text-ink list-disc pr-4">
                  {ev.recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="text-[11px] text-ink-secondary">{ev.fairnessNotice}</div>
          </div>
        )}
      </div>
    </section>
  );
}

export function PerformanceCenterView() {
  const { currentUser, canManageSystemSettings } = useAuth();
  const { db, setDb, notify } = useCRM();

  const availableMonths = useMemo(() => salesTargetService.getAvailableMonths(db), [db]);
  const [monthKey, setMonthKey] = useState<string>(salesTargetService.getCurrentMonthKey());
  const [weightsModalOpen, setWeightsModalOpen] = useState(false);

  const currentWeights = useMemo(() => performanceService.getWeights(db), [db]);
  const [draftWeights, setDraftWeights] = useState<PerformanceScoreWeights>(currentWeights);

  const evaluations = useMemo(() => {
    if (!currentUser) return [];
    return performanceService.evaluateReps(db, currentUser, monthKey);
  }, [db, currentUser, monthKey]);

  if (!currentUser) return null;

  const avgScore =
    evaluations.length > 0
      ? Math.round(evaluations.reduce((s, e) => s + e.totalScore, 0) / evaluations.length)
      : 0;
  const topTierCount = evaluations.filter(
    (e) => e.tier === 'excellent' || e.tier === 'very_good'
  ).length;
  const qualifiedSampleCount = evaluations.filter((e) => e.hasSufficientSample).length;
  const pendingSampleCount = evaluations.length - qualifiedSampleCount;

  const draftSum =
    draftWeights.targetAchievement +
    draftWeights.conversionToOdoo +
    draftWeights.followUpCompliance +
    draftWeights.firstResponseSpeed +
    draftWeights.qualificationQuality;

  const openWeightsModal = () => {
    setDraftWeights(currentWeights);
    setWeightsModalOpen(true);
  };

  const handleSaveWeights = (e: React.FormEvent) => {
    e.preventDefault();
    const res = performanceService.updateWeights(draftWeights, currentUser);
    if (!res.ok || !res.db) {
      notify(res.error ?? 'تعذر حفظ أوزان التقييم.', 'error');
      return;
    }
    setDb(res.db);
    setWeightsModalOpen(false);
    notify('تم تحديث أوزان التقييم بنجاح وإعادة احتساب درجات المندوبين.');
  };

  const handleResetWeights = () => {
    setDraftWeights({ ...DEFAULT_PERFORMANCE_WEIGHTS });
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-ink flex items-center gap-2">
            <Award className="w-5 h-5 text-brand" />
            <span>مركز تقييم أداء المندوبين (Performance Center)</span>
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            تقييم عادل وشفاف من 100 نقطة مبني على التحويل إلى Odoo وسرعة الاستجابة والالتزام بالمتابعة مع مراعاة حجم العينة وفترة العمل
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="اختيار الشهر"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="h-9 px-3 text-xs font-semibold bg-surface border border-hairline rounded-lg text-ink cursor-pointer focus:border-brand focus:outline-none"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {salesTargetService.formatMonthLabelArabic(m)} ({m})
              </option>
            ))}
          </select>

          {canManageSystemSettings && (
            <button
              type="button"
              onClick={openWeightsModal}
              className="h-9 px-3.5 bg-surface hover:bg-hover text-ink border border-hairline text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-brand" />
              <span>ضبط أوزان التقييم</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact 4-Stat Strip */}
      <section className="bg-surface rounded-md border border-hairline grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-hairline">
        <div className="p-3.5">
          <div className="text-[11px] text-ink-secondary">متوسط تقييم الفريق</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-ink mt-0.5">
            {avgScore} <span className="text-xs font-normal text-ink-muted">/ 100</span>
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-ink-secondary">تصنيف ممتاز / جيد جداً</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-status-ok-text mt-0.5">
            {topTierCount} <span className="text-xs font-normal text-ink-muted">من {evaluations.length}</span>
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-ink-secondary">تقييمات بعينة معتمدة</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-brand mt-0.5">
            {qualifiedSampleCount}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-ink-secondary">عينات قيد التكوين</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-status-warn-text mt-0.5">
            {pendingSampleCount}
          </div>
        </div>
      </section>

      {/* Active Weights Plain Inline Bar (Zero Pills) */}
      <div className="text-[11px] text-ink-secondary px-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-bold text-ink">أوزان التقييم الحالية (100%):</span>
        <span className="font-mono tabular-nums">
          تحقيق المستهدف {currentWeights.targetAchievement}% · التحويل إلى Odoo{' '}
          {currentWeights.conversionToOdoo}% · الالتزام بالمتابعة{' '}
          {currentWeights.followUpCompliance}% · سرعة أول استجابة{' '}
          {currentWeights.firstResponseSpeed}% · جودة التأهيل {currentWeights.qualificationQuality}%
        </span>
      </div>

      {/* Rep Evaluation Cards */}
      <div className="space-y-3.5">
        {evaluations.map((ev, idx) => (
          <RepEvaluationCard key={ev.rep.id} ev={ev} rank={idx + 1} />
        ))}
        {evaluations.length === 0 && (
          <div className="bg-surface rounded-md border border-hairline p-8 text-center text-xs text-ink-secondary">
            لا يوجد مندوبون ضمن نطاق صلاحياتك الحالية لعرض التقييم.
          </div>
        )}
      </div>

      {/* Super Admin Weights Modal */}
      {weightsModalOpen && canManageSystemSettings && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-surface rounded-md border border-hairline w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h3 className="text-sm font-bold text-ink">
                ضبط أوزان تقييم الأداء (صلاحية السوبر أدمن)
              </h3>
              <button
                type="button"
                onClick={() => setWeightsModalOpen(false)}
                className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveWeights} className="space-y-3 text-xs">
              {PERFORMANCE_WEIGHT_META.map((item) => (
                <div
                  key={item.key}
                  className="p-3 rounded-lg bg-elevated border border-hairline flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-ink">{item.label}</div>
                    <div className="text-[11px] text-ink-secondary mt-0.5">{item.description}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={draftWeights[item.key]}
                      onChange={(e) =>
                        setDraftWeights((prev) => ({
                          ...prev,
                          [item.key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-16 h-8 px-2 text-center font-mono tabular-nums font-bold bg-surface border border-hairline rounded-lg focus:border-brand focus:outline-none"
                    />
                    <span className="font-mono text-ink-secondary">%</span>
                  </div>
                </div>
              ))}

              <div className="flex items-center justify-between pt-2 border-t border-hairline">
                <button
                  type="button"
                  onClick={handleResetWeights}
                  className="text-xs font-semibold text-ink-secondary hover:text-brand inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة الافتراضي</span>
                </button>
                <div
                  className={`text-xs font-mono font-extrabold tabular-nums ${
                    draftSum === 100 ? 'text-status-ok-text' : 'text-status-danger-text'
                  }`}
                >
                  المجموع: {draftSum}% {draftSum === 100 ? '(صحيح)' : '(يجب أن يساوي 100%)'}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWeightsModalOpen(false)}
                  className="h-9 px-3.5 text-xs font-semibold text-ink-secondary hover:bg-hover rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={draftSum !== 100}
                  className="h-9 px-4 bg-brand hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  حفظ وتطبيق الأوزان
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
