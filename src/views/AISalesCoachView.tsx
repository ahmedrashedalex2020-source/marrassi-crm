import React, { useMemo, useState } from 'react';
import {
  Bot,
  Sparkles,
  Copy,
  MessageCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ExternalLink,
  Trash2,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { AICoachCommand, AICoachSavedAnalysis } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { AI_COACH_COMMANDS, aiCoachService } from '../services/aiCoachService';
import { customerService } from '../services/customerService';
import { salesTemplatesService } from '../services/salesTemplatesService';
import {
  CUSTOMER_TYPE_LABELS,
  formatDateTimeArabic,
  PIPELINE_STAGE_META,
} from '../utils/formatters';

export function AISalesCoachView() {
  const { currentUser } = useAuth();
  const { db, setDb, notify, openCustomerProfile } = useCRM();

  const accessibleCustomers = useMemo(() => {
    if (!currentUser) return [];
    const list = customerService.getAccessibleCustomers(db, currentUser);
    return [...list].sort((a, b) => {
      const aActive = a.stage !== 'handed_to_odoo' && a.stage !== 'lost' ? 0 : 1;
      const bActive = b.stage !== 'handed_to_odoo' && b.stage !== 'lost' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [db, currentUser]);

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    () => accessibleCustomers[0]?.id ?? ''
  );
  const [showMoreCommands, setShowMoreCommands] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [runningCommand, setRunningCommand] = useState<AICoachCommand | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeAnalysis, setActiveAnalysis] = useState<AICoachSavedAnalysis | null>(null);

  const selectedCustomer = useMemo(
    () =>
      accessibleCustomers.find((c) => c.id === selectedCustomerId) ??
      accessibleCustomers[0] ??
      null,
    [accessibleCustomers, selectedCustomerId]
  );

  const savedAnalyses = useMemo(() => {
    if (!currentUser) return [];
    return aiCoachService.getSavedAnalyses(db, currentUser);
  }, [db, currentUser]);

  const customerAnalyses = useMemo(() => {
    if (!selectedCustomer) return [];
    return savedAnalyses.filter((a) => a.customerId === selectedCustomer.id);
  }, [savedAnalyses, selectedCustomer]);

  if (!currentUser) return null;

  const displayedAnalysis = activeAnalysis ?? customerAnalyses[0] ?? null;

  const customerQuotesCount = selectedCustomer
    ? db.quotes.filter((q) => q.customerId === selectedCustomer.id && q.status !== 'cancelled')
        .length
    : 0;
  const customerActivitiesCount = selectedCustomer
    ? db.activities.filter((a) => a.customerId === selectedCustomer.id).length
    : 0;

  const handleRunCommand = async (command: AICoachCommand) => {
    if (!selectedCustomer) {
      notify('يرجى اختيار عميل محتمل أولاً.', 'error');
      return;
    }
    setRunningCommand(command);
    setErrorMessage(null);

    const res = await aiCoachService.runCoachCommand(db, selectedCustomer, command, currentUser);
    setRunningCommand(null);

    if (!res.ok || !res.analysis || !res.db) {
      setErrorMessage(res.error ?? 'تعذر تشغيل التحليل حالياً.');
      notify(res.error ?? 'تعذر تشغيل التحليل حالياً.', 'error');
      return;
    }

    setDb(res.db);
    setActiveAnalysis(res.analysis);
    notify('تم إنشاء وحفظ التحليل عبر Gemini بنجاح.');
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('تم نسخ الرسالة بنجاح.');
    } catch {
      notify('تعذر النسخ التلقائي — يرجى تحديد النص ونسخه يدوياً.', 'error');
    }
  };

  const handleDeleteAnalysis = (id: string) => {
    const next = aiCoachService.deleteSavedAnalysis(id);
    setDb(next);
    if (activeAnalysis?.id === id) {
      setActiveAnalysis(null);
    }
    notify('تم حذف التحليل المحفوظ.');
  };

  const primaryCommands = AI_COACH_COMMANDS.filter((c) => c.isPrimary);
  const secondaryCommands = AI_COACH_COMMANDS.filter((c) => !c.isPrimary);

  const waUrl =
    displayedAnalysis?.suggestedMessage && selectedCustomer
      ? salesTemplatesService.buildWhatsAppUrl(
          selectedCustomer.primaryPhone,
          displayedAnalysis.suggestedMessage
        )
      : null;

  return (
    <div className="space-y-4">
      {/* Calm Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-ink flex items-center gap-2">
            <Bot className="w-5 h-5 text-brand" />
            <span>مدرب المبيعات الذكي (AI Sales Coach)</span>
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            توصيات بيعية مخصصة لكل عميل محتمل باستخدام Gemini API بناءً على السجل والمكالمات وطلبات العروض — بدون أسعار أو وعود غير مؤكدة
          </p>
        </div>

        {selectedCustomer && (
          <button
            type="button"
            onClick={() => openCustomerProfile(selectedCustomer.id)}
            className="h-9 px-3.5 bg-surface hover:bg-hover text-brand border border-brand-border text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <span>فتح ملف العميل</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Customer Selector & Context Bar */}
      <section className="bg-surface rounded-md border border-hairline p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
              اختر العميل المحتمل للتحليل
            </label>
            <select
              value={selectedCustomer?.id ?? ''}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                setActiveAnalysis(null);
                setErrorMessage(null);
              }}
              className="w-full h-9 px-3 text-xs font-semibold bg-elevated border border-hairline rounded-lg text-ink focus:border-brand focus:bg-elevated focus:outline-none"
            >
              {accessibleCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName} — {c.fullName} ({PIPELINE_STAGE_META[c.stage].label})
                </option>
              ))}
            </select>
          </div>

          {selectedCustomer && (
            <div className="md:col-span-7 text-xs text-ink-secondary flex flex-wrap items-center gap-x-2.5 gap-y-1 pb-1.5">
              <span className="font-bold text-ink">
                {CUSTOMER_TYPE_LABELS[selectedCustomer.customerType]}
              </span>
              <span>· {selectedCustomer.region}</span>
              <span>· {PIPELINE_STAGE_META[selectedCustomer.stage].label}</span>
              <span className="font-mono tabular-nums">
                · {selectedCustomer.estimatedQuantity} {selectedCustomer.estimatedUnit}
              </span>
              <span className="font-mono tabular-nums">
                · {customerQuotesCount} طلب عرض · {customerActivitiesCount} نشاط
              </span>
            </div>
          )}
        </div>

        {/* Strict Policy Inline Guardrail */}
        <div className="text-[11px] text-ink-secondary flex items-center gap-1.5 pt-2 border-t border-hairline">
          <ShieldCheck className="w-3.5 h-3.5 text-status-ok-text shrink-0" />
          <span>
            سياسة المدرب الذكي: لا يذكر أسعاراً من عنده · لا يقدّم خصومات غير معتمدة · لا يَعِد بمواعيد توريد غير مؤكدة · يحفظ كل تحليل بتاريخه.
          </span>
        </div>
      </section>

      {/* Commands Grid (Primary 4 + Collapsible 4) */}
      <section className="bg-surface rounded-md border border-hairline p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold text-ink flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-brand" />
            <span>أوامر التحليل والتدريب الذكي (Gemini)</span>
          </h2>
          <button
            type="button"
            onClick={() => setShowMoreCommands((prev) => !prev)}
            className="text-[11px] font-semibold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            {showMoreCommands ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>أوامر أقل</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>عرض المزيد ({secondaryCommands.length} أوامر إضافية)</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[...primaryCommands, ...(showMoreCommands ? secondaryCommands : [])].map((cmd) => {
            const isBusy = runningCommand === cmd.id;
            return (
              <button
                key={cmd.id}
                type="button"
                disabled={Boolean(runningCommand) || !selectedCustomer}
                onClick={() => void handleRunCommand(cmd.id)}
                className="p-3 rounded-lg border border-hairline hover:border-hairline-strong hover:bg-elevated disabled:opacity-60 text-right transition-colors cursor-pointer space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">{cmd.label}</span>
                  {isBusy && <Loader2 className="w-3.5 h-3.5 text-brand animate-spin shrink-0" />}
                </div>
                <div className="text-[11px] text-ink-secondary leading-snug">{cmd.shortDesc}</div>
              </button>
            );
          })}
        </div>

        {errorMessage && (
          <div className="p-3 rounded-lg bg-status-danger-bg border border-status-danger-border text-xs text-status-danger-text flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-status-danger-text" />
            <span>{errorMessage}</span>
          </div>
        )}
      </section>

      {/* Active Analysis Result */}
      {runningCommand && (
        <section className="bg-surface rounded-md border border-hairline p-6 text-center space-y-2">
          <Loader2 className="w-6 h-6 text-brand animate-spin mx-auto" />
          <div className="text-xs font-bold text-ink">
            جارٍ تحليل ملف العميل وملاحظات المتابعة عبر Gemini...
          </div>
          <div className="text-[11px] text-ink-secondary">
            يتم الالتزام التام بعدم ذكر أسعار أو خصومات غير معتمدة أو مواعيد توريد غير مؤكدة
          </div>
        </section>
      )}

      {!runningCommand && displayedAnalysis && (
        <section className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
            <div>
              <div className="text-sm font-bold text-ink">
                {displayedAnalysis.commandLabel} — {displayedAnalysis.customerName}
              </div>
              <div className="text-[11px] text-ink-secondary font-mono tabular-nums mt-0.5">
                التاريخ: {formatDateTimeArabic(displayedAnalysis.createdAt)} · بواسطة{' '}
                {displayedAnalysis.repName} · {displayedAnalysis.modelUsed}
              </div>
            </div>
          </div>

          {/* Summary */}
          <div className="p-3.5 rounded-lg bg-elevated border border-hairline text-xs text-ink leading-relaxed">
            {displayedAnalysis.summary}
          </div>

          {/* Recommendations & Questions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="p-3.5 rounded-lg border border-hairline space-y-2">
              <div className="text-xs font-bold text-ink flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-status-ok-text" />
                <span>الخطوات العملية المقترحة</span>
              </div>
              <ul className="space-y-1.5 text-xs text-ink-secondary list-disc pr-4 leading-relaxed">
                {displayedAnalysis.recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            </div>

            <div className="p-3.5 rounded-lg border border-hairline space-y-2">
              <div className="text-xs font-bold text-ink flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-brand" />
                <span>أسئلة مقترحة لطرحها على العميل</span>
              </div>
              <ul className="space-y-1.5 text-xs text-ink-secondary list-disc pr-4 leading-relaxed">
                {displayedAnalysis.suggestedQuestions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Suggested Message with Copy & Manual WhatsApp Link */}
          {displayedAnalysis.suggestedMessage && (
            <div className="p-3.5 rounded-lg bg-brand-soft border border-brand-border space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">
                  رسالة متابعة مقترحة (للمراجعة قبل الإرسال — لا تُرسل تلقائياً)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyText(displayedAnalysis.suggestedMessage)}
                    className="h-7 px-2.5 text-[11px] font-bold bg-surface border border-hairline hover:border-hairline-strong text-ink rounded-md inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>نسخ</span>
                  </button>
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 px-2.5 text-[11px] font-bold bg-[#16A34A] hover:bg-[#15803D] text-white rounded-md inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>فتح واتساب</span>
                    </a>
                  )}
                </div>
              </div>
              <p className="text-xs text-ink whitespace-pre-line leading-relaxed">
                {displayedAnalysis.suggestedMessage}
              </p>
            </div>
          )}

          {/* Policy Warnings */}
          {displayedAnalysis.warnings.length > 0 && (
            <div className="text-[11px] text-status-warn-text bg-status-warn-bg border border-status-warn-border rounded-lg px-3 py-2 space-y-0.5">
              {displayedAnalysis.warnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}
        </section>
      )}

      {!runningCommand && !displayedAnalysis && (
        <section className="bg-surface rounded-md border border-hairline p-8 text-center text-xs text-ink-secondary">
          اختر أحد الأوامر أعلاه للحصول على تحليل عملي مخصص لهذا العميل عبر Gemini وحفظه تلقائياً بتاريخه.
        </section>
      )}

      {/* Saved Analyses History (Folded cleanly behind toggle) */}
      <section className="bg-surface rounded-md border border-hairline p-4">
        <button
          type="button"
          onClick={() => setShowHistory((prev) => !prev)}
          className="w-full flex items-center justify-between text-xs font-bold text-ink cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-brand" />
            <span>سجل التحليلات المحفوظة ({savedAnalyses.length})</span>
          </span>
          {showHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showHistory && (
          <div className="mt-3 pt-3 border-t border-hairline divide-y divide-hairline">
            {savedAnalyses.length === 0 ? (
              <div className="py-4 text-center text-xs text-ink-secondary">
                لا توجد تحليلات محفوظة بعد.
              </div>
            ) : (
              savedAnalyses.slice(0, 12).map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomerId(item.customerId);
                      setActiveAnalysis(item);
                    }}
                    className="text-right hover:text-brand cursor-pointer min-w-0 flex-1"
                  >
                    <div className="font-bold text-ink truncate">
                      {item.commandLabel} · {item.customerName}
                    </div>
                    <div className="text-[11px] text-ink-secondary font-mono tabular-nums mt-0.5">
                      {formatDateTimeArabic(item.createdAt)} · {item.repName}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAnalysis(item.id)}
                    aria-label="حذف التحليل"
                    className="p-1.5 text-ink-muted hover:text-brand cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}
