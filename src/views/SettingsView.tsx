import React, { useState } from 'react';
import {
  Building2,
  Package,
  Shuffle,
  BellRing,
  Share2,
  Sparkles,
  RotateCcw,
  Save,
  Plus,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  Database,
  Layers,
} from 'lucide-react';
import { AssignmentMethod, Product } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { storageService } from '../services/storageService';
import { assignmentService } from '../services/assignmentService';
import { metaService } from '../services/metaService';
import { geminiService } from '../services/geminiService';
import { integrationsService } from '../services/integrationsService';
import {
  ALL_PIPELINE_STAGES,
  formatEgyptDateTime,
  LOSS_REASON_LABELS,
  PIPELINE_STAGE_META,
} from '../utils/formatters';

type SettingsSection =
  | 'company'
  | 'products'
  | 'pipeline'
  | 'assignment'
  | 'automation'
  | 'meta'
  | 'gemini'
  | 'integrations'
  | 'demo';

export function SettingsView() {
  const { currentUser } = useAuth();
  const { db, setDatabase, resetDemoData, runAutomationCheck, notify } = useCRM();

  const [section, setSection] = useState<SettingsSection>('company');

  // Company form
  const [companyName, setCompanyName] = useState(db.companySettings.name);
  const [primaryPhone, setPrimaryPhone] = useState(db.companySettings.primaryPhone);
  const [secondaryPhone, setSecondaryPhone] = useState(db.companySettings.secondaryPhone);
  const [defaultPaymentTerms, setDefaultPaymentTerms] = useState(
    db.companySettings.defaultPaymentTerms
  );
  const [defaultDeliveryTerms, setDefaultDeliveryTerms] = useState(
    db.companySettings.defaultDeliveryTerms
  );

  // Add Product form (STRICTLY no fixed price field!)
  const [newProdName, setNewProdName] = useState('');
  const [newProdCategory, setNewProdCategory] = useState('طوب أسمنتي');
  const [newProdDimensions, setNewProdDimensions] = useState('');
  const [newProdUnit, setNewProdUnit] = useState('ألف طوبة');
  const [newProdDesc, setNewProdDesc] = useState('');

  // Meta non-secret settings (NO Access Token / Verify Token inputs in frontend!)
  const [metaAppId, setMetaAppId] = useState(db.metaSettings.appId);
  const [metaPageId, setMetaPageId] = useState(db.metaSettings.pageId);
  const [metaWebhookUrl, setMetaWebhookUrl] = useState(db.metaSettings.backendWebhookEndpoint);

  // Gemini backend proxy config (NO API key input in frontend!)
  const [geminiProxyUrl, setGeminiProxyUrl] = useState(db.geminiSettings.backendProxyEndpoint);
  const [geminiModel, setGeminiModel] = useState(db.geminiSettings.preferredModel);

  // Inline confirmation for Reset Demo Data (never use window.confirm)
  const [confirmReset, setConfirmReset] = useState(false);

  if (!currentUser) return null;

  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    const next = storageService.updateDatabase((state) => ({
      ...state,
      companySettings: {
        ...state.companySettings,
        name: companyName.trim() || state.companySettings.name,
        primaryPhone: primaryPhone.trim() || '01118098886',
        secondaryPhone: secondaryPhone.trim() || '01006706626',
        defaultPaymentTerms: defaultPaymentTerms.trim(),
        defaultDeliveryTerms: defaultDeliveryTerms.trim(),
      },
    }));
    setDatabase(next);
    notify('تم حفظ إعدادات شركة مراسي بلس بنجاح.');
  };

  const handleAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProdName.trim()) {
      notify('يرجى إدخال اسم المنتج الأسمنتي.', 'error');
      return;
    }
    const prod: Product = {
      id: `PRD-${String(db.products.length + 1).padStart(2, '0')}-${Date.now().toString().slice(-3)}`,
      name: newProdName.trim(),
      category: newProdCategory.trim() || 'منتجات أسمنتية',
      dimensions: newProdDimensions.trim() || 'حسب الطلب',
      unit: newProdUnit.trim() || 'ألف طوبة',
      description: newProdDesc.trim() || 'تسعير خاص عبر عروض الأسعار فقط.',
      status: 'active',
      isDemo: true,
    };
    const next = storageService.updateDatabase((state) => ({
      ...state,
      products: [...state.products, prod],
    }));
    setDatabase(next);
    setNewProdName('');
    setNewProdDimensions('');
    setNewProdDesc('');
    notify('تمت إضافة المنتج إلى الكتالوج الداخلي (بدون سعر ثابت منشور).');
  };

  const handleToggleProductStatus = (prodId: string) => {
    const next = storageService.updateDatabase((state) => ({
      ...state,
      products: state.products.map((p) =>
        p.id === prodId ? { ...p, status: p.status === 'active' ? 'inactive' : 'active' } : p
      ),
    }));
    setDatabase(next);
    notify('تم تحديث حالة المنتج.');
  };

  const handleAssignmentChange = (method: AssignmentMethod) => {
    const next = assignmentService.updateMethod(method);
    setDatabase(next);
    notify('تم تحديث طريقة توزيع العملاء التلقائي بنجاح.');
  };

  const handleToggleAutomation = (
    key: keyof typeof db.companySettings.automationEnabled
  ) => {
    const next = storageService.updateDatabase((state) => ({
      ...state,
      companySettings: {
        ...state.companySettings,
        automationEnabled: {
          ...state.companySettings.automationEnabled,
          [key]: !state.companySettings.automationEnabled[key],
        },
      },
    }));
    setDatabase(next);
    notify('تم تحديث قاعدة الأتمتة المحلية.');
  };

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    const next = metaService.saveNonSecretSettings({
      appId: metaAppId,
      pageId: metaPageId,
      backendWebhookEndpoint: metaWebhookUrl,
    });
    setDatabase(next);
    notify('تم حفظ معرّفات Meta غير الحساسة محلياً. التوكنات السرية تُدار على Backend فقط.', 'info');
  };

  const handleTestMeta = () => {
    const res = metaService.testConnection();
    setDatabase(res.db);
    notify(res.message, 'info');
  };

  const handleDemoMetaSync = () => {
    const res = metaService.runDemoSync(currentUser);
    setDatabase(res.db);
    notify(
      res.imported > 0
        ? `مزامنة Meta التجريبية (DEMO): تم استيراد ${res.imported} عميل محتمل جديد وتوزيعهم وإنشاء مهام أول تواصل.`
        : `مزامنة Meta التجريبية (DEMO): كل العملاء التجريبيين (${res.duplicates}) موجودون مسبقاً ومنع النظام تكرارهم.`,
      'success'
    );
  };

  const handleSaveGemini = (e: React.FormEvent) => {
    e.preventDefault();
    const next = geminiService.saveProxyConfig({
      backendProxyEndpoint: geminiProxyUrl,
      preferredModel: geminiModel,
    });
    setDatabase(next);
    notify('تم حفظ إعدادات المسار الوسيط (Backend Proxy) لـ Gemini.');
  };

  const handleTestGemini = () => {
    const res = geminiService.testBackendProxy();
    setDatabase(res.db);
    notify(res.message, 'info');
  };

  const [geminiHealthMsg, setGeminiHealthMsg] = useState<string | null>(null);

  const handleCheckServerProxy = async () => {
    const res = await integrationsService.checkGeminiServerHealth();
    if (res.ok && res.geminiConfigured) {
      const msg = `الخادم الوسيط يعمل بنجاح (النموذج: ${res.model ?? 'gemini-4-hydrogen'}) — المفتاح محمي على السيرفر فقط.`;
      setGeminiHealthMsg(msg);
      notify(msg, 'success');
    } else {
      const msg = res.error ?? 'الخادم الوسيط متاح لكن مفتاح GEMINI_API_KEY غير مهيأ على الخادم.';
      setGeminiHealthMsg(msg);
      notify(msg, 'info');
    }
  };

  const integrationStatuses = integrationsService.getIntegrationStatuses(db);

  const storageSizeKB = storageService.getStorageSizeKB();

  const MENU: { id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'company', label: 'بيانات الشركة والتسعير', icon: Building2 },
    { id: 'products', label: 'كتالوج المنتجات', icon: Package },
    { id: 'pipeline', label: 'المراحل وأسباب الخسارة', icon: Layers },
    { id: 'assignment', label: 'قواعد توزيع العملاء', icon: Shuffle },
    { id: 'automation', label: 'قواعد التنبيهات والأتمتة', icon: BellRing },
    { id: 'meta', label: 'تكامل Meta Lead Ads', icon: Share2 },
    { id: 'gemini', label: 'إعدادات Gemini AI', icon: Sparkles },
    { id: 'integrations', label: 'التكاملات وجاهزية الـ Backend', icon: Database },
    { id: 'demo', label: 'إعادة ضبط البيانات التجريبية', icon: RotateCcw },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-ink">
          إعدادات النظام — MARASI PLUS CRM
        </h1>
        <p className="text-xs text-ink-secondary mt-0.5">
          إعدادات الشركة، الكتالوج بدون أسعار منشورة، التوزيع التلقائي، الأتمتة، وتجهيز الربط المستقبلي مع Meta وGemini عبر Backend
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Settings Sub-nav */}
        <aside className="lg:col-span-3 bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-2.5 space-y-1">
          {MENU.map((m) => {
            const Icon = m.icon;
            const active = section === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSection(m.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-md text-xs font-bold text-right transition-colors cursor-pointer ${
                  active
                    ? 'bg-brand-soft text-brand'
                    : 'text-ink-secondary hover:bg-hover hover:text-ink'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Settings Body */}
        <div className="lg:col-span-9 space-y-5">
          {/* 1. Company Settings */}
          {section === 'company' && (
            <form
              onSubmit={handleSaveCompany}
              className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6 space-y-4 text-xs"
            >
              <h2 className="text-base font-extrabold text-ink">بيانات الشركة والسياسة التجارية</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">اسم الشركة</label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">الدولة والعملة والمنطقة الزمنية</label>
                  <input
                    type="text"
                    disabled
                    value="جمهورية مصر العربية · EGP · Africa/Cairo"
                    className="w-full h-10 px-3 rounded-md border border-hairline bg-elevated text-ink-secondary"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">رقم التواصل الرسمي (1)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={primaryPhone}
                    onChange={(e) => setPrimaryPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">رقم التواصل الرسمي (2)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={secondaryPhone}
                    onChange={(e) => setSecondaryPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-ink-secondary mb-1">شروط السداد الافتراضية في عروض الأسعار</label>
                <input
                  type="text"
                  value={defaultPaymentTerms}
                  onChange={(e) => setDefaultPaymentTerms(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-ink-secondary mb-1">شروط التوريد الافتراضية</label>
                <input
                  type="text"
                  value={defaultDeliveryTerms}
                  onChange={(e) => setDefaultDeliveryTerms(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                />
              </div>

              <div className="p-3.5 rounded-md bg-brand-soft border border-brand-border text-ink">
                <strong>سياسة التسعير المفعّلة:</strong> يُمنع عرض أو حفظ أسعار ثابتة ومنشورة للمنتجات الأسمنتية. يتم تحديد السعر لكل عميل عبر عرض سعر مستقل فقط.
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="h-9 px-5 rounded-md bg-brand hover:bg-brand-hover text-white font-bold inline-flex items-center gap-2 cursor-pointer shadow-xs"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ إعدادات الشركة</span>
                </button>
              </div>
            </form>
          )}

          {/* 2. Products Catalog (No fixed prices) */}
          {section === 'products' && (
            <div className="space-y-4">
              <div className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6">
                <h2 className="text-base font-extrabold text-ink mb-1">
                  كتالوج المنتجات الأسمنتية ({db.products.length})
                </h2>
                <p className="text-xs text-ink-secondary mb-4">
                  بدون أسعار ثابتة أو منشورة — التسعير يتم داخل عروض الأسعار الخاصة فقط.
                </p>

                <div className="divide-y divide-hairline">
                  {db.products.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-bold text-ink">{p.name}</div>
                        <div className="text-[11px] text-ink-secondary">
                          {p.category} · المقاس: {p.dimensions} · الوحدة: {p.unit}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleProductStatus(p.id)}
                        className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                          p.status === 'active'
                            ? 'bg-status-ok-bg text-status-ok-text'
                            : 'bg-elevated text-ink-secondary'
                        }`}
                      >
                        {p.status === 'active' ? 'مفعّل' : 'موقوف'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleAddProduct}
                className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6 space-y-3 text-xs"
              >
                <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-brand" />
                  <span>إضافة منتج جديد للكتالوج (بدون سعر ثابت)</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={newProdName}
                    onChange={(e) => setNewProdName(e.target.value)}
                    placeholder="اسم المنتج (مثال: بردورة حدائق 50×25×12 سم)"
                    className="h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newProdCategory}
                    onChange={(e) => setNewProdCategory(e.target.value)}
                    placeholder="التصنيف"
                    className="h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newProdDimensions}
                    onChange={(e) => setNewProdDimensions(e.target.value)}
                    placeholder="الأبعاد والمقاس"
                    className="h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newProdUnit}
                    onChange={(e) => setNewProdUnit(e.target.value)}
                    placeholder="وحدة القياس (ألف طوبة / متر مربع / قطعة)"
                    className="h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                  />
                </div>
                <input
                  type="text"
                  value={newProdDesc}
                  onChange={(e) => setNewProdDesc(e.target.value)}
                  placeholder="وصف فني مختصر"
                  className="w-full h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-md bg-brand hover:bg-brand-hover text-white font-bold cursor-pointer"
                  >
                    إضافة للكتالوج
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 3. Pipeline Stages & Loss Reasons */}
          {section === 'pipeline' && (
            <div className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6 space-y-5 text-xs">
              <div>
                <h2 className="text-base font-extrabold text-ink mb-3">
                  مراحل مسار المبيعات المعتمدة ({ALL_PIPELINE_STAGES.length})
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {ALL_PIPELINE_STAGES.map((st, idx) => (
                    <div key={st} className="p-3 rounded-md bg-elevated border border-hairline">
                      <div className="text-[10px] font-mono text-ink-secondary">مرحلة #{idx + 1}</div>
                      <div className="font-bold text-ink mt-0.5">{PIPELINE_STAGE_META[st].label}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h2 className="text-base font-extrabold text-ink mb-3">
                  أسباب خسارة الفرص الإلزامية (10 أسباب)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Object.entries(LOSS_REASON_LABELS).map(([code, label]) => (
                    <div
                      key={code}
                      className="px-3.5 py-2.5 rounded-md bg-status-danger-bg border border-status-danger-border text-status-danger-text font-semibold"
                    >
                      {label}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 4. Assignment Engine */}
          {section === 'assignment' && (
            <div className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6 space-y-4 text-xs">
              <h2 className="text-base font-extrabold text-ink">محرك توزيع العملاء الجدد (Assignment Engine)</h2>
              <p className="text-ink-secondary">
                تُطبق الطريقة المختارة فوراً على أي عميل جديد يتم تسجيله يدوياً أو عبر مزامنة Meta التجريبية.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(
                  [
                    {
                      id: 'region',
                      title: 'التوزيع حسب المنطقة الجغرافية',
                      desc: 'إسناد تلقائي للمندوب النشط المسؤول عن منطقة العميل والأقل حملاً، مع التحويل لـ Round Robin إذا لم يوجد تطابق.',
                    },
                    {
                      id: 'round_robin',
                      title: 'التوزيع التلقائي Round Robin',
                      desc: 'توزيع متوازن بالتناوب بين المندوبين النشطين ضمن الحد الأقصى لعدد العملاء لكل مندوب.',
                    },
                    {
                      id: 'manual',
                      title: 'التوزيع اليدوي',
                      desc: 'يُحفظ العميل الجديد في قائمة «غير الموزعين» لحين قيام مدير المبيعات بإسناده يدوياً.',
                    },
                  ] as const
                ).map((opt) => {
                  const active = db.assignmentSettings.method === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleAssignmentChange(opt.id)}
                      className={`p-4 rounded-lg border text-right transition-all cursor-pointer ${
                        active
                          ? 'bg-brand-soft border-brand-border shadow-xs'
                          : 'bg-surface border-hairline hover:border-hairline-strong'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-bold text-ink">{opt.title}</span>
                        {active && <CheckCircle2 className="w-4 h-4 text-brand" />}
                      </div>
                      <p className="text-[11px] text-ink-secondary leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. Automation Rules */}
          {section === 'automation' && (
            <div className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-ink">
                    قواعد التنبيهات والأتمتة المحلية (5 قواعد بدون تكرار)
                  </h2>
                  <p className="text-ink-secondary mt-0.5">
                    تعمل محلياً داخل التطبيق وتُنشئ مهام متابعة تلقائية مع منع التكرار.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => runAutomationCheck(false)}
                  className="h-9 px-4 rounded-md bg-brand hover:bg-brand-hover text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>فحص وتشغيل القواعد الآن</span>
                </button>
              </div>

              <div className="divide-y divide-hairline">
                {(
                  [
                    {
                      key: 'quoteNoReply48h',
                      title: 'متابعة عرض سعر بلا رد بعد 48 ساعة',
                      desc: 'إنشاء مهمة متابعة عاجلة للمندوب عند مرور 48 ساعة على عرض صادر بدون رد العميل.',
                    },
                    {
                      key: 'inactiveCustomer14d',
                      title: 'تنشيط عميل نشط بلا تواصل منذ 14 يوماً',
                      desc: 'إنشاء مهمة تواصل تلقائية للعملاء النشطين المنقطعين لأكثر من أسبوعين.',
                    },
                    {
                      key: 'paymentDueCollection',
                      title: 'مهمة تحصيل للدفعات المستحقة اليوم أو المتأخرة',
                      desc: 'توليد مهمة تحصيل آلية لأي دفعة مستحقة اليوم أو تجاوزت تاريخ الاستحقاق.',
                    },
                    {
                      key: 'quoteExpiredAlert',
                      title: 'تنبيه ومهمة مراجعة عند انتهاء صلاحية عرض السعر',
                      desc: 'تحويل حالة العرض ومطالبة المندوب بتجديد العرض أو تسجيل سبب الخسارة.',
                    },
                    {
                      key: 'approachingDelivery',
                      title: 'تذكير تأكيد جاهزية النقل قبل موعد التوريد',
                      desc: 'إنشاء مهمة متابعة تسليم قبل موعد التوريد المجدول بـ 48 ساعة.',
                    },
                  ] as const
                ).map((rule) => {
                  const enabled = db.companySettings.automationEnabled[rule.key];
                  return (
                    <div key={rule.key} className="py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <div className="font-bold text-ink">{rule.title}</div>
                        <div className="text-[11px] text-ink-secondary mt-0.5">{rule.desc}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleAutomation(rule.key)}
                        className={`px-3.5 py-1.5 rounded-md font-bold cursor-pointer shrink-0 ${
                          enabled
                            ? 'bg-brand-soft text-brand'
                            : 'bg-elevated text-ink-secondary'
                        }`}
                      >
                        {enabled ? 'مفعّلة' : 'موقوفة'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 6. Meta Integration (Honest, Backend-Ready, No Secret Token Storage!) */}
          {section === 'meta' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg bg-status-warn-bg border border-status-warn-border p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-status-warn-text shrink-0 mt-0.5" />
                <div className="text-status-warn-text leading-relaxed">
                  <strong className="text-status-warn-text">حالة التكامل: غير متصل فعلياً (يتطلب خادم Backend).</strong>
                  <div className="mt-1">
                    النسخة الحالية Frontend تجريبية فقط. الربط الحقيقي مع Facebook Lead Ads وInstant Forms وMessenger يتطلب خادم Backend لإدارة Meta OAuth، وتخزين <code>META_ACCESS_TOKEN</code> و<code>WEBHOOK_VERIFY_TOKEN</code> بشكل مشفّر، والتحقق من توقيع Webhook.
                  </div>
                </div>
              </div>

              <form
                onSubmit={handleSaveMeta}
                className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-ink">
                    إعدادات Meta (معرّفات عامة غير سرية + مزامنة تجريبية)
                  </h2>
                  <span className="font-mono text-[11px] font-bold text-status-warn-text bg-status-warn-bg px-2.5 py-1 rounded-lg">
                    وضع تجريبي (DEMO)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-ink-secondary mb-1">Meta App ID (معرّف عام)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={metaAppId}
                      onChange={(e) => setMetaAppId(e.target.value)}
                      placeholder="123456789012345"
                      className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-ink-secondary mb-1">Facebook Page ID (معرّف عام)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={metaPageId}
                      onChange={(e) => setMetaPageId(e.target.value)}
                      placeholder="987654321098765"
                      className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    مسار Backend Webhook المستقبلي
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={metaWebhookUrl}
                    onChange={(e) => setMetaWebhookUrl(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                  />
                </div>

                <div className="p-3.5 rounded-md bg-elevated border border-hairline flex items-start gap-2.5 text-ink-secondary">
                  <ShieldCheck className="w-4 h-4 text-status-ok-text shrink-0 mt-0.5" />
                  <div>
                    <strong>سياسة الأمان:</strong> لا يتم طلب أو حفظ <code>Page Access Token</code> أو <code>Webhook Verify Token</code> في المتصفح أو LocalStorage. يتم ضبطها حصراً كمتغيرات بيئة سرية على خادم الـ Backend.
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleTestMeta}
                      className="h-9 px-4 rounded-md border border-hairline hover:border-hairline-strong text-ink font-bold cursor-pointer"
                    >
                      اختبار الاتصال (Test Connection)
                    </button>
                    <button
                      type="button"
                      onClick={handleDemoMetaSync}
                      className="h-9 px-4 rounded-md bg-[#16A34A] hover:bg-[#15803D] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>تشغيل مزامنة تجريبية (Demo Sync)</span>
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="h-9 px-5 rounded-md bg-brand hover:bg-brand-hover text-white font-bold cursor-pointer"
                  >
                    حفظ المعرّفات العامة
                  </button>
                </div>
              </form>

              {/* Integration Logs */}
              <div className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-ink">سجل مزامنة واتصال Meta</h3>
                  <span className="font-mono text-[11px] text-ink-secondary">
                    إجمالي المستورد تجريبياً: {db.metaSettings.importedLeadsCount}
                  </span>
                </div>
                <div className="divide-y divide-hairline">
                  {db.metaSettings.logs.map((log) => (
                    <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-ink">{log.details}</div>
                        <div className="text-[11px] text-ink-secondary mt-0.5">
                          المصدر: {log.source} · {formatEgyptDateTime(log.timestamp)}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          log.status === 'demo_success' ? 'text-status-ok-text' : 'text-status-warn-text'
                        }`}
                      >
                        {log.status === 'demo_success' ? 'نجاح DEMO' : 'يتطلب Backend'}
                      </span>
                    </div>
                  ))}
                  {db.metaSettings.logs.length === 0 && (
                    <div className="py-6 text-center text-ink-secondary">لا توجد سجلات بعد.</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 7. Gemini Settings (Strictly Backend Proxy — NO API Key input!) */}
          {section === 'gemini' && (
            <form
              onSubmit={handleSaveGemini}
              className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6 space-y-4 text-xs"
            >
              <h2 className="text-base font-extrabold text-ink">
                إعدادات ربط Gemini AI عبر خادم Backend وسيط
              </h2>

              <div className="p-4 rounded-md bg-status-warn-bg border border-status-warn-border text-status-warn-text leading-relaxed">
                <strong>حالة الربط: غير متصل بـ Gemini Live API.</strong> يعمل النظام حالياً بمحرك تحليل محلي تجريبي (DEMO). لحماية مفتاح <code>GEMINI_API_KEY</code>، يُمنع إدخال أو تخزين مفاتيح API داخل المتصفح أو LocalStorage؛ يجب استدعاء Gemini حصراً عبر مسار Backend Proxy آمن.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    مسار الـ Backend Proxy المستقبلي
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={geminiProxyUrl}
                    onChange={(e) => setGeminiProxyUrl(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">النموذج المقترح على السيرفر</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={geminiModel}
                    onChange={(e) => setGeminiModel(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              {db.geminiSettings.lastTestMessage && (
                <div className="p-3 rounded-md bg-elevated border border-hairline text-ink-secondary">
                  <strong>آخر فحص ({formatEgyptDateTime(db.geminiSettings.lastTestedAt)}): </strong>
                  {db.geminiSettings.lastTestMessage}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleTestGemini}
                  className="h-9 px-4 rounded-md border border-hairline hover:border-hairline-strong text-ink font-bold cursor-pointer"
                >
                  اختبار مسار الـ Backend
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-md bg-brand hover:bg-brand-hover text-white font-bold cursor-pointer"
                >
                  حفظ إعدادات المسار
                </button>
              </div>
            </form>
          )}

          {/* 8. Demo Reset & LocalStorage Stats */}
          {section === 'demo' && (
            <div className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6 space-y-5 text-xs">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-md bg-brand-soft text-brand flex items-center justify-center">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-ink">
                    التخزين المحلي (LocalStorage) وإعادة ضبط البيانات التجريبية
                  </h2>
                  <p className="text-ink-secondary">
                    تُحفظ جميع تعديلاتك محلياً على هذا المتصفح فقط (حجم البيانات الحالي:{' '}
                    <span className="font-mono font-bold text-ink">{storageSizeKB} KB</span>)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-3 rounded-md bg-elevated">
                  <div className="text-[11px] text-ink-secondary">العملاء</div>
                  <div className="text-lg font-extrabold font-mono text-ink">{db.customers.length}</div>
                </div>
                <div className="p-3 rounded-md bg-elevated">
                  <div className="text-[11px] text-ink-secondary">طلبات عروض الأسعار</div>
                  <div className="text-lg font-extrabold font-mono text-ink">{db.quotes.length}</div>
                </div>
                <div className="p-3 rounded-md bg-elevated">
                  <div className="text-[11px] text-ink-secondary">تم تسليمها إلى Odoo</div>
                  <div className="text-lg font-extrabold font-mono text-status-ok-text">
                    {db.customers.filter((c) => c.stage === 'handed_to_odoo').length}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-elevated">
                  <div className="text-[11px] text-ink-secondary">المهام</div>
                  <div className="text-lg font-extrabold font-mono text-ink">{db.tasks.length}</div>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-status-danger-bg border border-status-danger-border space-y-3">
                <div className="font-bold text-status-danger-text">
                  إعادة جميع البيانات إلى الوضع التجريبي الأصلي (Reset Seed Data)
                </div>
                <p className="text-status-danger-text leading-relaxed">
                  سيؤدي هذا الإجراء إلى حذف جميع التعديلات المحلية واستعادة البيانات التجريبية الأصلية لعملاء السوشيال ميديا وطلبات عروض الأسعار (بدون أسعار) والمهام وسجلات تسليم Odoo.
                </p>

                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="h-9 px-4 rounded-md bg-brand hover:bg-brand-hover text-white font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>إعادة البيانات للوضع التجريبي الأصلي</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        resetDemoData();
                        setConfirmReset(false);
                      }}
                      className="h-9 px-4 rounded-md bg-brand text-white font-bold cursor-pointer"
                    >
                      تأكيد إعادة الضبط الآن
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="h-9 px-4 rounded-md bg-surface border border-hairline text-ink-secondary font-semibold cursor-pointer"
                    >
                      تراجع
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Integrations & Backend Readiness (Section 19) */}
          {section === 'integrations' && (
            <div className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-6 space-y-5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-hairline">
                <div>
                  <h2 className="text-base font-extrabold text-ink">
                    واجهات التكامل وجاهزية الـ Backend (Service Layer)
                  </h2>
                  <p className="text-ink-secondary mt-1 leading-relaxed">
                    طبقة الخدمات مفصولة بالكامل عن الواجهة وجاهزة للربط مع Backend حقيقي. لا توجد أي مفاتيح API في الواجهة أو LocalStorage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCheckServerProxy}
                  className="h-9 px-3.5 rounded-md bg-brand hover:bg-brand-hover text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>فحص خادم Gemini الوسيط</span>
                </button>
              </div>

              {geminiHealthMsg && (
                <div className="p-3 rounded-md bg-status-ok-bg border border-status-ok-border text-status-ok-text font-semibold">
                  {geminiHealthMsg}
                </div>
              )}

              <div className="divide-y divide-hairline">
                {integrationStatuses.map((item) => (
                  <div key={item.key} className="py-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-ink">{item.name}</span>
                      <span
                        className={`text-[11px] font-semibold ${
                          item.mode === 'server_proxy_ready'
                            ? 'text-status-ok-text'
                            : item.mode === 'backend_proxy_required'
                              ? 'text-status-warn-text'
                              : 'text-ink-secondary'
                        }`}
                      >
                        {item.modeLabel}
                      </span>
                    </div>
                    <div dir="ltr" className="text-[11px] font-mono text-brand text-right">
                      {item.endpointOrTarget}
                    </div>
                    <p className="text-ink-secondary leading-relaxed">{item.securityNote}</p>
                    <div className="text-[11px] text-ink-secondary">
                      {item.capabilities.join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
