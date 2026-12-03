import {
  CRMDatabase,
  LeadSource,
  MetaIntegrationLog,
  MetaSettings,
  User,
} from '../types/models';
import { getTodayISO, normalizeEgyptPhone } from '../utils/formatters';
import { customerService } from './customerService';
import { storageService } from './storageService';
import { taskService } from './taskService';

export interface RawMetaLead {
  metaLeadId: string;
  source: 'Facebook Lead Ads' | 'Facebook Instant Forms' | 'Facebook Messenger';
  campaignName: string;
  adName: string;
  fullName: string;
  phone: string;
  companyName: string;
  region: string;
  requestedProductId: string;
  estimatedQuantity: number;
  notes: string;
}

export interface IMetaIntegrationService {
  fetchLeadForms(): Promise<{ ok: boolean; message: string; forms: { id: string; name: string }[] }>;
  fetchLeads(): Promise<{ ok: boolean; message: string; leads: RawMetaLead[] }>;
  receiveMessengerEvent(payload: Partial<RawMetaLead>): RawMetaLead;
  normalizeMetaLead(raw: RawMetaLead): {
    normalizedPhone: string;
    leadSource: LeadSource;
    raw: RawMetaLead;
  };
  syncLeadToCRM(
    raw: RawMetaLead,
    actor: User
  ): { created: boolean; duplicate: boolean; customerId?: string };
}

const DEMO_META_POOL: RawMetaLead[] = [
  {
    metaLeadId: 'META-DEMO-99101',
    source: 'Facebook Lead Ads',
    campaignName: 'حملة كمبوندات الشيخ زايد — تجريبي',
    adName: 'طوب أسمنتي آلي ومصمت للمشاريع',
    fullName: 'م. يحيى عبد اللطيف',
    phone: '01150007701',
    companyName: 'شركة يحيى للمقاولات العامة (Meta DEMO)',
    region: 'الشيخ زايد',
    requestedProductId: 'PRD-01',
    estimatedQuantity: 135,
    notes: 'عميل محتمل مُزامن تجريبياً من نموذج Meta Lead Ads (وضع Demo).',
  },
  {
    metaLeadId: 'META-DEMO-99102',
    source: 'Facebook Instant Forms',
    campaignName: 'انترلوك الطرق والكمبوندات — أكتوبر',
    adName: 'اطلب عرض سعر خاص للانترلوك',
    fullName: 'أ. حسام الدين طه',
    phone: '01270007702',
    companyName: 'شركة اللوتس للتطوير العمراني (Meta DEMO)',
    region: '6 أكتوبر',
    requestedProductId: 'PRD-02',
    estimatedQuantity: 3800,
    notes: 'طلب تسعير انترلوك 8 سم عبر نموذج Facebook Instant Form التجريبي.',
  },
  {
    metaLeadId: 'META-DEMO-99103',
    source: 'Facebook Messenger',
    campaignName: 'رسائل صفحة مراسي بلس',
    adName: 'تواصل مباشر — طوب مفرغ',
    fullName: 'أ. محمود بسيوني',
    phone: '01090007703',
    companyName: 'مخازن بسيوني لمواد البناء (Meta DEMO)',
    region: 'حدائق أكتوبر',
    requestedProductId: 'PRD-04',
    estimatedQuantity: 95,
    notes: 'استفسار وارد عبر محاكاة Messenger Event لتوريد طوب مفرغ.',
  },
];

/**
 * MetaService — Pluggable Meta integration service (Frontend DEMO adapter).
 *
 * SECURITY & ARCHITECTURE BOUNDARY:
 * - Never calls Meta Graph API directly from the browser.
 * - Never stores Access Tokens or Webhook Verify Tokens in JS or LocalStorage.
 * - Real Meta integration requires a Backend Server handling Meta OAuth, encrypted token
 *   storage, webhook signature verification, App Review permissions, and token refresh.
 */
export const metaService: IMetaIntegrationService & {
  saveNonSecretSettings(patch: Pick<MetaSettings, 'appId' | 'pageId' | 'backendWebhookEndpoint'>): CRMDatabase;
  testConnection(): { db: CRMDatabase; ok: boolean; message: string };
  runDemoSync(actor: User): { db: CRMDatabase; imported: number; duplicates: number };
} = {
  async fetchLeadForms() {
    return {
      ok: false,
      message:
        'سحب نماذج Lead Forms الحقيقية يتطلب خادم Backend وسيط ومصادقة Meta OAuth.',
      forms: [],
    };
  },

  async fetchLeads() {
    return {
      ok: false,
      message:
        'الاتصال الفعلي بـ Meta Graph API غير متاح من الواجهة الأمامية مباشرة — استخدم المزامنة التجريبية (DEMO).',
      leads: [],
    };
  },

  receiveMessengerEvent(payload: Partial<RawMetaLead>): RawMetaLead {
    return {
      metaLeadId: payload.metaLeadId ?? `META-MSG-${Date.now()}`,
      source: 'Facebook Messenger',
      campaignName: payload.campaignName ?? 'رسائل الصفحة',
      adName: payload.adName ?? 'محادثة Messenger',
      fullName: payload.fullName ?? 'عميل Messenger تجريبي',
      phone: payload.phone ?? '01090007799',
      companyName: payload.companyName ?? 'عميل مباشر',
      region: payload.region ?? 'القاهرة',
      requestedProductId: payload.requestedProductId ?? 'PRD-01',
      estimatedQuantity: payload.estimatedQuantity ?? 50,
      notes: payload.notes ?? 'رسالة واردة تجريبية.',
    };
  },

  normalizeMetaLead(raw: RawMetaLead) {
    const sourceMap: Record<RawMetaLead['source'], LeadSource> = {
      'Facebook Lead Ads': 'meta_lead_ads',
      'Facebook Instant Forms': 'facebook_lead_form',
      'Facebook Messenger': 'facebook_messenger',
    };
    return {
      normalizedPhone: normalizeEgyptPhone(raw.phone),
      leadSource: sourceMap[raw.source],
      raw,
    };
  },

  syncLeadToCRM(raw: RawMetaLead, actor: User) {
    const normalized = this.normalizeMetaLead(raw);
    const db = storageService.loadDatabase();
    const product = db.products.find((p) => p.id === raw.requestedProductId);

    const res = customerService.createCustomer(
      {
        fullName: raw.fullName,
        primaryPhone: raw.phone,
        companyName: raw.companyName,
        customerType: 'contractor',
        governorate: raw.region === 'القاهرة' ? 'القاهرة' : 'الجيزة',
        city: raw.region,
        region: raw.region,
        address: `${raw.region} — (بيانات واردة من ${raw.source})`,
        source: normalized.leadSource,
        campaignName: raw.campaignName,
        adName: raw.adName,
        metaLeadId: raw.metaLeadId,
        priority: 'high',
        requestedProducts: [raw.requestedProductId],
        estimatedQuantity: raw.estimatedQuantity,
        estimatedUnit: product?.unit ?? 'ألف طوبة',
        notes: raw.notes,
      },
      actor
    );

    if (res.duplicate) {
      return { created: false, duplicate: true, customerId: res.duplicate.id };
    }

    if (res.customer) {
      // Create automatic first-contact task
      taskService.createTask(
        {
          title: `أول تواصل سريع (${raw.source}) — ${res.customer.companyName}`,
          customerId: res.customer.id,
          type: 'call',
          assignedUserId: res.customer.assignedRepId ?? actor.id,
          dueDate: getTodayISO(),
          priority: 'high',
          notes: `حملة: ${raw.campaignName} · إعلان: ${raw.adName}`,
        },
        actor
      );
      return { created: true, duplicate: false, customerId: res.customer.id };
    }

    return { created: false, duplicate: false };
  },

  saveNonSecretSettings(patch) {
    const now = new Date().toISOString();
    const log: MetaIntegrationLog = {
      id: `mlog-${Date.now()}`,
      timestamp: now,
      eventType: 'settings_saved',
      source: 'System',
      status: 'requires_backend',
      details:
        'تم حفظ المعرّفات غير الحساسة فقط محلياً (App ID / Page ID / Webhook URL). التوكنات السرية تُعدّ حصراً على Backend.',
      recordsCount: 0,
    };

    return storageService.updateDatabase((db) => ({
      ...db,
      metaSettings: {
        ...db.metaSettings,
        appId: patch.appId.trim(),
        pageId: patch.pageId.trim(),
        backendWebhookEndpoint: patch.backendWebhookEndpoint.trim() || '/api/integrations/meta/webhook',
        logs: [log, ...db.metaSettings.logs].slice(0, 20),
      },
    }));
  },

  testConnection() {
    const now = new Date().toISOString();
    const message =
      'لم يتم الاتصال الفعلي بـ Meta Graph API: هذه نسخة Frontend تجريبية. التوصيل الحقيقي يتطلب خادم Backend، توكن محمي، Meta OAuth، والتحقق من Webhook.';

    const log: MetaIntegrationLog = {
      id: `mlog-${Date.now()}`,
      timestamp: now,
      eventType: 'test_connection',
      source: 'System',
      status: 'requires_backend',
      details: message,
      recordsCount: 0,
    };

    const db = storageService.updateDatabase((state) => ({
      ...state,
      metaSettings: {
        ...state.metaSettings,
        connectionStatus: 'not_connected_backend_required',
        lastConnectionAttempt: now,
        errorLog: [message, ...state.metaSettings.errorLog].slice(0, 5),
        logs: [log, ...state.metaSettings.logs].slice(0, 20),
      },
    }));

    return { db, ok: false, message };
  },

  runDemoSync(actor: User) {
    let imported = 0;
    let duplicates = 0;

    for (const raw of DEMO_META_POOL) {
      const outcome = this.syncLeadToCRM(raw, actor);
      if (outcome.created) imported += 1;
      else if (outcome.duplicate) duplicates += 1;
    }

    const now = new Date().toISOString();
    const log: MetaIntegrationLog = {
      id: `mlog-${Date.now()}`,
      timestamp: now,
      eventType: 'demo_sync',
      source: 'Facebook Lead Ads',
      status: 'demo_success',
      details:
        imported > 0
          ? `مزامنة تجريبية (DEMO): تم استيراد ${imported} عميل محتمل وتوزيعهم وإنشاء مهام أول تواصل (وتجاهل ${duplicates} مكرر).`
          : `مزامنة تجريبية (DEMO): جميع العملاء التجريبيين (${duplicates}) موجودون مسبقاً ومنع النظام تكرارهم عبر رقم الهاتف.`,
      recordsCount: imported,
    };

    const db = storageService.updateDatabase((state) => ({
      ...state,
      metaSettings: {
        ...state.metaSettings,
        lastSyncAt: now,
        importedLeadsCount: state.metaSettings.importedLeadsCount + imported,
        logs: [log, ...state.metaSettings.logs].slice(0, 20),
      },
    }));

    return { db, imported, duplicates };
  },
};
