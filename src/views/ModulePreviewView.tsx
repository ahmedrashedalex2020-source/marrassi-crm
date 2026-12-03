import React, { useMemo } from 'react';
import {
  Flame,
  CalendarClock,
  MapPin,
  Target,
  Award,
  Bot,
  ShieldQuestion,
  MessageSquareText,
  TrendingUp,
  Database,
  ArrowUpLeft,
} from 'lucide-react';
import { ActiveNavSection } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { customerService } from '../services/customerService';
import { commandCenterService } from '../services/commandCenterService';
import {
  formatEgyptDate,
  formatPercent,
  PIPELINE_STAGE_META,
} from '../utils/formatters';

interface ModulePreviewProps {
  section: ActiveNavSection;
}

const MODULE_INFO: Record<
  string,
  {
    title: string;
    subtitle: string;
    kpiLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    primaryTarget: ActiveNavSection;
    primaryTargetLabel: string;
  }
> = {
  hot_leads: {
    title: 'العملاء ذات الأولوية — Hot Leads',
    subtitle: 'الفرص عالية الاهتمام وفي مراحل التفاوض وطلبات العروض العاجلة',
    kpiLabel: 'العملاء الساخنة في النطاق الحالي',
    icon: Flame,
    primaryTarget: 'pipeline',
    primaryTargetLabel: 'فتح مسار المبيعات',
  },
  followup_planner: {
    title: 'مخطط المتابعات — Follow-up Planner',
    subtitle: 'جدولة ومتابعة مواعيد التواصل القادمة لتقليل نسيان العملاء',
    kpiLabel: 'عملاء لديهم متابعات مجدولة',
    icon: CalendarClock,
    primaryTarget: 'my_daily_tasks',
    primaryTargetLabel: 'فتح خطة يومي',
  },
  field_sales: {
    title: 'إدارة الزيارات الميدانية — Field Sales',
    subtitle: 'تخطيط ومتابعة زيارات المواقع والمصانع والمقاولين',
    kpiLabel: 'مهام وزيارات ميدانية مسجلة',
    icon: MapPin,
    primaryTarget: 'tasks',
    primaryTargetLabel: 'فتح مركز المهام',
  },
  sales_targets: {
    title: 'مستهدفات المبيعات — Sales Targets',
    subtitle: 'متابعة المستهدفات الشهرية للشركة والفِرق والمندوبين',
    kpiLabel: 'نسبة تحقيق المستهدف الحالي',
    icon: Target,
    primaryTarget: 'command_center',
    primaryTargetLabel: 'فتح مركز القيادة',
  },
  performance_center: {
    title: 'تقييم أداء المندوبين — Performance Center',
    subtitle: 'مقارنة شاملة للالتزام بالمتابعة، التحويل، وزمن الاستجابة',
    kpiLabel: 'المندوبون النشطون بالتقييم',
    icon: Award,
    primaryTarget: 'reports',
    primaryTargetLabel: 'فتح التقارير التفصيلية',
  },
  ai_sales_coach: {
    title: 'مساعد البيع الذكي — AI Sales Coach',
    subtitle: 'توصيات تكتيكية مبنية على سجل الفرص والأنشطة المسجلة (وضع DEMO)',
    kpiLabel: 'فرص نشطة قابلة للتوجيه',
    icon: Bot,
    primaryTarget: 'my_daily_tasks',
    primaryTargetLabel: 'العودة لخطة يومي',
  },
  objections_library: {
    title: 'مكتبة الاعتراضات — Sales Objections Library',
    subtitle: 'أبرز اعتراضات عملاء مواد البناء وطرق الرد الاحترافية (بدون نشر أسعار)',
    kpiLabel: 'اعتراضات شائعة موثقة',
    icon: ShieldQuestion,
    primaryTarget: 'customers',
    primaryTargetLabel: 'استعراض العملاء',
  },
  sales_templates: {
    title: 'مكتبة رسائل البيع — Sales Templates',
    subtitle: 'رسائل واتساب ومتابعة جاهزة لعملاء مراسي بلس بدون أي أرقام أسعار منشورة',
    kpiLabel: 'قوالب تواصل جاهزة',
    icon: MessageSquareText,
    primaryTarget: 'lead_inbox',
    primaryTargetLabel: 'الذهاب لصندوق العملاء',
  },
  sales_forecast: {
    title: 'التنبؤ بالتعاقدات — Sales Forecast',
    subtitle: 'تقدير العملاء المحتملين المتوقع حسم تعاقدهم وتسليمهم إلى Odoo بناءً على مراحل المسار',
    kpiLabel: 'عملاء في مرحلة التفاوض وطلب العرض',
    icon: TrendingUp,
    primaryTarget: 'command_center',
    primaryTargetLabel: 'فتح مركز القيادة',
  },
  data_quality: {
    title: 'جودة البيانات — Data Quality Center',
    subtitle: 'فحص اكتمال أرقام الهاتف، العناوين، الإسناد، وسجل المتابعات',
    kpiLabel: 'سجلات تحتاج استكمال بيانات',
    icon: Database,
    primaryTarget: 'customers',
    primaryTargetLabel: 'تنظيف سجل العملاء',
  },
};

export function ModulePreviewView({ section }: ModulePreviewProps) {
  const { currentUser, canViewSection } = useAuth();
  const { db, navigateTo, openCustomerProfile } = useCRM();

  const meta = MODULE_INFO[section] ?? MODULE_INFO.hot_leads;
  const Icon = meta.icon;

  const accessibleCustomers = useMemo(() => {
    if (!currentUser) return [];
    return customerService.getAccessibleCustomers(db, currentUser);
  }, [db, currentUser]);

  if (!currentUser) return null;

  const activeLeads = accessibleCustomers.filter(
    (c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost'
  );
  const hotLeads = activeLeads.filter((c) => commandCenterService.isHotLead(c));
  const incompleteCustomers = activeLeads.filter(
    (c) => !c.address || !c.assignedRepId || !c.lastContactAt
  );
  const repMetrics = commandCenterService.computeRepComparison(db, currentUser);

  const listToDisplay =
    section === 'hot_leads' || section === 'sales_forecast' || section === 'ai_sales_coach'
      ? hotLeads
      : section === 'data_quality'
        ? incompleteCustomers
        : activeLeads.slice(0, 8);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ink flex items-center gap-2">
            <Icon className="w-6 h-6 text-brand" />
            <span>{meta.title}</span>
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">{meta.subtitle}</p>
        </div>

        {canViewSection(meta.primaryTarget) && (
          <button
            type="button"
            onClick={() => navigateTo(meta.primaryTarget)}
            className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            <span>{meta.primaryTargetLabel}</span>
            <ArrowUpLeft className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Live Target Overview when viewing sales_targets */}
      {section === 'sales_targets' ? (
        <section className="bg-surface rounded-lg border border-hairline overflow-hidden">
          <div className="px-5 py-4 border-b border-hairline">
            <h2 className="text-sm font-bold text-ink">مستهدفات الشهر الحالي (بيانات فعلية من قاعدة النظام)</h2>
          </div>
          <div className="divide-y divide-hairline">
            {db.salesTargets.map((t) => {
              const repRow = t.ownerId
                ? repMetrics.find((r) => r.repId === t.ownerId)
                : null;
              return (
                <div key={t.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-ink">{t.ownerName}</div>
                    <div className="text-ink-secondary mt-0.5">
                      الشهر: <span className="font-mono">{t.monthKey}</span> · تعاقدات (Odoo) مستهدفة:{' '}
                      <span className="font-mono">{t.targetOrdersCount}</span> · طلبات عروض:{' '}
                      <span className="font-mono">{t.targetQuotesCount}</span>
                    </div>
                  </div>
                  <div className="text-left">
                    <div className="font-mono font-bold text-brand">
                      {t.targetOrdersCount} تعاقد · {t.targetQuotesCount} طلب عرض
                    </div>
                    {repRow && (
                      <div className="text-[11px] font-mono text-status-ok-text">
                        التحويل إلى Odoo: {formatPercent(repRow.conversionRate)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        /* Live Connected Records List */
        <section className="bg-surface rounded-lg border border-hairline overflow-hidden">
          <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink">
              {meta.kpiLabel}: <span className="font-mono text-brand">{listToDisplay.length}</span>
            </h2>
            <span className="text-[11px] text-ink-secondary">
              سيتم التوسع التفصيلي في الدفعات القادمة مع بقاء جميع السجلات الحية متاحة هنا
            </span>
          </div>

          <div className="divide-y divide-hairline">
            {listToDisplay.slice(0, 10).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => openCustomerProfile(c.id)}
                className="w-full p-4 text-right hover:bg-hover flex flex-wrap items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-ink truncate">
                    {c.companyName} — {c.fullName}
                  </div>
                  <div className="text-xs text-ink-secondary mt-0.5">
                    {c.region} · {PIPELINE_STAGE_META[c.stage].label} · الكمية التقديرية:{' '}
                    {c.estimatedQuantity} {c.estimatedUnit}
                  </div>
                </div>
                <div className="text-left text-xs text-ink-secondary">
                  <div>آخر تواصل: {formatEgyptDate(c.lastContactAt)}</div>
                  <div className="text-brand font-semibold mt-0.5">فتح الملف الكامل</div>
                </div>
              </button>
            ))}

            {listToDisplay.length === 0 && (
              <div className="p-10 text-center text-sm text-ink-secondary">
                لا توجد سجلات مطابقة حالياً في هذا القسم.
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
