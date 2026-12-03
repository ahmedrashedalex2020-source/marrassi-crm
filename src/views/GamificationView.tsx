import React, { useMemo, useState } from 'react';
import {
  Trophy,
  Award,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Plus,
  X,
  Power,
} from 'lucide-react';
import { GamificationBadgeCode } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import {
  GAMIFICATION_BADGES,
  gamificationService,
} from '../services/gamificationService';
import { formatEgyptDate } from '../utils/formatters';

export function GamificationView() {
  const { currentUser } = useAuth();
  const { db, setDatabase, notify } = useCRM();

  const [showCriteria, setShowCriteria] = useState(false);
  const [awardModalOpen, setAwardModalOpen] = useState(false);
  const [awardRepId, setAwardRepId] = useState('');
  const [awardBadge, setAwardBadge] = useState<GamificationBadgeCode>('followup_champion');
  const [awardPeriod, setAwardPeriod] = useState('الأسبوع الحالي');
  const [awardNote, setAwardNote] = useState('');

  const canManage =
    currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'SALES_MANAGER';

  const overview = useMemo(() => {
    if (!currentUser) return null;
    return gamificationService.computeOverview(db, currentUser);
  }, [db, currentUser]);

  if (!currentUser || !overview) return null;

  const handleToggleEnabled = () => {
    const nextEnabled = !overview.enabled;
    const nextDb = gamificationService.toggleEnabled(nextEnabled, currentUser);
    setDatabase(nextDb);
    notify(
      nextEnabled ? 'تم تفعيل لوحة التحفيز والأوسمة للفريق.' : 'تم إيقاف نظام التحفيز مؤقتاً.',
      'info'
    );
  };

  const openAwardModal = () => {
    setAwardRepId(overview.leaderboard[0]?.rep.id ?? '');
    setAwardBadge('followup_champion');
    setAwardPeriod('الأسبوع الحالي');
    setAwardNote('');
    setAwardModalOpen(true);
  };

  const handleSaveAward = (e: React.FormEvent) => {
    e.preventDefault();
    if (!awardRepId) return;
    const nextDb = gamificationService.awardAchievement(
      {
        repId: awardRepId,
        badgeCode: awardBadge,
        periodLabel: awardPeriod,
        evidenceNote: awardNote,
      },
      currentUser
    );
    setDatabase(nextDb);
    setAwardModalOpen(false);
    notify('تم توثيق ومنح الوسام التحفيزي بنجاح.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-brand" />
            <h1 className="text-lg font-extrabold text-ink">
              تحفيز المندوبين والأوسمة (Gamification)
            </h1>
          </div>
          <p className="text-xs text-ink-secondary mt-1">
            نظام تحفيز اختياري وشفاف يوازن بين الالتزام بالمتابعة، سرعة الاستجابة، معدل التحويل، وحجم التعاقدات المسلّمة إلى Odoo — بدون مكافأة الأنشطة الوهمية وبدون أسعار.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleEnabled}
              className="h-9 px-3.5 text-xs font-semibold text-ink-secondary bg-surface hover:bg-hover border border-hairline rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Power className="w-3.5 h-3.5" />
              <span>{overview.enabled ? 'إيقاف التحفيز (اختياري)' : 'تفعيل نظام التحفيز'}</span>
            </button>
            {overview.enabled && (
              <button
                type="button"
                onClick={openAwardModal}
                className="h-9 px-3.5 text-xs font-bold text-white bg-brand hover:bg-brand-hover rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>منح وسام تقديري</span>
              </button>
            )}
          </div>
        )}
      </div>

      {!overview.enabled ? (
        <div className="bg-surface rounded-md border border-hairline p-10 text-center space-y-2">
          <Trophy className="w-8 h-8 text-ink-muted mx-auto" />
          <div className="text-sm font-bold text-ink">نظام التحفيز متوقف حالياً</div>
          <p className="text-xs text-ink-secondary">
            هذا النظام اختياري ويمكن لمدير المبيعات أو السوبر أدمن تفعيله في أي وقت من الزر أعلاه.
          </p>
        </div>
      ) : (
        <>
          {/* Transparency & Anti-Gaming Policy Bar */}
          <div className="bg-elevated border border-hairline rounded-md px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-ink-secondary">
                <ShieldCheck className="w-4 h-4 text-status-ok-text shrink-0" />
                <span>
                  <strong className="text-ink">معايير تقييم عادلة وشفافة:</strong> لا يعتمد الترتيب على حجم الصفقات فقط ولا يحسب عدد المكالمات الخام لمنع تسجيل أنشطة وهمية.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCriteria((prev) => !prev)}
                className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {showCriteria ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>{showCriteria ? 'إخفاء أوزان التقييم' : 'عرض معايير وأوزان التقييم'}</span>
              </button>
            </div>

            {showCriteria && (
              <div className="pt-2 border-t border-hairline grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {overview.criteria.map((c) => (
                  <div key={c.key} className="bg-surface rounded-lg border border-hairline p-2.5">
                    <div className="flex items-center justify-between text-xs font-bold text-ink">
                      <span>{c.label}</span>
                      <span className="font-mono tabular-nums text-brand">
                        {c.weightPercent}%
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-secondary mt-1 leading-snug">{c.explanation}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 6 Weekly Achievements */}
          <section className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-ink">إنجازات الأسبوع</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {overview.weeklyHighlights.map((hl) => (
                <div
                  key={hl.badgeCode}
                  className="p-3.5 rounded-lg border border-hairline bg-elevated space-y-1"
                >
                  <div className="text-[11px] font-semibold text-brand">{hl.title}</div>
                  <div className="text-sm font-extrabold text-ink">{hl.winnerRepName}</div>
                  <div className="text-xs text-ink-secondary font-mono tabular-nums">
                    {hl.metricSummary}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Transparent Multi-Factor Leaderboard */}
          <section className="bg-surface rounded-md border border-hairline overflow-hidden">
            <div className="px-4 py-3 border-b border-hairline">
              <h2 className="text-sm font-bold text-ink">ترتيب المندوبين (متعدد المعايير)</h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-elevated text-ink-secondary border-b border-hairline">
                    <th className="px-4 py-3 font-semibold">#</th>
                    <th className="px-4 py-3 font-semibold">المندوب</th>
                    <th className="px-4 py-3 font-semibold">التقييم الكلي</th>
                    <th className="px-4 py-3 font-semibold">التزام المتابعة</th>
                    <th className="px-4 py-3 font-semibold">معدل التحويل</th>
                    <th className="px-4 py-3 font-semibold">متوسط الاستجابة</th>
                    <th className="px-4 py-3 font-semibold">تعاقدات Odoo</th>
                    <th className="px-4 py-3 font-semibold">الأوسمة المكتسبة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {overview.leaderboard.map((row) => (
                    <tr
                      key={row.rep.id}
                      className={
                        row.rep.id === currentUser.id ? 'bg-brand-soft/60' : 'hover:bg-hover'
                      }
                    >
                      <td className="px-4 py-3 font-mono tabular-nums font-extrabold text-brand">
                        {row.rank}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-ink">{row.rep.fullName}</div>
                        <div className="text-[11px] text-ink-secondary">{row.teamName}</div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-extrabold text-ink">
                        {row.overallScore} / 100
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-status-ok-text font-semibold">
                        {row.followUpCompliancePct}%
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-semibold">
                        {row.conversionRatePct}%
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-ink-secondary">
                        {row.avgFirstResponseHours !== null ? `${row.avgFirstResponseHours}س` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-semibold text-ink">
                        {row.handedToOdooCount} صفقة
                      </td>
                      <td className="px-4 py-3 text-[11px] text-ink-secondary">
                        {row.earnedBadges.length > 0
                          ? row.earnedBadges.map((b) => GAMIFICATION_BADGES[b].title).join(' · ')
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Saved Recognition & Badges Log */}
          <section className="bg-surface rounded-md border border-hairline p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-brand" />
              <h2 className="text-sm font-bold text-ink">
                سجل الأوسمة التحفيزية الموثّقة ({overview.savedAchievements.length})
              </h2>
            </div>

            {overview.savedAchievements.length === 0 ? (
              <div className="text-xs text-ink-secondary">لا توجد أوسمة موثّقة بعد.</div>
            ) : (
              <div className="divide-y divide-hairline">
                {overview.savedAchievements.slice(0, 8).map((ach) => (
                  <div
                    key={ach.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-ink">
                        {ach.repName} <span className="text-ink-muted">·</span>{' '}
                        <span className="text-brand">{ach.badgeTitle}</span>
                      </div>
                      <div className="text-[11px] text-ink-secondary">{ach.evidenceNote}</div>
                    </div>
                    <div className="text-[11px] text-ink-secondary font-mono tabular-nums shrink-0">
                      {ach.periodLabel} · {formatEgyptDate(ach.awardedAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Award Badge Modal */}
      {awardModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveAward}
            className="bg-surface rounded-lg border border-hairline shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-ink">منح وسام تقديري لمندوب</h3>
              <button
                type="button"
                onClick={() => setAwardModalOpen(false)}
                aria-label="إغلاق"
                className="p-1.5 text-ink-secondary hover:text-ink rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-ink mb-1">المندوب</label>
                <select
                  value={awardRepId}
                  onChange={(e) => setAwardRepId(e.target.value)}
                  className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg"
                >
                  {overview.leaderboard.map((r) => (
                    <option key={r.rep.id} value={r.rep.id}>
                      {r.rep.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-ink mb-1">الوسام</label>
                <select
                  value={awardBadge}
                  onChange={(e) => setAwardBadge(e.target.value as GamificationBadgeCode)}
                  className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg"
                >
                  {(Object.keys(GAMIFICATION_BADGES) as GamificationBadgeCode[]).map((code) => (
                    <option key={code} value={code}>
                      {GAMIFICATION_BADGES[code].title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-ink mb-1">الفترة</label>
                <input
                  type="text"
                  value={awardPeriod}
                  onChange={(e) => setAwardPeriod(e.target.value)}
                  className="w-full h-9 px-3 bg-elevated border border-hairline rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-ink mb-1">سبب المنح (الدليل)</label>
                <textarea
                  rows={2}
                  value={awardNote}
                  onChange={(e) => setAwardNote(e.target.value)}
                  placeholder="مثال: حافظ على سرعة استجابة أقل من ساعة طوال الأسبوع"
                  className="w-full p-2.5 bg-elevated border border-hairline rounded-lg"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-hairline bg-elevated flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAwardModalOpen(false)}
                className="h-8 px-3.5 text-xs font-medium text-ink-secondary cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="h-8 px-4 text-xs font-bold text-white bg-brand hover:bg-brand-hover rounded-lg cursor-pointer"
              >
                منح الوسام
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
