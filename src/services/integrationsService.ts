import { CRMDatabase } from '../types/models';
import { generateUUID } from '../utils/formatters';

export type IntegrationKey =
  | 'gemini_api'
  | 'meta_lead_ads'
  | 'facebook_messenger'
  | 'whatsapp_business'
  | 'notifications'
  | 'future_backend';

export type IntegrationMode = 'server_proxy_ready' | 'backend_proxy_required' | 'local_demo_mode';

export interface IntegrationContractStatus {
  key: IntegrationKey;
  name: string;
  mode: IntegrationMode;
  modeLabel: string;
  endpointOrTarget: string;
  securityNote: string;
  capabilities: string[];
}

export interface MetaLeadWebhookPayload {
  id: string;
  leadgenId: string;
  formId: string;
  pageId: string;
  createdTimeISO: string;
  fullName: string;
  phone: string;
  companyName?: string;
  region?: string;
  campaignName?: string;
  adName?: string;
}

export interface WhatsAppMessageDispatchRequest {
  requestId: string;
  recipientPhone: string;
  templateName?: string;
  bodyText: string;
  customerId: string;
  requiresUserConsent: true;
}

export interface NotificationDispatchRequest {
  id: string;
  userId: string;
  title: string;
  body: string;
  channel: 'in_app' | 'push_via_backend' | 'email_via_backend';
  createdAt: string;
}

/**
 * Backend-ready integration interfaces.
 * Security invariant: NO API keys, Meta tokens, or WhatsApp secrets are ever stored in
 * frontend code or LocalStorage. All third-party secrets belong exclusively on the server proxy.
 */
export interface BackendRepositoryContract {
  syncDatabaseSnapshot(db: CRMDatabase): Promise<{ ok: boolean; mode: 'local_only' | 'synced'; message: string }>;
  fetchMetaLeads(sinceISO?: string): Promise<{ ok: boolean; leads: MetaLeadWebhookPayload[]; message: string }>;
  sendWhatsAppViaBackend(req: WhatsAppMessageDispatchRequest): Promise<{ ok: boolean; message: string }>;
  sendNotificationViaBackend(req: NotificationDispatchRequest): Promise<{ ok: boolean; message: string }>;
}

export const integrationsService = {
  getIntegrationStatuses(db: CRMDatabase): IntegrationContractStatus[] {
    return [
      {
        key: 'gemini_api',
        name: 'Gemini AI (Server-Side Proxy)',
        mode: 'server_proxy_ready',
        modeLabel: 'متصل عبر خادم وسيط (بدون مفاتيح في الواجهة)',
        endpointOrTarget: '/api/gemini/sales-coach · /api/gemini/extract-objections',
        securityNote: 'مفتاح GEMINI_API_KEY محفوظ في متغيرات بيئة الخادم فقط ولا يظهر في المتصفح أو LocalStorage.',
        capabilities: [
          'مدرب المبيعات الذكي (8 أوامر بيعية)',
          'استخراج اعتراضات العملاء من ملاحظات المندوبين',
        ],
      },
      {
        key: 'meta_lead_ads',
        name: 'Meta Lead Ads',
        mode: 'backend_proxy_required',
        modeLabel: 'واجهة جاهزة — يتطلب ربط Backend + Webhook حقيقي',
        endpointOrTarget: db.metaSettings.backendWebhookEndpoint || '/api/integrations/meta/webhook',
        securityNote: 'Access Token و Verify Token لا يُحفظان في الواجهة أبداً؛ تُدار المزامنة عبر Backend وسيط فقط.',
        capabilities: [
          'استقبال عملاء Meta Lead Forms تلقائياً',
          'منع التكرار بالرقم المصري وتوزيع فوري على المندوبين',
        ],
      },
      {
        key: 'facebook_messenger',
        name: 'Facebook Messenger',
        mode: 'backend_proxy_required',
        modeLabel: 'واجهة جاهزة — يتطلب ربط Meta Page Webhook',
        endpointOrTarget: '/api/integrations/messenger/webhook',
        securityNote: 'لا توجد مزامنة رسائل حقيقية حالياً حتى اعتماد تطبيق Meta على الخادم الإنتاجي.',
        capabilities: [
          'تحويل استفسارات Messenger إلى صندوق العملاء الجديدة',
          'ربط المحادثات بملف العميل المحتمل',
        ],
      },
      {
        key: 'whatsapp_business',
        name: 'WhatsApp Business Platform',
        mode: 'local_demo_mode',
        modeLabel: 'فتح واتساب يدوي حالياً — واجهة Cloud API جاهزة للـ Backend',
        endpointOrTarget: '/api/integrations/whatsapp/dispatch',
        securityNote: 'النظام الحالي يفتح محادثة واتساب يدوياً عبر رابط wa.me فقط ولا يرسل أي رسائل تلقائية بدون موافقة.',
        capabilities: [
          'قوالب رسائل جاهزة بدون أسعار مع فتح يدوي',
          'عقد جاهز للربط مع WhatsApp Cloud API عبر Backend مستقبلاً',
        ],
      },
      {
        key: 'notifications',
        name: 'خدمات الإشعارات (In-App & Future Push)',
        mode: 'local_demo_mode',
        modeLabel: 'تنبيهات محلية داخل التطبيق — ليست Push حقيقية حالياً',
        endpointOrTarget: '/api/notifications/dispatch',
        securityNote: 'التنبيهات الحالية محلية داخل المتصفح فقط ولا تدّعي إرسال Push أو SMS حقيقي قبل ربط الخادم.',
        capabilities: [
          'تنبيهات SLA وطلبات عروض الأسعار (+48 ساعة)',
          'واجهة جاهزة للربط مع FCM / Email عبر Backend',
        ],
      },
      {
        key: 'future_backend',
        name: 'Backend & قاعدة البيانات الإنتاجية (PostgreSQL / Odoo Handover)',
        mode: 'local_demo_mode',
        modeLabel: 'بيانات تجريبية في LocalStorage — جميع الكيانات جاهزة للنقل بـ UUID',
        endpointOrTarget: '/api/v1/crm/*',
        securityNote: 'الصلاحيات والتوزيع في النسخة الحالية محاكاة Frontend فقط؛ الإنتاج يتطلب مصادقة وصلاحيات Server-Side.',
        capabilities: [
          'طبقة Service Layer مفصولة بالكامل عن الواجهة',
          'معرفات UUID وتواريخ ISO موحدة وسجل تغييرات كامل',
          'نقل الصفقات المتعاقد عليها إلى Odoo عند التسليم',
        ],
      },
    ];
  },

  /** Honest backend adapter stub — never fakes external syncs or sends hidden requests */
  backendAdapter: {
    async syncDatabaseSnapshot(_db: CRMDatabase) {
      return {
        ok: false,
        mode: 'local_only' as const,
        message: 'النظام يعمل حالياً على LocalStorage للبيانات التجريبية فقط. وصّل خادم Backend حقيقي للمزامنة السحابية.',
      };
    },

    async fetchMetaLeads(_sinceISO?: string) {
      return {
        ok: false,
        leads: [] as MetaLeadWebhookPayload[],
        message: 'المزامنة الفعلية مع Meta Lead Ads تتطلب Backend وسيطاً وموافقة Meta Graph API.',
      };
    },

    async sendWhatsAppViaBackend(req: WhatsAppMessageDispatchRequest) {
      return {
        ok: false,
        message: `لم يتم الإرسال التلقائي (${req.requestId}) — استخدم زر فتح واتساب اليدوي أو اربط WhatsApp Cloud API عبر Backend.`,
      };
    },

    async sendNotificationViaBackend(req: NotificationDispatchRequest) {
      return {
        ok: false,
        message: `إشعارات Push الحقيقية غير مفعّلة بعد (${req.id || generateUUID()}). التنبيهات الحالية داخل التطبيق فقط.`,
      };
    },
  } satisfies BackendRepositoryContract,

  async checkGeminiServerHealth(): Promise<{ ok: boolean; geminiConfigured: boolean; model?: string; error?: string }> {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) {
        return { ok: false, geminiConfigured: false, error: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as { ok?: boolean; geminiConfigured?: boolean; model?: string };
      return {
        ok: Boolean(data.ok),
        geminiConfigured: Boolean(data.geminiConfigured),
        model: data.model,
      };
    } catch {
      return { ok: false, geminiConfigured: false, error: 'تعذر الوصول لنقطة فحص الخادم.' };
    }
  },
};
