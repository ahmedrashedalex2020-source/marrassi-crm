/**
 * Google Sheets -> CRM one-way sync.
 * The Marassi Drive sheet "عملاء مراسي CRM" is the source of truth for these rows.
 * Any row added/edited in the sheet is upserted into Firestore `customers`,
 * and the live Firestore listener in firestoreSyncService pushes it to the UI.
 */
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { db as firestoreDb } from '../firebase';
import { Customer, CustomerType, LeadSource } from '../types/models';

const SHEET_ID = '1Pa9raSFfYCDR0BJHLA4jWJRwcoJyGfC9qtSowD48nLc';
const RANGE = 'Sheet1!A2:J1000';
const TOKEN_KEY = 'crm-sheet-access-token';

const TYPE_MAP: Record<string, CustomerType> = {
  'مقاول': 'contractor',
  'مطور': 'developer',
  'مطور عقاري': 'developer',
  'تاجر': 'trader',
  'تاجر مواد بناء': 'trader',
  'موزع': 'distributor',
  'مكتب هندسي': 'engineering_office',
  'استشاري': 'consultant',
};

const SOURCE_MAP: Record<string, LeadSource> = {
  'فيسبوك': 'meta_lead_ads',
  'ميتا': 'meta_lead_ads',
  'واتساب': 'whatsapp',
  'whatsapp': 'whatsapp',
  'زيارة': 'field_visit',
  'ترشيح': 'referral',
  'مكالمة': 'inbound_call',
  'اتصال': 'inbound_call',
};

function normalizePhone(raw: string): string {
  return (raw || '').replace(/\D/g, '');
}

function pick<T extends string>(map: Record<string, T>, value: string, fallback: T): T {
  const v = (value || '').trim();
  if (!v) return fallback;
  if (map[v]) return map[v];
  const hit = Object.keys(map).find((k) => v.includes(k));
  return hit ? map[hit] : fallback;
}

function rowToCustomer(row: string[]): Customer | null {
  const [name, phone, company, type, region, source, qty, product, notes, addedAt] = row.map((c) => (c ?? '').toString().trim());
  if (!name && !phone) return null;
  const normalized = normalizePhone(phone);
  const id = 'sheet-' + (normalized || name.replace(/\s+/g, '-').slice(0, 40));
  const now = new Date().toISOString();
  return {
    id,
    fullName: name || 'بدون اسم',
    primaryPhone: phone,
    normalizedPhone: normalized,
    companyName: company,
    customerType: pick(TYPE_MAP, type, 'contractor'),
    governorate: region,
    city: region,
    region,
    address: '',
    source: pick(SOURCE_MAP, source, 'other'),
    createdAt: addedAt || now,
    assignedRepId: null,
    stage: 'new',
    priority: 'medium',
    requestedProducts: product ? [product] : [],
    estimatedQuantity: Number(qty) || 0,
    estimatedUnit: 'طوبة',
    notes,
    changeLogs: [],
    isDemo: true,
  };
}

export function storeSheetAccessToken(token: string): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore */
  }
}

export function getSheetAccessToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

let syncTimer: ReturnType<typeof setInterval> | null = null;
let lastResult = '';

export async function runSheetSync(token?: string | null): Promise<string> {
  const accessToken = token || getSheetAccessToken();
  if (!accessToken) return 'no-token';
  try {
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(RANGE)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) {
      lastResult = `http-${res.status}`;
      return lastResult;
    }
    const data = (await res.json()) as { values?: string[][] };
    const rows = data.values || [];
    let written = 0;
    for (const row of rows) {
      const customer = rowToCustomer(row);
      if (!customer) continue;
      const ref = doc(firestoreDb, 'customers', customer.id);
      const existing = await getDoc(ref).catch(() => null);
      if (existing && existing.exists() && !row[9]) {
        const prev = (existing.data() as { createdAt?: string }).createdAt;
        if (prev) customer.createdAt = prev;
      }
      await setDoc(
        ref,
        JSON.parse(JSON.stringify({ ...customer, sheetSyncedAt: new Date().toISOString() })),
        { merge: true }
      );
      written++;
    }
    // Rows removed from the sheet are removed from the CRM too.
    const seen = new Set<string>();
    for (const row of rows) {
      const c = rowToCustomer(row);
      if (c) seen.add(c.id);
    }
    const all = await getDocs(collection(firestoreDb, 'customers'));
    for (const d of all.docs) {
      if (d.id.startsWith('sheet-') && !seen.has(d.id)) {
        await deleteDoc(doc(firestoreDb, 'customers', d.id));
      }
    }
    lastResult = `ok-${written}`;
    return lastResult;
  } catch (e) {
    lastResult = 'error';
    return lastResult;
  }
}

export function startSheetSyncLoop(): void {
  if (syncTimer) return;
  void runSheetSync();
  syncTimer = setInterval(() => {
    void runSheetSync();
  }, 5 * 60 * 1000);
}

export function stopSheetSyncLoop(): void {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
}
