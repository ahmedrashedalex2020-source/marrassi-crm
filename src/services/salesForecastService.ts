import {
  CRMDatabase,
  Customer,
  OpenPipelineStage,
  StageProbabilityConfig,
  User,
} from '../types/models';
import { getTodayISO, PIPELINE_STAGE_META } from '../utils/formatters';
import { customerService } from './customerService';
import { storageService } from './storageService';

export const OPEN_FORECAST_STAGES: OpenPipelineStage[] = [
  'new',
  'contacted',
  'qualification',
  'quote',
  'negotiation',
];

export const DEFAULT_STAGE_PROBABILITIES: StageProbabilityConfig = {
  new: 10,
  contacted: 20,
  qualification: 35,
  quote: 55,
  negotiation: 75,
};

export interface UnitQuantitySummary {
  unit: string;
  openQuantity: number;
  weightedQuantity: number;
  confirmedQuantity: number;
}

export interface ForecastScenarioSummary {
  key: 'best' | 'expected' | 'worst';
  label: string;
  description: string;
  confirmedDeals: number;
  projectedFromOpenDeals: number;
  totalProjectedDeals: number;
  projectedQuantitiesByUnit: { unit: string; quantity: number }[];
}

export interface HistoricalStageSuggestion {
  stage: OpenPipelineStage;
  stageLabel: string;
  currentProbability: number;
  suggestedProbability: number;
  historicalSampleSize: number;
  historicalWonCount: number;
  basisNote: string;
}

export interface MonthlyForecastRow {
  monthKey: string; // YYYY-MM
  monthLabel: string;
  openOpportunitiesCount: number;
  weightedOpenDeals: number;
  confirmedDealsCount: number;
  bestCaseTotal: number;
  expectedCaseTotal: number;
  worstCaseTotal: number;
  weightedQuantitiesSummary: string;
}

export interface RepForecastRow {
  repId: string;
  repName: string;
  openOpportunitiesCount: number;
  activeQuotesCount: number;
  negotiationCount: number;
  weightedOpenDeals: number;
  confirmedDealsCount: number;
  bestCaseTotal: number;
  expectedCaseTotal: number;
  worstCaseTotal: number;
  monthlyTargetDeals: number | null;
}

export interface ProductForecastRow {
  productId: string;
  productName: string;
  unit: string;
  openOpportunitiesCount: number;
  openQuantity: number;
  weightedOpenDeals: number;
  weightedQuantity: number;
  confirmedDealsCount: number;
  confirmedQuantity: number;
}

export interface RegionForecastRow {
  region: string;
  openOpportunitiesCount: number;
  activeQuotesCount: number;
  negotiationCount: number;
  weightedOpenDeals: number;
  confirmedDealsCount: number;
  expectedCaseTotal: number;
  quantitiesSummary: string;
}

export interface OpenOpportunityForecastRow {
  customerId: string;
  customerName: string;
  companyName: string;
  repId: string | null;
  repName: string;
  region: string;
  stage: OpenPipelineStage;
  stageLabel: string;
  probability: number;
  weightedDeal: number;
  estimatedQuantity: number;
  estimatedUnit: string;
  weightedQuantity: number;
  expectedMonthKey: string;
  expectedMonthLabel: string;
  activeQuoteNumber?: string;
  activeQuoteValidUntil?: string;
}

export interface StageBreakdownRow {
  stage: OpenPipelineStage;
  stageLabel: string;
  probability: number;
  count: number;
  weightedDeals: number;
  quantitiesSummary: string;
}

export interface SalesForecastFilters {
  repId?: string;
  region?: string;
  productId?: string;
}

export interface SalesForecastReport {
  generatedAt: string;
  probabilities: StageProbabilityConfig;
  historicalSuggestions: HistoricalStageSuggestion[];
  // Strictly non-overlapping counts (confirmed orders are NEVER counted inside open opportunities)
  excludedConfirmedFromOpenCount: number;
  openOpportunities: {
    count: number;
    weightedDeals: number;
    quantitiesByUnit: UnitQuantitySummary[];
    quantitiesSummary: string;
  };
  activeQuotes: {
    count: number;
    uniqueOpportunitiesCount: number;
    weightedDeals: number;
    quantitiesSummary: string;
  };
  negotiationOpportunities: {
    count: number;
    probability: number;
    weightedDeals: number;
    quantitiesSummary: string;
  };
  expectedClosingOrders: {
    weightedDeals: number;
    quantitiesSummary: string;
  };
  confirmedOrders: {
    dealsCount: number;
    ordersCount: number;
    quantitiesSummary: string;
  };
  scenarios: {
    best: ForecastScenarioSummary;
    expected: ForecastScenarioSummary;
    worst: ForecastScenarioSummary;
  };
  stageBreakdown: StageBreakdownRow[];
  monthlyForecast: MonthlyForecastRow[];
  byRep: RepForecastRow[];
  byProduct: ProductForecastRow[];
  byRegion: RegionForecastRow[];
  openOpportunityRows: OpenOpportunityForecastRow[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clampProbability(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function formatMonthArabic(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return monthKey;
  const date = new Date(Date.UTC(year, month - 1, 15));
  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}

function formatQuantitiesMap(map: Map<string, number>): string {
  const entries = Array.from(map.entries())
    .filter(([, qty]) => qty > 0)
    .sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return 'لا توجد كميات مسجلة';
  return entries
    .map(([unit, qty]) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(round1(qty))} ${unit}`)
    .join(' · ');
}

function isOpenStage(stage: string): stage is OpenPipelineStage {
  return (OPEN_FORECAST_STAGES as string[]).includes(stage);
}

function resolveExpectedMonthKey(customer: Customer, fallbackMonthKey: string): string {
  if (customer.expectedPurchaseDate && /^\d{4}-\d{2}/.test(customer.expectedPurchaseDate)) {
    return customer.expectedPurchaseDate.slice(0, 7);
  }
  return fallbackMonthKey;
}

function resolveConfirmedMonthKey(customer: Customer, fallbackMonthKey: string): string {
  const raw =
    customer.odooHandover?.handedOverAt ?? customer.closedAt ?? customer.lastContactAt ?? customer.createdAt;
  if (raw && /^\d{4}-\d{2}/.test(raw)) {
    return raw.slice(0, 7);
  }
  return fallbackMonthKey;
}

/**
 * SalesForecastService — Weighted Pipeline & Volume Forecast (Strictly Zero-Price).
 * Computes open opportunities, active quote requests, negotiation volume,
 * Weighted Pipeline (opportunity × stage probability), Best/Expected/Worst cases,
 * and monthly / rep / product / region breakdowns without ever displaying prices
 * or double-counting confirmed Odoo contracts/orders.
 */
export const salesForecastService = {
  updateStageProbabilities(
    next: Pick<StageProbabilityConfig, OpenPipelineStage>,
    actor: User
  ): CRMDatabase {
    const sanitized: StageProbabilityConfig = {
      new: clampProbability(next.new),
      contacted: clampProbability(next.contacted),
      qualification: clampProbability(next.qualification),
      quote: clampProbability(next.quote),
      negotiation: clampProbability(next.negotiation),
      updatedAt: new Date().toISOString(),
      updatedByName: actor.fullName,
    };

    return storageService.updateDatabase((db) => ({
      ...db,
      forecastStageProbabilities: sanitized,
    }));
  },

  computeHistoricalSuggestions(
    db: CRMDatabase,
    scopedCustomers: Customer[],
    currentProbabilities: StageProbabilityConfig
  ): HistoricalStageSuggestion[] {
    const closedCustomers = scopedCustomers.filter(
      (c) => c.stage === 'handed_to_odoo' || c.stage === 'lost'
    );
    const quoteCustomerIds = new Set(db.quotes.map((q) => q.customerId));
    const negotiationCustomerIds = new Set(
      db.quotes.filter((q) => q.status === 'negotiation' || q.status === 'accepted').map((q) => q.customerId)
    );
    const activitiesByCustomer = new Map<string, Set<string>>();
    for (const act of db.activities) {
      const set = activitiesByCustomer.get(act.customerId) ?? new Set<string>();
      set.add(act.type);
      activitiesByCustomer.set(act.customerId, set);
    }

    const reachedStage = (c: Customer, stage: OpenPipelineStage): boolean => {
      if (stage === 'new') return true;
      const acts = activitiesByCustomer.get(c.id);
      const hasContact = Boolean(c.firstContactedAt || c.lastContactAt || (acts && acts.size > 1));
      if (stage === 'contacted') return hasContact || c.stage === 'handed_to_odoo';
      const hasQuote = quoteCustomerIds.has(c.id);
      if (stage === 'qualification') {
        return hasQuote || c.stage === 'handed_to_odoo' || (hasContact && c.estimatedQuantity > 0);
      }
      if (stage === 'quote') return hasQuote || c.stage === 'handed_to_odoo';
      if (stage === 'negotiation') return negotiationCustomerIds.has(c.id) || c.stage === 'handed_to_odoo';
      return false;
    };

    return OPEN_FORECAST_STAGES.map((stage) => {
      const reached = closedCustomers.filter((c) => reachedStage(c, stage));
      const won = reached.filter((c) => c.stage === 'handed_to_odoo');
      const sampleSize = reached.length;
      const defaultVal = DEFAULT_STAGE_PROBABILITIES[stage];

      if (sampleSize < 3) {
        return {
          stage,
          stageLabel: PIPELINE_STAGE_META[stage].label,
          currentProbability: currentProbabilities[stage],
          suggestedProbability: defaultVal,
          historicalSampleSize: sampleSize,
          historicalWonCount: won.length,
          basisNote: 'عينة تاريخية محدودة — تم الاحتفاظ بالنسبة المرجعية الافتراضية.',
        };
      }

      const rawRate = Math.round((won.length / sampleSize) * 100);
      // Blend with a gentle cap so historical outliers stay realistic (5%..95%)
      const bounded = Math.min(95, Math.max(5, rawRate));
      return {
        stage,
        stageLabel: PIPELINE_STAGE_META[stage].label,
        currentProbability: currentProbabilities[stage],
        suggestedProbability: bounded,
        historicalSampleSize: sampleSize,
        historicalWonCount: won.length,
        basisNote: `مبني على ${won.length} صفقة مؤكدة من أصل ${sampleSize} فرصة مغلقة وصلت لهذه المرحلة.`,
      };
    });
  },

  computeForecast(
    db: CRMDatabase,
    currentUser: User,
    filters: SalesForecastFilters = {}
  ): SalesForecastReport {
    const todayISO = getTodayISO();
    const currentMonthKey = todayISO.slice(0, 7);
    const probabilities: StageProbabilityConfig = {
      ...DEFAULT_STAGE_PROBABILITIES,
      ...(db.forecastStageProbabilities ?? {}),
    };

    const accessibleCustomers = customerService.getAccessibleCustomers(db, currentUser);
    const scopedCustomers = accessibleCustomers.filter((c) => {
      if (filters.repId && filters.repId !== 'all') {
        if (filters.repId === 'unassigned') {
          if (c.assignedRepId !== null) return false;
        } else if (c.assignedRepId !== filters.repId) {
          return false;
        }
      }
      if (filters.region && filters.region !== 'all' && c.region !== filters.region) {
        return false;
      }
      if (
        filters.productId &&
        filters.productId !== 'all' &&
        !c.requestedProducts.includes(filters.productId)
      ) {
        return false;
      }
      return true;
    });

    const userMap = new Map(db.users.map((u) => [u.id, u]));
    const scopedCustomerIds = new Set(scopedCustomers.map((c) => c.id));

    // Confirmed non-cancelled orders in scope (strictly prevented from double-counting in open pipeline)
    const confirmedOrdersList = db.orders.filter(
      (o) => scopedCustomerIds.has(o.customerId) && o.status !== 'cancelled'
    );
    const confirmedOrderCustomerIds = new Set(confirmedOrdersList.map((o) => o.customerId));

    // Strict mutually exclusive sets:
    // 1) Confirmed deals: stage === 'handed_to_odoo' OR customer already has a confirmed non-cancelled order
    const confirmedCustomers: Customer[] = [];
    const openCustomers: Customer[] = [];
    let excludedConfirmedFromOpenCount = 0;

    for (const c of scopedCustomers) {
      if (c.stage === 'handed_to_odoo') {
        confirmedCustomers.push(c);
      } else if (isOpenStage(c.stage)) {
        if (confirmedOrderCustomerIds.has(c.id)) {
          // Guardrail: never double-count a customer who already has a confirmed order inside open pipeline
          confirmedCustomers.push(c);
          excludedConfirmedFromOpenCount += 1;
        } else {
          openCustomers.push(c);
        }
      }
    }

    const openCustomerIds = new Set(openCustomers.map((c) => c.id));

    // Active quote requests ONLY for open opportunities (excluding confirmed/lost to prevent double-counting)
    const activeQuoteStatuses = new Set(['draft', 'issued', 'viewed', 'negotiation']);
    const activeQuotesList = db.quotes.filter(
      (q) =>
        openCustomerIds.has(q.customerId) &&
        activeQuoteStatuses.has(q.status) &&
        (!q.validUntil || q.validUntil >= todayISO)
    );
    const latestActiveQuoteByCustomer = new Map<string, (typeof activeQuotesList)[number]>();
    for (const q of activeQuotesList) {
      const prev = latestActiveQuoteByCustomer.get(q.customerId);
      if (!prev || q.issueDate > prev.issueDate) {
        latestActiveQuoteByCustomer.set(q.customerId, q);
      }
    }

    // Helper scenario probabilities per open stage
    const getExpectedProb = (stage: OpenPipelineStage) => probabilities[stage] / 100;
    const getBestProb = (stage: OpenPipelineStage) =>
      Math.min(95, probabilities[stage] + 20) / 100;
    const getWorstProb = (stage: OpenPipelineStage) => {
      if (stage === 'negotiation') return Math.max(0, probabilities.negotiation * 0.7) / 100;
      if (stage === 'quote') return Math.max(0, probabilities.quote * 0.45) / 100;
      return 0;
    };

    // Unit quantity accumulators
    const unitSummaryMap = new Map<string, UnitQuantitySummary>();
    const addUnitQty = (
      unit: string,
      field: 'openQuantity' | 'weightedQuantity' | 'confirmedQuantity',
      qty: number
    ) => {
      const cleanUnit = unit || 'وحدة';
      const entry = unitSummaryMap.get(cleanUnit) ?? {
        unit: cleanUnit,
        openQuantity: 0,
        weightedQuantity: 0,
        confirmedQuantity: 0,
      };
      entry[field] = round1(entry[field] + Math.max(0, qty));
      unitSummaryMap.set(cleanUnit, entry);
    };

    const bestQtyMap = new Map<string, number>();
    const expectedQtyMap = new Map<string, number>();
    const worstQtyMap = new Map<string, number>();
    const confirmedQtyMap = new Map<string, number>();
    const openQtyMap = new Map<string, number>();
    const negotiationQtyMap = new Map<string, number>();
    const activeQuoteQtyMap = new Map<string, number>();

    const addMapQty = (map: Map<string, number>, unit: string, qty: number) => {
      const cleanUnit = unit || 'وحدة';
      map.set(cleanUnit, round1((map.get(cleanUnit) ?? 0) + Math.max(0, qty)));
    };

    // Confirmed deals totals
    for (const c of confirmedCustomers) {
      addUnitQty(c.estimatedUnit, 'confirmedQuantity', c.estimatedQuantity);
      addMapQty(confirmedQtyMap, c.estimatedUnit, c.estimatedQuantity);
      addMapQty(bestQtyMap, c.estimatedUnit, c.estimatedQuantity);
      addMapQty(expectedQtyMap, c.estimatedUnit, c.estimatedQuantity);
      addMapQty(worstQtyMap, c.estimatedUnit, c.estimatedQuantity);
    }

    // Open opportunities rows & scenario totals
    let totalWeightedOpenDeals = 0;
    let totalBestOpenDeals = 0;
    let totalWorstOpenDeals = 0;
    let negotiationCount = 0;
    let negotiationWeighted = 0;

    const openOpportunityRows: OpenOpportunityForecastRow[] = openCustomers
      .map((c) => {
        const stage = c.stage as OpenPipelineStage;
        const probPct = probabilities[stage];
        const expectedWeight = getExpectedProb(stage);
        const bestWeight = getBestProb(stage);
        const worstWeight = getWorstProb(stage);

        totalWeightedOpenDeals += expectedWeight;
        totalBestOpenDeals += bestWeight;
        totalWorstOpenDeals += worstWeight;

        const weightedQty = round1(c.estimatedQuantity * expectedWeight);
        addUnitQty(c.estimatedUnit, 'openQuantity', c.estimatedQuantity);
        addUnitQty(c.estimatedUnit, 'weightedQuantity', weightedQty);
        addMapQty(openQtyMap, c.estimatedUnit, c.estimatedQuantity);
        addMapQty(expectedQtyMap, c.estimatedUnit, weightedQty);
        addMapQty(bestQtyMap, c.estimatedUnit, c.estimatedQuantity * bestWeight);
        addMapQty(worstQtyMap, c.estimatedUnit, c.estimatedQuantity * worstWeight);

        if (stage === 'negotiation') {
          negotiationCount += 1;
          negotiationWeighted += expectedWeight;
          addMapQty(negotiationQtyMap, c.estimatedUnit, c.estimatedQuantity);
        }

        const expectedMonthKey = resolveExpectedMonthKey(c, currentMonthKey);
        const activeQuote = latestActiveQuoteByCustomer.get(c.id);
        const rep = c.assignedRepId ? userMap.get(c.assignedRepId) : undefined;

        return {
          customerId: c.id,
          customerName: c.fullName,
          companyName: c.companyName,
          repId: c.assignedRepId,
          repName: rep?.fullName ?? 'غير مسند',
          region: c.region,
          stage,
          stageLabel: PIPELINE_STAGE_META[stage].label,
          probability: probPct,
          weightedDeal: round2(expectedWeight),
          estimatedQuantity: c.estimatedQuantity,
          estimatedUnit: c.estimatedUnit,
          weightedQuantity: weightedQty,
          expectedMonthKey,
          expectedMonthLabel: formatMonthArabic(expectedMonthKey),
          activeQuoteNumber: activeQuote?.quoteNumber,
          activeQuoteValidUntil: activeQuote?.validUntil,
        };
      })
      .sort((a, b) => b.probability - a.probability || b.estimatedQuantity - a.estimatedQuantity);

    // Active quote quantities & weighted deals (deduplicated by customer for weighted deals)
    const activeQuoteCustomerSet = new Set(activeQuotesList.map((q) => q.customerId));
    let activeQuotesWeightedDeals = 0;
    for (const q of activeQuotesList) {
      for (const item of q.items) {
        addMapQty(activeQuoteQtyMap, item.unit, item.quantity);
      }
    }
    for (const row of openOpportunityRows) {
      if (activeQuoteCustomerSet.has(row.customerId)) {
        activeQuotesWeightedDeals += row.weightedDeal;
      }
    }

    // Stage breakdown
    const stageBreakdown: StageBreakdownRow[] = OPEN_FORECAST_STAGES.map((stage) => {
      const stageRows = openOpportunityRows.filter((r) => r.stage === stage);
      const qtyMap = new Map<string, number>();
      let weighted = 0;
      for (const r of stageRows) {
        weighted += r.weightedDeal;
        addMapQty(qtyMap, r.estimatedUnit, r.estimatedQuantity);
      }
      return {
        stage,
        stageLabel: PIPELINE_STAGE_META[stage].label,
        probability: probabilities[stage],
        count: stageRows.length,
        weightedDeals: round1(weighted),
        quantitiesSummary: formatQuantitiesMap(qtyMap),
      };
    });

    // Monthly Forecast
    const monthBucketMap = new Map<
      string,
      {
        openCount: number;
        weightedOpen: number;
        bestOpen: number;
        worstOpen: number;
        confirmedCount: number;
        weightedQtyMap: Map<string, number>;
      }
    >();

    const ensureMonthBucket = (mKey: string) => {
      let b = monthBucketMap.get(mKey);
      if (!b) {
        b = {
          openCount: 0,
          weightedOpen: 0,
          bestOpen: 0,
          worstOpen: 0,
          confirmedCount: 0,
          weightedQtyMap: new Map<string, number>(),
        };
        monthBucketMap.set(mKey, b);
      }
      return b;
    };

    ensureMonthBucket(currentMonthKey);

    for (const c of confirmedCustomers) {
      const mKey = resolveConfirmedMonthKey(c, currentMonthKey);
      const b = ensureMonthBucket(mKey);
      b.confirmedCount += 1;
      addMapQty(b.weightedQtyMap, c.estimatedUnit, c.estimatedQuantity);
    }

    for (const row of openOpportunityRows) {
      const b = ensureMonthBucket(row.expectedMonthKey);
      b.openCount += 1;
      b.weightedOpen += row.weightedDeal;
      b.bestOpen += getBestProb(row.stage);
      b.worstOpen += getWorstProb(row.stage);
      addMapQty(b.weightedQtyMap, row.estimatedUnit, row.weightedQuantity);
    }

    const monthlyForecast: MonthlyForecastRow[] = Array.from(monthBucketMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monthKey, b]) => ({
        monthKey,
        monthLabel: formatMonthArabic(monthKey),
        openOpportunitiesCount: b.openCount,
        weightedOpenDeals: round1(b.weightedOpen),
        confirmedDealsCount: b.confirmedCount,
        bestCaseTotal: round1(b.confirmedCount + b.bestOpen),
        expectedCaseTotal: round1(b.confirmedCount + b.weightedOpen),
        worstCaseTotal: round1(b.confirmedCount + b.worstOpen),
        weightedQuantitiesSummary: formatQuantitiesMap(b.weightedQtyMap),
      }));

    // By Rep
    const repIdsInScope = new Set<string>();
    for (const c of [...openCustomers, ...confirmedCustomers]) {
      repIdsInScope.add(c.assignedRepId ?? '__unassigned__');
    }
    const targetByRepId = new Map<string, number>();
    for (const t of db.salesTargets) {
      if (t.scope === 'rep' && t.ownerId && t.monthKey === currentMonthKey) {
        targetByRepId.set(t.ownerId, t.targetOrdersCount);
      }
    }

    const byRep: RepForecastRow[] = Array.from(repIdsInScope)
      .map((repKey) => {
        const isUnassigned = repKey === '__unassigned__';
        const repUser = isUnassigned ? undefined : userMap.get(repKey);
        const repOpen = openOpportunityRows.filter((r) =>
          isUnassigned ? r.repId === null : r.repId === repKey
        );
        const repConfirmed = confirmedCustomers.filter((c) =>
          isUnassigned ? c.assignedRepId === null : c.assignedRepId === repKey
        );
        const repActiveQuotes = activeQuotesList.filter((q) => {
          const cust = openCustomers.find((c) => c.id === q.customerId);
          return cust ? (isUnassigned ? cust.assignedRepId === null : cust.assignedRepId === repKey) : false;
        });

        const weightedOpen = repOpen.reduce((sum, r) => sum + r.weightedDeal, 0);
        const bestOpen = repOpen.reduce((sum, r) => sum + getBestProb(r.stage), 0);
        const worstOpen = repOpen.reduce((sum, r) => sum + getWorstProb(r.stage), 0);

        return {
          repId: isUnassigned ? 'unassigned' : repKey,
          repName: isUnassigned ? 'فرص غير مسندة لمندوب' : repUser?.fullName ?? 'مندوب',
          openOpportunitiesCount: repOpen.length,
          activeQuotesCount: repActiveQuotes.length,
          negotiationCount: repOpen.filter((r) => r.stage === 'negotiation').length,
          weightedOpenDeals: round1(weightedOpen),
          confirmedDealsCount: repConfirmed.length,
          bestCaseTotal: round1(repConfirmed.length + bestOpen),
          expectedCaseTotal: round1(repConfirmed.length + weightedOpen),
          worstCaseTotal: round1(repConfirmed.length + worstOpen),
          monthlyTargetDeals: isUnassigned ? null : targetByRepId.get(repKey) ?? null,
        };
      })
      .sort((a, b) => b.expectedCaseTotal - a.expectedCaseTotal);

    // By Product
    const byProduct: ProductForecastRow[] = db.products.map((prod) => {
      const prodOpenCustomers = openCustomers.filter((c) => c.requestedProducts.includes(prod.id));
      const prodConfirmedCustomers = confirmedCustomers.filter((c) =>
        c.requestedProducts.includes(prod.id)
      );

      let openQty = 0;
      let weightedQty = 0;
      let weightedDeals = 0;
      for (const c of prodOpenCustomers) {
        const share = Math.max(1, c.requestedProducts.length);
        const weight = getExpectedProb(c.stage as OpenPipelineStage);
        // Split estimated quantity evenly if multiple products share the same customer unit, or use full qty if matching unit
        const qtyShare = c.estimatedUnit === prod.unit ? c.estimatedQuantity / share : 0;
        openQty += qtyShare;
        weightedQty += qtyShare * weight;
        weightedDeals += weight;
      }

      let confirmedQty = 0;
      for (const c of prodConfirmedCustomers) {
        const share = Math.max(1, c.requestedProducts.length);
        if (c.estimatedUnit === prod.unit) {
          confirmedQty += c.estimatedQuantity / share;
        }
      }

      return {
        productId: prod.id,
        productName: prod.name,
        unit: prod.unit,
        openOpportunitiesCount: prodOpenCustomers.length,
        openQuantity: round1(openQty),
        weightedOpenDeals: round1(weightedDeals),
        weightedQuantity: round1(weightedQty),
        confirmedDealsCount: prodConfirmedCustomers.length,
        confirmedQuantity: round1(confirmedQty),
      };
    });

    // By Region
    const regionsSet = new Set<string>([
      ...openCustomers.map((c) => c.region),
      ...confirmedCustomers.map((c) => c.region),
    ]);
    const byRegion: RegionForecastRow[] = Array.from(regionsSet)
      .map((region) => {
        const regOpen = openOpportunityRows.filter((r) => r.region === region);
        const regConfirmed = confirmedCustomers.filter((c) => c.region === region);
        const regOpenIds = new Set(regOpen.map((r) => r.customerId));
        const regActiveQuotes = activeQuotesList.filter((q) => regOpenIds.has(q.customerId));
        const weightedOpen = regOpen.reduce((sum, r) => sum + r.weightedDeal, 0);
        const regQtyMap = new Map<string, number>();
        for (const r of regOpen) {
          addMapQty(regQtyMap, r.estimatedUnit, r.weightedQuantity);
        }
        return {
          region,
          openOpportunitiesCount: regOpen.length,
          activeQuotesCount: regActiveQuotes.length,
          negotiationCount: regOpen.filter((r) => r.stage === 'negotiation').length,
          weightedOpenDeals: round1(weightedOpen),
          confirmedDealsCount: regConfirmed.length,
          expectedCaseTotal: round1(regConfirmed.length + weightedOpen),
          quantitiesSummary: formatQuantitiesMap(regQtyMap),
        };
      })
      .sort((a, b) => b.expectedCaseTotal - a.expectedCaseTotal);

    const toUnitArray = (map: Map<string, number>) =>
      Array.from(map.entries())
        .filter(([, q]) => q > 0)
        .map(([unit, quantity]) => ({ unit, quantity: round1(quantity) }));

    const historicalSuggestions = this.computeHistoricalSuggestions(
      db,
      scopedCustomers,
      probabilities
    );

    const expectedOpenWeightedQtyMap = new Map<string, number>();
    for (const r of openOpportunityRows) {
      addMapQty(expectedOpenWeightedQtyMap, r.estimatedUnit, r.weightedQuantity);
    }

    return {
      generatedAt: new Date().toISOString(),
      probabilities,
      historicalSuggestions,
      excludedConfirmedFromOpenCount,
      openOpportunities: {
        count: openCustomers.length,
        weightedDeals: round1(totalWeightedOpenDeals),
        quantitiesByUnit: Array.from(unitSummaryMap.values()),
        quantitiesSummary: formatQuantitiesMap(openQtyMap),
      },
      activeQuotes: {
        count: activeQuotesList.length,
        uniqueOpportunitiesCount: activeQuoteCustomerSet.size,
        weightedDeals: round1(activeQuotesWeightedDeals),
        quantitiesSummary: formatQuantitiesMap(activeQuoteQtyMap),
      },
      negotiationOpportunities: {
        count: negotiationCount,
        probability: probabilities.negotiation,
        weightedDeals: round1(negotiationWeighted),
        quantitiesSummary: formatQuantitiesMap(negotiationQtyMap),
      },
      expectedClosingOrders: {
        weightedDeals: round1(totalWeightedOpenDeals),
        quantitiesSummary: formatQuantitiesMap(expectedOpenWeightedQtyMap),
      },
      confirmedOrders: {
        dealsCount: confirmedCustomers.length,
        ordersCount: confirmedOrdersList.length,
        quantitiesSummary: formatQuantitiesMap(confirmedQtyMap),
      },
      scenarios: {
        best: {
          key: 'best',
          label: 'السيناريو المتفائل (Best Case)',
          description:
            'الصفقات المؤكدة + الفرص المفتوحة باحتمالية متقدمة (+20% لكل مرحلة بحد أقصى 95%).',
          confirmedDeals: confirmedCustomers.length,
          projectedFromOpenDeals: round1(totalBestOpenDeals),
          totalProjectedDeals: round1(confirmedCustomers.length + totalBestOpenDeals),
          projectedQuantitiesByUnit: toUnitArray(bestQtyMap),
        },
        expected: {
          key: 'expected',
          label: 'السيناريو المتوقع (Expected Case)',
          description:
            'الصفقات المؤكدة + Weighted Pipeline (كل فرصة مفتوحة × احتمالية مرحلتها المعتمدة).',
          confirmedDeals: confirmedCustomers.length,
          projectedFromOpenDeals: round1(totalWeightedOpenDeals),
          totalProjectedDeals: round1(confirmedCustomers.length + totalWeightedOpenDeals),
          projectedQuantitiesByUnit: toUnitArray(expectedQtyMap),
        },
        worst: {
          key: 'worst',
          label: 'السيناريو التحفظي (Worst Case)',
          description:
            'الصفقات المؤكدة + الفرص الأقرب للإغلاق فقط (التفاوض وعروض السعر بنسبة تحفظية).',
          confirmedDeals: confirmedCustomers.length,
          projectedFromOpenDeals: round1(totalWorstOpenDeals),
          totalProjectedDeals: round1(confirmedCustomers.length + totalWorstOpenDeals),
          projectedQuantitiesByUnit: toUnitArray(worstQtyMap),
        },
      },
      stageBreakdown,
      monthlyForecast,
      byRep,
      byProduct,
      byRegion,
      openOpportunityRows,
    };
  },
};
