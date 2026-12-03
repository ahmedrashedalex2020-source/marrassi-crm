import {
  Activity,
  CRMDatabase,
  Product,
  Quote,
  QuoteLineItem,
  QuoteStatus,
  User,
} from '../types/models';
import { getTodayISO, QUOTE_STATUS_META } from '../utils/formatters';
import { storageService } from './storageService';

export interface CreateOrUpdateQuoteInput {
  id?: string;
  customerId: string;
  validUntil: string;
  items: { productId: string; quantity: number; unitPriceEGP: number }[];
  discountEGP: number;
  transportCostEGP: number;
  paymentTerms: string;
  deliveryTerms?: string;
  notes: string;
  status: QuoteStatus;
  revisionSummary?: string;
}

/**
 * QuoteService — Manages custom B2B quotes and internal product catalog.
 * Pricing Policy: NO fixed or published product prices exist. Every quote holds
 * custom negotiated unit prices, separate transport cost, separate discount,
 * validity dates, and full revision history.
 */
export const quoteService = {
  calculateTotals(
    items: { quantity: number; unitPriceEGP: number }[],
    discountEGP: number,
    transportCostEGP: number
  ) {
    const productsSubtotalEGP = items.reduce(
      (sum, item) => sum + Math.round((Number(item.quantity) || 0) * (Number(item.unitPriceEGP) || 0)),
      0
    );
    const cleanDiscount = Math.max(0, Number(discountEGP) || 0);
    const cleanTransport = Math.max(0, Number(transportCostEGP) || 0);
    const grandTotalEGP = Math.max(0, productsSubtotalEGP - cleanDiscount + cleanTransport);
    return {
      productsSubtotalEGP,
      discountEGP: cleanDiscount,
      transportCostEGP: cleanTransport,
      grandTotalEGP,
    };
  },

  isExpiringSoon(quote: Quote): boolean {
    if (!['draft', 'issued', 'viewed', 'negotiation'].includes(quote.status)) return false;
    const today = new Date(getTodayISO()).getTime();
    const valid = new Date(quote.validUntil).getTime();
    const diffDays = Math.ceil((valid - today) / 86400000);
    return diffDays >= 0 && diffDays <= 3;
  },

  isExpired(quote: Quote): boolean {
    if (quote.status === 'expired') return true;
    if (['accepted', 'rejected', 'cancelled'].includes(quote.status)) return false;
    const today = new Date(getTodayISO()).getTime();
    const valid = new Date(quote.validUntil).getTime();
    return valid < today;
  },

  saveQuote(
    input: CreateOrUpdateQuoteInput,
    actor: User
  ): { db: CRMDatabase; quote?: Quote; error?: string } {
    const currentDb = storageService.loadDatabase();
    if (!input.customerId) {
      return { db: currentDb, error: 'يرجى اختيار العميل.' };
    }
    if (!input.items.length || input.items.some((i) => i.quantity <= 0)) {
      return {
        db: currentDb,
        error: 'يرجى إضافة منتج واحد على الأقل مع كمية أكبر من صفر.',
      };
    }

    const now = new Date().toISOString();
    const lineItems: QuoteLineItem[] = input.items.map((it, idx) => {
      const prod = currentDb.products.find((p) => p.id === it.productId);
      const qty = Math.max(1, Number(it.quantity));
      return {
        id: `qi-${Date.now()}-${idx}`,
        productId: it.productId,
        productName: prod?.name ?? 'منتج أسمنتي',
        unit: prod?.unit ?? 'وحدة',
        quantity: qty,
        unitPriceEGP: 0,
        lineTotalEGP: 0,
      };
    });

    const totals = {
      productsSubtotalEGP: 0,
      discountEGP: 0,
      transportCostEGP: 0,
      grandTotalEGP: 0,
    };

    let savedQuote: Quote | undefined;
    const db = storageService.updateDatabase((state) => {
      if (input.id) {
        const existing = state.quotes.find((q) => q.id === input.id);
        if (!existing) return state;
        savedQuote = {
          ...existing,
          validUntil: input.validUntil,
          items: lineItems,
          ...totals,
          paymentTerms: input.paymentTerms.trim(),
          deliveryTerms: input.deliveryTerms?.trim(),
          notes: input.notes.trim(),
          status: input.status,
          revisions: [
            {
              id: `rev-${Date.now()}`,
              timestamp: now,
              userId: actor.id,
              userName: actor.fullName,
              summary: input.revisionSummary?.trim() || 'تعديل بنود أو شروط عرض السعر',
              previousTotalEGP: existing.grandTotalEGP,
              newTotalEGP: totals.grandTotalEGP,
            },
            ...existing.revisions,
          ],
        };

        const activity: Activity = {
          id: `ACT-${Date.now()}`,
          customerId: existing.customerId,
          type: 'quote_updated',
          timestamp: now,
          userId: actor.id,
          userName: actor.fullName,
          notes: `تعديل طلب عرض السعر ${existing.quoteNumber} (صالح حتى ${input.validUntil} — بدون سعر منشور).`,
          isDemo: true,
        };

        return {
          ...state,
          quotes: state.quotes.map((q) => (q.id === input.id ? savedQuote! : q)),
          activities: [activity, ...state.activities],
        };
      }

      const nextSeq = state.quotes.length + 101;
      const quoteNumber = `MP-Q-2026-0${nextSeq}`;
      const newQuote: Quote = {
        id: `QT-${Date.now()}`,
        quoteNumber,
        customerId: input.customerId,
        repId: actor.id,
        issueDate: now,
        validUntil: input.validUntil,
        items: lineItems,
        ...totals,
        paymentTerms: input.paymentTerms.trim(),
        deliveryTerms: input.deliveryTerms?.trim(),
        notes: input.notes.trim(),
        status: input.status,
        revisions: [
          {
            id: `rev-${Date.now()}`,
            timestamp: now,
            userId: actor.id,
            userName: actor.fullName,
            summary: 'إصدار عرض السعر (لا يُرسل تلقائياً للعميل في النسخة الحالية)',
            newTotalEGP: totals.grandTotalEGP,
          },
        ],
        isDemo: true,
      };
      savedQuote = newQuote;

      const activity: Activity = {
        id: `ACT-${Date.now()}`,
        customerId: input.customerId,
        type: 'quote_sent',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `إنشاء طلب عرض السعر ${quoteNumber} — صالح حتى ${input.validUntil} (${QUOTE_STATUS_META[input.status].label} — بدون سعر منشور).`,
        isDemo: true,
      };

      return {
        ...state,
        quotes: [newQuote, ...state.quotes],
        activities: [activity, ...state.activities],
        customers: state.customers.map((c) => {
          if (c.id !== input.customerId) return c;
          const shouldAdvance = c.stage === 'new' || c.stage === 'qualification';
          return {
            ...c,
            stage: shouldAdvance ? 'quote' : c.stage,
            lastContactAt: now,
            firstContactedAt: c.firstContactedAt ?? now,
          };
        }),
      };
    });

    return { db, quote: savedQuote };
  },

  updateQuoteStatus(
    quoteId: string,
    newStatus: QuoteStatus,
    actor: User
  ): CRMDatabase {
    const now = new Date().toISOString();
    return storageService.updateDatabase((db) => {
      const target = db.quotes.find((q) => q.id === quoteId);
      if (!target) return db;

      const isClientResponse = ['viewed', 'negotiation', 'accepted', 'rejected'].includes(
        newStatus
      );

      const activity: Activity = {
        id: `ACT-${Date.now()}`,
        customerId: target.customerId,
        type: 'quote_updated',
        timestamp: now,
        userId: actor.id,
        userName: actor.fullName,
        notes: `تحديث حالة عرض السعر ${target.quoteNumber} إلى «${QUOTE_STATUS_META[newStatus].label}».`,
        isDemo: true,
      };

      return {
        ...db,
        quotes: db.quotes.map((q) =>
          q.id === quoteId
            ? {
                ...q,
                status: newStatus,
                clientRespondedAt: isClientResponse ? now : q.clientRespondedAt,
                revisions: [
                  {
                    id: `rev-${Date.now()}`,
                    timestamp: now,
                    userId: actor.id,
                    userName: actor.fullName,
                    summary: `تغيير الحالة إلى ${QUOTE_STATUS_META[newStatus].label}`,
                    previousTotalEGP: q.grandTotalEGP,
                    newTotalEGP: q.grandTotalEGP,
                  },
                  ...q.revisions,
                ],
              }
            : q
        ),
        activities: [activity, ...db.activities],
      };
    });
  },

  upsertProduct(product: Omit<Product, 'isDemo'>): CRMDatabase {
    return storageService.updateDatabase((db) => {
      const exists = db.products.some((p) => p.id === product.id);
      if (exists) {
        return {
          ...db,
          products: db.products.map((p) =>
            p.id === product.id ? { ...product, isDemo: true } : p
          ),
        };
      }
      return {
        ...db,
        products: [...db.products, { ...product, isDemo: true }],
      };
    });
  },
};
