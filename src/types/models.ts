// ============================================================================
// MARASI PLUS CRM — Core TypeScript Domain Models
// Note: Designed with clean entity boundaries so LocalStorage services can be
// swapped with a real REST/GraphQL Backend + Server RBAC without UI rewrites.
// ============================================================================

export type UserRole = 'SUPER_ADMIN' | 'SALES_MANAGER' | 'SALES_REPRESENTATIVE';

export type ActiveNavSection =
  // Focused Lead CRM Navigation
  | 'leads_home'
  | 'followups'
  | 'performance'
  | 'employees'
  | 'roles_permissions'
  // Command & Daily Execution (deferred)
  | 'command_center'
  | 'my_daily_tasks'
  | 'dashboard'
  | 'lead_inbox'
  // Leads & Pipeline
  | 'hot_leads'
  | 'customers'
  | 'pipeline'
  | 'followup_planner'
  | 'field_sales'
  // Quote Requests, Tasks & Odoo Handover
  | 'quotes'
  | 'tasks'
  | 'odoo_handover'
  // Targets & Performance
  | 'sales_targets'
  | 'performance_center'
  | 'sales_forecast'
  | 'manager_coaching'
  | 'gamification'
  // AI & Sales Enablement
  | 'ai_sales_coach'
  | 'objections_library'
  | 'sales_templates'
  | 'gemini'
  // Reports, Quality & Admin
  | 'executive_dashboard'
  | 'reports'
  | 'data_quality'
  | 'users'
  | 'settings';

export interface Team {
  id: string;
  name: string;
  managerId: string;
  regions: string[];
  isDemo: true;
}

export interface User {
  id: string;
  username: string;
  /** Demo-only verification token. Never exposed in UI tables. Real auth belongs on Backend. */
  demoPasswordHash: string;
  fullName: string;
  role: UserRole;
  /** Firestore-backed permission keys (leads, tasks, followups, quotes, performance, employees). */
  permissions?: string[];
  teamId?: string;
  phone: string;
  email: string;
  assignedRegions: string[];
  isActive: boolean;
  maxCustomers: number;
  avatarUrl?: string;
  joinedAt?: string; // ISO string for tenure-fair performance evaluation
  isDemo: boolean;
}

export type CustomerType =
  | 'contractor'       // مقاول
  | 'developer'        // مطور عقاري
  | 'trader'           // تاجر مواد بناء
  | 'distributor'      // موزع
  | 'engineering_office' // مكتب هندسي
  | 'consultant'       // استشاري
  | 'direct_client';   // عميل مباشر

export type LeadSource =
  | 'meta_lead_ads'
  | 'facebook_lead_form'
  | 'facebook_messenger'
  | 'whatsapp'
  | 'field_visit'
  | 'referral'
  | 'inbound_call'
  | 'other';

export type PipelineStage =
  | 'new'
  | 'contacted'
  | 'qualification'
  | 'quote'
  | 'negotiation'
  | 'handed_to_odoo'
  | 'lost';

export type PriorityLevel = 'high' | 'medium' | 'low';

export type LossReasonCode =
  | 'price_higher'
  | 'bought_competitor'
  | 'not_serious'
  | 'product_unavailable'
  | 'quantity_mismatch'
  | 'delayed_response'
  | 'delivery_transport_issue'
  | 'project_postponed'
  | 'project_cancelled'
  | 'other';

export interface CustomerChangeLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  field: string;
  oldValue: string;
  newValue: string;
}

export interface OdooHandoverRecord {
  handedOverAt: string; // ISO string
  repId: string;
  repName: string;
  needSummary: string;
  quantitySummary: string;
  region: string;
  sourceLabel: string;
  lastContactAt?: string;
  notes?: string;
}

export interface Customer {
  id: string;
  fullName: string;
  primaryPhone: string;
  normalizedPhone: string;
  secondaryPhone?: string;
  companyName: string;
  customerType: CustomerType;
  governorate: string;
  city: string;
  region: string;
  address: string;
  source: LeadSource;
  campaignName?: string;
  adName?: string;
  metaLeadId?: string;
  createdAt: string; // ISO string
  assignedRepId: string | null; // null when unassigned (manual queue)
  assignedAt?: string;
  assignmentMethod?: AssignmentMethod;
  stage: PipelineStage;
  priority: PriorityLevel;
  interestStatus?: 'following' | 'interested' | 'not_interested';
  requestedProducts: string[]; // Product IDs
  estimatedQuantity: number;
  estimatedUnit: string;
  expectedPurchaseDate?: string;
  estimatedBudgetEGP?: number;
  firstContactedAt?: string; // ISO string for First Response Time metric
  lastContactAt?: string; // ISO string
  nextFollowUpAt?: string; // ISO string
  notes: string;
  lossReason?: LossReasonCode;
  lossReasonDetails?: string;
  closedAt?: string; // ISO string when won/lost
  odooHandover?: OdooHandoverRecord;
  changeLogs: CustomerChangeLog[];
  isDemo: true;
}

export type ActivityType =
  | 'created'
  | 'call'
  | 'visit'
  | 'whatsapp'
  | 'note'
  | 'quote_sent'
  | 'quote_updated'
  | 'stage_change'
  | 'order_created'
  | 'delivery'
  | 'payment'
  | 'reorder'
  | 'assigned';

export interface Activity {
  id: string;
  customerId: string;
  type: ActivityType;
  timestamp: string;
  userId: string;
  userName: string;
  notes: string;
  outcome?: string;
  nextFollowUpAt?: string;
  metadata?: Record<string, string>;
  isDemo: true;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  dimensions: string;
  unit: string;
  description: string;
  status: 'active' | 'inactive';
  // Strictly NO public or fixed prices per Marasi Plus pricing policy
  isDemo: true;
}

export type QuoteStatus =
  | 'draft'
  | 'issued'
  | 'viewed'
  | 'negotiation'
  | 'accepted'
  | 'rejected'
  | 'expired'
  | 'cancelled';

export interface QuoteLineItem {
  id: string;
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPriceEGP: number; // Private per-quote negotiated price only
  lineTotalEGP: number;
}

export interface QuoteRevision {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  summary: string;
  previousTotalEGP?: number;
  newTotalEGP: number;
}

export interface Quote {
  id: string;
  quoteNumber: string;
  customerId: string;
  repId: string;
  issueDate: string; // ISO date or datetime
  validUntil: string; // ISO date
  items: QuoteLineItem[];
  productsSubtotalEGP: number;
  discountEGP: number;
  transportCostEGP: number;
  grandTotalEGP: number;
  paymentTerms: string;
  deliveryTerms?: string;
  notes: string;
  status: QuoteStatus;
  clientRespondedAt?: string;
  revisions: QuoteRevision[];
  isDemo: true;
}

export type OrderStatus =
  | 'new'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'partial'
  | 'cancelled';

export interface OrderItem {
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  deliveredQuantity: number;
  unitPriceEGP: number;
  lineTotalEGP: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  quoteId?: string;
  repId: string;
  items: OrderItem[];
  totalValueEGP: number;
  createdAt: string;
  scheduledDeliveryDate: string;
  actualDeliveryDate?: string;
  deliveryAddress: string;
  status: OrderStatus;
  notes: string;
  isDemo: true;
}

export type PaymentMethod =
  | 'cash'
  | 'bank_transfer'
  | 'cheque'
  | 'e_wallet'
  | 'other';

export type PaymentStatus =
  | 'paid'
  | 'partial'
  | 'due_today'
  | 'overdue'
  | 'upcoming';

export interface Payment {
  id: string;
  orderId: string;
  customerId: string;
  totalDueEGP: number;
  amountPaidEGP: number;
  remainingEGP: number;
  dueDate: string; // YYYY-MM-DD
  paidDate?: string; // YYYY-MM-DD
  method: PaymentMethod;
  referenceNumber?: string;
  notes?: string;
  isDemo: true;
}

export type TaskType =
  | 'call'
  | 'whatsapp'
  | 'field_visit'
  | 'send_quote'
  | 'review_quote'
  | 'negotiation_followup'
  | 'collection'
  | 'delivery_followup'
  | 'reorder';

export type TaskStatus = 'new' | 'in_progress' | 'completed' | 'overdue' | 'cancelled';

export interface Task {
  id: string;
  title: string;
  customerId: string;
  type: TaskType;
  assignedUserId: string;
  createdAt: string;
  dueDate: string; // ISO datetime or YYYY-MM-DD
  priority: PriorityLevel;
  status: TaskStatus;
  notes: string;
  outcome?: string;
  closedAt?: string;
  /** Automation deduplication key (e.g. "rule_quote_48h:QT-1002") */
  automationRuleKey?: string;
  automationReason?: string;
  isDemo: true;
}

export interface AutomationRuleExecutionLog {
  id: string;
  timestamp: string;
  rulesChecked: number;
  tasksCreated: number;
  summary: string;
}

export type AssignmentMethod = 'round_robin' | 'region' | 'manual';

export interface AssignmentSettings {
  method: AssignmentMethod;
  lastRoundRobinRepIndex: number;
}

export interface MetaIntegrationLog {
  id: string;
  timestamp: string;
  eventType: 'test_connection' | 'demo_sync' | 'settings_saved' | 'webhook_preview';
  source: 'Facebook Lead Ads' | 'Facebook Instant Forms' | 'Facebook Messenger' | 'System';
  status: 'demo_success' | 'requires_backend' | 'error';
  details: string;
  recordsCount: number;
}

export interface MetaSettings {
  // Strictly non-secret identifiers stored locally; Access Token & Verify Token are backend-only!
  appId: string;
  pageId: string;
  backendWebhookEndpoint: string;
  connectionStatus: 'not_connected_backend_required' | 'demo_mode';
  lastConnectionAttempt?: string;
  lastSyncAt?: string;
  importedLeadsCount: number;
  errorLog: string[];
  logs: MetaIntegrationLog[];
}

export interface GeminiSettings {
  // Strictly NO API key stored in frontend or LocalStorage!
  backendProxyEndpoint: string;
  preferredModel: string;
  connectionStatus: 'not_connected_backend_required';
  lastTestedAt?: string;
  lastTestMessage?: string;
}

export interface CompanySettings {
  name: string;
  englishBrand: string;
  country: string;
  currency: 'EGP';
  timezone: string;
  primaryPhone: string;
  secondaryPhone: string;
  defaultPaymentTerms: string;
  defaultDeliveryTerms: string;
  automationEnabled: {
    quoteNoReply48h: boolean;
    inactiveCustomer14d: boolean;
    paymentDueCollection: boolean;
    quoteExpiredAlert: boolean;
    approachingDelivery: boolean;
  };
}

export interface WorkCalendarConfig {
  /** 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat (Egypt default: Sat-Thu working, Fri off) */
  workingDays: number[];
  startHour: number; // e.g. 9 (09:00)
  endHour: number;   // e.g. 17 (17:00)
  holidays: string[]; // YYYY-MM-DD
  timezone: string;
}

export interface SLAConfig {
  newLeadResponseMinutes: number; // default 15 mins during work hours
  hotLeadResponseMinutes: number; // default 5 mins (immediate priority)
  quoteFollowUpHours: number;     // default 48 hours
  workCalendar: WorkCalendarConfig;
}

export interface SalesTarget {
  id: string;
  monthKey: string; // YYYY-MM
  scope: 'company' | 'team' | 'rep';
  ownerId?: string; // userId or teamId
  ownerName: string;
  /** Strictly kept at 0 in Leads-only zero-price scope; never displayed in UI */
  targetSalesEGP: number;
  /** Target Odoo handovers / won contracts count */
  targetOrdersCount: number;
  targetNewCustomers: number;
  targetQuotesCount: number;
  targetContactedLeads?: number;
  targetCallsCount?: number;
  targetVisitsCount?: number;
  targetConversionRate?: number; // percentage 0..100
  targetFollowUpComplianceRate?: number; // percentage 0..100
  isDemo: true;
}

export interface PerformanceScoreWeights {
  targetAchievement: number;
  conversionToOdoo: number;
  followUpCompliance: number;
  firstResponseSpeed: number;
  qualificationQuality: number;
}

export type PerformanceRatingTier =
  | 'excellent'
  | 'very_good'
  | 'good'
  | 'needs_improvement';

export interface UnifiedKPIDrilldownRecord {
  id: string;
  customerId?: string;
  title: string;
  subtitle: string;
  meta: string;
  date?: string;
}

export interface UnifiedKPICatalogItem {
  id: string;
  code: string;
  name: string;
  category: 'speed' | 'funnel' | 'execution' | 'quality';
  value: number | null;
  formattedValue: string;
  unitLabel: string;
  definition: string;
  formula: string;
  periodLabel: string;
  dataSource: string;
  sampleCount: number;
  numerator: number;
  denominator: number;
  note?: string;
  drilldownTitle: string;
  drilldownRecords: UnifiedKPIDrilldownRecord[];
}

export interface DailyWorkUncompletedReason {
  taskId: string;
  title: string;
  customerName: string;
  reason: string;
}

export interface DailyWorkSummarySnapshot {
  contactedCustomersCount: number;
  callsCount: number;
  visitsCount: number;
  quotesSentCount: number;
  completedTasksCount: number;
  uncompletedTasksCount: number;
  stageMovesCount: number;
}

export interface DailyWorkLog {
  id: string;
  userId: string;
  dateISO: string; // YYYY-MM-DD
  startedAt: string;
  endedAt?: string;
  uncompletedReasons: DailyWorkUncompletedReason[];
  summarySnapshot?: DailyWorkSummarySnapshot;
  isDemo: true;
}

export type ActionSeverity = 'critical' | 'high' | 'medium';

export interface SalesActionRequiredItem {
  id: string;
  issueType:
    | 'rep_uncontacted_leads'
    | 'rep_unfollowed_quotes'
    | 'rep_low_conversion'
    | 'high_value_at_risk'
    | 'stalled_lead';
  responsibleName: string;
  responsibleUserId?: string;
  customerId?: string;
  customerName: string;
  problem: string;
  severity: ActionSeverity;
  suggestedAction: string;
  targetSection: ActiveNavSection;
}

export type LeadScoreTier = 'hot' | 'warm' | 'nurture' | 'low';

export interface LeadScoreProfile {
  customerId: string;
  hasActiveProject?: boolean;
  decisionMakerRole?: 'decision_maker' | 'influencer' | 'researcher' | 'unknown';
  purchaseTimeline?: 'within_week' | 'within_month' | 'within_quarter' | 'flexible' | 'unknown';
  seriousnessLevel?: 'confirmed' | 'high' | 'moderate' | 'unclear';
  quantityClarity?: 'exact' | 'estimated' | 'vague';
  engagementLevel?: 'responsive' | 'moderate' | 'slow' | 'no_reply';
  opportunityScale?: 'strategic' | 'large' | 'medium' | 'small';
  manualAdjustmentNotes?: string;
  updatedAt: string;
  updatedByUserId?: string;
  updatedByName?: string;
  isDemo: true;
}

export interface LeadScoreDimension {
  key:
    | 'purchaseSeriousness'
    | 'quantityAndNeedClarity'
    | 'purchaseTiming'
    | 'repEngagement'
    | 'opportunitySize'
    | 'decisionReadiness';
  label: string;
  score: number;
  maxScore: number;
  reasons: string[];
}

export interface LeadScoreBreakdown {
  customerId: string;
  totalScore: number;
  tier: LeadScoreTier;
  tierLabel: string;
  dimensions: LeadScoreDimension[];
  summaryReasons: string[];
  hasManualProfile: boolean;
}

export type FollowUpSequenceType = 'new_lead' | 'quote_followup' | 'negotiation_closing';

export type FollowUpStepChannel =
  | 'call'
  | 'whatsapp_draft'
  | 'visit'
  | 'review_quote'
  | 'internal_review';

export interface FollowUpSequenceStepTemplate {
  stepNumber: number;
  key: string;
  title: string;
  channel: FollowUpStepChannel;
  offsetValue: number;
  offsetUnit: 'hours' | 'days';
  triggerRelativeTo:
    | 'enrollment'
    | 'quote_issue'
    | 'quote_expiry_before'
    | 'quote_expiry_after';
  requiresConsentNote?: boolean;
  requiresManagerApproval?: boolean;
  suggestedGuidance: string;
}

export interface FollowUpSequenceConfig {
  type: FollowUpSequenceType;
  name: string;
  description: string;
  applicableStages: PipelineStage[];
  isEnabled: boolean;
  steps: FollowUpSequenceStepTemplate[];
}

export type FollowUpEnrollmentStatus =
  | 'active'
  | 'stopped_client_replied'
  | 'stopped_stage_changed'
  | 'stopped_manual'
  | 'completed';

export interface FollowUpEnrollment {
  id: string;
  customerId: string;
  sequenceType: FollowUpSequenceType;
  quoteId?: string;
  assignedUserId: string;
  startedAt: string;
  stageAtStart: PipelineStage;
  status: FollowUpEnrollmentStatus;
  stoppedAt?: string;
  stoppedReason?: string;
  completedStepKeys: string[];
  generatedTaskKeys: string[];
  whatsappConsentConfirmed?: boolean;
  isDemo: true;
}

export type FieldVisitOutcome =
  | 'confirmed_opportunity'
  | 'quote_requested'
  | 'samples_requested'
  | 'another_visit_requested'
  | 'negotiation'
  | 'no_current_need'
  | 'lost_opportunity';

export interface FieldVisitLocation {
  lat?: number;
  lng?: number;
  label?: string;
  capturedAt: string;
  source: 'browser_geolocation_opt_in' | 'manual_landmark';
}

export interface FieldVisit {
  id: string;
  customerId: string;
  companyName: string;
  repId: string;
  repName: string;
  visitAddress: string;
  contactPersonName: string;
  visitDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  visitGoal: string;
  discussedProductIds: string[];
  expectedQuantity: number;
  expectedUnit: string;
  outcome: FieldVisitOutcome;
  competitorsPresent: string;
  clientObjections: string;
  nextStep: string;
  nextFollowUpDate?: string; // YYYY-MM-DD
  repNotes: string;
  opportunityScale: 'strategic' | 'large' | 'medium' | 'small';
  linkedQuoteId?: string;
  linkedOrderId?: string;
  optionalLocation?: FieldVisitLocation;
  status: 'scheduled' | 'completed' | 'cancelled';
  createdAt: string;
  isDemo: true;
}

export type AICoachCommand =
  | 'analyze_status'
  | 'next_step'
  | 'why_not_closed'
  | 'handle_price_objection'
  | 'write_followup_message'
  | 'prepare_next_call'
  | 'qualification_questions'
  | 'upsell_opportunities';

export interface AICoachSavedAnalysis {
  id: string;
  customerId: string;
  customerName: string;
  repId: string;
  repName: string;
  command: AICoachCommand;
  commandLabel: string;
  createdAt: string;
  summary: string;
  recommendations: string[];
  suggestedQuestions: string[];
  suggestedMessage: string;
  warnings: string[];
  modelUsed: string;
  isDemo?: boolean;
}

export type ObjectionCategory =
  | 'price_high'
  | 'cheaper_supplier'
  | 'need_time'
  | 'need_management_approval'
  | 'quantity_mismatch'
  | 'need_sample'
  | 'delivery_timing'
  | 'existing_supplier'
  | 'quality_concern'
  | 'no_current_need';

export interface SalesObjectionEntry {
  id: string;
  category: ObjectionCategory;
  title: string;
  keywords: string[];
  baseOccurrences: number;
  baseLostCount: number;
  topSegments: CustomerType[];
  relatedProductIds: string[];
  bestResponse: string;
  discoveryQuestions: string[];
  approvalStatus: 'approved' | 'pending_review';
  approvedByName?: string;
  approvedAt?: string;
  source: 'seeded' | 'manual' | 'gemini_extracted';
  evidenceSnippet?: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface SalesBestPractice {
  id: string;
  title: string;
  objectionCategory: ObjectionCategory;
  customerType: CustomerType;
  productIds: string[];
  situation: string;
  winningAction: string;
  outcome: string;
  repName: string;
  customerId?: string;
  createdAt: string;
  isApproved: boolean;
  isDemo?: boolean;
}

export type SalesTemplateCategory =
  | 'new_lead_welcome'
  | 'no_answer_call'
  | 'quote_request_received'
  | 'quote_followup'
  | 'price_objection_handling'
  | 'post_visit_followup'
  | 'contract_confirmation';

export interface SalesMessageTemplate {
  id: string;
  category: SalesTemplateCategory;
  title: string;
  body: string;
  updatedAt: string;
  updatedByName: string;
  isCustom?: boolean;
  isDemo?: boolean;
}

export type OpenPipelineStage =
  | 'new'
  | 'contacted'
  | 'qualification'
  | 'quote'
  | 'negotiation';

export interface StageProbabilityConfig {
  new: number;
  contacted: number;
  qualification: number;
  quote: number;
  negotiation: number;
  updatedAt?: string;
  updatedByName?: string;
}

export type DataQualityIssueCategory =
  | 'duplicate_customers'
  | 'invalid_phone'
  | 'unassigned_customer'
  | 'missing_stage'
  | 'opportunity_no_followup'
  | 'quote_missing_validity'
  | 'order_without_quote'
  | 'payment_without_order'
  | 'incomplete_loss_reason'
  | 'unclear_notes';

export type DataQualitySeverity = 'high' | 'medium' | 'low';

export interface DataQualityDismissedPair {
  pairKey: string;
  dismissedAt: string;
  dismissedByName: string;
}

export type CoachingPlanStatus = 'active' | 'in_progress' | 'completed';

export interface CoachingPlan {
  id: string; // UUID
  repId: string;
  repName: string;
  managerId: string;
  managerName: string;
  issueTitle: string;
  probableCause: string;
  evidenceExamples: { label: string; customerId?: string }[];
  trainingAction: string;
  nextWeekGoal: string;
  kpiMetricLabel: string;
  baselineValue: string;
  targetValue: string;
  reviewDate: string; // YYYY-MM-DD
  status: CoachingPlanStatus;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  isDemo?: boolean;
}

export type GamificationBadgeCode =
  | 'fastest_response'
  | 'followup_champion'
  | 'odoo_volume_leader'
  | 'top_converter'
  | 'lead_qualifier'
  | 'most_improved';

export interface GamificationSettings {
  enabled: boolean;
  updatedAt?: string;
  updatedByName?: string;
}

export interface GamificationAchievement {
  id: string; // UUID
  repId: string;
  repName: string;
  badgeCode: GamificationBadgeCode;
  badgeTitle: string;
  periodLabel: string;
  evidenceNote: string;
  awardedByName: string;
  awardedAt: string; // ISO
  isDemo?: boolean;
}

export type RolePermissionKey =
  | 'takeLeads'
  | 'callLeads'
  | 'viewAllLeads'
  | 'reassignLeads'
  | 'manageUsers';

export type RolePermissionSet = Record<RolePermissionKey, boolean>;
export type RolePermissionsMatrix = Record<UserRole, RolePermissionSet>;

export interface CRMDatabase {
  schemaVersion: number;
  companySettings: CompanySettings;
  teams: Team[];
  users: User[];
  products: Product[];
  customers: Customer[];
  activities: Activity[];
  quotes: Quote[];
  orders: Order[];
  payments: Payment[];
  tasks: Task[];
  assignmentSettings: AssignmentSettings;
  automationLogs: AutomationRuleExecutionLog[];
  metaSettings: MetaSettings;
  geminiSettings: GeminiSettings;
  slaConfig: SLAConfig;
  salesTargets: SalesTarget[];
  performanceWeights: PerformanceScoreWeights;
  dailyWorkLogs: DailyWorkLog[];
  leadScoreProfiles: LeadScoreProfile[];
  followUpSequenceConfigs: FollowUpSequenceConfig[];
  followUpEnrollments: FollowUpEnrollment[];
  fieldVisits: FieldVisit[];
  aiCoachAnalyses: AICoachSavedAnalysis[];
  salesObjections: SalesObjectionEntry[];
  salesBestPractices: SalesBestPractice[];
  salesTemplates: SalesMessageTemplate[];
  forecastStageProbabilities: StageProbabilityConfig;
  dismissedDuplicatePairs: DataQualityDismissedPair[];
  coachingPlans: CoachingPlan[];
  gamificationSettings: GamificationSettings;
  gamificationAchievements: GamificationAchievement[];
  rolePermissions?: RolePermissionsMatrix;
}

export type DateRangePreset =
  | 'today'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface DateRangeFilter {
  preset: DateRangePreset;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export interface AnalyticsFilter {
  dateRange: DateRangeFilter;
  repId?: string;
  region?: string;
  source?: LeadSource | 'all';
  customerType?: CustomerType | 'all';
}

export interface RepAIInsight {
  repId: string;
  repName: string;
  strengths: string[];
  weaknesses: string[];
  recurringIssues: string[];
  customersNeedingFollowUp: { customerId: string; customerName: string; reason: string }[];
  conversionOpportunities: string[];
  actionableAdvice: string;
}

export interface SegmentAIInsight {
  segment: CustomerType;
  segmentLabel: string;
  sampleSize: number;
  topProducts: string[];
  decisionCycle: string;
  commonObjections: string[];
  bestFollowUpType: string;
  bestContactTiming: string;
  recommendedApproach: string;
}

export interface GeminiFullReport {
  generatedAt: string;
  mode: 'demo_local_analysis' | 'live_gemini_backend';
  disclaimer: string;
  sampleCounts: {
    customers: number;
    quotes: number;
    orders: number;
    lostDeals: number;
    activities: number;
  };
  acceptanceAndRejection: {
    topQuoteRejectionReasons: string[];
    topDemandedProducts: { productName: string; count: number }[];
    highestConvertingSegments: { segmentLabel: string; rate: number | null; count: number }[];
    lossReasonsSummary: { reasonLabel: string; count: number; percent: number }[];
    recurringFollowUpIssues: string[];
    winningFactors: string[];
  };
  repInsights: RepAIInsight[];
  segmentInsights: SegmentAIInsight[];
}

export interface CustomerFollowUpSuggestion {
  generatedAt: string;
  mode: 'demo_local_analysis' | 'live_gemini_backend';
  disclaimer: string;
  hasSufficientData: boolean;
  nextStep: string;
  recommendedChannel: string;
  suggestedMessage: string;
  likelyObjection: string;
  keyPointsToClarify: string[];
}
