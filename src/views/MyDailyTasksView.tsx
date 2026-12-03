import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Flame,
  Handshake,
  MapPin,
  MessageCircle,
  Phone,
  Play,
  Square,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import {
  DailyActionItem,
  DailyPlanBucket,
  dailyWorkService,
} from '../services/dailyWorkService';
import { salesService } from '../services/salesService';
import { taskService } from '../services/taskService';
import { DailyWorkUncompletedReason } from '../types/models';
import { PIPELINE_STAGE_META, formatDateTimeArabic } from '../utils/formatters';

interface BucketConfig {
  id: DailyPlanBucket | 'all_ranked';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const BUCKET_TABS: BucketConfig[] = [
  { id: 'all_ranked', label: 'الكل (مرتب)', icon: Flame },
  { id: 'urgent', label: 'عاجل', icon: AlertTriangle },
  { id: 'new_leads', label: 'عملاء جدد', icon: UserPlus },
  { id: 'quotes_followup', label: 'طلبات العروض', icon: FileText },
  { id: 'todays_calls', label: 'مكالمات اليوم', icon: Phone },
  { id: 'todays_visits', label: 'زيارات اليوم', icon: MapPin },
  { id: 'deals_to_close', label: 'حسم التعاقد', icon: Handshake },
];

const UNCOMPLETED_REASONS: string[] = [
  'العميل لم يرد',
  'تم تأجيل الموعد بطلب العميل',
  'بانتظار موافقة أو طلب عرض سعر',
  'ازدحام الزيارات الميدانية',
  'أخرى',
];

function formatDurationHMS(totalSeconds: number): string {
  const abs = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(abs / 86400);
  const hrs = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return `${days}ي ${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

/**
 * Live ticking animated deadline countdown bar for every task in My Daily Tasks.
 * Smoothly shifts green/blue -> yellow/amber -> red as deadline nears or passes.
 */
function TaskCountdownBar({
  deadlineAtISO,
  windowMinutes,
  nowMs,
}: {
  deadlineAtISO: string;
  windowMinutes: number;
  nowMs: number;
}) {
  const deadlineMs = new Date(deadlineAtISO).getTime();
  const remainingMs = deadlineMs - nowMs;
  const totalWindowMs = Math.max(60000, windowMinutes * 60000);
  const isOverdue = remainingMs <= 0;
  const ratio = isOverdue ? 0 : Math.min(1, remainingMs / totalWindowMs);

  // Smooth thresholds: >45% calm emerald/blue, 15%..45% amber/yellow, <15% or overdue red
  const isRed = isOverdue || ratio <= 0.2 || remainingMs <= 20 * 60000;
  const isYellow = !isRed && (ratio <= 0.5 || remainingMs <= 75 * 60000);

  const barColor = isRed
    ? 'bg-brand'
    : isYellow
      ? 'bg-status-warn-text'
      : 'bg-[#16A34A]';
  const trackColor = isRed
    ? 'bg-status-danger-bg'
    : isYellow
      ? 'bg-status-warn-bg'
      : 'bg-hover';
  const textColor = isRed
    ? 'text-status-danger-text'
    : isYellow
      ? 'text-status-warn-text'
      : 'text-status-ok-text';

  // Keep overdue bar visibly pulsing at full red urgency; active bar shrinks smoothly with remaining time
  const barWidthPct = isOverdue ? 100 : Math.max(4, Math.round(ratio * 100));

  return (
    <div className="mt-2 pt-2 border-t border-hairline">
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className={`inline-flex items-center gap-1 font-semibold ${textColor}`}>
          <Clock className={`w-3 h-3 ${isRed ? 'animate-pulse' : ''}`} />
          {isOverdue
            ? `متأخر منذ ${formatDurationHMS(Math.abs(remainingMs) / 1000)}`
            : `متبقي ${formatDurationHMS(remainingMs / 1000)}`}
        </span>
        <span className="text-[10px] text-ink-muted">
          {isOverdue ? 'تجاوز الموعد النهائي' : isYellow ? 'اقترب الموعد' : 'ضمن الوقت'}
        </span>
      </div>
      <div className={`w-full h-1.5 rounded-full overflow-hidden ${trackColor}`}>
        <div
          className={`h-full rounded-full transition-all duration-700 ${barColor} ${
            isOverdue ? 'animate-pulse' : ''
          }`}
          style={{ width: `${barWidthPct}%` }}
        />
      </div>
    </div>
  );
}

export function MyDailyTasksView() {
  const { currentUser } = useAuth();
  const { db, setDb, openCustomerProfile, navigateTo, notify } = useCRM();

  const [activeBucket, setActiveBucket] = useState<DailyPlanBucket | 'all_ranked'>('all_ranked');
  const [expandedPriorityId, setExpandedPriorityId] = useState<string | null>(null);
  const [showEndDayModal, setShowEndDayModal] = useState(false);
  const [showSummaryStats, setShowSummaryStats] = useState(false);
  const [uncompletedReasons, setUncompletedReasons] = useState<Record<string, string>>({});

  // Shared 1-second live clock driving all animated task countdown bars
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const plan = useMemo(
    () => (currentUser ? dailyWorkService.buildDailyPlan(db, currentUser) : null),
    [db, currentUser]
  );

  if (!currentUser || !plan) return null;

  const isWorkdayActive = Boolean(plan.todayLog?.startedAt && !plan.todayLog?.endedAt);
  const isWorkdayEnded = Boolean(plan.todayLog?.endedAt);

  const visibleItems: DailyActionItem[] =
    activeBucket === 'all_ranked' ? plan.masterRankedQueue : plan.buckets[activeBucket];

  const handleStartDay = () => {
    const nextDb = dailyWorkService.startWorkDay(currentUser);
    setDb(nextDb);
    notify('تم بدء يوم العمل — يمكنك متابعة مهامك وفق العد التنازلي.');
  };

  const handleConfirmEndDay = () => {
    const pendingTaskItems = plan.masterRankedQueue.filter((it) => it.taskId);
    const reasonPayload: DailyWorkUncompletedReason[] = pendingTaskItems.map((it) => ({
      taskId: it.taskId!,
      title: it.title,
      customerName: it.companyName || it.customerName,
      reason: uncompletedReasons[it.taskId!] ?? 'العميل لم يرد',
    }));
    const { db: nextDb, summary } = dailyWorkService.endWorkDay(currentUser, reasonPayload);
    setDb(nextDb);
    setShowEndDayModal(false);
    notify(
      `تم إنهاء اليوم: ${summary.completedTasksCount} مهام مكتملة · ${summary.callsCount} مكالمات.`
    );
  };

  const handleQuickLogContact = (item: DailyActionItem, channel: 'call' | 'whatsapp') => {
    const nextDb = salesService.logActivity(
      {
        customerId: item.customerId,
        type: channel,
        notes: `${channel === 'call' ? 'مكالمة' : 'رسالة واتساب'} متابعة من مهامي اليومية (${item.title})`,
        outcome: 'تم التواصل وتسجيل المتابعة',
      },
      currentUser
    );
    setDb(nextDb);
    notify(`تم تسجيل ${channel === 'call' ? 'المكالمة' : 'الواتساب'} لـ ${item.companyName}.`);
  };

  const handleCompleteTask = (item: DailyActionItem) => {
    if (!item.taskId) return;
    const nextDb = taskService.completeTask(
      item.taskId,
      'تم تنفيذ المهمة من شاشة مهامي اليومية',
      currentUser
    );
    setDb(nextDb);
    notify(`تم إغلاق المهمة: ${item.title}`);
  };

  const handleHandoverFromDeal = (item: DailyActionItem) => {
    const res = salesService.handoverToOdoo(
      item.customerId,
      currentUser,
      'تم حسم التعاقد من شاشة مهامي اليومية وتسليم العميل إلى Odoo.'
    );
    setDb(res.db);
    notify(`تم التعاقد وتحويل ${item.companyName} إلى Odoo بنجاح.`);
  };

  return (
    <div className="space-y-4">
      {/* Calm Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-bold text-ink flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-brand" />
            مهامي اليومية
          </h2>
          <p className="text-[12px] text-ink-secondary mt-0.5">
            قائمة مركزة ومرتبة حسب الأولوية مع مؤقت عد تنازلي مباشر لكل مهمة.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isWorkdayActive ? (
            <button
              onClick={handleStartDay}
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white px-3 py-1.5 rounded-lg transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              {isWorkdayEnded ? 'استئناف اليوم' : 'بدء يوم العمل'}
            </button>
          ) : (
            <button
              onClick={() => setShowEndDayModal(true)}
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold bg-brand hover:bg-brand-hover text-white px-3 py-1.5 rounded-lg transition-colors"
            >
              <Square className="w-3.5 h-3.5" />
              إنهاء اليوم
            </button>
          )}
        </div>
      </div>

      {/* Compact Live Day Strip + "عرض المزيد" for full counters */}
      <div className="bg-surface border border-hairline rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[12px]">
        <div className="flex flex-wrap items-center gap-4 text-ink-secondary">
          <span>
            مهام متبقية:{' '}
            <strong className="font-mono text-ink">{plan.masterRankedQueue.length}</strong>
          </span>
          <span>
            أُنجزت اليوم:{' '}
            <strong className="font-mono text-status-ok-text">
              {plan.liveSummary.completedTasksCount}
            </strong>
          </span>
          <span>
            مكالمات اليوم:{' '}
            <strong className="font-mono text-brand">{plan.liveSummary.callsCount}</strong>
          </span>
          {plan.todayLog?.startedAt && (
            <span className="text-[11px] text-ink-muted">
              بدأ العمل: {formatDateTimeArabic(plan.todayLog.startedAt)}
            </span>
          )}
        </div>

        <button
          onClick={() => setShowSummaryStats((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-secondary hover:text-ink"
        >
          {showSummaryStats ? 'إخفاء الملخص' : 'عرض المزيد'}
          {showSummaryStats ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {showSummaryStats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: 'عملاء تم التواصل معهم', value: plan.liveSummary.contactedCustomersCount },
            { label: 'زيارات ميدانية مسجلة', value: plan.liveSummary.visitsCount },
            { label: 'طلبات عروض أسعار صادرة', value: plan.liveSummary.quotesSentCount },
            { label: 'تحديثات مراحل البيع', value: plan.liveSummary.stageMovesCount },
          ].map((stat) => (
            <div
              key={stat.label}
              className="bg-elevated border border-hairline rounded-lg px-3 py-2 text-[11px]"
            >
              <div className="text-ink-secondary">{stat.label}</div>
              <div className="text-[16px] font-bold font-mono text-ink mt-0.5">
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Calm Bucket Tabs (Strictly 6 Lead-Stage Buckets — NO collections, NO reorder) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {BUCKET_TABS.map((tab) => {
          const Icon = tab.icon;
          const count =
            tab.id === 'all_ranked' ? plan.masterRankedQueue.length : plan.buckets[tab.id].length;
          const active = activeBucket === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveBucket(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors ${
                active
                  ? 'bg-brand text-white border-brand'
                  : 'bg-surface text-ink-secondary border-hairline hover:bg-hover'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                  active ? 'bg-surface/20 text-white' : 'bg-elevated text-ink-secondary'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tasks List with Live Animated Countdown Bars */}
      {visibleItems.length === 0 ? (
        <div className="bg-surface border border-hairline rounded-md p-10 text-center">
          <CheckCircle2 className="w-8 h-8 text-status-ok-text mx-auto mb-2 opacity-80" />
          <p className="text-[13px] font-semibold text-ink">
            لا توجد مهام مفتوحة في هذا القسم حالياً
          </p>
          <p className="text-[11px] text-ink-muted mt-1">
            عمل ممتاز — انتقل لقسم آخر أو راجع صندوق العملاء المحتملين.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleItems.map((item) => {
            const stageMeta = PIPELINE_STAGE_META[item.stage];
            const isExpanded = expandedPriorityId === item.id;
            return (
              <div
                key={item.id}
                className="bg-surface border border-hairline hover:border-hairline-strong rounded-md px-4 py-3 transition-colors"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-mono font-bold bg-elevated text-ink px-1.5 py-0.5 rounded">
                        {item.priority.totalScore}
                      </span>
                      <button
                        onClick={() => openCustomerProfile(item.customerId)}
                        className="text-[13px] font-bold text-ink hover:text-brand text-right"
                      >
                        {item.title}
                      </button>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded bg-elevated border border-hairline ${stageMeta.textColor}`}
                      >
                        {stageMeta.label}
                      </span>
                    </div>

                    <p className="text-[11px] text-ink-secondary mt-1">
                      {item.companyName} ({item.customerName}) · {item.subtitle}
                    </p>
                  </div>

                  {/* Calm Quick Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleQuickLogContact(item, 'call')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold bg-brand-soft hover:bg-brand-soft text-brand px-2.5 py-1.5 rounded-lg"
                      title="تسجيل مكالمة"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      مكالمة
                    </button>

                    <button
                      onClick={() => handleQuickLogContact(item, 'whatsapp')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold bg-status-ok-bg hover:bg-status-ok-bg text-status-ok-text px-2.5 py-1.5 rounded-lg"
                      title="تسجيل رسالة واتساب"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      واتساب
                    </button>

                    {item.taskId && (
                      <button
                        onClick={() => handleCompleteTask(item)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold bg-brand hover:bg-brand-hover text-white px-2.5 py-1.5 rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        تم التنفيذ
                      </button>
                    )}

                    {item.bucket === 'deals_to_close' && (
                      <button
                        onClick={() => handleHandoverFromDeal(item)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white px-2.5 py-1.5 rounded-lg"
                      >
                        تم التعاقد - Odoo
                      </button>
                    )}

                    {item.quoteId && (
                      <button
                        onClick={() => navigateTo('quotes')}
                        className="text-[11px] font-medium text-ink-secondary hover:text-ink bg-elevated border border-hairline px-2.5 py-1.5 rounded-lg"
                      >
                        فتح الطلب
                      </button>
                    )}

                    <button
                      onClick={() => setExpandedPriorityId(isExpanded ? null : item.id)}
                      className="text-[11px] text-ink-secondary hover:text-ink px-1.5 py-1"
                      title="عرض تفاصيل الأولوية"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Live Animated Countdown Bar on EVERY task */}
                <TaskCountdownBar
                  deadlineAtISO={item.deadlineAtISO}
                  windowMinutes={item.windowMinutes}
                  nowMs={nowMs}
                />

                {/* Folded Secondary Priority Details */}
                {isExpanded && (
                  <div className="mt-2.5 pt-2.5 border-t border-hairline flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
                    <span>
                      <strong className="text-ink">سبب الأولوية:</strong>{' '}
                      {item.priority.explanation}
                    </span>
                    <span className="font-mono text-ink-secondary" dir="ltr">
                      {item.phone}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* End of Workday Modal */}
      {showEndDayModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-surface rounded-lg max-w-lg w-full p-5 shadow-xl border border-hairline space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-ink">إنهاء يوم العمل</h3>
              <button
                onClick={() => setShowEndDayModal(false)}
                className="text-ink-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="bg-elevated rounded-lg p-2.5">
                <div className="text-ink-secondary">مهام مكتملة</div>
                <div className="text-[16px] font-bold font-mono text-status-ok-text">
                  {plan.liveSummary.completedTasksCount}
                </div>
              </div>
              <div className="bg-elevated rounded-lg p-2.5">
                <div className="text-ink-secondary">مكالمات اليوم</div>
                <div className="text-[16px] font-bold font-mono text-brand">
                  {plan.liveSummary.callsCount}
                </div>
              </div>
              <div className="bg-elevated rounded-lg p-2.5">
                <div className="text-ink-secondary">غير مكتملة</div>
                <div className="text-[16px] font-bold font-mono text-status-warn-text">
                  {plan.liveSummary.uncompletedTasksCount}
                </div>
              </div>
            </div>

            {plan.masterRankedQueue.filter((i) => i.taskId).length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                <p className="text-[11px] font-semibold text-ink-secondary">
                  سبب عدم إكمال المهام المتبقية (توثيق سريع):
                </p>
                {plan.masterRankedQueue
                  .filter((i) => i.taskId)
                  .slice(0, 5)
                  .map((it) => (
                    <div
                      key={it.taskId}
                      className="flex items-center justify-between gap-2 text-[11px] bg-elevated p-2 rounded-lg"
                    >
                      <span className="truncate flex-1 font-medium text-ink">{it.title}</span>
                      <select
                        value={uncompletedReasons[it.taskId!] ?? 'العميل لم يرد'}
                        onChange={(e) =>
                          setUncompletedReasons((prev) => ({
                            ...prev,
                            [it.taskId!]: e.target.value,
                          }))
                        }
                        className="text-[11px] border border-hairline rounded px-2 py-1 bg-surface"
                      >
                        {UNCOMPLETED_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
              <button
                onClick={() => setShowEndDayModal(false)}
                className="text-[12px] text-ink-secondary px-3 py-1.5 rounded-lg hover:bg-hover"
              >
                إلغاء
              </button>
              <button
                onClick={handleConfirmEndDay}
                className="text-[12px] font-semibold bg-brand hover:bg-brand-hover text-white px-4 py-1.5 rounded-lg"
              >
                تأكيد إنهاء اليوم
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
