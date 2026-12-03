// ============================================================================
// MARASI PLUS CRM — Unified Service Layer Registry (Section 19 Architecture)
// Preserves all existing services without duplication and exposes standardized
// domain service names ready to swap LocalStorage with a real Backend API.
// ============================================================================

import { dailyWorkService } from './dailyWorkService';
import { leadScoringService } from './leadScoringService';
import { followUpSequenceService } from './followUpSequenceService';
import { fieldSalesService } from './fieldSalesService';
import { salesTargetService } from './salesTargetService';
import { performanceService } from './performanceService';
import { aiCoachService } from './aiCoachService';
import { salesForecastService } from './salesForecastService';
import { dataQualityService } from './dataQualityService';
import { coachingService } from './coachingService';
import { gamificationService } from './gamificationService';
import { executiveDashboardService } from './executiveDashboardService';
import { integrationsService } from './integrationsService';
import { objectionsService } from './objectionsService';
import { salesTemplatesService } from './salesTemplatesService';

/**
 * Scope Notice: Post-contract retention / repeat purchase is intentionally managed in Odoo
 * after deal handover (`stage === 'handed_to_odoo'`). Exported as a read-only boundary stub
 * so backend architecture contracts remain complete without duplicating Odoo's scope.
 */
export const retentionService = {
  isManagedInOdoo: true as const,
  scopeBoundaryNote:
    'إدارة العملاء بعد التعاقد وإعادة الشراء والتحصيل تتم داخل نظام Odoo بعد تسليم الصفقة من MARASI PLUS CRM.',
};

export const productivityService = dailyWorkService;
export const fieldVisitService = fieldSalesService;
export const targetService = salesTargetService;
export const salesCoachService = aiCoachService;
export const forecastService = salesForecastService;

export const serviceRegistry = {
  productivityService,
  leadScoringService,
  followUpSequenceService,
  fieldVisitService,
  targetService,
  performanceService,
  salesCoachService,
  retentionService,
  forecastService,
  dataQualityService,
  coachingService,
  gamificationService,
  executiveDashboardService,
  integrationsService,
  objectionsService,
  salesTemplatesService,
};
